// DOM 갱신만 담당. 판정 로직 없음.
import { onLangChange, t, type Key } from './i18n';
import type { AlarmReason, Status } from './types';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export type Screen = 'start' | 'calib' | 'monitor';

export function showScreen(s: Screen) {
  for (const name of ['start', 'calib', 'monitor'] as const) $(`screen-${name}`).hidden = name !== s;
  $('video-wrap').hidden = s === 'start';
  if (s !== 'monitor') setStatus('normal');
}

const ICON: Record<Status, string> = {
  normal: '🙂',
  noeyes: '🕶️',
  nod: '😟',
  halfclosed: '😪',
  caution: '😑',
  noface: '🔍',
  headdrop: '😴',
  alarm: '🚨',
};

let current: Status | null = null;
let currentReason: AlarmReason | null = null;

function renderStatus() {
  if (!current) return;
  $('status-icon').textContent = ICON[current];
  $('status-text').textContent = t(`status.${current}`);
  $('status-sub').textContent =
    current === 'alarm' && currentReason ? t(`alarm.${currentReason}`) : t(`status.${current}.sub`);
}

export function setStatus(s: Status, reason?: AlarmReason) {
  if (s === current && (reason ?? null) === currentReason) return;
  current = s;
  currentReason = reason ?? null;
  $('app').dataset.status = s;
  renderStatus();
}

/** 눈 뜬 정도 막대: 보정값 대비 비율 (0~1.2를 0~100%로) */
export function setMeter(ratio: number | undefined, closeRatio: number) {
  const pct = (r: number) => `${Math.max(0, Math.min(100, (r / 1.2) * 100))}%`;
  $('meter-fill').style.width = ratio === undefined ? '0%' : pct(ratio);
  $('meter-line').style.left = pct(closeRatio);
}

let calibMsg: Key = 'calib.msg';

export function setCalibProgress(elapsed: number, total: number, msg?: Key) {
  $('calib-count').textContent = String(Math.max(0, Math.ceil((total - elapsed) / 1000)));
  $('calib-bar').style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
  if (msg !== undefined) {
    calibMsg = msg;
    $('calib-msg').textContent = t(msg);
  }
}

let breakByNods = false;

export function showBreakCard(show: boolean, byNods = false) {
  $('break-card').hidden = !show;
  if (show) {
    breakByNods = byNods;
    $('break-msg').textContent = t(byNods ? 'break.nods' : 'break.blinks');
  }
}

/** 평소(보정) 대비 고개 기울기. 숫자를 보여 줘서 실제로 각도가 잡히는지 사람이 확인할 수 있게 한다. */
let lastTilt: [number | undefined, number] = [undefined, 0];

export function setTilt(deg: number | undefined, tiltDeg: number) {
  lastTilt = [deg, tiltDeg];
  $('tilt').textContent =
    deg === undefined ? t('tilt.none') : t('tilt.value', { deg: Math.round(deg), limit: tiltDeg });
}

export function showRecalCard(show: boolean) {
  $('recal-card').hidden = !show;
}

/** 언어를 바꾸면 지금 보이는 바뀌는 문구도 다시 쓴다 */
onLangChange(() => {
  renderStatus();
  $('calib-msg').textContent = t(calibMsg);
  $('break-msg').textContent = t(breakByNods ? 'break.nods' : 'break.blinks');
  setTilt(...lastTilt);
});

export function showError(msg: string | null) {
  const el = $('start-error');
  el.hidden = !msg;
  el.textContent = msg ?? '';
}
