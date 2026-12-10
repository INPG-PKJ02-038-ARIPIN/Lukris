import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    wgslVitePlugin(),
    react(),
    tailwindcss(),
  ],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: resolve(rootDir, '../app/src/main/assets/www/vendor/physical-ui'),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: resolve(rootDir, 'entry.tsx'),
      formats: ['es'],
      fileName: () => 'physical-ui.bundle.js',
    },
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'physical-ui.bundle.css';
          }
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
});
