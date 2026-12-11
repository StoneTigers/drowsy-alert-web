// 재생 테스트용 합성 시나리오를 만든다. 실제 녹화본은 앱 디버그 화면 [측정값 내보내기]로 추가.
// 실행: node scripts/make-fixtures.mjs
import { writeFileSync } from 'node:fs';

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const noise = (a) => (rand() * 2 - 1) * a;

const CAL = { openEAR: 0.29, basePitch: 3, baseBlink: 0.08 };

function build(segments, { jitter = true } = {}) {
  const out = [];
  let t = 1000;
  for (const seg of segments) {
    const end = t + seg.ms;
    while (t < end) {
      if (seg.face === false) out.push({ t: Math.round(t), faceFound: false });
      else
        out.push({
          t: Math.round(t),
          faceFound: true,
          ear: +(seg.ear + noise(0.015)).toFixed(4),
          earMin: +((seg.earMin ?? seg.ear * 0.92) + noise(0.015)).toFixed(4), // 한쪽 눈이 조금 더 좁은 평소 좌우 차이
          blink: +Math.min(1, Math.max(0, seg.blink + noise(0.04))).toFixed(4),
          pitchDeg: +((seg.pitch ?? 3) + noise(1.5)).toFixed(2),
        });
      t += jitter ? 25 + rand() * 60 : 33; // 프레임 간격 25~85ms로 흔들림
    }
  }
  return out;
}
const open = (ms, extra = {}) => ({ ms, ear: 0.29, blink: 0.08, ...extra });
const closed = (ms) => ({ ms, ear: 0.07, blink: 0.85 });
// 보통 깜빡임: 감김 100~220ms + 반쯤 뜬 프레임 60ms (합계 0.4초 미만, PRD의 0.1~0.4초)
const blink = () => [closed(100 + rand() * 120), open(60, { ear: 0.2, blink: 0.4 })];

function normal(minutes) {
  const segs = [];
  for (let ms = 0; ms < minutes * 60_000; ) {
    const gap = 2000 + rand() * 5000; // 분당 약 12~20회 깜빡임
    segs.push(open(gap, { pitch: 3 + noise(8) })); // 고개 조금씩 움직임
    segs.push(...blink());
    ms += gap + 400;
  }
  return segs;
}

const fixtures = {
  'normal-10min': {
    description: '평소 10분: 보통 깜빡임, 고개 조금씩 움직임. 2단계 오보가 1번 이하여야 함',
    segments: normal(10),
    expect: { maxAlarmStarts: 1, notContains: ['BREAK_SUGGEST'] },
  },
  'long-close': {
    description: '1.5초 감김 3번 → 3번 모두 경보',
    segments: [open(3000), closed(1500), open(3000), closed(1500), open(3000), closed(1500), open(2000)],
    expect: { alarmStartsAtLeast: 3, contains: ['SOFT_BEEP', 'ALARM_START', 'ALARM_STOP'] },
  },
  'slow-blinks': {
    description: "0.55~0.8초 느린 깜빡임이 1분 안에 4번 → 휴식 권고",
    segments: [open(3000), closed(550), open(8000), closed(700), open(8000), closed(600), open(8000), closed(800), open(3000)],
    expect: { contains: ['BREAK_SUGGEST'], maxAlarmStarts: 0 },
  },
  'rapid-blink': {
    description: '일부러 빠르게 깜빡이기 4초 (뜬 순간도 평소의 60~70%) → 반응 없음, 그 뒤 1.5초 감김은 경보',
    segments: [
      open(3000),
      ...Array.from({ length: 20 }, () => [closed(90 + rand() * 30), open(90 + rand() * 30, { ear: 0.18 + rand() * 0.02, blink: 0.55 })]).flat(),
      open(3000),
      closed(1500),
      open(2000),
    ],
    expect: { alarmStartsAtLeast: 1, maxAlarmStarts: 1 },
  },
  'head-nod': {
    description: '고개가 25도 떨어진 채 2초 → 경보',
    segments: [open(3000), open(2000, { pitch: 28 }), open(2000)],
    expect: { contains: ['ALARM_START'] },
  },
  'face-lost': {
    description: '얼굴 6초 사라짐 → 안내 후 경보, 돌아오면 해제',
    segments: [open(3000), { ms: 6000, face: false }, open(2000)],
    expect: { contains: ['FACE_LOST_NOTICE', 'ALARM_START', 'FACE_BACK', 'ALARM_STOP'] },
  },
  // ---- 실험(2026-12)에서 찾은 놓침 케이스 ----
  'eyelid-flutter': {
    description: '졸린 눈꺼풀 파르르: 0.4초 감김 + 0.25초 반쯤 뜸 반복 8초 → 경보 (예전엔 시간이 계속 새로 세어져 경보 0)',
    segments: [open(3000), ...Array.from({ length: 12 }, () => [{ ms: 400, ear: 0.07, blink: 0.45 }, { ms: 250, ear: 0.16, blink: 0.4 }]).flat(), open(2000)],
    expect: { alarmStartsAtLeast: 1, contains: ['ALARM_START'] },
  },
  'one-eye-closed': {
    description: '한쪽 눈만 3초 감음(평균은 기준 위, 더 감긴 눈은 아주 낮음) → 경보',
    segments: [open(3000), { ms: 3000, ear: 0.21, earMin: 0.09, blink: 0.4 }, open(2000)],
    expect: { alarmStartsAtLeast: 1, contains: ['ALARM_START'] },
  },
  'half-closed-8s': {
    description: '반쯤 감긴 졸린 눈(평소의 72%)이 8초 유지 → 작은 안내(HALF_CLOSED_NOTICE), 큰 경보 없음',
    segments: [open(3000), { ms: 8000, ear: 0.21, blink: 0.35 }, open(2000)],
    expect: { contains: ['HALF_CLOSED_NOTICE'], maxAlarmStarts: 0 },
  },
  'mount-slipped': {
    description: '폰 거치대가 처져 고개 각도가 25도 바뀐 채 14초 → 경보 + 재보정 권유',
    segments: [open(3000), open(14000, { pitch: 28 })],
    expect: { contains: ['ALARM_START', 'RECAL_SUGGEST'] },
  },
  'short-close-repeat': {
    description: '0.9초 감김 + 0.5초 뜸 반복 → 큰 경보 (v0.8: 10초 안에 0.7초 넘는 감김 3번이면 큰 경보. 예전엔 작은 삑만 = 놓침)',
    segments: [open(3000), ...Array.from({ length: 12 }, () => [closed(900), open(500)]).flat(), open(2000)],
    expect: { contains: ['SOFT_BEEP', 'ALARM_START'], alarmStartsAtLeast: 1 },
  },
  'sunny-squint-3s': {
    description: '가볍게 햇빛 찡그림(평소의 76%) 3초 → 아무 반응 없음 (오보 방지)',
    segments: [open(3000), { ms: 3000, ear: 0.22, blink: 0.35 }, open(3000)],
    expect: { maxAlarmStarts: 0, notContains: ['HALF_CLOSED_NOTICE', 'SOFT_BEEP'] },
  },
  // ---- 2026-12-11: 고개 숙이고 있는데 화면이 '정상'으로 뜬 문제 ----
  'head-tilt-hold': {
    description: '고개를 측정 11도 숙인 채 6초 (큰 경보 기준 12도는 안 됨) → 1초 뒤 "고개 기울어짐" 작은 소리, 3초 뒤 큰 경보 (예전엔 끝까지 정상)',
    segments: [open(3000), open(6000, { pitch: 14 }), open(2000)],
    expect: { contains: ['NOD_NOTICE', 'ALARM_START', 'ALARM_STOP'] },
  },
  'head-slow-sink': {
    description: '6초에 걸쳐 고개가 천천히 18도까지 처진 뒤 3초 → 경보',
    segments: [open(3000), ...Array.from({ length: 12 }, (_, i) => open(500, { pitch: 3 + (18 * (i + 1)) / 12 })), open(3000, { pitch: 21 })],
    expect: { contains: ['NOD_NOTICE', 'ALARM_START'] },
  },
  'nodding-off': {
    description: '꾸벅꾸벅: 0.7초 동안 30도 떨어졌다 드는 것 3번 (40초 안) → 휴식 권고, 큰 경보 없음',
    segments: [open(3000), open(700, { pitch: 33 }), open(15000), open(700, { pitch: 33 }), open(15000), open(700, { pitch: 33 }), open(3000)],
    expect: { contains: ['BREAK_SUGGEST'], maxAlarmStarts: 0 },
  },
  'driving-glances-10min': {
    description: '평소 운전 10분: 20초마다 사이드미러(1초), 계기판(눈 내리깔고 0.7초), 내비 보기(측정 11도, 실제 약 14도, 0.8~1.4초) → 큰 경보 0 (작은 알림은 허용)',
    segments: (() => {
      const segs = [];
      for (let i = 0; i < 30; i++) {
        segs.push(...normal(0.3));
        const k = i % 3;
        if (k === 0) segs.push(open(1000, { pitch: 3 + noise(2) }));
        else if (k === 1) segs.push(open(700, { pitch: 9, ear: 0.22, blink: 0.3 }));
        else segs.push(open(800 + rand() * 600, { pitch: 14 }));
      }
      return segs;
    })(),
    expect: { maxAlarmStarts: 0 },
  },
};

for (const [name, f] of Object.entries(fixtures)) {
  const { segments, ...rest } = f;
  writeFileSync(
    `tests/fixtures/${name}.json`,
    JSON.stringify({ ...rest, calibration: CAL, samples: build(segments) }),
  );
  console.log(name);
}
