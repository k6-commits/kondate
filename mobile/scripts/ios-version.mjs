#!/usr/bin/env node
// iPhone のアプリの版を、package.json の version に合わせる（npm run sync の途中で走る）。Android は、android/app/build.gradle が
// 組み立てのときに同じ所から読む。ストアが新しさを比べる番号も、そこから決める（1.2.3 → 10203）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = resolve(ROOT, 'ios/App/App.xcodeproj/project.pbxproj');

const { version } = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
const digits = /^(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(version);
if (!digits) {
  console.error(`ios-version: package.json の version が「1.2.3」の形ではありません（${version}）。`);
  process.exit(1);
}
const build = Number(digits[1]) * 10000 + Number(digits[2]) * 100 + Number(digits[3]);

const before = readFileSync(PROJECT, 'utf8');
const after = before
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
  .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
if (!after.includes(`MARKETING_VERSION = ${version};`) || !after.includes(`CURRENT_PROJECT_VERSION = ${build};`)) {
  console.error('ios-version: Xcode のプロジェクトに、版を書く所が見つかりません。');
  process.exit(1);
}
if (after !== before) writeFileSync(PROJECT, after);
console.log(`ios-version: ${version}（${build}）${after === before ? '' : ' に書きかえました'}`);
