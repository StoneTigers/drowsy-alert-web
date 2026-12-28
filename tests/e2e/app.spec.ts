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

/** mode: 예전부터 있던 테스트는 '꼼꼼하게'(예전 동작), 새 테스트는 앱 기본값인 '편안하게' */
async function openApp(browser: Browser, calibMs = 3000, mode: 'calm' | 'careful' = 'careful') {
  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?debug=1&calibMs=${calibMs}&mode=${mode}`);
  await page.getByRole('button', { name: '시작' }).click();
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

test('운전 기록: "이상함 표시" 후 내보내기 → 측정값·경보·표시·실제 시각이 파일에 들어간다', async () => {
  const browser = await launchWithVideo('scenario');
  const { page, errors } = await openApp(browser);
  await expect.poll(async () => types(await dbg(page)), { timeout: 60_000 }).toContain('ALARM_START');
  await page.getByRole('button', { name: '여기 이상함 표시' }).click();
  await page.screenshot({ path: 'test-results/debug-mark.png' });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '측정값 내보내기' }).click()]);
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
  console.log('export:', data.samples.length, 'samples', JSON.stringify(data.events.map((e: { type: string; clock: string }) => `${e.type}@${e.clock}`)), JSON.stringify(data.marks));
  expect(data.samples.length).toBeGreaterThan(30);
  expect(data.samples.at(-1).rot).toHaveLength(9);
  expect(data.events.map((e: { type: string }) => e.type)).toContain('ALARM_START');
  expect(data.marks).toHaveLength(1);
  expect(Date.parse(data.startedAt)).toBeGreaterThan(Date.now() - 5 * 60_000);
  expect(data.calibration.baseRot).toHaveLength(9);
  expect(errors).toEqual([]);
  await browser.close();
});

// ---- 편안 모드 (앱 기본값, PRD 6.8) ----
test('편안 모드: 얼굴만 6초 사라짐 → 화면 안내 + 작은 소리 한 번, 큰 경보 없음', async () => {
  const browser = await launchWithVideo('lookaway');
  const { page, errors } = await openApp(browser, 3000, 'calm');
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect.poll(async () => (await dbg(page)).status, { timeout: 30_000, intervals: [100] }).toBe('noface');
  await expect(page.getByText('얼굴이 안 보여요')).toBeVisible();
  await page.screenshot({ path: 'test-results/calm-noface.png' });
  await expect.poll(async () => types(await dbg(page)), { timeout: 20_000 }).toContain('FACE_BACK');
  const d = await dbg(page);
  console.log('calm lookaway events:', types(d).join(' '));
  expect(types(d)).toContain('FACE_LOST_NOTICE');
  expect(types(d)).not.toContain('ALARM_START');
  expect(errors).toEqual([]);
  await browser.close();
});

test('꼼꼼 모드: 같은 영상에서 큰 경보(예전 동작)', async () => {
  const browser = await launchWithVideo('lookaway');
  const { page } = await openApp(browser, 3000, 'careful');
  await expect.poll(async () => types(await dbg(page)), { timeout: 60_000 }).toContain('ALARM_START');
  await browser.close();
});

test('편안 모드: 2초 눈 감김은 그대로 큰 경보(작게 시작) → 그 뒤 "꼼꼼히 살피는 중" 표시', async () => {
  const browser = await launchWithVideo('scenario');
  const { page, errors } = await openApp(browser, 3000, 'calm');
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect.poll(async () => types(await dbg(page)), { timeout: 60_000, intervals: [200] }).toContain('ALARM_STOP');
  const d = await dbg(page);
  console.log('calm scenario events:', JSON.stringify(d.events));
  const first = d.events.find((e) => e.type === 'ALARM_START') as { reason?: string; gentle?: boolean };
  expect(first.reason).toBe('eyes');
  expect(first.gentle).toBe(true);
  expect(types(d)).toContain('WATCH_START');
  await expect(page.getByText('잠깐 더 꼼꼼히 살피고 있어요')).toBeVisible();
  await page.screenshot({ path: 'test-results/calm-watching.png' });
  expect(errors).toEqual([]);
  await browser.close();
});

test('시작 화면: 알림 방식 기본값은 "편안하게", 바꾸면 설명이 바뀐다', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 860 });
  await page.goto('/');
  await expect(page.locator('#alert-mode')).toHaveValue('calm');
  await expect(page.locator('#mode-hint')).toContainText('평소 행동에는 울리지 않아요');
  await page.screenshot({ path: 'test-results/start-calm.png', fullPage: true });
  await page.locator('#alert-mode').selectOption('careful');
  await expect(page.locator('#mode-hint')).toContainText('자주 울릴 수 있어요');
});

test('편안 모드: 차에서 내림(얼굴이 18초 안 보임) → 작은 소리 한 번 뒤 "자리를 비웠어요"로 조용, 돌아오면 다시 정상', async () => {
  const browser = await launchWithVideo('getout');
  const { page, errors } = await openApp(browser, 3000, 'calm');
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await expect.poll(async () => (await dbg(page)).status, { timeout: 40_000, intervals: [200] }).toBe('away');
  await expect(page.getByText('자리를 비웠어요')).toBeVisible();
  await page.screenshot({ path: 'test-results/calm-away.png' });
  await expect.poll(async () => (await dbg(page)).status, { timeout: 20_000, intervals: [200] }).toBe('normal');
  const d = await dbg(page);
  console.log('getout:', JSON.stringify(types(d)));
  expect(types(d)).not.toContain('ALARM_START');
  expect(types(d).filter((x) => x === 'FACE_LOST_NOTICE').length).toBe(1);
  expect(types(d)).toContain('AWAY');
  expect(errors).toEqual([]);
  await browser.close();
});

test('안내 카드(쉬어 가세요, 다시 보정)는 누르지 않아도 저절로 닫힌다', async () => {
  const browser = await launchWithVideo('open');
  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  await page.goto('/?debug=1&calibMs=3000&mode=calm&cardMs=2500');
  await page.getByRole('button', { name: '시작' }).click();
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  type Fire = { __debug: { fire: (e: object) => void } };
  await page.evaluate(() => (window as unknown as Fire).__debug.fire({ type: 'BREAK_SUGGEST', t: 0, slowBlinks: 4, nodBlips: 0 }));
  await expect(page.locator('#break-card')).toBeVisible();
  await expect(page.getByText('저절로 닫혀요')).toBeVisible();
  await page.screenshot({ path: 'test-results/break-card.png' });
  await expect(page.locator('#break-card')).toBeHidden({ timeout: 4000 });
  await page.evaluate(() => (window as unknown as Fire).__debug.fire({ type: 'RECAL_SUGGEST', t: 0 }));
  await expect(page.locator('#recal-card')).toBeVisible();
  await page.screenshot({ path: 'test-results/recal-card.png' });
  await expect(page.locator('#recal-card')).toBeHidden({ timeout: 4000 });
  await browser.close();
});

test('예전 판이 떠 있으면 시작 화면에서 한 번만 스스로 새로 열고, 살피는 중에는 새로 열지 않는다', async () => {
  const browser = await launchWithVideo('open');
  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  let asked = 0;
  await page.route('**/version.json*', (route) => {
    asked++;
    return route.fulfill({ json: { build: '다른 판' } });
  });
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('/?debug=1&calibMs=3000&mode=calm');
  await expect.poll(() => loads, { timeout: 10_000 }).toBe(2); // 처음 열림 + 스스로 새로 열림 1번
  await page.waitForTimeout(1500);
  expect(loads).toBe(2); // 같은 판으로 또 새로 열지 않는다
  await page.getByRole('button', { name: '시작' }).click();
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 45_000 }).toBe('monitor');
  await page.evaluate(() => sessionStorage.clear());
  const before = asked;
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await page.waitForTimeout(1500);
  expect(loads).toBe(2);
  expect(asked).toBe(before); // 살피는 중에는 물어보지도 않는다
  await browser.close();
});
