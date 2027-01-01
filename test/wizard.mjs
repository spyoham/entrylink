// 확장의 '서버 만들기'가 Cloudflare에 보내는 것(extension/src/cf.js)과 확장에 든 서버 꾸러미(extension/server) 시험: node wizard.mjs
// Cloudflare에는 닿지 않는다. 가짜 API(cf.mjs)에 진짜 wrangler와 확장을 차례로 대 보고, 확장이 올린 것을 이 컴퓨터의 진짜 실행기로 켜 본다. (server 폴더에서 npm install을 먼저)
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { S, User, project, blk, thread, until, settled, ok, test, done } from './lib.mjs';
import { Real, ORIGIN } from './real.mjs';
import { FakeCf, ACC, TOKEN } from './cf.mjs';
const require = createRequire(import.meta.url), HERE = path.dirname(url.fileURLToPath(import.meta.url)), EXT = path.resolve(HERE, '../extension'), SRV = path.resolve(HERE, '../server');
const C = require(path.join(EXT, 'src/cf.js')), pack = JSON.parse(fs.readFileSync(path.join(EXT, 'server/pack.json'), 'utf8')), code = fs.readFileSync(path.join(EXT, 'server/worker.js'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-wizard-')), KEYS = { create: 'c'.repeat(32), admin: 'd'.repeat(32) }, NAME = 'entrylink';
const node = (args, env = {}, cwd = SRV) => new Promise(go => { const p = spawn(process.execPath, args, { cwd, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLOUDFLARE|CF|WRANGLER)_/i.test(k))), ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); let t = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { t += d; }); p.on('close', c => go({ code: c, t })); });
const cl = (f, token = TOKEN) => C.client(token, { base: f.base }), why = async p => { try { await p; } catch (e) { return e instanceof C.CfError ? e.why : 'x:' + e.message; } return null; };
const sent = f => f.log.filter(e => e.method !== 'GET').map(e => `${e.method} ${e.path}`), put = f => f.log.filter(e => e.method === 'PUT' && /\/scripts\/[^/]+$/.test(e.path)), metaOf = e => JSON.parse(e.parts.find(x => x.name === 'metadata').body.toString());
const fresh = async o => new FakeCf({ sub: 'mine', ...o }).listen(), fakes = [];
const fake = async o => { const f = await fresh(o); fakes.push(f); return f; };

await test('확장에 든 서버 꾸러미는 지금의 서버 코드로 만든 것과 같다(다르면 server 폴더에서 npm run pack)', async () => {
  const out = path.join(tmp, 'pack'), r = await node(['pack.mjs', out]); ok(r.code === 0, '꾸러미 만들기', r.t.slice(-800));
  for (const f of ['worker.js', 'pack.json']) ok(fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(EXT, 'server', f))), f + '이 낡았음');
  ok(pack.v === JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version && !code.includes('\r'), '판');
  ok(!/secret/.test(JSON.stringify(pack.meta.bindings)) && !JSON.stringify(pack).includes(os.userInfo().username), '꾸러미에 비밀 값이나 이 컴퓨터의 이름이 없음');
});

let E; // 확장이 올린 가짜 계정(뒤의 시험이 이어 씀)
await test('처음 올릴 때 확장이 보내는 것은 진짜 wrangler가 보내는 것과 같다', async () => {
  const W = await fake(); E = await fake();
  const r = await node([path.join(SRV, 'node_modules/wrangler/bin/wrangler.js'), 'deploy'], { CI: '1', NO_COLOR: '1', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_API_BASE_URL: W.base, CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACC });
  ok(r.code === 0 && W.scripts.get(NAME), 'wrangler가 올림', r.t.slice(-800));
  const steps = []; let mid = 0;
  await C.deploy(cl(E), ACC, NAME, pack, code, { keys: KEYS, say: t => steps.push(t), uploaded: () => { mid = E.scripts.get(NAME) ? 1 : -1; } });
  ok(steps.length === 3 && mid === 1, '진행 알림, 올라간 바로 뒤에 부름', [steps, mid]);
  ok(S(sent(W)) === S(sent(E)), '바꾸는 요청의 차례', [sent(W), sent(E)]);
  const body = (f, re) => f.log.find(e => e.method !== 'GET' && re.test(e.path)), plain = p => p.map(x => [x.name, x.file, x.type, x.body.toString('base64')]);
  // wrangler는 파일을 한꺼번에 읽어 끝나는 차례대로 적는다. 목록의 차례는 뜻이 없으므로 이름순으로 견준다
  ok(S(JSON.parse(body(W, /session$/).body)) === S(JSON.parse(body(E, /session$/).body)), '고정 파일 목록', body(E, /session$/).body.toString());
  ok(S(plain(body(W, /assets\/upload$/).parts)) === S(plain(body(E, /assets\/upload$/).parts)) && body(E, /assets\/upload$/).query === body(W, /assets\/upload$/).query, '고정 파일');
  ok(/^Bearer session-/.test(body(E, /assets\/upload$/).auth), '파일은 토큰이 아니라 받은 증표로 올림');
  const [w, e] = [put(W)[0], put(E)[0]], mw = metaOf(w), me = metaOf(e);
  ok(w.query === e.query, '주소 뒤의 값', e.query);
  ok(S(me.bindings.filter(b => b.type === 'secret_text')) === S([{ name: 'CREATE_KEY', type: 'secret_text', text: KEYS.create }, { name: 'ADMIN_KEY', type: 'secret_text', text: KEYS.admin }]), '열쇠 둘');
  delete mw.package_dependencies; me.bindings = me.bindings.filter(b => b.type !== 'secret_text'); for (const m of [mw, me]) { ok(/^done-/.test(m.assets.jwt), '올린 파일의 증표'); delete m.assets.jwt; }
  ok(S(mw) === S(me), '설정', [mw, me]);
  const part = (x, n) => x.parts.filter(p => p.name !== 'metadata').map(p => [p.name, p.file, p.type]).concat(x.parts.filter(p => p.name === 'metadata').map(p => [p.file, p.type]))[n];
  ok(w.parts.length === 2 && e.parts.length === 2 && S(part(w, 0)) === S(part(e, 0)) && S(part(w, 1)) === S(part(e, 1)), '보내는 조각의 모양', [part(e, 0), part(e, 1)]);
  ok(w.parts.find(p => p.name === 'index.js').body.equals(e.parts.find(p => p.name === 'index.js').body), '서버 프로그램이 한 글자도 다르지 않음');
  const sw = body(W, /\/subdomain$/), se = body(E, /\/subdomain$/); ok(sw.body.equals(se.body) && sw.headers['cloudflare-workers-script-api-date'] === se.headers['cloudflare-workers-script-api-date'] && E.scripts.get(NAME).enabled, '주소 열기');
  ok(E.scripts.get(NAME).tag === 'v1' && S(E.scripts.get(NAME).secrets) === S({ CREATE_KEY: KEYS.create, ADMIN_KEY: KEYS.admin }), '가짜 계정에 올라간 것');
});

await test('토큰: 모양이 틀리면 보내지 않고, 틀린 토큰은 그렇다고 하며, 토큰은 Cloudflare에 보내는 머리글에만 있다', async () => {
  const f = await fake();
  for (const t of ['', 'short', 'a b'.repeat(20), 'x'.repeat(40) + '\n', 'x'.repeat(40) + '\r\nx-evil: 1', '한글'.repeat(20), null, 12345678901234567890]) ok(await why((async () => cl(f, t))()) === 'token', '모양 ' + String(t).slice(0, 8));
  ok(f.log.length === 0, '보낸 것 없음');
  const bad = 'b'.repeat(40), e = await C.accounts(cl(f, bad)).catch(x => x); ok(e instanceof C.CfError && e.why === 'auth' && !e.message.includes(bad), '틀린 토큰', e.message);
  ok(S(await C.accounts(cl(f))) === S([{ id: ACC, name: '내 계정' }]), '계정');
  await C.deploy(cl(f), ACC, NAME, pack, code, { keys: KEYS });
  for (const x of f.log) ok(!x.path.includes(TOKEN) && !x.query.includes(TOKEN) && !x.body.includes(TOKEN) && Object.entries(x.headers).every(([k, v]) => k === 'authorization' || !String(v).includes(TOKEN)), '토큰이 다른 곳에 없음 ' + x.path);
  ok((await why(C.accounts(C.client(TOKEN, { base: 'http://127.0.0.1:9/client/v4' })))) === 'net', '닿지 못함');
  ok(C.API === 'https://api.cloudflare.com/client/v4' && new URL(C.TOKEN_PAGE).origin === 'https://dash.cloudflare.com' && /workers_scripts/.test(decodeURIComponent(C.TOKEN_PAGE)), '진짜 주소');
});

await test('새 계정: 주소 이름이 없으면 정하게 하고, 남이 쓰는 이름·틀린 이름·이메일 확인 안 됨을 알려 준다', async () => {
  const f = await fake({ sub: null, verified: false }), c = cl(f);
  ok(await C.subdomain(c, ACC) === null, '아직 없음');
  for (const n of ['', 'A', '-a', 'a-', 'a_b', 'a.b', '가', 'a'.repeat(64)]) ok(await why(C.claim(c, ACC, n)) === 'name', '틀린 이름 ' + n);
  ok(await why(C.claim(c, ACC, 'taken')) === 'taken' && f.sub === null, '남이 쓰는 이름');
  ok(await C.claim(c, ACC, 'star-1') === 'star-1' && await C.subdomain(c, ACC) === 'star-1' && C.home(NAME, 'star-1') === 'https://entrylink.star-1.workers.dev', '정함');
  const e = await C.deploy(c, ACC, NAME, pack, code, { keys: KEYS }).catch(x => x); ok(e.why === 'email' && /확인 메일/.test(e.message) && !f.scripts.has(NAME), '이메일 확인', e.message);
  f.verified = true; await C.deploy(c, ACC, NAME, pack, code, { keys: KEYS }); ok(f.scripts.get(NAME).enabled, '확인한 뒤에는 됨');
});

await test('이미 있는 프로그램: 엔트리링크 서버인지 알아보고, 남의 프로그램이면 건드리지 않게 알려 준다', async () => {
  const f = await fake(), c = cl(f);
  ok(S(await C.look(c, ACC, NAME)) === S({ exists: false }), '없음');
  f.scripts.set('blog', { meta: { bindings: [{ name: 'KV', type: 'kv_namespace' }] }, tag: null, classes: [], secrets: {}, ups: 1 });
  ok(S(await C.look(c, ACC, 'blog')) === S({ exists: true, ours: false, tag: null, vars: {} }), '다른 프로그램');
  f.scripts.set('other', { meta: { bindings: [{ name: 'TEAM', type: 'durable_object_namespace', class_name: 'Room' }, { name: 'INDEX', type: 'plain_text', text: 'Index' }] }, tag: 'v9', classes: ['Room'], secrets: {}, ups: 1 });
  ok((await C.look(c, ACC, 'other')).ours === false, '이름만 비슷한 프로그램');
  await C.deploy(c, ACC, NAME, pack, code, { keys: KEYS }); const mine = await C.look(c, ACC, NAME); ok(mine.exists && mine.ours && mine.tag === 'v1' && mine.vars.MAX_TEAMS === '20' && mine.vars.ALLOW_ORIGIN === 'https://playentry.org' && !('CREATE_KEY' in mine.vars) && !JSON.stringify(mine).includes(KEYS.create), '엔트리링크 서버(지금 설정도 알려 주되 열쇠는 없음)', mine);
  ok(await why(C.deploy(c, 'nope', NAME, pack, code)) === 'name' && await why(C.deploy(c, ACC, '../x', pack, code)) === 'name' && await why(C.deploy(c, ACC, 'a/b', pack, code)) === 'name', '이상한 계정·이름은 보내지 않음');
});

await test('새 판으로 바꾸기: 저장소 모양은 다시 보내지 않고, 열쇠는 그대로 두거나 새것으로 바꾼다', async () => {
  const c = cl(E), n = put(E).length;
  await C.deploy(c, ACC, NAME, pack, code, { tag: (await C.look(c, ACC, NAME)).tag });
  const m = metaOf(put(E)[n]); ok(put(E).length === n + 1 && m.migrations === undefined && !m.bindings.some(b => /secret/.test(b.type)) && S(m.keep_bindings) === S(['secret_text', 'secret_key']), '보낸 것', m);
  ok(S(E.scripts.get(NAME).secrets) === S({ CREATE_KEY: KEYS.create, ADMIN_KEY: KEYS.admin }) && E.scripts.get(NAME).ups === 2, '열쇠는 그대로');
  ok(E.log.filter(e => /session$/.test(e.path)).at(-1) && E.log.filter(e => /assets\/upload$/.test(e.path)).length === 1, '이미 올린 고정 파일은 다시 올리지 않음');
  const k2 = { create: C.newKey(), admin: C.newKey() }; await C.deploy(c, ACC, NAME, pack, code, { tag: 'v1', keys: k2 });
  ok(S(E.scripts.get(NAME).secrets) === S({ CREATE_KEY: k2.create, ADMIN_KEY: k2.admin }), '새 열쇠'); E.scripts.get(NAME).secrets = { CREATE_KEY: KEYS.create, ADMIN_KEY: KEYS.admin };
  ok(/^[\w-]{32}$/.test(k2.create) && k2.create !== k2.admin && new Set(Array.from({ length: 50 }, C.newKey)).size === 50, '열쇠는 그때마다 다름');
  // 서버가 이미 있는데 처음인 줄 알고 보내면(저장소 모양을 또 보내면) Cloudflare가 거절한다. 그 반대도
  ok(await why(C.deploy(c, ACC, NAME, pack, code, {})) === 'other' && E.scripts.get(NAME).ups === 3, '판을 잘못 알면 거절');
  const two = { ...pack, migrations: [...pack.migrations, { tag: 'v2', new_sqlite_classes: ['Extra'] }] };
  ok(S(C.migrate(two.migrations, 'v1')) === S({ old_tag: 'v1', new_tag: 'v2', steps: [{ new_sqlite_classes: ['Extra'] }] }) && C.migrate(two.migrations, 'v2') === undefined && S(C.migrate(two.migrations, null)) === S({ new_tag: 'v2', steps: [{ new_sqlite_classes: ['Team', 'Index'] }, { new_sqlite_classes: ['Extra'] }] }), '뒤에 더한 것만 보냄');
  ok(await why((async () => C.migrate(pack.migrations, 'v7'))()) === 'newer' && await why(C.deploy(c, ACC, NAME, pack, code, { tag: 'v7' })) === 'newer' && E.scripts.get(NAME).ups === 3, '더 새 판의 서버는 건드리지 않음');
  ok(C.newer('2.1', '2.0') > 0 && C.newer('2.0', '2.1') < 0 && C.newer('2.1', '2.1.0') === 0 && C.newer('2.10', '2.9') > 0 && C.newer('3', '2.9.9') > 0, '판 견주기');
});

await test('확장에 든 서버 파일이 달라졌으면 올리지 않는다', async () => {
  const f = await fake();
  ok(await why(C.deploy(cl(f), ACC, NAME, pack, code + '\n// 덧붙임', { keys: KEYS })) === 'broken' && await why(C.deploy(cl(f), ACC, NAME, pack, code.replaceAll('\n', '\r\n'), { keys: KEYS })) === 'broken' && f.log.length === 0, '보낸 것 없음');
});

const sv = new Real(8797, E.unpack(NAME, path.join(tmp, 'up')));
await test('확장이 올린 것을 진짜 실행기로 켜면 서버로 돈다: 판 알림, 팀 만들기, 함께 편집, 확장 화면에서 팀 목록·지우기', async () => {
  await sv.up({ key: KEYS.create, admin: KEYS.admin });
  const at = 'http://' + sv.host, v = await fetch(at + '/version.json'); ok(v.ok && (await v.json()).entrylink === pack.v && v.headers.get('access-control-allow-origin') === '*', '판 알림은 어디서나 읽힘');
  const home = await fetch(at + '/'); ok(home.ok && home.headers.get('access-control-allow-origin') === null && /default-src 'none'/.test(home.headers.get('content-security-policy')), '첫 화면');
  const A = await User.boss(sv, project()); await until(() => A.ready, '팀장'); const B = await A.friend('나'); await settled([A, B]);
  B.ed.edit('code:o0', t => [...t, thread(blk('x', [], [], 'WIZ'))]); await settled([A, B]); ok(A.ed.u['code:o0'].includes('"WIZ"'), '편집이 닿음');
  const ext = 'chrome-extension://' + 'abcdefghijklmnop'.repeat(2), admin = (o, origin, key = KEYS.admin) => fetch(at + '/admin', { method: 'POST', headers: origin ? { origin } : {}, body: JSON.stringify({ key, ...o }) });
  const l = await admin({ do: 'list' }, ext), j = await l.json(); ok(l.ok && l.headers.get('access-control-allow-origin') === ext && j.teams.length === 1 && j.teams[0].id === A.id && j.teams[0].people === 2, '확장 화면에서 팀 목록', j);
  for (const o of [ORIGIN, 'https://evil.test', 'chrome-extension://short', 'chrome-extension://' + 'q'.repeat(32), 'moz-extension://' + 'a'.repeat(32), 'null', ext + '.evil.test']) { const r = await admin({ do: 'list' }, o); ok(r.status === 404 && (o === ORIGIN || !r.headers.get('access-control-allow-origin')) && !(await r.text()).includes('teams'), '웹 페이지에서는 없는 길 ' + o); }
  const bad = await admin({ do: 'list' }, ext, 'z'.repeat(32)); ok(bad.status === 403 && bad.headers.get('access-control-allow-origin') === ext, '틀린 열쇠');
  ok((await admin({ do: 'list' })).ok, '명령창(Origin 없음)에서도 그대로');
  ok((await (await admin({ do: 'del', id: A.id }, ext)).json()).ok === 1 && (await (await admin({ do: 'list' }, ext)).json()).teams.length === 0, '지움');
  const wrong = await fetch(at + '/new', { method: 'POST', headers: { origin: ORIGIN }, body: JSON.stringify({ key: KEYS.admin, pub: 'x' }) }); ok(wrong.status === 403, '관리 열쇠로는 팀을 못 만듦');
});
await sv.down(); sv.clean(); for (const f of fakes) f.close();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 잠긴 파일 */ }
await test('확장의 lib/room.js(P2P의 방)는 지금 서버 코드를 묶은 것: 다르면 npm run pack', async () => {
  const { bundle } = await import('../server/browser.mjs');
  ok(await bundle() === fs.readFileSync(path.join(EXT, 'lib/room.js'), 'utf8'), '묶음이 옛것');
});
done();
