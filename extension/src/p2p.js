// P2P 방식: 서버 대신 팀을 만든 사람(방장)의 브라우저가 방을 연다. 방 안에서 하는 일(권한·검사·커밋·병합)은 서버와 같은 코드
// (lib/room.js — server/src를 묶은 것)이고, 여기에는 브라우저에 저장하기와 팀원과 WebRTC로 잇기만 있다.
// 팀원은 방장하고만 이어진다: 방장과 팀원은 서로의 인터넷 주소(IP)를 알 수 있고, 팀원끼리는 알 수 없다.
// 서로 찾는 데에는 PeerJS 공개 서버를 쓴다. 작품과 글은 그 서버를 거치지 않는다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./util.js'), require('./ident.js')) : factory(root.EtUtil, root.EtIdent);
  if (isNode) module.exports = api; else root.EtP2P = api;
})(typeof self !== 'undefined' ? self : this, function (U, I) {
  'use strict';
  // 팀의 "서버 주소" 자리에는 방장 열쇠의 해시가 들어간다. 초대 링크에 실리므로, 팀원은 이 열쇠를 가진 브라우저만 방장으로 믿는다
  const isP2P = host => typeof host === 'string' && /^[0-9a-f]{32}\.p2p$/.test(host);
  const hostOf = pub => U.sha(pub, 32) + '.p2p';
  const peerId = team => 'entrylink-' + team;
  const PEER = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] } };
  const OFFLINE = 4040; // 방장이 없음
  const PIECE = 48000; // 한 번에 보내는 글자 수(UTF-8로 세 배가 돼도 DataChannel 한도 안)
  const GREET = 4000, BIG = 13e6; // 본인 확인 전·후에 글 하나가 될 수 있는 크기
  const FULL = 1e6; // 보내는 중인 것이 이만큼 쌓이면 빠질 때까지 기다린다

  // MessageChannel로 다음 차례에 부른다: 가려진 탭에서도 타이머처럼 늦춰지지 않는다
  const later = (() => {
    const q = [], ch = typeof MessageChannel === 'function' ? new MessageChannel() : null;
    if (!ch) return f => setTimeout(f, 0);
    ch.port1.onmessage = () => q.shift()();
    if (ch.port1.unref) { ch.port1.unref(); ch.port2.unref(); } // node 시험이 끝날 수 있게
    return typeof window === 'undefined' ? f => setImmediate(f) : f => { q.push(f); ch.port2.postMessage(0); };
  })();

  // ── DataConnection 하나에 긴 글을 나눠 싣는다 ──  'm' + 글 전체, 또는 'p' + 앞 조각 … 'e' + 끝 조각
  function pipe(conn, { max, onText, onBad }) {
    const out = [];
    let queued = 0, parts = [], got = 0, t = null, closing = null;
    const buffered = () => (conn.dataChannel && conn.dataChannel.bufferedAmount) || 0;
    function pump() {
      clearTimeout(t); t = null;
      try {
        while (out.length && buffered() < FULL) { const x = out.shift(); queued -= x.length; conn.send(x); }
      } catch { out.length = 0; queued = 0; }
      if (out.length || (closing && buffered() > 0 && Date.now() < closing)) { t = setTimeout(pump, 30); return; }
      if (closing) setTimeout(() => { try { conn.close(); } catch { /* 이미 닫힘 */ } }, 200);
    }
    conn.on('data', d => {
      if (typeof d !== 'string' || !d) return;
      const kind = d[0], body = d.slice(1);
      if (kind !== 'm' && kind !== 'p' && kind !== 'e') return;
      if (kind === 'm') { if (body.length > max()) onBad(); else onText(body); return; }
      got += body.length;
      if (got > max()) { parts = []; got = 0; onBad(); return; }
      parts.push(body);
      if (kind === 'e') { const text = parts.join(''); parts = []; got = 0; onText(text); }
    });
    return {
      send(s) {
        if (closing) return;
        if (s.length <= PIECE) { out.push('m' + s); queued += s.length; }
        else for (let i = 0; i < s.length;) {
          let end = Math.min(s.length, i + PIECE);
          if (end < s.length && (s.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--; // 두 칸짜리 글자의 가운데를 자르지 않는다
          out.push((end < s.length ? 'p' : 'e') + s.slice(i, end)); queued += end - i; i = end;
        }
        if (!t) pump();
      },
      get pending() { return queued + buffered(); },
      // 남은 글(끊는 까닭 따위)을 다 보내고 닫는다
      close() { if (closing) return; closing = Date.now() + 3000; if (!t) pump(); },
    };
  }

  // 연결의 DTLS 지문. 서명에 넣으면, 가운데서 말을 옮겨 나르는 사람(각자와 따로 이어야 함)은 지문이 달라 드러난다
  const print = d => { const m = /a=fingerprint:\s*\S+\s+([0-9A-Fa-f:]+)/.exec((d && d.sdp) || ''); return m ? m[1].toUpperCase() : ''; };
  const proofText = (team, nonce, hostFp, guestFp) => ['entrylink-p2p', team, nonce, hostFp, guestFp].join('|');

  // ── 방장이 가진 저장소 ── server/src/store.js의 SqlStore와 같은 일을 한다. 모두 기억에 두고 바뀐 것을 disk에 적는다
  class HubStore {
    constructor(disk) { this.disk = disk; this.b = new Map(); this.r = new Map(); this.j = new Map(); this.rows = 0; this.reads = 0; this.slot = 0; this.bytes = 0; }
    async load() {
      const d = await this.disk.load();
      for (const [k, v] of d.b) { this.b.set(k, v); this.bytes += v.v.length; }
      for (const [k, v] of d.r) { this.r.set(k, v); this.bytes += v.length; }
      for (const [k, v] of d.j) { this.j.set(k, v); this.bytes += v.length; }
      return this;
    }
    exists() { return this.r.has('team'); }
    init() {}
    size() { return this.bytes; }
    set(ops, s, k, v) {
      const map = this[s], had = map.get(k), len = x => (x === undefined ? 0 : s === 'b' ? x.v.length : x.length);
      if (v === undefined) map.delete(k); else map.set(k, v);
      this.bytes += len(v) - len(had);
      ops.push([s, k, v]);
    }
    open() {
      const commits = [], kv = new Map();
      for (const [k, d] of this.r) if (k.startsWith('c:')) commits.push(JSON.parse(d)); else if (!k.startsWith('h:')) kv.set(k, JSON.parse(d));
      const rows = [...this.j].sort((a, b) => a[0] - b[0]);
      this.slot = rows.length;
      return { blobs: [], commits, kv, journal: rows.flatMap(x => JSON.parse(x[1])) };
    }
    get(k) { const d = this.r.get(k); return d === undefined ? undefined : JSON.parse(d); }
    count(pre) { let n = 0; for (const k of this.r.keys()) if (k.startsWith(pre)) n++; return n; }
    async getBlobs(hs) {
      const out = new Map();
      for (const h of hs) { const x = this.b.get(h); if (x) out.set(h, typeof x.v === 'string' ? x.v : await U.gunzip(x.v)); }
      return out;
    }
    sizes(hs) { const out = new Map(); for (const h of hs) { const x = this.b.get(h); if (x) out.set(h, x.n); } return out; }
    async pack(blobs) { const out = []; for (const [h, v] of blobs) out.push([h, v.length > 512 ? await U.gzip(v) : v, v.length]); return out; }
    write(blobs, q, journal, reset) {
      const slot = reset ? 0 : this.slot, ops = [];
      for (const [h, v, n] of blobs) if (!this.b.has(h)) this.set(ops, 'b', h, { v, n });
      for (const [id, c] of q.c) this.set(ops, 'r', 'c:' + id, c == null ? undefined : JSON.stringify(c));
      for (const [k, v] of q.kv) this.set(ops, 'r', k, v == null ? undefined : JSON.stringify(v));
      if (journal) this.set(ops, 'j', slot, journal);
      this.disk.commit(ops);
      this.slot = slot + (journal ? 1 : 0);
    }
    put(k, v) { const ops = []; this.set(ops, 'r', k, v == null ? undefined : JSON.stringify(v)); this.disk.commit(ops); }
    hashes(pre = '') { const out = []; for (const [h, x] of this.b) if (h >= pre && h < pre + 'g') out.push({ h, n: x.n }); return out; }
    delBlobs(hs) { const ops = []; for (const h of hs) this.set(ops, 'b', h, undefined); this.disk.commit(ops); }
  }

  // IndexedDB에 적기. 한 번의 commit은 한 거래라 모두 적히거나 하나도 안 적힌다
  class IdbDisk {
    constructor(name) { this.name = name; this.onError = () => {}; }
    req(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
    async load() {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => { for (const s of ['b', 'r', 'j']) r.result.createObjectStore(s); };
      this.db = await this.req(r);
      this.db.onversionchange = () => this.close();
      const tx = this.db.transaction(['b', 'r', 'j']), out = {};
      await Promise.all(['b', 'r', 'j'].map(async s => { const [ks, vs] = await Promise.all([this.req(tx.objectStore(s).getAllKeys()), this.req(tx.objectStore(s).getAll())]); out[s] = ks.map((k, i) => [k, vs[i]]); }));
      return out;
    }
    commit(ops) {
      if (!ops.length || !this.db) return;
      const tx = this.db.transaction(['b', 'r', 'j'], 'readwrite');
      for (const [s, k, v] of ops) if (v === undefined) tx.objectStore(s).delete(k); else tx.objectStore(s).put(v, k);
      tx.onabort = () => this.onError(tx.error || new Error('저장 실패'));
    }
    close() { try { this.db.close(); } catch { /* 이미 닫힘 */ } this.db = null; }
  }

  // 내 브라우저 안에만 있는 새 팀. pub: 팀장의 공개 열쇠
  async function create({ Room, disk, id, pub, name, teamName }) {
    const store = await new HubStore(disk).load();
    const room = new Room({ team: id, store, conns: () => [], erase: async () => {}, only: async () => true });
    room.create({ pub, name, teamName });
    return store;
  }

  // ── 방 열기(방장) ──
  // Room: lib/room.js의 것, Peer: PeerJS, disk: 저장할 곳, team: { id, host }, key: 방장 열쇠(I.newKey), onErase(): 팀을 지웠음
  // 돌려주는 것: { Socket(방장 자신이 쓰는, 웹소켓과 같은 모양), room, stop() }
  async function serve({ Room, Peer, disk, team, key, onErase = async () => {}, log = () => {}, peer = PEER, limits = {} }) {
    const store = await new HubStore(disk).load(), conns = new Set();
    let stopped = false, net = null, again = null, room = null;
    const build = () => {
      // 하루 한도가 없으므로 쓰는 양을 아끼는 장치는 모두 끈다
      room = new Room({
        team: team.id, store, conns: () => [...conns], erase: onErase, only: async () => true, log,
        limits: { q: Infinity, t: Infinity, r: Infinity, rows: Infinity, share: Infinity, one: Infinity, ...limits },
      });
      room.gap = () => 0;
    };
    build();
    disk.onError = e => { log('저장', e); room.crash(e); };
    const live = () => { if (room.dead && !stopped) build(); return room; }; // 저장에 실패하면 저장된 데서 다시 시작한다

    // 방의 눈에 보이는 연결 하나. out(글): 상대에게, bye(): 상대를 끊기
    function member(out, bye) {
      const c = {
        att: null, gone: false, heard: Date.now(),
        setAtt(o) { c.att = JSON.parse(JSON.stringify(o)); },
        send(s) { if (c.gone) throw new Error('닫힘'); out(s); },
        close() { if (c.gone) return; c.gone = true; conns.delete(c); bye(); },
        seen: () => c.heard,
        take(s) {
          if (c.gone) return;
          c.heard = Date.now();
          if (s === 'ping') { out('pong'); return; }
          live().message(c, s).catch(e => log('받기', e));
        },
        left() { if (c.gone) return; c.gone = true; conns.delete(c); live().closed(c); },
      };
      return c;
    }
    function enter(c, from) {
      const r = live();
      if (r.admit(from) !== true) return false;
      conns.add(c);
      r.open(c, team.host, from);
      return true;
    }

    // 방장 자신: 선을 타지 않는다
    class Socket {
      constructor() {
        this.readyState = 0;
        later(() => {
          if (this.readyState !== 0) return;
          if (stopped) { this.shut(1006); return; }
          const c = this.c = member(s => later(() => { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: s }); }), () => later(() => this.shut(1000)));
          this.readyState = 1;
          if (!enter(c, 'self')) this.shut(1006);
        });
      }
      send(s) { if (this.readyState !== 1) throw new Error('닫힌 연결'); later(() => this.c.take(s)); }
      shut(code) { if (this.readyState === 3) return; this.readyState = 3; if (this.onclose) this.onclose({ code }); }
      close() { if (this.readyState === 3) return; const c = this.c; this.shut(1000); if (c) later(() => c.left()); }
    }

    // 팀원: 인사를 나눠 내가 방장 열쇠를 가졌음을 보인 뒤에 방에 들인다
    function accept(conn) {
      let c = null, waiting = setTimeout(() => { try { conn.close(); } catch { /* 이미 닫힘 */ } }, 20000);
      const gone = () => { clearTimeout(waiting); if (c) c.left(); };
      const line = pipe(conn, {
        max: () => (c && c.att && c.att.s === 1 ? BIG : GREET),
        onBad: () => { line.close(); gone(); },
        onText: async text => {
          if (c) { c.take(text); return; }
          if (!/^h[\w-]{16,64}$/.test(text) || conn.greeted) { line.close(); return; }
          conn.greeted = true;
          try {
            const pc = conn.peerConnection || {};
            const sig = await I.sign(key, proofText(team.id, text.slice(1), print(pc.localDescription), print(pc.remoteDescription)));
            if (stopped) return;
            line.send('h' + JSON.stringify({ pub: key.pub, sig }));
            clearTimeout(waiting);
            c = member(s => line.send(s), () => line.close());
            if (!enter(c, String(conn.peer).slice(0, 64))) { c = null; line.close(); }
          } catch (e) { log('인사', e); line.close(); }
        },
      });
      conn.on('close', gone);
      conn.on('error', gone);
      conn.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); });
    }

    // 신호 서버에 이름을 올린다. 새로 고친 바로 뒤에는 앞의 이름이 남아 있어 잠시 뒤 다시 한다
    function listen() {
      if (stopped) return;
      const p = net = new Peer(peerId(team.id), peer);
      p.on('connection', accept);
      p.on('disconnected', () => setTimeout(() => { try { if (!stopped && net === p && p.disconnected && !p.destroyed) p.reconnect(); } catch (e) { log('다시 잇기', e); } }, 2000));
      p.on('error', e => {
        log('신호 서버', e && e.type);
        if (p.open || stopped || net !== p) return;
        try { p.destroy(); } catch { /* 이미 닫힘 */ }
        clearTimeout(again); again = setTimeout(listen, 5000);
      });
    }
    listen();

    return {
      Socket,
      get room() { return room; },
      // now: 페이지가 닫히는 중이라 타이머를 기다릴 수 없음
      stop(now) {
        if (stopped) return;
        stopped = true; clearTimeout(again);
        room.end(1001);
        const p = net; net = null;
        const end = () => { try { if (p) p.destroy(); } catch { /* 이미 닫힘 */ } if (disk.close) disk.close(); };
        if (now) end(); else setTimeout(end, 500);
      },
    };
  }

  // ── 팀원 쪽 연결 ── Net에 WS 대신 넣는다
  function socket({ Peer, log = () => {}, peer = PEER }) {
    return class P2PSocket {
      constructor(url) {
        const m = /^wss?:\/\/([0-9a-f]{32}\.p2p)\/t\/([0-9a-f]{32})$/.exec(url);
        this.readyState = 0;
        if (!m) { later(() => this.shut(1006)); return; }
        const [, host, team] = m, nonce = U.rid(16);
        let proved = false;
        const p = this.p = new Peer(peer);
        p.on('error', e => { log('P2P', e && e.type); this.shut(e && e.type === 'peer-unavailable' ? OFFLINE : 1006); });
        p.on('open', () => {
          if (this.readyState !== 0) return;
          const conn = this.conn = p.connect(peerId(team), { reliable: true, serialization: 'raw' });
          // 첫 글은 방장의 증명. 초대 링크에 적힌 열쇠의 서명이 아니면 방장이 아니다
          const take = async text => {
            if (this.readyState === 3) return;
            if (proved) { if (this.onmessage) this.onmessage({ data: text }); return; }
            let ok = false;
            try {
              const j = JSON.parse(text.slice(1)), pc = conn.peerConnection || {};
              ok = text[0] === 'h' && typeof j.pub === 'string' && hostOf(j.pub) === host && await I.verify(j.pub, j.sig, proofText(team, nonce, print(pc.remoteDescription), print(pc.localDescription)));
            } catch (e) { log('방장 확인', e); }
            if (this.readyState === 3) return;
            if (!ok) { log('방장 확인 실패'); this.shut(1006); return; }
            proved = true;
          };
          let turn = Promise.resolve(); // 확인하는 동안 온 글은 그 뒤에 차례대로
          this.line = pipe(conn, { max: () => (proved ? BIG : GREET), onBad: () => this.shut(1006), onText: text => { turn = turn.then(() => take(text)).catch(e => log('받기', e)); } });
          conn.on('open', () => { if (this.readyState !== 0) return; this.readyState = 1; this.line.send('h' + nonce); });
          conn.on('close', () => this.shut(1006));
          conn.on('error', () => this.shut(1006));
          conn.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') this.shut(1006); });
        });
      }
      get bufferedAmount() { return this.line ? this.line.pending : 0; }
      send(s) { if (this.readyState !== 1) throw new Error('닫힌 연결'); this.line.send(s); }
      shut(code) {
        if (this.readyState === 3) return;
        this.readyState = 3;
        const p = this.p;
        if (this.line) this.line.close();
        setTimeout(() => { try { if (p) p.destroy(); } catch { /* 이미 닫힘 */ } }, 500);
        if (this.onclose) this.onclose({ code });
      }
      close() { this.shut(1000); }
    };
  }

  return { isP2P, hostOf, peerId, pipe, HubStore, IdbDisk, create, serve, socket, OFFLINE, PIECE };
});
