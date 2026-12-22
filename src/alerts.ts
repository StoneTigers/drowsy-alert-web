// 소리(Web Audio 합성), 진동. 로직 없음: 시키는 대로 울리기만 한다.
let ctx: AudioContext | null = null;
let alarmTimer: number | null = null;
let vibrateTimer: number | null = null;

/** [시작] 버튼 클릭 핸들러 안에서 불러야 한다 (브라우저 자동재생 정책) */
export async function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state !== 'running') await ctx.resume();
  tone(1, 0.01, 0.0001); // 무음 한 번 재생 (iOS 잠금 해제)
}

function tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', at = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export function softBeep() {
  tone(880, 0.25, 0.35);
}

let softTimer: number | null = null;

/** 작은 경보 반복: 얼굴이 돌아오거나 큰 경보로 넘어갈 때까지 1.5초마다 띵 */
export function startSoftRepeat() {
  if (softTimer !== null) return;
  softBeep();
  softTimer = window.setInterval(softBeep, 1500);
}

export function stopSoftRepeat() {
  if (softTimer !== null) clearInterval(softTimer);
  softTimer = null;
}

export function breakChime() {
  tone(660, 0.3, 0.4, 'sine', 0);
  tone(880, 0.3, 0.4, 'sine', 0.3);
  tone(1100, 0.5, 0.4, 'sine', 0.6);
}

/** 부드럽게 시작하는 경보의 소리 크기: 처음 RAMP_PULSES번(약 1.7초)에 걸쳐 작게 시작해 끝까지 커진다 */
const RAMP_PULSES = 4;
const RAMP_START = 0.3;
const FULL = 0.9;

/**
 * 큰 경보. gentle이면 작게 시작해 약 1.7초 만에 끝까지 커진다 (편안 모드).
 * 금방 눈을 뜨면 작은 소리만 듣고 끝나고, 계속 감고 있으면 예전과 같은 크기로 울린다. 울리기 시작하는 시각은 같다.
 */
export function startAlarm(gentle = false) {
  if (alarmTimer !== null) return;
  let n = 0;
  const pulse = () => {
    const k = gentle ? Math.min(1, n / RAMP_PULSES) : 1;
    const gain = RAMP_START + (FULL - RAMP_START) * k;
    // 작게 시작할 때는 덜 날카로운 소리로
    const type: OscillatorType = k < 1 ? 'triangle' : 'square';
    tone(1000, 0.18, gain, type, 0);
    tone(1400, 0.18, gain, type, 0.2);
    n++;
  };
  pulse();
  alarmTimer = window.setInterval(pulse, 420);
  if ('vibrate' in navigator) {
    navigator.vibrate(gentle ? [150] : [400, 150, 400]);
    vibrateTimer = window.setInterval(() => navigator.vibrate([400, 150, 400]), 1000);
  }
}

export function stopAlarm() {
  stopSoftRepeat();
  if (alarmTimer !== null) clearInterval(alarmTimer);
  if (vibrateTimer !== null) clearInterval(vibrateTimer);
  alarmTimer = vibrateTimer = null;
  if ('vibrate' in navigator) navigator.vibrate(0);
}

export function testSound(gentle = false) {
  softBeep();
  setTimeout(() => {
    startAlarm(gentle);
    setTimeout(stopAlarm, gentle ? 2600 : 1200);
  }, 600);
}
