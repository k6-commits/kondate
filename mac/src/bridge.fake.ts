// テストで使う、窓のほう（app/Bridge.swift）の偽物。
type Answer = (args: Record<string, unknown>) => unknown;

/** 頼まれたことを覚えて、決めておいた答えを返す。投げれば、断ったことになる。 */
export function fakeBridge(answers: Record<string, Answer> = {}) {
  const calls: { call: string; [name: string]: unknown }[] = [];
  const kimetoku = {
    // 本物と同じく、写して渡る（あとから変えても、届いた物は変わらない）。
    postMessage: async (message: unknown) => {
      const args = structuredClone(message) as { call: string };
      calls.push(args);
      return answers[args.call]?.(args) ?? null;
    },
  };
  Object.defineProperty(window, 'webkit', { configurable: true, value: { messageHandlers: { kimetoku } } });
  return { calls, answers, named: (name: string) => calls.filter((c) => c.call === name) };
}

export function removeFakeBridge(): void {
  Reflect.deleteProperty(window, 'webkit');
}
