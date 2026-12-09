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
};

for (const [name, f] of Object.entries(fixtures)) {
  const { segments, ...rest } = f;
  writeFileSync(
    `tests/fixtures/${name}.json`,
    JSON.stringify({ ...rest, calibration: CAL, samples: build(segments) }),
  );
  console.log(name);
}
