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

/** いまの画面の色。at(x, y) は、画面の左上から数えた割合（0〜1）の点の [赤, 緑, 青]。 */
export async function colors() {
  const raw = await run(['exec-out', 'screencap'], { encoding: 'buffer' });
  const [width, height] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
  const from = raw.length - width * height * 4;
  return (x, y) => [...raw.subarray(from + (Math.floor(height * y) * width + Math.floor(width * x)) * 4).subarray(0, 3)];
}

/** 色の種類がこれだけしかない画面は、まだ何も描けていない（地の色と、上のバーだけ）。 */
export const BLANK = 5;

/**
 * 画面が描けて、開く・閉じるなどの動きも止まるまで待つ（ms であきらめる）。そのときの、画面の色の種類の数を返す。
 * 開いたばかりのアプリは、起動の絵が消えてから中身が出るまでに、地の色だけの間がある（遅い端末では、2秒ほど）。
 */
export async function still(ms = 8000) {
  const look = async () => {
    const at = await colors();
    return Array.from({ length: 1500 }, (_, i) => at(((i % 30) + 0.5) / 30, (Math.floor(i / 30) + 0.5) / 50).join());
  };
  const end = Date.now() + ms;
  let was = await look();
  for (;;) {
    await sleep(300);
    const is = await look();
    const kinds = new Set(is).size;
    if ((String(is) === String(was) && kinds > BLANK) || Date.now() > end) return kinds;
    was = is;
  }
}

/** 出ているキーボードの上の端（画面の上からの px）。出ていなければ null。 */
export async function keyboardTop() {
  const line = await shell('dumpsys window | grep -iE "InsetsSource.*type=(ime|ITYPE_IME) .*visible=true" | head -1').catch(() => '');
  const frame = /frame=\[\d+,(\d+)\]\[\d+,(\d+)\]/.exec(line);
  if (frame) return Number(frame[2]) > Number(frame[1]) ? Number(frame[1]) : null;
  // Android 10 までは、上の書き方がない。キーボードの窓の上の端と、その中の、見えない部分の高さから数える。
  const all = await shell('dumpsys window windows').catch(() => '');
  const ime = /Window #\d+ Window\{\S+ u0 InputMethod\}:([\s\S]*?)(?=\n\s*Window #\d|$)/.exec(all)?.[1] ?? '';
  const from = /\bmFrame=\[\d+,(\d+)\]/.exec(ime);
  const clear = /mGivenVisibleInsets=\[\d+,(\d+)\]/.exec(ime);
  return from && clear && Number(clear[1]) > 0 && /isReadyForDisplay\(\)=true/.test(ime) ? Number(from[1]) + Number(clear[1]) : null;
}

/** 電波を切る・戻す（機内モード。Android 10 までは、Wi-Fi と携帯の電波を別々に）。 */
export async function offline(on) {
  if (Number(await shell('getprop ro.build.version.sdk')) >= 30) return shell(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`);
  return shell(`svc wifi ${on ? 'disable' : 'enable'}; svc data ${on ? 'disable' : 'enable'}`);
}

/** 端末に頼んである、そのアプリの目覚まし（通知の予約）の数。 */
export async function alarms(app) {
  const out = await shell(`dumpsys alarm | grep -oE "Alarm\\{[0-9a-f]+ .*${app}\\}"`).catch(() => '');
  return new Set(out.split('\n').filter(Boolean).map((l) => /\{([0-9a-f]+)/.exec(l)?.[1])).size;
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
    return { text: a.text || a['content-desc'] || '', id: a['resource-id'] ?? '', kind: a.class ?? '', app: a.package ?? '', check: a.checkable === 'true', on: a.checked === 'true', x1, y1, x2, y2 };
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

/** ほかのアプリの「応答していません」「停止しました」の窓が出ていれば、閉じる（忙しい端末で、ホーム画面などが出す）。閉じた窓の名前を返す。 */
export async function closeDialogs() {
  const closed = [];
  while (closed.length < 5) {
    const name = /Window\{\S+ u\d+ (Application (?:Not Responding|Error): [^\s}]+)\}/.exec(await shell('dumpsys window windows').catch(() => ''))?.[1];
    if (!name) break;
    closed.push(name);
    await shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    await sleep(1500);
  }
  return closed;
}

/**
 * 裏に回ったアプリを終わらせる（強制停止とちがい、予約した通知は残る）。
 * 頼むだけ（am kill）では終わらない端末（Android 8）では、管理者になって、端末がメモリーを空けるときと同じ合図を送る。そのときは、端末から見たアプリの様子を返す。
 */
export async function close(app) {
  const asked = async () => {
    await shell(`am kill ${app}`);
    return !(await pid(app));
  };
  if (await until('終わらない', asked, 10_000, 1000).catch(() => false)) return '';
  const how = await shell(`dumpsys activity oom | grep -m1 -A2 ":${app}/"`).catch(() => '');
  await root();
  await until('アプリを終わらせられない', async () => {
    const id = await pid(app);
    if (id) await shell(`kill -9 ${id}`);
    return !id;
  }, 10_000, 500);
  return how.replace(/\s+/g, ' ').slice(0, 200);
}

/** 端末（Android）が、そのアプリを終わらせた記録：[{ id: 番号, why: 理由 }]。道具が閉じた分は、入れない。 */
export async function kills(app) {
  const lines = await shell(`logcat -d -s ActivityManager:I | grep -E "Killing [0-9]+:${app}/"`).catch(() => '');
  return [...lines.matchAll(/Killing (\d+):\S+ \(adj -?\d+\): (.+)/g)].map(([, id, why]) => ({ id, why })).filter((k) => !k.why.startsWith(`stop ${app}`) && k.why !== 'kill background');
}

/**
 * Android が「応答していません」と見なすまでの時間を、times 倍に延ばす（ふつうは5秒）。次に起動したときから効く。
 * 疑似端末は、絵を描く部品がなく、計算だけで描くので、どのアプリも遅い（タブレットでは、ホーム画面の1枚に2〜3秒、アプリを開いて最初の1枚に2〜6秒かかる）。
 * Android が、そういう遅い疑似端末のために用意している設定（Build.HW_TIMEOUT_MULTIPLIER。Android 12 から）。本当に固まったアプリは、延ばしても見つかる。
 */
export const patient = (times) => shell(`echo ro.hw_timeout_multiplier=${times} > /data/local.prop; chmod 644 /data/local.prop; sync`);

/** 「応答していません」と見なすまでの時間（秒）。 */
export const patience = async () => 5 * Number((await shell('getprop ro.hw_timeout_multiplier')) || 1);

/** 起動し直しても延びていなければ、その場で延ばして、Android の上の段（アプリを動かす所）だけを起動し直す。 */
export async function morePatient(times) {
  if ((await patience()) === 5 * times) return;
  await shell(`setprop ro.hw_timeout_multiplier ${times}; setprop sys.boot_completed 0; stop; sleep 2; start`, 60_000);
  await booted();
}

/** そのアプリの画面が、いちばん長く止まっていた時間（秒。端末の記録から。0.5秒より短い分は、記録されない）。 */
export async function longest(app) {
  // 終わらされる前の分は「Start proc」から、記録より前から動いている分は、いまの番号から。
  const started = [...(await shell('logcat -d -s ActivityManager:I').catch(() => '')).matchAll(/Start proc (\d+):([\w.]+)\//g)].filter(([, , name]) => name === app).map(([, id]) => id);
  const pids = new Set([...started, await pid(app)]);
  const lines = await shell('logcat -d -v threadtime -s Choreographer:I HWUI:I OpenGLRenderer:I').catch(() => '');
  const all = [...lines.matchAll(/^\S+ \S+ +(\d+) .*?(?:Skipped (\d+) frames|Davey! duration=(\d+)ms)/gm)].filter(([, id]) => pids.has(id));
  return Math.max(0, ...all.map(([, , frames, ms]) => (frames ? Number(frames) / 60 : Number(ms) / 1000)));
}

/** 端末の混みぐあい：この10秒のうち、CPU の順番待ちがあった時間の割合（0〜100）。測れない端末では 0。 */
const load = async () => Number(/some avg10=([\d.]+)/.exec(await shell('cat /proc/pressure/cpu; true').catch(() => ''))?.[1] ?? 0);

/** ここまで下がったら、すいていることにする。 */
const FREE = 30;

/**
 * 混んでいるあいだ、待つ（長くても ms まで）。混んだままアプリを開くと、画面を描くのが、いつもの倍ほど遅くなる（ホーム画面も）。
 * 待ったあとの混みぐあいを返す。
 */
export async function eased(ms = 90_000) {
  const end = Date.now() + ms;
  let is = await load();
  while (is > FREE && Date.now() < end) {
    await sleep(2000);
    is = await load();
  }
  return is;
}

/**
 * 端末が落ち着くまで待つ（設定も、Google の部品とホーム画面の番号も、quiet のあいだ変わらず、混んでもいない）。
 * 起動し直した直後は、Android が見た目の部品を入れ替えて、開いているアプリの画面を作り直すことがある。
 * はじめて使う端末では、Google の部品（Play 開発者サービス）が、新しい設定を受け取って、自分を起動し直す。
 * 待ったあとの混みぐあいを返す。
 */
export async function calm(ms = 180_000, quiet = 30_000) {
  const read = () => shell('dumpsys activity processes | grep -m1 -E "mGlobalConfiguration|mConfiguration"; pidof com.google.android.gms.persistent com.google.android.gms com.google.android.apps.nexuslauncher; true').catch(() => '');
  const end = Date.now() + ms;
  let was = await read();
  let since = Date.now();
  while (Date.now() < end && Date.now() - since < quiet) {
    await sleep(1500);
    const is = await read();
    if (is !== was) [was, since] = [is, Date.now()];
  }
  return eased(Math.max(0, end - Date.now()));
}

/** 管理者（root）でつなぐ。起動し直した直後は、つなぎ目が切れることがあるので、できるまで繰り返す。 */
export async function root() {
  await until('管理者でつながらない', async () => {
    await run(['root'], { ms: 20_000 });
    await run(['wait-for-device'], { ms: 20_000 });
    return (await shell('id -u')) === '0';
  }, 90_000, 2000);
  await booted(60_000);
}
