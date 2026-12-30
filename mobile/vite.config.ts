import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * 書体（@fontsource）の CSS から、古い形式（woff）を外す。アプリの中の WebView は、どれも woff2 を読める
 * （外さないと、使わない woff の分だけアプリが大きくなる）。
 */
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
    // Android は WebView 105 から（capacitor.config.ts の minWebViewVersion）、iPhone は iOS 16.4 から
    // （書き込みを読む決まりで使う正規表現の「後読み」が、そこからなので）。safari と書くと Mac の Safari のことになり、iPhone だけに要る CSS（-webkit-text-size-adjust）が消える。
    target: ['chrome105', 'ios16.4'],
    // 食べものの絵と書体は、JS・CSS に埋め込まず、ファイルのままにする（使うときに、アプリの中から読む）。
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 3000,
    // アプリの中のファイルなので、圧縮したときの大きさは要らない。
    reportCompressedSize: false,
  },
  server: { host: true, port: 5174 },
  test: { globals: true, environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
