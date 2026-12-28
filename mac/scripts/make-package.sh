#!/bin/bash
# 使う人に渡す1つの zip（kimetoku-mac.zip）を作る：きめとく.app・スマホの APK・入れる係（install.sh）。
# 使い方：bash scripts/make-package.sh きめとく.app kimetoku-trial.apk 出す所
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
app=$1 apk=$2 out=$(mkdir -p "$3" && cd "$3" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir "$work/kimetoku-mac"
cp -R "$app" "$work/kimetoku-mac/きめとく.app"
cp "$apk" "$work/kimetoku-mac/kimetoku.apk"
cp "$HERE/install.sh" "$work/kimetoku-mac/"
rm -f "$out/kimetoku-mac.zip"
(cd "$work" && zip -qryX "$out/kimetoku-mac.zip" kimetoku-mac)
ls -l "$out/kimetoku-mac.zip"
