import { describe, expect, it } from 'vitest';
import { makeConfig } from '../src/config';
import { initialState, perclos, run, step } from '../src/detector';
import { CAL, CLOSED, timeline, types } from './helpers';

const cfg = makeConfig();

describe('눈 감김 단계별 경보', () => {
  it('0.2초 깜빡임 → 이벤트 없음', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 200, ear: CLOSED }, { ms: 2000 }]), CAL, cfg);
    expect(ev).toEqual([]);
  });

  it('0.6초 느린 깜빡임 → 아무 반응 없음', () => {
    expect(run(timeline([{ ms: 2000 }, { ms: 600, ear: CLOSED }, { ms: 2000 }]), CAL, cfg)).toEqual([]);
  });

  it('0.8초 감김 → SOFT_BEEP 1번, 경보 없음', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 800, ear: CLOSED }, { ms: 2000 }]), CAL, cfg);
    expect(types(ev)).toEqual(['SOFT_BEEP']);
  });

  it('1.5초 감김 → SOFT_BEEP, ALARM_START(eyes), 눈 뜨고 0.3초 뒤 ALARM_STOP', () => {
    const s = timeline([{ ms: 2000 }, { ms: 1500, ear: CLOSED }, { ms: 2000 }]);
    const ev = run(s, CAL, cfg);
    expect(types(ev)).toEqual(['SOFT_BEEP', 'ALARM_START', 'ALARM_STOP']);
    const closeStart = s.find((x) => x.ear === CLOSED)!.t;
    const reopen = s.find((x) => x.t > closeStart && x.ear !== CLOSED)!.t;
    const [beep, start, stop] = ev;
    expect(beep.t - closeStart).toBeGreaterThanOrEqual(700);
    expect(beep.t - closeStart).toBeLessThan(700 + 34);
    expect(start.t - closeStart).toBeGreaterThanOrEqual(1000);
    expect(start.t - closeStart).toBeLessThan(1000 + 34);
    expect(start).toMatchObject({ reason: 'eyes' });
    expect(stop.t - reopen).toBeGreaterThanOrEqual(300);
    expect(stop.t - reopen).toBeLessThan(300 + 34);
  });

  it('blendshape만 감김을 알려도 감김으로 본다 (OR)', () => {
    const ev = run(timeline([{ ms: 1000 }, { ms: 1200, ear: 0.28, blink: 0.9 }, { ms: 1000 }]), CAL, cfg);
    expect(types(ev)).toContain('ALARM_START');
  });

  it('반쯤 뜬 상태(기준 사이)는 감김을 유지한다 (히스테리시스)', () => {
    // 0.3*0.65=0.195 미만 감김, 0.3*0.74=0.222 초과해야 뜸
    const ev = run(
      timeline([{ ms: 1000 }, { ms: 300, ear: CLOSED }, { ms: 900, ear: 0.21 }, { ms: 1000 }]),
      CAL,
      cfg,
    );
    expect(types(ev)).toContain('ALARM_START');
  });

  it('경보는 눈을 뜰 때까지 계속된다', () => {
    const ev = run(timeline([{ ms: 1000 }, { ms: 8000, ear: CLOSED }]), CAL, cfg);
    expect(types(ev)).toEqual(['SOFT_BEEP', 'ALARM_START']);
  });

  it('감긴 채 얼굴이 사라져도 감김 시간이 계속 흐른다', () => {
    const ev = run(timeline([{ ms: 1000 }, { ms: 300, ear: CLOSED }, { ms: 1500, face: false }]), CAL, cfg);
    expect(ev.find((e) => e.type === 'ALARM_START')).toMatchObject({ reason: 'eyes' });
  });
});

describe('프레임 간격에 상관없이 같은 결과', () => {
  for (const interval of [16, 33, 66, 100, 150]) {
    it(`${interval}ms 간격`, () => {
      const segs = [{ ms: 2000 }, { ms: 200, ear: CLOSED }, { ms: 1000 }, { ms: 600, ear: CLOSED }, { ms: 1000 }, { ms: 900, ear: CLOSED }, { ms: 1000 }, { ms: 1500, ear: CLOSED }, { ms: 2000 }];
      expect(types(run(timeline(segs, interval), CAL, cfg))).toEqual([
        'SOFT_BEEP',
        'SOFT_BEEP',
        'ALARM_START',
        'ALARM_STOP',
      ]);
    });
  }
});

describe('느린 깜빡임 누적', () => {
  const slow = (n: number, gap = 10_000) =>
    Array.from({ length: n }, () => [{ ms: 600, ear: CLOSED }, { ms: gap }]).flat();

  it('60초 안에 0.6초 깜빡임 4번 → BREAK_SUGGEST', () => {
    const ev = run(timeline([{ ms: 1000 }, ...slow(4)]), CAL, cfg);
    expect(types(ev)).toContain('BREAK_SUGGEST');
  });
  it('3번이면 아직 아님', () => {
    const ev = run(timeline([{ ms: 1000 }, ...slow(3)]), CAL, cfg);
    expect(types(ev)).not.toContain('BREAK_SUGGEST');
  });
  it('60초보다 띄엄띄엄이면 아님', () => {
    const ev = run(timeline([{ ms: 1000 }, ...slow(4, 25_000)], 50), CAL, cfg);
    expect(types(ev)).not.toContain('BREAK_SUGGEST');
  });
  it('2분 쿨다운 안에는 다시 안 띄운다', () => {
    const ev = run(timeline([{ ms: 1000 }, ...slow(8, 5000)], 50), CAL, cfg);
    expect(types(ev).filter((x) => x === 'BREAK_SUGGEST')).toHaveLength(1);
  });
  it('0.45초 깜빡임은 느린 깜빡임으로 세지 않는다', () => {
    const ev = run(timeline([{ ms: 1000 }, ...Array.from({ length: 6 }, () => [{ ms: 450, ear: CLOSED }, { ms: 5000 }]).flat()]), CAL, cfg);
    expect(ev).toEqual([]);
  });
  it('보통 깜빡임(0.2초)은 세지 않는다', () => {
    const fast = Array.from({ length: 20 }, () => [{ ms: 200, ear: CLOSED }, { ms: 2000 }]).flat();
    expect(run(timeline([{ ms: 1000 }, ...fast]), CAL, cfg)).toEqual([]);
  });
});

describe('고개 숙임', () => {
  it('25도 숙이고 1.2초 → ALARM_START(nod), 들면 STOP', () => {
    const ev = run(timeline([{ ms: 1000 }, { ms: 1200, pitchDeg: 25 }, { ms: 1000 }]), CAL, cfg);
    expect(types(ev)).toEqual(['ALARM_START', 'ALARM_STOP']);
    expect(ev[0]).toMatchObject({ reason: 'nod' });
  });
  it('0.6초 끄덕임은 무시', () => {
    expect(run(timeline([{ ms: 1000 }, { ms: 600, pitchDeg: 30 }, { ms: 1000 }]), CAL, cfg)).toEqual([]);
  });
  it('뒤로 젖혀져도(음수) 경보', () => {
    expect(types(run(timeline([{ ms: 1000 }, { ms: 1500, pitchDeg: -25 }]), CAL, cfg))).toEqual(['ALARM_START']);
  });
});

describe('얼굴 놓침', () => {
  it('2초 → 안내, 3.5초 → 경보, 돌아오면 해제', () => {
    const s = timeline([{ ms: 1000 }, { ms: 6000, face: false }, { ms: 1000 }]);
    const ev = run(s, CAL, cfg);
    const lastSeen = s[s.findIndex((x) => !x.faceFound) - 1].t;
    const start = ev.find((e) => e.type === 'ALARM_START')!;
    expect(start.t - lastSeen).toBeGreaterThanOrEqual(3500);
    expect(start.t - lastSeen).toBeLessThan(3500 + 34);
    expect(types(ev)).toEqual(['FACE_LOST_NOTICE', 'ALARM_START', 'FACE_BACK', 'ALARM_STOP']);
    expect(ev[1]).toMatchObject({ reason: 'face' });
  });
  it('3초 놓침은 안내만, 큰 경보 없음', () => {
    expect(types(run(timeline([{ ms: 1000 }, { ms: 3000, face: false }, { ms: 1000 }]), CAL, cfg))).toEqual(['FACE_LOST_NOTICE', 'FACE_BACK']);
  });
  it('1.5초 놓침은 조용', () => {
    expect(run(timeline([{ ms: 1000 }, { ms: 1500, face: false }, { ms: 1000 }]), CAL, cfg)).toEqual([]);
  });
  it('처음부터 얼굴이 없어도 2초 뒤 안내', () => {
    expect(types(run(timeline([{ ms: 2500, face: false }]), CAL, cfg))).toEqual(['FACE_LOST_NOTICE']);
  });
});

describe('PERCLOS', () => {
  it('60초 중 6초 감김 → 10%', () => {
    let st = initialState();
    for (const s of timeline([{ ms: 54_000 }, { ms: 6000, ear: CLOSED, blink: 0.05 }, { ms: 1 }], 50)) {
      st = step(st, s, CAL, cfg).state;
    }
    const last = 1000 + 60_000;
    expect(perclos(st, last, cfg)).toBeGreaterThan(0.09);
    expect(perclos(st, last, cfg)).toBeLessThan(0.11);
  });
});

describe('민감도', () => {
  it('민감할수록 덜 감긴 눈도 감김으로 본다', () => {
    const half = timeline([{ ms: 1000 }, { ms: 1500, ear: 0.22 }, { ms: 1000 }]); // 0.73배
    expect(types(run(half, CAL, makeConfig('high')))).toContain('ALARM_START');
    expect(types(run(half, CAL, makeConfig('normal')))).not.toContain('ALARM_START');
  });
});

describe('고개가 떨어지며 얼굴이 사라짐 → 작은 경보', () => {
  // 기존 얼굴 놓침 판정과 같이, 시간은 마지막으로 얼굴이 보인 프레임부터 잰다
  const lostAt = (s: { t: number; faceFound: boolean }[]) => s[s.findIndex((x) => !x.faceFound) - 1].t;

  it('고개를 숙이다(각도 증가) 얼굴을 놓치면 0.5초 만에 HEAD_DROP_NOTICE, 얼굴 안내는 따로 안 띄움', () => {
    const s = timeline([{ ms: 2000 }, { ms: 300, pitchDeg: 8 }, { ms: 300, pitchDeg: 14 }, { ms: 3000, face: false }, { ms: 1000 }]); // 3초 < 3.5초
    const ev = run(s, CAL, cfg);
    expect(types(ev)).toEqual(['HEAD_DROP_NOTICE', 'FACE_BACK']);
    expect(ev[0].t - lostAt(s)).toBeGreaterThanOrEqual(500);
    expect(ev[0].t - lostAt(s)).toBeLessThan(500 + 34);
  });

  it('얼굴이 화면 아래로 내려가다 사라지면 0.5초 만에 작은 경보', () => {
    const s = timeline([{ ms: 2000 }, { ms: 200, faceY: 0.6 }, { ms: 200, faceY: 0.7 }, { ms: 200, faceY: 0.8 }, { ms: 2000, face: false }]);
    const ev = run(s, CAL, cfg);
    expect(ev[0]).toMatchObject({ type: 'HEAD_DROP_NOTICE' });
    expect(ev[0].t - lostAt(s)).toBeLessThan(500 + 34);
  });

  it('눈이 감긴 직후 얼굴을 놓쳐도 0.5초 만에 작은 경보', () => {
    const s = timeline([{ ms: 2000 }, { ms: 200, ear: CLOSED }, { ms: 600, face: false }]);
    expect(types(run(s, CAL, cfg))).toEqual(['HEAD_DROP_NOTICE']);
  });

  it('숙인 채 3.5초 넘게 얼굴이 안 보이면 그때는 큰 경보(face)', () => {
    const s = timeline([{ ms: 2000 }, { ms: 400, pitchDeg: 14 }, { ms: 4000, face: false }]);
    expect(types(run(s, CAL, cfg))).toEqual(['HEAD_DROP_NOTICE', 'ALARM_START']);
  });

  it('정면에서 갑자기 사라지면(가림 등) 기존대로 2초 안내', () => {
    const s = timeline([{ ms: 2000 }, { ms: 3000, face: false }]);
    expect(types(run(s, CAL, cfg))).toEqual(['FACE_LOST_NOTICE']);
  });

  it('1초도 더 전의 숙임은 영향 없음', () => {
    const s = timeline([{ ms: 2000 }, { ms: 300, pitchDeg: 15 }, { ms: 1500 }, { ms: 1500, face: false }]);
    expect(run(s, CAL, cfg)).toEqual([]);
  });
});

describe('빠른 깜빡임(일부러 파르르)', () => {
  // 빠르게 깜빡이면 카메라/모델이 눈을 끝까지 뜬 모습을 못 잡는다: 뜬 순간도 평소의 60~70%, blink 값도 높게 남음
  const flutter = (ms: number, openEar = 0.2, openBlink = 0.6) => {
    const segs = [];
    for (let t = 0; t < ms; t += 200) segs.push({ ms: 100, ear: 0.07, blink: 0.85 }, { ms: 100, ear: openEar, blink: openBlink });
    return segs;
  };

  it('3초 동안 빠르게 깜빡여도 경보 없음', () => {
    expect(run(timeline([{ ms: 2000 }, ...flutter(3000), { ms: 2000 }]), CAL, cfg)).toEqual([]);
  });
  it('뜬 순간이 평소의 55%만 돼도 경보 없음', () => {
    expect(run(timeline([{ ms: 2000 }, ...flutter(3000, 0.165), { ms: 2000 }]), CAL, cfg)).toEqual([]);
  });
  it('프레임 간격 66ms에서도 경보 없음', () => {
    expect(run(timeline([{ ms: 2000 }, ...flutter(3000), { ms: 2000 }], 66), CAL, cfg)).toEqual([]);
  });
  it('빠른 깜빡임 뒤에 진짜로 1.5초 감으면 경보', () => {
    const ev = run(timeline([{ ms: 2000 }, ...flutter(2000), { ms: 1500, ear: 0.07, blink: 0.85 }, { ms: 1000 }]), CAL, cfg);
    expect(types(ev)).toContain('ALARM_START');
  });
  it('감긴 채 잡음(±0.02)이 있어도 감김 유지 → 경보', () => {
    const noisy = Array.from({ length: 15 }, (_, i) => ({ ms: 100, ear: i % 2 ? 0.09 : 0.06, blink: 0.85 }));
    expect(types(run(timeline([{ ms: 2000 }, ...noisy, { ms: 1000 }]), CAL, cfg))).toContain('ALARM_START');
  });
  it('반쯤 감긴 채(평소 50%) 계속 있으면 경보 (졸린 눈)', () => {
    expect(types(run(timeline([{ ms: 2000 }, { ms: 1500, ear: 0.15, blink: 0.3 }, { ms: 1000 }]), CAL, cfg))).toContain('ALARM_START');
  });
});

describe('놓침 보완 (실험에서 찾은 빈틈)', () => {
  it('눈꺼풀 파르르: 감김 0.4초 + 감김 기준 아래로 반쯤 뜸 0.25초 반복 → 경보', () => {
    const segs = [{ ms: 2000 }];
    for (let i = 0; i < 12; i++) segs.push({ ms: 400, ear: 0.08 } as never, { ms: 250, ear: 0.15 } as never);
    segs.push({ ms: 2000 });
    expect(types(run(timeline(segs), CAL, cfg))).toContain('ALARM_START');
  });

  it('보통 깜빡임 + 눈 확 뜸 봉우리 후 다시 감김은 새 깜빡임으로 센다 (기존 동작 유지)', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 600, ear: CLOSED }, { ms: 100, ear: 0.2 }, { ms: 600, ear: CLOSED }, { ms: 2000 }]), CAL, cfg);
    expect(types(ev)).not.toContain('ALARM_START');
  });

  it('한쪽 눈만 감김(평균은 기준 위, 더 감긴 쪽은 아주 낮음) 1.5초 → 경보', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 1500, ear: 0.21, earMin: 0.1 }, { ms: 2000 }]), CAL, cfg);
    expect(types(ev)).toEqual(['SOFT_BEEP', 'ALARM_START', 'ALARM_STOP']);
  });

  it('두 눈 약간 차이(자연스러운 좌우 차) → 반응 없음', () => {
    expect(run(timeline([{ ms: 8000, ear: 0.3, earMin: 0.26 }]), CAL, cfg)).toEqual([]);
  });

  it('반쯤 감긴 눈(평소의 70%)이 4초 유지 → HALF_CLOSED_NOTICE, 큰 경보는 아님', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 6000, ear: 0.21 }, { ms: 2000 }]), CAL, cfg);
    expect(types(ev)).toContain('HALF_CLOSED_NOTICE');
    expect(types(ev)).not.toContain('ALARM_START');
  });

  it('반쯤 감김 3초만 → 안내 없음', () => {
    expect(types(run(timeline([{ ms: 2000 }, { ms: 3000, ear: 0.21 }, { ms: 2000 }]), CAL, cfg))).not.toContain('HALF_CLOSED_NOTICE');
  });

  it('깜빡임이 잦아도(0.3초 감김 + 1초 뜸 반복) 반쯤 감김 안내 없음', () => {
    const segs = [{ ms: 1000 }];
    for (let i = 0; i < 10; i++) segs.push({ ms: 300, ear: CLOSED } as never, { ms: 1000 } as never);
    expect(types(run(timeline(segs), CAL, cfg))).not.toContain('HALF_CLOSED_NOTICE');
  });

  it('고개 각도가 바뀐 채 10초 지속(거치대 처짐) → RECAL_SUGGEST, 경보는 계속', () => {
    const ev = run(timeline([{ ms: 2000 }, { ms: 12000, pitchDeg: 25 }]), CAL, cfg);
    expect(types(ev)).toContain('RECAL_SUGGEST');
    expect(types(ev)).toContain('ALARM_START');
    expect(types(ev)).not.toContain('ALARM_STOP');
  });

  it('고개 숙임 3초 → 재보정 권유 없음', () => {
    expect(types(run(timeline([{ ms: 2000 }, { ms: 3000, pitchDeg: 25 }, { ms: 2000 }]), CAL, cfg))).not.toContain('RECAL_SUGGEST');
  });
});
