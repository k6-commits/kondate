// 触って確かめるときの記録を作る：デモの家族の今週の献立。次の夕食は、1分のタイマーがある料理にしておく。
// 使い方：node checks/seed.mjs 出す所（控えの文・料理の名前・タイマーのある手順を、1つずつファイルにする）
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const MAC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(MAC, '../prototype/src');
const out = resolve(process.argv[2] ?? 'seed');
const DISH = 'keema_curry';

const vite = await createServer({
  root: MAC,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { createInitialState, buildShoppingLists } = await vite.ssrLoadModule(`${SRC}/engine/index.ts`);
  const { DEMO_ONBOARDING, defaultCatalog } = await vite.ssrLoadModule(`${SRC}/data/index.ts`);
  const { RECIPES } = await vite.ssrLoadModule(`${SRC}/data/recipes/index.ts`);
  const { stripMeal, japanToday } = await vite.ssrLoadModule(`${SRC}/ui/lib.ts`);

  const state = createInitialState(DEMO_ONBOARDING, defaultCatalog, japanToday());
  const meal = stripMeal(state);
  if (!meal) throw new Error('これからの夕食がありません。');
  meal.dishIds[0] = DISH;
  state.shopping = buildShoppingLists(state, defaultCatalog);
  const steps = new Map(RECIPES).get(DISH);
  const step = steps.findIndex((s) => s.minutes === 1);
  if (step < 0) throw new Error(`${DISH} に、1分のタイマーがありません。`);

  mkdirSync(out, { recursive: true });
  const write = (name, text) => writeFileSync(join(out, name), text);
  // アプリの控え（../prototype/src/device/mirror.ts）の形。アプリは、起動のときに、ここから記録を戻す。
  const entries = { 'kimetoku:v1': JSON.stringify(state), 'kimetoku:v1:ui': JSON.stringify({ clock: 'calendar', aboutSeen: true }) };
  write('mirror', JSON.stringify({ count: 1, entries }));
  write('step', String(step));
  write('dish', defaultCatalog.dishes.find((d) => d.id === DISH).name);
  console.log(`seed: ${state.today} の記録（${meal.date} の夕食は ${DISH}、タイマーは ${step + 1} つめの手順）`);
} finally {
  await vite.close();
}
