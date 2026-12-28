#!/bin/bash
# 入れる係（scripts/install.sh）を試すための、Google の道具（adb）の偽物。スマホはつながない。
#   STATES="none unauthorized device"   見に行くたびに、次の状態を返す（最後の状態が続く）
#   SDK=36   Android の版の番号          INSTALL=Success   取り込みの答え
#   FAKE=フォルダ   呼ばれた命令を log に残し、何回見に行ったかを n に数える
echo "$*" >> "$FAKE/log"
case "$*" in
  devices)
    n=$(cat "$FAKE/n" 2> /dev/null || echo 0)
    echo $((n + 1)) > "$FAKE/n"
    read -r -a states <<< "${STATES:-device}"
    state=${states[$((n < ${#states[@]} ? n : ${#states[@]} - 1))]}
    echo "List of devices attached"
    [ "$state" = none ] || printf 'ABC123\t%s\n' "$state"
    echo
    ;;
  *ro.product.model*) printf 'Pixel 9a\r\n' ;;
  *ro.build.version.sdk*) printf '%s\r\n' "${SDK:-36}" ;;
  *install*)
    echo "Performing Streamed Install"
    echo "${INSTALL:-Success}"
    [ "${INSTALL:-Success}" = Success ]
    ;;
esac
