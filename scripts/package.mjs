// 더블클릭 실행용 폴더를 만든다: release/깨어있개/{app/, server.ps1, 실행하기.bat, 읽어주세요.txt}
// 실행: npm run package
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const out = 'release/깨어있개';
rmSync('release', { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('dist', `${out}/app`, { recursive: true });
cpSync('launcher', out, { recursive: true });
console.log(`만들었어요: ${out}`);
