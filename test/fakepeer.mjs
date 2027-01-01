// PeerJS 흉내(시험용): 이름을 올리고 잇고 글을 주고받는다. 연결마다 양쪽의 DTLS 지문이 다르다
let serial = 0;
const fp = () => 'a=fingerprint:sha-256 ' + [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join(':');
class Events {
  constructor() { this.h = {}; }
  on(k, f) { (this.h[k] ||= []).push(f); return this; }
  emit(k, ...a) { for (const f of this.h[k] || []) f(...a); }
}
class Conn extends Events {
  constructor(peer) { super(); this.peer = peer; this.open = false; this.dataChannel = { bufferedAmount: 0 }; }
  send(s) { if (!this.open) throw new Error('닫힘'); if (s.length > 100000) throw new Error('너무 큰 조각'); this.other.sent = (this.other.sent || 0) + 1; setImmediate(() => { if (this.other.open) this.other.emit('data', s); }); }
  close() { if (!this.open) return; this.open = false; setImmediate(() => { this.emit('close'); if (this.other.open) { this.other.open = false; this.other.emit('close'); } }); }
}
export function network() {
  const names = new Map();
  const net = { names, conns: [] };
  net.Peer = class extends Events {
    constructor(id) {
      super(); this.id = typeof id === 'string' ? id : 'guest-' + (++serial); this.open = false; this.destroyed = false; this.disconnected = false; this.mine = [];
      setImmediate(() => { if (this.destroyed) return; if (names.has(this.id)) { this.emit('error', { type: 'unavailable-id' }); return; } names.set(this.id, this); this.open = true; this.emit('open', this.id); });
    }
    connect(to) {
      const there = names.get(to), a = new Conn(to), b = new Conn(this.id);
      a.other = b; b.other = a; this.mine.push(a);
      const x = fp(), y = fp();
      a.peerConnection = { localDescription: { sdp: x }, remoteDescription: { sdp: y } }; b.peerConnection = { localDescription: { sdp: y }, remoteDescription: { sdp: x } };
      setImmediate(() => { if (!there) { this.emit('error', { type: 'peer-unavailable' }); return; } there.mine.push(b); net.conns.push([a, b]); there.emit('connection', b); a.open = b.open = true; b.emit('open'); a.emit('open'); });
      return a;
    }
    destroy() { if (this.destroyed) return; this.destroyed = true; if (names.get(this.id) === this) names.delete(this.id); for (const c of this.mine) c.close(); }
  };
  return net;
}
// 저장할 곳 흉내: 적힌 것을 글 그대로 들고 있다
export function memDisk(data = { b: new Map(), r: new Map(), j: new Map() }) {
  return { data, fail: false, load: async () => ({ b: [...data.b], r: [...data.r], j: [...data.j] }), commit(ops) { for (const [s, k, v] of ops) if (v === undefined) data[s].delete(k); else data[s].set(k, structuredClone(v)); }, close() {} };
}
