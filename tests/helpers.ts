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
