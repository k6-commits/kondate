#!/bin/bash
# 一時的な試し：GitHub の Mac にはじめから入っている、公証の付いたほかのアプリを配る形にして、本番のときの確かめ（disk.sh）を通す。
set -u
mkdir -p "$2/real"
OUT=$(cd "$2" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
GATE=com.apple.coreservices.uiagent
agent() { ps -axo pid,lstart,command | grep '[C]oreServicesUIAgent' || echo "（係はいない）"; }
echo "== 係"; agent
echo "== 係を起こし直す（kickstart）"; launchctl kickstart -k "gui/$(id -u)/com.apple.coreservices.uiagent"; echo "結果 $?"; sleep 2; agent
echo "== notarytool の使い方"; for c in submit store-credentials log; do xcrun notarytool $c --help 2>&1 | grep -E -- '--(keychain-profile|keychain|wait|timeout|output-format|apple-id|team-id|password) ' ; done
echo "== 公証の付いたアプリ"
for a in /Applications/*.app /Applications/[!X]*/*.app; do
  case $a in */Xcode*|*/Safari.app) continue ;; esac
  [ -d "$a" ] || continue
  size=$(du -sm "$a" | cut -f1)
  [ "$size" -lt 1500 ] && spctl -a -t exec -vv "$a" 2>&1 | grep -q 'Notarized Developer ID' && echo "$size $a"
done | sort -n | tee "$OUT/notarized.txt"
date
small=$(head -1 "$OUT/notarized.txt" | cut -d' ' -f2-)
echo "== 使うのは ${small}"
sed 's/-size 80m/-size 6g/' "$HERE/../scripts/release.sh" > "$HERE/../scripts/zz-release.sh"
SIGN=- KEYCHAIN= bash "$HERE/../scripts/zz-release.sh" "$small" "$OUT/real" || exit 1
codesign --remove-signature "$OUT/real/kimetoku.dmg"; codesign -dv "$OUT/real/kimetoku.dmg"
bash "$HERE/disk.sh" "$OUT/real/kimetoku.dmg" "$OUT/real"
echo "== 終わり"; agent
APP=$GATE true
rm -f "$OUT/real/kimetoku.dmg"
exit 0
