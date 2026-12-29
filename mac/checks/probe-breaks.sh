#!/bin/bash
# 調べ物：この Mac の WebKit が、料理の名前をどこで折り返すか（調べ終わったら消す）。
# 使い方：bash checks/probe-breaks.sh きめとく.app 出す所
set -u
OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd)
KIT=$(mktemp -d)
mkdir -p "$OUT"
page=$(find "$1/Contents/Resources" -name index.html | head -1)
cp -R "$(dirname "$page")" "$KIT/web" || exit 1
css=$(cd "$KIT/web" && find . -name '*.css' | head -1)
echo "CSS：${css}"
sed "s|<!--CSS-->|<link rel=stylesheet href=${css}>|" "$HERE/probe-breaks.html" > "$KIT/web/probe.html"
xcrun clang -fobjc-arc -O1 -framework AppKit -framework WebKit "$HERE/probe-breaks.m" -o "$KIT/probe" || exit 1
python3 -m http.server --bind 127.0.0.1 --directory "$KIT/web" 8123 > /dev/null 2>&1 &
server=$!
sleep 2
"$KIT/probe" http://127.0.0.1:8123/probe.html | tee "$OUT/results.txt"
kill "$server"
grep -q '^== ' "$OUT/results.txt"
