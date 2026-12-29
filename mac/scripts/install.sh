#!/bin/bash
# きめとくを、この Mac のデスクトップに置く。続けて、ケーブルでつないだ Android のスマホにも入れる。
# 使う人に渡すフォルダ（きめとく.app・kimetoku.apk・これ。make-package.sh で作る）の中に置いて、ターミナルから動かす：
#   bash install.sh          Mac とスマホ
#   bash install.sh phone    スマホだけ
#
# Mac に置くとき、「インターネットから取ってきた」印は写さない（Apple の開発者の署名がないアプリは、印があると、はじめて開くときに止められる）。
# スマホに入れるときは、Google の道具（adb）を一時の場所に取ってきて使い、終わったら消す。スマホの中の、ほかの物にはさわらない。
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
MAC_ID=app.netlify.kimetoku.mac
PHONE_ID=app.netlify.kimetoku.trial
TOOLS_URL=https://dl.google.com/android/repository/platform-tools-latest-darwin.zip
TERMS_URL=https://developer.android.com/studio/terms

say() { printf '%s\n' "$*"; }
done_() { say "  ✓ $*"; }
stop() {
  say "  × $*"
  return 1
}
# older 13.2 13.3 … 1つめの版が、2つめより古いか。
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n | head -1)" = "$1" ]; }

# ---------------------------------------------------------------- この Mac

# info 物.app 名前 … アプリの情報（Info.plist）を1つ読む。
info() { /usr/libexec/PlistBuddy -c "Print $2" "$1/Contents/Info.plist" 2> /dev/null; }

mac() {
  local from=$HERE/きめとく.app to=$HOME/Desktop/きめとく.app needs waited=0
  say "［1］この Mac"
  if ! needs=$(info "$from" LSMinimumSystemVersion); then
    stop "「きめとく」が、このフォルダの中に見つかりません。もう一度ダウンロードして、動かしてください。"
    return
  fi
  if older "$(sw_vers -productVersion)" "$needs"; then
    stop "この Mac の macOS は $(sw_vers -productVersion) です。きめとくは、macOS $needs からの Mac で動きます。"
    return
  fi
  if [ -e "$to" ]; then
    if [ "$(info "$to" CFBundleIdentifier)" != "$MAC_ID" ]; then
      stop "デスクトップに、同じ名前の別の物があります。名前を変えてから、もう一度動かしてください。"
      return
    fi
    # 前に入れた物と入れ替える（記録は別の所にあるので、残る）。開いていたら、閉じてもらってから。
    pkill -x kimetoku
    while pgrep -x kimetoku > /dev/null && [ $waited -lt 10 ]; do
      sleep 1
      waited=$((waited + 1))
    done
    rm -rf "$to"
  fi
  if ! ditto --noqtn "$from" "$to"; then
    stop "デスクトップに置けませんでした。［システム設定］→［プライバシーとセキュリティ］→［ファイルとフォルダ］で、ターミナルを許してから、もう一度動かしてください。"
    return
  fi
  open -g "$to" || return
  done_ "デスクトップに「きめとく」を置いて、開きました（このウインドウの後ろに出ます）。"
}

# ---------------------------------------------------------------- Android のスマホ

ADB=${ADB:-}
work=""
tidy() {
  # 自分で取ってきた道具だけを、止めて消す。
  if [ -n "$work" ]; then
    [ -x "$work/platform-tools/adb" ] && "$work/platform-tools/adb" kill-server > /dev/null 2>&1
    rm -rf "$work"
  fi
}
trap tidy EXIT

get_adb() {
  local own=$HOME/Library/Android/sdk/platform-tools/adb answer
  [ -n "$ADB" ] || ADB=$(command -v adb) || { [ -x "$own" ] && ADB=$own; }
  [ -n "$ADB" ] && return
  say "  スマホに入れるために、Google の道具（Platform-Tools）を取ってきます。終わったら消します。"
  say "  この道具を使う決まり： $TERMS_URL"
  # Return だけでは進まない（貼り付けたときの余分な改行で、同意したことにしない）。
  while :; do
    printf '  決まりに同意して進むなら y、スマホはあとにするなら n を押して、Return： '
    read -r answer || answer=n
    case $answer in
      y | Y | ｙ | Ｙ | yes | はい) break ;;
      n | N | ｎ | Ｎ | no | いいえ)
        say "  スマホは、あとで入れられます。ターミナルで： bash $(printf %q "$HERE/install.sh") phone"
        return 0
        ;;
    esac
  done
  work=$(mktemp -d) || return
  curl -fL --progress-bar -o "$work/tools.zip" "$TOOLS_URL" && unzip -q "$work/tools.zip" -d "$work" || {
    stop "道具を取ってこられませんでした。インターネットにつながっているかを見て、もう一度動かしてください。"
    return
  }
  ADB=$work/platform-tools/adb
}

# つながっているスマホを1つ見て、名前を serial に、状態を state に入れる：none（ない）・device（使える）・unauthorized（許しを待っている）など。
look() {
  local line
  # 使える物を先に。
  line=$("$ADB" devices 2> /dev/null | awk -F '\t' 'NF == 2 { print ($2 == "device" ? 0 : 1), $1, $2 }' | sort | head -1)
  read -r _ serial state <<< "$line"
  state=${state:-none}
}

phone() {
  say "［2］Android のスマホ"
  say "  はじめての1回だけ、スマホで「USB デバッグ」を入れます。"
  say "    1. ［設定］→［デバイス情報］→［ビルド番号］を、続けて7回押す"
  say "    2. ［設定］→［システム］→［開発者向けオプション］→［USB デバッグ］を入れる"
  say "    3. ケーブルで、この Mac につなぐ（Mac が「接続しますか？」と聞いたら［許可］）"
  say "  Galaxy は、1 が［端末情報］→［ソフトウェア情報］の中、2 が［設定］のいちばん下です。"
  say "  うまく入らないときは、［セキュリティおよびプライバシー］→［自動ブロッカー］を、いったん切ってください。"
  get_adb || return
  [ -n "$ADB" ] || return 0
  "$ADB" start-server > /dev/null 2>&1

  local serial state before="" waited=0 out name sdk
  while :; do
    look
    [ "$state" = device ] && break
    if [ "$state" != "$before" ]; then
      case $state in
        none) say "  スマホを待っています…（やめるときは、control と C を一緒に押します）" ;;
        unauthorized) say "  → スマホの画面に「USB デバッグを許可しますか？」と出ています。［許可］を押してください。" ;;
        *) say "  → スマホの画面のロックを開けて、待ってください（${state}）。" ;;
      esac
      before=$state
      waited=0
    fi
    waited=$((waited + 1))
    if [ "$state" = none ] && [ $waited = 40 ]; then
      say "  → まだ見つかりません。「USB デバッグ」が入っているか、充電だけのケーブルでないかを見て、つなぎ直してください。"
    fi
    sleep "${KIMETOKU_WAIT:-1}"
  done

  name=$("$ADB" -s "$serial" shell getprop ro.product.model < /dev/null | tr -d '\r')
  sdk=$("$ADB" -s "$serial" shell getprop ro.build.version.sdk < /dev/null | tr -d '\r')
  if [ "${sdk:-0}" -lt 26 ]; then
    stop "$name の Android は古くて、きめとくを入れられません（Android 8.0 から）。"
    return
  fi
  say "  ${name:-スマホ} が見つかりました。入れています…"
  say "  （スマホの画面に確認が出たら、［インストール］を押してください）"
  if out=$("$ADB" -s "$serial" install -r "$HERE/kimetoku.apk" < /dev/null 2>&1) && grep -q '^Success' <<< "$out"; then
    "$ADB" -s "$serial" shell monkey -p "$PHONE_ID" -c android.intent.category.LAUNCHER 1 < /dev/null > /dev/null 2>&1
    done_ "スマホに「きめとくβ」を入れて、開きました。"
    say "  「USB デバッグ」は、もう切ってかまいません。"
    return
  fi
  case $out in
    *USER_RESTRICTED*) stop "スマホの側で、断られました。［開発者向けオプション］の「USB 経由でインストール」を入れてから、もう一度動かしてください。" ;;
    *INSUFFICIENT_STORAGE*) stop "スマホの空きが足りません。" ;;
    *UPDATE_INCOMPATIBLE*) stop "別の作り方の「きめとくβ」が、もう入っています。記録を書き出してから、それを消して、もう一度動かしてください。" ;;
    *) stop "入れられませんでした。次の文を、そのままチャットに貼ってください： $(tail -1 <<< "$out")" ;;
  esac
}

say ""
say "きめとくを入れます。"
say ""
if [ "${1:-}" != phone ]; then
  mac
  say ""
fi
phone
result=$?
say ""
exit $result
