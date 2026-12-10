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

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
