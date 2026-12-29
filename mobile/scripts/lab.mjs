// 一時的な実験：Android 14 のエミュレーターが、「からだ」の画面のどの部品で落ちるか。終わったら消す。
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { resolve } from 'node:path';
import * as phone from './check/adb.mjs';
import { Page, sleep, until } from './check/page.mjs';

const { GPU, DEBUG } = process.env;
const APP = 'app.netlify.kimetoku.trial';
const page = new Page(9333, (url) => url.startsWith('https://localhost'));
mkdirSync('shots', { recursive: true });
let emu;
let boots = 0;
let gone = '';

async function boot() {
  const log = openSync(`shots/emulator-${++boots}.log`, 'w');
  gone = '';
  emu = spawn('emulator', ['-avd', 'check', '-no-window', '-no-snapshot', '-noaudio', '-no-boot-anim', '-camera-back', 'none', '-gpu', GPU, '-timezone', 'Asia/Tokyo'], { stdio: ['ignore', log, log] });
  emu.on('exit', (code, signal) => {
    gone = `code=${code} signal=${signal}`;
    console.log(`    [端末のプログラムが終わった：${gone}]`);
  });
  await phone.booted();
  await phone.root();
  await phone.shell('settings put global hide_error_dialogs 1; settings put system screen_off_timeout 1800000; svc power stayon true; input keyevent 82');
}

const alive = async () => {
  if (gone) return false;
  try {
    return (await phone.shell('echo ok', 10_000)) === 'ok';
  } catch {
    return false;
  }
};

const click = async (text, sel = 'button, a, [role="button"], [role="radio"]') => {
  await until(
    `${text} が出ない`,
    () =>
      page.js(
        (t, s) => {
          const e = [...document.querySelectorAll(s)].find((x) => x.checkVisibility() && x.textContent.replace(/\s+/g, '') === t);
          e?.click();
          return !!e;
        },
        text.replace(/\s+/g, ''),
        sel,
      ),
    20_000,
  );
  await sleep(600);
};

const title = () => page.js(() => document.querySelector('.ob-step-title')?.textContent ?? '');

/** アプリを入れて、「目的」の画面まで進む。 */
async function toGoal() {
  await phone.adb('install', '-r', resolve('app/inspect.apk'));
  await phone.shell(`am start -W -n ${APP}/app.netlify.kimetoku.MainActivity`, 90_000);
  const id = await until('アプリが動いていない', () => phone.pid(APP), 30_000);
  await phone.adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${id}`);
  await page.connect();
  await until('画面が始まらない', () => page.js(() => !!document.querySelector('#root > *')), 30_000);
  await sleep(1500);
  if (!(await page.js(() => !!document.querySelector('.people-one')))) {
    await click('自分の家族で始める');
    await page.js(() => document.querySelector('.member-card.is-editing input[type="text"], .member-card.is-editing .text-input').focus());
    await page.send('Input.insertText', { text: 'ママ' });
    for (let i = 0; i < 4; i++) {
      const was = await title();
      await click('次へ');
      await until('次の段に進まない', async () => (await title()) !== was);
    }
    await click('この内容で始める');
  }
  await until('家族の丸がない', () => page.js(() => !!document.querySelector('.people-one')), 20_000);
  await page.js(() => document.querySelector('.people-one').click());
  await until('目的が出ない', () => page.js(() => !!document.querySelector('.goal')), 10_000);
  await sleep(1500);
}

const style = (css) =>
  page.js((text) => {
    let s = document.querySelector('#lab');
    if (!s) {
      s = document.createElement('style');
      s.id = 'lab';
      document.head.append(s);
    }
    s.textContent = text;
  }, css);

const HIDE = '.sheet-body .seg, .sheet-body .amount, .sheet-body .acts, .sheet-body .care { visibility: hidden !important; }';
const STEPS = [
  ['何も出さない', ''],
  ['女性・男性', '.seg'],
  ['数字と［−］［＋］', '.amount .pm'],
  ['年齢・身長のつまみの線（2段の色）', '[data-lab="0"] .slider::before, [data-lab="1"] .slider::before'],
  ['年齢・身長のつまみの丸', '[data-lab="0"] .slider input, [data-lab="1"] .slider input'],
  ['体重のつまみの線（4段の色）', '[data-lab="2"] .slider::before'],
  ['体重のつまみの丸', '[data-lab="2"] .slider input'],
  ['座る人の絵', '.act:nth-child(1)'],
  ['歩く人の絵', '.act:nth-child(2)'],
  ['動く人の絵', '.act:nth-child(3)'],
  ['妊娠・授乳', '.care'],
];

async function toBody(css) {
  await style(css);
  await click('からだ', '.set-tab');
  await page.js(() => document.querySelectorAll('.amount').forEach((e, i) => { e.dataset.lab = String(i); }));
}

/** 単独で描いてみる形（まっさらな紙の上に1つだけ）。 */
const LINE = 'height:44px;margin:12px 0;';
const FORMS = [
  ['段の色：2色、境目が1つ（px）', `<div style="${LINE}background:linear-gradient(to right,#b8501a 120px,#e0d6c4 120px)"></div>`],
  ['段の色：4つ、境目が2つ（px）', `<div style="${LINE}background:linear-gradient(to right,#e0d6c4 100px,#4c6b2f 100px,#4c6b2f 180px,#e0d6c4 180px)"></div>`],
  ['段の色：4つ、角丸', `<div style="${LINE}border-radius:4px;background:linear-gradient(to right,#e0d6c4 100px,#4c6b2f 100px,#4c6b2f 180px,#e0d6c4 180px)"></div>`],
  ['なめらかな色：4つ', `<div style="${LINE}background:linear-gradient(to right,#e0d6c4 60px,#4c6b2f 100px,#4c6b2f 180px,#e0d6c4 220px)"></div>`],
  ['丸：線と影（内に縮む影）', `<div style="width:28px;height:28px;margin:12px;box-sizing:border-box;border:2px solid #b8501a;border-radius:50%;background:#fff;box-shadow:0 2px 6px -1px rgba(40,20,0,.3)"></div>`],
  ['素のつまみ', '<input type="range" style="width:100%">'],
  ['線の絵', '<svg viewBox="0 0 56 56" width="50" height="50"><path d="M20 12.5a4.5 4.5 0 1 0 .01 0M20 22v13h12v13M12 20v22h9M12 42v7" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
];

const dead = new Set();
async function step(name, act) {
  let why = '';
  try {
    await act();
  } catch (e) {
    why = e.message;
  }
  await sleep(2500);
  const ok = await alive();
  console.log(`${ok ? '○' : '×'} ${name}${why ? `（${why}）` : ''}`);
  if (ok) await phone.screenshot(`shots/${String(Date.now()).slice(-7)}.png`).catch(() => undefined);
  return ok;
}

console.log(`GPU=${GPU}${DEBUG ? '（gdb）' : ''}`);
await boot();
await toGoal();

if (DEBUG) {
  const id = execFileSync('pgrep', ['-f', 'qemu-system'], { encoding: 'utf8' }).trim().split('\n').at(-1);
  console.log(`qemu ${id}、つないだプログラム ${emu.pid}`);
  const g = spawn('sudo', ['gdb', '-p', id, '-batch', '-ex', 'set pagination off', '-ex', 'handle SIGUSR1 SIGUSR2 SIGPIPE SIGALRM SIGCHLD SIGIO SIG34 SIG35 SIG36 SIG37 nostop noprint pass', '-ex', 'continue', '-ex', 'info registers', '-ex', 'x/8i $pc', '-ex', 'bt 40', '-ex', 'info sharedlibrary'], { stdio: ['ignore', openSync('shots/gdb.txt', 'w'), openSync('shots/gdb-err.txt', 'w')] });
  await sleep(30_000);
  await step('全部（gdb）', () => toBody(''));
  await new Promise((done) => { g.on('exit', done); setTimeout(done, 90_000); });
  process.exit(0);
}

if (GPU !== 'swiftshader_indirect') {
  // ほかの描き方：全部をいっぺんに。
  if (await step('全部', () => toBody(''))) {
    await step('体重をまん中へ送る', () => page.js(() => document.querySelector('[data-lab="2"] input').scrollIntoView({ block: 'center' })));
    await step('時間の時計', async () => { await click('時間', '.set-tab'); await click('12時間'); });
  }
} else {
  const shownCss = (upTo) => HIDE + STEPS.slice(0, upTo + 1).filter(([name, sel]) => sel && !dead.has(name)).map(([, sel]) => `${sel} { visibility: visible !important; }`).join('');
  let opened = false;
  for (let i = 0; i < STEPS.length; i++) {
    const [name] = STEPS[i];
    const ok = await step(name, async () => {
      if (!opened) await toBody(shownCss(i));
      else await style(shownCss(i));
      opened = true;
    });
    if (!ok) {
      dead.add(name);
      opened = false;
      if (boots > 4) break;
      emu.kill('SIGKILL');
      await sleep(3000);
      await boot();
      await toGoal();
    }
  }
  console.log(`落ちた物：${[...dead].join('、') || 'なし'}`);
  if (!dead.size && !(await step('全部', () => style('')))) { emu.kill('SIGKILL'); await sleep(3000); await boot(); await toGoal(); }
  for (const [name, html] of FORMS) {
    const ok = await step(`単独：${name}`, () => page.js((h) => { document.body.innerHTML = `<div style="position:fixed;inset:0;padding:80px 24px;background:#fffdf7;z-index:9999">${h}</div>`; }, html));
    if (!ok) {
      if (boots > 7) break;
      emu.kill('SIGKILL');
      await sleep(3000);
      await boot();
      await toGoal();
    }
  }
}
process.exit(0);
