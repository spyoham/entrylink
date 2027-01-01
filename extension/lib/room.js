// 만든 파일: server/src를 묶은 것(server/browser.mjs). 여기서 고치지 말고 npm run pack으로 다시 만든다
(() => {
  // global:EtUtil
  var EtUtil_default = globalThis.EtUtil;

  // global:EtIdent
  var EtIdent_default = globalThis.EtIdent;

  // global:EtRepo
  var EtRepo_default = globalThis.EtRepo;

  // global:ErcMerge
  var ErcMerge_default = globalThis.ErcMerge;

  // global:EtMerge
  var EtMerge_default = globalThis.EtMerge;

  // src/live.js
  var Part = class {
    constructor() {
      this.n = /* @__PURE__ */ new Map();
      this.v = /* @__PURE__ */ new Map();
    }
    // n: 있는 것 모두와 그 길이, v: 불러온 것
    has(k) {
      return this.n.has(k);
    }
    keys() {
      return this.n.keys();
    }
    get size() {
      return this.n.size;
    }
    get(k) {
      if (!this.n.has(k)) return void 0;
      const v = this.v.get(k);
      if (v === void 0) throw new Error("불러오지 않은 조각을 읽음");
      return v;
    }
    set(k, v, n = 0) {
      this.n.set(k, n);
      this.v.delete(k);
      this.v.set(k, v);
    }
    delete(k) {
      this.n.delete(k);
      this.v.delete(k);
    }
  };
  var Ref = class {
    constructor(h, length = 0) {
      this.h = h;
      this.length = length;
    }
  };
  var ServerLive = class _ServerLive extends EtRepo_default.Live {
    constructor(br, repo) {
      super(br);
      this.repo = repo;
      this.units = new Part();
      this.bl = new Part();
      this.quicks = /* @__PURE__ */ new Map();
    }
    static async open(repo, br) {
      const w = repo.wips.get(br);
      if (!w) return null;
      const L = new _ServerLive(br, repo), t = repo.treeOf(w.head, w.ch), len = await L.lengths([...t.values()].map((e) => e[0]));
      Object.assign(L, { head: w.head, t: w.t, seq: w.s || 0, touched: new Set(Object.keys(w.ch)) });
      for (const [k, [h, b]] of t) {
        const n = len.get(h);
        if (n === void 0) throw new Error("작품 조각이 저장소에 없음");
        L.units.n.set(k, n);
        L.hs.set(k, h);
        L.size += n;
        if (b) {
          L.bl.n.set(k, 0);
          L.blh.set(k, b);
        }
      }
      repo.lives.set(br, L);
      return L;
    }
    // 아직 안 쓴 것은 기억에서, 나머지는 저장소에서 길이만
    async lengths(hs) {
      const out = /* @__PURE__ */ new Map(), far = [];
      for (const h of new Set(hs)) {
        const v = this.repo.unsaved(h);
        if (v !== void 0) out.set(h, v.length);
        else far.push(h);
      }
      for (const [h, n] of this.repo.store.sizes(far)) out.set(h, n);
      return out;
    }
    set(k, v) {
      this.size += (v == null ? 0 : v.length) - (this.units.n.get(k) || 0);
      if (v == null) {
        this.units.delete(k);
        this.bl.delete(k);
        this.blh.delete(k);
      } else this.units.set(k, v, v.length);
      this.hs.delete(k);
      this.quicks.delete(k);
      this.touched.add(k);
    }
    // 글을 들지 않고 저장소의 글을 가리키게만 바꾼다. b: blame의 이름표
    point(k, ref, b) {
      this.size += ref.length - (this.units.n.get(k) || 0);
      this.units.n.set(k, ref.length);
      this.units.v.delete(k);
      this.hs.set(k, ref.h);
      this.quicks.delete(k);
      this.touched.add(k);
      this.bl.n.set(k, 0);
      this.bl.v.delete(k);
      this.blh.set(k, b.h);
    }
    quick(k) {
      let h = this.quicks.get(k);
      if (h === void 0) this.quicks.set(k, h = EtUtil_default.quick(this.units.get(k)));
      return h;
    }
    // 이 조각들의 글과 blame을 읽을 수 있게 한다
    async hold(keys) {
      const need = [], nb = [];
      for (const k of new Set(keys)) {
        if (this.units.n.has(k)) {
          const v = this.units.v.get(k);
          if (v === void 0) need.push(k);
          else {
            this.units.v.delete(k);
            this.units.v.set(k, v);
          }
        }
        if (this.bl.n.has(k) && !this.bl.v.has(k)) nb.push(k);
      }
      if (!need.length && !nb.length) return;
      const got = await this.repo.localBlobs([...need.map((k) => this.hs.get(k)), ...nb.map((k) => this.blh.get(k))]);
      for (const k of need) {
        const v = got.get(this.hs.get(k));
        if (v === void 0) throw new Error("작품 조각을 못 읽음");
        this.units.v.set(k, v);
      }
      for (const k of nb) {
        const v = got.get(this.blh.get(k));
        if (v === void 0) throw new Error("blame을 못 읽음");
        this.bl.v.set(k, JSON.parse(v));
      }
    }
    // 들고 있는 글이 max를 넘으면 오래 안 쓴 것부터 내려놓는다. 저장소에 아직 없는 글은 내려놓을 수 없다. 돌려주는 값: 그런 글의 양
    trim(max) {
      let n = 0, stuck = 0;
      for (const v of this.units.v.values()) n += v.length;
      if (n > max) for (const [k, v] of this.units.v) {
        if (n <= max) break;
        if (!this.hs.has(k)) {
          stuck += v.length;
          continue;
        }
        this.units.v.delete(k);
        n -= v.length;
        if (this.blh.has(k)) this.bl.v.delete(k);
      }
      return stuck;
    }
  };

  // src/host.js
  var nn = (v) => v === void 0 ? null : v;
  var { BR, LEVEL, LOCK, REASON } = EtIdent_default;
  var Refuse = class extends Error {
  };
  var fail = (m) => {
    throw new Refuse(m);
  };
  var ORDERS = [["objOrder", "obj:"], ["varOrder", "var:"], ["funcOrder", "func:"], ["msgOrder", "msg:"], ["sceneOrder", "scene:"], ["tableOrder", "table:"]];
  var flawOf = (k, was, m) => {
    const f = EtRepo_default.check(k, m);
    return f === "shape" && was !== null && EtRepo_default.check(k, was) === "shape" && likeUnit(was, m) ? null : f;
  };
  var likeUnit = (a, b) => {
    try {
      const x = JSON.parse(a), y = JSON.parse(b);
      return !!x && !!y && typeof x === "object" && typeof y === "object" && Array.isArray(x) === Array.isArray(y) && String(x.id) === String(y.id);
    } catch {
      return false;
    }
  };
  var weight = (d) => typeof d === "string" ? d.length : d ? d[2].length : 0;
  var sameText = (n) => n === void 0 ? null : [n, 0, ""];
  var ORDER_KEYS = ORDERS.map((x) => x[0]);
  var text = (v, n) => (typeof v === "string" ? v : "").trim().slice(0, n);
  var DAY = 864e5;
  var ID = /^[0-9a-f]{12}$/;
  var ASKS = /* @__PURE__ */ new Set(["init", "up", "sync", "commits", "blobs", "wip", "commit", "branch", "delBranch", "protect", "lock", "merge", "restore", "prOpen", "prClose", "prReview", "prComment", "invite", "revoke", "setRole", "setApprovals", "device", "devices", "delTeam"]);
  var READS = /* @__PURE__ */ new Set(["commits", "blobs"]);
  function blameDiff(was, b, w) {
    const o = { w, i: [], s: {}, d: [] };
    for (const id in b) {
      const x = b[id], y = was[id];
      if (y && y[0] === x[0] && y[1] === x[1]) continue;
      if (x[0] === w[0] && x[1] === w[1]) o.i.push(id);
      else o.s[id] = x;
    }
    for (const id in was) if (!(id in b)) o.d.push(id);
    return o;
  }
  var Host = class {
    // io: send(세션, 말), all(말, 거르는 함수), sessions() → [{ sid, mid, cid, key, br, where }], set(세션, 고칠 것), journal(변경),
    //     kick(거르는 함수, 닫힘 번호), erase(), full() → 저장 공간이 찼는가, done() → 한 가지 일이 끝남(저장할 때)
    constructor({ repo, io, limits, now = Date.now, log = () => {
    } }) {
      Object.assign(this, { repo, io, limits, now, log });
      this.old = /* @__PURE__ */ new Map();
      this.oldSize = 0;
      this.pids = new Map(repo.extra.get("pids") || []);
      this.q = Promise.resolve();
      this.waiting = 0;
      this.late = /* @__PURE__ */ new Map();
      this.refresh();
    }
    // 저장소를 연 뒤: 일지에 있는 변경을 브랜치별로 모아 두었다가 그 브랜치를 열 때 넣는다
    replay(journal) {
      for (const e of journal) {
        if (!(e.s > (this.repo.wips.get(e.br)?.s || 0))) continue;
        if (!this.late.has(e.br)) this.late.set(e.br, /* @__PURE__ */ new Map());
        this.late.get(e.br).set(e.s, e);
        if (e.c) this.pids.set(e.c, e.p);
      }
    }
    // 고치는 일은 하나씩 차례로 한다(중간에 기다림이 있어도 섞이지 않게)
    run(fn) {
      if (this.waiting > 400) return Promise.reject(new Refuse("서버가 바빠요. 잠시 뒤 다시 해 주세요."));
      this.waiting++;
      const p = this.q.then(() => {
        if (this.stopped) throw new Refuse("다시 이어지는 중이에요.");
        return fn();
      });
      this.q = p.catch(() => {
      }).then(() => {
        this.waiting--;
        if (!this.stopped) {
          this.sweep();
          this.io.done();
        }
      });
      return p;
    }
    refresh() {
      this.roster = EtIdent_default.roster(this.repo.recs);
    }
    role(mid) {
      return this.roster.get(mid) || EtIdent_default.NOBODY;
    }
    all(msg, f = () => true) {
      this.io.all(msg, f);
    }
    // ── 브랜치 열기·저장 ──
    has(br) {
      return typeof br === "string" && BR.test(br) && this.repo.branches().some((b) => b.name === br);
    }
    async live(br) {
      const was = this.repo.lives.get(br), L = was || await ServerLive.open(this.repo, br);
      if (!L || was) return L;
      L.saved = L.seq;
      const late = this.late.get(br);
      while (late && late.has(L.seq + 1)) {
        const e = late.get(L.seq + 1);
        await L.hold([...Object.keys(e.v), ...Object.keys(e.bl)]);
        L.take(e.v, e.bl);
        L.seq = e.s;
        L.t = e.t;
      }
      L.dirty = L.touched.size > 0;
      return L;
    }
    async liveOr(br) {
      if (!this.has(br)) fail(`'${text(br, 40)}' 브랜치가 없어요.`);
      return await this.live(br) || fail(`'${br}' 작품을 읽지 못했어요.`);
    }
    save(br) {
      const L = this.repo.lives.get(br);
      if (L && L.saved !== L.seq) {
        this.repo.saveWip(br);
        L.saved = L.seq;
      }
      if (L) this.late.delete(br);
      return this.repo.wips.get(br);
    }
    // 일지를 비울 수 있게 모든 작업본을 저장한다
    async compact() {
      for (const br of /* @__PURE__ */ new Set([...this.late.keys(), ...this.repo.lives.keys()])) {
        await this.live(br);
        this.save(br);
      }
      this.savePids();
    }
    // 아무도 안 보는 브랜치는 저장하고 기억에서 뺀다
    sweep() {
      for (const br of [...this.repo.lives.keys()]) {
        if (this.io.sessions().some((s) => s.br === br)) {
          const L = this.repo.lives.get(br);
          const { held } = this.limits;
          if (L.trim(held) > held) {
            this.save(br);
            L.trim(held);
          }
          continue;
        }
        if (Object.keys(this.save(br)?.ch || {}).length > 500 && this.repo.entries < this.limits.entries) this.autoCommit(br);
        this.drop(br);
      }
    }
    drop(br) {
      this.repo.lives.delete(br);
      for (const k of [...this.old.keys()]) if (k.startsWith(br + "|")) this.forget(k);
    }
    people() {
      return this.io.sessions().map((s) => ({ sid: s.sid, mid: s.mid, br: s.br, where: s.where }));
    }
    // ── 물음에 답하기 ──
    ask(s, m, a) {
      if (!ASKS.has(m)) return Promise.reject(new Refuse("모르는 요청이에요. 확장을 새 판으로 바꿔 주세요."));
      a = a && typeof a === "object" ? a : {};
      const go = async () => {
        if (this.role(s.mid).level < 0) fail("이 팀의 팀원이 아니에요.");
        return this["do_" + m](s, a);
      };
      return READS.has(m) ? go() : this.run(go);
    }
    mine(s, r) {
      return !r.k.startsWith("i/") || this.role(s.mid).level >= 2;
    }
    // 초대장 목록은 관리자에게만
    async do_sync(s) {
      const heads = {};
      for (const { name } of this.repo.branches()) {
        const L = this.repo.lives.get(name), w = this.repo.wips.get(name);
        if (L || w) heads[name] = [L ? L.head : w.head, L ? +L.dirty : +(this.late.has(name) || Object.keys(w.ch).length > 0)];
      }
      return { recs: [...this.repo.recs.values()].filter((r) => this.mine(s, r)), cids: [...this.repo.commits.keys()], heads };
    }
    async do_commits(s, { ids }) {
      const out = [];
      let n = 0;
      for (const id of Array.isArray(ids) ? ids.slice(0, 300) : []) {
        const it = typeof id === "string" && this.repo.commits.get(id);
        if (!it) continue;
        const c = { ...it };
        out.push(c);
        n += 200 + Object.keys(c.ch).length * 80;
        if (n > 4e5) break;
      }
      return out;
    }
    // 한 번에 조금씩만 준다. 큰 작품을 40명이 한꺼번에 받아도 서버 기억 공간이 넘치지 않게(다음 것은 받는 쪽이 다시 묻는다)
    async do_blobs(s, { hs }) {
      const want = (Array.isArray(hs) ? hs.slice(0, 400) : []).filter((h) => typeof h === "string" && EtRepo_default.HASH.test(h)), out = {};
      const len = this.repo.store.sizes(want), pick = [];
      let n = 0;
      for (const h of want) {
        const x = len.get(h) ?? this.repo.unsaved(h)?.length;
        if (x === void 0 || n && n + x > 6e5) continue;
        pick.push(h);
        n += x;
      }
      this.io.cost(s, n);
      for (const [h, v] of await this.repo.localBlobs(pick)) out[h] = v;
      return out;
    }
    async do_wip(s, { br }) {
      await this.liveOr(br);
      const { head, t, ch } = this.save(br);
      return { head, t, ch };
    }
    // 큰 글은 미리 조각으로 올려 두고 이름표로 가리킨다
    async do_up(s, { vs }) {
      this.need(s, 1, "올리기");
      this.room(s);
      if (!Array.isArray(vs) || vs.length > 1e3 || !vs.every((v) => typeof v === "string" && v.length <= this.limits.unit)) fail("올릴 수 없는 내용이에요.");
      const n = vs.reduce((a, v) => a + v.length, 0);
      this.spend(s, vs.length, n);
      this.io.cost(s, n);
      const hs = vs.map((v) => this.repo.putBlob(v));
      if (this.repo.unwritten() > this.limits.heavy) await this.io.drain();
      return hs;
    }
    // 새 팀의 첫 작품
    async do_init(s, { u }) {
      this.need(s, 3, "첫 작품 올리기");
      if (this.repo.recs.has("b/main")) fail("이미 작품이 있어요.");
      const list = Object.entries(u && typeof u === "object" ? u : {});
      if (!list.length || list.length > this.limits.units || !list.every(([k, h]) => EtRepo_default.goodKey(k) && typeof h === "string" && EtRepo_default.HASH.test(h))) fail("작품을 읽지 못했어요.");
      const len = await new ServerLive("", this.repo).lengths(list.map((x) => x[1])), t = this.now(), first = this.repo.putBlob(ErcMerge_default.stable({ "*": [s.mid, Math.floor(t / 1e3)] })), ch = {};
      let n = 0;
      for (const [k, h] of list) {
        if (!len.has(h)) fail("작품 조각이 다 올라오지 않았어요. 다시 해 주세요.");
        n += len.get(h);
        ch[k] = [h, first];
      }
      if (n > this.limits.project) fail(REASON.big);
      for (let i = 0; i < list.length; ) {
        const part = [];
        for (let m = 0; i < list.length && (!part.length || m + len.get(list[i][1]) < 2e6); i++) {
          part.push(list[i][1]);
          m += len.get(list[i][1]);
        }
        const got = await this.repo.localBlobs(part);
        for (const [k, h] of list.slice(i - part.length, i)) {
          const flaw = EtRepo_default.check(k, got.get(h));
          if (flaw && flaw !== "shape") fail(flaw === "url" ? REASON.url : "작품을 읽지 못했어요.");
        }
      }
      const c = { p: [], br: "main", a: s.mid, n: this.role(s.mid).name, t, m: "팀 작품 시작", ch };
      c.id = EtRepo_default.commitId(c);
      if (!this.repo.addCommits([c]).length) fail("작품을 읽지 못했어요.");
      this.repo.setWip("main", { head: c.id, t, ch: {}, s: 0 });
      this.rec("b/main", { by: s.mid, t: this.now() }, s.mid);
      return true;
    }
    // ── 실시간 편집 ──
    async hello(s, br) {
      const L = await this.liveOr(br), moved = s.br !== br;
      this.io.set(s, { br });
      const { head, t, ch } = this.save(br);
      this.io.send(s, { t: "welcome", br, seq: L.seq, w: { head, t, ch }, lastPid: nn(this.pids.get(s.mid + "." + s.cid)), people: this.people() });
      if (moved) this.all({ t: "pr", one: { sid: s.sid, mid: s.mid, br, where: s.where } }, (o) => o.sid !== s.sid);
    }
    locks(br) {
      const pre = "l/" + br + "/", out = [];
      for (const [k, r] of this.repo.recs) if (r.d && k.startsWith(pre) && LOCK.test(k.slice(pre.length))) out.push({ ...r.d, target: k.slice(pre.length) });
      return out;
    }
    // 그 조각을 고칠 수 없는 까닭. null이면 고칠 수 있음
    deny(mid, br, k, locks = this.locks(br)) {
      const r = this.role(mid);
      if (r.level < 1) return "role";
      if (r.level < 2 && this.repo.recs.get("b/" + br)?.d.protect) return "protected";
      const id = k.slice(k.indexOf(":") + 1), isObj = k.startsWith("obj:") || k.startsWith("code:");
      if (r.scope && !(isObj && r.scope.objs.includes(id))) return "scope";
      const want = isObj ? "obj:" + id : k;
      return locks.some((l) => l.target === want && l.by !== mid) ? "lock" : null;
    }
    // 남이 잠근 블록(안에 든 블록 포함)이 달라지는가. 묶음째 자리를 옮기는 것은 괜찮다
    hitsBlockLock(mid, k, before, after, locks) {
      const pre = "blk:" + k + "#";
      return locks.some((l) => {
        if (l.by === mid || !l.target.startsWith(pre)) return false;
        const id = l.target.slice(pre.length), was = EtMerge_default.subtree(k, before, id);
        return was !== null && was !== EtMerge_default.subtree(k, after, id);
      });
    }
    // 보낸 사람이 바탕으로 삼은 글을 해시로 찾는다
    find(br, k, h) {
      if (h === 0) return null;
      const L = this.repo.lives.get(br);
      if (L.units.has(k) && L.quick(k) === h) return L.units.get(k);
      for (const o of this.old.get(br + "|" + k) || []) if (o.h === h) return o.v;
      return void 0;
    }
    forget(key) {
      for (const o of this.old.get(key) || []) this.oldSize -= o.v.length;
      this.old.delete(key);
    }
    // 지나간 값을 조금 들고 있는다(늦게 온 편집의 바탕). 넘치면 오래된 것부터 버리고, 없으면 보낸 사람에게 글 전체를 다시 받는다
    keepOld(key, v, h) {
      if (v.length > this.limits.old / 4) return;
      const o = this.old.get(key) || [];
      this.old.delete(key);
      this.old.set(key, o);
      o.unshift({ h, v });
      this.oldSize += v.length;
      while (o.length > (v.length > 2e5 ? 3 : 12)) this.oldSize -= o.pop().v.length;
      for (const k of this.old.keys()) {
        if (this.oldSize <= this.limits.old) break;
        this.forget(k);
      }
    }
    async onPut(s, msg) {
      const { br } = s, pid = typeof msg.pid === "string" && msg.pid.length <= 80 ? msg.pid : null, me = s.mid + "." + s.cid;
      const list = msg.ch && typeof msg.ch === "object" ? Object.entries(msg.ch) : [];
      if (!pid || !br || msg.br !== br || !this.has(br) || list.length > this.limits.units || this.pids.get(me) === pid) return;
      const L = await this.live(br);
      if (!L) return;
      const lost = [], again = () => this.io.send(s, { t: "again", pid, keys: lost });
      const ch = {}, denied = {}, conflicts = [], keep = /* @__PURE__ */ new Set(), locks = this.locks(br), ready = /* @__PURE__ */ new Map(), t = Math.floor(this.now() / 1e3);
      const bad = (k, why = "bad") => {
        denied[k] = why;
        keep.add(k);
      };
      let todo = [];
      for (const [k, c] of list) {
        const why = !EtRepo_default.goodKey(k) || !c || typeof c !== "object" ? "bad" : this.deny(s.mid, br, k, locks);
        if (why) bad(k, why);
        else todo.push([k, c]);
      }
      const isH = (h) => typeof h === "string" && EtRepo_default.HASH.test(h), named = (c) => isH(c.h), hashes = (list2) => list2.flatMap(([, c]) => [c.h, c.bh]).filter(isH), far = await L.lengths(hashes(todo)), work = /* @__PURE__ */ new Map();
      let sum = 0, all = 0, sent = 0;
      for (const [k, c] of todo) {
        const was = isH(c.bh) ? far.get(c.bh) : "full" in c ? String(c.full ?? "").length : L.units.n.get(k) || 0, n = named(c) ? far.get(c.h) : c.m == null ? 0 : typeof c.m === "string" ? c.m.length : was + String(c.m[2]).length;
        if (n === void 0 || was === void 0) {
          lost.push(k);
          continue;
        }
        work.set(k, was + n);
        sum += n;
        all += was + n;
        sent += named(c) || c.m == null ? 0 : typeof c.m === "string" ? n : n - was;
      }
      if (lost.length) return again();
      if (sum > this.limits.project * 1.2) {
        for (const [k] of todo) bad(k, "big");
        todo = [];
        all = 0;
      }
      this.io.cost(s, all);
      const { heavy: lot } = this.limits, heavy = all > lot;
      let moved = 0;
      for (let i = 0; i < todo.length; ) {
        const part = [];
        for (let n = 0; i < todo.length && (!part.length || n + work.get(todo[i][0]) <= lot); i++) {
          part.push(todo[i]);
          n += work.get(todo[i][0]);
        }
        await L.hold(part.map((x) => x[0]));
        const refs = await this.repo.localBlobs(hashes(part));
        for (const [k, c] of part) {
          const b = isH(c.bh) ? refs.get(c.bh) : "full" in c ? nn(c.full) : this.find(br, k, c.b), was = nn(L.units.get(k));
          let m;
          try {
            m = named(c) ? refs.get(c.h) : EtUtil_default.patch(b, c.m);
          } catch {
            m = void 0;
          }
          if (b === void 0 || m === void 0) {
            lost.push(k);
            continue;
          }
          if (b !== null && typeof b !== "string" || m !== null && typeof m !== "string") {
            bad(k);
            continue;
          }
          if (m !== null && m.length > this.limits.unit) {
            bad(k, "big");
            continue;
          }
          const flaw = m === was ? null : flawOf(k, was, m);
          if (flaw) {
            bad(k, flaw === "shape" ? "bad" : flaw);
            continue;
          }
          if (!heavy) {
            ch[k] = { b, m };
            continue;
          }
          ch[k] = { b: b === null ? null : "", m: null, same: b === was };
          if (m === null) continue;
          if (b !== was) {
            const x = EtMerge_default.mergeUnit(k, b, was, m), odd = x.value === m || x.value === was ? null : flawOf(k, was, x.value);
            if (odd === "shape") continue;
            if (odd) {
              bad(k, odd);
              continue;
            }
            m = x.value;
            if (m === null) continue;
            if (x.conflicts.length) conflicts.push(k);
          }
          if (EtMerge_default.isTree(k) && this.hitsBlockLock(s.mid, k, was, m, locks)) {
            bad(k, "lock");
            continue;
          }
          ch[k].m = new Ref(named(c) && b === was ? c.h : this.repo.putBlob(m), m.length);
          const bb = this.blameOf(L, k, was, m, s.mid, t), d = EtUtil_default.diff(was, m);
          moved += weight(d);
          ready.set(k, { d: moved > this.limits.bulk ? null : d, bd: blameDiff(L.bl.get(k) || {}, bb, [s.mid, t]), b: new Ref(this.repo.putBlob(ErcMerge_default.stable(bb))) });
        }
        if (heavy) {
          L.trim(this.limits.held);
          if (this.repo.unwritten() > lot) await this.io.drain();
        }
      }
      if (lost.length) return again();
      if (!Object.keys(ch).length) {
        this.done(me, pid);
        this.io.send(s, { t: "deny", pid, keys: denied, cf: [] });
        return;
      }
      const cur = (k) => nn(L.units.get(k)), same = (k) => heavy ? ch[k].same : cur(k) === ch[k].b;
      const varObj = (v) => {
        try {
          const j = JSON.parse(v);
          return j && j.object != null && j.variableType !== "list" ? String(j.object) : null;
        } catch {
          return null;
        }
      };
      const gone = Object.keys(ch).filter((k) => k.startsWith("obj:") && ch[k].m === null && ch[k].b !== null), vars = /* @__PURE__ */ new Map();
      if (gone.length) {
        const ids = new Set(gone.map((k) => k.slice(4)));
        await this.scan(L, [...L.units.keys()].filter((k) => k.startsWith("var:")), (k, v) => {
          const o = varObj(v);
          if (ids.has(o)) vars.set(k, o);
        });
        if (!heavy) await L.hold([...gone.map((k) => "code:" + k.slice(4)), ...vars.keys()]);
      }
      for (const k of gone) {
        const id = k.slice(4), code = "code:" + id, group = [k, code];
        for (const [vk, o] of vars) if (o === id) group.push(vk);
        const stop2 = group.find((g) => keep.has(g)), mine = locks.filter((l) => l.target.startsWith("blk:" + code + "#"));
        if (mine.length) await L.hold([code]);
        const why = stop2 ? denied[stop2] : mine.length && this.hitsBlockLock(s.mid, code, cur(code), null, mine) ? "lock" : null;
        if (why) denied[k] = why;
        else if (group.some((g) => g in ch ? !same(g) : L.units.has(g))) conflicts.push(k);
        else continue;
        for (const g of group) if (g in ch) keep.add(g);
      }
      await L.hold([...ORDER_KEYS, ...heavy ? [] : Object.keys(ch)]);
      const set = /* @__PURE__ */ new Map();
      for (const [k, c] of Object.entries(ch)) {
        if (keep.has(k)) continue;
        if (heavy) {
          if (c.m || c.same) set.set(k, c.m);
          else {
            conflicts.push(k);
            keep.add(k);
          }
          continue;
        }
        let r = EtMerge_default.mergeUnit(k, c.b, cur(k), c.m);
        if (r.value !== cur(k) && EtMerge_default.isTree(k) && this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
          denied[k] = "lock";
          let m = c.m;
          for (const l of locks) {
            const pre = "blk:" + k + "#";
            if (m !== null && l.by !== s.mid && l.target.startsWith(pre) && this.hitsBlockLock(s.mid, k, c.b, m, [l])) m = EtMerge_default.undoThread(k, c.b, m, l.target.slice(pre.length));
          }
          r = m === null ? null : EtMerge_default.mergeUnit(k, c.b, cur(k), m);
          if (!r || this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
            keep.add(k);
            continue;
          }
        }
        if (r.value !== c.m && r.value !== cur(k)) {
          const flaw = flawOf(k, cur(k), r.value);
          if (flaw === "shape") {
            conflicts.push(k);
            keep.add(k);
            continue;
          }
          if (flaw) {
            bad(k, flaw);
            continue;
          }
        }
        if (r.conflicts.length) conflicts.push(k);
        set.set(k, r.value);
      }
      let grow = 0, more = 0;
      for (const [k, v] of set) {
        grow += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0);
        more += !L.units.has(k) - (v === null);
      }
      const stop = !this.spend(s, Math.max(0, set.size - 3), sent, "quiet") ? "day" : grow <= 0 && more <= 0 ? null : L.size + grow > this.limits.project || L.units.size + more > this.limits.units ? "big" : this.io.full() ? "full" : null;
      if (stop) {
        for (const k of set.keys()) bad(k, stop);
        set.clear();
      }
      if (!set.size) {
        this.done(me, pid);
        this.io.send(s, { t: "deny", pid, keys: denied, cf: conflicts });
        return;
      }
      await this.text(set, (k) => ORDER_KEYS.includes(k));
      for (const [order, pre] of ORDERS) {
        if (!set.has(order)) continue;
        const now = JSON.parse(set.get(order) || "[]"), was = JSON.parse(cur(order) || "[]");
        for (const k of keep) {
          const id = k.slice(pre.length);
          if (!k.startsWith(pre) || !L.units.has(k) || now.includes(id)) continue;
          let j = was.indexOf(id) - 1;
          while (j >= 0 && !now.includes(was[j])) j--;
          now.splice(j < 0 ? 0 : now.indexOf(was[j]) + 1, 0, id);
        }
        set.set(order, ErcMerge_default.stable(now));
      }
      const added = Object.keys(ch).filter((k) => ch[k].b === null);
      if (moved <= this.limits.bulk) {
        await this.apply(L, set, { by: s.mid, s, pid, conflicts, denied, extra: [...keep].filter((k) => EtRepo_default.goodKey(k)), added, ready: heavy ? ready : null });
        return;
      }
      await this.normal(L, set, added);
      const bl = new Map([...ready].filter(([k]) => set.get(k) instanceof Ref).map(([k, x]) => [k, x.b]));
      await this.write(L, set, bl, s.mid, () => {
        this.done(me, pid);
        this.savePids();
      });
    }
    // 이 사람의 편집을 여기까지 처리했다. 작품을 바꾸기로 다 정해진 뒤에 적는다(도중에 멈추면 보낸 사람이 다시 보내게)
    done(me, pid) {
      this.pids.delete(me);
      this.pids.set(me, pid);
    }
    savePids() {
      this.repo.q.kv.set("pids", [...this.pids].slice(-300));
    }
    // 이 조각을 by가 고친 뒤의 blame
    blameOf(L, k, ov, nv, by, t = Math.floor(this.now() / 1e3)) {
      const was = L.bl.get(k) || {};
      let b = {};
      if (EtMerge_default.isTree(k)) {
        const { hit, gone } = EtMerge_default.delta(k, ov, nv);
        b = { ...was };
        for (const id of gone) delete b[id];
        for (const id of hit) b[id] = [by, t];
      }
      b["*"] = was["*"] || [by, t];
      b["!"] = [by, t];
      return b;
    }
    // 바뀐 조각을 작업본에 넣고 같은 브랜치 사람들에게 돌린다. blame을 주면 그것을, 아니면 by가 고친 것으로 적는다
    async apply(L, set, { by, s = null, pid = null, conflicts = [], denied = {}, extra = [], added = [], blame = null, ready = null }) {
      await this.normal(L, set, added);
      await L.hold([...set].filter(([, x]) => !ready || typeof x === "string").map((x) => x[0]));
      const v = {}, bl = {}, t = Math.floor(this.now() / 1e3), todo = [];
      for (const [k, x] of set) {
        if (x instanceof Ref) {
          const p = ready.get(k);
          if (L.hs.get(k) === x.h) {
            v[k] = sameText(x.length);
            continue;
          }
          v[k] = p.d;
          bl[k] = p.bd;
          todo.push([k, null, x, p.b, 0]);
          continue;
        }
        if (ready && x === null) {
          v[k] = null;
          if (L.units.has(k)) todo.push([k, null, null, null, 0]);
          continue;
        }
        const nv = nn(x), ov = nn(L.units.get(k));
        if (ov === nv) {
          v[k] = sameText(L.units.n.get(k));
          continue;
        }
        const b = nv === null ? null : blame && blame.get(k) || this.blameOf(L, k, ov, nv, by, t);
        v[k] = EtUtil_default.diff(ov, nv);
        if (b) bl[k] = blameDiff(L.bl.get(k) || {}, b, [by, t]);
        todo.push([k, ov, nv, b, ov === null ? 0 : L.quick(k)]);
      }
      for (const k of extra) if (!(k in v)) v[k] = sameText(L.units.n.get(k));
      for (const [k, ov, nv, b, h] of todo) {
        if (nv instanceof Ref) {
          L.point(k, nv, b);
          continue;
        }
        if (ov !== null) this.keepOld(L.br + "|" + k, ov, h);
        L.set(k, nv);
        if (b) L.setBlame(k, b);
      }
      if (s) this.done(s.mid + "." + s.cid, pid);
      this.step(L, { by, v, bl }, s, s ? { pid, cf: conflicts, dn: denied } : null);
      if (!L.dirty) {
        L.dirty = true;
        this.all({ t: "head", br: L.br, head: L.head, d: 1, list: [] }, (o) => o.br !== L.br);
      }
    }
    // 차례 하나: 일지에 적고 같은 브랜치 사람들에게 보낸다. 보낸 사람(s)에게는 그 편집의 결과도 함께
    step(L, { by, v, bl }, s = null, more = null) {
      L.seq++;
      L.t = this.now();
      this.io.journal({ br: L.br, s: L.seq, t: L.t, v, bl, ...s ? { c: s.mid + "." + s.cid, p: more.pid } : {} });
      const msg = { t: "upd", br: L.br, seq: L.seq, at: L.t, by, v, bl };
      let n = 0;
      for (const x of Object.values(v)) n += weight(x);
      const to = (o) => o.br === L.br && (!s || o.sid !== s.sid);
      this.all(n > this.limits.bulk || n * this.io.sessions().filter(to).length > this.limits.mem ? { t: "redo", br: L.br } : msg, to);
      if (s) this.io.send(s, { ...msg, ...more });
    }
    // 순서 목록·장면·코드가 서로 맞게 다듬는다(lib/merge.js의 normalize). 그 판단에 쓰이는 글만 불러오고, 나머지 조각은 "있다"는 것만 알려 준다
    async normal(L, set, added) {
      const names = [...set.keys()], scene = names.some((k) => k === "sceneOrder" || k.startsWith("scene:"));
      await this.text(set, (k) => k.startsWith("obj:") || ORDER_KEYS.includes(k));
      await L.hold([...ORDER_KEYS, ...scene ? [...L.units.keys()].filter((k) => k.startsWith("obj:")) : names.filter((k) => k.startsWith("code:")).map((k) => "obj:" + k.slice(5))]);
      const state = /* @__PURE__ */ new Map();
      for (const k of L.units.keys()) state.set(k, L.units.v.get(k) ?? "?");
      for (const [k, v] of set) state.set(k, v);
      for (const [k, v] of ErcMerge_default.normalize(state, added)) set.set(k, v);
    }
    // 많은 조각을 조금씩 읽어 보기만 한다(들고 있지 않는다)
    async scan(L, keys, f) {
      for (let i = 0; i < keys.length; ) {
        const part = [];
        for (let n = 0; i < keys.length && (!part.length || n + L.units.n.get(keys[i]) < 2e6); i++) {
          part.push(keys[i]);
          n += L.units.n.get(keys[i]);
        }
        const far = part.filter((k) => !L.units.v.has(k)), got = await this.repo.localBlobs(far.map((k) => L.hs.get(k)));
        for (const k of part) {
          const v = L.units.v.get(k) ?? got.get(L.hs.get(k));
          if (v === void 0) throw new Error("작품 조각을 못 읽음");
          f(k, v);
        }
      }
    }
    // set에서 이름표로만 가리킨 것을 글로 바꾼다
    async text(set, f = () => true) {
      const want = [...set].filter(([k, v]) => v instanceof Ref && f(k));
      if (!want.length) return;
      const got = await this.repo.localBlobs(want.map((x) => x[1].h));
      for (const [k, r] of want) {
        const v = got.get(r.h);
        if (v === void 0) throw new Error("작품 조각을 못 읽음");
        set.set(k, v);
      }
    }
    // 커밋 나무에서 온 것을 작업본에 넣는다. set: 조각 → 글 | 이름표(Ref) | null, bl: 조각 → blame | 이름표. 돌려주는 값: 그 뒤의 작업본
    // then: 바꾸기로 다 정해진 뒤 부를 것. 있으면 언제나 이름표만 바꾸는 길로 간다
    async write(L, set, bl, by, then = null) {
      let n = 0;
      for (const v of set.values()) n += v === null ? 0 : v.length;
      if (n <= this.limits.bulk && !then) {
        await this.text(set);
        const names = [...bl].filter((x) => x[1] instanceof Ref), got = await this.repo.localBlobs(names.map((x) => x[1].h));
        for (const [k, r] of names) bl.set(k, JSON.parse(got.get(r.h)));
        await this.apply(L, set, { by, blame: bl });
        return L;
      }
      const { br } = L, w = this.save(br), tree = this.repo.treeOf(w.head, w.ch), base = this.repo.tree(w.head), ch = {};
      for (const [k, v] of set) {
        if (v === null) {
          tree.delete(k);
          continue;
        }
        const b = bl.get(k);
        tree.set(k, [v instanceof Ref ? v.h : this.repo.putBlob(v), b instanceof Ref ? b.h : b ? this.repo.putBlob(ErcMerge_default.stable(b)) : 0]);
      }
      for (const k of /* @__PURE__ */ new Set([...tree.keys(), ...base.keys()])) {
        const a = tree.get(k) || null, b = base.get(k) || null;
        if (ErcMerge_default.stable(a) !== ErcMerge_default.stable(b)) ch[k] = a;
      }
      if (then) then();
      this.drop(br);
      this.late.delete(br);
      this.repo.setWip(br, { head: w.head, t: this.now(), ch, s: L.seq + 1 });
      this.all({ t: "redo", br }, (o) => o.br === br);
      return this.live(br);
    }
    // ── 저장소 일 ──
    need(s, lv, what) {
      const r = this.role(s.mid);
      if (r.level < lv) fail(`${what}: ${lv >= 3 ? "팀장" : lv >= 2 ? "관리자" : "편집"} 권한이 있어야 해요.`);
      return r;
    }
    room(s) {
      if (this.io.full()) fail("팀 저장 공간이 가득 찼어요. 서버를 올린 사람에게 알려 주세요.");
      if (this.repo.commits.size >= this.limits.commits || this.repo.entries >= this.limits.entries) fail("커밋이 너무 많아요. 지금 작품으로 새 팀을 만들어 주세요.");
      if (this.repo.recSize >= this.limits.recs) fail("팀의 기록(의견·PR·잠금)이 너무 많아요. 지금 작품으로 새 팀을 만들어 주세요.");
      if (s) this.spend(s, 0);
    }
    // 하루에 쓸 수 있는 양은 팀 모두의 것이다. 한 사람이 다 써 버리지 못하게, 보통 쓰는 것보다 훨씬 많은 양(한꺼번에 많이 올리기·바꾸기)만 사람마다 세어 막는다
    // rows: 조각·커밋 항목 수, size: 글자 수. mode 'quiet': 넘쳤을 때 오류 대신 false, 'force': 이미 한 일이라 넘쳐도 적는다
    spend(s, rows, size = 0, mode = "") {
      const d = Math.floor(this.now() / DAY), old = this.repo.extra.get("use"), use = old && old.d === d ? old : { d, m: {} }, was = use.m[s.mid] || [0, 0], lv = this.role(s.mid).level, k = lv >= 3 ? Infinity : lv >= 2 ? 5 : 1;
      const now = [was[0] + rows, was[1] + size], max = [this.limits.rows * 0.3 * k, this.limits.team * 0.25 * k];
      if (mode !== "force" && now.some((x, i) => x > max[i])) {
        if (mode === "quiet") return false;
        fail(REASON.day);
      }
      use.m[s.mid] = now;
      this.repo.extra.set("use", use);
      if (old !== use || now.some((x, i) => Math.floor(x / max[i] * 10) !== Math.floor(was[i] / max[i] * 10))) this.repo.q.kv.set("use", use);
      return true;
    }
    count(pre, f = () => true) {
      let n = 0;
      for (const [k, r] of this.repo.recs) if (k.startsWith(pre) && f(r)) n++;
      return n;
    }
    rec(k, d, by) {
      this.setRecs([{ k, d, t: this.now(), by }]);
    }
    setRecs(list) {
      for (const r of list) this.repo.setRec(r);
      if (list.some((r) => r.k.startsWith("m/"))) this.refresh();
      const open = list.filter((r) => !r.k.startsWith("i/")), hid = list.length > open.length;
      this.all({ t: "recs", list }, (s) => !hid || this.role(s.mid).level >= 2);
      if (hid && open.length) this.all({ t: "recs", list: open }, (s) => this.role(s.mid).level < 2);
    }
    // 커밋이 생겼다: 새 머리를 모두에게
    heads(list, L) {
      L.saved = L.seq;
      L.dirty = false;
      this.late.delete(L.br);
      this.all({ t: "head", br: L.br, head: L.head, at: L.t, d: 0, list });
    }
    autoCommit(br) {
      const L = this.repo.lives.get(br);
      if (!L || !this.repo.dirty(br)) return null;
      const c = this.repo.commit(br, { auto: true });
      this.heads([c], L);
      return c;
    }
    commit(L, opt, s) {
      const c = this.repo.commit(L.br, { t: this.now(), ...opt });
      this.heads([c], L);
      this.spend(s, Object.keys(c.ch).length, 0, "force");
      return c;
    }
    async do_commit(s, { br, m }) {
      const r = this.need(s, 1, "커밋"), L = await this.liveOr(br);
      this.room(s);
      if (!this.repo.dirty(br)) fail("마지막 커밋 뒤로 바뀐 것이 없어요.");
      return this.commit(L, { a: s.mid, n: r.name, m: text(m, 300) || "작품 저장" }, s).id;
    }
    async do_branch(s, { name, from, commit }) {
      this.need(s, 1, "브랜치 만들기");
      this.room(s);
      name = text(name, 100);
      if (!BR.test(name)) fail("브랜치 이름은 1~40자이고, /로 시작하거나 # | 를 쓸 수 없어요.");
      if (this.has(name)) fail("같은 이름의 브랜치가 있어요.");
      if (this.repo.branches().length >= 100 || this.count("b/") >= 1e3) fail("브랜치가 너무 많아요. 다 쓴 브랜치를 지워 주세요.");
      let head = commit;
      if (!head) {
        await this.liveOr(from);
        this.autoCommit(from);
        head = this.repo.headOf(from);
      }
      if (typeof head !== "string" || !this.repo.commits.has(head)) fail("그 커밋이 없어요.");
      this.repo.setWip(name, { head, t: this.now(), ch: {}, s: (this.repo.wips.get(name)?.s || 0) + 1 });
      this.late.delete(name);
      this.rec("b/" + name, { by: s.mid, from: this.has(from) ? from : "", t: this.now() }, s.mid);
      this.all({ t: "head", br: name, head, d: 0, list: [] });
      return name;
    }
    async do_delBranch(s, { name }) {
      if (!this.has(name)) fail("그 브랜치가 없어요.");
      const b = this.repo.recs.get("b/" + name);
      if (name === "main") fail("main은 지울 수 없어요.");
      if (b.d.by !== s.mid || b.d.protect) this.need(s, 2, b.d.protect ? "보호된 브랜치 지우기" : "남의 브랜치 지우기");
      else this.need(s, 1, "브랜치 지우기");
      if (this.io.sessions().some((x) => x.br === name)) fail("지금 그 브랜치를 보고 있는 사람이 있어요.");
      if (await this.live(name)) this.autoCommit(name);
      this.setRecs([{ k: "b/" + name, d: { ...b.d, del: true }, t: this.now(), by: s.mid }, ...this.locks(name).map((l) => ({ k: "l/" + name + "/" + l.target, d: null }))]);
      return true;
    }
    async do_protect(s, { name, on }) {
      this.need(s, 2, "브랜치 보호");
      if (!this.has(name)) fail("그 브랜치가 없어요.");
      const b = this.repo.recs.get("b/" + name);
      this.rec("b/" + name, { ...b.d, protect: on === true }, b.by);
      return true;
    }
    async do_lock(s, { br, target, on, note }) {
      const r = this.need(s, 1, "잠그기");
      if (typeof target !== "string" || !LOCK.test(target)) fail("잠글 수 없는 대상이에요.");
      if (!this.has(br)) fail("그 브랜치가 없어요.");
      const key = `l/${br}/${target}`, cur = this.repo.recs.get(key)?.d;
      if (!on) {
        if (!cur) return true;
        if (cur.by !== s.mid) this.need(s, 2, "남이 건 잠금 풀기");
        this.rec(key, null, s.mid);
        return true;
      }
      if (cur && cur.by !== s.mid) fail("이미 다른 사람이 잠갔어요.");
      if (r.scope && !r.scope.objs.some((o) => target === "obj:" + o || target.startsWith(`blk:code:${o}#`))) fail(REASON.scope);
      if (!cur && this.locks(br).length >= 300) fail("잠근 곳이 너무 많아요.");
      this.room(s);
      this.rec(key, { by: s.mid, t: this.now(), note: text(note, 60) }, s.mid);
      return true;
    }
    // L에 theirs 커밋을 합친다. 고를 것이 남으면 아무것도 바꾸지 않고 목록만 돌려준다. L은 방금 저장·커밋된 것이어야 한다(이름표가 모두 있음)
    // 한쪽만 바꾼 조각은 글을 볼 것도 없이 이름표로 정해지므로, 양쪽이 다 바꾼 조각만 불러와 합친다
    async mergeInto(L, theirs, picks, s) {
      const { mid } = s, bt = this.repo.tree(this.repo.lca(L.head, theirs)), tt = this.repo.tree(theirs), both = [], set = /* @__PURE__ */ new Map(), bl = /* @__PURE__ */ new Map(), conflicts = [];
      for (const k of /* @__PURE__ */ new Set([...bt.keys(), ...tt.keys()])) {
        const b = bt.get(k)?.[0] ?? null, m = tt.get(k)?.[0] ?? null, o = L.hs.get(k) ?? null;
        if (m === b || m === o) continue;
        if (o === b) {
          set.set(k, m && new Ref(m));
          if (m && tt.get(k)[1]) bl.set(k, new Ref(tt.get(k)[1]));
        } else both.push(k);
      }
      const len = await L.lengths(both.flatMap((k) => [bt.get(k)?.[0], tt.get(k)?.[0]]).filter(Boolean));
      let work = 0;
      for (const n2 of len.values()) work += n2;
      for (const k of both) work += L.units.n.get(k) || 0;
      this.io.cost(s, work);
      for (const k of both) {
        L.trim(this.limits.held);
        const e = tt.get(k), got = await this.repo.localBlobs([bt.get(k)?.[0], ...e || []].filter(Boolean)), B = got.get(bt.get(k)?.[0]), T = got.get(e?.[0]), tb = e && e[1] ? JSON.parse(got.get(e[1])) : null;
        await L.hold([k]);
        const r = EtMerge_default.mergeUnit(k, B, L.units.get(k), T, (id) => picks[k + "#" + id]), now = nn(L.units.get(k)), all = picks[k + "#*"];
        let v = nn(r.value);
        for (const id of r.conflicts) conflicts.push({ k, id, picked: picks[k + "#" + id] || null });
        if (v !== now && v !== T && v !== null && flawOf(k, now, v)) {
          if (!r.conflicts.includes("*")) conflicts.push({ k, id: "*", picked: all || null });
          if (!all) continue;
          v = all === "m" ? nn(T) : now;
        }
        if (v === now) continue;
        set.set(k, v);
        if (v === null) continue;
        if (v === T) {
          if (tb) bl.set(k, tb);
          continue;
        }
        const o = { ...L.bl.get(k) || {} };
        for (const [id, x] of Object.entries(tb || {})) if (!o[id] || id !== "*" && x[1] > o[id][1]) o[id] = x;
        if (EtMerge_default.isTree(k)) {
          const ids = EtMerge_default.ownIndex(k, v);
          for (const id of Object.keys(o)) if (id !== "*" && id !== "!" && !ids.has(id)) delete o[id];
        }
        bl.set(k, o);
      }
      if (conflicts.some((c) => !c.picked)) return conflicts;
      const added = [...set].filter(([k, v]) => v !== null && k.startsWith("var:") && !bt.has(k)).map((x) => x[0]), alive = (id) => {
        const x = set.get("obj:" + id);
        return x === void 0 ? L.units.has("obj:" + id) : x !== null;
      };
      for (let i = 0; i < added.length; i += 20) {
        const part = new Map(added.slice(i, i + 20).map((k) => [k, set.get(k)]));
        await this.text(part);
        for (const [k, v] of part) {
          let x = null;
          try {
            x = JSON.parse(v);
          } catch {
          }
          if (x && x.object && x.variableType !== "list" && !alive(String(x.object))) set.delete(k);
        }
      }
      if ([...set].some(([k, v]) => v === null && k.startsWith("obj:"))) await this.scan(L, [...L.units.keys()].filter((k) => k.startsWith("var:") && !bt.has(k) && !set.has(k)), (k, v) => {
        let x = null;
        try {
          x = JSON.parse(v);
        } catch {
        }
        if (x && x.object && x.variableType !== "list" && !alive(String(x.object))) set.set(k, null);
      });
      await this.normal(L, set, []);
      await this.measure(set);
      let n = L.size;
      for (const [k, v] of set) n += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0);
      if (n > this.limits.project && n > L.size) fail(REASON.big);
      await this.checkLocks(mid, L, set);
      await this.write(L, set, bl, mid);
      return conflicts;
    }
    async measure(set) {
      const refs = [...set.values()].filter((v) => v instanceof Ref), len = await new ServerLive("", this.repo).lengths(refs.map((r) => r.h));
      for (const r of refs) {
        r.length = len.get(r.h) ?? fail("작품 조각을 읽지 못했어요.");
      }
    }
    // set: 지금과 달라지는 조각들
    async checkLocks(mid, L, set) {
      const hit = (l) => fail(`${this.role(l.by).name}님이 잠근 부분이 바뀌게 돼요. 잠금을 푼 뒤 다시 해 주세요.`);
      for (const l of this.locks(L.br)) {
        if (l.by === mid) continue;
        const keys = l.target.startsWith("obj:") ? [l.target, "code:" + l.target.slice(4)] : l.target.startsWith("func:") ? [l.target] : [];
        if (keys.some((k) => set.has(k))) hit(l);
        const b = /^blk:(.+)#[^#]+$/.exec(l.target);
        if (!b || !set.has(b[1])) continue;
        const one = /* @__PURE__ */ new Map([[b[1], set.get(b[1])]]);
        await L.hold([b[1]]);
        await this.text(one);
        if (this.hitsBlockLock(mid, b[1], nn(L.units.get(b[1])), one.get(b[1]), [l])) hit(l);
      }
    }
    // 올린 사람 말고, 편집 권한이 있는 사람의 검토만 센다. 승인은 그때 본 커밋에만 통한다
    reviews(id, pr, head) {
      const out = { ok: [], no: [], stale: [] };
      for (const [k, r] of this.repo.recs) {
        if (!k.startsWith("v/" + id + "/") || !r.d || r.by === pr.by || this.role(r.by).level < 1) continue;
        if (r.d.v === "no") out.no.push(r.by);
        else if (r.d.v === "ok") (r.d.head === head ? out.ok : out.stale).push(r.by);
      }
      return out;
    }
    async do_merge(s, { from, to, picks, pr }) {
      const role = this.need(s, 1, "병합");
      if (role.scope) fail("맡은 오브젝트만 고칠 수 있는 사람은 병합할 수 없어요. PR을 올려 주세요.");
      if (from === to) fail("같은 브랜치예요.");
      this.room(s);
      const S = await this.liveOr(from), L = await this.liveOr(to);
      const P = pr ? this.pr(pr) : null;
      if (P && P.state !== "open") fail("열려 있는 PR이 아니에요.");
      if (P && (P.from !== from || P.to !== to)) fail("PR의 브랜치와 달라요.");
      this.autoCommit(from);
      const theirs = S.head;
      if (role.level < 2) {
        if (!P && this.repo.recs.get("b/" + to)?.d.protect) fail(`'${to}'은(는) 보호된 브랜치라 PR로만 합칠 수 있어요.`);
        if (P) {
          const want = this.repo.recs.get("s")?.d.approvals ?? 1, a = this.reviews(pr, P, theirs);
          if (a.no.length) fail("수정 요청이 남아 있어요.");
          if (a.ok.length < want) fail(`승인이 ${want}명 필요해요(지금 ${a.ok.length}명).${a.stale.length ? " 승인 뒤에 새로 고쳐서 다시 승인받아야 해요." : ""}`);
        }
      }
      const close = (c2) => P && this.rec("p/" + pr, { ...P, state: "merged", done: s.mid, at: this.now(), commit: c2 }, P.by);
      if (this.repo.isAncestor(theirs, L.head)) {
        close(L.head);
        return { already: true };
      }
      this.autoCommit(to);
      const chosen = Object.entries(picks && typeof picks === "object" ? picks : {}).filter(([k, v]) => k !== "__proto__" && (v === "t" || v === "m"));
      const cf = await this.mergeInto(L, theirs, Object.fromEntries(chosen), s);
      if (cf.some((c2) => !c2.picked)) return { conflicts: cf, from: theirs, to: L.head };
      const c = this.commit(await this.live(to), { a: s.mid, n: role.name, m: P ? `PR 병합: ${P.title}` : `'${from}' 병합`, p2: theirs }, s);
      close(c.id);
      return { ok: true, commit: c.id };
    }
    // rescue: 작품이 안 열려서 되돌리는 것. 그때는 잠금을 풀 화면도 없으므로 관리자는 잠금과 상관없이 되돌린다
    async do_restore(s, { br, commit, objs, rescue }) {
      const role = this.need(s, 1, "되돌리기"), L = await this.liveOr(br);
      this.room(s);
      if (objs != null && !(Array.isArray(objs) && objs.length && objs.length <= 500 && objs.every((o) => typeof o === "string"))) fail("되돌릴 오브젝트를 골라 주세요.");
      if (role.level < 2 && this.repo.recs.get("b/" + br)?.d.protect) fail(REASON.protected);
      if (role.scope && !(objs && objs.every((o) => role.scope.objs.includes(o)))) fail(REASON.scope);
      const c = typeof commit === "string" && this.repo.commits.get(commit) || fail("그 커밋이 없어요.");
      const tree = this.repo.tree(commit), keys = objs && new Set(objs.flatMap((id) => ["obj:" + id, "code:" + id]));
      if (objs && !objs.some((o) => tree.has("obj:" + o))) fail("그 커밋에는 이 오브젝트가 없어요.");
      this.save(br);
      const set = /* @__PURE__ */ new Map(), bl = /* @__PURE__ */ new Map();
      for (const k of /* @__PURE__ */ new Set([...L.units.keys(), ...tree.keys()])) {
        const [h, b] = tree.get(k) || [null, 0];
        if (keys && !keys.has(k) || h === (L.hs.get(k) ?? null)) continue;
        set.set(k, h && new Ref(h));
        if (h && b) bl.set(k, new Ref(b));
      }
      if (keys) await this.normal(L, set, []);
      if (!set.size) fail("지금 작품과 같아요.");
      await this.measure(set);
      this.spend(s, 0);
      if (rescue !== true || role.level < 2) await this.checkLocks(s.mid, L, set);
      this.autoCommit(br);
      return this.commit(await this.write(L, set, bl, s.mid), { a: s.mid, n: role.name, m: `되돌리기: ${c.m.replace(/^(되돌리기: )+/, "").slice(0, 280)}${objs ? " (오브젝트만)" : ""}` }, s).id;
    }
    async do_prOpen(s, { title, body, from, to }) {
      this.need(s, 1, "PR 올리기");
      this.room(s);
      if (from === to) fail("같은 브랜치예요.");
      await this.liveOr(from);
      await this.liveOr(to);
      for (const [k, r] of this.repo.recs) if (k.startsWith("p/") && r.d.state === "open" && r.d.from === from && r.d.to === to) fail("같은 브랜치로 이미 열린 PR이 있어요.");
      if (this.count("p/") >= 2e3) fail("PR이 너무 많아요.");
      this.autoCommit(from);
      if (this.repo.isAncestor(this.repo.headOf(from), this.repo.headOf(to))) fail("합칠 변경이 없어요.");
      const id = EtUtil_default.rid(6);
      this.rec("p/" + id, { title: text(title, 100) || `${from} → ${to}`, body: text(body, 4e3), from, to, by: s.mid, t: this.now(), state: "open" }, s.mid);
      return id;
    }
    pr(id) {
      return typeof id === "string" && ID.test(id) && this.repo.recs.get("p/" + id)?.d || fail("그 PR이 없어요.");
    }
    async do_prClose(s, { id }) {
      const p = this.pr(id);
      this.need(s, p.by === s.mid ? 1 : 2, "PR 닫기");
      if (p.state !== "open") fail("이미 닫혔어요.");
      this.rec("p/" + id, { ...p, state: "closed", at: this.now() }, p.by);
      return true;
    }
    // head: 검토한 사람이 본 커밋. 보는 사이에 더 고쳐졌으면 승인하지 않는다(못 본 것을 승인하지 않게)
    async do_prReview(s, { id, v, head }) {
      this.need(s, 1, "검토");
      const p = this.pr(id);
      if (p.state !== "open") fail("이미 닫혔어요.");
      if (p.by === s.mid) fail("내가 올린 PR은 다른 사람이 검토해야 해요.");
      this.room(s);
      await this.liveOr(p.from);
      this.autoCommit(p.from);
      if (v === "ok" && head !== this.repo.headOf(p.from)) fail("보는 사이에 내용이 바뀌었어요. PR을 다시 열어 본 뒤 승인해 주세요.");
      this.rec(`v/${id}/${s.mid}`, { v: v === "ok" || v === "no" ? v : "none", head: this.repo.headOf(p.from), t: this.now() }, s.mid);
      return true;
    }
    async do_prComment(s, { id, text: t }) {
      this.pr(id);
      t = text(t, 2e3);
      if (!t) fail("내용을 적어 주세요.");
      if (this.count(`q/${id}/`) >= 500 || this.count("q/", (r) => r.by === s.mid) >= 1e3) fail("의견이 너무 많아요.");
      this.room(s);
      this.rec(`q/${id}/${EtUtil_default.rid(6)}`, { text: t, t: this.now(), by: s.mid }, s.mid);
      return true;
    }
    // ── 팀원 ── 초대장과 기기 링크의 비밀(토큰)은 만든 사람에게 한 번만 주고, 서버에는 해시만 둔다
    //   k:열쇠해시 → { m 팀원, t }   t:토큰해시 → { i 초대장 } 또는 { m 팀원, keep, exp }   m:팀원 → { inv 들어올 때 쓴 초대장 }
    sec(k) {
      return this.repo.extra.get("x:" + k);
    }
    setSec(k, v) {
      if (v == null) this.repo.extra.delete("x:" + k);
      else this.repo.extra.set("x:" + k, v);
      this.repo.q.kv.set("x:" + k, v);
    }
    secs(pre, f = () => true) {
      const out = [];
      for (const [k, v] of this.repo.extra) if (k.startsWith("x:" + pre) && f(v)) out.push([k.slice(2), v]);
      return out;
    }
    scope(x) {
      if (x == null) return null;
      if (typeof x !== "object" || !Array.isArray(x.objs) || !x.objs.length || x.objs.length > 300 || !x.objs.every((o) => typeof o === "string" && o.length <= 100)) fail("맡길 오브젝트를 골라 주세요.");
      return { objs: [...new Set(x.objs)] };
    }
    invOk(d) {
      return !!d && !d.off && d.exp > this.now() && d.used < d.max;
    }
    async do_invite(s, { role, scope, days, max }) {
      this.need(s, 2, "초대장 만들기");
      this.room(s);
      if (role !== "viewer" && role !== "editor") fail("초대장으로는 보기나 편집 권한만 줄 수 있어요.");
      scope = role === "editor" ? this.scope(scope) : null;
      days = Math.min(30, Math.max(1, Math.floor(+days) || 7));
      max = Math.min(this.limits.members, Math.max(1, Math.floor(+max) || 40));
      if (this.count("i/", (r) => this.invOk(r.d)) >= 50) fail("쓸 수 있는 초대장이 너무 많아요. 안 쓰는 것을 없애 주세요.");
      const done = [...this.repo.recs.values()].filter((r) => r.k.startsWith("i/") && !this.invOk(r.d)).sort((a, b) => b.t - a.t).slice(50).map((r) => r.k.slice(2));
      for (const [k] of this.secs("t:", (v) => v.i && done.includes(v.i))) this.setSec(k, null);
      const id = EtUtil_default.rid(6), token = EtIdent_default.newToken(), t = this.now();
      this.setSec("t:" + EtIdent_default.tokenHash(token), { i: id });
      this.setRecs([{ k: "i/" + id, d: { role, scope, t, exp: t + days * DAY, max, used: 0, by: s.mid }, t, by: s.mid }, ...done.map((x) => ({ k: "i/" + x, d: null }))]);
      return { id, token };
    }
    offInvites(ids) {
      for (const [k] of this.secs("t:", (v) => v.i && ids.includes(v.i))) this.setSec(k, null);
      return ids.map((id) => this.repo.recs.get("i/" + id)).filter((r) => r && !r.d.off).map((r) => ({ ...r, d: { ...r.d, off: true } }));
    }
    async do_revoke(s, { id }) {
      this.need(s, 2, "초대장 없애기");
      if (typeof id !== "string" || !this.repo.recs.has("i/" + id)) fail("그 초대장이 없어요.");
      this.setRecs(this.offInvites([id]));
      return true;
    }
    async do_setApprovals(s, { n }) {
      this.need(s, 2, "승인 수 바꾸기");
      if (!Number.isInteger(n) || n < 0 || n > 20) fail("승인 수가 맞지 않아요.");
      this.rec("s", { approvals: n }, s.mid);
      return true;
    }
    async do_setRole(s, { mid, role, scope }) {
      const me = this.need(s, 2, "권한 바꾸기"), m = typeof mid === "string" && this.repo.recs.get("m/" + mid) || fail("그 팀원이 없어요."), was = this.role(mid);
      if (mid === s.mid) fail("내 권한은 내가 바꿀 수 없어요.");
      if (was.role === "owner") fail("팀장의 권한은 바꿀 수 없어요.");
      if (!["none", "viewer", "editor", "admin"].includes(role)) fail("모르는 권한이에요.");
      if (me.level < 3 && (was.level >= 2 || LEVEL[role] >= 2)) fail("관리자를 정하거나 바꾸는 것은 팀장만 할 수 있어요.");
      const list = [{ ...m, d: { ...m.d, role, scope: role === "editor" ? this.scope(scope) : null }, t: this.now(), by: s.mid }], off = /* @__PURE__ */ new Set();
      if (role === "none" && this.sec("m:" + mid)?.inv) off.add(this.sec("m:" + mid).inv);
      if (LEVEL[role] < 2) {
        for (const r of this.repo.recs.values()) if (r.k.startsWith("i/") && r.d.by === mid) off.add(r.k.slice(2));
      }
      list.push(...this.offInvites([...off]));
      if (role === "none") {
        for (const [k] of this.secs("t:", (v) => v.m === mid)) this.setSec(k, null);
        for (const [k, r] of this.repo.recs) if (k.startsWith("l/") && r.d.by === mid) list.push({ k, d: null });
      }
      this.setRecs(list);
      for (const o of this.io.sessions()) if (o.mid === mid) {
        this.io.set(o, { lv: LEVEL[role] });
        if (LEVEL[role] >= 2) this.io.send(o, { t: "recs", list: [...this.repo.recs.values()].filter((r) => r.k.startsWith("i/")) });
      }
      if (role === "none") this.io.kick((o) => o.mid === mid, 4003);
      return { off: list.filter((r) => r.k.startsWith("i/")).length };
    }
    // 내 다른 기기를 잇는 링크: 한 번만, 10분 동안. keep이면 브라우저를 잃었을 때 쓸 복구 링크(한 번만, 기한 없음, 새로 만들면 옛것은 무효)
    async do_device(s, { keep }) {
      const token = EtIdent_default.newToken();
      keep = keep === true;
      for (const [k] of this.secs("t:", (v) => v.m === s.mid && v.keep === keep)) this.setSec(k, null);
      this.setSec("t:" + EtIdent_default.tokenHash(token), { m: s.mid, keep, exp: keep ? null : this.now() + 6e5 });
      return { token };
    }
    async do_devices(s, { drop }) {
      if (drop === true) {
        for (const [k] of [...this.secs("k:", (v) => v.m === s.mid), ...this.secs("t:", (v) => v.m === s.mid)]) if (k !== "k:" + s.key) this.setSec(k, null);
        this.io.kick((o) => o.mid === s.mid && o.key !== s.key, 4010);
      }
      return { n: this.secs("k:", (v) => v.m === s.mid).length, keep: this.secs("t:", (v) => v.m === s.mid && v.keep).length > 0 };
    }
    async do_delTeam(s, { name }) {
      this.need(s, 3, "팀 지우기");
      if (name !== this.repo.extra.get("team").name) fail("팀 이름이 맞지 않아요.");
      await this.io.erase();
      return true;
    }
    // 남과 같은 이름(모양만 다른 글자·띄어쓰기 포함)으로 그 사람인 척하지 못하게 뒤에 번호를 붙인다
    freeName(name, mid) {
      const key = (x) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, ""), used = new Set([...this.roster.values()].filter((m) => m.mid !== mid && m.level >= 0).map((m) => key(m.name)));
      name = EtIdent_default.cleanName(name);
      for (let i = 2, n = name; ; i++) {
        if (!used.has(key(n))) return n;
        n = EtIdent_default.cleanName(name, "팀원", 16) + " " + i;
      }
    }
    // 본인 확인이 끝난 열쇠가 이 팀의 누구인지. 처음이면 초대장이나 기기 링크로 새로 들인다. 못 들어가면 닫힘 번호
    enter(keyHash, token, name) {
      const known = this.sec("k:" + keyHash), now = this.now();
      if (known) {
        const m = this.repo.recs.get("m/" + known.m);
        if (!m || this.role(known.m).level < 0) return 4003;
        const nm = name && this.freeName(name, known.m);
        if (nm && m.d.name !== nm) this.setRecs([{ ...m, d: { ...m.d, name: nm }, t: now }]);
        return known.m;
      }
      if (!token) return 4002;
      const key = "t:" + EtIdent_default.tokenHash(token), x = this.sec(key);
      if (!x) return 4006;
      if (x.m) {
        if (x.exp && x.exp < now) {
          this.setSec(key, null);
          return 4006;
        }
        if (this.role(x.m).level < 0) return 4003;
        const had = this.secs("k:", (v) => v.m === x.m).sort((a, b) => a[1].t - b[1].t);
        if (had.length >= 8) this.setSec(had[0][0], null);
        this.setSec(key, null);
        this.setSec("k:" + keyHash, { m: x.m, t: now });
        return x.m;
      }
      const inv = this.repo.recs.get("i/" + x.i);
      if (!inv || !this.invOk(inv.d)) return 4006;
      if ([...this.roster.values()].filter((m) => m.level >= 0).length >= this.limits.members || this.roster.size >= this.limits.members * 3) return 4007;
      const mid = EtUtil_default.rid(8);
      this.setSec("k:" + keyHash, { m: mid, t: now });
      this.setSec("m:" + mid, { inv: x.i });
      this.setRecs([{ k: "m/" + mid, d: { name: this.freeName(name, mid), role: inv.d.role, scope: inv.d.scope || null, first: now }, t: now, by: mid }, { ...inv, d: { ...inv.d, used: inv.d.used + 1 } }]);
      return mid;
    }
  };

  // src/gate.js
  function near(ip) {
    if (!ip.includes(":")) return ip;
    const [a, b] = ip.toLowerCase().split("::"), head = a ? a.split(":") : [], tail = b ? b.split(":") : [];
    const all = b === void 0 ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
    return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
  }

  // src/meter.js
  var DAY2 = 864e5;
  var PART = 500;
  var Meter = class {
    constructor(store, { now, most, luck = Math.random }) {
      Object.assign(this, { store, now, most, luck });
    }
    get day() {
      const d = Math.floor(this.now() / DAY2);
      if (!this.v) {
        try {
          this.v = this.store.exists() && this.store.get("day") || null;
        } catch {
        }
      }
      if (!this.v || this.v.d !== d) this.v = { d, q: 0, t: 0, r: 0, w: 0 };
      return this.v;
    }
    // step보다 작은 것은 n/step의 확률로 step만큼 센다(맞는 값의 평균이 실제 값과 같다)
    some(n, step) {
      return n >= step ? n : this.luck() < n / step ? step : 0;
    }
    keep() {
      try {
        if (this.store.exists()) this.store.put("day", this.v);
      } catch {
      }
    }
    add(k, n) {
      if (!(n > 0)) return;
      const v = this.day, more = this.some(n, this.most[k] / PART);
      if (!more) return;
      v[k] += more;
      this.keep();
    }
    // 팀원 id가 오늘 시킨 일에 n을 더하고 합을 돌려준다
    who(id, n, step) {
      const v = this.day, more = n > 0 ? this.some(n, step) : 0;
      if (more) {
        (v.who ??= {})[id] = (v.who[id] || 0) + more;
        this.keep();
      }
      return v.who?.[id] || 0;
    }
    // 네 가지 가운데 가장 많이 쓴 것이 하루 한도의 얼마인가(1이면 다 씀)
    get part() {
      const v = this.day;
      return Math.max(...["q", "t", "r", "w"].map((k) => v[k] / this.most[k]));
    }
  };

  // src/room.js
  var LIMITS = { members: 100, conns: 200, project: 4e7, unit: EtRepo_default.UNIT, units: 8e3, team: 4e8, commits: 2e4, entries: 1e6, recs: 3e6, rows: 1e5, q: 1e5, t: 101562, r: 5e6, share: 0.6, one: 0.1, journal: 400, old: 6e6, mem: 12e6, held: 6e6, heavy: 6e6, bulk: 15e5, msg: 12e6 };
  var RATE = { all: [30, 600], cur: [5, 20], where: [5, 20], chat: [0.5, 6], put: [8, 40], ask: [30, 200], heavy: [2, 25] };
  var STRIKES = 100;
  var STRIKE_MS = 6e5;
  var CHAT_MAX = 300;
  var CHAT_KEEP = 50;
  var LIGHT = /* @__PURE__ */ new Set(["commits", "blobs", "up", "lock"]);
  var BULKY = 2e5;
  var AIR = 12e6;
  var AIR_ALL = 36e6;
  var AIR_MS = 9e4;
  var SLOW = 6e6;
  var INN = 24e6;
  var WORK = [5e6, 3e7];
  var LINE = 60;
  var AUTH_MS = 15e3;
  var DEAD_MS = 15e4;
  var DAY3 = 864e5;
  var Room = class {
    // conns(): 지금 이어진 연결 모두. 연결은 { att, setAtt(값), send(글), close(번호), seen() → 마지막으로 살아 있던 때 }
    // att: 본인 확인 전 { s: 0, n 문제, h 서버 주소, at }, 뒤 { s: 1, sid, mid, cid, key, lv, br, where } — 서버가 잠들었다 깨어도 남는다
    // only(): 이 서버에 팀이 이 팀뿐인가
    constructor({ team, store, conns, erase, only = async () => false, limits = {}, now = Date.now, log = () => {
    }, luck }) {
      Object.assign(this, { team, store, conns, now, log, only, onErase: erase, limits: { ...LIMITS, ...limits } });
      const { q, t, r, rows: w } = this.limits;
      this.meter = new Meter(store, { now, luck, most: { q, t, r, w } });
      this.seen = { r: 0, w: 0 };
      this.inside = 0;
      this.pend = [];
      this.out = [];
      this.at = 0;
      this.ips = /* @__PURE__ */ new Map();
      this.ipT = 0;
      this.bad = /* @__PURE__ */ new Map();
      this.badT = 0;
      this.paced = 1;
      this.air = 0;
      this.inn = 0;
      this.reading = 0;
      this.waits = [];
      this.debts = /* @__PURE__ */ new Map();
    }
    list() {
      return this.conns().filter((c) => c.att && c.att.s === 1).map((c) => ({ ...c.att, conn: c }));
    }
    // ── 오늘 쓴 양 ──
    // 요금이 매겨지는 것만 센다. 시간은 일을 하고 있거나 타이머가 남아 잠들지 못한 동안만(잠들 수 있는 채로 쉬는 시간은 무료)
    tick(q = 0) {
      const t = this.now(), { meter: m, store: s, seen } = this;
      if (q) m.add("q", q);
      if (this.awake) m.add("t", Math.min(120, (t - this.tickAt) / 1e3));
      this.tickAt = t;
      this.awake = !!(this.inside > 0 || this.timer || this.going || this.air > 0);
      const r = s.reads - seen.r, w = s.rows - seen.w;
      seen.r = s.reads;
      seen.w = s.rows;
      m.add("r", r);
      m.add("w", w);
      const k = this.pace();
      if (k !== this.paced && !this.dead) {
        this.paced = k;
        const text2 = JSON.stringify({ t: "pace", k });
        for (const s2 of this.list()) this.now_(s2.conn, text2);
      }
      if (!this.dead && !this.closing && this.freeDay !== m.day.d && m.part >= this.limits.share) {
        this.closing = true;
        this.shut().catch((e) => this.log("하루 몫", e));
      }
    }
    // 커서를 얼마나 덜 보낼지: 오늘 쓴 요청·시간이 몫의 40%를 넘으면 세 배 드물게(3), 70%를 넘으면 안 보냄(0)
    pace() {
      const { q, t, share } = this.limits, v = this.meter.day, mine = Number.isFinite(share) && this.freeDay !== v.d ? share : 1, used = Math.max(v.q / q, v.t / t) / mine;
      return used < 0.4 ? 1 : used < 0.7 ? 3 : 0;
    }
    // 이 팀의 하루 몫을 다 썼다: 들어온 편집을 저장하고 모두 끊는다. 서버에 이 팀뿐이면 나눌 상대가 없으므로 그대로 둔다
    async shut() {
      if (await this.only().catch(() => false)) {
        this.freeDay = this.meter.day.d;
        this.closing = false;
        return;
      }
      if (this.host) {
        let t;
        await Promise.race([this.host.run(() => {
        }).then(() => this.drain(true)), new Promise((go) => {
          t = setTimeout(go, 5e3);
        })]).catch(() => {
        });
        clearTimeout(t);
      }
      if (!this.dead) this.end(4014);
    }
    // 한 사람이 오늘 시킨 일: 보낸 말 하나에 1, 달라고 한 조각·커밋 하나에 0.5. 확장을 고쳐 쏟아붓는 팀원 하나가 팀의 하루 몫을 다 쓰지 못하게 한다.
    // 하루 기록에 적으므로 서버가 잠들었다 깨도(말을 몰아 보내고 쉬기를 되풀이해도) 지워지지 않는다
    spoke(mid, n = 0) {
      const max = this.limits.q * 20 * this.limits.one;
      return this.meter.who(mid, n, Math.max(1, Math.floor(max / 100))) <= max;
    }
    // 관리 명령(server/teams.mjs)에 보여 줄 것. 작품은 읽지 않는다
    stat() {
      if (!this.store.exists()) return null;
      const team = this.store.get("team") || {}, gc = this.store.get("gc");
      return { name: team.name || "", made: team.t || 0, last: Math.max(team.t || 0, Array.isArray(gc) ? gc[0] : gc || 0), people: this.store.count("r:m/"), now: this.list().length, size: this.store.size(), part: this.meter.part };
    }
    // ── 저장소 ──
    create({ pub, name, teamName }) {
      if (this.store.exists()) throw new Error("이미 있는 팀");
      const mid = EtUtil_default.rid(8), t = this.now();
      this.store.init();
      const kv = /* @__PURE__ */ new Map([["team", { name: EtIdent_default.cleanName(teamName, "팀", 30), t, id: this.team }], ["x:k:" + EtUtil_default.sha(pub, 64), { m: mid, t }], ["r:m/" + mid, { k: "m/" + mid, t, by: mid, d: { name: EtIdent_default.cleanName(name), role: "owner", scope: null, first: t } }], ["r:s", { k: "s", t, by: mid, d: { approvals: 1 } }]]);
      this.store.write([], { c: /* @__PURE__ */ new Map(), kv }, null, false);
    }
    // 만들기만 하고 첫 작품을 안 올린 팀인가. 'later': 지금 누가 들어와 있어 아직 모름
    async unused() {
      return !this.store.exists() ? "empty" : (await this.load()).repo.branches().length ? "used" : this.list().length ? "later" : "empty";
    }
    load() {
      if (!this.loading) this.loading = (async () => {
        const repo = await new EtRepo_default.Repo(this.store, { manual: true, limit: this.limits.mem, log: this.log }).open();
        const host = new Host({
          repo,
          limits: this.limits,
          now: this.now,
          log: this.log,
          io: {
            sessions: () => this.list(),
            send: (s, msg) => {
              this.send(s.conn, msg);
              if (msg.t === "redo") this.owe(s.conn);
            },
            all: (msg, f) => {
              let text2 = null;
              for (const s of this.list()) if (f(s)) {
                this.send(s.conn, text2 ??= JSON.stringify(msg));
                if (msg.t === "redo") this.owe(s.conn);
              }
            },
            set: (s, o) => {
              Object.assign(s, o);
              s.conn.setAtt({ ...s.conn.att, ...o });
            },
            journal: (e) => {
              this.pend.push(e);
            },
            kick: (f, code) => {
              for (const s of this.list()) if (f(s)) this.drop(s.conn, code);
            },
            erase: () => this.erase(),
            full: () => this.store.size() > this.limits.team,
            done: () => this.kick(),
            drain: () => this.drain(),
            cost: (s, n) => this.charge(s.mid, n)
          }
        });
        host.replay(repo.journal);
        repo.journal = null;
        this.repo = repo;
        this.host = host;
        return host;
      })();
      return this.loading;
    }
    // 하루에 쓸 수 있는 줄이 정해져 있어, 앞에 쓴 뒤 이만큼 지나기 전에 온 편집은 모았다가 한 번에 쓴다(그만큼 남에게 조금 늦게 보인다).
    // 조용하다가 온 편집은 기다리지 않는다. 여덟 명까지는 0.25초, 스무 명부터는 0.6초이고(39명이 쉬지 않고 고칠 때 줄 한도가 요청 한도보다 늦게 차는 만큼), 많이 쓴 날은 더 모은다
    gap() {
      const used = this.meter.day.w / this.limits.rows;
      return used < 0.2 ? Math.min(600, Math.max(250, this.conns().length * 30)) : used < 0.5 ? 2e3 : used < 0.8 ? 4e3 : 8e3;
    }
    busy() {
      return this.pend.length > 0 || this.out.length > 0 || !!(this.repo && this.repo.pending());
    }
    kick() {
      if (this.dead || this.going || !this.busy()) return;
      const t = this.now();
      if (this.at > t) this.at = 0;
      const wait = this.at + this.gap() - t;
      if (wait > 0) {
        if (!this.timer) this.timer = setTimeout(() => {
          this.tick();
          this.timer = null;
          this.kick();
        }, wait);
        return;
      }
      this.flush();
    }
    // 모아 둔 것을 한 거래로 쓰고, 그다음에야 기다리던 말을 내보낸다
    flush() {
      this.going = true;
      this.at = this.now();
      this.wrote = new Promise((ok) => {
        this.written = ok;
      });
      try {
        let text2 = this.pend.length ? JSON.stringify(this.pend) : null;
        if (text2 && text2.length > 3e5) for (const br of new Set(this.pend.map((e) => e.br))) this.host.save(br);
        const count = this.pend.length, reset = this.reset === true, q = this.repo.take(), out = this.out;
        const need = this.pend.filter((e) => e.s > (q.kv.get("w:" + e.br)?.s || 0));
        this.pend = [];
        this.out = [];
        this.reset = false;
        if (need.length !== count) text2 = need.length ? JSON.stringify(need) : null;
        const end = (blobs) => {
          if (this.dead) return;
          this.store.write(blobs, q, text2, reset);
          this.repo.going = null;
          this.going = false;
          if (reset) {
            this.logged = 0;
            this.compacting = false;
          } else this.logged = (this.logged || 0) + (text2 ? text2.length : 0);
          for (const [c, t, u] of out) this.now_(c, t, u);
          this.written();
          this.tick();
          if (!this.compacting && (this.store.slot > this.limits.journal || this.logged > 4e6)) {
            this.compacting = true;
            this.host.run(async () => {
              await this.host.compact();
              this.reset = true;
            }).catch((e) => this.crash(e));
            if (this.tight()) this.tidy(this.host);
          }
          this.kick();
        };
        if (q.b.size) this.store.pack(q.b).then(end).catch((e) => this.crash(e));
        else end([]);
      } catch (e) {
        this.crash(e);
      }
    }
    // 지금까지 모은 것을 간격을 기다리지 않고 바로 쓴다. 큰 글을 여러 개 받을 때 기억에 쌓이지 않게
    // all: 아직 안 나간 편집과 답까지 모두
    async drain(all = false) {
      while (!this.dead && (this.going || (all ? this.busy() : this.repo.pending()))) {
        if (!this.going) {
          clearTimeout(this.timer);
          this.timer = null;
          this.flush();
        }
        await this.wrote;
      }
      if (this.dead) throw new Refuse("다시 이어지는 중이에요.");
    }
    // 저장에 실패하면(하루 한도, 공간) 기억에 있는 것을 믿을 수 없다. 모두 끊고 저장된 데서 다시 시작한다.
    // 아직 답을 못 받은 편집은 보낸 사람이 갖고 있다가 다시 보낸다
    crash(e) {
      if (this.dead) return;
      this.log("저장 실패", e);
      this.end(4013);
    }
    end(code) {
      this.dead = true;
      if (this.host) this.host.stopped = true;
      if (this.written) this.written();
      this.wake();
      clearTimeout(this.timer);
      for (const c of this.conns()) this.drop(c, code);
    }
    async erase() {
      await this.onErase();
      setTimeout(() => this.end(4004), 200);
    }
    // ── 보내기 ──
    now_(conn, text2, upd = false) {
      if (upd && (conn.behind ||= this.air > SLOW && (conn.airN || 0) > SLOW / Math.max(1, this.conns().length))) return;
      try {
        conn.send(text2);
        if (!conn.att || conn.att.s !== 1) return;
        conn.sent = (conn.sent || 0) + text2.length;
        if (conn.sent < BULKY) return;
        const n = EtUtil_default.rid(6), len = conn.sent;
        conn.sent = 0;
        (conn.air ??= /* @__PURE__ */ new Map()).set(n, len);
        this.air += len;
        conn.airN = (conn.airN || 0) + len;
        conn.airT ??= setTimeout(() => this.drop(conn, 4029), AIR_MS);
        conn.send(JSON.stringify({ t: "ok", n }));
        if (conn.air.size > 1 && conn.airN > AIR) this.drop(conn, 4029);
        else if (this.air > AIR_ALL) this.drop(this.list().map((s) => s.conn).sort((a, b) => (b.airN || 0) - (a.airN || 0))[0], 4029);
      } catch {
      }
    }
    landed(conn, n) {
      const len = conn.air && conn.air.get(n);
      if (!len) return;
      conn.air.delete(n);
      this.air -= len;
      conn.airN -= len;
      clearTimeout(conn.airT);
      conn.airT = conn.air.size ? setTimeout(() => this.drop(conn, 4029), AIR_MS) : void 0;
      this.wake();
      if (conn.behind && !conn.air.size && conn.att.s === 1) {
        conn.behind = false;
        if (conn.att.br) {
          this.send(conn, { t: "redo", br: conn.att.br });
          this.owe(conn);
        }
      }
    }
    forget(conn) {
      for (const n of [...(conn.air || /* @__PURE__ */ new Map()).keys()]) this.landed(conn, n);
    }
    wake() {
      for (const go of this.waits.splice(0)) go();
    }
    // 조각이나 커밋을 읽어 준다. 한 사람에게는 앞의 것이 다 간 다음에, 모두 합쳐 한꺼번에 넷까지만
    async read(conn, f) {
      await this.rest(conn);
      while (this.reading >= 4 || this.air > AIR || conn.reading || conn.air && conn.air.size) {
        if (this.dead || conn.att.s !== 1) return;
        await new Promise((go) => this.waits.push(go));
      }
      this.reading++;
      conn.reading = true;
      try {
        return await f();
      } finally {
        this.reading--;
        conn.reading = false;
        this.wake();
      }
    }
    // 아직 저장되지 않은 것이 있으면 그 뒤에 보낸다
    send(conn, msg) {
      const str = typeof msg === "string", text2 = str ? msg : JSON.stringify(msg), upd = str ? msg.startsWith('{"t":"upd"') : msg.t === "upd";
      if (this.going || this.busy()) this.out.push([conn, text2, upd]);
      else this.now_(conn, text2, upd);
    }
    // 까닭을 말로 먼저 보내고 끊는다. 닫힘 번호는 브라우저가 몇 초 늦게 알려 주거나, 중간에서 사라질 수 있다
    drop(conn, code) {
      conn.setAtt({ s: 9 });
      this.forget(conn);
      this.now_(conn, JSON.stringify({ t: "bye", c: code }));
      try {
        conn.close(code);
      } catch {
      }
    }
    // ── 들어오기 ──
    // 같은 주소에서 1분에 몇 번까지. 학교처럼 한 주소를 여럿이 쓰는 곳이 있어 넉넉하다. 주소는 기억에 1분만 두고 어디에도 적지 않는다
    here() {
      try {
        return this.store.exists();
      } catch {
        return true;
      }
    }
    // 읽지 못하면 open이 까닭을 알려 준다
    // 본인 확인에 실패한 연결의 주소에 벌점을 준다. 주소는 연결과 함께 기억에만 있고 어디에도 적지 않는다
    strike(conn, n) {
      const ip = conn.ip;
      if (ip === void 0) return;
      conn.ip = void 0;
      const t = this.now();
      if (Math.abs(t - this.badT) > STRIKE_MS) {
        this.bad.clear();
        this.badT = t;
      }
      if (this.bad.size < 5e3 || this.bad.has(ip)) this.bad.set(ip, (this.bad.get(ip) || 0) + n);
    }
    // 못 들어오는 까닭을 알리고 끊는다
    refuse(conn, code, n = 1) {
      this.strike(conn, n);
      this.drop(conn, code);
    }
    // true: 받음, 'ban': 본인 확인에 거듭 실패한 주소, false: 지금은 안 받음
    admit(from) {
      const t = this.now(), ip = near(from);
      if (Math.abs(t - this.ipT) > 6e4) {
        this.ips.clear();
        this.ipT = t;
      }
      if (Math.abs(t - this.badT) <= STRIKE_MS && this.bad.get(ip) >= STRIKES) return "ban";
      const n = (this.ips.get(ip) || 0) + 1;
      if (this.ips.size < 5e3 || n > 1) this.ips.set(ip, n);
      if (n > 150) return false;
      const all = this.conns(), wait = all.filter((c) => c.att && c.att.s === 0).sort((a, b) => a.att.at - b.att.at);
      while (wait.length && (wait.length >= 60 || Math.abs(t - wait[0].att.at) > AUTH_MS)) this.refuse(wait.shift(), 4029);
      return all.length < this.limits.conns + 60;
    }
    open(conn, host, from) {
      this.tick(1);
      const n = EtUtil_default.rid(24);
      if (from !== void 0) conn.ip = near(from);
      conn.setAtt({ s: 0, n, h: host, tm: this.team, at: this.now() });
      try {
        if (!this.store.exists()) {
          this.drop(conn, 4004);
          return;
        }
      } catch (e) {
        this.log("저장소 열기", e);
        this.drop(conn, 4013);
        return;
      }
      this.now_(conn, JSON.stringify({ t: "hi", v: EtIdent_default.PROTOCOL, n }));
    }
    async auth(conn, m) {
      const { n, h, tm } = conn.att;
      conn.setAtt({ s: 2, at: this.now() });
      if (!m || m.t !== "auth" || m.v !== EtIdent_default.PROTOCOL) return this.refuse(conn, 4009, 5);
      const token = m.k == null ? null : m.k, cid = typeof m.cid === "string" && /^[0-9a-f]{12}$/.test(m.cid) ? m.cid : null;
      if (!cid || typeof m.pub !== "string" || token !== null && (typeof token !== "string" || !EtIdent_default.TOKEN.test(token))) return this.refuse(conn, 4001, 5);
      if (!await EtIdent_default.verify(m.pub, m.sig, EtIdent_default.authText({ host: h, team: tm, nonce: n, pub: m.pub, token }))) return this.refuse(conn, 4001, 5);
      const key = EtUtil_default.sha(m.pub, 64);
      if (!this.loading && !this.store.get("x:k:" + key) && !(token && this.store.get("x:t:" + EtIdent_default.tokenHash(token)))) return this.refuse(conn, token ? 4006 : 4002);
      const host = await this.load();
      await host.run(() => {
        if (conn.att.s !== 2) return;
        const mid = host.enter(key, token, typeof m.name === "string" ? EtIdent_default.cleanName(m.name) : "");
        if (typeof mid === "number") return mid === 4007 ? this.drop(conn, mid) : this.refuse(conn, mid);
        if (!this.spoke(mid)) return this.drop(conn, 4014);
        const t = this.now();
        for (const s2 of this.list()) if (s2.mid === mid && s2.cid === cid || (s2.conn.seen() || t) < t - DEAD_MS) {
          this.drop(s2.conn, 4029);
          host.all({ t: "pr", gone: s2.sid });
        }
        const on = this.list();
        if (on.filter((s2) => s2.mid === mid).length >= 6) return this.drop(conn, 4008);
        if (on.length >= this.limits.conns) return this.drop(conn, 4007);
        const s = { s: 1, sid: EtUtil_default.rid(6), mid, cid, key, lv: host.role(mid).level, br: null, where: null };
        conn.setAtt(s);
        this.send(conn, { t: "in", sid: s.sid, mid, team: this.repo.extra.get("team").name, pace: this.paced, chat: 1 });
        const past = host.sec("chat");
        if (past && past.length) this.send(conn, { t: "chat", list: past });
        host.all({ t: "pr", one: { sid: s.sid, mid, br: null, where: null } }, (o) => o.sid !== s.sid);
        if (!on.length) this.tidy(host);
      });
    }
    // 하루에 한 번, 아무도 없다가 첫 사람이 들어올 때 안 쓰는 조각을 지운다. 자리가 얼마 안 남았으면 한 시간에 한 번, 누가 있어도 한다
    // (올려 두고 아직 안 쓴 조각까지 지워질 수 있지만, 그러면 보낸 사람이 다시 올린다)
    tidy(host) {
      const was = this.repo.extra.get("gc") || [0, 0], at = Array.isArray(was) ? was : [was, 0], now = [this.now(), at[1] + 1];
      if (now[0] - at[0] < (this.tight() ? DAY3 / 24 : DAY3)) return;
      this.repo.extra.set("gc", now);
      this.repo.q.kv.set("gc", now);
      host.run(async () => {
        await host.compact();
        const pre = this.repo.entries > 1e5 ? (now[1] % 16).toString(16) : "";
        const keep = this.repo.live_(pre), old = this.store.hashes(pre).filter((x) => !keep.has(x.h) && !this.repo.unsaved(x.h)).slice(0, 5e3), drop = old.map((x) => x.h);
        if (drop.length < 300 && old.reduce((a, x) => a + x.n, 0) < 5e6) return;
        for (const h of drop) this.repo.drop(h);
        this.store.delBlobs(drop);
      }).catch((e) => this.crash(e));
    }
    tight() {
      return this.store.size() > this.limits.team * 0.6;
    }
    // ── 받기 ──
    // 한 사람이 시킨 일의 양(다룬 글자 수). 많이 시킨 사람은 그 사람의 다음 일을 시작하기 전에 쉬게 해서 남이 기다리지 않게 한다
    debt(mid) {
      const t = this.now(), d = this.debts.get(mid) || { n: 0, t };
      d.n = Math.max(0, d.n - Math.max(0, t - d.t) / 1e3 * WORK[0]);
      d.t = t;
      this.debts.set(mid, d);
      return d;
    }
    charge(mid, n) {
      this.debt(mid).n += n;
    }
    async rest(conn) {
      for (let over; conn.att.s === 1 && !this.dead && (over = this.debt(conn.att.mid).n - WORK[1]) > 0; ) await new Promise((go) => setTimeout(go, Math.min(1e3, over / WORK[0] * 1e3)));
    }
    // 한 연결이 보낸 일은 보낸 차례대로 한다
    line(conn, f) {
      if ((conn.jobs || 0) >= LINE) {
        this.drop(conn, 4029);
        return Promise.resolve();
      }
      conn.jobs = (conn.jobs || 0) + 1;
      const p = (conn.last || Promise.resolve()).then(async () => {
        await this.rest(conn);
        if (conn.att.s === 1 && !this.dead) return f();
      }).finally(() => {
        conn.jobs--;
      });
      conn.last = p.catch(() => {
      });
      return p;
    }
    owe(conn) {
      if (conn.rate?.heavy) conn.rate.heavy.n++;
    }
    // 다시 받으라고 한 만큼은 더 물어도 된다
    rate(conn, kind) {
      const [per, max] = RATE[kind], t = this.now(), b = (conn.rate ??= {})[kind] ??= { n: max, t };
      b.n = Math.min(max, b.n + Math.max(0, t - b.t) / 1e3 * per);
      b.t = t;
      if (b.n < 1) return false;
      b.n--;
      return true;
    }
    async message(conn, data) {
      this.inside++;
      this.tick(1 / 20);
      try {
        await this.take(conn, data);
      } finally {
        this.inside--;
        this.tick();
      }
    }
    async take(conn, data) {
      const a = conn.att;
      if (this.dead || !a || a.s === 9 || a.s === 2) return;
      if (a.s === 1 && !this.spoke(a.mid, 1)) return this.drop(conn, 4014);
      if (typeof data !== "string") return this.drop(conn, 4009);
      if (data.length > (a.s === 0 ? 2e3 : a.lv >= 1 ? this.limits.msg : 64e3) || !this.rate(conn, "all") || !EtRepo_default.light(data, 2e5)) return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5);
      if (data.length > 2e5 && this.inn > 0 && this.inn + data.length > INN) {
        const q = /^\{"t":"ask","q":(\d{1,15}),/.exec(data);
        if (!q) return this.drop(conn, 4029);
        this.now_(conn, JSON.stringify({ t: "ans", q: +q[1], e: "서버가 바빠요. 잠시 뒤 다시 해 주세요.", busy: 1 }));
        return;
      }
      let m;
      try {
        m = JSON.parse(data);
      } catch {
        return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5);
      }
      this.inn += data.length;
      try {
        if (a.s === 0) {
          try {
            return await this.auth(conn, m);
          } finally {
            if (conn.att.s === 2) this.drop(conn, 4029);
          }
        }
        if (!m || typeof m !== "object") return this.drop(conn, 4029);
        if (m.t === "cur") {
          if (!this.rate(conn, "cur") || !a.where || !a.where.object) return;
          const t = JSON.stringify({ t: "cur", sid: a.sid, c: EtUtil_default.cleanCur(m.c) });
          for (const s of this.list()) if (s.sid !== a.sid && s.br === a.br && s.where && s.where.object === a.where.object) this.now_(s.conn, t);
          return;
        }
        if (m.t === "where") {
          if (!this.rate(conn, "where")) return;
          conn.setAtt({ ...a, where: EtUtil_default.cleanWhere(m.where) });
          const t = JSON.stringify({ t: "pr", one: { sid: a.sid, mid: a.mid, br: a.br, where: conn.att.where } });
          for (const s of this.list()) this.send(s.conn, t);
          return;
        }
        if (m.t === "ok") return this.landed(conn, m.n);
        if (m.t === "chat") return await this.chat(conn, m);
        if (m.t === "put") return await this.put(conn, m);
        if (m.t === "hello") return await this.hello(conn, m);
        if (m.t === "ask") return await this.ask(conn, m);
      } catch (e) {
        this.log("받기", e);
        if (!this.host) {
          this.loading = null;
          this.crash(e);
        }
      } finally {
        this.inn -= data.length;
      }
    }
    me(conn) {
      return { ...conn.att, conn };
    }
    // 팀 채팅: 브랜치와 권한에 상관없이 모두에게 간다. 누가 보냈는지는 서버가 적는다
    async chat(conn, m) {
      const text2 = EtIdent_default.cleanName(m.m, "", CHAT_MAX);
      if (!text2) return;
      if (!this.rate(conn, "chat")) return this.send(conn, { t: "chat", slow: 1 });
      const host = await this.load();
      await this.line(conn, () => host.run(() => {
        if (conn.att.s !== 1) return;
        const one = { mid: conn.att.mid, at: this.now(), m: text2 };
        host.setSec("chat", [...host.sec("chat") || [], one].slice(-CHAT_KEEP));
        host.all({ t: "chat", one });
        this.kick();
      })).catch((e) => this.log("채팅", e));
    }
    async put(conn, m) {
      if (!this.rate(conn, "put")) return this.drop(conn, 4029);
      const host = await this.load(), pid = typeof m.pid === "string" ? m.pid.slice(0, 80) : null;
      await this.line(conn, () => host.run(() => conn.att.s === 1 && host.onPut(this.me(conn), m))).catch((e) => {
        this.log("편집", e);
        this.send(conn, { t: "again", pid });
      });
    }
    async hello(conn, m) {
      if (!this.rate(conn, "heavy")) return this.drop(conn, 4029);
      const host = await this.load();
      await this.line(conn, () => host.run(() => conn.att.s === 1 && host.hello(this.me(conn), m.br))).catch((e) => this.send(conn, { t: "err", br: typeof m.br === "string" ? m.br.slice(0, 40) : "", m: this.say(e) }));
    }
    async ask(conn, m) {
      const q = Number.isSafeInteger(m.q) ? m.q : 0, what = typeof m.m === "string" ? m.m : "", read = what === "blobs" || what === "commits";
      const ans = (o) => {
        const t = { t: "ans", q, ...o };
        if (read) this.now_(conn, JSON.stringify(t));
        else this.send(conn, t);
      };
      if (!this.rate(conn, "ask") || !LIGHT.has(what) && !this.rate(conn, "heavy") || (conn.asks || 0) >= 24) return ans({ e: "너무 자주 요청했어요. 잠시 뒤 다시 해 주세요." });
      const many = what === "blobs" ? m.a?.hs : what === "commits" ? m.a?.ids : null;
      if (Array.isArray(many) && !this.spoke(conn.att.mid, Math.min(many.length, 400) / 2)) return this.drop(conn, 4014);
      conn.asks = (conn.asks || 0) + 1;
      const go = async () => {
        const host = await this.load(), r = await host.ask(this.me(conn), what, m.a);
        ans({ r: r === void 0 ? null : r });
      };
      try {
        await (read ? this.read(conn, go) : this.line(conn, go));
      } catch (e) {
        if (!this.host) throw e;
        this.log("물음", what, e);
        ans({ e: this.say(e) });
      } finally {
        conn.asks--;
      }
    }
    say(e) {
      return e instanceof Refuse ? e.message : "서버가 이 일을 하지 못했어요. 잠시 뒤 다시 해 주세요.";
    }
    // 연결이 끊김. a: 끊기 전의 att
    closed(conn) {
      const a = conn.att;
      if (a && a.s === 0) this.strike(conn, 1);
      conn.setAtt({ s: 9 });
      this.forget(conn);
      if (!a || a.s !== 1 || this.dead) return;
      for (const s of this.list()) this.send(s.conn, { t: "pr", gone: a.sid });
      this.tick();
      if (this.host) this.host.run(() => {
      }).catch(() => {
      });
    }
  };

  // entry.js
  globalThis.EtRoom = { Room, LIMITS };
})();
