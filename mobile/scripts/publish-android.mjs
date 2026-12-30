// Android のアプリを、いつも同じリンクに置く（GitHub の Release「android」の kimetoku.apk を、新しいファイルに入れ替える）。
// 使い方：node scripts/publish-android.mjs ファイル
// GH_TOKEN・GH_REPO・GITHUB_SHA・TITLE・NOTES は、.github/workflows/mobile-android.yml の、さいごの仕事が渡す。
//
// 通信が途中で切れても、リンクから取れなくならないように：
// 1. 新しいファイルは、別の名前で送る。届いた中身が同じ（sha256）と分かるまで、いまのファイルには触らない。
// 2. いまのファイルをよけて、新しいファイルを kimetoku.apk にする（名前を変えるだけなので、すぐ終わる）。題と文も直す。
// 3. リンクから取って、中身を確かめる。ここまでに失敗したら、前のファイルと文に戻す。前のファイルを消すのは、いちばんあと。
// どの手順も、失敗したら間をおいてやり直す。戻すこともできなかったときは、次に動かしたときに、はじめに直す。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TAG = 'android';
/** リンクの名前・送っている途中の新しいファイル・よけておいた前のファイル。 */
export const NAME = 'kimetoku.apk';
export const NEXT = 'kimetoku-next.apk';
export const OLD = 'kimetoku-old.apk';
/** やり直すまでの間（秒）。 */
const WAITS = [2, 5, 15, 30];

const digestOf = (data) => `sha256:${createHash('sha256').update(data).digest('hex')}`;

export async function publish({ repo, token, sha, title, notes, file, fetch = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log }) {
  const releases = `https://api.github.com/repos/${repo}/releases`;
  const link = `https://github.com/${repo}/releases/download/${TAG}/${NAME}`;
  const digest = digestOf(file);

  const call = async (method, url, body) => {
    const json = body && !(body instanceof Uint8Array);
    const res = await fetch(url, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': json ? 'application/json' : 'application/vnd.android.package-archive' } : {}),
      },
      body: json ? JSON.stringify(body) : body,
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw Object.assign(new Error(`${res.status} ${(await res.text()).slice(0, 200)}`), { status: res.status });
    return res.status === 204 ? null : res.json();
  };
  /** 失敗したら、間をおいてやり直す。 */
  const again = async (what, run) => {
    for (const wait of [...WAITS, null]) {
      try {
        return await run();
      } catch (e) {
        if (wait === null) throw new Error(`${what}：${e.message}`, { cause: e });
        log(`${what}：${e.message}（${wait}秒たったら、やり直す）`);
        await sleep(wait * 1000);
      }
    }
  };
  const unless404 = (e) => {
    if (e.status !== 404) throw e;
    return null;
  };

  const find = () => call('GET', `${releases}/tags/${TAG}`).catch(unless404);
  const filesOf = async ({ id }) => new Map((await call('GET', `${releases}/${id}/assets?per_page=100`)).map((a) => [a.name, a]));
  /** 名前を変える。変わったのに、答えだけが届かないこともあるので、失敗したら、いまの名前を見る。 */
  const rename = ({ id }, name) =>
    again(`${name} という名前にする`, async () => {
      try {
        await call('PATCH', `${releases}/assets/${id}`, { name });
      } catch (e) {
        if ((await call('GET', `${releases}/assets/${id}`)).name !== name) throw e;
      }
    });
  const remove = ({ id, name }) => again(`${name} を消す`, () => call('DELETE', `${releases}/assets/${id}`).catch(unless404));
  const write = (release, name, body) => again('題と文を直す', () => call('PATCH', `${releases}/${release.id}`, { name, body, make_latest: 'false' }));

  // はじめての1回は、まだファイルのないリリースを作るところから。
  const release = await again(
    'リリースをさがす',
    async () => (await find()) ?? call('POST', releases, { tag_name: TAG, target_commitish: sha, name: title, body: notes, make_latest: 'false' }),
  );

  // 前に動かしたときに、途中で切れて残った物を片づける。リンクのファイルがなければ、よけてあった物を戻す。
  let files = await again('ファイルを調べる', () => filesOf(release));
  if (!files.has(NAME) && files.has(OLD)) {
    await rename(files.get(OLD), NAME);
    log(`よけたままだった ${OLD} を、${NAME} に戻した`);
    files = await again('ファイルを調べる', () => filesOf(release));
  }
  for (const name of [NEXT, OLD]) if (files.has(name)) await remove(files.get(name));
  const now = files.get(NAME);

  const next = await again('新しいファイルを送る', async () => {
    // 途中で切れると、空のファイルが残ることがある。
    const left = (await filesOf(release)).get(NEXT);
    if (left) await call('DELETE', `${releases}/assets/${left.id}`).catch(unless404);
    const sent = await call('POST', `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${NEXT}`, file);
    if (sent.state !== 'uploaded' || sent.size !== file.length || (sent.digest && sent.digest !== digest)) throw new Error(`届いたファイルが違う（${sent.state}・${sent.size}バイト・${sent.digest}）`);
    return sent;
  });

  try {
    if (now) await rename(now, OLD);
    await rename(next, NAME);
    await write(release, title, notes);
    await again('リンクから取る', async () => {
      const res = await fetch(link, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`${res.status}`);
      const got = digestOf(new Uint8Array(await res.arrayBuffer()));
      if (got !== digest) throw new Error(`中身が違う（${got}）`);
    });
  } catch (e) {
    log(`${e.message}。前のファイルと文に戻す`);
    for (const step of [() => write(release, release.name, release.body), () => remove(next), () => now && rename(now, NAME)]) {
      try {
        await step();
      } catch (x) {
        log(`戻せなかった。もう一度動かすと、はじめに直す（${x.message}）`);
      }
    }
    throw e;
  }
  if (now) await remove({ ...now, name: OLD });
  return { link, digest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GH_TOKEN: token, GH_REPO: repo, GITHUB_SHA: sha, TITLE: title, NOTES: notes } = process.env;
  if (!process.argv[2] || !token || !repo || !sha || !title || !notes) throw new Error('ファイルと、GH_TOKEN・GH_REPO・GITHUB_SHA・TITLE・NOTES が要る');
  const { link, digest } = await publish({ repo, token, sha, title, notes, file: readFileSync(process.argv[2]) });
  console.log(`${link}\n${digest}`);
}
