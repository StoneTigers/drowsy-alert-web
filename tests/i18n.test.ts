import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DICT, detectLang, type Key } from '../src/i18n';

const html = readFileSync('index.html', 'utf-8');
const htmlKeys = [...html.matchAll(/data-i18n(?:-aria|-title)?="([^"]+)"/g)].map((m) => m[1]);
const srcKeys = ['src/main.ts', 'src/ui.ts']
  .map((f) => readFileSync(f, 'utf-8'))
  .join('\n')
  .matchAll(/\bt\('([\w.-]+)'/g);

describe('언어 고르기', () => {
  it('브라우저가 일본어면 일본어', () => {
    expect(detectLang(null, null, ['ja-JP', 'en'])).toBe('ja');
    expect(detectLang(null, null, ['en-US', 'ja'])).toBe('ja');
  });
  it('그 외에는 한국어', () => {
    expect(detectLang(null, null, ['ko-KR'])).toBe('ko');
    expect(detectLang(null, null, ['en-US'])).toBe('ko');
    expect(detectLang(null, null, [])).toBe('ko');
  });
  it('버튼으로 고른 값이 브라우저 언어보다 먼저, 주소 ?lang= 이 가장 먼저', () => {
    expect(detectLang(null, 'ko', ['ja-JP'])).toBe('ko');
    expect(detectLang('ja', 'ko', ['ko-KR'])).toBe('ja');
    expect(detectLang('xx', 'zz', ['ja'])).toBe('ja');
  });
});

describe('문구 빠짐 없음', () => {
  it('화면(index.html)에 쓴 문구 키가 모두 사전에 있다', () => {
    expect(htmlKeys.length).toBeGreaterThan(20);
    for (const k of htmlKeys) expect(DICT.ko, k).toHaveProperty([k]);
  });
  it('코드에서 쓰는 문구 키가 모두 사전에 있다', () => {
    for (const [, k] of srcKeys) expect(DICT.ko, k).toHaveProperty([k]);
  });
  it('일본어에 한글이 섞이지 않았다 (한국어로 돌아가는 버튼만 예외)', () => {
    for (const [k, v] of Object.entries(DICT.ja)) {
      if (k.startsWith('lang.')) continue;
      expect(v, k).not.toMatch(/[가-힣]/);
    }
  });
  it('빈 문구는 한국어와 일본어가 같은 곳만', () => {
    for (const k of Object.keys(DICT.ko) as Key[]) expect(DICT.ja[k] === '', k).toBe(DICT.ko[k] === '');
  });
  it('{숫자} 자리 표시가 두 언어에서 같다', () => {
    const marks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const k of Object.keys(DICT.ko) as Key[]) expect(marks(DICT.ja[k]), k).toEqual(marks(DICT.ko[k]));
  });
  it('index.html에 data-i18n 없이 남은 한글 문구가 없다', () => {
    const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<title>.*<\/title>/, ''); // 제목은 applyLang이 바꾼다
    const textNodes = [...body.matchAll(/>([^<>]*[가-힣][^<>]*)</g)].map((m) => m[1].trim());
    const tagged = [...body.matchAll(/data-i18n="[^"]+"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
    expect(textNodes.filter((t) => !tagged.includes(t))).toEqual([]);
  });
});
