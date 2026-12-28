// 고개 앞뒤 부호: 실제 얼굴 방향 행렬로 '앞으로 숙임 = +'가 맞는지 확인한다.
// 값은 2026-12-28 MediaPipe 모델에 사진(정면)과 그 얼굴을 3D로 돌려 그린 사진을 넣어 얻은 방향과 같은 꼴로 만든다:
// 앞으로 숙이면 얼굴 정면(z축)이 아래(-y)로, 뒤로 젖히면 위(+y)로 향한다.
import { describe, expect, it } from 'vitest';
import { makeConfig } from '../src/config';
import { headOf, initialState, step } from '../src/detector';
import type { DetectorEvent, Sample } from '../src/types';
import { CAL, OPEN } from './helpers';

/** 얼굴을 x축(귀에서 귀)으로 deg만큼 돌린 방향. +면 정면이 아래로(앞으로 숙임) */
function rotOf(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  return [1, 0, 0, 0, Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a)];
}
const cal = { ...CAL, baseRot: rotOf(0) };
const sample = (t: number, deg: number): Sample => ({ t, faceFound: true, ear: OPEN, earMin: OPEN, blink: 0.05, rot: rotOf(deg), faceY: 0.5, faceX: 0.5 });

function runTilt(deg: number, mode: 'calm' | 'careful'): DetectorEvent[] {
  const cfg = makeConfig('normal', mode);
  let st = initialState();
  const ev: DetectorEvent[] = [];
  for (let t = 0; t < 12_000; t += 33) {
    const r = step(st, sample(t, t >= 3000 && t < 9000 ? deg : 0), cal, cfg);
    st = r.state;
    ev.push(...r.events);
  }
  return ev;
}

describe('고개 앞뒤 부호 (얼굴 방향 행렬 기준)', () => {
  it('앞으로 숙이면 +, 뒤로 젖히면 -', () => {
    expect(headOf(sample(0, 20), cal).pitch).toBeCloseTo(20, 5);
    expect(headOf(sample(0, -20), cal).pitch).toBeCloseTo(-20, 5);
  });

  it('편안 모드: 앞으로 25도 6초는 큰 경보, 뒤로 25도 6초는 아무 일 없음', () => {
    expect(runTilt(25, 'calm').map((e) => e.type)).toContain('ALARM_START');
    expect(runTilt(-25, 'calm')).toEqual([]);
  });

  it('꼼꼼 모드: 예전대로 앞뒤 둘 다 큰 경보', () => {
    expect(runTilt(25, 'careful').map((e) => e.type)).toContain('ALARM_START');
    expect(runTilt(-25, 'careful').map((e) => e.type)).toContain('ALARM_START');
  });
});
