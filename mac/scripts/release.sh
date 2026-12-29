#!/bin/bash
# 署名したアプリ（build-app.sh を SIGN 付きで動かした物）を、配る形の kimetoku.dmg にする（Mac だけ。.github/workflows/mac-release.yml が動かす）。
# 使い方：SIGN=証明書の指紋 KEYCHAIN=鍵の入れ物 [NOTARY=しまった名前] bash scripts/release.sh きめとく.app 出す所
#
# NOTARY があれば、Apple の検査（公証）に出して、通った印をアプリと dmg の両方に付ける。なければ練習で、Apple には送らない。
set -euo pipefail
APP=$1
mkdir -p "$2"
OUT=$(cd "$2" && pwd)/kimetoku.dmg
HERE=$(cd "$(dirname "$0")" && pwd)
DISK=/Volumes/きめとく
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Apple に送って、結果を待つ。通らなければ、わけを出して終わる。
notarize() {
  # 通らなかったときも、下で、わけを出す。
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY" --keychain "$KEYCHAIN" --wait --timeout 40m --output-format json > "$work/answer.json" || true
  local id status
  id=$(/usr/bin/plutil -extract id raw "$work/answer.json")
  status=$(/usr/bin/plutil -extract status raw "$work/answer.json")
  echo "公証：$status"
  if [ "$status" != Accepted ]; then
    xcrun notarytool log "$id" --keychain-profile "$NOTARY" --keychain "$KEYCHAIN"
    return 1
  fi
}

# 作りかけの入れ物が、まだつながっているか。
attached() { [[ $(hdiutil info) == *"$work/open.dmg"* ]]; }

if [ -n "${NOTARY:-}" ]; then
  ditto -c -k --keepParent "$APP" "$work/app.zip"
  notarize "$work/app.zip"
  xcrun stapler staple "$APP"
fi

# 開くと、左にきめとく、右に「アプリケーション」が並ぶ。右へ移せば入る。うしろの絵（app/disk.png）は、scripts/make-icon.mjs で作る。
mkdir -p "$work/disk/.background"
ditto "$APP" "$work/disk/きめとく.app"
ln -s /Applications "$work/disk/アプリケーション"
sips -z 380 560 "$HERE/../app/disk.png" --out "$work/small.png" > /dev/null
sips -s dpiWidth 144 -s dpiHeight 144 "$HERE/../app/disk.png" --out "$work/large.png" > /dev/null
tiffutil -cathidpicheck "$work/small.png" "$work/large.png" -out "$work/disk/.background/disk.tiff"
hdiutil create -volname "$(basename "$DISK")" -srcfolder "$work/disk" -fs APFS -format UDRW -size 80m "$work/open.dmg"
[ ! -e "$DISK" ] || hdiutil detach "$DISK"
device=$(hdiutil attach "$work/open.dmg" -readwrite -noverify -noautoopen | awk 'NR == 1 { print $1 }')
# 窓の大きさと並べ方は、Finder に頼んで決めておく（osascript に渡す文は、文字化けしないように英数字だけにする）。
osascript - "$(basename "$DISK")" << 'EOF'
on run {theName}
  tell application "Finder"
    tell disk theName
      open
      set theWindow to container window
      set current view of theWindow to icon view
      set toolbar visible of theWindow to false
      set statusbar visible of theWindow to false
      set bounds of theWindow to {240, 160, 800, 568}
      set theOptions to icon view options of theWindow
      set arrangement of theOptions to not arranged
      set icon size of theOptions to 112
      set text size of theOptions to 14
      set background picture of theOptions to file ".background:disk.tiff"
      repeat with anItem in (get items)
        if name extension of anItem is "app" then
          set position of anItem to {150, 190}
        else
          set position of anItem to {410, 190}
        end if
      end repeat
      update without registering applications
      delay 2
      close
    end tell
  end tell
end run
EOF
sync
# Finder などがまだ中を見ていると、1回では切り離せない（名前は先に消えるので、番号で頼む）。待ってもだめなら、無理に切り離す。
for wait in 0 2 4 8 16; do
  attached || break
  sleep "$wait"
  hdiutil detach "$device" > /dev/null 2>&1 || true
done
! attached || hdiutil detach "$device" -force > /dev/null
rm -f "$OUT"
hdiutil convert "$work/open.dmg" -format UDZO -imagekey zlib-level=9 -o "$OUT"
stamp=--timestamp
[ -n "${NOTARY:-}" ] || stamp=--timestamp=none
codesign --force $stamp --sign "$SIGN" "$OUT"
if [ -n "${NOTARY:-}" ]; then
  notarize "$OUT"
  xcrun stapler staple "$OUT"
  # 受け取った人の Mac と同じ見方で、確かめる（署名の名前が記録に出ないように、結果の行だけを見る）。
  spctl -a -vv -t open --context context:primary-signature "$OUT" 2>&1 | grep -F 'source=Notarized Developer ID'
  spctl -a -vv "$APP" 2>&1 | grep -F 'source=Notarized Developer ID'
fi
ls -l "$OUT"
