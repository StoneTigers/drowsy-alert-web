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
  halfclosed: { icon: '😪', text: '눈이 반쯤 감겨 있어요', sub: '졸리면 안전한 곳에서 쉬어 가세요' },
  caution: { icon: '😑', text: '주의', sub: '눈이 감기고 있어요' },
  noface: { icon: '🔍', text: '얼굴이 안 보여요', sub: '카메라 각도와 조명을 확인해 주세요' },
  headdrop: { icon: '😴', text: '고개가 떨어졌어요', sub: '고개를 들어 주세요' },
  alarm: { icon: '🚨', text: '일어나세요!', sub: '' },
};

const ALARM_SUB: Record<AlarmReason, string> = {
  eyes: '눈이 1초 넘게 감겼어요',
  nod: '고개가 떨어졌어요',
  face: '얼굴이 3.5초 넘게 안 보여요',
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

export function showBreakCard(show: boolean) {
  $('break-card').hidden = !show;
}

export function showRecalCard(show: boolean) {
  $('recal-card').hidden = !show;
}

export function showError(msg: string | null) {
  const el = $('start-error');
  el.hidden = !msg;
  el.textContent = msg ?? '';
}
