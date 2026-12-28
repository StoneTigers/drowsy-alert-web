// 공개 링크를 다시 열었는데 예전 판이 그대로 떠 있는 일을 막는다 (2026-12-28: 12월 25일 판으로 시험한 일이 있었음).
// 같은 사이트의 version.json(판 이름만 들어 있음)만 읽는다. 다른 곳으로 보내는 것은 없다.

/** 새로 열어야 하나: 시작 화면이고, 올라가 있는 판이 지금 판과 다르고, 그 판으로 이미 한 번 새로 열어 보지 않았을 때만 */
export function shouldReload(current: string, latest: unknown, phase: string, triedFor: string | null): boolean {
  if (phase !== 'start') return false; // 보정·살피는 중·잠시 멈춤: 운전 중일 수 있으니 건드리지 않는다
  if (typeof latest !== 'string' || latest === '') return false;
  if (latest === current) return false;
  return triedFor !== latest; // 새로 열어도 예전 판이 오는 경우(중간 보관함) 끝없이 새로 열지 않게
}

const KEY = 'reloadTriedFor';

export async function reloadIfOutdated(current: string, phaseNow: () => string): Promise<void> {
  if (phaseNow() !== 'start') return;
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const latest = ((await res.json()) as { build?: unknown }).build;
    // 답을 기다리는 사이 [시작]을 눌렀을 수 있으니 지금 단계로 다시 본다
    if (!shouldReload(current, latest, phaseNow(), sessionStorage.getItem(KEY))) return;
    sessionStorage.setItem(KEY, latest as string);
    location.reload();
  } catch {
    // 인터넷이 없거나 파일이 없으면(개발 중) 그냥 지금 판을 쓴다
  }
}
