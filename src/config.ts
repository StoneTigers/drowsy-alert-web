// 모든 판정 기준값. PRD.md 6장과 숫자가 같아야 한다. 매직넘버는 여기에만.
export type Sensitivity = 'high' | 'normal' | 'low';

export const SENSITIVITY_LABEL: Record<Sensitivity, string> = {
  high: '민감',
  normal: '보통',
  low: '둔감',
};

export interface Config {
  calibration: {
    durationMs: number;
    minFaceRatio: number; // 얼굴이 잡힌 프레임 비율 하한
    minSamples: number;
    minOpenEAR: number; // 이보다 낮으면 눈을 감고 보정한 것으로 보고 다시
  };
  /** 감김: EAR < openEAR × closeRatio */
  closeRatio: number;
  /** 뜸 복귀: EAR > openEAR × reopenRatio (히스테리시스) */
  reopenRatio: number;
  /**
   * 빠른 깜빡임 처리: 감김 중 EAR이 감김 최저점보다 openEAR×riseRatio 이상 올라가고
   * openEAR×floorRatio 이상이면 "잠깐 떴다"로 보고 감김 시간을 새로 센다.
   * (빠르게 깜빡이면 모델이 끝까지 뜬 모습을 못 잡아 reopenRatio까지 안 올라간다)
   */
  flicker: { riseRatio: number; floorRatio: number; quickMs: number };
  /** blendshape eyeBlink 기준. 실제 기준은 max(이 값, 보정 평균 + blinkMargin) */
  blinkThreshold: number;
  blinkMargin: number;
  blinkThresholdMax: number;
  softBeepMs: number;
  alarmMs: number;
  reopenHoldMs: number;
  slowBlink: { minMs: number; maxMs: number; windowMs: number; count: number; cooldownMs: number };
  headNod: { deltaDeg: number; releaseDeg: number; holdMs: number };
  faceLost: { noticeMs: number; alarmMs: number };
  /** 고개가 떨어지는 징후 직후 얼굴을 놓치면 작은 경보 */
  headDrop: { noticeMs: number; windowMs: number; pitchDeg: number; faceYRise: number; edgeY: number };
  /** 한쪽 눈만 감김: 더 감긴 쪽 EAR < openEAR × closeRatio 이면 감김, > openEAR × reopenRatio 이어야 뜸 */
  oneEye: { closeRatio: number; reopenRatio: number };
  /** 반쯤 감긴 눈이 오래 유지되면 작은 안내 (큰 경보 아님) */
  halfClosed: { ratio: number; recoverRatio: number; recoverMs: number; holdMs: number; repeatMs: number };
  /** 고개 각도가 보정값에서 크게 벗어난 채 오래 가면 카메라 각도가 바뀐 것으로 보고 재보정 권유 */
  recalSuggestMs: number;
  perclosWindowMs: number;
}

const RATIOS: Record<Sensitivity, { close: number; reopen: number }> = {
  high: { close: 0.75, reopen: 0.82 },
  normal: { close: 0.65, reopen: 0.74 },
  low: { close: 0.58, reopen: 0.68 },
};

export function makeConfig(sensitivity: Sensitivity = 'normal'): Config {
  const r = RATIOS[sensitivity];
  return {
    calibration: { durationMs: 10_000, minFaceRatio: 0.6, minSamples: 20, minOpenEAR: 0.15 },
    closeRatio: r.close,
    reopenRatio: r.reopen,
    flicker: { riseRatio: 0.2, floorRatio: 0.5, quickMs: 300 },
    blinkThreshold: 0.5,
    blinkMargin: 0.2,
    blinkThresholdMax: 0.8,
    softBeepMs: 700,
    alarmMs: 1000,
    reopenHoldMs: 300,
    slowBlink: { minMs: 500, maxMs: 1000, windowMs: 60_000, count: 4, cooldownMs: 120_000 },
    headNod: { deltaDeg: 20, releaseDeg: 15, holdMs: 1000 },
    faceLost: { noticeMs: 2000, alarmMs: 3500 },
    headDrop: { noticeMs: 500, windowMs: 1000, pitchDeg: 10, faceYRise: 0.06, edgeY: 0.8 },
    oneEye: { closeRatio: 0.5, reopenRatio: 0.6 },
    halfClosed: { ratio: 0.8, recoverRatio: 0.88, recoverMs: 500, holdMs: 4000, repeatMs: 6000 },
    recalSuggestMs: 10_000,
    perclosWindowMs: 60_000,
  };
}
