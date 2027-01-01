// 엔트리링크 서버(Cloudflare Workers + Durable Objects). 팀마다 Team 하나가 있고 그 안의 SQLite에 모두 저장된다.
//  GET  /          public/의 안내 글. 이 프로그램을 거치지 않아 아무리 많이 와도 하루 한도를 쓰지 않는다(wrangler.jsonc의 assets)
//  POST /new       팀 만들기(만들기 열쇠 CREATE_KEY가 있어야 함)
//  GET  /t/<팀>    웹소켓. 문지기(gate.js)를 지나고, 들어온 뒤 본인 확인을 한다(room.js)
//  POST /admin     팀 목록과 지우기(관리 열쇠 ADMIN_KEY가 있어야 함). 서버를 올린 사람이 teams.mjs나 확장의 '내 서버' 화면으로 쓴다
//  GET  /version.json  서버의 판(public/). 확장의 '서버 만들기' 화면이 서버가 열렸는지 볼 때 읽는다
// 기록(로그)에는 주소·이름·작품 내용을 남기지 않는다.
import { DurableObject } from 'cloudflare:workers';
import U from '../../extension/src/util.js';
import I from '../../extension/src/ident.js';
import { Room, LIMITS } from './room.js';
import { SqlStore } from './store.js';
import { Gate, GATE, near } from './gate.js';

const num = (v, def, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def; };
// 유료로 바꿔 ROWS_PER_DAY를 늘리면 다른 하루 한도도 같은 비율로 늘려 센다
const limitsOf = env => { const rows = num(env.ROWS_PER_DAY, LIMITS.rows, 1e9), k = rows / LIMITS.rows, share = num(env.TEAM_SHARE, LIMITS.share * 100, 100) / 100; return { rows, q: LIMITS.q * k, t: LIMITS.t * k, r: LIMITS.r * k, share: share < 1 ? share : Infinity, members: num(env.MAX_MEMBERS, LIMITS.members, 500), project: num(env.MAX_PROJECT_MB, 40, 48) * 1e6, team: num(env.MAX_TEAM_MB, 400, 9000) * 1e6 }; };
const origins = env => String(env.ALLOW_ORIGIN || 'https://playentry.org').split(',').map(s => s.trim()).filter(Boolean);
const log = (what, e) => console.warn(what, e instanceof Error ? e.name : ''); // 오류 글에는 작품 내용이 섞일 수 있어 종류만

const HEAD = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer' };
const gate = new Gate(), TEAM = /^[0-9a-f]{32}$/, EXT = /^chrome-extension:\/\/[a-p]{32}$/, strong = k => typeof k === 'string' && k.length >= 24, teamsOf = env => num(env.MAX_TEAMS, 20, 10000);
const index = env => env.INDEX.get(env.INDEX.idFromName('index')), team = (env, id) => env.TEAM.get(env.TEAM.idFromName(id));
const busy = cors => json({ e: '너무 자주 요청했어요. 잠시 뒤 다시 해 주세요.' }, 429, { 'retry-after': '60', ...cors });
const json = (o, status = 200, more = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...HEAD, ...more } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('origin'), ok = origins(env).includes(origin), cors = ok ? { 'access-control-allow-origin': origin, vary: 'origin' } : {};
    if (url.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) return json({ e: 'https만 됩니다.' }, 403);
    const ip = near(req.headers.get('cf-connecting-ip') || '-');
    if (url.pathname === '/new') {
      if (!ok) return json({ e: '여기서는 부를 수 없어요.' }, 403);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...HEAD, ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' } });
      if (!gate.hit('n' + ip, GATE.make)) return busy(cors);
      if (req.method !== 'POST') return json({ e: 'POST만 됩니다.' }, 405, cors);
      return create(req, env, cors);
    }
    // 웹 페이지에서는 부를 수 없고(Origin이 있으면 없는 길), 열쇠를 설정하지 않은 서버에는 없는 길이다. 확장 프로그램의 화면(확장의 '내 서버')만 Origin이 있어도 된다: 웹 페이지는 그 Origin을 꾸며 낼 수 없다
    if (url.pathname === '/admin' && req.method === 'POST' && (!origin || EXT.test(origin)) && strong(env.ADMIN_KEY)) { const back = origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}; return gate.hit('n' + ip, GATE.make) ? admin(req, env, back) : busy(back); }
    const id = url.pathname.startsWith('/t/') ? url.pathname.slice(3) : '';
    if (TEAM.test(id) && req.method === 'GET') {
      if (!ok) return json({ e: '여기서는 부를 수 없어요.' }, 403); // 다른 사이트가 방문자의 브라우저로 붙는 것을 막는다
      if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return json({ e: '웹소켓만 됩니다.' }, 426);
      if (gate.isBanned(ip + '|' + id) || !gate.hit('i' + ip, GATE.ip)) return busy();
      const may = await gate.may(id, () => index(env).all());
      if (may === false) return nobody();
      if (may === null || !gate.hit('t' + id, GATE.team)) return busy();
      const r = await team(env, id).fetch(req);
      // 이 주소가 이 팀의 본인 확인에 거듭 실패했다: 한동안 여기서 돌려보낸다. 같은 주소(학교 등)의 다른 팀에는 미치지 않는다
      if (r.headers.get('x-ban')) { gate.ban(ip + '|' + id); return busy(); }
      if (r.status !== 404) return r;
      gate.learn(id, false); // 다른 실행기에서 지운 팀
      return nobody();
    }
    return json({ e: '없는 주소예요.' }, 404, cors);
  },
};

// 없는 팀이라고 알려 주고 끊는다(브라우저는 웹소켓이 열리지 않으면 까닭을 볼 수 없다)
function nobody() {
  const [client, ws] = Object.values(new WebSocketPair());
  ws.accept(); ws.send(JSON.stringify({ t: 'bye', c: 4004 })); ws.close(4004);
  return new Response(null, { status: 101, webSocket: client });
}
// 두 글이 같은가. 걸린 시간으로 앞부분이 맞았는지 알 수 없게 해시를 끝까지 견준다
async function same(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
async function readSmall(req, max) {
  const r = req.body && req.body.getReader(), parts = [];
  let n = 0;
  while (r) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel().catch(() => {}); return null; } parts.push(value); }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
async function create(req, env, cors) {
  // 만들기 열쇠가 없거나 짧으면 아무도 팀을 만들 수 없다(설정을 빠뜨려도 열려 있지 않게)
  if (!strong(env.CREATE_KEY)) return json({ e: "서버에 만들기 열쇠가 설정되지 않았어요. 서버를 만든 사람이 서버를 다시 올려야 해요(확장의 '서버 만들기' 화면이나 npm run setup)." }, 503, cors);
  let m;
  try { m = JSON.parse(await readSmall(req, 4000)); } catch { m = null; }
  if (!m || typeof m.key !== 'string' || !await same(m.key, env.CREATE_KEY)) return json({ e: '만들기 열쇠가 맞지 않아요.' }, 403, cors);
  if (typeof m.pub !== 'string' || !I.PUB.test(m.pub)) return json({ e: '요청 모양이 맞지 않아요.' }, 400, cors);
  const id = U.rid(16);
  if (!await index(env).add(id, teamsOf(env))) return json({ e: '이 서버에 만들 수 있는 팀 수를 다 썼어요.' }, 409, cors);
  try { await team(env, id).create({ id, pub: m.pub, name: String(m.name || ''), teamName: String(m.team || '') }); } catch (e) { log('팀 만들기', e); await index(env).remove(id); return json({ e: '팀을 만들지 못했어요. 서버의 하루 무료 한도가 찼을 수 있어요.' }, 500, cors); }
  gate.learn(id, true);
  return json({ id }, 200, cors);
}

// 관리 명령. 팀의 작품 내용은 주지 않는다
async function admin(req, env, back) {
  let m;
  try { m = JSON.parse(await readSmall(req, 1000)); } catch { m = null; }
  if (!m || typeof m.key !== 'string' || !await same(m.key, env.ADMIN_KEY)) return json({ e: '관리 열쇠가 맞지 않아요.' }, 403, back);
  if (m.do === 'list') {
    const ids = await index(env).list(TEAM.test(m.after) ? m.after : '', 40);
    return json({ teams: await Promise.all(ids.map(async id => ({ id, ...await team(env, id).stat().catch(() => ({ e: 1 })) }))), next: ids.length === 40 ? ids[39] : null }, 200, back);
  }
  if (m.do === 'del' && TEAM.test(m.id)) {
    if (!await index(env).has(m.id)) return json({ e: '없는 팀이에요.' }, 404, back);
    await team(env, m.id).wipe(); await index(env).remove(m.id); gate.learn(m.id, false);
    return json({ ok: 1 }, 200, back);
  }
  return json({ e: '요청 모양이 맞지 않아요.' }, 400, back);
}

// 만든 팀의 번호만 적어 두는 명부(팀 수 제한, 있는 팀인지 확인)
export class Index extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS teams (id TEXT PRIMARY KEY, t INTEGER) WITHOUT ROWID'); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY) WITHOUT ROWID'); }
  get old() { return 864e5; }
  // 만들기만 하고 하루가 지나도록 첫 작품을 안 올린 팀을 치운다(올리다 창을 닫은 것 따위). 그러지 않으면 자리만 차지한다. 작품이 있는 팀은 절대 건드리지 않는다
  async tidy() {
    const sql = this.ctx.storage.sql, { TEAM } = this.env;
    for (const { id } of sql.exec('SELECT id FROM teams WHERE t <= ? AND id NOT IN (SELECT id FROM used) LIMIT 20', Date.now() - this.old).toArray()) {
      const r = await TEAM.get(TEAM.idFromName(id)).unused().catch(() => 'later');
      if (r === 'empty') this.remove(id); else if (r === 'used') sql.exec('INSERT OR IGNORE INTO used VALUES (?)', id);
    }
  }
  async add(id, max) { await this.tidy(); const sql = this.ctx.storage.sql; if (sql.exec('SELECT COUNT(*) AS n FROM teams').one().n >= max) return false; sql.exec('INSERT INTO teams VALUES (?, ?)', id, Date.now()); return true; }
  has(id) { return this.ctx.storage.sql.exec('SELECT id FROM teams WHERE id = ?', id).toArray().length > 0; }
  list(after, n) { return this.ctx.storage.sql.exec('SELECT id FROM teams WHERE id > ? ORDER BY id LIMIT ?', after, n).toArray().map(x => x.id); }
  all() { return this.list('', 10000); }
  only() { return this.list('', 2).length < 2; }
  remove(id) { for (const t of ['teams', 'used']) this.ctx.storage.sql.exec(`DELETE FROM ${t} WHERE id = ?`, id); }
}

export class Team extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.map = new Map(); // 웹소켓 → 연결
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // 살아 있는지 묻는 것은 서버를 깨우지 않고 답한다
  }
  conn(ws) {
    let c = this.map.get(ws);
    if (!c) {
      let att = null;
      try { att = ws.deserializeAttachment(); } catch { /* 없음 */ }
      c = { att, setAtt: o => { c.att = o; try { ws.serializeAttachment(o); } catch { /* 이미 끊김 */ } }, send: t => ws.send(t), close: code => ws.close(code), seen: () => Math.max(c.born || 0, +(this.ctx.getWebSocketAutoResponseTimestamp(ws) || 0)), born: Date.now() };
      this.map.set(ws, c);
    }
    return c;
  }
  get room() {
    if (!this.one || this.one.dead) {
      const { ctx, env } = this;
      this.one = new Room({
        store: new SqlStore(ctx.storage.sql, f => ctx.storage.transactionSync(f)), limits: limitsOf(env), log,
        conns: () => ctx.getWebSockets().filter(ws => ws.readyState === 1).map(ws => this.conn(ws)),
        only: () => this.only(),
        erase: async () => { await index(env).remove(this.one.repo.extra.get('team').id); await ctx.storage.deleteAll(); },
      });
    }
    return this.one;
  }
  // 이 서버에 이 팀뿐인가. 10분에 한 번만 묻는다
  async only() { const t = Date.now(); if (!this.asked || Math.abs(t - this.asked.t) > 6e5) this.asked = { t, v: await index(this.env).only() }; return this.asked.v; }
  stat() { return this.room.stat(); }
  async wipe() { this.room.end(4004); await this.ctx.storage.deleteAll(); }
  create({ id, ...o }) { this.room.team = id; this.room.create(o); }
  // 첫 작품이 없는 빈 팀이면 지운다(명부가 부른다)
  async unused() { const { room } = this, r = await room.unused(); if (r === 'empty') { room.end(4004); await this.ctx.storage.deleteAll(); } return r; }
  async fetch(req) {
    const url = new URL(req.url), room = this.room;
    room.team = url.pathname.slice(3);
    if (!room.here()) return json({ e: '없는 팀이에요.' }, 404); // Worker가 기억해 두고 이 번호를 다시 보내지 않는다
    const from = req.headers.get('cf-connecting-ip') || '-', ok = room.admit(from);
    if (ok !== true) return json({ e: '잠시 뒤 다시 해 주세요.' }, 429, ok === 'ban' ? { 'x-ban': '1' } : {});
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    const c = this.conn(ws);
    room.open(c, url.host, from);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) { await this.room.message(this.conn(ws), data); }
  async webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 이미 끊김 */ } }
  async webSocketError(ws) { this.gone(ws); }
  gone(ws) { const c = this.conn(ws); this.map.delete(ws); this.room.closed(c); }
}
