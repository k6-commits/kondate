#!/bin/bash
# 渡す zip（scripts/make-package.sh）を、使う人と同じ手順で入れてみる（GitHub の .github/workflows/mac.yml が動かす。Mac だけ）。
# ブラウザで受け取ったときと同じ「インターネットから取ってきた」印を zip に付けて、README.md の1行を、そのまま貼り付けたように動かす。
# スマホの分は、Google の道具の偽物（adb-stand-in.sh）で。本物の Android で試すのは .github/workflows/mobile-android.yml。
#
# 使い方：bash checks/installer.sh kimetoku-mac-番号.zip 出す所（出す所の installer.txt に、OK か NG で始まる行を残す）
set -u
ZIP=$1
mkdir -p "$2"
OUT=$(cd "$2" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
APP=/Applications/きめとく.app
ICON=$HOME/Desktop/きめとく
LINE=$(grep -m1 '^cd ~/Downloads .*/install\.sh$' "$HERE/../README.md")
NAME=${LINE##* }
GOT=$HOME/Downloads/${NAME%/install.sh}
FAKE=$(mktemp -d)
export FAKE
: > "$OUT/installer.txt"
bad=0

say() { echo "$1" | tee -a "$OUT/installer.txt"; }
check() {
  local what=$1 said
  shift
  if said=$("$@" 2>&1); then
    [ -z "$said" ] || said="（${said}）"
    say "OK  $what$said"
  else
    say "NG  ${what}：$said"
    bad=$((bad + 1))
  fi
}
marked() { [ -n "$(xattr -r "$1" 2> /dev/null | grep com.apple.quarantine)" ]; }
unmarked() { ! marked "$1"; }
says() { grep -F -e "$2" "$1"; }
# paste 名前 [変数=値]… … README の1行を、ターミナル（zsh）に貼り付けたように動かす。
paste() {
  local name=$1
  shift
  rm -f "$FAKE/n" "$FAKE/log"
  (cd / && env KIMETOKU_WAIT=0.2 ADB="$HERE/adb-stand-in.sh" "$@" zsh -c "$LINE") > "$OUT/installer-$name.txt" 2>&1 < /dev/null
}
receive() {
  mkdir -p "$HOME/Downloads"
  rm -rf "$GOT"
  cp "$ZIP" "$GOT.zip"
  xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$GOT.zip"
}
chmod +x "$HERE/adb-stand-in.sh"

echo "== 受け取った zip を、ブラウザ（Safari）やダブルクリックで開いた人"
receive
open -a "Archive Utility" "$GOT.zip"
for _ in $(seq 60); do [ -f "$GOT/きめとく.app/Contents/_CodeSignature/CodeResources" ] && break || sleep 0.5; done
sleep 2
ls -la "$HOME/Downloads" "$GOT" | tee -a "$OUT/installer.txt"
check "名前が化けずに開く" test -x "$GOT/きめとく.app/Contents/MacOS/kimetoku"
check "取ってきた印が付いている（試しになっている）" marked "$GOT/きめとく.app"
say "    そのまま開こうとすると：$(spctl -a -vv "$GOT/きめとく.app" 2>&1 | tr '\n' ' ')"
check "貼り付けた1行が、最後まで動く" paste first STATES="none none offline unauthorized device"
check "「アプリケーション」にある" test -x "$APP/Contents/MacOS/kimetoku"
check "取ってきた印は写っていない" unmarked "$APP"
check "署名は壊れていない" codesign --verify --strict "$APP"
check "デスクトップのアイコンは、そこにつながっている" test "$(readlink "$ICON")" = "$APP"
sleep 3
first=$(pgrep -x kimetoku)
check "開いている" test -n "$first"
check "画面のロックを開けるように頼む" says "$OUT/installer-first.txt" 'ロックを開けて、待ってください（offline）'
check "スマホの許しを頼む" says "$OUT/installer-first.txt" 'USB デバッグを許可しますか？'
check "スマホに入れて、開く" says "$FAKE/log" "install -r $GOT/kimetoku.apk"
check "スマホで開く" says "$FAKE/log" 'monkey -p app.netlify.kimetoku.trial'
screencapture -x "$OUT/installer-desktop.png"

echo "== zip のまま残るブラウザ（Chrome など）の人が、もう一度入れる（きめとくは開いたまま）"
receive
check "貼り付けた1行が、最後まで動く" paste again STATES=device
sleep 3
second=$(pgrep -x kimetoku)
check "新しいほうが開いている" test -n "$second" -a "$first" != "$second"
check "取ってきた印は写っていない" unmarked "$APP"

echo "== 開いたままのきめとくが、返事をしないとき"
first=$(pgrep -x kimetoku)
pkill -STOP -x kimetoku
check "貼り付けた1行が、最後まで動く" paste stuck STATES=device
sleep 3
second=$(pgrep -x kimetoku)
check "新しいほうが開いている" test -n "$second" -a "$first" != "$second"

echo "== デスクトップのアイコンから開く"
pkill -x kimetoku
sleep 3
check "閉じている" test -z "$(pgrep -x kimetoku)"
open "$ICON"
sleep 3
check "アイコンから開く" pgrep -x kimetoku
check "開いたのは「アプリケーション」のほう" pgrep -f "^$APP/Contents/MacOS/kimetoku"

echo "== うまくいかないとき"
pkill -x kimetoku
sleep 3
mv "$APP" "$FAKE/keep.app"
mkdir "$APP"
echo 大事な物 > "$APP/memo.txt"
paste other STATES=device
check "同じ名前の別の物は、消さない" test -f "$APP/memo.txt"
check "そのことを伝える" says "$OUT/installer-other.txt" '同じ名前の別の物'
rm -rf "$APP"
mv "$FAKE/keep.app" "$APP"
rm "$ICON"
mkdir "$ICON"
echo 大事な物 > "$ICON/memo.txt"
paste desk STATES=device
check "デスクトップの、同じ名前の別の物も、消さない" test -f "$ICON/memo.txt" -a ! -e "$ICON/きめとく.app"
check "そのことを伝える" says "$OUT/installer-desk.txt" 'アイコンは置きませんでした'
rm -rf "$ICON"
ln -s "$APP" "$ICON"
paste refused STATES=device INSTALL='Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]'
check "スマホが断ったことを伝える" says "$OUT/installer-refused.txt" 'スマホの側で、断られました'

echo "== Google の道具がない Mac"
# この Mac（GitHub の）に置いてある道具を、見えなくする。
[ -d "$HOME/Library/Android/sdk/platform-tools" ] && mv "$HOME/Library/Android/sdk/platform-tools" "$FAKE/tools"
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
echo n | bash "$GOT/install.sh" phone > "$OUT/installer-later.txt" 2>&1
check "あとにできる" says "$OUT/installer-later.txt" 'スマホは、あとで入れられます'
tools() { find "$(getconf DARWIN_USER_TEMP_DIR)" "${TMPDIR:-/tmp}" -maxdepth 2 -name platform-tools 2> /dev/null; }
(printf '\ny\n'; sleep 40) | bash "$GOT/install.sh" phone > "$OUT/installer-download.txt" 2>&1 &
for _ in $(seq 60); do grep -q 'スマホを待っています' "$OUT/installer-download.txt" && break || sleep 0.5; done
check "取ってきて、スマホを待つ" says "$OUT/installer-download.txt" 'スマホを待っています'
check "取ってきた道具が動いている" pgrep -x adb
check "道具は、一時の場所にある" test -n "$(tools)"
pkill -f "$GOT/install.sh"
sleep 3
check "やめたら、道具を止める" test -z "$(pgrep -x adb)"
check "やめたら、道具を消す" test -z "$(tools)"
[ -d "$FAKE/tools" ] && mv "$FAKE/tools" "$HOME/Library/Android/sdk/platform-tools"

say "NG は $bad"
[ "$bad" = 0 ]
