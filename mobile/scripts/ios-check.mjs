#!/usr/bin/env node
// iPhone・iPad のシミュレーターで、アプリを触って確かめる（GitHub の .github/workflows/mobile-ios.yml から走る。Mac と Xcode がいる）。
//
//   node scripts/ios-check.mjs --built <build-for-testing の derivedDataPath> --out <写真と記録を置く所> --device 'iPhone 18 Pro' [--tests test1FirstRun,test2Talk]
//
// 触る順番と確かめることは、ios/App/AppUITests/AppUITests.swift。どれか失敗したら、終わりに 1 を返す。
import { execFile, spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import { homedir, loadavg } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { shortTimers } from './check/timers.mjs';

const { values: opt } = parseArgs({
  options: { built: { type: 'string' }, out: { type: 'string', default: 'check-ios' }, device: { type: 'string', default: 'iPhone 18 Pro' }, tests: { type: 'string' } },
});
const APP = 'app.netlify.kimetoku';
const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '../ios/App/App.xcodeproj');
const BUILT = join(resolve(opt.built), 'Build/Products/Debug-iphonesimulator/App.app');
const OUT = resolve(opt.out);
await mkdir(OUT, { recursive: true });

const run = promisify(execFile);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const simctl = async (...args) => (await run('xcrun', ['simctl', ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 600_000 })).stdout.trim();
const began = Date.now();
const say = (text) => console.log(`［${Math.round((Date.now() - began) / 1000)}秒］${text}`);

/** いちばん新しい iOS の、その名前の機械（ぴったりの物がなければ、その名前で始まる物）。 */
async function findDevice(name) {
  const { devices } = JSON.parse(await simctl('list', '-j', 'devices', 'available'));
  const version = (runtime) => (/iOS-(\d+)-(\d+)/.exec(runtime) ?? []).slice(1).map(Number);
  const all = Object.entries(devices)
    .filter(([runtime]) => /iOS/.test(runtime))
    .flatMap(([runtime, list]) => list.map((d) => ({ ...d, version: version(runtime) })))
    .sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1]);
  const found = all.find((d) => d.name === name) ?? all.find((d) => d.name.startsWith(name));
  if (!found) throw new Error(`${name} がない。あるのは：${[...new Set(all.map((d) => d.name))].join('、')}`);
  return found;
}

/** 端末の設定のファイルに、日本語と書いておく。 */
async function japanese(id) {
  const settings = join(homedir(), 'Library/Developer/CoreSimulator/Devices', id, 'data/Library/Preferences/.GlobalPreferences.plist');
  if (!existsSync(settings)) {
    await mkdir(dirname(settings), { recursive: true });
    await run('plutil', ['-create', 'xml1', settings]);
  }
  await run('plutil', ['-replace', 'AppleLanguages', '-json', '["ja"]', settings]);
  await run('plutil', ['-replace', 'AppleLocale', '-string', 'ja_JP', settings]);
}

/** 端末の言葉を日本語にして（確認の画面や通知も、日本語で出るように）、起動する。起動は遅いので、1回ですむように、先に設定に書いておく。 */
async function boot(id) {
  await japanese(id).catch((e) => say(`先に設定に書けない：${e.message}`));
  await simctl('bootstatus', id, '-b');
  if (/\bja\b/.test(await simctl('spawn', id, 'defaults', 'read', '-g', 'AppleLanguages').catch(() => ''))) return;
  say('言葉が日本語にならないので、設定して、起動し直す');
  await simctl('spawn', id, 'defaults', 'write', '-g', 'AppleLanguages', '-array', 'ja');
  await simctl('spawn', id, 'defaults', 'write', '-g', 'AppleLocale', '-string', 'ja_JP');
  await restart(id);
}

/** 試験の道具をつながずに開いて、アプリが言うこと（端末の機能を呼ぶたびに、Capacitor が書き出す）を、開いてからの秒数を付けて集める。 */
function open(id) {
  const start = Date.now();
  const lines = [];
  const child = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', id, APP]);
  let rest = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (part) => {
      const all = (rest + part).split(/\r?\n/);
      rest = all.pop();
      for (const line of all) lines.push(`${((Date.now() - start) / 1000).toFixed(2)} ${line.slice(0, 200)}`);
    });
  }
  const close = async () => {
    await simctl('terminate', id, APP).catch(() => undefined);
    child.kill();
  };
  return { lines, close };
}

/** 通知のことを聞いて、答えが返るまでの秒数。待っても返らなければ null。はじめて入れる形に戻してから、終わる。 */
async function answered(id, minutes) {
  await simctl('install', id, BUILT);
  const start = Date.now();
  const app = open(id);
  const done = () => app.lines.some((l) => l.includes('"display"'));
  for (let i = 1; !done() && Date.now() - start < minutes * 60_000; i++) {
    await sleep(5000);
    if (i % 12 > 0) continue;
    const { stdout } = await run('ps', ['-Aro', 'pcpu=,comm=']).catch(() => ({ stdout: '' }));
    const busy = stdout.split('\n', 3).map((l) => l.trim().replace(/ .*\//, ' '));
    say(`まだ答えない。混み具合 ${loadavg()[0].toFixed(1)}、忙しいのは ${busy.join('、')}`);
  }
  await app.close();
  await simctl('uninstall', id, APP);
  return done() ? Math.round((Date.now() - start) / 1000) : null;
}

/** 端末を起動し直す。入れたアプリと保存は残る。 */
async function restart(id) {
  await simctl('shutdown', id);
  await simctl('bootstatus', id, '-b');
}

/**
 * 起動したばかりの端末は、見えない所の支度で Mac を使い切り、通知も画面も何十秒もおくれることがある。
 * それを測っても、アプリのことは分からない。Mac の手が半分空くまで待つ（長くて10分）。
 */
async function calm() {
  const start = Date.now();
  for (;;) {
    const { stdout } = await run('top', ['-l', '2', '-n', '0', '-s', '10']).catch(() => ({ stdout: '' }));
    // 1回めの数は、起動してからの平均。2回めが、いまの数。
    const free = [...stdout.matchAll(/([\d.]+)% idle/g)].at(-1)?.[1];
    const waited = Math.round((Date.now() - start) / 1000);
    if (free === undefined) return 'Mac の混み具合は分からない';
    if (Number(free) >= 50 || waited > 600) return `Mac が落ち着くまで ${waited}秒（空き ${Math.round(Number(free))}％）`;
    await sleep(10_000);
  }
}

/**
 * 起動したばかりの端末は、通知を受け持つ所の支度に、10分より長くかかることがある（そのあいだ、アプリの問い合わせに答えず、ほかの動きも遅い）。
 * 答えるようになってから、試験を始める。答えなければ、1回だけ起動し直す。
 */
async function ready(id) {
  const seconds = await answered(id, 15);
  if (seconds !== null) return `通知の問い合わせに答えるまで ${seconds}秒`;
  say('答えないので、起動し直す');
  await restart(id);
  const again = await answered(id, 10);
  return again === null ? '起動し直しても、通知の問い合わせに答えない' : `起動し直して、通知の問い合わせに答えるまで ${again}秒`;
}

/** xcodebuild を走らせて、言ったことを全部返す。記録のファイルにも書く。 */
async function xcodebuild(args, file, flags) {
  const log = createWriteStream(file, { flags });
  const child = spawn('xcodebuild', args, { env: { ...process.env, TEST_RUNNER_TIMERS: JSON.stringify(await shortTimers()) } });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (part) => {
      log.write(part);
      text += part;
    });
  }
  const code = await new Promise((done) => child.on('close', done));
  log.end();
  return { text, code };
}

/**
 * 試験を走らせる。結果の行だけを出し、全部の記録はファイルに残す。
 * はじめて起動した端末では、試験の道具が、アプリを開く前に止まることがある（"The test runner hung before establishing connection."）。
 * そのまま走らせ直して、また止まったことがあるので、1つも始まらなかったら、端末を起動し直してから、やり直す（2回まで）。
 */
async function test(id, name, tests) {
  const bundle = join(OUT, `${name}.xcresult`);
  const args = ['test-without-building', '-project', PROJECT, '-scheme', 'App', '-destination', `id=${id}`, '-derivedDataPath', resolve(opt.built), '-resultBundlePath', bundle, '-testLanguage', 'ja', '-testRegion', 'JP', ...tests.map((t) => `-only-testing:AppUITests/AppUITests/${t}`)];
  let text = '';
  let code = 0;
  for (let i = 0; i < 3 && !text.includes("Test Case '-["); i++) {
    if (i > 0) {
      say(`${name}：試験が1つも始まらないまま終わったので、端末を起動し直して、もう1回走らせる（混み具合 ${loadavg()[0].toFixed(1)}）`);
      await restart(id).catch((e) => say(`起動し直せない：${e.message.slice(0, 300)}`));
      say(await calm());
    }
    await rm(bundle, { recursive: true, force: true });
    ({ text, code } = await xcodebuild(args, join(OUT, `${name}.log`), i > 0 ? 'a' : 'w'));
  }
  const notes = await pictures(bundle, name).catch((e) => {
    say(`写真を取り出せない：${e.message}`);
    return {};
  });
  await said(bundle, name).catch((e) => say(`アプリの記録を取り出せない：${e.message}`));
  const results = [...text.matchAll(/Test Case '-\[AppUITests\.AppUITests (\w+)\]' (passed|failed) \(([\d.]+) seconds\)/g)].map(([, t, how, seconds]) => ({
    test: t,
    ok: how === 'passed',
    seconds: Math.round(Number(seconds)),
    why: [...text.matchAll(new RegExp(`error: -\\[AppUITests\\.AppUITests ${t}\\] : (.+)`, 'g'))].map((m) => m[1]),
    notes: notes[t] ?? [],
  }));
  if (code !== 0 && results.every((r) => r.ok)) results.push({ test: name, ok: false, seconds: 0, why: [text.split('\n').filter((l) => /error:|encountered an error|\*\* TEST/.test(l)).slice(-6).join('／') || `xcodebuild ${code}`], notes: [] });
  say(`${name}：${results.map((r) => `${r.ok ? '✓' : '✗'} ${r.test} ${r.seconds}秒`).join('、')}`);
  return results;
}

/** 結果のファイルから、写真・動画（失敗したときだけある）・画面の部品の一覧を取り出して、撮った順の名前にする。測った数字は、試験ごとに返す。 */
async function pictures(bundle, name) {
  const dir = join(OUT, name);
  await run('xcrun', ['xcresulttool', 'export', 'attachments', '--path', bundle, '--output-path', dir], { maxBuffer: 64 * 1024 * 1024 });
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  const all = manifest.flatMap(({ testIdentifier, attachments }) => attachments.map((a) => ({ ...a, test: /(\w+)\(\)$/.exec(testIdentifier ?? '')?.[1] ?? '' })));
  all.sort((a, b) => a.timestamp - b.timestamp);
  const notes = {};
  let n = 0;
  for (const a of all) {
    const file = join(dir, a.exportedFileName);
    const given = (a.suggestedHumanReadableName ?? a.exportedFileName).replace(/_\d+_[0-9A-F-]{36}(?=\.\w+$|$)/i, '').replace(/[/\\:]/g, '-');
    if (/^note(\.txt)?$/.test(given)) (notes[a.test] ??= []).push((await readFile(file, 'utf8')).trim());
    else if (/^\.(png|jpe?g|mp4)$/i.test(extname(given))) await rename(file, join(dir, `${String(++n).padStart(3, '0')}-${given}`));
    else if (/UI hierarchy/i.test(given)) await rename(file, join(dir, `${String(++n).padStart(3, '0')}-${a.test}-${given}.txt`));
    if (existsSync(file)) await rm(file);
  }
  return notes;
}

/** アプリが言ったこと（Capacitor の記録と、画面の中の失敗）を取り出す。 */
async function said(bundle, name) {
  const dir = join(OUT, `${name}-diagnostics`);
  await run('xcrun', ['xcresulttool', 'export', 'diagnostics', '--path', bundle, '--output-path', dir], { maxBuffer: 64 * 1024 * 1024 });
  const lines = [];
  for (const file of await readdir(dir, { recursive: true })) {
    if (!/StandardOutput.*\.txt$/i.test(file) || !file.includes(APP)) continue;
    lines.push(`== ${file}`, ...(await readFile(join(dir, file), 'utf8')).split('\n').filter((l) => /⚡️|error|warn/i.test(l)));
  }
  await writeFile(join(OUT, `${name}-app.log`), lines.join('\n'));
  await rm(dir, { recursive: true, force: true });
}

/** 試験の道具をつながずに、2回開いて録画する（道具が端末を忙しくするので、開く速さは、これで見る）。 */
async function film(id) {
  await simctl('terminate', id, APP).catch(() => undefined);
  const camera = spawn('xcrun', ['simctl', 'io', id, 'recordVideo', '--codec=h264', '--force', join(OUT, 'start.mp4')]);
  const stopped = new Promise((done) => camera.on('close', done));
  await Promise.race([new Promise((ready) => camera.stderr.on('data', (d) => String(d).includes('Recording started') && ready())), sleep(20_000)]);
  const lines = [];
  for (let i = 0; i < 2; i++) {
    const app = open(id);
    await sleep(10_000);
    await app.close();
    lines.push(`== ${i + 1}回め`, ...app.lines);
    await sleep(2000);
  }
  camera.kill('SIGINT');
  await writeFile(join(OUT, 'start.log'), lines.join('\n'));
  await Promise.race([stopped, sleep(20_000)]);
}

const device = await findDevice(opt.device);
say(`端末：${device.name}（iOS ${device.version.join('.')}）`);
await boot(device.udid);
say('起動した');
const waited = `${await ready(device.udid).catch((e) => `確かめられない：${e.message.slice(0, 300)}`)}、${await calm()}`;
say(waited);

const results = await test(device.udid, 'main', (opt.tests ?? 'test1FirstRun,test2Talk,test3Timer,test4Share,test5Body,test5Turned').split(','));
// 画面の外で起きることは、アプリの記録で確かめる。
const log = await readFile(join(OUT, 'main-app.log'), 'utf8').catch(() => '');
for (const [after, what, proof] of [
  ['test1FirstRun', '許可したあとに、通知を予約した', /LocalNotifications schedule/],
  ['test4Share', '共有の画面が開いて、閉じた', /Share canceled/],
]) {
  if (results.some((r) => r.test === after)) results.push({ test: what, ok: proof.test(log), seconds: 0, why: [], notes: [] });
}
try {
  // 画面の保存（WebView の中）だけを消す。端末の控えから、家族と献立が戻るはず。
  await simctl('terminate', device.udid, APP).catch(() => undefined);
  const data = await simctl('get_app_container', device.udid, APP, 'data');
  await rm(join(data, 'Library/WebKit'), { recursive: true, force: true });
  await simctl('ui', device.udid, 'appearance', 'dark');
  results.push(...(await test(device.udid, 'again', ['test6Again', 'test7Dark'])));
} catch (e) {
  results.push({ test: '保存を消して、暗くして、開き直す', ok: false, seconds: 0, why: [e.message], notes: [] });
}

await film(device.udid).catch((e) => say(`録画できない：${e.message.slice(0, 300)}`));
// 続けて別の機械を動かすときのために、片づける。
await simctl('shutdown', device.udid).catch(() => undefined);

const failed = results.filter((r) => !r.ok);
const lines = [
  `### ${device.name}（iOS ${device.version.join('.')}）：${results.length}個のうち ${results.length - failed.length}個 できた`,
  '',
  `端末の支度：${waited}`,
  '',
  ...results.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.test}（${r.seconds}秒）${[...r.why, ...r.notes].map((w) => `\n  - ${w}`).join('')}`),
  '',
];
console.log(lines.join('\n'));
await writeFile(join(OUT, 'report.md'), lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
process.exit(failed.length > 0 ? 1 : 0);
