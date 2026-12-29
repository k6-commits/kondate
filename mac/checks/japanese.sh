#!/bin/bash
# GitHub の Mac を、使う人の Mac に近づける：日本語・日本時間にして、通知を画面に出す係を動かす（.github/workflows の mac.yml と mac-release.yml が動かす）。
# 自分の Mac では動かさない：Mac の設定を変える。
# 使い方：bash checks/japanese.sh 出す所   → 出す所の seen/ に、10秒ごとの画面を写し続ける（止まったときに、何が出ていたかを見るため）
set -u
OUT=$1
mkdir -p "$OUT/seen"
sudo systemsetup -settimezone Asia/Tokyo
sudo mdutil -a -i off > /dev/null # ファイル検索の索引づくりが、Mac を取り合うので止める
defaults write -g AppleLanguages -array ja
defaults write -g AppleLocale ja_JP
killall Dock Finder SystemUIServer
pkill -f CoreServicesUIAgent # 開いてよいかを聞く係。次に聞くときに、日本語で始まる
# 通知を画面に出す係は、GitHub の Mac では止めてある。
me=gui/$(id -u)
agent=$me/com.apple.notificationcenterui.agent
{
  launchctl enable "$agent"
  launchctl bootstrap "$me" /System/Library/LaunchAgents/com.apple.notificationcenterui.plist
  launchctl kickstart -k "$agent"
  sleep 3
  pgrep -lf -i notificationcenter
} > "$OUT/notification-center.txt" 2>&1
nohup bash -c 'while :; do screencapture -x -t jpg "$1/seen/$(date +%H%M%S).jpg"; sleep 10; done' - "$OUT" < /dev/null > /dev/null 2>&1 &
exit 0
