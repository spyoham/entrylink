// 서버가 들고 있는 작업본. 큰 작품은 편집하는 모양으로 30MB가 넘기도 하는데 서버의 기억은 128MB뿐이다.
// 그래서 조각마다 이름표(해시)와 길이만 들고, 글과 blame은 쓸 것만 불러(hold) 쓰고 다 쓰면 내려놓는다(trim).
import U from '../../extension/src/util.js';
import R from '../../extension/src/repo.js';

// 이름 → 값. "있지만 불러오지 않은" 것을 읽으면 오류를 낸다(없는 것으로 잘못 알고 덮어쓰지 않게)
class Part {
  constructor() { this.n = new Map(); this.v = new Map(); } // n: 있는 것 모두와 그 길이, v: 불러온 것
  has(k) { return this.n.has(k); }
  keys() { return this.n.keys(); }
  get size() { return this.n.size; }
  get(k) { if (!this.n.has(k)) return undefined; const v = this.v.get(k); if (v === undefined) throw new Error('불러오지 않은 조각을 읽음'); return v; }
  set(k, v, n = 0) { this.n.set(k, n); this.v.delete(k); this.v.set(k, v); }
  delete(k) { this.n.delete(k); this.v.delete(k); }
}
// 저장소에 있는 글을 가리키는 이름표. 글을 불러오지 않고 옮길 때 쓴다
export class Ref { constructor(h, length = 0) { this.h = h; this.length = length; } }

export class ServerLive extends R.Live {
  constructor(br, repo) { super(br); this.repo = repo; this.units = new Part(); this.bl = new Part(); this.quicks = new Map(); }
  static async open(repo, br) {
    const w = repo.wips.get(br);
    if (!w) return null;
    const L = new ServerLive(br, repo), t = repo.treeOf(w.head, w.ch), len = await L.lengths([...t.values()].map(e => e[0]));
    Object.assign(L, { head: w.head, t: w.t, seq: w.s || 0, touched: new Set(Object.keys(w.ch)) });
    for (const [k, [h, b]] of t) {
      const n = len.get(h);
      if (n === undefined) throw new Error('작품 조각이 저장소에 없음');
      L.units.n.set(k, n); L.hs.set(k, h); L.size += n;
      if (b) { L.bl.n.set(k, 0); L.blh.set(k, b); }
    }
    repo.lives.set(br, L);
    return L;
  }
  // 아직 안 쓴 것은 기억에서, 나머지는 저장소에서 길이만
  async lengths(hs) { const out = new Map(), far = []; for (const h of new Set(hs)) { const v = this.repo.unsaved(h); if (v !== undefined) out.set(h, v.length); else far.push(h); } for (const [h, n] of this.repo.store.sizes(far)) out.set(h, n); return out; }

  set(k, v) {
    this.size += (v == null ? 0 : v.length) - (this.units.n.get(k) || 0);
    if (v == null) { this.units.delete(k); this.bl.delete(k); this.blh.delete(k); } else this.units.set(k, v, v.length);
    this.hs.delete(k); this.quicks.delete(k); this.touched.add(k);
  }
  // 글을 들지 않고 저장소의 글을 가리키게만 바꾼다. b: blame의 이름표
  point(k, ref, b) {
    this.size += ref.length - (this.units.n.get(k) || 0);
    this.units.n.set(k, ref.length); this.units.v.delete(k); this.hs.set(k, ref.h); this.quicks.delete(k); this.touched.add(k);
    this.bl.n.set(k, 0); this.bl.v.delete(k); this.blh.set(k, b.h);
  }
  quick(k) { let h = this.quicks.get(k); if (h === undefined) this.quicks.set(k, h = U.quick(this.units.get(k))); return h; }

  // 이 조각들의 글과 blame을 읽을 수 있게 한다
  async hold(keys) {
    const need = [], nb = [];
    for (const k of new Set(keys)) {
      if (this.units.n.has(k)) { const v = this.units.v.get(k); if (v === undefined) need.push(k); else { this.units.v.delete(k); this.units.v.set(k, v); } } // 방금 쓴 것은 나중에 내려놓게 뒤로
      if (this.bl.n.has(k) && !this.bl.v.has(k)) nb.push(k);
    }
    if (!need.length && !nb.length) return;
    const got = await this.repo.localBlobs([...need.map(k => this.hs.get(k)), ...nb.map(k => this.blh.get(k))]);
    for (const k of need) { const v = got.get(this.hs.get(k)); if (v === undefined) throw new Error('작품 조각을 못 읽음'); this.units.v.set(k, v); }
    for (const k of nb) { const v = got.get(this.blh.get(k)); if (v === undefined) throw new Error('blame을 못 읽음'); this.bl.v.set(k, JSON.parse(v)); }
  }
  // 들고 있는 글이 max를 넘으면 오래 안 쓴 것부터 내려놓는다. 저장소에 아직 없는 글은 내려놓을 수 없다. 돌려주는 값: 그런 글의 양
  trim(max) {
    let n = 0, stuck = 0;
    for (const v of this.units.v.values()) n += v.length;
    if (n > max) for (const [k, v] of this.units.v) {
      if (n <= max) break;
      if (!this.hs.has(k)) { stuck += v.length; continue; }
      this.units.v.delete(k); n -= v.length;
      if (this.blh.has(k)) this.bl.v.delete(k);
    }
    return stuck;
  }
}
