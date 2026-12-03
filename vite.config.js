import { defineConfig } from 'vite';

export default defineConfig({
  // Keep assets working on both local development and GitHub Pages project URLs.
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    // Keep Three.js in its own cacheable chunk so gameplay changes do not
    // invalidate the renderer vendor bundle or inflate the app entry chunk.
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three'],
        },
      },
    },
  },
});
