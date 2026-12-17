// 내 서버의 팀을 보고 지운다(서버를 올린 사람만). 관리 열쇠는 npm run setup이 ADMIN-KEY.txt에 적어 둔다
//   npm run teams                      팀 목록: 사람 수, 크기, 마지막으로 쓴 날, 오늘 쓴 양
//   npm run teams -- --delete <번호>   그 팀을 지움(번호는 목록에 나온 앞부분만 적어도 됨). 되살릴 수 없음
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import readline from 'node:readline/promises';
const FILE = path.join(path.dirname(url.fileURLToPath(import.meta.url)), 'ADMIN-KEY.txt'), stop = m => { console.error('\n[멈춤] ' + m); process.exit(1); };
const text = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '', base = /^주소: (https:\/\/[a-z0-9.-]+|http:\/\/localhost:\d+)\s*$/mi.exec(text)?.[1], key = /^열쇠: ([0-9A-Za-z_-]{24,})\s*$/m.exec(text)?.[1];
if (!base || !key) stop('관리 열쇠가 없어요. 먼저 npm run setup 을 해 주세요.');
async function call(o) {
  let r, j = null;
  try { r = await fetch(base + '/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, ...o }), redirect: 'error' }); } catch { stop('서버에 닿지 못했어요. 인터넷을 확인해 주세요. 하루 무료 한도가 찼다면 오전 9시에 다시 열려요.'); }
  try { j = await r.json(); } catch { /* Cloudflare의 오류 화면 */ }
  if (!r.ok || !j) stop(r.status === 404 && o.do === 'list' ? '서버가 옛 판이에요. npm run setup 을 해 주세요(방금 했다면 2~3분 뒤에 다시).' : (j && clean(j.e)) || `서버가 답하지 못했어요(${r.status}). 방금 서버를 올렸다면 2~3분 뒤에 다시 해 주세요. 계속 그러면 하루 무료 한도가 찼을 수 있어요(오전 9시에 다시 열려요).`);
  return j;
}
const clean = s => String(s ?? '').replace(/\p{C}/gu, '').slice(0, 60); // 팀 이름은 남이 적은 글이다. 명령창을 속이는 글자를 뺀다
const teams = []; for (let after = ''; after !== null;) { const j = await call({ do: 'list', after }); teams.push(...j.teams); after = j.next; }
const day = t => (t ? new Date(t).toLocaleDateString('ko-KR') : '-'), short = t => t.id.slice(0, 8);
const line = t => `  ${short(t)}  ${t.name === undefined ? '(읽지 못함)' : `${clean(t.name) || '(이름 없음)'} · ${t.people}명(지금 ${t.now}) · ${(t.size / 1e6).toFixed(1)}MB · 마지막 ${day(t.last)} · 오늘 하루 한도의 ${Math.round(t.part * 100)}%`}`;
const at = process.argv.indexOf('--delete');
if (at < 0) {
  console.log(teams.length ? `팀 ${teams.length}개 (오늘 많이 쓴 차례)\n` : '팀이 없어요.');
  for (const t of teams.sort((a, b) => (b.part || 0) - (a.part || 0))) console.log(line(t));
  console.log('\n지우려면: npm run teams -- --delete <번호>');
} else {
  const want = String(process.argv[at + 1] || '').toLowerCase(), hit = /^[0-9a-f]{6,32}$/.test(want) ? teams.filter(t => t.id.startsWith(want)) : [];
  if (hit.length !== 1) stop(hit.length ? '그 번호로 시작하는 팀이 여럿이에요. 번호를 더 길게 적어 주세요.' : '그런 번호의 팀이 없어요. npm run teams 로 번호를 확인해 주세요(여섯 글자 이상).');
  console.log(line(hit[0]) + '\n\n이 팀의 작품·커밋·팀원이 서버에서 모두 지워지고 되살릴 수 없어요.');
  const io = readline.createInterface({ input: process.stdin, output: process.stdout }), said = (await Promise.race([io.question("정말 지우려면 '지우기'라고 치세요: ").catch(() => ''), new Promise(go => io.once('close', () => go('')))])).trim(); io.close();
  if (said !== '지우기') stop('지우지 않았어요.');
  await call({ do: 'del', id: hit[0].id }); console.log('지웠어요.');
}
