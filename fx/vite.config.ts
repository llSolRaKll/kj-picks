import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

// Compila el fondo animado (React Bits GradientWaves) como un único script para la web: public/fx/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: '../public/fx',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: 'src/mount.tsx', name: 'StatZoneFXBundle', formats: ['iife'], fileName: () => 'statzone-fx.js', cssFileName: 'statzone-fx' },
  },
});
