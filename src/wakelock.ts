let lock: WakeLockSentinel | null = null;
let wanted = false;

export async function keepScreenOn(): Promise<boolean> {
  wanted = true;
  try {
    if (!('wakeLock' in navigator)) return false;
    lock = await navigator.wakeLock.request('screen');
    return true;
  } catch {
    return false;
  }
}

export function releaseScreen() {
  wanted = false;
  lock?.release().catch(() => {});
  lock = null;
}

document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') keepScreenOn();
});
