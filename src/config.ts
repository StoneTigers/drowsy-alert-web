// 모든 판정 기준값. PRD.md 6장과 숫자가 같아야 한다. 매직넘버는 여기에만.
export type Sensitivity = 'high' | 'normal' | 'low';

export const SENSITIVITY_LABEL: Record<Sensitivity, string> = {
  high: '민감',
  normal: '보통',
  low: '둔감',
};

/** 알림 방식: calm = 평소엔 조용히(기본), careful = 예전처럼 항상 꼼꼼히 */
export type AlertMode = 'calm' | 'careful';

export const ALERT_MODE_LABEL: Record<AlertMode, string> = {
  calm: '편안하게',
  careful: '꼼꼼하게',
};

/**
 * 편안 모드 (v1.0, PRD 6.8): 졸지 않는 사람에게는 조용하고, 졸음 기미가 보이면 그때부터 꼼꼼히.
 * - 졸음 기미가 없을 때는 아래의 느슨한 기준을 쓴다. 완전히 감긴 눈 1초 큰 경보는 그대로.
 * - 약한 기미(느린 깜빡임·눈 감고 꾸벅은 1, 반쯤 감긴 눈·하품은 minorWeight)가 evidenceWindowMs 안에 합쳐서 evidenceCount 이상,
 *   또는 강한 기미(1초 넘는 진짜 눈 감김, 고개 떨어짐) 1번이면 watchMs 동안 예전 기준(꼼꼼)으로 돌아간다.
 */
export interface CalmConfig {
  watchMs: number;
  evidenceCount: number;
  evidenceWindowMs: number;
  /** 하품, 반쯤 감긴 눈은 깨어 있을 때도 흔해서 무게를 이만큼만 준다 (느린 깜빡임, 눈 감고 꾸벅은 1) */
  minorWeight: number;
  /**
   * 눈이 완전히 감겼을 때 큰 경보까지의 시간 (졸음 기미가 없을 때만. 기미가 보인 뒤 3분과 꼼꼼 모드는 alarmMs 1초 그대로).
   * 1초~이 시간 사이의 감김은 울리지 않지만 강한 졸음 기미로 쳐서, 눈을 뜬 뒤부터 꼼꼼히 살핀다.
   */
  alarmMs: number;
  /** '까닭이 있는 감김'(시선 아래, 웃음·하품, 가벼운 찡그림, 한쪽 눈만): 화면 '주의' 시각(소리 없음) / 큰 경보 시각 */
  softCautionMs: number;
  softAlarmMs: number;
  /** 이보다 짧은 감김은 그냥 깜빡임: 깜빡이는 순간 얼굴을 놓쳐도(고개 돌리며 깜빡임) 감김이 이어진 것으로 보지 않는다 */
  blinkMs: number;
  /**
   * 웃음(mouthSmile 평균), 하품(jawOpen) 기준. 실제 기준은 max(이 값, 보정 때 평소 값 + margin):
   * 입꼬리가 원래 올라간 얼굴(평소 smile 0.9)을 '웃는 중'으로 보지 않는다.
   */
  smile: number;
  smileMargin: number;
  yawnJaw: number;
  yawnMargin: number;
  yawnMinMs: number;
  /**
   * 눈을 뜬 채 고개만 기울었을 때(calm.tiltDeg 이상): 작은 소리(한 번) / 큰 경보 시각(Infinity = 울리지 않음).
   * deepDeg(측정값) 넘게 푹 숙이면 deepAlarmMs 뒤 큰 경보. 눈이 감긴 채 기울면 꼼꼼 기준(1초) 그대로.
   */
  tiltChimeMs: number;
  tiltAlarmMs: number;
  deepDeg: number;
  /**
   * 눈을 뜬 채 고개만 기운 것은 이 각도(측정값)부터 본다 (꼼꼼 모드 10도보다 느슨하게). tiltReleaseDeg 밑으로 들면 해제.
   * tiltScreenMs: 화면에 '고개가 기울었어요'가 뜨는 시각 (소리 없음)
   */
  tiltDeg: number;
  tiltReleaseDeg: number;
  tiltScreenMs: number;
  /** 눈을 뜬 채 deepDeg 넘게 푹 숙인 채 이만큼 이어지면 큰 경보 (푹 숙인 때부터 잰다) */
  deepAlarmMs: number;
  /** 눈이 안 보일 때(선글라스)는 고개가 유일한 단서라 큰 경보를 남긴다: tiltDeg 이상 기운 채 이 시간 */
  unreadableTiltAlarmMs: number;
  /**
   * 자리 비움: 얼굴이 이만큼 계속 안 보이면 사람이 자리에 없는 것(차에서 내림, 폰을 뗌)으로 보고
   * 모든 소리를 끄고 조용히 기다린다. 얼굴이 다시 보이면 바로 다시 살핀다.
   */
  awayMs: number;
  /**
   * 옆으로 나감: 얼굴을 놓치기 직전에 얼굴이 화면 옆 가장자리(edgeX 안쪽)에 있었거나 옆으로 moveX 넘게 움직였으면
   * 고개가 떨어진 것이 아니라 몸을 옆으로 뺀 것으로 본다 (차에서 내림, 옆자리로 몸 기울임).
   */
  sideExit: { edgeX: number; moveX: number };
  /** 얼굴이 그냥 안 보일 때(고개가 떨어진 게 아님): 큰 경보 없이 작은 소리만, 그 뒤 faceRepeatMs마다 */
  faceChimeMs: number;
  faceRepeatMs: number;
}

export interface Config {
  /** null이면 꼼꼼 모드(예전 동작 그대로) */
  calm: CalmConfig | null;
  calibration: {
    durationMs: number;
    minFaceRatio: number; // 얼굴이 잡힌 프레임 비율 하한
    minSamples: number;
    minOpenEAR: number; // 이보다 낮으면 눈을 감고 보정한 것으로 보고 다시
  };
  /** 감김: EAR < openEAR × closeRatio */
  closeRatio: number;
  /** 뜸 복귀: EAR > openEAR × reopenRatio (히스테리시스) */
  reopenRatio: number;
  /**
   * 빠른 깜빡임 처리: 감김 중 EAR이 감김 최저점보다 openEAR×riseRatio 이상 올라가고
   * openEAR×floorRatio 이상이면 "잠깐 떴다"로 보고 감김 시간을 새로 센다.
   * (빠르게 깜빡이면 모델이 끝까지 뜬 모습을 못 잡아 reopenRatio까지 안 올라간다)
   */
  flicker: { riseRatio: number; floorRatio: number; quickMs: number };
  /** blendshape eyeBlink 기준. 실제 기준은 max(이 값, 보정 평균 + blinkMargin) */
  blinkThreshold: number;
  blinkMargin: number;
  blinkThresholdMax: number;
  softBeepMs: number;
  alarmMs: number;
  reopenHoldMs: number;
  slowBlink: { minMs: number; maxMs: number; windowMs: number; count: number; cooldownMs: number };
  /**
   * 고개 기울어짐(앞뒤): 보정 각도와의 차이 절대값.
   * - deltaDeg 이상 holdMs → 큰 경보 (releaseDeg 안으로 들면 해제)
   * - tiltDeg 이상 tiltNoticeMs → 화면 '고개 기울어짐' + 작은 소리, tiltAlarmMs 계속되면 큰 경보 (tiltReleaseDeg 안으로 들면 해제)
   * - deltaDeg 이상으로 blipMinMs~holdMs 동안 떨어졌다 든 '꾸벅'이 blipWindowMs 안에 blipCount번 → 휴식 권고
   */
  headNod: {
    deltaDeg: number;
    releaseDeg: number;
    holdMs: number;
    tiltDeg: number;
    tiltReleaseDeg: number;
    tiltNoticeMs: number;
    tiltAlarmMs: number;
    blipMinMs: number;
    blipCount: number;
    blipWindowMs: number;
  };
  /**
   * 실제 차에서 생기는 헛경보 줄이기 (v0.9)
   * - filterMs: 고개 각도는 최근 filterMs 동안의 중앙값으로 본다. 거치대가 흔들려 filterMs/2보다 짧게 튀는 값은 무시.
   *   (경보까지 걸리는 시간은 원래 숙이기 시작한 시각부터 재므로 늦어지지 않는다)
   * - releaseMs: 고개를 들어 실제 각도가 이만큼 계속 해제 기준 안이면 바로 해제 (중앙값을 기다리지 않음)
   * - turnYawDeg: 고개를 보정 자세보다 좌우로 이만큼(측정값) 넘게 돌렸으면 '옆을 보는 중'. 먼 쪽 눈은 가려져 감긴 것처럼 보이므로
   *   더 잘 보이는 눈으로 판단하고, 이때 얼굴을 놓쳐도 '고개 떨어짐'으로 보지 않는다.
   *   실측(얼굴 사진을 3D로 돌려 MediaPipe로 잼): 좌우 측정 각도는 실제의 약 0.7배(실제 20도 → 15도, 40도 → 25~31도).
   *   실제 20도만 돌려도 먼 쪽 눈 EAR이 평소의 20~49%로 떨어져 '한쪽 눈 감김'으로 오인했다 → 12도부터 옆보기로 본다.
   */
  head: { filterMs: number; releaseMs: number; turnYawDeg: number };
  faceLost: { noticeMs: number; alarmMs: number };
  /** 고개가 떨어지는 징후 직후 얼굴을 놓치면 작은 경보 */
  headDrop: { noticeMs: number; windowMs: number; pitchDeg: number; pitchHoldMs: number; faceYRise: number; edgeY: number };
  /** 한쪽 눈만 감김: 더 감긴 쪽 EAR < openEAR × closeRatio 이면 감김, > openEAR × reopenRatio 이어야 뜸 */
  oneEye: { closeRatio: number; reopenRatio: number };
  /** 반쯤 감긴 눈이 오래 유지되면 작은 안내 (큰 경보 아님) */
  halfClosed: { ratio: number; recoverRatio: number; recoverMs: number; holdMs: number; repeatMs: number };
  /** 고개 각도가 보정값에서 크게 벗어난 채 오래 가면 카메라 각도가 바뀐 것으로 보고 재보정 권유 */
  recalSuggestMs: number;
  /** 화면 안내 카드는 이 시간 뒤 저절로 닫힌다: 운전 중에 화면을 누를 일이 없게 (2026-12-28 사람) */
  cards: { breakHideMs: number; recalHideMs: number };
  /** 1초를 못 넘기는 감김 반복: windowMs 안에 softBeepMs 넘는 감김이 count번 → 큰 경보. 눈을 releaseOpenMs 계속 떠야 해제 */
  repeatClose: { windowMs: number; count: number; releaseOpenMs: number };
  /**
   * 계기판·내비 보려고 눈을 내리깔기: 감김 동안 눈 열림이 평소의 minEarRatio 밑으로 한 번도 안 내려가고
   * 시선이 아래(lookDown ≥ lookDown)면 큰 경보를 alarmMs에. 완전히 감기면 바로 원래 1초 기준.
   */
  glance: { minEarRatio: number; lookDown: number; alarmMs: number };
  /** 선글라스 등으로 눈 신호가 안 변함: noBlinkMs 동안 깜빡임이 하나도 안 보이면 '눈이 잘 안 보여요', 고개 기울어짐 경보를 tiltAlarmMs로 앞당김 */
  eyesUnreadable: { noBlinkMs: number; dipRatio: number; tiltAlarmMs: number };
  perclosWindowMs: number;
}

const RATIOS: Record<Sensitivity, { close: number; reopen: number }> = {
  high: { close: 0.75, reopen: 0.82 },
  normal: { close: 0.65, reopen: 0.74 },
  low: { close: 0.58, reopen: 0.68 },
};

const CALM: CalmConfig = {
  watchMs: 180_000,
  evidenceCount: 2,
  evidenceWindowMs: 120_000,
  minorWeight: 0.5,
  alarmMs: 1300,
  softCautionMs: 1500,
  softAlarmMs: 2500,
  blinkMs: 400,
  smile: 0.5,
  smileMargin: 0.25,
  yawnJaw: 0.6,
  yawnMargin: 0.4,
  yawnMinMs: 1500,
  tiltChimeMs: 6000,
  tiltAlarmMs: Infinity, // 눈을 뜬 채 고개만 기운 것으로는 큰 경보를 울리지 않는다 (2026-12-28 사람: 고개 숙임이 너무 예민)
  deepDeg: 20,
  tiltDeg: 15,
  tiltReleaseDeg: 11,
  tiltScreenMs: 2000,
  deepAlarmMs: 1500,
  unreadableTiltAlarmMs: 4000,
  awayMs: 15_000,
  sideExit: { edgeX: 0.15, moveX: 0.15 },
  faceChimeMs: 5000,
  faceRepeatMs: 60_000,
};

/** mode를 안 주면 꼼꼼 모드(예전 동작). 앱은 기본으로 'calm'을 넘긴다. */
export function makeConfig(sensitivity: Sensitivity = 'normal', mode: AlertMode = 'careful'): Config {
  const r = RATIOS[sensitivity];
  return {
    calm: mode === 'calm' ? { ...CALM } : null,
    calibration: { durationMs: 10_000, minFaceRatio: 0.6, minSamples: 20, minOpenEAR: 0.15 },
    closeRatio: r.close,
    reopenRatio: r.reopen,
    flicker: { riseRatio: 0.2, floorRatio: 0.5, quickMs: 300 },
    blinkThreshold: 0.5,
    blinkMargin: 0.2,
    blinkThresholdMax: 0.8,
    softBeepMs: 700,
    alarmMs: 1000,
    reopenHoldMs: 300,
    slowBlink: { minMs: 500, maxMs: 1000, windowMs: 60_000, count: 4, cooldownMs: 120_000 },
    headNod: {
      // 측정 각도는 실제보다 작게 나온다. 화면 구도 5가지(얼굴 크게/중간/작게 위/작게 아래/넓게)로
      // 숙인 얼굴을 만들어 재 보니 실제 15도 → 10.9~14.8, 20도 → 15.2~18.7, 25도 → 18~24.
      // 가장 작게 나오는 구도(얼굴이 화면에 크게)에서도 실제 20도를 잡도록 14도. 주의 단계는 10도(실제 약 13~15도). 9도로 낮추면 평소 고개 움직임(재생 테스트 normal-10min)에서 큰 경보 오보가 3번 나서 10도로 둔다.
      deltaDeg: 12,
      releaseDeg: 9,
      holdMs: 1000,
      tiltDeg: 10,
      tiltReleaseDeg: 7,
      tiltNoticeMs: 1000,
      tiltAlarmMs: 3000,
      blipMinMs: 300,
      blipCount: 2,
      blipWindowMs: 60_000,
    },
    head: { filterMs: 400, releaseMs: 60, turnYawDeg: 12 },
    faceLost: { noticeMs: 2000, alarmMs: 3500 },
    headDrop: { noticeMs: 500, windowMs: 1000, pitchDeg: 7, pitchHoldMs: 130, faceYRise: 0.06, edgeY: 0.8 },
    oneEye: { closeRatio: 0.5, reopenRatio: 0.6 },
    halfClosed: { ratio: 0.8, recoverRatio: 0.88, recoverMs: 500, holdMs: 4000, repeatMs: 6000 },
    recalSuggestMs: 10_000,
    cards: { breakHideMs: 10_000, recalHideMs: 15_000 },
    repeatClose: { windowMs: 10_000, count: 3, releaseOpenMs: 2000 },
    glance: { minEarRatio: 0.45, lookDown: 0.5, alarmMs: 1500 },
    eyesUnreadable: { noBlinkMs: 20_000, dipRatio: 0.8, tiltAlarmMs: 1500 },
    perclosWindowMs: 60_000,
  };
}
