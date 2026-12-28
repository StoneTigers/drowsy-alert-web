// MediaPipe 초기화와 프레임 → Sample 변환. 판정 로직은 넣지 않는다.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { eyeAspectRatio, LEFT_EYE, pitchFromMatrix, RIGHT_EYE, rotationFromMatrix } from './metrics';
import type { Sample } from './types';

const BASE = import.meta.env.BASE_URL;

export interface Landmarker {
  detect(video: HTMLVideoElement, t: number): Sample;
  delegate: 'GPU' | 'CPU';
}

export async function createLandmarker(): Promise<Landmarker> {
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}wasm`);
  const make = (delegate: 'GPU' | 'CPU') =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}models/face_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
  let fl: FaceLandmarker;
  let delegate: 'GPU' | 'CPU' = 'GPU';
  try {
    fl = await make('GPU');
  } catch (e) {
    console.warn('GPU 초기화 실패, CPU로 전환', e);
    delegate = 'CPU';
    fl = await make('CPU');
  }

  let lastTs = -1;
  return {
    delegate,
    detect(video, t) {
      // detectForVideo는 timestamp가 단조 증가해야 한다
      const ts = Math.max(Math.round(t), lastTs + 1);
      lastTs = ts;
      const r = fl.detectForVideo(video, ts);
      const lm = r.faceLandmarks?.[0];
      if (!lm || lm.length < 400) return { t, faceFound: false };
      const er = eyeAspectRatio(lm, RIGHT_EYE, video.videoWidth, video.videoHeight);
      const el = eyeAspectRatio(lm, LEFT_EYE, video.videoWidth, video.videoHeight);
      const ear = (er + el) / 2;
      const earMin = Math.min(er, el);
      const earMax = Math.max(er, el);
      const cats = r.faceBlendshapes?.[0]?.categories ?? [];
      const score = (n: string) => cats.find((c) => c.categoryName === n)?.score;
      const bl = score('eyeBlinkLeft');
      const br = score('eyeBlinkRight');
      const both = bl !== undefined && br !== undefined;
      const blink = both ? (bl + br) / 2 : undefined;
      const blinkMin = both ? Math.min(bl, br) : undefined;
      const m = r.facialTransformationMatrixes?.[0]?.data;
      const pitchDeg = m ? pitchFromMatrix(m) : undefined;
      const rot = m ? rotationFromMatrix(m) : undefined;
      const dl = score('eyeLookDownLeft');
      const dr = score('eyeLookDownRight');
      const lookDown = dl !== undefined && dr !== undefined ? (dl + dr) / 2 : undefined;
      const sl = score('mouthSmileLeft');
      const sr = score('mouthSmileRight');
      const smile = sl !== undefined && sr !== undefined ? (sl + sr) / 2 : undefined;
      const jawOpen = score('jawOpen');
      const faceY = lm[1].y; // 코끝
      const faceX = lm[1].x;
      return { t, faceFound: true, ear, earMin, earMax, blink, blinkMin, pitchDeg, rot, faceY, faceX, lookDown, smile, jawOpen };
    },
  };
}
