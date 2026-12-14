// 순수 함수: 랜드마크 → EAR, 변환 행렬 → pitch

export interface Point {
  x: number;
  y: number;
}

/** MediaPipe 478점 기준 눈 6점 (p1..p6) */
export const RIGHT_EYE = [33, 160, 158, 133, 153, 144] as const;
export const LEFT_EYE = [362, 385, 387, 263, 373, 380] as const;

function dist(a: Point, b: Point, w: number, h: number): number {
  return Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
}

/** EAR = (|p2-p6| + |p3-p5|) / (2 × |p1-p4|). 정규화 좌표에 영상 크기를 곱해 비율 왜곡을 막는다. */
export function eyeAspectRatio(
  lm: readonly Point[],
  idx: readonly number[],
  w: number,
  h: number,
): number {
  const [p1, p2, p3, p4, p5, p6] = idx.map((i) => lm[i]);
  const horiz = dist(p1, p4, w, h);
  if (horiz === 0) return 0;
  return (dist(p2, p6, w, h) + dist(p3, p5, w, h)) / (2 * horiz);
}

/** 두 눈 중 더 감긴 쪽 */
export function minEAR(lm: readonly Point[], w: number, h: number): number {
  return Math.min(eyeAspectRatio(lm, RIGHT_EYE, w, h), eyeAspectRatio(lm, LEFT_EYE, w, h));
}

export function averageEAR(lm: readonly Point[], w: number, h: number): number {
  return (eyeAspectRatio(lm, RIGHT_EYE, w, h) + eyeAspectRatio(lm, LEFT_EYE, w, h)) / 2;
}

/**
 * 4x4 얼굴 변환 행렬(열 우선, MediaPipe 형식)에서 x축 회전(pitch)을 도 단위로.
 * 판정은 보정값과의 차이의 절대값으로 하므로 부호가 틀려도 동작한다.
 */
export function pitchFromMatrix(m: ArrayLike<number>): number {
  // r21 = m[6], r22 = m[10]
  return (Math.atan2(m[6], m[10]) * 180) / Math.PI;
}

type Vec3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm(v: readonly number[]): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
const DEG = 180 / Math.PI;

/** 4x4 변환 행렬(열 우선)에서 얼굴 x·y·z 축 단위벡터 9개를 뽑는다 (크기 성분은 지운다) */
export function rotationFromMatrix(m: ArrayLike<number>): number[] {
  return [0, 1, 2].flatMap((j) => norm([m[4 * j], m[4 * j + 1], m[4 * j + 2]]));
}

/**
 * 보정 때 자세(base) 기준으로 지금 고개가 얼마나 앞뒤로 숙였나(pitch), 좌우로 돌렸나(yaw).
 * pitch = 얼굴 정면 방향이 보정 때 '수평면'에서 위아래로 벗어난 각도.
 * 고개를 좌우로만 돌리면 정면 방향이 수평면 안에서 돌기 때문에 pitch는 0으로 남는다.
 * 카메라가 비스듬히(옆·아래) 있어도 보정 자세 기준이라 영향이 없다.
 */
export function headAngles(base: readonly number[], rot: readonly number[]): { pitchDeg: number; yawDeg: number } {
  const bx = base.slice(0, 3);
  const by = base.slice(3, 6);
  const bz = base.slice(6, 9);
  const f = rot.slice(6, 9);
  const up = Math.max(-1, Math.min(1, dot(by, f)));
  return { pitchDeg: Math.asin(up) * DEG, yawDeg: Math.atan2(dot(bx, f), dot(bz, f)) * DEG };
}

/** 여러 프레임의 얼굴 방향 → 대표 방향 (성분별 중앙값을 다시 직교화). 깜빡임처럼 튀는 몇 프레임은 영향이 거의 없다 */
export function medianRotation(rots: readonly (readonly number[])[]): number[] {
  const m = Array.from({ length: 9 }, (_, i) => median(rots.map((r) => r[i])));
  const z = norm(m.slice(6, 9));
  const yRaw = m.slice(3, 6);
  const k = dot(yRaw, z);
  const y = norm([yRaw[0] - k * z[0], yRaw[1] - k * z[1], yRaw[2] - k * z[2]]);
  const x: Vec3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return [...x, ...y, ...z];
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
