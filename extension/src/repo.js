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
    async putBlobs(map) { for (const [h, v] of map) this.b.set(h, v); }
    async delBlobs(hs) { for (const h of hs) this.b.delete(h); }
    async putCommits(list) { for (const c of list) this.c.set(c.id, JSON.stringify(c)); }
    async put(k, v) { if (v == null) this.kv.delete(k); else this.kv.set(k, JSON.stringify(v)); }
  }

  const ZIP = 1024;
  class IdbStore {
    constructor(name) { this.name = name; }
    req(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
    done(tx) { return new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error || new Error('저장 실패')); }); }
    async open() {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => { for (const s of ['b', 'c', 'kv']) r.result.createObjectStore(s); };
      this.db = await this.req(r);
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
    async putBlobs(map) {
      const rows = await Promise.all([...map].map(async ([h, v]) => [h, v.length > ZIP ? await U.gzip(v) : v]));
      const tx = this.db.transaction('b', 'readwrite'), st = tx.objectStore('b');
      for (const [h, v] of rows) st.put(v, h);
      return this.done(tx);
    }
    async delBlobs(hs) { const tx = this.db.transaction('b', 'readwrite'), st = tx.objectStore('b'); for (const h of hs) st.delete(h); return this.done(tx); }
    async putCommits(list) { const tx = this.db.transaction('c', 'readwrite'), st = tx.objectStore('c'); for (const c of list) st.put(c, c.id); return this.done(tx); }
    async put(k, v) { const tx = this.db.transaction('kv', 'readwrite'), st = tx.objectStore('kv'); if (v == null) st.delete(k); else st.put(v, k); return this.done(tx); }
  }

  // a에 든 변경이 b에 모두 들어 있는가
  const vvLe = (a, b) => Object.keys(a || {}).every(k => ((b || {})[k] || 0) >= a[k]);
  const vvMax = (a, b) => { const o = { ...a }; for (const k of Object.keys(b || {})) o[k] = Math.max(o[k] || 0, b[k]); return o; };
  const commitId = c => { const { id, ...b } = c; return U.sha('commit|' + M.stable(b)); };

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
    constructor(store, { log = () => {}, limit = 48e6, saveMs = 2000 } = {}) {
      this.store = store; this.log = log; this.limit = limit; this.saveMs = saveMs;
      this.commits = new Map(); this.recs = new Map(); this.wips = new Map(); this.lives = new Map();
      this.has = new Set(); this.mem = new Map(); this.memSize = 0; this.trees = new Map();
      this.pending = new Map(); this.going = new Set(); this.writing = Promise.resolve(); this.saveT = new Map(); this.full = new Set();
    }
    async open() {
      const s = await this.store.open();
      for (const h of s.blobs) this.has.add(h);
      for (const c of s.commits) this.commits.set(c.id, c);
      for (const [k, v] of s.kv) { if (k.startsWith('r:')) this.recs.set(k.slice(2), v); else if (k.startsWith('w:')) this.wips.set(k.slice(2), v); }
      return this;
    }
    write(fn) { this.writing = this.writing.then(fn).catch(e => { this.log('저장 실패', e); if (this.onStoreError) this.onStoreError(e); }); return this.writing; }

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
      this.pending.set(h, v);
      if (this.pending.size === 1) setTimeout(() => this.flushBlobs(), 0);
    }
    // 조각은 그것을 가리키는 커밋·작업본보다 반드시 먼저 저장한다 — 사이에 창이 닫히면 열 수 없는 작업본이 남는다
    flushBlobs() {
      if (!this.pending.size) return;
      const p = this.pending;
      this.pending = new Map(); this.going.add(p);
      this.write(() => this.store.putBlobs(p)).then(() => this.going.delete(p));
    }
    unsaved(h) { const v = this.pending.get(h); if (v !== undefined) return v; for (const p of this.going) if (p.has(h)) return p.get(h); return undefined; }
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
    addCommits(list) {
      const fresh = (list || []).filter(c => c && c.id && !this.commits.has(c.id) && commitId(c) === c.id);
      for (const c of fresh) this.commits.set(c.id, c);
      if (fresh.length) { this.flushBlobs(); this.write(() => this.store.putCommits(fresh)); }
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
    saveWip(br) { const w = this.wip(br); if (!w) return; this.wips.set(br, w); this.flushBlobs(); this.write(() => this.store.put('w:' + br, w)); }
    saveSoon(br) { if (this.saveT.has(br)) return; this.saveT.set(br, setTimeout(() => { this.saveT.delete(br); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } }, this.saveMs)); }
    flush() { for (const [br, t] of this.saveT) { clearTimeout(t); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } } this.saveT.clear(); this.flushBlobs(); return this.writing; }
    // 작업본이 가리키는 조각 가운데 내게 없는 것
    lack(w) { try { return [...new Set([...this.treeOf(w.head, w.ch).values()].flat())].filter(h => h && !this.has.has(h)); } catch { return null; } }
    canOpen(br) { if (this.lives.has(br)) return true; const w = this.wips.get(br); return !!w && this.lack(w)?.length === 0; }
    setWip(br, w) { this.lives.delete(br); this.wips.set(br, w); this.flushBlobs(); this.write(() => this.store.put('w:' + br, w)); }
    dirty(br) { const w = this.wip(br); return !!w && Object.keys(w.ch).length > 0; }
    autoBody(br, w) { return { p: [w.head].filter(Boolean), br, a: 'auto', n: '', t: w.t, m: '자동 저장', auto: 1, ch: w.ch }; }
    // 작업본을 커밋으로. auto면 작업본 내용만으로 정해지는 커밋이라, 같은 작업본을 든 두 사람이 따로 만들어도 같은 커밋이 된다
    commit(br, { a, n, m, t, auto = false, p2 = null, cf = null }) {
      const L = this.lives.get(br), w = this.wip(br);
      const body = auto ? this.autoBody(br, w) : { p: [w.head, p2].filter(Boolean), br, a, n, t, m, ch: w.ch };
      if (cf && cf.length) body.cf = cf;
      const c = { id: commitId(body), ...body };
      this.addCommits([c]);
      L.head = c.id; L.touched.clear();
      this.saveWip(br);
      return c;
    }

    // ── 기록(팀원·초대·권한·잠금·PR…) ──
    newer(a, b) { return !b || a.t > b.t || (a.t === b.t && M.stable(a) > M.stable(b)); }
    putRec(r) { if (!this.newer(r, this.recs.get(r.k))) return false; this.recs.set(r.k, r); this.write(() => this.store.put('r:' + r.k, r)); return true; }
    clock() { let t = Date.now(); for (const r of this.recs.values()) if (r.t >= t) t = r.t + 1; return t; }

    missing(limit = 400) {
      const out = new Set(), add = h => { if (h && !this.has.has(h)) out.add(h); };
      const scan = ch => { for (const e of Object.values(ch)) if (e) { add(e[0]); add(e[1]); } };
      for (const w of this.wips.values()) { scan(w.ch); if (out.size >= limit) return [...out].slice(0, limit); }
      for (const c of [...this.commits.values()].sort((a, b) => b.t - a.t)) {
        if (this.full.has(c.id)) continue;
        const n = out.size; scan(c.ch);
        if (out.size === n) this.full.add(c.id);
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

  return { Repo, Live, MemStore, IdbStore, vvLe, vvMax, commitId };
});
