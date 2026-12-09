import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:phone` (mode "https")일 때만 자체 서명 인증서로 https를 켠다.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'] },
}));
