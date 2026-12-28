# CLAUDE.md

이 파일은 이 저장소에서 일하는 Claude(코딩 에이전트)를 위한 안내서다. 무엇을 만드는지는 `PRD.md`에 있고, 여기는 **어떻게 만드는지**와 **지켜야 할 규칙**을 적는다. 둘이 다르면 PRD.md가 우선이다.

## 프로젝트 한 줄
브라우저에서 전면 카메라로 눈 감김/고개 숙임을 감지해 경보하는 졸음 감지 웹앱. 서버 없음, 비용 0원, 한국어 UI.

## 절대 원칙
1. **안 졸 때 자꾸 울리는 것이, 판정을 조금 늦추는 것보다 나쁘다** (2026-12-22 사람이 뒤집음: 귀여운 차량용품이라 감시받는 느낌이 들면 안 됨). 기본은 편안 모드(PRD 6.8). 단 **완전한 눈 감김 큰 경보(꼼꼼·졸음 기미 뒤 1초, 편안 모드에서 기미 없을 때 1.3초: 2026-12-25 사람이 "조금만 더 길게"라고 함, 1.3이라는 값은 Claude 제안)는 더 늦추지 않는다.** 새로 소리를 내는 조건을 늘리거나, 완전한 감김 판정을 늦추는 변경은 먼저 사람에게 물어본다. 꼼꼼 모드(`makeConfig(_, 'careful')`)는 v0.9 동작 그대로 둔다.
2. **영상은 기기 밖으로 나가지 않는다.** 분석 결과를 서버로 보내는 코드, 외부 분석/추적 스크립트를 넣지 않는다.
3. **비용 0원.** 유료 API, 유료 SDK, 키가 필요한 서비스를 쓰지 않는다.
4. **시간은 ms로 잰다.** "몇 프레임 연속"이 아니라 `performance.now()` 기준 경과 시간으로 판정한다.
5. 안전장치가 아니라는 안내 문구를 지우지 않는다.

## 기술 스택
- **Vite + TypeScript (바닐라, 프레임워크 없음)**. 화면이 단순하니 React는 쓰지 않는다.
- **@mediapipe/tasks-vision** (npm으로 버전 고정). `FaceLandmarker`, `runningMode: "VIDEO"`, `detectForVideo()` 사용.
  - 옵션: `numFaces: 1`, `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, 가능하면 `delegate: "GPU"` (실패하면 CPU로 재시도).
  - 모델 파일 `face_landmarker.task`는 `public/models/`에 넣어 직접 서빙한다 (외부 CDN 의존 줄이기).
  - WASM 파일은 `node_modules/@mediapipe/tasks-vision/wasm`을 빌드 때 `public/wasm/`으로 복사해 쓴다.
- 소리: **Web Audio API**로 직접 합성 (음원 파일 없이 오실레이터). `AudioContext`는 [시작] 버튼 클릭 안에서 만들거나 `resume()`한다.
- 진동: `navigator.vibrate` (없으면 조용히 건너뜀).
- 화면 유지: `navigator.wakeLock.request("screen")`, 탭이 돌아오면 다시 요청.
- 테스트: **Vitest** (판정 로직 단위 테스트).

## 폴더 구조 (목표)
```
src/
  main.ts            # 화면 연결, 시작 버튼, 루프 시작
  config.ts          # 모든 기준값 (PRD 6장 숫자). 매직넘버 금지
  camera.ts          # getUserMedia, 비디오 준비
  landmarker.ts      # MediaPipe 초기화, 프레임 → 측정값 변환
  metrics.ts         # EAR 계산, pitch 계산 (순수 함수)
  calibration.ts     # 10초 보정 (순수 로직 + 상태)
  detector.ts        # 상태 기계: 측정값 + 시각 → 상태/이벤트 (순수, DOM 없음)
  alerts.ts          # 소리, 진동, 화면 효과
  wakelock.ts
  ui.ts              # DOM 갱신
  debug.ts           # EAR, 기준선, FPS 오버레이
tests/
  fixtures/          # 재생 테스트용 Sample[] 시나리오 (JSON)
  media/             # E2E용 가짜 카메라 영상 (.y4m)
  e2e/               # Playwright
  replay.test.ts
  metrics.test.ts
  calibration.test.ts
  detector.test.ts
public/models/face_landmarker.task
```

## 핵심 설계
### 데이터 흐름
`video 프레임 → landmarker(측정값) → detector(상태/이벤트) → alerts + ui`

- `landmarker`는 프레임마다 아래 형태만 내보낸다. 그 뒤 로직은 MediaPipe를 모른다.
  ```ts
  type Sample = {
    t: number;              // performance.now()
    faceFound: boolean;
    ear?: number;           // 양쪽 평균
    blink?: number;         // eyeBlinkLeft/Right 평균 (0~1)
    pitchDeg?: number;      // 고개 앞뒤 각도. 판정 안에서는 앞으로 숙임이 + (detector.headOf). 꼼꼼 모드는 절대값, 편안 모드는 앞으로 숙인 것만 봄
  };
  ```
- `detector`는 **순수 상태 기계**: `step(state, sample, config) → { state, events }`. DOM, 오디오, 시계 호출 금지. 시간은 `sample.t`만 쓴다. 그래야 테스트에서 가짜 시간열로 검증할 수 있다.
- 이벤트: `SOFT_BEEP`, `ALARM_START`(reason: `eyes` | `nod` | `face`), `ALARM_STOP`, `BREAK_SUGGEST`, `FACE_LOST_NOTICE`, `HEAD_DROP_NOTICE`, `FACE_BACK`, `WATCH_START`(소리 없음), `AWAY`(자리 비움, 소리를 끔). 이벤트는 "소리를 낸다"는 뜻이고, 화면만 바꾸는 건 상태(`statusOf`)로 한다. 경보는 원인이 여러 개여도 하나로 합쳐서 켜고 끈다.

### EAR 계산
MediaPipe 478점 기준 눈 6점:
- 오른쪽 눈(화면 기준 왼쪽): `33, 160, 158, 133, 153, 144`
- 왼쪽 눈: `362, 385, 387, 263, 373, 380`
- `EAR = (|p2-p6| + |p3-p5|) / (2 × |p1-p4|)` (p1..p6 = 위 순서)
- 좌표는 정규화 값이라 x, y에 영상 가로/세로를 곱한 뒤 거리 계산 (비율 왜곡 방지).

### 판정
- 감김 = `EAR < openEAR × closeRatio` **또는** `blink ≥ blinkThreshold` (OR, 놓치지 않기 우선)
  - `blinkThreshold = min(0.8, max(0.5, 보정 때 blink 중앙값 + 0.2))`: 평소에도 blink 값이 높게 나오는 사람(눈이 가는 사람)의 오보 방지
- 뜸 복귀 = `EAR > openEAR × reopenRatio` 이고 `blink < blinkThreshold`
- 빠른 깜빡임: 감김 중 EAR이 최저점보다 `openEAR × 0.2` 이상 올라(그리고 `openEAR × 0.5` 이상) 봉우리를 만든 뒤 다시 `openEAR × 0.2` 이상 내려가면 감김 시간을 새로 센다 (`config.flicker`). 올라간 채 머물면 감김 유지.
- 감김 시작 시각을 기억하고 경과 시간으로 1단계(0.7초), 2단계(1.0초) 판정. 2단계 1.0초는 줄이거나 늘리지 말 것 (진짜 감김을 놓치지 않는 기준).
- 감김이 끝날 때 지속시간이 0.5~1.0초면 느린 깜빡임 기록 → 최근 60초 4회 이상이면 `BREAK_SUGGEST` (쿨다운 2분).
- pitch는 변환 행렬에서 뽑는다. 측정 각도는 실제보다 작게 나오므로(카메라가 얼굴 아래면 실제 20도→13도) 기준은 측정값으로: `|pitchDeg - basePitch| ≥ 12`가 1초면 경보(9도 미만 해제), `≥ 10`이 1초면 화면 주의 + 작은 소리, 3초면 경보(7도 미만 해제). 1초 못 넘는 감김 반복, 눈 내리깔기(1.5초), 선글라스(20초 깜빡임 없음)는 PRD 6.4.1~6.4.3. 앞뒤 둘 다. 화면 상태(statusOf)도 테스트로 확인한다 (`tests/driving.test.ts`).
- 고개 각도는 보정 때 얼굴 방향(`Calibration.baseRot`) 기준 상대 각도(`metrics.headAngles`). 좌우(yaw)는 경보에 안 씀. 각도 판정은 최근 0.4초 중앙값(흔들림 거르기), 옆보기(yaw 12도 이상)면 더 뜬 쪽 눈으로 판정. PRD 6.5.1, `tests/real-car.test.ts`.
- 얼굴이 안 보이는 동안 눈 상태는 그대로 둔다. 감긴 채 고개가 떨어져 얼굴을 놓쳐도 감김 시간은 계속 흐른다.
- 얼굴 없음 2초 → 안내, 3.5초 → 경보 (사람이 5초→3.5초로 정함).
- 단, 얼굴을 놓치기 직전 1초 안에 눈 감김 / 고개 7도 이상 / 얼굴이 아래로 내려감이 있었으면 `HEAD_DROP_NOTICE`(0.5초, 작은 경보 반복, 화면 "고개가 떨어졌어요"). 큰 경보가 아니라 작은 경보로 하는 건 사람이 정한 것. 3.5초면 기존대로 큰 경보.
- 얼굴 놓침 시간은 마지막으로 얼굴이 보인 프레임부터 잰다.
- **편안 모드(기본, PRD 6.8)**: `cfg.calm`이 있으면 느슨한 기준을 쓴다: 완전한 감김 1.3초(`calm.alarmMs`), 까닭 있는 감김 2.5초, 눈 뜬 채 앞으로 기운 고개는 15도부터 화면·6초에 띵 한 번·큰 경보 없음(20도 넘게 푹 숙이면 1.5초), 뒤로 젖힘은 고개 판정에서 뺌, 얼굴만 안 보이면 큰 경보 없음, 얼굴이 15초 넘게 안 보이면 자리 비움(`AWAY`, 모든 소리 끔). 졸음 기미가 보이면 `WATCH_START` 후 3분간 **완전한 감김만 1초로** 당긴다(`detector.ts`의 `loose()`가 그 갈림. 나머지는 `calm`으로 갈린다). 2026-12-28 사람 후기("쉬어가라 문구 뒤로 계속 울림", "내릴 때 계속 울림", "앞으로 고개 숙임이 너무 예민", "뒤로 젖히는 건 빼자")로 정한 것이라 다시 조이려면 사람에게 묻는다. `makeConfig()`는 mode를 안 주면 꼼꼼(`calm: null`)이라 예전 테스트는 그대로 꼼꼼 기준을 검증하고, 편안 모드는 `tests/calm.test.ts`, `tests/field.test.ts`(실사용 후기 재현), `tests/head-sign.test.ts`가 검증한다. 판정을 바꾸면 **두 모드 다** 돌린다.
- 운전 중에 화면을 눌러야만 없어지는 안내는 만들지 않는다 (카드는 `cfg.cards` 시간 뒤 저절로 닫힘).
- 정확한 숫자는 전부 `config.ts`. PRD 6장과 숫자가 다르면 안 된다.

## 작업 방식
- **작게 만들고 바로 확인.** PRD 11장 마일스톤 순서대로 간다 (M1 → M4). 한 번에 다 만들지 않는다.
- `detector`, `metrics`, `calibration`을 바꾸면 **반드시 테스트를 먼저 추가/수정**하고 통과시킨다 (아래 "자기검증 루프"). 테스트 시나리오 예:
  - 0.2초 깜빡임 → 이벤트 없음
  - 0.6초 느린 깜빡임 → 이벤트 없음
  - 0.8초 감김 → `SOFT_BEEP` 1번
  - 1.5초 감김 → `SOFT_BEEP` 후 `ALARM_START`, 눈 뜨고 0.3초 뒤 `ALARM_STOP`
  - 0.6초 깜빡임 60초 안에 4번 → `BREAK_SUGGEST`
  - 프레임 간격이 30ms든 150ms든 결과가 같아야 함
  - 얼굴 없음 2초/3.5초
- 카메라/소리처럼 테스트하기 어려운 부분은 얇게 유지하고, 로직을 넣지 않는다.
- 새 라이브러리를 추가하기 전에 꼭 필요한지 사람에게 확인한다.
- 코드 주석과 커밋 메시지는 한국어 또는 영어 아무거나, 화면 문구는 **반드시 한국어**.

## 자기검증 루프 (적극 사용)
"고쳤어요"라고 말하기 전에 **스스로 돌려 보고 확인**한다. 사람이 카메라 앞에서 눈을 감아 보기 전에, 기계가 잡을 수 있는 문제는 기계가 먼저 잡는다.

### 기본 루프 (코드를 바꿀 때마다)
1. 바꾸기 전에 관련 테스트가 있는지 본다. 없으면 **실패하는 테스트부터** 쓴다.
2. 코드를 바꾼다.
3. `npm run check`를 돌린다 (타입 검사 → 린트 → 단위 테스트 → 빌드 한 번에).
4. 실패하면 원인을 읽고 고친 뒤 **실패한 것만** 다시 돌린다. 다 통과하면 `npm run check` 전체를 한 번 더.
5. 판정 로직이나 화면을 바꿨으면 아래 "브라우저 검증"까지 돌린다.
6. 통과한 결과(무엇을 돌렸고 몇 개 통과했는지)를 보고하고 나서 끝낸다.

### 단계별 검증 도구
| 단계 | 명령 | 무엇을 잡나 |
|---|---|---|
| 타입 | `npm run typecheck` (`tsc --noEmit`) | 잘못된 타입, 빠진 필드 |
| 린트 | `npm run lint` | 실수, 안 쓰는 코드 |
| 단위 테스트 | `npm test` | detector/metrics/calibration 판정 |
| 재생 테스트 | `npm run replay` | 녹화된 측정값 시나리오 → 기대 이벤트 |
| 빌드 | `npm run build` | 배포 가능한지 |
| 브라우저 E2E | `npm run e2e` | 실제 카메라 파이프라인이 끝까지 도는지 |
| 한 번에 | `npm run check` | 타입, 린트, 단위, 재생, 빌드 전부 (E2E는 따로) |

### 재생(replay) 테스트
- `tests/fixtures/*.json`에 `Sample[]` 시간열과 기대 이벤트를 저장한다. 예: `slow-blinks.json`, `long-close.json`, `head-nod.json`, `face-lost.json`, `normal-10min.json`.
- 처음엔 손으로 만든 합성 데이터, 나중엔 디버그 화면의 [측정값 내보내기]로 사람이 직접 녹화한 값(숫자만, 영상 없음)을 추가한다.
- 기준값(`config.ts`)을 바꾸면 반드시 재생 테스트 전체를 돌려 **놓침이 늘지 않았는지** 확인한다. 놓침이 하나라도 늘면 그 변경은 되돌리거나 사람에게 묻는다.
- `normal-10min.json` 같은 평소 데이터로 오보 횟수도 출력한다 (PRD 10장: 2단계 오보 10분에 1번 이하).

### 브라우저 E2E (Playwright, 가짜 카메라)
- 크롬 플래그로 실제 카메라 대신 영상 파일을 넣는다:
  `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-video-capture=tests/media/<파일>.y4m`
- 테스트 영상은 `scripts/make-media.py`가 MediaPipe 공개 테스트 사진으로 만든다 (눈 뜸, 눈 감음(눈 부분을 칠함), 빈 화면, 시나리오). 영상 파일은 커서 저장소에 올리지 않는다.
- 본인 얼굴 영상을 쓰려면 `tests/media/private/`에 두고 저장소에 올리지 않는다 (`.gitignore`).
- 테스트에서는 `?debug=1&calibMs=3000`으로 보정 시간을 줄인다. `&mode=careful` / `&mode=calm`으로 알림 방식을 고른다(안 주면 저장된 설정, 기본 편안).
- 가짜 얼굴 사진은 웃는 얼굴(smile 0.92)이다. 웃음을 감김의 까닭으로 넓게 봐줬다가 이 영상의 2초 감김을 놓친 적이 있다 → 웃음은 가늘어진 눈만 봐주고, 평소 값 대비로 판단한다.
- 앱은 `?debug=1`일 때 `window.__debug`에 현재 상태와 발생한 이벤트 목록을 노출한다. E2E는 이 값을 읽어 `ALARM_START`가 나왔는지 확인한다.
- 화면을 바꿨으면 스크린샷을 찍어 직접 보고 문구가 깨지거나 잘리지 않았는지 확인한다.

### 끝났다고 말해도 되는 조건
- `npm run check` 통과
- 판정 로직을 건드렸으면 재생 테스트 통과, 놓침 증가 0
- 화면/카메라 흐름을 건드렸으면 E2E 통과 + 스크린샷 확인
- 자동으로 확인 못 하는 것(실제 소리 크기, 아이폰 진동/무음, 실제 졸음)은 "사람이 확인할 것"으로 **따로 적어서** 보고한다. 확인 안 한 걸 됐다고 하지 않는다.

### 루프의 규칙
- 테스트를 통과시키려고 **테스트를 지우거나, 건너뛰거나, 기대값을 느슨하게 바꾸지 않는다.** 테스트가 틀렸다고 판단되면 이유를 설명하고 사람에게 묻는다.
- **같은 문제로 3~4번 시도해도 안 되면 멈추고 사람에게 어떻게 할지 묻는다.** 계속 혼자 돌지 않는다. 물을 때는 아래를 짧게 정리한다:
  1. 무엇이 막혔는지 (한 줄)
  2. 시도한 방법과 각각의 결과 (실패 출력 핵심 몇 줄 포함)
  3. 생각하는 원인
  4. 다음에 할 수 있는 선택지 2~3개와 추천 하나 (예: 기준값 조정, 다른 방법으로 우회, 이 기능은 뒤로 미루기)
- 시도 횟수는 "같은 실패"를 기준으로 센다. 새로운 실패로 바뀌면 진전으로 보고 다시 센다. 단, 전체적으로 한 작업에서 10번 넘게 돌았으면 그때도 멈추고 묻는다.
- 검증 도구가 아직 없으면(예: E2E 미설정) 그 사실을 보고에 적고, 만들 수 있으면 먼저 만든다.

## 명령어
```bash
npm install
npm run dev          # http://localhost:5173 (노트북 카메라 테스트는 이걸로 충분)
npm run dev:phone    # 휴대폰 테스트: 같은 와이파이에서 https://<노트북IP>:5173 (자체 서명 인증서)
npm test             # vitest 단위 테스트
npm run replay       # 녹화/합성 측정값 재생 테스트
npm run e2e          # Playwright + 가짜 카메라 (처음 한 번: python3 scripts/make-media.py)
npm run build
npm run check        # typecheck + lint + test + replay + build (자기검증 기본 명령)
node scripts/make-fixtures.mjs   # 합성 재생 시나리오 다시 만들기
python3 scripts/make-media.py    # E2E용 가짜 카메라 영상 만들기 (Pillow, ffmpeg 필요)
```

## 브라우저 함정 (이미 알려진 것)
- 카메라는 **https 또는 localhost**에서만 된다. `file://`로 열지 말 것.
- 아이폰 사파리: `<video playsinline muted autoplay>` 필수. 진동 없음. 무음 모드에서 Web Audio가 안 들릴 수 있으니 화면 경보를 함께 한다.
- 오디오는 사용자 터치 이벤트 안에서 시작해야 한다. [시작] 버튼 핸들러에서 `AudioContext.resume()`.
- 탭이 가려지면 카메라와 rAF가 멈춘다. `visibilitychange`에서 감시 일시정지 표시, 돌아오면 Wake Lock 재요청.
- 전면 카메라 영상은 좌우 반전해서 보여주되 (CSS `scaleX(-1)`), 계산에는 원본 좌표를 쓴다.
- `detectForVideo`는 같은 timestamp를 두 번 넣으면 오류가 난다. 단조 증가 보장.
- GPU delegate가 일부 휴대폰에서 실패하니 CPU로 대체.

## 하지 말 것
- 완전한 눈 감김 판정(1초, 편안 모드 1.3초)을 더 둔하게 바꾸는 변경을 사람 확인 없이 넣지 않기
- 영상, 이미지, 측정값을 저장하거나 전송하기
- 프레임 수 기반 타이머
- 경보를 버튼으로 끄게 만들기 (2단계는 눈을 떠야 멈춤)
- 편안 모드에서 소리 나는 조건을 사람 확인 없이 늘리기
- 공개 배포(GitHub Pages 등)를 사람 확인 없이 하기
- 검증을 돌리지 않고 "됐다"고 하기
