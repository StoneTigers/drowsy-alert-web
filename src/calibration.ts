import type { Config } from './config';
import { median, medianRotation } from './metrics';
import type { Calibration, Sample } from './types';

export type CalibrationResult =
  | { ok: true; calibration: Calibration }
  | { ok: false; reason: 'no-face' | 'eyes-closed' | 'too-few' };

export const CALIBRATION_MESSAGE: Record<'no-face' | 'eyes-closed' | 'too-few', string> = {
  'no-face': '얼굴이 잘 안 보여요. 카메라 정면에 얼굴이 보이게 해 주세요.',
  'eyes-closed': '눈이 감긴 것 같아요. 평소처럼 눈을 뜨고 다시 해 주세요.',
  'too-few': '측정이 부족해요. 다시 해 주세요.',
};

function medianOf(faces: readonly Sample[], key: 'smile' | 'jawOpen', as: 'baseSmile' | 'baseJaw') {
  const xs = faces.map((s) => s[key]).filter((x): x is number => x !== undefined);
  return xs.length ? { [as]: median(xs) } : {};
}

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
  const rots = faces.filter((s) => s.rot !== undefined).map((s) => s.rot as number[]);
  const blinks = faces.filter((s) => s.blink !== undefined).map((s) => s.blink as number);
  return {
    ok: true,
    calibration: {
      openEAR,
      basePitch: pitches.length ? median(pitches) : 0,
      baseBlink: blinks.length ? median(blinks) : 0,
      ...medianOf(faces, 'smile', 'baseSmile'),
      ...medianOf(faces, 'jawOpen', 'baseJaw'),
      ...(rots.length ? { baseRot: medianRotation(rots) } : {}),
    },
  };
}
