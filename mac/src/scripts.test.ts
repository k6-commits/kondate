// Mac で動かすスクリプト（../scripts・../checks）の書き方。中身は、GitHub の Mac で動かして確かめる（../checks）。

const scripts = import.meta.glob<string>('../{scripts,checks}/*.sh', { query: '?raw', import: 'default', eager: true });

// Mac に入っている古い bash（3.2）は、$名前 のすぐ後ろの日本語を、名前の続きと読む（「$state）」は、ない変数になって、そこで止まる）。
it('変数のすぐ後ろに日本語が続く所は、${名前} と書いてある', () => {
  expect(Object.keys(scripts).length).toBeGreaterThan(4);
  const bad = Object.entries(scripts).flatMap(([name, text]) => (text.match(/\$\w+\P{ASCII}/gu) ?? []).map((found) => `${name}: ${found}`));
  expect(bad).toEqual([]);
});
