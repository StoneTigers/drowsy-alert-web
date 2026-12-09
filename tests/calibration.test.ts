import { describe, expect, it } from 'vitest';
import { computeCalibration } from '../src/calibration';
import { makeConfig } from '../src/config';
import { timeline } from './helpers';

const cfg = makeConfig();

describe('calibration', () => {
  it('깜빡임이 섞여도 평소 EAR을 잡는다', () => {
    const s = timeline([
      { ms: 3000, ear: 0.3 },
      { ms: 200, ear: 0.08 },
      { ms: 3000, ear: 0.31 },
      { ms: 200, ear: 0.08 },
      { ms: 3600, ear: 0.29, pitchDeg: 5 },
    ]);
    const r = computeCalibration(s, cfg);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.calibration.openEAR).toBeGreaterThan(0.28);
      expect(r.calibration.openEAR).toBeLessThan(0.32);
    }
  });
  it('얼굴이 60% 미만이면 실패', () => {
    const s = timeline([{ ms: 5000 }, { ms: 5000, face: false }]);
    expect(computeCalibration(s, cfg)).toEqual({ ok: false, reason: 'no-face' });
  });
  it('눈을 감고 보정하면 실패', () => {
    const s = timeline([{ ms: 10000, ear: 0.1 }]);
    expect(computeCalibration(s, cfg)).toEqual({ ok: false, reason: 'eyes-closed' });
  });
  it('샘플이 너무 적으면 실패', () => {
    const s = timeline([{ ms: 300 }]);
    expect(computeCalibration(s, cfg)).toEqual({ ok: false, reason: 'too-few' });
  });
});
