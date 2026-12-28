// 실제 차에서 써 본 뒤 나온 문제 (2026-12-28 사용자 보고)를 그대로 재현한다.
// 1) "쉬어 가세요"가 뜬 뒤로 알람이 계속 울린다  2) 차에서 내려 얼굴이 화면을 벗어나면 알람이 계속 울린다
import { describe, expect, it } from 'vitest';
import { makeConfig, type Config } from '../src/config';
import { initialState, isWatching, statusOf, step } from '../src/detector';
import type { DetectorEvent, Sample, Status } from '../src/types';
import { CAL, CLOSED, OPEN } from './helpers';

const calm = makeConfig('normal', 'calm');
const careful = makeConfig('normal', 'careful');
const alarms = (types: string[]) => types.filter((x) => x === 'ALARM_START').length;

interface Seg {
  ms: number;
  ear?: number;
  earMin?: number;
  blink?: number;
  pitchDeg?: number;
  lookDown?: number;
  faceY?: number;
  faceX?: number;
  face?: boolean;
}

function line(segs: Seg[], intervalMs = 33, start = 1000): Sample[] {
  const out: Sample[] = [];
  let t = start;
  for (const g of segs) {
    const end = t + g.ms;
    for (; t < end; t += intervalMs) {
      if (g.face === false) {
        out.push({ t, faceFound: false });
        continue;
      }
      const ear = g.ear ?? OPEN;
      out.push({
        t,
        faceFound: true,
        ear,
        earMin: g.earMin ?? ear * 0.95,
        blink: g.blink ?? 0.05,
        pitchDeg: g.pitchDeg ?? 0,
        faceY: g.faceY ?? 0.5,
        faceX: g.faceX ?? 0.5,
        lookDown: g.lookDown ?? 0.1,
        smile: 0.05,
        jawOpen: 0.03,
      });
    }
  }
  return out;
}

function play(samples: Sample[], cfg: Config) {
  let st = initialState();
  const events: DetectorEvent[] = [];
  const status: { t: number; s: Status }[] = [];
  /** 큰 경보가 켜져 있던 시간 합계 (ms) */
  let alarmMs = 0;
  let watchMs = 0;
  let prevT = samples[0].t;
  for (const x of samples) {
    const r = step(st, x, CAL, cfg);
    st = r.state;
    events.push(...r.events);
    status.push({ t: x.t, s: statusOf(st, x.t, cfg) });
    if (st.alarmOn) alarmMs += x.t - prevT;
    if (isWatching(st, x.t)) watchMs += x.t - prevT;
    prevT = x.t;
  }
  return { events, types: events.map((e) => e.type), status, alarmMs, watchMs, state: st, end: prevT };
}

const SOUNDS = ['ALARM_START', 'SOFT_BEEP', 'NOD_NOTICE', 'HEAD_DROP_NOTICE', 'BREAK_SUGGEST', 'FACE_LOST_NOTICE', 'HALF_CLOSED_NOTICE'];
const sounds = (types: string[]) => types.filter((x) => SOUNDS.includes(x));

const open = (ms: number, extra: Partial<Seg> = {}): Seg => ({ ms, ...extra });
const shut = (ms: number, extra: Partial<Seg> = {}): Seg => ({ ms, ear: CLOSED, blink: 0.85, ...extra });
/** 보통 깜빡임을 섞은 구간. rest = 평소 눈 열림(보정 때보다 조금 가늘어진 피곤한 눈은 0.21 = 평소의 70%) */
const drive = (ms: number, rest: Partial<Seg> = {}): Seg[] => {
  const n = Math.ceil(ms / 4000);
  const h = (ms / n - 150) / 2;
  return Array.from({ length: n }, () => [open(h, rest), shut(150), open(h, rest)]).flat();
};
/** 느린 깜빡임 4번(0.6초) → 휴식 권고 */
const sleepy: Seg[] = Array.from({ length: 4 }, () => [...drive(8000), open(500), shut(600)]).flat();

describe('"쉬어 가세요"가 뜬 뒤로 알람이 계속 울림', () => {
  // 원인 1: 졸려서 눈이 조금 가늘어진 채(평소의 65~74%)로 깜빡이면, 살피는 3분 동안은 '아직 안 떴다'고 보고 감김이 끝없이 이어졌다
  it('피곤해서 눈이 조금 가늘어진 채(평소의 70%) 5분 더 운전해도 울리지 않는다 (전: 큰 경보가 5분 내내)', () => {
    const tired = { ear: 0.21, blink: 0.3 };
    const r = play(line([open(3000), ...sleepy, open(500), ...drive(300_000, tired)], 66), calm);
    expect(r.types).toContain('BREAK_SUGGEST');
    expect(r.watchMs).toBeGreaterThan(60_000); // 살피는 상태였는데도
    expect(alarms(r.types)).toBe(0);
    expect(r.alarmMs).toBe(0);
    expect(sounds(r.types)).toEqual(['BREAK_SUGGEST']);
  });

  // 원인 2: 살피는 3분 동안 깨어 있는 행동(내비 보기, 잠깐 얼굴 안 보임, 고개 숙임)에도 꼼꼼 기준으로 울렸다
  it('그 뒤 5분 동안 평소처럼 운전(내비 2초, 얼굴 4초 안 보임, 고개 13도 2초)해도 울리지 않는다 (전: 큰 경보 7번, 작은 소리 8번)', () => {
    const acts: Seg[][] = [
      [open(2000, { pitchDeg: 11, ear: 0.18, blink: 0.45, lookDown: 0.65 })],
      [{ ms: 4000, face: false }],
      [open(2000, { pitchDeg: 13 })],
    ];
    const segs = [open(3000), ...sleepy, ...Array.from({ length: 15 }, (_, i) => [...drive(20_000), ...acts[i % 3]]).flat()];
    const r = play(line(segs, 66), calm);
    expect(sounds(r.types)).toEqual(['BREAK_SUGGEST']);
    // 같은 운전이 꼼꼼 모드에서는 여러 번 울린다 (꼼꼼 모드는 그대로)
    expect(alarms(play(line(segs, 66), careful).types)).toBeGreaterThanOrEqual(5);
  });

  it('살피는 중에도 진짜 감김은 잡는다: 1.2초 감김 → 큰 경보, 눈을 뜨면 0.3초 뒤 멈춤', () => {
    const r = play(line([open(3000), ...sleepy, ...drive(8000), open(500), shut(1200), open(3000)], 66), calm);
    expect(alarms(r.types)).toBe(1);
    expect(r.types).toContain('ALARM_STOP');
    expect(r.alarmMs).toBeLessThan(1000);
  });
});

describe('차에서 내릴 때 알람이 계속 울림', () => {
  const lost: Seg = { ms: 120_000, face: false };
  const exits: Record<string, Seg[]> = {
    '몸을 숙여 안전벨트를 풀고(고개 10도, 얼굴이 아래로) 옆으로 나감': [open(1200, { pitchDeg: 10, faceY: 0.62 }), open(400, { pitchDeg: 6, faceX: 0.2, faceY: 0.6 }), lost],
    '그냥 옆으로 나감': [open(400, { faceX: 0.12 }), lost],
    '폰을 거치대에서 뗌 (얼굴이 갑자기 안 보임)': [lost],
  };
  for (const [name, segs] of Object.entries(exits)) {
    for (const [label, pre] of [['평소', drive(20_000)], ['쉬어가기 안내 뒤', [...sleepy, ...drive(8000)]]] as const) {
      it(`${name} / ${label}: 5초에 작은 소리 한 번, 15초부터 "자리에 없음"으로 조용 (전: 큰 경보가 끝없이)`, () => {
        const r = play(line([open(3000), ...pre, ...segs], 66), calm);
        const tail = r.events.filter((e) => e.t > r.end - 121_000).map((e) => e.type);
        expect(sounds(tail)).toEqual(['FACE_LOST_NOTICE']);
        expect(r.alarmMs).toBe(0);
        expect(r.status.at(-1)!.s).toBe('away');
        expect(tail).toContain('AWAY');
      });
    }
  }

  // 못 가르는 경우: 옆이 아니라 아래로 숙이며 빠져나가면 졸다 고개가 떨어진 것과 같은 모양이다.
  it('[한계] 아래로 푹 숙이며 화면 밖으로 나가면 고개 떨어짐으로 본다: 큰 경보가 울리되 15초에 저절로 멈춘다', () => {
    const r = play(line([open(3000), ...drive(20_000), open(500, { pitchDeg: 15, faceY: 0.75 }), lost], 66), calm);
    const tail = r.events.filter((e) => e.t > r.end - 121_000).map((e) => e.type);
    expect(sounds(tail)).toEqual(['HEAD_DROP_NOTICE', 'ALARM_START']);
    expect(tail).toContain('ALARM_STOP');
    expect(r.alarmMs).toBeGreaterThan(11_000);
    expect(r.alarmMs).toBeLessThan(12_000); // 3.5초에 시작, 15초에 멈춤
    expect(r.status.at(-1)!.s).toBe('away');
  });

  it('눈을 감은 채 얼굴이 사라져도(감김 시간이 계속 흐르던 경보) 15초에 멈춘다', () => {
    const r = play(line([open(3000), shut(800), lost], 66), calm);
    expect(alarms(r.types)).toBe(1);
    expect(r.state.alarmOn).toBe(false);
    expect(r.alarmMs).toBeLessThan(15_000);
  });

  it('자리에 돌아오면 바로 다시 살핀다: 예전 감김이 이어져 울리지 않고, 새 감김은 1.3초에 잡는다', () => {
    const back = play(line([open(3000), shut(800), { ms: 60_000, face: false }, open(5000)], 66), calm);
    expect(back.types.filter((x) => x === 'FACE_BACK').length).toBe(1);
    expect(back.status.at(-1)!.s).toBe('normal');
    const again = play(line([open(3000), { ms: 60_000, face: false }, open(5000), shut(1600), open(2000)], 66), calm);
    expect(alarms(again.types)).toBe(1);
  });

  it('꼼꼼 모드는 예전 그대로: 얼굴이 안 보이면 3.5초부터 큰 경보가 이어진다', () => {
    const r = play(line([open(3000), lost], 66), careful);
    expect(r.state.alarmOn).toBe(true);
  });
});
