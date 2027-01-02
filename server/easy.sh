#!/bin/bash
# 엔트리링크 서버를 내 Cloudflare 계정에 올린다(Mac). 위 폴더의 '서버 올리기.command'를 두 번 누르면 돈다. Windows는 easy.ps1.
# 하는 일: Node.js 확인(없으면 공식 판을 받아 검사값을 맞춰 봄) → 필요한 것 설치 → setup.mjs(로그인은 브라우저에서) → 만들기 주소 복사
# Mac에 처음부터 있는 bash 3.2와 도구만 쓴다.
set -u

# 받는 Node.js와 그 검사값: https://nodejs.org/dist/v22.24.0/SHASUMS256.txt
NODE_V='22.24.0'
SUM_arm64='3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b'
SUM_x64='c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741'
base="$HOME/Library/Application Support/entrylink"   # 받은 Node.js와 열쇠 사본을 두는 곳
keys="$base/keys"

say()  { printf '\n▶ %s\n' "$1"; }
stop() { printf '\n[멈춤] %s\n' "$1"; exit 1; }
node_ok() { "$1" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 19) ? 0 : 1)' 2>/dev/null; }

cd "$(dirname "$0")" || stop 'server 폴더를 열지 못했어요.'
echo '엔트리링크 서버를 내 Cloudflare 계정(무료)에 올립니다.'
echo '필요한 것: Cloudflare 계정. 없으면 https://dash.cloudflare.com/sign-up 에서 만들고, 확인 메일의 링크를 꼭 누르세요.'

IFS=. read -r major minor _ <<< "$(sw_vers -productVersion)"
if [ "$major" -lt 13 ] || { [ "$major" -eq 13 ] && [ "${minor:-0}" -lt 5 ]; }; then
  stop "macOS 13.5 이상이 필요해요(지금 $(sw_vers -productVersion)). 이 Mac에서는 엔트리링크 확장의 [서버 만들기]를 쓰세요."
fi

say '1/3 Node.js 확인'
node="$(command -v node || true)"
if [ -n "$node" ] && command -v npm >/dev/null 2>&1 && node_ok "$node"; then
  npm=(npm)
else
  # uname은 Rosetta 안에서 x86_64라고 답하므로 칩을 직접 묻는다
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then arch=arm64; want="$SUM_arm64"; else arch=x64; want="$SUM_x64"; fi
  name="node-v$NODE_V-darwin-$arch"
  dir="$base/$name"
  if [ ! -x "$dir/bin/node" ]; then
    echo "Node.js가 없거나 옛 판이라 공식 사이트에서 받습니다(약 50MB, 설치하지 않고 $base 에 둡니다)..."
    mkdir -p "$base" || stop "$base 폴더를 만들지 못했어요."
    tgz="$base/$name.tar.gz"
    part="$base/unpack"
    curl --fail --location --proto '=https' --progress-bar --output "$tgz" "https://nodejs.org/dist/v$NODE_V/$name.tar.gz" || stop 'Node.js를 받지 못했어요. 인터넷을 확인하고 다시 해 주세요.'
    got="$(shasum -a 256 "$tgz" | cut -d' ' -f1)"
    [ "$got" = "$want" ] || { rm -f "$tgz"; stop '받은 파일이 공식 파일과 달라서 지웠어요. 인터넷을 확인하고 다시 해 주세요.'; }
    echo '푸는 중...'
    rm -rf "$part" && mkdir -p "$part" && tar -xzf "$tgz" -C "$part" || stop '압축을 풀지 못했어요.'
    rm -rf "$dir" && mv "$part/$name" "$dir" || stop '압축을 풀지 못했어요.'
    rm -rf "$part" "$tgz"
  fi
  node="$dir/bin/node"
  npm=("$node" "$dir/lib/node_modules/npm/bin/npm-cli.js")
fi
export PATH="$(dirname "$node"):$PATH"
echo "Node.js $("$node" -v)"

say '2/3 필요한 것 설치 (처음에는 몇 분 걸려요)'
# 설치를 끝까지 한 뒤에 표시를 적는다: 중간에 끊겼거나 다른 컴퓨터에서 설치한 폴더는 다시 설치
want="$("$node" -p 'require("./package.json").devDependencies.wrangler + " " + process.platform + "-" + process.arch')"
mark='node_modules/.entrylink-ok'
if [ "$(cat "$mark" 2>/dev/null)" != "$want" ]; then
  "${npm[@]}" ci --ignore-scripts --no-audit --no-fund --loglevel=error || stop '설치하지 못했어요. 인터넷을 확인하고 다시 해 주세요.'
  printf '%s\n' "$want" > "$mark"
else
  echo '이미 있어요.'
fi

say '3/3 서버 올리기'
# 전에 이 컴퓨터에서 올렸으면 같은 열쇠를 쓴다(새 판 ZIP을 다른 폴더에 풀어도 만들기 주소가 그대로)
for f in MY-KEY.txt ADMIN-KEY.txt; do
  if [ ! -f "$f" ] && [ -f "$keys/$f" ]; then cp "$keys/$f" "$f"; fi
done
if [ ! -f MY-KEY.txt ]; then
  echo '이 컴퓨터에서 처음 올립니다. 브라우저가 열리면 Cloudflare에 로그인하고 [Allow(허용)]를 누르세요.'
  echo '처음 쓰는 계정이면 주소 이름(○○.workers.dev)을 묻습니다. 초대 링크에 보이니 실명·학교 이름은 피하세요.'
  echo "※ 확장의 [서버 만들기]로 이미 만든 서버가 있으면 이 창을 닫고 확장에서 [새 판으로 바꾸기]를 하세요. 여기서 올리면 만들기 주소가 바뀝니다."
  read -r -p '계속하려면 Enter ' _ || true
fi
"$node" setup.mjs || stop '서버를 올리지 못했어요. 위의 글을 확인하고 다시 실행해 주세요. 처음 만든 계정이면 확인 메일의 링크를 눌렀는지 보세요.'

# 열쇠 파일은 나만 읽게 하고 사본을 둔다
mkdir -p "$keys" && chmod 700 "$keys"
for f in MY-KEY.txt ADMIN-KEY.txt; do
  if [ -f "$f" ]; then chmod 600 "$f"; cp "$f" "$keys/$f" && chmod 600 "$keys/$f"; fi
done
addr="$(grep -Eo 'https?://[^[:space:]/]+/#[0-9A-Za-z_-]{24,}' MY-KEY.txt 2>/dev/null | head -n 1)"
if [ -n "$addr" ]; then
  if printf '%s' "$addr" | pbcopy; then
    printf '\n✔ 만들기 주소를 복사했어요. 엔트리링크의 [만들기 주소] 칸에 ⌘V로 붙여 넣으세요.\n'
  else
    echo '만들기 주소는 위의 글이나 server/MY-KEY.txt 에서 복사하세요.'
  fi
  echo '이 주소는 비밀번호입니다. 팀을 만들 사람에게만 주고, 팀원에게는 초대 링크를 보내세요.'
fi

echo
shared=''
read -r -p '여럿이 쓰는 컴퓨터(학교 등)인가요? y를 치면 Cloudflare에서 로그아웃하고 열쇠 사본을 지웁니다. 내 컴퓨터면 Enter ' shared || true
case "$shared" in
  y*|Y*|ㅛ*)
    "$node" node_modules/wrangler/bin/wrangler.js logout
    rm -rf "$keys"
    echo '로그아웃했어요. 이 폴더의 server/MY-KEY.txt 와 ADMIN-KEY.txt 는 USB 등에 옮겨 챙긴 뒤, 이 폴더를 지우세요.'
    ;;
esac
exit 0
