// Android の端末（エミュレーター）を、adb で動かす。scripts/android-check.mjs の部品。
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { sleep, until } from './page.mjs';

function run(args, { ms = 60_000, encoding = 'utf8' } = {}) {
  return new Promise((resolve, reject) => {
    execFile('adb', args, { timeout: ms, maxBuffer: 256 * 1024 * 1024, encoding }, (e, stdout, stderr) => {
      if (e) reject(new Error(`adb ${args.join(' ').slice(0, 160)}：${String(stderr || stdout || e.message).trim().slice(0, 400)}`));
      else resolve(stdout);
    });
  });
}

export const adb = (...args) => run(args);
/** 端末の中で動かす。 */
export const shell = async (command, ms) => (await run(['shell', command], { ms })).replace(/\r/g, '').trim();

/** 画面を写す（通知の一覧や、ほかのアプリも、見えているとおりに写る）。 */
export async function screenshot(file) {
  await writeFile(file, await run(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }));
}

const unescape = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(quot|apos|lt|gt|amp);/g, (_, n) => ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' })[n]);

/** 端末に見えている物の一覧（確認の画面・通知・ほかのアプリも）。 */
export async function nodes() {
  const xml = await until('画面の中身を読めない', async () => {
    // 画面が動いているあいだは失敗する。少し待って、もう一度。
    const out = await shell('uiautomator dump /sdcard/check.xml', 30_000);
    if (!/dumped/i.test(out)) throw new Error(out);
    return run(['exec-out', 'cat', '/sdcard/check.xml']);
  }, 45_000, 700);
  return [...xml.matchAll(/<node ([^>]*?)\/?>/g)].map(([, attrs]) => {
    const a = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, unescape(v)]));
    const [x1, y1, x2, y2] = (a.bounds ?? '').match(/\d+/g)?.map(Number) ?? [0, 0, 0, 0];
    return { text: a.text || a['content-desc'] || '', id: a['resource-id'] ?? '', kind: a.class ?? '', app: a.package ?? '', x1, y1, x2, y2 };
  });
}

export const tapAt = (x, y) => shell(`input tap ${Math.round(x)} ${Math.round(y)}`);

/** 端末の部品（確認の画面のボタンや、通知）を探して押す。 */
export async function tapNode(what, match, ms = 15_000) {
  const node = await until(`${what} が出ない`, async () => (await nodes()).find(match), ms, 500);
  await tapAt((node.x1 + node.x2) / 2, (node.y1 + node.y2) / 2);
  return node;
}

export const key = (name) => shell(`input keyevent KEYCODE_${name}`);

/** いま前に出ている画面（アプリの番号/画面の名前）。 */
export async function front() {
  const out = await shell('dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity" | head -1');
  return /\s([\w.]+\/[\w.$]+)/.exec(out)?.[1] ?? out;
}

export async function pid(app) {
  try {
    return (await shell(`pidof ${app}`)).split(' ')[0];
  } catch {
    return '';
  }
}

/** 端末が起動し終わるまで待つ。 */
export async function booted(ms = 300_000) {
  await run(['wait-for-device'], { ms });
  await until('端末が起動しない', async () => (await shell('getprop sys.boot_completed')) === '1', ms, 1000);
  await until('画面の部品が起動しない', async () => /package:/.test(await shell('pm list packages android')), 60_000, 1000);
  await sleep(1500);
}
