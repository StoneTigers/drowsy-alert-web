import { describe, expect, it } from 'vitest';
import { eyeAspectRatio, headAngles, median, medianRotation, pitchFromMatrix, RIGHT_EYE, rotationFromMatrix } from '../src/metrics';
import { faceMatrix } from './helpers';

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

describe('고개 각도: 보정 자세 기준 (v0.9)', () => {
  const cam = { down: 25, side: 0 };
  const base = rotationFromMatrix(faceMatrix(0, 0, cam));

  it('예전 계산은 카메라가 얼굴 아래에 있을 때 고개를 옆으로만 돌려도 앞뒤 각도가 크게 변했다 (헛경보 원인)', () => {
    const old = Math.abs(pitchFromMatrix(faceMatrix(0, 60, cam)) - pitchFromMatrix(faceMatrix(0, 0, cam)));
    expect(old).toBeGreaterThan(12); // 큰 경보 기준(12도)을 넘었다
  });

  it('새 계산: 옆으로만 돌리면 앞뒤 각도는 0, 좌우 각도만 바뀐다', () => {
    for (const yaw of [-70, -45, -20, 20, 45, 70]) {
      const a = headAngles(base, rotationFromMatrix(faceMatrix(0, yaw, cam)));
      expect(Math.abs(a.pitchDeg)).toBeLessThan(0.01);
      expect(Math.abs(a.yawDeg)).toBeCloseTo(Math.abs(yaw), 5);
    }
  });

  it('옆으로 돌린 채 숙여도 숙인 각도는 그대로 잡힌다', () => {
    for (const yaw of [-40, 0, 40]) {
      const a = headAngles(base, rotationFromMatrix(faceMatrix(20, yaw, cam)));
      expect(Math.abs(a.pitchDeg)).toBeCloseTo(20, 5);
    }
  });

  it('폰이 비스듬히(옆 30도, 아래 20도) 있어도 숙인 각도는 그대로', () => {
    const c = { down: 20, side: -30 };
    const b = rotationFromMatrix(faceMatrix(0, 0, c));
    expect(Math.abs(headAngles(b, rotationFromMatrix(faceMatrix(15, 0, c))).pitchDeg)).toBeCloseTo(15, 5);
    expect(Math.abs(headAngles(b, rotationFromMatrix(faceMatrix(0, 0, c))).pitchDeg)).toBeLessThan(0.01);
  });

  it('보정 프레임 여러 개의 대표 방향은 튀는 몇 프레임에 끌려가지 않는다', () => {
    const rots = [
      ...Array.from({ length: 20 }, () => rotationFromMatrix(faceMatrix(0, 0, cam))),
      rotationFromMatrix(faceMatrix(30, 40, cam)),
      rotationFromMatrix(faceMatrix(-30, -40, cam)),
    ];
    const a = headAngles(medianRotation(rots), rotationFromMatrix(faceMatrix(0, 0, cam)));
    expect(Math.abs(a.pitchDeg)).toBeLessThan(0.5);
    expect(Math.abs(a.yawDeg)).toBeLessThan(0.5);
  });
});
