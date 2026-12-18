// 확장의 '서버 만들기 · 내 서버' 화면을 진짜 브라우저에서 눌러 본다: node e2e_setup.mjs
// Cloudflare에는 닿지 않는다. api.cloudflare.com으로 가는 요청은 가짜 API(cf.mjs)가 받고, 확장이 올린 서버는 이 컴퓨터의 진짜 실행기로 켜서 ○○.workers.dev인 척 이어 준다.
import { generateKeyPairSync, createHash } from 'node:crypto';
import { user, ok, until, sleep, done, tmp, path, fs } from './browser.mjs';
import { I } from './lib.mjs';
import { Real, ORIGIN } from './real.mjs';
import { FakeCf, ACC, TOKEN } from './cf.mjs';

// 시험용 확장: 번호(id)를 미리 알 수 있게 열쇠를 넣고, Cloudflare에 보내도 되냐는 브라우저의 물음(사람이 눌러야 함)은 미리 허락해 둔다
const ext = path.join(tmp, 'ext-setup'); fs.cpSync(path.resolve(import.meta.dirname, '../extension'), ext, { recursive: true });
const der = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }), id = [...createHash('sha256').update(der).digest('hex').slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join(''), HOME = `chrome-extension://${id}/`;
const man = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8')); ok(JSON.stringify(man.optional_host_permissions) === '["https://api.cloudflare.com/*"]' && !man.host_permissions && !man.permissions, '확장이 청하는 권한은 Cloudflare 하나뿐이고, 쓸 때 묻는다', man);
fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ ...man, key: der.toString('base64'), host_permissions: man.optional_host_permissions }));

const fake = new FakeCf({ sub: null, verified: false }), BASE = 'https://entrylink.star-1.workers.dev', hits = [], authed = new Set();
let rt = null, ups = 0, queue = Promise.resolve(), pretend = null;
// 가짜 계정에 올라온 서버를 진짜 실행기로 켠다(다시 올리면 껐다 켠다. 저장한 것은 그대로)
const sync = async () => { const sc = fake.scripts.get('entrylink'); if (!sc || !sc.enabled || sc.ups === ups) return; ups = sc.ups; const old = rt; rt = null; if (old) await old.down(); const r = new Real(8795, fake.unpack('entrylink', path.join(tmp, 'up' + ups))); fs.rmSync(r.dir, { recursive: true, force: true }); r.dir = path.join(tmp, 'state'); await r.up({ key: sc.secrets.CREATE_KEY, admin: sc.secrets.ADMIN_KEY }); rt = r; };
process.on('exit', () => { if (rt) rt.kill(); });

const U = await user('서버지기', { ext }), ctx = U.ctx;
ctx.on('request', q => { if (q.headers().authorization) authed.add(new URL(q.url()).origin); });
await ctx.route('https://api.cloudflare.com/**', async route => {
  const q = route.request(), u = new URL(q.url()), a = fake.handle(q.method(), u.pathname + u.search, q.headers(), q.postDataBuffer() || Buffer.alloc(0));
  if (q.method() === 'POST' && /\/subdomain$/.test(u.pathname)) queue = queue.then(sync);
  await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.json) });
});
await ctx.route('https://*.workers.dev/**', async route => {
  const q = route.request(), u = new URL(q.url()), h = q.headers(); hits.push({ m: q.method(), url: q.url(), origin: h.origin, type: h['content-type'], body: q.postData() || '' });
  if (u.origin !== BASE || !rt) return route.abort('namenotresolved');
  if (pretend && u.pathname === '/version.json') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ entrylink: pretend }) });
  try {
    const r = await fetch('http://' + rt.host + u.pathname + u.search, { method: q.method(), headers: { ...(h.origin ? { origin: h.origin } : {}), ...(h['content-type'] ? { 'content-type': h['content-type'] } : {}) }, body: q.postDataBuffer() || undefined });
    await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  } catch { await route.abort().catch(() => {}); } // 서버를 껐다 켜는 사이거나 화면이 먼저 닫힘
});

const P = await ctx.newPage(), errs = []; await P.setViewportSize({ width: 800, height: 900 }); P.on('pageerror', e => errs.push(e.message));
const open = async () => { await P.goto(HOME + 'setup.html'); await P.waitForFunction(() => document.documentElement.dataset.ready === '1'); };
const saved = () => P.evaluate(() => JSON.parse(localStorage.getItem('entrylink-server'))), text = s => P.locator(s).innerText(), log = () => text('#log');
const press = async token => { if (token !== undefined) await P.fill('#token', token); await P.click('#go'); };
const said = (re, ms = 30000) => until(async () => re.test(await log()), ms), asks = s => P.locator('.ask ' + s);
const pubs = async () => [fake.log.filter(e => e.method === 'PUT' && /scripts\/[^/]+$/.test(e.path)).length, fake.scripts.get('entrylink')?.ups || 0];

await open();
ok(await P.locator('#mine').isHidden() && await text('#make-title') === '서버 만들기' && (await P.getAttribute('#token-page', 'href')).startsWith('https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys='), '처음: 서버 만들기 안내');
ok(await P.evaluate(() => [...document.querySelectorAll('a[href^="http"]')].every(a => a.href.startsWith('https://') && a.target === '_blank' && /noopener/.test(a.rel))) && await P.getAttribute('#token', 'type') === 'password', '바깥 링크는 새 창·noopener, 토큰 칸은 가려짐');
await P.screenshot({ path: path.join(import.meta.dirname, 'shots', '13_setup.png'), fullPage: true });

let leaked = 0; await ctx.route('https://leak.example/**', r => { leaked++; return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: 'x' }); });
ok(await P.evaluate(async () => { const went = []; for (const u of ['https://leak.example/a', 'https://playentry.org/__x', 'https://dash.cloudflare.com/x']) { try { await fetch(u, { mode: 'no-cors' }); went.push(u); } catch { /* 막힘 */ } } try { new Image().src = 'https://leak.example/i.png'; await new Promise(r => setTimeout(r, 300)); } catch { /* 막힘 */ } return went.length; }) === 0 && leaked === 0, '이 화면은 Cloudflare API와 내 서버 말고는 어디에도 접속하지 못함');
await press('토큰 아님'); ok(await said(/토큰이 아닌 것 같아요/) && fake.log.length === 0, '토큰 모양이 아니면 보내지 않음', await log());
await press('w'.repeat(40)); ok(await said(/토큰이 맞지 않거나/) && !(await log()).includes('w'.repeat(40)), '틀린 토큰', await log());

await press(TOKEN); ok(await until(() => asks('input').count()), '새 계정: 주소 이름을 묻는다', await log());
ok(/초대 링크에 들어가 팀원에게 보여요/.test(await text('.ask')), '이름을 정할 때 알아 둘 것');
await asks('input').fill('taken'); await asks('button.main').click(); ok(await until(async () => /다른 사람이 쓰고 있어요/.test(await text('.ask'))), '남이 쓰는 이름', await log());
await asks('input').fill('Bad_Name'); await asks('button.main').click(); ok(await until(async () => /영어 소문자/.test(await text('.ask'))) && fake.sub === null, '쓸 수 없는 이름');
await asks('input').fill('Star-1'); await asks('input').press('Enter');
ok(await said(/이메일 확인이 아직 안 됐어요/) && fake.sub === 'star-1', '이메일 확인을 안 했으면 그렇다고 알려 줌', await log());
ok(await P.inputValue('#token') === TOKEN && await saved() === null && await P.locator('#mine').isHidden() && !fake.scripts.has('entrylink'), '실패하면 바뀐 것이 없고, 토큰을 다시 붙여 넣지 않아도 됨');

fake.verified = true; await press();
ok(await said(/다 됐어요!/, 90000), '서버를 만듦', await log()); await queue;
const s1 = await saved(), sc = () => fake.scripts.get('entrylink');
ok(s1.base === BASE && /^[\w-]{32}$/.test(s1.key) && /^[\w-]{32}$/.test(s1.admin) && s1.key !== s1.admin && s1.v === man.version && sc().secrets.CREATE_KEY === s1.key && sc().secrets.ADMIN_KEY === s1.admin, '열쇠를 만들어 서버와 이 브라우저에 둠');
ok(await P.inputValue('#token') === '' && !JSON.stringify(await P.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage), document.documentElement.outerHTML])).includes(TOKEN), '토큰은 어디에도 남지 않음');
ok([...authed].join() === 'https://api.cloudflare.com' && hits.every(h => !h.body.includes(TOKEN) && !h.url.includes(TOKEN)), '토큰은 Cloudflare로만 감', [...authed]);
ok(await P.locator('#mine').isVisible() && await text('#base') === BASE && await text('#ver') === '판 ' + man.version && await P.evaluate(() => getComputedStyle(document.getElementById('addr')).webkitTextSecurity) === 'disc', '내 서버가 보이고 만들기 주소는 가려짐');
ok(await until(async () => /아직 팀이 없어요/.test(await text('#teams'))), '팀 목록(빈 서버)', await text('#teams'));
await P.click('#copy'); ok(await until(async () => await text('#copy') === '복사했어요', 5000), '만들기 주소 복사(브라우저가 받아 줌)'); await sleep(1700);
await P.evaluate(() => { navigator.clipboard.writeText = async t => { window.__copied = t; }; }); await P.click('#copy'); ok(await P.evaluate(() => window.__copied) === `${BASE}/#${s1.key}`, '복사한 글은 만들기 주소'); // 확장의 화면에서는 시험이 클립보드를 읽을 수 없어 가로채서 본다
ok(I.readCreate(`${BASE}/#${s1.key}`).key === s1.key, '확장의 팀 만들기가 읽을 수 있는 주소');
const [dl] = await Promise.all([P.waitForEvent('download'), P.click('#file')]), keyFile = fs.readFileSync(await dl.path(), 'utf8');
ok(dl.suggestedFilename() === '엔트리링크 서버 열쇠.txt' && keyFile.includes(`${BASE}/#${s1.key}`) && keyFile.includes(s1.admin) && !keyFile.includes(TOKEN), '열쇠 파일');

// 만들기 주소로 팀을 만들면(확장의 팀 만들기가 하는 요청) 목록에 보인다. 팀 이름은 남이 적은 글이다
const pub = (await I.newKey()).pub, evil = '<img src=x onerror=alert(1)>\u202e팀';
await rt.make((await I.newKey()).pub, '팀장', '별빛 코딩반');
await P.click('#reload'); ok(await until(async () => /팀 1개/.test(await text('#teams')) && /별빛 코딩반/.test(await text('#teams'))), '팀 목록', await text('#teams'));
await sleep(1700); await P.evaluate(() => document.getElementById('log').replaceChildren()); await P.screenshot({ path: path.join(import.meta.dirname, 'shots', '14_myserver.png'), fullPage: true });
const team = await rt.make(pub, '팀장', evil); let alerted = 0; P.on('dialog', d => { alerted++; d.dismiss().catch(() => {}); });
await P.click('#reload'); ok(await until(async () => /팀 2개/.test(await text('#teams'))), '팀이 늘면 목록에도', await text('#teams'));
ok(await P.locator('#teams img').count() === 0 && (await text('#teams')).includes('<img src=x') && !(await text('#teams')).includes('\u202e') && alerted === 0, '팀 이름은 글로만 보임');
const row = P.locator('.team').filter({ hasText: '<img' });
await row.locator('button').click(); ok(await until(() => asks('input').count(), 5000), '팀을 지우기 전에 되묻는다');
if (await asks('input').count()) { await asks('input').fill('지워'); await asks('button.red').click(); } await sleep(600);
ok((await (await fetch(`http://${rt.host}/admin`, { method: 'POST', body: JSON.stringify({ key: s1.admin, do: 'list' }) })).json()).teams.length === 2, "'지우기'라고 적지 않으면 지우지 않음");
if (await row.count()) { await row.locator('button').click(); await asks('input').fill('지우기'); await asks('button.red').click(); }
ok(await until(async () => /팀 1개/.test(await text('#teams')) && !(await text('#teams')).includes('<img')), '팀 지우기', await text('#teams'));
const adm = hits.filter(h => h.url.endsWith('/admin')); ok(adm.length >= 4 && adm.every(h => h.m === 'POST' && h.origin === HOME.slice(0, -1) && /^text\/plain/.test(h.type)) && hits.every(h => !h.body.includes(s1.key)), '관리 요청은 확장의 화면에서, 관리 열쇠만 들고');
ok(/^[0-9a-f]{32}$/.test(team), '(만든 팀 번호)');

await open(); ok(await P.locator('#mine').isVisible() && await until(async () => /팀 1개/.test(await text('#teams'))) && await text('#make-title') === '서버 새 판으로 바꾸기 · 열쇠 바꾸기' && await P.inputValue('#name') === 'entrylink', '화면을 다시 열어도 내 서버가 그대로');

// 새 판으로 바꾸기
let [p0, u0] = await pubs();
await press(TOKEN); ok(await until(() => asks('button').count()) && /이미 있어요/.test(await text('.ask')), '이미 있는 서버: 어떻게 할지 묻는다', await log());
ok(await asks('.err').count() === 0, '(설정을 바꾸지 않은 서버에는 경고 없음)');
await asks('button').filter({ hasText: '그만두기' }).click(); ok(await said(/그만뒀어요/) && (await pubs())[0] === p0, '그만두면 아무것도 안 보냄');
sc().meta.bindings.find(b => b.name === 'MAX_TEAMS').text = '100'; await press(); await until(() => asks('button').count());
ok(/설정을 바꿔서 올린 것 같아요\(MAX_TEAMS: 100 → 20\)/.test(await text('.ask')), '명령창으로 설정을 바꿔 올린 서버면 기본값으로 돌아간다고 알림', await text('.ask'));
await asks('button').filter({ hasText: '그만두기' }).click(); await said(/그만뒀어요/); sc().meta.bindings.find(b => b.name === 'MAX_TEAMS').text = '20';
await press(); await until(() => asks('button').count()); await asks('button').filter({ hasText: '새 판으로 바꾸기' }).click();
ok(await said(/다 됐어요!/, 90000) && (await pubs())[1] === u0 + 1, '새 판으로 바꿈', await log()); await queue;
const s2 = await saved(), last = () => JSON.parse(fake.log.filter(e => e.method === 'PUT' && /scripts\/entrylink$/.test(e.path)).at(-1).parts.find(x => x.name === 'metadata').body.toString());
ok(s2.key === s1.key && s2.admin === s1.admin && sc().secrets.CREATE_KEY === s1.key && !last().migrations && !last().bindings.some(b => /secret/.test(b.type)), '열쇠는 그대로');
await P.click('#reload'); ok(await until(async () => /팀 1개/.test(await text('#teams'))), '팀은 그대로', await text('#teams'));
await press(TOKEN); await until(() => asks('button').count()); await asks('button').filter({ hasText: '열쇠도 새로 만들기' }).click();
ok(await said(/다 됐어요!/, 90000), '열쇠도 새로', await log()); await queue;
const s3 = await saved(); ok(s3.key !== s1.key && s3.admin !== s1.admin && sc().secrets.CREATE_KEY === s3.key && sc().secrets.ADMIN_KEY === s3.admin, '새 열쇠가 서버와 이 브라우저에');
const make = key => fetch(`http://${rt.host}/new`, { method: 'POST', headers: { origin: ORIGIN }, body: JSON.stringify({ key, pub: 'x' }) }).then(r => r.status);
ok(await make(s1.key) === 403 && await make(s3.key) === 400, '전의 만들기 주소는 못 쓰고 새것은 됨');
await P.click('#reload'); ok(await until(async () => /팀 1개/.test(await text('#teams'))), '새 관리 열쇠로 팀 목록', await text('#teams'));

// 건드리면 안 되는 것들
[p0, u0] = await pubs();
fake.scripts.set('blog', { meta: { bindings: [{ name: 'KV', type: 'kv_namespace' }] }, tag: null, classes: [], secrets: {}, ups: 1 });
await P.locator('details').filter({ hasText: '서버 이름 바꾸기' }).locator('summary').click(); await P.fill('#name', 'blog'); await press(TOKEN);
ok(await said(/'blog'이라는 다른 프로그램이 이미 있어요/) && fake.scripts.get('blog').ups === 1, '같은 이름의 다른 프로그램은 덮어쓰지 않음', await log());
await P.fill('#name', 'Bad Name'); await press(); ok(await said(/서버 이름은 영어 소문자/), '쓸 수 없는 서버 이름');
await P.fill('#name', 'second'); await press(); ok(await until(() => asks('input').count()) && /다른 서버.*열쇠가 저장돼 있어요/.test(await text('.ask')), '다른 서버를 만들면 지금 열쇠가 지워진다고 알림', await log());
await asks('button').filter({ hasText: '취소' }).click(); ok(await said(/그만뒀어요/) && (await saved()).key === s3.key && !fake.scripts.has('second'), '취소하면 그대로');
await P.fill('#name', 'entrylink'); pretend = '9.9'; await press(); ok(await said(/새 판\(9\.9\)이에요/), '더 새 판의 서버는 건드리지 않음', await log()); pretend = null;
fake.accounts = [{ id: ACC, name: '첫째' }, { id: 'b'.repeat(32), name: '<i>둘째</i>' }]; await press();
ok(await until(() => asks('button').count()) && await asks('button').count() === 3 && await asks('i').count() === 0 && /<i>둘째<\/i>/.test(await text('.ask')), '계정이 여럿이면 고르게 함', await log());
await asks('button').filter({ hasText: '그만두기' }).click(); await said(/그만뒀어요/); fake.accounts = [{ id: ACC, name: '내 계정' }];
ok(S(await pubs()) === S([p0, u0]) && (await saved()).key === s3.key, '그동안 올라간 것 없음');

// 잊기와 열쇠 파일로 되찾기
await P.click('#forget'); await asks('input').fill('잊기'); await asks('button.red').click();
ok(await until(async () => await saved() === null) && await P.locator('#mine').isHidden() && await text('#make-title') === '서버 만들기', '잊기');
const pickFiles = async (...texts) => { await P.setInputFiles('#pick', texts.map((t, i) => ({ name: `k${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from(t) }))); await sleep(400); return text('#pick-say'); };
ok(/열쇠 파일이 아닌 것 같아요/.test(await pickFiles('안녕하세요')) && /workers\.dev 주소의 서버만/.test(await pickFiles(`서버: https://team.example.com\n만들기 주소: https://team.example.com/#${'k'.repeat(32)}\n`)) && await saved() === null, '열쇠 파일이 아니거나 다른 곳의 서버');
ok(/불러왔어요/.test(await pickFiles(keyFile)) && (await saved()).key === s1.key, '전에 받은 열쇠 파일(옛 열쇠)을 불러옴');
ok(await until(async () => /관리 열쇠가 맞지 않아요/.test(await text('#teams'))), '옛 열쇠로는 서버가 거절', await text('#teams'));
await P.click('#forget'); await asks('input').fill('잊기'); await asks('button.red').click(); await until(async () => await saved() === null);
const cli = [`엔트리링크 만들기 주소 — 팀을 만들 사람에게만 보내세요.\n${BASE}/#${s3.key}\n\n열쇠: ${s3.key}\n`, `엔트리링크 관리 열쇠 — 아무에게도 보내지 마세요. (npm run teams 가 씁니다)\n주소: ${BASE}\n열쇠: ${s3.admin}\n`];
ok(/ADMIN-KEY\.txt도/.test(await pickFiles(cli[0])) && (await saved()).admin === undefined, '명령창이 만든 MY-KEY.txt만');
ok(/불러왔어요\.$/.test(await pickFiles(cli[1])) && S({ ...(await saved()), v: '' }) === S({ base: BASE, v: '', key: s3.key, admin: s3.admin }), 'ADMIN-KEY.txt를 더하면 둘 다', await saved());
ok(await until(async () => /팀 1개/.test(await text('#teams'))), '되찾은 열쇠로 팀 목록', await text('#teams'));
ok(/서로 달라요/.test(await pickFiles(cli[0], cli[1].replace('star-1', 'other'))), '서로 다른 서버의 파일');

// 다른 사이트가 이 화면을 이용하지 못하게
for (const u of ['https://playentry.org/__entrylink_test', 'https://elsewhere.example/']) await ctx.route(u, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>시험</title><p>시험' })); // 엔트리 주소의 빈 화면(엔트리의 보안 설정이 끼어들지 않게)과 다른 사이트
const W = await ctx.newPage(); await W.goto('https://playentry.org/__entrylink_test');
await W.evaluate(url => new Promise(go => { const f = document.createElement('iframe'); f.src = url; f.onload = () => setTimeout(go, 1500); document.body.append(f); setTimeout(go, 4000); }), HOME + 'setup.html');
const inside = await Promise.all(W.frames().slice(1).map(f => f.evaluate(() => [location.href, document.documentElement.dataset.ready || '', document.body ? document.body.innerText.length : 0]).catch(e => ['막힘', e.message.slice(0, 60)])));
ok(inside.length === 1 && !inside.some(x => x[1] === '1' || (String(x[0]).startsWith(HOME) && x[2] > 0)), '다른 화면 안에 끼워 넣을 수 없음', inside);
const [pop] = await Promise.all([ctx.waitForEvent('page'), W.evaluate(url => { window.__w = window.open(url); }, HOME + 'setup.html')]); await pop.waitForFunction(() => document.documentElement.dataset.ready === '1');
ok(await pop.evaluate(() => window.opener === null) && await W.evaluate(() => { try { return window.__w.closed === true; } catch { return true; } }), '연 쪽이 이 화면을 조종할 수 없음(주소를 바꿔치기하지 못함)'); await pop.close();
const X = await ctx.newPage(); await X.goto('https://elsewhere.example/'); const [bad] = await Promise.all([ctx.waitForEvent('page'), X.evaluate(url => { window.open(url); }, HOME + 'setup.html')]); await sleep(800);
ok(!bad.url().startsWith(HOME) || await bad.evaluate(() => document.documentElement.dataset.ready !== '1').catch(() => true), '다른 사이트에서는 열 수 없음', bad.url()); await bad.close(); await X.close(); await W.close();

// 아이콘을 눌렀을 때의 작은 창, 엔트리 만들기 화면의 링크
const pp = await ctx.newPage(); await pp.goto(HOME + 'popup.html');
ok(await pp.locator('a[href="setup.html"]').count() === 1 && await pp.locator('a[href="https://playentry.org/ws/new"]').count() === 1, '아이콘을 누르면 서버 만들기로 가는 길이 있음'); await pp.close();
await U.open(); await U.panel();
const link = U.ui('a').filter({ hasText: '여기서 무료로 만들 수 있어요' }); ok(await link.getAttribute('href') === HOME + 'setup.html', '만들기 화면의 팀 만들기 칸에서 서버 만들기로', await link.getAttribute('href').catch(() => null));
const [viaLink] = await Promise.all([ctx.waitForEvent('page'), link.click()]); await viaLink.waitForFunction(() => document.documentElement.dataset.ready === '1');
ok(await viaLink.title() === '엔트리링크 서버' && await viaLink.evaluate(() => window.opener === null) && await viaLink.locator('#mine').isVisible(), '눌러서 열림'); await viaLink.close();
// 그 만들기 주소로 실제 만들기 화면에서 팀을 만들 수 있는가는 주소가 ○○.workers.dev라 여기서는 못 본다(웹소켓을 이어 줄 수 없음). 서버 쪽은 wizard.mjs가, 화면 쪽은 e2e.mjs가 본다
ok(errs.length === 0, '서버 화면에 오류 없음', errs);
await P.close(); await queue; if (rt) { const r = rt; rt = null; await r.down(); r.clean(); }
function S(v) { return JSON.stringify(v); }
await done();
