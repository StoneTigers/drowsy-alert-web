import { reloadIfOutdated } from './version';
import { breakChime, softBeep, startAlarm, startSoftRepeat, stopAlarm, stopSoftRepeat, testSound, unlockAudio } from './alerts';
import { CALIBRATION_MESSAGE, computeCalibration } from './calibration';
import { startCamera, stopCamera } from './camera';
import { makeConfig, type AlertMode, type Config, type Sensitivity } from './config';
import * as debug from './debug';
import { initialState, isWatching, perclos, statusOf, step, type DetectorState } from './detector';
import { createLandmarker, type Landmarker } from './landmarker';
import type { Calibration, DetectorEvent, Sample } from './types';
import {
  $,
  setCalibProgress,
  setMeter,
  setStatus,
  setTilt,
  showBreakCard,
  showError,
  showRecalCard,
  showScreen,
  showWatching,
} from './ui';
import { keepScreenOn, releaseScreen } from './wakelock';

type Phase = 'start' | 'loading' | 'calib' | 'monitor' | 'paused';

const params = new URLSearchParams(location.search);
const sensSelect = $<HTMLSelectElement>('sensitivity');
sensSelect.value = (localStorage.getItem('sensitivity') as Sensitivity) ?? 'normal';

// 알림 방식: 기본은 '편안하게'. 주소에 ?mode=careful 을 붙이면 그 한 번만 꼼꼼하게 (테스트용)
const modeSelect = $<HTMLSelectElement>('alert-mode');
const urlMode = params.get('mode');
modeSelect.value =
  urlMode === 'calm' || urlMode === 'careful' ? urlMode : ((localStorage.getItem('alertMode') as AlertMode) ?? 'calm');
const MODE_HINT: Record<AlertMode, string> = {
  calm: '내비 보기, 웃기, 뒤돌아보기 같은 평소 행동에는 울리지 않아요. 눈이 1.3초 넘게 감기면 바로 울리고, 졸린 기미가 보이면 그때부터 3분 동안은 1초 만에 울려요.',
  careful: '눈이 가늘어지거나 고개가 조금만 기울어도 바로 알려요. 졸음이 걱정되는 밤길에 좋아요. 대신 안 졸 때도 자주 울릴 수 있어요.',
};
const showModeHint = () => ($('mode-hint').textContent = MODE_HINT[modeSelect.value as AlertMode]);
showModeHint();

let cfg: Config = makeConfig(sensSelect.value as Sensitivity, modeSelect.value as AlertMode);
// 테스트용: ?debug=1&calibMs=3000 으로 보정 시간을 줄일 수 있다 (디버그 모드에서만)
if (debug.DEBUG && params.get('calibMs')) cfg.calibration.durationMs = Number(params.get('calibMs'));
// 테스트용: ?debug=1&cardMs=2000 으로 안내 카드가 닫히는 시간을 줄이고, __debug.fire(이벤트)로 안내를 띄워 볼 수 있다
if (debug.DEBUG && params.get('cardMs')) cfg.cards = { breakHideMs: Number(params.get('cardMs')), recalHideMs: Number(params.get('cardMs')) };
if (debug.DEBUG) debug.info.fire = (e) => handle(e);

const video = $<HTMLVideoElement>('video');
let stream: MediaStream | null = null;
let landmarker: Landmarker | null = null;
let phase: Phase = 'start';
let calibStart = 0;
let calibSamples: Sample[] = [];
let calibration: Calibration | null = null;
let det: DetectorState = initialState();
let loopId = 0;

function setPhase(p: Phase) {
  phase = p;
  debug.info.phase = p;
}

function beginCalibration(msg = '정면을 보고 평소처럼 눈을 뜨고 계세요.') {
  stopAlarm();
  showBreakCard(false);
  showRecalCard(false);
  calibSamples = [];
  calibStart = performance.now();
  setPhase('calib');
  showScreen('calib');
  setCalibProgress(0, cfg.calibration.durationMs, msg);
}

function beginMonitoring(cal: Calibration) {
  calibration = cal;
  debug.info.calibration = cal;
  debug.info.calibrationError = null;
  det = initialState();
  setPhase('monitor');
  showScreen('monitor');
}

function handle(e: DetectorEvent) {
  debug.logEvent(e);
  switch (e.type) {
    case 'SOFT_BEEP':
    case 'NOD_NOTICE':
    case 'FACE_LOST_NOTICE':
    case 'HALF_CLOSED_NOTICE':
      softBeep();
      break;
    case 'HEAD_DROP_NOTICE':
      startSoftRepeat();
      break;
    case 'FACE_BACK':
    case 'AWAY':
      stopSoftRepeat();
      break;
    case 'ALARM_START':
      stopSoftRepeat();
      // 소리는 나중에 따로 정하기로 해서(2026-12-25) 지금은 예전 소리 그대로. 작게 시작하는 소리는 startAlarm(e.gentle === true)로 켤 수 있다
      startAlarm();
      break;
    case 'ALARM_STOP':
      stopAlarm();
      break;
    case 'RECAL_SUGGEST':
      showRecalCard(true, cfg.cards.recalHideMs);
      break;
    case 'BREAK_SUGGEST':
      breakChime();
      showBreakCard(true, e.nodBlips > 0 && e.slowBlinks < cfg.slowBlink.count, cfg.cards.breakHideMs);
      break;
  }
}

function onFrame() {
  if (!landmarker || (phase !== 'calib' && phase !== 'monitor')) return;
  if (video.readyState < 2) return;
  const now = performance.now();
  const s = landmarker.detect(video, now);
  debug.record(s);

  if (phase === 'calib') {
    calibSamples.push(s);
    const elapsed = now - calibStart;
    setCalibProgress(elapsed, cfg.calibration.durationMs);
    if (elapsed >= cfg.calibration.durationMs) {
      const r = computeCalibration(calibSamples, cfg);
      if (r.ok) beginMonitoring(r.calibration);
      else {
        debug.info.calibrationError = r.reason;
        beginCalibration(CALIBRATION_MESSAGE[r.reason]);
      }
    }
  } else if (phase === 'monitor' && calibration) {
    const r = step(det, s, calibration, cfg);
    det = r.state;
    r.events.forEach(handle);
    const alarmReason = [...debug.info.events].reverse().find((e) => e.type === 'ALARM_START');
    const st = statusOf(det, now, cfg);
    debug.info.status = st;
    setStatus(st, st === 'alarm' && alarmReason?.type === 'ALARM_START' ? alarmReason.reason : undefined);
    setMeter(s.ear !== undefined ? s.ear / calibration.openEAR : undefined, cfg.closeRatio);
    setTilt(s.faceFound ? (det.headPitch ?? undefined) : undefined, cfg.calm?.tiltDeg ?? cfg.headNod.tiltDeg);
    showWatching(isWatching(det, now));
    debug.info.watching = isWatching(det, now);
    debug.render({
      openEAR: calibration.openEAR.toFixed(3),
      closeAt: (calibration.openEAR * cfg.closeRatio).toFixed(3),
      PERCLOS: `${(perclos(det, now, cfg) * 100).toFixed(1)}%`,
      slowBlinks60s: det.slowBlinks.length,
      yaw: det.headYaw?.toFixed(0) ?? '-',
    });
  }
}

function loop() {
  const id = ++loopId;
  const useRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const tick = () => {
    if (id !== loopId) return;
    try {
      onFrame();
    } catch (e) {
      console.error(e);
    }
    if (useRVFC) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  tick();
}

async function start() {
  showError(null);
  const btn = $<HTMLButtonElement>('btn-start');
  btn.disabled = true;
  btn.textContent = '준비 중...';
  try {
    await unlockAudio(); // 클릭 핸들러 안에서
    await keepScreenOn();
    setPhase('loading');
    stream = await startCamera(video);
    $('video-wrap').hidden = false;
    landmarker ??= await createLandmarker();
    debug.info.delegate = landmarker.delegate;
    beginCalibration();
    loop();
  } catch (e) {
    console.error(e);
    const name = (e as Error).name;
    showError(
      name === 'NotAllowedError'
        ? '카메라 권한이 필요해요. 주소창의 카메라 아이콘에서 허용해 주세요.'
        : name === 'NotFoundError'
          ? '카메라를 찾을 수 없어요.'
          : `시작하지 못했어요: ${(e as Error).message}`,
    );
    stop();
  } finally {
    btn.disabled = false;
    btn.textContent = '시작';
  }
}

function stop() {
  loopId++;
  stopAlarm();
  stopCamera(stream);
  stream = null;
  releaseScreen();
  showBreakCard(false);
  setPhase('start');
  showScreen('start');
}

$('btn-start').addEventListener('click', start);
$('btn-stop').addEventListener('click', stop);
$('btn-recal').addEventListener('click', () => beginCalibration());
$('btn-recal-yes').addEventListener('click', () => beginCalibration());
$('btn-recal-no').addEventListener('click', () => showRecalCard(false));
$('btn-break-ok').addEventListener('click', () => showBreakCard(false));
$('btn-sound').addEventListener('click', async () => {
  await unlockAudio();
  testSound();
});
$('btn-export').addEventListener('click', debug.exportSamples);
$('btn-mark').addEventListener('click', () => {
  debug.mark(performance.now());
  debug.render({});
});
function remakeConfig() {
  const d = cfg.calibration.durationMs;
  const cards = cfg.cards;
  cfg = makeConfig(sensSelect.value as Sensitivity, modeSelect.value as AlertMode);
  cfg.calibration.durationMs = d;
  cfg.cards = cards;
}
sensSelect.addEventListener('change', () => {
  localStorage.setItem('sensitivity', sensSelect.value);
  remakeConfig();
});
modeSelect.addEventListener('change', () => {
  localStorage.setItem('alertMode', modeSelect.value);
  showModeHint();
  remakeConfig();
});

// 탭이 가려지면 카메라가 멈추므로 감시를 멈추고, 돌아오면 상태를 초기화해서 다시 시작
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && phase === 'monitor') {
    stopAlarm();
    setPhase('paused');
    $('paused').hidden = false;
  } else if (document.visibilityState === 'visible' && phase === 'paused') {
    $('paused').hidden = true;
    det = initialState();
    setPhase('monitor');
  }
});

$('debug').hidden = !debug.DEBUG;
$('version').textContent = `버전 ${__BUILD__}`;

// 예전 판이 떠 있으면 새 판으로 다시 연다. 시작 화면에서만: 살피는 중(운전 중)에는 절대 새로 열지 않는다.
const refreshIfOld = () => void reloadIfOutdated(__BUILD__, () => phase);
refreshIfOld();
window.addEventListener('pageshow', refreshIfOld);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshIfOld();
});
showScreen('start');
