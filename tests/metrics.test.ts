import { describe, expect, it } from 'vitest';
import { eyeAspectRatio, median, pitchFromMatrix, RIGHT_EYE } from '../src/metrics';

function eye(openness: number) {
  // p1(왼끝) p2 p3(위) p4(오른끝) p5 p6(아래)
  const lm = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const [i1, i2, i3, i4, i5, i6] = RIGHT_EYE;
  lm[i1] = { x: 0, y: 0 };
  lm[i4] = { x: 1, y: 0 };
  lm[i2] = { x: 0.33, y: -openness / 2 };
  lm[i3] = { x: 0.66, y: -openness / 2 };
  lm[i5] = { x: 0.66, y: openness / 2 };
  lm[i6] = { x: 0.33, y: openness / 2 };
  return lm;
}

describe('metrics', () => {
  it('EAR은 눈 높이/너비 비율', () => {
    expect(eyeAspectRatio(eye(0.3), RIGHT_EYE, 1, 1)).toBeCloseTo(0.3);
    expect(eyeAspectRatio(eye(0), RIGHT_EYE, 1, 1)).toBeCloseTo(0);
  });
  it('영상 비율(가로/세로)을 반영한다', () => {
    // 정규화 좌표에서 세로가 2배 길면 EAR도 2배
    expect(eyeAspectRatio(eye(0.3), RIGHT_EYE, 1, 2)).toBeCloseTo(0.6);
  });
  it('너비 0이면 0', () => {
    const lm = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
    expect(eyeAspectRatio(lm, RIGHT_EYE, 1, 1)).toBe(0);
  });
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
  it('pitch: 단위행렬은 0도, x축 30도 회전은 ±30도', () => {
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(pitchFromMatrix(I)).toBeCloseTo(0);
    const a = (30 * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    // 열 우선: col0=(1,0,0) col1=(0,c,s) col2=(0,-s,c)
    const R = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
    expect(Math.abs(pitchFromMatrix(R))).toBeCloseTo(30);
  });
});
