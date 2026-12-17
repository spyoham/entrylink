// 내 Cloudflare 계정에 엔트리링크 서버를 올린다: npm run setup     (다시 돌리면 새 판으로 바꿈, 만든 팀은 그대로)
//   npm run setup -- --new-key   만들기 열쇠와 관리 열쇠를 새것으로(전에 나눠 준 만들기 주소는 못 쓰게 됨, 만든 팀은 그대로)
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), KEYFILE = path.join(HERE, 'MY-KEY.txt'), ADMIN = path.join(HERE, 'ADMIN-KEY.txt'), CLI = path.join(HERE, 'node_modules/wrangler/bin/wrangler.js');
const stop = m => { console.error('\n[멈춤] ' + m); process.exit(1); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-setup-'));
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 이미 없음 */ } });
const wrangler = (args, o = {}) => spawnSync(process.execPath, [CLI, ...args], { cwd: HERE, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', ...o.env }, ...o.spawn });

if (!fs.existsSync(CLI)) stop('먼저 이 폴더에서 npm install 을 해 주세요.');
console.log('1. Cloudflare 로그인 확인');
const who = wrangler(['whoami', '--json'], { spawn: { stdio: ['ignore', 'pipe', 'pipe'] } });
let logged = false; try { logged = JSON.parse(who.stdout.toString()).loggedIn === true; } catch { /* 로그인 안 됨 */ }
if (!logged) { console.log('   브라우저가 열리면 내 Cloudflare 계정으로 로그인하고 허용을 눌러 주세요. 계정이 없으면 거기서 무료로 만들 수 있어요.'); if (wrangler(['login']).status !== 0) stop('로그인하지 못했어요. 다시 npm run setup 을 해 주세요.'); }

// 만들기 열쇠: 이 서버에 팀을 만들 수 있는 비밀번호. 이 컴퓨터의 MY-KEY.txt와 Cloudflare의 비밀 값에만 있다
const keep = file => { const had = fs.existsSync(file) && /^열쇠: ([0-9A-Za-z_-]{24,})\s*$/m.exec(fs.readFileSync(file, 'utf8')); return had && !process.argv.includes('--new-key') ? had[1] : randomBytes(24).toString('base64url'); };
const key = keep(KEYFILE), boss = keep(ADMIN); // boss: 관리 열쇠. 팀 목록을 보고 팀을 지울 수 있다(teams.mjs). 만들기 열쇠와 달리 남에게 줄 일이 없어 파일을 나눈다
const save = addr => { fs.writeFileSync(ADMIN, `엔트리링크 관리 열쇠 — 아무에게도 보내지 마세요. 이 열쇠를 아는 사람은 내 서버의 팀을 모두 지울 수 있어요. (npm run teams 가 씁니다)\n주소: ${addr ? addr.split('/#')[0] : '-'}\n열쇠: ${boss}\n`, { mode: 0o600 }); fs.writeFileSync(KEYFILE, `엔트리링크 만들기 주소 — 팀을 만들 사람에게만 보내세요. 이 주소를 아는 사람은 내 서버에 팀을 만들 수 있어요.\n${addr || '(서버를 올리지 못함: npm run setup 을 다시)'}\n\n열쇠: ${key}\n`, { mode: 0o600 }); };
save('');
console.log('2. 서버 올리기');
const secrets = path.join(tmp, 'secrets.json'), out = path.join(tmp, 'out.json');
fs.writeFileSync(secrets, JSON.stringify({ CREATE_KEY: key, ADMIN_KEY: boss }), { mode: 0o600 }); // 명령줄에 쓰면 다른 프로그램에 보인다
if (wrangler(['deploy', '--secrets-file', secrets], { env: { WRANGLER_OUTPUT_FILE_PATH: out } }).status !== 0) stop('서버를 올리지 못했어요. 위의 글을 확인해 주세요.\n  "verify your email address"가 보이면: Cloudflare가 보낸 확인 메일의 링크를 누른 뒤 npm run setup 을 다시 해 주세요.');
fs.rmSync(secrets);
const line = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)).find(x => x.type === 'deploy'), home = line && (line.targets || []).map(t => /^(https:\/\/|http:\/\/localhost)/.test(t) ? t : 'https://' + t).find(t => /^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(t));
if (!home) stop('서버는 올라갔는데 주소를 알아내지 못했어요. Cloudflare 화면에서 주소를 확인해 주세요. 열쇠는 MY-KEY.txt에 있어요.');
const base = home.replace(/\/$/, ''), addr = `${base}/#${key}`;
save(addr);

console.log('3. 서버 확인 (새 주소는 열리는 데 몇 분 걸리기도 해요)');
let state = 0;
for (let i = 0; i < 40 && state !== 400; i++) {
  if (i) await new Promise(r => setTimeout(r, i < 5 ? 1500 : 5000));
  // 열쇠가 맞으면 "팀장 열쇠 모양이 틀림"(400), 틀리면 403, 설정이 안 됐으면 503. 팀은 만들어지지 않는다
  try { state = (await fetch(base + '/new', { method: 'POST', headers: { origin: 'https://playentry.org', 'content-type': 'application/json' }, body: JSON.stringify({ key, pub: '-' }) })).status; } catch { state = 0; }
}
console.log(state === 400 ? '\n다 됐어요!' : `\n올리기는 끝났지만 아직 답을 확인하지 못했어요(${state || '연결 안 됨'}). 몇 분 뒤에 써 보세요.`);
console.log(`\n만들기 주소(팀을 만들 사람에게만, 공개된 곳에 올리지 마세요):\n\n  ${addr}\n\n확장에서 '팀 만들기'의 '만들기 주소' 칸에 붙여 넣으면 돼요. 팀원에게는 이 주소가 아니라 팀을 만든 뒤 나오는 초대장을 보내세요.\n같은 글이 ${KEYFILE} 에도 있어요.\n\n내 서버의 팀 목록을 보거나 지우려면: npm run teams`);
