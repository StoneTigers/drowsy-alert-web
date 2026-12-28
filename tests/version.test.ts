import { describe, expect, it } from 'vitest';
import { shouldReload } from '../src/version';

describe('예전 판이 떠 있으면 새로 연다 (시작 화면에서만)', () => {
  const OLD = '2026-12-25 14:10';
  const NEW = '2026-12-28 16:14';
  it('시작 화면에서 올라가 있는 판이 다르면 새로 연다', () => {
    expect(shouldReload(OLD, NEW, 'start', null)).toBe(true);
  });
  it('같은 판이면 그대로', () => {
    expect(shouldReload(NEW, NEW, 'start', null)).toBe(false);
  });
  it('보정 중·살피는 중·잠시 멈춤에는 절대 새로 열지 않는다 (운전 중)', () => {
    for (const phase of ['loading', 'calib', 'monitor', 'paused']) expect(shouldReload(OLD, NEW, phase, null)).toBe(false);
  });
  it('그 판으로 이미 한 번 새로 열어 봤으면 다시 하지 않는다 (끝없이 새로 열림 방지)', () => {
    expect(shouldReload(OLD, NEW, 'start', NEW)).toBe(false);
  });
  it('판 정보를 못 읽으면 그대로', () => {
    for (const bad of [undefined, null, '', 3, {}]) expect(shouldReload(OLD, bad, 'start', null)).toBe(false);
  });
});
