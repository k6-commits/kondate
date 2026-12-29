// Mac で動かすスクリプト（../scripts・../checks）の書き方。中身は、GitHub の Mac で動かして確かめる（../checks）。

import readme from '../README.md?raw';

const scripts = import.meta.glob<string>('../{scripts,checks}/*.sh', { query: '?raw', import: 'default', eager: true });

// Mac に入っている古い bash（3.2）は、$名前 のすぐ後ろの日本語を、名前の続きと読む（「$state）」は、ない変数になって、そこで止まる）。
it('変数のすぐ後ろに日本語が続く所は、${名前} と書いてある', () => {
  expect(Object.keys(scripts).length).toBeGreaterThan(4);
  const bad = Object.entries(scripts).flatMap(([name, text]) => (text.match(/\$\w+\P{ASCII}/gu) ?? []).map((found) => `${name}: ${found}`));
  expect(bad).toEqual([]);
});

// 使う人は、README.md の1行をそのまま貼り付ける。
it('渡す zip の名前は、README.md と make-package.sh で同じ', () => {
  const name = /^NAME=(\S+)$/m.exec(scripts['../scripts/make-package.sh'] ?? '')?.[1];
  const inReadme = readme.match(/kimetoku-mac-\d+/g) ?? [];
  expect(inReadme.length).toBeGreaterThan(5);
  expect(new Set(inReadme)).toEqual(new Set([name]));
});
