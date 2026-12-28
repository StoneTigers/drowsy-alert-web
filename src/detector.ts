// 순수 상태 기계: (상태, 측정값) → (새 상태, 이벤트). DOM/오디오/시계 호출 금지. 시간은 sample.t만 쓴다.
import type { Config } from './config';
import { headAngles, median } from './metrics';
import type { AlarmReason, Calibration, DetectorEvent, Sample, Status } from './types';

export interface DetectorState {
  eyesClosed: boolean;
  closedSince: number | null;
  closedMinEar: number; // 이번 감김 동안 가장 낮았던 EAR (빠른 깜빡임 판별용)
  flickerPeak: number | null; // 감김 중 확 올라온 봉우리 (빠른 깜빡임 판별용)
  flickerPeakAt: number; // 그 봉우리가 처음 생긴 시각
  openSince: number | null; // 경보 중 눈을 뜬 시각 (해제 대기)
  softBeeped: boolean;
  eyeAlarm: boolean;
  closedGlance: boolean; // 이번 감김이 '시선 아래 + 반쯤만 감김'인지 (계기판 보기)
  // 편안 모드: '까닭이 있는 감김'(시선 아래, 웃음·하품, 가벼운 찡그림, 한쪽 눈만)이 아닌 진짜 감김이 이어진 시작 시각과, 이번 감김에서 가장 길었던 길이
  hardSince: number | null;
  bandSince: number | null; // 감김 기준과 뜸 기준 사이에 머물기 시작한 시각
  closedHardMax: number;
  watchUntil: number | null; // 편안 모드: 이 시각까지는 꼼꼼히 살핀다 (졸음 기미가 보였음)
  evidence: { t: number; w: number }[]; // 약한 졸음 기미가 보인 시각과 무게
  alarmEvidenced: boolean; // 이번 감김을 강한 졸음 기미로 이미 셌는지
  dropEvidence: boolean; // 이번 얼굴 놓침이 (깜빡임 말고) 진짜 고개 떨어짐 징후 뒤였는지
  yawnSince: number | null;
  nodEyesClosed: boolean; // 이번 숙임 동안 눈이 감겼거나 푹(deepDeg 이상) 떨어진 적이 있는지 (편안 모드의 꾸벅 판정)
  faceChimeAt: number | null; // 얼굴 안 보임 작은 소리를 낼 다음 시각
  longCloses: number[]; // softBeepMs를 넘긴 감김이 시작된 시각들 (반복 감김 판정)
  repeatAlarm: boolean;
  lastEyeSignalAt: number | null; // 깜빡임처럼 눈 신호가 마지막으로 변한 시각 (선글라스 판정)
  eyesUnreadable: boolean;

  pitchHist: { t: number; d: number }[]; // 최근 filterMs 동안의 고개 앞뒤 각도(보정 대비, 부호 있음)
  headPitch: number | null; // 흔들림을 걸러낸 고개 앞뒤 각도 (화면 표시·판정용)
  headYaw: number | null; // 보정 대비 좌우로 돌린 각도
  turned: boolean; // 지금 옆을 보는 중 (|yaw| ≥ turnYawDeg)
  nodSince: number | null;
  nodLastHigh: number; // 이번 숙임에서 마지막으로 deltaDeg 이상이던 시각 (꾸벅 길이)
  nodAlarm: boolean;
  tiltSince: number | null; // tiltDeg 이상 기운 시작 시각
  tiltNotice: boolean; // 화면 '고개 기울어짐'
  tiltNoticed: boolean; // 이번 기울어짐에서 작은 소리를 이미 냈는지
  tiltAlarm: boolean;
  nodBlips: number[]; // 꾸벅(짧게 떨어졌다 듦)이 끝난 시각들
  recalSuggested: boolean; // 이번 고개 이탈 동안 재보정 권유를 이미 했는지

  droopyMs: number; // 눈이 '반쯤 감김' 구간(감김 기준 위, 평소의 halfClosed.ratio 아래)에 머문 누적 시간
  droopyLastT: number | null;
  droopyRecoverSince: number | null; // 눈이 충분히 떠진 상태가 이어진 시작 시각
  droopyNotice: boolean;
  droopyNextAt: number | null;

  lastFaceAt: number | null;
  faceMissing: boolean;
  lostAfterDrop: boolean; // 고개가 떨어지는 징후 직후에 얼굴을 놓쳤는지
  dropNotice: boolean;
  recent: { t: number; closed: boolean; closedLong: boolean; pitchDelta: number; rawPitch: number; faceY?: number; faceX?: number; turned: boolean }[]; // 얼굴이 보인 최근 프레임
  faceNotice: boolean;
  faceAlarm: boolean;
  away: boolean; // 얼굴이 오래 안 보여 자리에 없는 것으로 봄 (소리 없음)
  deepSince: number | null; // 눈을 뜬 채 푹 숙인(deepDeg 이상) 시작 시각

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
    flickerPeakAt: 0,
    openSince: null,
    softBeeped: false,
    eyeAlarm: false,
    closedGlance: false,
    hardSince: null,
    bandSince: null,
    closedHardMax: 0,
    watchUntil: null,
    evidence: [],
    alarmEvidenced: false,
    dropEvidence: false,
    yawnSince: null,
    nodEyesClosed: false,
    faceChimeAt: null,
    longCloses: [],
    repeatAlarm: false,
    lastEyeSignalAt: null,
    eyesUnreadable: false,
    pitchHist: [],
    headPitch: null,
    headYaw: null,
    turned: false,
    nodSince: null,
    nodLastHigh: 0,
    nodAlarm: false,
    tiltSince: null,
    tiltNotice: false,
    tiltNoticed: false,
    tiltAlarm: false,
    nodBlips: [],
    recalSuggested: false,
    droopyMs: 0,
    droopyLastT: null,
    droopyRecoverSince: null,
    droopyNotice: false,
    droopyNextAt: null,
    lastFaceAt: null,
    faceMissing: false,
    lostAfterDrop: false,
    dropNotice: false,
    recent: [],
    away: false,
    deepSince: null,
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

/** 보정 대비 고개 앞뒤 각도(부호 있음)와 좌우 각도. 얼굴 방향(rot)이 있으면 보정 자세 기준, 없으면 예전 방식(pitch 차이) */
export function headOf(s: Sample, cal: Calibration): { pitch?: number; yawDeg?: number } {
  if (!s.faceFound) return {};
  if (s.rot && cal.baseRot) {
    const a = headAngles(cal.baseRot, s.rot);
    // 부호를 '앞으로 숙임 = +'로 맞춘다. headAngles는 얼굴 정면이 위로 향하면(뒤로 젖힘) +라서 뒤집는다.
    // (2026-12-28 실제 모델로 확인: 사진 속 얼굴을 3D로 앞으로 25도 숙이면 headAngles -25.7, 뒤로 젖히면 +18.4.
    //  rot이 없을 때 쓰는 pitchDeg - basePitch는 같은 사진에서 앞으로 숙임이 +25.7이라 그대로 둔다)
    return { pitch: -a.pitchDeg, yawDeg: a.yawDeg };
  }
  if (s.pitchDeg !== undefined) return { pitch: s.pitchDeg - cal.basePitch };
  return {};
}

export function step(
  prev: DetectorState,
  input: Sample,
  cal: Calibration,
  cfg: Config,
): { state: DetectorState; events: DetectorEvent[] } {
  const st: DetectorState = {
    ...prev,
    slowBlinks: prev.slowBlinks,
    evidence: prev.evidence,
    nodBlips: prev.nodBlips,
    longCloses: prev.longCloses,
    closures: prev.closures,
  };
  const ev: DetectorEvent[] = [];
  const t = input.t;
  if (st.lastFaceAt === null) st.lastFaceAt = t;

  // ---- 편안 모드: 졸음 기미가 없으면 느슨한 기준, 기미가 보이면 watchMs 동안 예전(꼼꼼) 기준 ----
  const calm = cfg.calm;
  const watching = () => st.watchUntil !== null && t < st.watchUntil;
  const wasWatching = watching();
  /**
   * 졸음 기미가 없는 편안 모드인지. 꼼꼼 모드면 calm이 null이라 항상 undefined.
   * 이걸로 갈리는 것은 '완전한 감김 큰 경보 시간'(1.3초 ↔ 1초)뿐이다. 까닭 있는 감김·고개·얼굴 안 보임의 느슨한 기준은
   * 기미가 보인 뒤 3분 동안에도 그대로 쓴다 (2026-12-28: 쉬어가기 안내 뒤로 깨어 있는 행동에 계속 울린다는 사용 후기).
   */
  const loose = () => (calm && !watching() ? calm : undefined);
  const startWatch = (c: NonNullable<typeof calm>) => {
    if (!watching()) ev.push({ type: 'WATCH_START', t });
    st.watchUntil = t + c.watchMs;
  };
  /** 강한 졸음 기미: 바로 꼼꼼히 */
  const strong = () => {
    if (calm) startWatch(calm);
  };
  /**
   * 약한 졸음 기미: 짧은 시간 안에 겹쳐 무게 합이 evidenceCount 이상이면 꼼꼼히. 이미 꼼꼼히 보는 중이면 시간을 늘린다.
   * 기미는 항상 편안 모드의 눈(진짜 감김만)으로 센다: 꼼꼼히 보는 동안 웃음·내비 보기로 울린 경보가 꼼꼼 시간을 늘리지 않게.
   */
  const weak = (w = 1) => {
    if (!calm) return;
    st.evidence = [...st.evidence.filter((x) => t - x.t <= calm.evidenceWindowMs), { t, w }];
    if (watching() || st.evidence.reduce((a, x) => a + x.w, 0) >= calm.evidenceCount) startWatch(calm);
  };
  const smiling =
    input.faceFound && calm !== null && (input.smile ?? 0) >= Math.max(calm.smile, (cal.baseSmile ?? 0) + calm.smileMargin);
  const yawning =
    input.faceFound && calm !== null && (input.jawOpen ?? 0) >= Math.max(calm.yawnJaw, (cal.baseJaw ?? 0) + calm.yawnMargin);
  // 하품이 yawnMinMs 넘게 이어졌으면 약한 졸음 기미 (소리 없음)
  if (calm && input.faceFound) {
    if (yawning) st.yawnSince ??= t;
    else {
      if (st.yawnSince !== null && t - st.yawnSince >= calm.yawnMinMs) weak(calm.minorWeight);
      st.yawnSince = null;
    }
  }

  // ---- 고개 방향: 흔들림 거르기 + 옆을 보는 중인지 ----
  const head = headOf(input, cal);
  // 편안 모드: 뒤로 젖힌 것(-)은 고개 판정에서 뺀다 (2026-12-28 사람: "뒤로 젖히는 건 고려 안 하는 게 낫지 않나").
  // 젖힌 채 눈이 감기면 눈 감김으로 잡는다. 꼼꼼 모드는 예전대로 앞뒤 둘 다.
  const mag = (d: number) => (calm ? Math.max(0, d) : Math.abs(d));
  const rawPitch = head.pitch !== undefined ? mag(head.pitch) : undefined;
  if (input.faceFound) {
    st.headYaw = head.yawDeg ?? null;
    st.turned = head.yawDeg !== undefined && Math.abs(head.yawDeg) >= cfg.head.turnYawDeg;
  }
  if (head.pitch !== undefined) {
    // 부호 있는 값의 중앙값: 거치대가 위아래로 떨리면 +/-가 섞여 0 근처로 모인다
    st.pitchHist = [...st.pitchHist.filter((h) => t - h.t < cfg.head.filterMs), { t, d: head.pitch }];
    st.headPitch = mag(median(st.pitchHist.map((h) => h.d)));
  }
  // 옆을 보면 먼 쪽 눈이 코에 가려 감긴 것처럼 보인다: 더 잘 보이는 눈(더 뜬 쪽, blink 작은 쪽)으로 판단한다.
  // 두 눈이 다 감기면 그대로 잡는다 (놓치지 않기 우선).
  const s: Sample =
    input.faceFound && st.turned
      ? { ...input, ear: input.earMax ?? input.ear, earMin: undefined, blink: input.blinkMin ?? input.blink }
      : input;

  // ---- 얼굴 놓침 ----
  if (s.faceFound) {
    if (st.faceNotice || st.faceAlarm || st.dropNotice || st.away) ev.push({ type: 'FACE_BACK', t });
    st.away = false;
    st.faceNotice = false;
    st.faceAlarm = false;
    st.dropNotice = false;
    st.faceMissing = false;
    st.lostAfterDrop = false;
    st.faceChimeAt = null;
    st.lastFaceAt = t;
  } else {
    if (!st.faceMissing) {
      st.faceMissing = true;
      st.lostAfterDrop = droppedBeforeLoss(st, st.lastFaceAt, cfg, calm !== null);
      st.dropEvidence = st.lostAfterDrop;
      // 편안 모드: 막 깜빡이는 순간 얼굴을 놓친 것(고개를 돌리며 깜빡임)은 감김이 이어진 것으로 보지 않는다
      const lz = calm ?? undefined;
      if (lz && st.eyesClosed && st.closedSince !== null && st.lastFaceAt - st.closedSince < lz.blinkMs && !st.eyeAlarm) {
        st.eyesClosed = false;
        st.closedSince = null;
        st.hardSince = null;
        st.closedMinEar = Infinity;
        st.closures = st.closures.map((c, i) => (i === st.closures.length - 1 ? { ...c, end: st.lastFaceAt } : c));
      }
    }
    const lost = t - st.lastFaceAt;
    // 자리 비움: 얼굴이 오래 안 보이면 사람이 없는 것으로 보고 모든 소리를 끈다. 눈·고개 상태도 처음으로 돌린다
    // (돌아왔을 때 예전 감김 시간이 이어져 바로 울리지 않게).
    if (calm && !st.away && lost >= calm.awayMs) {
      st.away = true;
      ev.push({ type: 'AWAY', t });
      st.faceNotice = false;
      st.faceAlarm = false;
      st.dropNotice = false;
      st.faceChimeAt = null;
      st.eyesClosed = false;
      st.closedSince = null;
      st.hardSince = null;
      st.closedMinEar = Infinity;
      st.eyeAlarm = false;
      st.openSince = null;
      st.repeatAlarm = false;
      st.longCloses = [];
      st.closures = st.closures.map((c) => (c.end === null ? { ...c, end: st.lastFaceAt as number } : c));
      st.nodSince = null;
      st.nodAlarm = false;
      st.nodEyesClosed = false;
      st.deepSince = null;
      st.tiltSince = null;
      st.tiltNotice = false;
      st.tiltNoticed = false;
      st.tiltAlarm = false;
      st.pitchHist = [];
      st.recent = [];
      st.lastEyeSignalAt = null; // 자리를 비운 시간을 '깜빡임이 없던 시간'으로 세지 않는다
      st.eyesUnreadable = false;
    }
    if (!st.away && st.lostAfterDrop && !st.dropNotice && lost >= cfg.headDrop.noticeMs) {
      st.dropNotice = true;
      ev.push({ type: 'HEAD_DROP_NOTICE', t });
      if (st.dropEvidence) strong();
    }
    // 얼굴이 그냥 안 보임(가림, 뒤돌아봄, 터널): 화면 안내는 noticeMs에.
    // 꼼꼼: 그때 작은 소리 1번, alarmMs에 큰 경보. 편안: 작은 소리는 faceChimeMs에(그 뒤 faceRepeatMs마다), 큰 경보 없음.
    const lf = calm ?? undefined;
    if (!st.away && !st.lostAfterDrop && lost >= cfg.faceLost.noticeMs) {
      if (!st.faceNotice) {
        st.faceNotice = true;
        st.faceChimeAt = lf ? st.lastFaceAt + lf.faceChimeMs : t;
      }
      if (st.faceChimeAt !== null && t >= st.faceChimeAt) {
        ev.push({ type: 'FACE_LOST_NOTICE', t });
        st.faceChimeAt = lf ? t + lf.faceRepeatMs : null;
      }
    }
    if (!st.away && lost >= cfg.faceLost.alarmMs && (!lf || st.lostAfterDrop)) st.faceAlarm = true;
  }

  // ---- 눈 감김 ----
  // 얼굴이 안 보일 때는 눈 상태를 바꾸지 않는다: 감긴 채 고개가 떨어지면 감김 시간이 계속 흐른다 (놓치지 않기 우선).
  if (s.faceFound && s.ear !== undefined) {
    const blinkTh = effectiveBlinkThreshold(cal, cfg);
    const blink = s.blink ?? 0;
    // 한쪽 눈만 감겨도 감김으로 본다 (두 눈 평균에 묻히지 않게). earMin이 없으면 평균만 쓴다.
    const oneEyeClosed = s.earMin !== undefined && s.earMin < cal.openEAR * cfg.oneEye.closeRatio;
    const oneEyeOpen = s.earMin === undefined || s.earMin > cal.openEAR * cfg.oneEye.reopenRatio;
    const fullEar = cal.openEAR * cfg.glance.minEarRatio;
    const earPartial = s.ear >= fullEar && (s.earMin === undefined || s.earMin >= fullEar);
    // 편안 모드: 웃느라 눈이 가늘어진 것(완전히 감기지는 않음)은 감김으로 치지 않는다
    const smileSquint = smiling && earPartial;
    const closedNow = (s.ear < cal.openEAR * cfg.closeRatio || blink >= blinkTh || oneEyeClosed) && !smileSquint;
    // 편안 모드: 감김 기준과 뜸 기준 사이(평소의 65~74%)에 blinkMs 넘게 머물면 뜬 것으로 본다.
    // (깜빡인 뒤 햇빛에 살짝 찡그린 눈이 '계속 감김'으로 이어지지 않게. 꼼꼼 모드는 예전대로 계속 감김)
    const inBand = st.eyesClosed && !closedNow;
    if (inBand) st.bandSince ??= t;
    else st.bandSince = null;
    const lzBand = calm ?? undefined;
    const bandOpen = lzBand !== undefined && inBand && t - (st.bandSince as number) >= lzBand.blinkMs;
    const openNow =
      (s.ear > cal.openEAR * cfg.reopenRatio && blink < blinkTh && oneEyeOpen) || smileSquint || bandOpen;

    const glanceNow =
      s.lookDown !== undefined &&
      s.lookDown >= cfg.glance.lookDown &&
      s.ear >= cal.openEAR * cfg.glance.minEarRatio &&
      (s.earMin === undefined || s.earMin >= cal.openEAR * cfg.glance.minEarRatio);
    // 까닭이 있는 감김 (편안 모드에서만 씀): 눈이 완전히 감기지 않았거나(평소의 glance.minEarRatio 이상) 하품 중.
    // blink 값이 '감김'이라고 하는데 시선 아래·웃음·하품 같은 까닭이 없으면 진짜 감김으로 본다.
    // 웃음은 가늘어진 눈만 봐준다: 웃는 얼굴이라도 눈이 완전히 감기면 진짜 감김 (1초).
    const softNow =
      glanceNow ||
      (smiling && earPartial) ||
      yawning ||
      (earPartial && blink < blinkTh) || // 가벼운 찡그림
      (s.ear >= cal.openEAR * cfg.closeRatio && blink < blinkTh); // 한쪽 눈만 낮음 (눈 비비기, 가림)
    if (!st.eyesClosed && closedNow) {
      st.closedGlance = glanceNow;
      st.hardSince = softNow ? null : t;
      st.closedHardMax = 0;
      st.alarmEvidenced = false;
      st.eyesClosed = true;
      st.closedSince = t;
      st.closedMinEar = s.ear;
      st.flickerPeak = null;
      st.openSince = null;
      st.softBeeped = false;
      st.closures = [...st.closures, { start: t, end: null }];
    } else if (st.eyesClosed && !openNow) {
      // 한 번이라도 완전히 감기거나 시선이 아래가 아니면 '내리깔기'가 아니다 (원래 1초 기준으로)
      if (!glanceNow) st.closedGlance = false;
      if (softNow) st.hardSince = null;
      else st.hardSince ??= t;
      // 빠른 깜빡임: 끝까지 안 떠져서 '뜸'까지는 못 가도, 최저점에서 확 올라왔다가(봉우리)
      // 다시 확 내려가면 새 깜빡임으로 보고 감김 시간을 새로 센다.
      // 올라온 채로 머물면(반쯤 뜬 졸린 눈) 원래 감김 시간을 계속 센다.
      const rise = cal.openEAR * cfg.flicker.riseRatio;
      // 봉우리는 눈이 감김 기준 위까지 올라왔을 때만 인정한다. 감김 기준 아래의 반쯤 뜸(눈꺼풀 파르르)은 계속 감김.
      if (s.ear - st.closedMinEar >= rise && s.ear >= cal.openEAR * cfg.flicker.floorRatio) {
        if (st.flickerPeak === null) st.flickerPeakAt = t;
        st.flickerPeak = Math.max(st.flickerPeak ?? 0, s.ear);
      } else if (st.flickerPeak !== null && st.flickerPeak - s.ear >= rise) {
        // 봉우리가 감김 기준 아래(반쯤 뜸)이고 그 앞의 감김이 길었다면 빠른 깜빡임이 아니라 눈꺼풀 파르르(졸음)다:
        // 감김 시간을 새로 세지 않고 계속 센다. (눈이 감김 기준 위로 올라온 봉우리, 또는 짧은 감김 뒤 봉우리는 기존대로 새 깜빡임)
        const lowPeak = st.flickerPeak < cal.openEAR * cfg.closeRatio;
        const longClosedBefore = st.flickerPeakAt - (st.closedSince as number) >= cfg.flicker.quickMs;
        if (lowPeak && longClosedBefore) {
          st.flickerPeak = null;
          st.closedMinEar = Math.min(st.closedMinEar, s.ear);
        } else {
        st.closedSince = t;
        st.hardSince = softNow ? null : t;
        st.closedHardMax = 0;
        st.alarmEvidenced = false;
        st.softBeeped = false;
        st.closedMinEar = s.ear;
        st.flickerPeak = null;
        st.closures = st.closures.map((c, i) => (i === st.closures.length - 1 ? { ...c, end: t } : c));
        st.closures = [...st.closures, { start: t, end: null }];
        }
      }
      st.closedMinEar = Math.min(st.closedMinEar, s.ear);
    } else if (st.eyesClosed && openNow) {
      const dur = t - (st.closedSince as number);
      const hardMax = Math.max(st.closedHardMax, st.hardSince !== null ? t - st.hardSince : 0);
      st.hardSince = null;
      st.eyesClosed = false;
      st.closedSince = null;
      st.closedMinEar = Infinity;
      st.openSince = t;
      st.closures = st.closures.map((c, i) => (i === st.closures.length - 1 ? { ...c, end: t } : c));
      // 편안 모드에서 까닭이 있는 감김(웃음, 내리깔기 등)은 느린 깜빡임으로 세지 않는다
      // 편안 모드(기미 없음)는 큰 경보가 calm.alarmMs라서, 그 전에 뜬 감김(1~1.3초)도 느린 깜빡임으로 센다
      const lzOpen = loose();
      const slowMax = lzOpen ? Math.max(cfg.slowBlink.maxMs, lzOpen.alarmMs) : cfg.slowBlink.maxMs;
      const hardLong = hardMax >= cfg.alarmMs; // 1초 넘게 완전히 감겼다 (울리지는 않았어도)
      if (dur >= cfg.slowBlink.minMs && dur < slowMax) {
        const hardSlow = hardMax >= cfg.slowBlink.minMs;
        if (!calm || hardSlow) st.slowBlinks = [...st.slowBlinks, t];
        if (hardSlow && !hardLong) weak();
      }
      // 1초 넘는 진짜 감김은 울리지 않았어도 강한 졸음 기미: 눈을 뜬 지금부터 꼼꼼히 (다음 감김은 1초에 울린다)
      if (hardLong && !st.alarmEvidenced) strong();
    }
  }

  if (st.eyesClosed && st.closedSince !== null) {
    const dur = t - st.closedSince;
    const lz = loose();
    // 편안 모드: 진짜 감김이 이어진 시간(hard)으로 0.7초/1초를 재고, 까닭이 있는 감김은 전체 길이가 softAlarmMs를 넘으면 큰 경보 (그 전에 작은 소리는 없음).
    // (깜빡인 뒤 곧바로 내비를 보거나, 내비를 보다 깜빡여도 진짜 감김 시간은 깜빡임만큼만 흐른다)
    const hard = st.hardSince !== null ? t - st.hardSince : 0;
    st.closedHardMax = Math.max(st.closedHardMax, hard);
    const alarmNow = calm
      ? hard >= (lz ? lz.alarmMs : cfg.alarmMs) || dur >= calm.softAlarmMs
      : dur >= (st.closedGlance ? cfg.glance.alarmMs : cfg.alarmMs);
    const beepByHard = calm ? hard >= cfg.softBeepMs : dur >= cfg.softBeepMs;
    if (!st.softBeeped && beepByHard) {
      st.softBeeped = true;
      st.longCloses = [...st.longCloses, st.closedSince];
      if (!alarmNow && !st.dropNotice) ev.push({ type: 'SOFT_BEEP', t });
    }
    if (alarmNow) st.eyeAlarm = true;
    // 강한 졸음 기미는 경보가 울리는 순간에 센다 (감김 도중에 꼼꼼 기준으로 바뀌어 1초에 울리지 않게)
    if (calm && !st.alarmEvidenced && (hard >= (lz ? lz.alarmMs : cfg.alarmMs) || dur >= calm.softAlarmMs)) {
      st.alarmEvidenced = true;
      strong();
    }
  } else if (st.eyeAlarm && st.openSince !== null && t - st.openSince >= cfg.reopenHoldMs) {
    st.eyeAlarm = false;
  }

  // ---- 1초를 못 넘기는 감김이 짧은 간격으로 반복 (0.9초 감김 + 0.5초 뜸) ----
  st.longCloses = st.longCloses.filter((x) => t - x <= cfg.repeatClose.windowMs);
  if (st.longCloses.length >= cfg.repeatClose.count) st.repeatAlarm = true;
  if (st.repeatAlarm && !st.eyesClosed && st.openSince !== null && t - st.openSince >= cfg.repeatClose.releaseOpenMs) {
    st.repeatAlarm = false;
    st.longCloses = [];
  }

  // ---- 선글라스 등: 눈 신호가 오래 전혀 안 변함 ----
  if (s.faceFound && s.ear !== undefined) {
    const dip =
      s.ear < cal.openEAR * cfg.eyesUnreadable.dipRatio ||
      (s.blink ?? 0) >= effectiveBlinkThreshold(cal, cfg) ||
      st.eyesClosed;
    st.lastEyeSignalAt ??= t;
    if (dip) {
      st.lastEyeSignalAt = t;
      st.eyesUnreadable = false;
    } else if (!st.eyesUnreadable && t - st.lastEyeSignalAt >= cfg.eyesUnreadable.noBlinkMs) {
      st.eyesUnreadable = true;
      ev.push({ type: 'EYES_UNREADABLE', t });
    }
  }

  // ---- 느린 깜빡임 누적 ----
  st.slowBlinks = st.slowBlinks.filter((x) => t - x <= cfg.slowBlink.windowMs);
  if (
    st.slowBlinks.length >= cfg.slowBlink.count &&
    (st.lastBreakAt === null || t - st.lastBreakAt >= cfg.slowBlink.cooldownMs)
  ) {
    st.lastBreakAt = t;
    ev.push({ type: 'BREAK_SUGGEST', t, slowBlinks: st.slowBlinks.length, nodBlips: st.nodBlips.length });
  }

  // ---- 고개 숙임 (앞뒤 어느 쪽이든 크게 기울면) ----
  if (s.faceFound) {
    st.recent = [
      ...st.recent.filter((r) => t - r.t <= cfg.headDrop.windowMs),
      {
        t,
        // 편안 모드: 보통 깜빡임(blinkMs 미만)은 '눈 감김' 징후로 치지 않는다
        closed: st.eyesClosed,
        // 보통 깜빡임(blinkMs 미만)이 아닌 감김: 편안 모드는 이것만 '눈 감김' 징후로 친다
        closedLong: st.eyesClosed && calm !== null && t - (st.closedSince ?? t) >= calm.blinkMs,
        pitchDelta: rawPitch !== undefined ? (st.headPitch as number) : 0,
        rawPitch: rawPitch ?? 0,
        faceY: s.faceY,
        faceX: s.faceX,
        turned: st.turned,
      },
    ];
  }
  if (rawPitch !== undefined && st.headPitch !== null) {
    // 편안 모드: 눈을 뜬 채 고개만 기운 건(내비, 음료, 신호등, 물건 집기) 더 큰 각도부터 천천히, 큰 경보 없이 알린다.
    // 눈이 감긴 채(까닭 없는 감김) 기울면 꼼꼼 기준 그대로. 푹 숙이면 deepAlarmMs, 눈이 안 보이면(선글라스) unreadableTiltAlarmMs에 큰 경보.
    const lt = calm && !(st.eyesClosed && st.hardSince !== null) ? calm : undefined;
    const n = lt ? { ...cfg.headNod, tiltDeg: lt.tiltDeg, tiltReleaseDeg: lt.tiltReleaseDeg, tiltNoticeMs: lt.tiltScreenMs } : cfg.headNod;
    // 판정은 흔들림을 걸러낸 값(최근 filterMs 중앙값)으로 한다.
    const delta = st.headPitch;
    // 걸러낸 값은 filterMs/2쯤 늦게 넘어가므로, 시간은 실제로 그 각도를 넘기 시작한 프레임부터 잰다 (경보가 늦어지지 않게)
    const since = (th: number) => st.pitchHist.find((h) => mag(h.d) >= th)?.t ?? t;
    if (lt && st.headPitch >= lt.deepDeg) st.deepSince ??= since(lt.deepDeg);
    else st.deepSince = null;
    // 고개를 들면 경보·주의 표시는 빨리 끈다: 실제 값이 releaseMs 넘게 계속 해제 각도 안이면 (걸러낸 값을 기다리지 않음).
    // 단, 시간 재기는 걸러낸 값이 해제 각도 안으로 들어올 때만 처음부터: 흔들림으로 잠깐 튄 값에 타이머가 리셋되지 않게.
    const quickDown = (th: number) => {
      const lastHigh = [...st.pitchHist].reverse().find((h) => mag(h.d) >= th);
      return lastHigh === undefined || t - lastHigh.t >= cfg.head.releaseMs;
    };
    // 크게 기울어짐: 12도 1초 → 큰 경보
    if (delta < n.releaseDeg) {
      if (st.nodSince !== null) {
        const dur = st.nodLastHigh - st.nodSince;
        // 편안 모드: 눈을 뜬 채 얕게 잠깐 숙였다 든 건(내비 흘끗) 꾸벅으로 세지 않는다. 눈이 감겼거나 푹 떨어졌을 때만
        if (dur >= n.blipMinMs && dur < n.holdMs && (!calm || st.nodEyesClosed)) {
          st.nodBlips = [...st.nodBlips, t];
          if (st.nodEyesClosed) weak();
        }
      }
      st.nodSince = null;
      st.nodAlarm = false;
      st.nodEyesClosed = false;
    } else if (delta >= n.deltaDeg && st.nodSince === null) {
      st.nodSince = since(n.deltaDeg);
      st.nodLastHigh = t;
    }
    if (st.nodSince !== null) {
      if (st.eyesClosed || (calm && rawPitch >= calm.deepDeg && delta >= calm.deepDeg)) st.nodEyesClosed = true;
      if (rawPitch >= n.deltaDeg) st.nodLastHigh = t;
      if (quickDown(n.releaseDeg)) st.nodAlarm = false;
      else if (
        delta >= n.deltaDeg &&
        (lt ? st.deepSince !== null && t - st.deepSince >= lt.deepAlarmMs : t - st.nodSince >= n.holdMs)
      )
        st.nodAlarm = true;
      if (!st.recalSuggested && t - st.nodSince >= cfg.recalSuggestMs) {
        st.recalSuggested = true;
        ev.push({ type: 'RECAL_SUGGEST', t });
      }
    }
    // 조금 기울어진 채 유지: 10도 1초 → 화면 표시 + 작은 소리, 3초 → 큰 경보
    if (delta < n.tiltReleaseDeg) {
      st.tiltSince = null;
      st.tiltNotice = false;
      st.tiltNoticed = false;
      st.tiltAlarm = false;
      st.recalSuggested = false;
    } else if (delta >= n.tiltDeg && st.tiltSince === null) {
      st.tiltSince = since(n.tiltDeg);
    }
    if (st.tiltSince !== null) {
      if (quickDown(n.tiltReleaseDeg)) {
        st.tiltNotice = false;
        st.tiltAlarm = false;
      } else if (delta >= n.tiltDeg) {
        const dur = t - st.tiltSince;
        if (dur >= n.tiltNoticeMs) st.tiltNotice = true;
        if (dur >= (lt ? lt.tiltChimeMs : n.tiltNoticeMs)) {
          // 작은 소리는 한 번 기울 때 한 번만
          if (!st.tiltNoticed && !st.nodAlarm && !st.alarmOn) ev.push({ type: 'NOD_NOTICE', t });
          st.tiltNoticed = true;
        }
        const tiltAlarmMs = lt
          ? st.eyesUnreadable ? lt.unreadableTiltAlarmMs : lt.tiltAlarmMs
          : st.eyesUnreadable ? cfg.eyesUnreadable.tiltAlarmMs : n.tiltAlarmMs;
        if (dur >= tiltAlarmMs) st.tiltAlarm = true;
      }
    }
  }

  // ---- 꾸벅 누적 / 느린 깜빡임 누적 → 휴식 권고 ----
  st.nodBlips = st.nodBlips.filter((x) => t - x <= cfg.headNod.blipWindowMs);
  if (
    st.nodBlips.length >= cfg.headNod.blipCount &&
    (st.lastBreakAt === null || t - st.lastBreakAt >= cfg.slowBlink.cooldownMs)
  ) {
    st.lastBreakAt = t;
    st.nodBlips = [];
    ev.push({ type: 'BREAK_SUGGEST', t, slowBlinks: st.slowBlinks.length, nodBlips: cfg.headNod.blipCount });
  }

  // ---- 반쯤 감긴 눈이 오래 유지 (감김 기준엔 못 미치지만 평소보다 확실히 좁음) ----
  // '반쯤 감김' 구간에 머문 시간만 누적한다. 완전히 감긴 프레임은 감김 판정이 따로 맡으므로 세지도 지우지도 않는다
  // (빠르게 깜빡이는 동안 쌓이지 않게). 눈이 평소의 recoverRatio 이상으로 recoverMs 동안 떠지면 처음부터.
  if (s.faceFound && s.ear !== undefined) {
    const h = cfg.halfClosed;
    const dt = st.droopyLastT === null ? 0 : Math.min(t - st.droopyLastT, 500);
    st.droopyLastT = t;
    if (s.ear >= cal.openEAR * h.recoverRatio) {
      st.droopyRecoverSince ??= t;
      if (t - st.droopyRecoverSince >= h.recoverMs) {
        st.droopyMs = 0;
        st.droopyNotice = false;
        st.droopyNextAt = null;
      }
    } else {
      st.droopyRecoverSince = null;
      // 편안 모드: 웃거나 하품하거나 아래를 보느라 가늘어진 눈은 세지 않는다
      const explained =
        calm && (smiling || yawning || (s.lookDown !== undefined && s.lookDown >= cfg.glance.lookDown));
      if (s.ear < cal.openEAR * h.ratio && s.ear >= cal.openEAR * cfg.closeRatio && !explained) st.droopyMs += dt;
    }
    if (st.droopyMs >= h.holdMs && !st.eyeAlarm) {
      if (!st.droopyNotice && calm) weak(calm.minorWeight);
      // 편안 모드: 화면에만 표시하고 소리는 내지 않는다 (햇빛 찡그림에 6초마다 울리지 않게)
      if (!calm && (st.droopyNextAt === null || t >= st.droopyNextAt)) {
        ev.push({ type: 'HALF_CLOSED_NOTICE', t });
        st.droopyNextAt = t + h.repeatMs;
      }
      st.droopyNotice = true;
    }
  } else if (!s.faceFound) {
    st.droopyLastT = null;
  }

  // ---- 경보 합치기 ----
  const alarmNow = st.eyeAlarm || st.repeatAlarm || st.nodAlarm || st.tiltAlarm || st.faceAlarm;
  if (alarmNow && !st.alarmOn) {
    const reason: AlarmReason = st.eyeAlarm || st.repeatAlarm ? 'eyes' : st.nodAlarm || st.tiltAlarm ? 'nod' : 'face';
    ev.push({ type: 'ALARM_START', t, reason, ...(calm && !wasWatching ? { gentle: true } : {}) });
  } else if (!alarmNow && st.alarmOn) {
    ev.push({ type: 'ALARM_STOP', t });
  }
  st.alarmOn = alarmNow;

  // 오래된 감김 기록 정리
  st.closures = st.closures.filter((c) => c.end === null || t - c.end <= cfg.perclosWindowMs);

  return { state: st, events: ev };
}

/** 얼굴을 놓치기 직전(windowMs)에 고개가 떨어지는 징후가 있었나: 눈 감김, 고개 기울어짐, 얼굴이 아래로 내려감 */
function droppedBeforeLoss(st: DetectorState, lastFaceAt: number, cfg: Config, longOnly = false): boolean {
  const d = cfg.headDrop;
  const rs = st.recent.filter((r) => lastFaceAt - r.t <= d.windowMs);
  if (rs.length === 0) return false;
  // 옆을 보다가(차선 변경·좌회전) 얼굴을 놓친 건 고개가 떨어진 게 아니다. 오래 안 보이면 원래대로 안내·큰 경보.
  if (rs[rs.length - 1].turned) return false;
  // 편안 모드: 얼굴이 화면 옆으로 빠져나간 것(차에서 내림, 옆으로 몸을 뺌)도 고개가 떨어진 게 아니다
  const side = cfg.calm?.sideExit;
  const xs = rs.map((r) => r.faceX).filter((x): x is number => x !== undefined);
  if (side && xs.length > 0) {
    const lastX = xs[xs.length - 1];
    if (lastX <= side.edgeX || lastX >= 1 - side.edgeX || Math.max(...xs) - Math.min(...xs) >= side.moveX) return false;
  }
  if (rs.some((r) => (longOnly ? r.closedLong : r.closed) || r.pitchDelta >= d.pitchDeg)) return true;
  // 걸러낸 각도가 아직 못 따라온 빠른 떨굼: 실제 각도가 놓치기 직전까지 pitchHoldMs 넘게 계속 기울어 있었으면.
  // (거치대가 털려 1~4프레임 튄 값은 여기 안 걸린다)
  let i = rs.length - 1;
  while (i >= 0 && rs[i].rawPitch >= d.pitchDeg) i--;
  if (i < rs.length - 1 && rs[rs.length - 1].t - rs[i + 1].t >= d.pitchHoldMs) return true;
  const ys = rs.map((r) => r.faceY).filter((y): y is number => y !== undefined);
  if (ys.length === 0) return false;
  const last = ys[ys.length - 1];
  return last >= d.edgeY || last - Math.min(...ys) >= d.faceYRise;
}

export function statusOf(st: DetectorState, t: number, cfg: Config): Status {
  if (st.away) return 'away';
  if (st.alarmOn) return 'alarm';
  if (st.dropNotice) return 'headdrop';
  if (st.faceNotice) return 'noface';
  // 편안 모드에서 까닭이 있는 감김(웃음, 내리깔기)은 작은 소리가 나는 시각부터 '주의'
  if (st.eyesClosed && st.closedSince !== null) {
    const dur = t - st.closedSince;
    const lz = cfg.calm ?? undefined;
    const hard = st.hardSince !== null ? t - st.hardSince : 0;
    if (lz ? hard >= cfg.softBeepMs || dur >= lz.softCautionMs : dur >= cfg.softBeepMs) return 'caution';
  }
  if (st.tiltNotice) return 'nod';
  if (st.droopyNotice) return 'halfclosed';
  if (st.eyesUnreadable) return 'noeyes';
  return 'normal';
}

/** 편안 모드에서 졸음 기미가 보여 꼼꼼히 살피는 중인지 */
export function isWatching(st: DetectorState, t: number): boolean {
  return st.watchUntil !== null && t < st.watchUntil;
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
