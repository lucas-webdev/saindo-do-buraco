import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Publicado em https://boardgames.lucascmedeiros.com.br/saindo-do-buraco/ pelo workflow .github/workflows/deploy.yml (saída em packages/web/dist, não versionada)
export default defineConfig({
  base: '/saindo-do-buraco/',
  plugins: [react()],
});
