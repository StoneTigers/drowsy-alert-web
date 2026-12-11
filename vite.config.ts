import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:phone` (mode "https")일 때만 자체 서명 인증서로 https를 켠다.
// 화면에 보이는 버전: 만든 날짜(한국 시간). 어떤 판으로 시험했는지 바로 알 수 있게.
const built = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(built) },
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'] },
}));
