import type { Calibration, Sample } from '../src/types';

export const CAL: Calibration = { openEAR: 0.3, basePitch: 0, baseBlink: 0.05 };
export const OPEN = 0.3;
export const CLOSED = 0.1;

export interface Segment {
  ms: number;
  ear?: number;
  earMin?: number;
  blink?: number;
  pitchDeg?: number;
  faceY?: number;
  lookDown?: number;
  face?: boolean;
}

/** 구간 목록 → 일정 간격(intervalMs)의 샘플 시간열 */
export function timeline(segments: Segment[], intervalMs = 33, start = 1000): Sample[] {
  const out: Sample[] = [];
  let t = start;
  for (const seg of segments) {
    const end = t + seg.ms;
    for (; t < end; t += intervalMs) {
      const face = seg.face ?? true;
      out.push(
        face
          ? {
              t,
              faceFound: true,
              ear: seg.ear ?? OPEN,
              ...(seg.earMin !== undefined ? { earMin: seg.earMin } : {}),
              blink: seg.blink ?? 0.05,
              pitchDeg: seg.pitchDeg ?? 0,
              faceY: seg.faceY ?? 0.5,
              ...(seg.lookDown !== undefined ? { lookDown: seg.lookDown } : {}),
            }
          : { t, faceFound: false },
      );
    }
  }
  return out;
}

export const types = (evs: { type: string }[]) => evs.map((e) => e.type);

// ---- 얼굴 방향(변환 행렬) 만들기: 실제 차 상황 재현용 ----
type M3 = number[][];
const rad = (d: number) => (d * Math.PI) / 180;
const mul = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rx = (d: number): M3 => [
  [1, 0, 0],
  [0, Math.cos(rad(d)), -Math.sin(rad(d))],
  [0, Math.sin(rad(d)), Math.cos(rad(d))],
];
const ry = (d: number): M3 => [
  [Math.cos(rad(d)), 0, Math.sin(rad(d))],
  [0, 1, 0],
  [-Math.sin(rad(d)), 0, Math.cos(rad(d))],
];

/** 카메라 위치: down = 얼굴보다 아래에서 올려다보는 각도, side = 옆으로 비껴 있는 각도 */
export interface Cam {
  down: number;
  side: number;
}

/**
 * MediaPipe가 내놓는 4x4 얼굴 변환 행렬(열 우선)을 흉내 낸다.
 * 카메라에서 본 얼굴 방향 = 카메라 위치(아래·옆) × 고개 좌우(yaw) × 고개 앞뒤(pitch)
 */
export function faceMatrix(pitchDeg: number, yawDeg: number, cam: Cam = { down: 0, side: 0 }): number[] {
  const r = mul(mul(mul(rx(cam.down), ry(cam.side)), ry(yawDeg)), rx(pitchDeg));
  const out = new Array<number>(16).fill(0);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) out[4 * j + i] = r[i][j];
  out[15] = 1;
  return out;
}
