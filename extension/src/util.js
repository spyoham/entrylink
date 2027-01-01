// 해시, 글 조각 차이(패치), 압축 같은 작은 도구. 브라우저·엔트리에 기대지 않아 node 시험에서도 그대로 쓴다.
(function (root, factory) {
  const api = factory();
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) module.exports = api;
  else root.EtUtil = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const K = new Uint32Array(64);
  (() => {
    let n = 2, i = 0;
    const isPrime = x => { for (let j = 2; j * j <= x; j++) if (x % j === 0) return false; return true; };
    while (i < 64) { if (isPrime(n)) { const c = Math.cbrt(n); K[i++] = Math.floor((c - Math.floor(c)) * 4294967296); } n++; }
  })();
  const enc = new TextEncoder();
  // 조각 저장소의 이름표. 커밋은 같은 내용이면 누가 만들어도 같은 번호가 나와야 해서 동기 함수로 둔다
  function sha(text, hexLen = 24) {
    const src = typeof text === 'string' ? enc.encode(text) : text;
    const len = src.length, total = ((len + 8) >> 6) + 1 << 6;
    const buf = new Uint8Array(total);
    buf.set(src); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 4, (len << 3) >>> 0); dv.setUint32(total - 8, Math.floor(len / 536870912));
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    for (let p = 0; p < total; p += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(p + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        w[i] = (w[i - 16] + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ (a >>> 3)) + w[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ (b >>> 10))) | 0;
      }
      let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], z = h[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (z + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += z;
    }
    let s = '';
    for (const x of h) s += x.toString(16).padStart(8, '0');
    return s.slice(0, hexLen);
  }

  // 두 화면이 같은 글을 들고 있는지 빨리 보는 용도(저장소 이름표로는 쓰지 않는다)
  function quick(str) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 4294967296 * (2097151 & b) + (a >>> 0) + 1; // 0은 "없음"으로 쓴다
  }

  // 블록 하나를 고치면 오브젝트 코드 글의 가운데 몇 글자만 달라진다. 앞뒤 같은 길이와 가운데만 보낸다.
  // null → null, 글 전체 → 글, 패치 → [앞, 뒤, 가운데]
  function diff(a, b) {
    if (b == null) return null;
    if (a == null) return b;
    const max = Math.min(a.length, b.length);
    let p = 0, s = 0;
    while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
    while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
    return p + s < 24 ? b : [p, s, b.slice(p, b.length - s)];
  }
  function patch(a, d) {
    if (d == null || typeof d === 'string') return d == null ? null : d;
    if (a == null || !(d[0] >= 0 && d[1] >= 0 && d[0] + d[1] <= a.length) || typeof d[2] !== 'string') throw new Error('패치할 바탕이 없음');
    return a.slice(0, d[0]) + d[2] + a.slice(a.length - d[1]);
  }

  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; };
  const textB64 = s => b64(enc.encode(s));
  const unTextB64 = s => new TextDecoder().decode(unb64(s));
  const rid = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');

  const pipe = async (data, T) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(T)).arrayBuffer());
  const gzip = text => pipe(text, new CompressionStream('gzip'));
  const gunzip = async bytes => new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')));

  // 다른 사람 화면에서 온 값: 쓰는 칸만, 정해진 꼴로 남긴다
  const short = (x, n = 80) => (typeof x === 'string' ? x.slice(0, n) : '');
  const cleanWhere = w => {
    if (!w || typeof w !== 'object') return null;
    const o = { run: w.run === true };
    for (const k of ['scene', 'object', 'objectName', 'func', 'funcName', 'mode']) { const v = short(w[k]); if (v) o[k] = v; }
    return o;
  };
  const cleanCur = c => {
    if (!c || typeof c !== 'object') return null;
    const out = { x: Number.isFinite(c.x) ? c.x : null, y: Number.isFinite(c.y) ? c.y : null, sel: short(c.sel) || null };
    // 기준이 되는 블록 묶음과 거기서 잰 자리(overlay.js)
    if (out.x !== null && short(c.a) && Number.isFinite(c.ax) && Number.isFinite(c.ay)) Object.assign(out, { a: short(c.a), ax: c.ax, ay: c.ay });
    return out;
  };
  const cleanPerson = p => ({ sid: short(p && p.sid, 40), mid: short(p && p.mid, 40), br: short(p && p.br) || null, where: cleanWhere(p && p.where) });

  // 커서를 몇 ms마다 보낼지(0이면 안 보냄). 서버가 받는 말 20개가 하루 10만 번 한도의 1번이라 아껴 보낸다: 팀이 클수록 드물게 해서,
  // 모두가 쉬지 않고 움직여도 팀 전체가 1초에 열댓 개를 넘기 어렵다. pace: 서버가 알려 주는 배수(많이 쓴 날 3, 거의 다 쓴 날 0)
  const curGap = (people, pace = 1) => (pace > 0 ? Math.min(3000, Math.max(300, people * 100)) * pace : 0);
  const pace = k => (k === 0 || k === 3 ? k : 1); // 서버가 보낸 값은 정해진 것만

  return { short, cleanWhere, cleanCur, cleanPerson, curGap, pace, sha, quick, diff, patch, b64, unb64, textB64, unTextB64, rid, gzip, gunzip };
});
