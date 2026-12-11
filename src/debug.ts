// 디버그 오버레이(?debug=1)와 측정값 녹화/내보내기. 측정값은 숫자만, 영상은 저장하지 않는다.
import type { Calibration, DetectorEvent, Sample } from './types';

export const DEBUG = new URLSearchParams(location.search).has('debug');
const KEEP_MS = 120_000;

export interface DebugInfo {
  phase: string;
  status: string;
  events: DetectorEvent[];
  calibration: Calibration | null;
  calibrationError: string | null;
  last: Sample | null;
  fps: number;
  frames: number;
  delegate: string;
}

export const info: DebugInfo = {
  phase: 'start',
  status: 'normal',
  events: [],
  calibration: null,
  calibrationError: null,
  last: null,
  fps: 0,
  frames: 0,
  delegate: '',
};

const recording: Sample[] = [];
let fpsT = 0;
let fpsN = 0;

export function record(s: Sample) {
  info.last = s;
  info.frames++;
  recording.push(s);
  while (recording.length && s.t - recording[0].t > KEEP_MS) recording.shift();
  fpsN++;
  if (s.t - fpsT >= 1000) {
    info.fps = Math.round((fpsN * 1000) / (s.t - fpsT));
    fpsT = s.t;
    fpsN = 0;
  }
}

export function logEvent(e: DetectorEvent) {
  info.events.push(e);
  if (info.events.length > 200) info.events.shift();
}

export function render(extra: Record<string, string | number>) {
  if (!DEBUG) return;
  const s = info.last;
  const lines = [
    `phase ${info.phase}  status ${info.status}  fps ${info.fps}  ${info.delegate}`,
    `EAR ${s?.ear?.toFixed(3) ?? '-'}  blink ${s?.blink?.toFixed(2) ?? '-'}  down ${s?.lookDown?.toFixed(2) ?? '-'}  pitch ${s?.pitchDeg?.toFixed(1) ?? '-'}`,
    ...Object.entries(extra).map(([k, v]) => `${k} ${v}`),
    `events: ${info.events.slice(-4).map((e) => e.type).join(', ')}`,
  ];
  (document.getElementById('debug-text') as HTMLElement).textContent = lines.join('\n');
}

/** 재생 테스트 fixture 형식으로 최근 2분 측정값을 내려받는다 */
export function exportSamples() {
  const t0 = recording[0]?.t ?? 0;
  const data = {
    description: `녹화 ${new Date().toLocaleString('ko-KR')} (설명과 expect를 채워서 tests/fixtures/에 넣으세요)`,
    calibration: info.calibration,
    samples: recording.map((s) => ({ ...s, t: Math.round(s.t - t0 + 1000) })),
    expect: {},
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `recording-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

if (DEBUG) (window as unknown as { __debug: DebugInfo }).__debug = info;
