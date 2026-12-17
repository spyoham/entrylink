// 엔트리링크 서버(Cloudflare Workers + Durable Objects). 팀마다 Team 하나가 있고 그 안의 SQLite에 모두 저장된다.
//  GET  /          살아 있는지와 판
//  POST /new       팀 만들기(만들기 열쇠 CREATE_KEY가 있어야 함)
//  GET  /t/<팀>    웹소켓. 들어온 뒤 본인 확인을 한다(room.js)
// 기록(로그)에는 주소·이름·작품 내용을 남기지 않는다.
import { DurableObject } from 'cloudflare:workers';
import U from '../../extension/src/util.js';
import I from '../../extension/src/ident.js';
import { Room, LIMITS } from './room.js';
import { SqlStore } from './store.js';

const num = (v, def, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def; };
const limitsOf = env => ({ members: num(env.MAX_MEMBERS, LIMITS.members, 500), project: num(env.MAX_PROJECT_MB, 40, 48) * 1e6, team: num(env.MAX_TEAM_MB, 400, 9000) * 1e6, rows: num(env.ROWS_PER_DAY, LIMITS.rows, 1e9) });
const origins = env => String(env.ALLOW_ORIGIN || 'https://playentry.org').split(',').map(s => s.trim()).filter(Boolean);
const log = (what, e) => console.warn(what, e instanceof Error ? e.name : ''); // 오류 글에는 작품 내용이 섞일 수 있어 종류만

const HEAD = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer' };
const json = (o, status = 200, more = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...HEAD, ...more } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('origin'), ok = origins(env).includes(origin), cors = ok ? { 'access-control-allow-origin': origin, vary: 'origin' } : {};
    if (url.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) return json({ e: 'https만 됩니다.' }, 403);
    if (url.pathname === '/' && req.method === 'GET') return json({ name: 'entrylink', v: I.PROTOCOL }, 200, cors);
    if (url.pathname === '/new') {
      if (!ok) return json({ e: '여기서는 부를 수 없어요.' }, 403);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...HEAD, ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' } });
      if (req.method !== 'POST') return json({ e: 'POST만 됩니다.' }, 405, cors);
      return create(req, env, cors);
    }
    const t = /^\/t\/([0-9a-f]{32})$/.exec(url.pathname);
    if (t && req.method === 'GET') {
      if (!ok) return json({ e: '여기서는 부를 수 없어요.' }, 403); // 다른 사이트가 방문자의 브라우저로 붙는 것을 막는다
      if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return json({ e: '웹소켓만 됩니다.' }, 426);
      return env.TEAM.get(env.TEAM.idFromName(t[1])).fetch(req);
    }
    return json({ e: '없는 주소예요.' }, 404, cors);
  },
};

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
  if (typeof env.CREATE_KEY !== 'string' || env.CREATE_KEY.length < 24) return json({ e: '서버에 만들기 열쇠가 설정되지 않았어요. 서버를 올린 사람이 server 폴더에서 npm run setup을 해야 해요.' }, 503, cors);
  let m;
  try { m = JSON.parse(await readSmall(req, 4000)); } catch { m = null; }
  if (!m || typeof m.key !== 'string' || !await same(m.key, env.CREATE_KEY)) return json({ e: '만들기 열쇠가 맞지 않아요.' }, 403, cors);
  if (typeof m.pub !== 'string' || !I.PUB.test(m.pub)) return json({ e: '요청 모양이 맞지 않아요.' }, 400, cors);
  const id = U.rid(16), index = env.INDEX.get(env.INDEX.idFromName('index'));
  if (!await index.add(id, num(env.MAX_TEAMS, 20, 10000))) return json({ e: '이 서버에 만들 수 있는 팀 수를 다 썼어요.' }, 409, cors);
  try { await env.TEAM.get(env.TEAM.idFromName(id)).create({ id, pub: m.pub, name: String(m.name || ''), teamName: String(m.team || '') }); } catch (e) { log('팀 만들기', e); await index.remove(id); return json({ e: '팀을 만들지 못했어요. 서버의 하루 무료 한도가 찼을 수 있어요.' }, 500, cors); }
  return json({ id }, 200, cors);
}

// 만든 팀의 번호만 적어 두는 명부(팀 수 제한)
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
        erase: async () => { await env.INDEX.get(env.INDEX.idFromName('index')).remove(this.one.repo.extra.get('team').id); await ctx.storage.deleteAll(); },
      });
    }
    return this.one;
  }
  create({ id, ...o }) { this.room.team = id; this.room.create(o); }
  // 첫 작품이 없는 빈 팀이면 지운다(명부가 부른다)
  async unused() { const { room } = this, r = await room.unused(); if (r === 'empty') { room.end(4004); await this.ctx.storage.deleteAll(); } return r; }
  async fetch(req) {
    const url = new URL(req.url), room = this.room;
    room.team = url.pathname.slice(3);
    if (!room.admit(req.headers.get('cf-connecting-ip') || '-')) return json({ e: '잠시 뒤 다시 해 주세요.' }, 429);
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    const c = this.conn(ws);
    room.open(c, url.host);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) { await this.room.message(this.conn(ws), data); }
  async webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 이미 끊김 */ } }
  async webSocketError(ws) { this.gone(ws); }
  gone(ws) { const c = this.conn(ws); this.map.delete(ws); this.room.closed(c); }
}
