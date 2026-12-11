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
/** 눈 신호 안내(EYES_UNREADABLE)는 빼고: 합성 데이터에 깜빡임이 없는 긴 시나리오용 */
const alarmsOnly = (xs: string[]) => xs.filter((x) => x !== 'EYES_UNREADABLE');
/** 구간 시작 뒤 첫 샘플 시각 (샘플이 33ms 간격이라 구간 경계와 어긋남) */
const firstAt = (r: { status: { t: number }[] }, t: number) => r.status.find((x) => x.t >= t)!.t;
const statusAt = (r: ReturnType<typeof play>, t: number) => [...r.status].reverse().find((x) => x.t <= t)!.s;
/** 구간 i가 시작하는 시각 (timeline 기본 시작 1000ms) */
const startOf = (segs: Segment[], i: number) => 1000 + segs.slice(0, i).reduce((a, s) => a + s.ms, 0);
/** 천천히 기우는 구간: from → to 도를 ms 동안 steps 단계로 */
const ramp = (from: number, to: number, ms: number, steps = 10, extra: Partial<Segment> = {}): Segment[] =>
  Array.from({ length: steps }, (_, i) => ({ ms: ms / steps, pitchDeg: from + ((to - from) * (i + 1)) / steps, ...extra }));

describe('고개가 숙여진 동안 화면이 정상이면 안 된다', () => {
  it('11도 숙인 채 유지 → 1초 뒤 화면 "고개 기울어짐" + 작은 소리, 3초 뒤 큰 경보', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 5000, pitchDeg: 11 }];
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

  it('고개가 2초에 걸쳐 천천히 30도까지 떨어짐 → 큰 경보 (12도 넘고 1초)', () => {
    const segs: Segment[] = [{ ms: 2000 }, ...ramp(0, 30, 2000), { ms: 2000, pitchDeg: 30 }];
    const r = play(timeline(segs));
    expect(r.types).toContain('ALARM_START');
    const t20 = startOf(segs, 1) + (2000 * 12) / 30 - 200; // 12도 지나는 대략의 시각
    const alarm = r.events.find((e) => e.type === 'ALARM_START')!;
    expect(alarm.t - t20).toBeLessThan(1400);
  });

  it('5초에 걸쳐 아주 천천히 11도까지 처짐 → 화면이 정상으로 남지 않는다', () => {
    const segs: Segment[] = [{ ms: 2000 }, ...ramp(0, 11, 5000, 25), { ms: 4000, pitchDeg: 11 }];
    const r = play(timeline(segs));
    expect(r.types).toContain('ALARM_START');
    expect(statusAt(r, startOf(segs, 26) + 3900)).toBe('alarm');
  });

  it('뒤로 젖혀짐 11도 유지(입 벌리고 조는 자세) → 주의, 3초 뒤 경보', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: -11 }]));
    expect(r.types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });

  it('숙였다가 들면 원래대로: 상태 정상, 경보 해제', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 4000, pitchDeg: 11 }, { ms: 2000 }];
    const r = play(timeline(segs));
    expect(r.types).toEqual(['NOD_NOTICE', 'ALARM_START', 'ALARM_STOP']);
    expect(statusAt(r, startOf(segs, 2) + 100)).toBe('normal');
  });

  it('숙인 채 각도가 10~12도 사이에서 흔들려도 주의가 풀렸다 켜졌다 하지 않는다', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 12; i++) segs.push({ ms: 150, pitchDeg: i % 2 ? 8 : 11.5 });
    const r = play(timeline(segs));
    expect(r.types.filter((x) => x === 'NOD_NOTICE').length).toBe(1);
  });

  it('12도 이상과 9~12도를 오가며 숙임 → 큰 경보', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 10; i++) segs.push({ ms: 200, pitchDeg: i % 2 ? 10 : 15 });
    expect(play(timeline(segs)).types).toContain('ALARM_START');
  });

  it('숙인 채 얼굴을 놓쳐도(1초 안) 화면은 정상이 아니다', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 1500, pitchDeg: 11 }, { ms: 1000, face: false }];
    const r = play(timeline(segs));
    expect(statusAt(r, startOf(segs, 2) + 900)).not.toBe('normal');
  });

  it('숙이면서 눈도 감김 → 눈 경보가 먼저(1초)', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1500, pitchDeg: 11, ear: CLOSED }]));
    expect(r.events.find((e) => e.type === 'ALARM_START')).toMatchObject({ reason: 'eyes' });
  });
});

describe('측정 각도가 실제보다 작게 나오는 것 감안 (가장 작게 나오는 구도: 실제 15도 → 10, 20도 → 13)', () => {
  it('측정 11도(실제 약 15~17도) 유지 → 1초 뒤 주의, 3초 뒤 경보', () => {
    expect(play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 11 }])).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });
  it('측정 13도(카메라가 얼굴 아래일 때 실제 20도) 1.2초 → 큰 경보', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1200, pitchDeg: 13 }, { ms: 1000 }]));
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
    expect(alarmsOnly(r.types)).toEqual(['BREAK_SUGGEST']);
  });
  it('과속방지턱 흔들림(0.2초 튐) 여러 번 → 아무 일 없음', () => {
    const segs: Segment[] = [{ ms: 2000 }];
    for (let i = 0; i < 6; i++) segs.push({ ms: 200, pitchDeg: 25 }, { ms: 3000 });
    expect(alarmsOnly(play(timeline(segs)).types)).toEqual([]);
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
    expect(alarmsOnly(play(timeline(segs)).types)).toEqual([]);
  });
  it('보정 때 이미 10도 숙여 있었고 그대로 운전 → 아무 일 없음', () => {
    expect(play(timeline([{ ms: 20000, pitchDeg: 10 }]), { ...CAL, basePitch: 10 }).types).toEqual([]);
  });
  it('보정 때 10도 숙여 있었고 거기서 15도 더 숙임 → 경보', () => {
    const r = play(timeline([{ ms: 2000, pitchDeg: 10 }, { ms: 4000, pitchDeg: 25 }]), { ...CAL, basePitch: 10 });
    expect(r.types).toContain('ALARM_START');
  });
  it('각도 값이 가끔 빠져도(행렬 없음) 타이머가 흐트러지지 않는다', () => {
    const s = timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 11 }]).map((x, i) => (i % 3 === 0 ? { ...x, pitchDeg: undefined } : x));
    expect(play(s).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
  });
});

describe('프레임 간격이 달라도 결과가 같다', () => {
  for (const iv of [30, 66, 150]) {
    it(`${iv}ms 간격: 11도 4초 → 주의 후 경보`, () => {
      expect(play(timeline([{ ms: 2000 }, { ms: 4000, pitchDeg: 11 }], iv)).types).toEqual(['NOD_NOTICE', 'ALARM_START']);
    });
  }
});

describe('1초를 못 넘기는 감김이 반복 (0.9초 감김 + 0.5초 뜸)', () => {
  const rep = (n: number, closeMs = 900, openMs = 500): Segment[] =>
    Array.from({ length: n }, () => [{ ms: closeMs, ear: CLOSED }, { ms: openMs }]).flat();
  it('10초 안에 0.7초 넘는 감김 3번 → 큰 경보(eyes)', () => {
    const r = play(timeline([{ ms: 2000 }, ...rep(4)]));
    expect(r.events.find((e) => e.type === 'ALARM_START')).toMatchObject({ reason: 'eyes' });
  });
  it('반복되는 동안 경보가 꺼지지 않고, 눈을 2초 넘게 뜨고 있으면 꺼진다', () => {
    const s = timeline([{ ms: 2000 }, ...rep(8), { ms: 3000 }]);
    const r = play(s);
    expect(r.types.filter((x) => x === 'ALARM_START').length).toBe(1);
    const stop = r.events.find((e) => e.type === 'ALARM_STOP')!;
    const lastClosed = s.map((x) => x.ear).lastIndexOf(CLOSED);
    const lastOpen = s[lastClosed + 1].t; // 마지막 감김이 끝나고 눈 뜬 시각
    expect(stop.t - lastOpen).toBeGreaterThanOrEqual(2000);
    expect(stop.t - lastOpen).toBeLessThan(2000 + 34);
  });
  it('0.8초 감김 2번만 (10초 안) → 큰 경보 없음', () => {
    expect(play(timeline([{ ms: 2000 }, ...rep(2, 800, 1000), { ms: 3000 }])).types).not.toContain('ALARM_START');
  });
  it('0.8초 감김 3번이라도 띄엄띄엄(각 8초 간격) → 큰 경보 없음', () => {
    expect(play(timeline([{ ms: 2000 }, ...rep(3, 800, 8000)])).types).not.toContain('ALARM_START');
  });
  it('0.6초 느린 깜빡임 반복은 이 규칙에 안 걸린다 (휴식 권고만)', () => {
    expect(play(timeline([{ ms: 2000 }, ...rep(6, 600, 1000)])).types).not.toContain('ALARM_START');
  });
});

describe('계기판·내비 보려고 눈을 내리깔기 (시선 아래 + 눈이 반쯤만 작아짐)', () => {
  // 눈 열림 평소의 58% (감김 기준 65% 아래), 시선 아래(lookDown 0.7)
  const glance = (ms: number): Segment => ({ ms, ear: 0.3 * 0.58, lookDown: 0.7, blink: 0.4 });
  it('1.3초 → 큰 경보 없음 (작은 삑은 허용)', () => {
    const r = play(timeline([{ ms: 2000 }, glance(1300), { ms: 2000 }]));
    expect(r.types).not.toContain('ALARM_START');
  });
  it('1.7초 넘게 계속 → 큰 경보 (1.5초)', () => {
    const r = play(timeline([{ ms: 2000 }, glance(1700), { ms: 2000 }]));
    expect(r.types).toContain('ALARM_START');
  });
  it('시선이 아래여도 눈이 완전히 감기면(평소의 33%) 1초에 큰 경보 (놓치지 않기)', () => {
    const segs: Segment[] = [{ ms: 2000 }, { ms: 1200, ear: CLOSED, lookDown: 0.7 }];
    const r = play(timeline(segs));
    const a = r.events.find((e) => e.type === 'ALARM_START')!;
    expect(a.t - firstAt(r, startOf(segs, 1))).toBeLessThan(1000 + 34);
  });
  it('내리깔다가 중간에 완전히 감기면 그때부터 1초 기준', () => {
    const segs: Segment[] = [{ ms: 2000 }, glance(500), { ms: 700, ear: CLOSED, lookDown: 0.7 }];
    expect(play(timeline(segs)).types).toContain('ALARM_START');
  });
  it('시선 정보가 없으면 예전처럼 1초', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1300, ear: 0.3 * 0.58, blink: 0.4 }]));
    expect(r.types).toContain('ALARM_START');
  });
  it('시선이 정면(lookDown 낮음)인 반쯤 감김은 1초', () => {
    const r = play(timeline([{ ms: 2000 }, { ms: 1300, ear: 0.3 * 0.58, lookDown: 0.1, blink: 0.4 }]));
    expect(r.types).toContain('ALARM_START');
  });
});

describe('선글라스 (눈 신호가 전혀 안 변함)', () => {
  const sunglasses = (ms: number, extra: Partial<Segment> = {}): Segment => ({ ms, ear: 0.3, blink: 0.1, ...extra });
  it('20초 동안 깜빡임이 한 번도 안 보이면 화면 "눈이 잘 안 보여요"', () => {
    const r = play(timeline([sunglasses(21000)]));
    expect(r.types).toContain('EYES_UNREADABLE');
    expect(statusAt(r, 1000 + 21000 - 50)).toBe('noeyes');
  });
  it('보통 깜빡임이 있으면 그런 안내 없음', () => {
    const segs: Segment[] = [];
    for (let i = 0; i < 8; i++) segs.push({ ms: 4000 }, { ms: 150, ear: CLOSED });
    expect(play(timeline(segs)).types).not.toContain('EYES_UNREADABLE');
  });
  it('눈이 안 보이는 동안 고개 기울어짐은 1.5초에 큰 경보 (평소 3초)', () => {
    const segs: Segment[] = [sunglasses(21000), sunglasses(2000, { pitchDeg: 11 })];
    const r = play(timeline(segs));
    const a = r.events.find((e) => e.type === 'ALARM_START')!;
    expect(a).toMatchObject({ reason: 'nod' });
    expect(a.t - firstAt(r, startOf(segs, 1))).toBeLessThan(1500 + 34);
  });
  it('깜빡임이 다시 보이면 안내가 풀린다', () => {
    const segs: Segment[] = [sunglasses(21000), { ms: 150, ear: CLOSED }, { ms: 1000 }];
    const r = play(timeline(segs));
    expect(statusAt(r, startOf(segs, 2) + 900)).toBe('normal');
  });
});
