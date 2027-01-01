// 팀 하나의 방: 본인 확인, 속도 제한, 저장과 보내기의 차례. Cloudflare와 떨어져 있어 node 시험에서도 그대로 돌아간다.
// 약속: 저장된 것만 알린다. 편집과 그 답은 일지에 적힌 다음에 나가므로, 서버가 꺼져도 "받았다"고 들은 편집은 남아 있다.
import U from '../../extension/src/util.js';
import I from '../../extension/src/ident.js';
import R from '../../extension/src/repo.js';
import { Host, Refuse } from './host.js';
import { near } from './gate.js';
import { Meter } from './meter.js';

// entries 모든 커밋이 바꾼 조각 수의 합, recs 기록(의견·PR·잠금·팀원) 전체의 글자 수,
// old 지나간 값, mem 최근에 읽은 조각, held 작업본 하나가 들고 있는 글, heavy 편집 하나가 다루는 글이 이보다 많으면 조금씩 나눠 확인한다, bulk 한꺼번에 이보다 많이 바뀌면 글을 돌리지 않고 다시 받게 한다 (모두 글자 수)
// rows·q·t·r 무료 계정의 하루 한도: 쓴 줄, 요청, 깨어 있는 시간(초, 13,000GB-s ÷ 0.128GB), 읽은 줄(2026-12-17 Cloudflare 문서)
// share 서버에 팀이 둘 이상일 때 한 팀이 하루 한도의 얼마까지 쓸 수 있는가, one 한 사람이 보내는 말은 하루 한도의 얼마까지
// journal 일지가 이만큼 쌓이면 작업본째 저장하고 비운다
export const LIMITS = { members: 100, conns: 200, project: 40e6, unit: R.UNIT, units: 8000, team: 400e6, commits: 20000, entries: 1e6, recs: 3e6, rows: 100000, q: 100000, t: 101562, r: 5e6, share: 0.6, one: 0.1, journal: 400, old: 6e6, mem: 12e6, held: 6e6, heavy: 6e6, bulk: 1.5e6, msg: 12e6 };
// [1초에 몇 번, 몰아서 몇 번까지]
const RATE = { all: [30, 600], cur: [5, 20], where: [5, 20], chat: [0.5, 6], put: [8, 40], ask: [30, 200], heavy: [2, 25] };
// 본인 확인에 실패한 주소: 10분 동안 벌점이 STRIKES를 넘으면 그 주소를 받지 않는다. 학교처럼 여럿이 한 주소를 쓰는 곳에서 못 쓰는 초대장을 돌려도 닿지 않는 크기
const STRIKES = 100, STRIKE_MS = 600000;
// 채팅: 글 하나의 길이, 남겨 두는 수(늦게 들어온 사람에게 보여 줌)
const CHAT_MAX = 300, CHAT_KEEP = 50;
const LIGHT = new Set(['commits', 'blobs', 'up', 'lock']);
// 이만큼 보낼 때마다 받았다는 답을 듣는다. 답을 못 들은 글이 모두 합쳐 AIR를 넘으면 새로 읽어 주지 않고, 한 연결이 AIR를 넘거나 모두 합쳐 AIR_ALL을 넘으면 끊는다
const BULKY = 2e5, AIR = 12e6, AIR_ALL = 36e6, AIR_MS = 90000;
// 모두가 한꺼번에 많이 고쳐 떠 있는 글이 SLOW를 넘으면, 제 몫(SLOW ÷ 사람 수)보다 밀린 사람에게는 변경을 더 보내지 않다가 밀린 것이 다 가면 바뀐 조각만 다시 받게 한다(끊지 않는다)
const SLOW = 6e6;
const INN = 24e6; // 받아서 아직 처리하지 못한 글은 모두 합쳐 이만큼까지
const WORK = [5e6, 30e6], LINE = 60; // 한 사람의 일: 1초에 다루어 주는 글, 몰아서 이만큼까지. 넘으면 그 사람의 다음 일을 늦춘다. 한 연결이 줄 세울 수 있는 일의 수
const AUTH_MS = 15000, DEAD_MS = 150000, DAY = 864e5;

export class Room {
  // conns(): 지금 이어진 연결 모두. 연결은 { att, setAtt(값), send(글), close(번호), seen() → 마지막으로 살아 있던 때 }
  // att: 본인 확인 전 { s: 0, n 문제, h 서버 주소, at }, 뒤 { s: 1, sid, mid, cid, key, lv, br, where } — 서버가 잠들었다 깨어도 남는다
  // only(): 이 서버에 팀이 이 팀뿐인가
  constructor({ team, store, conns, erase, only = async () => false, limits = {}, now = Date.now, log = () => {}, luck }) {
    Object.assign(this, { team, store, conns, now, log, only, onErase: erase, limits: { ...LIMITS, ...limits } });
    const { q, t, r, rows: w } = this.limits; this.meter = new Meter(store, { now, luck, most: { q, t, r, w } }); this.seen = { r: 0, w: 0 }; this.inside = 0;
    this.pend = []; this.out = []; this.at = 0; this.ips = new Map(); this.ipT = 0; this.bad = new Map(); this.badT = 0; this.paced = 1; this.air = 0; this.inn = 0; this.reading = 0; this.waits = []; this.debts = new Map();
  }
  list() { return this.conns().filter(c => c.att && c.att.s === 1).map(c => ({ ...c.att, conn: c })); }

  // ── 오늘 쓴 양 ──
  // 요금이 매겨지는 것만 센다. 시간은 일을 하고 있거나 타이머가 남아 잠들지 못한 동안만(잠들 수 있는 채로 쉬는 시간은 무료)
  tick(q = 0) {
    const t = this.now(), { meter: m, store: s, seen } = this;
    if (q) m.add('q', q);
    if (this.awake) m.add('t', Math.min(120, (t - this.tickAt) / 1000));
    this.tickAt = t; this.awake = !!(this.inside > 0 || this.timer || this.going || this.air > 0);
    const r = s.reads - seen.r, w = s.rows - seen.w;
    seen.r = s.reads; seen.w = s.rows;
    m.add('r', r); m.add('w', w);
    const k = this.pace();
    if (k !== this.paced && !this.dead) { this.paced = k; const text = JSON.stringify({ t: 'pace', k }); for (const s of this.list()) this.now_(s.conn, text); }
    if (!this.dead && !this.closing && this.freeDay !== m.day.d && m.part >= this.limits.share) { this.closing = true; this.shut().catch(e => this.log('하루 몫', e)); }
  }
  // 커서를 얼마나 덜 보낼지: 오늘 쓴 요청·시간이 몫의 40%를 넘으면 세 배 드물게(3), 70%를 넘으면 안 보냄(0)
  pace() {
    const { q, t, share } = this.limits, v = this.meter.day, mine = Number.isFinite(share) && this.freeDay !== v.d ? share : 1, used = Math.max(v.q / q, v.t / t) / mine;
    return used < 0.4 ? 1 : used < 0.7 ? 3 : 0;
  }
  // 이 팀의 하루 몫을 다 썼다: 들어온 편집을 저장하고 모두 끊는다. 서버에 이 팀뿐이면 나눌 상대가 없으므로 그대로 둔다
  async shut() {
    if (await this.only().catch(() => false)) { this.freeDay = this.meter.day.d; this.closing = false; return; }
    if (this.host) { let t; await Promise.race([this.host.run(() => {}).then(() => this.drain(true)), new Promise(go => { t = setTimeout(go, 5000); })]).catch(() => {}); clearTimeout(t); }
    if (!this.dead) this.end(4014);
  }
  // 한 사람이 오늘 시킨 일: 보낸 말 하나에 1, 달라고 한 조각·커밋 하나에 0.5. 확장을 고쳐 쏟아붓는 팀원 하나가 팀의 하루 몫을 다 쓰지 못하게 한다.
  // 하루 기록에 적으므로 서버가 잠들었다 깨도(말을 몰아 보내고 쉬기를 되풀이해도) 지워지지 않는다
  spoke(mid, n = 0) { const max = this.limits.q * 20 * this.limits.one; return this.meter.who(mid, n, Math.max(1, Math.floor(max / 100))) <= max; }
  // 관리 명령(server/teams.mjs)에 보여 줄 것. 작품은 읽지 않는다
  stat() {
    if (!this.store.exists()) return null;
    const team = this.store.get('team') || {}, gc = this.store.get('gc');
    return { name: team.name || '', made: team.t || 0, last: Math.max(team.t || 0, Array.isArray(gc) ? gc[0] : gc || 0), people: this.store.count('r:m/'), now: this.list().length, size: this.store.size(), part: this.meter.part };
  }

  // ── 저장소 ──
  create({ pub, name, teamName }) {
    if (this.store.exists()) throw new Error('이미 있는 팀');
    const mid = U.rid(8), t = this.now();
    this.store.init();
    const kv = new Map([['team', { name: I.cleanName(teamName, '팀', 30), t, id: this.team }], ['x:k:' + U.sha(pub, 64), { m: mid, t }], ['r:m/' + mid, { k: 'm/' + mid, t, by: mid, d: { name: I.cleanName(name), role: 'owner', scope: null, first: t } }], ['r:s', { k: 's', t, by: mid, d: { approvals: 1 } }]]);
    this.store.write([], { c: new Map(), kv }, null, false);
  }
  // 만들기만 하고 첫 작품을 안 올린 팀인가. 'later': 지금 누가 들어와 있어 아직 모름
  async unused() { return !this.store.exists() ? 'empty' : (await this.load()).repo.branches().length ? 'used' : this.list().length ? 'later' : 'empty'; }
  load() {
    if (!this.loading) this.loading = (async () => {
      const repo = await new R.Repo(this.store, { manual: true, limit: this.limits.mem, log: this.log }).open();
      const host = new Host({
        repo, limits: this.limits, now: this.now, log: this.log,
        io: {
          sessions: () => this.list(),
          send: (s, msg) => { this.send(s.conn, msg); if (msg.t === 'redo') this.owe(s.conn); },
          all: (msg, f) => { let text = null; for (const s of this.list()) if (f(s)) { this.send(s.conn, text ??= JSON.stringify(msg)); if (msg.t === 'redo') this.owe(s.conn); } },
          set: (s, o) => { Object.assign(s, o); s.conn.setAtt({ ...s.conn.att, ...o }); },
          journal: e => { this.pend.push(e); },
          kick: (f, code) => { for (const s of this.list()) if (f(s)) this.drop(s.conn, code); },
          erase: () => this.erase(),
          full: () => this.store.size() > this.limits.team,
          done: () => this.kick(),
          drain: () => this.drain(),
          cost: (s, n) => this.charge(s.mid, n),
        },
      });
      host.replay(repo.journal); repo.journal = null;
      this.repo = repo; this.host = host;
      return host;
    })();
    return this.loading;
  }
  // 하루에 쓸 수 있는 줄이 정해져 있어, 앞에 쓴 뒤 이만큼 지나기 전에 온 편집은 모았다가 한 번에 쓴다(그만큼 남에게 조금 늦게 보인다).
  // 조용하다가 온 편집은 기다리지 않는다. 여덟 명까지는 0.25초, 스무 명부터는 0.6초이고(39명이 쉬지 않고 고칠 때 줄 한도가 요청 한도보다 늦게 차는 만큼), 많이 쓴 날은 더 모은다
  gap() {
    const used = this.meter.day.w / this.limits.rows;
    return used < 0.2 ? Math.min(600, Math.max(250, this.conns().length * 30)) : used < 0.5 ? 2000 : used < 0.8 ? 4000 : 8000;
  }
  busy() { return this.pend.length > 0 || this.out.length > 0 || !!(this.repo && this.repo.pending()); }
  kick() {
    if (this.dead || this.going || !this.busy()) return;
    const t = this.now();
    if (this.at > t) this.at = 0; // 시계가 뒤로 갔다: 기다리기만 되풀이하지 않게
    const wait = this.at + this.gap() - t;
    if (wait > 0) { if (!this.timer) this.timer = setTimeout(() => { this.tick(); this.timer = null; this.kick(); }, wait); return; }
    this.flush();
  }
  // 모아 둔 것을 한 거래로 쓰고, 그다음에야 기다리던 말을 내보낸다
  flush() {
    this.going = true; this.at = this.now();
    this.wrote = new Promise(ok => { this.written = ok; });
    try {
      let text = this.pend.length ? JSON.stringify(this.pend) : null;
      if (text && text.length > 3e5) for (const br of new Set(this.pend.map(e => e.br))) this.host.save(br); // 한 줄에 넣기엔 큰 편집: 작업본째 저장한다
      const count = this.pend.length, reset = this.reset === true, q = this.repo.take(), out = this.out;
      const need = this.pend.filter(e => e.s > (q.kv.get('w:' + e.br)?.s || 0));
      this.pend = []; this.out = []; this.reset = false;
      if (need.length !== count) text = need.length ? JSON.stringify(need) : null;
      const end = blobs => {
        if (this.dead) return;
        this.store.write(blobs, q, text, reset);
        this.repo.going = null; this.going = false;
        if (reset) { this.logged = 0; this.compacting = false; } else this.logged = (this.logged || 0) + (text ? text.length : 0);
        for (const [c, t, u] of out) this.now_(c, t, u);
        this.written();
        this.tick();
        if (!this.compacting && (this.store.slot > this.limits.journal || this.logged > 4e6)) { this.compacting = true; this.host.run(async () => { await this.host.compact(); this.reset = true; }).catch(e => this.crash(e)); if (this.tight()) this.tidy(this.host); }
        this.kick();
      };
      if (q.b.size) this.store.pack(q.b).then(end).catch(e => this.crash(e)); else end([]);
    } catch (e) { this.crash(e); }
  }
  // 지금까지 모은 것을 간격을 기다리지 않고 바로 쓴다. 큰 글을 여러 개 받을 때 기억에 쌓이지 않게
  // all: 아직 안 나간 편집과 답까지 모두
  async drain(all = false) {
    while (!this.dead && (this.going || (all ? this.busy() : this.repo.pending()))) { if (!this.going) { clearTimeout(this.timer); this.timer = null; this.flush(); } await this.wrote; }
    if (this.dead) throw new Refuse('다시 이어지는 중이에요.');
  }
  // 저장에 실패하면(하루 한도, 공간) 기억에 있는 것을 믿을 수 없다. 모두 끊고 저장된 데서 다시 시작한다.
  // 아직 답을 못 받은 편집은 보낸 사람이 갖고 있다가 다시 보낸다
  crash(e) { if (this.dead) return; this.log('저장 실패', e); this.end(4013); }
  end(code) { this.dead = true; if (this.host) this.host.stopped = true; if (this.written) this.written(); this.wake(); clearTimeout(this.timer); for (const c of this.conns()) this.drop(c, code); }
  async erase() { await this.onErase(); setTimeout(() => this.end(4004), 200); }

  // ── 보내기 ──
  now_(conn, text, upd = false) {
    if (upd && (conn.behind ||= this.air > SLOW && (conn.airN || 0) > SLOW / Math.max(1, this.conns().length))) return;
    try {
      conn.send(text);
      if (!conn.att || conn.att.s !== 1) return;
      // 받는 쪽이 느리거나 일부러 안 읽으면 보낸 글이 서버 기억에 쌓인다. 어느 만큼 보낼 때마다 번호를 붙여 보내고, 그 번호를 돌려받아야 다 간 것으로 친다
      conn.sent = (conn.sent || 0) + text.length;
      if (conn.sent < BULKY) return;
      const n = U.rid(6), len = conn.sent;
      conn.sent = 0;
      (conn.air ??= new Map()).set(n, len); this.air += len; conn.airN = (conn.airN || 0) + len;
      conn.airT ??= setTimeout(() => this.drop(conn, 4029), AIR_MS);
      conn.send(JSON.stringify({ t: 'ok', n }));
      if (conn.air.size > 1 && conn.airN > AIR) this.drop(conn, 4029);
      else if (this.air > AIR_ALL) this.drop(this.list().map(s => s.conn).sort((a, b) => (b.airN || 0) - (a.airN || 0))[0], 4029);
    } catch { /* 이미 끊김 */ }
  }
  landed(conn, n) {
    const len = conn.air && conn.air.get(n);
    if (!len) return;
    conn.air.delete(n); this.air -= len; conn.airN -= len;
    clearTimeout(conn.airT); conn.airT = conn.air.size ? setTimeout(() => this.drop(conn, 4029), AIR_MS) : undefined;
    this.wake();
    if (conn.behind && !conn.air.size && conn.att.s === 1) { conn.behind = false; if (conn.att.br) { this.send(conn, { t: 'redo', br: conn.att.br }); this.owe(conn); } }
  }
  forget(conn) { for (const n of [...(conn.air || new Map()).keys()]) this.landed(conn, n); }
  wake() { for (const go of this.waits.splice(0)) go(); }
  // 조각이나 커밋을 읽어 준다. 한 사람에게는 앞의 것이 다 간 다음에, 모두 합쳐 한꺼번에 넷까지만
  async read(conn, f) {
    await this.rest(conn);
    while (this.reading >= 4 || this.air > AIR || conn.reading || (conn.air && conn.air.size)) { if (this.dead || conn.att.s !== 1) return; await new Promise(go => this.waits.push(go)); }
    this.reading++; conn.reading = true;
    try { return await f(); } finally { this.reading--; conn.reading = false; this.wake(); }
  }
  // 아직 저장되지 않은 것이 있으면 그 뒤에 보낸다
  send(conn, msg) { const str = typeof msg === 'string', text = str ? msg : JSON.stringify(msg), upd = str ? msg.startsWith('{"t":"upd"') : msg.t === 'upd'; if (this.going || this.busy()) this.out.push([conn, text, upd]); else this.now_(conn, text, upd); }
  // 까닭을 말로 먼저 보내고 끊는다. 닫힘 번호는 브라우저가 몇 초 늦게 알려 주거나, 중간에서 사라질 수 있다
  drop(conn, code) { conn.setAtt({ s: 9 }); this.forget(conn); this.now_(conn, JSON.stringify({ t: 'bye', c: code })); try { conn.close(code); } catch { /* 이미 끊김 */ } }

  // ── 들어오기 ──
  // 같은 주소에서 1분에 몇 번까지. 학교처럼 한 주소를 여럿이 쓰는 곳이 있어 넉넉하다. 주소는 기억에 1분만 두고 어디에도 적지 않는다
  here() { try { return this.store.exists(); } catch { return true; } } // 읽지 못하면 open이 까닭을 알려 준다
  // 본인 확인에 실패한 연결의 주소에 벌점을 준다. 주소는 연결과 함께 기억에만 있고 어디에도 적지 않는다
  strike(conn, n) {
    const ip = conn.ip;
    if (ip === undefined) return;
    conn.ip = undefined; // 연결 하나는 한 번만
    const t = this.now();
    if (Math.abs(t - this.badT) > STRIKE_MS) { this.bad.clear(); this.badT = t; }
    if (this.bad.size < 5000 || this.bad.has(ip)) this.bad.set(ip, (this.bad.get(ip) || 0) + n);
  }
  // 못 들어오는 까닭을 알리고 끊는다
  refuse(conn, code, n = 1) { this.strike(conn, n); this.drop(conn, code); }
  // true: 받음, 'ban': 본인 확인에 거듭 실패한 주소, false: 지금은 안 받음
  admit(from) {
    const t = this.now(), ip = near(from);
    if (Math.abs(t - this.ipT) > 60000) { this.ips.clear(); this.ipT = t; }
    if (Math.abs(t - this.badT) <= STRIKE_MS && this.bad.get(ip) >= STRIKES) return 'ban';
    const n = (this.ips.get(ip) || 0) + 1;
    if (this.ips.size < 5000 || n > 1) this.ips.set(ip, n);
    if (n > 150) return false;
    // 문제를 받고도 답하지 않는 연결은 다음 사람이 올 때 치운다. 저마다 타이머를 걸면 그동안 서버가 잠들지 못해, 열쇠 없이 접속만 해도 하루 한도를 태울 수 있다
    const all = this.conns(), wait = all.filter(c => c.att && c.att.s === 0).sort((a, b) => a.att.at - b.att.at);
    while (wait.length && (wait.length >= 60 || Math.abs(t - wait[0].att.at) > AUTH_MS)) this.refuse(wait.shift(), 4029);
    return all.length < this.limits.conns + 60;
  }
  open(conn, host, from) {
    this.tick(1);
    const n = U.rid(24);
    if (from !== undefined) conn.ip = near(from);
    conn.setAtt({ s: 0, n, h: host, tm: this.team, at: this.now() });
    try { if (!this.store.exists()) { this.drop(conn, 4004); return; } } catch (e) { this.log('저장소 열기', e); this.drop(conn, 4013); return; }
    this.now_(conn, JSON.stringify({ t: 'hi', v: I.PROTOCOL, n }));
  }
  async auth(conn, m) {
    const { n, h, tm } = conn.att;
    conn.setAtt({ s: 2, at: this.now() }); // 문제 하나에 답은 한 번
    if (!m || m.t !== 'auth' || m.v !== I.PROTOCOL) return this.refuse(conn, 4009, 5);
    const token = m.k == null ? null : m.k, cid = typeof m.cid === 'string' && /^[0-9a-f]{12}$/.test(m.cid) ? m.cid : null;
    if (!cid || typeof m.pub !== 'string' || (token !== null && (typeof token !== 'string' || !I.TOKEN.test(token)))) return this.refuse(conn, 4001, 5);
    if (!await I.verify(m.pub, m.sig, I.authText({ host: h, team: tm, nonce: n, pub: m.pub, token }))) return this.refuse(conn, 4001, 5);
    const key = U.sha(m.pub, 64);
    // 서버가 잠들어 있을 때 모르는 열쇠가 오면, 저장된 것을 다 읽기 전에 한두 줄만 보고 돌려보낸다(아무 열쇠나 만들어 두드려 읽기 한도를 태울 수 없게)
    if (!this.loading && !this.store.get('x:k:' + key) && !(token && this.store.get('x:t:' + I.tokenHash(token)))) return this.refuse(conn, token ? 4006 : 4002);
    const host = await this.load();
    await host.run(() => {
      if (conn.att.s !== 2) return;
      const mid = host.enter(key, token, typeof m.name === 'string' ? I.cleanName(m.name) : '');
      if (typeof mid === 'number') return mid === 4007 ? this.drop(conn, mid) : this.refuse(conn, mid);
      if (!this.spoke(mid)) return this.drop(conn, 4014);
      const t = this.now();
      for (const s of this.list()) if ((s.mid === mid && s.cid === cid) || (s.conn.seen() || t) < t - DEAD_MS) { this.drop(s.conn, 4029); host.all({ t: 'pr', gone: s.sid }); }
      const on = this.list();
      if (on.filter(s => s.mid === mid).length >= 6) return this.drop(conn, 4008);
      if (on.length >= this.limits.conns) return this.drop(conn, 4007);
      const s = { s: 1, sid: U.rid(6), mid, cid, key, lv: host.role(mid).level, br: null, where: null };
      conn.setAtt(s);
      this.send(conn, { t: 'in', sid: s.sid, mid, team: this.repo.extra.get('team').name, pace: this.paced, chat: 1 });
      const past = host.sec('chat');
      if (past && past.length) this.send(conn, { t: 'chat', list: past });
      host.all({ t: 'pr', one: { sid: s.sid, mid, br: null, where: null } }, o => o.sid !== s.sid);
      if (!on.length) this.tidy(host);
    });
  }
  // 하루에 한 번, 아무도 없다가 첫 사람이 들어올 때 안 쓰는 조각을 지운다. 자리가 얼마 안 남았으면 한 시간에 한 번, 누가 있어도 한다
  // (올려 두고 아직 안 쓴 조각까지 지워질 수 있지만, 그러면 보낸 사람이 다시 올린다)
  tidy(host) {
    const was = this.repo.extra.get('gc') || [0, 0], at = Array.isArray(was) ? was : [was, 0], now = [this.now(), at[1] + 1];
    if (now[0] - at[0] < (this.tight() ? DAY / 24 : DAY)) return;
    this.repo.extra.set('gc', now); this.repo.q.kv.set('gc', now);
    host.run(async () => {
      await host.compact();
      const pre = this.repo.entries > 1e5 ? (now[1] % 16).toString(16) : ''; // 기록이 많으면 이름 첫 글자로 열여섯 번에 나눠 한다(기억을 아끼려고)
      const keep = this.repo.live_(pre), old = this.store.hashes(pre).filter(x => !keep.has(x.h) && !this.repo.unsaved(x.h)).slice(0, 5000), drop = old.map(x => x.h);
      if (drop.length < 300 && old.reduce((a, x) => a + x.n, 0) < 5e6) return;
      for (const h of drop) this.repo.drop(h);
      this.store.delBlobs(drop);
    }).catch(e => this.crash(e));
  }

  tight() { return this.store.size() > this.limits.team * 0.6; }

  // ── 받기 ──
  // 한 사람이 시킨 일의 양(다룬 글자 수). 많이 시킨 사람은 그 사람의 다음 일을 시작하기 전에 쉬게 해서 남이 기다리지 않게 한다
  debt(mid) { const t = this.now(), d = this.debts.get(mid) || { n: 0, t }; d.n = Math.max(0, d.n - Math.max(0, t - d.t) / 1000 * WORK[0]); d.t = t; this.debts.set(mid, d); return d; }
  charge(mid, n) { this.debt(mid).n += n; }
  async rest(conn) { for (let over; conn.att.s === 1 && !this.dead && (over = this.debt(conn.att.mid).n - WORK[1]) > 0;) await new Promise(go => setTimeout(go, Math.min(1000, over / WORK[0] * 1000))); }
  // 한 연결이 보낸 일은 보낸 차례대로 한다
  line(conn, f) {
    if ((conn.jobs || 0) >= LINE) { this.drop(conn, 4029); return Promise.resolve(); }
    conn.jobs = (conn.jobs || 0) + 1;
    const p = (conn.last || Promise.resolve()).then(async () => {
      await this.rest(conn);
      if (conn.att.s === 1 && !this.dead) return f();
    }).finally(() => { conn.jobs--; });
    conn.last = p.catch(() => {});
    return p;
  }
  owe(conn) { if (conn.rate?.heavy) conn.rate.heavy.n++; } // 다시 받으라고 한 만큼은 더 물어도 된다
  rate(conn, kind) {
    const [per, max] = RATE[kind], t = this.now(), b = (conn.rate ??= {})[kind] ??= { n: max, t };
    b.n = Math.min(max, b.n + Math.max(0, t - b.t) / 1000 * per); b.t = t;
    if (b.n < 1) return false;
    b.n--;
    return true;
  }
  async message(conn, data) { this.inside++; this.tick(1 / 20); try { await this.take(conn, data); } finally { this.inside--; this.tick(); } }
  async take(conn, data) {
    const a = conn.att;
    if (this.dead || !a || a.s === 9 || a.s === 2) return;
    if (a.s === 1 && !this.spoke(a.mid, 1)) return this.drop(conn, 4014);
    if (typeof data !== 'string') return this.drop(conn, 4009);
    if (data.length > (a.s === 0 ? 2000 : a.lv >= 1 ? this.limits.msg : 64000) || !this.rate(conn, 'all') || !R.light(data, 2e5)) return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5);
    // 큰 글을 여럿이 한꺼번에 올리면 풀어 보지도 않고 잠시 뒤 다시 하라고 한다
    if (data.length > 2e5 && this.inn > 0 && this.inn + data.length > INN) { const q = /^\{"t":"ask","q":(\d{1,15}),/.exec(data); if (!q) return this.drop(conn, 4029); this.now_(conn, JSON.stringify({ t: 'ans', q: +q[1], e: '서버가 바빠요. 잠시 뒤 다시 해 주세요.', busy: 1 })); return; }
    let m;
    try { m = JSON.parse(data); } catch { return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5); }
    this.inn += data.length;
    try {
      if (a.s === 0) { try { return await this.auth(conn, m); } finally { if (conn.att.s === 2) this.drop(conn, 4029); } } // 저장소가 바빠 끝내지 못했으면 다시 오게
      if (!m || typeof m !== 'object') return this.drop(conn, 4029);
      // 커서와 보는 곳은 저장소를 열지 않고 바로 넘긴다(잠든 서버를 깨우는 일을 가볍게)
      if (m.t === 'cur') { if (!this.rate(conn, 'cur') || !a.where || !a.where.object) return; const t = JSON.stringify({ t: 'cur', sid: a.sid, c: U.cleanCur(m.c) }); for (const s of this.list()) if (s.sid !== a.sid && s.br === a.br && s.where && s.where.object === a.where.object) this.now_(s.conn, t); return; }
      if (m.t === 'where') { if (!this.rate(conn, 'where')) return; conn.setAtt({ ...a, where: U.cleanWhere(m.where) }); const t = JSON.stringify({ t: 'pr', one: { sid: a.sid, mid: a.mid, br: a.br, where: conn.att.where } }); for (const s of this.list()) this.send(s.conn, t); return; }
      if (m.t === 'ok') return this.landed(conn, m.n);
      if (m.t === 'chat') return await this.chat(conn, m);
      if (m.t === 'put') return await this.put(conn, m);
      if (m.t === 'hello') return await this.hello(conn, m);
      if (m.t === 'ask') return await this.ask(conn, m);
    } catch (e) { this.log('받기', e); if (!this.host) { this.loading = null; this.crash(e); } } finally { this.inn -= data.length; } // 저장소를 열지 못함(하루 읽기 한도 등)
  }
  me(conn) { return { ...conn.att, conn }; }
  // 팀 채팅: 브랜치와 권한에 상관없이 모두에게 간다. 누가 보냈는지는 서버가 적는다
  async chat(conn, m) {
    const text = I.cleanName(m.m, '', CHAT_MAX);
    if (!text) return;
    if (!this.rate(conn, 'chat')) return this.send(conn, { t: 'chat', slow: 1 });
    const host = await this.load();
    await this.line(conn, () => host.run(() => {
      if (conn.att.s !== 1) return;
      const one = { mid: conn.att.mid, at: this.now(), m: text };
      host.setSec('chat', [...(host.sec('chat') || []), one].slice(-CHAT_KEEP));
      host.all({ t: 'chat', one });
      this.kick();
    })).catch(e => this.log('채팅', e));
  }
  async put(conn, m) {
    if (!this.rate(conn, 'put')) return this.drop(conn, 4029);
    const host = await this.load(), pid = typeof m.pid === 'string' ? m.pid.slice(0, 80) : null;
    await this.line(conn, () => host.run(() => conn.att.s === 1 && host.onPut(this.me(conn), m))).catch(e => { this.log('편집', e); this.send(conn, { t: 'again', pid }); });
  }
  async hello(conn, m) {
    if (!this.rate(conn, 'heavy')) return this.drop(conn, 4029);
    const host = await this.load();
    await this.line(conn, () => host.run(() => conn.att.s === 1 && host.hello(this.me(conn), m.br))).catch(e => this.send(conn, { t: 'err', br: typeof m.br === 'string' ? m.br.slice(0, 40) : '', m: this.say(e) }));
  }
  async ask(conn, m) {
    const q = Number.isSafeInteger(m.q) ? m.q : 0, what = typeof m.m === 'string' ? m.m : '', read = what === 'blobs' || what === 'commits';
    const ans = o => { const t = { t: 'ans', q, ...o }; if (read) this.now_(conn, JSON.stringify(t)); else this.send(conn, t); };
    if (!this.rate(conn, 'ask') || (!LIGHT.has(what) && !this.rate(conn, 'heavy')) || (conn.asks || 0) >= 24) return ans({ e: '너무 자주 요청했어요. 잠시 뒤 다시 해 주세요.' });
    // 조각·커밋을 달라는 것은 말 하나로 수백 줄을 읽는다. 읽은 만큼 그 사람의 하루 몫에서 센다
    const many = what === 'blobs' ? m.a?.hs : what === 'commits' ? m.a?.ids : null;
    if (Array.isArray(many) && !this.spoke(conn.att.mid, Math.min(many.length, 400) / 2)) return this.drop(conn, 4014);
    conn.asks = (conn.asks || 0) + 1;
    const go = async () => { const host = await this.load(), r = await host.ask(this.me(conn), what, m.a); ans({ r: r === undefined ? null : r }); };
    try { await (read ? this.read(conn, go) : this.line(conn, go)); } catch (e) { if (!this.host) throw e; this.log('물음', what, e); ans({ e: this.say(e) }); } finally { conn.asks--; }
  }
  say(e) { return e instanceof Refuse ? e.message : '서버가 이 일을 하지 못했어요. 잠시 뒤 다시 해 주세요.'; }
  // 연결이 끊김. a: 끊기 전의 att
  closed(conn) {
    const a = conn.att;
    if (a && a.s === 0) this.strike(conn, 1); // 접속만 하고 끊음
    conn.setAtt({ s: 9 }); this.forget(conn);
    if (!a || a.s !== 1 || this.dead) return;
    for (const s of this.list()) this.send(s.conn, { t: 'pr', gone: a.sid });
    this.tick();
    if (this.host) this.host.run(() => {}).catch(() => {}); // 아무도 안 보게 된 브랜치를 저장하고 내려놓는다
  }
}
