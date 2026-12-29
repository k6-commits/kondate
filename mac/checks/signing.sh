#!/bin/bash
# 署名の準備（scripts/signing-setup.sh）を、使う人の代わりに通してみて、GitHub に貼り付ける値を作る（Mac だけ。.github/workflows/mac-release.yml の練習が動かす）。
# Apple と GitHub のページは開かず、開くはずの所で代わりをする（その場で作った証明書を「ダウンロード」に置く・クリップボードの中身を受け取る）。
# 使い方：bash checks/signing.sh 出す所   → 出す所に、value（貼り付ける値）・value-new（同じ中身で、p12 が新しい openssl の形）・
#   ca.pem（練習の証明書を出した所）・setup.txt（画面に出た文）
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
OUT=$(cd "$1" && pwd)
export OUT
for tool in /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl "$(command -v openssl)"; do [ -x "$tool" ] && break; done
export OPENSSL=$tool
"$OPENSSL" req -x509 -newkey rsa:2048 -nodes -keyout "$OUT/ca.key" -out "$OUT/ca.pem" -days 30 -subj "/CN=Kimetoku Practice CA" \
  -addext keyUsage=critical,keyCertSign 2> /dev/null

mkdir -p "$OUT/bin" "$HOME/Downloads"
cat > "$OUT/bin/open" <<'STAND'
#!/bin/bash
echo "（開いたページ：${1}）"
# issue 種類 ファイルの名前 … 申し込みの紙の鍵に、Apple と同じ形の名前を付けた証明書。
issue() {
  "$OPENSSL" req -in "$HOME/Downloads/kimetoku.certSigningRequest" -noout -pubkey > "$OUT/public.pem"
  "$OPENSSL" req -new -newkey rsa:2048 -nodes -keyout /dev/null -out "$OUT/named.csr" -utf8 \
    -subj "/UID=ABCDE12345/CN=$1: 練習 太郎 (ABCDE12345)/OU=ABCDE12345/O=練習 太郎/C=JP"
  "$OPENSSL" x509 -req -in "$OUT/named.csr" -force_pubkey "$OUT/public.pem" -CA "$OUT/ca.pem" -CAkey "$OUT/ca.key" -CAcreateserial \
    -days 30 -outform der -out "$HOME/Downloads/$2.cer" \
    -extfile <(printf 'basicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n')
} 2> "$OUT/issue.txt"
case $1 in
  *developer.apple.com*)
    # はじめに、ちがう種類の証明書を作ってしまった人。
    issue "Apple Development" development
    (sleep 3; issue "Developer ID Application" developerID_application) &
    ;;
  *github.com*) pbpaste > "$OUT/value" ;;
esac
STAND
chmod +x "$OUT/bin/open"

# Return（証明書のページ）→ Return（パスワードのページ）→ メールアドレス（はじめは打ちまちがい）→ パスワード（はじめは、ふだんのパスワード）→ Return → Return
printf '%s\n' '' '' 'renshu' 'renshu@example.com' 'Himitsu2026' ' abcd-efgh-ijkl-mnop ' '' '' |
  PATH="$OUT/bin:$PATH" bash "$HERE/../scripts/signing-setup.sh" > "$OUT/setup.txt" 2>&1 || { cat "$OUT/setup.txt"; exit 1; }
cat "$OUT/setup.txt"
says() { grep -qF -e "$1" "$OUT/setup.txt" || { echo "NG  出ていない文：$1"; exit 1; }; }
says '受け取ったのは「Apple Development: 練習 太郎 (ABCDE12345)」でした。'
says '受け取りました：Developer ID Application: 練習 太郎 (ABCDE12345)'
says 'メールアドレスの形ではないようです。'
says 'Apple Account のパスワードは入れないでください。'
grep -qE 'Himitsu2026|abcd-efgh' "$OUT/setup.txt" && { echo "NG  パスワードが画面に出ている"; exit 1; }
[ -s "$OUT/value" ] && [ "$(wc -c < "$OUT/value")" -lt 48000 ] || { echo "NG  貼り付ける値がない・長すぎる"; exit 1; }
[ -z "$(pbpaste)" ] || { echo "NG  クリップボードに残っている"; exit 1; }
[ ! -e "$HOME/Library/Application Support/kimetoku-signing" ] || { echo "NG  作りかけの物が残っている"; exit 1; }
[ ! -e "$HOME/Downloads/kimetoku.certSigningRequest" ] || { echo "NG  申し込みの紙が残っている"; exit 1; }
rm -f "$HOME/Downloads/development.cer" "$HOME/Downloads/developerID_application.cer"
# 渡した zip（kimetoku-mac-2 まで）の準備は、先に見つかった openssl を使う。Homebrew などの新しい物なら、p12 が別の形になる。
mkdir "$OUT/new"
base64 --decode < "$OUT/value" | tar -xzf - -C "$OUT/new"
/usr/bin/openssl pkcs12 -in "$OUT/new/identity.p12" -passin "file:$OUT/new/lock" -nodes -out "$OUT/new/identity.pem" 2> /dev/null
"$OPENSSL" pkcs12 -export -in "$OUT/new/identity.pem" -passout "file:$OUT/new/lock" -out "$OUT/new/identity.p12"
tar -czf - -C "$OUT/new" identity.p12 lock name team account password | base64 | tr -d '\n' > "$OUT/value-new"
echo "OK  準備が通った（値は $(wc -c < "$OUT/value" | tr -d ' ') 文字）"
