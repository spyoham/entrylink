// 실제 큰 작품 하나로: 팀 만들기, 들어오기, 편집, 커밋, 되돌리기, 새로 고침: node e2e_big.mjs project.json
import { fs, user, ok, until, sleep, sv, num, move, start, same, done, frames } from './browser.mjs';
const json = fs.readFileSync(process.argv[2], 'utf8');
const A = await user('하나'), B = await user('두리');
await Promise.all([A.open(), B.open()]);
const n = await A.ev(j => { const p = JSON.parse(j); Entry.clearProject(); Entry.loadProject(p); return { 오브젝트: p.objects.length, 변수: (p.variables || []).length, 함수: (p.functions || []).length }; }, json); await sleep(4000);
console.log('작품', Math.round(json.length / 1024) + 'KB', JSON.stringify(n));
for (const u of [A, B]) await u.ev(() => { window.S = 0; let t = performance.now(); setInterval(() => { const x = performance.now(); if (x - t > S) S = Math.round(x - t); t = x; }, 10); });
const stall = u => u.ev(() => { const x = S; S = 0; return x; });
let t = Date.now();
ok(await A.make('큰작품'), '팀 만들기 ' + (Date.now() - t) + 'ms, 멈칫 ' + await stall(A) + 'ms', await A.state());
const link = await A.ev(() => __entrylink.app.makeInvite('editor', null));
t = Date.now();
await B.join(link);
ok(await until(async () => (await B.state()).phase === 'team', 120000), '들어오기 ' + (Date.now() - t) + 'ms, 만든 사람 멈칫 ' + await stall(A) + 'ms, 들어온 화면 멈칫 ' + await stall(B) + 'ms', await B.state());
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
