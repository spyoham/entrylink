// 중계 역할: 접속한 편집자 가운데 한 사람의 브라우저가 맡는다. 변경에 차례를 매기고, 권한·잠금을 확인하고, 합친 결과를 모두에게 돌린다.
// 화면·통신과 떨어져 있어 node 시험에서 여러 명을 흉내 낼 수 있다. 조각 합치기 순서의 뼈대는 entryroot-CONNECT의 sync.js(Server)를 따른다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('../lib/merge.js'), require('./util.js'), require('./ident.js'), require('./merge3.js'), require('./repo.js'))
    : factory(root.ErcMerge, root.EtUtil, root.EtIdent, root.EtMerge, root.EtRepo);
  if (isNode) module.exports = api; else root.EtHost = api;
})(typeof self !== 'undefined' ? self : this, function (M, U, I, M3, R) {
  'use strict';
  const nn = v => (v === undefined ? null : v);
  const BR = I.BR;
  const fail = m => { throw new Error(m); };
  const LOCK = /^(obj|func|blk):/;
  const REASON = { role: '보기 권한이라 고칠 수 없어요.', protected: '보호된 브랜치라 바로 고칠 수 없어요. 새 브랜치에서 고친 뒤 PR을 올려 주세요.', scope: '맡은 오브젝트가 아니라 고칠 수 없어요.', lock: '다른 사람이 잠근 부분이에요.', bad: '작품에 넣을 수 없는 내용이에요.' };
  const ORDERS = [['objOrder', 'obj:'], ['varOrder', 'var:'], ['funcOrder', 'func:'], ['msgOrder', 'msg:'], ['sceneOrder', 'scene:'], ['tableOrder', 'table:']];
  const likeUnit = (a, b) => { try { const x = JSON.parse(a), y = JSON.parse(b); return !!x && !!y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y) && String(x.id) === String(y.id); } catch { return false; } };
  const sameText = v => (v === null ? null : [v.length, 0, '']); // "그대로"라는 뜻의 패치

  // blame에서 바뀐 블록만: i = 방금 w(사람, 때)가 고친 블록들, s = 그 밖에 달라진 것, d = 없어진 것
  function blameDiff(was, b, w) {
    const o = { w, i: [], s: {}, d: [] };
    for (const id in b) { const x = b[id], y = was[id]; if (y && y[0] === x[0] && y[1] === x[1]) continue; if (x[0] === w[0] && x[1] === w[1]) o.i.push(id); else o.s[id] = x; }
    for (const id in was) if (!(id in b)) o.d.push(id);
    return o;
  }

  class Host {
    // send(sid, msg): 한 접속에 보내기. ask(sid, m, a): 그 접속에게 물어보기(답은 Promise)
    constructor({ repo, team, send, ask, log = () => {}, now = Date.now, wipEvery = 20000 }) {
      Object.assign(this, { repo, team, send, ask, log, now });
      this.sess = U.rid(6); repo.addHosted(this.sess);
      this.sessions = new Map(); this.seqs = new Map(); this.old = new Map(); this.pids = new Map(); this.sentWip = new Map(); this.hashes = new Map();
      this.roster = new Map(); this.q = Promise.resolve(); this.nope = new Map();
      if (wipEvery) this.wipT = setInterval(() => this.pushWips(), wipEvery);
    }
    async start() { await this.refresh(); }
    stop() { clearInterval(this.wipT); this.stopped = true; }
    run(fn) { const p = this.q.then(fn); this.q = p.catch(() => {}); return p; }
    async refresh() { this.roster = await I.roster(this.team, this.repo.recs); }
    role(mid) { return this.roster.get(mid) || { role: 'none', level: -1, scope: null, name: '?' }; }
    all(msg, f = () => true) { for (const s of [...this.sessions.values()]) if (f(s)) this.send(s.sid, msg); }
    seq(br) { return this.seqs.get(br) || 0; }
    tick(L) { L.vv[this.sess] = (L.vv[this.sess] || 0) + 1; L.t = this.now(); return L.vv[this.sess]; }

    // ── 들어오고 나가기 ──
    // 새 팀원이면 초대를 확인해 기록에 올린다. 본인인지(서명)는 통신 쪽(net.js)이 이미 확인했다. 안 되면 까닭(I.WHY의 이름)을 돌려준다
    async admit(mid, rec) {
      const recs = this.repo.recs, owner = mid === I.midOf(this.team.owner);
      if (!rec || rec.k !== 'm/' + mid || !await I.joinOk(this.team, rec)) return 'inv';
      const inv = rec.d.inv, out = await I.outOf(this.team, recs, mid, inv);
      if (out === 'kicked') return out;
      if (!owner && (await I.roleOf(this.team, recs, mid)).level < 0) { if (out) return out; if (!await I.issuerOk(this.team, recs, inv)) return 'inv'; }
      await this.addRecs([rec]); // 이미 팀원인 사람이 못 쓰는 초대장을 들고 오면 들어가지 않고, 전의 기록이 남는다
      return this.role(mid).level < 0 ? 'role' : null;
    }
    join(sid, mid, cid) { this.nope.clear(); this.sessions.set(sid, { sid, mid, cid: cid || sid, br: null, where: null }); }
    leave(sid) { if (!this.sessions.delete(sid)) return; this.all({ t: 'pr', gone: sid }); }
    pub(s) { return { sid: s.sid, mid: s.mid, br: s.br, where: s.where }; }

    onMessage(sid, msg) {
      const s = this.sessions.get(sid);
      if (!s || !msg || this.stopped) return;
      switch (msg.t) {
        // 커서는 같은 브랜치에서 같은 오브젝트를 보는 사람에게만
        case 'cur': this.all({ t: 'cur', sid, c: U.cleanCur(msg.c) }, o => o.sid !== sid && o.br === s.br && o.where && s.where && o.where.object === s.where.object); return;
        case 'where': s.where = U.cleanWhere(msg.where); this.all({ t: 'pr', one: this.pub(s) }); return;
        case 'put': return this.run(() => this.onPut(s, msg)).catch(e => { this.log('put', e); if (this.pids.get(s.cid) === msg.pid) this.pids.delete(s.cid); this.send(sid, { t: 'again', pid: msg.pid }); });
        case 'hello': return this.run(() => this.hello(s, msg)).catch(e => { this.log('hello', e); this.send(sid, { t: 'err', m: e.message, br: msg.br }); });
      }
    }
    // 물음에 답하기(통신 쪽이 부른다)
    async onAsk(sid, m, a) {
      const s = this.sessions.get(sid);
      a = a || {};
      if (!s || this.stopped) fail('아직 들어오지 않았어요.');
      if (m === 'sync') return this.sync(s, a);
      if (m === 'commits') return (a.ids || []).map(id => this.repo.commits.get(id)).filter(c => c && !c.my);
      if (m === 'blobs') return this.blobs(a.hs || [], sid);
      if (m === 'wip') return this.repo.wip(a.br);
      if (!/^[a-z]\w*$/i.test(m) || typeof this['do_' + m] !== 'function') fail('모르는 요청: ' + m);
      return this.run(() => this['do_' + m](s, a));
    }
    // 내게 없는 조각은 지금 접속한 다른 사람에게 물어본다
    async blobs(hs, except = null) {
      const out = {};
      let size = 0;
      for (const [h, v] of await this.repo.localBlobs(hs)) { if (size > 3e6) return out; out[h] = v; size += v.length; }
      const now = this.now();
      let left = hs.filter(h => !this.repo.has.has(h) && !(this.nope.get(h) > now)); // nope: 방금 모두에게 물었는데 아무도 없던 것. 새 사람이 오면 다시 묻는다
      for (const o of [...this.sessions.values()]) {
        if (!left.length || size > 3e6) break;
        if (o.sid === except || o.sid === 'local' || o.mute) continue; // mute: 물어도 답이 없던 사람. 또 기다리면 모두가 멈춘다
        try {
          for (const [h, v] of Object.entries(await this.ask(o.sid, 'blobs', { hs: left }) || {})) if (U.sha(v) === h) { out[h] = v; size += v.length; this.repo.addBlob(h, v); }
        } catch (e) { this.log('조각 묻기', e); if (e.late) o.mute = true; }
        left = left.filter(h => !(h in out));
      }
      if (size <= 3e6) for (const h of left) this.nope.set(h, now + 60000);
      return out;
    }

    // ── 따로 작업한 저장소끼리 만났을 때 ──
    async sync(s, a) {
      const trusted = () => I.canHost(this.role(s.mid));
      // 서명된 기록(권한·초대·팀원)은 누가 들고 와도 되고, 나머지(잠금·PR 등)는 혼자서도 중계를 맡을 수 있는 사람 것만 받는다
      await this.run(() => this.addRecs((Array.isArray(a.recs) ? a.recs : []).filter(r => r && typeof r.k === 'string' && (trusted() || I.needsSig(r.k) || r.k.startsWith('m/')))));
      if (trusted() && s.sid !== 'local') {
        const lack = (a.cids || []).filter(id => !this.repo.commits.has(id));
        for (let i = 0; i < lack.length; i += 200) this.newCommits(this.repo.addCommits(await this.ask(s.sid, 'commits', { ids: lack.slice(i, i + 200) })));
        for (const [br, vv] of Object.entries(a.lives || {})) {
          if (!BR.test(br) || !R.goodVv(vv) || !this.repo.recs.has('b/' + br)) continue;
          const mine = this.repo.wip(br);
          if (mine && R.vvLe(vv, mine.vv)) continue;
          // 보호된 줄 모르고 따로 고쳐 온 것은 받지 않는다. 그 사람 쪽에서 따로 남긴다(guest.js). 보호된 것을 알던 사람의 중계는 그 규칙을
          // 지키며 받은 것이므로(승인된 PR 병합, 팀장의 편집) 받는다
          const knew = (Array.isArray(a.recs) ? a.recs : []).some(r => r && r.k === 'b/' + br && r.d && r.d.protect);
          if (mine && !knew && this.role(s.mid).level < 2 && this.repo.recs.get('b/' + br).d.protect && (Array.isArray(a.hosted) ? a.hosted : []).some(h => (vv[h] || 0) > (mine.vv[h] || 0))) continue;
          try {
            const w = await this.ask(s.sid, 'wip', { br });
            if (!R.goodWip(w) || (w.head && !this.repo.commits.has(w.head))) continue;
            await this.fetchFrom(s.sid, this.repo.treeOf(w.head, w.ch));
            await this.run(() => this.integrate(br, w, this.role(s.mid)));
          } catch (e) { this.log('따로 작업한 것 합치기', br, e); }
        }
      }
      const lives = {};
      for (const br of new Set([...this.repo.wips.keys(), ...this.repo.lives.keys()])) lives[br] = this.repo.wip(br);
      return { recs: [...this.repo.recs.values()], cids: this.repo.shared(), lives };
    }
    async fetchFrom(sid, tree) {
      let hs = [...new Set([...tree.values()].flat())].filter(h => h && !this.repo.has.has(h));
      while (hs.length) {
        for (const [h, v] of Object.entries(await this.ask(sid, 'blobs', { hs: hs.slice(0, 400) }) || {})) if (U.sha(v) === h) this.repo.addBlob(h, v);
        const left = hs.filter(h => !this.repo.has.has(h));
        if (left.length === hs.length) fail('상대에게도 조각이 없음');
        hs = left;
      }
    }
    async integrate(br, w, role) {
      const L = await this.repo.live(br);
      if (!L) { this.repo.setWip(br, w); await this.repo.live(br); return; }
      if (R.vvLe(w.vv, L.vv)) return;
      if (R.vvLe(L.vv, w.vv)) { // 저쪽이 내 것을 다 담고 있다: 그대로 따라간다
        const t = this.repo.treeOf(w.head, w.ch);
        const [tu, tb] = await Promise.all([this.repo.unitsOf(t), this.repo.blameOf(t)]);
        this.replace(L, tu, tb, { by: 'sync' });
        if (!this.repo.isAncestor(w.head, L.head)) L.head = w.head;
        this.repo.touchAll(L);
        L.vv = R.vvMax(L.vv, w.vv); L.t = Math.max(L.t, w.t);
        this.heads([], L);
        this.repo.saveWip(br);
        return;
      }
      // 둘 다 따로 고쳤다: 양쪽을 커밋으로 남기고 공통 조상에서 3방향으로 합친다
      const made = [];
      if (this.repo.dirty(br)) made.push(this.repo.commit(br, { auto: true }));
      let theirs = w.head;
      if (Object.keys(w.ch).length) {
        const body = this.repo.autoBody(br, w), c = { id: R.commitId(body), ...body };
        this.repo.addCommits([c]); made.push(c); theirs = c.id;
      }
      L.vv = R.vvMax(L.vv, w.vv);
      if (!this.repo.isAncestor(theirs, L.head)) {
        const r = await this.mergeInto(L, theirs, {}, true);
        made.push(this.repo.commit(br, { a: 'auto', n: role.name || '', t: this.now(), m: `따로 작업한 내용 합침 (${role.name || '팀원'})`, p2: theirs, cf: r.conflicts.map(c => c.k + '#' + c.id) }));
        if (r.conflicts.length) this.all({ t: 'note', kind: 'warn', m: `'${br}'에서 ${role.name}님이 따로 고친 것 중 ${r.conflicts.length}곳이 겹쳐서 지금 작품 쪽을 남겼어요. 양쪽 모두 기록에 남아 있어요.` });
      }
      this.tick(L);
      this.heads(made, L);
      this.repo.saveWip(br);
    }

    // ── 실시간 편집 ──
    async hello(s, msg) {
      if (!this.repo.branches().some(b => b.name === msg.br)) fail(`'${msg.br}' 브랜치가 없어요.`);
      const L = await this.repo.live(msg.br);
      if (!L) fail('이 브랜치의 작품이 아직 없어요.');
      s.br = msg.br;
      this.send(s.sid, {
        t: 'welcome', sess: this.sess, br: s.br, seq: this.seq(s.br), head: L.head, vv: { ...L.vv }, at: L.t, units: Object.fromEntries(L.units), bl: Object.fromEntries(L.bl),
        lastPid: nn(this.pids.get(s.cid)), people: [...this.sessions.values()].map(x => this.pub(x)),
      });
      this.all({ t: 'pr', one: this.pub(s) }, o => o !== s);
    }
    locks(br) { const pre = 'l/' + br + '/', out = []; for (const [k, r] of this.repo.recs) if (r.d && k.startsWith(pre) && LOCK.test(k.slice(pre.length))) out.push({ ...r.d, target: k.slice(pre.length) }); return out; }

    // 그 조각을 고칠 수 없는 까닭. null이면 고칠 수 있음
    deny(mid, br, k, locks = this.locks(br)) {
      const r = this.role(mid);
      if (r.level < 1) return 'role';
      if (r.level < 2 && this.repo.recs.get('b/' + br)?.d.protect) return 'protected';
      const id = k.slice(k.indexOf(':') + 1), isObj = k.startsWith('obj:') || k.startsWith('code:');
      if (r.scope && !(isObj && r.scope.objs.includes(id))) return 'scope';
      const want = isObj ? 'obj:' + id : k;
      return locks.some(l => l.target === want && l.by !== mid) ? 'lock' : null;
    }
    // 남이 잠근 블록(안에 든 블록 포함)이 달라지는가. 묶음째 자리를 옮기는 것은 괜찮다
    hitsBlockLock(mid, k, before, after, locks) {
      const pre = 'blk:' + k + '#';
      return locks.some(l => {
        if (l.by === mid || !l.target.startsWith(pre)) return false;
        const id = l.target.slice(pre.length), was = M3.subtree(k, before, id);
        return was !== null && was !== M3.subtree(k, after, id);
      });
    }
    // 보낸 사람이 바탕으로 삼은 글을 해시로 찾는다
    find(br, k, h) {
      if (h === 0) return null;
      const cur = nn(this.repo.lives.get(br).units.get(k));
      if (cur !== null && this.hash(br + '|' + k, cur) === h) return cur;
      for (const o of this.old.get(br + '|' + k) || []) if (o.h === h) return o.v;
      return undefined;
    }

    hash(key, v) { const x = this.hashes.get(key); if (x && x.v === v) return x.h; const h = U.quick(v); this.hashes.set(key, { v, h }); return h; }

    onPut(s, msg) {
      const br = s.br, L = this.repo.lives.get(br);
      if (!L || msg.br !== br || (msg.pid != null && this.pids.get(s.cid) === msg.pid)) return;
      const ch = {}, denied = {}, conflicts = [], keep = new Set();
      const bad = k => { denied[k] = 'bad'; keep.add(k); };
      for (const [k, c] of Object.entries(msg.ch || {})) {
        if (!R.goodKey(k) || !c || typeof c !== 'object') { bad(k); continue; }
        const b = 'full' in c ? nn(c.full) : this.find(br, k, c.b);
        if (b === undefined) { this.send(s.sid, { t: 'again', pid: msg.pid }); return; }
        const m = U.patch(b, c.m);
        // 작품을 못 열게 만드는 글은 들이지 않는다. 다만 팀을 만들 때부터 그런 모양이 있던(그래도 엔트리가 열던) 것은 고칠 수 있게 둔다
        if (!R.goodUnit(k, m)) { const was = nn(L.units.get(k)); if (was === null || R.goodUnit(k, was) || !likeUnit(was, m)) { bad(k); continue; } }
        ch[k] = { b, m };
      }
      const cur = k => nn(L.units.get(k)), locks = this.locks(br);
      for (const k of Object.keys(ch)) { const why = this.deny(s.mid, br, k, locks); if (why) { denied[k] = why; keep.add(k); } }
      // 오브젝트 지우기는 속성·코드·지역 변수를 한 덩어리로: 하나라도 막혔거나 그사이 누가 고쳤으면 통째로 되돌린다
      const varObj = v => { try { const j = JSON.parse(v); return j && j.object != null && j.variableType !== 'list' ? String(j.object) : null; } catch { return null; } };
      for (const k of Object.keys(ch)) {
        if (!k.startsWith('obj:') || ch[k].m !== null || ch[k].b === null) continue;
        const id = k.slice(4), group = ['obj:' + id, 'code:' + id];
        for (const [vk, v] of L.units) if (vk.startsWith('var:') && varObj(v) === id) group.push(vk);
        const stop = group.find(g => keep.has(g));
        const why = stop ? denied[stop] : this.hitsBlockLock(s.mid, 'code:' + id, cur('code:' + id), null, locks) ? 'lock' : null;
        if (why) denied[k] = why;
        else if (group.some(g => (g in ch ? cur(g) !== ch[g].b : cur(g) !== null))) conflicts.push(k);
        else continue;
        for (const g of group) if (g in ch) keep.add(g);
      }
      const set = new Map();
      for (const [k, c] of Object.entries(ch)) {
        if (keep.has(k)) continue;
        let r = M3.mergeUnit(k, c.b, cur(k), c.m);
        if (r.value !== cur(k) && M3.isTree(k) && this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
          denied[k] = 'lock';
          // 잠긴 블록이 든 묶음만 되돌리고, 같은 오브젝트의 다른 묶음을 고친 것은 살린다
          let m = c.m;
          for (const l of locks) { const pre = 'blk:' + k + '#'; if (m !== null && l.by !== s.mid && l.target.startsWith(pre) && this.hitsBlockLock(s.mid, k, c.b, m, [l])) m = M3.undoThread(k, c.b, m, l.target.slice(pre.length)); }
          r = m === null ? null : M3.mergeUnit(k, c.b, cur(k), m);
          if (!r || this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) { keep.add(k); continue; }
        }
        if (r.conflicts.length) conflicts.push(k);
        set.set(k, r.value);
      }
      if (msg.pid != null) this.pids.set(s.cid, msg.pid);
      if (!set.size) { this.send(s.sid, { t: 'deny', pid: msg.pid, keys: denied, cf: conflicts }); return; }
      // 되돌린 항목이 순서 목록에서 빠졌으면 원래 자리에 넣는다
      for (const [order, pre] of ORDERS) {
        if (!set.has(order)) continue;
        const now = JSON.parse(set.get(order) || '[]'), was = JSON.parse(cur(order) || '[]');
        for (const k of keep) {
          const id = k.slice(pre.length);
          if (!k.startsWith(pre) || cur(k) === null || now.includes(id)) continue;
          let j = was.indexOf(id) - 1;
          while (j >= 0 && !now.includes(was[j])) j--;
          now.splice(j < 0 ? 0 : now.indexOf(was[j]) + 1, 0, id);
        }
        set.set(order, M.stable(now));
      }
      this.apply(L, set, { by: s.mid, sid: s.sid, pid: msg.pid, conflicts, denied, extra: [...keep], added: Object.keys(ch).filter(k => ch[k].b === null) });
    }

    // 바뀐 조각을 작업본에 넣고 같은 브랜치 사람들에게 돌린다. blame을 주면 그것을, 아니면 by가 고친 것으로 적는다
    apply(L, set, { by, sid = null, pid = null, conflicts = [], denied = {}, extra = [], added = [], blame = null }) {
      const state = new Map(L.units);
      for (const [k, v] of set) state.set(k, v);
      for (const [k, v] of M.normalize(state, added)) set.set(k, v);
      const v = {}, bl = {}, t = Math.floor(this.now() / 1000);
      for (const [k, x] of set) {
        const nv = nn(x), ov = nn(L.units.get(k));
        if (ov === nv) { v[k] = sameText(ov); continue; }
        v[k] = U.diff(ov, nv);
        if (ov !== null && ov.length < 4e6) {
          const key = L.br + '|' + k, o = this.old.get(key) || [];
          o.unshift({ h: this.hash(key, ov), v: ov });
          o.length = Math.min(o.length, ov.length > 2e5 ? 3 : 12);
          this.old.set(key, o);
        }
        const was = L.bl.get(k) || {};
        L.set(k, nv);
        if (nv === null) continue;
        let b = blame && blame.get(k);
        if (!b) {
          b = {};
          if (M3.isTree(k)) {
            const { hit, gone } = M3.delta(k, ov, nv);
            b = { ...was };
            for (const id of gone) delete b[id];
            for (const id of hit) b[id] = [by, t];
          }
          // '*' 처음 만든 사람(따로 안 적힌 블록은 이 사람 것), '!' 이 조각을 마지막으로 고친 사람
          b['*'] = was['*'] || [by, t]; b['!'] = [by, t];
        }
        L.setBlame(k, b); bl[k] = blameDiff(was, b, [by, t]);
      }
      for (const k of extra) if (!(k in v)) v[k] = sameText(nn(L.units.get(k)));
      const seq = this.seq(L.br) + 1;
      this.seqs.set(L.br, seq);
      const msg = { t: 'upd', br: L.br, seq, n: this.tick(L), at: L.t, by, v, bl };
      for (const s of [...this.sessions.values()]) if (s.br === L.br) this.send(s.sid, s.sid === sid ? { ...msg, pid, cf: conflicts, dn: denied } : msg);
      this.repo.saveSoon(L.br);
    }
    replace(L, units, bl, opt) {
      const set = new Map();
      for (const k of new Set([...L.units.keys(), ...units.keys()])) if (nn(L.units.get(k)) !== nn(units.get(k))) set.set(k, nn(units.get(k)));
      if (set.size) this.apply(L, set, { ...opt, blame: bl });
      return set;
    }

    // ── 저장소 일 ──
    need(s, lv, what) { const r = this.role(s.mid); if (r.level < lv) fail(`${what}: ${lv >= 2 ? '관리자' : '편집'} 권한이 있어야 해요.`); return r; }
    newCommits(list) { if (list.length) this.all({ t: 'commits', list }, s => s.sid !== 'local'); }
    // 커밋이 생겼다: 그 브랜치에 있는 사람에게는 새 머리만, 다른 사람에게는 작업본까지
    heads(list, L) {
      this.all({ t: 'head', br: L.br, head: L.head, vv: { ...L.vv }, at: L.t, list }, s => s.br === L.br);
      const w = this.repo.wip(L.br);
      this.all({ t: 'wip', br: L.br, w, list }, s => s.br !== L.br);
    }
    autoCommit(br) { if (!this.repo.lives.has(br) || !this.repo.dirty(br)) return null; const c = this.repo.commit(br, { auto: true }); this.heads([c], this.repo.lives.get(br)); return c; }
    commit(L, opt) { this.tick(L); const c = this.repo.commit(L.br, { t: this.now(), ...opt }); this.heads([c], L); return c; }
    async liveOr(br) { if (!this.repo.branches().some(b => b.name === br)) fail(`'${br}' 브랜치가 없어요.`); return await this.repo.live(br) || fail(`'${br}' 작품을 읽지 못했어요.`); }
    async rec(s, k, d) { if (!await this.addRecs([{ k, d, t: this.repo.clock(k), by: s.mid }])) fail('기록하지 못했어요. 글이 너무 길거나 컴퓨터 날짜가 맞지 않을 수 있어요.'); }
    async addRecs(list) {
      const ok = await I.takeRecs(this.team, this.repo, list);
      if (!ok.length) return 0;
      await this.refresh();
      this.all({ t: 'recs', list: ok });
      for (const s of [...this.sessions.values()]) if (this.role(s.mid).level < 0) { if (s.sid === 'local') setTimeout(() => this.send('local', { t: 'kicked' }), 200); else this.send(s.sid, { t: 'kicked' }); this.leave(s.sid); }
      return ok.length;
    }
    // 팀장·관리자가 서명해 보낸 기록(초대·권한·설정)
    async do_rec(s, { list }) { if (!await this.addRecs((Array.isArray(list) ? list : []).filter(r => r && typeof r.k === 'string' && I.needsSig(r.k)))) fail('권한이 없거나 이미 바뀐 설정이에요.'); return true; }

    async do_commit(s, { br, m }) {
      const r = this.need(s, 1, '커밋'), L = await this.liveOr(br);
      if (!this.repo.dirty(br)) fail('마지막 커밋 뒤로 바뀐 것이 없어요.');
      return this.commit(L, { a: s.mid, n: r.name, m: String(m || '').trim().slice(0, 300) || '작품 저장' }).id;
    }
    async do_branch(s, { name, from, commit }) {
      this.need(s, 1, '브랜치 만들기');
      name = String(name || '').trim();
      if (!BR.test(name)) fail('브랜치 이름은 1~40자이고, /로 시작하거나 # | 를 쓸 수 없어요.');
      if (this.repo.branches().some(b => b.name === name)) fail('같은 이름의 브랜치가 있어요.');
      let head = commit;
      if (!head) { await this.liveOr(from); this.autoCommit(from); head = this.repo.headOf(from); }
      if (!this.repo.commits.has(head)) fail('그 커밋이 없어요.');
      // 지웠던 이름을 다시 쓰면 옛 작업본보다 새것이어야 한다
      const w = { head, vv: { ...(this.repo.wip(name)?.vv || {}), ['b' + U.rid(4)]: 1 }, t: this.now(), ch: {} };
      this.seqs.delete(name);
      this.repo.setWip(name, w);
      this.all({ t: 'wip', br: name, w, list: [] });
      await this.rec(s, 'b/' + name, { by: s.mid, from: from || '', t: this.now() });
      return name;
    }
    async do_delBranch(s, { name }) {
      const b = this.repo.recs.get('b/' + name);
      if (!b || !b.d || b.d.del) fail('그 브랜치가 없어요.');
      if (name === 'main') fail('main은 지울 수 없어요.');
      if (b.d.by !== s.mid) this.need(s, 2, '남의 브랜치 지우기'); else this.need(s, 1, '브랜치 지우기');
      if ([...this.sessions.values()].some(x => x.br === name)) fail('지금 그 브랜치를 보고 있는 사람이 있어요.');
      if (await this.repo.live(name)) this.autoCommit(name);
      await this.rec(s, 'b/' + name, { ...b.d, del: true });
      return true;
    }
    async do_protect(s, { name, on }) { this.need(s, 2, '브랜치 보호'); const b = this.repo.recs.get('b/' + name) || fail('그 브랜치가 없어요.'); await this.rec(s, 'b/' + name, { ...b.d, protect: !!on }); return true; }
    async do_lock(s, { br, target, on, note }) {
      const r = this.need(s, 1, '잠그기');
      target = String(target || '');
      if (!LOCK.test(target)) fail('잠글 수 없는 대상이에요.');
      await this.liveOr(br);
      const key = `l/${br}/${target}`, cur = this.repo.recs.get(key)?.d;
      if (!on) { if (cur && cur.by !== s.mid) this.need(s, 2, '남이 건 잠금 풀기'); await this.rec(s, key, null); return true; }
      if (cur && cur.by !== s.mid) fail('이미 다른 사람이 잠갔어요.');
      if (r.scope && !r.scope.objs.some(o => target === 'obj:' + o || target.startsWith(`blk:code:${o}#`))) fail(REASON.scope);
      await this.rec(s, key, { by: s.mid, t: this.now(), note: String(note || '').slice(0, 60) });
      return true;
    }

    // L에 theirs 커밋을 합친다. force면 겹친 곳은 지금 작품 쪽을 남기고 끝까지 간다. 고를 것이 남으면 아무것도 바꾸지 않고 목록만 돌려준다
    async mergeInto(L, theirs, picks, force, mid = null) {
      const bt = this.repo.tree(this.repo.lca(L.head, theirs)), tt = this.repo.tree(theirs);
      const [B, T, TB] = await Promise.all([this.repo.unitsOf(bt), this.repo.unitsOf(tt), this.repo.blameOf(tt)]);
      const r = M3.mergeAll(B, L.units, T, picks);
      if (!force && r.conflicts.some(c => !c.picked)) return r;
      const bl = new Map();
      for (const [k, v] of r.units) {
        const a = L.bl.get(k), b = TB.get(k);
        if (v === L.units.get(k)) { if (a) bl.set(k, a); continue; }
        if (v === T.get(k)) { if (b) bl.set(k, b); continue; }
        const o = { ...(a || {}) };
        for (const [id, x] of Object.entries(b || {})) if (!o[id] || (id !== '*' && x[1] > o[id][1])) o[id] = x;
        if (M3.isTree(k)) { const ids = M3.ownIndex(k, v); for (const id of Object.keys(o)) if (id !== '*' && id !== '!' && !ids.has(id)) delete o[id]; }
        bl.set(k, o);
      }
      if (mid) this.checkLocks(mid, L, r.units);
      this.replace(L, r.units, bl, { by: mid || 'sync' });
      return r;
    }
    checkLocks(mid, L, units) {
      const locks = this.locks(L.br), hit = l => fail(`${this.role(l.by).name}님이 잠근 부분이 바뀌게 돼요. 잠금을 푼 뒤 다시 해 주세요.`);
      for (const l of locks) {
        if (l.by === mid) continue;
        const keys = l.target.startsWith('obj:') ? [l.target, 'code:' + l.target.slice(4)] : l.target.startsWith('func:') ? [l.target] : [];
        if (keys.some(k => nn(units.get(k)) !== nn(L.units.get(k)))) hit(l);
        const b = /^blk:(.+)#[^#]+$/.exec(l.target);
        if (b && this.hitsBlockLock(mid, b[1], nn(L.units.get(b[1])), nn(units.get(b[1])), [l])) hit(l);
      }
    }
    // 올린 사람 말고, 편집 권한이 있는 사람의 검토만 센다. 승인은 그때 본 커밋에만 통한다
    reviews(id, pr, head) {
      const out = { ok: [], no: [], stale: [] };
      for (const [k, r] of this.repo.recs) {
        if (!k.startsWith('v/' + id + '/') || !r.d || r.by === pr.by || this.role(r.by).level < 1) continue;
        if (r.d.v === 'no') out.no.push(r.by); else if (r.d.v === 'ok') (r.d.head === head ? out.ok : out.stale).push(r.by);
      }
      return out;
    }
    async do_merge(s, { from, to, picks, pr }) {
      const role = this.need(s, 1, '병합');
      if (role.scope) fail('맡은 오브젝트만 고칠 수 있는 사람은 병합할 수 없어요. PR을 올려 주세요.');
      if (from === to) fail('같은 브랜치예요.');
      const S = await this.liveOr(from), L = await this.liveOr(to);
      const P = pr && this.repo.recs.get('p/' + pr)?.d;
      if (pr && (!P || P.state !== 'open')) fail('열려 있는 PR이 아니에요.');
      if (P && (P.from !== from || P.to !== to)) fail('PR의 브랜치와 달라요.');
      this.autoCommit(from);
      const theirs = S.head;
      if (role.level < 2) {
        if (!P && this.repo.recs.get('b/' + to)?.d.protect) fail(`'${to}'은(는) 보호된 브랜치라 PR로만 합칠 수 있어요.`);
        if (P) {
          const want = this.repo.recs.get('s')?.d.approvals ?? 1, a = this.reviews(pr, P, theirs);
          if (a.no.length) fail('수정 요청이 남아 있어요.');
          if (a.ok.length < want) fail(`승인이 ${want}명 필요해요(지금 ${a.ok.length}명).${a.stale.length ? ' 승인 뒤에 새로 고쳐서 다시 승인받아야 해요.' : ''}`);
        }
      }
      const close = c => P && this.rec(s, 'p/' + pr, { ...P, state: 'merged', done: s.mid, at: this.now(), commit: c });
      if (this.repo.isAncestor(theirs, L.head)) { await close(L.head); return { already: true }; }
      this.autoCommit(to);
      const r = await this.mergeInto(L, theirs, picks || {}, false, s.mid);
      if (r.conflicts.some(c => !c.picked)) return { conflicts: r.conflicts, from: theirs, to: L.head };
      const c = this.commit(L, { a: s.mid, n: role.name, m: P ? `PR 병합: ${P.title}` : `'${from}' 병합`, p2: theirs });
      await close(c.id);
      return { ok: true, commit: c.id };
    }
    // rescue: 작품이 안 열려서 되돌리는 것. 그때는 잠금을 풀 화면도 없으므로 관리자는 잠금과 상관없이 되돌린다
    async do_restore(s, { br, commit, objs, rescue }) {
      const role = this.need(s, 1, '되돌리기'), L = await this.liveOr(br);
      if (role.level < 2 && this.repo.recs.get('b/' + br)?.d.protect) fail(REASON.protected);
      if (role.scope && !(objs && objs.every(o => role.scope.objs.includes(o)))) fail(REASON.scope);
      const c = this.repo.commits.get(commit) || fail('그 커밋이 없어요.');
      const tree = this.repo.tree(commit), keys = objs && new Set(objs.flatMap(id => ['obj:' + id, 'code:' + id]));
      if (objs && !objs.some(o => tree.has('obj:' + o))) fail('그 커밋에는 이 오브젝트가 없어요.');
      const [units, bl] = await Promise.all([this.repo.unitsOf(tree, keys), this.repo.blameOf(tree, keys)]);
      if (keys) {
        for (const [k, v] of L.units) if (!keys.has(k)) { units.set(k, v); if (L.bl.has(k)) bl.set(k, L.bl.get(k)); }
        M.normalize(units);
        for (const [k, v] of units) if (v == null) units.delete(k);
      }
      if (!rescue || role.level < 2) this.checkLocks(s.mid, L, units);
      this.autoCommit(br);
      if (!this.replace(L, units, bl, { by: s.mid }).size) fail('지금 작품과 같아요.');
      return this.commit(L, { a: s.mid, n: role.name, m: `되돌리기: ${c.m.replace(/^(되돌리기: )+/, '').slice(0, 280)}${objs ? ' (오브젝트만)' : ''}` }).id;
    }

    async do_prOpen(s, { title, body, from, to }) {
      this.need(s, 1, 'PR 올리기');
      if (from === to) fail('같은 브랜치예요.');
      await this.liveOr(from); await this.liveOr(to);
      for (const [k, r] of this.repo.recs) if (k.startsWith('p/') && r.d.state === 'open' && r.d.from === from && r.d.to === to) fail('같은 브랜치로 이미 열린 PR이 있어요.');
      this.autoCommit(from);
      if (this.repo.isAncestor(this.repo.headOf(from), this.repo.headOf(to))) fail('합칠 변경이 없어요.');
      const id = U.rid(6);
      await this.rec(s, 'p/' + id, { title: String(title || '').trim().slice(0, 100) || `${from} → ${to}`, body: String(body || '').slice(0, 4000), from, to, by: s.mid, t: this.now(), state: 'open' });
      return id;
    }
    pr(id) { return this.repo.recs.get('p/' + id)?.d || fail('그 PR이 없어요.'); }
    async do_prClose(s, { id }) { const p = this.pr(id); this.need(s, p.by === s.mid ? 1 : 2, 'PR 닫기'); if (p.state !== 'open') fail('이미 닫혔어요.'); await this.rec(s, 'p/' + id, { ...p, state: 'closed', at: this.now() }); return true; }
    async do_prReview(s, { id, v }) {
      this.need(s, 1, '검토');
      const p = this.pr(id);
      if (p.state !== 'open') fail('이미 닫혔어요.');
      if (p.by === s.mid) fail('내가 올린 PR은 다른 사람이 검토해야 해요.');
      await this.liveOr(p.from); this.autoCommit(p.from);
      await this.rec(s, `v/${id}/${s.mid}`, { v: v === 'ok' || v === 'no' ? v : 'none', head: this.repo.headOf(p.from), t: this.now() });
      return true;
    }
    async do_prComment(s, { id, text }) { this.pr(id); text = String(text || '').trim(); if (!text) fail('내용을 적어 주세요.'); await this.rec(s, `q/${id}/${U.rid(6)}`, { text: text.slice(0, 2000), t: this.now(), by: s.mid }); return true; }

    // 다른 브랜치에 있는 사람에게도 작업본을 나눠 둔다(중계가 갑자기 꺼져도 남게)
    pushWips() {
      for (const br of this.repo.lives.keys()) {
        const w = this.repo.wip(br), tag = M.stable(w.vv) + w.head;
        if (this.sentWip.get(br) === tag) continue;
        this.sentWip.set(br, tag);
        this.all({ t: 'wip', br, w, list: [] }, s => s.br !== br && s.sid !== 'local');
      }
    }
  }
  return { Host, REASON, LOCK };
});
