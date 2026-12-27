#!/usr/bin/env node
// iPhone・iPad のシミュレーターで、アプリを触って確かめる（GitHub の .github/workflows/mobile-ios.yml から走る。Mac と Xcode がいる）。
//
//   node scripts/ios-check.mjs --built <build-for-testing の derivedDataPath> --out <写真と記録を置く所> --device 'iPhone 18 Pro' [--tests test1FirstRun,test5Turned]
//
// 触る順番と確かめることは、ios/App/AppUITests/AppUITests.swift。どれか失敗したら、終わりに 1 を返す。
import { execFile, spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
const simctl = async (...args) => (await run('xcrun', ['simctl', ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 300_000 })).stdout.trim();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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

async function boot(id) {
  await simctl('boot', id).catch((e) => {
    if (!/current state: Booted/.test(e.stderr ?? '')) throw e;
  });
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
  const results = [...text.matchAll(/Test Case '-\[AppUITests\.AppUITests (\w+)\]' (passed|failed) \(([\d.]+) seconds\)/g)].map(([, t, how, seconds]) => ({
    test: t,
    ok: how === 'passed',
    seconds: Math.round(Number(seconds)),
    why: [...text.matchAll(new RegExp(`error: -\\[AppUITests\\.AppUITests ${t}\\] : (.+)`, 'g'))].map((m) => m[1]),
  }));
  if (code !== 0 && results.every((r) => r.ok)) results.push({ test: name, ok: false, seconds: 0, why: [text.split('\n').filter((l) => /error:|\*\* TEST/.test(l)).slice(-6).join('／') || `xcodebuild ${code}`] });
  await pictures(bundle, name).catch((e) => console.log(`写真を取り出せない：${e.message}`));
  return results;
}

/** 結果のファイルから、写真を取り出して、付けた名前にする。 */
async function pictures(bundle, name) {
  const dir = join(OUT, name);
  await run('xcrun', ['xcresulttool', 'export', 'attachments', '--path', bundle, '--output-path', dir], { maxBuffer: 64 * 1024 * 1024 });
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  let n = 0;
  for (const { attachments } of manifest) {
    for (const a of attachments) {
      const given = (a.suggestedHumanReadableName ?? a.exportedFileName).replace(/_\d+_[0-9A-F-]{36}(?=\.\w+$)/i, '').replace(/[/\\:]/g, '-');
      await rename(join(dir, a.exportedFileName), join(dir, `${String(++n).padStart(2, '0')}-${given}`));
    }
  }
}

/** 起動するところを、続けて写す（起動の絵が、いつ画面に替わるか）。 */
async function launching(id) {
  await mkdir(join(OUT, 'launch'), { recursive: true });
  await simctl('terminate', id, APP).catch(() => undefined);
  await sleep(1500);
  const from = Date.now();
  await simctl('launch', id, APP);
  while (Date.now() - from < 6500) {
    const at = Date.now() - from;
    await simctl('io', id, 'screenshot', '--type=jpeg', join(OUT, 'launch', `${String(at).padStart(5, '0')}ms.jpg`));
  }
}

const device = await findDevice(opt.device);
console.log(`端末：${device.name}（iOS ${device.version.join('.')}）`);
await boot(device.udid);
// 確認の画面や通知も日本語で出るように、端末の言葉を日本語にして、起動し直す。
await simctl('spawn', device.udid, 'defaults', 'write', '-g', 'AppleLanguages', '-array', 'ja');
await simctl('spawn', device.udid, 'defaults', 'write', '-g', 'AppleLocale', '-string', 'ja_JP');
await simctl('shutdown', device.udid);
await boot(device.udid);

const results = await test(device.udid, 'main', opt.tests?.split(',') ?? []);
if (!opt.tests) {
  await launching(device.udid).catch((e) => results.push({ test: '起動の写真', ok: false, seconds: 0, why: [e.message] }));
  // 画面の保存（WebView の中）だけを消す。端末の控えから、家族と献立が戻るはず。
  await simctl('terminate', device.udid, APP).catch(() => undefined);
  const data = await simctl('get_app_container', device.udid, APP, 'data');
  await rm(join(data, 'Library/WebKit'), { recursive: true, force: true });
  results.push(...(await test(device.udid, 'restored', ['test6Again'])).map((r) => ({ ...r, test: `${r.test}（画面の保存を消したあと）` })));
}
const said = await simctl('spawn', device.udid, 'log', 'show', '--last', '30m', '--style', 'compact', '--predicate', 'process == "App"').catch(() => '');
await writeFile(join(OUT, 'app.log'), said.split('\n').filter((l) => /⚡️|error|fault/i.test(l)).slice(-400).join('\n'));

const failed = results.filter((r) => !r.ok);
const lines = [`### ${device.name}（iOS ${device.version.join('.')}）：${results.length}個のうち ${results.length - failed.length}個 できた`, '', ...results.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.test}（${r.seconds}秒）${r.why.map((w) => `\n  - ${w}`).join('')}`), ''];
console.log(lines.join('\n'));
await writeFile(join(OUT, 'report.md'), lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
process.exit(failed.length > 0 ? 1 : 0);
