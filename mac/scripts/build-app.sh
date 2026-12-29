#!/bin/bash
# out/きめとく.app を組み立てる（Mac だけ。Xcode かコマンドラインツールの swiftc を使う）。先に npm run build で dist/ を作っておく。
#
# ふだんは、Apple の開発者の署名をしない（その場かぎりの署名）。ほかの Mac にブラウザなどで渡すと、はじめて開くときに止められる（README.md）。
# SIGN に、Apple の開発者の証明書（Developer ID Application）の名前か指紋を入れると、その証明書で署名する（配る形にするのは release.sh）。
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=out
APP="$OUT/きめとく.app"
MINIMUM=$(/usr/libexec/PlistBuddy -c 'Print LSMinimumSystemVersion' app/Info.plist)
VERSION=$(/usr/bin/plutil -extract version raw package.json)

rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# Apple のチップの Mac と、Intel の Mac の両方で動くようにする。
for arch in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -module-name Kimetoku -target "$arch-apple-macos$MINIMUM" app/*.swift -o "$OUT/kimetoku-$arch"
done
xcrun lipo -create "$OUT/kimetoku-arm64" "$OUT/kimetoku-x86_64" -output "$APP/Contents/MacOS/kimetoku"

cp app/Info.plist "$APP/Contents/Info.plist"
/usr/bin/plutil -replace CFBundleShortVersionString -string "$VERSION" "$APP/Contents/Info.plist"
cp -R dist "$APP/Contents/Resources/web"
cp app/AppIcon.icns "$APP/Contents/Resources/"
cp ../mobile/ios/App/App/timer.wav "$APP/Contents/Resources/"
cp -R ../mobile/public/licenses "$APP/Contents/Resources/"

/usr/bin/xattr -cr "$APP"
SIGN=${SIGN:--}
stamp=--timestamp
[ "$SIGN" != - ] || stamp=--timestamp=none
# --options runtime（Hardened Runtime）は、公証に要る。署名しないときも同じにして、どちらも同じ動きになるようにする。
/usr/bin/codesign --force --options runtime $stamp --sign "$SIGN" "$APP"
/usr/bin/codesign --verify --strict "$APP"
/usr/bin/plutil -lint "$APP/Contents/Info.plist"
/usr/bin/du -sh "$APP"
