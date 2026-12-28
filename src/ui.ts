// DOM 갱신만 담당. 판정 로직 없음.
import type { AlarmReason, Status } from './types';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export type Screen = 'start' | 'calib' | 'monitor';

export function showScreen(s: Screen) {
  for (const name of ['start', 'calib', 'monitor'] as const) $(`screen-${name}`).hidden = name !== s;
  $('video-wrap').hidden = s === 'start';
  if (s !== 'monitor') setStatus('normal');
}

const TEXT: Record<Status, { icon: string; text: string; sub: string }> = {
  normal: { icon: '🙂', text: '정상', sub: '눈을 잘 뜨고 있어요' },
  noeyes: { icon: '🕶️', text: '눈이 잘 안 보여요', sub: '선글라스를 벗으면 더 잘 살필 수 있어요. 지금은 고개로 살펴요' },
  nod: { icon: '😟', text: '고개가 기울었어요', sub: '고개를 바로 들고 앞을 보세요' },
  halfclosed: { icon: '😪', text: '눈이 반쯤 감겨 있어요', sub: '졸리면 안전한 곳에서 쉬어 가세요' },
  caution: { icon: '😑', text: '주의', sub: '눈이 감기고 있어요' },
  noface: { icon: '🔍', text: '얼굴이 안 보여요', sub: '카메라 각도와 조명을 확인해 주세요' },
  away: { icon: '💤', text: '자리를 비웠어요', sub: '소리를 끄고 기다릴게요. 얼굴이 보이면 다시 살펴요' },
  headdrop: { icon: '😴', text: '고개가 떨어졌어요', sub: '고개를 들어 주세요' },
  alarm: { icon: '🚨', text: '일어나세요!', sub: '' },
};

const ALARM_SUB: Record<AlarmReason, string> = {
  eyes: '눈이 자꾸 감겨요',
  nod: '고개가 떨어졌어요',
  face: '얼굴이 계속 안 보여요',
};

let current: Status | null = null;
let currentReason: AlarmReason | null = null;

export function setStatus(s: Status, reason?: AlarmReason) {
  if (s === current && reason === currentReason) return;
  current = s;
  currentReason = reason ?? null;
  $('app').dataset.status = s;
  const t = TEXT[s];
  $('status-icon').textContent = t.icon;
  $('status-text').textContent = t.text;
  $('status-sub').textContent = s === 'alarm' && reason ? ALARM_SUB[reason] : t.sub;
}

/** 눈 뜬 정도 막대: 보정값 대비 비율 (0~1.2를 0~100%로) */
export function setMeter(ratio: number | undefined, closeRatio: number) {
  const pct = (r: number) => `${Math.max(0, Math.min(100, (r / 1.2) * 100))}%`;
  $('meter-fill').style.width = ratio === undefined ? '0%' : pct(ratio);
  $('meter-line').style.left = pct(closeRatio);
}

export function setCalibProgress(elapsed: number, total: number, msg?: string) {
  $('calib-count').textContent = String(Math.max(0, Math.ceil((total - elapsed) / 1000)));
  $('calib-bar').style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
  if (msg !== undefined) $('calib-msg').textContent = msg;
}

/** 카드를 보여 주고 hideMs 뒤 저절로 닫는다 (운전 중에 화면을 누르지 않아도 되게). 다시 뜨면 시간을 새로 센다 */
const cardTimers = new Map<string, number>();
function showCard(id: string, show: boolean, hideMs: number) {
  window.clearTimeout(cardTimers.get(id));
  cardTimers.delete(id);
  $(id).hidden = !show;
  if (!show) return;
  $(`${id}-note`).textContent = `${Math.round(hideMs / 1000)}초 뒤 저절로 닫혀요. 누르지 않아도 돼요.`;
  cardTimers.set(id, window.setTimeout(() => showCard(id, false, hideMs), hideMs));
}

export function showBreakCard(show: boolean, byNods = false, hideMs = 10_000) {
  showCard('break-card', show, hideMs);
  if (show)
    $('break-msg').textContent = byNods
      ? '고개가 꾸벅꾸벅 떨어지고 있어요. 안전한 곳에서 쉬어 가세요.'
      : '느린 깜빡임이 자주 보여요. 안전한 곳에서 쉬어 가세요.';
}

/** 평소(보정) 대비 고개 기울기. 숫자를 보여 줘서 실제로 각도가 잡히는지 사람이 확인할 수 있게 한다. */
export function setTilt(deg: number | undefined, tiltDeg: number) {
  $('tilt').textContent = deg === undefined ? '고개 기울기 -' : `고개 기울기 ${Math.round(deg)}° (${tiltDeg}° 넘으면 살펴요)`;
}

/** 편안 모드에서 졸음 기미가 보여 꼼꼼히 살피는 중임을 알린다 */
export function showWatching(show: boolean) {
  $('watch').hidden = !show;
}

export function showRecalCard(show: boolean, hideMs = 15_000) {
  showCard('recal-card', show, hideMs);
}

export function showError(msg: string | null) {
  const el = $('start-error');
  el.hidden = !msg;
  el.textContent = msg ?? '';
}
