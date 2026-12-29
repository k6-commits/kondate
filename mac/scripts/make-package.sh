#!/bin/bash
# 使う人に渡す1つの zip（kimetoku-mac.zip）を作る：きめとく.app・スマホの APK・入れる係（install.sh）・ほかの人に配るための準備（signing-setup.sh）。
# Mac でも Linux でも作れる。
# 使い方：bash scripts/make-package.sh きめとく.app kimetoku-trial.apk 出す所
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$3"
python3 -I - "$1" "$2" "$HERE" "$3/kimetoku-mac.zip" <<'EOF'
import os, sys, zipfile

app, apk, scripts, out = sys.argv[1:]
TOP = 'kimetoku-mac/'
if os.path.exists(out):
    os.remove(out)
# zipfile は、日本語の名前に「UTF-8」の印を付ける（どの開き方でも、名前が化けない）。動かしてよい印（実行権）も、そのまま入れる。
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for name in ['install.sh', 'signing-setup.sh']:
        z.write(os.path.join(scripts, name), TOP + name)
    z.write(apk, TOP + 'kimetoku.apk', zipfile.ZIP_STORED)
    for folder, folders, files in os.walk(app):
        folders.sort()
        inside = TOP + 'きめとく.app/' + ('' if os.path.samefile(folder, app) else os.path.relpath(folder, app) + '/')
        for name in sorted(files):
            path = os.path.join(folder, name)
            assert not os.path.islink(path), path
            z.write(path, inside + name)
EOF
ls -l "$3/kimetoku-mac.zip"
