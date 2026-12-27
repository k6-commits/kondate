// 保存した物の控え（スマホアプリだけ）。
//
// 画面は、どの版でも localStorage に保存する。スマホアプリでは、それだけだと足りない：
// - Android の WebView は、書いた物をしばらくためてから端末に書く。すぐにアプリを終わらせると、最後の書き込みが消えることがある。
// - iPhone は、空き容量が足りなくなると、WebView の localStorage を消すことがある。
// そこで、同じ物を、アプリの保存場所（端末のバックアップにも入る）にも置く。起動のときに、新しいほうに合わせる。
//
// どちらが新しいかは、書くたびに1つ増える番号で決める（時計は、使う人が変えられるので使わない）。控えは1つの文にまとめて書く
// （途中で止まっても、家族と記録・画面の覚え書き・料理の続きが、ちぐはぐにならない）。

/** 控えを置く所（アプリの保存場所）。 */
export interface MirrorStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

/** 控えの名前（アプリの保存場所）。 */
export const MIRROR_KEY = 'kimetoku:v1:mirror';
/** 何回目の書き込みか（localStorage）。 */
export const COUNT_KEY = 'kimetoku:v1:count';
/** 続けて書いたときに、まとめるための待ち時間。 */
export const MIRROR_WAIT_MS = 300;

interface Copy {
  count: number;
  entries: Record<string, string>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readCopy(raw: string | null): Copy | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v) || typeof v.count !== 'number' || !Number.isFinite(v.count) || !isRecord(v.entries)) return null;
    return { count: v.count, entries: Object.fromEntries(Object.entries(v.entries).filter((e): e is [string, string] => typeof e[1] === 'string')) };
  } catch {
    return null;
  }
}

export interface Mirror {
  /** 起動のとき、画面を出す前に1回だけ呼ぶ。新しいほうに合わせる。控えから戻したら true。失敗しても投げない。 */
  restore(): Promise<boolean>;
  /** localStorage に書いた・消した（text が null）あとに呼ぶ。 */
  write(key: string, text: string | null): void;
  /** ためている分を、すぐに書く（アプリが裏に回るとき）。書き終わったら済む。失敗しても投げない。 */
  flush(): Promise<void>;
}

/** keys：控えを取る localStorage の名前。 */
export function createMirror(store: MirrorStore, local: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, keys: readonly string[]): Mirror {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  /** 前の書き込み。順番に書く（古い控えが、あとから新しい控えを消さないように）。 */
  let last: Promise<void> = Promise.resolve();

  const localCount = (): number => {
    const n = Number(local.getItem(COUNT_KEY));
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  };

  const snapshot = (): string => {
    const entries: Record<string, string> = {};
    for (const key of keys) {
      const text = local.getItem(key);
      if (text !== null) entries[key] = text;
    }
    return JSON.stringify({ count: localCount(), entries } satisfies Copy);
  };

  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return last;
    dirty = false;
    let text: string;
    try {
      text = snapshot();
    } catch {
      return last;
    }
    last = last
      .then(() => store.set(MIRROR_KEY, text))
      .catch(() => {
        // 書けなかった：次に何か書いたとき・裏に回るときに、もう一度。
        dirty = true;
      });
    return last;
  };

  const later = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), MIRROR_WAIT_MS);
  };

  return {
    async restore() {
      try {
        const copy = readCopy(await store.get(MIRROR_KEY));
        const mine = localCount();
        if (!copy || copy.count <= mine) {
          // 控えのほうが古い（裏に回る前に終わった）・まだない：いまの localStorage に合わせておく。
          if (mine > 0 && copy?.count !== mine) later();
          return false;
        }
        for (const key of keys) {
          const text = copy.entries[key];
          if (text === undefined) local.removeItem(key);
          else local.setItem(key, text);
        }
        local.setItem(COUNT_KEY, String(copy.count));
        return true;
      } catch {
        return false;
      }
    },
    write(key, text) {
      if (!keys.includes(key)) return;
      try {
        local.setItem(COUNT_KEY, String(localCount() + 1));
      } catch {
        // 番号を書けない（いっぱい・使えない）：控えだけでも残す。
      }
      later();
      // 消した（リセット・料理の終わり）ときは、すぐに書く。
      if (text === null) void flush();
    },
    flush,
  };
}
