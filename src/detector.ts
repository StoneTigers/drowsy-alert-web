// 순수 상태 기계: (상태, 측정값) → (새 상태, 이벤트). DOM/오디오/시계 호출 금지. 시간은 sample.t만 쓴다.
import type { Config } from './config';
import type { AlarmReason, Calibration, DetectorEvent, Sample, Status } from './types';

export interface DetectorState {
  eyesClosed: boolean;
  closedSince: number | null;
  openSince: number | null; // 경보 중 눈을 뜬 시각 (해제 대기)
  softBeeped: boolean;
  eyeAlarm: boolean;

  nodSince: number | null;
  nodAlarm: boolean;

  lastFaceAt: number | null;
  faceNotice: boolean;
  faceAlarm: boolean;

  alarmOn: boolean;
  slowBlinks: number[]; // 느린 깜빡임이 끝난 시각들
  lastBreakAt: number | null;
  closures: { start: number; end: number | null }[]; // PERCLOS 계산용
}

export function initialState(): DetectorState {
  return {
    eyesClosed: false,
    closedSince: null,
    openSince: null,
    softBeeped: false,
    eyeAlarm: false,
    nodSince: null,
    nodAlarm: false,
    lastFaceAt: null,
    faceNotice: false,
    faceAlarm: false,
    alarmOn: false,
    slowBlinks: [],
    lastBreakAt: null,
    closures: [],
  };
}

/** 실제 blendshape 기준: 평소 값이 높은 사람(눈이 가는 사람)에게 오보가 나지 않도록 보정값 반영 */
export function effectiveBlinkThreshold(cal: Calibration, cfg: Config): number {
  return Math.min(cfg.blinkThresholdMax, Math.max(cfg.blinkThreshold, cal.baseBlink + cfg.blinkMargin));
}

export function step(
  prev: DetectorState,
  s: Sample,
  cal: Calibration,
  cfg: Config,
): { state: DetectorState; events: DetectorEvent[] } {
  const st: DetectorState = {
    ...prev,
    slowBlinks: prev.slowBlinks,
    closures: prev.closures,
  };
  const ev: DetectorEvent[] = [];
  const t = s.t;
  if (st.lastFaceAt === null) st.lastFaceAt = t;

  // ---- 얼굴 놓침 ----
  if (s.faceFound) {
    if (st.faceNotice || st.faceAlarm) ev.push({ type: 'FACE_BACK', t });
    st.faceNotice = false;
    st.faceAlarm = false;
    st.lastFaceAt = t;
  } else {
    const lost = t - st.lastFaceAt;
    if (!st.faceNotice && lost >= cfg.faceLost.noticeMs) {
      st.faceNotice = true;
      ev.push({ type: 'FACE_LOST_NOTICE', t });
    }
    if (lost >= cfg.faceLost.alarmMs) st.faceAlarm = true;
  }

  // ---- 눈 감김 ----
  // 얼굴이 안 보일 때는 눈 상태를 바꾸지 않는다: 감긴 채 고개가 떨어지면 감김 시간이 계속 흐른다 (놓치지 않기 우선).
  if (s.faceFound && s.ear !== undefined) {
    const blinkTh = effectiveBlinkThreshold(cal, cfg);
    const blink = s.blink ?? 0;
    const closedNow = s.ear < cal.openEAR * cfg.closeRatio || blink >= blinkTh;
    const openNow = s.ear > cal.openEAR * cfg.reopenRatio && blink < blinkTh;

    if (!st.eyesClosed && closedNow) {
      st.eyesClosed = true;
      st.closedSince = t;
      st.openSince = null;
      st.softBeeped = false;
      st.closures = [...st.closures, { start: t, end: null }];
    } else if (st.eyesClosed && openNow) {
      const dur = t - (st.closedSince as number);
      st.eyesClosed = false;
      st.closedSince = null;
      st.openSince = t;
      st.closures = st.closures.map((c, i) => (i === st.closures.length - 1 ? { ...c, end: t } : c));
      if (dur >= cfg.slowBlink.minMs && dur < cfg.slowBlink.maxMs) {
        st.slowBlinks = [...st.slowBlinks, t];
      }
    }
  }

  if (st.eyesClosed && st.closedSince !== null) {
    const dur = t - st.closedSince;
    if (!st.softBeeped && dur >= cfg.softBeepMs) {
      st.softBeeped = true;
      if (dur < cfg.alarmMs) ev.push({ type: 'SOFT_BEEP', t });
    }
    if (dur >= cfg.alarmMs) st.eyeAlarm = true;
  } else if (st.eyeAlarm && st.openSince !== null && t - st.openSince >= cfg.reopenHoldMs) {
    st.eyeAlarm = false;
  }

  // ---- 느린 깜빡임 누적 ----
  st.slowBlinks = st.slowBlinks.filter((x) => t - x <= cfg.slowBlink.windowMs);
  if (
    st.slowBlinks.length >= cfg.slowBlink.count &&
    (st.lastBreakAt === null || t - st.lastBreakAt >= cfg.slowBlink.cooldownMs)
  ) {
    st.lastBreakAt = t;
    ev.push({ type: 'BREAK_SUGGEST', t, slowBlinks: st.slowBlinks.length });
  }

  // ---- 고개 숙임 (앞뒤 어느 쪽이든 크게 기울면) ----
  if (s.faceFound && s.pitchDeg !== undefined) {
    const delta = Math.abs(s.pitchDeg - cal.basePitch);
    if (delta >= cfg.headNod.deltaDeg) {
      if (st.nodSince === null) st.nodSince = t;
      if (t - st.nodSince >= cfg.headNod.holdMs) st.nodAlarm = true;
    } else if (delta < cfg.headNod.releaseDeg) {
      st.nodSince = null;
      st.nodAlarm = false;
    }
  }

  // ---- 경보 합치기 ----
  const alarmNow = st.eyeAlarm || st.nodAlarm || st.faceAlarm;
  if (alarmNow && !st.alarmOn) {
    const reason: AlarmReason = st.eyeAlarm ? 'eyes' : st.nodAlarm ? 'nod' : 'face';
    ev.push({ type: 'ALARM_START', t, reason });
  } else if (!alarmNow && st.alarmOn) {
    ev.push({ type: 'ALARM_STOP', t });
  }
  st.alarmOn = alarmNow;

  // 오래된 감김 기록 정리
  st.closures = st.closures.filter((c) => c.end === null || t - c.end <= cfg.perclosWindowMs);

  return { state: st, events: ev };
}

export function statusOf(st: DetectorState, t: number, cfg: Config): Status {
  if (st.alarmOn) return 'alarm';
  if (st.faceNotice) return 'noface';
  if (st.eyesClosed && st.closedSince !== null && t - st.closedSince >= cfg.softBeepMs) return 'caution';
  return 'normal';
}

/** 최근 window 동안 눈이 감겨 있던 시간 비율 (0~1) */
export function perclos(st: DetectorState, t: number, cfg: Config): number {
  const from = t - cfg.perclosWindowMs;
  let closed = 0;
  for (const c of st.closures) {
    const a = Math.max(c.start, from);
    const b = c.end ?? t;
    if (b > a) closed += b - a;
  }
  return Math.min(1, closed / cfg.perclosWindowMs);
}

/** 테스트/재생용: 샘플 시간열 전체를 돌려 이벤트 목록을 얻는다 */
export function run(samples: readonly Sample[], cal: Calibration, cfg: Config): DetectorEvent[] {
  let st = initialState();
  const all: DetectorEvent[] = [];
  for (const s of samples) {
    const r = step(st, s, cal, cfg);
    st = r.state;
    all.push(...r.events);
  }
  return all;
}
