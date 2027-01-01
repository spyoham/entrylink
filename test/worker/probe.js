// 시험에서만 쓰는 진입점: 진짜 서버에 "안을 들여다보는 길"을 하나 더한다. 배포하는 것(server/src/index.js)에는 없다.
import main, { Team as Real, Index as List } from '../../server/src/index.js';
export class Index extends List { get old() { return this.age ?? super.old; } setOld(n) { this.age = n; } } // 빈 팀을 치우기까지 기다리는 시간을 시험에서 줄인다
let made = 0, calls = 0, hits = 0; // calls Worker가 불린 수, hits 팀 서버까지 간 접속 수
export class Team extends Real {
  constructor(ctx, env) { super(ctx, env); this.born = ++made; this.woke = Date.now(); }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname !== '/probe') { hits++; return super.fetch(req); }
    if (u.searchParams.has('fail')) { const s = this.room.store, w = s.write; s.write = (...a) => { s.write = w; throw new Error('시험'); }; }
    if (u.searchParams.has('drop')) this.ctx.storage.sql.exec('DELETE FROM b');
    const sql = this.ctx.storage.sql, n = t => sql.exec(`SELECT COUNT(*) AS n FROM ${t}`).one().n, has = sql.exec("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'b'").one().n;
    const r = this.one;
    return Response.json({ hits, born: this.born, rows: r ? r.store.rows : null, made, use: r ? r.meter.day : null, stuck: !!(r && r.awake), size: sql.databaseSize, b: has ? n('b') : 0, j: has ? n('j') : 0, r: has ? n('r') : 0, socks: this.ctx.getWebSockets().length, loaded: !!(r && r.host), dead: !!(r && r.dead) });
  }
}
export default { async fetch(req, env) { const u = new URL(req.url); if (u.searchParams.has('calls')) return Response.json({ n: calls }); calls++; if (u.searchParams.has('old')) { await env.INDEX.get(env.INDEX.idFromName('index')).setOld(+u.searchParams.get('old')); return new Response('{}'); } return u.pathname === '/probe' ? env.TEAM.get(env.TEAM.idFromName(u.searchParams.get('t'))).fetch(req) : main.fetch(req, env); } };
