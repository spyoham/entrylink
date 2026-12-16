// 실제 만들기 화면(playentry.org/ws/new, 로그인 없음)에서 브라우저 세 개로: 실제 PeerJS 공개 서버 + 실제 WebRTC.
// 아무것도 저장하지 않는다.   node e2e_big.mjs project.json   실제 큰 작품 하나로: 팀 만들기, 들어오기, 편집, 커밋, 되돌리기, 새로 고침
import { chromium } from '@playwright/test';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), EXT = path.resolve(HERE, process.env.EXT || '../extension'), SHOTS = path.join(HERE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('  ok  ', n); } else { fail++; console.log('  FAIL', n, x === undefined ? '' : JSON.stringify(x)?.slice(0, 500)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 20000) => { const t = Date.now(); let v, e; for (;;) { try { v = await f(); e = null; } catch (x) { e = x; } if (v) return v; if (Date.now() - t > ms) { if (e) console.log('       ', e.message.slice(0, 300)); return null; } await sleep(150); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-'));
const users = [];
let t0;
async function user(name) {
  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'u' + users.length), { channel: 'chromium', headless: !process.argv.includes('--show'), viewport: { width: 1400, height: 860 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  await ctx.addInitScript(() => { try { localStorage.setItem('entrylink-test', '1'); } catch { /* 다른 창 */ } }); // 확장의 안을 들여다보게(src/main.js 끝)
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://playentry.org' });
  const u = { name, ctx, page: ctx.pages()[0] || await ctx.newPage(), errs: [] };
  u.page.on('pageerror', e => { if (/EtUi|EtNet|entrylink|chrome-extension/.test(e.stack || '')) u.errs.push(e.message); });
  u.ev = (f, a) => u.page.evaluate(f, a);
  u.ui = s => u.page.locator('#entrylink-root').locator(s);
  u.open = async (hash = '') => {
    await u.page.goto('https://playentry.org/ws/new' + hash, { waitUntil: 'domcontentloaded' });
    // 엔트리가 "저장하지 않은 작품을 먼저 열까요?"를 물으면 아니요
    u.page.getByText('아니요', { exact: true }).first().click({ timeout: 20000 }).catch(() => {});
    await u.page.waitForFunction(() => window.__entrylink && __entrylink.adapter.ready(), null, { timeout: 45000 }).catch(async e => { await u.shot('notready_' + name); console.log('준비 안 됨', await u.ev(() => ({ url: location.href, loaded: !!window.__entrylinkLoaded, api: !!window.__entrylink, entry: typeof Entry, vis: document.visibilityState, txt: document.body.innerText.slice(0, 300) }))); throw e; });
    await sleep(1500);
    for (let i = 0; i < 8; i++) { const n = u.page.locator('div.next:visible').first(); if (await n.count()) await n.click({ timeout: 2000 }).catch(() => {}); else { const d = u.page.getByText('완료', { exact: true }).first(); if (await u.page.locator('.tooltipGuide').count() && await d.count()) await d.click({ timeout: 2000 }).catch(() => {}); else break; } await sleep(400); }
  };
  // 팀에 들어가기를 누르고 묻는 창마다 들어간다고 답한다
  u.enter = async () => {
    await u.ui('button').filter({ hasText: '팀에 들어가기' }).click();
    for (const t of [/^들어가기$/, /^바꾸고 들어가기$/]) await u.ui('.modal button.main').filter({ hasText: t }).click({ timeout: 2500 }).catch(() => {});
  };
  u.panel = async t => { await u.ev(t => __entrylink.ui.open(t), t); };
  u.state = () => u.ev(() => ({ phase: __entrylink.app.phase, conn: __entrylink.app.conn, busy: __entrylink.app.busyText, st: __entrylink.app.status(), br: __entrylink.app.guest?.br }));
  u.units = () => u.ev(() => { const a = __entrylink.adapter; a.markAllDirty(); return a.exportUnits(); });
  u.code = () => u.ev(() => JSON.stringify(Entry.playground.object.script.toJSON()));
  // 블록 묶음 하나를 지금 오브젝트에 더한다(사람이 놓는 것과 같은 명령)
  u.add = (blocks, x = 60, y = 60) => u.ev(({ blocks, x, y }) => { const b = JSON.parse(JSON.stringify(blocks)); b[0].x = x; b[0].y = y; Entry.do('addThread', b, Entry.playground.object.script.getThreads().length); }, { blocks, x, y });
  u.shot = n => u.page.screenshot({ path: path.join(SHOTS, n + '.png') });
  users.push(u);
  return u;
}
const num = n => ({ type: 'number', params: [String(n)] });
const move = n => ({ type: 'move_direction', params: [num(n), null] });
const start = { type: 'when_run_button_click', params: [null] };
const same = async (...us) => until(async () => { const a = await Promise.all(us.map(u => u.code())); return a.every(x => x === a[0]); }, 15000);
async function done() { for (const u of users) { if (u.errs.length) ok(false, `${u.name} 페이지 오류 없음`, u.errs); await u.ctx.close().catch(() => {}); } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 잠긴 파일 */ } console.log(`\n${pass} 통과, ${fail} 실패`); process.exit(fail ? 1 : 0); }
process.on('unhandledRejection', async e => { console.log('멈춤', e); for (const u of users) { try { console.log(u.name, await u.ev(() => __entrylink.app.diagnostics())); await u.shot('stop_' + u.name); } catch { /* 닫힘 */ } } fail++; await done(); });


const json = fs.readFileSync(process.argv[2], 'utf8');
const A = await user('하나'), B = await user('두리');
await Promise.all([A.open(), B.open()]);
const n = await A.ev(j => { const p = JSON.parse(j); Entry.clearProject(); Entry.loadProject(p); return { 오브젝트: p.objects.length, 변수: (p.variables || []).length, 함수: (p.functions || []).length }; }, json); await sleep(4000);
console.log('작품', Math.round(json.length / 1024) + 'KB', JSON.stringify(n));
for (const u of [A, B]) await u.ev(() => { window.S = 0; let t = performance.now(); setInterval(() => { const x = performance.now(); if (x - t > S) S = Math.round(x - t); t = x; }, 10); });
const stall = u => u.ev(() => { const x = S; S = 0; return x; });
let t = Date.now();
await A.ev(() => __entrylink.app.createTeam('큰작품', '하나'));
ok(await until(async () => (await A.state()).phase === 'team', 90000), '팀 만들기 ' + (Date.now() - t) + 'ms, 멈칫 ' + await stall(A) + 'ms', await A.state());
const link = await A.ev(() => __entrylink.app.makeInvite('editor', null));
t = Date.now();
await B.panel(); await B.ui('[data-n=inv]').fill(link); await B.ui('[data-n=name]').fill('두리'); await B.enter();
ok(await until(async () => (await B.state()).phase === 'team', 120000), '들어오기 ' + (Date.now() - t) + 'ms, 중계 멈칫 ' + await stall(A) + 'ms, 들어온 화면 멈칫 ' + await stall(B) + 'ms', await B.state());
const snap = u => u.ev(() => { const a = __entrylink.adapter; a.markAllDirty(); const x = a.exportUnits(); if (!x) return null; const o = {}; for (const k of Object.keys(x).sort()) o[k] = EtUtil.sha(String(x[k])); return o; });
const diff = async () => { const [a, b] = [await snap(A), await snap(B)]; return a && b ? [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]) : ['읽기 실패']; };
let d; await until(async () => { d = await diff(); return !d.length; }, 20000); ok(!d.length, '두 화면의 작품이 같음', d);
const quiet = await A.ev(() => __entrylink.app.changedCount()); ok(quiet === 0, '아무도 안 고쳤는데 바뀐 것으로 나오지 않음', quiet);
await sleep(3000); await stall(A); await stall(B);
for (const [u, o, m] of [[A, B, '70001.25'], [B, A, '70002.25']]) {
  const id = await u.ev(() => { const x = Entry.container.getAllObjects().slice().sort((a, b) => b.script.getThreads().length - a.script.getThreads().length)[0]; Entry.container.selectObject(x.id); return x.id; }); await sleep(1500); await stall(A); await stall(B);
  t = Date.now(); await u.ev(m => void Entry.do('addThread', [{ type: 'move_direction', params: [{ type: 'number', params: [m] }, null], x: 50, y: 50 }], Entry.playground.object.script.getThreads().length), m);
  ok(await until(() => o.ev(({ id, m }) => JSON.stringify(Entry.container.getObject(id).script.toJSON()).includes(m), { id, m }), 30000), u.name + '의 편집이 상대에게 ' + (Date.now() - t) + 'ms, 멈칫 ' + await stall(A) + '/' + await stall(B) + 'ms');
}
t = Date.now(); await A.ev(() => __entrylink.app.act('commit', { br: 'main', m: '고침' })); ok(true, '커밋 ' + (Date.now() - t) + 'ms');
t = Date.now(); await A.ev(() => { const r = __entrylink.app.repo, h = r.history(r.headOf('main'), 9); return __entrylink.app.act('restore', { br: 'main', commit: h.at(-1).id }); });
ok(await until(async () => { d = await diff(); return !d.length && !(await B.ev(() => JSON.stringify(Entry.exportProject()))).includes('70001.25'); }, 40000), '되돌리기 ' + (Date.now() - t) + 'ms', d);
t = Date.now(); await B.open(); ok(await until(async () => (await B.state()).phase === 'team', 90000), '새로 고침 뒤 다시 들어옴 ' + (Date.now() - t) + 'ms', await B.state());
await until(async () => { d = await diff(); return !d.length; }, 20000); ok(!d.length, '여전히 같음', d);
console.log('저장 공간', await A.ev(async () => Math.round((await navigator.storage.estimate()).usage / 1048576) + 'MB'));
await done();
