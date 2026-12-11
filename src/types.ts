/** landmarker가 프레임마다 내보내는 측정값. 이후 로직은 MediaPipe를 모른다. */
export interface Sample {
  t: number; // ms (performance.now())
  faceFound: boolean;
  ear?: number; // 양쪽 눈 평균 EAR
  earMin?: number; // 두 눈 중 더 감긴 쪽 EAR (한쪽 눈만 감아도 잡기 위해)
  blink?: number; // eyeBlinkLeft/Right 평균 (0~1)
  pitchDeg?: number; // 고개 앞뒤 각도 (숙일수록 +)
  faceY?: number; // 얼굴(코끝) 세로 위치, 0=화면 위 1=화면 아래
  lookDown?: number; // 시선이 아래로 향한 정도 eyeLookDownLeft/Right 평균 (0~1)
}

export interface Calibration {
  openEAR: number;
  basePitch: number;
  baseBlink: number;
}

export type AlarmReason = 'eyes' | 'nod' | 'face';

export type DetectorEvent =
  | { type: 'SOFT_BEEP'; t: number }
  | { type: 'ALARM_START'; t: number; reason: AlarmReason }
  | { type: 'ALARM_STOP'; t: number }
  | { type: 'BREAK_SUGGEST'; t: number; slowBlinks: number; nodBlips: number }
  | { type: 'NOD_NOTICE'; t: number }
  | { type: 'EYES_UNREADABLE'; t: number }
  | { type: 'FACE_LOST_NOTICE'; t: number }
  | { type: 'HEAD_DROP_NOTICE'; t: number }
  | { type: 'HALF_CLOSED_NOTICE'; t: number }
  | { type: 'RECAL_SUGGEST'; t: number }
  | { type: 'FACE_BACK'; t: number };

export type Status = 'normal' | 'noeyes' | 'nod' | 'halfclosed' | 'caution' | 'alarm' | 'noface' | 'headdrop';
