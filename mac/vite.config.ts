import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/** 書体（@fontsource）の CSS から、古い形式（woff）を外す（../mobile/vite.config.ts と同じ）。 */
const woff2Only = {
  name: 'kimetoku-woff2-only',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!id.includes('/@fontsource/') || !/\.css(\?|$)/.test(id)) return undefined;
    return { code: code.replace(/,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g, ''), map: null };
  },
};

// 画面は ../prototype/src のもの。React などの部品も、そちらの node_modules から読む（先に ../prototype で npm ci）。
export default defineConfig({
  plugins: [woff2Only, react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // macOS 13.3 の WebKit から（書き込みを読む決まりで使う正規表現の「後読み」が、そこからなので。app/Info.plist の LSMinimumSystemVersion）。
    target: 'safari16.4',
    // 食べものの絵と書体は、JS・CSS に埋め込まず、ファイルのままにする（使うときに、アプリの中から読む）。
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 3000,
    // アプリの中のファイルなので、圧縮したときの大きさは要らない。
    reportCompressedSize: false,
  },
  server: { host: true, port: 5175 },
  test: { globals: true, environment: 'node', include: ['src/**/*.test.ts'] },
});
