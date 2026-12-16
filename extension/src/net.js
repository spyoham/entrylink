// 팀원끼리 잇기(P2P). 서로 찾는 데만 PeerJS 공개 서버를 쓰고, 작품 데이터는 브라우저끼리 직접 오간다.
//  - 방 자리(slot)가 4개 있고 이름은 팀 비밀로 정해진다. 자리를 차지한 사람이 중계를 맡는다.
//  - 들어오는 사람은 자리 4개에 모두 걸어 보고, 중계가 있으면 거기 붙고 없으면 자기가 자리를 차지한다.
//  - 중계가 나가면 남은 사람이 같은 방법으로 다시 정한다. 둘이 동시에 차지했으면 앞자리가 남고 뒷자리가 물러난다.
//  - 공개 서버에 닿지 않으면 혼자 중계가 되어 계속 편집하고, 나중에 만나면 저장소를 합친다.
//  - 공개 서버는 믿지 않는다. 먼저 팀 비밀을 아는지 보이고, 서로 열쇠로 서명하며, 서명에 그 연결의 암호 지문을 넣어 가운데서 엿듣지 못하게 한다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(root, require('./util.js'), require('./ident.js')) : factory(root, root.EtUtil, root.EtIdent);
  if (isNode) module.exports = api; else root.EtNet = api;
})(typeof self !== 'undefined' ? self : this, function (root, U, I) {
  'use strict';
  const PROTO = 2, SLOTS = 4, PRE_MAX = 200000;
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const roomName = (team, slot) => 'entrylink' + PROTO + '-' + U.sha('room|' + PROTO + '|' + team.secret, 32) + '-' + slot;

  // 이 연결의 암호 통로를 가리키는 지문(DTLS 인증서) [내 것, 상대 것]. 가운데서 양쪽과 따로 연결해 말만 옮기면 양쪽의 지문이 달라진다.
  // 적힌 지문을 모두 넣는다: 하나만 보면, 진짜 지문을 앞에 끼워 넣고 제 것을 뒤에 붙인 속임수가 통한다
  function prints(conn) {
    const pc = conn.peerConnection, of = d => { const s = [...new Set([...String((d && d.sdp) || '').matchAll(/^a=fingerprint:(\S+ \S+)/gim)].map(m => m[1].toUpperCase()))].sort().join(','); if (!s) throw new Error('연결 지문을 읽지 못함'); return s; };
    return [of(pc && pc.localDescription), of(pc && pc.remoteDescription)];
  }

  class Net {
    // repo, team, me({ key, mid, name, inv }), cid
    // hooks: makeHost({send, ask}) → Host(시작된 것), onHost(host), onGuest(link, hostMid), onDown(why), onState(state, detail), onMessage(msg), onAsk(m, a)
    constructor({ repo, team, me, cid, hooks, log = () => {}, Peer = root.Peer, peerOpts = {}, time = {}, prints: pf = prints }) {
      Object.assign(this, { repo, team, me, cid, hooks, log, Peer, prints: pf });
      this.peerOpts = { debug: 0, config: { iceServers: ICE }, ...peerOpts };
      // lost: 중계가 방금 나간 뒤 자리를 찾을 때(빈 자리라는 답은 공개 서버가 5초 뒤에야 준다), turn: 남은 사람들이 차례로 나서는 간격
      this.T = { signal: 12000, dial: 9000, lost: 2500, turn: 4000, ice: 6000, retry: 5000, probe: 20000, jitter: 900, ask: 60000, ...time };
      this.links = new Map(); this.asks = new Map(); this.n = 0; this.state = 'off'; this.downs = 0; this.taken = 0; this.oldRooms = [];
    }
    setState(s, d) { this.state = s; if (this.hooks.onState) this.hooks.onState(s, d); }
    // first: 방금 만든 팀이라 찾아볼 사람이 없다. 빈 자리라는 답을 기다리지 않고 바로 자리를 잡는다
    start(first = false) { if (this.on) return; this.on = true; this.first = first; this.loop(); }
    stop() {
      this.on = false;
      this.dropHost('bye');
      if (this.up) { const u = this.up; this.up = null; u.close(); }
      if (this.peer) { try { this.peer.destroy(); } catch { /* 이미 닫힘 */ } this.peer = null; }
      this.setState('off');
    }

    // ── 자리 찾기 ──
    async loop() {
      if (this.looping) { this.more = true; return; } // 도는 중에 다시 끊기면, 끝나고 한 번 더 돈다
      this.looping = true; this.more = false;
      try {
        // 중계가 나간 직후: 첫 차례는 한 번만 찾아보고 바로 나서고, 나머지는 그 사람이 자리를 잡을 만큼 기다렸다가 찾는다
        let turn = this.rank ?? undefined; this.rank = null;
        if (turn > 0) { this.setState('search'); await sleep(this.T.turn * (1 + Math.random() * 0.15)); }
        while (this.on && !this.up && !this.host) {
          this.setState('search');
          if (this.first) { this.first = false; if (await this.claim()) return; }
          let found = null, reachable = true;
          try { found = await this.search(); } catch (e) { this.log('찾기', e.message); reachable = false; }
          if (!this.on) return;
          if (found) { await this.becomeGuest(found); if (this.up) return; continue; }
          const canHost = I.canHost(await I.roleOf(this.team, this.repo.recs, this.me.mid)) && this.hasWork();
          if (!canHost) { this.setState('wait', reachable ? (this.no ? this.no.no : 'alone') : 'signal'); await sleep(this.T.retry); continue; }
          if (!reachable) { await this.becomeHost(null); return; }
          // 여럿이 한꺼번에 나서지 않게 조금씩 다르게 기다렸다가 한 번 더 본다
          if (!(turn <= 1)) {
            await sleep(turn > 1 ? Math.min(turn - 1, 4) * this.T.turn : Math.random() * this.T.jitter * Math.min(4, 1 + this.downs));
            try { found = await this.search(); } catch { found = null; }
          }
          turn = undefined;
          if (!this.on) { if (found) found.close(); return; }
          if (found) { await this.becomeGuest(found); if (this.up) return; continue; }
          if (await this.claim()) return;
        }
      } catch (e) { this.log('연결', e); setTimeout(() => this.loop(), this.T.retry); } finally { this.looping = false; if (this.more && this.on && !this.up && !this.host) setTimeout(() => this.loop(), 0); }
    }
    // 작업본의 조각이 없어졌으면(저장이 깨졌거나 브라우저가 지움) 온전한 가장 새 커밋으로라도 연다
    hasWork() {
      if (this.repo.canOpen('main')) return true;
      const c = this.repo.wips.has('main') && this.repo.rescue('main');
      if (c) { this.log('작업본이 깨져 커밋으로 엶', c.id); if (this.hooks.onRescue) this.hooks.onRescue(c); }
      return !!c;
    }
    openPeer(id) {
      return new Promise((ok, no) => {
        const p = id ? new this.Peer(id, this.peerOpts) : new this.Peer(this.peerOpts);
        const t = setTimeout(() => end(new Error('signal-timeout')), this.T.signal);
        const onErr = e => end(new Error((e && e.type) || 'error')), onOpen = () => end(null);
        const end = e => { clearTimeout(t); p.off('open', onOpen); p.off('error', onErr); if (e) { try { p.destroy(); } catch { /* 이미 닫힘 */ } no(e); } else ok(p); };
        p.on('open', onOpen); p.on('error', onErr);
      });
    }
    async myPeer() {
      if (this.peer && !this.peer.destroyed && !this.peer.disconnected) return this.peer;
      if (this.peer) { try { this.peer.destroy(); } catch { /* 이미 닫힘 */ } }
      this.peer = await this.openPeer(null);
      this.peer.on('error', e => this.log('peer', e && e.type));
      return this.peer;
    }
    // 중계가 있으면 확인까지 마친 연결을, 없으면 null을 돌려준다. 공개 서버에 닿지 못하면 예외
    async search(slots = SLOTS) {
      const peer = await this.myPeer();
      const tries = Array.from({ length: slots }, (_, i) => this.dial(peer, i).catch(e => { if (!/unavailable|timeout/.test(e.message)) this.log('자리 ' + i, e.message); if (e.no && !(this.no && this.no.final)) this.no = e; return null; }));
      this.no = null;
      return new Promise(done => {
        let left = tries.length, won = false;
        tries.forEach(t => t.then(link => { left--; if (link && !won) { won = true; done(link); } else if (link) link.close(); if (!left && !won) done(null); }));
      }).then(link => {
        // 들여보내지 않는다는 말만으로는 끝내지 않는다(그 사람의 날짜가 틀렸거나 확장을 고친 사람일 수 있다). 서명 기록으로 확인될 때만 끝내고,
        // 아니면 그 자리에 중계가 없는 것으로 치고 계속한다. 내가 중계일 때 확인된 것은 greet이 이미 중계에 넣었다
        const no = link ? null : this.no;
        if (no && !this.host) { if (no.final) { this.setState('refused', no.no); this.on = false; } }
        if (no && !no.final && this.hooks.onWarn) this.hooks.onWarn(no.no);
        return link;
      });
    }
    async dial(peer, slot) {
      const id = roomName(this.team, slot);
      const conn = peer.connect(id, { reliable: true, serialization: 'raw' });
      if (!conn) throw new Error('signal');
      let link = null;
      await new Promise((ok, no) => {
        const t = setTimeout(() => end(new Error('timeout')), this.gone && Date.now() - this.gone < 20000 ? this.T.lost : this.T.dial);
        const onErr = e => { if (e && e.type === 'peer-unavailable' && String(e.message).includes(id)) end(new Error('unavailable')); };
        const end = e => { clearTimeout(t); peer.off('error', onErr); if (e) { try { conn.close(); } catch { /* 이미 닫힘 */ } no(e); } else ok(); };
        peer.on('error', onErr);
        conn.on('error', e => end(new Error((e && e.type) || 'conn')));
        conn.on('close', () => end(new Error('closed')));
        conn.on('open', () => { link = this.wrap(conn); end(null); });
      });
      try { await this.greet(link, id); } catch (e) { link.close(); throw e; }
      link.slot = slot;
      return link;
    }

    // ── 연결 하나 ── (나누어 보내기·압축·끊김 알아채기는 lib/conn.js)
    wrap(conn) {
      const link = { sid: U.rid(6), open: true, mid: null, onMsg: null, onEnd: null, early: [] };
      // 누구인지 확인하기 전에는 짧은 글만 받는다(압축을 풀면 커지는 글이나 끝없는 글로 창을 멈추지 못하게)
      let pre = 0;
      const safe = raw => { if (link.ready) return true; pre += typeof raw === 'string' ? raw.length : PRE_MAX; if (pre < PRE_MAX && raw[0] !== 'G') return true; this.log('확인 전에 너무 많은 글'); w.close(); return false; };
      const gate = { get open() { return conn.open; }, send: s => conn.send(s), close: () => conn.close(), on: (e, f) => conn.on(e, e === 'data' ? raw => { if (safe(raw)) f(raw); } : f) };
      const w = root.ErcNet.wrapConn(gate, {
        log: this.log,
        onMessage: m => {
          if (!link.open || !m) return;
          if (m.t === 'a') { this.answer(link, m); return; }
          if (m.t === 'r') { const a = this.asks.get(m.id); if (a && a.link === link) { this.asks.delete(m.id); clearTimeout(a.timer); if (m.e) a.no(new Error(U.short(String(m.e), 300))); else a.ok(m.v); } return; }
          if (link.onMsg) link.onMsg(m); else link.early.push(m);
        },
        onClose: () => { if (!link.open) return; link.open = false; for (const [id, a] of this.asks) if (a.link === link) { this.asks.delete(id); clearTimeout(a.timer); a.no(new Error('연결이 끊겼어요.')); } if (link.onEnd) link.onEnd(); },
      });
      // 상대 컴퓨터가 갑자기 꺼지면 닫힘 신호가 안 온다. 브라우저가 따로 확인하는 연결 상태가 얼마 동안 끊겨 있으면 나간 것으로 본다
      // (작품을 불러오느라 상대 화면이 잠깐 멈춘 것은 이 상태에 나타나지 않는다)
      let lostT = null;
      conn.on('iceStateChanged', st => { clearTimeout(lostT); if (st === 'disconnected') lostT = setTimeout(() => { this.log('연결이 끊긴 채임'); w.close(); }, this.T.ice); });
      link.conn = conn;
      link.send = m => w.send(m);
      link.close = () => w.close();
      // ms: 중계가 팀원에게 물을 때만 기한을 둔다. 한 사람이 답하지 않는다고 모두를 세워 둘 수 없다
      link.ask = (m, a, ms) => new Promise((ok, no) => {
        if (!link.open) { no(new Error('연결이 끊겼어요.')); return; }
        const id = ++this.n, timer = ms ? setTimeout(() => { this.asks.delete(id); no(Object.assign(new Error('답이 없음'), { late: true })); }, ms) : null;
        this.asks.set(id, { ok, no, link, timer }); w.send({ t: 'a', id, m, a });
      });
      link.next = ms => new Promise((ok, no) => { if (link.early.length) { ok(link.early.shift()); return; } const t = setTimeout(() => { link.onMsg = null; no(new Error('timeout')); }, ms); link.onMsg = m => { clearTimeout(t); link.onMsg = null; ok(m); }; link.onEnd = () => { clearTimeout(t); no(new Error('closed')); }; });
      return link;
    }
    async answer(link, m) {
      const back = r => link.open && link.send({ t: 'r', id: m.id, ...r });
      try {
        if (!link.ready) throw new Error('아직 확인 중이에요.');
        back({ v: await (link.guest ? this.host.onAsk(link.sid, m.m, m.a) : this.hooks.onAsk(m.m, m.a)) });
      } catch (e) { back({ e: String((e && e.message) || e).slice(0, 300) }); }
    }

    // ── 서로 확인하기: 둘 다 자기 열쇠로 상대가 준 난수에 서명한다 ──
    async greet(link, room) {
      const n = U.rid(16), { key, mid } = this.me, [mine, theirs] = this.prints(link.conn), way = `${this.team.id}|${room}|${theirs}|${mine}`;
      link.send({ t: 'h1', mid, n, now: Date.now(), k: this.knock(way, mid, n) });
      const h = await link.next(this.T.dial);
      if (h.t !== 'h2' || typeof h.pub !== 'string' || I.midOf(h.pub) !== h.mid || !await I.verify(h.pub, h.sig, `host|${way}|${n}|${h.n}`)) throw new Error('중계 확인 실패');
      // 중계를 맡을 자격: 내가 아는 기록과 상대가 보여 준 서명 기록을 합쳐 본다
      const recs = new Map(this.repo.recs);
      for (const r of Array.isArray(h.recs) ? h.recs.slice(0, 9) : []) if (r && typeof r.k === 'string' && (r.k === 'm/' + h.mid || r.k.startsWith('c/')) && this.repo.newer(r, recs.get(r.k)) && await I.acceptable(this.team, recs, r, 2 * I.DAY)) recs.set(r.k, r);
      if (h.mid !== mid && !I.canHost(await I.roleOf(this.team, recs, h.mid))) throw new Error('중계를 맡을 수 없는 사람');
      await I.fixDates(this.team, this.me, this.repo, h.now);
      // recs: 내 권한의 근거가 되는 서명 기록. 나를 초대한 사람이 관리자가 된 것을 중계가 아직 모를 수 있다
      link.send({ t: 'h3', sig: await I.sign(key, `guest|${way}|${h.n}|${n}`), cid: this.cid, now: Date.now(), rec: await I.selfRec(this.team, this.me, this.repo), recs: I.proof(this.repo.recs, mid, this.me.inv) });
      const ok = await link.next(this.T.dial * 2);
      if (ok.t === 'no') throw await this.turnedAway(ok);
      if (ok.t !== 'h4') throw new Error('인사 실패');
      this.me.ok = true; // 한 번이라도 받아들여진 적이 있음
      link.mid = h.mid; link.sidThere = ok.sid; link.ready = true;
    }
    // 중계가 들여보내지 않았다: 함께 온 서명 기록을 직접 확인해, 정말 팀에서 빠졌는지(final) 가린다
    async turnedAway(m) {
      const why = Object.hasOwn(I.WHY, m.why) ? m.why : 'role', recs = (Array.isArray(m.recs) ? m.recs : []).slice(0, 9).filter(r => r && typeof r.k === 'string' && I.needsSig(r.k));
      const host = this.host;
      if (host) await host.run(() => host.addRecs(recs)); else await I.takeRecs(this.team, this.repo, recs, 2 * I.DAY);
      const out = await I.outOf(this.team, this.repo.recs, this.me.mid, this.me.inv);
      // 아직 한 번도 들어간 적이 없는 사람은 잃을 작업이 없으니 까닭을 바로 알려 준다
      return Object.assign(new Error(I.WHY[out || why]), { no: out || why, final: !!out || (!this.me.ok && this.me.key.pub !== this.team.owner) });
    }
    // 팀 비밀을 안다는 표시. 이 연결의 지문까지 섞여 있어 다른 곳에 옮겨 쓸 수 없다. 이것이 맞아야 중계가 자기를 밝힌다
    knock(way, mid, n) { return U.sha(`knock|${this.team.secret}|${way}|${mid}|${n}`, 64); }
    async accept(conn, room) {
      const link = this.wrap(conn);
      try {
        const h = await link.next(this.T.dial);
        const n = U.rid(16), host = this.host, mid = this.me.mid, [mine, theirs] = this.prints(conn), way = `${this.team.id}|${room}|${mine}|${theirs}`;
        if (h.t !== 'h1' || typeof h.n !== 'string' || typeof h.mid !== 'string' || h.k !== this.knock(way, h.mid, h.n)) throw new Error('팀 비밀을 모르는 연결');
        if (I.near(h.now)) await host.run(async () => { await I.fixDates(this.team, this.me, this.repo, h.now); await I.selfRec(this.team, this.me, this.repo); });
        // 내가 중계를 맡아도 되는 근거만 보인다: 내 기록, 내 권한 기록, 그것을 서명한 관리자의 권한 기록
        const my = this.repo.recs.get('m/' + mid), c = this.repo.recs.get('c/' + mid), by = [c, my && my.d.inv].filter(Boolean).map(r => this.repo.recs.get('c/' + I.midOf(r.d.by)));
        const recs = [...new Set([...by, c, my])].filter(Boolean);
        link.send({ t: 'h2', mid, pub: this.me.key.pub, n, now: Date.now(), recs, sig: await I.sign(this.me.key, `host|${way}|${h.n}|${n}`) });
        const g = await link.next(this.T.dial);
        const pub = g.rec && g.rec.d && g.rec.d.pub;
        if (g.t !== 'h3' || typeof pub !== 'string' || I.midOf(pub) !== h.mid || !await I.verify(pub, g.sig, `guest|${way}|${n}|${h.n}`)) throw new Error('본인 확인 실패');
        const why = !I.near(g.now) ? 'date' : await host.run(async () => {
          await host.addRecs((Array.isArray(g.recs) ? g.recs : []).slice(0, 9).filter(r => r && typeof r.k === 'string' && I.needsSig(r.k)));
          return host.admit(h.mid, g.rec);
        });
        if (why) { link.send({ t: 'no', why, recs: why === 'date' ? [] : I.proof(this.repo.recs, h.mid, g.rec.d.inv) }); await sleep(500); throw new Error(I.WHY[why]); }
        if (this.host !== host || !link.open) throw new Error('그사이 닫힘');
        link.mid = h.mid; link.guest = true; link.ready = true;
        this.links.set(link.sid, link);
        host.join(link.sid, h.mid, String(g.cid || '').slice(0, 40));
        link.onMsg = m => { if (m.t === 'bye') link.close(); else host.onMessage(link.sid, m); };
        link.onEnd = () => { this.links.delete(link.sid); host.leave(link.sid); };
        link.send({ t: 'h4', sid: link.sid });
        for (const m of link.early.splice(0)) link.onMsg(m);
      } catch (e) { this.log('들어오는 연결', e.message); link.close(); }
    }

    async becomeGuest(link) {
      this.up = link; this.downs = 0; this.rank = null;
      link.onMsg = m => { if (m.t === 'moved' || m.t === 'bye') link.close(); else this.hooks.onMessage(m); };
      link.onEnd = () => { if (this.up !== link) return; this.up = null; this.downs++; this.gone = Date.now(); if (!this.on) return; this.log('중계가 나감', link.slot); this.rank = this.hooks.onDown(); this.loop(); };
      if (!link.open) { link.onEnd(); return; }
      for (const m of link.early.splice(0)) link.onMsg(m);
      this.setState('guest', link.mid);
      Promise.resolve(this.hooks.onGuest({ send: link.send, ask: link.ask, local: false, sid: link.sidThere }, link.mid)).catch(e => { this.log('들어가기', e); link.close(); });
    }

    // ── 중계 맡기 ──
    async claim() {
      for (let slot = 0; slot < SLOTS; slot++) {
        let p;
        try { p = await this.openPeer(roomName(this.team, slot)); } catch (e) { if (e.message === 'unavailable-id') continue; this.log('자리 잡기', e.message); await this.becomeHost(null); return true; }
        if (!this.on) { p.destroy(); return true; }
        this.taken = 0;
        await this.becomeHost(p, slot);
        return true;
      }
      // 네 자리 모두 방금 나간 사람 이름이 남아 있거나, 누가 일부러 차지하고 있다. 몇 번 해 보고 안 되면 혼자라도 연다
      if (++this.taken >= 3) { this.taken = 0; await this.becomeHost(null); return true; }
      await sleep(this.T.retry);
      return false;
    }
    async becomeHost(peer, slot = null) {
      const host = await this.hooks.makeHost({
        send: (sid, m) => { if (sid === 'local') queueMicrotask(() => { if (this.host === host) this.hooks.onMessage(m); }); else { const l = this.links.get(sid); if (l) l.send(m); } },
        ask: (sid, m, a) => { const l = this.links.get(sid); return l ? l.ask(m, a, this.T.ask) : Promise.reject(new Error('나간 사람')); },
      });
      if (!this.on) { host.stop(); if (peer) peer.destroy(); return; }
      this.host = host; this.slot = slot; this.room = peer; this.rank = null;
      this.log('중계를 맡음', slot);
      host.join('local', this.me.mid, this.cid);
      if (peer) this.listen(peer, slot);
      this.setState(peer ? 'host' : 'solo');
      this.probeT = setInterval(() => this.probe(), this.T.probe * (0.8 + Math.random() * 0.4));
      setTimeout(() => this.probe(), Math.min(3000, this.T.probe / 2));
      const link = { local: true, sid: 'local', send: m => host.onMessage('local', JSON.parse(JSON.stringify(m))), ask: (m, a) => host.onAsk('local', m, a) };
      Promise.resolve(this.hooks.onHost(link, host)).catch(e => { // 작품을 열지 못한 채 중계로 남으면 다른 사람까지 못 들어온다: 내려놓고 다시 찾는다
        this.log('중계 시작', e);
        if (this.host !== host) return;
        this.dropHost('bye'); this.hooks.onDown();
        if (this.on) { this.setState('search'); setTimeout(() => this.loop(), this.T.retry); }
      });
    }
    listen(peer, slot) {
      peer.on('connection', conn => conn.on('open', () => { if (this.room === peer) this.accept(conn, roomName(this.team, slot)); else conn.close(); }));
      peer.on('error', e => {
        this.log('중계 peer', e && e.type);
        // 잠깐 끊긴 사이 다른 사람이 내 자리를 차지했다: 자리 없는 중계가 되어 그 사람을 찾아간다. 붙어 있는 사람들은 그때까지 그대로 둔다
        if (e && e.type === 'unavailable-id' && this.room === peer) { this.oldRooms.push(peer); this.room = null; this.slot = null; this.setState('solo'); setTimeout(() => this.probe(), 0); }
      });
      // 공개 서버와만 끊긴 경우: 이미 붙은 사람은 그대로 두고, 새로 들어올 사람을 위해 다시 붙는다
      peer.on('disconnected', () => setTimeout(() => { try { if (this.room === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch (e) { this.log('다시 붙기', e); } }, 2000));
      peer.on('close', () => { if (this.room === peer && this.host) { this.room = null; this.slot = null; this.setState('solo'); } });
    }
    // 중계가 둘 생겼는지 가끔 본다. 나보다 앞자리에 중계가 있으면 물러나서 그쪽에 붙고 저장소를 합친다
    async probe() {
      if (!this.host || this.probing) return;
      this.probing = true;
      try {
        if (this.slot === 0) return;
        const found = await this.search(this.slot === null ? SLOTS : this.slot).catch(() => undefined);
        if (found === undefined || !this.host) { if (found) found.close(); return; }
        if (found) { this.log('앞자리 중계로 옮김'); await this.repo.flush(); this.dropHost('moved'); this.hooks.onDown(); await this.becomeGuest(found); return; }
        if (this.slot === null) { // 혼자 편집하다가 인터넷이 돌아왔다: 자리를 잡는다
          for (let slot = 0; slot < SLOTS; slot++) {
            try { const p = await this.openPeer(roomName(this.team, slot)); if (!this.host || !this.on) { p.destroy(); return; } this.room = p; this.slot = slot; this.listen(p, slot); this.setState('host'); return; } catch (e) { if (e.message !== 'unavailable-id') return; }
          }
        }
      } finally { this.probing = false; }
    }
    dropHost(why) {
      clearInterval(this.probeT);
      const h = this.host, ps = [...this.oldRooms.splice(0), this.room].filter(Boolean), ls = [...this.links.values()];
      this.host = null; this.room = null; this.slot = null; this.links.clear();
      if (h) h.stop();
      for (const l of ls) l.send({ t: why });
      const end = () => { for (const l of ls) l.close(); for (const p of ps) p.destroy(); };
      if (ls.length) setTimeout(end, 400); else end();
    }
    // 권한이 바뀌었다: 내가 중계를 맡을 수 없게 됐으면 내려놓고, 내가 붙은 중계가 그렇게 됐으면 다른 중계를 찾는다
    recheck(roster) {
      if (!this.on) return;
      const bad = mid => roster.has(mid) && !I.canHost(roster.get(mid));
      // 잠깐 뒤에 내려놓는다: 권한을 바꾼 사람에게 "됐다"는 답이 먼저 가야 한다
      if (this.host && bad(this.me.mid)) { const h = this.host; setTimeout(() => { if (this.host !== h || !this.on) return; this.log('중계를 맡을 수 없게 됨'); this.dropHost('bye'); this.hooks.onDown(); this.loop(); }, 200); } else if (this.up && bad(this.up.mid)) { const u = this.up; setTimeout(() => { if (this.up === u && this.on) u.close(); }, 1000); } // 중계가 스스로 물러나지 않을 때만
    }
    // 페이지가 닫힐 때: 기다리지 않고 알려서 다음 사람이 바로 이어받게 한다
    leaving() { this.on = false; for (const l of this.links.values()) l.send({ t: 'bye' }); if (this.up) this.up.send({ t: 'bye' }); try { if (this.room) this.room.destroy(); } catch { /* 닫히는 중 */ } }
  }
  return { Net, roomName, PROTO };
});
