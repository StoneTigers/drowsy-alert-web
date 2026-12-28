// 디버그 오버레이(?debug=1)와 측정값 녹화/내보내기. 측정값은 숫자만, 영상은 저장하지 않는다.
import type { Calibration, DetectorEvent, Sample } from './types';

export const DEBUG = new URLSearchParams(location.search).has('debug');
/** 운전하면서 쓸 수 있게 최근 30분을 남긴다 (숫자만이라 30분이어도 수십 MB 안쪽) */
const KEEP_MS = 30 * 60_000;
/** performance.now() → 실제 시각(ms). 화면 녹화 영상과 맞춰 보기 위해 */
const wallOf = (t: number) => performance.timeOrigin + t;
const clock = (t: number) => new Date(wallOf(t)).toLocaleTimeString('en-GB', { hour12: false });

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
  watching: boolean;
  /** 테스트용: 이벤트를 직접 넣어 소리·안내 카드를 띄워 본다 */
  fire?: (e: DetectorEvent) => void;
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
  watching: false,
};

const recording: Sample[] = [];
/** 내보내기용: 최근 30분 동안 일어난 일 전부 / 사람이 누른 '이상함' 표시 */
const eventLog: DetectorEvent[] = [];
const marks: number[] = [];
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
  eventLog.push(e);
  while (eventLog.length && e.t - eventLog[0].t > KEEP_MS) eventLog.shift();
}

/** 운전 중 헛경보나 놓침이 있었을 때 누른다: 내보낸 파일에 그 시각이 남는다 */
export function mark(t: number) {
  marks.push(t);
  while (marks.length && t - marks[0] > KEEP_MS) marks.shift();
}

export function render(extra: Record<string, string | number>) {
  if (!DEBUG) return;
  const s = info.last;
  const lines = [
    `${s ? clock(s.t) : '-'}  phase ${info.phase}  status ${info.status}${info.watching ? ' (꼼꼼히 보는 중)' : ''}  fps ${info.fps}  ${info.delegate}  표시 ${marks.length}`,
    `EAR ${s?.ear?.toFixed(3) ?? '-'}  blink ${s?.blink?.toFixed(2) ?? '-'}  down ${s?.lookDown?.toFixed(2) ?? '-'}  smile ${s?.smile?.toFixed(2) ?? '-'}  jaw ${s?.jawOpen?.toFixed(2) ?? '-'}  pitch ${s?.pitchDeg?.toFixed(1) ?? '-'}`,
    ...Object.entries(extra).map(([k, v]) => `${k} ${v}`),
    `events: ${info.events.slice(-4).map((e) => e.type).join(', ')}`,
  ];
  (document.getElementById('debug-text') as HTMLElement).textContent = lines.join('\n');
}

const r4 = (x: number) => Math.round(x * 10_000) / 10_000;

/**
 * 재생 테스트 fixture 형식으로 최근 30분 측정값을 내려받는다.
 * 시각 t는 파일 안에서 1000부터 시작하는 ms. startedAt(실제 시각)을 더하면 화면 녹화의 시계와 맞출 수 있다.
 */
export function exportSamples() {
  const t0 = recording[0]?.t ?? 0;
  const rel = (t: number) => Math.round(t - t0 + 1000);
  const data = {
    description: `녹화 ${new Date().toLocaleString('ko-KR')} (설명과 expect를 채워서 tests/fixtures/에 넣으세요)`,
    startedAt: recording.length ? new Date(wallOf(t0 - 1000)).toISOString() : null,
    calibration: info.calibration,
    samples: recording.map((s) => {
      const o: Record<string, unknown> = { ...s, t: rel(s.t) };
      for (const [k, v] of Object.entries(s)) if (k !== 't' && typeof v === 'number') o[k] = r4(v);
      if (s.rot) o.rot = s.rot.map(r4);
      return o;
    }),
    events: eventLog.filter((e) => e.t >= t0).map((e) => ({ ...e, t: rel(e.t), clock: clock(e.t) })),
    marks: marks.filter((t) => t >= t0).map((t) => ({ t: rel(t), clock: clock(t) })),
    expect: {},
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `recording-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

if (DEBUG) (window as unknown as { __debug: DebugInfo }).__debug = info;
