#!/bin/bash
# この Mac の WebKit で、本物の画面をいろいろな幅で開いて、変な所で折れている行がないか確かめる（中身は lines.html）。
# WebKit の決まりは、macOS の版で変わる（macOS 27 では、かっこのすぐあとで折れるようになった）。iPhone の画面も、同じ版なら同じ。
# 使い方：bash checks/lines.sh きめとく.app 出す所
set -u
APP_PATH=$1
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
KIT=$(mktemp -d)
mkdir -p "$OUT"
: > "$OUT/results.txt"
cp -R "$APP_PATH/Contents/Resources/web" "$KIT/web" || exit 1
(cd "$HERE/.." && node checks/seed.mjs "$KIT/seed") || exit 1
cp "$KIT/seed/mirror" "$KIT/web/seed.json"
cp "$HERE/lines.html" "$KIT/web/lines.html"
# 窓のほう（Swift）の代わりに、それらしい答えを返す。
python3 - "$KIT/web" <<'PY'
import sys
web = sys.argv[1]
stand_in = '''<script>
Object.defineProperty(window, 'webkit', { configurable: true, value: { messageHandlers: { kimetoku: { postMessage: async (m) => {
  if (m.call === 'request') throw new Error('offline');
  return { version: '1.0.0', permission: 'granted', ask: 'granted', awake: true }[m.call] ?? null;
} } } } });
</script>'''
page = open(web + '/index.html', encoding='utf-8').read()
assert page.count('<head>') == 1
open(web + '/app.html', 'w', encoding='utf-8').write(page.replace('<head>', '<head>' + stand_in))
PY
xcrun clang -fobjc-arc -O1 -framework AppKit -framework WebKit "$HERE/page.m" -o "$KIT/page" || exit 1
python3 -m http.server --bind 127.0.0.1 --directory "$KIT/web" 8123 > /dev/null 2>&1 &
server=$!
sleep 2
"$KIT/page" http://127.0.0.1:8123/lines.html | tee "$OUT/results.txt"
kill "$server"
grep -q '^OK' "$OUT/results.txt" && ! grep -q '^NG  ' "$OUT/results.txt"
