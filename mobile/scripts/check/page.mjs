// アプリの画面（WebView の中のページ）を、DevTools の口から見て、押す場所を探す。scripts/android-check.mjs の部品。
// 外の部品は使わない（Node 24 に入っている fetch と WebSocket だけ）。

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 条件がそろうまで待つ。そろった値を返す。ms を過ぎたら、what を付けて投げる。 */
export async function until(what, fn, ms = 10_000, every = 200) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
      last = undefined;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`${what}（${Math.round(ms / 1000)}秒待った）${last ? `：${last.message}` : ''}`);
    await sleep(every);
  }
}

/**
 * ページの中で動かす、押す物の探し方。q：{ text（名前が同じ）, starts（名前がそれで始まる）, sel（CSS の場所）, nth（何番目か） }。
 * 見えていて、押せる物だけを見る。名前の空白は、比べない。
 */
const PICK = `(q) => {
  const flat = (s) => (s ?? '').replace(/\\s+/g, '');
  const name = (e) => flat(e.getAttribute('aria-label') ?? (e.innerText || e.textContent));
  const all = [...document.querySelectorAll(q.sel ?? 'button, a, [role="button"], summary, label')];
  const hits = all.filter((e) => {
    if (!e.checkVisibility() || e.closest('[inert]') || e.disabled) return false;
    if (q.text !== undefined) return name(e) === flat(q.text);
    return q.starts === undefined || name(e).startsWith(flat(q.starts));
  });
  return hits[q.nth ?? 0] ?? null;
}`;

export class Page {
  /** @param {number} port DevTools の口（adb forward したポート） @param {(url: string) => boolean} isApp アプリのページか */
  constructor(port, isApp) {
    this.port = port;
    this.isApp = isApp;
    this.socket = null;
    this.errors = [];
  }

  async connect(ms = 30_000) {
    this.close();
    const target = await until(
      '画面につながらない',
      async () => {
        const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`, { signal: AbortSignal.timeout(3000) })).json();
        return list.find((t) => t.type === 'page' && this.isApp(t.url));
      },
      ms,
      400,
    );
    const socket = new WebSocket(target.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]*/, `ws://127.0.0.1:${this.port}`));
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error('DevTools につながらない'));
    });
    const waiting = new Map();
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        waiting.get(m.id)?.(m);
        waiting.delete(m.id);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        this.errors.push(d.exception?.description ?? d.text);
      } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
        this.errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      }
    };
    socket.onclose = () => {
      for (const done of waiting.values()) done({ error: { message: '画面との接続が切れた' } });
      waiting.clear();
      if (this.socket === socket) this.socket = null;
    };
    this.waiting = waiting;
    this.socket = socket;
    this.id = 0;
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    return target.url;
  }

  close() {
    this.socket?.close();
    this.socket = null;
  }

  async send(method, params = {}, ms = 15_000) {
    if (!this.socket) await this.connect(10_000);
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`${method} の答えが来ない`));
      }, ms);
      this.waiting.set(id, (m) => {
        clearTimeout(timer);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result);
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /** ページの中で fn を動かし、答えを受け取る。 */
  async js(fn, ...args) {
    const expression = `(${typeof fn === 'string' ? fn : fn.toString()})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description?.split('\n')[0] ?? exceptionDetails.text);
    return result.value;
  }

  /** 押せる形で見えているか。 */
  has(q) {
    return this.js(`(q) => !!(${PICK})(q)`, q);
  }

  /** 押す物が出て、動き終わるまで待ち、まん中の場所（CSS の px）を返す。ほかの物が上にかぶさっていれば、投げる。 */
  async locate(q, ms = 8000) {
    const what = JSON.stringify(q);
    await until(`${what} が見つからない`, () => this.has(q), ms);
    return until(
      `${what} を押せない`,
      () =>
        this.js(
          `async (q) => {
            const e = (${PICK})(q);
            if (!e) throw new Error('消えた');
            e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            const rect = () => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); };
            const frames = (n) => new Promise((done) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : done()); f(); });
            await frames(2);
            const a = rect();
            await frames(4);
            const b = rect();
            if (String(a) !== String(b)) throw new Error('まだ動いている');
            const x = b[0] + b[2] / 2, y = b[1] + b[3] / 2;
            const top = document.elementFromPoint(x, y);
            if (!top || !(e.contains(top) || top.contains(e) || top.closest('label') === e)) throw new Error('上に別の物がある：' + (top?.className || top?.tagName));
            return { x, y };
          }`,
          q,
        ),
      5000,
    );
  }

  /** 画面の寸法・端末のバーの余白・はみ出しを読む。 */
  layout() {
    return this.js(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.append(probe);
      const c = getComputedStyle(probe);
      const inset = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat);
      probe.remove();
      // 横のはみ出し：横に動かしてみて、動いた長さ。幅が割り切れない端末（1080÷2.75＝392.7）では、幅の数だけを比べると 1px ずれて見える。
      const root = document.scrollingElement;
      const was = root.scrollLeft;
      root.scrollLeft = 9999;
      const over = Math.max(root.scrollLeft, root.scrollWidth - Math.max(root.clientWidth, Math.ceil(root.getBoundingClientRect().width)));
      root.scrollLeft = was;
      return {
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
        inset,
        over,
        widths: [innerWidth, root.clientWidth, root.scrollWidth, document.body.scrollWidth, Math.round(root.getBoundingClientRect().width * 1000) / 1000],
        dark: matchMedia('(prefers-color-scheme: dark)').matches,
        font: getComputedStyle(document.body).fontFamily,
        // 書体は、出てきた字の分だけを読む。読めた物があり、失敗した物がなければよい。
        fonts: ((all) => all.some((f) => f.status === 'loaded') && !all.some((f) => f.status === 'error'))([...document.fonts]),
        started: Math.round(performance.timeOrigin),
        agent: navigator.userAgent,
      };
    });
  }
}
