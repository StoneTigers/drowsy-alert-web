import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

type Dbg = {
  phase: string;
  status: string;
  events: { type: string; reason?: string }[];
  calibration: { openEAR: number } | null;
  calibrationError: string | null;
  last: { faceFound: boolean; ear?: number; blink?: number } | null;
  frames: number;
};

async function launchWithVideo(name: string): Promise<Browser> {
  const file = resolve(`tests/media/${name}.y4m`);
  if (!existsSync(file)) throw new Error(`${file} 없음. python3 scripts/make-media.py 를 먼저 실행하세요.`);
  return chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${file}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
}

const dbg = (p: Page) => p.evaluate(() => (window as unknown as { __debug: Dbg }).__debug);

async function openApp(browser: Browser, calibMs = 3000, locale?: string) {
  const page = await browser.newPage({ viewport: { width: 420, height: 860 }, locale });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?debug=1&calibMs=${calibMs}`);
  await page.getByRole('button', { name: locale?.startsWith('ja') ? 'スタート' : '시작' }).click();
  return { page, errors };
}

const types = (d: Dbg) => d.events.map((e) => e.type);

test('눈 뜬 얼굴: 보정 성공 후 경보 없이 정상', async () => {
  const browser = await launchWithVideo('open');
  const { page, errors } = await openApp(browser);
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await page.waitForTimeout(4000);
  const d = await dbg(page);
  console.log('open:', JSON.stringify({ cal: d.calibration, last: d.last, frames: d.frames }));
  expect(d.calibration!.openEAR).toBeGreaterThan(0.15);
  expect(types(d)).not.toContain('ALARM_START');
  expect(d.status).toBe('normal');
  await expect(page.getByText('정상', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/monitor-normal.png' });
  expect(errors).toEqual([]);
  await browser.close();
});

test('감은 눈 영상: 감김으로 인식된다', async () => {
  // 보정은 눈 뜬 상태가 필요하므로 scenario 영상 사용. 여기서는 감은 눈 프레임의 측정값만 따로 확인
  const browser = await launchWithVideo('closed');
  const { page } = await openApp(browser);
  // 감은 눈으로 보정하면 실패해야 한다 (눈 감고 보정 방지)
  await expect.poll(async () => (await dbg(page)).calibrationError, { timeout: 45_000 }).toBe('eyes-closed');
  const d = await dbg(page);
  console.log('closed:', JSON.stringify(d.last));
  await expect(page.getByText('눈이 감긴 것 같아요', { exact: false })).toBeVisible();
  await browser.close();
});

test('시나리오: 보정 → 2초 감김 경보 → 해제 → 얼굴 사라짐 안내/경보 → 복귀', async () => {
  const browser = await launchWithVideo('scenario');
  const { page, errors } = await openApp(browser, 3000);
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect
    .poll(async () => types(await dbg(page)), { timeout: 60_000, intervals: [500] })
    .toEqual(expect.arrayContaining(['ALARM_START', 'ALARM_STOP', 'FACE_LOST_NOTICE', 'FACE_BACK']));
  const d = await dbg(page);
  console.log('scenario events:', d.events.map((e) => e.type + (e.reason ? `(${e.reason})` : '')).join(' '));
  const reasons = d.events.filter((e) => e.type === 'ALARM_START').map((e) => e.reason);
  expect(reasons).toContain('eyes');
  expect(reasons).toContain('face');
  expect(errors).toEqual([]);
  await browser.close();
});

test('경보 화면 스크린샷', async () => {
  const browser = await launchWithVideo('scenario');
  const { page } = await openApp(browser, 3000);
  await expect.poll(async () => (await dbg(page)).status, { timeout: 60_000, intervals: [100] }).toBe('alarm');
  await page.screenshot({ path: 'test-results/monitor-alarm.png' });
  await browser.close();
});

test('시작 화면 스크린샷', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 860 });
  await page.goto('/');
  await expect(page.getByText('안전장치가 아니에요')).toBeVisible();
  await page.screenshot({ path: 'test-results/start.png', fullPage: true });
});

test('고개가 떨어지며 얼굴이 사라지면 "얼굴 없음" 대신 작은 경보(고개가 떨어졌어요)', async () => {
  const browser = await launchWithVideo('headdrop');
  const { page, errors } = await openApp(browser, 3000);
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect.poll(async () => (await dbg(page)).status, { timeout: 30_000, intervals: [100] }).toBe('headdrop');
  await expect(page.getByText('고개가 떨어졌어요')).toBeVisible();
  await page.screenshot({ path: 'test-results/monitor-headdrop.png' });
  await expect.poll(async () => types(await dbg(page)), { timeout: 20_000 }).toContain('FACE_BACK');
  const d = await dbg(page);
  console.log('headdrop events:', types(d).join(' '));
  expect(types(d)).toContain('HEAD_DROP_NOTICE');
  expect(types(d)).not.toContain('FACE_LOST_NOTICE');
  expect(types(d)).not.toContain('ALARM_START');
  expect(errors).toEqual([]);
  await browser.close();
});

test('일본어: 브라우저가 일본어면 일본어로 나오고, 버튼으로 한국어와 오간다', async () => {
  const browser = await launchWithVideo('scenario');
  const page = await browser.newPage({ viewport: { width: 375, height: 760 }, locale: 'ja-JP' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?debug=1&calibMs=3000');
  await expect(page.getByText('安全装置ではありません。')).toBeVisible();
  await expect(page).toHaveTitle(/めざまし犬/);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('ja');
  await page.screenshot({ path: 'test-results/ja-start.png', fullPage: true });
  // 한국어로 바꿨다가 다시 일본어로
  await page.getByRole('button', { name: '한국어로 보기' }).click();
  await expect(page.getByText('안전장치가 아니에요.')).toBeVisible();
  await page.getByRole('button', { name: '日本語で表示' }).click();
  await expect(page.getByText('安全装置ではありません。')).toBeVisible();

  await page.getByRole('button', { name: 'スタート' }).click();
  await expect(page.getByText('目の大きさを測っています')).toBeVisible({ timeout: 45_000 });
  await page.screenshot({ path: 'test-results/ja-calib.png' });
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect(page.getByText('正常', { exact: true })).toBeVisible();
  await expect(page.getByText(/頭の傾き/)).toBeVisible();
  await page.screenshot({ path: 'test-results/ja-monitor.png' });
  await expect.poll(async () => (await dbg(page)).status, { timeout: 60_000, intervals: [100] }).toBe('alarm');
  await expect(page.getByText('起きて！')).toBeVisible();
  await page.screenshot({ path: 'test-results/ja-alarm.png' });
  // 감시 중에 언어를 바꿔도 지금 상태 문구가 바로 바뀐다
  await page.getByRole('button', { name: '한국어로 보기' }).click();
  await expect(page.getByText(/고개 기울기/)).toBeVisible();
  // 화면 문구에 한글/일본어가 다른 언어로 남지 않았는지
  const leftover = await page.evaluate(() => document.body.innerText.match(/[ぁ-んァ-ン]/g));
  expect(leftover).toBeNull();
  expect(errors).toEqual([]);
  await browser.close();
});

test('일본어: 카드와 안내 문구 스크린샷 (잘림 확인용)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto('/?lang=ja');
  await page.evaluate(() => {
    for (const id of ['break-card', 'paused']) document.getElementById(id)!.hidden = false;
  });
  await page.screenshot({ path: 'test-results/ja-cards-break.png' });
  await page.evaluate(() => {
    document.getElementById('break-card')!.hidden = true;
    document.getElementById('recal-card')!.hidden = false;
  });
  await page.screenshot({ path: 'test-results/ja-cards-recal.png' });
});
