#!/usr/bin/env node
// iPhone・iPad のシミュレーターで、アプリを触って確かめる（GitHub の .github/workflows/mobile-ios.yml から走る。Mac と Xcode がいる）。
//
//   node scripts/ios-check.mjs --built <build-for-testing の derivedDataPath> --out <写真と記録を置く所> --device 'iPhone 18 Pro' [--tests test1FirstRun,test2Talk]
//
// 触る順番と確かめることは、ios/App/AppUITests/AppUITests.swift。どれか失敗したら、終わりに 1 を返す。
import { execFile, spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { shortTimers } from './check/timers.mjs';

const { values: opt } = parseArgs({
  options: { built: { type: 'string' }, out: { type: 'string', default: 'check-ios' }, device: { type: 'string', default: 'iPhone 18 Pro' }, tests: { type: 'string' } },
});
const APP = 'app.netlify.kimetoku';
const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '../ios/App/App.xcodeproj');
const OUT = resolve(opt.out);
await mkdir(OUT, { recursive: true });

const run = promisify(execFile);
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
  await simctl('shutdown', id);
  await simctl('bootstatus', id, '-b');
}

/** 試験を走らせる。結果の行だけを出し、全部の記録はファイルに残す。 */
async function test(id, name, tests) {
  const bundle = join(OUT, `${name}.xcresult`);
  await rm(bundle, { recursive: true, force: true });
  const log = createWriteStream(join(OUT, `${name}.log`));
  const args = ['test-without-building', '-project', PROJECT, '-scheme', 'App', '-destination', `id=${id}`, '-derivedDataPath', resolve(opt.built), '-resultBundlePath', bundle, '-testLanguage', 'ja', '-testRegion', 'JP'];
  const child = spawn('xcodebuild', [...args, ...tests.map((t) => `-only-testing:AppUITests/AppUITests/${t}`)], {
    env: { ...process.env, TEST_RUNNER_TIMERS: JSON.stringify(await shortTimers()) },
  });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (part) => {
      log.write(part);
      text += part;
    });
  }
  const code = await new Promise((done) => child.on('close', done));
  log.end();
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
  if (code !== 0 && results.every((r) => r.ok)) results.push({ test: name, ok: false, seconds: 0, why: [text.split('\n').filter((l) => /error:|\*\* TEST/.test(l)).slice(-6).join('／') || `xcodebuild ${code}`], notes: [] });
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

const device = await findDevice(opt.device);
say(`端末：${device.name}（iOS ${device.version.join('.')}）`);
await boot(device.udid);
say('起動した');

const results = await test(device.udid, 'main', (opt.tests ?? 'test1FirstRun,test2Talk,test3Timer,test4Share,test5Turned').split(','));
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

const failed = results.filter((r) => !r.ok);
const lines = [
  `### ${device.name}（iOS ${device.version.join('.')}）：${results.length}個のうち ${results.length - failed.length}個 できた`,
  '',
  ...results.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.test}（${r.seconds}秒）${[...r.why, ...r.notes].map((w) => `\n  - ${w}`).join('')}`),
  '',
];
console.log(lines.join('\n'));
await writeFile(join(OUT, 'report.md'), lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
process.exit(failed.length > 0 ? 1 : 0);
