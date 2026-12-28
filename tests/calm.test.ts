// 편안 모드 (PRD 6.8): 졸지 않는 사람에게는 조용하고, 졸음 기미가 보이면 그때부터 꼼꼼히.
// 1) 깨어 있는 운전자가 흔히 하는 행동 한 건씩: 소리가 나는지 (예전 '꼼꼼' 기준과 나란히 비교)
// 2) 놓치면 안 되는 졸음: 편안 모드에서도 그대로 잡는지, 얼마나 늦어지는지
// 3) 졸음 기미가 보이면 예전 기준으로 돌아가는지
// 4) 깨어 있는 운전 30분을 통째로 돌려 소리 횟수를 전후 비교
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeConfig, type Config } from '../src/config';
import { initialState, isWatching, run, statusOf, step } from '../src/detector';
import type { Calibration, DetectorEvent, Sample, Status } from '../src/types';
import { CAL, CLOSED, OPEN } from './helpers';

const calm = makeConfig('normal', 'calm');
const careful = makeConfig('normal', 'careful');

interface Seg {
  ms: number;
  ear?: number;
  earMin?: number;
  blink?: number;
  pitchDeg?: number;
  lookDown?: number;
  smile?: number;
  jawOpen?: number;
  faceY?: number;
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
        lookDown: g.lookDown ?? 0.1,
        smile: g.smile ?? 0.05,
        jawOpen: g.jawOpen ?? 0.03,
      });
    }
  }
  return out;
}

function play(samples: Sample[], cfg: Config, cal: Calibration = CAL) {
  let st = initialState();
  const events: DetectorEvent[] = [];
  const status: { t: number; s: Status }[] = [];
  let watched = false;
  for (const x of samples) {
    const r = step(st, x, cal, cfg);
    st = r.state;
    events.push(...r.events);
    status.push({ t: x.t, s: statusOf(st, x.t, cfg) });
    watched ||= isWatching(st, x.t);
  }
  return { events, types: events.map((e) => e.type), status, watched, state: st };
}

/** 소리가 나는 이벤트 (화면만 바뀌는 건 빼고) */
const SOUNDS = ['ALARM_START', 'SOFT_BEEP', 'NOD_NOTICE', 'HEAD_DROP_NOTICE', 'BREAK_SUGGEST', 'FACE_LOST_NOTICE', 'HALF_CLOSED_NOTICE'];
const sounds = (types: string[]) => types.filter((x) => SOUNDS.includes(x));
const alarmAt = (events: DetectorEvent[]) => events.find((e) => e.type === 'ALARM_START')?.t;

const open = (ms: number, extra: Partial<Seg> = {}): Seg => ({ ms, ...extra });
const shut = (ms: number, extra: Partial<Seg> = {}): Seg => ({ ms, ear: CLOSED, blink: 0.85, ...extra });
/** 보통 깜빡임을 섞은 평소 구간 (4초마다 0.15초 깜빡임) */
const awake = (ms: number): Seg[] => Array.from({ length: Math.ceil(ms / 4000) }, () => { const h = (ms / Math.ceil(ms / 4000) - 150) / 2; return [open(h), shut(150), open(h)]; }).flat();

// ---- 깨어 있는 운전자가 흔히 하는 행동 ----
// 숫자는 평소 눈 열림(0.3) 대비. 고개 각도는 측정값.
const AWAKE: Record<string, Seg[]> = {
  '내비 2초 보기 (고개 11도 + 시선 아래, 눈이 평소의 60%)': [open(3000), open(2000, { pitchDeg: 11, ear: 0.18, blink: 0.45, lookDown: 0.65 }), open(3000)],
  '계기판 1.3초 (눈만 내리깔기, 평소의 57%)': [open(3000), open(1300, { ear: 0.17, blink: 0.5, lookDown: 0.7 }), open(3000)],
  '크게 웃기 3초 (눈이 평소의 50%로 가늘어짐)': [open(3000), open(3000, { ear: 0.15, blink: 0.55, smile: 0.75 }), open(3000)],
  '하품 3.5초 (그중 2초는 눈이 감김)': [open(3000), open(700, { jawOpen: 0.75 }), shut(2000, { jawOpen: 0.85 }), open(800, { jawOpen: 0.7 }), open(3000)],
  '햇빛에 찡그림 8초 (평소의 72%)': [open(3000), open(8000, { ear: 0.216, blink: 0.35 }), open(3000)],
  '음료 마시기 (고개 뒤로 14도 2.5초)': [open(3000), open(2500, { pitchDeg: -14 }), open(3000)],
  '신호등 올려다보기 (고개 11도 3초)': [open(3000), open(3000, { pitchDeg: -11 }), open(3000)],
  '어깨 너머 확인 (얼굴 2.5초 안 보임)': [open(3000), { ms: 2500, face: false }, open(3000)],
  '뒷좌석 돌아보기 (얼굴 4.5초 안 보임)': [open(3000), { ms: 4500, face: false }, open(3000)],
  '터널·역광 (얼굴 20초 안 보임)': [open(3000), { ms: 20_000, face: false }, open(3000)],
  '눈 비비기 2초 (한쪽 눈만 가려짐)': [open(3000), open(2000, { ear: 0.2, earMin: 0.1, blink: 0.3 }), open(3000)],
  '내비 흘끗 두 번 (고개 13도 0.7초씩, 눈 뜸)': [open(3000), open(700, { pitchDeg: 13 }), ...awake(15_000), open(1000), open(700, { pitchDeg: 13 }), open(3000)],
};

describe('깨어 있는 운전자의 평소 행동: 편안 모드에서는 소리가 나지 않는다', () => {
  for (const [name, segs] of Object.entries(AWAKE)) {
    it(name, () => {
      const before = sounds(play(line(segs), careful).types);
      const r = play(line(segs), calm);
      console.log(`  ${name}: 꼼꼼 ${JSON.stringify(before)} → 편안 ${JSON.stringify(sounds(r.types))}`);
      if (name.startsWith('터널')) {
        // 얼굴이 오래 안 보이면 큰 경보 대신 작은 소리 한 번 (5초). 조용히 넘어가지는 않는다
        expect(sounds(r.types)).toEqual(['FACE_LOST_NOTICE']);
      } else expect(sounds(r.types)).toEqual([]);
      // 이 행동들만으로는 '졸음 기미'로 넘어가지 않는다
      expect(r.watched).toBe(false);
    });
  }

  it('깜빡이는 순간 고개를 돌려 얼굴이 3초 안 보임 → 조용 (꼼꼼 모드는 "고개가 떨어졌어요" + 큰 경보)', () => {
    const segs = [open(3000), shut(100), { ms: 3000, face: false }, open(3000)];
    expect(sounds(play(line(segs), careful).types)).toEqual(['HEAD_DROP_NOTICE', 'ALARM_START']);
    expect(sounds(play(line(segs), calm).types)).toEqual([]);
  });

  it('얼굴이 안 보이면 2초에 화면에는 표시한다 (소리만 없음)', () => {
    const r = play(line([open(3000), { ms: 3000, face: false }, open(1000)]), calm);
    expect(r.status.find((x) => x.t >= 4000 + 2100)!.s).toBe('noface');
  });

  // 2026-12-28 사람: 차에서 내리면 계속 울림 → 15초 넘게 안 보이면 자리에 없는 것으로 보고 조용히 기다린다 (전: 1분마다 작은 소리)
  it('얼굴이 계속 안 보이면 작은 소리는 5초에 한 번뿐, 15초부터는 "자리에 없음"으로 조용히 기다린다', () => {
    const r = play(line([open(3000), { ms: 130_000, face: false }]), calm);
    expect(sounds(r.types)).toEqual(['FACE_LOST_NOTICE']);
    expect(r.status.at(-1)!.s).toBe('away');
  });
});

describe('[놓치면 안 됨] 편안 모드에서도 진짜 졸음은 잡는다', () => {
  const T0 = 4000; // 3초 뜬 뒤 시작
  const at = (segs: Seg[], cfg = calm) => {
    const a = alarmAt(play(line(segs), cfg).events);
    return a === undefined ? undefined : a - T0;
  };

  // 2026-12-25 사람이 "조금만 더 길게"라고 함 (1.3이라는 값은 Claude 제안): 졸음 기미가 없을 때는 완전한 감김 큰 경보를 1초 → 1.3초로 (꼼꼼 모드와 기미가 보인 뒤 3분은 1초 그대로)
  it('눈이 완전히 감김 1.8초 → 1.3초에 큰 경보 (꼼꼼 모드는 1초), 0.7초 작은 소리는 그대로', () => {
    const segs = [open(3000), shut(1800), open(2000)];
    expect(at(segs)).toBeGreaterThanOrEqual(1300);
    expect(at(segs)).toBeLessThanOrEqual(1370);
    expect(at(segs, careful)).toBeLessThanOrEqual(1070);
    const r = play(line(segs), calm);
    expect(sounds(r.types)).toEqual(['SOFT_BEEP', 'ALARM_START']);
    expect(r.events.find((e) => e.type === 'SOFT_BEEP')!.t - T0).toBeLessThanOrEqual(770);
  });

  it('1.15초 감김 → 큰 경보 없음(작은 소리만). 대신 강한 졸음 기미: 눈을 뜬 뒤부터 꼼꼼 모드', () => {
    const r = play(line([open(3000), shut(1150), open(3000)]), calm);
    expect(r.types).toEqual(['SOFT_BEEP', 'WATCH_START']);
    const watch = r.events.find((e) => e.type === 'WATCH_START')!.t;
    expect(watch - T0).toBeGreaterThanOrEqual(1150); // 감김 도중에 바뀌어 1초에 울리지 않는다
  });

  it('1.15초 감김이 한 번 있은 뒤에는 다음 감김이 1초에 울린다', () => {
    const segs = [open(3000), shut(1150), ...awake(8000), open(1000), shut(1500), open(2000)];
    const samples = line(segs);
    const t2 = line(segs.slice(0, -2)).at(-1)!.t + 33;
    const a = play(samples, calm).events.filter((e) => e.type === 'ALARM_START');
    expect(a.length).toBe(1);
    expect(a[0].t - t2).toBeLessThanOrEqual(1070);
  });

  it('1.15초 감김도 느린 깜빡임으로 센다: 1.15초 1번 + 0.6초 3번(60초 안) → 휴식 권고', () => {
    const slow = [...awake(8000), open(500), shut(600)];
    const r = play(line([open(3000), shut(1150), ...slow, ...slow, ...slow, open(3000)]), calm);
    expect(r.types).toContain('BREAK_SUGGEST');
    expect(r.types).not.toContain('ALARM_START');
  });

  it('표정값(blink)만 감김이라고 해도, 까닭(시선 아래·웃음)이 없으면 진짜 감김 기준(1.3초)', () => {
    expect(at([open(3000), open(1800, { ear: 0.25, blink: 0.9 }), open(2000)])).toBeLessThanOrEqual(1370);
  });

  it('고개를 숙이며 눈이 감김 → 1초 (고개 판정이 느슨해져도 눈이 먼저)', () => {
    expect(at([open(3000), shut(2000, { pitchDeg: 15 }), open(2000)])).toBeLessThanOrEqual(1070);
  });

  it('내리깔다가 완전히 감기면 그때부터 1.3초 기준', () => {
    const a = at([open(3000), open(800, { ear: 0.17, blink: 0.5, lookDown: 0.7 }), shut(1500, { lookDown: 0.7 }), open(2000)]);
    expect(a).toBeGreaterThanOrEqual(2100);
    expect(a).toBeLessThanOrEqual(2170);
  });

  it('웃는 얼굴이라도 눈이 완전히 감기면(평소의 30%) 진짜 감김 기준(1.3초)에 큰 경보', () => {
    const segs = [open(3000), open(2000, { ear: 0.09, blink: 0.8, smile: 0.75 }), open(2000)];
    expect(at(segs)).toBeLessThanOrEqual(1370);
  });

  it('입꼬리가 원래 올라간 얼굴(보정 때 smile 0.9)은 웃는 중으로 보지 않는다: 가늘어진 눈 3초 → 2.5초에 큰 경보', () => {
    const cal = { ...CAL, baseSmile: 0.9 };
    const segs = [open(3000, { smile: 0.92 }), open(3000, { ear: 0.15, blink: 0.4, smile: 0.93 }), open(2000, { smile: 0.92 })];
    const a = alarmAt(play(line(segs), calm, cal).events);
    expect(a! - T0).toBeLessThanOrEqual(2570);
  });

  it('시선 아래로 눈이 가늘어진 채(내리깔기) 계속 → 2.5초 큰 경보 (꼼꼼 모드는 1.5초)', () => {
    const segs = [open(3000), open(4000, { ear: 0.17, blink: 0.5, lookDown: 0.7 }), open(2000)];
    expect(sounds(play(line(segs), calm).types)).toEqual(['ALARM_START']);
    expect(at(segs)).toBeLessThanOrEqual(2570);
    expect(at(segs, careful)).toBeLessThanOrEqual(1570);
  });

  it('입 벌리고 눈 감김(하품처럼 보이는 졸음) 4초 → 2.5초에 큰 경보', () => {
    expect(at([open(3000), shut(4000, { jawOpen: 0.8 }), open(2000)])).toBeLessThanOrEqual(2570);
  });

  it('반쯤 감긴 눈(평소의 50%)이 계속 → 2.5초에 큰 경보 (꼼꼼 모드는 1초)', () => {
    expect(at([open(3000), open(4000, { ear: 0.15, blink: 0.3 }), open(2000)])).toBeLessThanOrEqual(2570);
  });

  it('한쪽 눈만 감김 4초 → 2.5초에 큰 경보 (꼼꼼 모드는 1초)', () => {
    expect(at([open(3000), open(4000, { ear: 0.21, earMin: 0.09, blink: 0.4 }), open(2000)])).toBeLessThanOrEqual(2570);
  });

  it('깜빡인 직후 내비를 2초 봐도 조용하다 (깜빡임이 진짜 감김 시간으로 이어지지 않음)', () => {
    const glance = open(2000, { pitchDeg: 8, ear: 0.18, blink: 0.45, lookDown: 0.65 });
    const r = play(line([open(3000), shut(150), open(60, { ear: 0.2, blink: 0.4 }), glance, shut(150), open(3000)]), calm);
    expect(sounds(r.types)).toEqual([]);
  });

  it('깜빡인 뒤 햇빛에 찡그린 눈(평소의 72%) 5초 → 조용 (꼼꼼 모드는 "계속 감김"으로 봐서 큰 경보)', () => {
    const segs = [open(3000), shut(150), open(5000, { ear: 0.216, blink: 0.35 }), open(3000)];
    expect(play(line(segs), careful).types).toContain('ALARM_START');
    expect(sounds(play(line(segs), calm).types)).toEqual([]);
  });

  // 2026-12-28 사람: "앞으로 고개 숙이는 건 엄청 예민하게 느껴지네? 각도도 그렇고 시간도 그렇고" → 눈 뜬 채 기운 것은 큰 경보 없음
  // (전: 13도 3.5초 작은 소리·5초 큰 경보, 11도 5초 큰 경보, 22도 1초 큰 경보)
  it('눈 뜬 채 고개 13도 유지(7초) → 소리도 화면 표시도 없음 (꼼꼼 모드는 1초에 큰 경보)', () => {
    const segs = [open(3000), open(7000, { pitchDeg: 13 }), open(2000)];
    const r = play(line(segs), calm);
    expect(sounds(r.types)).toEqual([]);
    expect(r.status.every((x) => x.s === 'normal')).toBe(true);
    expect(play(line(segs), careful).types).toContain('ALARM_START');
  });

  it('눈 뜬 채 고개 17도 유지 → 2초에 화면 표시, 6초에 작은 소리 한 번, 큰 경보 없음', () => {
    const r = play(line([open(3000), open(9000, { pitchDeg: 17 }), open(2000)]), calm);
    expect(sounds(r.types)).toEqual(['NOD_NOTICE']);
    expect(r.events.find((e) => e.type === 'NOD_NOTICE')!.t - T0).toBeGreaterThanOrEqual(6000);
    expect(r.events.find((e) => e.type === 'NOD_NOTICE')!.t - T0).toBeLessThanOrEqual(6070);
    expect(r.status.find((x) => x.t >= T0 + 1500)!.s).toBe('normal');
    expect(r.status.find((x) => x.t >= T0 + 2300)!.s).toBe('nod');
  });

  it('눈을 감은 채 고개가 13도 기울면 예전처럼 1초에 큰 경보', () => {
    expect(at([open(3000), shut(2500, { pitchDeg: 13 }), open(2000)])).toBeLessThanOrEqual(1070);
  });

  it('눈을 떴어도 고개가 푹(측정 22도) 떨어진 채 1.5초면 큰 경보 (전: 1초), 1.2초 만에 들면 조용', () => {
    const t = at([open(3000), open(3000, { pitchDeg: 22 }), open(2000)])!;
    expect(t).toBeGreaterThanOrEqual(1500);
    expect(t).toBeLessThanOrEqual(1570);
    expect(sounds(play(line([open(3000), open(1200, { pitchDeg: 22 }), open(2000)]), calm).types)).toEqual([]);
  });

  it('고개가 떨어지며 얼굴이 사라짐 → 0.5초 작은 경보, 3.5초 큰 경보 (예전과 같음)', () => {
    const segs = [open(3000), open(300, { pitchDeg: 15, faceY: 0.7 }), { ms: 5000, face: false }, open(2000)];
    const r = play(line(segs), calm);
    const drop = r.events.find((e) => e.type === 'HEAD_DROP_NOTICE')!.t;
    expect(drop - 4300).toBeLessThanOrEqual(570);
    expect(alarmAt(r.events)! - 4300).toBeLessThanOrEqual(3570);
  });

  it('눈 감은 채 얼굴을 놓쳐도 감김 시간은 흐른다 → 1.3초', () => {
    expect(at([open(3000), shut(600), { ms: 2000, face: false }, open(2000)])).toBeLessThanOrEqual(1370);
  });

  it('0.9초 감김이 10초 안에 3번 → 큰 경보', () => {
    const segs = [open(3000), ...Array.from({ length: 4 }, () => [shut(900), open(500)]).flat(), open(3000)];
    expect(play(line(segs), calm).types).toContain('ALARM_START');
  });

  it('선글라스(눈 신호 없음)일 때는 고개가 유일한 단서: 17도 기운 채 4초면 큰 경보 (전: 10도 1.5초)', () => {
    const r = play(line([open(21_000), open(6000, { pitchDeg: 17 }), open(1000)]), calm);
    expect(alarmAt(r.events)! - 22_000).toBeGreaterThanOrEqual(4000);
    expect(alarmAt(r.events)! - 22_000).toBeLessThanOrEqual(4070);
  });

  for (const iv of [30, 80, 150]) {
    it(`프레임 간격 ${iv}ms에서도 같은 결과`, () => {
      const full = play(line([open(3000), shut(1800), open(2000)], iv), calm);
      expect(alarmAt(full.events)! - T0).toBeGreaterThanOrEqual(1300);
      expect(alarmAt(full.events)! - T0).toBeLessThanOrEqual(1300 + iv * 2);
      const laugh = play(line([open(3000), open(2200, { ear: 0.15, blink: 0.55, smile: 0.75 }), open(3000)], iv), calm);
      expect(laugh.types).not.toContain('ALARM_START');
    });
  }
});

describe('졸음 기미가 보이면 꼼꼼히 살핀다 (완전한 감김을 1초에 잡는다)', () => {
  const laugh = open(1800, { ear: 0.15, blink: 0.55, smile: 0.75 });

  it('느린 깜빡임 1번만으로는 그대로 편안', () => {
    const r = play(line([open(3000), shut(600), open(5000)]), calm);
    expect(r.watched).toBe(false);
    expect(sounds(r.types)).toEqual([]);
  });

  it('느린 깜빡임이 2분 안에 2번 → 소리 없이 꼼꼼 모드로 (WATCH_START)', () => {
    const r = play(line([open(3000), shut(600), ...awake(20_000), shut(600), open(3000)]), calm);
    expect(r.types).toEqual(['WATCH_START']);
  });

  // 2026-12-28 사람: "쉬어가라는 문구가 뜬 뒤로는 알람이 계속 울리는 문제" → 살피는 3분 동안 당기는 것은 완전한 감김(1.3초→1초)뿐.
  // (전: 3분 동안 웃음·고개 13도 1.5초·얼굴 4초 안 보임에도 큰 경보)
  it('살피는 중에도 깨어 있는 행동에는 울리지 않는다: 웃음 1.8초, 고개 13도 1.5초, 얼굴 4초 안 보임', () => {
    const drowsy = [open(3000), shut(600), ...awake(20_000), shut(600), open(3000)];
    for (const act of [laugh, open(1500, { pitchDeg: 13 }), { ms: 4000, face: false }]) {
      const r = play(line([...drowsy, act, open(3000)]), calm);
      expect(r.watched).toBe(true);
      expect(sounds(r.types)).toEqual([]);
    }
  });

  it('살피는 중: 완전한 감김은 1초에 큰 경보 (평소 1.3초)', () => {
    const drowsy = [open(3000), shut(600), ...awake(20_000), shut(600), open(3000)];
    const r = play(line([...drowsy, shut(1150), open(3000)]), calm);
    expect(r.types).toContain('ALARM_START');
    expect(sounds(play(line([open(3000), shut(1150), open(3000)]), calm).types)).toEqual(['SOFT_BEEP']);
  });

  it('큰 눈 경보(1.3초 넘는 감김) 한 번이면 바로 꼼꼼 모드', () => {
    const r = play(line([open(3000), shut(1600), open(3000)]), calm);
    expect(r.types).toContain('ALARM_START');
    expect(r.watched).toBe(true);
  });

  it('눈 감은 채 꾸벅 2번 → 휴식 권고 + 꼼꼼 모드. 눈 뜬 채 흘끗은 아님 (위 "내비 흘끗 두 번")', () => {
    const nod = shut(650, { pitchDeg: 20 });
    const r = play(line([open(3000), nod, ...awake(15_000), open(1000), nod, open(3000)]), calm);
    expect(r.types).toContain('BREAK_SUGGEST');
    expect(r.watched).toBe(true);
  });

  it('하품은 깨어 있을 때도 흔하다: 2번으로는 그대로, 2분 안에 4번이면 꼼꼼 모드', () => {
    const yawn = open(2500, { jawOpen: 0.8 });
    expect(play(line([open(3000), yawn, ...awake(30_000), yawn, open(3000)]), calm).types).toEqual([]);
    const r = play(line([open(3000), ...Array.from({ length: 4 }, () => [yawn, ...awake(20_000)]).flat()]), calm);
    expect(r.types).toEqual(['WATCH_START']);
  });

  it('하품 2번 + 느린 깜빡임 1번 → 꼼꼼 모드', () => {
    const yawn = open(2500, { jawOpen: 0.8 });
    const r = play(line([open(3000), yawn, ...awake(20_000), yawn, ...awake(20_000), open(500), shut(600), open(3000)]), calm);
    expect(r.types).toEqual(['WATCH_START']);
  });

  it('꼼꼼히 보는 동안 웃음·내비로 울린 경보는 꼼꼼 시간을 늘리지 않는다 (3분 뒤 편안으로 돌아옴)', () => {
    const drowsy = [open(3000), shut(600), ...awake(20_000), open(500), shut(600), open(3000)];
    const noisy = Array.from({ length: 12 }, () => [laugh, ...awake(16_000)]).flat(); // 약 3.5분
    const segs = [...drowsy, ...noisy, open(1000)];
    const r = play(line(segs), calm);
    expect(r.types.filter((x) => x === 'WATCH_START').length).toBe(1);
    expect(isWatching(r.state, line(segs).at(-1)!.t)).toBe(false);
  });

  it('기미가 더 안 보이면 3분 뒤 다시 편안 모드', () => {
    const segs = [open(3000), shut(600), ...awake(20_000), shut(600), ...awake(185_000), open(1000), laugh, open(3000)];
    const r = play(line(segs), calm);
    expect(isWatching(r.state, line(segs).at(-1)!.t)).toBe(false);
    expect(sounds(r.types)).toEqual([]);
  });

  it('꼼꼼 모드(설정)는 예전과 완전히 같다: 졸음 기미 이벤트도 없음', () => {
    const r = play(line([open(3000), shut(600), ...awake(20_000), shut(600), open(3000)]), careful);
    expect(r.types).not.toContain('WATCH_START');
  });
});

// ---- 재생 시나리오(진짜 졸음)를 편안 모드로도 돌린다: 큰 경보가 사라진 시나리오가 없어야 한다 ----
describe('재생 시나리오: 편안 모드에서도 놓침이 늘지 않는다', () => {
  const dir = new URL('./fixtures/', import.meta.url);
  // 눈을 뜬 채 고개만 기울거나 얼굴만 사라지는 시나리오는 편안 모드에서 일부러 늦추거나 큰 경보를 뺐다 (PRD 6.8)
  const CHANGED: Record<string, string> = {
    'face-lost.json': '얼굴만 6초 사라짐(고개 떨어짐 아님): 큰 경보 대신 5초에 작은 소리',
  };
  // 2026-12-28 사람이 고개 숙임을 느슨하게 해 달라고 함: 눈을 뜬 채 20도(측정) 미만으로 기운 것은 큰 경보가 없다
  const NO_ALARM: Record<string, string> = {
    'head-tilt-hold.json': '눈 뜬 채 측정 11도 6초: 소리 없음 (전 5초 큰 경보)',
    'head-slow-sink.json': '눈 뜬 채 천천히 18도까지 처져 3초: 큰 경보 없음 (전 5초 큰 경보)',
  };
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const fx = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as {
      calibration: Calibration;
      samples: Sample[];
      expect: { contains?: string[]; alarmStartsAtLeast?: number; maxAlarmStarts?: number };
    };
    const needsAlarm = (fx.expect.contains ?? []).includes('ALARM_START') || (fx.expect.alarmStartsAtLeast ?? 0) > 0;
    it(`${file}`, () => {
      const count = (cfg: Config) => run(fx.samples, fx.calibration, cfg).filter((e) => e.type === 'ALARM_START').length;
      const a = count(careful);
      const b = count(calm);
      const snd = (cfg: Config) => sounds(run(fx.samples, fx.calibration, cfg).map((e) => e.type)).length;
      console.log(`  ${file}: 큰 경보 꼼꼼 ${a} → 편안 ${b}, 소리 전체 ${snd(careful)} → ${snd(calm)}`);
      if (file === 'face-lost.json') {
        expect(b).toBe(0);
        expect(run(fx.samples, fx.calibration, calm).map((e) => e.type)).toContain('FACE_LOST_NOTICE');
      } else if (file in NO_ALARM) expect(b, NO_ALARM[file]).toBe(0);
      else if (needsAlarm) expect(b, CHANGED[file] ?? '큰 경보가 나와야 함').toBeGreaterThanOrEqual(1);
      if (fx.expect.maxAlarmStarts !== undefined) expect(b).toBeLessThanOrEqual(fx.expect.maxAlarmStarts);
      // 휴식 권고가 나와야 하는 시나리오는 편안 모드에서도 나온다
      if ((fx.expect.contains ?? []).includes('BREAK_SUGGEST'))
        expect(run(fx.samples, fx.calibration, calm).map((e) => e.type)).toContain('BREAK_SUGGEST');
      // 편안 모드가 큰 경보를 더 많이 내는 일은 없다
      expect(b).toBeLessThanOrEqual(a);
    });
  }
});

// ---- 깨어 있는 운전 30분 통째로 ----
function rng(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/** 깨어 있는 운전 30분: 보통 깜빡임 사이사이에 위 행동들이 15~40초마다 하나씩 */
function awakeDrive(minutes: number, seed: number): Seg[] {
  const r = rng(seed);
  const acts = Object.entries(AWAKE).filter(([k]) => !k.startsWith('터널'));
  const segs: Seg[] = [];
  let ms = 0;
  let next = 15_000 + r() * 25_000;
  while (ms < minutes * 60_000) {
    const gap = 2000 + r() * 4000;
    segs.push(open(gap, { pitchDeg: (r() - 0.5) * 8 }), shut(120 + r() * 120), open(60, { ear: 0.2, blink: 0.4 }));
    ms += gap + 300;
    if (ms >= next) {
      const body = acts[Math.floor(r() * acts.length)][1].slice(1, -1); // 앞뒤 3초 여유는 뺀다
      segs.push(...body);
      ms += body.reduce((a, g) => a + g.ms, 0);
      next = ms + 15_000 + r() * 25_000;
    }
  }
  return segs;
}

describe('깨어 있는 운전 30분 (평소 행동이 15~40초마다 하나씩)', () => {
  const tally = (types: string[]) =>
    sounds(types).reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});

  it('소리 횟수: 꼼꼼(예전) 대비 편안 모드', () => {
    let before = 0;
    let after = 0;
    for (const seed of [1, 2, 3]) {
      const samples = line(awakeDrive(30, seed), 50);
      const a = play(samples, careful);
      const b = play(samples, calm);
      console.log(`  30분(${seed}) 꼼꼼: ${JSON.stringify(tally(a.types))}`);
      console.log(`  30분(${seed}) 편안: ${JSON.stringify(tally(b.types))} 꼼꼼 전환 ${b.types.filter((x) => x === 'WATCH_START').length}번`);
      before += sounds(a.types).length;
      after += sounds(b.types).length;
      expect(b.types).not.toContain('ALARM_START');
      expect(sounds(b.types).length).toBeLessThanOrEqual(1);
    }
    console.log(`  90분 합계 소리: 꼼꼼 ${before}번 → 편안 ${after}번`);
    expect(before).toBeGreaterThan(50); // 이 데이터가 실제로 예전 기준의 헛경보를 재현하는지
  });

  it('같은 30분 중간에 진짜 졸음(1.5초 감김)이 오면 1.3초에 큰 경보', () => {
    const segs = [...awakeDrive(10, 7), open(3000), shut(1500), open(3000)];
    const samples = line(segs, 50);
    const t0 = line(segs.slice(0, -2), 50).at(-1)!.t + 50; // 감김이 시작되는 프레임
    const r = play(samples, calm);
    const a = r.events.filter((e) => e.type === 'ALARM_START').map((e) => e.t);
    expect(a.length).toBe(1);
    expect(a[0] - t0).toBeLessThanOrEqual(1450);
  });
});

// 2026-12-28 사람: "뒤로 젖히는 건 고려 안 하는 게 낫지 않나" → 편안 모드는 앞으로 숙인 것만 고개로 본다
describe('고개를 뒤로 젖힘 (편안 모드에서는 고개 판정에서 뺀다)', () => {
  it('눈 뜬 채 뒤로 25도 젖혀 10초 → 소리도 화면 표시도 없음 (꼼꼼 모드는 큰 경보)', () => {
    const segs = [open(3000), open(10_000, { pitchDeg: -25 }), open(2000)];
    const r = play(line(segs), calm);
    expect(r.types).toEqual([]);
    expect(r.status.every((x) => x.s === 'normal')).toBe(true);
    expect(play(line(segs), careful).types).toContain('ALARM_START');
  });

  it('뒤로 젖힌 채 눈이 감기면 눈 감김으로 잡는다: 1.3초', () => {
    const r = play(line([open(3000), open(1000, { pitchDeg: -25 }), shut(2000, { pitchDeg: -25 }), open(2000)]), calm);
    expect(alarmAt(r.events)! - 5000).toBeGreaterThanOrEqual(1300);
    expect(alarmAt(r.events)! - 5000).toBeLessThanOrEqual(1370);
  });

  it('뒤로 젖혔다가 얼굴을 놓친 것은 "고개가 떨어졌어요"가 아니다', () => {
    const r = play(line([open(3000), open(600, { pitchDeg: -15 }), { ms: 4000, face: false }, open(2000)]), calm);
    expect(sounds(r.types)).toEqual([]);
  });
});

// 2026-12-28: 얼굴 사진을 3D로 뒤로 젖혀(실제 5~40도) 실제 인식 모델에 넣어 잰 값.
// 정면: 눈 열림 100%, blink 0.26, lookDown 0.16. 젖힐수록 눈 열림 84~92%, blink 0.29~0.44, lookDown 0.21~0.70, 고개각 -5~-28도.
describe('눈 뜨고 뒤로 젖힘: 실제 모델로 잰 값으로도 울리지 않는다', () => {
  const cal: Calibration = { ...CAL, baseBlink: 0.26 };
  const measured = [
    { pitchDeg: -4.9, ear: 0.92, blink: 0.29, lookDown: 0.21 },
    { pitchDeg: -8.5, ear: 0.92, blink: 0.3, lookDown: 0.25 },
    { pitchDeg: -11.6, ear: 0.84, blink: 0.33, lookDown: 0.34 },
    { pitchDeg: -14.7, ear: 0.84, blink: 0.34, lookDown: 0.36 },
    { pitchDeg: -18.4, ear: 0.87, blink: 0.36, lookDown: 0.52 },
    { pitchDeg: -21.5, ear: 0.87, blink: 0.37, lookDown: 0.51 },
    { pitchDeg: -25.6, ear: 0.92, blink: 0.41, lookDown: 0.64 },
    { pitchDeg: -28.4, ear: 0.85, blink: 0.44, lookDown: 0.7 },
  ];
  for (const m of measured) {
    it(`고개각 ${m.pitchDeg}도로 10초 → 소리 없음, 화면 정상`, () => {
      const seg = open(10_000, { ...m, ear: OPEN * m.ear });
      const r = play(line([open(3000, { blink: 0.26 }), seg, open(2000, { blink: 0.26 })]), calm, cal);
      expect(r.types).toEqual([]);
      expect(r.status.every((x) => x.s === 'normal')).toBe(true);
    });
  }
  it('젖힌 채(-25도) 눈을 감으면 1.3초에 큰 경보', () => {
    const r = play(line([open(3000), open(1000, { pitchDeg: -25.6, blink: 0.41 }), shut(2000, { pitchDeg: -25.6 }), open(2000)]), calm, cal);
    expect(alarmAt(r.events)! - 5000).toBeGreaterThanOrEqual(1300);
    expect(alarmAt(r.events)! - 5000).toBeLessThanOrEqual(1370);
  });
});
