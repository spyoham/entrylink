// 엔트리·브라우저·Cloudflare 없이 여러 명을 흉내 내는 도구. 서버의 room.js·host.js·store.js와 확장의 net.js·guest.js·repo.js는 진짜 그대로이고,
// 가짜인 것은 웹소켓과 편집기뿐이다. SQLite는 node에 든 진짜를 쓴다.
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import url from 'node:url';
globalThis.self = globalThis;
const require = createRequire(import.meta.url), HERE = path.dirname(url.fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, process.env.ROOT || '..');
const load = p => require(path.join(ROOT, 'extension', p));
export const M = load('lib/merge.js'), U = load('src/util.js'), I = load('src/ident.js'), M3 = load('src/merge3.js'), R = load('src/repo.js');
export const { Guest } = load('src/guest.js'), { Net, create } = load('src/net.js');
const srv = p => import(url.pathToFileURL(path.join(ROOT, 'server/src', p)));
export const { Room, LIMITS } = await srv('room.js'), { SqlStore } = await srv('store.js'), { Host } = await srv('host.js');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const nn = v => (v === undefined ? null : v);
export const S = v => M.stable(v);

// Cloudflare의 ctx.storage.sql과 같은 모양
export class Sql {
  constructor() { this.db = new DatabaseSync(':memory:'); this.fail = false; this.writes = 0; }
  exec(q, ...v) {
    const read = /^\s*SELECT/i.test(q);
    if (this.fail === 'all' || (this.fail && !read)) throw new Error('Exceeded allowed rows (시험)');
    const st = this.db.prepare(q), rows = read ? st.all(...v) : [], n = read ? 0 : Number(st.run(...v).changes);
    this.writes += n;
    return { toArray: () => rows, rowsWritten: n, rowsRead: rows.length };
  }
  get databaseSize() { return this.size ?? this.db.prepare('SELECT (SELECT page_count FROM pragma_page_count()) * (SELECT page_size FROM pragma_page_size()) AS n').get().n; }
  tx(f) { this.db.exec('BEGIN'); try { f(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
}

export const server_erased = []; // 지운 팀의 번호(Cloudflare에서는 이 번호로 명부에서 뺀다)
export const stats = { in: 0, inBytes: 0, out: 0, outBytes: 0 };
// 서버 하나: 팀마다 SQLite와 방. 방의 기억은 언제든 지워질 수 있다(nap: 잠들기 — 연결은 남음, die: 죽음 — 연결도 끊김)
export class Server {
  constructor({ host = 'srv.test', limits = {}, log } = {}) { if (process.env.HEAVY) limits = { heavy: 2000, ...limits }; // 모든 편집을 "글이 아주 많은 편집"으로 다루게
    if (process.env.TINY) limits = { held: 0, bulk: 0, mem: 2000, old: 4000, ...limits }; // 서버가 글을 바로바로 내려놓고, 병합·되돌리기는 늘 "다시 받기"로 하게
    Object.assign(this, { host, limits, teams: new Map(), down: false, skew: 0 }); this.log = log || ((...a) => { if (process.env.V) console.log('[서버]', ...a); }); }
  async make(pub, name, teamName) { const id = U.rid(16); const t = { id, sql: new Sql(), socks: new Set() }; this.teams.set(id, t); this.room(t).create({ pub, name, teamName }); return id; }
  team(id) { if (!this.teams.has(id)) this.teams.set(id, { id, sql: new Sql(), socks: new Set() }); return this.teams.get(id); }
  room(t) {
    if (!t.room || t.room.dead) {
      t.room = new Room({ team: t.id, store: new SqlStore(t.sql, f => t.sql.tx(f)), limits: this.limits, log: this.log, only: async () => (this.alone ?? [...this.teams.values()].filter(x => x.sql.db.prepare("SELECT name FROM sqlite_master WHERE name = 'r'").all().length).length < 2), now: () => Date.now() + this.skew, conns: () => [...t.socks].filter(c => !c.gone), erase: async () => { server_erased.push(t.room.repo.extra.get('team').id); t.sql = new Sql(); } });
    }
    return t.room;
  }
  // 방의 기억만 지운다. 아직 안 쓴 것이 있으면 진짜 서버는 잠들지 않으므로(타이머가 있음) 다 쓴 뒤에 한다
  async nap(id) { const t = this.team(id); for (let i = 0; i < 1000 && (t.room?.busy() || t.room?.going || t.room?.timer || t.room?.host?.waiting); i++) await sleep(2); if (t.room) { t.room.dead = true; if (t.room.host) t.room.host.stopped = true; } t.room = null; for (const c of t.socks) c.rate = undefined; }
  async die(id) { const t = this.team(id), r = t.room; if (r) { r.dead = true; if (r.host) r.host.stopped = true; clearTimeout(r.timer); } t.room = null; for (const c of [...t.socks]) c.cut(1006); await sleep(5); }
  get WS() {
    const server = this;
    return class FakeWS {
      constructor(u) {
        const m = /^wss?:\/\/([^/]+)\/t\/([0-9a-f]{32})$/.exec(u);
        this.readyState = 0; this.url = u;
        setTimeout(() => {
          if (this.readyState !== 0) return;
          if (server.down || !m || m[1] !== server.host) { this.shut(1006); return; }
          const t = server.team(m[2]), room = server.room(t);
          if (room.admit(this.ip || 'ip') !== true) { this.shut(1006); return; }
          const c = this.conn = {
            att: null, gone: false, t0: Date.now(),
            setAtt: o => { const s = JSON.stringify(o); if (s.length * 3 > 16000) throw new Error('붙임표가 너무 큼'); c.att = JSON.parse(s); },
            send: s => { if (c.gone) throw new Error('닫힘'); stats.out++; stats.outBytes += s.length; setImmediate(() => { if (this.readyState === 1) this.onmessage?.({ data: s }); }); },
            close: code => c.cut(code),
            cut: code => { if (c.gone) return; c.gone = true; t.socks.delete(c); setImmediate(() => this.shut(code)); },
            seen: () => (this.deaf ? c.t0 : Date.now()) + (this.deaf ? 0 : server.skew),
          };
          this.t = t; t.socks.add(c); this.readyState = 1;
          room.open(c, server.host, this.ip);
        }, 1);
      }
      send(s) {
        if (this.readyState !== 1) throw new Error('닫힌 소켓');
        if (this.deaf) return;
        if (s === 'ping') { this.pinged = Date.now(); setImmediate(() => { if (this.readyState === 1) this.onmessage?.({ data: 'pong' }); }); return; }
        stats.in++; stats.inBytes += s.length;
        const c = this.conn;
        setImmediate(() => { if (!c.gone) server.room(this.t).message(c, s); });
      }
      shut(code) { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code }); }
      close(code = 1000) { if (this.readyState === 3) return; const c = this.conn; this.shut(code); if (c && !c.gone) { c.gone = true; this.t.socks.delete(c); setImmediate(() => server.room(this.t).closed(c)); } }
    };
  }
}

// 편집기 대신: 조각 묶음 하나. 막는 때(busy)를 흉내 낸다
export class Editor {
  constructor(units = {}) { this.u = { ...units }; this.busy = false; this.loads = 0; }
  exportUnits() { return this.busy ? null : { ...this.u }; }
  isSafe() { return !this.busy; }
  loadAll(units) { this.u = {}; for (const [k, v] of Object.entries(units)) if (v != null) this.u[k] = v; this.loads++; }
  apply(toApply, cur, prevOf, rebase) { rebase({ ...this.u }, false); for (const [k, v] of Object.entries(toApply)) if (v == null) delete this.u[k]; else this.u[k] = v; return false; }
  // 사람이 하는 편집
  edit(k, f) { this.u[k] = M.stable(f(JSON.parse(this.u[k]))); }
  addObj(id, name, scene = 's1') { this.u['obj:' + id] = M.stable({ id, name, scene, objectType: 'sprite', entity: { x: 0, y: 0, rotation: 0, direction: 90 }, sprite: { pictures: [{ id: id + 'p', name: '모양', fileurl: 'temp/b.png', dimension: { width: 10, height: 10 } }], sounds: [] }, selectedPictureId: id + 'p' }); this.u['code:' + id] = '[]'; this.edit('objOrder', o => [...o, id]); }
  delObj(id) { delete this.u['obj:' + id]; delete this.u['code:' + id]; this.edit('objOrder', o => o.filter(x => x !== id)); }
}
let bid = 0;
export const num = (v, id) => ({ id: id || 'n' + (bid++).toString(36), type: 'number', params: [String(v)], statements: [], x: 0, y: 0 });
export const blk = (type, params = [], statements = [], id) => ({ id: id || 'b' + (bid++).toString(36), type, params, statements, x: 0, y: 0 });
export const thread = (...bs) => [blk('when_run_button_click', [null]), ...bs];
export function project(objs = 3) {
  const p = { scenes: [{ id: 's1', name: '장면 1' }], objects: [], variables: [{ id: 'v1', name: '점수', value: '0', variableType: 'variable' }], messages: [], functions: [], tables: [], speed: 60 };
  for (let i = 0; i < objs; i++) p.objects.push({ id: 'o' + i, name: '오브젝트' + i, scene: 's1', objectType: 'sprite', entity: { x: 0, y: 0, rotation: 0, direction: 90 }, sprite: { pictures: [{ id: 'p' + i, name: '모양', fileurl: 'temp/a' + i + '.png', dimension: { width: 10, height: 10 } }], sounds: [] }, selectedPictureId: 'p' + i, script: JSON.stringify([thread(blk('move_direction', [num(10)]), blk('repeat_basic', [num(5), null], [[blk('move_x', [num(1)]), blk('move_y', [num(2)])]]))]) });
  p.functions.push({ id: 'f1', type: 'normal', localVariables: [], useLocalVariables: false, content: JSON.stringify([[blk('function_create', [blk('function_field_label', ['함수', null]), null], [[blk('move_x', [num(3)])]])]]) });
  return M.projectToUnits(p);
}

export const T = { open: 3000, ask: 5000, ping: 400, poke: 150, retry: 30, most: 150 };
const users = [];
export class User {
  constructor(server, { id, host = server.host, key, name, token, store }) {
    Object.assign(this, { server, id, name, toasts: [], denied: [], conflicts: [], asides: 0, br: 'main' });
    this.me = { key, name, token }; this.cid = U.rid(6); this.team = { id, host };
    this.store = store || new R.MemStore(); this.ed = new Editor();
    this.log = (...a) => { if (process.env.V) console.log(`[${name}]`, ...a); };
    users.push(this);
  }
  static async boss(server, units, name = '팀장') {
    const key = await I.newKey(), id = await server.make(key.pub, name, '시험팀'), u = new User(server, { id, key, name });
    u.ed.loadAll(units); u.first = units;
    await u.start();
    return u;
  }
  async open() { this.repo = await new R.Repo(this.store, { log: this.log, saveMs: 30 }).open(); }
  async start(br) {
    if (br) this.br = br;
    await this.open();
    const g = this.guest = new Guest({
      repo: this.repo, me: this.me, adapter: this.ed, cid: this.cid, log: this.log,
      hooks: { onNote: (k, m) => this.toasts.push(m), onDenied: d => this.denied.push(d), onConflict: k => this.conflicts.push(...k), onApplyError: e => this.toasts.push('오류 ' + e.stack), onCursor: (sid, c) => { (this.curs ||= []).push([sid, c]); } },
    });
    const up = async link => {
      this.link = link;
      await g.attach(link);
      if (this.first) { if (!this.repo.branches().length) await g.init(this.first); this.first = null; }
      await g.enter(this.br); this.ready = true; this.me.token = null;
    };
    this.net = new Net({
      team: this.team, me: this.me, cid: this.cid, log: this.log, WS: this.WS || this.server.WS, time: T,
      hooks: { onUp: l => { up(l).catch(e => { this.error = e; this.log('들어가기', e); }); }, onDown: () => { this.ready = false; g.detach(); }, onMessage: m => g.onMessage(m), onState: (s, d) => { this.state = s; this.code = d; } },
    });
    this.net.start();
    this.tick = setInterval(() => { if (this.c) this.c.reconcile(); }, 15);
    return this;
  }
  get c() { return this.guest.client; }
  ask(m, a) { return this.guest.ask(m, a); }
  invite(o = {}) { return this.ask('invite', { role: 'editor', ...o }); }
  async with(name, token, opt = {}) { const u = new User(this.server, { id: this.id, key: opt.key || await I.newKey(), name, token }); Object.assign(u, opt.set); await u.start(); return u; }
  async friend(name, role = 'editor', scope = null) { const u = await this.with(name, (await this.invite({ role, scope })).token); await until(() => u.ready, name + ' 들어옴'); return u; }
  async go(br) { this.br = br; await this.guest.enter(br); }
  get mid() { return this.guest.mid; }
  // PR을 열어 본 화면이 기억하는 커밋 번호(main.js의 prUnits와 같은 셈)
  async seen(br) { const w = await this.ask('wip', { br }); return Object.keys(w.ch).length ? R.commitId(this.repo.autoBody(br, w)) : w.head; }
  head(br = this.br) { return this.repo.headOf(br); }
  stop() { clearInterval(this.tick); this.net.stop(); this.ready = false; return this.repo.flush(); }
  // 인터넷이 끊김(서버는 아직 모름)
  cut() { if (!this.net.ws) return; this.net.ws.deaf = true; const ws = this.net.ws; ws.onmessage = null; this.net.fell(ws, 1006); }
}
export async function until(f, what, ms = 15000) { const t = Date.now(); let e; while (Date.now() - t < ms) { try { if (await f()) return; } catch (x) { e = x; } await sleep(5); } if (process.env.V) for (const u of users) console.log('상태', u.name, { st: u.state, code: u.code, ready: u.ready, err: u.error?.message, c: u.c?.status() }); throw new Error('기다림 초과: ' + what + (e ? ' ' + e.message : '')); }
export const same = (...us) => { const s = us.map(u => M.stable(u.ed.u)); return s.every(x => x === s[0]); };
export const quiet = us => us.every(u => u.ready && u.c && !u.c.resyncing && !u.guest.loading && !u.c.inflight && !u.c.behindKeys().length && !u.c.dirtyKeys(u.ed.u).length);
export const settled = (us, ms) => until(() => quiet(us) && same(...us), '모두 같아짐 ' + us.map(u => u.name + ':' + u.state + (u.ready ? '' : '!')), ms);

// 서버의 작업본을 통째로(시험에서만)
export const dump = async (sv, id, br = 'main') => { const r = sv.room(sv.team(id)), h = await r.load(); return h.run(async () => { const L = await h.live(br), u = {}, b = {}; for (const k of [...L.units.keys()]) { await L.hold([k]); u[k] = L.units.get(k); b[k] = L.bl.get(k); } return { units: u, bl: b }; }); };
// 확장을 거치지 않고 서버에 직접 붙는 사람(공격 시험용)
export class Raw {
  constructor(server, id) { this.got = []; this.asks = new Map(); this.q = 0; this.ws = new server.WS(I.wsUrl(server.host, id)); this.team = { id, host: server.host }; this.ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'ok') { if (!this.mute) this.send(m); } else if (m.t === 'ans') this.asks.get(m.q)?.(m); else if (m.t === 'bye') this.shut(m.c); else this.got.push(m); }; this.ws.onclose = e => this.shut(e.code); }
  shut(c) { this.code ||= c; for (const f of this.asks.values()) f({ e: '닫힘 ' + this.code }); }
  async wait(t, ms = 3000) { await until(() => this.code || this.got.some(m => m.t === t), '말 ' + t, ms); return this.got.find(m => m.t === t); }
  send(o) { this.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  async auth(key, { token, sign = {}, ...more } = {}) {
    const hi = await this.wait('hi');
    if (!hi) return null;
    const sig = await I.sign(key, I.authText({ host: this.team.host, team: this.team.id, nonce: hi.n, pub: key.pub, token, ...sign }));
    this.send({ t: 'auth', v: I.PROTOCOL, pub: key.pub, sig, cid: U.rid(6), name: '직접', ...(token ? { k: token } : {}), ...more });
    const r = await this.wait('in');
    if (r) Object.assign(this, r);
    return r;
  }
  ask(m, a) { const q = ++this.q; return new Promise(ok => { this.asks.set(q, ok); this.send({ t: 'ask', q, m, a }); }); }
  close() { this.ws.close(); }
}

let pass = 0, failed = 0;
const only = process.argv[2]; // 이름에 이 글이 든 시험만
export async function test(name, fn) {
  if (only && !name.includes(only)) return;
  const t = Date.now(), from = users.length;
  try { await fn(); pass++; console.log(`  ok   ${name} (${Date.now() - t}ms)`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${(e.stack || String(e)).split('\n').slice(0, 4).join('\n       ')}`); }
  for (const u of users.slice(from)) if (u.net) u.stop().catch(() => {});
}
export const ok = (c, m, x) => { if (!c) throw new Error(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
export const rejects = async (p, re, m) => { try { await p; } catch (e) { if (re.test(e.message)) return; throw new Error(`${m}: 다른 까닭 "${e.message}"`); } throw new Error(m + ': 막히지 않음'); };
export const done = () => { console.log(`\n${pass} 통과, ${failed} 실패`); process.exit(failed ? 1 : 0); };
