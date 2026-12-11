// 운전 중 일어날 수 있는 고개/시선 상황을 한 건씩: 이벤트뿐 아니라 "화면에 뜨는 상태"까지 확인한다.
// (이전 테스트는 이벤트만 봐서, 고개를 숙이고 있는데 화면이 '정상'인 구간을 못 잡았다)
import { describe, expect, it } from 'vitest';
import { makeConfig } from '../src/config';
import { initialState, statusOf, step } from '../src/detector';
import type { DetectorEvent, Sample, Status } from '../src/types';
import { CAL, CLOSED, timeline, type Segment } from './helpers';

const cfg = makeConfig();

/** 시간열을 돌려 이벤트와 프레임별 화면 상태를 얻는다 */
function play(samples: Sample[], cal = CAL) {
  let st = initialState();
  const events: DetectorEvent[] = [];
  const status: { t: number; s: Status }[] = [];
  for (const x of samples) {
    const r = step(st, x, cal, cfg);
    st = r.state;
    events.push(...r.events);
    status.push({ t: x.t, s: statusOf(st, x.t, cfg) });
  }
  return { events, types: events.map((e) => e.type), status };
}
const statusAt = (r: ReturnType<typeof play>, t: number) => [...r.status].reverse().find((x) => x.t <= t)!.s;
/** 구간 i가 시작하는 시각 (timeline 기본 시작 1000ms) */
const startOf = (segs: Segment[], i: number) => 1000 + segs.slice(0, i).reduce((a, s) => a + s.ms, 0);
/** 천천히 기우는 구간: from → to 도를 ms 동안 steps 단계로 */
const ramp = (from: number, to: number, ms: number, steps = 10, extra: Partial<Segment> = {}): Segment[] =>
  Array.from({ length: steps }, (_, i) => ({ ms: ms / steps, pitchDeg: from + ((to - from) * (i + 1)) / steps, ...extra }));

describe('고개가 숙여진 동안 화면이 정상이면 안 된다', () => {
  it('14도 숙인 채 유지 → 1초 뒤 화면 "고개 기울어짐" + 작은 소리, 3초 뒤 큰 경보', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 5000, pitchDeg: 14 }];
    const r = play(timeline(segs));
    const t0 = startOf(segs, 1);
    expect(statusAt(r, t0 + 900)).toBe('normal');
    expect(statusAt(r, t0 + 1100)).toBe('nod');
    expect(r.types).toContain('NOD_NOTICE');
    const alarm = r.events.find((e) => e.type === 'ALARM_START')!;
    expect(alarm).toMatchObject({ reason: 'nod' });
    expect(alarm.t - t0).toBeGreaterThanOrEqual(3000);
    expect(alarm.t - t0).toBeLessThan(3000 + 34);
    expect(statusAt(r, t0 + 4000)).toBe('alarm');
  });

  it('고개가 2초에 걸쳐 천천히 30도까지 떨어짐 → 큰 경보 (16도 넘고 1초)', () => {
    const segs: Segment[] = [{ ms: 2000 }, ...ramp(0, 30, 2000), { ms: 2000, pitchDeg: 30 }];
    const r = play(timeline(segs));
    expect(r.types).toContain('ALARM_START');
    const t20 = startOf(segs, 1) + (2000 * 16) / 30 - 200; // 16도 지나는 대략의 시각
    const alarm = r.events.find((e) => e.type === 'ALARM_START')!;
    expect(alarm.t - t20).toBeLessThan(1400);
  });

  it('5초에 걸쳐 아주 천천히 15도까지 처짐 → 화면이 정상으로 남지 않는다', () => {
    const segs: Segment[] = [{ ms: 2000 }, ...ramp(0, 15, 5000, 25), { ms: 4000, pitchDeg: 15 }];
    const r = play(timeline(segs));
    expect(r.types).toContain('ALARM_START');
    expect(statusAt(r, startOf(segs, 26) + 3900)).toBe('alarm');
  });

  it('뒤로 젖혀짐 14도 유지(입 벌리고 조는 자세) → 주의, 3초 뒤 경보', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: -14 }]));
    expect(r.types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });

  it('숙였다가 들면 원래대로: 상태 정상, 경보 해제', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 4000, pitchDeg: 14 }, { ms: 2000 }];
    const r = play(timeline(segs));
    expect(r.types).toEqual(['NOD_NOTICE', 'ALARM_START', 'ALARM_STOP']);
    expect(statusAt(r, startOf(segs, 2) + 100)).toBe('normal');
  });

  it('숙인 채 각도가 11~17도 사이에서 흔들려도 주의가 풀렸다 켜졌다 하지 않는다', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 12; i++) segs.push({ ms: 150, pitchDeg: i % 2 ? 11 : 17 });
    const r = play(timeline(segs));
    expect(r.types.filter((x) => x === 'NOD_NOTICE').length).toBe(1);
  });

  it('16도 이상과 12~16도를 오가며 숙임 → 큰 경보', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 10; i++) segs.push({ ms: 200, pitchDeg: i % 2 ? 13 : 19 });
    expect(play(timeline(segs)).types).toContain('ALARM_START');
  });

  it('숙인 채 얼굴을 놓쳐도(1초 안) 화면은 정상이 아니다', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 1500, pitchDeg: 14 }, { ms: 1000, face: false }];
    const r = play(timeline(segs));
    expect(statusAt(r, startOf(segs, 2) + 900)).not.toBe('normal');
  });

  it('숙이면서 눈도 감김 → 눈 경보가 먼저(1초)', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1500, pitchDeg: 14, ear: CLOSED }]));
    expect(r.events.find((e) => e.type === 'ALARM_START')).toMatchObject({ reason: 'eyes' });
  });
});

describe('측정 각도가 실제보다 작게 나오는 것 감안 (실제 15도 → 측정 11도, 25도 → 20도)', () => {
  it('측정 11도(실제 약 15도) 유지 → 1초 뒤 주의, 3초 뒤 경보', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 11 }])).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });
  it('측정 17도(실제 약 22도) 1.2초 → 큰 경보 (예전 20도 기준이면 끝까지 정상)', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1200, pitchDeg: 17 }, { ms: 1000 }]));
    expect(r.types).toContain('ALARM_START');
    expect(r.events.find((e) => e.type === 'ALARM_START')).toMatchObject({ reason: 'nod' });
  });
  it('측정 8도(실제 약 10도, 평소 자세 흔들림 범위) 계속 → 아무 일 없음', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 10000, pitchDeg: 8 }])).types).toEqual([]);
  });
});

describe('꾸벅꾸벅 (짧게 떨어졌다 번쩍 듦)', () => {
  it('0.6초 꾸벅 1번 → 아무 일 없음', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 600, pitchDeg: 30 }, { ms: 3000 }])).types).toEqual([]);
  });
  it('0.6초 꾸벅이 60초 안에 2번 → 휴식 권고', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 600, pitchDeg: 30 }, { ms: 20000 }, { ms: 600, pitchDeg: 28 }, { ms: 2000 }]));
    expect(r.types).toEqual(['BREAK_SUGGEST']);
  });
  it('과속방지턱 흔들림(0.2초 튐) 여러 번 → 아무 일 없음', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 6; i++) segs.push({ ms: 200, pitchDeg: 25 }, { ms: 3000 });
    expect(play(timeline(segs)).types).toEqual([]);
  });
});

describe('평범한 운전 동작은 경보하지 않는다', () => {
  it('계기판 확인: 고개 6도 0.8초', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 800, pitchDeg: 6 }, { ms: 2000 }])).types).toEqual([]);
  });
  it('사이드미러 확인(고개 각도 거의 그대로)', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 1500, pitchDeg: 4 }, { ms: 2000 }])).types).toEqual([]);
  });
  it('각도 흔들림 ±5도가 계속 → 아무 일 없음', () => {
    const segs: Segment[] = [{ ms: 1000 }];
    for (let i = 0; i < 200; i++) segs.push({ ms: 100, pitchDeg: Math.sin(i) * 5 });
    expect(play(timeline(segs)).types).toEqual([]);
  });
  it('보정 때 이미 10도 숙여 있었고 그대로 운전 → 아무 일 없음', () => {
    expect(play(timeline([{ ms: 20000, pitchDeg: 10 }]), { ...CAL, basePitch: 10 }).types).toEqual([]);
  });
  it('보정 때 10도 숙여 있었고 거기서 15도 더 숙임 → 경보', () => {
    const r = play(timeline([{ ms: 2000, pitchDeg: 10 }, { ms: 4000, pitchDeg: 25 }]), { ...CAL, basePitch: 10 });
    expect(r.types).toContain('ALARM_START');
  });
  it('각도 값이 가끔 빠져도(행렬 없음) 타이머가 흐트러지지 않는다', () => {
    const s = timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 14 }]).map((x, i) => (i % 3 === 0 ? { ...x, pitchDeg: undefined } : x));
    expect(play(s).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });
});

describe('프레임 간격이 달라도 결과가 같다', () => {
  for (const iv of [30, 66, 150]) {
    it(`${iv}ms 간격: 14도 4초 → 주의 후 경보`, () => {
      expect(play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 14 }], iv)).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
    });
  }
});
