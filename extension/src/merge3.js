// 블록 하나 단위의 3방향 합치기, 차이 보기, 누가 고쳤는지(blame) 계산.
// 묶음 단위로만 합치는 lib/merge.js 위에서, 같은 묶음 안에서도 서로 다른 블록을 고쳤으면 둘 다 남긴다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('../lib/merge.js') : root.ErcMerge);
  if (isNode) module.exports = api; else root.EtMerge = api;
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  const nn = v => (v === undefined ? null : v);
  const isBlock = v => !!v && typeof v === 'object' && !Array.isArray(v) && v.id != null && typeof v.type === 'string';

  // 블록 나무 → 뼈대(누가 어디에 붙었는지)와 블록별 내용(종류·값)으로 나눈다
  function split(threads) {
    const own = new Map();
    let dup = false;
    const seq = list => list.map(one);
    function one(b) {
      if (!isBlock(b)) return { raw: b };
      const { params, statements, ...rest } = b;
      const p = {}, slots = {};
      (Array.isArray(params) ? params : []).forEach((x, i) => { if (isBlock(x)) { p[i] = one(x); slots[i] = 1; } });
      const id = String(b.id);
      if (own.has(id)) dup = true;
      own.set(id, { ...rest, params: Array.isArray(params) ? params.map((x, i) => (slots[i] ? { $: 1 } : x)) : params, ns: Array.isArray(statements) ? statements.length : -1 });
      return { id, p, s: (Array.isArray(statements) ? statements : []).map(s => (Array.isArray(s) ? seq(s) : [{ raw: s }])) };
    }
    const shape = threads.map(t => (Array.isArray(t) ? seq(t) : [{ raw: t }]));
    return { shape, own, dup };
  }
  function join(shape, own) {
    const one = n => {
      if (!('id' in n)) return n.raw;
      const { ns, params, ...rest } = own.get(n.id);
      const out = { ...rest };
      out.params = Array.isArray(params) ? params.map((x, i) => (n.p[i] ? one(n.p[i]) : x && x.$ === 1 ? null : x)) : params;
      // 값 칸이 늘어난 쪽의 블록(있을 때)
      if (Array.isArray(out.params)) for (const i of Object.keys(n.p)) if (+i >= out.params.length) out.params[+i] = one(n.p[i]);
      if (ns >= 0 || n.s.length) out.statements = n.s.map(s => s.map(one));
      return out;
    };
    return shape.map(t => t.map(one));
  }
  const ids = (nodes, out = new Set()) => { for (const n of nodes) if ('id' in n) { if (out.has(n.id)) out.dup = true; out.add(n.id); for (const i in n.p) ids([n.p[i]], out); for (const s of n.s) ids(s, out); } return out; };
  const keyOf = (n, i) => ('id' in n ? 'b:' + n.id : 'i:' + i);

  function mergeOwn(b, t, m) {
    const bs = M.stable(b), ts = M.stable(t), ms = M.stable(m);
    if (ts === bs) return { v: m, c: false };
    if (ms === bs || ms === ts) return { v: t, c: false };
    let c = false;
    const out = {};
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
      const x = M.stable(b && b[k]), y = M.stable(t[k]), z = M.stable(m[k]);
      let v;
      if (y === x) v = m[k];
      else if (z === x || z === y) v = t[k];
      else if (k === 'params' && b && [b[k], t[k], m[k]].every(Array.isArray) && b[k].length === t[k].length && b[k].length === m[k].length && b.type === t.type && b.type === m.type) {
        v = t[k].map((_, i) => {
          const p = M.stable(b[k][i]), q = M.stable(t[k][i]), r = M.stable(m[k][i]);
          if (q === p) return m[k][i];
          if (r !== p && r !== q) c = true;
          return t[k][i];
        });
      } else { v = t[k]; if (k !== 'x' && k !== 'y') c = true; }
      if (v !== undefined) out[k] = v;
    }
    // 종류가 갈렸는데 값만 섞이면 없는 모양의 블록이 된다
    if (c && b && (t.type !== b.type || m.type !== b.type)) return { v: t, c: true };
    return { v: out, c };
  }

  // ── 바뀐 묶음만 보기 ── 코드 조각 글은 "[묶음,묶음,…]" 꼴의 정해진 모양(키 정렬)이라, 풀지 않고도 묶음별 글로 자를 수 있다.
  // 큰 오브젝트를 여럿이 고칠 때 안 바뀐 블록 수천 개를 매번 풀고 다시 적지 않게 한다. 모양이 다르면 null
  function pieces(v) {
    if (typeof v !== 'string' || v[0] !== '[' || v[v.length - 1] !== ']') return null;
    const out = [], n = v.length - 1;
    let i = 1;
    while (i < n) {
      if (v[i] !== '[') return null;
      const from = i;
      let depth = 0;
      for (; i < n; i++) {
        const c = v.charCodeAt(i);
        if (c === 34) { for (i++; i < n; i++) { const q = v.charCodeAt(i); if (q === 92) i++; else if (q === 34) break; } } else if (c === 91 || c === 123) depth++; else if (c === 93 || c === 125) { if (!--depth) { i++; break; } }
      }
      if (depth) return null;
      out.push(v.slice(from, i));
      if (i < n && v[i++] !== ',') return null;
    }
    return out;
  }
  const names = new Map(); // 묶음 글 → 첫 블록 id
  function nameOf(p) {
    let x = names.get(p);
    if (x === undefined) { if (names.size > 20000) names.clear(); const b = JSON.parse(p)[0]; x = isBlock(b) ? String(b.id) : null; names.set(p, x); }
    return x;
  }
  // 세 쪽이 똑같은 묶음은 빼고 합친 뒤 제자리에 다시 넣는다. 할 수 없는 모양이면 undefined
  function mergeCode(b, t, m, pick) {
    const P = [b, t, m].map(pieces);
    if (P.some(x => !x)) return undefined;
    const S = P.map(x => new Set(x)), N = P.map(x => x.map(nameOf));
    if (N.some(x => x.includes(null) || new Set(x).size !== x.length)) return undefined;
    const common = p => S[0].has(p) && S[1].has(p) && S[2].has(p), cut = P.map(x => x.filter(p => !common(p)));
    const r = mergeThreads(...cut.map(x => x.map(p => JSON.parse(p))), pick);
    if (!r) return null;
    const all = new Map(), keep = P[1].filter(common);
    for (const p of keep) all.set(nameOf(p), p);
    for (const th of r.value) { const k = isBlock(th[0]) ? String(th[0].id) : null; if (k === null || all.has(k)) return undefined; all.set(k, M.stable(th)); }
    const order = M.mergeOrder(N[0], N[1], N[2]).value, seen = new Set(order);
    return { value: '[' + [...order.filter(k => all.has(k)), ...[...all.keys()].filter(k => !seen.has(k))].map(k => all.get(k)).join(',') + ']', conflicts: r.conflicts };
  }

  // ── 우연히 같은 번호 ── 엔트리의 블록 번호는 4글자(36⁴ = 168만 가지)라, 양쪽이 따로 새로 놓은 블록의 번호가 같을 수 있다. 같은 오브젝트에
  // 새 블록을 300개씩 놓고 합치면 5%쯤 생긴다. 그대로 합치면 한 블록으로 보고 한쪽을 버리므로, 들어오는 쪽(m)에 새 번호를 붙여 둘 다 남긴다.
  // 같은 블록이 이미 양쪽에 있는 것(따로 가져간 작업 등)을 두 벌로 만들면 안 되므로, 종류가 다르거나 이웃이 서로 남남일 때만 그렇게 본다
  function look(threads) { // 블록 → 종류, 맞닿은 블록들(감싼 것, 앞뒤, 안에 든 것)
    const type = new Map(), near = new Map();
    const one = (b, up) => {
      if (!isBlock(b)) return up;
      const id = String(b.id);
      type.set(id, b.type);
      if (!near.has(id)) near.set(id, new Set());
      if (up !== null) { near.get(id).add(up); near.get(up).add(id); }
      for (const p of Array.isArray(b.params) ? b.params : []) one(p, id);
      for (const s of Array.isArray(b.statements) ? b.statements : []) if (Array.isArray(s)) seq(s, id);
      return id;
    };
    const seq = (l, up) => { for (const b of l) up = one(b, up); };
    for (const t of threads) if (Array.isArray(t)) seq(t, null);
    return { type, near };
  }
  const tail = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(4, '0').slice(-4); };
  function apart(T, MM, b, t, m) {
    const both = [...t.own.keys()].filter(id => m.own.has(id) && !b.own.has(id));
    if (!both.length) return MM;
    const y = look(T), z = look(MM), re = new Map();
    for (const id of both) {
      const p = y.near.get(id), q = z.near.get(id), alone = (s, o) => [...s].some(x => !b.own.has(x) && !o.own.has(x));
      if (y.type.get(id) === z.type.get(id) && ([...p].some(x => q.has(x)) || !alone(p, m) || !alone(q, t))) continue;
      // 누가 합쳐도 같은 번호가 되게 내용으로 정한다
      let to = id, n = 0;
      do to = id + tail(id + '|' + n++ + '|' + M.stable(m.own.get(id)) + '|' + [...q].sort()); while ([b, t, m].some(s => s.own.has(to)));
      re.set(id, to);
    }
    if (!re.size) return MM;
    const fix = x => (Array.isArray(x) ? x.map(fix) : isBlock(x) ? { ...x, id: re.get(String(x.id)) ?? x.id, ...(Array.isArray(x.params) ? { params: x.params.map(fix) } : {}), ...(Array.isArray(x.statements) ? { statements: x.statements.map(fix) } : {}) } : x);
    return MM.map(fix);
  }

  // force(묶음 이름) → 't' | 'm' | undefined. 이름은 묶음 첫 블록의 id
  function mergeThreads(B, T, MM, force = () => undefined) {
    const b = split(B), t = split(T);
    let m = split(MM);
    if (b.dup || t.dup || m.dup) return null; // 원래 id가 겹친 작품: 블록을 하나로 정할 수 없다
    const other = apart(T, MM, b, t, m);
    if (other !== MM) m = split(other);
    const own = new Map(), clash = new Set();
    for (const id of new Set([...t.own.keys(), ...m.own.keys()])) {
      const x = b.own.get(id), y = t.own.get(id), z = m.own.get(id);
      if (!y || !z) { own.set(id, y || z); continue; }
      const r = mergeOwn(x, y, z);
      own.set(id, r.v);
      if (r.c) clash.add(id);
    }
    const name = th => (th.length && 'id' in th[0] ? th[0].id : null);
    const forced = new Map(), conflicts = new Set();
    const same = (p, q) => M.stable(p) === M.stable(q);
    let bad;
    const slot = (x, y, z) => { // 값 칸에 든 블록 하나
      if (same(y, x)) return z;
      if (same(z, x) || same(z, y)) return y;
      if (y && z && x && y.id === z.id && x.id === y.id) return node(x, y, z).value;
      bad = true; return y;
    };
    const node = (x, y, z) => {
      if (!('id' in y) || !('id' in z)) return { value: y, conflict: true };
      const out = { id: y.id, p: {}, s: [] };
      for (const i of new Set([...Object.keys(y.p), ...Object.keys(z.p)])) { const v = slot(x.p[i], y.p[i], z.p[i]); if (v) out.p[i] = v; }
      for (let i = 0; i < Math.max(y.s.length, z.s.length); i++) out.s.push(seq(x.s[i] || [], y.s[i] || [], z.s[i] || []));
      return { value: out, conflict: false };
    };
    function seq(x, y, z) {
      if (same(y, x)) return z;
      if (same(z, x) || same(z, y)) return y;
      const r = M.mergeKeyed(x, y, z, keyOf, node);
      if (r.conflict) bad = true;
      return r.value;
    }
    const byName = s => { const o = new Map(); s.shape.forEach((th, i) => o.set(name(th) ?? 'i:' + i, th)); return o; };
    const bn = byName(b), tn = byName(t), mn = byName(m);
    const inB = new Map(); // 블록 → 기준 작품에서의 묶음
    for (const [k, th] of bn) for (const id of ids(th)) inB.set(id, k);

    for (let round = 0; round < 60; round++) {
      const out = new Map();
      for (const k of new Set([...bn.keys(), ...tn.keys(), ...mn.keys()])) {
        const x = bn.get(k), y = tn.get(k), z = mn.get(k);
        let v;
        const f = forced.get(k);
        if (f) v = f === 'm' ? z : y;
        else if (same(y, x)) v = z;
        else if (same(z, x) || same(z, y)) v = y;
        else if (x && y && z) {
          bad = false;
          v = seq(x, y, z);
          if (bad) { conflicts.add(k); forced.set(k, force(k) || 't'); v = forced.get(k) === 'm' ? z : y; }
        } else { conflicts.add(k); forced.set(k, force(k) || 't'); v = forced.get(k) === 'm' ? z : y; }
        if (v && v.length) out.set(k, v);
      }
      // 한쪽이 지운 블록을 다른 쪽이 고쳤으면 조용히 버리지 않고 묻는다
      const left = new Set();
      for (const th of out.values()) for (const id of ids(th)) left.add(id);
      let again = false;
      for (const [id, k] of inB) {
        if (left.has(id) || forced.has(k)) continue;
        const x = M.stable(b.own.get(id)), y = t.own.get(id), z = m.own.get(id);
        const edited = (y && !z && M.stable(y) !== x) || (z && !y && M.stable(z) !== x);
        if (edited) { conflicts.add(k); forced.set(k, force(k) || 't'); again = true; }
      }
      for (const id of clash) {
        const k = inB.get(id) ?? [...tn].find(([, th]) => ids(th).has(id))?.[0];
        if (k != null && !forced.has(k)) { conflicts.add(k); forced.set(k, force(k) || 't'); again = true; }
      }
      if (again) continue;
      const order = M.mergeOrder([...bn.keys()], [...tn.keys()], [...mn.keys()]).value;
      const keys = [...order.filter(k => out.has(k)), ...[...out.keys()].filter(k => !order.includes(k))];
      const seen = new Set();
      for (const k of keys) { const s = ids(out.get(k)); if (s.dup) return null; for (const id of s) { if (seen.has(id)) return null; seen.add(id); } }
      // 고른 쪽 묶음은 내용도 그쪽 것
      for (const [k, f] of forced) for (const src of [f === 'm' ? m : t]) for (const id of ids((f === 'm' ? mn : tn).get(k) || [])) own.set(id, src.own.get(id));
      return { value: join(keys.map(k => out.get(k)), own), conflicts: [...conflicts] };
    }
    return null;
  }

  const HUGE = 12e6; // 셋을 합쳐 이보다 긴 조각은 풀어서 맞춰 보지 않고 한쪽을 고른다(서버 기억)
  // 조각 하나 합치기. pick(묶음 이름 또는 '*') → 't'(받는 쪽) | 'm'(들어오는 쪽) | undefined
  // conflicts: 사람이 골라야 하는 자리 이름. 고르지 않은 자리는 받는 쪽(t)을 남긴다
  function mergeUnit(key, b, t, m, pick = () => undefined) {
    b = nn(b); t = nn(t); m = nn(m);
    if (t === b || t === m) return { value: t === b ? m : t, conflicts: [] };
    if (m === b) return { value: t, conflicts: [] };
    const isCode = key.startsWith('code:'), isFunc = key.startsWith('func:');
    const whole = () => ({ value: pick('*') === 'm' ? m : t, conflicts: ['*'] });
    if (b === null || t === null || m === null || b.length + t.length + m.length > HUGE) return whole();
    try {
      if (isCode && !pick('*')) { const r = mergeCode(b, t, m, pick); if (r === null) return whole(); if (r) return r; }
      const B = JSON.parse(b), T = JSON.parse(t), X = JSON.parse(m);
      if (isCode || isFunc) {
        const c = v => (isFunc ? v.content : v);
        if (![B, T, X].every(v => Array.isArray(c(v)))) return whole();
        const r = pick('*') ? null : mergeThreads(c(B), c(T), c(X), pick);
        if (!r) return whole();
        if (isCode) return { value: M.stable(r.value), conflicts: r.conflicts };
        const strip = v => ({ ...v, content: null });
        const f = M.mergeFields(strip(B), strip(T), strip(X));
        if (f.conflict) return whole();
        return { value: JSON.stringify({ ...f.value, content: r.value }), conflicts: r.conflicts };
      }
      if (key.endsWith('Order')) return { value: M.stable(M.mergeOrder(B, T, X).value), conflicts: [] };
      // 종류(그림·글상자)가 다른 오브젝트를 섞으면 어느 쪽도 아닌, 엔트리가 못 여는 것이 된다
      if (key.startsWith('obj:') && [T, X].some(v => v.objectType !== B.objectType)) return whole();
      const go = (y, z) => (key.startsWith('obj:') ? M.mergeObject(B, y, z) : M.mergeFields(B, y, z));
      let r = go(T, X);
      const conflicts = r.conflict ? ['*'] : [];
      if (r.conflict && pick('*') === 'm') r = go(X, T);
      return { value: M.stable(r.value), conflicts };
    } catch { return whole(); }
  }

  // 작품 전체(Map 조각→글) 합치기. picks: { '조각#자리': 't'|'m' }
  function mergeAll(base, ours, theirs, picks = {}) {
    const out = new Map(), conflicts = [];
    for (const k of new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])) {
      const r = mergeUnit(k, base.get(k), ours.get(k), theirs.get(k), id => picks[k + '#' + id]);
      for (const id of r.conflicts) conflicts.push({ k, id, picked: picks[k + '#' + id] || null });
      if (r.value != null) out.set(k, r.value);
    }
    const added = [...out.keys()].filter(k => !base.has(k));
    M.normalize(out, added);
    for (const [k, v] of out) if (v == null) out.delete(k);
    return { units: out, conflicts };
  }

  const threadsOf = (k, v) => { if (v == null) return []; try { const j = JSON.parse(v); const t = k.startsWith('func:') ? j.content : j; return Array.isArray(t) ? t : []; } catch { return []; } };
  const isTree = k => k.startsWith('code:') || k.startsWith('func:');

  // 블록 id → 그 블록 자신의 내용(붙은 블록·자리 좌표는 뺌)
  function ownIndex(k, v) {
    const out = new Map(), s = split(threadsOf(k, v)), put = (id, o) => { const { x, y, ...rest } = o, t = M.stable(rest); out.set(id, out.has(id) ? out.get(id) + '\n' + t : t); };
    if (!s.dup) { for (const [id, o] of s.own) put(id, o); return out; }
    // 같은 번호의 블록이 또 있으면(누가 사본을 끼워 넣음) 사본까지 모두 이어 붙여 견준다
    const walk = x => { if (Array.isArray(x)) { x.forEach(walk); return; } if (!isBlock(x)) return; const { params, statements, ...rest } = x; put(String(x.id), { ...rest, params: Array.isArray(params) ? params.map(p => (isBlock(p) ? { $: 1 } : p)) : params, ns: Array.isArray(statements) ? statements.length : -1 }); walk(params); walk(statements); };
    walk(threadsOf(k, v));
    return out;
  }
  // 고친 블록 id 목록(새로 생긴 것 포함)
  function touchedBlocks(k, before, after) {
    return delta(k, before, after).hit;
  }
  // hit: 고친·새 블록, gone: 없어진 블록. 글이 그대로인 묶음은 풀어 보지 않는다
  function delta(k, before, after) {
    let x = before, y = after;
    const p = k.startsWith('code:') && pieces(before), q = p && pieces(after);
    if (q) { const s = new Set(p), r = new Set(q); x = '[' + p.filter(z => !r.has(z)).join(',') + ']'; y = '[' + q.filter(z => !s.has(z)).join(',') + ']'; }
    const a = ownIndex(k, x), b = ownIndex(k, y), hit = [], gone = [];
    for (const [id, s] of b) if (a.get(id) !== s) hit.push(id);
    for (const id of a.keys()) if (!b.has(id)) gone.push(id);
    return { hit, gone };
  }
  // 잠근 블록(안에 든 블록 포함)을 글로. 자리 좌표는 빼므로 묶음째 옮기는 것은 된다. 같은 번호의 블록이 여럿이면 모두 잇는다(사본으로 속이지 못하게)
  function subtree(k, v, id) {
    const hit = [];
    const walk = x => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (isBlock(x) && String(x.id) === id) { const { x: _x, y: _y, ...rest } = x; hit.push(M.stable(rest)); return; }
      walk(x.params); walk(x.statements);
    };
    walk(threadsOf(k, v));
    return hit.length ? hit.join('\n') : null;
  }

  // 고친 글 m에서 블록 id가 든 묶음만 고치기 전(b)으로 되돌린 글. 그 묶음의 블록이 다른 묶음으로 옮겨 갔으면 나눌 수 없어 null
  function undoThread(k, b, m, id) {
    const p = k.startsWith('code:') && pieces(b), q = p && pieces(m);
    if (!q) return null;
    const has = t => { const s = split([JSON.parse(t)]); return s.own; }, was = p.find(t => t.includes(JSON.stringify(id)) && has(t).has(id));
    if (!was) return null;
    const name = nameOf(was), own = has(was), at = q.findIndex(t => nameOf(t) === name), rest = q.filter(t => nameOf(t) !== name);
    for (const t of rest) if (!p.includes(t)) for (const x of has(t).keys()) if (own.has(x)) return null;
    rest.splice(at < 0 ? Math.min(p.indexOf(was), rest.length) : Math.min(at, rest.length), 0, was);
    return '[' + rest.join(',') + ']';
  }

  // 화면에 보일 줄 목록: 세로로 쌓이는 블록 하나가 한 줄, 값 칸에 든 블록은 그 줄에 들어간다
  // 번호(id)가 없는 블록도 검토하는 사람 눈에 띄어야 하므로 종류만 있으면 블록으로 친다
  const looks = v => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.type === 'string';
  function lines(k, v) {
    const out = [];
    const inline = (b, f) => { for (const p of b.params || []) if (looks(p)) { f(p); inline(p, f); } };
    const stack = (list, depth, th) => {
      for (const b of list) {
        if (!b || typeof b !== 'object') continue;
        const inner = []; inline(b, x => inner.push(String(x.id ?? '')));
        const { statements, x, y, ...rest } = b;
        out.push({ id: String(b.id ?? ''), depth, th, b, inner, sig: M.stable(strip(rest)) });
        for (const s of statements || []) if (Array.isArray(s)) stack(s, depth + 1, th);
      }
    };
    const strip = x => (Array.isArray(x) ? x.map(strip) : looks(x) ? (({ id, x: _a, y: _b, statements, ...r }) => ({ ...r, params: strip(r.params) }))(x) : x);
    threadsOf(k, v).forEach(th => { if (Array.isArray(th) && th.length) stack(th, 0, isBlock(th[0]) ? String(th[0].id) : ''); });
    return out;
  }
  // [{ op: ' '|'+'|'-'|'~', line, old? }] — '~'는 같은 블록의 값이 바뀐 것
  function diffLines(k, a, b) {
    const A = lines(k, a), B = lines(k, b), n = A.length, m = B.length;
    const eq = (x, y) => x.id === y.id && x.depth === y.depth;
    let p = 0, s = 0;
    while (p < n && p < m && eq(A[p], B[p])) p++;
    while (s < n - p && s < m - p && eq(A[n - 1 - s], B[m - 1 - s])) s++;
    const X = A.slice(p, n - s), Y = B.slice(p, m - s), mid = [];
    if (X.length * Y.length <= 4e6) {
      const w = Y.length + 1, L = new Uint32Array((X.length + 1) * w);
      for (let i = X.length - 1; i >= 0; i--) for (let j = Y.length - 1; j >= 0; j--) L[i * w + j] = eq(X[i], Y[j]) ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < X.length || j < Y.length) {
        if (i < X.length && j < Y.length && eq(X[i], Y[j])) mid.push([X[i++], Y[j++]]);
        else if (j >= Y.length || (i < X.length && L[(i + 1) * w + j] >= L[i * w + j + 1])) mid.push([X[i++], null]);
        else mid.push([null, Y[j++]]);
      }
    } else { for (const x of X) mid.push([x, null]); for (const y of Y) mid.push([null, y]); }
    const pairs = [];
    for (let i = 0; i < p; i++) pairs.push([A[i], B[i]]);
    pairs.push(...mid);
    for (let i = s; i > 0; i--) pairs.push([A[n - i], B[m - i]]);
    return pairs.map(([x, y]) => (!x ? { op: '+', line: y } : !y ? { op: '-', line: x } : x.sig !== y.sig ? { op: '~', line: y, old: x } : { op: ' ', line: y }));
  }

  return { mergeUnit, mergeAll, mergeThreads, mergeCode, pieces, delta, undoThread, touchedBlocks, ownIndex, subtree, lines, diffLines, threadsOf, isTree, split, isBlock, looks };
});
