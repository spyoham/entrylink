// 진짜 Cloudflare 실행기에서 하는 시험: node worker.mjs   (server 폴더에서 npm install을 먼저)
import { I, U, S, User, Raw, project, blk, thread, sleep, until, settled, ok, test, done } from './lib.mjs';
import { Real, ORIGIN, KEY } from './real.mjs';
const sv = new Real(); await sv.up();
const add = (u, o, id) => u.ed.edit('code:' + o, t => [...t, thread(blk('x', [], [], id))]);
const count = (u, o, id) => u.ed.u['code:' + o].split(`"${id}"`).length - 1;
const req = (p, o = {}) => fetch(`http://${sv.host}${p}`, { ...o, headers: { ...(o.origin === null ? {} : { origin: o.origin || ORIGIN }), ...o.headers } });
const newTeam = async (body, o = {}) => { const r = await req('/new', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...o }); return [r.status, await r.json().catch(() => null), r]; };
const pub = (await I.newKey()).pub;

await test('첫 화면은 이름과 판만, 없는 길은 404, 보안 머리글', async () => {
  const r = await req('/'); ok(S(await r.json()) === S({ name: 'entrylink', v: I.PROTOCOL }) && r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('cache-control') === 'no-store', '첫 화면');
  for (const p of ['/x', '/t/', '/t/zz', '/t/' + 'a'.repeat(33), '/.env', '/new/']) ok((await req(p)).status === 404, p);
});
await test('팀 만들기: 다른 사이트·틀린 열쇠·열쇠 없음·큰 글·깨진 글은 거절, 팀 수가 차면 거절', async () => {
  ok((await newTeam({ key: KEY, pub }, { origin: 'https://evil.test' }))[0] === 403 && (await newTeam({ key: KEY, pub }, { origin: null }))[0] === 403, '다른 사이트');
  const ev = await req('/new', { method: 'OPTIONS', origin: 'https://evil.test' }); ok(ev.status === 403 && !ev.headers.get('access-control-allow-origin'), '다른 사이트의 사전 확인');
  const pre = await req('/new', { method: 'OPTIONS' }); ok(pre.status === 204 && pre.headers.get('access-control-allow-origin') === ORIGIN, '사전 확인');
  for (const key of ['', KEY + 'x', KEY.slice(1), null, {}]) ok([400, 403].includes((await newTeam({ key, pub }))[0]), '틀린 열쇠 ' + key);
  ok((await newTeam({ key: KEY, pub: 'x' }))[0] === 400 && (await newTeam({ key: KEY + 'x', pub: 'x' }))[0] === 403, '팀장 열쇠 모양이 틀림(server/setup.mjs가 이것으로 확인함)');
  for (const x of ['{', '"' + 'x'.repeat(1e6) + '"', 'null', '']) ok((await newTeam(x))[0] === 403, '깨진 글 ' + x.slice(0, 5));
  ok((await req('/new')).status === 405, 'GET');
});
await test('웹소켓: 다른 사이트의 페이지나 Origin 없는 접속은 거절, 없는 팀은 4004', async () => {
  const id = U.rid(16), h = { upgrade: 'websocket', connection: 'Upgrade', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' };
  const { request } = await import('node:http');
  const go = headers => new Promise(r => { const q = request({ host: 'localhost', port: sv.port, path: '/t/' + id, headers: { ...h, ...headers } }); q.on('response', x => { x.resume(); r(x.statusCode); }); q.on('upgrade', (x, s) => { s.destroy(); r(101); }); q.on('error', () => r(0)); q.end(); });
  ok(await go({ origin: 'https://evil.test' }) === 403 && await go({}) === 403 && await go({ origin: 'https://playentry.org.evil.test' }) === 403 && await go({ origin: 'null' }) === 403, '거절'); ok(await go({ origin: ORIGIN }) === 101, '제 사이트');
  ok((await req('/t/' + id)).status === 426, '웹소켓이 아님');
  const x = new Raw(sv, id); await until(() => x.code, '끊김'); ok(x.code === 4004, '없는 팀', x.code);
});
const A = await User.boss(sv, project()); await until(() => A.ready, '팀장'); const B = await A.friend('나'), V = await A.friend('보기', 'viewer'), all = [A, B, V]; await settled(all); // 끝까지 쓰는 세 사람
await test('세 명이 함께 편집하고, 커밋·브랜치·PR·병합', async () => {
  add(A, 'o0', 'W1'); add(B, 'o0', 'W2'); add(B, 'o1', 'W3'); await settled(all); ok(count(V, 'o0', 'W1') + count(V, 'o0', 'W2') + count(V, 'o1', 'W3') === 3, '모두 들어감');
  add(V, 'o0', 'NO'); await until(() => V.denied.length, '거절'); await settled(all);
  await B.ask('branch', { name: '점프', from: 'main' }); await B.go('점프'); add(B, 'o2', 'W4'); await settled([B]);
  const pr = await B.ask('prOpen', { title: 't', from: '점프', to: 'main' }); await A.ask('prReview', { id: pr, v: 'ok', head: await A.seen('점프') }); ok((await B.ask('merge', { from: '점프', to: 'main', pr })).ok, '병합'); await B.go('main'); await settled(all); ok(count(V, 'o2', 'W4') === 1, '병합된 것');
});
await test('서명에 쓰는 서버 주소: 다른 주소로 한 서명은 거절', async () => {
  const x = new Raw(sv, A.id); await x.auth(A.me.key, { sign: { host: 'evil.test' } }); ok(x.code === 4001, '거절', x.code);
});
await test('10초 넘게 조용하면 서버가 잠들고, 연결은 그대로이며, 깨어나서 이어 감', async () => {
  B.link.send({ t: 'where', where: { object: 'o1' } }); await sleep(500); const b0 = (await sv.probe(A.id)).born, n0 = [A, B, V].map(u => u.net.n).join();
  for (const u of [A, B, V]) { clearInterval(u.net.pingT); } // 살아 있는지 묻는 것은 원래 서버를 깨우지 않지만, 시험은 아주 자주 묻게 되어 있다
  await sleep(14000);
  add(B, 'o0', 'SLEEP'); await settled([A, B, V]); const p = await sv.probe(A.id);
  ok(p.born > b0, '잠들었다 깨어남', [b0, p]); ok([A, B, V].every(u => u.state === 'on') && [A, B, V].map(u => u.net.n).join() === n0, '연결은 그대로'); ok(count(V, 'o0', 'SLEEP') === 1, '편집');
  ok([...A.guest.people.values()].some(x => x.mid === B.mid && x.where?.object === 'o1'), '보는 곳');
});
await test('서버 프로그램을 꺼 버렸다 켜도, 들어간 편집은 남고 끊긴 동안의 편집도 들어감', async () => {
  add(A, 'o0', 'K1'); await settled([A, B, V]); const was = S(A.ed.u);
  await sv.down(); await until(() => [A, B, V].every(u => !u.ready), '끊김'); add(B, 'o1', 'K2'); await sv.up();
  await until(() => [A, B, V].every(u => u.ready), '다시 이어짐', 30000); await settled([A, B, V], 20000); ok(count(A, 'o0', 'K1') === 1 && count(A, 'o1', 'K2') === 1, '편집'); ok(S(A.ed.u) !== was, '새 편집');
});
await test('저장에 실패하면 끊고, 저장된 데서 다시 시작해 편집이 한 번만 들어감', async () => {
  I.WHY[4013].wait = 300; await sv.probe(A.id, '&fail'); add(B, 'o0', 'FAIL'); await settled([A, B, V], 20000); await until(() => [A, B, V].every(u => u.ready) && count(A, 'o0', 'FAIL') === 1, '들어감', 20000); await settled([A, B, V]); ok(count(V, 'o0', 'FAIL') === 1, '한 번만');
});
await test('쓴 줄: 편집 100번에 실제로 몇 줄을 쓰는지(무료는 하루 10만)', async () => {
  const p0 = await sv.probe(A.id); let n = 0;
  for (; n < 100; n++) { B.ed.edit('code:o1', t => { t[0][1].params[0].params[0] = 'r' + n; return t; }); await until(() => !B.c.inflight && !B.c.dirtyKeys(B.ed.u).length, '보냄'); }
  const p1 = await sv.probe(A.id); console.log(`       편집 ${n}번 → ${p1.rows - p0.rows}줄, 커밋 하나 →`); const r = p1.rows; await A.ask('commit', { br: 'main', m: 'c' }); console.log(`       ${(await sv.probe(A.id)).rows - r}줄`); ok(p1.rows - p0.rows <= 130, '줄 수', [p0, p1]);
});
await test('내보내기·초대장 횟수·팀 지우기가 진짜 서버에서도 통함', async () => {
  const i = await A.invite({ max: 1 }), k = await I.newKey(), x = new Raw(sv, A.id); ok(await x.auth(k, { token: i.token }), '들어옴'); const y = new Raw(sv, A.id); await y.auth(await I.newKey(), { token: i.token }); ok(y.code === 4006, '횟수', y.code);
  await A.ask('setRole', { mid: x.mid, role: 'none' }); await until(() => x.code, '끊김'); ok(x.code === 4003, '내보냄', x.code);
  await A.ask('delTeam', { name: '시험팀' }); await until(() => A.code === 4004 && B.code === 4004, '끊김'); const z = new Raw(sv, A.id); await until(() => z.code, '없음'); ok(z.code === 4004, '없어진 팀', z.code); const p = await sv.probe(A.id); ok(p.b === 0 && p.r === 0, '비워짐', p);
});
const spare = [];
await test('팀 수 제한, 지우면 자리가 남', async () => {
  const keys = []; for (let i = 0; i < 6; i++) { const k = await I.newKey(), [s, j] = await newTeam({ key: KEY, pub: k.pub, team: 'n' + i, name: 'x' }); ok(s === 200, '만들기 ' + i, [s, j]); keys.push([k, j.id, 'n' + i]); }
  spare.push(...keys.slice(1));
  ok((await newTeam({ key: KEY, pub }))[0] === 409, '꽉 참'); const x = new Raw(sv, keys[0][1]); await x.auth(keys[0][0]); await x.ask('delTeam', { name: 'n0' }); await sleep(400); ok((await newTeam({ key: KEY, pub }))[0] === 200, '자리가 남');
});
await test('만들기만 하고 첫 작품을 안 올린 팀은 하루 뒤에 치우고, 작품이 있거나 누가 들어와 있는 팀은 그대로 둠', async () => {
  const old = n => fetch(`http://${sv.host}/?old=${n}`), make = async n => { const k = await I.newKey(), [s, j] = await newTeam({ key: KEY, pub: k.pub, team: n, name: 'x' }); return [s, j && j.id, k]; };
  const seen = async (id, k) => { const x = new Raw(sv, id); await x.auth(k).catch(() => {}); return x; };
  ok((await make('꽉'))[0] === 409, '꽉 참'); const [k0, id0] = spare[0], x0 = await seen(id0, k0); // 빈 팀이지만 팀장이 들어와 있다
  const [k1, id1] = spare[1], x1 = await seen(id1, k1), u = project(), hs = {}; for (const [k, v] of Object.entries(u)) hs[k] = U.sha(v); await x1.ask('up', { vs: Object.values(u) }); ok((await x1.ask('init', { u: hs })).r !== undefined, '작품 올림'); x1.close();
  ok((await make('아직'))[0] === 409, '하루가 안 지나면 그대로'); await old(0); const [s, id] = await make('새 팀'); ok(s === 200, '빈 팀을 치워 자리가 남', s); await old(864e5);
  ok(!x0.code, '들어와 있는 사람은 그대로', x0.code); const again = await seen(id1, k1); ok(!again.code && !!again.sid && !!(await again.ask('blobs', { hs: [hs['obj:o0']] })).r[hs['obj:o0']], '작품이 있는 팀은 그대로', again.code); const z = await seen(spare[2][1], spare[2][0]); await until(() => z.code, '없음'); ok(z.code === 4004, '치운 팀', z.code);
  for (const [k, i, n] of [[k0, id0, spare[0][2]], [k1, id1, spare[1][2]]]) { const x = await seen(i, k); await x.ask('delTeam', { name: n }); } void id;
});
await test('잠들었다 깬 뒤에 팀을 지워도 자리가 나고, 조각을 지우면 저장소 크기가 준다', async () => {
  const k = await I.newKey(); let [s, j] = await newTeam({ key: KEY, pub: k.pub, team: 'z', name: 'x' }); if (s === 409 && spare.length) { ok(true, ''); const [s2] = [s]; ok(s2 === 409, '꽉 참'); const t = spare.pop(), x = new Raw(sv, t[1]); await x.auth(t[0]); await x.ask('delTeam', { name: t[2] }); await sleep(400); [s, j] = await newTeam({ key: KEY, pub: k.pub, team: 'z', name: 'x' }); }
  ok(s === 200, '만들기', [s, j]); const x = new Raw(sv, j.id); await x.auth(k); const vs = Array.from({ length: 8 }, (_, i) => S(Array.from({ length: 4e4 }, () => Math.random()))); for (const v of vs) ok((await x.ask('up', { vs: [v] })).r, '올리기');
  await sleep(600); const big = (await sv.probe(j.id)).size; await sv.probe(j.id, '&drop'); const small = (await sv.probe(j.id)).size; ok(big > 2e6 && small < big / 4, '크기', [big, small]);
  const b0 = (await sv.probe(j.id)).born; await sleep(14000); const q = await x.ask('delTeam', { name: 'z' }); ok(q.r === true || x.code === 4004, '지움', q); await sleep(500); ok((await sv.probe(j.id)).born > b0, '잠들었다 깨어남'); ok((await newTeam({ key: KEY, pub: k.pub, team: 'y', name: 'x' }))[0] === 200, '자리가 남');
});
await sv.down();
await sv.up({ key: null });
await test('만들기 열쇠를 설정하지 않은 서버에서는 아무도 팀을 만들 수 없음', async () => { for (const key of ['', 'undefined', KEY, null]) { const s = (await newTeam({ key, pub }))[0]; ok([400, 503].includes(s), '거절', s); } });
await sv.down(); sv.clean();
done();
