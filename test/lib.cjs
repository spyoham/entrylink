// 엔트리·브라우저 없이 여러 명을 흉내 내는 도구: 가짜 PeerJS(한 프로세스 안), 가짜 편집기
const path = require('path');
const { EventEmitter } = require('events');
globalThis.self = globalThis;
const EXT = path.resolve(__dirname, process.env.EXT || '../extension');
const M = require(EXT + '/lib/merge.js');
require(EXT + '/lib/conn.js'); // globalThis.ErcNet
const U = require(EXT + '/src/util.js'), I = require(EXT + '/src/ident.js'), M3 = require(EXT + '/src/merge3.js'), R = require(EXT + '/src/repo.js');
const { Host } = require(EXT + '/src/host.js'), { Guest } = require(EXT + '/src/guest.js'), { Net } = require(EXT + '/src/net.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nn = v => (v === undefined ? null : v);

let bytes = 0, msgs = 0;
class Hub {
  constructor() { this.peers = new Map(); this.down = false; }
  get Peer() {
    const hub = this;
    return class FakePeer extends EventEmitter {
      constructor(a, b) {
        super();
        this.setMaxListeners(0);
        const id = typeof a === 'string' ? a : 'p' + Math.random().toString(36).slice(2);
        this.conns = new Set(); this.destroyed = false; this.disconnected = false; this.open = false;
        this.on('error', () => {});
        setTimeout(() => {
          if (hub.down) { this.emit('error', { type: 'network' }); return; }
          if (hub.peers.has(id)) { this.emit('error', { type: 'unavailable-id' }); return; }
          this.id = id; hub.peers.set(id, this); this.open = true; this.emit('open', id);
        }, 1);
      }
      connect(id) {
        const mine = new Conn(), theirs = new Conn();
        mine.fp = [mine.id, theirs.id]; theirs.fp = [theirs.id, mine.id]; // 실제 연결의 DTLS 지문 대신
        mine.other = theirs; theirs.other = mine; mine.owner = this; theirs.owner = null;
        setTimeout(() => {
          const t = hub.peers.get(id);
          if (hub.down) return;
          if (!t || t.frozen) { this.emit('error', { type: 'peer-unavailable', message: 'Could not connect to peer ' + id }); return; }
          theirs.owner = t; t.conns.add(theirs); this.conns.add(mine);
          t.emit('connection', theirs);
          mine.open = theirs.open = true;
          theirs.emit('open'); mine.emit('open');
        }, 1);
        return mine;
      }
      off(e, f) { return this.removeListener(e, f); }
      destroy() { if (this.destroyed) return; this.destroyed = true; if (hub.peers.get(this.id) === this) hub.peers.delete(this.id); for (const c of [...this.conns]) c.close(); }
      reconnect() { setTimeout(() => { const o = hub.peers.get(this.id); if (this.destroyed) return; if (o && o !== this) { this.emit('error', { type: 'unavailable-id' }); this.emit('disconnected'); return; } hub.peers.set(this.id, this); this.disconnected = false; this.emit('open', this.id); }, 1); }
      // 공개 서버와만 끊김: 이름은 풀리고, 이미 이어진 연결은 그대로
      drop() { this.disconnected = true; if (hub.peers.get(this.id) === this) hub.peers.delete(this.id); this.emit('disconnected'); }
      // 갑자기 꺼짐: 연결은 끊기지만 공개 서버에는 이름이 한동안(실제로는 1분쯤) 남는다
      crash() { this.frozen = true; for (const c of [...this.conns]) c.close(); setTimeout(() => { if (hub.peers.get(this.id) === this) hub.peers.delete(this.id); }, 2500); }
    };
  }
}
class Conn extends EventEmitter {
  constructor() { super(); this.id = Math.random().toString(36).slice(2); this.open = false; this.on('error', () => {}); }
  send(s) { if (!this.open) return; bytes += s.length; msgs++; setImmediate(() => { if (this.other.open) this.other.emit('data', s); }); }
  close() { if (this.closed) return; this.closed = true; this.open = false; this.owner && this.owner.conns.delete(this); setImmediate(() => { this.emit('close'); this.other.close(); }); }
}

// 편집기 대신: 조각 묶음 하나. 막는 때(busy)를 흉내 낸다
class Editor {
  constructor(units = {}) { this.u = { ...units }; this.busy = false; this.loads = 0; }
  exportUnits() { return this.busy ? null : { ...this.u }; }
  isSafe() { return !this.busy; }
  loadAll(units) { this.u = {}; for (const [k, v] of Object.entries(units)) if (v != null) this.u[k] = v; this.loads++; }
  apply(toApply, cur, prevOf, rebase) { rebase({ ...this.u }, false); for (const [k, v] of Object.entries(toApply)) if (v == null) delete this.u[k]; else this.u[k] = v; return false; }
  // 사람이 하는 편집
  edit(k, f) { this.u[k] = M.stable(f(JSON.parse(this.u[k]))); }
  addObj(id, name, scene = 's1') { this.u['obj:' + id] = M.stable({ id, name, scene, objectType: 'sprite', entity: { x: 0, y: 0 }, sprite: { pictures: [{ id: id + 'p' }], sounds: [] }, selectedPictureId: id + 'p' }); this.u['code:' + id] = '[]'; this.edit('objOrder', o => [...o, id]); }
  delObj(id) { delete this.u['obj:' + id]; delete this.u['code:' + id]; this.edit('objOrder', o => o.filter(x => x !== id)); }
}
let bid = 0;
const num = (v, id) => ({ id: id || 'n' + (bid++).toString(36), type: 'number', params: [String(v)], statements: [], x: 0, y: 0 });
const blk = (type, params = [], statements = [], id) => ({ id: id || 'b' + (bid++).toString(36), type, params, statements, x: 0, y: 0 });
const thread = (...bs) => [blk('when_run_button_click', [null]), ...bs];

function project(objs = 3) {
  const p = { scenes: [{ id: 's1', name: '장면 1' }], objects: [], variables: [{ id: 'v1', name: '점수', value: '0', variableType: 'variable' }], messages: [], functions: [], tables: [], speed: 60 };
  for (let i = 0; i < objs; i++) p.objects.push({ id: 'o' + i, name: '오브젝트' + i, scene: 's1', objectType: 'sprite', entity: { x: 0, y: 0 }, sprite: { pictures: [{ id: 'p' + i }], sounds: [] }, selectedPictureId: 'p' + i, script: JSON.stringify([thread(blk('move_direction', [num(10)]), blk('repeat_basic', [num(5), null], [[blk('move_x', [num(1)]), blk('move_y', [num(2)])]]))]) });
  p.functions.push({ id: 'f1', type: 'normal', localVariables: [], useLocalVariables: false, content: JSON.stringify([[blk('function_create', [blk('function_field_label', ['함수', null]), null], [[blk('move_x', [num(3)])]])]]) });
  return M.projectToUnits(p);
}

const prints = conn => conn.fp;
const T = { ask: 400, signal: 400, dial: 400, lost: 120, turn: 200, retry: 60, probe: 150, jitter: 40 };
let nUser = 0;
const users = [];
class User {
  constructor(hub, { team, key, name, inv, js, ok, store, units, log }) {
    Object.assign(this, { hub, team, name, store: store || new R.MemStore(), toasts: [], denied: [], conflicts: [], asides: 0 });
    this.me = { key, mid: key.mid, name, inv, js, ok };
    this.cid = 'cid' + (++nUser); users.push(this);
    this.ed = new Editor(units);
    this.log = log || ((...a) => { if (process.env.V) console.log(`[${name}]`, ...a); });
  }
  async open() { this.repo = await new R.Repo(this.store, { log: this.log, saveMs: 30 }).open(); return this; }
  static async boss(hub, units, opt = {}) {
    const key = await I.newKey();
    const team = { id: U.rid(6), name: '시험팀', secret: U.rid(8), owner: key.pub };
    const u = await new User(hub, { team, key, name: '팀장', ...opt }).open();
    u.ed.loadAll(units);
    const C = u.repo;
    await I.selfRec(team, u.me, C);
    C.putRec({ k: 'b/main', t: 1, by: key.mid, d: { by: key.mid, t: 1 } });
    C.create('main', units, u.me);
    u.br = 'main';
    return u;
  }
  // 초대장 { rec: 기록, jwk: 링크에만 있는 비밀 열쇠 }
  async invite(role = 'editor', scope = null) { return I.newInvite(this.team, this.me.key, { role, scope }, this.repo.clock()); }
  // 초대장 없애기(main.js의 offInvite와 같음)
  async revoke(v, out = null) { const i = this.repo.recs.get(v.rec.k) || v.rec, keep = [...this.repo.recs.values()].filter(r => r.k.startsWith('m/') && r.d.inv && r.d.inv.k === i.k).map(r => r.k.slice(2)).filter(m => m !== out && (this.guest.roster.get(m)?.level ?? -1) >= 0); return this.ask('rec', { list: [await this.sign(i.k, { role: i.d.role, scope: i.d.scope, key: i.d.key, off: true, keep })] }); }
  async with(name, v) { const key = await I.newKey(); return new User(this.hub, { team: this.team, key, name, inv: v.rec, js: await I.joinSig(this.team, v.jwk, key.mid) }).open(); }
  async friend(name, role = 'editor', scope = null) { return this.with(name, await this.invite(role, scope)); }
  async sign(k, d) { return I.signRec(this.team, this.me.key, k, d, this.repo.clock(k)); }
  // 편집 하나로 모두에게 간 것을 확인할 때
  setRole(u, role, scope = null) { return I.roleRec(this.team, this.me.key, this.repo.recs, u.me.mid, role, scope, this.repo.clock('c/' + u.me.mid)).then(r => this.ask('rec', { list: [r] })); }
  get c() { return this.guest.client; }
  start(br = 'main') {
    this.br = this.br || br;
    const g = this.guest = new Guest({
      repo: this.repo, team: this.team, me: this.me, adapter: this.ed, cid: this.cid, log: this.log,
      hooks: { onNote: (k, m) => this.toasts.push(m), onDenied: d => this.denied.push(d), onConflict: k => this.conflicts.push(...k), onApplyError: e => this.toasts.push('오류 ' + e.stack), onKicked: () => { this.kicked = true; this.net.stop(); }, onRoster: r => this.net.recheck(r), onAside: () => { this.asides++; } },
    });
    const enter = async link => { await g.attach(link); g.sid = link.sid; await g.enter(this.br); this.ready = true; };
    this.net = new Net({
      repo: this.repo, team: this.team, me: this.me, cid: this.cid, log: this.log, Peer: this.hub.Peer, time: T, prints,
      hooks: {
        makeHost: async io => { const h = new Host({ repo: this.repo, team: this.team, log: this.log, wipEvery: 100, ...io }); await h.start(); return h; },
        onHost: enter, onGuest: enter, onDown: () => { const n = g.turn(); this.ready = false; g.detach(); return n; }, onMessage: m => g.onMessage(m),
        onAsk: async (m, a) => { if (m === 'commits') return a.ids.map(i => this.repo.commits.get(i)).filter(Boolean); if (m === 'wip') return this.repo.wip(a.br); if (m === 'blobs') return Object.fromEntries(await this.repo.localBlobs(a.hs)); throw new Error('?'); },
      },
    });
    this.net.start();
    this.tick = setInterval(() => { if (this.c) { this.c.reconcile(); g.fill(); } }, 15);
    return this;
  }
  async go(br) { this.br = br; await this.guest.enter(br); }
  ask(m, a) { return this.guest.ask(m, a); }
  stop() { clearInterval(this.tick); this.net.leaving(); this.net.stop(); this.repo.flush(); this.ready = false; }
  crash() { clearInterval(this.tick); this.net.on = false; const h = this.net.host; if (h) h.stop(); clearInterval(this.net.probeT); if (this.net.room) this.net.room.crash(); if (this.net.peer) this.net.peer.crash(); this.net.host = null; this.net.up = null; this.ready = false; }
  reopen(hub = this.hub) { const u = new User(hub, { team: this.team, key: this.me.key, name: this.name, inv: this.me.inv, js: this.me.js, ok: this.me.ok, store: this.store }); u.br = this.br; return u.open(); }
}
async function until(f, what, ms = 15000) { const t = Date.now(); let e; while (Date.now() - t < ms) { try { if (await f()) return; } catch (x) { e = x; } await sleep(10); } if (process.env.V) for (const u of users) if (u.net && (u.net.on || u.net.host)) console.log('상태', u.name, u.cid, { on: u.net.on, state: u.net.state, slot: u.net.slot, host: !!u.net.host, links: u.net.links.size, room: u.net.room && [u.net.room.id, u.net.room.destroyed, !!u.net.room.frozen, u.hub.peers.get(u.net.room.id) === u.net.room], up: u.net.up && [u.net.up.open, u.net.up.sidThere], looping: u.net.looping, ready: u.ready, client: !!u.c }); throw new Error('기다림 초과: ' + what + (e ? ' ' + e.message : '')); }
const same = (...us) => { const s = us.map(u => M.stable(u.ed.u)); return s.every(x => x === s[0]); };
const quiet = us => us.every(u => u.ready && u.c && !u.c.inflight && !u.c.behindKeys().length && !u.c.dirtyKeys(u.ed.u).length);
const settled = (us, ms) => until(() => quiet(us) && same(...us), '모두 같아짐 ' + us.map(u => u.name + ':' + (u.net.state || '') + (u.ready ? '' : '!')), ms);

let pass = 0, failed = 0;
async function test(name, fn) {
  const t = Date.now();
  try { await fn(); pass++; console.log(`  ok   ${name} (${Date.now() - t}ms)`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${e.stack.split('\n').slice(0, 4).join('\n       ')}`); }
}
const ok = (c, m, x) => { if (!c) throw new Error(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const rejects = async (p, re, m) => { try { await p; } catch (e) { if (re.test(e.message)) return; throw new Error(`${m}: 다른 까닭 "${e.message}"`); } throw new Error(m + ': 막히지 않음'); };
const done = () => { console.log(`\n${pass} 통과, ${failed} 실패`); process.exit(failed ? 1 : 0); };
module.exports = { T, prints, Conn, M, U, I, M3, R, Host, Guest, Net, Hub, Editor, User, project, num, blk, thread, sleep, until, same, settled, quiet, test, ok, rejects, done, nn, stats: () => ({ bytes, msgs }) };
