import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Publicado em https://lucas-webdev.github.io/saindo-do-buraco/ (pasta docs/ da raiz do repo)
export default defineConfig({
  base: '/saindo-do-buraco/',
  plugins: [react()],
  build: { outDir: '../../docs', emptyOutDir: true },
});
