// P2P 방식(진짜 PeerJS 공개 서버 + 진짜 WebRTC)·통신 방식 고르기·채팅·확대/축소한 화면의 커서: node e2e_p2p.mjs [--show]
import { user, ok, until, sleep, done, move, start, same } from './browser.mjs';

const A = await user('방장'), B = await user('두리');
await Promise.all([A.open(), B.open()]);

console.log('■ 만들기·들어가기');
await A.panel(); await A.ui('[data-n=name]').fill('방장'); await A.ui('[data-n=team]').fill('직접팀');
await A.ui('[data-mode=p2p]').check();
ok(await A.ui('[data-n=where]').count() === 0, 'P2P를 고르면 만들기 주소를 묻지 않음'); await A.shot('p2p_1_home');
await A.ui('button').filter({ hasText: '지금 작품으로 팀 만들기' }).click();
ok(await until(() => A.ui('.modal').filter({ hasText: 'IP' }).count(), 8000), '만들기 전에 IP가 보인다고 알림');
await A.ui('.modal button').filter({ hasText: 'P2P로 만들기' }).click();
ok(await until(async () => (await A.state()).phase === 'team', 60000), 'P2P 팀을 만듦', await A.state());
ok(await A.ev(() => __entrylink.app.isHub() && /^[0-9a-f]{32}\.p2p$/.test(__entrylink.app.team.host)), '서버 없이 이 브라우저가 중심');
await A.add([start, move(1111)], 60, 60);
const link = await A.ev(() => __entrylink.app.makeInvite('editor', null));
await B.panel(); await B.ui('[data-n=inv]').fill(link); await B.ui('[data-n=name]').fill('두리');
await B.ui('button').filter({ hasText: '팀에 들어가기' }).click();
ok(await until(() => B.ui('.modal').filter({ hasText: '팀장이 내 인터넷 주소(IP)를 알 수 있고' }).count(), 8000), '들어가기 전에 IP가 보인다고 알림');
await B.ui('.modal button.main').filter({ hasText: /^들어가기$/ }).click();
await B.ui('.modal button.main').filter({ hasText: /^바꾸고 들어가기$/ }).click({ timeout: 2500 }).catch(() => {});
ok(await until(async () => (await B.state()).phase === 'team', 60000), '참가자가 WebRTC로 들어옴', await B.state());
ok(await same(A, B), '두 화면의 작품이 같음');
await B.add([start, move(2222)], 60, 200); ok(await same(A, B) && (await A.code()).includes('2222'), '참가자의 편집이 방장에게');

console.log('■ 채팅');
await B.ev(() => document.querySelector('#entrylink-root').shadowRoot.querySelector('.panel').hidden = true);
const threads = () => A.ev(() => Entry.playground.object.script.getThreads().length), had = await threads();
await A.panel('chat'); await A.ui('[data-n=say]').fill('<img src=x onerror=alert(1)> 안녕'); await A.ui('[data-n=say]').press('Enter');
ok(await until(() => B.ui('.toast').filter({ hasText: '방장: <img src=x' }).count(), 8000), '창을 닫고 있으면 알림으로, 글은 글 그대로');
ok(await B.ui('.fab').filter({ hasText: '새 글 1' }).count() === 1, '안 읽은 수');
await B.panel('chat'); ok(await until(() => B.ui('.chat .msg').filter({ hasText: '안녕' }).count(), 5000) && await B.ui('.fab').filter({ hasText: '새 글' }).count() === 0, '채팅 칸에 보이고 읽음 표시');
await B.ui('[data-n=say]').click(); await B.ui('[data-n=say]').pressSequentially('치는 중');
await A.ui('[data-n=say]').fill('먼저 보냄'); await A.ui('[data-n=say]').press('Enter');
ok(await until(() => B.ui('.chat .msg').filter({ hasText: '먼저 보냄' }).count(), 5000) && await B.ui('[data-n=say]').inputValue() === '치는 중', '치는 중에도 새 글이 보이고 쓰던 글은 그대로');
await B.ui('[data-n=say]').press('Enter'); ok(await until(() => A.ui('.chat .msg').filter({ hasText: '치는 중' }).count(), 5000) && await B.ui('[data-n=say]').inputValue() === '', '보내면 비움');
await B.shot('p2p_2_chat');
ok(await threads() === had, '채팅 칸의 글쇠가 엔트리에 새지 않음', [had, await threads()]);
for (const u of [A, B]) await u.ev(() => document.querySelector('#entrylink-root').shadowRoot.querySelector('.panel').hidden = true);

console.log('■ 확대·축소한 화면의 커서');
const zoom = (u, s) => u.ev(s => Entry.getMainWS().setScale(s), s);
// 첫 묶음(1111)의 둘째 블록이 화면에서 차지하는 자리, 첫 블록의 왼쪽 위(묶음의 자리)
const spot = u => u.ev(() => { const t = Entry.playground.object.script.getThreads().find(t => JSON.stringify(t.toJSON()).includes('1111')), h = t.getFirstBlock().view.svgGroup.getScreenCTM(), r = t.getBlocks()[1].view._path.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, ox: h.e, oy: h.f }; });
const remote = u => u.ev(() => { const c = __entrylink.overlay._root.querySelector('.cur'); if (!c || c.hidden) return null; const m = new DOMMatrix(getComputedStyle(c).transform), b = c.parentElement.getBoundingClientRect(); return { x: b.left + m.e, y: b.top + m.f }; });
for (const [sa, sb] of [[1, 1.5], [1.5, 0.7], [0.6, 2]]) {
  await zoom(A, sa); await zoom(B, sb); await sleep(700);
  const a = await spot(A), b = await spot(B), fx = 0.7, fy = 0.5, px = a.x + a.w * fx, py = a.y + a.h * fy;
  await A.page.mouse.move(px - 40, py - 30); await sleep(500); await A.page.mouse.move(px, py); await sleep(1500);
  const c = await remote(B), want = { x: b.x + b.w * fx, y: b.y + b.h * fy };
  ok(c && Math.abs(c.x - want.x) < 6 && Math.abs(c.y - want.y) < 6, `블록 위의 커서가 같은 블록의 같은 곳에 (보내는 쪽 ${sa}배, 보는 쪽 ${sb}배)`, { c, want });
  // 블록이 없는 빈 곳: 블록 묶음의 자리로 잰 같은 곳
  const ex = a.ox + 420, ey = a.oy + 440;
  await A.page.mouse.move(ex, ey); await sleep(1500);
  const d = await remote(B), w2 = { x: b.ox + 420, y: b.oy + 440 };
  ok(d && Math.abs(d.x - w2.x) < 10 && Math.abs(d.y - w2.y) < 10, `빈 곳의 커서 (${sa}배 → ${sb}배)`, { d, w2 });
}
await A.page.mouse.move((await spot(A)).x + 30, (await spot(A)).y + 10); await sleep(1200); await B.shot('p2p_3_zoom');
await zoom(A, 1); await zoom(B, 1);

console.log('■ 방장이 나갔다 돌아옴');
await B.ev(() => { window.seen = new Set(); setInterval(() => seen.add(__entrylink.app.conn?.state), 100); });
await A.open();
ok(await until(() => B.ev(() => seen.has('retry')), 40000), '방장이 새 화면을 열면 끊김을 앎', await B.ev(() => [...seen]));
await sleep(3000);
if ((await A.state()).phase !== 'team') { await A.panel(); await A.ui('.it').filter({ hasText: '직접팀' }).locator('button').filter({ hasText: '들어가기' }).click(); await A.ui('.modal button.main').filter({ hasText: '바꾸고 들어가기' }).click({ timeout: 2500 }).catch(() => {}); }
ok(await until(async () => (await A.state()).phase === 'team', 60000), '방장이 다시 들어옴', await A.state());
ok((await A.code()).includes('1111') && (await A.code()).includes('2222'), '팀 작품이 방장 브라우저에 남아 있음', await A.code());
ok(await until(async () => (await B.state()).conn?.state === 'on', 60000), '참가자가 저절로 다시 이어짐', await B.state());
await B.add([start, move(3333)], 60, 340); ok(await until(async () => (await A.code()).includes('3333'), 15000), '다시 편집이 오감');
ok(await A.ev(() => __entrylink.app.chats().length) === 3, '채팅 기록도 남음', await A.ev(() => __entrylink.app.chats()));
await done();
