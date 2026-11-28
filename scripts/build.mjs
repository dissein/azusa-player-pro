import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const publicDir = resolve(rootDir, 'public');

async function runBuild() {
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  console.log('[build] Pass 1/3: Building UI & Offscreen pages...');
  await build({
    root: rootDir,
    configFile: false,
    plugins: [react()],
    base: './',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      target: 'chrome116',
      rollupOptions: {
        input: {
          popup: resolve(rootDir, 'popup.html'),
          sidepanel: resolve(rootDir, 'sidepanel.html'),
          app: resolve(rootDir, 'app.html'),
          offscreen: resolve(rootDir, 'offscreen.html'),
        },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
  });

  console.log('[build] Pass 2/3: Building Service Worker (background.js)...');
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      target: 'chrome116',
      lib: {
        entry: resolve(rootDir, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('[build] Pass 3/3: Building Content Script (content.js)...');
  await build({
    root: rootDir,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      target: 'chrome116',
      lib: {
        entry: resolve(rootDir, 'src/content/bilibili.ts'),
        formats: ['iife'],
        name: 'AzusaContentScript',
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('[build] Copying manifest, DNR rules, and icons...');
  cpSync(publicDir, distDir, { recursive: true });
  console.log('[build] Done! Extension ready at dist/');
}

runBuild().catch((err) => {
  console.error('[build] Failed:', err);
  process.exit(1);
});
