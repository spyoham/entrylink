// 팀원 한 명의 쪽: 중계에서 온 것을 내 편집기(lib/sync.js의 Client)와 내 저장소에 넣고, 내 편집을 중계로 보낸다.
// 중계를 맡은 사람의 화면도 똑같이 이것을 쓴다(local: 저장소를 중계와 같이 쓰므로 저장소에는 다시 넣지 않음).
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('../lib/merge.js'), require('../lib/sync.js'), require('./util.js'), require('./ident.js'), require('./repo.js'))
    : factory(root.ErcMerge, root.ErcSync, root.EtUtil, root.EtIdent, root.EtRepo);
  if (isNode) module.exports = api; else root.EtGuest = api;
})(typeof self !== 'undefined' ? self : this, function (M, Sync, U, I, R) {
  'use strict';
  const nn = v => (v === undefined ? null : v);
  const LOST = '\u0000denied';

  class Guest {
    // hooks: onChange(what), onNote(kind, text), onDenied(keys, why), onConflict(keys), onKicked(), onCursor(sid, c), onLoad(fn), 그리고 Client의 onApplyError·onSuspicious
    constructor({ repo, team, me, adapter, hooks = {}, cid, log = () => {} }) {
      Object.assign(this, { repo, team, me, adapter, hooks, cid, log });
      this.people = new Map(); this.roster = new Map(); this.br = null; this.client = null; this.link = null; this.early = [];
      this.fought = new Map(); this.again = 0; this.want = new Map();
    }
    // link: { send(msg), ask(m, a) → Promise, local }
    async attach(link) {
      this.link = link; this.people.clear(); this.waiting = null;
      this.repo.fetcher = hs => link.ask('blobs', { hs });
      const lives = {};
      for (const br of new Set([...this.repo.wips.keys(), ...this.repo.lives.keys()])) lives[br] = this.repo.wip(br).vv;
      const got = await link.ask('sync', { recs: [...this.repo.recs.values()], cids: [...this.repo.commits.keys()], lives });
      if (this.link !== link) return;
      if (!link.local) {
        for (const r of got.recs) this.repo.putRec(r);
        const lack = got.cids.filter(id => !this.repo.commits.has(id));
        for (let i = 0; i < lack.length; i += 200) this.repo.addCommits(await link.ask('commits', { ids: lack.slice(i, i + 200) }));
        if (this.link !== link) return;
        for (const [br, w] of Object.entries(got.lives)) this.takeWip(br, w);
      }
      await this.refresh();
    }
    // 중계가 끊겼을 때 내가 몇 번째로 이어받을지. 모두 같은 사람 목록을 보고 있어서 순서가 겹치지 않는다. 중계를 못 맡는 사람은 맨 뒤
    turn() {
      const can = mid => I.canHost(this.roster.get(mid) || { level: -1 });
      if (!can(this.me.mid)) return 2;
      const r = [...this.people.values()].filter(p => p.sid !== 'local' && can(p.mid)).map(p => p.sid).sort().indexOf(this.sid);
      return Math.max(0, r);
    }
    detach() { clearTimeout(this.showT); this.showT = null; this.link = null; this.people.clear(); this.changed('people'); }
    // 작업본: 내 것이 저쪽에 모두 들어 있을 때만 바꾼다. 내용 조각을 아직 다 못 받았으면 받을 때까지(fill) 옛것을 그대로 둔다 —
    // 목록만 새것으로 바꿔 두면, 그 순간 중계가 꺼졌을 때 작품을 열 수 없는 사람이 중계를 이어받는다
    takeWip(br, w) {
      this.want.delete(br);
      if (br === this.br && this.client) return; // 지금 편집 중인 브랜치는 실시간으로 받고 있다
      const mine = this.repo.wip(br);
      if (!w || (mine && !R.vvLe(mine.vv, w.vv)) || (w.head && !this.repo.commits.has(w.head))) return;
      const left = this.repo.lack(w);
      if (!left) return;
      if (left.length) this.want.set(br, w); else this.repo.setWip(br, w);
    }
    async refresh() { this.roster = await I.roster(this.team, this.repo.recs); this.changed('recs'); }
    changed(what) { if (this.hooks.onChange) this.hooks.onChange(what); }
    get role() { return this.roster.get(this.me.mid) || { role: 'none', level: -1, scope: null, name: this.me.name }; }
    ask(m, a) { return this.link ? this.link.ask(m, a) : Promise.reject(new Error('팀과 연결되어 있지 않아요.')); }

    // 브랜치에 들어간다. fresh면 내 편집기를 그 브랜치 작품으로 통째로 바꾸고, 아니면(다시 연결) 못 보낸 편집을 살려서 합친다
    enter(br, { fresh = !this.client || br !== this.br } = {}) {
      this.target = br; this.fresh = fresh; this.early = [];
      return new Promise((ok, no) => { this.waiting = { ok, no, br }; this.hello(); });
    }
    hello() { if (this.link) this.link.send({ t: 'hello', br: this.target }); }

    makeClient() {
      return new Sync.Client({
        // 편집 번호 앞부분은 들어갈 때마다 달라야 한다(중계가 "이미 처리한 편집"으로 착각하지 않게)
        adapter: this.adapter, id: this.cid + '.' + U.rid(3), send: msg => this.put(msg),
        hooks: {
          onConflict: keys => this.hooks.onConflict && this.hooks.onConflict(keys),
          onGap: () => { this.fresh = false; this.hello(); },
          onApplyError: e => this.hooks.onApplyError && this.hooks.onApplyError(e),
          onSuspicious: i => this.hooks.onSuspicious && this.hooks.onSuspicious(i),
          onMixedForm: k => this.hooks.onMixedForm && this.hooks.onMixedForm(k),
        },
      });
    }
    // 바탕은 해시로, 바뀐 것은 패치로 보낸다
    put(msg) {
      if (!this.link) return;
      const ch = {};
      for (const [k, c] of Object.entries(msg.ch)) ch[k] = { b: nn(c.b) === null ? 0 : U.quick(c.b), m: U.diff(nn(c.b), nn(c.m)) };
      this.link.send({ t: 'put', br: this.br, pid: msg.pid, ch });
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
          this.reject(keys, msg.keys);
          if (msg.cf && msg.cf.length && this.hooks.onConflict) this.hooks.onConflict(msg.cf);
          c.reconcile();
          return;
        }
        case 'again': { // 중계가 바탕 글을 못 찾음: 글 전체로 다시
          if (!c || !c.inflight || c.inflight.pid !== msg.pid) return;
          if (++this.again > 2) { this.again = 0; this.fresh = false; c.resyncing = true; this.hello(); return; }
          const ch = {};
          for (const [k, b] of c.inflight.bases) ch[k] = { full: b, m: nn(c.base.get(k)) };
          this.link.send({ t: 'put', br: this.br, pid: msg.pid, ch });
          return;
        }
        case 'recs': if (!this.link?.local) for (const r of msg.list) this.repo.putRec(r); this.refresh(); return;
        case 'commits': if (!this.link?.local) this.repo.addCommits(msg.list); this.changed('commits'); return;
        case 'head': this.onHead(msg); return;
        case 'wip': if (!this.link?.local) { this.repo.addCommits(msg.list); this.takeWip(msg.br, msg.w); } this.changed('commits'); return;
        case 'pr': if (msg.gone) this.people.delete(msg.gone); else this.people.set(msg.one.sid, msg.one); this.changed('people'); return;
        case 'cur': if (this.hooks.onCursor) this.hooks.onCursor(msg.sid, msg.c); return;
        case 'note': if (this.hooks.onNote) this.hooks.onNote(msg.kind, msg.m); return;
        case 'kicked': if (this.hooks.onKicked) this.hooks.onKicked(); return;
        case 'err': if (this.waiting && this.waiting.br === msg.br) { const w = this.waiting; this.waiting = null; w.no(new Error(msg.m)); } else if (this.hooks.onNote) this.hooks.onNote('warn', msg.m); return;
      }
    }

    async onWelcome(msg) {
      if (msg.br !== this.target) return;
      const fresh = this.fresh, w = this.waiting;
      this.loading = true;
      this.early = this.early.filter(m => m.br === msg.br && m.seq > msg.seq);
      try {
        if (fresh && this.hooks.beforeLoad) await this.hooks.beforeLoad(msg);
        if (this.target !== msg.br) return; // 그사이 다른 브랜치로 옮김
        const c = fresh ? this.makeClient() : this.client;
        if (!this.link?.local) {
          const L = new R.Live(msg.br);
          Object.assign(L, { units: new Map(Object.entries(msg.units)), bl: new Map(Object.entries(msg.bl)), head: msg.head, vv: { ...msg.vv }, t: msg.at });
          this.repo.lives.set(msg.br, L);
          try { this.repo.touchAll(L); } catch (e) { this.log('앞 커밋 없음', e); L.touched = new Set(L.units.keys()); }
          this.repo.saveSoon(msg.br);
        }
        this.sess = msg.sess; this.br = msg.br; this.client = c; this.again = 0;
        c.onWelcome(msg, { fresh });
        this.people.clear();
        for (const p of msg.people) this.people.set(p.sid, p);
        this.loading = false;
        for (const m of this.early.splice(0)) this.onUpd(m);
        if (w) { this.waiting = null; w.ok(); }
      } catch (e) {
        this.log('작품 넣기', e);
        if (fresh) this.client = null;
        if (w) { this.waiting = null; w.no(e); } else if (this.hooks.onApplyError) this.hooks.onApplyError(e);
      } finally { this.loading = false; }
      this.changed('people'); this.changed('commits');
    }

    onUpd(msg) {
      const c = this.client;
      if (c.resyncing) return;
      if (msg.seq !== c.seq + 1) { c.onUpd({ ...msg, v: {} }); return; } // 빠진 것이 있다: 처음부터 다시 받는다
      let v;
      try { v = Object.fromEntries(Object.entries(msg.v).map(([k, d]) => [k, U.patch(nn(c.server.get(k)), d)])); } catch (e) { this.log('패치', e); c.resyncing = true; this.fresh = false; this.hello(); return; }
      if (!this.link?.local) {
        const L = this.repo.lives.get(this.br);
        for (const [k, x] of Object.entries(v)) if (nn(L.units.get(k)) !== nn(x)) L.set(k, x);
        for (const [k, d] of Object.entries(msg.bl)) { try { const b = { ...L.bl.get(k), ...d.s }; for (const id of d.i) b[id] = d.w; for (const id of d.d) delete b[id]; L.setBlame(k, b); } catch (e) { this.log('blame', e); } }
        L.vv[this.sess] = msg.n; L.t = msg.at;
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
      if (!this.link?.local) {
        const L = this.repo.lives.get(msg.br);
        this.repo.addCommits(msg.list);
        if (L) {
          // 커밋된 내용은 지금 내 작업본과 같으므로, 조각을 내 저장소에 넣은 다음 머리를 옮긴다
          try { this.repo.wip(msg.br); L.head = msg.head; L.vv = { ...msg.vv }; L.t = msg.at; this.repo.touchAll(L); this.repo.saveWip(msg.br); } catch (e) { this.log('커밋 받기', e); }
        }
      }
      this.changed('commits');
    }
    // 내게 없는 옛 기록 조각을 조금씩 받아 둔다(모두가 저장소 전체를 가져야 누가 나가도 남는다). 다 있으면 false
    async fill() {
      if (!this.link || this.filling) return false;
      let hs = [];
      for (const [br, w] of [...this.want]) { hs = (this.repo.lack(w) || []).slice(0, 150); if (hs.length) break; this.takeWip(br, w); }
      if (!hs.length) hs = this.repo.missing(150);
      if (!hs.length) return false;
      this.filling = true;
      try {
        const got = Object.entries(await this.link.ask('blobs', { hs }) || {});
        for (const [h, v] of got) if (U.sha(v) === h) this.repo.addBlob(h, v);
        return got.length > 0;
      } catch (e) { this.log('기록 채우기', e); return false; } finally { this.filling = false; }
    }
    // 같은 오브젝트를 보는 다른 사람
    near(where) { return [...this.people.values()].filter(p => p.sid !== this.sid && p.br === this.br && p.where && where && p.where.object === where.object); }
  }
  const M_TREE = /^(code|func|obj):/, M_LOUD = /^(code|func|obj|scene|msg|table):|^var:/;
  return { Guest };
});
