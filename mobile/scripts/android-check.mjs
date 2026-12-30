#!/usr/bin/env node
// Android のエミュレーターで、アプリを人と同じように触って確かめる（GitHub の .github/workflows/mobile-android.yml から走る）。
//
//   node scripts/android-check.mjs --apk <組み立てた APK> --timers <check/timers.mjs の答え> --out <写真と記録を置く所> [--only unsupported|tablet] [--before <前の版の APK>]
//   node scripts/android-check.mjs --web http://127.0.0.1:5460/ --port 9334 --out <…> [--size 1280x800]   画面の流れだけを、Chromium で試す
//
// APK は、KIMETOKU_INSPECT=1 で同期した物（画面の中を外から見られる）。端末は google_apis の像（adb root ができる）。
// --before を付けると、先に前の版を入れて家族を設定し、その上から新しい版を入れる（いま使っている人の、更新と同じ順）。
// 1つ失敗しても、残りの確認を続ける。どれか失敗したら、終わりに 1 を返す。写真は、確認ごとに1枚ずつ残す。
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as phone from './check/adb.mjs';
import { Page, sleep, until } from './check/page.mjs';

const { values: opt } = parseArgs({
  options: { apk: { type: 'string' }, timers: { type: 'string' }, out: { type: 'string', default: 'check' }, only: { type: 'string' }, before: { type: 'string' }, web: { type: 'string' }, port: { type: 'string', default: '9333' }, size: { type: 'string', default: '412x915' }, name: { type: 'string', default: 'Android' } },
});

const APP = 'app.netlify.kimetoku.trial';
const MAIN = `${APP}/app.netlify.kimetoku.MainActivity`;
const SERVER = 'https://kimetoku.netlify.app/api/parse';
const PORT = Number(opt.port);
const web = opt.web ?? null;
const OUT = resolve(opt.out);
await mkdir(OUT, { recursive: true });

const page = new Page(PORT, (url) => (web ? url.startsWith(web) : url.startsWith('https://localhost')));

// ---------------------------------------------------------------- 記録

const report = [];
let shots = 0;

async function shot(name) {
  const file = `${String(++shots).padStart(2, '0')}-${name}.png`;
  if (web) await writeFile(join(OUT, file), Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
  else await phone.screenshot(join(OUT, file));
  return file;
}

/** 端末がアプリを終わらせた理由のうち、まだ見ていない分。 */
const seenKills = new Set();
const newKills = async () => (await phone.kills(APP)).filter((k) => !seenKills.has(k.id) && seenKills.add(k.id)).map((k) => k.why);

/** 1つの確認。失敗しても、次へ進む。 */
async function check(title, fn) {
  const notes = [];
  const note = (text) => notes.push(text);
  const from = Date.now();
  let why = '';
  const go = async () => {
    try {
      await fn(note);
      why = '';
    } catch (e) {
      why = e.message;
      await shot(`x-${title.slice(0, 12)}`).catch(() => undefined);
    }
  };
  if (!web) {
    for (const name of await phone.closeDialogs()) note(`始める前に、ほかのアプリの窓を閉じた（${name}）`);
    await newKills();
    // 前の確認の途中で、つなぎ目が切れたままなら、つなぎ直してから始める。
    if (!page.socket && (await phone.pid(APP))) await connect().catch(() => undefined);
  }
  await go();
  // 端末の Google の部品が入れ替わると、それを使っているアプリも、一緒に終わらされる（Android の決まり）。開き直して、もう一度だけ。
  const swapped = why && !web ? (await newKills()).find((k) => k.startsWith('depends on')) : undefined;
  if (swapped) {
    note(`途中で、端末がアプリを終わらせた（${swapped}）。開き直して、もう一度確かめた`);
    await launch();
    await connect().catch(() => undefined);
    await go();
  }
  report.push({ title, ok: !why, why, notes });
  console.log(`${why ? '✗' : '✓'} ${title}（${Math.round((Date.now() - from) / 1000)}秒）${why ? `\n    ${why}` : ''}${notes.map((n) => `\n    ・${n}`).join('')}`);
  return !why;
}

const must = (ok, why) => {
  if (!ok) throw new Error(why);
};

/** 画面の動き（下から出るカードなど）が止まるまで待つ。 */
const rest = () => (web ? sleep(500) : phone.still());

/** 動きが止まってから写す。何も描けていない画面なら、投げる。 */
async function settled(name) {
  const kinds = await phone.still();
  await shot(name);
  must(kinds > phone.BLANK, `「${name}」の画面が、描けていない`);
}

// ---------------------------------------------------------------- 触る

/** 端末の中の、画面（WebView）の左上。 */
let origin = null;
let dpr = 1;
/** 端末の時計と、この機械の時計の差（端末の時計は、はじめに月曜の朝に合わせる）。 */
let ahead = 0;
const now = () => Date.now() + ahead;

/** 動いているアプリの画面につなぐ。first：画面が始まったと分かる物。途中で画面が作り直されて切れたら、もう一度つなぐ。 */
async function connect(first = '#root > *', left = 2) {
  if (web) {
    // 画面の広さと時計の指定は、つなぎ直すと消える。時計は、エミュレーターと同じ月曜の朝にする（めんの日には、ごはんのつまみが出ない）。
    await page.connect();
    ahead ||= nextMonday() - Date.now();
    await page.send('Page.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${moveClock})(${ahead})` });
    const [width, height] = opt.size.split('x').map(Number);
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.js(() => location.reload());
    await sleep(1000);
    return;
  }
  try {
    await attach(first);
  } catch (e) {
    if (!left || !e.message.includes('接続が切れた')) throw e;
    await sleep(1500);
    await connect(first, left - 1);
  }
}

async function attach(first) {
  const id = await until('アプリが動いていない', () => phone.pid(APP), 30_000);
  await phone.adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${id}`);
  await page.connect();
  await until('画面が始まらない', () => page.js((sel) => !!document.querySelector(sel), first), 30_000);
  dpr = await page.js(() => devicePixelRatio);
  ahead = (await page.js(() => Date.now())) - Date.now();
  origin = null;
}

/** ページの中で動かす：時計を ms だけ進める。 */
const moveClock = (ms) => {
  const real = Date;
  globalThis.Date = class extends real {
    constructor(...at) {
      super(...(at.length ? at : [real.now() + ms]));
    }
    static now() {
      return real.now() + ms;
    }
  };
};

/** 端末の時計を合わせる（日本時間）。 */
async function setClock(at) {
  const read = async () => Number(await phone.shell('echo ${EPOCHREALTIME:-$(date +%s)}')) * 1000;
  await phone.shell(`date @${Math.round(at / 1000)}`);
  // Android 9 までの date は、@ の数を、その土地の時刻と取り違える（日本では9時間ずれる）。ずれた分を足して、もう一度合わせる。
  const off = (await read()) - at;
  if (Math.abs(off) > 60_000) await phone.shell(`date @${Math.round((at - off) / 1000)}`);
  // 合わせる命令は、返るまでに時間がかかることがある。端末の時計を読んで、差を決める。
  ahead = (await read()) - Date.now();
  must(Math.abs(now() - at) < 60_000, `端末の時計が合わない（${Math.round((now() - at) / 60_000)}分ずれている）`);
}

/** 次の月曜の 10:00（日本時間）。はじめての献立が、その日から金曜まで組まれる。 */
function nextMonday() {
  const day = 24 * 60 * 60_000;
  const japan = new Date(Date.now() + 9 * 60 * 60_000);
  const midnight = Date.UTC(japan.getUTCFullYear(), japan.getUTCMonth(), japan.getUTCDate());
  return midnight + (((8 - japan.getUTCDay()) % 7) || 7) * day + 1 * 60 * 60_000;
}

/** 画面の中の場所（CSS の px）が、端末の画面のどこか（px）。 */
async function place(x, y) {
  if (!origin) {
    const view = (await phone.nodes()).find((n) => n.kind === 'android.webkit.WebView');
    must(view, '画面（WebView）の場所が分からない');
    origin = [view.x1, view.y1];
  }
  return [origin[0] + x * dpr, origin[1] + y * dpr].map(Math.round);
}

/** ブラウザーで試すときも、マウスでなく指で触る。マウスでは、指の動きが画面の送りに取られる不具合が、見えない。 */
const finger = (type, ...at) => page.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) });

async function tapAt(x, y) {
  if (web) {
    await finger('touchStart', [x, y]);
    return finger('touchEnd');
  }
  return phone.tapAt(...(await place(x, y)));
}

/** 画面の中の物を押す。 */
async function tap(q, ms) {
  const { x, y } = await page.locate(typeof q === 'string' ? { text: q } : q, ms);
  await tapAt(x, y);
}

/** 画面の中を、指でなぞる（CSS の px。[横, 縦] から [横, 縦] まで）。 */
async function swipe(from, to, ms = 600) {
  if (web) {
    await finger('touchStart', from);
    for (let i = 1; i <= 20; i++) {
      await sleep(16);
      await finger('touchMove', [from[0] + ((to[0] - from[0]) * i) / 20, from[1] + ((to[1] - from[1]) * i) / 20]);
    }
    return finger('touchEnd');
  }
  return phone.shell(`input swipe ${[...(await place(...from)), ...(await place(...to))].join(' ')} ${ms}`);
}

/**
 * つまみ（input range）を、いまの所から、横幅の to（0〜1）の所まで、指で動かす。動かす前とあとの、値と、縦の場所を返す。
 * follows：つまみが、指の動きが最後に画面に届いた所にあるか。端末が遅いと、指を離す直前の動きは届かないので、頼んだ所ではなく、届いた所と比べる。
 */
async function slide(sel, to) {
  const { x, y } = await page.locate({ sel });
  const look = () =>
    page.js((s) => {
      const e = document.querySelector(s);
      const r = e.getBoundingClientRect();
      const wide = Number(e.max) - Number(e.min);
      return { value: Number(e.value), left: r.left, width: r.width, top: Math.round(r.top), share: (Number(e.value) - Number(e.min)) / wide, step: Number(e.step) / wide };
    }, sel);
  const before = await look();
  // つまみの丸は、端では、丸の半分（13px）だけ内側にある。
  const at = (share) => before.left + 13 + (before.width - 26) * share;
  must(Math.abs(x - (before.left + before.width / 2)) < 2, 'つまみの場所が読めない');
  await page.js((s) => document.querySelector(s).addEventListener('touchmove', (e) => (window.reached = e.touches[0].clientX), { passive: true }), sel);
  await swipe([at(before.share), y], [at(to), y], 1200);
  await sleep(400);
  const after = await look();
  // 目もりに丸める分（半目もり）と、3px ほどのずれは、よい。
  const off = Math.abs(at(after.share) - (await page.js(() => window.reached)));
  return { before, after, follows: off <= (before.width - 26) * (after.step / 2) + 3 };
}

const shows = (what, q, ms) => until(`${what} が出ない`, () => page.has(typeof q === 'string' ? { text: q } : q), ms);
const text = (sel) => page.js((s) => document.querySelector(s)?.textContent.trim() ?? '', sel);
const hash = () => page.js(() => location.hash);
const back = () => (web ? page.js(() => history.back()) : phone.key('BACK'));
/** 端末に頼んである、まだ出ていない通知。 */
const booked = async () => (await page.js(() => Capacitor.nativePromise('LocalNotifications', 'getAll', { state: 'SCHEDULED' }))).notifications;
const state = () => page.js(() => JSON.parse(localStorage.getItem('kimetoku:v1') ?? 'null'));

async function fits(name) {
  const l = await page.layout();
  must(l.over <= 0, `「${name}」が横に ${l.over}px はみ出している（${l.widths.join('・')}）`);
  const wide = await page.js(() => [...document.querySelectorAll('.tile')].filter((t) => t.querySelector('.tile-label').getBoundingClientRect().width > t.clientWidth).map((t) => t.textContent));
  must(wide.length === 0, `メニューの字が、となりにはみ出している（${wide.join('・')}）`);
  return l;
}

async function open(name) {
  await tap({ sel: '.tile', text: name });
  await until(`${name} が開かない`, async () => (await text('.sheet-title')).length > 0);
  await sleep(500);
}

/** アプリを開く（前に開いてあれば、その続き）。 */
const launch = () => phone.shell(`am start -W -n ${MAIN}`, 90_000);

async function restart() {
  await phone.shell(`am force-stop ${APP}`);
  await sleep(500);
  await launch();
  await connect();
}

const inFront = (name, match, ms = 15_000) => until(`${name} が前に出ない`, async () => match.test(await phone.front()), ms, 400);

// ---------------------------------------------------------------- 確認

async function firstRun() {
  await check('はじめて開く', async (note) => {
    if (web) {
      await connect();
    } else {
      await phone.shell(`am force-stop ${APP}`);
      await phone.shell('logcat -c').catch(() => undefined);
      const opening = launch();
      await sleep(700);
      await shot('start');
      await opening;
      await connect();
      const shown = await until('「画面が出た」の記録がない', async () => /Displayed app\.netlify\.\S+(?: for user \d+)?: \+(\w+)/.exec(await phone.shell('logcat -d -s ActivityTaskManager:I ActivityManager:I'))?.[1], 20_000);
      // 画面が描けたらすぐ消す（src/main.ts）。消せなかったときは、4秒たってから消えるので、起動の時間に足される。
      const drawn = await page.js(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0);
      note(`起動から画面が出るまで：${shown}（画面の中が描けたのは、読み始めてから ${Math.round(drawn)}ms）`);
    }
    await shows('［自分の家族で始める］', '自分の家族で始める', 30_000);
    await sleep(800);
    await shot('welcome');
    const l = await fits('はじめの画面');
    note(`${l.width}×${l.height}（${l.dpr}倍）、端のバーの余白 ${l.inset.join('・')}`);
    note(l.agent.replace(/^.*?(Android[^;)]*).*?(Chrome\/\S+).*$/, '$1・$2'));
    must(l.fonts, '書体が入っていない');
  });

  await check('家族を設定する（キーボードを出して書く）', async (note) => {
    const field = '.member-card.is-editing input[type="text"], .member-card.is-editing .text-input';
    await tap('自分の家族で始める');
    await shows('① 家族', '次へ');
    const before = await page.js(() => innerHeight);
    await tap({ sel: field });
    if (!web) await until('キーボードが出ない、または画面が縮まない', async () => (await page.js(() => innerHeight)) < before - 100, 12_000);
    await sleep(700);
    await page.send('Input.insertText', { text: 'ママ' });
    await shot('keyboard');
    const at = await page.js(() => {
      const r = document.activeElement.getBoundingClientRect();
      return { value: document.activeElement.value, top: Math.round(r.top), bottom: Math.round(r.bottom), view: Math.round(visualViewport.height) };
    });
    must(at.value === 'ママ', `書いた字が入っていない（${at.value}）`);
    must(at.top >= 0 && at.bottom <= at.view, `書く所が、キーボードに隠れている（${at.top}〜${at.bottom}／${at.view}）`);
    if (!web) {
      await back();
      await until('［戻る］でキーボードが閉じない', async () => (await page.js(() => innerHeight)) > before - 50);
      must(await page.has({ text: '次へ' }), '［戻る］で、設定の画面まで閉じた');
    }
    for (let i = 0; i < 4; i++) {
      const was = await text('.ob-step-title');
      await tap('次へ');
      await until('次の段に進まない', async () => (await text('.ob-step-title')) !== was);
      if (i === 1) await shot('onboarding');
      await fits(await text('.ob-step-title'));
    }
    await tap('この内容で始める');
    await shows('トーク', { sel: '.tile', text: 'トーク' });
    await sleep(700);
    note(`献立：${(await state()).meals.length}日分`);
  });
}

async function notices() {
  await check('通知の案内から［受け取る］', async (note) => {
    await shows('通知の案内', '受け取る');
    await shot('notice-card');
    await tap('受け取る');
    if (web) return;
    const asks = Number(await phone.shell('getprop ro.build.version.sdk')) >= 33;
    if (asks) {
      const allow = (n) => /permission_allow_button$/.test(n.id);
      await until('許可の確認が出ない', async () => (await phone.nodes()).some(allow), 15_000, 500);
      await shot('notice-permission');
      await phone.tapNode('［許可］', allow);
    }
    await until('「通知で知らせます」が出ない', async () => (await page.js(() => document.body.innerText)).includes('通知で知らせます'));
    await settled('notice-on');
    const list = await until('予約が入らない', async () => ((await booked()).length > 0 ? booked() : null), 15_000);
    const times = list.map((n) => new Date(n.schedule.at)).sort((a, b) => a - b);
    note(`${times.length}件を予約。はじめは ${times[0].toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}「${list.find((n) => +new Date(n.schedule.at) === +times[0]).title}」`);
    const alarms = await phone.alarms(APP);
    must(alarms >= list.length, `端末の予約が足りない（${alarms}／${list.length}件）`);
  });
}

/** 前の版で作った記録が、上から新しい版を入れても残るか。 */
async function updated() {
  await check('前の版の上から、新しい版を入れる（記録が残る）', async (note) => {
    const version = async () => /versionName=(\S+)/.exec(await phone.shell(`dumpsys package ${APP} | grep -m1 versionName`))[1];
    const [was, before] = [await version(), await state()];
    page.close();
    await phone.adb('install', '-r', resolve(opt.apk));
    // 入れた直後は、端末ぜんたいが、新しいアプリの用意（組み立てや、ほかのアプリへの知らせ）で混む。
    const load = await phone.eased();
    await launch();
    await connect();
    await shows('トーク', { sel: '.tile', text: 'トーク' }, 20_000);
    const [is, after] = [await version(), await state()];
    note(`${was} → ${is}（開いたときの、端末の混みぐあい ${load}%）`);
    for (const key of ['household', 'meals', 'shopping', 'history', 'inventory']) must(JSON.stringify(after[key]) === JSON.stringify(before[key]), `記録が変わった（${key}）`);
    const list = await until('通知の予約が、なくなった', async () => ((await booked()).length > 0 ? booked() : null), 15_000);
    note(`家族${after.household.members.length}人・献立${after.meals.length}日分・通知の予約${list.length}件が、そのまま`);
    await settled('updated');
  });
}

/** 体に合わせる：トークの上の家族の丸から、目的・からだ・時間・アレルギーを選び、その人の画面と、盛りつけまで。 */
async function personal() {
  const me = async () => (await state()).household.members[0].body;
  await check('体に合わせる（目的・からだ・時間・アレルギーを選ぶ。つまみと時計は、指でなぞる）', async (note) => {
    await tap({ sel: '.tile', text: 'トーク' });
    await sleep(500);
    await shot('people');
    await tap({ sel: '.people-one' });
    await shows('目的', { sel: '.goal' });
    await fits('目的');
    await tap({ sel: '.goal', text: 'ダイエット' });
    await shows('はじめる前の確かめ', 'あてはまらない');
    await rest();
    await shot('body-check');
    if (!web) {
      await back();
      await until('［戻る］で、確かめが閉じない', async () => !(await page.has({ text: 'あてはまらない' })));
      must(await page.has({ sel: '.goal' }), '［戻る］で、設定の画面まで閉じた');
      await tap({ sel: '.goal', text: 'ダイエット' });
    }
    await tap('あてはまらない');
    await tap('つぎへ');
    const kg = await slide('input[aria-label="体重"]', 0.5);
    note(`体重のつまみ：${kg.before.value} → ${kg.after.value}kg`);
    must(kg.after.value > kg.before.value && kg.follows, '体重のつまみが、指に付いてこない');
    must(kg.after.top === kg.before.top, 'つまみを動かすと、画面が動く');
    await tap({ sel: '[role="group"][aria-label="体重"] .pm-btn', text: '増やす' });
    const set = await page.js(() => Number(document.querySelector('[role="group"][aria-label="体重"] .num').textContent));
    must(Math.abs(set - kg.after.value - 0.1) < 0.01, `［＋］で 0.1kg ふえない（${kg.after.value} → ${set}）`);
    await fits('からだ');
    await shot('body');
    await tap('つぎへ');
    await tap({ sel: '.hour', text: '12時間' });
    await page.locate({ sel: '.dial svg' });
    // 帯の上の、その時刻の所（昼の12時が上。1時間は15度）。
    const spot = (hour) =>
      page.js((h) => {
        const r = document.querySelector('.dial svg').getBoundingClientRect();
        const turn = ((h - 12) * Math.PI) / 12;
        return [r.left + r.width / 2 + Math.sin(turn) * r.width * (122 / 300), r.top + r.height / 2 - Math.cos(turn) * r.width * (122 / 300)];
      }, hour);
    // はじめは 7:00−19:00。緑の帯のまん中を1時間、つぎに、終わりの白い丸の外側をつかんで、もう1時間（少し先まで動かす。1時間きざみなので、ちょうどに止まる）。
    for (const [name, from, to, want] of [['帯', 13, 14.3, '8:00−20:00'], ['終わりの丸', 20.4, 21.7, '9:00−21:00']]) {
      await swipe(await spot(from), await spot(to), 1200);
      await sleep(400);
      const hours = (await text('.dial-text')).match(/\d+:\d\d/g).join('−');
      note(`時計の${name}をなぞる → ${hours}`);
      must(hours === want, `時計の${name}が、指に付いてこない（${hours}）`);
    }
    await fits('時間');
    await shot('hours');
    await tap('つぎへ');
    await shows('アレルギー', { sel: '.set-tab[aria-pressed="true"]', text: 'アレルギー' });
    await rest();
    await fits('アレルギー');
    await shot('allergy');
    await tap('決める');
    await shows('本人の画面', { sel: '.slot' });
    const body = await me();
    must(body.goal === 'slim' && body.window?.start === 9 && body.window.hours === 12 && body.weightKg === set, `選んだとおりに残っていない（${JSON.stringify(body)}）`);
    await until('知らせが消えない', async () => !(await page.js(() => document.querySelector('.toast'))), 12_000);
    await fits('本人の画面');
    await shot('person');
    note(`1日の目安と、食べる時間：${/[\d,]+ kcal/.exec(await text('.day-of'))?.[0]}・${await text('.time-pill')}`);
  });

  await check('食べた物を選ぶ・ごはんのつまみ・盛りつけ・体重の記録', async (note) => {
    await tap({ sel: '.slot', starts: '昼' });
    await tap({ sel: '.food-tile', text: 'おにぎり' });
    await sleep(400);
    await shot('food');
    await tap({ sel: '.pick-go' });
    await shows('選んだ昼', { sel: '.slot', starts: '昼、おにぎり' });
    const rice = await slide('.rice-card input[type="range"]', 0.2);
    note(`ごはんのつまみ：${rice.before.value} → ${rice.after.value}g`);
    must(rice.after.value < rice.before.value && rice.follows, 'ごはんのつまみが、指に付いてこない');
    must(rice.after.top === rice.before.top, 'つまみを動かすと、画面が動く');
    must((await me()).rice > 0, '動かしたごはんの量が、残っていない');
    await tap({ sel: '.side--left' });
    await shows('体重の画面', { sel: '.pick' });
    await sleep(500);
    await fits('体重');
    await shot('weight');
    if (web) for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    else await back();
    await until('体重の画面が閉じない', async () => !(await page.has({ sel: '.pick' })));
    must(await page.has({ sel: '.slot' }), '［戻る］で、本人の画面まで閉じた');
    await tap({ sel: '.to-plate' });
    await shows('盛りつけ', { sel: '.plate-view, .bowls' });
    await sleep(500);
    await fits('盛りつけ');
    await shot('plate');
    if (web) return;
    const list = (await booked()).filter((n) => n.title === '今日の夕食');
    must(list.length > 0 && list.every((n) => n.body.includes('ママは21時まで')), `夕食の通知に、食べる時間の終わりがない（${list[0]?.body}）`);
    note(`夕食の通知：${list[0].body.replace(/\n/g, '／')}`);
  });
}

/** 画面を1つずつ開いて、はみ出していないかを見て、写す。more：メニューにない画面も。 */
async function screens(tag, more = false) {
  await tap({ sel: '.tile', text: '今日のごはん' });
  await sleep(700);
  await fits('トーク');
  await shot(`${tag}-トーク`);
  for (const name of ['今週の献立', '買い物リスト', '家族と設定']) {
    await open(name);
    await fits(name);
    await shot(`${tag}-${name}`);
  }
  for (const [at, name] of more ? [['osusume', '今週のおすすめ'], ['fridge', 'いまある物で作る'], ['world', '世界の料理'], ['passport', '料理パスポート']] : []) {
    await page.js((h) => void (location.hash = h), at);
    await until(`${name} が開かない`, async () => (await text('.sheet-title')) === name);
    await sleep(700);
    await fits(name);
    await shot(`${tag}-${name}`);
  }
  // 体を入れたあとなら、その3つの画面も（文字を大きくしたときも、必ず見る）。
  if ((await state()).household.members[0].body) {
    for (const [at, name, sel] of [['person', '本人の画面', '.slot'], ['person-set', '体の設定', '.set-tab'], ['plate', '盛りつけ', '.bowls']]) {
      await page.js((h) => void (location.hash = h), at);
      await until(`${name} が開かない`, () => page.has({ sel }));
      await sleep(700);
      await fits(name);
      await shot(`${tag}-${name}`);
    }
  }
  await tap({ sel: '.tile', text: 'トーク' });
  await sleep(500);
}

/** 開いた料理モードで、時間をはかる手順まで進む。 */
async function toTimer(target) {
  await open('今週の献立');
  await tap({ sel: '.cook-open', nth: target.day });
  await shows('料理モード', '作りはじめる');
  if (target.tab > 0) await tap({ sel: '.cook-tab', nth: target.tab });
  await sleep(300);
  await tap('作りはじめる');
  for (let i = 0; i < target.step; i++) {
    const was = await text('.cook-text');
    await tap('次へ');
    await until('次の手順に進まない', async () => (await text('.cook-text')) !== was);
  }
  await shows('［はかる］', 'はかる');
}

/** 今の献立で、いちばん短い時間をはかる手順（day・tab は、今週の献立・料理モードでの並び順）。 */
async function shortestTimer() {
  const { today, meals } = await state();
  const days = meals.filter((m) => m.status === 'planned' && m.date >= today);
  const all = opt.timers ? JSON.parse(await readFile(opt.timers, 'utf8')) : await (await import('./check/timers.mjs')).shortTimers();
  const mine = all.flatMap((t) => days.flatMap((m, day) => (m.dishIds.includes(t.id) ? [{ ...t, day, tab: m.dishIds.indexOf(t.id) }] : [])));
  must(mine.length > 0, '時間をはかる手順がない');
  return mine[0];
}

/** いま端末に出ている、このアプリの通知（題名が同じ物）の記録。通知の種類の名前も同じ字なので、題名の所だけを比べる。 */
const notice = async (title) =>
  (await phone.shell('dumpsys notification --noredact'))
    .split('NotificationRecord(')
    .slice(1)
    .find((r) => r.split('\n', 1)[0].includes(`pkg=${APP} `) && new RegExp(`android\\.title=\\w+ \\(${title}\\)`).test(r));

/** 予約した時刻から、通知が出るまでの遅れ（秒）。出た時刻は、端末の記録から読む（見に行く間隔や、時計のずれが入らない）。 */
async function lateness(at, title, limit) {
  await sleep(Math.max(0, at - now() - 3000));
  const record = await until(`通知「${title}」が出ない`, () => notice(title), limit + 3000, 700);
  const late = (Number(/mCreationTimeMs=(\d+)/.exec(record)[1]) - at) / 1000;
  must(late > -1, `${late}秒も早く出た`);
  return Math.round(late * 10) / 10;
}

async function timers() {
  const target = await shortestTimer().catch((e) => ({ error: e }));
  let ends = 0;
  await check('料理のタイマーを動かす', async (note) => {
    if (target.error) throw target.error;
    await toTimer(target);
    await tap('はかる');
    await shows('［止める］', '止める');
    await sleep(700);
    await shot('timer');
    note(`${target.minutes}分。下の文：${await text('.cook-timer-wrap .hint')}`);
    if (web) return;
    const [timer] = (await booked()).filter((n) => n.title === '時間です');
    must(timer, 'タイマーの通知が、予約に入っていない');
    ends = +new Date(timer.schedule.at);
    const left = (ends - now()) / 60_000;
    must(Math.abs(left - target.minutes) < 0.5, `予約の時刻が違う（あと ${left.toFixed(1)}分）`);
  });
  if (web) return;

  // 時刻どおりに出す許し（アラームとリマインダー）は、Android 14 からは、はじめは出ていない。それでも遅れないか（TimerAlarm.java）。
  const allowed = () => page.js(() => Capacitor.nativePromise('LocalNotifications', 'checkExactNotificationSetting').then((r) => r.exact_alarm === 'granted'));
  const said = async () => ((await allowed()) ? '時刻どおりに出す許しがある' : '時刻どおりに出す許しは、ない');

  /** 出ている通知を押して、アプリの、その手順に戻る。 */
  async function press(name) {
    await phone.shell('cmd statusbar expand-notifications');
    await settled(`${name}-notice`);
    await phone.tapNode('通知「時間です」', (n) => n.text === '時間です');
    await inFront('アプリ', /kimetoku/);
    await connect();
    await until('押しても、その手順に戻らない', async () => (await text('.cook-clock')) === '時間です', 20_000);
    await sleep(700);
    await settled(`${name}-opened`);
    await until('アプリに戻ったのに、通知が残っている', async () => !(await notice('時間です')), 8000);
  }

  await check('ほかのアプリを開いていても、時間になったら通知が出る（はじめのまま）', async (note) => {
    must(ends > 0, 'タイマーが動いていない');
    note(await said());
    await phone.key('HOME');
    const late = await lateness(ends, '時間です', 240_000);
    note(`${late}秒おくれ`);
    await press('timer');
    must(late < 10, `${late}秒も遅れた`);
  });

  /** ［＋1分］を何回か押して、その時刻に通知が出るかを見る。closed：待っているあいだに、アプリを終わらせて、通知から開く。 */
  async function again(note, times, closed = false) {
    for (let i = 0; i < times; i++) {
      await tap('＋1分');
      await sleep(400);
    }
    const timer = await until('のばしたタイマーの通知が、予約に入らない', async () => (await booked()).find((n) => n.title === '時間です' && +new Date(n.schedule.at) - now() > (times - 0.5) * 60_000));
    note(await said());
    await phone.key('HOME');
    // 裏に回ったアプリは、端末が、いつ終わらせてもよいことになっている（使えるメモリーが足りないときなど）。
    if (closed) {
      const stayed = await phone.close(APP);
      if (stayed) note(`頼むだけでは終わらないので、端末がメモリーを空けるときと同じ合図で終わらせた（${stayed}）`);
    }
    const late = await lateness(+new Date(timer.schedule.at), '時間です', 150_000);
    note(`${times}分のタイマーで、${late}秒おくれ`);
    if (closed) await press('timer-closed');
    else await launch();
    await until('アプリに戻ったのに、通知が残っている', async () => !(await notice('時間です')), 8000);
    must(late < 10, `${late}秒も遅れた`);
  }

  await check('タイマーをのばすと、のばした時刻に通知が出る', (note) => again(note, 2));

  await check('タイマーの通知が遅れるときの設定（アラームとリマインダー）を開いて、許す', async (note) => {
    if (await allowed()) return note('この端末では、はじめから許されている');
    await tap({ sel: '.cook .back-btn' });
    await open('家族と設定');
    await tap({ sel: '.toc-btn', text: '通知' });
    await settled('exact-off');
    await tap({ sel: '.notice-late button' });
    await inFront('スマホの設定', /settings/i);
    await settled('exact-setting');
    await phone.tapNode('許可のスイッチ', (n) => n.check || /switch_widget$|SwitchCompat|android\.widget\.Switch/.test(`${n.id} ${n.kind}`));
    await until('許せない', allowed);
    await back();
    await inFront('アプリ', /kimetoku/);
    await until('許したのに、まだ案内が出ている', async () => !(await page.has({ sel: '.notice-late button' })));
    await settled('exact-on');
  });

  await check('許したあとも、時間どおりに通知が出る（アプリが終わらされていても出て、押すとその手順に戻る）', async (note) => {
    // 料理モードは、閉じた所（時間をはかる手順）から開く。はじめから許されている端末では、まだ開いている。
    if (await page.has({ sel: '.cook .back-btn' })) await tap({ sel: '.cook .back-btn' });
    await open('今週の献立');
    await tap({ sel: '.cook-open', nth: target.day });
    await again(note, 1, true);
    await tap('止める');
  });
}

async function backButton() {
  await check('［戻る］：開いた物を1つずつ閉じ、最後はアプリを下げる', async (note) => {
    await restart();
    if (await page.has({ sel: '.cook .back-btn' })) await tap({ sel: '.cook .back-btn' });
    const { started } = await page.layout();
    await open('今週の献立');
    await tap({ sel: '.cook-open' });
    await shows('料理モード', { sel: '.cook .back-btn' });
    await back();
    await until('料理モードが閉じない', async () => !(await page.has({ sel: '.cook .back-btn' })));
    must((await hash()) === '#week', `今週の献立に戻らない（${await hash()}）`);
    await back();
    await until('トークに戻らない', async () => ['', '#talk'].includes(await hash()));
    must(/kimetoku/.test(await phone.front()), 'トークに戻る前に、アプリが下がった');
    await sleep(500);
    await back();
    await inFront('ホーム画面', /launcher/i);
    must(await phone.pid(APP), 'アプリが終わってしまった');
    await launch();
    await connect();
    must((await page.layout()).started === started, 'アプリが、はじめから開き直した');
    note('下げて、もう一度開くと、続きから');
  });
}

async function dark() {
  await check('暗い画面に切り替える（開いたまま）', async () => {
    const { started } = await page.layout();
    try {
      await phone.shell('cmd uimode night yes');
      await until('暗い画面にならない', async () => (await page.layout()).dark, 15_000);
      await sleep(1000);
      must((await page.layout()).started === started, 'アプリが、はじめから開き直した');
      await screens('dark', true);
    } finally {
      await phone.shell('cmd uimode night no');
      await sleep(1500);
    }
  });
}

async function bigText() {
  await check('スマホの文字を大きくする（1.3倍）', async () => {
    try {
      await phone.shell('settings put system font_scale 1.3');
      await sleep(3000);
      await connect();
      await shows('トーク', { sel: '.tile', text: 'トーク' }, 20_000);
      await sleep(800);
      await screens('big');
    } finally {
      await phone.shell('settings put system font_scale 1.0');
      await sleep(3000);
      await connect();
    }
  });
}

async function pressing() {
  await check('指で押しているあいだだけ、押した所が薄くなる（押したあとに、色が残らない）', async (note) => {
    await open('家族と設定');
    const look = () =>
      page.js(() => {
        const c = getComputedStyle([...document.querySelectorAll('.toc-btn')].find((e) => e.textContent.trim() === '通知'));
        return `薄さ ${c.opacity}・枠 ${c.borderColor}・地 ${c.backgroundColor}`;
      });
    const { x, y } = await page.locate({ sel: '.toc-btn', text: '通知' });
    const at = (await place(x, y)).join(' ');
    const before = await look();
    let over = false;
    const press = phone.shell(`input swipe ${at} ${at} 1200`).finally(() => (over = true));
    let held = before;
    while (!over && held === before) held = await look();
    await press;
    await sleep(600);
    const after = await look();
    note(`ふだん：${before}／押しているあいだ：${held}／押したあと：${after}`);
    note(`画面の種類：${await page.js(() => ['(pointer: coarse)', '(pointer: fine)', '(hover: hover)', '(hover: none)'].filter((q) => matchMedia(q).matches).join('・'))}`);
    must(held !== before, '押しても、見た目が変わらない');
    must(after === before, '押したあとに、色が残っている');
  });
}

async function turned() {
  await check('横に倒す', async (note) => {
    const before = await page.layout();
    try {
      await phone.shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
      await sleep(3000);
      const l = await fits('横向き');
      const tablet = Math.min(l.width, l.height) >= 600;
      note(`${before.width}×${before.height} → ${l.width}×${l.height}`);
      // 大きさが変わってから、描き直すまで少しかかる（エミュレーターの大きい画面では、数秒のことがある）。
      await page.js(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
      await phone.still();
      await shot('turned');
      // もともと横長のタブレットは、倒すと縦になる。
      const turned = l.width > l.height !== before.width > before.height;
      must(turned === tablet, tablet ? 'タブレットなのに、画面が回らない' : 'スマホなのに、画面が回った');
    } finally {
      await phone.shell('settings put system user_rotation 0');
      await sleep(2000);
      origin = null;
    }
  });
}

async function network() {
  await check('AI の口につながる（アプリの設定の文が、サーバーの答えと合う）', async (note) => {
    const { llm } = await (await fetch(SERVER, { signal: AbortSignal.timeout(20_000) })).json();
    await restart();
    await open('家族と設定');
    const said = await until('AI の状態が出ない', () => text('[data-testid="ai-status"]'));
    const off = await page.js(() => document.querySelector('[data-testid="ai-status"]').classList.contains('is-off'));
    note(`サーバー：AIを${llm ? '使える' : '使えない（鍵がまだ）'}／アプリ：${said.slice(0, 40)}`);
    // アプリから口を読めたか（読めなければ、鍵がなくても同じ文になるので、じかに確かめる）。
    const reply = await page.js((url) => Capacitor.nativePromise('CapacitorHttp', 'request', { url, method: 'GET', headers: { Accept: 'application/json' }, responseType: 'json' }), SERVER);
    must(reply.status === 200 && reply.data?.llm === llm, `アプリから読んだ答えが違う（${JSON.stringify(reply).slice(0, 200)}）`);
    must(off === !llm, 'アプリの文が、サーバーの答えと合わない');
  });

  await check('インターネットなしで開いて、書き込む', async (note) => {
    try {
      await phone.offline(true);
      await sleep(2000);
      await restart();
      await shows('トーク', { sel: '.tile', text: 'トーク' }, 20_000);
      const before = (await state()).chat.length;
      await tap({ sel: '.composer textarea, .composer input' });
      await sleep(1200);
      await page.send('Input.insertText', { text: '今日は外食' });
      await shot('offline-typing');
      await tap({ sel: '.send-btn' });
      await until('返事が来ない', async () => (await state()).chat.length >= before + 2, 15_000);
      const last = (await state()).chat.at(-1);
      note(`返事：${last.text.slice(0, 60)}`);
      await settled('offline');
      const missing = await page.js(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
      must(missing === 0, `絵が ${missing} 枚出ていない`);
    } finally {
      await phone.offline(false);
      await sleep(3000);
    }
  });
}

/** 画面の下が、キーボードに隠れている高さ（CSS の px）。キーボードが出ていなければ null。 */
async function covered() {
  await phone.still();
  const top = await phone.keyboardTop();
  if (top === null) return null;
  const view = (await phone.nodes()).find((n) => n.kind === 'android.webkit.WebView');
  const height = await page.js(() => Math.min(innerHeight, visualViewport.height));
  return Math.round((view.y1 + height * dpr - top) / dpr);
}

async function keyboard() {
  await check('キーボードを出しても、画面の下と、下のほうの記入欄が隠れない', async (note) => {
    await restart();
    const field = { sel: '.composer textarea, .composer input' };
    await tap(field);
    const kinds = [['ふつう', ''], ['数字', 'decimal'], ['メール', 'email'], ['ふつう', '']];
    const seen = [];
    for (const [name, mode] of kinds) {
      // 出したまま、キーボードの種類を替える（種類によって、高さが違う）。
      await page.js((m) => {
        const e = document.querySelector('.composer textarea, .composer input');
        e.inputMode = m;
        e.blur();
        e.focus();
      }, mode);
      await sleep(1200);
      const hidden = await covered();
      seen.push({ name, hidden, top: await phone.keyboardTop() });
    }
    note(seen.map((s) => `${s.name}：上の端 ${s.top}、隠れた高さ ${s.hidden}`).join('／'));
    await shot('keyboard-kinds');
    must(seen.some((s) => s.hidden !== null), 'キーボードの場所が読めない');
    must(seen.every((s) => s.hidden === null || Math.abs(s.hidden) <= 4), '画面の下が、キーボードに隠れている（または、すき間がある）');
    await back();

    // 画面の下の端にある欄（食費の「ほかの金額」）を、そのまま指で押す。キーボードが出たら、その上まで動いて、全部見えるか。
    await open('家族と設定');
    const price = () =>
      page.js(() => {
        const e = document.querySelector('.budget-other input');
        const r = e.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const seen = [r.top + 2, r.bottom - 2].every((y) => document.elementFromPoint(x, y) === e);
        return { x, y: (r.top + r.bottom) / 2, top: Math.round(r.top), bottom: Math.round(r.bottom), view: innerHeight, ok: seen && document.activeElement === e };
      });
    await page.js(() => document.querySelector('.budget-other input').scrollIntoView({ block: 'end', behavior: 'instant' }));
    await phone.still();
    const from = await price();
    await tapAt(from.x, from.y);
    await until('下のほうの記入欄を押しても、キーボードが出ない', async () => (await price()).view < from.view - 100, 12_000);
    await sleep(1000);
    const to = await price();
    await shot('keyboard-low');
    note(`下のほうの記入欄：${from.top}〜${from.bottom}（画面は ${from.view} まで）→ キーボードが出たあと ${to.top}〜${to.bottom}（${to.view} まで）`);
    must(from.bottom > to.view, '確かめる欄が、はじめからキーボードより上にある');
    must(to.ok, '下のほうの記入欄が、キーボードに隠れている');
    await back();
  });
}

async function sharing() {
  await check('買い物リストを送る（スマホの共有の画面）', async () => {
    await restart();
    await open('買い物リスト');
    await tap('LINE などで送る');
    await inFront('共有の画面', /intentresolver|ChooserActivity|ResolverActivity/i);
    await sleep(700);
    await settled('share');
    await phone.key('BACK');
    await inFront('アプリ', /kimetoku/);
    await sleep(800);
    const said = await page.js(() => document.body.innerText);
    must(!/送れません|共有できません/.test(said), '閉じただけなのに、失敗と出ている');
    await tap('テキストでコピー');
    await sleep(700);
    await shot('copied');
  });
}

async function denied() {
  await check('通知を断ったとき：設定の画面から、スマホの設定を開ける', async (note) => {
    await phone.shell(`pm revoke ${APP} android.permission.POST_NOTIFICATIONS`);
    await sleep(1000);
    await restart();
    await open('家族と設定');
    await tap({ sel: '.toc-btn', text: '通知' });
    await sleep(700);
    const box = { sel: '#push-dinner' };
    note(`設定の文：${(await page.js((s) => document.querySelector(s)?.closest('section')?.innerText ?? '', box.sel)).replace(/\s+/g, ' ').slice(0, 120)}`);
    const stopped = () => page.js(() => document.body.innerText.includes('通知が止まっています'));
    for (let i = 0; i < 3 && !(await stopped()); i++) {
      await tap(box);
      await sleep(1500);
      const no = (await phone.nodes()).find((n) => /permission_deny/.test(n.id));
      if (no) {
        await shot('ask-again');
        await phone.tapAt((no.x1 + no.x2) / 2, (no.y1 + no.y2) / 2);
        await sleep(1200);
      }
    }
    await shot('denied');
    await tap('スマホの設定を開く');
    await inFront('スマホの設定', /settings/i);
    await settled('denied-settings');
    await phone.shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
    await back();
    await inFront('アプリ', /kimetoku/);
    await until('許したのに、断ったときの案内が残っている', async () => !(await stopped()), 10_000);
    await settled('granted-again');
  });
}

async function keeps() {
  await check('画面の保存が消えても、端末の控えから戻る', async (note) => {
    const before = await state();
    const saved = await phone.shell(`grep -c "kimetoku:v1" /data/data/${APP}/shared_prefs/CapacitorStorage.xml`);
    must(Number(saved) > 0, '端末の控えがない');
    await phone.shell(`am force-stop ${APP}`);
    await phone.shell(`rm -rf /data/data/${APP}/app_webview`);
    await launch();
    await connect();
    await shows('トーク', { sel: '.tile', text: 'トーク' }, 20_000);
    const after = await state();
    must(JSON.stringify(after.household) === JSON.stringify(before.household), '家族の設定が違う');
    must(after.meals.length === before.meals.length, '献立が違う');
    note(`家族${after.household.members.length}人・献立${after.meals.length}日分が戻った`);
    await settled('restored');
  });

  await check('夕方の通知（端末の時計を進めて確かめる）', async (note) => {
    const list = await until('予約が入らない', async () => ((await booked()).length > 0 ? booked() : null), 15_000);
    const next = list.map((n) => ({ ...n, at: +new Date(n.schedule.at) })).sort((a, b) => a.at - b.at).find((n) => n.at > now() + 60_000);
    await phone.key('HOME');
    await setClock(next.at - 20_000);
    const late = await lateness(next.at, next.title, 240_000);
    note(`${new Date(next.at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })} の分が、${late}秒おくれて出た`);
    await phone.shell('cmd statusbar expand-notifications');
    await settled('dinner-notice');
    await phone.tapNode(`通知「${next.title}」`, (n) => n.text === next.title);
    await inFront('アプリ', /kimetoku/);
    await sleep(1500);
    await settled('dinner-opened');
    note(`開いた所：${await hash()}`);
  });

  await check('端末を再起動しても、予約が残っている', async (note) => {
    const before = (await booked()).length;
    must(before > 0, '予約がない');
    page.close();
    await phone.adb('reboot');
    await sleep(5000);
    await phone.booted();
    // 端末が立ち上がりきってから、1つずつ戻る。
    let alarms = 0;
    await until('予約が戻りきらない', async () => (alarms = await phone.alarms(APP)) >= before, 120_000, 3000).catch(() => undefined);
    note(`${before}件 → ${alarms}件`);
    must(alarms >= before, '予約が減っている');
  });
}

async function healthy() {
  await check('落ちていない・画面の中で失敗していない', async (note) => {
    const crash = await phone.shell(`logcat -d -b crash | grep -A12 "${APP}" | head -40`).catch(() => '');
    must(!crash, `落ちている：${crash.slice(0, 600)}`);
    const anr = await phone.shell(`logcat -d -s ActivityManager:E | grep "ANR in ${APP}" | head -3`).catch(() => '');
    must(!anr, `固まっている：${anr}`);
    const [ours, home] = [await phone.longest(APP), await phone.longest('com.google.android.apps.nexuslauncher')];
    note(`いちばん長く止まった所：アプリ ${ours.toFixed(1)}秒、ホーム画面 ${home.toFixed(1)}秒（${await phone.patience()}秒までは待つ）`);
    const ended = (await phone.kills(APP)).map((k) => k.why);
    if (ended.length > 0) note(`端末に終わらされた記録：${ended.join('／')}`);
    if (page.errors.length > 0) note(`画面の記録：${[...new Set(page.errors)].slice(0, 8).join('／').slice(0, 900)}`);
    must(!page.errors.some((e) => /^\w*Error\b/.test(e)), '画面の中で失敗している');
  });
}

async function unsupported() {
  await check('画面を出す部品が古い端末：案内のページを出す', async (note) => {
    await launch();
    await connect('h1');
    const said = await until('案内が出ない', () => page.js(() => document.body.innerText));
    note(said.replace(/\s+/g, ' ').slice(0, 160));
    note(await page.js(() => navigator.userAgent.replace(/^.*?(Android[^;)]*).*?(Chrome\/\S+).*$/, '$1・$2')));
    // 起動の絵が消えて、案内が見えているか（画面の上のほうに、見出しの黒い字がある）。
    const from = Date.now();
    try {
      await until('起動の絵が消えない', async () => {
        const at = await phone.colors();
        return Array.from({ length: 4000 }, (_, i) => at(0.05 + 0.9 * ((i % 200) / 200), 0.06 + 0.14 * (Math.floor(i / 200) / 20))).some(([r, g, b]) => r + g + b < 200);
      }, 12_000, 300);
    } catch (e) {
      // あとで調べられるように、端末から見た画面の様子を残す。
      for (const what of ['window windows', 'activity top', `gfxinfo ${APP}`]) await writeFile(join(OUT, `stuck-${what.split(' ')[0]}.txt`), await phone.shell(`dumpsys ${what}`).catch((err) => err.message));
      throw e;
    }
    note(`見出しが見えるまで、つないでから ${Date.now() - from}ms`);
    await sleep(600);
    await shot('unsupported');
    // Android 9 までは、Chrome が画面を出す部品も兼ねている。
    const [name, app] = Number(await phone.shell('getprop ro.build.version.sdk')) < 29 ? ['「Chrome」', 'com.android.chrome'] : ['システムの WebView', 'com.google.android.webview'];
    must(said.includes(name), `案内の文に ${name} がない`);
    must((await page.js(() => document.querySelector('a').href)).endsWith(`=${app}`), `ボタンの行き先が ${app} でない`);
  });
}

// ---------------------------------------------------------------- 流れ

if (web) {
  await firstRun();
  await notices();
  await personal();
  await check('それぞれの画面', () => screens('light', true));
  await timers();
} else {
  await phone.booted();
  await phone.root();
  // 忙しい端末では、ホーム画面などの「応答していません」の窓が、アプリの上に重なる。出さない設定にする。
  await phone.shell('settings put global hide_error_dialogs 1');
  await phone.patient(4);
  if ((await phone.shell('getprop persist.sys.locale')) !== 'ja-JP') {
    // 確認の画面や通知も、日本語で出るように。設定が書き込まれてから、起動し直す。
    await phone.shell('setprop persist.sys.locale ja-JP; sleep 3; sync');
    await phone.adb('reboot');
    await sleep(5000);
    await phone.booted();
    await phone.root();
  }
  if (opt.only !== 'unsupported') await phone.morePatient(4);
  await phone.shell('settings put global auto_time 0; settings put global auto_time_zone 0; settings put system accelerometer_rotation 0; settings put system screen_off_timeout 1800000; svc power stayon true; input keyevent 82');
  // 案内のページだけを見るときは、起動の絵が消えるまでの長さを測るので、端末が落ち着くのを待つ。
  if (opt.only === 'unsupported') await sleep(20_000);
  else await setClock(nextMonday());
  console.log(`端末：${await phone.shell('getprop ro.product.model; getprop ro.build.version.release; getprop persist.sys.locale; date')}`.replace(/\n/g, '・'));
  await phone.adb('install', '-r', resolve((opt.only !== 'unsupported' && opt.before) || opt.apk));
  if (opt.only !== 'unsupported') console.log(`端末の混みぐあい：${await phone.calm()}%・「応答していません」と見なすまで：${await phone.patience()}秒`);
  if (opt.only === 'unsupported') {
    await unsupported();
  } else {
    await firstRun();
    await notices();
    if (opt.before) await updated();
    await personal();
    await check('それぞれの画面', () => screens('light', true));
    await pressing();
    await turned();
    if (opt.only !== 'tablet') {
      await timers();
      await backButton();
      // 端末ぜんたいを暗くする設定は、Android 10 から。
      if (Number(await phone.shell('getprop ro.build.version.sdk')) >= 29) await dark();
      await bigText();
      await network();
      await keyboard();
      await sharing();
      if (Number(await phone.shell('getprop ro.build.version.sdk')) >= 33) await denied();
      await healthy();
      await keeps();
    } else {
      await dark();
      await healthy();
    }
  }
}
page.close();

const failed = report.filter((r) => !r.ok);
const lines = [`### ${opt.name}：${report.length}個のうち ${report.length - failed.length}個 できた`, '', ...report.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.title}${r.why ? ` — ${r.why}` : ''}${r.notes.map((n) => `\n  - ${n}`).join('')}`), ''];
await writeFile(join(OUT, 'report.md'), lines.join('\n'));
await writeFile(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
process.exit(failed.length > 0 ? 1 : 0);
