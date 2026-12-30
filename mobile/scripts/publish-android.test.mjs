// ダウンロードのリンクに置く手順（publish-android.mjs）：どこで通信が切れても、リンクから取れなくならないこと。
// GitHub の代わりに、同じ答え方をする小さなまねを使う。
import { createHash } from 'node:crypto';
import { NAME, NEXT, OLD, publish } from './publish-android.mjs';

const bytes = (text) => new TextEncoder().encode(text);
const digestOf = (data) => `sha256:${createHash('sha256').update(data).digest('hex')}`;
const OLD_APK = bytes('前のアプリ');
const NEW_APK = bytes('新しいアプリの中身');
const TITLE = 'きめとく（Android）9.9.9';
const NOTES = 'この版の元：1111111111111111111111111111111111111111\n';

/**
 * GitHub のまね。how(何番目か, 何をするか) で、その通信の失敗のしかたを決める：
 * 'cut'＝届く前に切れた、'lost'＝済んだのに答えが届かない、'502'＝GitHub の失敗（送る途中なら、空のファイルが残る）、'403'＝断られた。
 */
function github({ files = { [NAME]: OLD_APK }, release = true, how = () => null, served = null } = {}) {
  let last = 0;
  const asset = (name, data, state = 'uploaded') => ({ id: (last += 1), name, state, size: data.length, digest: digestOf(data), data });
  const hub = {
    how,
    release: release ? { id: 1, name: '前の題', body: '前の文' } : null,
    files: Object.entries(files).map(([name, data]) => asset(name, data)),
    calls: [],
    /** リンクから取れなかった間に、済んだ通信。 */
    gaps: [],
    names: () => hub.files.map((f) => f.name).sort(),
    linked: () => hub.files.find((f) => f.name === NAME && f.state === 'uploaded')?.data ?? null,
  };
  const reply = (status, body) => new Response(status === 204 ? null : body instanceof Uint8Array ? body : JSON.stringify(body), { status });
  const plain = ({ data: _, ...rest }) => rest;
  const act = (method, url, body) => {
    const { hostname, pathname, searchParams } = new URL(url);
    const path = pathname.replace('/repos/me/app/releases', '');
    const file = /^\/assets\/\d+$/.test(path) ? hub.files.find((f) => `/assets/${f.id}` === path) : null;
    if (hostname === 'github.com') return hub.linked() ? reply(200, served ?? hub.linked()) : reply(404, {});
    if (hostname === 'uploads.github.com') {
      const name = searchParams.get('name');
      if (hub.files.some((f) => f.name === name)) return reply(422, { errors: [{ code: 'already_exists' }] });
      const made = asset(name, body);
      hub.files.push(made);
      return reply(201, plain(made));
    }
    if (method === 'GET' && path === '/tags/android') return hub.release ? reply(200, hub.release) : reply(404, {});
    if (method === 'POST' && path === '') {
      if (hub.release) return reply(422, { errors: [{ code: 'already_exists' }] });
      hub.release = { id: 1, name: body.name, body: body.body };
      return reply(201, hub.release);
    }
    if (method === 'PATCH' && path === '/1') return reply(200, (hub.release = { ...hub.release, name: body.name, body: body.body }));
    if (method === 'GET' && path === '/1/assets') return reply(200, hub.files.map(plain));
    if (!file) return reply(404, {});
    if (method === 'GET') return reply(200, plain(file));
    if (method === 'DELETE') {
      hub.files = hub.files.filter((f) => f !== file);
      return reply(204);
    }
    // いまと同じ名前にしようとしたときも、断る（本物がどう答えても、困らないように）。
    if (hub.files.some((f) => f.name === body.name)) return reply(422, { errors: [{ code: 'already_exists' }] });
    file.name = body.name;
    return reply(200, plain(file));
  };
  hub.fetch = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const what = `${method} ${url.replace(/^https:\/\/(api\.|uploads\.)?github\.com/, '')}`;
    hub.calls.push(what);
    // 鍵は GitHub の API にだけ送る（だれでも取れるリンクは、鍵なしで取れることを確かめる）。
    expect(!!headers.authorization, what).toBe(!url.startsWith('https://github.com/'));
    const failure = hub.how(hub.calls.length, what);
    if (failure === 'cut') throw new TypeError('fetch failed');
    if (failure === '403') return reply(403, { message: 'Resource not accessible by integration' });
    if (failure === '502') {
      if (what.includes('?name=')) hub.files.push(asset(NEXT, bytes(''), 'starter'));
      return reply(502, {});
    }
    const res = act(method, url, typeof body === 'string' ? JSON.parse(body) : body);
    if (!hub.linked()) hub.gaps.push(what);
    if (failure === 'lost') throw new TypeError('fetch failed');
    return res;
  };
  return hub;
}

const run = (hub) => publish({ repo: 'me/app', token: 'key', sha: '1'.repeat(40), title: TITLE, notes: NOTES, file: NEW_APK, fetch: hub.fetch, sleep: async () => {}, log: () => {} });
/** 新しい版だけがある。 */
const isNew = (hub, note) => {
  expect(hub.names(), note).toEqual([NAME]);
  expect(hub.linked(), note).toEqual(NEW_APK);
  expect(hub.release, note).toMatchObject({ name: TITLE, body: NOTES });
};
/** 前の版だけがある（何もしなかったのと同じ）。 */
const isOld = (hub, note) => {
  expect(hub.names(), note).toEqual([NAME]);
  expect(hub.linked(), note).toEqual(OLD_APK);
  expect(hub.release, note).toMatchObject({ name: '前の題', body: '前の文' });
};

/** うまくいくときの、通信の数。 */
const total = async () => {
  const hub = github();
  await run(hub);
  return hub.calls.length;
};

describe('ダウンロードのリンクに置く', () => {
  it('新しいファイルに入れ替える。送り終わるまで、前のファイルには触らない。題と文も直す', async () => {
    const hub = github();
    expect(await run(hub)).toEqual({ link: `https://github.com/me/app/releases/download/android/${NAME}`, digest: digestOf(NEW_APK) });
    isNew(hub);
    const sent = hub.calls.findIndex((c) => c.includes('?name='));
    const touched = hub.calls.findIndex((c) => /^(PATCH|DELETE)/.test(c));
    expect(sent).toBeGreaterThan(-1);
    expect(touched).toBeGreaterThan(sent);
    // 前のファイルを消すのは、リンクから取れることを確かめたあと
    expect(hub.calls.at(-1)).toMatch(/^DELETE /);
    expect(hub.calls.at(-2)).toMatch(/^GET \/me\/app\/releases\/download/);
    // リンクから取れないのは、名前を入れ替える、そのあいだだけ
    expect(hub.gaps).toHaveLength(1);
  });

  it.each(['cut', 'lost', '502'])('どの通信が1回失敗しても、やり直して終わる：%s', async (kind) => {
    for (let at = 1; at <= (await total()); at += 1) {
      const hub = github({ how: (n) => (n === at ? kind : null) });
      await run(hub);
      isNew(hub, `${at}番目`);
    }
  });

  it.each(['cut', '502', '403'])('途中から、ずっとつながらなくなっても、もう一度動かせば直る：%s', async (kind) => {
    let broken = 0;
    for (let at = 1; at <= (await total()); at += 1) {
      const hub = github({ how: (n) => (n >= at ? kind : null) });
      await expect(run(hub), `${at}番目`).rejects.toThrow();
      // リンクから取れるのは、前か新しいファイルのどちらか。名前を入れ替えるあいだに切れたときだけは、よけた前のファイルが残っている
      if (!hub.linked()) {
        broken += 1;
        expect(hub.files.find((f) => f.name === OLD)?.data, `${at}番目`).toEqual(OLD_APK);
      }
      hub.how = () => null;
      await run(hub);
      isNew(hub, `${at}番目`);
    }
    expect(broken).toBe(1);
  });

  it.each([
    ['名前を変えられない', (what) => what.startsWith('PATCH /repos/me/app/releases/assets/')],
    ['題と文を直せない', (what) => what === 'PATCH /repos/me/app/releases/1'],
    ['新しいファイルを送れない', (what) => what.includes('?name=')],
    ['リンクから取れない', (what) => what.includes('/download/')],
  ])('%s ときは、前のファイルと文に戻して、失敗で終わる', async (_, blocked) => {
    const hub = github({ how: (_n, what) => (blocked(what) ? '403' : null) });
    await expect(run(hub)).rejects.toThrow('403');
    isOld(hub);
  });

  it('リンクから取った中身が違うときも、前に戻す', async () => {
    const hub = github({ served: bytes('ほかの物') });
    await expect(run(hub)).rejects.toThrow('中身が違う');
    isOld(hub);
  });

  it('前に動かしたときの残りを、はじめに片づける。リンクのファイルがなければ、よけてあった物を先に戻す', async () => {
    const hub = github({ files: { [OLD]: OLD_APK, [NEXT]: bytes('途中') }, how: (_n, what) => (what.includes('?name=') ? '403' : null) });
    await expect(run(hub)).rejects.toThrow('403');
    isOld(hub);
    const both = github({ files: { [NAME]: OLD_APK, [OLD]: bytes('もっと前'), 'kimetoku.txt': bytes('ほかのファイル') } });
    await run(both);
    // ほかのファイルには触らない
    expect(both.names()).toEqual([NAME, 'kimetoku.txt']);
    expect(both.linked()).toEqual(NEW_APK);
  });

  it('はじめての1回は、リリースを作る', async () => {
    for (const kind of [null, 'cut', 'lost']) {
      const hub = github({ files: {}, release: false, how: (n) => (n === 2 ? kind : null) });
      await run(hub);
      isNew(hub, String(kind));
    }
  });
});
