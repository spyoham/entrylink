// 실제 만들기 화면(playentry.org/ws/new, 로그인 없음)에서 브라우저 세 개로: 실제 PeerJS 공개 서버 + 실제 WebRTC.
// 아무것도 저장하지 않는다.   node e2e_admin.mjs [--show]   관리 기능: 열쇠 파일, 관리자, 담당, 잠금, 보호, 내보내기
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

const A = await user('하나'), B = await user('두리'), C = await user('세찬');
await Promise.all([A.open(), B.open(), C.open()]);
console.log('■ 팀 만들기와 초대');
await A.panel();
await A.ui('[data-n=name]').fill('하나'); await A.ui('[data-n=team]').fill('시험팀');
await A.ui('button', { }).filter({ hasText: '지금 작품으로 팀 만들기' }).click();
ok(await until(async () => (await A.state()).phase === 'team', 40000), '팀을 만들고 들어감', await A.state());
ok(await until(async () => (await A.state()).conn?.state === 'host', 5000), '만든 사람이 중계를 맡음', (await A.state()).conn);
await A.shot('1_made');
await A.ui('button').filter({ hasText: '만들고 복사' }).click();
const link = await until(() => A.ev(() => navigator.clipboard.readText().catch(() => null)), 5000) || await A.ev(() => __entrylink.app.inviteLink(__entrylink.app.invites()[0]));
ok(/^https:\/\/playentry\.org\/ws\/new#entrylink=ET2\./.test(link), '초대 링크가 복사됨', link);
for (const u of [B, C]) {
  if (u === B) { await B.page.goto('about:blank'); await B.open(link.slice(link.indexOf('#'))); } else { await C.panel(); await C.ui('[data-n=inv]').fill(link); }
  await until(() => u.ui('[data-n=name]').isVisible(), 8000);
  await u.ui('[data-n=name]').fill(u.name);
  const t = Date.now();
  await u.enter();
  ok(await until(async () => (await u.state()).phase === 'team', 60000), `${u.name} 들어옴 (${Date.now() - t}ms)`, await u.state());
}
ok(await until(() => A.ev(() => __entrylink.app.guest.people.size === 3), 8000), '세 명이 보임');


const mid = u => u.ev(() => __entrylink.app.me.mid), role = u => u.ev(() => { const r = __entrylink.app.guest.role; return r.scope ? 'scope' : r.role; });
const setSel = (name, v) => A.ui('.it').filter({ hasText: name }).locator('select').selectOption(v);
console.log('■ 관리자 임명과 강등');
await A.panel('set');
await setSel('두리', 'admin');
ok(await until(async () => await role(B) === 'admin'), '화면에서 관리자로 임명');
await B.panel('set'); await B.ui('button').filter({ hasText: '만들고 복사' }).click();
const link2 = await until(() => B.ev(() => { const a = __entrylink.app, i = a.invites().find(x => x.by === a.me.mid); return i ? a.inviteLink(i) : null; }));
ok(!!link2, '관리자도 초대장을 만듦'); await B.shot('7_admin');
const D = await user('네오'); await D.open(); await D.panel(); await D.ui('[data-n=inv]').fill(link2); await D.ui('[data-n=name]').fill('네오'); await D.enter();
ok(await until(async () => (await D.state()).phase === 'team', 60000), '관리자가 준 초대장으로 들어옴', await D.state());
await setSel('두리', 'editor');
ok(await until(async () => await role(B) === 'editor'), '관리자를 편집자로 내림');
await sleep(1000);
ok(await role(D) === 'editor', '그가 초대한 사람은 그대로 남음', await role(D));
console.log('■ 담당 오브젝트');
await A.ev(() => { const p = Entry.playground.object; Entry.container.addCloneObject(p, p.scene.id); });
const objs = await until(() => C.ev(() => { const o = __entrylink.app.objects(); return o.length === 2 ? o : null; }));
ok(!!objs, '오브젝트를 더하면 모두에게', objs);
await until(() => D.ev(() => __entrylink.app.objects().length === 2));
await A.panel('set'); await setSel('세찬', 'scope'); await A.ui('.modal label').nth(0).click(); await A.ui('.modal button.main').filter({ hasText: '확인' }).click();
ok(await until(async () => await role(C) === 'scope'), '화면에서 담당을 정함', await role(C));
const mine = await C.ev(() => __entrylink.app.guest.role.scope.objs[0]), other = objs.find(o => o.id !== mine).id;
await C.ev(id => Entry.container.selectObject(id), mine); await C.add([move(71)]);
ok(await until(() => A.ev(id => Entry.container.getObject(id).script.stringify().includes('71'), mine)), '맡은 오브젝트는 고침');
await C.ev(id => Entry.container.selectObject(id), other); await C.add([move(72)]);
ok(await until(async () => !(await C.code()).includes('"72"')) && !await A.ev(id => Entry.container.getObject(id).script.stringify().includes('"72"'), other), '맡지 않은 오브젝트는 되돌아감');
ok(await until(() => C.ev(() => { const b = __entrylink.overlay._root.querySelector('.bar'); return !b.hidden && b.textContent.includes('맡은 오브젝트가 아니에요'); })), '안내 띠'); await C.shot('8_scope');
console.log('■ 블록 잠금');
for (const u of [A, B]) await u.ev(id => Entry.container.selectObject(id), mine);
await A.ev(() => { const b = Entry.playground.object.script.getThreads()[0].getFirstBlock(); Entry.getMainWS().board.setSelectedBlock(b.view); });
await A.panel('team'); await until(() => A.ui('.box button').filter({ hasText: '잠그기' }).nth(1).isVisible()); await A.ui('.box button').filter({ hasText: '잠그기' }).nth(1).click();
ok(await until(() => B.ev(() => __entrylink.app.locks().some(l => l.target.startsWith('blk:')))), '고른 블록을 잠금');
ok(await until(() => B.ev(() => [...__entrylink.overlay._root.querySelectorAll('.lock')].some(x => !x.hidden))), '잠긴 블록 테두리'); await B.shot('9_blocklock');
await B.ev(() => Entry.playground.object.script.getThreads()[0].getFirstBlock().view && Entry.do('destroyThread', Entry.playground.object.script.getThreads()[0]));
await B.add([move(73)], 300, 300);
ok(await until(async () => (await A.code()).includes('"73"')), '잠기지 않은 곳은 고침');
ok(await same(A, B), '잠긴 묶음을 지우면 되돌아옴'); ok((await A.ev(() => Entry.playground.object.script.getThreads().length)) >= 2, '잠긴 묶음이 남아 있음');
console.log('■ 보호 브랜치');
await A.panel('br'); await A.ui('button').filter({ hasText: '보호하기' }).first().click();
await until(() => B.ev(() => __entrylink.app.repo.branches()[0].protect)); await B.add([move(74)], 400, 300);
ok(await until(async () => !(await B.code()).includes('"74"')) && !(await A.code()).includes('"74"'), '보호된 main은 편집자가 바로 못 고침');
await A.add([move(75)], 400, 300); ok(await until(async () => (await B.code()).includes('"75"')), '팀장은 고침');
console.log('■ 열쇠 파일');
const [dl] = await Promise.all([B.page.waitForEvent('download'), (async () => { await B.panel('set'); await B.ui('button').filter({ hasText: '내 열쇠 파일 받기' }).click(); })()]);
const key = fs.readFileSync(await dl.path(), 'utf8'); ok(key.startsWith('ETK2.'), '열쇠 파일을 받음');
const E2 = await user('두리집'); await E2.open(); await E2.panel(); await E2.ui('[data-n=inv]').fill(key); await E2.ui('[data-n=name]').fill('두리'); await E2.enter();
ok(await until(async () => (await E2.state()).phase === 'team', 60000) && await mid(E2) === await mid(B), '다른 브라우저에서 같은 사람으로', await E2.state());
console.log('■ 내보내기와 초대장 없애기');
await A.panel('set'); await setSel('세찬', 'none'); await A.ui('.modal button.red').filter({ hasText: '내보내기' }).click();
ok(await until(async () => (await C.state()).phase === 'home'), '내보내면 바로 끊김');
await C.panel(); await C.ui('button').filter({ hasText: '들어가기' }).first().click(); await C.ui('.modal button.main').filter({ hasText: '바꾸고' }).click({ timeout: 5000 }).catch(() => {});
ok(await until(() => C.ui('.toast').filter({ hasText: '내보내진' }).count(), 30000), '다시 못 들어옴', await C.state());
// 팀을 잊고 같은 초대 링크로 새 사람인 척 들어오기
await until(async () => (await C.state()).phase === 'home');
await C.ev(async () => { const a = __entrylink.app; await a.forget(a.teams()[0].team.id); __entrylink.ui.set('inv', ''); }); ok(await C.ev(() => __entrylink.app.teams().length === 0), '팀 잊기');
await C.panel(); await C.ui('[data-n=inv]').fill(link); await C.ui('[data-n=name]').fill('새사람'); await C.enter();
ok(await until(() => C.ui('.toast').filter({ hasText: '더 이상 쓸 수 없어요' }).count(), 40000), '내보낸 사람이 쓴 초대 링크도 막힘', await C.state());
await until(async () => (await C.state()).phase === 'home'); const link3 = await A.ev(() => __entrylink.app.makeInvite('editor', null)); await C.ev(() => __entrylink.ui.set('inv', '')); await C.panel(); await C.ui('[data-n=inv]').fill(link3); await C.ui('[data-n=name]').fill('돌아온 사람'); await C.enter();
ok(await until(async () => (await C.state()).phase === 'team', 60000) && await role(C) === 'editor', '새 초대장을 주면 다시 들어옴', await C.state());
await done();
