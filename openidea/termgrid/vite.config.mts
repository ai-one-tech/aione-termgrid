import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { createRequire } from 'node:module';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

// 页面源码在 web-src，产物写入 ../web（plugin.toml 的 web 路径）。
// 页面由 IDE 以自有 URL scheme 加载，所以 base 必须是相对路径。
const require = createRequire(import.meta.url);
const repoRoot = path.resolve(__dirname, '../..');
const tailwindConfig = require(path.join(repoRoot, 'tailwind.config.js'));

export default defineConfig({
  root: path.resolve(__dirname, 'web-src'),
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.join(repoRoot, 'src/shared'),
      '@extension': path.join(repoRoot, 'src/extension'),
      '@webview': path.join(repoRoot, 'src/webview'),
    },
  },
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          ...tailwindConfig,
          content: [
            path.join(repoRoot, 'src/webview/**/*.{ts,tsx}'),
            path.join(__dirname, 'web-src/**/*.{ts,tsx}'),
          ],
        }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'web'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    // 与 VS Code 版一致：esbuild 压缩会破坏 @xterm/xterm 的 const enum，运行时报 ReferenceError。
    minify: false,
    chunkSizeWarningLimit: 4096,
  },
});
