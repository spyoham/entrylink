// 변수·리스트·장면·글상자·모양·함수·실행 취소, 이름에 넣은 HTML, 탭 두 개, 끊긴 채 닫기, 안 열리는 작품: node e2e_features.mjs [--show]
import { fs, user, ok, until, sleep, sv, num, move, start, same, done, frames } from './browser.mjs';
const A = await user('하나'), B = await user('두리');
await Promise.all([A.open(), B.open()]);
ok(await A.make('요소시험'), '팀 만들기', await A.state());
const link = await A.ev(() => __entrylink.app.makeInvite('editor', null));
await B.join(link); ok(await until(async () => (await B.state()).phase === 'team', 60000), '들어오기', await B.state());
// 두 화면에서 내보낸 작품이 (화면마다 다른 값을 빼고) 같은가
const snap = u => u.ev(() => { const a = __entrylink.adapter; a.markAllDirty(); const x = a.exportUnits(); if (!x) return null; const o = {}; for (const k of Object.keys(x).sort()) o[k] = x[k]; return o; });
const diffOf = async () => { const [a, b] = [await snap(A), await snap(B)]; if (!a || !b) return ['읽기 실패']; return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).map(k => k + ' :: ' + String(a[k]).slice(0, 160) + ' <> ' + String(b[k]).slice(0, 160)); };
const step = async (name, u, f, arg, check) => {
  const o = u === A ? B : A;
  let err = null; try { await u.ev(f, arg); } catch (e) { err = e.message.split('\n')[0]; }
  if (err) { ok(false, name + ' (조작 실패)', err); return; }
  const got = check ? await until(() => o.ev(check, arg), 9000) : true;
  let d = null; await until(async () => { d = await diffOf(); return !d.length; }, 9000);
  const st = [await A.state(), await B.state()];
  ok(got && !d.length && st.every(x => !x.st.paused), name, { 상대화면: !!got, 다른조각: d, 멈춤: st.map(x => x.st.paused) });
};
console.log('■ 엔트리의 요소들이 상대에게 가는가');
await step('변수 만들기', A, () => Entry.variableContainer.addVariable({ name: '점수', value: 7, variableType: 'variable' }), null, () => Entry.variableContainer.variables_.some(v => v.name_ === '점수' && String(v.value_) === '7'));
await step('변수 이름·값 바꾸기', B, () => { const v = Entry.variableContainer.variables_.find(x => x.name_ === '점수'); v.setName('득점'); v.setValue(12); }, null, () => Entry.variableContainer.variables_.some(v => v.name_ === '득점' && String(v.value_) === '12'));
await step('리스트 만들기(항목 300개)', A, () => Entry.variableContainer.addList({ name: '목록', variableType: 'list', array: Array.from({ length: 300 }, (_, i) => ({ data: '항목' + i })) }), null, () => Entry.variableContainer.lists_.some(v => v.name_ === '목록' && v.array_.length === 300));
await step('신호 만들기', B, () => Entry.variableContainer.addMessage({ name: '출발', id: Entry.generateHash() }), null, () => Entry.variableContainer.messages_.some(m => m.name === '출발'));
await step('장면 더하기', A, () => Entry.scene.addScene(), null, () => Entry.scene.getScenes().length === 2);
await step('장면 이름 바꾸기', B, () => { const s = Entry.scene.getScenes()[1]; s.name = '둘째 장면'; if (s.inputField) s.inputField.value = s.name; }, null, () => Entry.scene.getScenes()[1].name === '둘째 장면');
await A.ev(() => Entry.scene.selectScene(Entry.scene.getScenes()[0])); await B.ev(() => Entry.scene.selectScene(Entry.scene.getScenes()[0]));
await step('글상자 더하기', A, () => Entry.container.addObject({ id: Entry.generateHash(), name: '안내', objectType: 'textBox', text: '안녕 & <b>하세요</b>', sprite: { sounds: [], pictures: [] }, entity: { x: 10, y: 20, regX: 0, regY: 0, scaleX: 1, scaleY: 1, rotation: 0, direction: 90, width: 120, height: 24, font: '20px Nanum Gothic', visible: true, colour: '#000000', text: '안녕 & <b>하세요</b>', textAlign: 0, lineBreak: false, bgColor: 'transparent' } }, 0), null, () => Entry.container.getAllObjects().some(o => o.name === '안내' && o.entity.getText().includes('<b>')));
await step('오브젝트 이름·위치·크기', B, () => { const o = Entry.container.getAllObjects().find(x => x.objectType === 'sprite'); o.setName('주인공'); o.entity.setX(55); o.entity.setY(-30); o.entity.setSize(60); o.updateCoordinateView && o.updateCoordinateView(true); }, null, () => Entry.container.getAllObjects().some(o => o.name === '주인공' && Math.round(o.entity.getX()) === 55));
await step('모양 더하기(복제)', A, () => { const o = Entry.container.getAllObjects().find(x => x.objectType === 'sprite'); const p = { ...o.pictures[0].toJSON?.() ?? o.pictures[0], id: Entry.generateHash(), name: '새 모양' }; delete p.view; o.addPicture(p); }, null, () => Entry.container.getAllObjects().some(o => o.pictures.some(p => p.name === '새 모양')));
await step('함수 만들기', B, () => { const c = [[{ id: 'fd01', type: 'function_create', params: [{ id: 'fd02', type: 'function_field_label', params: ['뛰기', null] }, null], statements: [], x: 40, y: 40 }]]; const f = new Entry.Func({ id: 'fnAA', type: 'normal', content: JSON.stringify(c), localVariables: [], useLocalVariables: false, blocks: JSON.stringify(c) }); Entry.variableContainer.saveFunction(f); f.generateBlock && f.generateBlock(true); }, null, () => !!Entry.variableContainer.functions_.fnAA);
await step('함수를 쓰는 블록과 변수 블록', A, () => { const o = Entry.container.getAllObjects().find(x => x.objectType === 'sprite'); Entry.container.selectObject(o.id); const v = Entry.variableContainer.variables_.find(x => x.name_ === '득점'); Entry.do('addThread', [{ type: 'when_run_button_click', params: [null], x: 300, y: 60 }, { type: 'func_fnAA', params: [null] }, { type: 'change_variable', params: [v.id_, { type: 'number', params: ['3'] }, null] }], o.script.getThreads().length); }, null, () => Entry.container.getAllObjects().some(o => JSON.stringify(o.script.toJSON()).includes('func_fnAA')));
const blame = await B.ev(() => { const a = __entrylink.app, u = a.repo.lives.get('main').units, k = [...u.keys()].find(x => x.startsWith('code:') && u.get(x).includes('func_fnAA')); return EtMerge.lines(k, u.get(k)).map(l => EtText.text(l.b, u, k.slice(5))); });
ok(blame.some(x => x.includes('뛰기')) && blame.some(x => x.includes('득점') && x.includes('3')), '함수·변수 블록이 이름으로 읽힘', blame);
await step('오브젝트 순서 바꾸기', B, () => Entry.container.moveElement(0, 1), null, null);
console.log('■ 이름에 넣은 HTML이 상대 화면에서 실행되지 않음');
const X = n => `<img src=x onerror="window.__pwn=(window.__pwn||[]).concat('${n}')">`;
await A.ev(X => { const x = new Function('n', 'return ' + X); const V = Entry.variableContainer; V.addVariable({ name: x('v'), value: x('vv'), variableType: 'variable' }); V.addList({ name: x('l'), variableType: 'list', array: [{ data: x('li') }] }); V.addMessage({ name: x('m'), id: Entry.generateHash() }); const o = Entry.container.getAllObjects().find(q => q.objectType === 'sprite'); o.setName(x('o')); const sc = Entry.scene.getScenes()[1]; sc.name = x('s'); }, X.toString().slice(5));
await B.ev(() => { __entrylink.adapter.markAllDirty(); });
ok(await until(() => B.ev(() => Entry.variableContainer.variables_.some(v => String(v.name_).includes('onerror')) && Entry.container.getAllObjects().some(o => o.name.includes('onerror'))), 12000), '이름이 글 그대로 감');
for (const t of ['team', 'log', 'br', 'pr', 'set']) { await B.panel(t); await sleep(250); }
await B.ev(() => { for (const o of Entry.container.getAllObjects()) Entry.container.selectObject(o.id); for (const m of ['variable', 'picture', 'sound', 'code']) { try { Entry.playground.changeViewMode(m); } catch { /* 없는 화면 */ } } }); await sleep(1500);
await B.page.evaluate(() => { Entry.engine.toggleRun(); }); await sleep(1200); await B.page.evaluate(() => { Entry.engine.toggleStop(); }); await sleep(600);
ok(!(await B.ev(() => window.__pwn)), '실행되지 않음', await B.ev(() => window.__pwn));
ok(await B.ev(() => ![...document.querySelectorAll('img')].some(i => i.getAttribute('src') === 'x') && !__entrylink.ui._root.querySelector('img') && !__entrylink.overlay._root.querySelector('img')), '태그로 풀리지 않음');
await A.ev(() => { const V = Entry.variableContainer; for (const v of [...V.variables_]) if (String(v.name_).includes('onerror')) V.removeVariable(v); for (const v of [...V.lists_]) if (String(v.name_).includes('onerror')) V.removeList(v); for (const v of [...V.messages_]) if (String(v.name).includes('onerror')) V.removeMessage(v); Entry.container.getAllObjects().find(q => q.objectType === 'sprite').setName('주인공'); Entry.scene.getScenes()[1].name = '둘째 장면'; });
console.log('■ 실행 취소');
await A.add([move(81)], 80, 300); await until(async () => (await B.ev(() => JSON.stringify(Entry.exportProject()))).includes('"81"'));
await A.ev(() => Entry.stateManager.undo());
ok(await until(async () => !(await A.code()).includes('"81"') && !(await B.ev(() => JSON.stringify(Entry.exportProject()))).includes('"81"'), 9000), '방금 한 것을 취소하면 모두에게서 취소됨');
await A.add([move(83)], 80, 300); await B.ev(() => { const o = Entry.container.getAllObjects().find(x => x.objectType === 'sprite'); Entry.container.selectObject(o.id); }); await B.add([move(82)], 320, 300);
await until(async () => (await A.code()).includes('"82"') && (await B.code()).includes('"83"'));
await A.ev(() => Entry.stateManager.undo()); await sleep(1500);
{ let d; await until(async () => { d = await diffOf(); return !d.length; }, 9000); ok((await A.code()).includes('"82"') && (await B.code()).includes('"82"') && !d.length, '내가 취소해도 상대 편집은 지워지지 않음', d); }
await step('오브젝트 지우기', A, () => { const o = Entry.container.getAllObjects().find(x => x.name === '안내'); Entry.container.removeObject(o); }, null, () => !Entry.container.getAllObjects().some(o => o.name === '안내'));
await step('장면 지우기', B, () => Entry.scene.removeScene(Entry.scene.getScenes()[1]), null, () => Entry.scene.getScenes().length === 1);
console.log('■ 닫자마자 다시 열기(혼자)');
await B.ev(() => __entrylink.app.leave(true)); await sleep(1500);
await A.add([move(91)], 80, 420); await sleep(350);
await A.open(); // 편집하고 0.35초 만에 새로 고침
ok(await until(async () => (await A.state()).phase === 'team', 60000), '혼자 새로 고쳐도 스스로 다시 열림', await A.state());
ok(await until(() => A.ev(() => [...__entrylink.app.repo.lives.get('main').units.values()].join().includes('"91"') && JSON.stringify(Entry.exportProject()).includes('91')), 8000), '닫기 직전 편집이 남아 있음');
await A.add([move(93)], 80, 420); await A.page.evaluate(() => { Entry.engine.toggleRun(); }); await sleep(60); ok(await A.ev(() => Entry.engine.isState('run')), '고치자마자 실행함');
await A.open(); await until(async () => (await A.state()).phase === 'team', 60000);
ok(await until(() => A.ev(() => [...__entrylink.app.repo.lives.get('main').units.values()].join().includes('"93"') && JSON.stringify(Entry.exportProject()).includes('93')), 8000), '실행한 채 닫아도 실행 직전 편집이 남아 있음');
console.log('■ 같은 브라우저에서 탭 두 개');
const before2 = await A.ev(() => { const r = __entrylink.app.repo; return r.has.size; });
const p2 = await A.ctx.newPage(); await p2.goto('https://playentry.org/ws/new', { waitUntil: 'domcontentloaded' });
p2.getByText('아니요', { exact: true }).first().click({ timeout: 15000 }).catch(() => {});
await p2.waitForFunction(() => window.__entrylink && __entrylink.adapter.ready(), null, { timeout: 60000 }); await sleep(1500);
const second = await p2.evaluate(async () => { const a = __entrylink.app; try { await Promise.race([a.open(a.teams()[0].team.id, '하나', { again: true }), new Promise(r => setTimeout(r, 15000))]); } catch (e) { return '거절: ' + e.message; } for (let i = 0; i < 100 && a.phase !== 'team'; i++) await new Promise(r => setTimeout(r, 100)); return a.phase; });
ok(/^거절/.test(second), '두 번째 탭은 까닭을 알리고 막음(같은 저장소를 둘이 쓰면 깨질 수 있음)', second);
ok((await A.state()).phase === 'team' && await A.ev(n => __entrylink.app.repo.has.size >= n, before2), '첫 탭은 그대로');
// 두 탭이 저마다 팀을 만들어도 서로의 팀(과 팀장 열쇠)을 지우지 않는다
const made = await p2.evaluate(async WHERE => { const a = __entrylink.app; await a.createTeam('둘째탭', '하나', WHERE); for (let i = 0; i < 150 && a.phase !== 'team'; i++) await new Promise(r => setTimeout(r, 100)); await a.leave(true); return a.teams().length; }, `http://${sv.host}/#${(await import('./real.mjs')).KEY}`);
ok(made === 2, '둘째 탭에서 다른 팀 만들기', made);
await A.ev(async () => { const a = __entrylink.app; await a.makeInvite('viewer', null); await a.leave(true); }); await A.open(); ok(await until(() => A.ev(() => __entrylink.app.teams().length === 2 && __entrylink.app.teams().every(t => t.owner)), 8000), '두 팀이 모두 남음', await A.ev(() => __entrylink.app.teams().map(t => t.team.name)));
await p2.close();
console.log('■ 끊긴 동안의 일');
await A.ev(async () => { const a = __entrylink.app; await a.open(a.teams().find(t => t.team.name === '요소시험').team.id, '하나', { again: true }); }); await until(async () => (await A.state()).phase === 'team', 60000);
await B.open(); await B.ev(async () => { const a = __entrylink.app; if (a.phase === 'home') await a.open(a.teams()[0].team.id, '두리', { again: true }); }); ok(await until(async () => (await B.state()).phase === 'team', 60000), '다시 들어옴', await B.state());
await A.ev(m => __entrylink.app.setRole(m, 'editor', { objs: [Entry.playground.object.id] }), await B.ev(() => __entrylink.app.me.mid)); await until(() => B.ev(() => !!__entrylink.app.guest.role.scope));
await sv.down(); await until(() => B.ev(() => !__entrylink.app.guest.link), 20000); await B.add([move(95)], 500, 300); await sleep(600);
await B.page.goto('about:blank'); await sv.up({ vars: { MAX_TEAMS: '20' } }); await until(async () => (await A.state()).conn?.state === 'on', 60000);
await A.ev(m => __entrylink.app.setRole(m, 'viewer', null), await A.ev(() => [...__entrylink.app.guest.roster.values()].find(x => x.name === '두리').mid)); await A.ev(m => __entrylink.app.setRole(m, 'editor', null), await A.ev(() => [...__entrylink.app.guest.roster.values()].find(x => x.name === '두리').mid));
await B.open(); // 끊긴 채 편집하고 창을 닫았다가 다시 엶
await B.ev(async () => { const a = __entrylink.app; if (a.phase === 'home') await a.open(a.teams()[0].team.id, '두리', { again: true }); }); await until(async () => (await B.state()).phase === 'team', 60000);
ok(await until(() => B.ev(() => __entrylink.app.aside().length === 1), 8000) && !(await A.code()).includes('"95"'), '못 보낸 편집이 따로 남음', await B.ev(() => __entrylink.app.aside()));
await B.panel('log'); await B.ui('button').filter({ hasText: '지금 작품에 넣기' }).click();
ok(await until(async () => (await A.code()).includes('"95"'), 12000), '다시 넣으면 팀에 들어감'); ok(await until(() => B.ev(() => !__entrylink.app.aside().length)), '목록에서 사라짐');
console.log('■ 엔트리가 못 여는 작품이 들어왔을 때');
await A.ev(async m => { const a = __entrylink.app; await a.setRole(m, 'editor', null); await a.act('commit', { br: 'main', m: '멀쩡한 때' }); }, await B.ev(() => __entrylink.app.me.mid)); await until(() => B.ev(() => !__entrylink.app.guest.role.scope));
const raw = (ch) => B.ev(ch => { const g = __entrylink.app.guest, s = g.client.server, o = {}; for (const [k, m] of Object.entries(ch)) o[k] = { full: s.get(k) ?? null, m }; g.link.send({ t: 'put', br: 'main', pid: 'raw' + Math.random(), ch: o }); }, ch);
await raw({ ['code:' + await B.ev(() => Entry.playground.object.id)]: 'x' }); await sleep(800); ok((await A.state()).st.paused == null && !(await diffOf()).length, '글이 깨진 것은 서버가 막음');
// 서버는 엔트리가 못 여는 꼴로 알려진 것을 모두 막는다. 그래도 모르는 까닭으로 안 열릴 때를 보려고, 이름이 '못 여는 것'인 오브젝트를 넣으려 하면 멈추게 해 둔다
const trap = u => u.ctx.addInitScript(() => { const t = setInterval(() => { const a = window.__entrylink?.adapter; if (!a) return; clearInterval(t); for (const n of ['loadAll', 'apply']) { const f = a[n]; a[n] = (...x) => { if (JSON.stringify(x[0] instanceof Map ? [...x[0]] : x[0]).includes('못 여는 것')) throw new Error('시험: 못 엶'); return f.apply(a, x); }; } }, 1); });
await trap(A); await trap(B);
await raw({ 'obj:bad0': '{"id":"bad0","name":"깨진 것","objectType":"sprite","scene":"없는장면","sprite":{"pictures":[{}],"sounds":[null]},"entity":{}}', 'code:bad0': '[]' }); await sleep(800); ok(await A.ev(() => __entrylink.app.guest.client.server.get('obj:bad0') ?? null) === null, '못 여는 꼴은 서버가 막음');
const likely = id => A.ev(id => { const s = __entrylink.app.guest.client.server, k = [...s.keys()].find(k => k.startsWith('obj:')), j = JSON.parse(s.get(k)); return JSON.stringify({ ...j, id, name: '못 여는 것' }); }, id);
const order = await B.ev(() => __entrylink.app.guest.client.server.get('objOrder'));
await raw({ 'obj:bad1': await likely('bad1'), 'code:bad1': '[]', objOrder: JSON.stringify([...JSON.parse(order), 'bad1']) });
await sleep(4000); console.log('       받은 화면:', JSON.stringify([(await A.state()).st.paused, (await B.state()).st.paused]), await A.ui('.modal').allInnerTexts());
await B.ev(() => __entrylink.app.leave(true)); await sleep(500); await B.open();
B.ev(async () => { const a = __entrylink.app; if (a.phase === 'home') await a.open(a.teams()[0].team.id, '두리', { again: true }); }).catch(() => {});
await until(async () => await B.ui('.modal').filter({ hasText: '열지 못했어요' }).count() || (await B.state()).phase === 'team', 60000); await B.shot('10_broken');
const asked = await B.ui('.modal').filter({ hasText: '열지 못했어요' }).count(); console.log('       새로 들어온 사람:', asked ? '되돌릴지 물음' : '그냥 열림');
if (asked) { await B.ui('.modal button').filter({ hasText: '멀쩡한 때' }).click(); ok(await until(async () => (await B.state()).phase === 'team', 40000), '예전 커밋으로 되돌려 들어옴', await B.state()); }
for (let i = 0; i < 3 && await A.ui('.modal').count(); i++) { await A.ui('.modal button.main').first().click(); await sleep(2500); }
ok(await until(async () => (await A.state()).phase === 'team' && !(await A.state()).st.paused && !(await diffOf()).length, 30000), '먼저 있던 사람도 다시 같아짐', [await A.state(), await diffOf()]);
console.log('■ 잠금이 걸린 채 작품이 안 열릴 때');
const lk = await B.ev(() => Entry.playground.object.id); await B.ev(o => __entrylink.app.act('lock', { br: 'main', target: 'obj:' + o, on: true }), lk); await B.add([move(97)], 300, 480); await until(async () => (await A.ev(() => JSON.stringify(Entry.exportProject()))).includes('"97"'));
await raw({ 'obj:bad2': await likely('bad2'), 'code:bad2': '[]', objOrder: JSON.stringify([...JSON.parse(await B.ev(() => __entrylink.app.guest.client.server.get('objOrder'))), 'bad2']) }); await sleep(2500);
await B.ev(() => __entrylink.app.leave(true)); await A.ev(() => __entrylink.app.leave(true)); await A.open();
A.ev(async () => { const a = __entrylink.app; if (a.phase === 'home') await a.open(a.teams().find(t => t.team.name === '요소시험').team.id, '하나', { again: true }); }).catch(() => {});
ok(await until(() => A.ui('.modal').filter({ hasText: '열지 못했어요' }).count(), 60000), '팀장이 열면 되돌릴지 물음'); await A.ui('.modal button').filter({ hasText: '멀쩡한 때' }).first().click();
ok(await until(async () => (await A.state()).phase === 'team', 40000), '남의 잠금이 있어도 팀장은 되돌려서 엶', await A.state());
console.log('■ 편집자가 같은 팀의 보기 초대장을 누름');
const vlink = await A.ev(() => __entrylink.app.makeInvite('viewer', null)); await B.open(); await until(async () => (await B.state()).phase === 'home'); await B.panel(); await B.ui('[data-n=inv]').fill(vlink); await B.ui('[data-n=name]').fill('두리'); const told = until(() => B.ui('.toast').filter({ hasText: '이미 이 팀에 들어와 있어서' }).count(), 12000); await B.enter();
ok(await told, '이미 팀원이라고 알려 줌'); ok(await until(async () => (await B.state()).phase === 'team', 60000) && await B.ev(() => __entrylink.app.guest.role.role) === 'editor', '권한 그대로');
await done();
