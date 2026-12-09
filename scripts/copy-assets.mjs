// MediaPipe WASM을 public/wasm으로 복사하고, 모델 파일이 없으면 내려받는다.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

const wasmSrc = 'node_modules/@mediapipe/tasks-vision/wasm';
mkdirSync('public/wasm', { recursive: true });
cpSync(wasmSrc, 'public/wasm', { recursive: true });

const model = 'public/models/face_landmarker.task';
if (!existsSync(model)) {
  mkdirSync('public/models', { recursive: true });
  const url =
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  console.log('모델 내려받는 중:', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`모델 다운로드 실패: ${res.status}`);
  writeFileSync(model, Buffer.from(await res.arrayBuffer()));
}
console.log('assets ready');
