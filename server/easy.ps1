# 엔트리링크 서버를 내 Cloudflare 계정에 올린다(Windows). 위 폴더의 '서버 올리기.cmd'를 두 번 누르면 돈다.
# 하는 일: Node.js 확인(없으면 공식 판을 받아 검사값을 맞춰 봄) → 필요한 것 설치 → setup.mjs(로그인은 브라우저에서) → 만들기 주소 복사
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# 받는 Node.js와 그 검사값: https://nodejs.org/dist/v22.24.0/SHASUMS256.txt
$NODE_V = '22.24.0'
$NODE_SUM = @{ x64 = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'; arm64 = '05f458a6f16a9f035b1ee8e007416892b081fc3e3ce89f8f60feba99a8efae61' }
$base = Join-Path $env:LOCALAPPDATA 'entrylink'   # 받은 Node.js와 열쇠 사본을 두는 곳
$keys = Join-Path $base 'keys'

function Say($t) { Write-Host ''; Write-Host "▶ $t" -ForegroundColor Cyan }
function Stop-Here($t) { Write-Host ''; Write-Host "[멈춤] $t" -ForegroundColor Yellow; exit 1 }
function Test-Node($exe) { try { return [version]((& $exe -v) -replace '^v', '') -ge [version]'22.19.0' } catch { return $false } }

try {
  Set-Location -LiteralPath $PSScriptRoot
  Write-Host '엔트리링크 서버를 내 Cloudflare 계정(무료)에 올립니다.'
  Write-Host '필요한 것: Cloudflare 계정. 없으면 https://dash.cloudflare.com/sign-up 에서 만들고, 확인 메일의 링크를 꼭 누르세요.'

  Say '1/3 Node.js 확인'
  $node = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not ($node -and (Test-Node $node))) {
    if (-not [Environment]::Is64BitOperatingSystem) { Stop-Here '64비트 Windows에서만 됩니다.' }
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
    $name = "node-v$NODE_V-win-$arch"
    $dir = Join-Path $base $name
    if (-not (Test-Path -LiteralPath (Join-Path $dir 'node.exe'))) {
      Write-Host "Node.js가 없거나 옛 판이라 공식 사이트에서 받습니다(약 35MB, 설치하지 않고 $base 에 둡니다)..."
      New-Item -ItemType Directory -Force $base | Out-Null
      $zip = Join-Path $base "$name.zip"
      $part = Join-Path $base 'unpack'
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$NODE_V/$name.zip" -OutFile $zip
      if ((Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash -ne $NODE_SUM[$arch]) { Remove-Item -LiteralPath $zip; Stop-Here '받은 파일이 공식 파일과 달라서 지웠어요. 인터넷을 확인하고 다시 해 주세요.' }
      if (Test-Path -LiteralPath $part) { Remove-Item -LiteralPath $part -Recurse -Force }
      New-Item -ItemType Directory -Force $part | Out-Null
      Write-Host '푸는 중...'
      & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $part
      if ($LASTEXITCODE -ne 0) { Stop-Here '압축을 풀지 못했어요.' }
      if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
      Move-Item -LiteralPath (Join-Path $part $name) -Destination $dir
      Remove-Item -LiteralPath $part -Recurse -Force
      Remove-Item -LiteralPath $zip
    }
    $node = Join-Path $dir 'node.exe'
  }
  $env:PATH = (Split-Path $node) + ';' + $env:PATH
  Write-Host "Node.js $(& $node -v)"

  Say '2/3 필요한 것 설치 (처음에는 몇 분 걸려요)'
  $want = (Get-Content -Raw -Encoding UTF8 package.json | ConvertFrom-Json).devDependencies.wrangler
  $mark = 'node_modules\.entrylink-ok'   # 설치를 끝까지 한 뒤에 적는다: 중간에 끊긴 폴더는 다시 설치
  $have = if (Test-Path $mark) { (Get-Content -Raw $mark).Trim() } else { '' }
  if ($have -ne $want) {
    $npm = Join-Path (Split-Path $node) 'node_modules\npm\bin\npm-cli.js'
    if (Test-Path -LiteralPath $npm) { & $node $npm ci --ignore-scripts --no-audit --no-fund --loglevel=error } else { & npm.cmd ci --ignore-scripts --no-audit --no-fund --loglevel=error }
    if ($LASTEXITCODE -ne 0) { Stop-Here '설치하지 못했어요. 인터넷을 확인하고 다시 해 주세요.' }
    Set-Content -LiteralPath $mark -Value $want -Encoding ascii
  } else { Write-Host '이미 있어요.' }

  Say '3/3 서버 올리기'
  # 전에 이 컴퓨터에서 올렸으면 같은 열쇠를 쓴다(새 판 ZIP을 다른 폴더에 풀어도 만들기 주소가 그대로)
  foreach ($f in 'MY-KEY.txt', 'ADMIN-KEY.txt') { if (-not (Test-Path $f) -and (Test-Path -LiteralPath (Join-Path $keys $f))) { Copy-Item -LiteralPath (Join-Path $keys $f) -Destination $f } }
  if (-not (Test-Path 'MY-KEY.txt')) {
    Write-Host '이 컴퓨터에서 처음 올립니다. 브라우저가 열리면 Cloudflare에 로그인하고 [Allow(허용)]를 누르세요.'
    Write-Host '처음 쓰는 계정이면 주소 이름(○○.workers.dev)을 묻습니다. 초대 링크에 보이니 실명·학교 이름은 피하세요.'
    Write-Host '※ 확장의 [서버 만들기]로 이미 만든 서버가 있으면 이 창을 닫고 확장에서 [새 판으로 바꾸기]를 하세요. 여기서 올리면 만들기 주소가 바뀝니다.' -ForegroundColor Yellow
    Read-Host '계속하려면 Enter' | Out-Null
  }
  & $node setup.mjs
  if ($LASTEXITCODE -ne 0) { Stop-Here '서버를 올리지 못했어요. 위의 글을 확인하고 다시 실행해 주세요. 처음 만든 계정이면 확인 메일의 링크를 눌렀는지 보세요.' }

  New-Item -ItemType Directory -Force $keys | Out-Null
  foreach ($f in 'MY-KEY.txt', 'ADMIN-KEY.txt') { if (Test-Path $f) { Copy-Item -LiteralPath $f -Destination (Join-Path $keys $f) -Force } }
  $m = [regex]::Match((Get-Content -Raw -Encoding UTF8 'MY-KEY.txt'), 'https?://[^\s/]+/#[0-9A-Za-z_-]{24,}')
  if ($m.Success) {
    try { Set-Clipboard -Value $m.Value; Write-Host ''; Write-Host '✔ 만들기 주소를 복사했어요. 엔트리링크의 [만들기 주소] 칸에 Ctrl+V로 붙여 넣으세요.' -ForegroundColor Green } catch { Write-Host '만들기 주소는 위의 글이나 server\MY-KEY.txt 에서 복사하세요.' }
    Write-Host '이 주소는 비밀번호입니다. 팀을 만들 사람에게만 주고, 팀원에게는 초대 링크를 보내세요.'
  }
  Write-Host ''
  if ((Read-Host '여럿이 쓰는 컴퓨터(학교·PC방 등)인가요? y를 치면 Cloudflare에서 로그아웃하고 열쇠 사본을 지웁니다. 내 컴퓨터면 Enter') -match '^\s*[yYㅛ]') {
    & $node node_modules\wrangler\bin\wrangler.js logout
    if (Test-Path -LiteralPath $keys) { Remove-Item -LiteralPath $keys -Recurse -Force }
    Write-Host '로그아웃했어요. 이 폴더의 server\MY-KEY.txt 와 ADMIN-KEY.txt 는 USB 등에 옮겨 챙긴 뒤, 이 폴더를 지우세요.' -ForegroundColor Yellow
  }
  exit 0
} catch {
  Stop-Here $_.Exception.Message
}
