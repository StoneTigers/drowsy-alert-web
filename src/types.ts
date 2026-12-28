/** landmarker가 프레임마다 내보내는 측정값. 이후 로직은 MediaPipe를 모른다. */
export interface Sample {
  t: number; // ms (performance.now())
  faceFound: boolean;
  ear?: number; // 양쪽 눈 평균 EAR
  earMin?: number; // 두 눈 중 더 감긴 쪽 EAR (한쪽 눈만 감아도 잡기 위해)
  earMax?: number; // 두 눈 중 더 뜬 쪽 EAR (고개를 옆으로 돌려 먼 쪽 눈이 가려질 때 씀)
  blink?: number; // eyeBlinkLeft/Right 평균 (0~1)
  blinkMin?: number; // eyeBlinkLeft/Right 중 작은 쪽 (고개를 옆으로 돌렸을 때 씀)
  pitchDeg?: number; // 고개 앞뒤 각도 (숙일수록 +). rot이 없을 때만 판정에 쓴다
  /** 얼굴 방향: 얼굴의 x(옆)·y(위)·z(앞) 축을 카메라 좌표로 나타낸 단위벡터 9개 [x0,x1,x2, y0,y1,y2, z0,z1,z2] */
  rot?: number[];
  faceY?: number; // 얼굴(코끝) 세로 위치, 0=화면 위 1=화면 아래
  faceX?: number; // 얼굴(코끝) 가로 위치, 0=영상 왼쪽 1=영상 오른쪽
  lookDown?: number; // 시선이 아래로 향한 정도 eyeLookDownLeft/Right 평균 (0~1)
  smile?: number; // 웃는 정도 mouthSmileLeft/Right 평균 (0~1). 웃으면 눈이 가늘어진다
  jawOpen?: number; // 입 벌린 정도 (0~1). 하품
}

export interface Calibration {
  openEAR: number;
  basePitch: number;
  /** 보정 때 얼굴 방향 (Sample.rot 형식). 있으면 고개 각도를 이 자세 기준으로 잰다 */
  baseRot?: number[];
  baseBlink: number;
  /** 보정 때 평소 웃는 정도·입 벌린 정도 (입꼬리가 원래 올라간 얼굴을 '웃는 중'으로 보지 않게). 없으면 0 */
  baseSmile?: number;
  baseJaw?: number;
}

export type AlarmReason = 'eyes' | 'nod' | 'face';

export type DetectorEvent =
  | { type: 'SOFT_BEEP'; t: number }
  /** gentle: 편안 모드에서 졸음 기미 없이 처음 울리는 경보 → 작게 시작해 커진다 */
  | { type: 'ALARM_START'; t: number; reason: AlarmReason; gentle?: boolean }
  | { type: 'ALARM_STOP'; t: number }
  | { type: 'BREAK_SUGGEST'; t: number; slowBlinks: number; nodBlips: number }
  | { type: 'NOD_NOTICE'; t: number }
  | { type: 'EYES_UNREADABLE'; t: number }
  | { type: 'FACE_LOST_NOTICE'; t: number }
  | { type: 'HEAD_DROP_NOTICE'; t: number }
  | { type: 'HALF_CLOSED_NOTICE'; t: number }
  | { type: 'RECAL_SUGGEST'; t: number }
  | { type: 'FACE_BACK'; t: number }
  /** 얼굴이 오래 안 보여 자리에 없는 것으로 보고 모든 소리를 끔 (소리 없음) */
  | { type: 'AWAY'; t: number }
  /** 편안 모드에서 졸음 기미가 쌓여 꼼꼼히 살피기 시작 (소리 없음) */
  | { type: 'WATCH_START'; t: number };

export type Status = 'normal' | 'noeyes' | 'nod' | 'halfclosed' | 'caution' | 'alarm' | 'noface' | 'headdrop' | 'away';
