import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { PWA_OUT_DIR, PWA_PUBLIC_DIR, pwaPlugins } from './vite.pwa.ts';

/**
 * 食べものの絵（src/ui/art の WebP）は、小さくても JS に埋め込まない（ひとつずつのファイルにして、画面に出すときに読む。
 * PWA の版は、サービスワーカーが先に入れるのでオフラインでも出る）。ほかの素材は vite の既定のまま。1つの HTML にする版
 * （single・report）は、vite-plugin-singlefile がすべて埋め込むので、この決まりを使わない。
 */
const keepArtAsFiles = (file: string): boolean | undefined => (file.endsWith('.webp') ? false : undefined);

// `npm run build:single` で、エンジンもUIも1つのHTMLに入った版を dist-single/ に出す。
// `npm run build:report` で、試用の集計ページ（report.html）を1つのHTMLにして dist-report/ に出す（アプリの build とは別）。
// `npm run build:pwa` で、ホーム画面に置く版（PWA）を dist-pwa/ に出す（設定は vite.pwa.ts。この mode のときだけ読む）。
export default defineConfig(async ({ mode }) => ({
  ...(mode === 'pwa' ? { base: './', publicDir: PWA_PUBLIC_DIR } : {}),
  plugins:
    mode === 'single' || mode === 'report'
      ? [react(), viteSingleFile()]
      : mode === 'pwa'
        ? [react(), ...(await pwaPlugins())]
        : [react()],
  build:
    mode === 'report'
      ? { outDir: 'dist-report', rolldownOptions: { input: fileURLToPath(new URL('./report.html', import.meta.url)) } }
      : mode === 'single'
        ? { outDir: 'dist-single' }
        : { outDir: mode === 'pwa' ? PWA_OUT_DIR : 'dist', assetsInlineLimit: keepArtAsFiles },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'],
    // 献立を何百通りも組んで確かめるテストは、混んだパソコンや遅いサーバーでは数秒かかる。正しいのに時間切れで落とさない。
    testTimeout: 20_000,
  },
}));
