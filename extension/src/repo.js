// 팀 저장소: 조각(blob)·커밋·브랜치 작업본·기록. 팀원 모두의 브라우저에 같은 것이 하나씩 있다(git의 복제본과 같음).
//  커밋은 앞 커밋과 달라진 조각만 적는다: ch = { 조각: [내용 이름표, blame 이름표|0] | null }
//  작업본(wip)은 마지막 커밋 뒤에 달라진 것: { head, vv, t, ch }
//  vv는 "어느 중계의 몇 번째 변경까지 들었는지"라서, 따로 작업하다 만났을 때 어느 쪽이 새것인지·둘 다 고쳤는지 가린다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('../lib/merge.js') : root.ErcMerge, isNode ? require('./util.js') : root.EtUtil);
  if (isNode) module.exports = api; else root.EtRepo = api;
})(typeof self !== 'undefined' ? self : this, function (M, U) {
  'use strict';

  class MemStore {
    constructor() { this.b = new Map(); this.c = new Map(); this.kv = new Map(); }
    async open() { return { blobs: [...this.b.keys()], commits: [...this.c.values()].map(s => JSON.parse(s)), kv: new Map([...this.kv].map(([k, v]) => [k, JSON.parse(v)])) }; }
    async getBlobs(hs) { const o = new Map(); for (const h of hs) if (this.b.has(h)) o.set(h, this.b.get(h)); return o; }
    async save({ b, c, kv }) { if (this.full) throw new Error('자리 없음(시험)'); for (const [h, v] of b) this.b.set(h, v); for (const [id, x] of c) if (x == null) this.c.delete(id); else this.c.set(id, JSON.stringify(x)); for (const [k, v] of kv) if (v == null) this.kv.delete(k); else this.kv.set(k, JSON.stringify(v)); }
    async delBlobs(hs) { for (const h of hs) this.b.delete(h); }
    close() {}
  }

  const ZIP = 1024;
  const batch = () => ({ b: new Map(), c: new Map(), kv: new Map() }), size = q => q.b.size + q.c.size + q.kv.size;
  const join = (a, b) => ({ b: new Map([...a.b, ...b.b]), c: new Map([...a.c, ...b.c]), kv: new Map([...a.kv, ...b.kv]) });
  class IdbStore {
    constructor(name) { this.name = name; }
    req(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
    done(tx) { return new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error || new Error('저장 실패')); }); }
    async open() {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => { for (const s of ['b', 'c', 'kv']) r.result.createObjectStore(s); };
      this.db = await this.req(r);
      this.db.onversionchange = () => this.close(); // 다른 창이 이 팀을 잊으려 할 때 막지 않는다
      const tx = this.db.transaction(['b', 'c', 'kv']);
      const [blobs, commits, ks, vs] = await Promise.all([this.req(tx.objectStore('b').getAllKeys()), this.req(tx.objectStore('c').getAll()), this.req(tx.objectStore('kv').getAllKeys()), this.req(tx.objectStore('kv').getAll())]);
      return { blobs, commits, kv: new Map(ks.map((k, i) => [k, vs[i]])) };
    }
    async getBlobs(hs) {
      const out = new Map();
      if (!hs.length) return out;
      const st = this.db.transaction('b').objectStore('b');
      const raw = await Promise.all(hs.map(h => this.req(st.get(h))));
      await Promise.all(raw.map(async (v, i) => { if (v !== undefined) out.set(hs[i], typeof v === 'string' ? v : await U.gunzip(v)); }));
      return out;
    }
    // 조각·커밋·작업본·기록을 한 거래로 쓴다: 모두 저장되거나 하나도 안 된다. 그래서 없는 조각을 가리키는 작업본이 남지 않는다
    // raw: 창이 닫히는 중이라 압축을 기다릴 수 없을 때. 부르는 즉시 거래를 시작한다
    save(q, raw = false) {
      const put = rows => {
        const tx = this.db.transaction(['b', 'c', 'kv'], 'readwrite'), b = tx.objectStore('b'), c = tx.objectStore('c'), kv = tx.objectStore('kv');
        for (const [h, v] of rows) b.put(v, h);
        for (const [id, x] of q.c) if (x == null) c.delete(id); else c.put(x, id);
        for (const [k, v] of q.kv) if (v == null) kv.delete(k); else kv.put(v, k);
        if (raw && tx.commit) tx.commit();
        return this.done(tx);
      };
      if (raw) return put(q.b);
      return Promise.all([...q.b].map(async ([h, v]) => [h, v.length > ZIP ? await U.gzip(v) : v])).then(put);
    }
    put(k, v) { return this.save({ b: new Map(), c: new Map(), kv: new Map([[k, v]]) }, true); }
    async kvAll() { const st = this.db.transaction('kv').objectStore('kv'), [ks, vs] = await Promise.all([this.req(st.getAllKeys()), this.req(st.getAll())]); return new Map(ks.map((k, i) => [k, vs[i]])); }
    close() { try { this.db.close(); } catch { /* 이미 닫힘 */ } }
    async delBlobs(hs) { const tx = this.db.transaction('b', 'readwrite'), st = tx.objectStore('b'); for (const h of hs) st.delete(h); return this.done(tx); }
  }

  // a에 든 변경이 b에 모두 들어 있는가
  const vvLe = (a, b) => Object.keys(a || {}).every(k => ((b || {})[k] || 0) >= a[k]);
  const baseT = r => { if (!r.k.startsWith('c/') || !r.d || typeof r.d !== 'object') return 0; if (!('prev' in r.d)) return r.t; return r.d.prev && Number.isSafeInteger(r.d.prev.t) ? r.d.prev.t : 0; };
  const vvMax = (a, b) => { const o = { ...a }; for (const k of Object.keys(b || {})) o[k] = Math.max(o[k] || 0, b[k]); return o; };
  const commitId = c => { const { id, ...b } = c; return U.sha('commit|' + M.stable(b)); };

  // 남에게서 받은 커밋·작업본의 모양. 어긋난 것을 저장하면 그 뒤로 기록을 훑을 때마다 멈춘다
  const HASH = /^[0-9a-f]{24}$/;
  const goodCh = ch => !!ch && typeof ch === 'object' && !Array.isArray(ch) && Object.entries(ch).every(([k, e]) => goodKey(k) && (e === null || (Array.isArray(e) && e.length === 2 && HASH.test(e[0]) && (e[1] === 0 || HASH.test(e[1])))));
  const goodCommit = c => HASH.test(c.id) && Array.isArray(c.p) && c.p.length <= 2 && c.p.every(x => HASH.test(x)) && Number.isSafeInteger(c.t) && ['br', 'a', 'n', 'm'].every(f => typeof c[f] === 'string' && c[f].length <= 400) && (c.cf === undefined || (Array.isArray(c.cf) && c.cf.every(x => typeof x === 'string'))) && goodCh(c.ch);
  const goodVv = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, n]) => /^[0-9a-z]{1,24}$/.test(k) && Number.isSafeInteger(n) && n >= 0 && n < 1e12);
  const goodWip = w => !!w && (w.head === null || HASH.test(w.head)) && goodVv(w.vv) && Number.isSafeInteger(w.t) && goodCh(w.ch);
  // 작품 조각 이름. 여기 없는 이름은 작품에 넣지 않는다
  const goodKey = k => typeof k === 'string' && k.length <= 300 && (/^(meta|(obj|var|func|msg|scene|table)Order)$/.test(k) || /^(obj|code|var|func|msg|scene|table):./.test(k));

  // 조각의 내용이 모두의 편집기가 열 수 있는 꼴인가. 하나라도 어긋나면 작품 전체가 안 열린다
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const goodBlock = b => b === null || typeof b !== 'object' || (Array.isArray(b) ? b.every(goodBlock) : (b.type === undefined || typeof b.type === 'string') && (b.params == null || (Array.isArray(b.params) && b.params.every(goodBlock))) && (b.statements == null || (Array.isArray(b.statements) && b.statements.every(s => s === null || (Array.isArray(s) && s.every(goodBlock))))));
  const goodThreads = t => Array.isArray(t) && t.every(th => Array.isArray(th) && th.every(b => isObj(b) && typeof b.type === 'string' && goodBlock(b)));
  function goodUnit(k, v) {
    if (v === null) return true;
    if (typeof v !== 'string') return false;
    let j;
    try { j = JSON.parse(v); } catch { return false; }
    if (k === 'meta') return isObj(j);
    if (!k.includes(':')) return Array.isArray(j) && j.every(x => typeof x === 'string');
    const name = k.slice(k.indexOf(':') + 1);
    if (k.startsWith('code:')) return goodThreads(j);
    if (!isObj(j)) return false;
    // 내용에 적힌 번호가 조각 이름과 달라야 할 까닭이 없다. 다르면 같은 번호가 둘이 되어 남의 것을 덮어쓴다(번호 없는 것의 이름은 #차례)
    const id = j.id ?? j._id;
    if (id == null ? name[0] !== '#' : String(id) !== name) return false;
    if (k.startsWith('func:')) { let c = j.content; if (typeof c === 'string') { try { c = JSON.parse(c); } catch { return false; } } return c == null || goodThreads(c); }
    return !k.startsWith('obj:') || (j.sprite == null || isObj(j.sprite)) && (j.entity == null || isObj(j.entity));
  }

  // 지금 열려 있는 브랜치 작업본
  class Live {
    constructor(br) {
      this.br = br; this.units = new Map(); this.bl = new Map(); this.head = null; this.vv = {}; this.t = 0;
      this.touched = new Set(); // 마지막 커밋과 다를 수 있는 조각
      this.hs = new Map(); this.blh = new Map(); // 조각·blame의 이름표(바뀌면 지움)
    }
    set(k, v) { if (v == null) { this.units.delete(k); this.bl.delete(k); this.blh.delete(k); } else this.units.set(k, v); this.hs.delete(k); this.touched.add(k); }
    setBlame(k, b) { if (b && Object.keys(b).length) this.bl.set(k, b); else this.bl.delete(k); this.blh.delete(k); this.touched.add(k); }
  }

  class Repo {
    constructor(store, { log = () => {}, limit = 48e6, saveMs = 1000 } = {}) {
      this.store = store; this.log = log; this.limit = limit; this.saveMs = saveMs;
      this.commits = new Map(); this.recs = new Map(); this.wips = new Map(); this.lives = new Map();
      this.has = new Set(); this.mem = new Map(); this.memSize = 0; this.trees = new Map();
      this.asideList = []; this.hosted = [];
      this.q = batch(); this.going = null; this.saving = null; this.saveT = new Map(); this.full = new Set();
    }
    async open() {
      const s = await this.store.open();
      for (const h of s.blobs) this.has.add(h);
      for (const c of s.commits) this.commits.set(c.id, c);
      for (const [k, v] of s.kv) { if (k.startsWith('r:')) this.recs.set(k.slice(2), v); else if (k.startsWith('w:')) this.wips.set(k.slice(2), v); else if (k === 'aside') this.asideList = v; else if (k === 'hosted') this.hosted = v; }
      return this;
    }
    // ── 저장 ── 쓸 것을 모아 두었다가 한 거래로 쓴다. 실패하면(자리 부족 등) 버리지 않고 되돌려 놓고 조금 뒤 다시 해 본다
    later(ms = 0) { if (!this.wt && !this.closed) this.wt = setTimeout(() => { this.wt = null; this.drain(); }, ms); }
    drain() {
      if (this.saving) return this.saving;
      if (!size(this.q) || this.closed) return Promise.resolve();
      const q = this.going = this.q;
      this.q = batch();
      this.saving = Promise.resolve().then(() => this.store.save(q)).then(() => true, e => { this.q = join(q, this.q); this.log('저장 실패', e); if (this.onStoreError) this.onStoreError(e); return false; })
        .then(ok => { this.going = null; this.saving = null; if (ok) return this.drain(); this.later(10000); });
      return this.saving;
    }
    // 창이 닫히는 중: 아직 안 끝난 것까지 모아 바로 쓴다
    saveNow() {
      this.settle();
      const q = this.going ? join(this.going, this.q) : this.q;
      if (!size(q) || this.closed) return;
      try { this.store.save(q, true).catch(e => this.log('닫으며 저장', e)); } catch (e) { this.log('닫으며 저장', e); }
    }
    close() { return this.flush().finally(() => { this.closed = true; clearTimeout(this.wt); this.store.close(); }); }

    // 새 팀의 첫 브랜치
    create(br, units, by) {
      const L = new Live(br);
      for (const [k, v] of Object.entries(units)) if (v != null) { L.set(k, v); L.setBlame(k, { '*': [by.mid, Math.floor(Date.now() / 1000)] }); }
      L.vv = { ['c' + U.rid(4)]: 1 }; L.t = Date.now();
      this.lives.set(br, L);
      return this.commit(br, { a: by.mid, n: by.name, m: '팀 작품 시작', t: Date.now() });
    }

    // ── 조각 ──
    remember(h, v) {
      if (this.mem.has(h)) { this.mem.delete(h); this.mem.set(h, v); return; }
      this.mem.set(h, v); this.memSize += v.length;
      if (this.memSize > this.limit) for (const [k, x] of this.mem) { if (this.memSize <= this.limit) break; if (k === h) continue; this.mem.delete(k); this.memSize -= x.length; }
    }
    putBlob(v) { const h = U.sha(v); this.addBlob(h, v); return h; }
    addBlob(h, v) {
      this.remember(h, v);
      if (this.has.has(h)) return;
      this.has.add(h);
      this.q.b.set(h, v); this.later();
    }
    unsaved(h) { return this.q.b.get(h) ?? (this.going ? this.going.b.get(h) : undefined); }
    async localBlobs(hs) {
      const out = new Map(), miss = [];
      for (const h of new Set(hs)) { const v = this.mem.get(h) ?? this.unsaved(h); if (v !== undefined) out.set(h, v); else if (this.has.has(h)) miss.push(h); }
      for (const [h, v] of await this.store.getBlobs(miss)) { out.set(h, v); this.remember(h, v); }
      return out;
    }
    // 내게 없는 것은 fetcher(중계나 다른 팀원)에게 받아 온다
    async getBlobs(hs) {
      const all = [...new Set(hs)], out = await this.localBlobs(all);
      let far = all.filter(h => !out.has(h));
      while (far.length && this.fetcher) {
        const n = out.size;
        for (const [h, v] of Object.entries(await this.fetcher(far.slice(0, 400)) || {})) if (U.sha(v) === h) { this.addBlob(h, v); out.set(h, v); }
        if (out.size === n) break;
        far = far.filter(h => !out.has(h));
      }
      if (far.length) throw new Error(`기록 조각 ${far.length}개를 가진 사람이 지금 없어요. 다른 팀원이 들어온 뒤 다시 해 주세요.`);
      return out;
    }

    // ── 커밋 ──
    // own: 나만 갖는 커밋(my)은 내가 만들 때만 넣는다. 남이 보낸 것에 붙어 있으면 받지 않는다
    addCommits(list, own = false) {
      const fresh = (Array.isArray(list) ? list : []).filter(c => c && c.id && !this.commits.has(c.id) && (own || !c.my) && goodCommit(c) && commitId(c) === c.id);
      for (const c of fresh) { this.commits.set(c.id, c); this.q.c.set(c.id, c); }
      if (fresh.length) this.later();
      return fresh;
    }
    // 그 커밋 때의 작품: Map 조각 → [내용 이름표, blame 이름표|0]
    tree(id) {
      if (!id) return new Map();
      if (this.trees.has(id)) return this.trees.get(id);
      const chain = [];
      let at = id, base = null;
      while (at) { if (this.trees.has(at)) { base = this.trees.get(at); break; } const c = this.commits.get(at); if (!c) throw new Error('앞 커밋 기록이 없어요'); chain.push(c); at = c.p[0] || null; }
      const t = new Map(base || []);
      for (const c of chain.reverse()) for (const [k, v] of Object.entries(c.ch)) { if (v) t.set(k, v); else t.delete(k); }
      this.trees.set(id, t);
      if (this.trees.size > 12) this.trees.delete(this.trees.keys().next().value);
      return t;
    }
    treeOf(head, ch) { const t = new Map(this.tree(head)); for (const [k, v] of Object.entries(ch || {})) { if (v) t.set(k, v); else t.delete(k); } return t; }
    async unitsOf(tree, keys = null) {
      const ks = [...tree.keys()].filter(k => !keys || keys.has(k));
      const blobs = await this.getBlobs(ks.map(k => tree.get(k)[0]));
      return new Map(ks.map(k => [k, blobs.get(tree.get(k)[0])]));
    }
    async blameOf(tree, keys = null) {
      const ks = [...tree.keys()].filter(k => tree.get(k)[1] && (!keys || keys.has(k)));
      const blobs = await this.getBlobs(ks.map(k => tree.get(k)[1]));
      return new Map(ks.map(k => [k, JSON.parse(blobs.get(tree.get(k)[1]))]));
    }
    ancestors(id) { const s = new Set(), q = [id]; while (q.length) { const x = q.pop(); if (!x || s.has(x)) continue; s.add(x); const c = this.commits.get(x); if (c) q.push(...c.p); } return s; }
    isAncestor(a, b) { return !a || this.ancestors(b).has(a); }
    lca(a, b) {
      const A = this.ancestors(a), both = [...this.ancestors(b)].filter(x => A.has(x)), under = new Set();
      for (const x of both) { const c = this.commits.get(x); if (c) for (const p of c.p) under.add(p); }
      const t = x => this.commits.get(x)?.t || 0;
      return both.filter(x => !under.has(x)).sort((x, y) => t(y) - t(x) || (x < y ? -1 : 1))[0] || null;
    }
    history(head, n = 300) {
      const out = [], seen = new Set(), q = [head], t = x => this.commits.get(x)?.t || 0;
      while (q.length && out.length < n) {
        q.sort((x, y) => t(y) - t(x));
        const x = q.shift();
        if (!x || seen.has(x)) continue;
        seen.add(x);
        const c = this.commits.get(x);
        if (c) { out.push(c); q.push(...c.p); }
      }
      return out;
    }

    // ── 작업본 ──
    branches() { return [...this.recs].filter(([k, r]) => k.startsWith('b/') && r.d && !r.d.del).map(([k, r]) => ({ name: k.slice(2), ...r.d })).sort((a, b) => (b.name === 'main') - (a.name === 'main') || (a.name < b.name ? -1 : 1)); }
    headOf(br) { const L = this.lives.get(br); return L ? L.head : this.wips.get(br)?.head || null; }
    async live(br) {
      if (this.lives.has(br)) return this.lives.get(br);
      const w = this.wips.get(br);
      if (!w) return null;
      const t = this.treeOf(w.head, w.ch);
      const [units, bl] = await Promise.all([this.unitsOf(t), this.blameOf(t)]);
      if (this.lives.has(br)) return this.lives.get(br);
      const L = new Live(br);
      Object.assign(L, { units, bl, head: w.head, vv: { ...w.vv }, t: w.t, touched: new Set(Object.keys(w.ch)) });
      for (const [k, [h, b]] of t) { L.hs.set(k, h); if (b) L.blh.set(k, b); }
      this.lives.set(br, L);
      return L;
    }
    touchAll(L) { L.touched = new Set([...this.tree(L.head).keys(), ...L.units.keys()]); }
    entry(L, k) {
      const v = L.units.get(k);
      if (v == null) return null;
      let h = L.hs.get(k);
      if (!h || !this.has.has(h)) { h = this.putBlob(v); L.hs.set(k, h); }
      let b = 0;
      if (L.bl.has(k)) { b = L.blh.get(k); if (!b || !this.has.has(b)) { b = this.putBlob(M.stable(L.bl.get(k))); L.blh.set(k, b); } }
      return [h, b];
    }
    wip(br) {
      const L = this.lives.get(br);
      if (!L) return this.wips.get(br) || null;
      const base = this.tree(L.head), ch = {};
      for (const k of [...L.touched].sort()) {
        const e = this.entry(L, k), o = base.get(k) || null;
        if (M.stable(e) === M.stable(o)) L.touched.delete(k); else ch[k] = e;
      }
      return { head: L.head, vv: { ...L.vv }, t: L.t, ch };
    }
    saveWip(br) { const w = this.wip(br); if (!w) return; this.wips.set(br, w); this.q.kv.set('w:' + br, w); this.later(); }
    saveSoon(br) { if (this.saveT.has(br)) return; this.saveT.set(br, setTimeout(() => { this.saveT.delete(br); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } }, this.saveMs)); }
    settle() { for (const [br, t] of this.saveT) { clearTimeout(t); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } } this.saveT.clear(); }
    async flush() { this.settle(); for (let i = 0; i < 20 && (this.saving || size(this.q)); i++) { const n = this.q; await this.drain(); if (this.q !== n && !this.going && this.wt) break; } }
    // 작업본이 가리키는 조각 가운데 내게 없는 것
    lack(w) { try { return [...new Set([...this.treeOf(w.head, w.ch).values()].flat())].filter(h => h && !this.has.has(h)); } catch { return null; } }
    canOpen(br) { if (this.lives.has(br)) return true; const w = this.wips.get(br); return !!w && this.lack(w)?.length === 0; }
    // vv를 비워 두므로, 온전한 작업본을 가진 사람을 만나면 공통 조상에서부터 합쳐진다
    rescue(br) {
      const heads = [this.wips.get(br)?.head, ...[...this.commits.values()].filter(c => c.br === br && !c.my).sort((a, b) => b.t - a.t).map(c => c.id)].filter(Boolean), seen = new Set();
      for (const h of heads) for (const c of this.history(h, 400)) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        const w = { head: c.id, vv: {}, t: c.t, ch: {} };
        if (this.lack(w)?.length === 0) { this.setWip(br, w); return c; }
      }
      return null;
    }
    // 팀 작품과 합쳐지지 못한 내 작업본을 버리지 않고 내 컴퓨터에만 커밋으로 남긴다
    keepAside(br, why) {
      const w = this.wip(br);
      if (!w || (!Object.keys(w.ch).length && !w.head)) return null;
      let id = w.head;
      try { this.tree(id); } catch { return null; }
      if (Object.keys(w.ch).length) { const body = { ...this.autoBody(br, w), m: '팀에 합쳐지지 못한 내 작업', my: 1 }, c = { id: commitId(body), ...body }; this.addCommits([c], true); id = c.id; }
      return this.addAside({ id, br, t: Date.now(), why });
    }
    // 아직 팀에 못 보낸 편집: 지금 팀 작품(받은 데까지)에 얹은 커밋으로 남긴다. set: 조각 → 내 화면의 값
    keepUnits(br, set, why) {
      const L = this.lives.get(br);
      if (!L || !set.size) return null;
      let w = this.wip(br), base = w.head;
      if (Object.keys(w.ch).length) { const b = this.autoBody(br, w), c = { id: commitId(b), ...b }; this.addCommits([c]); base = c.id; }
      const was = this.tree(base), ch = {};
      for (const [k, v] of [...set].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const o = was.get(k) || null, h = v === null ? null : this.putBlob(v);
        if ((o && o[0]) !== h) ch[k] = h && [h, o ? o[1] : 0];
      }
      if (!Object.keys(ch).length || this.asideList.some(x => x.base === base && M.stable(this.commits.get(x.id)?.ch) === M.stable(ch))) return null;
      const body = { p: [base], br, a: 'auto', n: '', t: Date.now(), m: '보내지 못한 내 작업', auto: 1, my: 1, ch }, c = { id: commitId(body), ...body };
      this.addCommits([c], true);
      return this.addAside({ id: c.id, base, br, t: c.t, why });
    }
    addAside(a) { if (this.asideList.some(x => x.id === a.id)) return null; this.setAside([a, ...this.asideList].slice(0, 20)); return a.id; }
    // my가 붙은 커밋은 나만 갖는다: 남에게 알리지 않고, 목록에서 지우면 함께 지운다
    shared() { return [...this.commits.values()].filter(c => !c.my).map(c => c.id); }
    setAside(list) {
      for (const x of this.asideList) if (!list.some(y => y.id === x.id) && this.commits.get(x.id)?.my) { this.commits.delete(x.id); this.trees.delete(x.id); this.q.c.set(x.id, null); }
      this.asideList = list; this.q.kv.set('aside', list); this.later(); }
    aside() { return this.asideList; }
    // 내 브라우저가 중계였을 때 생긴 변경(hosted) 가운데 than에 없는 것이 있는가 = 나만 가진 작업이 있는가
    own(vv, than) { return this.hosted.some(s => (vv[s] || 0) > ((than || {})[s] || 0)); }
    addHosted(s) { this.hosted = [s, ...this.hosted].slice(0, 300); this.q.kv.set('hosted', this.hosted); this.later(); }
    setWip(br, w) { this.lives.delete(br); this.wips.set(br, w); this.q.kv.set('w:' + br, w); this.later(); }
    dirty(br) { const w = this.wip(br); return !!w && Object.keys(w.ch).length > 0; }
    autoBody(br, w) { return { p: [w.head].filter(Boolean), br, a: 'auto', n: '', t: w.t, m: '자동 저장', auto: 1, ch: w.ch }; }
    // 작업본을 커밋으로. auto면 작업본 내용만으로 정해지는 커밋이라, 같은 작업본을 든 두 사람이 따로 만들어도 같은 커밋이 된다
    commit(br, { a, n, m, t, auto = false, p2 = null, cf = null }) {
      const L = this.lives.get(br), w = this.wip(br);
      const body = auto ? this.autoBody(br, w) : { p: [w.head, p2].filter(Boolean), br, a, n, t, m, ch: w.ch };
      if (cf && cf.length) body.cf = cf;
      const c = { id: commitId(body), ...body };
      this.addCommits([c]);
      if (!this.commits.has(c.id)) throw new Error('커밋을 만들지 못했어요. 글이 너무 길 수 있어요.'); // 없는 커밋을 가리키면 브랜치를 못 열게 된다
      L.head = c.id; L.touched.clear();
      this.saveWip(br);
      return c;
    }

    // ── 기록(팀원·초대·권한·잠금·PR…) ──
    // 권한 기록은 팀장의 결정이 먼저다: 어느 팀장 기록을 알고 쓴 것인가(baseT)를 먼저 견주고, 같으면 나중 것이 남는다
    newer(a, b) { if (!Number.isSafeInteger(a.t)) return false; if (!b) return true; const x = baseT(a), y = baseT(b); return x !== y ? x > y : a.t > b.t || (a.t === b.t && M.stable(a) > M.stable(b)); }
    setRec(r) { this.recs.set(r.k, r); this.q.kv.set('r:' + r.k, r); this.later(); }
    dropRec(k) { if (this.recs.delete(k)) { this.q.kv.set('r:' + k, null); this.later(); } }
    putRec(r) { if (!this.newer(r, this.recs.get(r.k))) return false; this.recs.set(r.k, r); this.q.kv.set('r:' + r.k, r); this.later(); return true; }
    // k에 새로 적을 시각. 조금 앞선 기록보다는 뒤로 하되, 반나절 넘게 앞선 것은 따라가지 않는다(따라가면 내 기록을 아무도 안 받는다)
    clock(k) { const now = Date.now(), had = this.recs.get(k); let t = now; for (const r of this.recs.values()) if (r.t >= t && r.t <= now + 432e5) t = r.t + 1; return had && had.t >= t ? had.t + 1 : t; }

    // skip: 지금은 묻지 않을 조각(아무도 안 가진 것)
    missing(limit = 400, skip = () => false) {
      let gap = false;
      const out = new Set(), add = h => { if (!h || this.has.has(h)) return; gap = true; if (!skip(h)) out.add(h); };
      const scan = ch => { for (const e of Object.values(ch)) if (e) { add(e[0]); add(e[1]); } };
      for (const w of this.wips.values()) { scan(w.ch); if (out.size >= limit) return [...out].slice(0, limit); }
      for (const c of [...this.commits.values()].sort((a, b) => b.t - a.t)) {
        if (this.full.has(c.id)) continue;
        gap = false; scan(c.ch);
        if (!gap) this.full.add(c.id);
        if (out.size >= limit) break;
      }
      return [...out].slice(0, limit);
    }
    // 편집 도중에만 쓰이고 어느 커밋·작업본에도 안 남은 조각을 지운다(열었을 때 한 번)
    async gc() {
      const keep = new Set(), scan = ch => { for (const e of Object.values(ch)) if (e) { keep.add(e[0]); if (e[1]) keep.add(e[1]); } };
      for (const c of this.commits.values()) scan(c.ch);
      for (const w of this.wips.values()) scan(w.ch);
      const drop = [...this.has].filter(h => !keep.has(h));
      if (drop.length < 200) return 0;
      for (const h of drop) { this.has.delete(h); const v = this.mem.get(h); if (v !== undefined) { this.mem.delete(h); this.memSize -= v.length; } }
      await this.store.delBlobs(drop);
      return drop.length;
    }
  }

  return { Repo, Live, MemStore, IdbStore, vvLe, vvMax, commitId, goodKey, goodUnit, goodWip, goodVv };
});
