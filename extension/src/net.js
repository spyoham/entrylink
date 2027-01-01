// 팀 서버와의 웹소켓 하나: 본인 확인, 끊기면 다시 잇기, 묻고 답하기. 다른 팀원과는 직접 이어지지 않으므로 서로의 인터넷 주소를 알 수 없다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./util.js'), require('./ident.js')) : factory(root.EtUtil, root.EtIdent);
  if (isNode) module.exports = api; else root.EtNet = api;
})(typeof self !== 'undefined' ? self : this, function (U, I) {
  'use strict';
  const TIME = { open: 15000, ask: 60000, ping: 40000, poke: 6000, retry: 1000, most: 30000 };
  const lost = m => Object.assign(new Error(m), { lost: true });

  class Net {
    // me: { key: { pub, priv }, name, token } — token은 처음 들어갈 때만 쓰는 초대장
    // hooks: onUp(link), onDown(), onMessage(말), onState('search' | 'on' | 'retry' | 'refused', 닫힘 번호)
    constructor({ team, me, cid, hooks, log = () => {}, WS, time = {} }) {
      Object.assign(this, { team, me, cid, hooks, log, WS: WS || globalThis.WebSocket, time: { ...TIME, ...time } });
      this.asks = new Map(); this.q = 0; this.n = 0;
    }
    state(s, d = 0) { this.st = s; this.hooks.onState(s, d); }
    start() { this.on = true; this.state('search'); this.connect(); }
    stop() { this.on = false; clearTimeout(this.again); const ws = this.ws, up = this.ready; this.clear(); if (ws) { try { ws.close(1000); } catch { /* 이미 끊김 */ } } if (up) this.hooks.onDown(); }
    clear() {
      this.ws = null; this.ready = false;
      clearTimeout(this.openT); clearInterval(this.pingT); clearTimeout(this.pokeT);
      for (const a of this.asks.values()) { clearTimeout(a.t); a.no(lost('연결이 끊겨서 결과를 받지 못했어요. 다시 이어진 뒤 확인해 주세요.')); }
      this.asks.clear();
    }
    connect() {
      if (!this.on || this.ws) return;
      let ws;
      try { ws = new this.WS(I.wsUrl(this.team.host, this.team.id)); } catch (e) { this.log('연결', e); this.later(0); return; }
      this.ws = ws;
      this.openT = setTimeout(() => this.fell(ws, 0), this.time.open);
      ws.onmessage = e => {
        if (this.ws !== ws || typeof e.data !== 'string') return;
        this.heard = Date.now();
        if (e.data === 'pong') return;
        let m;
        try { m = JSON.parse(e.data); } catch (x) { this.log('말 읽기', x); return; }
        if (m && m.t === 'bye') { this.fell(ws, m.c); return; }
        if (m && m.t === 'ok') { ws.send(JSON.stringify({ t: 'ok', n: m.n })); return; } // 긴 글을 다 받았다고 알린다
        if (this.ready) this.take(m); else this.greet(ws, m).catch(x => { this.log('본인 확인', x); this.fell(ws, 0); });
      };
      ws.onclose = e => this.fell(ws, e.code);
      ws.onerror = () => {};
    }
    // 서버가 낸 문제에 서명해 보낸다. 서명에 서버 주소와 팀 번호가 들어 있어 다른 서버가 받아다 쓸 수 없다
    async greet(ws, m) {
      if (m.t === 'hi') {
        if (m.v !== I.PROTOCOL || typeof m.n !== 'string') { this.fell(ws, 4009); return; }
        const { key, name, token } = this.me, { host, id } = this.team;
        const sig = await I.sign(key, I.authText({ host, team: id, nonce: m.n, pub: key.pub, token }));
        if (this.ws === ws) ws.send(JSON.stringify({ t: 'auth', v: I.PROTOCOL, pub: key.pub, sig, cid: this.cid, name, ...(token ? { k: token } : {}) }));
      } else if (m.t === 'in') {
        clearTimeout(this.openT);
        this.ready = true; this.pinged = 0;
        this.pingT = setInterval(() => this.ping(), this.time.ping);
        this.state('on');
        this.hooks.onUp({ sid: U.short(m.sid, 40), mid: U.short(m.mid, 40), name: I.cleanName(m.team, '팀', 30), pace: U.pace(m.pace), chat: m.chat === 1, send: x => { if (this.ws === ws) ws.send(JSON.stringify(x)); }, ask: (w, a) => (this.ws === ws ? this.ask(w, a) : Promise.reject(lost('팀과 연결되어 있지 않아요.'))) });
      }
    }
    take(m) {
      if (m.t !== 'ans') { this.hooks.onMessage(m); return; }
      const a = this.asks.get(m.q);
      if (!a) return;
      this.asks.delete(m.q); clearTimeout(a.t);
      if (typeof m.e === 'string') a.no(Object.assign(new Error(U.short(m.e, 300)), { busy: m.busy === 1 })); else a.ok(m.r);
    }
    ask(m, a) {
      return new Promise((ok, no) => {
        const q = ++this.q, t = setTimeout(() => { this.asks.delete(q); no(lost('서버가 답하지 않아요. 잠시 뒤 다시 해 주세요.')); }, this.time.ask);
        this.asks.set(q, { ok, no, t });
        this.ws.send(JSON.stringify({ t: 'ask', q, m, a }));
      });
    }
    // 큰 것을 올리는 중이면 "살아 있나"가 그 뒤에 줄을 서서 답이 늦다. 물은 뒤로 보낼 글이 줄었으면 살아 있는 것이다
    moving(left) { return (this.ws.bufferedAmount || 0) < left; }
    ping() { if (!this.ready) return; if (this.pinged && (this.heard || 0) < this.pinged && !this.moving(this.left)) { this.fell(this.ws, 0); return; } if (this.pinged) this.n = 0; this.pinged = Date.now(); this.ws.send('ping'); this.left = this.ws.bufferedAmount || 0; }
    // 살아 있는지 바로 확인한다(인터넷이 돌아왔을 때, 오래 답이 없을 때)
    poke() {
      if (!this.on) return;
      if (!this.ws) { clearTimeout(this.again); this.n = 0; this.connect(); return; }
      if (!this.ready || this.pokeT) return;
      const ws = this.ws, at = Date.now();
      ws.send('ping');
      const look = left => { this.pokeT = setTimeout(() => { this.pokeT = null; if (this.ws !== ws || (this.heard || 0) >= at) return; if (this.moving(left)) look(ws.bufferedAmount || 0); else this.fell(ws, 0); }, this.time.poke); };
      look(ws.bufferedAmount || 0);
    }
    fell(ws, code) {
      if (this.ws !== ws || !ws) return;
      const up = this.ready, why = I.WHY[code];
      this.log('끊김', code);
      this.clear();
      try { ws.close(); } catch { /* 이미 끊김 */ }
      if (up) this.hooks.onDown();
      if (!this.on) return;
      if (why && why.stop) { this.on = false; this.state('refused', code); return; }
      this.later(code);
    }
    later(code) {
      // 여덟 번 넘게 안 되면(서버가 하루 한도를 다 쓴 날 따위) 네 배까지 늘린다. 이 화면을 다시 보면 바로 해 본다(poke)
      const why = I.WHY[code], most = this.time.most * (this.n > 8 ? 4 : 1), wait = why && why.wait ? why.wait : Math.min(most, this.time.retry * 2 ** this.n++);
      this.state('retry', code);
      clearTimeout(this.again);
      this.again = setTimeout(() => this.connect(), wait * (0.6 + Math.random() * 0.4)); // 모두가 한꺼번에 다시 붙지 않게
    }
  }

  // 팀 만들기. 만들기 열쇠는 주소가 아니라 본문에 넣는다(주소는 기록에 남기 쉽다)
  async function create({ host, key }, { pub, name, team }, go = fetch) {
    let r, j = null;
    try { r = await go(I.webUrl(host, '/new'), { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', body: JSON.stringify({ key, pub, name, team }) }); } catch { throw new Error(`서버(${host})에 닿지 못했어요. 주소와 인터넷을 확인해 주세요. 서버의 하루 무료 한도가 찼다면 오전 9시에 다시 열려요.`); }
    try { j = await r.json(); } catch { /* 우리 서버가 아님 */ }
    if (!r.ok || !j || !I.TEAM.test(j.id)) throw new Error(j && typeof j.e === 'string' ? U.short(j.e, 200) : `서버(${host})가 알아들을 수 없는 답을 했어요.`);
    return j.id;
  }
  return { Net, create };
});
