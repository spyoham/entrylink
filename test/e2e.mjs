// 실제 만들기 화면(playentry.org/ws/new, 로그인 없음)에서 브라우저 세 개로: 실제 PeerJS 공개 서버 + 실제 WebRTC.
// 아무것도 저장하지 않는다.   node e2e.mjs [--show]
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
  if (u === B) { await B.page.goto('about:blank'); await B.open(link.slice(link.indexOf('#'))); ok(await B.ev(() => !location.hash && !sessionStorage.getItem('entrylink-inv')), '초대 링크의 비밀이 주소에 남지 않음'); } else { await C.panel(); await C.ui('[data-n=inv]').fill(link); }
  await until(() => u.ui('[data-n=name]').isVisible(), 8000);
  await u.ui('[data-n=name]').fill(u.name);
  const t = Date.now();
  await u.enter();
  ok(await until(async () => (await u.state()).phase === 'team', 60000), `${u.name} 들어옴 (${Date.now() - t}ms)`, await u.state());
}
ok(await until(() => A.ev(() => __entrylink.app.guest.people.size === 3), 8000), '세 명이 보임');

if (!process.argv.includes('--handover')) {
console.log('■ 동시 편집');
t0 = Date.now();
await A.add([start, move(11)], 60, 60);
ok(await until(async () => (await B.code()).includes('"11"') && (await C.code()).includes('"11"')), `하나가 놓은 블록이 모두에게 (${Date.now() - t0}ms)`);
await Promise.all([A.add([move(21)], 60, 260), B.add([move(22)], 260, 260), C.add([move(23)], 260, 60)]);
ok(await until(async () => (await Promise.all(users.map(u => u.code()))).every(c => ['"21"', '"22"', '"23"'].every(x => c.includes(x)))), '셋이 동시에 놓아도 모두 남음');
ok(await same(A, B, C), '세 화면의 블록이 같음');

console.log('■ 커서·선택·위치');
await B.ev(() => { const b = Entry.playground.object.script.getThreads()[0].getFirstBlock(); Entry.getMainWS().board.setSelectedBlock(b.view); });
const r = await B.ev(() => { const q = Entry.getMainWS().board.svg.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height }; });
await B.page.mouse.move(r.x + 200, r.y + 200); await B.page.mouse.move(r.x + 230, r.y + 240, { steps: 4 });
ok(await until(() => A.ev(() => __entrylink.overlay.count() >= 1), 8000), '두리 커서가 하나 화면에 보임');
await sleep(900);
const cur = await until(() => A.ev(() => { const c = [...__entrylink.overlay._root.querySelectorAll('.cur')].find(x => !x.hidden && x.textContent.includes('두리')); if (!c) return null; const q = c.querySelector('svg').getBoundingClientRect(), s = Entry.getMainWS().board.svg.getBoundingClientRect(); return { x: q.left - s.left, y: q.top - s.top }; }));
await sleep(400);
ok(cur && Math.abs(cur.x - 230) < 12 && Math.abs(cur.y - 240) < 12, '커서 자리가 맞음', cur);
ok(await until(() => A.ev(() => [...__entrylink.overlay._root.querySelectorAll('.sel')].some(x => !x.hidden && x.getBoundingClientRect().width > 40))), '고른 블록 테두리');
ok(await until(() => A.ev(() => !!document.querySelector('li.entryContainerListElementWorkspace .entrylink-badge'))), '오브젝트 목록에 보고 있는 사람');
await A.ui('.fab').click(); await sleep(300); await A.shot('2_cursor'); await A.panel('team'); await sleep(300); await A.shot('2_people');

console.log('■ 개별 테스트 실행');
await B.ev(() => Entry.engine.toggleRun());
ok(await until(() => A.ev(() => [...__entrylink.app.guest.people.values()].some(p => p.where && p.where.run)), 8000), '두리만 실행 중으로 보임');
ok(await A.ev(() => !Entry.engine.isState('run')), '하나 화면은 실행되지 않음');
await A.add([move(31)], 60, 400);
await sleep(1500);
await B.ev(() => Entry.engine.toggleStop());
ok(await until(async () => (await B.code()).includes('"31"')), '실행 중에 온 편집은 멈춘 뒤 들어옴');
ok(await same(A, B, C), '실행 뒤에도 같음');

console.log('■ 잠금·권한');
const obj = await A.ev(() => Entry.playground.object.id);
await A.ev(o => __entrylink.app.act('lock', { br: 'main', target: 'obj:' + o, on: true }), obj);
await until(() => C.ev(() => __entrylink.app.locks().length === 1));
const before = await A.code();
await C.add([move(41)], 400, 60);
ok(await until(async () => !(await C.code()).includes('"41"'), 12000) && (await A.code()) === before, '잠긴 오브젝트를 고치면 되돌아감');
ok(await until(() => C.ui('.toast').filter({ hasText: '잠근' }).count(), 8000), '까닭을 알려 줌'); await C.shot('3_locked');
await A.ev(o => __entrylink.app.act('lock', { br: 'main', target: 'obj:' + o, on: false }), obj);
const cMid = await C.ev(() => __entrylink.app.me.mid);
await A.ev(m => __entrylink.app.setRole(m, 'viewer'), cMid);
await until(() => C.ev(() => __entrylink.app.guest.role.role === 'viewer'));
await C.add([move(42)], 400, 120);
ok(await until(async () => !(await C.code()).includes('"42"'), 12000) && !(await A.code()).includes('"42"'), '보기 권한은 못 고침');
await A.ev(m => __entrylink.app.setRole(m, 'editor'), cMid);
await until(() => C.ev(() => __entrylink.app.guest.role.role === 'editor'));

console.log('■ 커밋·브랜치·PR·병합·되돌리기·blame');
await A.panel('log'); await A.ui('[data-n=msg]').fill('첫 커밋'); await A.ui('button.main').filter({ hasText: '커밋' }).click();
ok(await until(() => B.ev(() => __entrylink.app.repo.history(__entrylink.app.repo.headOf('main'), 5)[0].m === '첫 커밋')), '커밋이 모두에게');
await B.panel('br'); await B.ui('[data-n=br]').fill('점프기능'); await B.ui('button').filter({ hasText: '만들고 이동' }).click();
ok(await until(async () => (await B.state()).br === '점프기능'), '두리가 새 브랜치로', await B.state());
await B.add([start, { type: 'move_y', params: [num(77), null] }], 300, 400);
await sleep(2500);
ok(!(await A.code()).includes('"77"'), '브랜치 편집은 main에 안 보임');
await A.add([move(51)], 420, 300);
await B.panel('pr'); await B.ui('[data-n=prT]').fill('점프 추가'); await B.ui('[data-n=prB]').fill('위로 뛰는 블록'); await B.ui('button').filter({ hasText: 'PR 올리기' }).click();
ok(await until(() => C.ev(() => __entrylink.app.prs()[0]?.title === '점프 추가')), 'PR이 모두에게 보임');
await until(() => B.ui('.d .ln.add').count()); await B.shot('4_pr');
ok(await B.ui('.ln.add').filter({ hasText: '77' }).count() > 0, 'PR에 바뀐 블록이 글로 보임', await B.ui('.modal.big').innerText().catch(() => ''));
await B.ui('.modal.big textarea').fill('한번 봐 주세요'); await B.ui('.modal.big button').filter({ hasText: '의견 남기기' }).click();
ok(await until(async () => { const x = await B.ui('.modal.big').innerText(); return x.includes('의견 1') && x.includes('한번 봐 주세요') && !/object HTML|null/.test(x); }), 'PR 의견이 제대로 보임', await B.ui('.modal.big').innerText());
await B.shot('4_pr');
const tooEarly = await B.ev(async () => { const p = __entrylink.app.prs()[0]; try { return await __entrylink.app.act('merge', { from: p.from, to: p.to, picks: {}, pr: p.id }); } catch (e) { return e.message; } });
ok(typeof tooEarly === 'string', '승인 없이는 편집자가 병합 못 함', tooEarly);
await C.ev(async () => __entrylink.app.act('prReview', { id: __entrylink.app.prs()[0].id, v: 'ok' }));
await until(() => A.ev(() => __entrylink.app.prs()[0].ok.length === 1));
await A.panel('pr'); await A.ui('.it.click').first().click(); await A.ui('.mf button').filter({ hasText: '병합' }).click();
ok(await until(async () => { const c = await A.code(); return c.includes('"77"') && c.includes('"51"'); }), '병합하면 양쪽 편집이 다 들어옴');
ok(await until(() => B.ev(() => __entrylink.app.prs()[0].state === 'merged')), 'PR이 병합됨으로');
await A.ui('.x').last().click().catch(() => {});
await A.panel('team'); await A.ui('button').filter({ hasText: '누가 고쳤나' }).click();
const blame = await until(async () => { const t = await A.ui('.modal.big').innerText(); return t.includes('두리') && t; }); await sleep(5200); await A.shot('5_blame');
ok(!/null|object HTML/.test(blame || ''), 'blame 창에 군더더기 글이 없음');
ok(blame && blame.includes('하나') && blame.includes('세찬'), 'blame에 세 사람이 나옴', blame);
await A.ui('.modal.big .x').click();
// 같은 곳을 다르게 고친 두 브랜치 → 충돌 고르기
await B.ev(() => __entrylink.app.go('main')); await until(async () => (await B.state()).br === 'main');
await B.ev(() => __entrylink.app.act('branch', { name: '충돌', from: 'main' })); await B.ev(() => __entrylink.app.go('충돌'));
const setNum = (u, from, to) => u.ev(({ from, to }) => { for (const t of Entry.playground.object.script.getThreads()) for (const b of t.getBlocks()) { const p = b.params[0]; if (p && p.params && String(p.params[0]) === from) { p.view.getParam(0).setValue(to); __entrylink.adapter.markAllDirty(); return true; } } return false; }, { from, to });
await setNum(B, '11', '111'); await setNum(A, '11', '112');
await until(() => B.ev(() => !__entrylink.app.status().sending && __entrylink.app.changedCount() > 0)); await until(() => A.ev(() => !__entrylink.app.status().sending && __entrylink.app.changedCount() > 0)); await sleep(1500);
const cf = await A.ev(() => __entrylink.app.act('merge', { from: '충돌', to: 'main', picks: {} }));
ok(cf.conflicts && cf.conflicts.length === 1, '같은 블록을 다르게 고치면 충돌로 물어봄', cf);
await A.panel('br');
await A.ui('.it').filter({ hasText: '충돌' }).locator('button', { hasText: '여기로 합치기' }).click(); await A.ui('.modal button.main').filter({ hasText: '합치기' }).click();
await until(() => A.ui('.two').count()); await A.shot('6_conflict');
await A.ui('button').filter({ hasText: '모두 충돌 쪽' }).click(); await A.ui('button').filter({ hasText: '고른 대로 병합' }).click();
ok(await until(async () => { const c = await A.code(); return c.includes('"111"') && !c.includes('"112"'); }), '고른 쪽으로 병합됨');
const first = await A.ev(() => __entrylink.app.repo.history(__entrylink.app.repo.headOf('main'), 50).find(c => c.m === '첫 커밋').id);
await A.ev(id => __entrylink.app.act('restore', { br: 'main', commit: id }), first);
ok(await until(async () => { const [a, c] = [await A.code(), await C.code()]; return a === c && !a.includes('"77"') && a.includes('"31"'); }), '되돌리기가 모두에게');

await B.ev(() => __entrylink.app.go('main')); await until(async () => (await B.state()).br === 'main');
}
console.log('■ 중계가 나감');
await C.ev(() => __entrylink.app.guest.fill());
await A.page.goto('about:blank'); t0 = Date.now();
ok(await until(async () => { const s = [await B.state(), await C.state()].map(x => x.conn?.state).sort().join(); return s === 'guest,host'; }, 60000), `남은 사람이 이어받음 (${Date.now() - t0}ms)`, [await B.state(), await C.state()]);
if (process.argv.includes('--handover')) for (const u of [B, C]) console.log(u.name, (await u.ev(() => __entrylink.app.diagnostics())).split('--- 최근 기록 ---')[1]);
await B.add([move(61)], 60, 500); await C.add([move(62)], 300, 500);
ok(await until(async () => (await C.code()).includes('"61"') && (await B.code()).includes('"62"')), '이어받은 뒤에도 함께 편집');
await A.open();
// 90초 안에 같은 탭에서 다시 열면 스스로 들어간다
ok(await until(async () => (await A.state()).phase === 'team' && (await A.code()).includes('"61"'), 60000), '나갔던 팀장이 페이지를 다시 열면 스스로 들어와 최신 작품을 받음', await A.state());
ok(await same(A, B, C), '끝까지 세 화면이 같음');
await done();
