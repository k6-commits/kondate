// アプリに入れる、端末の部品（Capacitor）：npx cap sync が書いたファイルに、要る物だけが入っているか。
import { readFileSync } from 'node:fs';
import pkg from '../package.json';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** package.json に書いた部品。端末の側の名前（@capacitor/local-notifications → capacitor-local-notifications）にそろえる。 */
const PARTS = Object.keys(pkg.dependencies)
  .filter((name) => name.startsWith('@capacitor') && !/\/(android|ios|core)$/.test(name))
  .map((name) => name.slice(1).replace('/', '-'));

const android = [...read('../android/app/capacitor.build.gradle').matchAll(/project\(':([\w-]+)'\)/g)].map((m) => m[1]);
const ios = [...read('../ios/App/CapApp-SPM/Package.swift').matchAll(/\.package\(name: "\w+", path: "[./]+node_modules\/@([\w-]+)\/([\w-]+)"\)/g)].map((m) => `${m[1]}-${m[2]}`);

describe('アプリに入れる部品', () => {
  it('iPhone には、ぜんぶ入れる', () => {
    expect(ios.sort()).toEqual([...PARTS].sort());
  });

  it('Android には、キーボードの部品のほかを入れる（画面が開く前にも合図を送り、画面の中で失敗するので）', () => {
    expect(PARTS).toContain('capacitor-keyboard');
    expect(android.sort()).toEqual(PARTS.filter((name) => name !== 'capacitor-keyboard').sort());
  });
});
