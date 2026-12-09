// 재생 테스트: tests/fixtures/*.json 의 측정값 시간열을 detector에 넣고 기대 이벤트를 확인한다.
// 기준값(config.ts)을 바꾸면 반드시 이걸 돌려서 놓침이 늘지 않았는지 본다.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeConfig, type Sensitivity } from '../src/config';
import { run } from '../src/detector';
import type { Calibration, Sample } from '../src/types';

interface Fixture {
  description: string;
  calibration: Calibration;
  sensitivity?: Sensitivity;
  samples: Sample[];
  expect: {
    contains?: string[];
    notContains?: string[];
    maxAlarmStarts?: number;
    alarmStartsAtLeast?: number;
  };
}

const dir = new URL('./fixtures/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

describe('재생 테스트', () => {
  it('시나리오 파일이 있다', () => expect(files.length).toBeGreaterThan(0));

  for (const file of files) {
    const fx: Fixture = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    it(`${file}: ${fx.description}`, () => {
      const events = run(fx.samples, fx.calibration, makeConfig(fx.sensitivity ?? 'normal'));
      const types = events.map((e) => e.type);
      const alarms = types.filter((x) => x === 'ALARM_START').length;
      const minutes = (fx.samples.at(-1)!.t - fx.samples[0].t) / 60_000;
      console.log(`  ${file}: ${minutes.toFixed(1)}분, 이벤트 ${JSON.stringify(countBy(types))}`);
      for (const c of fx.expect.contains ?? []) expect(types, `${c} 이(가) 나와야 함`).toContain(c);
      for (const c of fx.expect.notContains ?? []) expect(types, `${c} 이(가) 나오면 안 됨`).not.toContain(c);
      if (fx.expect.maxAlarmStarts !== undefined) expect(alarms).toBeLessThanOrEqual(fx.expect.maxAlarmStarts);
      if (fx.expect.alarmStartsAtLeast !== undefined) expect(alarms).toBeGreaterThanOrEqual(fx.expect.alarmStartsAtLeast);
    });
  }
});

function countBy(xs: string[]) {
  return xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
}
