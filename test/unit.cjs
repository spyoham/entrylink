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
    const boss = await I.newKey(), adm = await I.newKey(), ed = await I.newKey(), team = { id: 't', name: '우리 팀', secret: 's', owner: boss.pub };
    const recs = new Map(), put = r => recs.set(r.k, r);
    put(await I.signRec(team, boss, 'c/' + adm.mid, { role: 'admin' }, 1));
    const inv = await I.signRec(team, adm, 'i/1', { role: 'editor' }, 2);
    const back = I.readInvite('들어와! ' + I.invite(team, inv, null) + ' 빨리');
    ok(S(back.team) === S(team) && S(back.inv) === S(inv), '초대장이 달라짐');
    put({ k: 'm/' + ed.mid, t: 3, d: { pub: ed.pub, inv } });
    ok((await I.roleOf(team, recs, ed.mid)).role === 'editor', '관리자 초대가 안 통함');
    ok(!await I.issuerOk(team, recs, await I.signRec(team, adm, 'c/' + ed.mid, { role: 'admin' }, 4)), '관리자가 관리자를 만듦');
    ok(!await I.issuerOk(team, recs, await I.signRec(team, ed, 'i/2', { role: 'viewer' }, 4)), '편집자가 초대함');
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
    const inv = await a.invite(); await a.ask('rec', { list: [await I.signRec(a.team, a.me.key, inv.k, { ...inv.d, off: true }, a.repo.clock())] });
    const c = await new User(hub, { team: a.team, key: await I.newKey(), name: '늦은 사람', inv }).open(); c.start(); await until(() => c.net.state === 'refused', '없앤 초대장');
    const k = await I.newKey(), f = await new User(hub, { team: a.team, key: k, name: '가짜', inv: await I.signRec(a.team, k, 'i/zz', { role: 'editor' }, 5) }).open(); f.start(); await until(() => f.net.state === 'refused', '가짜 초대장');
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
