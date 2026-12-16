// 작품 저장소: 조각(blob)·커밋·브랜치 작업본·기록. 서버에는 원본이, 팀원 브라우저에는 받아 둔 사본이 있다(같은 코드).
//  커밋은 앞 커밋과 달라진 조각만 적는다: ch = { 조각: [내용 이름표, blame 이름표|0] | null }
//  작업본(wip)은 마지막 커밋 뒤에 달라진 것: { head, t, ch, s }. s는 이 브랜치의 몇 번째 변경까지 들었는지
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

  const commitId = c => { const { id, ...b } = c; return U.sha('commit|' + M.stable(b)); };

  // 남에게서 받은 커밋·작업본의 모양. 어긋난 것을 저장하면 그 뒤로 기록을 훑을 때마다 멈춘다
  const HASH = /^[0-9a-f]{24}$/;
  const goodCh = ch => !!ch && typeof ch === 'object' && !Array.isArray(ch) && Object.entries(ch).every(([k, e]) => goodKey(k) && (e === null || (Array.isArray(e) && e.length === 2 && HASH.test(e[0]) && (e[1] === 0 || HASH.test(e[1])))));
  const goodCommit = c => HASH.test(c.id) && Array.isArray(c.p) && c.p.length <= 2 && c.p.every(x => HASH.test(x)) && Number.isSafeInteger(c.t) && ['br', 'a', 'n', 'm'].every(f => typeof c[f] === 'string' && c[f].length <= 400) && (c.cf === undefined || (Array.isArray(c.cf) && c.cf.every(x => typeof x === 'string'))) && goodCh(c.ch);
  const goodWip = w => !!w && (w.head === null || HASH.test(w.head)) && Number.isSafeInteger(w.t) && goodCh(w.ch);
  // 작품 조각 이름. 여기 없는 이름은 작품에 넣지 않는다
  const goodKey = k => typeof k === 'string' && k.length <= 300 && (/^(meta|(obj|var|func|msg|scene|table)Order)$/.test(k) || /^(obj|code|var|func|msg|scene|table):./.test(k));

  // ── 조각의 내용 검사 ── 서버가 들일 때, 그리고 편집기에 넣기 직전에 한 번 더 본다
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  // 풀기 전에 글만 훑어 깊이와 마디 수를 센다. 짧은 글로도 기억을 넘치게 하거나 엔트리를 얼릴 수 있다
  // (실제 작품 60개에서 본 가장 큰 값: 깊이 151, 마디 20만, 블록 겹침 57)
  const UNIT = 5e6; // 조각 하나의 글자 수
  const DEEP = 500, NODES = 8e5, NEST = 120;
  function light(t, nodes = NODES) {
    let d = 0, n = 0;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      if (c === 34) { for (i++; i < t.length; i++) { const x = t.charCodeAt(i); if (x === 92) i++; else if (x === 34) break; } } else if (c === 91 || c === 123) { if (++d > DEEP || ++n > nodes) return false; } else if (c === 93 || c === 125) d--; else if (c === 44 && ++n > nodes) return false;
    }
    return true;
  }
  const nested = (x, d = 0) => d > NEST || (Array.isArray(x) ? x.some(y => nested(y, d)) : isObj(x) && (nested(x.params, d + 1) || nested(x.statements, d + 1)));
  // 작품에 적힌 주소는 여는 사람의 브라우저가 저절로 찾아간다. 바깥 주소면 그 주인이 여는 사람의 IP를 알게 되므로 엔트리 안의 주소만 된다.
  // 물음표·해시가 든 주소도 막는다(다른 곳으로 넘겨 주는 쪽을 거치지 못하게)
  const URLISH = /url|src|href|path/i, FILE = /^(filename|ext|imageType)$|^externalModules/, OURS = /^https:\/\/(?:[a-z0-9-]+\.)*(?:playentry|play-entry)\.org(?=\/)/;
  const safePath = s => !/[\x00-\x1f\x7f"<>\\?#:]|\/\/|%(?:2f|3a|5c)/i.test(s);
  const safeUrl = s => /^data:(?:image|audio|video|application)\/[^"\\\x00-\x20<>]*$/.test(s) || /^blob:https:\/\/playentry\.org\/[0-9a-f-]+$/.test(s) || safePath(s.replace(OURS, ''));
  const inner = (name, k) => (URLISH.test(name) || FILE.test(name) ? name : k);
  const homely = (v, name = '') => (typeof v === 'string' ? (URLISH.test(name) ? safeUrl(v) : !FILE.test(name) || safePath(v)) : Array.isArray(v) ? v.every(x => homely(x, name)) : !isObj(v) || Object.entries(v).every(([k, x]) => homely(x, inner(name, k))));
  const ADDRESSED = /^((obj|table):|meta$)/;
  // 들여도 되는 조각인가. null: 됨, 'bad': 읽을 수 없음, 'deep': 너무 깊거나 잘게 나뉨, 'url': 바깥 주소가 있음, 'shape': 엔트리가 못 여는 꼴
  function check(k, v) {
    if (v === null) return null;
    if (typeof v !== 'string') return 'bad';
    if (!light(v)) return 'deep';
    let j;
    const func = k.startsWith('func:');
    try {
      j = JSON.parse(v);
      if (func && isObj(j) && typeof j.content === 'string') { if (!light(j.content)) return 'deep'; j.content = JSON.parse(j.content); }
    } catch { return 'bad'; }
    if ((func && isObj(j) && nested(j.content)) || (k.startsWith('code:') && nested(j))) return 'deep';
    if (ADDRESSED.test(k) && !homely(j)) return 'url';
    return shapely(k, j) ? null : 'shape';
  }
  // 바깥 주소를 뺀 글. 뺄 것이 없으면 그대로
  function cleanUnit(k, v) {
    if (!ADDRESSED.test(k) || check(k, v) !== 'url') return v;
    const fix = (x, name) => (typeof x === 'string' ? (homely(x, name) ? x : /^(fileurl|thumbUrl)$/.test(name) ? '/uploads/none' : '') : Array.isArray(x) ? x.map(y => fix(y, name)) : isObj(x) ? Object.fromEntries(Object.entries(x).map(([n, y]) => [n, fix(y, inner(name, n))])) : x);
    return M.stable(fix(JSON.parse(v), ''));
  }
  // 조각의 내용이 모두의 편집기가 열 수 있는 꼴인가. 하나라도 어긋나면 작품 전체가 안 열린다.
  // 값을 하나씩 망가뜨려 실제 엔트리에서 열어 보고, 멈춘 것만 막는다
  const goodBlock = b => b === null || typeof b !== 'object' || (Array.isArray(b) ? b.every(goodBlock) : (b.type === undefined || typeof b.type === 'string') && (b.params == null || (Array.isArray(b.params) && b.params.every(goodBlock))) && (b.statements == null || (Array.isArray(b.statements) && b.statements.every(s => s === null || (Array.isArray(s) && s.every(goodBlock))))));
  const goodThreads = t => Array.isArray(t) && t.every(th => Array.isArray(th) && th.every(b => isObj(b) && typeof b.type === 'string' && goodBlock(b)));
  const opt = (v, t) => v == null || typeof v === t;
  const goodFile = x => isObj(x) && opt(x.fileurl, 'string') && (!!x.fileurl || typeof x.filename === 'string');
  function goodObj(j) {
    const e = j.entity, p = j.sprite, text = j.objectType === 'textBox';
    if (!isObj(e) || typeof e.rotation !== 'number' || !(e.direction === undefined || typeof e.direction === 'number') || (text && !((e.font === undefined || typeof e.font === 'string') && !(typeof e.bgColor === 'number' || isObj(e.bgColor))))) return false;
    if (!(text || j.objectType == null || j.objectType === 'sprite') || !isObj(p)) return false;
    if (!(p.sounds == null || (Array.isArray(p.sounds) && p.sounds.every(goodFile)))) return false;
    if (!(Array.isArray(p.pictures) ? p.pictures.every(x => goodFile(x) && isObj(x.dimension)) : text && p.pictures == null)) return false;
    return text || (p.pictures.length > 0 && (j.selectedPictureId == null || p.pictures.some(x => x.id === j.selectedPictureId)));
  }
  // 함수에는 이름표 블록(function_create…)이 있어야 한다
  const goodFunc = c => c == null || (goodThreads(c) && (!c.length || c.some(th => th.length && /^function_create/.test(th[0].type) && (th[0].params === undefined || (Array.isArray(th[0].params) && (th[0].params[0] == null || typeof th[0].params[0] !== 'object' || typeof th[0].params[0].type === 'string'))) && th[0].statements !== null)));
  function shapely(k, j) {
    if (k === 'meta') return isObj(j) && opt(j.speed, 'number');
    if (!k.includes(':')) return Array.isArray(j) && j.every(x => typeof x === 'string');
    const name = k.slice(k.indexOf(':') + 1);
    if (k.startsWith('code:')) return goodThreads(j);
    if (!isObj(j)) return false;
    // 내용에 적힌 번호가 조각 이름과 달라야 할 까닭이 없다. 다르면 같은 번호가 둘이 되어 남의 것을 덮어쓴다(번호 없는 것의 이름은 #차례)
    const id = j.id ?? j._id;
    if (id == null ? name[0] !== '#' : String(id) !== name) return false;
    if (k.startsWith('func:')) return goodFunc(j.content);
    if (k.startsWith('obj:')) return goodObj(j);
    if (k.startsWith('var:')) return typeof j.name === 'string' && opt(j.visible, 'boolean');
    if (k.startsWith('scene:')) return typeof j.name === 'string';
    if (k.startsWith('table:')) return (j.fields === undefined || Array.isArray(j.fields)) && (!Array.isArray(j.data) || !j.data.includes(null));
    return true;
  }
  const goodUnit = (k, v) => check(k, v) === null;

  // 지금 열려 있는 브랜치 작업본
  class Live {
    constructor(br) {
      this.br = br; this.units = new Map(); this.bl = new Map(); this.head = null; this.t = 0; this.seq = 0; this.size = 0;
      this.touched = new Set(); // 마지막 커밋과 다를 수 있는 조각
      this.hs = new Map(); this.blh = new Map(); // 조각·blame의 이름표(바뀌면 지움)
    }
    set(k, v) { this.size += (v == null ? 0 : v.length) - (this.units.get(k)?.length || 0); if (v == null) { this.units.delete(k); this.bl.delete(k); this.blh.delete(k); } else this.units.set(k, v); this.hs.delete(k); this.touched.add(k); }
    // 변경 하나(서버의 upd, 서버 일지의 한 줄)를 넣는다: v 조각의 패치, bl blame에서 달라진 것
    take(v, bl) {
      for (const [k, d] of Object.entries(v)) { if (!goodKey(k)) continue; const was = this.units.get(k) ?? null, now = U.patch(was, d); if (was !== now) this.set(k, now); }
      this.takeBlame(bl);
    }
    takeBlame(bl) { for (const [k, d] of Object.entries(bl || {})) { if (!goodKey(k)) continue; const b = { ...this.bl.get(k), ...d.s }; for (const id of d.i) b[id] = d.w; for (const id of d.d) delete b[id]; this.setBlame(k, b); } }
    setBlame(k, b) { if (b && Object.keys(b).length) this.bl.set(k, b); else this.bl.delete(k); this.blh.delete(k); this.touched.add(k); }
  }

  class Repo {
    constructor(store, { log = () => {}, limit = 48e6, saveMs = 1000, manual = false } = {}) {
      // manual(서버): 스스로 저장하지 않고 부르는 쪽이 take로 꺼내 쓴다. 조각 목록을 외워 두지 않아 저장소에 있는지는 읽어 보아야 안다
      this.manual = manual; this.store = store; this.log = log; this.limit = limit; this.saveMs = saveMs;
      this.extra = new Map(); this.commits = new Map(); this.recs = new Map(); this.wips = new Map(); this.lives = new Map();
      this.has = new Set(); this.mem = new Map(); this.memSize = 0; this.trees = new Map();
      this.asideList = []; this.heads = new Map(); // heads: 열어 보지 않은 브랜치의 [머리 커밋, 커밋 안 한 것이 있는가]
      this.q = batch(); this.going = null; this.saving = null; this.saveT = new Map();
      this.entries = 0; this.recSize = 0; // 서버: 모든 커밋의 ch 항목 수, 기록 전체의 글자 수
    }
    async open() {
      const s = await this.store.open();
      for (const h of s.blobs) this.has.add(h);
      for (const c of s.commits) this.commits.set(c.id, this.manual ? this.lazy(c) : c);
      for (const [k, v] of s.kv) { if (k.startsWith('r:')) { this.recs.set(k.slice(2), v); this.recSize += this.weigh(v); } else if (k.startsWith('w:')) this.wips.set(k.slice(2), v); else if (k === 'aside') this.asideList = v; else this.extra.set(k, v); }
      this.journal = s.journal || [];
      return this;
    }
    // ── 저장 ── 쓸 것을 모아 두었다가 한 거래로 쓴다. 실패하면(자리 부족 등) 버리지 않고 되돌려 놓고 조금 뒤 다시 해 본다
    later(ms = 0) { if (!this.manual && !this.wt && !this.closed) this.wt = setTimeout(() => { this.wt = null; this.drain(); }, ms); }
    drain() {
      if (this.saving) return this.saving;
      if (!size(this.q) || this.closed) return Promise.resolve();
      const q = this.going = this.q;
      this.q = batch();
      this.saving = Promise.resolve().then(() => this.store.save(q)).then(() => true, e => { this.q = join(q, this.q); this.log('저장 실패', e); if (this.onStoreError) this.onStoreError(e); return false; })
        .then(ok => { this.going = null; this.saving = null; if (ok) return this.drain(); this.later(10000); });
      return this.saving;
    }
    pending() { return size(this.q); }
    take() { const q = this.going = this.q; this.q = batch(); return q; }
    // 창이 닫히는 중: 아직 안 끝난 것까지 모아 바로 쓴다
    saveNow() {
      this.settle();
      const q = this.going ? join(this.going, this.q) : this.q;
      if (!size(q) || this.closed) return;
      try { this.store.save(q, true).catch(e => this.log('닫으며 저장', e)); } catch (e) { this.log('닫으며 저장', e); }
    }
    close() { return this.flush().finally(() => { this.closed = true; clearTimeout(this.wt); this.store.close(); }); }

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
    unwritten() { let n = 0; for (const v of this.q.b.values()) n += v.length; return n; }
    unsaved(h) { return this.q.b.get(h) ?? (this.going ? this.going.b.get(h) : undefined); }
    async localBlobs(hs) {
      const out = new Map(), miss = [];
      for (const h of new Set(hs)) { const v = this.mem.get(h) ?? this.unsaved(h); if (v !== undefined) out.set(h, v); else if (this.manual || this.has.has(h)) miss.push(h); }
      for (const [h, v] of await this.store.getBlobs(miss)) { out.set(h, v); this.has.add(h); this.remember(h, v); }
      return out;
    }
    // 내게 없는 것은 fetcher(서버)에게 받아 온다
    async getBlobs(hs) {
      const all = [...new Set(hs)], out = await this.localBlobs(all);
      let far = all.filter(h => !out.has(h));
      while (far.length && this.fetcher) {
        const n = out.size;
        for (const [h, v] of Object.entries(await this.fetcher(far.slice(0, 400)) || {})) if (U.sha(v) === h) { this.addBlob(h, v); out.set(h, v); }
        if (out.size === n) break;
        far = far.filter(h => !out.has(h));
      }
      if (far.length) throw new Error(`작품 조각 ${far.length}개를 받지 못했어요. 연결을 확인한 뒤 다시 해 주세요.`);
      return out;
    }

    // ── 커밋 ──
    // own: 나만 갖는 커밋(my)은 내가 만들 때만 넣는다. 남이 보낸 것에 붙어 있으면 받지 않는다
    addCommits(list, own = false) {
      const fresh = (Array.isArray(list) ? list : []).filter(c => c && c.id && !this.commits.has(c.id) && (own || !c.my) && goodCommit(c) && commitId(c) === c.id);
      for (const c of fresh) {
        if (!this.manual) { this.commits.set(c.id, c); this.q.c.set(c.id, c); continue; }
        const { ch, ...meta } = c, row = { ...meta, nc: Object.keys(ch).length };
        this.commits.set(c.id, this.lazy(row)); this.q.c.set(c.id, row); this.q.kv.set('h:' + c.id, ch);
      }
      if (fresh.length) this.later();
      return fresh;
    }
    // 서버의 커밋: 바꾼 조각 목록(ch)은 기억에 두지 않고 볼 때마다 저장소에서 읽는다. 작품 전체를 바꾼 커밋이 쌓여도 기억이 넘치지 않는다
    lazy({ nc, ...c }) { this.entries += nc; return Object.defineProperty(c, 'ch', { enumerable: true, get: () => this.chOf(c.id) }); }
    chOf(id) { const k = 'h:' + id, v = this.q.kv.get(k) ?? (this.going && this.going.kv.get(k)) ?? this.store.get(k); if (!v) throw new Error('커밋 내용이 없음'); return v; }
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
      if (this.trees.size > (this.manual ? 6 : 12)) this.trees.delete(this.trees.keys().next().value);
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
    headOf(br) { const L = this.lives.get(br); return L ? L.head : this.heads.has(br) ? this.heads.get(br)[0] : this.wips.get(br)?.head || null; }
    async live(br) {
      if (this.lives.has(br)) return this.lives.get(br);
      const w = this.wips.get(br);
      if (!w) return null;
      const t = this.treeOf(w.head, w.ch);
      const [units, bl] = await Promise.all([this.unitsOf(t), this.blameOf(t)]);
      if (this.lives.has(br)) return this.lives.get(br);
      return this.openWith(br, w, units, bl);
    }
    openWith(br, w, units, bl) {
      const L = new Live(br);
      Object.assign(L, { units, bl, head: w.head, t: w.t, seq: w.s || 0, touched: new Set(Object.keys(w.ch)) });
      for (const v of units.values()) L.size += v.length;
      for (const [k, [h, b]] of this.treeOf(w.head, w.ch)) { L.hs.set(k, h); if (b) L.blh.set(k, b); }
      this.wips.set(br, w); this.lives.set(br, L);
      return L;
    }
    touchAll(L) { L.touched = new Set([...this.tree(L.head).keys(), ...L.units.keys()]); }
    entry(L, k) {
      if (!L.units.has(k)) return null;
      let h = L.hs.get(k); // 서버(manual)에서 이름표가 있으면 저장소에도 있다
      if (!h || !(this.manual || this.has.has(h))) { h = this.putBlob(L.units.get(k)); L.hs.set(k, h); }
      let b = 0;
      if (L.bl.has(k)) { b = L.blh.get(k); if (!b || !(this.manual || this.has.has(b))) { b = this.putBlob(M.stable(L.bl.get(k))); L.blh.set(k, b); } }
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
      return { head: L.head, t: L.t, ch, s: L.seq || 0 };
    }
    saveWip(br) { const w = this.wip(br); if (!w) return; this.wips.set(br, w); this.q.kv.set('w:' + br, w); this.later(); }
    saveSoon(br) { if (this.manual || this.saveT.has(br)) return; this.saveT.set(br, setTimeout(() => { this.saveT.delete(br); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } }, this.saveMs)); }
    settle() { for (const [br, t] of this.saveT) { clearTimeout(t); try { this.saveWip(br); } catch (e) { this.log('작업본 저장', e); } } this.saveT.clear(); }
    async flush() { this.settle(); for (let i = 0; i < 20 && (this.saving || size(this.q)); i++) { const n = this.q; await this.drain(); if (this.q !== n && !this.going && this.wt) break; } }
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
    // my가 붙은 커밋은 이 컴퓨터에만 있다. 목록에서 지우면 함께 지운다
    setAside(list) {
      for (const x of this.asideList) if (!list.some(y => y.id === x.id) && this.commits.get(x.id)?.my) { this.commits.delete(x.id); this.trees.delete(x.id); this.q.c.set(x.id, null); }
      this.asideList = list; this.q.kv.set('aside', list); this.later(); }
    aside() { return this.asideList; }
    setWip(br, w) { this.lives.delete(br); this.wips.set(br, w); this.q.kv.set('w:' + br, w); this.later(); }
    dirty(br) { if (!this.lives.has(br) && this.heads.has(br)) return !!this.heads.get(br)[1]; const w = this.wip(br); return !!w && Object.keys(w.ch).length > 0; }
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

    // ── 기록(팀원·브랜치·잠금·PR…) ── d가 null이면 지운 것
    weigh(r) { return this.manual && r ? JSON.stringify(r).length + 100 : 0; }
    setRec(r) { this.recSize += (r.d == null ? 0 : this.weigh(r)) - this.weigh(this.recs.get(r.k)); if (r.d == null) { this.recs.delete(r.k); this.q.kv.set('r:' + r.k, null); } else { this.recs.set(r.k, r); this.q.kv.set('r:' + r.k, r); } this.later(); }
    // 편집 도중에만 쓰이고 어느 커밋·작업본에도 안 남은 조각을 지운다(열었을 때 한 번)
    live_(pre = '') { const keep = new Set(), add = h => { if (h.startsWith(pre)) keep.add(h); }, scan = ch => { for (const e of Object.values(ch)) if (e) { add(e[0]); if (e[1]) add(e[1]); } }; for (const c of this.commits.values()) scan(c.ch); for (const w of this.wips.values()) scan(w.ch); return keep; }
    drop(h) { this.has.delete(h); const v = this.mem.get(h); if (v !== undefined) { this.mem.delete(h); this.memSize -= v.length; } }
    async gc() {
      const keep = this.live_(), drop = [...this.has].filter(h => !keep.has(h));
      if (drop.length < 200) return 0;
      for (const h of drop) this.drop(h);
      await this.store.delBlobs(drop);
      return drop.length;
    }
  }

  return { Repo, Live, MemStore, IdbStore, commitId, goodKey, goodUnit, check, cleanUnit, light, UNIT, goodCh, goodWip, HASH };
});
