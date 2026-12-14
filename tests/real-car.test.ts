// 실제 차에서 써 보고 나온 문제 세 가지를 그대로 재현한다 (2026-12-14 사용자 실사용 보고).
// 1) 송풍구 거치대가 흔들려 고개 각도가 튐  2) 폰이 정면 중앙이 아니라 비스듬히 있음
// 3) 차선 변경·좌회전 때 고개를 좌우로 돌리면 졸음으로 잡음
// 각 상황마다 "헛경보가 안 나는지"와 "같은 상황에서 진짜 졸음은 그대로 잡는지"를 함께 본다.
import { describe, expect, it } from 'vitest';
import { computeCalibration } from '../src/calibration';
import { makeConfig, type Config } from '../src/config';
import { initialState, statusOf, step } from '../src/detector';
import { pitchFromMatrix, rotationFromMatrix } from '../src/metrics';
import type { Calibration, DetectorEvent, Sample, Status } from '../src/types';
import { CLOSED, faceMatrix, OPEN, type Cam } from './helpers';

/** 한 구간: 고개 앞뒤(pitch)·좌우(yaw)는 실제 각도, 눈은 두 눈 각각 */
interface Seg {
  ms: number;
  pitch?: number;
  yaw?: number;
  /** 잘 보이는 눈 / 먼 쪽(가려진) 눈 EAR */
  near?: number;
  far?: number;
  /** 두 눈 blink (가까운 눈, 먼 눈) */
  blinkNear?: number;
  blinkFar?: number;
  face?: boolean;
  /** 프레임마다 더할 각도 흔들림 (시각 → 도). null이면 그 프레임은 흔들려서 얼굴을 놓침 */
  shake?: (t: number) => number | null;
}

function drive(segs: Seg[], cam: Cam, intervalMs = 33, start = 1000): Sample[] {
  const out: Sample[] = [];
  let t = start;
  for (const g of segs) {
    const end = t + g.ms;
    for (; t < end; t += intervalMs) {
      const sh = g.shake?.(t);
      if (g.face === false || sh === null) {
        out.push({ t, faceFound: false });
        continue;
      }
      const m = faceMatrix((g.pitch ?? 0) + (sh ?? 0), g.yaw ?? 0, cam);
      const near = g.near ?? OPEN;
      const far = g.far ?? near;
      const bn = g.blinkNear ?? 0.05;
      const bf = g.blinkFar ?? bn;
      out.push({
        t,
        faceFound: true,
        ear: (near + far) / 2,
        earMin: Math.min(near, far),
        earMax: Math.max(near, far),
        blink: (bn + bf) / 2,
        blinkMin: Math.min(bn, bf),
        pitchDeg: pitchFromMatrix(m), // 예전 방식 값도 같이 (앱이 실제로 내보내는 그대로)
        rot: rotationFromMatrix(m),
        faceY: 0.5,
      });
    }
  }
  return out;
}

/** 앱처럼 10초 보정으로 기준을 잡는다 (정면, 눈 뜸) */
function calibrate(cam: Cam, cfg: Config): Calibration {
  const r = computeCalibration(drive([{ ms: 10_000 }], cam), cfg);
  if (!r.ok) throw new Error(r.reason);
  return r.calibration;
}

function play(samples: Sample[], cal: Calibration, cfg: Config) {
  let st = initialState();
  const events: DetectorEvent[] = [];
  const status: Status[] = [];
  for (const x of samples) {
    const r = step(st, x, cal, cfg);
    st = r.state;
    events.push(...r.events);
    status.push(statusOf(st, x.t, cfg));
  }
  return { events, types: events.map((e) => e.type), status };
}

/** 정해진 순서로 나오는 가짜 난수 (테스트가 매번 같게) */
function rng(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/**
 * 송풍구 거치대 흔들림: 평소 ±2도 떨림 + 0.3~1.2초마다 1~4프레임(최대 0.13초) 동안 ±12~20도로 확 튐.
 * 그리고 8~12초마다 큰 덜컹: 각도가 2프레임 튄 뒤 화면이 번져 얼굴을 0.6초 놓침.
 * (요철을 넘을 때 폰이 털리면서 얼굴 각도를 순간적으로 잘못 읽는 상황)
 */
function ventShake(seed: number) {
  const r = rng(seed);
  const spikes: { from: number; to: number; deg: number | null }[] = [];
  let nextJolt = 1000 + 8000 + r() * 4000;
  for (let t = 1000; t < 200_000; ) {
    t += 300 + r() * 900;
    if (t >= nextJolt) {
      spikes.push({ from: t, to: t + 66, deg: 15 });
      spikes.push({ from: t + 66, to: t + 666, deg: null });
      t += 666;
      nextJolt = t + 8000 + r() * 4000;
      continue;
    }
    const len = 33 * (1 + Math.floor(r() * 4));
    spikes.push({ from: t, to: t + len, deg: (r() < 0.5 ? -1 : 1) * (12 + r() * 8) });
    t += len;
  }
  const jitter = rng(seed + 1);
  return (t: number) => {
    const sp = spikes.find((s) => t >= s.from && t < s.to);
    if (sp && sp.deg === null) return null; // 덜컹: 얼굴 놓침
    return (sp?.deg ?? 0) + (jitter() - 0.5) * 4;
  };
}

/** 구간 시작 시각 이후 첫 프레임 시각 (프레임 간격 33ms라 구간 경계와 조금 어긋남) */
const firstAt = (xs: Sample[], t: number) => xs.find((x) => x.t >= t)!.t;

const BIG = ['ALARM_START', 'SOFT_BEEP', 'NOD_NOTICE', 'HEAD_DROP_NOTICE', 'BREAK_SUGGEST', 'FACE_LOST_NOTICE'];
const noWarnings = (types: string[]) => types.filter((x) => BIG.includes(x));

// 폰 위치 세 가지: 정면 아래(대시보드), 오른쪽 송풍구(옆 25도, 아래 15도), 왼쪽 비스듬히(옆 30도, 아래 20도)
const CAMS: Record<string, Cam> = {
  '정면 아래': { down: 20, side: 0 },
  '오른쪽 송풍구': { down: 15, side: 25 },
  '왼쪽 비스듬히': { down: 20, side: -30 },
};

describe('3) 차선 변경·좌회전: 좌우로 고개를 돌리는 건 졸음이 아니다', () => {
  const cfg = makeConfig();
  for (const [name, cam] of Object.entries(CAMS)) {
    describe(`폰 위치: ${name}`, () => {
      const cal = calibrate(cam, cfg);

      it('차선 변경: 왼쪽·오른쪽 사이드미러를 1.5초씩 세 번 봄 (먼 쪽 눈은 가려져 감긴 것처럼 보임) → 아무 경보 없음', () => {
        const look = (yaw: number): Seg => ({ ms: 1500, yaw, near: OPEN, far: 0.05, blinkNear: 0.1, blinkFar: 0.9 });
        const r = play(
          drive([{ ms: 2000 }, look(-50), { ms: 3000 }, look(45), { ms: 3000 }, look(-60), { ms: 3000 }], cam),
          cal,
          cfg,
        );
        expect(noWarnings(r.types)).toEqual([]);
        expect(r.status.every((s) => s === 'normal')).toBe(true);
      });

      it('좌회전: 고개를 30~40도 돌린 채 4초 (조금 숙여 창밖 확인 포함) → 아무 경보 없음', () => {
        const r = play(
          drive([{ ms: 2000 }, { ms: 4000, yaw: -35, pitch: 5, near: OPEN, far: 0.08, blinkFar: 0.8 }, { ms: 2000 }], cam),
          cal,
          cfg,
        );
        expect(noWarnings(r.types)).toEqual([]);
      });

      it('사각지대 확인: 고개를 많이 돌려 얼굴을 1.2초 놓침 → "고개가 떨어졌어요" 안 뜸', () => {
        const r = play(
          drive(
            [{ ms: 2000 }, { ms: 400, yaw: -60, far: 0.05, blinkFar: 0.9 }, { ms: 1200, face: false }, { ms: 2000 }],
            cam,
          ),
          cal,
          cfg,
        );
        expect(noWarnings(r.types)).toEqual([]);
      });

      it('옆을 보다가 계속 안 돌아오면(3.5초 넘게 얼굴 없음)은 원래대로 큰 경보', () => {
        const r = play(drive([{ ms: 2000 }, { ms: 400, yaw: -60 }, { ms: 4000, face: false }], cam), cal, cfg);
        expect(r.events).toContainEqual(expect.objectContaining({ type: 'ALARM_START', reason: 'face' }));
      });

      it('[놓치면 안 됨] 옆을 본 채 두 눈이 다 감김 1.2초 → 1초에 큰 경보', () => {
        const segs: Seg[] = [
          { ms: 2000 },
          { ms: 500, yaw: -35 },
          { ms: 1200, yaw: -35, near: CLOSED, far: CLOSED, blinkNear: 0.9, blinkFar: 0.9 },
        ];
        const xs = drive(segs, cam);
        const r = play(xs, cal, cfg);
        const a = r.events.find((e) => e.type === 'ALARM_START');
        expect(a).toMatchObject({ reason: 'eyes' });
        // 첫 감김 프레임부터 1초
        expect(a!.t - xs.find((x) => x.earMax === CLOSED)!.t).toBeLessThan(1000 + 34);
      });

      it('[놓치면 안 됨] 옆을 본 채 고개가 20도 떨어짐 → 큰 경보', () => {
        const r = play(drive([{ ms: 2000 }, { ms: 500, yaw: 35 }, { ms: 2000, yaw: 35, pitch: 20 }], cam), cal, cfg);
        expect(r.events).toContainEqual(expect.objectContaining({ type: 'ALARM_START', reason: 'nod' }));
      });

      it('[놓치면 안 됨] 정면에서 한쪽 눈만 감김 1.5초 → 큰 경보 (옆보기가 아닐 땐 한쪽 눈 규칙 그대로)', () => {
        const r = play(drive([{ ms: 2000 }, { ms: 1500, near: OPEN, far: CLOSED }], cam), cal, cfg);
        expect(r.types).toContain('ALARM_START');
      });
    });
  }
});

describe('2) 폰이 정면 중앙이 아니라 비스듬히 있어도 숙임 판정은 같다', () => {
  const cfg = makeConfig();
  for (const [name, cam] of Object.entries(CAMS)) {
    it(`${name}: 실제 15도 숙여 2초 → 1초에 큰 경보, 정면 유지 10초는 조용`, () => {
      const cal = calibrate(cam, cfg);
      const quiet = play(drive([{ ms: 10_000 }], cam), cal, cfg);
      expect(noWarnings(quiet.types)).toEqual([]);
      const xs = drive([{ ms: 2000 }, { ms: 2000, pitch: 15 }], cam);
      const r = play(xs, cal, cfg);
      const a = r.events.find((e) => e.type === 'ALARM_START');
      expect(a).toMatchObject({ reason: 'nod' });
      expect(a!.t - firstAt(xs, 3000)).toBeLessThan(1000 + 34);
    });
  }
});

describe('1) 송풍구 거치대 흔들림: 짧게 튀는 각도는 무시', () => {
  const cfg = makeConfig();
  const cam = CAMS['오른쪽 송풍구'];
  const cal = calibrate(cam, cfg);

  it('3분 동안 흔들리는 길을 정면 보고 운전 → 경보·주의·휴식 권고 없음', () => {
    for (const seed of [1, 2, 3]) {
      const r = play(drive([{ ms: 180_000, shake: ventShake(seed) }], cam), cal, cfg);
      expect(noWarnings(r.types)).toEqual([]);
    }
  });

  it('(검증용) 흔들림 거르기를 끄면 같은 데이터에서 헛경보가 난다 = 위 테스트가 실제로 흔들림을 재현함', () => {
    const off = makeConfig();
    off.head.filterMs = 1;
    off.head.releaseMs = 0;
    const r = play(drive([{ ms: 180_000, shake: ventShake(1) }], cam), cal, off);
    expect(noWarnings(r.types).length).toBeGreaterThan(0);
  });

  it('흔들리면서 얼굴을 0.6초 놓침 (직전에 각도가 튐) → "고개가 떨어졌어요" 안 뜸', () => {
    const r = play(
      drive([{ ms: 2000 }, { ms: 66, pitch: 18 }, { ms: 600, face: false }, { ms: 2000 }], cam),
      cal,
      cfg,
    );
    expect(noWarnings(r.types)).toEqual([]);
  });

  it('위아래로 계속 떨림(±14도, 초당 2번) → 경보 없음', () => {
    const r = play(drive([{ ms: 30_000, shake: (t) => 14 * Math.sin((2 * Math.PI * 2 * t) / 1000) }], cam), cal, cfg);
    expect(noWarnings(r.types)).toEqual([]);
  });

  it('[놓치면 안 됨] 흔들리는 중 진짜로 고개가 20도 떨어짐 → 1초에 큰 경보 (그 순간 값이 튀었으면 튐이 끝나자마자)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const shake = ventShake(seed);
      const xs = drive([{ ms: 3000, shake }, { ms: 2500, pitch: 20, shake }], cam);
      const r = play(xs, cal, cfg);
      const a = r.events.find((e) => e.type === 'ALARM_START');
      expect(a, `seed ${seed}`).toMatchObject({ reason: 'nod' });
      // 튐은 최대 4프레임(0.13초)
      expect(a!.t - firstAt(xs, 4000), `seed ${seed}`).toBeLessThan(1000 + 34 + 132);
    }
  });

  it('[놓치면 안 됨] 고개가 0.3초 만에 툭 떨어지며 얼굴이 사라짐 → 0.5초에 "고개가 떨어졌어요"', () => {
    const segs: Seg[] = [{ ms: 2000 }, { ms: 100, pitch: 4 }, { ms: 100, pitch: 8 }, { ms: 100, pitch: 12 }, { ms: 100, pitch: 16 }, { ms: 1500, face: false }];
    const r = play(drive(segs, cam), cal, cfg);
    expect(r.types).toContain('HEAD_DROP_NOTICE');
  });

  it('[놓치면 안 됨] 흔들리는 중 꾸벅(0.6초 숙였다 듦) 두 번 → 휴식 권고', () => {
    const shake = (t: number) => Math.sin(t) * 2;
    const r = play(
      drive([{ ms: 3000, shake }, { ms: 600, pitch: 20, shake }, { ms: 5000, shake }, { ms: 600, pitch: 20, shake }, { ms: 2000, shake }], cam),
      cal,
      cfg,
    );
    expect(r.types).toContain('BREAK_SUGGEST');
  });

  it('[놓치면 안 됨] 흔들리는 중 눈 1.5초 감김 → 1초에 큰 경보 (눈 판정은 흔들림 거르기와 무관)', () => {
    const shake = ventShake(7);
    const xs = drive([{ ms: 3000, shake: (t) => shake(t) ?? 0 }, { ms: 1500, near: CLOSED, blinkNear: 0.9, shake: (t) => shake(t) ?? 0 }], cam);
    const r = play(xs, cal, cfg);
    const a = r.events.find((e) => e.type === 'ALARM_START');
    expect(a).toMatchObject({ reason: 'eyes' });
    expect(a!.t - firstAt(xs, 4000)).toBeLessThan(1000 + 34);
  });
});
