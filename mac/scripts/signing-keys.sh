#!/bin/bash
# GitHub の Mac で、しまってある1つの値（シークレットの MAC_SIGNING。signing-setup.sh が作る）から、署名と公証の用意をする。
# 次の手順が使う SIGN（証明書の指紋）・KEYCHAIN（鍵の入れ物）・NOTARY（公証に使う名前）を、GITHUB_ENV に書く。
# 使い方：MAC_SIGNING=値 bash scripts/signing-keys.sh [practice]   practice は練習（Apple とやりとりしない）
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

printf %s "$MAC_SIGNING" | base64 -D | tar -xzf - -C "$work"
# このリポジトリの実行の記録は、だれでも見られる。名前・番号・メールアドレスも、出ないようにする。
for secret in lock name team account password; do echo "::add-mask::$(cat "$work/$secret")"; done
person=$(sed -E 's/^[^:]*: //; s/ \([A-Z0-9]+\)$//' "$work/name")
echo "::add-mask::$person"

KEYCHAIN=$RUNNER_TEMP/signing.keychain-db
door=$(openssl rand -hex 24)
echo "::add-mask::$door"
security create-keychain -p "$door" "$KEYCHAIN"
security set-keychain-settings -lut 21600 "$KEYCHAIN"
security unlock-keychain -p "$door" "$KEYCHAIN"
security import "$work/identity.p12" -f pkcs12 -P "$(cat "$work/lock")" -T /usr/bin/codesign -k "$KEYCHAIN" > /dev/null
# Apple の、間に入る証明書（https://www.apple.com/certificateauthority/）。
for ca in DeveloperIDG2CA DeveloperIDCA; do
  curl -fsSL --retry 3 -o "$work/$ca.cer" "https://www.apple.com/certificateauthority/$ca.cer"
  security import "$work/$ca.cer" -k "$KEYCHAIN" > /dev/null
done
security set-key-partition-list -S apple-tool:,apple: -s -k "$door" "$KEYCHAIN" > /dev/null
security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')

SIGN=$(openssl pkcs12 -in "$work/identity.p12" -passin "file:$work/lock" -nokeys -clcerts 2> /dev/null | openssl x509 -noout -fingerprint -sha1 | sed 's/.*=//; s/://g')
echo "::add-mask::$SIGN"
{
  echo "SIGN=$SIGN"
  echo "KEYCHAIN=$KEYCHAIN"
} >> "$GITHUB_ENV"
if [ "${1:-}" != practice ]; then
  # ここで Apple に確かめるので、パスワードが違えば、組み立てる前にわかる。
  xcrun notarytool store-credentials kimetoku --apple-id "$(cat "$work/account")" --team-id "$(cat "$work/team")" --password "$(cat "$work/password")" --keychain "$KEYCHAIN"
  echo "NOTARY=kimetoku" >> "$GITHUB_ENV"
fi
echo "署名の用意ができました。"
