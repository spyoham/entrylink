// 팀 하나의 SQLite. 무료 한도가 "쓴 줄 수"로 매겨지므로 줄 수를 아낀다(WITHOUT ROWID, 바뀐 것만, 일지는 같은 자리를 되쓴다).
//  b 작품 조각(내용의 해시가 이름, n은 글자 수)   r 커밋(c:)·커밋이 바꾼 조각(h:)·작업본·기록·비밀 해시   j 일지: 마지막 저장 뒤의 변경
import U from '../../extension/src/util.js';

const PART = 900_000, ZIP = 512, MANY = 80;

export class SqlStore {
  // sql: { exec(글, ...값) → 줄들(rowsWritten 포함), databaseSize }, tx(f): 한 거래로
  constructor(sql, tx) { this.sql = sql; this.tx = tx; this.rows = 0; this.reads = 0; this.slot = 0; } // rows 쓴 줄, reads 읽은 줄: 이 실행기가 켜진 뒤의 합
  q(text, ...v) { const c = this.sql.exec(text, ...v), a = c.toArray(); this.rows += c.rowsWritten || 0; this.reads += c.rowsRead || 0; return a; }
  exists() { return this.q("SELECT name FROM sqlite_master WHERE name = 'r'").length > 0; }
  init() {
    this.tx(() => {
      this.q('CREATE TABLE b (h TEXT, i INTEGER, n INTEGER, z INTEGER, d BLOB, PRIMARY KEY (h, i)) WITHOUT ROWID');
      this.q('CREATE TABLE r (k TEXT, i INTEGER, d TEXT, PRIMARY KEY (k, i)) WITHOUT ROWID');
      this.q('CREATE TABLE j (n INTEGER PRIMARY KEY, d TEXT)');
    });
  }
  size() { return this.sql.databaseSize; }
  open() {
    const all = new Map();
    for (const { k, d } of this.q("SELECT k, i, d FROM r WHERE k < 'h:' OR k >= 'h;' ORDER BY k, i")) all.set(k, (all.get(k) || '') + d);
    const commits = [], kv = new Map();
    for (const [k, d] of all) if (k.startsWith('c:')) commits.push(JSON.parse(d)); else kv.set(k, JSON.parse(d));
    const rows = this.q('SELECT n, d FROM j ORDER BY n');
    this.slot = rows.length; // 아직 쓸모 있는 줄을 덮지 않게, 남은 줄 뒤부터 쓴다
    return { blobs: [], commits, kv, journal: rows.flatMap(x => JSON.parse(x.d)) };
  }
  // 하나만 읽는다. 커밋마다 바꾼 조각 목록(h:커밋)은 열 때 읽지 않고 이렇게 그때그때 읽는다
  get(k) { const a = this.q('SELECT d FROM r WHERE k = ? ORDER BY i', k); return a.length ? JSON.parse(a.map(x => x.d).join('')) : undefined; }
  count(pre) { return this.q('SELECT COUNT(*) AS n FROM r WHERE i = 0 AND k >= ? AND k < ?', pre, pre + '￿')[0].n; }
  async getBlobs(hs) {
    const raw = new Map(), out = new Map();
    for (let i = 0; i < hs.length; i += MANY) {
      const part = hs.slice(i, i + MANY);
      for (const { h, z, d } of this.q(`SELECT h, i, z, d FROM b WHERE h IN (${part.map(() => '?').join()}) ORDER BY h, i`, ...part)) { if (!raw.has(h)) raw.set(h, { z, p: [] }); raw.get(h).p.push(d); }
    }
    for (const [h, { z, p }] of raw) out.set(h, z ? await U.gunzip(new Blob(p)) : p.join(''));
    return out;
  }
  // 글을 읽지 않고 길이만
  sizes(hs) { const out = new Map(); for (let i = 0; i < hs.length; i += MANY) { const p = hs.slice(i, i + MANY); for (const { h, n } of this.q(`SELECT h, n FROM b WHERE i = 0 AND h IN (${p.map(() => '?').join()})`, ...p)) out.set(h, n); } return out; }
  // 압축은 거래 밖에서 미리 한다. 거래 안은 기다림이 없어 모두 쓰이거나 하나도 안 쓰인다
  async pack(b) { const out = []; for (const [h, v] of b) out.push([h, v.length > ZIP ? await U.gzip(v) : v, v.length]); return out; }
  write(blobs, q, journal, reset) {
    const slot = reset ? 0 : this.slot;
    this.tx(() => {
      for (const [h, v, n] of blobs) {
        if (typeof v === 'string') { this.q('INSERT OR IGNORE INTO b VALUES (?, 0, ?, 0, ?)', h, n, v); continue; }
        for (let i = 0; i * PART < v.length; i++) this.q('INSERT OR IGNORE INTO b VALUES (?, ?, ?, 1, ?)', h, i, n, v.slice(i * PART, (i + 1) * PART));
      }
      for (const [id, c] of q.c) this.put('c:' + id, c);
      for (const [k, v] of q.kv) this.put(k, v);
      if (journal) this.q('INSERT OR REPLACE INTO j VALUES (?, ?)', slot, journal);
    });
    this.slot = slot + (journal ? 1 : 0);
  }
  put(k, v) {
    if (v == null) { this.q('DELETE FROM r WHERE k = ?', k); return; }
    const d = JSON.stringify(v);
    let i = 0;
    for (let at = 0; at < d.length; i++) {
      let n = Math.min(d.length, at + PART / 3); // 한 글자가 많으면 3바이트
      if (n < d.length && (d.charCodeAt(n) & 0xfc00) === 0xdc00) n--; // 두 칸짜리 글자의 가운데를 자르지 않는다
      this.q('INSERT OR REPLACE INTO r VALUES (?, ?, ?)', k, i, d.slice(at, n));
      at = n;
    }
    this.q('DELETE FROM r WHERE k = ? AND i >= ?', k, i);
  }
  // 이름이 pre(0~f 한 글자 또는 빈 글)로 시작하는 조각들과 그 길이
  hashes(pre = '') { return this.q('SELECT h, n FROM b WHERE i = 0 AND h >= ? AND h < ?', pre, pre + 'g'); }
  delBlobs(hs) { this.tx(() => { for (let i = 0; i < hs.length; i += MANY) { const p = hs.slice(i, i + MANY); this.q(`DELETE FROM b WHERE h IN (${p.map(() => '?').join()})`, ...p); } }); }
}
