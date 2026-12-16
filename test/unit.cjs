// 엔트리 없는 시험: node unit.cjs   (V=1 이면 기록을 함께 보여 줌)
const L = require('./lib.cjs');
const { M, U, I, M3, R, Hub, User, project, num, blk, thread, sleep, until, same, settled, ok, rejects, done } = L;
const crypto = require('crypto');
const S = v => M.stable(v);
const val = (u, o, i) => JSON.parse(u.ed.u['code:' + o])[0][i];

(async () => {
  const only = process.argv[2]; // 이름에 이 글이 든 시험만
  const test = (n, f) => (!only || n.includes(only) ? L.test(n, f) : null);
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
  await test('초대장 왕복·권한 사슬', async () => {
    const boss = await I.newKey(), adm = await I.newKey(), ed = await I.newKey(), team = { id: U.rid(8), name: '우리 팀', secret: U.rid(16), owner: boss.pub };
    const recs = new Map(), put = r => recs.set(r.k, r);
    put(await I.signRec(team, boss, 'c/' + adm.mid, { role: 'admin' }, 1));
    const v = await I.newInvite(team, adm, { role: 'editor' }, 2), inv = v.rec;
    const back = I.readInvite('들어와! ' + I.invite(team, v) + ' 빨리');
    ok(S(back.team) === S(team) && S(back.inv) === S(inv), '초대장이 달라짐');
    put(await I.memberRec(team, { key: ed, mid: ed.mid, name: '편집', inv, js: await I.joinSig(team, back.jwk, ed.mid) }, 3));
    ok((await I.roleOf(team, recs, ed.mid)).role === 'editor', '관리자 초대가 안 통함');
    ok(!await I.issuerOk(team, recs, await I.signRec(team, adm, 'c/' + ed.mid, { role: 'admin' }, 4)), '관리자가 관리자를 만듦');
    ok(!await I.issuerOk(team, recs, (await I.newInvite(team, ed, { role: 'viewer' }, 4)).rec), '편집자가 초대함');
    ok(!await I.issuerOk(team, recs, await I.signRec(team, adm, 'c/' + boss.mid, { role: 'none' }, 4)), '관리자가 팀장을 내보냄');
    const adm2 = await I.newKey(); put(await I.signRec(team, boss, 'c/' + adm2.mid, { role: 'admin' }, 4));
    ok(!await I.issuerOk(team, recs, await I.signRec(team, adm, 'c/' + adm2.mid, { role: 'none' }, 5)), '관리자가 다른 관리자를 내보냄');
    ok(!await I.issuerOk(team, recs, { ...inv, d: { ...inv.d, role: 'viewer' } }), '고친 초대장이 통함');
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
    const hub = new Hub(), a = await User.boss(hub, project());
    a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(), c = (await a.friend('다')).start();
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
    ok(bl[id][0] === a.me.mid && bl[val(b, 'o0', 2).statements[0][0].params[0].id][0] === b.me.mid && bl['*'][0] === a.me.mid, 'blame', bl);
    [a, b, c].forEach(u => u.stop());
  });
  await test('보기 권한·담당 오브젝트·보호 브랜치는 막히고 화면이 되돌아옴', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const v = (await a.friend('보기', 'viewer')).start(), s = (await a.friend('담당', 'editor', { objs: ['o1'] })).start(), e = (await a.friend('편집')).start(), all = [a, v, s, e];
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
    all.forEach(u => u.stop());
  });
  await test('오브젝트·블록 잠금', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(), c = (await a.friend('다')).start(), all = [a, b, c];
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
    all.forEach(u => u.stop());
  });
  await test('커밋·브랜치·PR·병합·되돌리기', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(), c = (await a.friend('다')).start(), all = [a, b, c];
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
    await c.ask('prComment', { id: pr, text: '좋아요' }); await c.ask('prReview', { id: pr, v: 'ok' });
    b.ed.edit('code:o1', t => [...t, thread()]); await settled([b]);
    await rejects(b.ask('merge', { from: '점프', to: 'main', pr }), /다시 승인/, '승인 뒤 고침');
    await c.ask('prReview', { id: pr, v: 'ok' });
    const r = await b.ask('merge', { from: '점프', to: 'main', pr }); ok(r.ok, '병합', r);
    await settled([a, c]);
    ok(val(a, 'o0', 1).params[0].params[0] === '500' && val(a, 'o0', 2).params[0].params[0] === '55' && a.ed.u['obj:nb'], '양쪽 변경이 모두 있음');
    const id = val(a, 'o0', 1).params[0].id, bl = c.repo.lives.get('main').bl.get('code:o0');
    ok(bl[id][0] === b.me.mid && bl[val(a, 'o0', 2).params[0].id][0] === a.me.mid, '병합 뒤 blame', bl);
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
    all.forEach(u => u.stop());
  });

  console.log('중계가 바뀔 때');
  for (const how of ['stop', 'crash']) await test(`중계가 ${how === 'stop' ? '나가면' : '갑자기 꺼지면'} 다른 사람이 이어받고 아무것도 안 잃음`, async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(), c = (await a.friend('다')).start(), d = (await a.friend('보기', 'viewer')).start();
    await settled([a, b, c, d]);
    ok(a.net.host && !b.net.host, '처음 중계는 팀장');
    b.ed.edit('code:o0', t => [...t, thread(blk('b1', [], [], 'B1'))]); await settled([a, b, c, d]);
    a[how]();
    c.ed.edit('code:o1', t => [...t, thread(blk('c1', [], [], 'C1'))]); // 끊긴 동안의 편집
    await settled([b, c, d]);
    ok([b, c].filter(u => u.net.host).length === 1 && !d.net.host, '중계는 한 명(보기 권한은 안 됨)');
    ok(b.ed.u['code:o0'].includes('B1') && b.ed.u['code:o1'].includes('C1'), '편집이 남음');
    const a2 = (await a.reopen()).start(); await settled([a2, b, c, d]);
    ok(a2.ed.u['code:o1'].includes('C1'), '돌아온 사람도 같음');
    [a2, b, c, d].forEach(u => u.stop());
  });
  await test('따로 편집하다 만나면 양쪽이 합쳐지고, 새 사람은 중계 없이는 기다림', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(); await settled([a, b]);
    a.ed.edit('code:o2', t => [...t, thread(blk('s', [], [], 'SH'))]); await settled([a, b]); await sleep(60);
    b.stop(); a.ed.edit('code:o0', t => { t[0][1].params[0].params[0] = 'A'; return t; }); a.ed.addObj('oa', '가'); await settled([a]); a.stop(); await sleep(30);
    const b2 = (await b.reopen()).start(); await until(() => b2.ready && b2.net.host, '나 혼자 중계');
    ok(b2.ed.u['code:o2'].includes('SH') && !b2.ed.u['obj:oa'], '마지막으로 함께 본 작품');
    b2.ed.edit('code:o0', t => { t[0][2].params[0].params[0] = 'B'; return t; }); b2.ed.addObj('ob', '나'); await settled([b2]);
    await b2.ask('commit', { br: 'main', m: '혼자 한 일' });
    const e = (await a.friend('새 사람')); // 팀장 없이도 초대장으로 들어옴
    const a2 = (await a.reopen()).start(); await settled([a2, b2]); e.start(); await settled([a2, b2, e]);
    ok(val(a2, 'o0', 1).params[0].params[0] === 'A' && val(a2, 'o0', 2).params[0].params[0] === 'B', '값 둘 다');
    ok(b2.ed.u['obj:oa'] && b2.ed.u['obj:ob'] && JSON.parse(e.ed.u.objOrder).length === 5, '오브젝트 둘 다');
    ok(e.repo.history(e.repo.headOf('main')).some(c => c.m === '혼자 한 일'), '커밋도 옴');
    [a2, b2, e].forEach(u => u.stop());
  });
  await test('공개 서버가 안 되면 혼자 편집하고, 돌아오면 만나서 합쳐짐', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(); await settled([a, b]); a.stop(); b.stop(); await sleep(30);
    hub.down = true;
    const a2 = (await a.reopen()).start(), b2 = (await b.reopen()).start();
    await until(() => a2.ready && b2.ready, '둘 다 혼자 시작'); ok(a2.net.state === 'solo' && b2.net.state === 'solo', '상태');
    a2.ed.addObj('oa', '가'); b2.ed.addObj('ob', '나'); await settled([a2]); await settled([b2]);
    hub.down = false;
    await settled([a2, b2]); ok(a2.ed.u['obj:ob'] && b2.ed.u['obj:oa'], '합쳐짐');
    ok([a2, b2].filter(u => u.net.host).length === 1, '중계는 하나');
    [a2, b2].forEach(u => u.stop());
  });
  await test('내보낸 사람·없앤 초대장·가짜 초대장은 못 들어옴', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const b = (await a.friend('나')).start(); await settled([a, b]);
    await a.ask('rec', { list: [await I.signRec(a.team, a.me.key, 'c/' + b.me.mid, { role: 'none' }, a.repo.clock())] });
    await until(() => b.kicked, '내보내짐');
    const b2 = (await b.reopen()).start(); await until(() => b2.net.state === 'refused', '다시 못 들어옴');
    const v = await a.invite(), inv = v.rec; await a.ask('rec', { list: [await a.sign(inv.k, { ...inv.d, off: true })] });
    const c = await a.with('늦은 사람', v); c.start(); await until(() => c.net.state === 'refused', '없앤 초대장');
    const k = await I.newKey(), fv = await I.newInvite(a.team, k, { role: 'editor' }, 5), f = await new User(hub, { team: a.team, key: k, name: '가짜', inv: fv.rec, js: await I.joinSig(a.team, fv.jwk, k.mid) }).open(); f.start(); await until(() => f.net.state === 'refused', '가짜 초대장');
    [a, b2, c, f].forEach(u => u.stop());
  });
  await test('저장소가 모두에게 복제됨: 처음 만든 사람 없이도 옛 커밋을 볼 수 있음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project(6)); a.start(); await until(() => a.ready, '팀장');
    for (let i = 0; i < 8; i++) { a.ed.edit('code:o0', t => [...t, thread(blk('v' + i, [], [], 'V' + i))]); await settled([a]); await a.ask('commit', { br: 'main', m: '커밋 ' + i }); }
    const b = (await a.friend('나')).start(); await settled([a, b]); await until(() => !b.repo.missing().length, '조각을 다 받음'); a.stop();
    const h = b.repo.history(b.repo.headOf('main')); ok(h.length === 9, '커밋 수 ' + h.length);
    for (const c of h) { b.repo.trees.clear(); const u = await b.repo.unitsOf(b.repo.tree(c.id)); ok(u.size > 10, '읽기'); }
    b.stop();
  });

  console.log('확장을 고친 사람이 있을 때');
  const team3 = async (r2 = 'editor') => { const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장'); const b = (await a.friend('나')).start(), c = (await a.friend('다', r2)).start(); await settled([a, b, c]); return { hub, a, b, c, all: [a, b, c], end: () => [a, b, c].forEach(u => u.stop()) }; };
  const role = (u, mid) => u.guest.roster.get(mid)?.role, HUGE = 8e15;
  await test('이름·색·보는 곳에 넣은 HTML이나 이상한 값이 남의 화면에 그대로 가지 않음', async () => {
    const { a, b, c, end } = await team3('viewer');
    const d = { ...c.repo.recs.get('m/' + c.me.mid).d, name: '<img src=x>\u202e\n' + '긴'.repeat(50), color: '"><img src=x onerror=alert(1)>' };
    await c.ask('sync', { recs: [{ k: 'm/' + c.me.mid, t: a.repo.clock(), by: c.me.mid, d }], cids: [], lives: {} });
    c.guest.link.send({ t: 'where', where: { object: 'o0', funcName: { x: 1 }, objectName: 'z'.repeat(9999) } }); c.guest.link.send({ t: 'cur', c: { x: 'q', y: 1 / 0, sel: {} } });
    await sleep(60);
    for (const u of [a, b]) {
      const m = u.guest.roster.get(c.me.mid), p = [...u.guest.people.values()].find(x => x.mid === c.me.mid);
      ok(I.COLORS.includes(m.color) && m.name === '다', '색·이름', m); ok(p.where.object === 'o0' && !p.where.funcName && p.where.objectName.length <= 80, '보는 곳', p);
    }
    c.me.name = '<b>새이름</b>\u202e'; const c2 = (await (c.stop(), await sleep(20), c.reopen())); c2.me.name = c.me.name; c2.start(); await settled([a, b, c2]);
    ok(a.guest.roster.get(c.me.mid).name === '<b>새이름</b>', '본인이 바꾼 이름은 글 그대로', a.guest.roster.get(c.me.mid).name); c2.stop(); end();
  });
  await test('보기 권한이 서명 없는 기록을 밀어 넣어도 안 받음(main 지우기·잠금·승인 꾸미기)', async () => {
    const { a, b, c, end } = await team3('viewer'), t = a.repo.clock(), bad = [{ k: 'b/main', t, by: c.me.mid, d: { by: c.me.mid, t: 1, del: true } }, { k: 'l/main/obj:o0', t, by: c.me.mid, d: { by: c.me.mid, t: 1, target: 5 } }];
    await rejects(c.ask('rec', { list: bad }), /권한/, 'rec'); await c.ask('sync', { recs: bad, cids: [], lives: {} });
    ok(a.repo.branches()[0].name === 'main' && !a.repo.recs.has('l/main/obj:o0'), '들어감');
    // 편집자도 main은 못 지우고, 모양이 틀리거나 먼 앞날인 기록은 못 넣는다
    await b.ask('sync', { recs: [bad[0], { ...bad[1], t: HUGE }, { ...bad[1], d: { by: 3, t: 'x' } }, { k: 'q/ab/' + 'x'.repeat(9), t, d: {} }, { k: 5 }, null, { k: 'v/abcd/' + a.me.mid, t, by: b.me.mid, d: { v: 'ok', head: null, t: 1 } }], cids: [], lives: {} });
    ok(a.repo.branches()[0].name === 'main' && !a.repo.recs.has('l/main/obj:o0') && ![...a.repo.recs.keys()].some(k => /^[qv]/.test(k)) && a.repo.clock() < Date.now() + 1000, '편집자가 넣음');
    end();
  });
  await test('남의 초대 기록을 베끼거나 권한 기록을 초대장처럼 써도 안 통함', async () => {
    const { hub, a, b, c, end } = await team3('viewer');
    await a.setRole(b, 'admin'); await until(() => c.repo.recs.has('c/' + b.me.mid), '권한 기록'); ok(c.repo.recs.get('m/' + b.me.mid).d.inv.d.role === 'editor', '베낄 초대장이 없음');
    const key = await I.newKey(), inv = c.repo.recs.get('m/' + b.me.mid).d.inv, js = await I.joinSig(a.team, key.jwk, key.mid);
    for (const [n, me] of [['베낌', { key, inv, js: b.me.js }], ['베끼고 서명', { key, inv, js }], ['권한 기록', { key, inv: c.repo.recs.get('c/' + b.me.mid), js }]]) {
      const w = await new User(hub, { team: a.team, name: n, ...me }).open(); w.start(); await until(() => w.net.state === 'refused', n); ok(!a.repo.recs.has('m/' + key.mid), n + ' 기록이 들어감'); w.stop();
    }
    // 이미 들어온 사람이 자기 초대장을 관리자의 권한 기록으로 바꿈
    const r = await I.memberRec(a.team, { ...c.me, inv: c.repo.recs.get('c/' + b.me.mid) }, a.repo.clock()); await c.ask('sync', { recs: [r], cids: [], lives: {} });
    ok(role(a, c.me.mid) === 'viewer' && a.repo.recs.get('m/' + c.me.mid).d.inv.k.startsWith('i/'), '권한이 오름');
    end();
  });
  await test('중계를 맡은 사람이 보낸 가짜 권한 기록·깨진 커밋을 팀원이 저장하지 않음', async () => {
    const { a, b, c, end } = await team3();
    const n = b.repo.recs.size, m = b.repo.commits.size;
    const fake = [{ k: 'c/' + a.me.mid, t: HUGE, by: 'x', d: { role: 'none', by: a.me.key.pub } }, { k: 'c/' + b.me.mid, t: a.repo.clock(), by: 'x', d: { role: 'admin', by: a.me.key.pub }, sig: 'AAAA' }, await I.signRec(a.team, c.me.key, 'c/' + b.me.mid, { role: 'none' }, a.repo.clock())];
    b.guest.onMessage({ t: 'recs', list: fake }); b.guest.onMessage({ t: 'commits', list: [{ id: U.sha('x'), p: [] }, { id: R.commitId({ p: [], br: 'main', a: 'a', n: '', m: '', t: 1 }), p: [], br: 'main', a: 'a', n: '', m: '', t: 1 }, null, 5] });
    await sleep(80); ok(b.repo.recs.size === n && b.repo.commits.size === m, '저장됨'); b.repo.missing(); await b.repo.gc();
    ok(role(b, a.me.mid) === 'owner' && role(b, b.me.mid) === 'editor', '권한이 바뀜'); end();
  });
  await test('깨진 조각을 보내도 작품에 안 들어가고 보낸 사람만 되돌아옴', async () => {
    const { a, b, c, all, end } = await team3(), was = { ...a.ed.u };
    const put = (pid, ch) => b.guest.link.send({ t: 'put', br: 'main', pid, ch: Object.fromEntries(Object.entries(ch).map(([k, m]) => [k, { full: a.ed.u[k] ?? null, m }])) });
    put('x1', { 'code:o1': '이건 JSON이 아님' }); put('x2', { 'code:o1': '{}', 'obj:o1': '3', objOrder: '"o"', 'func:f1': '{"id":"f1","content":"{"}' }); put('x3', { 'zz:1': '{}', __proto__x: '{}', 'code:o1': '[[{"params":5,"type":"a"}]]' }); put('x4', { 'code:o1': '[[5]]' });
    await sleep(100); ok(S(a.ed.u) === S(was) && S(Object.fromEntries(a.repo.lives.get('main').units)) === S(was), '바뀜');
    b.ed.edit('code:o1', t => [...t, thread()]); await settled(all); ok(JSON.parse(c.ed.u['code:o1']).length === 2, '제대로 된 편집은 계속 됨'); end();
  });
  await test('가운데서 양쪽과 따로 연결해 말을 옮기는 사람은 못 낌', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const P = hub.Peer, real = a.net.room.id, b = await a.friend('나');
    // 공개 서버가 방 이름을 가로채 제 컴퓨터로 이어 준다고 치자. 공격자는 받은 글을 진짜 중계에 그대로 옮긴다
    const evil = new P('evil'), out = new P('evil2'); await sleep(10); let moved = 0;
    evil.on('connection', x => x.on('open', () => { const y = out.connect(real); const q = []; y.on('open', () => q.splice(0).forEach(s => y.send(s))); x.on('data', s => { moved++; if (y.open) y.send(s); else q.push(s); }); y.on('data', s => { moved++; x.send(s); }); }));
    const b2 = Object.assign(b, { hub: { Peer: class extends P { connect(id) { return super.connect(id === real ? 'evil' : id); } } } }); b2.start(); await until(() => moved > 0, '공격자를 거침'); await sleep(900);
    ok(!b2.ready && b2.net.state !== 'guest' && a.net.links.size === 0 && !a.repo.recs.has('m/' + b.me.mid), '끼어듦', b2.net.state); b2.stop(); a.stop();
  });
  await test('방 이름만 아는 가짜가 자리를 차지해도 팀에서 쫓겨나지 않고, 혼자라도 작품을 엶', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); let asked = 0;
    const { roomName } = require((process.env.EXT ? require('path').resolve(__dirname, process.env.EXT) : '../extension') + '/src/net.js');
    const fakes = [0, 1, 2, 3].map(i => { const p = new hub.Peer(roomName(a.team, i)); p.on('connection', x => x.on('data', s => { asked++; x.send('M' + JSON.stringify(i % 2 ? { t: 'no', why: '나가세요' } : { t: 'h4', sid: 'x' })); })); return p; });
    await sleep(20); a.start(); await until(() => a.ready, '혼자 엶', 20000); ok(asked > 0 && a.net.state === 'solo', '상태 ' + a.net.state);
    a.ed.edit('code:o0', t => [...t, thread()]); await settled([a]); fakes.forEach(p => p.destroy()); await until(() => a.net.state === 'host', '자리가 나면 다시 차지'); a.stop();
  });
  await test('팀 비밀을 모르는 연결에는 중계가 아무것도 알려 주지 않음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const p = new hub.Peer('who'), got = []; await sleep(5); const x = p.connect(a.net.room.id); x.on('data', s => got.push(s)); await new Promise(r => x.on('open', r));
    x.send('M' + JSON.stringify({ t: 'h1', mid: 'a'.repeat(32), n: 'b', k: 'c' })); await sleep(60); ok(!got.some(s => !s.includes('ping')) && x.closed, '답함', got);
    const y = p.connect(a.net.room.id); await new Promise(r => y.on('open', r)); y.send('Gabc,0,1|AAAA'); await sleep(30); ok(y.closed, '확인 전에 압축 글을 받음'); a.stop();
  });

  console.log('작업을 잃지 않는가');
  await test('중계를 맡은 사람을 내보내거나 보기 권한으로 바꾸면 중계를 내려놓음', async () => {
    const { hub, a, b, c, end } = await team3(); a.stop(); await until(() => b.net.host || c.net.host, '이어받음'); await settled([b, c]); const h = [b, c].find(u => u.net.host), o = h === b ? c : b;
    const a2 = (await a.reopen()).start(); await settled([a2, b, c]); await a2.setRole(h, 'viewer'); await until(() => !h.net.host && h.net.state === 'guest', '내려놓음'); await settled([a2, b, c]);
    if (!o.net.host) { a2.stop(); await until(() => o.net.host, '남은 편집자가 맡음'); await settled([b, c]); } const a3 = a2.net.on ? a2 : (await a2.reopen()).start(); await settled([a3, b, c]);
    const now = [a3, b, c].find(u => u.net.host); ok(now === o || now === a3, '다른 사람이 맡음'); await a3.setRole(o, 'none'); await until(() => o.kicked, '내보냄'); await settled([a3, h]);
    end(); a3.stop();
  });
  await test('관리자 임명과 그가 한 내보내기가 거꾸로 와도 둘 다 받음', async () => {
    const { a, b, c, end } = await team3(), t = a.repo.clock(), adm = await I.signRec(a.team, a.me.key, 'c/' + b.me.mid, { role: 'admin', scope: null }, t), kick = await I.roleRec(a.team, b.me.key, new Map(), 'e'.repeat(32), 'none', null, t - 5);
    const s = await new R.Repo(new R.MemStore()).open(), got = await I.takeRecs(a.team, s, [kick, adm]); ok(got.length === 2, '받은 수 ' + got.length); end();
  });
  await test('관리자였다가 내려온 사람의 권한을 다른 관리자가 바꾸면, 중간 기록을 못 받은 사람도 같은 권한으로 봄', async () => {
    const boss = await I.newKey(), x = await I.newKey(), w = await I.newKey(), team = { id: U.rid(8), name: 't', secret: U.rid(16), owner: boss.pub }, all = new Map(), put = r => all.set(r.k, r);
    put(await I.roleRec(team, boss, all, w.mid, 'admin', null, 1)); put(await I.roleRec(team, boss, all, x.mid, 'admin', null, 2));
    const s = await new R.Repo(new R.MemStore()).open(); await I.takeRecs(team, s, [...all.values()]); const bad = await I.roleRec(team, w, all, x.mid, 'viewer', null, 3);
    ok(!await I.issuerOk(team, all, bad), '관리자가 관리자를 내림');
    put(await I.roleRec(team, boss, all, x.mid, 'editor', null, 4)); const r5 = await I.roleRec(team, w, all, x.mid, 'viewer', null, 5); ok(await I.issuerOk(team, all, r5), '내려온 뒤에는 됨'); put(r5); put(await I.roleRec(team, w, all, x.mid, 'none', null, 6));
    await I.takeRecs(team, s, [...all.values()]); ok(s.recs.get('c/' + x.mid).d.role === 'none', '늦게 온 사람', s.recs.get('c/' + x.mid).d.role);
  });
  await test('작품을 넣는 동안 생긴 커밋이 그 사람 기록에서도 남음', async () => {
    const { hub, a, b, c, end } = await team3(), d = await a.friend('라'); let hold, inside = new Promise(r => { hold = r; }), go; const gate = new Promise(r => { go = r; });
    d.start(); d.guest.hooks.beforeLoad = async () => { hold(); await gate; }; await inside;
    b.ed.edit('code:o0', t => [...t, thread()]); await settled([a, b, c]); const id = await b.ask('commit', { br: 'main', m: '그사이' }); await sleep(60); go(); await settled([a, b, c, d]);
    ok(d.repo.headOf('main') === id, '머리가 옛것'); d.stop(); end();
  });
  await test('혼자 편집하는 사이 보기 권한이 되면, 한 일을 지우지 않고 따로 남김', async () => {
    const { a, b, c, end } = await team3(); await settled([a, b, c]); c.stop(); b.stop(); await sleep(30);
    const hub2 = new Hub(); b.hub = hub2; const b2 = (await b.reopen()).start(); await until(() => b2.net.host && b2.ready, '혼자'); b2.ed.edit('code:o0', t => [...t, thread(blk('mine', [], [], 'MINE'))]); await settled([b2]); b2.stop(); await b2.repo.flush();
    await a.setRole(b, 'viewer'); b2.hub = a.hub; const b3 = (await b2.reopen()).start(); await settled([a, b3]);
    ok(!a.ed.u['code:o0'].includes('MINE') && b3.asides === 1 && b3.repo.aside().length === 1, '남긴 것', [b3.asides, b3.repo.aside()]);
    const x = b3.repo.aside()[0], u = await b3.repo.unitsOf(b3.repo.tree(x.id)); ok(u.get('code:o0').includes('MINE'), '내용'); b3.stop(); end();
  });
  await test('끊긴 채 닫으면 못 보낸 편집이 남고, 이미 간 편집은 남지 않음', async () => {
    const { hub, a, b, c, end } = await team3('editor'); await a.setRole(c, 'editor', { objs: ['o1'] }); await settled([a, b, c]);
    a.stop(); b.stop(); await until(() => !c.ready, '끊김'); c.ed.edit('code:o1', t => [...t, thread(blk('late', [], [], 'LATE'))]); await sleep(30);
    ok(c.guest.stash('시험'), '남기지 않음'); const x = c.repo.aside()[0], T2 = await c.repo.unitsOf(c.repo.tree(x.id)), B = await c.repo.unitsOf(c.repo.tree(x.base)); ok(T2.get('code:o1').includes('LATE') && !B.get('code:o1').includes('LATE') && T2.get('code:o0') === B.get('code:o0'), '내용');
    ok(!c.guest.stash('또'), '같은 것을 두 번 남김'); ok(!c.repo.shared().includes(x.id) && c.repo.shared().length > 0, '남에게 알림'); await c.repo.flush(); const again = await new R.Repo(c.store).open(); ok(again.aside().length === 1 && again.commits.has(x.id), '저장'); again.setAside([]); await again.flush(); ok(!(await new R.Repo(c.store).open()).commits.has(x.id), '지워지지 않음'); end();
  });
  await test('저장에 실패하면 버리지 않고 다시 쓰고, 없는 조각을 가리키는 작업본을 남기지 않음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장'); await a.repo.flush(); let warned = 0; a.repo.onStoreError = () => warned++;
    const whole = async () => { const r = await new R.Repo(a.store).open(); return r.canOpen('main') && (await r.live('main')).units.get('code:o0'); };
    a.store.full = true; a.ed.edit('code:o0', t => [...t, thread(blk('x', [], [], 'FULL'))]); await settled([a]); await a.repo.flush(); ok(warned && !(await whole()).includes('FULL'), '실패한 저장이 반쯤 남음');
    a.store.full = false; await a.repo.flush(); ok((await whole()).includes('FULL'), '다시 쓰지 않음'); a.stop();
  });
  await test('작업본의 조각이 없어지면 온전한 커밋으로 열고, 팀을 만나면 다시 맞춰짐', async () => {
    const { hub, a, b, c, end } = await team3('viewer'); a.ed.edit('code:o0', t => [...t, thread(blk('w', [], [], 'WIP'))]); await settled([a, b, c]); await until(() => !b.repo.missing().length, '복제'); [a, b, c].forEach(u => u.stop()); await sleep(50);
    const h = U.sha(a.ed.u['code:o0']); b.store.b.delete(h); const b2 = (await b.reopen()).start(); await until(() => b2.ready, '커밋으로 엶'); ok(!b2.ed.u['code:o0'].includes('WIP') && b2.net.host, '열기');
    const a2 = (await a.reopen()).start(); await settled([a2, b2]); ok(b2.ed.u['code:o0'].includes('WIP') && a2.ed.u['code:o0'].includes('WIP'), '되찾음'); a2.stop(); b2.stop(); end();
  });
  await test('공개 서버와 끊긴 사이 다른 중계가 자리를 차지하면 그쪽과 합쳐짐', async () => {
    const { hub, a, b, c, end } = await team3(), d = await a.friend('라'); const room = a.net.room; d.start(); await settled([a, b, c, d]);
    d.stop(); await sleep(30); await d.repo.flush(); room.drop(); const d2 = (await d.reopen()).start(); await until(() => d2.net.host, '새 사람이 같은 자리에서 중계'); d2.ed.addObj('od', '라'); a.ed.addObj('oa', '가');
    await until(() => [a, b, c, d2].filter(u => u.net.host).length === 1, '중계 하나', 20000); await settled([a, b, c, d2]); ok(b.ed.u['obj:od'] && d2.ed.u['obj:oa'], '둘 다 남음'); d2.stop(); end();
  });
  await test('물음에 답하지 않는 사람이 있어도 다른 사람의 일은 계속됨', async () => {
    const { a, b, c, all, end } = await team3(); await b.ask('commit', { br: 'main', m: 'x' }).catch(() => {}); const gone = U.sha('없는 조각');
    b.net.hooks.onAsk = () => new Promise(() => {}); c.net.hooks.onAsk = () => new Promise(() => {}); const t = Date.now(); await a.ask('blobs', { hs: [gone] }); ok(Date.now() - t < 2500, '오래 기다림'); const t2 = Date.now(); await a.ask('blobs', { hs: [gone] }); ok(Date.now() - t2 < 100, '또 기다림');
    b.ed.edit('code:o0', x => [...x, thread()]); await settled(all); end();
  });

  console.log('다시 점검에서 나온 것');
  const add = (u, o, tag) => u.ed.edit('code:' + o, t => [...t, thread(blk(tag, [], [], tag))]), off = u => { u.stop(); return u.repo.flush(); };
  const wrongClock = u => { const w = u.net.wrap.bind(u.net); u.net.wrap = c => { const l = w(c), nx = l.next; l.next = async ms => { const m = await nx(ms); if (m.t === 'h3') m.now += I.DAY; return m; }; return l; }; return u; }; // 이 사람의 시계만 하루 다름
  await test('내보낸 사람이 없앤 링크로 새 사람인 척 방을 먼저 열어도, 아는 사람은 아무도 그쪽에 붙지 않음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장');
    const v = await a.invite(); await a.ask('rec', { list: [v.rec] });
    const k = (await a.with('나쁨', v)).start(), g = (await a.with('착함', v)).start(); await settled([a, k, g]);
    const copy = new R.MemStore(); await k.repo.flush(); for (const f of ['b', 'c', 'kv']) copy[f] = new Map(k.store[f]);
    await a.setRole(k, 'none'); await a.revoke(v, k.me.mid); await until(() => k.kicked && g.repo.recs.get(v.rec.k)?.d.off, '내보냄');
    ok(g.guest.roster.get(g.me.mid).role === 'editor', '같은 초대장을 쓴 다른 사람까지 나감'); await off(a); await off(g);
    const key = await I.newKey(), k2 = await new User(hub, { team: a.team, key, name: '새이름', inv: v.rec, js: await I.joinSig(a.team, v.jwk, key.mid), ok: true, store: copy }).open();
    await I.selfRec(k2.team, k2.me, k2.repo); k2.start(); await until(() => k2.ready && k2.net.host, '먼저 방을 엶');
    const a2 = (await a.reopen()).start(), g2 = (await g.reopen()).start(); await settled([a2, g2]);
    ok(!k2.net.links.size && [a2, g2].some(u => u.net.host), '나쁜 중계에 붙음'); ok(!(a2.guest.roster.get(key.mid)?.level >= 0) && !(g2.guest.roster.get(key.mid)?.level >= 0), '팀원으로 보임');
    // 없앤 것을 모르고 새 이름을 이미 받아 버린 사람도, 없앤 기록을 받으면 그때부터 팀원으로 보지 않음
    const late = await new R.Repo(new R.MemStore()).open(), mk = k2.repo.recs.get('m/' + key.mid), cut = a2.repo.recs.get(v.rec.k); await I.takeRecs(a.team, late, [v.rec, mk]); ok((await I.roleOf(a.team, late.recs, key.mid)).role === 'editor', '모를 때'); await I.takeRecs(a.team, late, [cut]); ok((await I.roleOf(a.team, late.recs, key.mid)).role === 'none', '안 뒤');
    k2.stop(); const k3 = (await k2.reopen()).start(); await until(() => k3.net.state === 'refused', '손님으로도 못 들어옴'); [a2, g2, k3].forEach(u => u.stop());
  });
  await test('보기 권한인 사람이 없앤 편집 초대장을 눌러도 편집자가 되지 않고, 전의 권한으로 그대로 들어옴', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장'); const v = await a.invite(); await a.ask('rec', { list: [v.rec] }); await a.revoke(v);
    const w = (await a.friend('보기', 'viewer')).start(); await settled([a, w]); await off(w);
    const w2 = await w.reopen(); w2.me.inv = v.rec; w2.me.js = await I.joinSig(a.team, v.jwk, w2.me.mid); w2.start(); await until(() => w2.ready, '들어옴'); await sleep(150);
    ok(a.guest.roster.get(w.me.mid).role === 'viewer', '권한', a.guest.roster.get(w.me.mid).role); add(w2, 'o0', 'VW'); await sleep(200); ok(!a.ed.u['code:o0'].includes('VW'), '편집이 들어감'); [a, w2].forEach(u => u.stop());
  });
  await test('보호된 main: 편집자가 혼자 있을 때 승인된 PR을 합친 것, 편집자의 중계에서 팀장이 고친 것은 버려지지 않음', async () => {
    const hub = new Hub(), o = await User.boss(hub, project()); o.start(); await until(() => o.ready, 'o'); const e = (await o.friend('E')).start(), f = (await o.friend('F')).start(); await settled([o, e, f]);
    await o.ask('protect', { name: 'main', on: true }); await e.ask('branch', { name: 'x', from: 'main' }); await e.go('x'); add(e, 'o0', 'FEATURE'); await settled([e]);
    const pr = await e.ask('prOpen', { title: 'f', from: 'x', to: 'main' }); await f.ask('prReview', { id: pr, v: 'ok' }); await sleep(150); await until(() => !e.repo.missing().length, '조각'); await off(f); await off(o); await off(e);
    const e2 = await e.reopen(); e2.br = 'main'; e2.start(); await until(() => e2.ready && e2.net.host, 'E 혼자'); ok((await e2.ask('merge', { from: 'x', to: 'main', pr })).ok, '병합'); await settled([e2]); await off(e2);
    const o2 = (await o.reopen()).start(); await until(() => o2.ready && o2.net.host, 'O 혼자'); const e3 = (await e2.reopen()).start(); await settled([o2, e3]); await until(() => o2.ed.u['code:o0'].includes('FEATURE'), '병합이 남음'); ok(!e3.asides, '따로 남김');
    await off(o2); await until(() => e3.net.host, 'E가 이어받음'); await settled([e3]); const d = await o.friend('D'); const o3 = (await o2.reopen()).start(); await settled([o3, e3]); add(o3, 'o1', 'OWNER'); await settled([o3, e3]); await off(o3); await off(e3);
    ok(d, ''); const f2 = await f.reopen(); f2.start(); await until(() => f2.ready && f2.net.host, 'F가 먼저 엶'); const e4 = (await e3.reopen()).start(); await settled([f2, e4]); await until(() => f2.ed.u['code:o1'].includes('OWNER'), '팀장의 편집이 남음'); [f2, e4].forEach(u => u.stop());
  });
  await test('날짜가 틀린 사람이나 거짓으로 거절하는 사람이 방을 먼저 열어도 팀이 열리고, 잘 되던 팀이 흩어지지 않음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장'); const x = (await a.friend('날짜')).start(); await settled([a, x]); await off(a); await until(() => x.net.host, '이어받음'); wrongClock(x);
    const a2 = (await a.reopen()).start(), g = (await a.friend('나')); g.me.ok = true; await until(() => a2.ready && a2.net.host, '팀장이 따로 엶'); g.start(); await settled([a2, g]);
    const g2 = (await a2.friend('다')).start(); await settled([a2, g, g2]); a2.net.room.drop(); await sleep(1500); ok([a2, g, g2].every(u => u.net.on && u.ready), '흩어짐'); await settled([a2, g, g2]); await off(x); [a2, g, g2].forEach(u => u.stop());
    const h2 = new Hub(), b = await User.boss(h2, project()); b.start(); await until(() => b.ready, 'b'); const y = (await b.friend('거짓')).start(); await settled([b, y]); await off(b); await until(() => y.net.host, 'y'); y.net.host.admit = async () => 'kicked';
    const b2 = (await b.reopen()).start(); await until(() => b2.ready && b2.net.host, '팀장이 엶'); await b2.setRole(y, 'none'); await until(() => y.kicked || !y.net.host || b2.guest.roster.get(y.me.mid).level < 0, '내보냄'); [b2, y].forEach(u => u.stop());
  });
  await test('날짜가 사흘 앞선 채 만든 팀도 날짜를 맞추면 바로 쓸 수 있고, 앞선 시각의 기록 하나로 관리가 막히지 않음', async () => {
    const real = Date.now, hub = new Hub(); let a, v0; Date.now = () => real() + 3 * I.DAY; try { a = await User.boss(hub, project()); a.repo.setRec({ ...a.repo.recs.get('b/main'), t: Date.now() }); v0 = await a.invite(); a.repo.putRec(v0.rec); await a.repo.flush(); } finally { Date.now = real; }
    await I.selfRec(a.team, a.me, a.repo); a.start(); await until(() => a.ready, '팀장'); const v = await a.invite(); await a.ask('rec', { list: [v.rec] }); await a.ask('lock', { br: 'main', target: 'obj:o0', on: true }); await a.ask('branch', { name: 'b1', from: 'main' });
    const e = (await a.with('E', v0)).start(), f = (await a.with('F', v)).start(); await settled([a, e, f]); ok(e.repo.branches().length === 2, '브랜치 기록'); await a.revoke(v0); ok(a.guest.roster.get(e.me.mid).role === 'editor', 'E');
    const t = real() + 47 * 36e5; a.net.host.all({ t: 'recs', list: [{ k: 'q/abcd/ef01', t, by: f.me.mid, d: { text: 'hi', t: 1, by: f.me.mid } }] }); await until(() => e.repo.recs.has('q/abcd/ef01'), '앞선 기록'); ok(e.repo.clock('x') < real() + 5000, '시계가 끌려감');
    await off(a); await until(() => e.net.host || f.net.host, '이어받음'); const a2 = (await a.reopen()).start(); await settled([a2, e, f]); await a2.setRole(f, 'viewer'); await a2.ask('lock', { br: 'main', target: 'obj:o0', on: false }); [a2, e, f].forEach(u => u.stop());
  });
  await test('되돌리기를 거듭하거나 커밋 글이 길어도 브랜치가 깨지지 않음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project()); a.start(); await until(() => a.ready, '팀장'); add(a, 'o0', 'L0'); await settled([a]); let at = await a.ask('commit', { br: 'main', m: '가'.repeat(300) });
    for (let i = 0; i < 25; i++) { add(a, 'o0', 'L' + (i + 1)); await settled([a]); const next = await a.ask('restore', { br: 'main', commit: at }); ok(a.repo.commits.has(next), '커밋이 없음 ' + i); at = next; await settled([a]); }
    ok(a.repo.commits.get(at).m.startsWith('되돌리기: 가'), '글'); const e = (await a.friend('E')).start(); await settled([a, e]); const L2 = a.repo.lives.get('main'), head = L2.head; add(a, 'o0', 'Q'); await settled([a]);
    let err = null; try { a.repo.commit('main', { a: a.me.mid, n: '', t: 1, m: '나'.repeat(500) }); } catch (x) { err = x; } ok(err && L2.head === head, '못 만든 커밋으로 머리가 옮겨짐'); [a, e].forEach(u => u.stop());
  });
  await test('작품이 안 열릴 때의 되돌리기는 관리자라면 남의 잠금이 있어도 됨', async () => {
    const { a, b, c, end } = await team3(); await b.ask('commit', { br: 'main', m: 'x' }).catch(() => {}); const c0 = a.repo.headOf('main'); await b.ask('lock', { br: 'main', target: 'obj:o0', on: true }); add(b, 'o0', 'BAD'); await settled([a, b, c]);
    await rejects(a.ask('restore', { br: 'main', commit: c0 }), /잠금/, '보통 되돌리기'); await rejects(c.ask('restore', { br: 'main', commit: c0, rescue: true }), /잠금/, '편집자'); await a.ask('restore', { br: 'main', commit: c0, rescue: true }); await settled([a, b, c]); ok(!a.ed.u['code:o0'].includes('BAD'), '되돌려짐'); end();
  });
  await test('다른 오브젝트의 번호를 적은 조각은 안 받고, 처음부터 있던 이상한 모양은 고칠 수 있음', async () => {
    const p = project(), odd = JSON.parse(p['code:o1']); odd[0].push({ params: [] }); p['code:o1'] = M.stable(odd); const hub = new Hub(), a = await User.boss(hub, p); a.start(); await until(() => a.ready, '팀장'); const b = (await a.friend('B')).start(); await settled([a, b]);
    const s = a.repo.lives.get('main').units, o = JSON.parse(s.get('obj:o0')); ok(!R.goodUnit('obj:o0', M.stable({ ...o, id: 'o2' })) && R.goodUnit('obj:o0', s.get('obj:o0')), 'goodUnit'); for (const [k, x] of s) ok(k === 'code:o1' || R.goodUnit(k, x), k);
    b.ed.edit('obj:o0', x => ({ ...x, id: 'o2' })); await sleep(250); ok(JSON.parse(a.repo.lives.get('main').units.get('obj:o0')).id === 'o0', '번호가 바뀜'); await settled([a, b]);
    b.ed.edit('code:o1', t => [...t, thread(blk('ODD', [], [], 'ODD'))]); await until(() => a.ed.u['code:o1'].includes('ODD'), '고칠 수 있음'); [a, b].forEach(u => u.stop());
  });
  await test('아무도 안 가진 조각을 끝없이 묻지 않음', async () => {
    const { a, b, c, end } = await team3(); const L2 = a.repo.lives.get('main'), gone = U.sha('없는 조각'), body = { p: [L2.head], br: 'main', a: a.me.mid, n: '', t: 1, m: 'x', ch: { 'code:o0': [gone, 0] } }, cm = { id: R.commitId(body), ...body };
    let n = 0; for (const u of [a, b, c]) { const f = u.repo.localBlobs.bind(u.repo); u.repo.localBlobs = hs => { if (hs.includes(gone)) n++; return f(hs); }; } for (const u of [a, b, c]) u.repo.addCommits([cm]);
    await sleep(900); ok(n > 0 && n < 12, '물은 수 ' + n); ok(b.repo.missing().includes(gone), '없는 것을 잊음'); end();
  });
  await test('작품을 넣는 중에 끊겼다 다시 붙어도 옛 화면이 남지 않음', async () => {
    for (const [drop, load] of [[30, 300], [200, 300], [290, 300]]) {
      const hub = new Hub(), o = await User.boss(hub, project()); o.start(); await until(() => o.ready, 'o'); const e = await o.friend('E'); let n = 0; e.start(); e.guest.hooks.beforeLoad = async () => { if (n++ === 0) setTimeout(() => e.net.up && e.net.up.close(), drop); await sleep(load); };
      await until(() => e.ready, '들어옴'); add(e, 'o0', 'EARLY'); await sleep(150); add(o, 'o1', 'MID'); await sleep(load * 2); await settled([o, e], 3000); ok(o.ed.u['code:o0'].includes('EARLY') && e.ed.u['code:o1'].includes('MID'), '편집이 빠짐 ' + drop); [o, e].forEach(u => u.stop());
    }
  });
  await test('혼자 만든 브랜치가 권한이 낮아져 못 올라가면 목록에서 빼고 따로 남김', async () => {
    const hub = new Hub(), o = await User.boss(hub, project()); o.start(); await until(() => o.ready, 'o'); const e = (await o.friend('E')).start(); await settled([o, e]); await off(e); e.hub = new Hub(); const e2 = (await e.reopen()).start(); await until(() => e2.ready, '혼자');
    await e2.ask('branch', { name: 'mine', from: 'main' }); await e2.go('mine'); add(e2, 'o1', 'ALONE'); await settled([e2]); await off(e2); await o.setRole(e, 'editor', { objs: ['o0'] }); e2.hub = hub; const e3 = await e2.reopen(); e3.br = 'main'; e3.start(); await settled([o, e3]);
    ok(e3.repo.branches().map(b => b.name).join() === 'main', '목록', e3.repo.branches().map(b => b.name)); const x = e3.repo.aside().find(y => y.br === 'mine'); ok(x && [...(await e3.repo.unitsOf(e3.repo.tree(x.id))).values()].join().includes('ALONE'), '따로 남김'); [o, e3].forEach(u => u.stop());
  });
  await test('팀장이 올린 관리자를 다른 관리자가 내보낸 기록은, 어떤 차례로 받아도 안 통함', async () => {
    const boss = await I.newKey(), A = await I.newKey(), B = await I.newKey(), team = { id: U.rid(8), name: 't', secret: U.rid(16), owner: boss.pub }, none = new Map(), cA = await I.roleRec(team, boss, none, A.mid, 'admin', null, 1), cB = await I.roleRec(team, boss, none, B.mid, 'admin', null, 2), kill = await I.roleRec(team, A, none, B.mid, 'none', null, 3);
    for (const order of [[[cA, cB], [kill]], [[cA, kill], [cB]], [[cA, cB, kill]], [[kill], [cB], [cA], [kill]]]) { const r = await new R.Repo(new R.MemStore()).open(); for (const l of order) await I.takeRecs(team, r, l); ok((await I.roleOf(team, r.recs, B.mid)).role === 'admin', '차례', order.map(l => l.length)); }
    const now = new Map([[cA.k, cA], [cB.k, await I.roleRec(team, boss, none, B.mid, 'editor', null, 5)]]), k2 = await I.roleRec(team, A, now, B.mid, 'none', null, 6); for (const order of [[cA, cB, k2], [cA, k2, cB]]) { const r = await new R.Repo(new R.MemStore()).open(); for (const x of order) await I.takeRecs(team, r, [x]); ok((await I.roleOf(team, r.recs, B.mid)).role === 'none', '내려온 뒤'); }
  });
  await test('관리자를 내리면 그가 쓴 권한 기록은 어디서나 팀장이 정한 것으로 돌아가고, 내보낸 사람이 되살아나지 않음', async () => {
    const boss = await I.newKey(), A = await I.newKey(), X = await I.newKey(), Y = await I.newKey(), team = { id: U.rid(8), name: 't', secret: U.rid(16), owner: boss.pub }, none = new Map(), cA = await I.roleRec(team, boss, none, A.mid, 'admin', null, 1);
    const v = await I.newInvite(team, boss, { role: 'editor' }, 1), me = async k => I.memberRec(team, { key: k, mid: k.mid, name: 'X', inv: v.rec, js: await I.joinSig(team, v.jwk, k.mid) }, 2), mX = await me(X), mY = await me(Y), cut = await I.signRec(team, boss, v.rec.k, { role: 'editor', scope: null, key: v.rec.d.key, off: true, keep: [X.mid, Y.mid] }, 3);
    const xNone = await I.roleRec(team, boss, none, X.mid, 'none', null, 4), yView = await I.roleRec(team, boss, none, Y.mid, 'viewer', null, 4), own = new Map([[xNone.k, xNone], [yView.k, yView]]), aX = await I.roleRec(team, A, own, X.mid, 'none', null, 5), aY = await I.roleRec(team, A, own, Y.mid, 'editor', { objs: ['o1'] }, 5), cA2 = await I.roleRec(team, boss, none, A.mid, 'viewer', null, 6);
    const base = [cA, v.rec, mX, mY, cut, xNone, yView]; for (const order of [[[...base, aX, aY], [cA2]], [[...base], [cA2], [aX, aY]], [[...base, aX, aY, cA2]], [[cA, v.rec, mX, mY, cut, aX, aY], [cA2], base]]) { const r = await new R.Repo(new R.MemStore()).open(); for (const l of order) await I.takeRecs(team, r, l); const at = async m => (await I.roleOf(team, r.recs, m)).role; ok(await at(X.mid) === 'none' && await at(Y.mid) === 'viewer', '권한', [order.map(l => l.length), await at(X.mid), await at(Y.mid)]); }
  });
  await test('컴퓨터 날짜가 하루 늦은 채 혼자 한 일(초대장 없애기·내보내기·병합)이 날짜를 맞춘 뒤에도 남음', async () => {
    const real = Date.now, hub = new Hub(), o = await User.boss(hub, project()); o.start(); await until(() => o.ready, 'o'); const e = (await o.friend('E')).start(), x = (await o.friend('X')).start(); await settled([o, e, x]); const v = await o.invite(); await o.ask('rec', { list: [v.rec] }); await o.setRole(x, 'editor', { objs: ['o0'] });
    await e.ask('branch', { name: 'x', from: 'main' }); await e.go('x'); add(e, 'o0', 'FEATURE'); await settled([e]); const pr = await e.ask('prOpen', { title: 'f', from: 'x', to: 'main' }); await sleep(200); await until(() => !o.repo.missing().length, '조각'); await off(x); await off(e); await off(o); let o2;
    Date.now = () => real() - I.DAY; try { o2 = await o.reopen(); await I.selfRec(o2.team, o2.me, o2.repo); o2.start(); for (let i = 0; i < 300 && !o2.ready; i++) await sleep(10); await o2.revoke(v); await o2.setRole(x, 'none'); await o2.ask('protect', { name: 'main', on: true }); await o2.ask('merge', { from: 'x', to: 'main', pr }); await sleep(300); await off(o2); } finally { Date.now = real; }
    const e2 = await e.reopen(); e2.br = 'main'; e2.start(); await until(() => e2.ready, 'e2'); const o3 = (await o2.reopen()).start(); await settled([e2, o3]); await sleep(100);
    for (const u of [e2, o3]) ok(u.repo.recs.get(v.rec.k).d.off && u.guest.roster.get(x.me.mid).role === 'none' && u.repo.recs.get('b/main').d.protect && u.repo.recs.get('p/' + pr).d.state === 'merged' && u.ed.u['code:o0'].includes('FEATURE'), u.name); [e2, o3].forEach(u => u.stop());
  });
  await test('초대한 사람이 관리자가 된 것을 모르는 팀원만 접속해 있어도, 그 초대장으로 들어온 사람과 새로 온 사람이 이어짐', async () => {
    const hub = new Hub(), o = await User.boss(hub, project()); o.start(); await until(() => o.ready, 'o'); const e = (await o.friend('E')).start(), a = (await o.friend('A')).start(); await settled([o, e, a]); await off(e); await o.setRole(a, 'admin'); const v = await a.invite(); await a.ask('rec', { list: [v.rec] }); const m = (await a.with('M', v)).start(); await settled([o, a, m]); for (const u of [m, a, o]) await off(u);
    const e2 = (await e.reopen()).start(); await until(() => e2.ready && e2.net.host, 'E'); const m2 = (await m.reopen()).start(); await settled([e2, m2]); ok(m2.net.up, '따로 엶'); await off(m2); await off(e2);
    const e3 = (await e.reopen()).start(); await until(() => e3.ready && e3.net.host, 'E'); const back = I.readInvite(I.invite(a.team, { ...v, by: a.repo.recs.get('c/' + a.me.mid) })), n = await a.with('N', v); await I.takeRecs(n.team, n.repo, [back.by]); n.start(); await settled([e3, n]); [e3, n].forEach(u => u.stop());
  });
  console.log('무작위');
  await test('6명이 섞어 편집하고 중계가 계속 바뀌어도 끝에는 모두 같고, 더한 블록이 남음', async () => {
    const hub = new Hub(), a = await User.boss(hub, project(4)); a.start(); await until(() => a.ready, '팀장');
    let us = [a]; for (let i = 0; i < 5; i++) us.push((await a.friend('친구' + i)).start());
    await settled(us, 20000);
    const r = n => Math.floor(Math.random() * n), marks = new Map();
    for (let step = 0; step < 260; step++) {
      const i = r(us.length), u = us[i], o = 'o' + r(4), k = 'code:' + o;
      if (step % 65 === 64) { const h = us.findIndex(x => x.net.host); if (h >= 0) { await until(() => L.quiet([us[h]]) || !us[h].ready, '보냄', 3000).catch(() => {}); const was = us[h]; was[r(2) ? 'stop' : 'crash'](); await was.repo.flush(); us[h] = (await was.reopen()).start(); } continue; }
      if (!u.ready || !u.ed.u[k]) { await sleep(5); continue; }
      const q = r(5);
      if (q < 2) { const id = 'Z' + step; u.ed.edit(k, t => [...t, thread(blk('z', [], [], id))]); marks.set(id, u); } else if (q === 2) u.ed.edit(k, t => { const b = t[0][1 + r(2)]; if (b && b.params[0] && b.params[0].params) b.params[0].params[0] = String(step); return t; });
      else if (q === 3) u.ed.edit(k, t => { t[0].splice(1 + r(t[0].length), 0, blk('i', [], [], 'I' + step)); return t; }); else { u.ed.busy = true; setTimeout(() => { u.ed.busy = false; }, r(60)); }
      await sleep(r(12));
    }
    await settled(us, 30000);
    const text = Object.values(us[0].ed.u).join(), lost = [...marks.keys()].filter(id => !text.includes('"' + id + '"'));
    // 갑자기 꺼진 사람이 그 순간 아직 못 보낸 편집은 없어질 수 있다(편집기 화면이 사라지므로)
    ok(lost.length <= 3, '없어진 블록 ' + lost.length + '/' + marks.size, lost);
    us.forEach(u => u.stop());
  });
  await test('40명이 함께 편집: 맞춰지는 시간과 중계가 보내는 양', async () => {
    const hub = new Hub(), a = await User.boss(hub, project(40)); a.start(); await until(() => a.ready, '팀장');
    const us = [a]; for (let i = 0; i < 39; i++) us.push((await a.friend('친구' + i)).start());
    const t0 = Date.now(); await settled(us, 60000); const join = Date.now() - t0;
    const s0 = L.stats(), t1 = Date.now();
    for (let n = 0; n < 5; n++) { us.forEach((u, i) => u.ed.edit('code:o' + i, t => { t[0][1].params[0].params[0] = String(n * 100 + i); return t; })); await sleep(40); }
    await settled(us, 60000);
    const s1 = L.stats(), edits = 200;
    ok(us.every((u, i) => val(u, 'o' + i, 1).params[0].params[0] === String(400 + i)), '마지막 값');
    console.log(`       들어오기 ${join}ms, 편집 ${edits}번 맞추기 ${Date.now() - t1}ms, 편집 한 번에 오간 양(40명 합) ${((s1.bytes - s0.bytes) / edits / 1024).toFixed(1)}KB`);
    us.forEach(u => u.stop());
  });
  done();
})();
