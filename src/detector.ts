// 순수 상태 기계: (상태, 측정값) → (새 상태, 이벤트). DOM/오디오/시계 호출 금지. 시간은 sample.t만 쓴다.
import type { Config } from './config';
import type { AlarmReason, Calibration, DetectorEvent, Sample, Status } from './types';

export interface DetectorState {
  eyesClosed: boolean;
  closedSince: number | null;
  closedMinEar: number; // 이번 감김 동안 가장 낮았던 EAR (빠른 깜빡임 판별용)
  flickerPeak: number | null; // 감김 중 확 올라온 봉우리 (빠른 깜빡임 판별용)
  openSince: number | null; // 경보 중 눈을 뜬 시각 (해제 대기)
  softBeeped: boolean;
  eyeAlarm: boolean;

  nodSince: number | null;
  nodAlarm: boolean;

  lastFaceAt: number | null;
  faceMissing: boolean;
  lostAfterDrop: boolean; // 고개가 떨어지는 징후 직후에 얼굴을 놓쳤는지
  dropNotice: boolean;
  recent: { t: number; closed: boolean; pitchDelta: number; faceY?: number }[]; // 얼굴이 보인 최근 프레임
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
    closedMinEar: Infinity,
    flickerPeak: null,
    openSince: null,
    softBeeped: false,
    eyeAlarm: false,
    nodSince: null,
    nodAlarm: false,
    lastFaceAt: null,
    faceMissing: false,
    lostAfterDrop: false,
    dropNotice: false,
    recent: [],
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
    if (st.faceNotice || st.faceAlarm || st.dropNotice) ev.push({ type: 'FACE_BACK', t });
    st.faceNotice = false;
    st.faceAlarm = false;
    st.dropNotice = false;
    st.faceMissing = false;
    st.lostAfterDrop = false;
    st.lastFaceAt = t;
  } else {
    if (!st.faceMissing) {
      st.faceMissing = true;
      st.lostAfterDrop = droppedBeforeLoss(st, st.lastFaceAt, cfg);
    }
    const lost = t - st.lastFaceAt;
    if (st.lostAfterDrop && !st.dropNotice && lost >= cfg.headDrop.noticeMs) {
      st.dropNotice = true;
      ev.push({ type: 'HEAD_DROP_NOTICE', t });
    }
    if (!st.faceNotice && !st.lostAfterDrop && lost >= cfg.faceLost.noticeMs) {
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
      st.closedMinEar = s.ear;
      st.flickerPeak = null;
      st.openSince = null;
      st.softBeeped = false;
      st.closures = [...st.closures, { start: t, end: null }];
    } else if (st.eyesClosed && !openNow) {
      // 빠른 깜빡임: 끝까지 안 떠져서 '뜸'까지는 못 가도, 최저점에서 확 올라왔다가(봉우리)
      // 다시 확 내려가면 새 깜빡임으로 보고 감김 시간을 새로 센다.
      // 올라온 채로 머물면(반쯤 뜬 졸린 눈) 원래 감김 시간을 계속 센다.
      const rise = cal.openEAR * cfg.flicker.riseRatio;
      if (s.ear - st.closedMinEar >= rise && s.ear >= cal.openEAR * cfg.flicker.floorRatio) {
        st.flickerPeak = Math.max(st.flickerPeak ?? 0, s.ear);
      } else if (st.flickerPeak !== null && st.flickerPeak - s.ear >= rise) {
        st.closedSince = t;
        st.softBeeped = false;
        st.closedMinEar = s.ear;
        st.flickerPeak = null;
        st.closures = st.closures.map((c, i) => (i === st.closures.length - 1 ? { ...c, end: t } : c));
        st.closures = [...st.closures, { start: t, end: null }];
      }
      st.closedMinEar = Math.min(st.closedMinEar, s.ear);
    } else if (st.eyesClosed && openNow) {
      const dur = t - (st.closedSince as number);
      st.eyesClosed = false;
      st.closedSince = null;
      st.closedMinEar = Infinity;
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
      if (dur < cfg.alarmMs && !st.dropNotice) ev.push({ type: 'SOFT_BEEP', t });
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
  if (s.faceFound) {
    st.recent = [
      ...st.recent.filter((r) => t - r.t <= cfg.headDrop.windowMs),
      {
        t,
        closed: st.eyesClosed,
        pitchDelta: s.pitchDeg !== undefined ? Math.abs(s.pitchDeg - cal.basePitch) : 0,
        faceY: s.faceY,
      },
    ];
  }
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

/** 얼굴을 놓치기 직전(windowMs)에 고개가 떨어지는 징후가 있었나: 눈 감김, 고개 기울어짐, 얼굴이 아래로 내려감 */
function droppedBeforeLoss(st: DetectorState, lastFaceAt: number, cfg: Config): boolean {
  const d = cfg.headDrop;
  const rs = st.recent.filter((r) => lastFaceAt - r.t <= d.windowMs);
  if (rs.length === 0) return false;
  if (rs.some((r) => r.closed || r.pitchDelta >= d.pitchDeg)) return true;
  const ys = rs.map((r) => r.faceY).filter((y): y is number => y !== undefined);
  if (ys.length === 0) return false;
  const last = ys[ys.length - 1];
  return last >= d.edgeY || last - Math.min(...ys) >= d.faceYRise;
}

export function statusOf(st: DetectorState, t: number, cfg: Config): Status {
  if (st.alarmOn) return 'alarm';
  if (st.dropNotice) return 'headdrop';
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
