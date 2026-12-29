#!/bin/bash
# きめとくを、ほかの人の Mac でもそのまま開けるように、Apple の署名と公証を付ける準備をする（使う人の Mac で、はじめの1回だけ）。
#   bash signing-setup.sh
#
# できるのは、GitHub の決まった場所（シークレット）に貼り付ける、1つの長い文字。中身は、署名の証明書と鍵、公証に使うアプリ用パスワード。
# 鍵は、この Mac で作る。文字は GitHub の画面に貼るだけで、ほかには送らない。あとは .github/workflows/mac-release.yml が、GitHub の Mac で使う。
# 途中でやめても、もう一度動かせば続きからできる（作りかけの物は $KEEP にあり、終わると消える）。
set -u

SECRET=MAC_SIGNING
KEEP=$HOME/Library/Application\ Support/kimetoku-signing
DOWNLOADS=$HOME/Downloads
REQUEST=$DOWNLOADS/kimetoku.certSigningRequest
CERTIFICATE_PAGE=https://developer.apple.com/account/resources/certificates/add
PASSWORD_PAGE=https://account.apple.com/account/manage
SECRET_PAGE=https://github.com/k6-commits/kondate/settings/secrets/actions/new
KIND='Developer ID Application'

# ほかの openssl が入っている Mac でも、標準の物を使う（できる物の形が変わらないように）。
openssl() { /usr/bin/openssl "$@"; }
say() { printf '%s\n' "$*"; }
done_() { say "  ✓ $*"; }
stop() {
  say "  × $*"
  exit 1
}
# ページを開く前に、読んでから進めるようにする。
ready() {
  printf '  %s' "$1"
  read -r _ || exit 1
}

umask 077
mkdir -p "$KEEP" && cd "$KEEP" || stop "準備の置き場が作れませんでした。"

say "きめとくを、ほかの人にも配れるようにする準備をします。"
say "いる物：Apple Developer Program の登録（登録した本人の Apple Account）と、GitHub の k6-commits へのサインイン。"
say ""
say "［1］Apple の証明書"
[ -s key.pem ] || openssl genrsa -out key.pem 2048 2> /dev/null || stop "鍵が作れませんでした。"
openssl req -new -key key.pem -subj /CN=kimetoku -out request.pem 2> /dev/null && cp request.pem "$REQUEST" || stop "「ダウンロード」に、申し込みの紙が置けませんでした。"

mine=$(openssl rsa -in key.pem -pubout 2> /dev/null)
# 受け取った証明書が、この鍵のものか。
fits() { [ "$(openssl x509 -inform der -in "$1" -noout -pubkey 2> /dev/null)" = "$mine" ]; }
subject() { openssl x509 -inform der -in "$1" -noout -subject -nameopt sep_multiline,utf8,lname 2> /dev/null; }
find_certificate() {
  local file name
  for file in "$KEEP/certificate.cer" "$DOWNLOADS"/*.cer; do
    [ -s "$file" ] && fits "$file" || continue
    name=$(subject "$file" | sed -n 's/^ *commonName=//p')
    case $name in
      "$KIND:"*)
        [ "$file" = "$KEEP/certificate.cer" ] || cp "$file" "$KEEP/certificate.cer"
        return 0
        ;;
      *) other=$name ;;
    esac
  done
  return 1
}

other=
if ! find_certificate; then
  say "  Apple のページで、次の順に押してください。"
  say "    1. 「${KIND}」を選んで［Continue］"
  say "       （「G2 Sub-CA」と「Previous Sub-CA」が出たら、G2 のほう）"
  say "    2. ［Choose File］→「ダウンロード」の中の kimetoku.certSigningRequest →［Continue］"
  say "    3. ［Download］"
  ready "Return を押すと、ページを開きます。"
  open "$CERTIFICATE_PAGE"
  say "  受け取るまで、ここで待っています。"
  told=
  until find_certificate; do
    if [ -n "$other" ] && [ "$other" != "$told" ]; then
      say "  受け取ったのは「${other}」でした。「${KIND}」を選んで、もう一度作ってください。"
      told=$other
    fi
    sleep 1
  done
fi
name=$(subject certificate.cer | sed -n 's/^ *commonName=//p')
team=$(subject certificate.cer | sed -n 's/^ *organizationalUnitName=//p')
[ -n "$team" ] || stop "証明書から、チームの番号が読めませんでした。"
rm -f "$REQUEST"
done_ "受け取りました：$name"
say "    きめとくを受け取った人は、この名前を見ることができます。"

say ""
say "［2］Apple のアプリ用パスワード（公証に使います。Apple Account のパスワードとは別の物です）"
say "  Apple のページにサインインして、次の順に押してください。"
say "    1. 「サインインとセキュリティ」→「アプリ用パスワード」"
say "    2. 「アプリ用パスワードを作成」→ 名前は kimetoku"
say "    3. 出てきた文字（xxxx-xxxx-xxxx-xxxx の形）をコピーして、ここに戻る"
ready "Return を押すと、ページを開きます。"
open "$PASSWORD_PAGE"
account=
while :; do
  printf '  Apple Account のメールアドレス： '
  read -r account || exit 1
  account=$(printf %s "$account" | tr -d '[:space:]')
  case $account in ?*@?*.?*) break ;; esac
  say "  メールアドレスの形ではないようです。"
done
while :; do
  printf '  アプリ用パスワード（貼り付けて Return。画面には出ません）： '
  read -rs password || exit 1
  say ""
  password=$(printf %s "$password" | tr -d '[:space:]')
  # ふだんのパスワードを、まちがって入れないように、形を確かめる。
  printf %s "$password" | grep -Eqx '[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}' && break
  say "  アプリ用パスワードの形（xxxx-xxxx-xxxx-xxxx）ではないようです。Apple Account のパスワードは入れないでください。"
done

say ""
say "［3］GitHub に入れる"
openssl rand -hex 24 > lock
openssl x509 -inform der -in certificate.cer -out certificate.pem &&
  openssl pkcs12 -export -inkey key.pem -in certificate.pem -name "$name" -passout file:lock -out identity.p12 || stop "証明書と鍵を、1つにまとめられませんでした。"
printf %s "$name" > name
printf %s "$team" > team
printf %s "$account" > account
printf %s "$password" > password
tar -czf - identity.p12 lock name team account password | base64 | tr -d '\n' | pbcopy || stop "クリップボードに入れられませんでした。"
say "  1つの長い文字にまとめて、クリップボードに入れました（ほかの所には貼らないでください。チャットにも）。"
say "  GitHub のページで、次のとおりに入れてください。"
say "    Name    $SECRET"
say "    Secret  貼り付け（⌘V）"
say "    →［Add secret］"
ready "Return を押すと、ページを開きます。"
open "$SECRET_PAGE"
ready "GitHub に入れ終わったら、Return を押してください（クリップボードと、作りかけの物を消します）。"
pbcopy < /dev/null
# 次に使えるように、証明書と鍵は、この Mac のキーチェーンにもしまっておく。
if security import identity.p12 -f pkcs12 -P "$(cat lock)" > /dev/null 2>&1; then
  cd / && rm -rf "$KEEP"
else
  rm -f lock identity.p12 account password
  say "  証明書と鍵を、キーチェーンにしまえなかったので、$KEEP に残しました。"
fi
say ""
say "できました。チャットに「署名の準備ができました」と書いてください。署名と公証の付いた「きめとく」を作ります。"
say "やめたくなったら：GitHub のページで $SECRET を消し、Apple の「アプリ用パスワード」で kimetoku を消してください。"
