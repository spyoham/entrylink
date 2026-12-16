// 팀의 규칙: 변경에 차례를 매기고, 권한·잠금을 확인하고, 합친 결과를 돌린다. 통신과 저장(room.js)과 떨어져 있다.
// 여기서 막는 것이 진짜 막는 것이다. 확장이 보내는 것은 모두 고쳐졌을 수 있다고 본다.
import M from '../../extension/lib/merge.js';
import U from '../../extension/src/util.js';
import I from '../../extension/src/ident.js';
import M3 from '../../extension/src/merge3.js';
import R from '../../extension/src/repo.js';
import { ServerLive, Ref } from './live.js';

const nn = v => (v === undefined ? null : v);
const { BR, LEVEL, LOCK, REASON } = I;
// 사용자에게 보여도 되는 까닭. 그 밖의 오류는 내용을 알리지 않는다
export class Refuse extends Error {}
const fail = m => { throw new Refuse(m); };
const ORDERS = [['objOrder', 'obj:'], ['varOrder', 'var:'], ['funcOrder', 'func:'], ['msgOrder', 'msg:'], ['sceneOrder', 'scene:'], ['tableOrder', 'table:']];
// m을 was 자리에 들이면 안 되는 까닭(없으면 null). 팀을 만들 때부터 이상한 꼴이던(그래도 엔트리가 열던) 것은 고칠 수 있게 둔다
const flawOf = (k, was, m) => { const f = R.check(k, m); return f === 'shape' && was !== null && R.check(k, was) === 'shape' && likeUnit(was, m) ? null : f; };
const likeUnit = (a, b) => { try { const x = JSON.parse(a), y = JSON.parse(b); return !!x && !!y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y) && String(x.id) === String(y.id); } catch { return false; } };
const weight = d => (typeof d === 'string' ? d.length : d ? d[2].length : 0); // 패치에 든 글자 수
const sameText = n => (n === undefined ? null : [n, 0, '']); // "그대로"라는 뜻의 패치. n: 그 글의 길이
const ORDER_KEYS = ORDERS.map(x => x[0]);
const text = (v, n) => (typeof v === 'string' ? v : '').trim().slice(0, n);
const DAY = 864e5, ID = /^[0-9a-f]{12}$/;
const ASKS = new Set(['init', 'up', 'sync', 'commits', 'blobs', 'wip', 'commit', 'branch', 'delBranch', 'protect', 'lock', 'merge', 'restore', 'prOpen', 'prClose', 'prReview', 'prComment', 'invite', 'revoke', 'setRole', 'setApprovals', 'device', 'devices', 'delTeam']);
// 차례를 기다리지 않고 바로 답해도 되는 것(읽기만 함)
const READS = new Set(['commits', 'blobs']);

// blame에서 바뀐 블록만: i = 방금 w(사람, 때)가 고친 블록들, s = 그 밖에 달라진 것, d = 없어진 것
function blameDiff(was, b, w) {
  const o = { w, i: [], s: {}, d: [] };
  for (const id in b) { const x = b[id], y = was[id]; if (y && y[0] === x[0] && y[1] === x[1]) continue; if (x[0] === w[0] && x[1] === w[1]) o.i.push(id); else o.s[id] = x; }
  for (const id in was) if (!(id in b)) o.d.push(id);
  return o;
}

export class Host {
  // io: send(세션, 말), all(말, 거르는 함수), sessions() → [{ sid, mid, cid, key, br, where }], set(세션, 고칠 것), journal(변경),
  //     kick(거르는 함수, 닫힘 번호), erase(), full() → 저장 공간이 찼는가, done() → 한 가지 일이 끝남(저장할 때)
  constructor({ repo, io, limits, now = Date.now, log = () => {} }) {
    Object.assign(this, { repo, io, limits, now, log });
    this.old = new Map(); this.oldSize = 0; this.pids = new Map(repo.extra.get('pids') || []);
    this.q = Promise.resolve(); this.waiting = 0; this.late = new Map();
    this.refresh();
  }
  // 저장소를 연 뒤: 일지에 있는 변경을 브랜치별로 모아 두었다가 그 브랜치를 열 때 넣는다
  replay(journal) {
    for (const e of journal) {
      if (!(e.s > (this.repo.wips.get(e.br)?.s || 0))) continue; // 이미 작업본에 든 옛 줄
      if (!this.late.has(e.br)) this.late.set(e.br, new Map());
      this.late.get(e.br).set(e.s, e);
      if (e.c) this.pids.set(e.c, e.p);
    }
  }
  // 고치는 일은 하나씩 차례로 한다(중간에 기다림이 있어도 섞이지 않게)
  run(fn) {
    if (this.waiting > 400) return Promise.reject(new Refuse('서버가 바빠요. 잠시 뒤 다시 해 주세요.'));
    this.waiting++;
    const p = this.q.then(() => { if (this.stopped) throw new Refuse('다시 이어지는 중이에요.'); return fn(); });
    this.q = p.catch(() => {}).then(() => { this.waiting--; if (!this.stopped) { this.sweep(); this.io.done(); } });
    return p;
  }
  refresh() { this.roster = I.roster(this.repo.recs); }
  role(mid) { return this.roster.get(mid) || I.NOBODY; }
  all(msg, f = () => true) { this.io.all(msg, f); }

  // ── 브랜치 열기·저장 ──
  has(br) { return typeof br === 'string' && BR.test(br) && this.repo.branches().some(b => b.name === br); }
  async live(br) {
    const was = this.repo.lives.get(br), L = was || await ServerLive.open(this.repo, br);
    if (!L || was) return L;
    L.saved = L.seq;
    const late = this.late.get(br);
    while (late && late.has(L.seq + 1)) { const e = late.get(L.seq + 1); await L.hold([...Object.keys(e.v), ...Object.keys(e.bl)]); L.take(e.v, e.bl); L.seq = e.s; L.t = e.t; }
    L.dirty = L.touched.size > 0;
    return L;
  }
  async liveOr(br) { if (!this.has(br)) fail(`'${text(br, 40)}' 브랜치가 없어요.`); return await this.live(br) || fail(`'${br}' 작품을 읽지 못했어요.`); }
  save(br) { const L = this.repo.lives.get(br); if (L && L.saved !== L.seq) { this.repo.saveWip(br); L.saved = L.seq; } if (L) this.late.delete(br); return this.repo.wips.get(br); }
  // 일지를 비울 수 있게 모든 작업본을 저장한다
  async compact() { for (const br of new Set([...this.late.keys(), ...this.repo.lives.keys()])) { await this.live(br); this.save(br); } this.savePids(); }
  // 아무도 안 보는 브랜치는 저장하고 기억에서 뺀다
  sweep() {
    for (const br of [...this.repo.lives.keys()]) {
      if (this.io.sessions().some(s => s.br === br)) { const L = this.repo.lives.get(br); const { held } = this.limits; if (L.trim(held) > held) { this.save(br); L.trim(held); } continue; }
      if (Object.keys(this.save(br)?.ch || {}).length > 500 && this.repo.entries < this.limits.entries) this.autoCommit(br);
      this.drop(br);
    }
  }
  drop(br) { this.repo.lives.delete(br); for (const k of [...this.old.keys()]) if (k.startsWith(br + '|')) this.forget(k); }
  people() { return this.io.sessions().map(s => ({ sid: s.sid, mid: s.mid, br: s.br, where: s.where })); }

  // ── 물음에 답하기 ──
  ask(s, m, a) {
    if (!ASKS.has(m)) return Promise.reject(new Refuse('모르는 요청이에요. 확장을 새 판으로 바꿔 주세요.'));
    a = a && typeof a === 'object' ? a : {};
    const go = async () => { if (this.role(s.mid).level < 0) fail('이 팀의 팀원이 아니에요.'); return this['do_' + m](s, a); };
    return READS.has(m) ? go() : this.run(go);
  }
  mine(s, r) { return !r.k.startsWith('i/') || this.role(s.mid).level >= 2; } // 초대장 목록은 관리자에게만
  async do_sync(s) {
    const heads = {};
    for (const { name } of this.repo.branches()) { const L = this.repo.lives.get(name), w = this.repo.wips.get(name); if (L || w) heads[name] = [L ? L.head : w.head, L ? +L.dirty : +(this.late.has(name) || Object.keys(w.ch).length > 0)]; }
    return { recs: [...this.repo.recs.values()].filter(r => this.mine(s, r)), cids: [...this.repo.commits.keys()], heads };
  }
  async do_commits(s, { ids }) {
    const out = [];
    let n = 0;
    for (const id of Array.isArray(ids) ? ids.slice(0, 300) : []) { const it = typeof id === 'string' && this.repo.commits.get(id); if (!it) continue; const c = { ...it }; out.push(c); n += 200 + Object.keys(c.ch).length * 80; if (n > 4e5) break; }
    return out;
  }
  // 한 번에 조금씩만 준다. 큰 작품을 40명이 한꺼번에 받아도 서버 기억 공간이 넘치지 않게(다음 것은 받는 쪽이 다시 묻는다)
  async do_blobs(s, { hs }) {
    const want = (Array.isArray(hs) ? hs.slice(0, 400) : []).filter(h => typeof h === 'string' && R.HASH.test(h)), out = {};
    const len = this.repo.store.sizes(want), pick = [];
    let n = 0;
    for (const h of want) { const x = len.get(h) ?? this.repo.unsaved(h)?.length; if (x === undefined || (n && n + x > 6e5)) continue; pick.push(h); n += x; }
    this.io.cost(s, n);
    for (const [h, v] of await this.repo.localBlobs(pick)) out[h] = v;
    return out;
  }
  async do_wip(s, { br }) { await this.liveOr(br); const { head, t, ch } = this.save(br); return { head, t, ch }; }
  // 큰 글은 미리 조각으로 올려 두고 이름표로 가리킨다
  async do_up(s, { vs }) {
    this.need(s, 1, '올리기'); this.room(s);
    if (!Array.isArray(vs) || vs.length > 1000 || !vs.every(v => typeof v === 'string' && v.length <= this.limits.unit)) fail('올릴 수 없는 내용이에요.');
    const n = vs.reduce((a, v) => a + v.length, 0);
    this.spend(s, vs.length, n); this.io.cost(s, n);
    const hs = vs.map(v => this.repo.putBlob(v));
    if (this.repo.unwritten() > this.limits.heavy) await this.io.drain(); // 쌓아 두지 않고 바로 쓴다
    return hs;
  }
  // 새 팀의 첫 작품
  async do_init(s, { u }) {
    this.need(s, 3, '첫 작품 올리기');
    if (this.repo.recs.has('b/main')) fail('이미 작품이 있어요.');
    const list = Object.entries(u && typeof u === 'object' ? u : {});
    if (!list.length || list.length > this.limits.units || !list.every(([k, h]) => R.goodKey(k) && typeof h === 'string' && R.HASH.test(h))) fail('작품을 읽지 못했어요.');
    const len = await new ServerLive('', this.repo).lengths(list.map(x => x[1])), t = this.now(), first = this.repo.putBlob(M.stable({ '*': [s.mid, Math.floor(t / 1000)] })), ch = {};
    let n = 0;
    for (const [k, h] of list) { if (!len.has(h)) fail('작품 조각이 다 올라오지 않았어요. 다시 해 주세요.'); n += len.get(h); ch[k] = [h, first]; }
    if (n > this.limits.project) fail(REASON.big);
    // 글은 조금씩 불러 확인만 한다
    for (let i = 0; i < list.length;) {
      const part = [];
      for (let m = 0; i < list.length && (!part.length || m + len.get(list[i][1]) < 2e6); i++) { part.push(list[i][1]); m += len.get(list[i][1]); }
      const got = await this.repo.localBlobs(part);
      for (const [k, h] of list.slice(i - part.length, i)) { const flaw = R.check(k, got.get(h)); if (flaw && flaw !== 'shape') fail(flaw === 'url' ? REASON.url : '작품을 읽지 못했어요.'); }
    }
    const c = { p: [], br: 'main', a: s.mid, n: this.role(s.mid).name, t, m: '팀 작품 시작', ch };
    c.id = R.commitId(c);
    if (!this.repo.addCommits([c]).length) fail('작품을 읽지 못했어요.');
    this.repo.setWip('main', { head: c.id, t, ch: {}, s: 0 });
    this.rec('b/main', { by: s.mid, t: this.now() }, s.mid);
    return true;
  }

  // ── 실시간 편집 ──
  async hello(s, br) {
    const L = await this.liveOr(br), moved = s.br !== br;
    this.io.set(s, { br });
    const { head, t, ch } = this.save(br);
    this.io.send(s, { t: 'welcome', br, seq: L.seq, w: { head, t, ch }, lastPid: nn(this.pids.get(s.mid + '.' + s.cid)), people: this.people() });
    if (moved) this.all({ t: 'pr', one: { sid: s.sid, mid: s.mid, br, where: s.where } }, o => o.sid !== s.sid);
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
    const L = this.repo.lives.get(br);
    if (L.units.has(k) && L.quick(k) === h) return L.units.get(k);
    for (const o of this.old.get(br + '|' + k) || []) if (o.h === h) return o.v;
    return undefined;
  }
  forget(key) { for (const o of this.old.get(key) || []) this.oldSize -= o.v.length; this.old.delete(key); }
  // 지나간 값을 조금 들고 있는다(늦게 온 편집의 바탕). 넘치면 오래된 것부터 버리고, 없으면 보낸 사람에게 글 전체를 다시 받는다
  keepOld(key, v, h) {
    if (v.length > this.limits.old / 4) return;
    const o = this.old.get(key) || [];
    this.old.delete(key); this.old.set(key, o);
    o.unshift({ h, v }); this.oldSize += v.length;
    while (o.length > (v.length > 2e5 ? 3 : 12)) this.oldSize -= o.pop().v.length;
    for (const k of this.old.keys()) { if (this.oldSize <= this.limits.old) break; this.forget(k); }
  }

  async onPut(s, msg) {
    const { br } = s, pid = typeof msg.pid === 'string' && msg.pid.length <= 80 ? msg.pid : null, me = s.mid + '.' + s.cid;
    const list = msg.ch && typeof msg.ch === 'object' ? Object.entries(msg.ch) : [];
    if (!pid || !br || msg.br !== br || !this.has(br) || list.length > this.limits.units || this.pids.get(me) === pid) return;
    const L = await this.live(br);
    if (!L) return;
    const lost = [], again = () => this.io.send(s, { t: 'again', pid, keys: lost }); // 글을 못 찾은 조각은 바탕까지 글로 다시 받는다
    const ch = {}, denied = {}, conflicts = [], keep = new Set(), locks = this.locks(br), ready = new Map(), t = Math.floor(this.now() / 1000);
    const bad = (k, why = 'bad') => { denied[k] = why; keep.add(k); };
    // 이름과 권한부터 본다. 막힌 조각은 글을 불러오지도, 풀어 보지도 않는다
    let todo = [];
    for (const [k, c] of list) { const why = !R.goodKey(k) || !c || typeof c !== 'object' ? 'bad' : this.deny(s.mid, br, k, locks); if (why) bad(k, why); else todo.push([k, c]); }
    // 다룰 글의 양을 글을 불러오기 전에 잰다. 같은 글을 여러 조각이 가리켜도 저마다 센다
    // h: 새 글, bh: 바탕 글을 미리 올려 두고 이름표로 가리킨 것
    const isH = h => typeof h === 'string' && R.HASH.test(h), named = c => isH(c.h), hashes = list => list.flatMap(([, c]) => [c.h, c.bh]).filter(isH), far = await L.lengths(hashes(todo)), work = new Map();
    let sum = 0, all = 0, sent = 0;
    for (const [k, c] of todo) {
      const was = isH(c.bh) ? far.get(c.bh) : 'full' in c ? String(c.full ?? '').length : L.units.n.get(k) || 0, n = named(c) ? far.get(c.h) : c.m == null ? 0 : typeof c.m === 'string' ? c.m.length : was + String(c.m[2]).length;
      if (n === undefined || was === undefined) { lost.push(k); continue; }
      work.set(k, was + n); sum += n; all += was + n; sent += named(c) || c.m == null ? 0 : typeof c.m === 'string' ? n : n - was;
    }
    if (lost.length) return again();
    if (sum > this.limits.project * 1.2) { for (const [k] of todo) bad(k, 'big'); todo = []; all = 0; }
    this.io.cost(s, all);
    // 글이 많으면 다 들고 있을 수 없다. 조금씩 확인하고 합쳐서 이름표만 남긴다
    const { heavy: lot } = this.limits, heavy = all > lot;
    let moved = 0;
    for (let i = 0; i < todo.length;) {
      const part = [];
      for (let n = 0; i < todo.length && (!part.length || n + work.get(todo[i][0]) <= lot); i++) { part.push(todo[i]); n += work.get(todo[i][0]); }
      await L.hold(part.map(x => x[0]));
      const refs = await this.repo.localBlobs(hashes(part));
      for (const [k, c] of part) {
        const b = isH(c.bh) ? refs.get(c.bh) : 'full' in c ? nn(c.full) : this.find(br, k, c.b), was = nn(L.units.get(k));
        let m;
        try { m = named(c) ? refs.get(c.h) : U.patch(b, c.m); } catch { m = undefined; }
        if (b === undefined || m === undefined) { lost.push(k); continue; }
        if ((b !== null && typeof b !== 'string') || (m !== null && typeof m !== 'string')) { bad(k); continue; }
        if (m !== null && m.length > this.limits.unit) { bad(k, 'big'); continue; }
        // 작품을 못 열게 만드는 글, 바깥 주소가 든 글은 들이지 않는다. 다만 팀을 만들 때부터 이상한 꼴이던(그래도 엔트리가 열던) 것은 고칠 수 있게 둔다
        const flaw = m === was ? null : flawOf(k, was, m);
        if (flaw) { bad(k, flaw === 'shape' ? 'bad' : flaw); continue; }
        if (!heavy) { ch[k] = { b, m }; continue; }
        ch[k] = { b: b === null ? null : '', m: null, same: b === was };
        if (m === null) continue;
        if (b !== was) {
          const x = M3.mergeUnit(k, b, was, m), odd = x.value === m || x.value === was ? null : flawOf(k, was, x.value);
          if (odd === 'shape') continue; // 합치면 못 여는 꼴이 된다: 섞지 않고 지금 것을 두고, 아래에서 겹침으로 알린다
          if (odd) { bad(k, odd); continue; }
          m = x.value;
          if (m === null) continue; // 남이 먼저 지움: 아래에서 겹침으로 알린다
          if (x.conflicts.length) conflicts.push(k);
        }
        if (M3.isTree(k) && this.hitsBlockLock(s.mid, k, was, m, locks)) { bad(k, 'lock'); continue; }
        ch[k].m = new Ref(named(c) && b === was ? c.h : this.repo.putBlob(m), m.length);
        const bb = this.blameOf(L, k, was, m, s.mid, t), d = U.diff(was, m);
        moved += weight(d);
        ready.set(k, { d: moved > this.limits.bulk ? null : d, bd: blameDiff(L.bl.get(k) || {}, bb, [s.mid, t]), b: new Ref(this.repo.putBlob(M.stable(bb))) });
      }
      if (heavy) { L.trim(this.limits.held); if (this.repo.unwritten() > lot) await this.io.drain(); } // 아직 작품은 안 바꿨다. 새 조각만 먼저 쓴다
    }
    if (lost.length) return again();
    if (!Object.keys(ch).length) { this.done(me, pid); this.io.send(s, { t: 'deny', pid, keys: denied, cf: [] }); return; }
    const cur = k => nn(L.units.get(k)), same = k => (heavy ? ch[k].same : cur(k) === ch[k].b);
    // 오브젝트 지우기는 속성·코드·지역 변수를 한 덩어리로: 하나라도 막혔거나 그사이 누가 고쳤으면 통째로 되돌린다
    const varObj = v => { try { const j = JSON.parse(v); return j && j.object != null && j.variableType !== 'list' ? String(j.object) : null; } catch { return null; } };
    const gone = Object.keys(ch).filter(k => k.startsWith('obj:') && ch[k].m === null && ch[k].b !== null), vars = new Map();
    if (gone.length) {
      const ids = new Set(gone.map(k => k.slice(4)));
      await this.scan(L, [...L.units.keys()].filter(k => k.startsWith('var:')), (k, v) => { const o = varObj(v); if (ids.has(o)) vars.set(k, o); });
      if (!heavy) await L.hold([...gone.map(k => 'code:' + k.slice(4)), ...vars.keys()]);
    }
    for (const k of gone) {
      const id = k.slice(4), code = 'code:' + id, group = [k, code];
      for (const [vk, o] of vars) if (o === id) group.push(vk);
      const stop = group.find(g => keep.has(g)), mine = locks.filter(l => l.target.startsWith('blk:' + code + '#'));
      if (mine.length) await L.hold([code]);
      const why = stop ? denied[stop] : mine.length && this.hitsBlockLock(s.mid, code, cur(code), null, mine) ? 'lock' : null;
      if (why) denied[k] = why;
      else if (group.some(g => (g in ch ? !same(g) : L.units.has(g)))) conflicts.push(k);
      else continue;
      for (const g of group) if (g in ch) keep.add(g);
    }
    await L.hold([...ORDER_KEYS, ...(heavy ? [] : Object.keys(ch))]); // 여기서 읽는 글은 모두 먼저 불러온다
    const set = new Map();
    for (const [k, c] of Object.entries(ch)) {
      if (keep.has(k)) continue;
      if (heavy) { if (c.m || c.same) set.set(k, c.m); else { conflicts.push(k); keep.add(k); } continue; }
      let r = M3.mergeUnit(k, c.b, cur(k), c.m);
      if (r.value !== cur(k) && M3.isTree(k) && this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
        denied[k] = 'lock';
        // 잠긴 블록이 든 묶음만 되돌리고, 같은 오브젝트의 다른 묶음을 고친 것은 살린다
        let m = c.m;
        for (const l of locks) { const pre = 'blk:' + k + '#'; if (m !== null && l.by !== s.mid && l.target.startsWith(pre) && this.hitsBlockLock(s.mid, k, c.b, m, [l])) m = M3.undoThread(k, c.b, m, l.target.slice(pre.length)); }
        r = m === null ? null : M3.mergeUnit(k, c.b, cur(k), m);
        if (!r || this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) { keep.add(k); continue; }
      }
      // 둘을 합친 글은 아무도 확인한 적이 없다
      if (r.value !== c.m && r.value !== cur(k)) { const flaw = flawOf(k, cur(k), r.value); if (flaw === 'shape') { conflicts.push(k); keep.add(k); continue; } if (flaw) { bad(k, flaw); continue; } }
      if (r.conflicts.length) conflicts.push(k);
      set.set(k, r.value);
    }
    // 작품이 한없이 커지지 않게. 줄이는 것은 언제나 된다
    let grow = 0, more = 0;
    for (const [k, v] of set) { grow += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0); more += !L.units.has(k) - (v === null); }
    const stop = !this.spend(s, Math.max(0, set.size - 3), sent, 'quiet') ? 'day' : grow <= 0 && more <= 0 ? null : L.size + grow > this.limits.project || L.units.size + more > this.limits.units ? 'big' : this.io.full() ? 'full' : null;
    if (stop) { for (const k of set.keys()) bad(k, stop); set.clear(); }
    if (!set.size) { this.done(me, pid); this.io.send(s, { t: 'deny', pid, keys: denied, cf: conflicts }); return; }
    await this.text(set, k => ORDER_KEYS.includes(k));
    // 되돌린 항목이 순서 목록에서 빠졌으면 원래 자리에 넣는다
    for (const [order, pre] of ORDERS) {
      if (!set.has(order)) continue;
      const now = JSON.parse(set.get(order) || '[]'), was = JSON.parse(cur(order) || '[]');
      for (const k of keep) {
        const id = k.slice(pre.length);
        if (!k.startsWith(pre) || !L.units.has(k) || now.includes(id)) continue;
        let j = was.indexOf(id) - 1;
        while (j >= 0 && !now.includes(was[j])) j--;
        now.splice(j < 0 ? 0 : now.indexOf(was[j]) + 1, 0, id);
      }
      set.set(order, M.stable(now));
    }
    const added = Object.keys(ch).filter(k => ch[k].b === null);
    if (moved <= this.limits.bulk) { await this.apply(L, set, { by: s.mid, s, pid, conflicts, denied, extra: [...keep].filter(k => R.goodKey(k)), added, ready: heavy ? ready : null }); return; }
    // 바뀐 글도 많다: 보낸 사람까지 모두 다시 받는다. 보낸 사람은 그때 받은 번호(lastPid)를 보고 이 편집이 들어간 것을 안다
    await this.normal(L, set, added);
    const bl = new Map([...ready].filter(([k]) => set.get(k) instanceof Ref).map(([k, x]) => [k, x.b]));
    await this.write(L, set, bl, s.mid, () => { this.done(me, pid); this.savePids(); });
  }
  // 이 사람의 편집을 여기까지 처리했다. 작품을 바꾸기로 다 정해진 뒤에 적는다(도중에 멈추면 보낸 사람이 다시 보내게)
  done(me, pid) { this.pids.delete(me); this.pids.set(me, pid); }
  savePids() { this.repo.q.kv.set('pids', [...this.pids].slice(-300)); }
  // 이 조각을 by가 고친 뒤의 blame
  blameOf(L, k, ov, nv, by, t = Math.floor(this.now() / 1000)) {
    const was = L.bl.get(k) || {};
    let b = {};
    if (M3.isTree(k)) {
      const { hit, gone } = M3.delta(k, ov, nv);
      b = { ...was };
      for (const id of gone) delete b[id];
      for (const id of hit) b[id] = [by, t];
    }
    // '*' 처음 만든 사람(따로 안 적힌 블록은 이 사람 것), '!' 이 조각을 마지막으로 고친 사람
    b['*'] = was['*'] || [by, t]; b['!'] = [by, t];
    return b;
  }

  // 바뀐 조각을 작업본에 넣고 같은 브랜치 사람들에게 돌린다. blame을 주면 그것을, 아니면 by가 고친 것으로 적는다
  async apply(L, set, { by, s = null, pid = null, conflicts = [], denied = {}, extra = [], added = [], blame = null, ready = null }) {
    await this.normal(L, set, added);
    await L.hold([...set].filter(([, x]) => !ready || typeof x === 'string').map(x => x[0]));
    const v = {}, bl = {}, t = Math.floor(this.now() / 1000), todo = [];
    // 먼저 모두 계산하고, 그다음 한꺼번에 바꾼다. 계산하다 멈추면 작품은 그대로다
    for (const [k, x] of set) {
      // ready: 글은 이미 저장소에 있고 바뀐 부분도 구해 놓은 조각
      if (x instanceof Ref) { const p = ready.get(k); if (L.hs.get(k) === x.h) { v[k] = sameText(x.length); continue; } v[k] = p.d; bl[k] = p.bd; todo.push([k, null, x, p.b, 0]); continue; }
      if (ready && x === null) { v[k] = null; if (L.units.has(k)) todo.push([k, null, null, null, 0]); continue; }
      const nv = nn(x), ov = nn(L.units.get(k));
      if (ov === nv) { v[k] = sameText(L.units.n.get(k)); continue; }
      const b = nv === null ? null : (blame && blame.get(k)) || this.blameOf(L, k, ov, nv, by, t);
      v[k] = U.diff(ov, nv);
      if (b) bl[k] = blameDiff(L.bl.get(k) || {}, b, [by, t]);
      todo.push([k, ov, nv, b, ov === null ? 0 : L.quick(k)]);
    }
    for (const k of extra) if (!(k in v)) v[k] = sameText(L.units.n.get(k));
    for (const [k, ov, nv, b, h] of todo) {
      if (nv instanceof Ref) { L.point(k, nv, b); continue; }
      if (ov !== null) this.keepOld(L.br + '|' + k, ov, h);
      L.set(k, nv);
      if (b) L.setBlame(k, b);
    }
    if (s) this.done(s.mid + '.' + s.cid, pid);
    this.step(L, { by, v, bl }, s, s ? { pid, cf: conflicts, dn: denied } : null);
    if (!L.dirty) { L.dirty = true; this.all({ t: 'head', br: L.br, head: L.head, d: 1, list: [] }, o => o.br !== L.br); }
  }
  // 차례 하나: 일지에 적고 같은 브랜치 사람들에게 보낸다. 보낸 사람(s)에게는 그 편집의 결과도 함께
  step(L, { by, v, bl }, s = null, more = null) {
    L.seq++; L.t = this.now();
    this.io.journal({ br: L.br, s: L.seq, t: L.t, v, bl, ...(s ? { c: s.mid + '.' + s.cid, p: more.pid } : {}) });
    const msg = { t: 'upd', br: L.br, seq: L.seq, at: L.t, by, v, bl };
    // 큰 편집(작품 통째로 바꾸기 따위)을 모두에게 돌리면 서버 기억이 넘칠 수 있다. 저마다 바뀐 조각을 받아 가게 한다
    let n = 0;
    for (const x of Object.values(v)) n += weight(x);
    const to = o => o.br === L.br && (!s || o.sid !== s.sid);
    this.all(n > this.limits.bulk || n * this.io.sessions().filter(to).length > this.limits.mem ? { t: 'redo', br: L.br } : msg, to);
    if (s) this.io.send(s, { ...msg, ...more });
  }
  // 순서 목록·장면·코드가 서로 맞게 다듬는다(lib/merge.js의 normalize). 그 판단에 쓰이는 글만 불러오고, 나머지 조각은 "있다"는 것만 알려 준다
  async normal(L, set, added) {
    const names = [...set.keys()], scene = names.some(k => k === 'sceneOrder' || k.startsWith('scene:'));
    await this.text(set, k => k.startsWith('obj:') || ORDER_KEYS.includes(k));
    await L.hold([...ORDER_KEYS, ...(scene ? [...L.units.keys()].filter(k => k.startsWith('obj:')) : names.filter(k => k.startsWith('code:')).map(k => 'obj:' + k.slice(5)))]);
    const state = new Map();
    for (const k of L.units.keys()) state.set(k, L.units.v.get(k) ?? '?');
    for (const [k, v] of set) state.set(k, v);
    for (const [k, v] of M.normalize(state, added)) set.set(k, v);
  }
  // 많은 조각을 조금씩 읽어 보기만 한다(들고 있지 않는다)
  async scan(L, keys, f) {
    for (let i = 0; i < keys.length;) {
      const part = [];
      for (let n = 0; i < keys.length && (!part.length || n + L.units.n.get(keys[i]) < 2e6); i++) { part.push(keys[i]); n += L.units.n.get(keys[i]); }
      const far = part.filter(k => !L.units.v.has(k)), got = await this.repo.localBlobs(far.map(k => L.hs.get(k)));
      for (const k of part) { const v = L.units.v.get(k) ?? got.get(L.hs.get(k)); if (v === undefined) throw new Error('작품 조각을 못 읽음'); f(k, v); }
    }
  }
  // set에서 이름표로만 가리킨 것을 글로 바꾼다
  async text(set, f = () => true) {
    const want = [...set].filter(([k, v]) => v instanceof Ref && f(k));
    if (!want.length) return;
    const got = await this.repo.localBlobs(want.map(x => x[1].h));
    for (const [k, r] of want) { const v = got.get(r.h); if (v === undefined) throw new Error('작품 조각을 못 읽음'); set.set(k, v); }
  }
  // 커밋 나무에서 온 것을 작업본에 넣는다. set: 조각 → 글 | 이름표(Ref) | null, bl: 조각 → blame | 이름표. 돌려주는 값: 그 뒤의 작업본
  // then: 바꾸기로 다 정해진 뒤 부를 것. 있으면 언제나 이름표만 바꾸는 길로 간다
  async write(L, set, bl, by, then = null) {
    let n = 0;
    for (const v of set.values()) n += v === null ? 0 : v.length;
    if (n <= this.limits.bulk && !then) {
      await this.text(set);
      const names = [...bl].filter(x => x[1] instanceof Ref), got = await this.repo.localBlobs(names.map(x => x[1].h));
      for (const [k, r] of names) bl.set(k, JSON.parse(got.get(r.h)));
      await this.apply(L, set, { by, blame: bl });
      return L;
    }
    // 많이 바뀜: 글을 불러오지도 돌리지도 않는다. 작업본이 가리키는 이름표만 바꾸고, 보는 사람들에게 다시 받으라고 한다
    const { br } = L, w = this.save(br), tree = this.repo.treeOf(w.head, w.ch), base = this.repo.tree(w.head), ch = {};
    for (const [k, v] of set) {
      if (v === null) { tree.delete(k); continue; }
      const b = bl.get(k);
      tree.set(k, [v instanceof Ref ? v.h : this.repo.putBlob(v), b instanceof Ref ? b.h : b ? this.repo.putBlob(M.stable(b)) : 0]);
    }
    for (const k of new Set([...tree.keys(), ...base.keys()])) { const a = tree.get(k) || null, b = base.get(k) || null; if (M.stable(a) !== M.stable(b)) ch[k] = a; }
    if (then) then();
    this.drop(br); this.late.delete(br);
    this.repo.setWip(br, { head: w.head, t: this.now(), ch, s: L.seq + 1 });
    this.all({ t: 'redo', br }, o => o.br === br);
    return this.live(br);
  }

  // ── 저장소 일 ──
  need(s, lv, what) { const r = this.role(s.mid); if (r.level < lv) fail(`${what}: ${lv >= 3 ? '팀장' : lv >= 2 ? '관리자' : '편집'} 권한이 있어야 해요.`); return r; }
  room(s) {
    if (this.io.full()) fail('팀 저장 공간이 가득 찼어요. 서버를 올린 사람에게 알려 주세요.');
    if (this.repo.commits.size >= this.limits.commits || this.repo.entries >= this.limits.entries) fail('커밋이 너무 많아요. 지금 작품으로 새 팀을 만들어 주세요.');
    if (this.repo.recSize >= this.limits.recs) fail('팀의 기록(의견·PR·잠금)이 너무 많아요. 지금 작품으로 새 팀을 만들어 주세요.');
    if (s) this.spend(s, 0);
  }
  // 하루에 쓸 수 있는 양은 팀 모두의 것이다. 한 사람이 다 써 버리지 못하게, 보통 쓰는 것보다 훨씬 많은 양(한꺼번에 많이 올리기·바꾸기)만 사람마다 세어 막는다
  // rows: 조각·커밋 항목 수, size: 글자 수. mode 'quiet': 넘쳤을 때 오류 대신 false, 'force': 이미 한 일이라 넘쳐도 적는다
  spend(s, rows, size = 0, mode = '') {
    const d = Math.floor(this.now() / DAY), old = this.repo.extra.get('use'), use = old && old.d === d ? old : { d, m: {} }, was = use.m[s.mid] || [0, 0], lv = this.role(s.mid).level, k = lv >= 3 ? Infinity : lv >= 2 ? 5 : 1;
    const now = [was[0] + rows, was[1] + size], max = [this.limits.rows * 0.3 * k, this.limits.team * 0.25 * k];
    if (mode !== 'force' && now.some((x, i) => x > max[i])) { if (mode === 'quiet') return false; fail(REASON.day); }
    use.m[s.mid] = now; this.repo.extra.set('use', use);
    if (old !== use || now.some((x, i) => Math.floor(x / max[i] * 10) !== Math.floor(was[i] / max[i] * 10))) this.repo.q.kv.set('use', use); // 열에 하나씩 찰 때만 저장한다
    return true;
  }
  count(pre, f = () => true) { let n = 0; for (const [k, r] of this.repo.recs) if (k.startsWith(pre) && f(r)) n++; return n; }
  rec(k, d, by) { this.setRecs([{ k, d, t: this.now(), by }]); }
  setRecs(list) {
    for (const r of list) this.repo.setRec(r);
    if (list.some(r => r.k.startsWith('m/'))) this.refresh();
    const open = list.filter(r => !r.k.startsWith('i/')), hid = list.length > open.length;
    this.all({ t: 'recs', list }, s => !hid || this.role(s.mid).level >= 2);
    if (hid && open.length) this.all({ t: 'recs', list: open }, s => this.role(s.mid).level < 2);
  }
  // 커밋이 생겼다: 새 머리를 모두에게
  heads(list, L) { L.saved = L.seq; L.dirty = false; this.late.delete(L.br); this.all({ t: 'head', br: L.br, head: L.head, at: L.t, d: 0, list }); }
  autoCommit(br) { const L = this.repo.lives.get(br); if (!L || !this.repo.dirty(br)) return null; const c = this.repo.commit(br, { auto: true }); this.heads([c], L); return c; }
  commit(L, opt, s) { const c = this.repo.commit(L.br, { t: this.now(), ...opt }); this.heads([c], L); this.spend(s, Object.keys(c.ch).length, 0, 'force'); return c; }

  async do_commit(s, { br, m }) {
    const r = this.need(s, 1, '커밋'), L = await this.liveOr(br);
    this.room(s);
    if (!this.repo.dirty(br)) fail('마지막 커밋 뒤로 바뀐 것이 없어요.');
    return this.commit(L, { a: s.mid, n: r.name, m: text(m, 300) || '작품 저장' }, s).id;
  }
  async do_branch(s, { name, from, commit }) {
    this.need(s, 1, '브랜치 만들기'); this.room(s);
    name = text(name, 100);
    if (!BR.test(name)) fail('브랜치 이름은 1~40자이고, /로 시작하거나 # | 를 쓸 수 없어요.');
    if (this.has(name)) fail('같은 이름의 브랜치가 있어요.');
    if (this.repo.branches().length >= 100 || this.count('b/') >= 1000) fail('브랜치가 너무 많아요. 다 쓴 브랜치를 지워 주세요.');
    let head = commit;
    if (!head) { await this.liveOr(from); this.autoCommit(from); head = this.repo.headOf(from); }
    if (typeof head !== 'string' || !this.repo.commits.has(head)) fail('그 커밋이 없어요.');
    // 지웠던 이름을 다시 쓸 때 차례(s)를 이어 간다. 일지에 남은 옛 줄이 새 작업본에 들어가지 않게
    this.repo.setWip(name, { head, t: this.now(), ch: {}, s: (this.repo.wips.get(name)?.s || 0) + 1 });
    this.late.delete(name);
    this.rec('b/' + name, { by: s.mid, from: this.has(from) ? from : '', t: this.now() }, s.mid);
    this.all({ t: 'head', br: name, head, d: 0, list: [] });
    return name;
  }
  async do_delBranch(s, { name }) {
    if (!this.has(name)) fail('그 브랜치가 없어요.');
    const b = this.repo.recs.get('b/' + name);
    if (name === 'main') fail('main은 지울 수 없어요.');
    if (b.d.by !== s.mid || b.d.protect) this.need(s, 2, b.d.protect ? '보호된 브랜치 지우기' : '남의 브랜치 지우기'); else this.need(s, 1, '브랜치 지우기');
    if (this.io.sessions().some(x => x.br === name)) fail('지금 그 브랜치를 보고 있는 사람이 있어요.');
    if (await this.live(name)) this.autoCommit(name);
    this.setRecs([{ k: 'b/' + name, d: { ...b.d, del: true }, t: this.now(), by: s.mid }, ...this.locks(name).map(l => ({ k: 'l/' + name + '/' + l.target, d: null }))]);
    return true;
  }
  async do_protect(s, { name, on }) { this.need(s, 2, '브랜치 보호'); if (!this.has(name)) fail('그 브랜치가 없어요.'); const b = this.repo.recs.get('b/' + name); this.rec('b/' + name, { ...b.d, protect: on === true }, b.by); return true; }
  async do_lock(s, { br, target, on, note }) {
    const r = this.need(s, 1, '잠그기');
    if (typeof target !== 'string' || !LOCK.test(target)) fail('잠글 수 없는 대상이에요.');
    if (!this.has(br)) fail('그 브랜치가 없어요.');
    const key = `l/${br}/${target}`, cur = this.repo.recs.get(key)?.d;
    if (!on) { if (!cur) return true; if (cur.by !== s.mid) this.need(s, 2, '남이 건 잠금 풀기'); this.rec(key, null, s.mid); return true; }
    if (cur && cur.by !== s.mid) fail('이미 다른 사람이 잠갔어요.');
    if (r.scope && !r.scope.objs.some(o => target === 'obj:' + o || target.startsWith(`blk:code:${o}#`))) fail(REASON.scope);
    if (!cur && this.locks(br).length >= 300) fail('잠근 곳이 너무 많아요.');
    this.room(s);
    this.rec(key, { by: s.mid, t: this.now(), note: text(note, 60) }, s.mid);
    return true;
  }

  // L에 theirs 커밋을 합친다. 고를 것이 남으면 아무것도 바꾸지 않고 목록만 돌려준다. L은 방금 저장·커밋된 것이어야 한다(이름표가 모두 있음)
  // 한쪽만 바꾼 조각은 글을 볼 것도 없이 이름표로 정해지므로, 양쪽이 다 바꾼 조각만 불러와 합친다
  async mergeInto(L, theirs, picks, s) {
    const { mid } = s, bt = this.repo.tree(this.repo.lca(L.head, theirs)), tt = this.repo.tree(theirs), both = [], set = new Map(), bl = new Map(), conflicts = [];
    for (const k of new Set([...bt.keys(), ...tt.keys()])) {
      const b = bt.get(k)?.[0] ?? null, m = tt.get(k)?.[0] ?? null, o = L.hs.get(k) ?? null;
      if (m === b || m === o) continue;
      if (o === b) { set.set(k, m && new Ref(m)); if (m && tt.get(k)[1]) bl.set(k, new Ref(tt.get(k)[1])); } else both.push(k);
    }
    const len = await L.lengths(both.flatMap(k => [bt.get(k)?.[0], tt.get(k)?.[0]]).filter(Boolean));
    let work = 0;
    for (const n of len.values()) work += n;
    for (const k of both) work += L.units.n.get(k) || 0;
    this.io.cost(s, work);
    for (const k of both) {
      L.trim(this.limits.held);
      const e = tt.get(k), got = await this.repo.localBlobs([bt.get(k)?.[0], ...(e || [])].filter(Boolean)), B = got.get(bt.get(k)?.[0]), T = got.get(e?.[0]), tb = e && e[1] ? JSON.parse(got.get(e[1])) : null;
      await L.hold([k]);
      const r = M3.mergeUnit(k, B, L.units.get(k), T, id => picks[k + '#' + id]), now = nn(L.units.get(k)), all = picks[k + '#*'];
      let v = nn(r.value);
      for (const id of r.conflicts) conflicts.push({ k, id, picked: picks[k + '#' + id] || null });
      // 합친 글이 들일 수 없는 꼴이면 섞지 않고, 통째로 어느 쪽을 남길지 묻는다
      if (v !== now && v !== T && v !== null && flawOf(k, now, v)) { if (!r.conflicts.includes('*')) conflicts.push({ k, id: '*', picked: all || null }); if (!all) continue; v = all === 'm' ? nn(T) : now; }
      if (v === now) continue;
      set.set(k, v);
      if (v === null) continue;
      if (v === T) { if (tb) bl.set(k, tb); continue; }
      const o = { ...(L.bl.get(k) || {}) };
      for (const [id, x] of Object.entries(tb || {})) if (!o[id] || (id !== '*' && x[1] > o[id][1])) o[id] = x;
      if (M3.isTree(k)) { const ids = M3.ownIndex(k, v); for (const id of Object.keys(o)) if (id !== '*' && id !== '!' && !ids.has(id)) delete o[id]; }
      bl.set(k, o);
    }
    if (conflicts.some(c => !c.picked)) return conflicts;
    // 새로 들어오는 지역 변수는 주인이 그사이 지워졌으면 넣지 않는다(조금씩 불러 확인)
    const added = [...set].filter(([k, v]) => v !== null && k.startsWith('var:') && !bt.has(k)).map(x => x[0]), alive = id => { const x = set.get('obj:' + id); return x === undefined ? L.units.has('obj:' + id) : x !== null; };
    for (let i = 0; i < added.length; i += 20) {
      const part = new Map(added.slice(i, i + 20).map(k => [k, set.get(k)]));
      await this.text(part);
      for (const [k, v] of part) { let x = null; try { x = JSON.parse(v); } catch { /* 그대로 둔다 */ } if (x && x.object && x.variableType !== 'list' && !alive(String(x.object))) set.delete(k); }
    }
    // 저쪽에서 지운 오브젝트에 이쪽이 새로 붙인 지역 변수도 함께 뺀다
    if ([...set].some(([k, v]) => v === null && k.startsWith('obj:'))) await this.scan(L, [...L.units.keys()].filter(k => k.startsWith('var:') && !bt.has(k) && !set.has(k)), (k, v) => { let x = null; try { x = JSON.parse(v); } catch { /* 그대로 둔다 */ } if (x && x.object && x.variableType !== 'list' && !alive(String(x.object))) set.set(k, null); });
    await this.normal(L, set, []);
    await this.measure(set);
    let n = L.size;
    for (const [k, v] of set) n += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0);
    if (n > this.limits.project && n > L.size) fail(REASON.big);
    await this.checkLocks(mid, L, set);
    await this.write(L, set, bl, mid);
    return conflicts;
  }
  async measure(set) { const refs = [...set.values()].filter(v => v instanceof Ref), len = await new ServerLive('', this.repo).lengths(refs.map(r => r.h)); for (const r of refs) { r.length = len.get(r.h) ?? fail('작품 조각을 읽지 못했어요.'); } }
  // set: 지금과 달라지는 조각들
  async checkLocks(mid, L, set) {
    const hit = l => fail(`${this.role(l.by).name}님이 잠근 부분이 바뀌게 돼요. 잠금을 푼 뒤 다시 해 주세요.`);
    for (const l of this.locks(L.br)) {
      if (l.by === mid) continue;
      const keys = l.target.startsWith('obj:') ? [l.target, 'code:' + l.target.slice(4)] : l.target.startsWith('func:') ? [l.target] : [];
      if (keys.some(k => set.has(k))) hit(l);
      const b = /^blk:(.+)#[^#]+$/.exec(l.target);
      if (!b || !set.has(b[1])) continue;
      const one = new Map([[b[1], set.get(b[1])]]);
      await L.hold([b[1]]); await this.text(one);
      if (this.hitsBlockLock(mid, b[1], nn(L.units.get(b[1])), one.get(b[1]), [l])) hit(l);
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
    this.room(s);
    const S = await this.liveOr(from), L = await this.liveOr(to);
    const P = pr ? this.pr(pr) : null;
    if (P && P.state !== 'open') fail('열려 있는 PR이 아니에요.');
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
    const close = c => P && this.rec('p/' + pr, { ...P, state: 'merged', done: s.mid, at: this.now(), commit: c }, P.by);
    if (this.repo.isAncestor(theirs, L.head)) { close(L.head); return { already: true }; }
    this.autoCommit(to);
    const chosen = Object.entries(picks && typeof picks === 'object' ? picks : {}).filter(([k, v]) => k !== '__proto__' && (v === 't' || v === 'm'));
    const cf = await this.mergeInto(L, theirs, Object.fromEntries(chosen), s);
    if (cf.some(c => !c.picked)) return { conflicts: cf, from: theirs, to: L.head };
    const c = this.commit(await this.live(to), { a: s.mid, n: role.name, m: P ? `PR 병합: ${P.title}` : `'${from}' 병합`, p2: theirs }, s);
    close(c.id);
    return { ok: true, commit: c.id };
  }
  // rescue: 작품이 안 열려서 되돌리는 것. 그때는 잠금을 풀 화면도 없으므로 관리자는 잠금과 상관없이 되돌린다
  async do_restore(s, { br, commit, objs, rescue }) {
    const role = this.need(s, 1, '되돌리기'), L = await this.liveOr(br);
    this.room(s);
    if (objs != null && !(Array.isArray(objs) && objs.length && objs.length <= 500 && objs.every(o => typeof o === 'string'))) fail('되돌릴 오브젝트를 골라 주세요.');
    if (role.level < 2 && this.repo.recs.get('b/' + br)?.d.protect) fail(REASON.protected);
    if (role.scope && !(objs && objs.every(o => role.scope.objs.includes(o)))) fail(REASON.scope);
    const c = (typeof commit === 'string' && this.repo.commits.get(commit)) || fail('그 커밋이 없어요.');
    const tree = this.repo.tree(commit), keys = objs && new Set(objs.flatMap(id => ['obj:' + id, 'code:' + id]));
    if (objs && !objs.some(o => tree.has('obj:' + o))) fail('그 커밋에는 이 오브젝트가 없어요.');
    this.save(br);
    const set = new Map(), bl = new Map();
    for (const k of new Set([...L.units.keys(), ...tree.keys()])) {
      const [h, b] = tree.get(k) || [null, 0];
      if ((keys && !keys.has(k)) || h === (L.hs.get(k) ?? null)) continue;
      set.set(k, h && new Ref(h)); if (h && b) bl.set(k, new Ref(b));
    }
    if (keys) await this.normal(L, set, []);
    if (!set.size) fail('지금 작품과 같아요.');
    await this.measure(set);
    this.spend(s, 0);
    if (rescue !== true || role.level < 2) await this.checkLocks(s.mid, L, set);
    this.autoCommit(br);
    return this.commit(await this.write(L, set, bl, s.mid), { a: s.mid, n: role.name, m: `되돌리기: ${c.m.replace(/^(되돌리기: )+/, '').slice(0, 280)}${objs ? ' (오브젝트만)' : ''}` }, s).id;
  }

  async do_prOpen(s, { title, body, from, to }) {
    this.need(s, 1, 'PR 올리기'); this.room(s);
    if (from === to) fail('같은 브랜치예요.');
    await this.liveOr(from); await this.liveOr(to);
    for (const [k, r] of this.repo.recs) if (k.startsWith('p/') && r.d.state === 'open' && r.d.from === from && r.d.to === to) fail('같은 브랜치로 이미 열린 PR이 있어요.');
    if (this.count('p/') >= 2000) fail('PR이 너무 많아요.');
    this.autoCommit(from);
    if (this.repo.isAncestor(this.repo.headOf(from), this.repo.headOf(to))) fail('합칠 변경이 없어요.');
    const id = U.rid(6);
    this.rec('p/' + id, { title: text(title, 100) || `${from} → ${to}`, body: text(body, 4000), from, to, by: s.mid, t: this.now(), state: 'open' }, s.mid);
    return id;
  }
  pr(id) { return (typeof id === 'string' && ID.test(id) && this.repo.recs.get('p/' + id)?.d) || fail('그 PR이 없어요.'); }
  async do_prClose(s, { id }) { const p = this.pr(id); this.need(s, p.by === s.mid ? 1 : 2, 'PR 닫기'); if (p.state !== 'open') fail('이미 닫혔어요.'); this.rec('p/' + id, { ...p, state: 'closed', at: this.now() }, p.by); return true; }
  // head: 검토한 사람이 본 커밋. 보는 사이에 더 고쳐졌으면 승인하지 않는다(못 본 것을 승인하지 않게)
  async do_prReview(s, { id, v, head }) {
    this.need(s, 1, '검토');
    const p = this.pr(id);
    if (p.state !== 'open') fail('이미 닫혔어요.');
    if (p.by === s.mid) fail('내가 올린 PR은 다른 사람이 검토해야 해요.');
    this.room(s);
    await this.liveOr(p.from); this.autoCommit(p.from);
    if (v === 'ok' && head !== this.repo.headOf(p.from)) fail('보는 사이에 내용이 바뀌었어요. PR을 다시 열어 본 뒤 승인해 주세요.');
    this.rec(`v/${id}/${s.mid}`, { v: v === 'ok' || v === 'no' ? v : 'none', head: this.repo.headOf(p.from), t: this.now() }, s.mid);
    return true;
  }
  async do_prComment(s, { id, text: t }) { this.pr(id); t = text(t, 2000); if (!t) fail('내용을 적어 주세요.'); if (this.count(`q/${id}/`) >= 500 || this.count('q/', r => r.by === s.mid) >= 1000) fail('의견이 너무 많아요.'); this.room(s); this.rec(`q/${id}/${U.rid(6)}`, { text: t, t: this.now(), by: s.mid }, s.mid); return true; }

  // ── 팀원 ── 초대장과 기기 링크의 비밀(토큰)은 만든 사람에게 한 번만 주고, 서버에는 해시만 둔다
  //   k:열쇠해시 → { m 팀원, t }   t:토큰해시 → { i 초대장 } 또는 { m 팀원, keep, exp }   m:팀원 → { inv 들어올 때 쓴 초대장 }
  sec(k) { return this.repo.extra.get('x:' + k); }
  setSec(k, v) { if (v == null) this.repo.extra.delete('x:' + k); else this.repo.extra.set('x:' + k, v); this.repo.q.kv.set('x:' + k, v); }
  secs(pre, f = () => true) { const out = []; for (const [k, v] of this.repo.extra) if (k.startsWith('x:' + pre) && f(v)) out.push([k.slice(2), v]); return out; }
  scope(x) { if (x == null) return null; if (typeof x !== 'object' || !Array.isArray(x.objs) || !x.objs.length || x.objs.length > 300 || !x.objs.every(o => typeof o === 'string' && o.length <= 100)) fail('맡길 오브젝트를 골라 주세요.'); return { objs: [...new Set(x.objs)] }; }
  invOk(d) { return !!d && !d.off && d.exp > this.now() && d.used < d.max; }
  async do_invite(s, { role, scope, days, max }) {
    this.need(s, 2, '초대장 만들기'); this.room(s);
    if (role !== 'viewer' && role !== 'editor') fail('초대장으로는 보기나 편집 권한만 줄 수 있어요.');
    scope = role === 'editor' ? this.scope(scope) : null;
    days = Math.min(30, Math.max(1, Math.floor(+days) || 7)); max = Math.min(this.limits.members, Math.max(1, Math.floor(+max) || 40));
    if (this.count('i/', r => this.invOk(r.d)) >= 50) fail('쓸 수 있는 초대장이 너무 많아요. 안 쓰는 것을 없애 주세요.');
    // 다 쓴 초대장은 최근 것만 남긴다
    const done = [...this.repo.recs.values()].filter(r => r.k.startsWith('i/') && !this.invOk(r.d)).sort((a, b) => b.t - a.t).slice(50).map(r => r.k.slice(2));
    for (const [k] of this.secs('t:', v => v.i && done.includes(v.i))) this.setSec(k, null);
    const id = U.rid(6), token = I.newToken(), t = this.now();
    this.setSec('t:' + I.tokenHash(token), { i: id });
    this.setRecs([{ k: 'i/' + id, d: { role, scope, t, exp: t + days * DAY, max, used: 0, by: s.mid }, t, by: s.mid }, ...done.map(x => ({ k: 'i/' + x, d: null }))]);
    return { id, token };
  }
  offInvites(ids) {
    for (const [k] of this.secs('t:', v => v.i && ids.includes(v.i))) this.setSec(k, null);
    return ids.map(id => this.repo.recs.get('i/' + id)).filter(r => r && !r.d.off).map(r => ({ ...r, d: { ...r.d, off: true } }));
  }
  async do_revoke(s, { id }) { this.need(s, 2, '초대장 없애기'); if (typeof id !== 'string' || !this.repo.recs.has('i/' + id)) fail('그 초대장이 없어요.'); this.setRecs(this.offInvites([id])); return true; }
  async do_setApprovals(s, { n }) { this.need(s, 2, '승인 수 바꾸기'); if (!Number.isInteger(n) || n < 0 || n > 20) fail('승인 수가 맞지 않아요.'); this.rec('s', { approvals: n }, s.mid); return true; }
  async do_setRole(s, { mid, role, scope }) {
    const me = this.need(s, 2, '권한 바꾸기'), m = (typeof mid === 'string' && this.repo.recs.get('m/' + mid)) || fail('그 팀원이 없어요.'), was = this.role(mid);
    if (mid === s.mid) fail('내 권한은 내가 바꿀 수 없어요.');
    if (was.role === 'owner') fail('팀장의 권한은 바꿀 수 없어요.');
    if (!['none', 'viewer', 'editor', 'admin'].includes(role)) fail('모르는 권한이에요.');
    if (me.level < 3 && (was.level >= 2 || LEVEL[role] >= 2)) fail('관리자를 정하거나 바꾸는 것은 팀장만 할 수 있어요.');
    const list = [{ ...m, d: { ...m.d, role, scope: role === 'editor' ? this.scope(scope) : null }, t: this.now(), by: s.mid }], off = new Set();
    // 내보낸 사람이 같은 링크로 새 사람인 척 다시 들어오지 못하게 그 초대장도 없앤다. 관리자를 내리면 그가 만든 초대장도 없앤다
    if (role === 'none' && this.sec('m:' + mid)?.inv) off.add(this.sec('m:' + mid).inv);
    if (LEVEL[role] < 2) for (const r of this.repo.recs.values()) if (r.k.startsWith('i/') && r.d.by === mid) off.add(r.k.slice(2));
    list.push(...this.offInvites([...off]));
    if (role === 'none') { for (const [k] of this.secs('t:', v => v.m === mid)) this.setSec(k, null); for (const [k, r] of this.repo.recs) if (k.startsWith('l/') && r.d.by === mid) list.push({ k, d: null }); }
    this.setRecs(list);
    for (const o of this.io.sessions()) if (o.mid === mid) { this.io.set(o, { lv: LEVEL[role] }); if (LEVEL[role] >= 2) this.io.send(o, { t: 'recs', list: [...this.repo.recs.values()].filter(r => r.k.startsWith('i/')) }); }
    if (role === 'none') this.io.kick(o => o.mid === mid, 4003);
    return { off: list.filter(r => r.k.startsWith('i/')).length };
  }
  // 내 다른 기기를 잇는 링크: 한 번만, 10분 동안. keep이면 브라우저를 잃었을 때 쓸 복구 링크(한 번만, 기한 없음, 새로 만들면 옛것은 무효)
  async do_device(s, { keep }) {
    const token = I.newToken();
    keep = keep === true;
    for (const [k] of this.secs('t:', v => v.m === s.mid && v.keep === keep)) this.setSec(k, null);
    this.setSec('t:' + I.tokenHash(token), { m: s.mid, keep, exp: keep ? null : this.now() + 6e5 });
    return { token };
  }
  async do_devices(s, { drop }) {
    if (drop === true) {
      for (const [k] of [...this.secs('k:', v => v.m === s.mid), ...this.secs('t:', v => v.m === s.mid)]) if (k !== 'k:' + s.key) this.setSec(k, null);
      this.io.kick(o => o.mid === s.mid && o.key !== s.key, 4010);
    }
    return { n: this.secs('k:', v => v.m === s.mid).length, keep: this.secs('t:', v => v.m === s.mid && v.keep).length > 0 };
  }
  async do_delTeam(s, { name }) { this.need(s, 3, '팀 지우기'); if (name !== this.repo.extra.get('team').name) fail('팀 이름이 맞지 않아요.'); await this.io.erase(); return true; }

  // 남과 같은 이름(모양만 다른 글자·띄어쓰기 포함)으로 그 사람인 척하지 못하게 뒤에 번호를 붙인다
  freeName(name, mid) {
    const key = x => x.normalize('NFKC').toLowerCase().replace(/\s+/g, ''), used = new Set([...this.roster.values()].filter(m => m.mid !== mid && m.level >= 0).map(m => key(m.name)));
    name = I.cleanName(name);
    for (let i = 2, n = name; ; i++) { if (!used.has(key(n))) return n; n = I.cleanName(name, '팀원', 16) + ' ' + i; }
  }
  // 본인 확인이 끝난 열쇠가 이 팀의 누구인지. 처음이면 초대장이나 기기 링크로 새로 들인다. 못 들어가면 닫힘 번호
  enter(keyHash, token, name) {
    const known = this.sec('k:' + keyHash), now = this.now();
    if (known) {
      const m = this.repo.recs.get('m/' + known.m);
      if (!m || this.role(known.m).level < 0) return 4003;
      const nm = name && this.freeName(name, known.m);
      if (nm && m.d.name !== nm) this.setRecs([{ ...m, d: { ...m.d, name: nm }, t: now }]);
      return known.m;
    }
    if (!token) return 4002;
    const key = 't:' + I.tokenHash(token), x = this.sec(key);
    if (!x) return 4006;
    if (x.m) {
      if (x.exp && x.exp < now) { this.setSec(key, null); return 4006; }
      if (this.role(x.m).level < 0) return 4003;
      const had = this.secs('k:', v => v.m === x.m).sort((a, b) => a[1].t - b[1].t);
      if (had.length >= 8) this.setSec(had[0][0], null);
      this.setSec(key, null); this.setSec('k:' + keyHash, { m: x.m, t: now });
      return x.m;
    }
    const inv = this.repo.recs.get('i/' + x.i);
    if (!inv || !this.invOk(inv.d)) return 4006;
    if ([...this.roster.values()].filter(m => m.level >= 0).length >= this.limits.members || this.roster.size >= this.limits.members * 3) return 4007;
    const mid = U.rid(8);
    this.setSec('k:' + keyHash, { m: mid, t: now }); this.setSec('m:' + mid, { inv: x.i });
    this.setRecs([{ k: 'm/' + mid, d: { name: this.freeName(name, mid), role: inv.d.role, scope: inv.d.scope || null, first: now }, t: now, by: mid }, { ...inv, d: { ...inv.d, used: inv.d.used + 1 } }]);
    return mid;
  }
}
