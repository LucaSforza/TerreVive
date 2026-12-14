import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base: works on GitHub Pages under any repository name.
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Three.js in un chunk separato: si scarica una volta e resta in cache (PWA).
        manualChunks: { three: ['three'] },
      },
    },
  },
});
