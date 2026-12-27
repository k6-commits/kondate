#!/usr/bin/env node
// 作り方の中の、時間をはかる手順を、短い順に並べる。端末での確認（Android・iPhone）で、早く終わるタイマーを選ぶため。
// じかに動かすと JSON で書き出す（iPhone の確認は、これを環境変数で受け取る）。
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const MOBILE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = resolve(MOBILE, '../prototype/src');

/** @returns {Promise<{ id: string; name: string; step: number; minutes: number }[]>} step は、0 から数えた手順。name は、画面に出る短い名前。 */
export async function shortTimers() {
  const vite = await createServer({
    root: MOBILE,
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { RECIPES } = await vite.ssrLoadModule(`${SRC}/data/recipes/index.ts`);
    const { defaultCatalog } = await vite.ssrLoadModule(`${SRC}/data/index.ts`);
    const { shortDishName } = await vite.ssrLoadModule(`${SRC}/ui/world.ts`);
    const names = new Map(defaultCatalog.dishes.map((d) => [d.id, shortDishName(d.name)]));
    return [...RECIPES]
      .flatMap(([id, steps]) => {
        const step = steps.reduce((best, s, i) => (s.minutes && (best < 0 || s.minutes < steps[best].minutes) ? i : best), -1);
        return step < 0 || !names.has(id) ? [] : [{ id, name: names.get(id), step, minutes: steps[step].minutes }];
      })
      .sort((a, b) => a.minutes - b.minutes);
  } finally {
    await vite.close();
  }
}

if (import.meta.main) console.log(JSON.stringify(await shortTimers()));
