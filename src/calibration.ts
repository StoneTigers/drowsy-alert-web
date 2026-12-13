import type { Config } from './config';
import { median } from './metrics';
import type { Calibration, Sample } from './types';

export type CalibrationResult =
  | { ok: true; calibration: Calibration }
  | { ok: false; reason: 'no-face' | 'eyes-closed' | 'too-few' };


/** 보정 구간의 샘플로 평소 눈 뜬 정도와 고개 각도를 구한다. 중앙값이라 깜빡임 몇 번은 영향이 거의 없다. */
export function computeCalibration(samples: readonly Sample[], cfg: Config): CalibrationResult {
  if (samples.length < cfg.calibration.minSamples) return { ok: false, reason: 'too-few' };
  const faces = samples.filter((s) => s.faceFound && s.ear !== undefined);
  if (faces.length / samples.length < cfg.calibration.minFaceRatio) {
    return { ok: false, reason: 'no-face' };
  }
  const openEAR = median(faces.map((s) => s.ear as number));
  if (!(openEAR >= cfg.calibration.minOpenEAR)) return { ok: false, reason: 'eyes-closed' };
  const pitches = faces.filter((s) => s.pitchDeg !== undefined).map((s) => s.pitchDeg as number);
  const blinks = faces.filter((s) => s.blink !== undefined).map((s) => s.blink as number);
  return {
    ok: true,
    calibration: {
      openEAR,
      basePitch: pitches.length ? median(pitches) : 0,
      baseBlink: blinks.length ? median(blinks) : 0,
    },
  };
}
