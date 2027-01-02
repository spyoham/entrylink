#!/bin/bash
# Mac: 두 번 누르면 엔트리링크 서버를 내 Cloudflare 계정에 올린다(하는 일은 server/easy.sh)
printf '\033]0;엔트리링크 서버 올리기\007'
cd "$(dirname "$0")" || exit 1
if [ -f server/easy.sh ]; then
  bash server/easy.sh
else
  echo 'server 폴더를 찾지 못했어요. 받은 ZIP의 압축을 풀고, 푼 폴더 안에서 실행해 주세요.'
fi
echo
read -r -p 'Enter를 누르면 끝납니다. ' _
exit 0
