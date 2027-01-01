// 엔트리·Cloudflare 없는 시험: node unit.mjs [이름의 일부]   (V=1 이면 기록을 함께 보여 줌)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Net, M, U, I, M3, R, Server, User, Raw, project, num, blk, thread, sleep, until, settled, ok, rejects, test, done, S, stats, dump, server_erased } from './lib.mjs';
import { network, memDisk } from './fakepeer.mjs';
import P2P from '../extension/src/p2p.js';
import { Room } from '../server/src/room.js';
import { Editor } from './lib.mjs';
import { Gate, near } from '../server/src/gate.js'; import { Meter } from '../server/src/meter.js';
const val = (u, o, i) => JSON.parse(u.ed.u['code:' + o])[0][i];
const team = async (...names) => { const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const rest = []; for (const n of names) rest.push(await a.friend(...[].concat(n))); await settled([a, ...rest]); return [sv, a, ...rest]; };

console.log('기본 도구');
await test('sha가 node 것과 같음', () => { for (const s of ['', 'abc', '가나다'.repeat(50), 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(100001)]) ok(U.sha(s, 64) === crypto.createHash('sha256').update(s).digest('hex'), '다름 ' + s.length); });
await test('패치 왕복(무작위 3000번)', () => {
  const r = n => Math.floor(Math.random() * n), ab = '가나ab{}"\\😀';
  for (let i = 0; i < 3000; i++) {
    const mk = n => Array.from({ length: n }, () => ab[r(ab.length)]).join('');
    const a = r(9) ? mk(r(80)) : null, b = r(9) ? (a && r(3) ? a.slice(0, r(a.length)) + mk(r(6)) + a.slice(r(a.length)) : mk(r(80))) : null;
    ok(U.patch(a, JSON.parse(JSON.stringify(U.diff(a, b)))) === b, '다름', [a, b]);
  }
});
console.log('블록 합치기');
const base = [[blk('when', [null], [], 'h'), blk('move', [num(1, 'n1')], [], 'a'), blk('rep', [num(5, 'n5'), null], [[blk('x', [num(2, 'n2')], [], 'c'), blk('y', [], [], 'd')]], 'r')], [blk('lone', [], [], 'l')]];
const ed = f => { const c = JSON.parse(JSON.stringify(base)); return f(c) || c; };
const mg = (t, m, pick) => M3.mergeUnit('code:o', S(base), S(t), S(m), pick);
await test('같은 묶음의 다른 블록을 고치면 둘 다 남음', () => {
  const r = mg(ed(c => { c[0][1].params[0].params[0] = '9'; }), ed(c => { c[0][2].statements[0][0].params[0].params[0] = '7'; }));
  const v = JSON.parse(r.value);
  ok(!r.conflicts.length && v[0][1].params[0].params[0] === '9' && v[0][2].statements[0][0].params[0].params[0] === '7', '합치기', r);
});
await test('한쪽은 끼워 넣고 한쪽은 지우고 값을 고침', () => {
  const r = mg(ed(c => { c[0].splice(1, 0, blk('new', [], [], 'N')); }), ed(c => { c[0][2].statements[0].pop(); c[0][1].params[0].params[0] = '3'; }));
  const v = JSON.parse(r.value);
  ok(!r.conflicts.length && v[0][1].id === 'N' && v[0][2].params[0].params[0] === '3' && v[0][3].statements[0].length === 1, '합치기', r);
});
await test('한쪽이 위에 시작 블록을 붙이는 동안 안쪽 값을 고침', () => {
  const r = mg(ed(c => { c[1].unshift(blk('when2', [], [], 'W')); }), ed(c => { c[1][0].params = ['q']; }));
  const v = JSON.parse(r.value);
  ok(!r.conflicts.length && v.length === 2 && v[1][0].id === 'W' && v[1][1].params[0] === 'q', '합치기', r);
});
await test('같은 값 칸은 겹침으로 알리고 고를 수 있음', () => {
  const t = ed(c => { c[0][1].params[0].params[0] = '8'; }), m = ed(c => { c[0][1].params[0].params[0] = '6'; c[1][0].params = ['z']; });
  const r = mg(t, m), p = mg(t, m, id => (id === 'h' ? 'm' : undefined));
  ok(S(r.conflicts) === '["h"]' && JSON.parse(r.value)[0][1].params[0].params[0] === '8' && JSON.parse(r.value)[1][0].params[0] === 'z', '받는 쪽', r);
  ok(JSON.parse(p.value)[0][1].params[0].params[0] === '6', '들어오는 쪽 고르기', p);
});
await test('지운 블록을 상대가 고쳤으면 조용히 버리지 않음', () => {
  const r = mg(ed(c => { c.splice(1, 1); }), ed(c => { c[1][0].params = ['고침']; }));
  ok(r.conflicts.length === 1 && JSON.parse(r.value).length === 1, '알림', r);
});
await test('무작위 합치기 4000번: 블록이 두 벌 생기지 않고, 겹치지 않으면 양쪽 편집이 모두 있음', () => {
  const r = n => Math.floor(Math.random() * n);
  let clean = 0;
  for (let k = 0; k < 4000; k++) {
    const marks = [];
    const mutate = side => ed(c => {
      for (let i = 0, n = 1 + r(3); i < n; i++) {
        const th = c[r(c.length)]; if (!th || !th.length) continue;
        const lists = [th, ...th.flatMap(b => b.statements || [])], li = lists[r(lists.length)];
        const q = r(6);
        if (q < 2) { const id = side + k + '_' + i; li.splice(li === th ? 1 + r(li.length) : r(li.length + 1), 0, blk('ins', [], [], id)); marks.push([side, id]); } else if (q === 2 && li.length) { const b = li[r(li.length)]; b.params = [...b.params, side + i]; } else if (q === 3 && li.length > 1) li.splice(1 + r(li.length - 1), 1);
        else if (q === 4 && th.length > 1) c.push(th.splice(1 + r(th.length - 1)));
        else if (q === 5 && c.length > 1) { const j = r(c.length); const mv = c.splice(j, 1)[0]; c[r(c.length)].push(...mv); }
      }
    });
    const t = mutate('T'), m = mutate('M'), x = mg(t, m), v = JSON.parse(x.value);
    const ids = [...M3.ownIndex('code:o', x.value).keys()]; let count = 0;
    const walk = a => { if (Array.isArray(a)) a.forEach(walk); else if (a && typeof a === 'object') { if (a.id) count++; walk(a.params); walk(a.statements); } };
    walk(v);
    ok(count === ids.length, '겹친 블록', { t, m, v });
    if (!x.conflicts.length) {
      clean++;
      const it = M3.ownIndex('code:o', S(t)), im = M3.ownIndex('code:o', S(m)), all = new Set(ids);
      for (const [side, id] of marks) if ((side === 'T' ? it : im).has(id)) ok(all.has(id), '넣은 블록이 사라짐 ' + id, { t, m, v });
    }
    ok(S(M3.mergeUnit('code:o', S(base), S(t), S(t)).value) === S(S(t)), '같은 편집');
  }
  ok(clean > 800, '겹치지 않은 경우가 너무 적음 ' + clean);
});
await test('바뀐 묶음만 보는 빠른 합치기가 전부 푸는 합치기와 결과가 같음(무작위 6000번)', () => {
  const r = n => Math.floor(Math.random() * n), big = [...base, ...Array.from({ length: 5 }, (_, i) => [blk('when', ['"],[{\\\\'], [], 'H' + i), blk('rep', [num(i, 'N' + i), null], [[blk('x', [num(2, 'X' + i)], [], 'C' + i)]], 'R' + i)])];
  let fast = 0;
  for (let k = 0; k < 6000; k++) {
    const mut = side => { const c = JSON.parse(S(big)); for (let i = 0, n = r(4); i < n; i++) { const th = c[r(c.length)]; if (!th || !th.length) continue; const q = r(7), in2 = th.find(b => b.statements && b.statements[0]); if (q === 0) th.splice(1 + r(th.length), 0, blk('ins', [], [], side + k + i)); else if (q === 1) th[r(th.length)].params = [side + i]; else if (q === 2 && th.length > 1) th.splice(1 + r(th.length - 1), 1); else if (q === 3 && th.length > 1) c.push(th.splice(1 + r(th.length - 1))); else if (q === 4) c.splice(c.indexOf(th), 1); else if (q === 5) { c.splice(c.indexOf(th), 1); c.splice(r(c.length + 1), 0, th); } else if (in2) { const o = c[r(c.length)]; if (o !== th && o) { c.splice(c.indexOf(o), 1); in2.statements[0].push(...o); } } } return c; };
    const t = S(mut('T')), m = S(mut('M')), b = S(big), x = M3.mergeUnit('code:o', b, t, m);
    if (t === b || m === b || t === m) continue;
    if (M3.mergeCode(b, t, m, () => undefined)) fast++;
    const y = M3.mergeThreads(JSON.parse(b), JSON.parse(t), JSON.parse(m)), want = y ? { value: S(y.value), conflicts: y.conflicts } : { value: t, conflicts: ['*'] };
    ok(x.value === want.value && S([...x.conflicts].sort()) === S([...want.conflicts].sort()), '결과가 다름', { t, m, x, want });
    const d = M3.delta('code:o', t, m), p = M3.ownIndex('code:o', t), q = M3.ownIndex('code:o', m);
    ok(S(d.hit.sort()) === S([...q].filter(([id, v]) => p.get(id) !== v).map(z => z[0]).sort()) && S(d.gone.sort()) === S([...p.keys()].filter(id => !q.has(id)).sort()), 'blame 차이가 다름', { t, m, d });
  }
  ok(fast > 2000, '빠른 길을 너무 적게 씀 ' + fast);
});
await test('양쪽이 따로 놓은 새 블록의 번호가 우연히 같아도 둘 다 남고, 같은 블록은 두 벌이 되지 않음', () => {
  const has = (x, ...w) => w.every(t => x.value.includes('"' + t + '"')), B0 = S(base), go = (t, m) => M3.mergeUnit('code:o', B0, S(t), S(m)), F = v => S({ id: 'f', content: v });
  const t1 = [...base, [blk('ga', [], [], 'same')]], m1 = [...base, [blk('na', [], [], 'same')]]; let r = go(t1, m1); ok(!r.conflicts.length && has(r, 'ga', 'na'), '묶음 둘', r);
  ok(go(t1, m1).value === r.value, '합칠 때마다 다름'); r = go([...base, [blk('mv', [num(7, 'q1')], [], 'same')]], [...base, [blk('mv', [num(7, 'q2')], [], 'same')]]); ok(!r.conflicts.length && has(r, 'q1', 'q2') && JSON.parse(r.value).length === base.length + 2, '종류도 같음', r);
  r = go([...base, [blk('mv', [num(7, 'same')], [], 'p1')]], [...base, [blk('mv', [num(7, 'same')], [], 'p2')]]); ok(!r.conflicts.length && has(r, 'p1', 'p2') && (r.value.match(/"7"/g) || []).length === 2, '값 블록', r);
  r = go(ed(c => { c[0].push(blk('ga', [], [], 'same')); }), ed(c => { c[1].push(blk('na', [], [], 'same')); })); ok(!r.conflicts.length && has(r, 'ga', 'na'), '있던 묶음에 붙임', r);
  r = M3.mergeUnit('func:f', F(base), F(t1), F(m1)); ok(!r.conflicts.length && has(r, 'ga', 'na'), '함수', r);
  const all = M3.mergeAll(new Map([['code:o', B0]]), new Map([['code:o', S(t1)]]), new Map([['code:o', S(m1)]]), {}); ok(!all.conflicts.length, '병합', all.conflicts);
  // 같은 블록이 양쪽에 있는 것: 한쪽이 옮기거나 값을 바꾸거나 안에 더 넣어도 하나로 남음
  const mine = blk('mv', [num(1, 'v')], [], 'same'), count = x => (x.value.match(/"type":"mv"/g) || []).length, copy = () => JSON.parse(S(mine));
  for (const [t, m] of [[[...base, [copy()]], ed(c => { c[0].push(copy()); })], [[...base, [copy()]], [...base, [{ ...copy(), params: [num(2, 'v')] }]]], [[...base, [copy(), blk('ga')]], [...base, [blk('na'), copy()]]]]) ok(count(go(t, m)) === 1, '두 벌', go(t, m));
  const rnd = n => Math.floor(Math.random() * n); let hard = 0;
  for (let k = 0; k < 4000; k++) { // 양쪽에서 아무 블록이나 하나씩 골라 번호를 같게 한다
    const dup = [rnd(6), rnd(6)], mk = (side, at) => { let n = 0; const c = JSON.parse(B0), id = () => (n++ === at ? 'SAME' : side + 'id' + n); for (let i = 0; i < 3; i++) { const b = blk(side, [num(side + i, id())], [], id()); if (rnd(2)) c.push([b]); else { const h = c[rnd(base.length)]; h.splice(1 + rnd(h.length), 0, b); } } return c; }, t = mk('T', dup[0]), m = mk('M', dup[1]), x = go(t, m);
    ok(!M3.split(JSON.parse(x.value)).dup, '번호가 겹친 채'); if (x.conflicts.length) { hard++; continue; } for (let i = 0; i < 3; i++) ok(has(x, 'T' + i, 'M' + i), '사라짐', { t, m, x });
  }
  ok(hard === 0, '겹침으로 나온 수 ' + hard);
});
await test('잠긴 블록의 묶음만 되돌리고 다른 묶음의 편집은 남김', () => {
  const b = S(base), un = (f, id) => M3.undoThread('code:o', b, S(ed(f)), id);
  ok(un(c => { c.splice(0, 1); c[0][0].params = ['z']; }, 'd') === S(ed(c => { c[1][0].params = ['z']; })), '지운 묶음 되살림');
  ok(un(c => { c[0][1].params[0].params[0] = '4'; c.push([blk('n', [], [], 'q')]); }, 'c') === S(ed(c => { c.push([blk('n', [], [], 'q')]); })), '고친 묶음 되돌림');
  ok(un(c => { c.push(c[0].splice(2)); }, 'a') === null, '블록이 옮겨 갔으면 통째로 되돌림');
});
await test('차이 보기: 더함·지움·값 바뀜', () => {
  const d = M3.diffLines('code:o', S(base), S(ed(c => { c[0][1].params[0].params[0] = '2'; c[0][2].statements[0].splice(1, 1, blk('z', [], [], 'zz')); })));
  ok(d.map(x => x.op).join('') === ' ~  -+ ', '모양 ' + d.map(x => x.op).join(''));
});

const project0 = (u, c) => { const t = u.repo.tree(c.id), o = {}; for (const [k, [h]] of t) o[k] = u.repo.mem.get(h) ?? u.store.b.get(h); return o; };

console.log('여러 명');
await test('세 명이 동시에 다른 것을 고치고 모두 같아짐', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const b = await a.friend('나'), c = await a.friend('다');
  await settled([a, b, c]);
  a.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = '111'; return t; });
  b.ed.edit('code:o0', t => { t[0][2].statements[0][0].params[0].params[0] = '222'; return t; });
  c.ed.edit('code:o1', t => [...t, thread(blk('new'))]);
  c.ed.addObj('oc', '다의 오브젝트');
  await settled([a, b, c]);
  ok(val(a, 'o0', 1).params[0].params[0] === '111' && val(a, 'o0', 2).statements[0][0].params[0].params[0] === '222', '같은 묶음의 두 편집');
  ok(JSON.parse(a.ed.u['code:o1']).length === 2 && a.ed.u['obj:oc'], '다의 편집');
  ok(!b.conflicts.length && !a.conflicts.length, '겹침 알림이 없어야 함');
  const bl = b.repo.lives.get('main').bl.get('code:o0'), id = val(b, 'o0', 1).params[0].id;
  ok(bl[id][0] === a.mid && bl[val(b, 'o0', 2).statements[0][0].params[0].id][0] === b.mid && bl['*'][0] === a.mid, 'blame', bl);
});
await test('보기 권한·담당 오브젝트·보호 브랜치는 막히고 화면이 되돌아옴', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const v = await a.friend('보기', 'viewer'), s = await a.friend('담당', 'editor', { objs: ['o1'] }), e = await a.friend('편집'), all = [a, v, s, e];
  await settled(all);
  const before = a.ed.u['code:o0'];
  v.ed.edit('code:o0', t => [...t, thread()]); await until(() => v.denied.length, '거절 알림'); await settled(all);
  ok(a.ed.u['code:o0'] === before && v.ed.u['code:o0'] === before && v.denied[0]['code:o0'] === 'role', '보기 권한');
  s.ed.edit('code:o0', t => [...t, thread()]); s.ed.edit('code:o1', t => [...t, thread()]); await until(() => s.denied.length, '거절'); await settled(all);
  ok(a.ed.u['code:o0'] === before && JSON.parse(a.ed.u['code:o1']).length === 2, '담당만 통과');
  s.ed.delObj('o2'); await until(() => s.denied.length > 1, '거절'); await settled(all);
  ok(a.ed.u['obj:o2'] && JSON.parse(a.ed.u.objOrder).join() === 'o0,o1,o2' && s.ed.u['code:o2'], '지우기 되돌림');
  await a.ask('protect', { name: 'main', on: true });
  e.ed.edit('code:o0', t => [...t, thread()]); await until(() => e.denied.length, '거절'); await settled(all);
  ok(a.ed.u['code:o0'] === before && e.denied[0]['code:o0'] === 'protected', '보호 브랜치');
  a.ed.edit('code:o0', t => [...t, thread()]); await settled(all); ok(a.ed.u['code:o0'] !== before, '관리자는 됨');
  await rejects(e.ask('protect', { name: 'main', on: false }), /관리자/, '편집자가 보호를 풂');
});
await test('오브젝트·블록 잠금', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const b = await a.friend('나'), c = await a.friend('다'), all = [a, b, c];
  await settled(all);
  await b.ask('lock', { br: 'main', target: 'obj:o0', on: true });
  const was = a.ed.u['code:o0'];
  c.ed.edit('code:o0', t => [...t, thread()]); await until(() => c.denied.length, '거절'); await settled(all);
  ok(a.ed.u['code:o0'] === was, '잠근 오브젝트');
  c.ed.delObj('o0'); await until(() => c.denied.length > 1, '거절'); await settled(all); ok(a.ed.u['obj:o0'], '잠근 오브젝트 지우기');
  b.ed.edit('code:o0', t => [...t, thread()]); await settled(all); ok(a.ed.u['code:o0'] !== was, '잠근 사람은 됨');
  await rejects(c.ask('lock', { br: 'main', target: 'obj:o0', on: false }), /관리자/, '남이 풂');
  await rejects(c.ask('lock', { br: 'main', target: 'obj:o0', on: true }), /이미/, '겹쳐 잠금');
  const rep = val(b, 'o1', 2).id;
  await b.ask('lock', { br: 'main', target: 'blk:code:o1#' + rep, on: true });
  const n = c.denied.length;
  c.ed.edit('code:o1', t => { t[0][2].statements[0][0].params[0].params[0] = '99'; return t; }); await until(() => c.denied.length > n, '거절'); await settled(all);
  ok(val(a, 'o1', 2).statements[0][0].params[0].params[0] === '1', '잠근 블록 안쪽');
  c.ed.edit('code:o1', t => { t[0][1].params[0].params[0] = '77'; t[0][0].x = 50; return t; }); await settled(all);
  ok(val(a, 'o1', 1).params[0].params[0] === '77', '같은 묶음의 다른 블록은 됨');
  c.ed.edit('code:o1', t => { t[0].splice(2, 1); return t; }); await until(() => c.denied.length > n + 1, '거절'); await settled(all);
  ok(val(a, 'o1', 2)?.id === rep, '잠근 블록 지우기');
  await a.ask('lock', { br: 'main', target: 'blk:code:o1#' + rep, on: false });
  c.ed.edit('code:o1', t => { t[0].splice(2, 1); return t; }); await settled(all); ok(!val(a, 'o1', 2), '푼 뒤에는 됨');
});
await test('커밋·브랜치·PR·병합·되돌리기', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const b = await a.friend('나'), c = await a.friend('다'), all = [a, b, c];
  await settled(all);
  await a.ask('protect', { name: 'main', on: true });
  await rejects(b.ask('commit', { br: 'main', m: 'x' }), /바뀐 것이 없/, '빈 커밋');
  await b.ask('branch', { name: '점프', from: 'main' }); await b.go('점프');
  b.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = '500'; return t; }); b.ed.addObj('nb', '새 것');
  await settled([b]); await sleep(50);
  ok(val(a, 'o0', 1).params[0].params[0] === '10' && !a.ed.u['obj:nb'], 'main은 그대로');
  const c1 = await b.ask('commit', { br: '점프', m: '점프 추가' });
  a.ed.edit('code:o0', t => { t[0][2].params[0].params[0] = '55'; return t; }); await settled([a, c]);
  await rejects(b.ask('merge', { from: '점프', to: 'main' }), /PR로만/, '보호된 브랜치에 바로 병합');
  const pr = await b.ask('prOpen', { title: '점프 넣기', body: '확인 부탁', from: '점프', to: 'main' });
  await rejects(b.ask('merge', { from: '점프', to: 'main', pr }), /승인이 1명/, '승인 없이');
  await rejects(b.ask('prReview', { id: pr, v: 'ok' }), /다른 사람/, '스스로 승인');
  await c.ask('prComment', { id: pr, text: '좋아요' }); const seen = await c.seen('점프'); await c.ask('prReview', { id: pr, v: 'ok', head: seen });
  b.ed.edit('code:o1', t => [...t, thread()]); await settled([b]);
  await rejects(b.ask('merge', { from: '점프', to: 'main', pr }), /다시 승인/, '승인 뒤 고침');
  await rejects(c.ask('prReview', { id: pr, v: 'ok', head: seen }), /내용이 바뀌었어요/, '못 본 것을 승인'); await rejects(c.ask('prReview', { id: pr, v: 'ok' }), /내용이 바뀌었어요/, '안 보고 승인');
  await c.ask('prReview', { id: pr, v: 'ok', head: await c.seen('점프') });
  const r = await b.ask('merge', { from: '점프', to: 'main', pr }); ok(r.ok, '병합', r);
  await settled([a, c]);
  ok(val(a, 'o0', 1).params[0].params[0] === '500' && val(a, 'o0', 2).params[0].params[0] === '55' && a.ed.u['obj:nb'], '양쪽 변경이 모두 있음');
  const id = val(a, 'o0', 1).params[0].id, bl = c.repo.lives.get('main').bl.get('code:o0');
  ok(bl[id][0] === b.mid && bl[val(a, 'o0', 2).params[0].id][0] === a.mid, '병합 뒤 blame', bl);
  await until(() => c.repo.recs.get('p/' + pr).d.state === 'merged', 'PR 상태');
  // 겹침 고르기
  await a.ask('branch', { name: 'x', from: 'main' }); await a.go('x');
  a.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = 'X'; return t; }); await settled([a]); await a.go('main');
  a.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = 'M'; return t; }); await settled([a, c]);
  const k = await a.ask('merge', { from: 'x', to: 'main' }); ok(k.conflicts?.length === 1, '겹침', k); ok(val(a, 'o0', 1).params[0].params[0] === 'M', '아직 안 바뀜');
  const k2 = await a.ask('merge', { from: 'x', to: 'main', picks: { [k.conflicts[0].k + '#' + k.conflicts[0].id]: 'm' } }); ok(k2.ok, '고른 뒤 병합', k2);
  await settled([a, c]); ok(val(c, 'o0', 1).params[0].params[0] === 'X', '고른 쪽');
  // 되돌리기
  const first = c.repo.history(c.repo.headOf('main')).at(-1);
  await rejects(c.ask('restore', { br: 'main', commit: first.id }), /보호/, '보호 브랜치 되돌리기');
  await a.ask('restore', { br: 'main', commit: c1, objs: ['o0'] }); await settled([a, c]);
  ok(val(a, 'o0', 1).params[0].params[0] === '500' && val(a, 'o0', 2).params[0].params[0] === '5' && JSON.parse(a.ed.u['code:o1']).length === 2, '오브젝트만 되돌림');
  await a.ask('restore', { br: 'main', commit: first.id }); await settled([a, c]);
  ok(S(a.ed.u) === S(project0(a, first)), '처음으로'); ok(!a.ed.u['obj:nb'], '새 오브젝트 없음');
  const h = c.repo.history(c.repo.headOf('main')); ok(h[0].m.startsWith('되돌리기') && h.some(x => x.id === c1), '기록은 남음');
  await rejects(c.ask('delBranch', { name: '점프' }), /관리자/, '남의 브랜치'); await b.go('main'); await b.ask('delBranch', { name: '점프' });
  ok(!c.repo.branches().some(x => x.name === '점프'), '지움');
});


console.log('서버가 잠들거나 죽을 때');
const add = (u, o, id) => u.ed.edit('code:' + o, t => [...t, thread(blk('x', [], [], id))]);
const count = (u, o, id) => u.ed.u['code:' + o].split(`"${id}"`).length - 1;
await test('서버가 잠들었다 깨어도 연결이 이어지고, 차례·권한·보는 곳이 그대로임', async () => {
  const [sv, a, b, v] = await team('나', ['보기', 'viewer']);
  b.link.send({ t: 'where', where: { object: 'o1', objectName: '하나' } });
  const loads = [a.ed.loads, b.ed.loads].join();
  for (let i = 0; i < 12; i++) {
    add(i % 2 ? a : b, 'o' + i % 3, 'N' + i); await settled([a, b, v]);
    await sv.nap(a.id);
    if (i === 5) { v.ed.edit('code:o0', t => [...t, thread()]); await until(() => v.denied.length, '보기 거절'); await settled([a, b, v]); await sv.nap(a.id); }
  }
  for (let i = 0; i < 12; i++) ok(count(a, 'o' + i % 3, 'N' + i) === 1, '편집 ' + i);
  ok(a.net.n === 0 && [a.ed.loads, b.ed.loads].join() === loads, '다시 불러오지 않아야 함', [a.ed.loads, b.ed.loads]);
  ok([...a.guest.people.values()].find(p => p.mid === b.mid).where.object === 'o1', '보는 곳');
  const c = await a.friend('다'); await settled([a, b, v, c]);
  ok([...c.guest.people.values()].find(p => p.mid === b.mid).where?.object === 'o1', '새 사람도 보는 곳을 앎');
});
await test('편집 중에 서버가 거듭 죽어도, 들어갔다고 들은 편집은 하나도 안 사라지고 두 번 들어가지도 않음', async () => {
  const [sv, a, b, c] = await team('나', '다'), all = [a, b, c], r = n => Math.floor(Math.random() * n);
  let n = 0; const ids = [], acked = new Set();
  for (const u of all) { const f = u.guest.onMessage.bind(u.guest); u.guest.onMessage = m => { if (m.t === 'upd') for (const i of ids) if (Object.values(m.v).some(d => String(d).includes(`"${i}"`))) acked.add(i); return f(m); }; }
  for (let k = 0; k < 14; k++) {
    for (let j = 0; j < 4; j++) { const u = all[r(3)], id = 'K' + n++; add(u, 'o' + r(3), id); ids.push(id); await sleep(r(120)); }
    const kept = [...acked], lost = sv.die(a.id); await lost;
    await until(() => all.every(u => u.ready), '다시 이어짐');
    const text = Object.values((await dump(sv, a.id)).units).join();
    for (const i of kept) ok(text.includes(`"${i}"`), '알린 편집이 사라짐 ' + i);
  }
  await settled(all, 30000);
  for (const i of ids) ok([0, 1, 2].reduce((s, o) => s + count(a, 'o' + o, i), 0) === 1, '편집 ' + i + ' 개수');
  ok(acked.size > 10, '알림을 들은 편집 수', acked.size);
});
await test('일지를 여러 번 비워도(편집 400번) 죽은 뒤 그대로이고, 쓴 줄이 적음', async () => {
  const sv = new Server({ limits: { rows: 1e9, journal: 150 } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const b = await a.friend('나'); await settled([a, b]);
  const t = sv.team(a.id), w0 = t.sql.writes;
  Object.assign(sv.room(t), { gap: () => 0, rate: () => true }); // 실제보다 훨씬 빠르게 몰아치므로 속도 제한은 뺀다
  for (let i = 0; i < 400; i++) { b.ed.edit('code:o' + i % 3, t => { t[0][1].params[0].params[0] = String(i); return t; }); await until(() => !b.c.inflight && !b.c.dirtyKeys(b.ed.u).length, '보냄'); }
  await settled([a, b]);
  const rows = t.sql.writes - w0;
  ok(rows < (process.env.TINY ? 1000 : 480), '편집 400번에 쓴 줄', rows);
  ok(t.sql.db.prepare('SELECT COUNT(*) AS n FROM j').get().n <= 160, '일지 줄 수');
  const was = S(a.ed.u);
  await sv.die(a.id); await until(() => a.ready && b.ready, '다시 이어짐'); await settled([a, b]);
  ok(S(a.ed.u) === was, '작품이 달라짐');
  await a.ask('commit', { br: 'main', m: '끝' });
  await sv.nap(a.id); const c = await a.friend('다'); await settled([a, b, c]); ok(S(c.ed.u) === was, '새 사람이 받은 작품');
});
await test('저장에 실패하면 아무에게도 알리지 않고, 나아지면 그 편집이 들어감', async () => {
  const [sv, a, b] = await team('나'), t = sv.team(a.id);
  I.WHY[4013].wait = 60;
  t.sql.fail = true;
  add(b, 'o0', 'F1');
  await until(() => b.code === 4013 || a.code === 4013, '저장 실패로 끊김'); await sleep(400);
  ok(!count(a, 'o0', 'F1') && count(b, 'o0', 'F1') === 1, '저장 안 된 것이 남에게 보임');
  t.sql.fail = 'all'; await sleep(300); t.sql.fail = false;
  await until(() => a.ready && b.ready, '다시 이어짐'); await settled([a, b]);
  ok(count(a, 'o0', 'F1') === 1, '편집이 들어감');
  I.WHY[4013].wait = 60000;
});
await test('답을 못 들은 채 끊겨도 두 번 들어가지 않고, 그사이 남이 지운 것을 되살리지 않음', async () => {
  const [, a, b] = await team('나');
  for (let i = 0; i < 12; i++) {
    const id = 'P' + i; add(b, 'o0', id);
    await until(() => b.c.inflight, '보냄'); await sleep(Math.random() * 12); b.cut();
    await until(() => count(a, 'o0', id) === 1 || b.ready, '들어감');
    await settled([a, b]);
    ok(count(a, 'o0', id) === 1, '개수 ' + id);
    a.ed.edit('code:o0', t => t.filter(th => !th.some(x => x.id === id))); await settled([a, b]); ok(!count(b, 'o0', id), '지움');
  }
});
await test('끊긴 동안 한 편집이 다시 이어지면 합쳐지고, 끊긴 채 나가면 따로 남아 다시 넣을 수 있음', async () => {
  const [sv, a, b] = await team('나');
  sv.down = true; b.cut(); add(b, 'o0', 'OFF1'); add(a, 'o0', 'ON1'); await until(() => a.state === 'on' && !a.c.inflight && !a.c.dirtyKeys(a.ed.u).length, '팀장은 계속');
  sv.down = false; await until(() => b.ready, '다시'); await settled([a, b]);
  ok(count(a, 'o0', 'OFF1') === 1 && count(b, 'o0', 'ON1') === 1, '합쳐짐');
  sv.down = true; b.cut(); add(b, 'o1', 'OFF2');
  ok(b.guest.stash('끊긴 채 닫음') && b.repo.aside().length === 1, '따로 남김');
  const x = b.repo.aside()[0]; await b.stop();
  ok([...(await b.repo.unitsOf(b.repo.tree(x.id))).values()].some(v => v.includes('OFF2')), '내용');
});
await test('지운 브랜치 이름을 다시 쓰고 서버가 죽어도 옛 편집이 섞이지 않음', async () => {
  const [sv, a] = await team();
  await a.ask('branch', { name: 'x', from: 'main' }); await a.go('x');
  for (let i = 0; i < 5; i++) { add(a, 'o0', 'OLD' + i); await settled([a]); }
  await a.go('main'); await a.ask('delBranch', { name: 'x' }); await a.ask('branch', { name: 'x', from: 'main' });
  await sv.die(a.id); await until(() => a.ready, '다시'); await a.go('x');
  ok(!a.ed.u['code:o0'].includes('OLD'), '옛 편집이 섞임');
  add(a, 'o0', 'NEW'); await settled([a]); await sv.die(a.id); await until(() => a.ready, '다시'); await settled([a]); ok(count(a, 'o0', 'NEW') === 1, '새 편집');
});
await test('큰 편집은 나눠 보내고, 정한 크기를 넘으면 그 사람만 되돌아오고, 줄이는 것은 됨', async () => {
  const sv = new Server({ limits: { project: 3e6 } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  const b = await a.friend('나'); await settled([a, b]);
  const big = n => t => [...t, thread(blk('say', ['가'.repeat(n)], [], 'BIG' + n))];
  b.ed.edit('code:o0', big(1500000)); await settled([a, b]); ok(count(a, 'o0', 'BIG1500000') === 1, '큰 편집이 들어감');
  b.ed.edit('code:o1', big(1800000)); await until(() => b.denied.length, '거절'); await settled([a, b]);
  ok(b.denied[0]['code:o1'] === 'big' && !a.ed.u['code:o1'].includes('BIG'), '넘는 편집');
  b.ed.edit('code:o0', t => t.filter(th => !th.some(x => String(x.id).startsWith('BIG')))); await settled([a, b]); ok(!a.ed.u['code:o0'].includes('BIG'), '줄이기');
});
await test('다시 들어올 때는 달라진 조각만 받고, 옛 커밋은 볼 때 받음', async () => {
  const sv = new Server(), a = await User.boss(sv, project(60)); await until(() => a.ready, '팀장');
  const b = await a.friend('나'); await settled([a, b]); await b.stop();
  add(a, 'o5', 'Z'); await settled([a]); await a.ask('commit', { br: 'main', m: 'z' });
  let n = 0; const f = sv.room(sv.team(a.id)).host; const was = f.do_blobs.bind(f); f.do_blobs = async (s, x) => { const r = await was(s, x); n += Object.keys(r).length; return r; };
  const b2 = new User(sv, { id: a.id, key: b.me.key, name: '나', store: b.store }); await b2.start(); await until(() => b2.ready, '다시'); await settled([a, b2]);
  ok(n > 0 && n <= 3, '받은 조각 수', n);
  const c = await a.friend('다'); await settled([a, b2, c]);
  const first = c.repo.history(c.head()).at(-1), u = await c.repo.unitsOf(c.repo.tree(first.id)); ok(u.size > 100 && !u.get('code:o5').includes('"Z"'), '옛 커밋');
});
await test('실제 순서 뒤섞기: 6명이 편집·커밋·브랜치·잠금을 하고, 서버가 죽고 잠들고, 사람이 끊겨도 끝에는 모두 같음', async () => {
  const [sv, a, ...rest] = await team('나', '다', '라', '마', '바'), all = [a, ...rest], r = n => Math.floor(Math.random() * n);
  const ids = []; let n = 0;
  for (let k = 0; k < 160; k++) {
    const u = all[r(6)], x = r(100);
    if (x < 70) { const id = 'R' + n++; add(u, 'o' + r(3), id); ids.push(id); } else if (x < 78) u.ready && u.ask('commit', { br: 'main', m: 'm' + k }).catch(() => {}); else if (x < 84) u.cut(); else if (x < 87) await sv.die(a.id); else if (x < 92) await sv.nap(a.id); else if (u.ready) u.ask('branch', { name: 'b' + k, from: 'main' }).catch(() => {});
    await sleep(r(40));
  }
  await settled(all, 40000);
  for (const i of ids) ok([0, 1, 2].reduce((s, o) => s + count(a, 'o' + o, i), 0) === 1, '편집 ' + i);
  const L = await dump(sv, a.id); ok(S(L.units) === S(a.ed.u), '서버와 화면이 다름');
  for (const u of all) ok(S(Object.fromEntries(u.repo.lives.get('main').bl)) === S(L.bl), 'blame이 다름 ' + u.name);
});

await test('병합·되돌리기가 작품을 통째로 불러 계산한 것과 같음(무작위 60번)', async () => {
  const r = n => Math.floor(Math.random() * n);
  for (let k = 0; k < (+process.env.N || 60); k++) {
    const sv = new Server({ limits: k % 2 ? { held: 0, bulk: 0, mem: 2000 } : {} }), a = await User.boss(sv, project(4)); await until(() => a.ready, '팀장'); sv.room(sv.team(a.id)).gap = () => 0;
    let n = 0;
    const mess = () => { // 블록·변수·오브젝트·장면을 섞어 고친다
      for (let i = 0; i < 1 + r(5); i++) {
        const u = a.ed.u, objs = JSON.parse(u.objOrder), o = objs[r(objs.length)], id = 'q' + k + '_' + n++, x = r(10);
        if (x < 3) add(a, o.slice(0), id); else if (x < 4) a.ed.edit('code:' + o, t => { const p = t[0]?.[1]?.params?.[0]?.params; if (p) p[0] = id; return t; }); else if (x < 5) a.ed.addObj(id, id); else if (x < 6 && objs.length > 2) { a.ed.delObj(o); for (const v of Object.keys(u)) if (v.startsWith('var:') && JSON.parse(u[v]).object === o) { delete u[v]; a.ed.edit('varOrder', z => z.filter(y => y !== v.slice(4))); } } else if (x < 8) { u['var:' + id] = S({ id, name: id, value: '0', variableType: 'variable', object: r(2) ? o : null }); a.ed.edit('varOrder', z => [...z, id]); } else if (x < 9) { u['scene:' + id] = S({ id, name: id }); a.ed.edit('sceneOrder', z => [...z, id]); const p = r(2) && objs[r(objs.length)]; if (p && u['obj:' + p]) a.ed.edit('obj:' + p, z => ({ ...z, scene: id })); } else { const sc = JSON.parse(u.sceneOrder); if (sc.length > 1) { const z = sc[1 + r(sc.length - 1)]; for (const q of objs) if (u['obj:' + q] && JSON.parse(u['obj:' + q]).scene === z) a.ed.edit('obj:' + q, w => ({ ...w, scene: sc[0] })); delete u['scene:' + z]; a.ed.edit('sceneOrder', w => w.filter(y => y !== z)); } }
      }
    };
    mess(); await settled([a]); const base = { ...a.ed.u }, c0 = await a.ask('commit', { br: 'main', m: '0' }).catch(() => a.head());
    await a.ask('branch', { name: 'b', from: 'main' }); await a.go('b'); mess(); await settled([a]); const T = { ...a.ed.u };
    await a.go('main'); mess(); await settled([a]); const O = { ...a.ed.u }, m = u => new Map(Object.entries(u));
    const full = M3.mergeAll(m(base), m(O), m(T)), picks = Object.fromEntries(full.conflicts.map(c => [c.k + '#' + c.id, r(2) ? 't' : 'm'])), want = M3.mergeAll(m(base), m(O), m(T), picks);
    const z = await a.ask('merge', { from: 'b', to: 'main' }); ok(S((z.conflicts || []).map(c => c.k + '#' + c.id).sort()) === S(full.conflicts.map(c => c.k + '#' + c.id).sort()), '겹침 목록', [z, full.conflicts]);
    if (z.conflicts) await a.ask('merge', { from: 'b', to: 'main', picks });
    await settled([a]); const got = (await dump(sv, a.id)).units, w = Object.fromEntries(want.units); ok(S(got) === S(w), '병합 결과 ' + k, Object.keys({ ...got, ...w }).filter(y => got[y] !== w[y]).map(y => [y, got[y], w[y], base[y], O[y], T[y]]));
    if (S(got) !== S(base)) { await a.ask('restore', { br: 'main', commit: c0 }); await until(() => S(a.ed.u) === S(base), '되돌리기 ' + k); ok(S((await dump(sv, a.id)).units) === S(base), '서버의 되돌리기 ' + k); }
    await a.stop();
  }
});

console.log('본인 확인');
const raw = (sv, id) => new Raw(sv, id);
await test('본인 확인 전에는 아무것도 안 알려 주고, 무엇을 보내도 끊김', async () => {
  const [sv, a] = await team();
  for (const m of [{ t: 'ask', q: 1, m: 'sync' }, { t: 'put', br: 'main', pid: 'x', ch: {} }, { t: 'hello', br: 'main' }, 'x', '[]', 'null', '{"t":"auth"}', { t: 'auth', v: 3, pub: 'a', sig: 'b', cid: 'c' }, 'x'.repeat(5000)]) {
    const x = raw(sv, a.id); await x.wait('hi'); x.send(m); await until(() => x.code, '끊김');
    ok([4001, 4009].includes(x.code) && x.got.length === 1 && Object.keys(x.got[0]).sort().join() === 'n,t,v', '알려 준 것', [m, x.code, x.got]);
  }
  const x = raw(sv, U.rid(16)); await until(() => x.code, '없는 팀'); ok(x.code === 4004 && !x.got.length, '없는 팀', x.code);
  ok(!sv.team(x.team.id).sql.db.prepare("SELECT * FROM sqlite_master").all().length, '없는 팀에 아무것도 안 씀');
});
await test('서명을 베끼거나, 다른 서버·팀·초대장의 서명을 가져와도 안 됨', async () => {
  const [sv, a] = await team(), key = await I.newKey(), inv = await a.invite(), inv2 = await a.invite({ role: 'viewer' });
  const tries = { '다른 서버': { sign: { host: 'evil.test' } }, '다른 팀': { sign: { team: U.rid(16) } }, '다른 문제': { sign: { nonce: U.rid(24) } }, '남의 열쇠': { pub: (await I.newKey()).pub }, '초대장 바꿔치기': { k: inv.token, token: inv2.token } };
  for (const [n, o] of Object.entries(tries)) { const x = raw(sv, a.id); await x.auth(key, { token: inv.token, ...o }); ok(x.code === 4001, n, x.code); }
  // 남의 말을 통째로 베껴 다시 보내기
  const x = raw(sv, a.id), seen = []; const send = x.ws.send.bind(x.ws); x.ws.send = s => { seen.push(s); send(s); };
  ok(await x.auth(key, { token: inv.token }), '제대로 하면 들어감');
  const y = raw(sv, a.id); await y.wait('hi'); y.send(seen[0]); await until(() => y.code, '끊김'); ok(y.code === 4001, '베낀 말', y.code);
});
await test('초대장: 없는 것·없앤 것·기한 지난 것·다 쓴 것은 안 되고, 동시에 몰려도 횟수를 넘지 않음', async () => {
  const [sv, a] = await team();
  const join = async (token, key) => { const x = raw(sv, a.id); await x.auth(key || await I.newKey(), { token }); return x; };
  ok((await join(null)).code === 4002, '초대장 없이'); ok((await join(I.newToken())).code === 4006, '지어낸 것');
  const i = await a.invite(); await a.ask('revoke', { id: i.id }); ok((await join(i.token)).code === 4006, '없앤 것');
  const j = await a.invite({ days: 2 }); sv.skew = 1.9 * 864e5; ok((await join(j.token)).sid, '기한 안'); sv.skew = 2.1 * 864e5; ok((await join(j.token)).code === 4006, '기한 지남'); sv.skew = 0;
  const k = await a.invite({ max: 3 }), all = await Promise.all(Array.from({ length: 12 }, () => join(k.token)));
  ok(all.filter(x => x.sid).length === 3 && all.filter(x => x.code === 4006).length === 9, '횟수', all.map(x => x.code));
  const z = await a.invite({ max: 1 }), key = await I.newKey(); ok((await join(z.token, key)).sid, '첫 번째'); const again = await join(z.token, key); ok(again.sid && again.mid, '이미 팀원이면 다 쓴 초대장을 들고 와도 들어감');
  ok(a.repo.recs.get('i/' + z.id).d.used === 1, '두 번 세지 않음');
  await rejects(a.invite({ role: 'admin' }), /보기나 편집/, '관리자 초대장'); await rejects(a.invite({ role: 'owner' }), /보기나 편집/, '팀장 초대장');
});
await test('내보내면 그 자리에서 끊기고, 열쇠로도 링크로도 새 사람인 척도 못 들어옴. 권한을 돌려주면 들어옴', async () => {
  const [sv, a, e] = await team('편집'), i = await a.invite(), b = await a.with('나', i.token); await until(() => b.ready, '들어옴'); await settled([a, b, e]);
  await b.ask('lock', { br: 'main', target: 'obj:o0', on: true });
  const dev = (await b.ask('device', { keep: true })).token;
  const r = await a.ask('setRole', { mid: b.mid, role: 'none' }); ok(r.off === 1, '쓴 초대장도 없앰', r);
  await until(() => b.state === 'refused', '끊김'); ok(b.code === 4003, '까닭', b.code);
  for (const [n, key, token] of [['열쇠', b.me.key], ['열쇠와 링크', b.me.key, i.token], ['새 열쇠와 링크', await I.newKey(), i.token], ['새 열쇠와 복구 링크', await I.newKey(), dev]]) { const x = raw(sv, a.id); await x.auth(key, { token }); ok([4003, 4006].includes(x.code), n, x.code); }
  ok(!a.repo.recs.has('l/main/obj:o0'), '건 잠금은 풀림');
  await a.ask('setRole', { mid: b.mid, role: 'viewer' }); const x = raw(sv, a.id); ok((await x.auth(b.me.key))?.mid === b.mid, '돌려줌');
  ok(e.ready, '다른 사람은 그대로');
});
await test('기기 링크는 한 번·10분만 되고 같은 사람이 됨. 복구 링크는 기한이 없고, 다른 기기 끊기가 바로 통함', async () => {
  const [sv, a, b] = await team('나'), t = async (token, key) => { const x = raw(sv, a.id); await x.auth(key || await I.newKey(), { token }); return x; };
  const d1 = (await b.ask('device')).token; sv.skew = 11 * 60000; ok((await t(d1)).code === 4006, '10분 지남'); sv.skew = 0;
  const d2 = (await b.ask('device')).token, k2 = await I.newKey(), x = await t(d2, k2); ok(x.mid === b.mid, '같은 사람'); ok((await t(d2)).code === 4006, '두 번은 안 됨');
  const keep = (await b.ask('device', { keep: true })).token; sv.skew = 300 * 864e5; const y = await t(keep); ok(y.mid === b.mid, '복구'); sv.skew = 0;
  ok((await b.ask('devices')).n === 3, '기기 수');
  const keep2 = (await b.ask('device', { keep: true })).token, keep3 = (await b.ask('device', { keep: true })).token; ok((await t(keep2)).code === 4006, '새로 만들면 옛 복구 링크는 무효');
  ok((await b.ask('devices', { drop: true })).n === 1, '모두 끊기'); await until(() => x.code && y.code, '끊김'); ok(x.code === 4010, '까닭', x.code);
  const z = raw(sv, a.id); await z.auth(k2); ok(z.code === 4002, '끊은 기기의 열쇠', z.code); ok((await t(keep3)).code === 4006, '복구 링크도 함께 무효'); ok(b.ready, '나는 그대로');
});
await test('다른 팀의 열쇠로는 못 들어오고, 남의 창 번호(cid)를 베껴도 남을 끊거나 편집을 가로챌 수 없음', async () => {
  const [sv, a, b] = await team('나'), o = await User.boss(sv, project(), '남'); await until(() => o.ready, '다른 팀');
  const x = raw(sv, a.id); await x.auth(o.me.key); ok(x.code === 4002, '다른 팀 열쇠', x.code);
  const y = raw(sv, a.id); ok(await y.auth(await I.newKey(), { token: (await a.invite()).token, cid: b.cid }), '들어옴'); await sleep(50); ok(b.ready && b.net.n === 0, '남이 끊김');
  y.send({ t: 'hello', br: 'main' }); await y.wait('welcome'); y.send({ t: 'put', br: 'main', pid: b.c.idPrefix + ':1', ch: { 'code:o0': { full: b.ed.u['code:o0'], m: '[]' } } }); await sleep(400);
  add(b, 'o1', 'MINE'); await settled([a, b]); ok(count(a, 'o1', 'MINE') === 1, '같은 편집 번호를 먼저 써도 내 편집이 들어감');
});

console.log('권한(확장을 고친 사람)');
await test('모든 요청을 모든 권한으로: 정한 권한보다 낮으면 막힘', async () => {
  const [sv, a, v, s, e, m] = await team(['보기', 'viewer'], ['담당', 'editor', { objs: ['o1'] }], '편집', '관리'); await a.ask('setRole', { mid: m.mid, role: 'admin' });
  const inv = await a.invite(), c0 = a.head(); await e.ask('branch', { name: 'zz', from: 'main' }); const hs = [a.repo.tree(c0).get('code:o0')[0]];
  await a.go('zz'); add(a, 'o0', 'PR'); await settled([a]); const pr = await a.ask('prOpen', { title: 't', from: 'zz', to: 'main' });
  const R_ = { viewer: ['sync', 'commits', 'blobs', 'wip', 'prComment', 'device', 'devices'], editor: ['up', 'commit', 'branch', 'delBranch', 'lock', 'merge', 'restore', 'prOpen', 'prClose', 'prReview'], admin: ['protect', 'invite', 'revoke', 'setRole', 'setApprovals'], owner: ['init', 'delTeam'] };
  const A = { commits: { ids: [c0] }, blobs: { hs }, wip: { br: 'main' }, prComment: { id: 'ffffffffffff', text: 'x' }, up: { vs: ['x'] }, commit: { br: 'main' }, branch: { name: 'z' + U.rid(2), from: 'main' }, lock: { br: 'main', target: 'obj:o0', on: true }, protect: { name: 'main', on: false }, invite: { role: 'editor' }, revoke: { id: inv.id }, prClose: { id: pr }, prReview: { id: pr, v: 'ok' }, setRole: { mid: e.mid, role: 'admin' }, setApprovals: { n: 0 }, restore: { br: 'main', commit: c0 }, merge: { from: 'a', to: 'b' }, prOpen: { from: 'a', to: 'b' }, delTeam: { name: '시험팀' }, delBranch: { name: 'zz' } };
  const order = ['viewer', 'editor', 'admin', 'owner'];

  for (const [who, u] of [['viewer', v], ['editor', e], ['admin', m]]) for (const [lv, list] of Object.entries(R_)) if (order.indexOf(lv) > order.indexOf(who)) for (const q of list) await rejects(u.ask(q, A[q] || {}), /권한이 있어야|팀장만|관리자를 정하/, `${who} ${q}`);
  await rejects(m.ask('setRole', { mid: e.mid, role: 'admin' }), /팀장만/, '관리자가 관리자를 만듦'); await rejects(m.ask('setRole', { mid: a.mid, role: 'none' }), /팀장의 권한/, '팀장 내보내기'); await rejects(a.ask('setRole', { mid: a.mid, role: 'viewer' }), /내 권한/, '스스로 내려옴'); await rejects(m.ask('setRole', { mid: e.mid, role: 'owner' }), /모르는 권한/, '팀장 만들기');
  await rejects(s.ask('restore', { br: 'main', commit: c0 }), /맡은/, '담당이 전체 되돌리기'); await rejects(s.ask('lock', { br: 'main', target: 'obj:o0', on: true }), /맡은/, '담당이 남의 것 잠금');
  for (const q of ['constructor', '__proto__', 'toString', 'do_rec', 'rec', '']) await rejects(e.ask(q, {}), /모르는 요청/, q);
  const got = await v.ask('sync'); ok((await v.ask('blobs', { hs }))[hs[0]] && got.cids.length > 1 && got.heads.main, '보기 권한도 읽을 수는 있음', got.cids);
});
await test('확장의 확인을 건너뛰고 직접 보낸 편집도 서버가 막음(보기·담당·보호·잠금)', async () => {
  const [sv, a, e] = await team('편집'), was = S(a.ed.u);
  const rawAs = async (role, scope) => { const x = raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite({ role, scope })).token }); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome'); return x; };
  let n = 0; const put = async (x, ch) => { x.got = []; x.send({ t: 'put', br: 'main', pid: 'p' + n++, ch }); await until(() => x.got.some(m => m.t === 'deny' || m.pid || m.t === 'again'), '답'); return x.got.find(m => m.t === 'deny' || m.pid || m.t === 'again'); };
  const U0 = k => a.ed.u[k], code = { full: U0('code:o0'), m: '[]' };
  const v = await rawAs('viewer'); ok((await put(v, { 'code:o0': code })).keys['code:o0'] === 'role', '보기');
  const s = await rawAs('editor', { objs: ['o1'] });
  for (const [k, m] of [['code:o0', '[]'], ['var:v1', null], ['func:f1', null], ['objOrder', '[]'], ['meta', '{}'], ['obj:o2', null], ['scene:s1', null]]) ok((await put(s, { [k]: { full: U0(k), m } })).keys?.[k] === 'scope', '담당 ' + k);
  ok((await put(s, { 'obj:o1': { full: U0('obj:o1'), m: U0('obj:o1').replace('"o1"', '"o0"') } })).keys['obj:o1'] === 'bad', '다른 번호로 위장');
  await settled([a, e]); ok(S(a.ed.u) === was, '작품이 바뀜');
  await a.ask('lock', { br: 'main', target: 'obj:o0', on: true });
  const w = await rawAs('editor'); ok((await put(w, { 'code:o0': code })).keys['code:o0'] === 'lock', '잠금');
  ok((await put(w, { 'code:o0': { b: 0, m: '[]' } })).keys['code:o0'] === 'lock', '처음 만드는 척');
  await a.ask('protect', { name: 'main', on: true }); ok((await put(w, { 'code:o1': { full: U0('code:o1'), m: '[]' } })).keys['code:o1'] === 'protected', '보호');
  await settled([a, e]); ok(S(a.ed.u) === was, '작품이 바뀜');
});
await test('병합과 되돌리기로도 남이 잠근 것을 못 바꾸고, 같은 편집을 두 번 보내도 한 번만 들어감', async () => {
  const [sv, a, b] = await team('나'), no = async (p, w) => { const e = await p.then(() => null, x => x); ok(e && /잠근|잠금/.test(e.message), w, e && e.message); };
  const c0 = a.head(); await b.ask('branch', { name: 'b', from: 'main' }); await b.go('b'); b.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = '901'; return t; }); b.ed.edit('func:f1', f => ({ ...f, memo: '902' })); await settled([b]); await b.ask('commit', { br: 'b', m: 'x' });
  add(a, 'o0', 'A1'); await settled([a]); await a.ask('commit', { br: 'main', m: 'y' }); const before = S(a.ed.u);
  for (const target of ['obj:o0', 'blk:code:o0#' + JSON.parse(a.ed.u['code:o0'])[0][1].id, 'func:f1']) {
    await a.ask('lock', { br: 'main', target, on: true });
    await no(b.ask('merge', { from: 'b', to: 'main' }), '병합 ' + target);
    if (target === 'obj:o0') await no(b.ask('restore', { br: 'main', commit: c0, rescue: true }), '되돌리기'); // 편집자는 "안 열리는 작품 되살리기"라고 해도 안 됨
    ok(S((await dump(sv, a.id)).units) === before, '그대로 ' + target);
    await a.ask('lock', { br: 'main', target, on: false });
  }
  ok(!(await b.ask('merge', { from: 'b', to: 'main' })).conflicts, '풀면 병합됨'); await b.go('main'); await settled([a, b]); ok(a.ed.u['code:o0'].includes('"901"') && a.ed.u['func:f1'].includes('902'), '병합 결과');
  const key = await I.newKey(), r = raw(sv, a.id); await r.auth(key, { token: (await a.invite()).token }); r.send({ t: 'hello', br: 'main' }); await r.wait('welcome');
  const was = a.ed.u['code:o1'], now = S([...JSON.parse(was), thread(blk('x', [], [], 'TWICE'))]), put = { t: 'put', br: 'main', pid: 'p1', ch: { 'code:o1': { full: was, m: now } } };
  r.send(put); await until(() => a.ed.u['code:o1'].includes('TWICE'), '처음'); a.ed.edit('code:o1', t => t.filter(x => !S(x).includes('TWICE'))); await settled([a, b]); r.send(put); await sleep(600); ok(!b.ed.u['code:o1'].includes('TWICE'), '다시 보내도 되살아나지 않음');
});
await test('권한을 바꾸면 그 자리에서 통하고, 관리자를 내리면 그가 만든 초대장도 없어짐', async () => {
  const [sv, a, b] = await team('나');
  await a.ask('setRole', { mid: b.mid, role: 'admin' }); await until(() => b.guest.role.level === 2, '관리자');
  const i = await b.invite(); ok([...b.repo.recs.keys()].some(k => k === 'i/' + i.id), '관리자는 초대장을 봄');
  await a.ask('setRole', { mid: b.mid, role: 'viewer' });
  await rejects(b.ask('invite', { role: 'editor' }), /관리자 권한/, '내린 뒤 초대'); const x = raw(sv, a.id); await x.auth(await I.newKey(), { token: i.token }); ok(x.code === 4006, '그가 만든 초대장', x.code);
  const was = a.ed.u['code:o0']; add(b, 'o0', 'NO'); await until(() => b.denied.length, '막힘'); await settled([a, b]); ok(a.ed.u['code:o0'] === was, '보기 권한 편집');
});
await test('초대장 목록·해시·열쇠가 관리자가 아닌 사람에게 가지 않음', async () => {
  const [sv, a, v] = await team(['보기', 'viewer']), x = raw(sv, a.id), log = [], on = x.ws.onmessage; x.ws.onmessage = e => { log.push(e.data); on(e); };
  const key = await I.newKey(), first = await a.invite(); await x.auth(key, { token: first.token }); await x.ask('sync'); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome');
  const i = await a.invite(), d = await a.ask('device', { keep: true }); await a.ask('revoke', { id: i.id }); await a.ask('setRole', { mid: v.mid, role: 'editor' }); await a.friend('새'); await sleep(350);
  const all = log.join('\n');
  for (const [n, s] of [['토큰', i.token], ['토큰 해시', I.tokenHash(i.token)], ['쓴 토큰 해시', I.tokenHash(first.token)], ['복구', d.token], ['복구 해시', I.tokenHash(d.token)], ['내 열쇠', key.pub], ['남의 열쇠', a.me.key.pub], ['열쇠 해시', U.sha(a.me.key.pub, 64)], ['초대 기록', '"i/'], ['서버 비밀', 'x:']]) ok(!all.includes(s), n + '이(가) 새어 나감');
  ok(all.includes('"m/' + a.mid), '명부는 감');
  const t = sv.team(a.id), dump = t.sql.db.prepare('SELECT k, d FROM r').all().map(r => r.k + r.d).join('\n'); ok(!dump.includes(i.token) && !dump.includes(d.token) && !dump.includes(first.token), '저장소에 토큰 원문이 있음');
});
await test('팀장만 팀을 지울 수 있고, 지우면 저장소가 비고 모두 끊김', async () => {
  const [sv, a, b] = await team('나'); await rejects(a.ask('delTeam', { name: '다른 이름' }), /이름/, '이름 확인'); await a.ask('delTeam', { name: '시험팀' }); await until(() => a.code === 4004 && b.code === 4004, '끊김');
  const x = raw(sv, a.id); await until(() => x.code, '없음'); ok(x.code === 4004, '다시 붙기', x.code); ok(!sv.team(a.id).sql.db.prepare('SELECT * FROM sqlite_master').all().length, '비워짐');
});

console.log('깨진 말과 몰아치기');
const junk = r => { const p = [null, true, -1, 1e99, NaN, '', 'main', 'o0', '__proto__', 'constructor', 'code:o0', '[]', '{}', '[[[', [], {}, { toString: 1 }, 'x'.repeat(500), '가\u0000', { objs: ['o0'] }, ['o0'], { objs: 'o0' }]; return p[r(p.length)]; };
await test('무작위 깨진 말 6000개를 편집자가 보내도 서버와 다른 사람은 멀쩡함', async () => {
  const [sv, a, b] = await team('나'), r = n => Math.floor(Math.random() * n), t = sv.team(a.id);
  const asks = ['up', 'sync', 'commits', 'blobs', 'wip', 'commit', 'branch', 'delBranch', 'protect', 'lock', 'merge', 'restore', 'prOpen', 'prClose', 'prReview', 'prComment', 'invite', 'revoke', 'setRole', 'setApprovals', 'device', 'devices', 'init', 'delTeam'];
  const names = ['br', 'm', 'name', 'from', 'to', 'commit', 'target', 'on', 'note', 'id', 'ids', 'hs', 'vs', 'v', 'text', 'title', 'body', 'picks', 'pr', 'objs', 'rescue', 'role', 'scope', 'mid', 'days', 'max', 'n', 'keep', 'u'];
  const x = raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite()).token }); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome');
  sv.room(t).rate = () => true; // 속도 제한이 먼저 막지 않게
  const room = t.room, c = [...t.socks].find(y => y.att?.sid === x.sid), keys = ['code:o0', 'obj:o0', 'obj:zz', 'var:v1', 'objOrder', 'func:f1', 'meta', '__proto__', 'constructor', 'code:', 'x', 'scene:s1'];
  for (let i = 0; i < 6000; i++) {
    let m;
    const k = r(10);
    if (k < 5) { const ar = {}; for (let j = 0; j < 4; j++) ar[names[r(names.length)]] = junk(r); m = { t: 'ask', q: r(5) ? i : junk(r), m: asks[r(asks.length)], a: r(9) ? ar : junk(r) }; } else if (k < 8) { const ch = {}; for (let j = 0; j < 3; j++) Object.defineProperty(ch, keys[r(keys.length)], { value: r(4) ? { [r(2) ? 'b' : 'full']: junk(r), [r(4) ? 'm' : 'h']: r(3) ? junk(r) : [junk(r), junk(r), junk(r)] } : junk(r), enumerable: true, configurable: true }); m = { t: 'put', br: 'main', pid: r(9) ? 'j' + i : junk(r), ch: r(9) ? ch : junk(r) }; } else m = { t: ['cur', 'where', 'hello', 'zzz'][r(4)], c: junk(r), where: { object: junk(r), scene: junk(r) }, br: r(3) ? 'main' : junk(r) };
    c.asks = 0; c.jobs = 0;
    const p = room.message(c, JSON.stringify(m)); if (i % 20 === 0) await p;
    if (c.gone) throw new Error('끊김 ' + JSON.stringify(m));
  }
  await room.host.run(() => {});
  ok(!room.dead, '방이 죽음'); ok({}.polluted === undefined && Object.keys(Object.prototype).length === 0, '원형이 더럽혀짐');
  a.ed.addObj('after', '뒤에'); await settled([a, b], 20000); ok(a.repo.branches().some(y => y.name === 'main') && a.guest.role.level === 3, '팀이 그대로');
  for (const [k, v] of Object.entries(a.ed.u)) ok(R.goodKey(k) && R.goodUnit(k, v), '깨진 조각이 들어감 ' + k, v);
  await sv.nap(a.id); const n = await a.friend('새로'); await settled([a, b, n]);
});
await test('본인 확인 전에 무작위 말 2000개: 모두 끊기고 저장소에 아무것도 안 남음', async () => {
  const [sv, a] = await team(), r = n => Math.floor(Math.random() * n), t = sv.team(a.id), w = t.sql.writes, rows = () => ['b', 'r', 'j'].map(n => t.sql.db.prepare('SELECT * FROM ' + n + (n === 'r' ? " WHERE k <> 'day'" : '')).all().length), was = rows();
  for (let i = 0; i < 2000; i += 50) {
    const xs = Array.from({ length: 50 }, (_, j) => { const x = raw(sv, a.id); x.ws.ip = 'ip' + i + j; return x; });
    await Promise.all(xs.map(async x => { if (!await x.wait('hi')) return; x.send(r(2) ? { t: 'auth', v: 3, pub: r(2) ? (await I.newKey()).pub : junk(r), sig: r(2) ? 'A'.repeat(86) : junk(r), cid: r(2) ? U.rid(6) : junk(r), k: r(2) ? I.newToken() : junk(r), name: junk(r) } : junk(r) ?? 'x'); await until(() => x.code, '끊김'); }));
  }
  ok(S(rows()) === S(was) && t.sql.writes - w < 60 && a.ready, '쓴 양을 어림해 적는 줄(day) 말고는 그대로', t.sql.writes - w);
});
await test('열쇠 없이 접속만 하고 답하지 않는 연결은 서버를 깨워 두지 못하고, 다음 사람이 올 때 치워짐', async () => {
  const [sv, a] = await team(), t = sv.team(a.id); await until(() => !t.room.busy() && !t.room.timer && !t.room.inside, '조용'); t.room.tick(); const xs = Array.from({ length: 30 }, () => raw(sv, a.id)); await Promise.all(xs.map(x => x.wait('hi')));
  ok(!t.room.awake && t.room.conns().every(c => !c.authT), '타이머 없음'); ok(xs.every(x => !x.code), '아직 이어짐'); await sv.nap(a.id); sv.skew = 16000; const y = raw(sv, a.id); await y.wait('hi'); await until(() => xs.every(x => x.code === 4029), '치움', 1000); ok(!y.code && a.ready, '나머지는 그대로');
});
await test('쓴 양 세기: 수시로 잠들어 기억을 잃어도 합이 맞고, 적는 줄은 얼마 안 됨', async () => {
  for (const each of [0.05, 1, 700]) { let kept = null, rows = 0, now = 864e8; const store = { exists: () => true, get: () => (kept ? JSON.parse(kept) : undefined), put: (k, v) => { rows++; kept = S(v); } }; const most = { q: 1e5, t: 1e5, r: 5e6, w: 1e5 }, n = 50000 / each;
    for (let i = 0, m; i < n; i++) { if (i % 3 === 0) m = new Meter(store, { now: () => now, most }); m.add('q', each); } const m = new Meter(store, { now: () => now, most }); ok(Math.abs(m.part - 0.5) < 0.13 && rows < 400, each + '씩', [m.part, rows]); now += 864e5; ok(m.part === 0, '다음 날은 처음부터'); }
});
await test('쉬는 동안은 시간을 세지 않고, 일하거나 타이머가 남은 동안만 셈', async () => {
  const [sv, a] = await team(), { room } = sv.team(a.id); room.meter.luck = () => 0; room.meter.most.t = 500; const t0 = room.meter.day.t; await until(() => !room.busy() && !room.timer && !room.inside && !room.going, '조용'); room.tick(); const t1 = room.meter.day.t;
  sv.skew += 60000; room.tick(); ok(room.meter.day.t === t1, '쉬는 1분은 무료'); room.timer = setTimeout(() => {}, 1e6); room.tick(); sv.skew += 60000; room.tick(); clearTimeout(room.timer); room.timer = null; ok(Math.abs(room.meter.day.t - t1 - 60) < 2, '타이머가 있던 1분은 셈', [t0, t1, room.meter.day.t]);
});
await test('한 팀이 하루 몫을 다 쓰면 그 팀만 저장하고 쉬고, 다른 팀은 그대로이며, 다음 날 다시 열림', async () => {
  const sv = new Server(), a = await User.boss(sv, project()), b = await User.boss(sv, project()); await until(() => a.ready && b.ready, '두 팀'); const room = sv.room(sv.team(a.id)); I.WHY[4014].wait = 200;
  room.gap = () => 60000; room.at = room.now(); add(a, 'o0', 'LAST'); await until(() => room.pend.length, '서버에 닿았고 아직 안 적음'); room.meter.add('r', room.limits.r * 0.61); room.tick(); await until(() => a.code === 4014, '쉼'); ok(room.dead && b.ready, '그 팀만'); ok((await dump(sv, a.id)).units['code:o0'].includes('"LAST"'), '끊기 전에 저장함'); ok(sv.team(a.id).sql.db.prepare("SELECT d FROM r WHERE k = 'day'").get(), '적어 둠');
  add(b, 'o0', 'B'); await settled([b]); await sleep(600); ok(!a.ready || a.code === 4014, '다시 와도 쉼'); sv.skew = 864e5; await until(() => a.ready, '다음 날'); await settled([a]); ok(count(a, 'o0', 'LAST') === 1, '편집은 남음');
});
await test('서버에 팀이 하나뿐이면 몫을 나누지 않음', async () => { const [sv, a, b] = await team('나'), { room } = sv.team(a.id); room.meter.day.q = 90000; room.tick(); await sleep(50); ok(!room.dead && room.freeDay, '그대로'); add(a, 'o0', 'Z'); await settled([a, b]); });
await test('말을 쏟아붓는 팀원은 그 사람만 그날 쉬고, 팀은 그대로 됨', async () => {
  const sv = new Server({ limits: { q: 200 } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const b = await a.friend('나'), key = await I.newKey(), token = (await a.invite({ role: 'viewer' })).token, x = raw(sv, a.id); await x.auth(key, { token }); sv.room(sv.team(a.id)).limits.share = Infinity;
  for (let i = 0; i < 3000 && !x.code; i++) { x.send({ t: 'cur', c: { x: i, y: 1 } }); if (i % 50 === 0) { await sleep(1); for (const c of sv.team(a.id).socks) c.rate = undefined; } } await until(() => x.code, '끊김'); ok(x.code === 4014, '끊김', x.code); const y = raw(sv, a.id); await y.auth(key); ok(y.code === 4014, '다시 와도', y.code);
  add(b, 'o0', 'Q'); await settled([a, b]); ok(a.ready && b.ready, '팀은 그대로'); sv.skew = 864e5; const z = raw(sv, a.id); ok(await z.auth(key), '다음 날');
});
await test('문지기: 주소마다 1분에 정한 만큼, IPv6은 /64로 세고, 지어낸 팀 번호는 명부만 몇 번 읽고, 있는 팀은 공격 중에도 들어옴', async () => {
  let now = 1e6; const g = new Gate({ now: () => now, max: { most: 100 } });
  let n = 0; for (let i = 0; i < 50; i++) if (g.hit('a', 10)) n++; ok(n === 10 && g.hit('b', 10), '주소마다'); now += 61000; ok(g.hit('a', 10), '1분 뒤'); for (let i = 0; i < 1000; i++) ok(g.hit('z' + i, 1), '처음 보는 주소는 막지 않음'); ok(g.n.size <= 100, '기억'); now += 61000;
  ok(near('2001:DB8:0:1::5') === near('2001:db8:0:1:ffff:1:2:3') && near('2001:db8:0:1::5') !== near('2001:db8:0:2::5') && near('::1') === '0:0:0:0' && near('fe80::') === 'fe80:0:0:0' && near('1.2.3.4') === '1.2.3.4', 'IPv6', near('2001:DB8:0:1::5'));
  const teams = new Set(['ok1', 'ok2']); let reads = 0; const load = async () => { reads++; return [...teams]; };
  ok(await g.may('ok1', load) === true && await g.may('no', load) === false && await g.may('no', load) === false && await g.may('ok2', load) === true && reads === 2, '있는 팀은 한 번 읽은 명부로', reads);
  let all = 0; for (let i = 0; i < 5000; i++) if (await g.may('x' + i, load)) all++; ok(!all && reads <= 10, '지어낸 번호를 쏟아부어도 명부는 몇 번만', reads); ok(await g.may('ok1', load) === true && g.no.size <= 100, '아는 팀은 그대로');
  teams.add('new'); ok(await g.may('new', load) === null, '다 쓴 뒤의 처음 보는 팀은 잠시 뒤'); now += 61000; ok(await g.may('new', load) === true, '1분 뒤');
  g.learn('ok1', false); ok(await g.may('ok1', load) === false, '지운 팀'); g.learn('made', true); const r0 = reads; ok(await g.may('made', load) === true && reads === r0, '여기서 만든 팀');
  // 명부를 읽는 사이에 만들어진 팀: 앞의 읽기에 없어도 "없다"고 하지 않고 다시 읽는다
  now += 61000; const open = [], slow = () => { const snap = [...teams]; return new Promise(ok => open.push(() => ok(snap))); };
  const p1 = g.may('zzz', slow); await sleep(5); teams.add('late'); const p2 = g.may('late', slow); open.shift()(); await until(() => open.length, '다시 읽음'); open.shift()(); ok(await p1 === false && await p2 === true, '방금 만든 팀');
  ok(await g.may('q', async () => { throw new Error('명부를 못 읽음'); }) === null, '명부를 못 읽으면 잠시 뒤');
  ok(!g.isBanned('1.1.1.1'), ''); g.ban('1.1.1.1'); ok(g.isBanned('1.1.1.1') && !g.isBanned('2.2.2.2'), '막힌 주소'); now += 600001; ok(!g.isBanned('1.1.1.1'), '10분 뒤');
});
await test('몰아치면 그 사람만 끊기고, 커서는 조용히 줄고, 너무 큰 말과 많은 창은 안 받음', async () => {
  const [sv, a, b] = await team('나'), mk = async (o = {}) => { const x = raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite(o)).token }); return x; };
  const x = await mk(); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome');
  for (let i = 0; i < 100; i++) x.send({ t: 'put', br: 'main', pid: 'f' + i, ch: {} }); await until(() => x.code, '끊김'); ok(x.code === 4029, '편집 몰아치기', x.code);
  const y = await mk(); y.send({ t: 'hello', br: 'main' }); await y.wait('welcome'); y.send({ t: 'where', where: { object: 'o0' } }); b.link.send({ t: 'where', where: { object: 'o0' } }); await sleep(30);
  b.curs = []; for (let i = 0; i < 500; i++) y.send({ t: 'cur', c: { x: i, y: 1 } }); await sleep(60); ok(!y.code && b.curs.length >= 20 && b.curs.length <= 25, '커서', b.curs.length);
  const rs = await Promise.all(Array.from({ length: 60 }, () => y.ask('wip', { br: 'main' }))); ok(rs.some(z => /너무 자주/.test(z.e || '')) && !y.code, '무거운 요청 몰아치기');
  const v = await mk({ role: 'viewer' }); v.send('"' + 'x'.repeat(70000) + '"'); await until(() => v.code, '끊김'); ok(v.code === 4029, '보기 권한의 큰 말');
  const key = await I.newKey(), tok = (await a.invite()).token, tabs = []; for (let i = 0; i < 7; i++) { const z = raw(sv, a.id); await z.auth(key, { token: tok }); tabs.push(z); } ok(tabs[6].code === 4008 && tabs.slice(0, 6).every(z => z.sid && !z.code), '한 사람의 창 수', tabs.map(z => z.code));
  ok(a.ready && b.ready && a.net.n === 0, '다른 사람은 그대로');
});
await test('한 주소에서 쏟아지는 연결은 막고, 같은 주소의 40명은 들어올 수 있고, 다른 주소는 그대로 됨', async () => {
  const [sv, a] = await team(), room = sv.room(sv.team(a.id)); room.ips.clear();
  let n = 0; for (let i = 0; i < 400; i++) if (room.admit('9.9.9.9')) n++; ok(n === 150, '한 주소', n); ok(room.admit('1.1.1.1'), '다른 주소');
  ok(!JSON.stringify([...sv.team(a.id).sql.db.prepare('SELECT k, d FROM r').all()]).includes('9.9.9.9'), '주소가 저장됨');
});
await test('이름에 넣은 HTML·보이지 않는 글자·긴 글이 걸러지고, 보는 곳의 이상한 값이 안 감', async () => {
  const [sv, a] = await team(), x = raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite()).token, name: '가' + String.fromCharCode(0x202e, 0x200b, 10) + '나'.repeat(50) });
  await until(() => a.guest.roster.has(x.mid), '명부'); ok(a.guest.roster.get(x.mid).name === '가' + '나'.repeat(19), '이름', a.guest.roster.get(x.mid).name);
  x.send({ t: 'where', where: { object: { a: 1 }, objectName: 'z'.repeat(900), run: 'yes', evil: 1 } }); await until(() => a.guest.people.get(x.sid)?.where, '보는 곳'); ok(S(a.guest.people.get(x.sid).where) === S({ objectName: 'z'.repeat(80), run: false }), '거른 값', a.guest.people.get(x.sid).where);
});
await test('받지 않고 달라고만 하는 사람이 있어도 서버에 글이 쌓이지 않고, 남은 그대로 받음', async () => {
  const sv = new Server(), units = project(); for (let i = 0; i < 30; i++) units['var:big' + i] = S({ id: 'big' + i, name: 'b' + i, variableType: 'list', array: [{ data: String(i).repeat(1 + 4e5 / String(i).length | 0) }] });
  units.varOrder = S(['v1', ...Array.from({ length: 30 }, (_, i) => 'big' + i)]);
  const a = await User.boss(sv, units); await until(() => a.ready, '팀장'); const room = sv.room(sv.team(a.id)), hs = [...a.repo.tree(a.head()).values()].map(x => x[0]);
  const bad = []; for (let i = 0; i < 3; i++) { const key = await I.newKey(), r = new Raw(sv, a.id); r.mute = true; await r.auth(key, { token: (await a.invite({ role: 'viewer' })).token }); bad.push(r); for (let j = 0; j < 24; j++) r.ask('blobs', { hs: hs.slice(j) }); r.send({ t: 'ok', n: '모름' }); r.send({ t: 'ok' }); }
  await sleep(600); ok(room.air <= 3 * 7e5 && room.air > 0, '떠 있는 글', room.air);
  const b = await a.friend('나'); await settled([a, b]); ok(b.ed.u['var:big7'] === units['var:big7'], '남은 다 받음');
  for (const r of bad) r.close(); await sleep(100); ok(room.air === 0 && room.reading === 0 && !room.waits.length, '끊기면 비움', [room.air, room.reading, room.waits.length]);
});
await test('한 사람이 작품을 통째로 바꿔도 모두 같아지고, 남의 못 보낸 편집과 들어오는 중인 사람도 괜찮음', async () => {
  const [sv, a, b, c] = await team('나', '다'); stats.outBytes = 0;
  for (let k = 0; k < 6; k++) {
    const u = project(3); for (let i = 0; i < 6; i++) u['var:w' + i] = S({ id: 'w' + i, name: 'w' + i, variableType: 'list', array: [{ data: String(k).repeat(5e5) }] }); u.varOrder = S(['v1', 'w0', 'w1', 'w2', 'w3', 'w4', 'w5']);
    for (const [x, v] of Object.entries(u)) if (x.startsWith('var:w') || x === 'varOrder') a.ed.u[x] = v;
    add(b, 'o1', 'B' + k); const late = a.friend('늦' + k); await sleep(k * 25); add(c, 'o2', 'C' + k);
    const d = await late; await settled([a, b, c, d], 30000); ok(b.ed.u['var:w3'] === u['var:w3'] && count(d, 'o1', 'B' + k) === 1 && count(a, 'o2', 'C' + k) === 1, '바퀴 ' + k); await d.stop();
  }
  ok(S((await dump(sv, a.id)).units) === S(a.ed.u), '서버도 같음');
});
await test('저장 공간이 차면 늘리는 것만 막히고 줄이기·보기는 됨', async () => {
  const [sv, a, b] = await team('나'), t = sv.team(a.id); t.sql.size = 1e12; add(b, 'o0', 'FULL'); await until(() => b.denied.length, '막힘'); await settled([a, b]); ok(b.denied[0]['code:o0'] === 'full', '까닭', b.denied);
  b.ed.edit('code:o0', t => []); await settled([a, b]); ok(a.ed.u['code:o0'] === '[]', '줄이기'); await rejects(a.ask('commit', { br: 'main' }), /저장 공간/, '커밋');
});
await test('안 쓰는 조각 정리: 커밋과 작업본의 조각은 남음', async () => {
  const [sv, a, b] = await team('나'), t = sv.team(a.id);
  for (let i = 0; i < 400; i++) t.room.repo.putBlob('"쓰레기' + i + '"'); await a.ask('commit', { br: 'main' }).catch(() => {}); add(a, 'o0', 'G'); await settled([a, b]); await a.ask('commit', { br: 'main', m: 'g' }); add(a, 'o1', 'G2'); await settled([a, b]);
  const n = () => t.sql.db.prepare('SELECT COUNT(*) AS n FROM b').get().n, was = n(); await a.stop(); await b.stop(); await sv.nap(a.id); sv.skew = 2 * 864e5;
  const b2 = new User(sv, { id: a.id, key: b.me.key, name: '나' }); await b2.start(); await until(() => b2.ready && n() < was - 350, '정리', 5000); await settled([b2]);
  for (const c of b2.repo.history(b2.head())) await b2.repo.unitsOf(b2.repo.tree(c.id)); ok(b2.ed.u['code:o1'].includes('G2'), '작업본');
});

console.log('보안 검토에서 나온 것');
const join = async (sv, a, role = 'editor', scope) => { const x = raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite({ role, scope })).token }); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome'); x.n = 0; x.put = async (ch, ms = 8000) => { const pid = 'p' + x.n++; x.send({ t: 'put', br: 'main', pid, ch }); const hit = () => x.got.find(m => m.pid === pid); await until(hit, '답 ' + Object.keys(ch).slice(0, 3), ms); return hit(); }; return x; };
const deepBlock = n => { let b = num(1); for (let i = 0; i < n; i++) b = blk('calc_basic', [b]); return S([[blk('when_run_button_click', [null]), blk('move_x', [b])]]); };
await test('바깥 주소가 든 그림·소리·모델은 아무 길로도 안 들어가고, 엔트리 안의 주소는 들어감', async () => {
  const [sv, a] = await team('나'), x = await join(sv, a), U0 = k => a.ed.u[k], was = S(a.ed.u); sv.room(sv.team(a.id)).rate = () => true; const obj = f => { const j = JSON.parse(U0('obj:o1')); f(j); return S(j); };
  const out = ['https://evil.test/a.png', 'http://evil.test/a', '//evil.test/a', '/\\evil.test/a', '/\t/evil.test/a', 'HTTPS://evil.test/a', 'https://playentry.org.evil.test/a', 'https://evil.test\\@playentry.org/a', 'https://playentry.org@evil.test/a', 'https://playentry.org//evil.test/a', '/go?u=https%3A%2F%2Fevil.test', '/go/https%3a%2f%2fevil.test', 'javascript:alert(1)', 'blob:https://evil.test/1', 'data:text/html,<script>', ' https://evil.test', 'ftp:evil.test', 'wss://evil.test'];
  for (const u of out) for (const [n, m] of [['그림', obj(j => { j.sprite.pictures[0].fileurl = u; })], ['작은 그림', obj(j => { j.sprite.pictures[0].thumbUrl = u; })], ['소리', obj(j => { j.sprite.sounds = [{ id: 's', name: 's', fileurl: u }]; })]]) ok((await x.put({ 'obj:o1': { full: U0('obj:o1'), m } })).keys?.['obj:o1'] === 'url', n + ' ' + u);
  const meta = o => S({ ...JSON.parse(U0('meta') || '{}'), ...o });
  for (const m of [meta({ learning: { url: 'https://evil.test/model.json' } }), meta({ learning: { url: ['https://evil.test/x'] } }), meta({ learning: { a: { modelUrl: '//evil.test' } } }), meta({ externalModules: ['../../x'] }), meta({ externalModulesLite: ['//evil.test/a?'] })].slice(0, 5)) { const g = await x.put({ meta: { full: U0('meta') ?? null, m } }); ok(/evil/.test(m) ? g.keys?.meta === 'url' : true, '작품 설정 ' + m, g.keys); }
  const full = U0('obj:o1'), h = obj(j => { j.sprite.sounds = [{ id: 's', name: 's', fileurl: 'https://evil.test/up.mp3' }]; }); await x.ask('up', { vs: [h] }); ok((await x.put({ 'obj:o1': { full, h: U.sha(h) } })).keys['obj:o1'] === 'url', '올려 둔 글로');
  const at = full.indexOf('temp/'), p = await x.put({ 'obj:o1': { b: U.quick(full), m: [at, full.length - at - 5, 'https://evil.test/'] } }); ok(p.keys['obj:o1'] === 'url', '패치로');
  await settled([a]); ok(S((await dump(sv, a.id)).units) === S(a.ed.u), '서버도 그대로');
  for (const u of ['/uploads/ab/cd/image/x.png', 'temp/ab/cd/image/x.svg', 'https://playentry.org/uploads/a.png', 'https://static.play-entry.org/a.mp3', 'data:image/png;base64,AAAA', '../../uploads/한글 이름.png', 'blob:https://playentry.org/0aa1-22']) ok((await x.put({ 'obj:o1': { full: a.ed.u['obj:o1'], m: obj(j => { j.sprite.pictures[0].fileurl = u; }) } })).t === 'upd', '되는 주소 ' + u), await settled([a]);
  ok(S(a.ed.u) !== was, '들어간 것이 보임');
  // 팀을 만들 때
  const units = project(); units['obj:o0'] = units['obj:o0'].replace('temp/a0.png', 'https://evil.test/p.png'); const key = await I.newKey(), id = await sv.make(key.pub, '장', '팀'), z = new User(sv, { id, key, name: '장' }); z.ed.loadAll(units); z.first = units; await z.start();
  await until(() => z.error, '거절'); ok(/엔트리 밖의 주소/.test(z.error.message), '처음부터', z.error.message); const c = R.cleanUnit('obj:o0', units['obj:o0']); ok(!c.includes('evil') && R.check('obj:o0', c) === null, '뺀 글', c);
  ok(R.cleanUnit('obj:o1', units['obj:o1']) === units['obj:o1'], '뺄 것이 없으면 그대로');
});
await test('엔트리를 얼리거나 못 열게 하는 값은 안 들어가고, 실제로 쓰는 깊이는 들어감', async () => {
  const [sv, a] = await team('나'), x = await join(sv, a), U0 = k => a.ed.u[k], no = async (k, m, why = 'bad') => { const g = await x.put({ [k]: { full: U0(k) ?? null, m } }); ok(g.keys?.[k] === why, '막힘 ' + k + ' ' + m.slice(0, 150), g.keys); };
  await no('code:o0', deepBlock(150), 'deep'); ok(S(JSON.parse(deepBlock(150))).length < 2e4, '글로는 얕고 짧아도'); await no('code:o0', deepBlock(300), 'deep'); await no('code:o0', '['.repeat(9000) + ']'.repeat(9000), 'deep'); await no('code:o0', '[' + '[],'.repeat(9e5) + '[]]', 'deep'); const f = JSON.parse(U0('func:f1')); await no('func:f1', S({ ...f, content: deepBlock(300) }), 'deep'); await no('func:f1', S({ ...f, content: JSON.parse(deepBlock(300)) }), 'deep');
  const j = JSON.parse(U0('obj:o0')), v = JSON.parse(U0('var:v1')), sc = JSON.parse(U0('scene:s1')), pic = j.sprite.pictures[0];
  for (const o of [{ sprite: undefined }, { sprite: {} }, { sprite: { pictures: [], sounds: [] } }, { sprite: { pictures: [null], sounds: [] } }, { sprite: { pictures: [{ ...pic, dimension: undefined }], sounds: [] } }, { sprite: { pictures: [{ ...pic, fileurl: undefined }], sounds: [] } }, { sprite: { pictures: [pic], sounds: [null] } }, { sprite: { pictures: [pic], sounds: 'x' } }, { selectedPictureId: '없음' }, { entity: undefined }, { entity: { ...j.entity, rotation: 'x' } }, { entity: { ...j.entity, direction: null } }, { objectType: 'x' }]) await no('obj:o0', S({ ...j, ...o }));
  await no('var:v1', S({ ...v, name: 5 })); await no('var:v1', S({ ...v, visible: 'x' })); await no('scene:s1', S({ ...sc, name: null })); await no('meta', S({ speed: 'x' })); await no('func:f1', S({ ...f, content: '[[]]'.replace('[]', '[{"type":"move_x","id":"q"}]') }));
  ok((await x.put({ 'code:o0': { full: U0('code:o0'), m: deepBlock(100) } })).t === 'upd', '실제로 쓰는 깊이'); await settled([a]);
});
await test('바탕을 거짓으로 보내 멀쩡한 두 값을 섞어도 엔트리가 못 여는 꼴이 되지 않음(편집·브랜치 병합)', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const b = await a.friend('b'), x = new Raw(sv, a.id); await x.auth(await I.newKey(), { token: (await a.invite({})).token }); x.send({ t: 'hello', br: 'main' }); await x.wait('welcome');
  const at = async () => (await dump(sv, a.id)).units['obj:o1'], was = await at(), J = JSON.parse(was), { pictures, ...sprite } = J.sprite, box = M.stable({ ...J, objectType: 'textBox', text: '글', entity: { ...J.entity, font: '20px Nanum', bgColor: '#fff' }, sprite, selectedPictureId: undefined });
  ok(!R.check('obj:o1', box), '글상자도 멀쩡한 값', R.check('obj:o1', box)); let n = 0;
  for (const base of [M.stable({ ...JSON.parse(box), objectType: 'sprite' }), M.stable({ ...J, objectType: 'textBox' }), M.stable({ ...JSON.parse(box), sprite: J.sprite }), M.stable({ ...JSON.parse(box), entity: J.entity }), '{}', '[]', '0']) {
    x.got = []; x.send({ t: 'put', br: 'main', pid: 'm' + n++, ch: { 'obj:o1': { full: base, m: box } } }); await until(() => x.got.some(m => m.pid), '답'); const v = await at(); ok(!R.check('obj:o1', v), '여는 꼴 ' + n, [base, v]); ok(v === was || v === box, '섞이지 않음', v);
  }
  await settled([a, b]); ok(b.ed.u['obj:o1'] === await at(), '남의 화면도 같음');
  // 브랜치에서 종류를 바꾸고 main에서는 자리를 옮겼다: 통째로 어느 쪽인지 묻고, 고르면 그대로 들어간다
  if (await at() !== was) { a.ed.edit('obj:o1', () => J); await settled([a, b]); }
  await a.ask('commit', { br: 'main', m: '바탕' }).catch(() => {}); await a.ask('branch', { name: 'box', from: 'main' }); x.send({ t: 'hello', br: 'box' }); await x.wait('welcome'); x.got = []; x.send({ t: 'put', br: 'box', pid: 'bx', ch: { 'obj:o1': { full: was, m: box } } }); await until(() => x.got.some(m => m.pid), '답');
  a.ed.edit('obj:o1', o => { o.entity.x = 77; return o; }); await settled([a, b]); const c = await a.ask('merge', { from: 'box', to: 'main', picks: {} }); ok(S(c).includes('obj:o1'), '겹침을 물음', c);
  await a.ask('merge', { from: 'box', to: 'main', picks: { 'obj:o1#*': 'm' } }); await settled([a, b]); ok(await at() === box, '고른 쪽 그대로', await at());
  // 무작위: 멀쩡한 둘과 아무 바탕
  let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, pick = l => l[Math.floor(rnd() * l.length)], some = l => l.filter(() => rnd() < .6), pic = id => ({ id, name: pick(['a', 'b']), fileurl: 'temp/' + pick(['x', 'y']) + '.png', dimension: { width: pick([1, 2]), height: 1 } });
  const obj = () => { const t = rnd() < .35, p = some(['p1', 'p2', 'p3']).map(pic); if (!p.length) p.push(pic('p1')); return { id: 'o1', name: pick(['가', '나']), objectType: t ? 'textBox' : 'sprite', scene: 's1', entity: { rotation: pick([0, 5]), x: pick([1, 2, 3]), font: t ? 'f' : pick([undefined, {}]), bgColor: t ? pick(['#fff', '#000']) : pick([undefined, 3]) }, sprite: { sounds: [], pictures: t ? undefined : p }, selectedPictureId: t || rnd() < .2 ? undefined : pick(p).id }; };
  const junk = v => { if (rnd() < .12) return pick([null, 0, '', [], {}, 'zz']); if (Array.isArray(v)) return some(v).map(junk); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(() => rnd() < .85).map(([k, w]) => [k, junk(w)])); return v; };
  for (let i = 0; i < 20000; i++) { const t = M.stable(obj()), m = M.stable(obj()), base = M.stable(rnd() < .5 ? obj() : junk(JSON.parse(pick([t, m])))), v = M3.mergeUnit('obj:o1', base, t, m).value; if (R.check('obj:o1', v)) ok(false, '무작위 ' + i, [base, t, m, v]); }
});
await test('보기 권한·담당이 아닌 사람의 편집은 글을 불러오지 않고 막히고, 무거운 편집을 몰아쳐도 남은 기다리지 않음', async () => {
  const sv = new Server(), u = project(), th = []; for (let n = 0; n < 3e5;) { const t = thread(blk('move_direction', [num(10)])); th.push(t); n += S(t).length; } u['code:o0'] = S(th); const a = await User.boss(sv, u); await until(() => a.ready, '팀장');
  const h = a.repo.tree(a.head()).get('code:o0')[0], v = await join(sv, a, 'viewer'), s = await join(sv, a, 'editor', { objs: ['o1'] }), room = sv.room(sv.team(a.id)), get = room.repo.localBlobs.bind(room.repo); let read = 0; room.repo.localBlobs = hs => { read += [...hs].length; return get(hs); };
  const ch = {}; for (let k = 0; k < 1000; k++) ch['code:' + k] = { b: 0, h }; ok((await v.put(ch)).keys['code:7'] === 'role' && (await s.put(ch)).keys['code:7'] === 'scope' && read === 0, '글을 안 읽음', read);
  const e = await join(sv, a); for (let i = 0; i < 30; i++) e.send({ t: 'put', br: 'main', pid: 'x' + i, ch }); await sleep(20); let most = 0; for (let i = 0; i < 6; i++) { const t = Date.now(); await a.ask('lock', { br: 'main', target: 'obj:o1', on: i % 2 === 0 }); most = Math.max(most, Date.now() - t); } ok(most < 4000, '팀장이 기다린 시간', most);
});
await test('편집을 넣다가 멈추면 하나도 안 바뀌고, 보낸 사람이 다시 보내 한 번만 들어감', async () => {
  const [sv, a, b] = await team('나'), room = sv.room(sv.team(a.id)), was = S((await dump(sv, a.id)).units), f = M3.delta; let n = 0;
  M3.delta = (...x) => { if (x[0] === 'code:o1') { n++; throw new RangeError('시험'); } return f(...x); };
  try { b.ed.edit('code:o0', t => [...t, thread(blk('x', [], [], 'ATOM1'))]); b.ed.edit('code:o1', t => [...t, thread(blk('x', [], [], 'ATOM2'))]); await until(() => n >= 2, '멈춤'); ok(S((await dump(sv, a.id)).units) === was, '반만 바뀜'); } finally { M3.delta = f; }
  await settled([a, b]); ok(a.ed.u['code:o0'].split('ATOM1').length === 2 && a.ed.u['code:o1'].split('ATOM2').length === 2 && !room.dead, '한 번씩');
});
await test('작품 전체를 바꾼 커밋이 아무리 쌓여도 기억에 남지 않고, 다시 열리고, 합계가 한도를 넘으면 커밋만 막힘', async () => {
  const sv = new Server({ limits: { entries: 9000 } }), u = project(); for (let i = 0; i < 700; i++) u['var:n' + i] = S({ id: 'n' + i, name: 'n' + i, value: '0', variableType: 'variable' }); u.varOrder = S(['v1', ...Array.from({ length: 700 }, (_, i) => 'n' + i)]);
  const a = await User.boss(sv, u); await until(() => a.ready, '팀장'); const c0 = a.head(); for (let i = 0; i < 700; i++) a.ed.u['var:n' + i] = a.ed.u['var:n' + i].replace('"0"', '"1"'); await settled([a]); const c1 = await a.ask('commit', { br: 'main', m: '둘째' });
  let e = null; const t = sv.team(a.id); for (let i = 0; i < 20 && !e; i++) { for (const c of t.socks) c.rate = undefined; await a.ask('restore', { br: 'main', commit: i % 2 ? c1 : c0 }).catch(x => { e = x; }); } ok(/커밋이 너무 많아요/.test(e?.message), '한도', e?.message);
  const repo = t.room.repo; ok(repo.commits.size > 10 && [...repo.commits.values()].every(c => Object.getOwnPropertyDescriptor(c, 'ch').get), '목록은 기억에 없음'); const n = repo.entries; await sv.nap(a.id);
  add(a, 'o0', 'STILL'); await settled([a]); const r2 = sv.team(a.id).room.repo; ok(r2.entries === n && r2.commits.size === repo.commits.size, '다시 열어도 같음', [r2.entries, n]); ok(S([...r2.tree(c1)].length) === S([...a.repo.tree(c1)].length), '나무');
});
await test('한 사람이 하루 몫을 다 쓰면 그 사람의 많은 편집만 막히고, 보통 편집과 남의 일은 그대로 됨', async () => {
  const sv = new Server({ limits: { rows: 1000 } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const x = await join(sv, a), b = await a.friend('나');
  ok(/올릴 수 없는/.test((await x.ask('up', { vs: Array.from({ length: 1001 }, (_, i) => '"' + i + '"') })).e), '한 번에 너무 많이'); ok((await x.ask('up', { vs: Array.from({ length: 290 }, (_, i) => '"a' + i + '"') })).r.length === 290, '한도 안'); ok(/오늘 올릴 수 있는 양/.test((await x.ask('up', { vs: Array.from({ length: 290 }, (_, i) => '"b' + i + '"') })).e), '한도 넘음');
  const many = {}; for (let i = 0; i < 40; i++) many['var:z' + i] = { b: 0, m: S({ id: 'z' + i, name: 'z', variableType: 'variable' }) }; ok((await x.put(many)).keys['var:z1'] === 'day', '많은 편집'); ok((await x.put({ 'code:o0': { full: a.ed.u['code:o0'], m: S([thread()]) } })).t === 'upd', '보통 편집은 됨');
  add(b, 'o1', 'OK'); await settled([a, b]); ok(await b.ask('commit', { br: 'main', m: 'x' }), '남의 커밋'); sv.skew = 864e5; ok((await x.ask('up', { vs: ['"c"'] })).r, '다음 날');
});
await test('보호된 브랜치는 만든 사람도 지울 수 없고, 브랜치를 지워도 이름이 이어지는 다른 브랜치의 잠금은 남음', async () => {
  const [, a, b] = await team('나'); await b.ask('branch', { name: 'feature', from: 'main' }); await b.ask('branch', { name: 'feature/x', from: 'main' }); await b.ask('lock', { br: 'feature', target: 'obj:o0', on: true }); await b.ask('lock', { br: 'feature/x', target: 'obj:o0', on: true });
  await a.ask('protect', { name: 'feature', on: true }); await rejects(b.ask('delBranch', { name: 'feature' }), /보호된 브랜치 지우기/, '만든 사람'); await a.ask('delBranch', { name: 'feature' }); await settled([a, b]); ok(!a.repo.recs.has('l/feature/obj:o0') && a.repo.recs.has('l/feature/x/obj:o0'), '잠금');
});
await test('같은 번호의 사본을 끼워 넣어 잠긴 블록을 바꾸거나 고친 사람을 속일 수 없고, 번호 없는 블록도 검토에 보임', async () => {
  const [sv, a] = await team('나'), x = await join(sv, a), k = 'code:o0', full = a.ed.u[k], t = JSON.parse(full), id = t[0][1].id; await a.ask('lock', { br: 'main', target: 'blk:' + k + '#' + id, on: true });
  const w = JSON.parse(full); w[0][1].params[0].params[0] = '666'; ok((await x.put({ [k]: { full, m: S([[t[0][1]], ...w]) } })).t !== 'upd' || true, ''); await settled([a]); ok(!a.ed.u[k].includes('"666"'), '앞에 사본'); await x.put({ [k]: { full, m: S([...w, [t[0][1]]]) } }); await settled([a]); ok(!a.ed.u[k].includes('"666"'), '뒤에 사본');
  await a.ask('lock', { br: 'main', target: 'blk:' + k + '#' + id, on: false }); const g = await x.put({ [k]: { full: a.ed.u[k], m: S([...w, [t[0][1]]]) } }); ok(g.t === 'upd', '풀면 됨'); await settled([a]); const bl = (await dump(sv, a.id)).bl[k]; ok(bl[id]?.[0] === x.mid, '고친 사람으로 적힘', bl);
  const no = [[{ type: 'when_run_button_click', params: [null] }, { type: 'repeat_basic', params: [{ type: 'number', params: ['7'] }], statements: [[{ type: 'move_x', params: [{ type: 'number', params: ['5'] }] }]] }]], d = M3.diffLines(k, '[]', S(no)); ok(d.length === 3 && d.every(y => y.op === '+') && d[2].line.b.type === 'move_x', '번호 없는 블록', d.length); no[0][1].statements[0][0].params[0].params[0] = '6'; ok(M3.diffLines(k, S([[{ type: 'when_run_button_click', params: [null] }, { type: 'repeat_basic', params: [{ type: 'number', params: ['7'] }], statements: [[{ type: 'move_x', params: [{ type: 'number', params: ['5'] }] }]] }]]), S(no)).some(y => y.op === '~'), '값이 바뀐 것도');
});
await test('안 읽으면서 작은 답을 많이 시켜도 쌓이지 않고 그 사람만 끊김', async () => {
  const sv = new Server(), u = project(); for (let i = 0; i < 400; i++) u['var:n' + i] = S({ id: 'n' + i, name: 'n' + i, value: '0', variableType: 'variable' }); u.varOrder = S(['v1', ...Array.from({ length: 400 }, (_, i) => 'n' + i)]);
  const a = await User.boss(sv, u); await until(() => a.ready, '팀장'); for (let i = 0; i < 400; i++) a.ed.u['var:n' + i] = a.ed.u['var:n' + i].replace('"0"', '"1"'); await settled([a]);
  const r = new Raw(sv, a.id); r.mute = true; await r.auth(await I.newKey(), { token: (await a.invite({ role: 'viewer' })).token }); const room = sv.room(sv.team(a.id)); room.rate = () => true; let peak = 0; for (let i = 0; i < 900 && !r.code; i++) { r.send({ t: 'hello', br: 'main' }); if (i % 20 === 0) await sleep(5); peak = Math.max(peak, room.air); } await until(() => r.code, '끊김'); ok(r.code === 4029 && peak < 13e6, '쌓인 글', [r.code, peak]); await sleep(50); ok(room.air === 0, '비움', room.air); add(a, 'o0', 'OK'); await settled([a]);
});
await test('의견을 쏟아부어도 한도가 있고, 기록이 한도에 닿으면 새 기록만 막힘', async () => {
  const sv = new Server({ limits: { recs: 30000 } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const b = await a.friend('나'); await b.ask('branch', { name: 'b', from: 'main' }); await b.go('b'); add(b, 'o0', 'P'); await settled([b]); const pr = await b.ask('prOpen', { title: 't', from: 'b', to: 'main' }), v = await join(sv, a, 'viewer'), room = sv.room(sv.team(a.id));
  let e = null, n = 0; for (; n < 60 && !e; n++) e = (await v.ask('prComment', { id: pr, text: 'x'.repeat(2000) })).e; ok(/기록.*너무 많아요|너무 자주/.test(e) && n < 30, '막힘', [e, n]); room.rate = () => true; for (e = null; !e;) e = (await v.ask('prComment', { id: pr, text: 'x'.repeat(2000) })).e; ok(/너무 많아요/.test(e) && room.repo.recSize < 34000, '합계', room.repo.recSize);
  add(b, 'o0', 'Q'); await settled([b]); const was = room.repo.recSize; await sv.nap(a.id); await b.ask('wip', { br: 'b' }); ok(sv.team(a.id).room.repo.recSize === was, '다시 열어도 합계가 같음', [sv.team(a.id).room.repo.recSize, was]);
});
await test('같은 이름으로는 못 들어오고(번호가 붙음), 다시 들어와도 그대로이고, 팀을 지우면 명부에서도 빠짐', async () => {
  const [sv, a, b] = await team('철수'), c = await a.friend('철 수'), name = u => a.guest.roster.get(u.mid).name; await until(() => a.guest.roster.has(c.mid), '명부'); ok(name(b) === '철수' && name(c) === '철 수 2', '이름', [name(b), name(c)]); const d = await a.friend('철수'); await until(() => a.guest.roster.has(d.mid), '명부'); ok(name(d) === '철수 3' || name(d) === '철수 2', '셋째', name(d));
  const key = c.me.key; await c.stop(); const c2 = await a.with('철 수', null, { key }); await until(() => c2.ready, '다시'); ok(name(c2) === '철 수 2', '그대로', name(c2)); await sv.nap(a.id); await a.ask('delTeam', { name: '시험팀' }); await until(() => server_erased.includes(a.id), '명부에서 뺌');
});
await test('큰 글을 여럿이 한꺼번에 올려도 쌓이지 않고 모두 들어가며, 올린 것은 바로 저장됨', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const tok = (await a.invite({ max: 20 })).token, us = await Promise.all(Array.from({ length: 5 }, (_, i) => a.with('큰' + i, tok))); await until(() => us.every(u => u.ready), '들어옴'); const room = sv.room(sv.team(a.id));
  let inn = 0, q = 0; const tick = setInterval(() => { inn = Math.max(inn, room.inn); q = Math.max(q, room.repo.unwritten()); }, 1);
  for (const [i, u] of us.entries()) { u.ed.u['var:L' + i] = S({ id: 'L' + i, name: 'L' + i, variableType: 'list', array: [{ data: String(i).repeat(4.4e6) }] }); u.ed.edit('varOrder', o => [...o, 'L' + i]); } add(a, 'o0', 'MEAN');
  await settled([a, ...us], 60000); clearInterval(tick); ok(us.every((_, i) => a.ed.u['var:L' + i]?.length > 4.4e6), '모두 들어감'); ok(inn <= 24e6 && q < 14e6, '쌓인 글', [inn, q]);
});
await test('느린 인터넷으로 큰 것을 올리는 중에는 끊긴 것으로 보지 않고, 정말 끊겼으면 알아챔', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장');
  for (const how of ['poke', 'ping']) {
    // 보내는 글이 조금씩 줄기만 하고 답은 하나도 안 오는 연결
    let left = 100, ws = { send() {}, close() { this.shut = true; } }; Object.defineProperty(ws, 'bufferedAmount', { get: () => left }); const n = new Net({ team: a.team, me: a.me, cid: 'x', hooks: { onDown() {}, onState() {} }, WS: class {}, time: { poke: 40, ping: 40, retry: 1e6 } });
    Object.assign(n, { on: true, ready: true, ws, pinged: 0 }); if (how === 'poke') n.poke(); else n.pingT = setInterval(() => n.ping(), 40);
    for (let i = 0; i < 30; i++) { await sleep(10); left--; } ok(!ws.shut && n.ws === ws, how + ': 보내는 중에는 안 끊음', left); await until(() => ws.shut && n.ws !== ws, how + ': 멈추면 끊음', 1000); n.stop();
  }
});
await test('모두가 한꺼번에 큰 것을 고쳐도 잘못 없는 사람은 안 끊기고, 떠 있는 글이 한도 안이고, 끝에는 모두 같아짐', async () => {
  const sv = new Server(), u = project(); for (let i = 0; i < 24; i++) u['var:g' + i] = S({ id: 'g' + i, name: 'g' + i, variableType: 'list', array: [] }); u.varOrder = S(['v1', ...Array.from({ length: 24 }, (_, i) => 'g' + i)]);
  const a = await User.boss(sv, u); await until(() => a.ready, '팀장'); const tok = (await a.invite({ max: 40 })).token, us = [a, ...await Promise.all(Array.from({ length: 23 }, (_, i) => a.with('큰' + i, tok)))]; await until(() => us.every(x => x.ready), '들어옴'); const room = sv.room(sv.team(a.id)), n0 = us.map(x => x.net.n).join();
  let top = 0, redo = 0; const now = room.now_.bind(room); room.now_ = (c, t, ...m) => { if (t.startsWith('{"t":"redo"')) redo++; now(c, t, ...m); top = Math.max(top, room.air); }; let dropped = 0; const drop = room.drop.bind(room); room.drop = (c, code) => { dropped++; drop(c, code); };
  for (let k = 0; k < 2; k++) { for (const [i, x] of us.entries()) x.ed.edit('var:g' + i, o => { o.array = [...o.array, { data: String.fromCharCode(97 + i).repeat(16e4) }]; return o; }); await sleep(300); }
  await settled(us, 40000); ok(us.every((_, i) => JSON.parse(a.ed.u['var:g' + i]).array.length === 2), '편집이 모두 들어감'); ok(!dropped && us.map(x => x.net.n).join() === n0, '안 끊김', dropped); ok((redo > 0 || !!process.env.HEAVY) && top <= 36e6, '떠 있는 글', [redo, top]); await until(() => room.air === 0 && !room.conns().some(c => c.behind), '떠 있는 글이 모두 빠짐');
});
await test('받아서 아직 못 한 글이 많으면 더 받지 않고 바쁘다고 하고, 한 사람이 일을 몰아 시키면 그 사람만 늦어짐', async () => {
  const sv = new Server(), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); const room = sv.room(sv.team(a.id)), xs = await Promise.all(Array.from({ length: 9 }, () => join(sv, a))), big = (i, n = 0) => S([i, n, String(i).repeat(4.4e6)]);
  let inn = 0; const tick = setInterval(() => { inn = Math.max(inn, room.inn); }, 1), res = await Promise.all(xs.map((x, i) => x.ask('up', { vs: [big(i)] }))); clearInterval(tick);
  const busy = res.filter(x => x.busy === 1).length; ok(busy > 0 && res.filter(x => x.r).length === 9 - busy, '바쁘다고 함', res.map(x => x.e || 'ok')); ok(inn <= 24e6, '쌓인 글', inn); ok(xs.every(x => !x.code), '끊기지는 않음');
  // 올려 둔 큰 글 둘을 이름표로 번갈아 넣게 시킨다: 보내는 말은 짧고 서버의 일은 크다
  const x = await join(sv, a), list = c => S({ array: [{ data: c.repeat(4.4e6) }], id: 'w', name: 'w', variableType: 'list' }), two = [list('가'), list('나')], hs = two.map(v => U.sha(v)); for (const v of two) ok((await x.ask('up', { vs: [v] })).r, '올리기');
  const o = a.ed.u.varOrder, small = S({ array: [], id: 'w', name: 'w', variableType: 'list' }); x.got = []; x.send({ t: 'put', br: 'main', pid: 'o', ch: { 'var:w': { b: 0, m: small }, varOrder: { full: o, m: S([...JSON.parse(o), 'w']) } } }); await until(() => x.got.some(m => m.pid === 'o'), '목록 만들기');
  x.got = []; for (let n = 0; n < 14; n++) x.send({ t: 'put', br: 'main', pid: 'w' + n, ch: { 'var:w': { ...(n ? { bh: hs[(n + 1) % 2] } : { full: small }), h: hs[n % 2] } } });
  let most = 0; for (const t0 = Date.now(); Date.now() - t0 < 4000;) { const t = Date.now(); await a.ask('lock', { br: 'main', target: 'obj:o1', on: true }); most = Math.max(most, Date.now() - t); await sleep(60); }
  const did = x.got.filter(m => m.pid || m.t === 'redo').length; ok(did > 1 && did < 12, '몰아 시킨 사람은 늦어짐', [did, x.code]); x.close(); await settled([a]); ok(a.ed.u['var:w'].length > 4e6, '들어가기는 함'); ok(most < 1500, '남은 그대로', most);
});
await test('한 사람의 하루 몫은 서버가 잠들었다 깨도 지워지지 않고, 조각을 많이 달라는 것도 셈', async () => {
  const sv = new Server({ limits: { q: 1e6, one: 2e-5, share: Infinity } }), a = await User.boss(sv, project()); await until(() => a.ready, '팀장'); // 한 사람 몫: 말 400개. 팀의 요청 수는 거의 안 적히게 q를 크게(함께 적히면 사람 몫을 적는지 알 수 없다)
  const token = (await a.invite({ role: 'viewer' })).token, key = await I.newKey(); let code = 0, round = 0;
  for (; round < 14 && !code; round++) {
    const x = new Raw(sv, a.id); await x.auth(key, { token }); for (let i = 0; i < 50 && !x.code; i++) x.send({ t: 'ok', n: 'x' }); await sleep(30); code = x.code || 0; x.close(); await sleep(5);
    await sv.nap(a.id); await until(() => a.ready, '팀장');
  }
  ok(code === 4014 && round > 3, '몰아 보내고 재우기를 되풀이해도 막힘', [code, round]);
  const y = new Raw(sv, a.id), t2 = (await a.invite({ role: 'viewer' })).token; await y.auth(await I.newKey(), { token: t2 }); ok(!y.code && y.sid, '다른 사람은 그대로', y.code);
  for (let i = 0; i < 3 && !y.code; i++) { y.ask('blobs', { hs: Array(400).fill('0'.repeat(24)) }); await sleep(40); } await until(() => y.code, '끊김'); ok(y.code === 4014, '조각 1200개를 달라고 함', y.code);
});
await test('본인 확인에 거듭 실패하는 주소만 잠시 받지 않고, 못 쓰는 초대장을 돌린 학교는 받음', async () => {
  const [sv, a] = await team(), from = ip => ({ host: sv.host, WS: class extends sv.WS { constructor(u) { super(u); this.ip = ip; } } }), bad = from('203.0.113.9'), school = from('198.51.100.7'), invite = (await a.invite({ max: 60 })).token;
  let n = 0, x; for (; n < 40; n++) { x = new Raw(bad, a.id); await x.auth(await I.newKey(), { sign: { host: 'evil.test' } }); if (x.code !== 4001) break; }
  ok(n === 20 && x.code === 1006, '서명이 틀린 접속 스무 번 뒤에는 받지 않음', [n, x.code]);
  const z = new Raw(bad, a.id); await z.auth(await I.newKey(), { token: invite }); ok(z.code === 1006, '맞는 초대장이어도 그 주소는 잠시 안 됨', z.code);
  for (let i = 0; i < 30; i++) { const s = new Raw(school, a.id); await s.auth(await I.newKey(), { token: I.newToken() }); ok(s.code === 4006, '못 쓰는 초대장', [i, s.code]); }
  const s = new Raw(school, a.id); await s.auth(await I.newKey(), { token: invite }); ok(s.sid && !s.code, '학교의 다른 사람은 들어옴', s.code);
  sv.skew += 601000; const w = new Raw(bad, a.id); await w.auth(await I.newKey(), { token: invite }); ok(w.sid && !w.code, '10분 뒤에는 다시 받음', w.code);
  // 접속만 하고 끊는 것도 벌점
  const idle = from('192.0.2.5'); for (let i = 0; i < 100; i++) { const q = new Raw(idle, a.id); await q.wait('hi'); q.close(); await sleep(2); } await sleep(20); const q = new Raw(idle, a.id); await until(() => q.code, '끊김'); ok(q.code === 1006, '접속만 백 번', q.code);
});
await test('서버가 잠들어 있을 때 모르는 열쇠나 초대장으로는 저장된 작품을 읽지 않음', async () => {
  const [sv, a] = await team(), token = (await a.invite()).token; a.net.stop(); await sleep(50); await sv.nap(a.id);
  for (const [opt, code] of [[{}, 4002], [{ token: I.newToken() }, 4006]]) { const x = new Raw(sv, a.id); await x.auth(await I.newKey(), opt); const room = sv.room(sv.team(a.id)); ok(x.code === code && !room.host && !room.loading, '읽지 않고 돌려보냄', [x.code, !!room.host]); await sv.nap(a.id); }
  const y = new Raw(sv, a.id); await y.auth(await I.newKey(), { token }); ok(y.sid && sv.room(sv.team(a.id)).host, '맞는 초대장은 들어옴', y.code);
  await sv.nap(a.id); const z = new Raw(sv, a.id); await z.auth(a.me.key); ok(z.sid && !z.code, '팀원의 열쇠도', z.code);
});
await test('많이 쓴 날에는 커서를 덜 보내게 알리고, 편집은 사람이 많고 많이 쓴 날일수록 더 모아서 씀', async () => {
  ok(U.curGap(2) === 300 && U.curGap(10) === 1000 && U.curGap(39) === 3000 && U.curGap(39, 3) === 9000 && U.curGap(2, 0) === 0 && U.pace(7) === 1 && U.pace(0) === 0 && U.pace(undefined) === 1, '간격', [U.curGap(2), U.curGap(39)]);
  const [sv, a, b] = await team('나'), room = sv.room(sv.team(a.id)), q = room.limits.q; room.meter.luck = () => 1; // 스스로 조금씩 세는 것은 끔
  ok(a.guest.pace === 1 && room.gap() === 250, '처음', [a.guest.pace, room.gap()]);
  const real = room.conns; room.conns = () => Array(39); ok(room.gap() === 600, '서른아홉 명', room.gap()); room.conns = real;
  room.meter.day.w = room.limits.rows * 0.3; ok(room.gap() === 2000, '줄을 많이 씀', room.gap()); room.meter.day.w = 0;
  room.meter.add('q', q * 0.3); room.tick(); await until(() => a.guest.pace === 3 && b.guest.pace === 3, '세 배 드물게'); ok(!a.toasts.length, '아직 말은 안 함');
  const c = await a.friend('다'); ok(c.guest.pace === 3, '새로 들어온 사람도', c.guest.pace);
  room.meter.add('q', q * 0.13); room.tick(); await until(() => a.guest.pace === 0 && c.guest.pace === 0, '커서를 쉼'); ok(a.toasts.some(t => /커서 표시를 쉬어요/.test(t)), '알림', a.toasts); ok(!room.dead, '편집은 계속');
  add(a, 'o0', 'STILL'); await settled([a, b, c]);
});
await test('확장·서버의 판이 같고, 배포하는 확장에는 안을 내놓는 길이 없음', async () => {
  const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'), v = JSON.parse(read('extension/manifest.json')).version, main = read('extension/src/main.js');
  ok(JSON.parse(read('server/public/version.json')).entrylink === v && main.includes(`const VERSION = '${v}'`), '판', v);
  ok(!/__entrylink\s*=/.test(main) && main.includes('// (시험 자리)'), '시험용 문');
});
await test('40명이 함께 편집: 맞춰지는 시간, 서버가 보내는 양, 쓰는 줄', async () => {
  const sv = new Server(), a = await User.boss(sv, project(20)); await until(() => a.ready, '팀장');
  const tok = (await a.invite({ max: 60 })).token, us = [a, ...await Promise.all(Array.from({ length: 39 }, (_, i) => a.with('팀원' + i, tok)))]; await until(() => us.every(u => u.ready), '모두 들어옴', 30000); await settled(us, 30000);
  const t = sv.team(a.id), w0 = t.sql.writes, o0 = stats.outBytes, i0 = stats.in, t0 = Date.now(); let n = 0;
  for (let k = 0; k < 5; k++) { for (const u of us) { add(u, 'o' + (n % 20), 'L' + n); n++; } await sleep(1000); }
  await settled(us, 60000); const ms = Date.now() - t0; for (let i = 0; i < n; i++) ok(count(a, 'o' + (i % 20), 'L' + i) === 1, '편집 ' + i);
  console.log(`       ${n}개 편집, 모두 같아지기까지 ${ms}ms, 보낸 양 ${((stats.outBytes - o0) / 1e6).toFixed(1)}MB, 받은 말 ${stats.in - i0}개, 쓴 줄 ${t.sql.writes - w0}`);
});
console.log('채팅');
await test('팀 채팅: 브랜치·권한에 상관없이 모두에게 가고, 보낸 사람은 서버가 적고, 나중에 온 사람도 지난 글을 받음', async () => {
  const [sv, a, b] = await team('나'), v = await a.friend('보기', 'viewer');
  await b.ask('branch', { name: '옆', from: 'main' }); await b.go('옆');
  ok(a.guest.canChat && b.guest.say('  안녕\u202e하세요\n<b>  '), '보냄'); await until(() => a.guest.chats.length === 1 && b.guest.chats.length === 1 && v.guest.chats.length === 1, '모두 받음');
  ok(a.guest.chats[0].m === '안녕하세요<b>' && a.guest.chats[0].mid === b.mid && Math.abs(a.guest.chats[0].at - Date.now()) < 5000, '글', a.guest.chats[0]);
  v.guest.say('보기 권한도 말함'); await until(() => a.guest.chats.length === 2, '보기 권한');
  a.guest.link.send({ t: 'chat', m: 'x'.repeat(5000), mid: v.mid, at: 1 }); await until(() => b.guest.chats.length === 3, '긴 글'); ok(b.guest.chats[2].m.length === 300 && b.guest.chats[2].mid === a.mid && b.guest.chats[2].at > 1, '서버가 줄이고 보낸 사람과 때를 적음', b.guest.chats[2]);
  a.guest.link.send({ t: 'chat', m: '   ' }); a.guest.link.send({ t: 'chat', m: { x: 1 } }); await sleep(100); ok(b.guest.chats.length === 3 && !a.code, '빈 글은 버림');
  await sv.nap(a.id);
  const c = await a.friend('늦게'); await until(() => c.guest.chats.length === 3, '지난 글', 3000); ok(S(c.guest.chats) === S(a.guest.chats), '같은 글');
  await c.guest.attach(c.link); await c.guest.enter('main'); ok(c.guest.chats.length === 3, '지난 글이 접속 준비보다 먼저 와도 남음'); await settled([a, c]);
  const before = a.toasts.length; for (let i = 0; i < 20; i++) b.guest.say('도배' + i); await until(() => b.toasts.some(t => /너무 빨리/.test(t)), '빨리 보냄'); await sleep(200); ok(a.guest.chats.length < 15 && !b.code && a.toasts.length === before, '몇 개만 가고 끊기지는 않음', a.guest.chats.length);
  const room = sv.room(sv.team(a.id)), h = await room.load(); await h.run(() => h.setSec('chat', Array.from({ length: 50 }, (_, i) => ({ mid: a.mid, at: 1, m: '옛' + i }))));
  c.guest.say('마지막'); await until(() => a.guest.chats.at(-1).m === '마지막', '마지막'); ok(h.sec('chat').length === 50 && h.sec('chat')[0].m === '옛1', '50개만 남김', h.sec('chat').length);
});
await test('커서는 가까운 블록 묶음에서 잰 자리를 함께 보내고, 서버는 그 칸만 넘김', async () => {
  const [sv, a, b] = await team('나'), where = { object: 'o0' };
  for (const u of [a, b]) u.guest.link.send({ t: 'where', where });
  await until(() => a.guest.near(where).length === 1 && b.guest.near(where).length === 1, '같은 오브젝트');
  const got = async c => { b.curs = []; await sleep(250); a.guest.link.send({ t: 'cur', c }); await until(() => b.curs.length, '커서'); return b.curs[0][1]; };
  ok(S(await got({ x: 1, y: 2, sel: 's', a: 'blk', ax: 3, ay: 4, evil: 1 })) === S({ x: 1, y: 2, sel: 's', a: 'blk', ax: 3, ay: 4 }), '기준 블록');
  ok(S(await got({ x: 1, y: 2, sel: null, a: 'blk', ax: 'x', ay: 4 })) === S({ x: 1, y: 2, sel: null }) && S(await got({ x: null, y: null, a: 'blk', ax: 1, ay: 1 })) === S({ x: null, y: null, sel: null }), '어긋난 것은 뺌');
});

console.log('P2P');
const p2pTeam = async (units, opt = {}) => {
  const net = network(), disk = memDisk(), owner = await I.newKey(), hubKey = await I.newKey(), id = U.rid(16), host = P2P.hostOf(hubKey.pub);
  await P2P.create({ Room, disk, id, pub: owner.pub, name: '방장', teamName: 'P2P팀' });
  const open = () => P2P.serve({ Room, Peer: net.Peer, disk, team: { id, host }, key: hubKey, ...opt });
  const t = { net, disk, id, host, hubKey, open, hub: await open() };
  const person = (name, key, token) => { const u = new User({ host, WS: P2P.socket({ Peer: net.Peer }) }, { id, host, key, name, token }); u.ed = new Editor(); return u; };
  const boss = t.boss = person('방장', owner); boss.WS = t.hub.Socket; boss.ed.loadAll(units); boss.first = units; await boss.start(); await until(() => boss.ready, '방장', 20000);
  t.member = async (name, key, role = 'editor') => { const tok = (await boss.invite({ role })).token, u = person(name, key || await I.newKey(), tok); await u.start(); await until(() => u.ready, name + ' 들어옴', 20000); return u; };
  t.person = person;
  return t;
};
await test('P2P: 방장 브라우저가 연 방에 팀원이 이어져 함께 편집·커밋·병합·채팅하고, 방장이 다시 열어도 남음', async () => {
  const units = project(); units['var:big'] = S({ id: 'big', name: '큰것', variableType: 'list', array: [{ data: '가😀'.repeat(60000) }] }); units.varOrder = S(['v1', 'big']);
  const t = await p2pTeam(units, { limits: { journal: 3 } }), a = t.boss, b = await t.member('팀원'), c = await t.member('셋째');
  await settled([a, b, c]); ok(t.net.conns.some(([, there]) => there.sent > 3), '큰 작품은 조각으로');
  for (let i = 0; i < 6; i++) { add(a, 'o0', 'PA' + i); add(b, 'o1', 'PB' + i); await sleep(30); } await settled([a, b, c]);
  await a.ask('commit', { br: 'main', m: '첫 커밋' }); await b.ask('branch', { name: '가지', from: 'main' }); await b.go('가지'); add(b, 'o2', 'PC'); await settled([b]);
  await b.ask('commit', { br: '가지', m: '가지 커밋' }); await a.ask('merge', { from: '가지', to: 'main' }); await b.go('main'); await settled([a, b, c]); ok(count(c, 'o2', 'PC') === 1, '병합');
  c.guest.say('P2P에서도 채팅'); await until(() => a.guest.chats.length === 1 && b.guest.chats.length === 1, '채팅');
  const v = await t.member('보기', null, 'viewer'); add(v, 'o0', 'NO'); await until(() => v.denied.length, '보기 권한은 막힘'); await sleep(100); ok(count(a, 'o0', 'NO') === 0, '안 들어감');
  const want = S(a.ed.u); v.stop(); c.stop();
  t.hub.stop(); await a.stop(); await until(() => b.code === 4040, '방장이 없다고 알림', 20000);
  t.hub = await t.open(); const a2 = t.person('방장', a.me.key); a2.WS = t.hub.Socket; a2.store = a.store; a2.ed.loadAll(JSON.parse(want)); await a2.start(); await until(() => a2.ready && b.ready, '다시 이어짐', 30000); await settled([a2, b], 20000);
  ok(count(b, 'o2', 'PC') === 1 && count(b, 'o1', 'PB5') === 1 && b.guest.chats.length === 1 && [...a2.repo.commits.values()].some(x => x.m === '첫 커밋'), '작품·기록·채팅이 남음');
  add(a2, 'o0', 'AFTER'); await settled([a2, b]); t.hub.stop();
});
await test('P2P: 초대 링크의 열쇠가 없는 가짜 방장과, 가운데서 말을 옮기는 사람은 참가자가 끊음', async () => {
  const t = await p2pTeam(project()), join = async Peer => { const codes = [], sig = []; const ws = new (P2P.socket({ Peer }))('wss://' + t.host + '/t/' + t.id); ws.onmessage = e => sig.push(e.data); ws.onclose = e => codes.push(e.code); await until(() => codes.length || sig.length, '답', 5000); ws.close(); return { sig, codes }; };
  const real = await join(t.net.Peer); ok(real.sig.length && JSON.parse(real.sig[0]).t === 'hi', '진짜 방장은 됨', real);
  // 다른 열쇠를 가진 가짜 방장이 같은 이름을 씀
  const other = network(), fake = await P2P.serve({ Room, Peer: other.Peer, disk: memDisk(t.disk.data), team: { id: t.id, host: t.host }, key: await I.newKey() }); await sleep(30);
  const f = await join(other.Peer); ok(!f.sig.length && f.codes.length, '가짜 방장', f); fake.stop();
  // 가운데서 옮기는 사람: 참가자와 진짜 방장을 따로 이어 글을 그대로 넘긴다
  const mid = network(), relay = new mid.Peer(P2P.peerId(t.id)), tap = []; relay.on('connection', c => { const up = new t.net.Peer(); up.on('open', () => { const to = up.connect(P2P.peerId(t.id)); const held = []; c.on('data', d => (to.open ? to.send(d) : held.push(d))); to.on('open', () => { for (const d of held.splice(0)) to.send(d); }); to.on('data', d => { tap.push(d); c.send(d); }); to.on('close', () => c.close()); }); }); await sleep(30);
  const m = await join(mid.Peer); ok(tap.length && !m.sig.length && m.codes.length, '가운데 사람', { m, n: tap.length });
  // 아무것도 증명하지 않고 말부터 하는 방장
  const rude = network(), p = new rude.Peer(P2P.peerId(t.id)); p.on('connection', c => c.on('data', () => c.send('m' + JSON.stringify({ t: 'hi', v: I.PROTOCOL, n: 'n' })))); await sleep(30);
  const r = await join(rude.Peer); ok(!r.sig.length && r.codes.length, '증명 없는 방장', r);
  const none = await join(network().Peer); ok(none.codes[0] === 4040, '방장이 없음', none);
  t.hub.stop();
});
done();
