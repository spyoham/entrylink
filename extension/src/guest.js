// 팀원 한 명의 쪽: 서버에서 온 것을 내 편집기(lib/sync.js의 Client)와 내 사본에 넣고, 내 편집을 서버로 보낸다.
// 서버가 보낸 것도 쓰는 칸과 모양을 확인하고 쓴다. 권한은 서버가 지키고, 여기 있는 것은 화면에 보여 주기 위한 것이다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('../lib/merge.js'), require('../lib/sync.js'), require('./util.js'), require('./ident.js'), require('./repo.js'))
    : factory(root.ErcMerge, root.ErcSync, root.EtUtil, root.EtIdent, root.EtRepo);
  if (isNode) module.exports = api; else root.EtGuest = api;
})(typeof self !== 'undefined' ? self : this, function (M, Sync, U, I, R) {
  'use strict';
  const nn = v => (v === undefined ? null : v);
  const LOST = '\u0000denied';
  const BIG = 1e6, PIECE = 2e4; // 이보다 큰 편집은 글을 나눠 올린 뒤 이름표로 보낸다

  class Guest {
    // hooks: onChange(what), onNote(kind, text), onDenied(keys, why), onConflict(keys), onCursor(sid, c), beforeLoad(units), 그리고 Client의 onApplyError·onSuspicious·onMixedForm
    constructor({ repo, me, adapter, hooks = {}, cid, log = () => {} }) {
      Object.assign(this, { repo, me, adapter, hooks, cid, log });
      this.people = new Map(); this.roster = new Map(); this.br = null; this.client = null; this.link = null; this.early = []; this.pace = 1; this.chats = []; this.canChat = false;
      this.fought = new Map(); this.again = 0;
    }
    // link: { sid, mid, send(msg), ask(m, a) → Promise }
    async attach(link) {
      this.link = link; this.sid = link.sid; this.mid = link.mid; this.pace = U.pace(link.pace); this.canChat = !!link.chat; this.people.clear(); // 지난 채팅 글은 들어온 말 바로 뒤에 와서 이보다 먼저일 수 있으므로 지우지 않는다
      this.waiting = null; this.loading = this.stale = false; this.asked = null;
      this.repo.fetcher = hs => link.ask('blobs', { hs });
      const got = await link.ask('sync');
      if (this.link !== link) return;
      this.repo.recs.clear(); this.takeRecs(got.recs);
      this.repo.heads = new Map(Object.entries(got.heads));
      await this.needCommits(got.cids, link);
      if (this.link === link) this.refresh();
    }
    async needCommits(ids, link = this.link) {
      for (let lack = ids.filter(id => !this.repo.commits.has(id)); lack.length && this.link === link;) {
        this.repo.addCommits(await link.ask('commits', { ids: lack.slice(0, 300) }));
        const left = lack.filter(id => !this.repo.commits.has(id));
        if (left.length === lack.length) throw new Error('서버가 보낸 기록을 읽을 수 없어요.');
        lack = left;
      }
    }
    takeRecs(list) { for (const r of Array.isArray(list) ? list : []) if (r && typeof r.k === 'string') { if (r.d == null) this.repo.recs.delete(r.k); else this.repo.recs.set(r.k, r); } }
    detach() { clearTimeout(this.showT); this.showT = null; this.link = null; this.people.clear(); if (this.br && this.repo.lives.has(this.br)) this.repo.saveSoon(this.br); this.changed('people'); }
    // 아직 못 보냈거나 받았다는 답을 못 들은 내 편집을 이 컴퓨터에 따로 남긴다(창이 닫히거나 팀에서 나갈 때)
    stash(why) {
      const c = this.client;
      if (!c || !c.ready || c.paused || !this.br || this.role.level < 1) return null;
      const u = this.adapter.exportUnits();
      if (!u) return null;
      const set = new Map();
      for (const k of new Set([...c.dirtyKeys(u), ...(c.inflight ? c.inflight.keys : [])])) if (nn(u[k]) !== nn(c.server.get(k)) && R.goodKey(k)) set.set(k, nn(u[k]));
      return this.repo.keepUnits(this.br, set, why);
    }
    refresh() { this.roster = I.roster(this.repo.recs); this.changed('recs'); }
    changed(what) { if (this.hooks.onChange) this.hooks.onChange(what); }
    get role() { return this.roster.get(this.mid) || { ...I.NOBODY, name: this.me.name }; }
    ask(m, a) { return this.link ? this.link.ask(m, a) : Promise.reject(new Error('팀과 연결되어 있지 않아요.')); }

    // 글들을 조각으로 올린다. 한 번에 1MB쯤씩. 여럿이 한꺼번에 올려 서버가 바쁘거나 답이 늦으면 조금 뒤 다시 한다(같은 것을 두 번 올려도 괜찮다)
    async upload(values) {
      const link = this.link;
      for (let i = 0; i < values.length;) {
        const part = [];
        for (let n = 0; i < values.length && part.length < 500 && (!part.length || n + values[i].length <= BIG);) { n += values[i].length; part.push(values[i++]); }
        for (let t = 0; ; t++) { try { await this.ask('up', { vs: part }); break; } catch (e) { if (!(e.busy || (e.lost && this.link === link)) || t >= 60) throw e; await new Promise(go => setTimeout(go, 1000 + Math.random() * 2000)); } }
      }
    }
    // 새 팀의 첫 작품
    async init(units) {
      const list = Object.entries(units).filter(([, v]) => v != null);
      await this.upload([...new Set(list.map(x => x[1]))]);
      await this.ask('init', { u: Object.fromEntries(list.map(([k, v]) => [k, U.sha(v)])) });
    }

    // 브랜치에 들어간다. fresh면 내 편집기를 그 브랜치 작품으로 통째로 바꾸고, 아니면(다시 연결) 못 보낸 편집을 살려서 합친다
    enter(br, { fresh = !this.client || br !== this.br } = {}) {
      this.target = br; this.fresh = fresh; this.early = [];
      return new Promise((ok, no) => { this.waiting = { ok, no, br }; this.hello(); });
    }
    // 작품을 달라고 한다. 이미 달라고 하고 아직 못 받았으면 또 묻지 않는다(그 답에 지금까지의 변경이 모두 들어 있다)
    hello() { if (!this.link || this.asked === this.target) return; this.asked = this.target; this.link.send({ t: 'hello', br: this.target }); }

    makeClient() {
      return new Sync.Client({
        // 편집 번호 앞부분은 들어갈 때마다 달라야 한다(서버가 "이미 처리한 편집"으로 착각하지 않게)
        adapter: this.adapter, id: this.cid + '.' + U.rid(3), send: msg => { this.put(msg); },
        hooks: {
          onConflict: keys => this.hooks.onConflict && this.hooks.onConflict(keys),
          onGap: () => { this.fresh = false; this.hello(); },
          onApplyError: e => this.hooks.onApplyError && this.hooks.onApplyError(e),
          onSuspicious: i => this.hooks.onSuspicious && this.hooks.onSuspicious(i),
          onMixedForm: k => this.hooks.onMixedForm && this.hooks.onMixedForm(k),
        },
      });
    }
    // 바탕은 해시로, 바뀐 것은 패치로 보낸다. lost: 서버가 바탕이나 새 글을 못 찾은 조각 — 이번에는 바탕까지 글로 보낸다
    async put(msg, lost = null) {
      const link = this.link, c = this.client, pid = msg.pid, ch = {}, big = [];
      if (!link) return;
      this.sentAt = 0;
      if (this.role.level < 1) { setTimeout(() => this.onMessage({ t: 'deny', pid, keys: Object.fromEntries(Object.keys(msg.ch).map(k => [k, 'role'])) }), 0); return; } // 보기 권한: 서버도 막지만 보낼 것도 없다
      let n = 0;
      for (const [k, x] of Object.entries(msg.ch)) {
        const b = nn(x.b), m = U.diff(b, nn(x.m)), full = !!lost && lost.has(k);
        ch[k] = full ? { full: b, m } : { b: b === null ? 0 : U.quick(b), m };
        n += (full && b !== null ? b.length : 0) + (m === null ? 0 : typeof m === 'string' ? m.length : m[2].length);
      }
      if (n > BIG) {
        for (const [k, x] of Object.entries(msg.ch)) {
          const c1 = ch[k], first = !lost || lost.has(k); // 다시 보낼 때, 서버가 찾은 것은 또 올리지 않는다
          if (x.m != null && x.m.length > PIECE) { if (first) big.push(x.m); delete c1.m; c1.h = U.sha(x.m); }
          if (c1.full && c1.full.length > PIECE) { big.push(c1.full); c1.bh = U.sha(c1.full); delete c1.full; }
        }
        try { await this.upload(big); } catch (e) {
          if (e.lost || this.link !== link || !c.inflight || c.inflight.pid !== pid) return; // 다시 이어지면 다시 보낸다
          if (this.hooks.onNote) this.hooks.onNote('warn', e.message);
          this.onMessage({ t: 'deny', pid, keys: Object.fromEntries(Object.keys(ch).map(k => [k, 'big'])) });
          return;
        }
      }
      if (this.link === link && c.inflight && c.inflight.pid === pid) { this.sentAt = Date.now(); link.send({ t: 'put', br: this.br, pid, ch }); }
    }

    onMessage(msg) {
      const c = this.client;
      switch (msg.t) {
        case 'welcome': return this.onWelcome(msg);
        case 'upd':
          if (msg.br !== this.target) return;
          if (this.loading || !c || this.br !== msg.br) { this.early.push(msg); return; }
          return this.onUpd(msg);
        case 'deny': { // 하나도 못 들어간 편집: 화면을 원래대로
          if (!c || !c.inflight || c.inflight.pid !== msg.pid) return;
          const keys = [...c.inflight.keys];
          c.inflight = null;
          this.reject(keys, msg.keys || {});
          if (msg.cf && msg.cf.length && this.hooks.onConflict) this.hooks.onConflict(msg.cf);
          c.reconcile();
          return;
        }
        case 'again': { // 서버가 글을 못 찾음(keys, 없으면 모두): 그 조각만 글 전체로 다시
          if (!c || !c.inflight || c.inflight.pid !== msg.pid) return;
          if (++this.again > 2) { this.again = 0; this.fresh = false; c.resyncing = true; this.hello(); return; }
          const ch = {};
          for (const [k, b] of c.inflight.bases) ch[k] = { b, m: nn(c.base.get(k)) };
          this.put({ pid: msg.pid, ch }, new Set(Array.isArray(msg.keys) ? msg.keys : Object.keys(ch)));
          return;
        }
        case 'redo': // 한꺼번에 많이 바뀜(큰 병합·되돌리기·큰 편집): 바뀐 조각만 다시 받는다. 아직 못 보낸 내 편집은 합쳐진다
          if (msg.br !== this.target) return;
          if (this.loading && this.asked !== this.target) { this.stale = true; return; } // 받은 것을 넣는 중: 다 넣은 뒤에 한 번만 다시 받는다
          if (c && this.br === msg.br) { this.fresh = false; this.loading = true; c.resyncing = true; } // 아직 들어가는 중이면 처음 받는 것부터 다시
          this.hello();
          return;
        case 'recs': this.takeRecs(msg.list); this.refresh(); return;
        case 'chat': {
          if (msg.slow) { if (this.hooks.onNote) this.hooks.onNote('', '채팅을 너무 빨리 보냈어요. 잠시 뒤 다시 보내 주세요.'); return; }
          const clean = c => (c && typeof c === 'object' ? { mid: U.short(c.mid, 40), at: Number.isFinite(c.at) ? c.at : 0, m: I.cleanName(c.m, '', 300) } : null);
          const list = (Array.isArray(msg.list) ? msg.list.slice(-50) : [msg.one]).map(clean).filter(c => c && c.m);
          this.chats = (Array.isArray(msg.list) ? list : [...this.chats, ...list]).slice(-100);
          if (this.hooks.onChat) this.hooks.onChat(Array.isArray(msg.list) ? null : list[0] || null);
          return;
        }
        case 'pace': { // 서버가 오늘 한도를 아끼려고 커서를 덜 보내라고 함
          const k = U.pace(msg.k);
          if (k === 0 && this.pace !== 0 && this.hooks.onNote) this.hooks.onNote('', '오늘 서버의 무료 한도를 아끼려고 커서 표시를 쉬어요. 편집은 그대로 맞춰져요.');
          this.pace = k;
          return;
        }
        case 'head': // 작품을 넣는 중에 온 커밋은 다 넣은 뒤에 반영한다. 먼저 반영하면 뒤늦게 들어가는 옛 작품이 덮어쓴다
          this.repo.addCommits(msg.list); this.repo.heads.set(msg.br, [msg.head, msg.d]);
          if (msg.br === this.target && (this.loading || this.br !== msg.br)) this.early.push(msg); else this.onHead(msg);
          return;
        case 'pr': if (msg.gone) this.people.delete(msg.gone); else { const p = U.cleanPerson(msg.one); if (p.sid) this.people.set(p.sid, p); } this.changed('people'); return;
        case 'cur': if (this.hooks.onCursor) this.hooks.onCursor(U.short(msg.sid, 40), U.cleanCur(msg.c)); return;
        case 'err': if (msg.br === this.asked) this.asked = null;
          if (this.waiting && this.waiting.br === msg.br) { const w = this.waiting; this.waiting = null; w.no(new Error(U.short(msg.m, 300))); } else if (this.hooks.onNote) this.hooks.onNote('warn', U.short(msg.m, 300)); return;
      }
    }

    say(text) { const m = I.cleanName(text, '', 300); if (m && this.link && this.canChat) this.link.send({ t: 'chat', m }); return !!m && !!this.link; }

    async onWelcome(msg) {
      if (msg.br === this.asked) this.asked = null;
      if (msg.br !== this.target) return;
      const fresh = this.fresh, w = this.waiting, link = this.link, br = msg.br, turn = this.turn = {};
      const moved = () => this.target !== br || this.link !== link || this.turn !== turn; // 그사이 다른 브랜치로 옮겼거나 끊겼거나 새로 받음
      let load = false, done = false;
      this.loading = true; this.stale = false;
      this.early = this.early.filter(m => m.t === 'upd' && m.br === br && m.seq > msg.seq);
      try {
        if (!R.goodWip(msg.w) || !Number.isSafeInteger(msg.seq)) throw new Error('서버가 보낸 작품을 읽을 수 없어요.');
        if (msg.w.head) await this.needCommits([msg.w.head], link);
        // 이미 가진 조각은 다시 받지 않는다
        const t = this.repo.treeOf(msg.w.head, msg.w.ch), [units, bl] = await Promise.all([this.repo.unitsOf(t), this.repo.blameOf(t)]);
        if (moved()) return;
        const plain = Object.fromEntries([...units].filter(([k]) => R.goodKey(k)));
        this.watch(plain);
        if (fresh && this.hooks.beforeLoad) await this.hooks.beforeLoad(plain);
        if (moved()) return;
        const c = fresh ? this.makeClient() : this.client;
        for (const [b, L] of this.repo.lives) if (b !== br) { this.repo.heads.set(b, [L.head, +this.repo.dirty(b)]); this.repo.lives.delete(b); }
        this.repo.openWith(br, { ...msg.w, s: msg.seq }, units, bl);
        this.br = br; this.client = c; this.again = 0;
        load = true; c.onWelcome({ seq: msg.seq, units: plain, lastPid: msg.lastPid }, { fresh }); load = false;
        this.fresh = false;
        this.people.clear();
        for (const x of msg.people) { const p = U.cleanPerson(x); this.people.set(p.sid, p); }
        this.loading = false;
        for (const m of this.early.splice(0)) if (m.t === 'head') this.onHead(m); else this.onUpd(m);
        if (w) { this.waiting = null; w.ok(); }
        done = true;
      } catch (e) {
        if (moved()) return;
        if (e.lost) { this.hello(); return; } // 답이 늦었다: 이미 받은 조각은 두고 이어서 받는다
        this.log('작품 넣기', e);
        if (load) e.load = true; // 연결이 아니라 작품 내용 때문에 안 열림
        if (fresh) this.client = null;
        if (w) { this.waiting = null; w.no(e); } else if (this.hooks.onApplyError) this.hooks.onApplyError(e);
      } finally { if (this.turn === turn) this.loading = this.asked === br; }
      if (done && this.stale && !moved()) { this.stale = false; this.fresh = false; this.loading = true; this.client.resyncing = true; this.hello(); }
      this.changed('people'); this.changed('commits');
    }

    // 바깥 주소는 서버가 이미 걸렀다. 엔트리에 넣으면 되돌릴 수 없으므로(내 주소가 알려짐) 넣기 직전에 한 번 더 본다
    watch(units) { for (const [k, v] of Object.entries(units)) if (v != null && /^((obj|table):|meta$)/.test(k) && R.check(k, v) === 'url') throw new Error('서버가 보낸 작품에 엔트리 밖의 주소가 들어 있어서 열지 않았어요. 팀장에게 알려 주세요.'); }
    onUpd(msg) {
      const c = this.client;
      if (c.resyncing) return;
      if (msg.seq !== c.seq + 1) { c.onUpd({ ...msg, v: {} }); return; } // 빠진 것이 있다: 처음부터 다시 받는다
      let v;
      try { v = Object.fromEntries(Object.entries(msg.v).filter(([k]) => R.goodKey(k)).map(([k, d]) => [k, U.patch(nn(c.server.get(k)), d)])); this.watch(v); } catch (e) { this.log('패치', e); c.resyncing = true; this.fresh = false; this.hello(); return; }
      const L = this.repo.lives.get(this.br);
      if (L) {
        for (const [k, x] of Object.entries(v)) if (nn(L.units.get(k)) !== nn(x)) L.set(k, x);
        try { L.takeBlame(msg.bl); } catch (e) { this.log('blame', e); }
        L.seq = msg.seq; if (Number.isSafeInteger(msg.at)) L.t = msg.at;
        this.repo.saveSoon(this.br);
      }
      this.again = 0;
      const dn = msg.dn && Object.keys(msg.dn).length ? msg.dn : null;
      if (dn && c.inflight && c.inflight.pid === msg.pid) this.reject(Object.keys(dn), dn);
      c.reconcile = () => {}; // 화면에 넣는 것은 아래에서 따로
      try { c.onUpd({ ...msg, v }); } finally { delete c.reconcile; }
      this.show(c);
      this.changed('units');
    }
    // 받은 변경을 화면에 넣는다. 띄엄띄엄 오면 바로 넣고, 여럿이 한꺼번에 고쳐 몰려오면 묶어서 넣는다 —
    // 넣는 데 걸린 시간의 네 배는 쉬어서, 사람이 많아도 내 화면이 버벅이지 않게 한다(많아야 1.5초 늦음)
    show(c) {
      if (this.showT) return;
      const go = () => { this.showT = null; if (this.client !== c) return; const t = performance.now(); try { c.reconcile(); } finally { const n = performance.now(); this.showAt = n + Math.min(1500, (n - t) * 4); } };
      const wait = (this.showAt || 0) - performance.now();
      if (wait <= 0) go(); else this.showT = setTimeout(go, wait);
    }
    // 막힌 편집은 "받은 적 없는 값"으로 돌려놓아, 다음 맞추기에서 팀 작품의 값이 화면에 들어가게 한다
    reject(keys, why) {
      const c = this.client, loud = {};
      for (const k of keys) {
        const f = this.fought.get(k) || { n: 0, t: 0 }, now = Date.now();
        f.n = now - f.t < 15000 ? f.n + 1 : 1; f.t = now;
        this.fought.set(k, f);
        // 엔트리가 스스로 바꾸는 값(초시계·대답 상자 보이기 등)은 되돌려도 또 바뀐다. 몇 번 해 보고 내 화면에서만 다르게 둔다
        if (f.n > 3 && !M_TREE.test(k)) { c.base.set(k, nn(c.server.get(k))); continue; }
        c.base.set(k, LOST);
        if (why[k] && M_LOUD.test(k)) loud[k] = why[k];
      }
      if (Object.keys(loud).length && this.hooks.onDenied) this.hooks.onDenied(loud);
    }

    onHead(msg) {
      const L = this.repo.lives.get(msg.br);
      // 커밋된 내용은 지금 내 작업본과 같으므로, 조각을 내 사본에 넣은 다음 머리를 옮긴다
      if (L && msg.br === this.br && msg.head && this.repo.commits.has(msg.head)) { try { this.repo.wip(msg.br); L.head = msg.head; if (Number.isSafeInteger(msg.at)) L.t = msg.at; this.repo.touchAll(L); this.repo.saveWip(msg.br); } catch (e) { this.log('커밋 받기', e); } }
      this.changed('commits');
    }
    // 같은 오브젝트를 보는 다른 사람
    near(where) { return [...this.people.values()].filter(p => p.sid !== this.sid && p.br === this.br && p.where && where && p.where.object === where.object); }
  }
  const M_TREE = /^(code|func|obj):/, M_LOUD = /^(code|func|obj|scene|msg|table):|^var:/;
  return { Guest };
});
