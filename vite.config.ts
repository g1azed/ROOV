import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // three.js가 포함된 번들이라 기본 경고 한도(500kB)를 넘는다
    chunkSizeWarningLimit: 1000,
  },
});
