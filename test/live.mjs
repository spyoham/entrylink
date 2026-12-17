// 실제로 올린 서버를 시험한다: node live.mjs [사람 수] [몇 초] [조각.json …]
// 주소와 열쇠는 server/MY-KEY.txt(npm run setup이 만든 것)에서 읽고 화면에 찍지 않는다. "시험팀"을 만들고 끝나면 지운다. 다른 팀은 건드리지 않는다.
// SKIP=1이면 세 명 시험을 건너뛰고, JOIN=12면 큰 작품에 12명이 한꺼번에 더 들어온다. 도중에 꺼지면 다음에 켤 때 남은 시험팀부터 지운다. 하루 무료 한도를 조금 쓴다(39명 60초에 1%쯤).
import fs from 'node:fs'; import path from 'node:path';
import { T, U, I, S, M, Raw, User, create, project, blk, num, thread, sleep, until } from './lib.mjs';
const HERE = import.meta.dirname, LEFT = path.join(HERE, 'shots/live-left.json'), ORIGIN = 'https://playentry.org', TEAM = '시험팀';
const people = +(process.argv[2] || 39), secs = +(process.argv[3] || 60), files = process.argv.slice(4); process.argv[2] = undefined;
const found = /^\s*https:\/\/(\S+?)\/#([0-9A-Za-z_-]{24,})\s*$/m.exec(fs.readFileSync(path.join(HERE, '../server/MY-KEY.txt'), 'utf8'));
if (!found) { console.log('server/MY-KEY.txt에 만들기 주소가 없어요. 먼저 server 폴더에서 npm run setup을 해 주세요.'); process.exit(1); }
const [, host, KEY] = found, count = { sent: 0, got: 0, opens: 0, closes: {} };
const WS = class extends WebSocket {
  constructor(u) { super(u, { headers: { origin: ORIGIN } }); count.opens++; this.addEventListener('message', e => { count.got += e.data.length; }); this.addEventListener('close', e => { count.closes[e.code] = (count.closes[e.code] || 0) + 1; }); }
  send(s) { if (s !== 'ping') count.sent++; super.send(s); }
};
// 도중에 무슨 일이 있어도 지울 수 있게, 만들자마자 팀장의 열쇠를 이 컴퓨터에 적어 둔다
const keys = new Map(), note = async (id, pub) => { fs.mkdirSync(path.dirname(LEFT), { recursive: true }); fs.writeFileSync(LEFT, S([{ id, pub, jwk: keys.get(pub) }])); };
const KIND = [{ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']]; I.newKey = async () => { const k = await crypto.subtle.generateKey(...KIND), pub = U.b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))); keys.set(pub, await crypto.subtle.exportKey('jwk', k.privateKey)); return { pub, priv: k.privateKey }; };
const net = { host, WS, make: async (pub, name, team) => { const id = await create({ host, key: KEY }, { pub, name, team }, (u, o) => fetch(u, { ...o, headers: { ...o.headers, origin: ORIGIN } })); await note(id, pub); return id; } };
for (const k of Object.keys(T)) delete T[k]; // 끊김을 재는 시간을 실제 확장과 같게(시험용은 이 컴퓨터 안에서만 맞다)
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('  ok  ', n); } else { fail++; console.log('  FAIL', n, x === undefined ? '' : S(x).slice(0, 400)); } };
const ms = t => `${((Date.now() - t) / 1000).toFixed(1)}초`, same = us => us.every(u => S(u.ed.u) === S(us[0].ed.u)), quiet = us => us.every(u => !u.c.inflight && !u.c.dirtyKeys(u.ed.u).length) && same(us);
const add = (u, o, id) => u.ed.edit('code:' + o, t => [...t, thread(blk('x', [], [], id))]);
// 남은 시험팀 지우기: 적어 둔 열쇠로 들어가 지운다
async function sweep() {
  if (!fs.existsSync(LEFT)) return;
  for (const { id, pub, jwk } of JSON.parse(fs.readFileSync(LEFT, 'utf8'))) { const r = new Raw(net, id); await r.auth({ pub, priv: await crypto.subtle.importKey('jwk', jwk, KIND[0], false, ['sign']) }).catch(() => {}); const q = r.code ? null : await r.ask('delTeam', { name: TEAM }); console.log('남아 있던 시험팀', q && q.r ? '지움' : '이미 없음 ' + (r.code || S(q))); r.close(); }
  fs.rmSync(LEFT);
}
async function team(units, f) {
  let t = Date.now(); const a = await User.boss(net, units), all = [a];
  try {
    await until(() => a.ready, '팀 만들기', 400000); ok(true, '팀 만들기 ' + ms(t)); await f(a, all);
  } catch (e) { ok(false, '멈춤: ' + e.message.slice(0, 300), { 상태: a.state, 번호: a.code, 닫힘: count.closes }); }
  // 지우기는 무슨 일이 있어도
  for (const u of all.slice(1)) await u.stop();
  for (let i = 0; i < 5 && a.code !== 4004; i++) { try { await until(() => a.ready || a.code === 4004, '지우려고 이어짐', 60000); await a.ask('delTeam', { name: TEAM }); } catch { /* 다시 */ } await until(() => a.code === 4004, '지워짐', 8000).catch(() => {}); }
  ok(a.code === 4004, '시험팀 지움', a.code); if (a.code === 4004) fs.rmSync(LEFT, { force: true }); await a.stop();
}
await sweep();
for (let i = 0, l = []; i < 5; i++) { const t = performance.now(); const r = await fetch(`https://${host}/`); l.push(Math.round(performance.now() - t)); if (i === 4) console.log('서버', (await r.text(), r.status), ' 가까운 곳', r.headers.get('cf-ray')?.split('-')[1], ' 첫 화면', l.join(' ') + 'ms'); else await r.text(); }

if (!process.env.SKIP) console.log('■ 세 명이 함께');
if (!process.env.SKIP) await team(project(), async (a, all) => {
  const b = await a.friend('나'), v = await a.friend('보기', 'viewer'); all.push(b, v);
  const l = []; for (let i = 0; i < 12; i++) { const t = Date.now(), [x, y] = i % 2 ? [a, b] : [b, a]; add(x, 'o0', 'E' + i); await until(() => y.ed.u['code:o0'].includes(`"E${i}"`), '닿음'); l.push(Date.now() - t); await sleep(400); }
  l.sort((x, y) => x - y); ok(true, `편집이 상대에게: 가운데 ${l[6]}ms, 가장 늦은 것 ${l[11]}ms`);
  add(a, 'o1', 'SA'); add(b, 'o1', 'SB'); await until(() => quiet(all), '같아짐'); ok(['SA', 'SB'].every(x => v.ed.u['code:o1'].includes(`"${x}"`)), '같은 때 같은 오브젝트를 고쳐도 둘 다 남음');
  add(v, 'o0', 'NO'); await sleep(1500); ok(!a.ed.u['code:o0'].includes('"NO"') && !v.ed.u['code:o0'].includes('"NO"'), '보기 권한은 못 고치고 화면이 되돌아옴');
  await a.ask('lock', { br: 'main', target: 'obj:o1', on: true }); await sleep(500); add(b, 'o1', 'LK'); await sleep(1500); ok(!a.ed.u['code:o1'].includes('"LK"') && b.denied.length > 0, '남이 잠근 것은 못 고침'); await a.ask('lock', { br: 'main', target: 'obj:o1', on: false });
  await b.ask('commit', { br: 'main', m: '하나' }); await b.ask('branch', { name: '점프', from: 'main' }); await b.go('점프'); add(b, 'o0', 'BR'); await until(() => !b.c.inflight && !b.c.dirtyKeys(b.ed.u).length, '보냄'); await sleep(600); ok(!a.ed.u['code:o0'].includes('"BR"'), '브랜치의 편집은 main에 안 보임');
  const pr = await b.ask('prOpen', { title: 't', from: '점프', to: 'main' }); await a.ask('setApprovals', { n: 1 }).catch(() => {}); await a.ask('prReview', { id: pr, v: 'ok', head: await a.seen('점프') }); await a.ask('merge', { from: '점프', to: 'main', pr }); await b.go('main'); await until(() => quiet(all), '같아짐'); ok(a.ed.u['code:o0'].includes('"BR"'), 'PR 승인·병합');
  const h = a.repo.history(a.head(), 20), first = h.at(-1).id; await a.ask('restore', { br: 'main', commit: first }); await until(() => quiet(all) && !a.ed.u['code:o0'].includes('"E1"'), '되돌림'); ok(true, '처음 커밋으로 되돌리기');
  const n0 = all.map(u => u.net.n).join(); console.log('       40초 조용히 있기(서버가 잠들게)'); await sleep(40000); let t = Date.now(); add(b, 'o0', 'SLEEP'); await until(() => quiet(all) && a.ed.u['code:o0'].includes('"SLEEP"'), '깨어남', 30000); ok(all.map(u => u.net.n).join() === n0, `조용한 뒤 첫 편집 ${Date.now() - t}ms, 연결은 그대로`, count.closes);
  b.cut(); add(b, 'o0', 'OFF'); add(a, 'o1', 'ON'); await until(() => b.ready && quiet(all), '다시 이어짐', 60000); ok(a.ed.u['code:o0'].includes('"OFF"') && b.ed.u['code:o1'].includes('"ON"'), '끊긴 동안의 편집도 합쳐짐');
});

console.log(`■ ${people}명이 ${secs}초 동안`);
if (secs) await team(project(20), async (a, all) => {
  const { token } = await a.invite({ max: 99 }); let t0 = Date.now(); all.push(...await Promise.all(Array.from({ length: people - 1 }, (_, i) => a.with('팀원' + i, token)))); await until(() => all.every(u => u.ready), '모두 들어옴', 120000); ok(true, `${people}명 모두 들어오기 ${ms(t0)}`); await sleep(1500);
  const objs = JSON.parse(a.ed.u.objOrder), lat = [], opens = count.opens; let k = 0; count.sent = count.got = 0; t0 = Date.now();
  await Promise.all(all.map(async (u, i) => { const o = objs[i % objs.length]; await sleep(Math.random() * 2000); while (Date.now() - t0 < secs * 1000) { const id = 'L' + k++, at = Date.now(), z = all[(i + 7) % all.length]; add(u, o, id); u.link?.send({ t: 'cur', c: { x: i, y: k } }); lat.push(until(() => z.ed.u['code:' + o].includes(`"${id}"`), '닿음 ' + id, 60000).then(() => Date.now() - at, () => null)); await sleep(1000); u.link?.send({ t: 'cur', c: { x: k, y: i } }); await sleep(600 + Math.random() * 800); } }));
  const s = (Date.now() - t0) / 1000, l = (await Promise.all(lat)), miss = l.filter(x => x === null).length; l.sort((x, y) => x - y); await until(() => quiet(all), '모두 같음', 90000);
  const text = S(a.ed.u); let lost = 0; for (let i = 0; i < k; i++) if (!text.includes(`"L${i}"`) && !text.includes(`\\"L${i}\\"`)) lost++;
  ok(!lost && !miss, `편집 ${k}개, 잃은 것 ${lost}, 상대에게 닿기까지 가운데 ${l[l.length >> 1]}ms / 95% ${l[Math.floor(l.length * 0.95)]}ms / 가장 늦은 것 ${l.at(-1)}ms`); ok(count.opens === opens, '아무도 안 끊김', count.closes);
  console.log(`       보낸 말 ${count.sent}개 → 요청 ${Math.round(count.sent / 20 / s * 3600).toLocaleString()}/시간, 서버가 보낸 양 ${(count.got / 1e6).toFixed(1)}MB`);
});

for (const f of files) {
  const units = JSON.parse(fs.readFileSync(f, 'utf8')), size = Object.values(units).reduce((n, v) => n + v.length, 0); console.log(`■ 큰 작품 ${path.basename(f)}: ${Math.round(size / 1e4)}만 글자, ${Object.keys(units).length}조각`);
  await team(units, async (a, all) => {
    const did = async (n, g) => { const t = Date.now(), c0 = S(count.closes); try { const r = await g(); ok(true, `${n} ${ms(t)}${S(count.closes) === c0 ? '' : ' (도중에 끊김 ' + S(count.closes) + ')'}`); return r; } catch (e) { ok(false, `${n} ${ms(t)}: ${e.message.slice(0, 200)}`, count.closes); return null; } };
    const b = await did('둘째 사람이 들어와 다 받기', async () => { const b = await a.with('나', (await a.invite()).token); all.push(b); await until(() => b.ready, '들어옴', 300000); return b; }); if (!b) return;
    const funcs = Object.keys(a.ed.u).filter(k => k.startsWith('func:')).sort((x, y) => a.ed.u[y].length - a.ed.u[x].length), grow = (u, k, n) => u.ed.edit(k, j => { const was = typeof j.content === 'string', c = was ? JSON.parse(j.content) : j.content; c.push([blk('move_direction', [num(n)])]); j.content = was ? S(c) : c; return j; }), sent = u => !u.c.inflight && !u.c.dirtyKeys(u.ed.u).length;
    await did(`가장 큰 함수(${Math.round(a.ed.u[funcs[0]].length / 1e4)}만 글자) 고치기`, async () => { grow(a, funcs[0], 1); await until(() => quiet(all), '닿음', 120000); });
    const c1 = await did('커밋', () => a.ask('commit', { br: 'main', m: '하나' }));
    await did('브랜치 만들어 옮기기', async () => { await b.ask('branch', { name: 'b', from: 'main' }); await b.go('b'); });
    await did('두 브랜치에서 함수 열 개씩 고치기', async () => { for (let i = 0; i < 10; i++) { grow(a, funcs[i], 10 + i); grow(b, funcs[i], 30 + i); } await until(() => sent(a) && sent(b), '보냄', 180000); });
    await did('병합', async () => { const r = await a.ask('merge', { from: 'b', to: 'main' }); if (r && r.conflicts) throw new Error('겹침 ' + r.conflicts.length); }); await did('돌아와서 같아짐', async () => { await b.go('main'); await until(() => quiet(all), '같아짐', 180000); });
    const h = a.repo.history(a.head(), 30); await did('처음으로 되돌리기', async () => { await a.ask('restore', { br: 'main', commit: h.at(-1).id }); await until(() => quiet(all), '같아짐', 180000); });
    if (c1) await did('다시 앞 커밋으로', async () => { await a.ask('restore', { br: 'main', commit: h[0].id }); await until(() => quiet(all), '같아짐', 180000); });
    if (process.env.JOIN) {
      const n = +process.env.JOIN, { token } = await a.invite({ max: 99 }), more = [];
      await did(n + '명이 한꺼번에 들어와 다 받기', async () => { more.push(...await Promise.all(Array.from({ length: n }, (_, i) => a.with('떼' + i, token)))); all.push(...more); await until(() => more.every(u => u.ready), '들어옴', 400000); });
      await did('그 상태에서 저마다 함수 고치기', async () => { all.forEach((u, i) => grow(u, funcs[i % funcs.length], 100 + i)); await until(() => all.every(sent) && all.every(u => S(u.ed.u[funcs[0]]) === S(a.ed.u[funcs[0]])) && quiet(all), '같아짐', 200000); });
    }
    await did('둘째 사람이 나갔다 다시 들어오기', async () => { await b.stop(); await b.start(); await until(() => b.ready && quiet(all), '들어옴', 180000); });
  });
}
console.log(`\n${pass} 통과, ${fail} 실패  (이은 횟수 ${count.opens}, 닫힘 ${S(count.closes)})`); process.exit(fail ? 1 : 0); void U; void M;
