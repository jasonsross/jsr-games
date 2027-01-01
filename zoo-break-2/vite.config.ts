import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    rollupOptions: { input: ['index.html', 'rocky-coast.html', 'level.html', 'sounds.html'] },
  },
});
