#!/bin/bash
# 調べ物：Info.plist の NSViewGestureRecognizerIsExclusive を外すと、macOS 27 で、押しても効かなくなるか（調べ終わったら消す）。
# 使い方：bash checks/probe-key.sh きめとく.app 出す所
set -u
plutil -remove NSViewGestureRecognizerIsExclusive "$1/Contents/Info.plist"
plutil -p "$1/Contents/Info.plist"
exec bash "$(dirname "$0")/probe-inside.sh" "$1" "$2"
