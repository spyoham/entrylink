var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../extension/src/util.js
var require_util = __commonJS({
  "../extension/src/util.js"(exports, module) {
    (function(root, factory) {
      const api = factory();
      if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = api;
      else root.EtUtil = api;
    })(typeof self !== "undefined" ? self : exports, function() {
      "use strict";
      const K = new Uint32Array(64);
      (() => {
        let n = 2, i = 0;
        const isPrime = /* @__PURE__ */ __name((x) => {
          for (let j = 2; j * j <= x; j++) if (x % j === 0) return false;
          return true;
        }, "isPrime");
        while (i < 64) {
          if (isPrime(n)) {
            const c = Math.cbrt(n);
            K[i++] = Math.floor((c - Math.floor(c)) * 4294967296);
          }
          n++;
        }
      })();
      const enc = new TextEncoder();
      function sha(text2, hexLen = 24) {
        const src = typeof text2 === "string" ? enc.encode(text2) : text2;
        const len = src.length, total = (len + 8 >> 6) + 1 << 6;
        const buf = new Uint8Array(total);
        buf.set(src);
        buf[len] = 128;
        const dv = new DataView(buf.buffer);
        dv.setUint32(total - 4, len << 3 >>> 0);
        dv.setUint32(total - 8, Math.floor(len / 536870912));
        const h = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
        const w = new Uint32Array(64);
        for (let p = 0; p < total; p += 64) {
          for (let i = 0; i < 16; i++) w[i] = dv.getUint32(p + i * 4);
          for (let i = 16; i < 64; i++) {
            const a2 = w[i - 15], b2 = w[i - 2];
            w[i] = w[i - 16] + ((a2 >>> 7 | a2 << 25) ^ (a2 >>> 18 | a2 << 14) ^ a2 >>> 3) + w[i - 7] + ((b2 >>> 17 | b2 << 15) ^ (b2 >>> 19 | b2 << 13) ^ b2 >>> 10) | 0;
          }
          let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], z = h[7];
          for (let i = 0; i < 64; i++) {
            const t1 = z + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
            const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
            z = g;
            g = f;
            f = e;
            e = d + t1 | 0;
            d = c;
            c = b;
            b = a;
            a = t1 + t2 | 0;
          }
          h[0] += a;
          h[1] += b;
          h[2] += c;
          h[3] += d;
          h[4] += e;
          h[5] += f;
          h[6] += g;
          h[7] += z;
        }
        let s = "";
        for (const x of h) s += x.toString(16).padStart(8, "0");
        return s.slice(0, hexLen);
      }
      __name(sha, "sha");
      function quick(str) {
        let a = 3735928559, b = 1103547991;
        for (let i = 0; i < str.length; i++) {
          const c = str.charCodeAt(i);
          a = Math.imul(a ^ c, 2654435761);
          b = Math.imul(b ^ c, 1597334677);
        }
        a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
        b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
        return 4294967296 * (2097151 & b) + (a >>> 0) + 1;
      }
      __name(quick, "quick");
      function diff(a, b) {
        if (b == null) return null;
        if (a == null) return b;
        const max = Math.min(a.length, b.length);
        let p = 0, s = 0;
        while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
        while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
        return p + s < 24 ? b : [p, s, b.slice(p, b.length - s)];
      }
      __name(diff, "diff");
      function patch(a, d) {
        if (d == null || typeof d === "string") return d == null ? null : d;
        if (a == null || !(d[0] >= 0 && d[1] >= 0 && d[0] + d[1] <= a.length) || typeof d[2] !== "string") throw new Error("\uD328\uCE58\uD560 \uBC14\uD0D5\uC774 \uC5C6\uC74C");
        return a.slice(0, d[0]) + d[2] + a.slice(a.length - d[1]);
      }
      __name(patch, "patch");
      const b64 = /* @__PURE__ */ __name((bytes) => {
        let s = "";
        for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
        return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      }, "b64");
      const unb64 = /* @__PURE__ */ __name((s) => {
        const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
        const o = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
        return o;
      }, "unb64");
      const textB64 = /* @__PURE__ */ __name((s) => b64(enc.encode(s)), "textB64");
      const unTextB64 = /* @__PURE__ */ __name((s) => new TextDecoder().decode(unb64(s)), "unTextB64");
      const rid = /* @__PURE__ */ __name((n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join(""), "rid");
      const pipe = /* @__PURE__ */ __name(async (data, T) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(T)).arrayBuffer()), "pipe");
      const gzip = /* @__PURE__ */ __name((text2) => pipe(text2, new CompressionStream("gzip")), "gzip");
      const gunzip = /* @__PURE__ */ __name(async (bytes) => new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip"))), "gunzip");
      const short = /* @__PURE__ */ __name((x, n = 80) => typeof x === "string" ? x.slice(0, n) : "", "short");
      const cleanWhere = /* @__PURE__ */ __name((w) => {
        if (!w || typeof w !== "object") return null;
        const o = { run: w.run === true };
        for (const k of ["scene", "object", "objectName", "func", "funcName", "mode"]) {
          const v = short(w[k]);
          if (v) o[k] = v;
        }
        return o;
      }, "cleanWhere");
      const cleanCur = /* @__PURE__ */ __name((c) => {
        if (!c || typeof c !== "object") return null;
        const out = { x: Number.isFinite(c.x) ? c.x : null, y: Number.isFinite(c.y) ? c.y : null, sel: short(c.sel) || null };
        if (out.x !== null && short(c.a) && Number.isFinite(c.ax) && Number.isFinite(c.ay)) Object.assign(out, { a: short(c.a), ax: c.ax, ay: c.ay });
        return out;
      }, "cleanCur");
      const cleanPerson = /* @__PURE__ */ __name((p) => ({ sid: short(p && p.sid, 40), mid: short(p && p.mid, 40), br: short(p && p.br) || null, where: cleanWhere(p && p.where) }), "cleanPerson");
      const curGap = /* @__PURE__ */ __name((people, pace2 = 1) => pace2 > 0 ? Math.min(3e3, Math.max(300, people * 100)) * pace2 : 0, "curGap");
      const pace = /* @__PURE__ */ __name((k) => k === 0 || k === 3 ? k : 1, "pace");
      return { short, cleanWhere, cleanCur, cleanPerson, curGap, pace, sha, quick, diff, patch, b64, unb64, textB64, unTextB64, rid, gzip, gunzip };
    });
  }
});

// ../extension/src/ident.js
var require_ident = __commonJS({
  "../extension/src/ident.js"(exports, module) {
    (function(root, factory) {
      const isNode = typeof window === "undefined" && typeof module === "object" && module.exports;
      const api = factory(isNode ? require_util() : root.EtUtil);
      if (isNode) module.exports = api;
      else root.EtIdent = api;
    })(typeof self !== "undefined" ? self : exports, function(U6) {
      "use strict";
      const PROTOCOL = 3;
      const ALG = { name: "ECDSA", namedCurve: "P-256" }, SIG = { name: "ECDSA", hash: "SHA-256" };
      const LEVEL2 = { none: -1, viewer: 0, editor: 1, admin: 2, owner: 3 };
      const enc = /* @__PURE__ */ __name((s) => new TextEncoder().encode(s), "enc");
      async function newKey() {
        const k = await crypto.subtle.generateKey(ALG, false, ["sign", "verify"]);
        return { pub: U6.b64(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))), priv: k.privateKey };
      }
      __name(newKey, "newKey");
      const sign = /* @__PURE__ */ __name(async (key, text2) => U6.b64(new Uint8Array(await crypto.subtle.sign(SIG, key.priv, enc(text2)))), "sign");
      async function verify(pub, sig, text2) {
        if (!PUB.test(pub) || typeof sig !== "string" || !/^[\w-]{86}$/.test(sig)) return false;
        try {
          return await crypto.subtle.verify(SIG, await crypto.subtle.importKey("raw", U6.unb64(pub), ALG, false, ["verify"]), U6.unb64(sig), enc(text2));
        } catch {
          return false;
        }
      }
      __name(verify, "verify");
      const authText = /* @__PURE__ */ __name(({ host, team: team2, nonce, pub, token }) => ["entrylink-auth", PROTOCOL, host, team2, nonce, pub, token ? tokenHash(token) : "-"].join("|"), "authText");
      const newToken = /* @__PURE__ */ __name(() => U6.b64(crypto.getRandomValues(new Uint8Array(24))), "newToken");
      const tokenHash = /* @__PURE__ */ __name((t) => U6.sha("token|" + t, 64), "tokenHash");
      const PUB = /^[\w-]{87}$/, TEAM2 = /^[0-9a-f]{32}$/, TOKEN = /^[\w-]{32}$/, MID = /^[0-9a-f]{16}$/;
      const BR2 = /^(?!__proto__$)[^\s/|#][^|#\r\n]{0,39}$/;
      const LOCK2 = /^(obj|func|blk):.{1,360}$/;
      const REASON2 = { role: "\uBCF4\uAE30 \uAD8C\uD55C\uC774\uB77C \uACE0\uCE60 \uC218 \uC5C6\uC5B4\uC694.", protected: "\uBCF4\uD638\uB41C \uBE0C\uB79C\uCE58\uB77C \uBC14\uB85C \uACE0\uCE60 \uC218 \uC5C6\uC5B4\uC694. \uC0C8 \uBE0C\uB79C\uCE58\uC5D0\uC11C \uACE0\uCE5C \uB4A4 PR\uC744 \uC62C\uB824 \uC8FC\uC138\uC694.", scope: "\uB9E1\uC740 \uC624\uBE0C\uC81D\uD2B8\uAC00 \uC544\uB2C8\uB77C \uACE0\uCE60 \uC218 \uC5C6\uC5B4\uC694.", lock: "\uB2E4\uB978 \uC0AC\uB78C\uC774 \uC7A0\uADFC \uBD80\uBD84\uC774\uC5D0\uC694.", bad: "\uC791\uD488\uC5D0 \uB123\uC744 \uC218 \uC5C6\uB294 \uB0B4\uC6A9\uC774\uC5D0\uC694.", big: "\uD300 \uC791\uD488\uC774 \uC11C\uBC84\uAC00 \uC815\uD55C \uD06C\uAE30\uB97C \uB118\uC5B4\uC694.", full: "\uD300\uC774 \uC4F8 \uC218 \uC788\uB294 \uC11C\uBC84 \uC800\uC7A5 \uACF5\uAC04\uC774 \uCC3C\uC5B4\uC694. \uC904\uC774\uB294 \uAC83\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694.", url: "\uC5D4\uD2B8\uB9AC \uBC16\uC758 \uC8FC\uC18C\uB85C \uB41C \uADF8\uB9BC\xB7\uC18C\uB9AC\xB7\uBAA8\uB378\uC740 \uD300 \uC791\uD488\uC5D0 \uB123\uC744 \uC218 \uC5C6\uC5B4\uC694. \uC5EC\uB294 \uC0AC\uB78C\uC758 \uC778\uD130\uB137 \uC8FC\uC18C(IP)\uAC00 \uADF8\uACF3\uC5D0 \uC54C\uB824\uC9C0\uAE30 \uB54C\uBB38\uC774\uC5D0\uC694. \uD30C\uC77C\uC744 \uB0B4\uB824\uBC1B\uC544 \uC5D4\uD2B8\uB9AC\uC5D0 \uC62C\uB824 \uC4F0\uC138\uC694.", deep: "\uBE14\uB85D\uC774 \uB108\uBB34 \uAE4A\uAC8C \uACB9\uCCD0 \uC788\uAC70\uB098 \uB108\uBB34 \uC798\uAC8C \uB098\uB258\uC5B4 \uC788\uC5B4 \uB123\uC744 \uC218 \uC5C6\uC5B4\uC694.", day: "\uC624\uB298 \uC62C\uB9B4 \uC218 \uC788\uB294 \uC591\uC744 \uB2E4 \uC37C\uC5B4\uC694. \uC624\uC804 9\uC2DC \uB4A4\uC5D0 \uB2E4\uC2DC \uD558\uAC70\uB098 \uD300\uC7A5\uC5D0\uAC8C \uC54C\uB824 \uC8FC\uC138\uC694." };
      const HIDDEN = new RegExp("[" + [[0, 31], [127, 159], [173, 173], [1564, 1564], [8203, 8207], [8232, 8238], [8288, 8303], [65279, 65279], [65529, 65531]].map((r) => r.map((x) => "\\u" + x.toString(16).padStart(4, "0")).join("-")).join("") + "]", "g");
      const cleanName = /* @__PURE__ */ __name((s, def = "\uD300\uC6D0", n = 20) => (typeof s === "string" ? s : "").replace(HIDDEN, "").trim().slice(0, n) || def, "cleanName");
      const COLORS = ["#e5484d", "#2e6ff2", "#30a46c", "#b86e00", "#8e4ec6", "#0086b3", "#e93d82", "#0f8f7f", "#a04000", "#3e63dd", "#5b7f00", "#c2298a"];
      const roleOut = /* @__PURE__ */ __name((d) => ({ role: Object.hasOwn(LEVEL2, d.role) ? d.role : "none", level: Object.hasOwn(LEVEL2, d.role) ? LEVEL2[d.role] : -1, scope: d.scope && Array.isArray(d.scope.objs) ? { objs: d.scope.objs.map(String) } : null }), "roleOut");
      const NOBODY = { role: "none", level: -1, scope: null, name: "?" };
      function roster(recs) {
        const out = /* @__PURE__ */ new Map(), list = [...recs].filter(([k, r]) => k.startsWith("m/") && r.d).sort(([a, x], [b, y]) => (x.d.first || 0) - (y.d.first || 0) || (a < b ? -1 : 1));
        for (const [i, [k, r]] of list.entries()) {
          const mid = k.slice(2);
          out.set(mid, { mid, name: cleanName(r.d.name), color: COLORS[i % COLORS.length], ...roleOut(r.d) });
        }
        return out;
      }
      __name(roster, "roster");
      const HOST = /^(?=.{1,200}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/;
      const local = /* @__PURE__ */ __name((h) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h), "local");
      const wsUrl = /* @__PURE__ */ __name((host, team2) => `${local(host) ? "ws" : "wss"}://${host}/t/${team2}`, "wsUrl");
      const webUrl = /* @__PURE__ */ __name((host, path) => `${local(host) ? "http" : "https"}://${host}${path}`, "webUrl");
      function readCreate(text2) {
        const m = /(https?):\/\/([^\s/#?]+)\/?#([\w-]{24,200})/i.exec(String(text2 || ""));
        if (!m) return null;
        const host = m[2].toLowerCase();
        return HOST.test(host) && (m[1].toLowerCase() === "https" || local(host)) ? { host, key: m[3] } : null;
      }
      __name(readCreate, "readCreate");
      const PRE = "ET3.";
      const invite = /* @__PURE__ */ __name(({ host, team: team2, name, token, device }) => PRE + U6.textB64(JSON.stringify({ h: host, t: team2, n: name, k: token, ...device ? { d: 1 } : {} })), "invite");
      function readInvite(text2) {
        const m = /ET3\.([A-Za-z0-9_-]{20,4000})/.exec(String(text2 || ""));
        if (!m) {
          if (/ET[12]\.[\w-]{20}|ETK\d\.[\w-]{20}/.test(String(text2 || ""))) throw new Error("\uC608\uC804 \uD310(P2P, v1)\uC5D0\uC11C \uB9CC\uB4E0 \uCD08\uB300\uC7A5\uC774\uB098 \uC5F4\uC1E0 \uD30C\uC77C\uC774\uC5D0\uC694. \uCD08\uB300\uD55C \uBD84\uC774 \uC0C8 \uD310\uC73C\uB85C \uBC14\uAFB8\uACE0 \uC0C8 \uCD08\uB300\uC7A5\uC744 \uB9CC\uB4E4\uC5B4\uC57C \uD574\uC694.");
          return null;
        }
        try {
          const j = JSON.parse(U6.unTextB64(m[1])), host = String(j.h).toLowerCase();
          if (!HOST.test(host) || !TEAM2.test(j.t) || !TOKEN.test(j.k)) return null;
          return { team: { id: j.t, host, name: cleanName(j.n, "\uD300", 30) }, token: j.k, device: j.d === 1 };
        } catch {
          return null;
        }
      }
      __name(readInvite, "readInvite");
      const teamOk = /* @__PURE__ */ __name((t) => !!t && TEAM2.test(t.id) && typeof t.host === "string" && HOST.test(t.host), "teamOk");
      const WHY = {
        4001: { stop: true, m: "\uBCF8\uC778 \uD655\uC778\uC5D0 \uC2E4\uD328\uD588\uC5B4\uC694. \uC0C8 \uCD08\uB300\uC7A5\uC73C\uB85C \uB2E4\uC2DC \uB4E4\uC5B4\uC640 \uC8FC\uC138\uC694." },
        4002: { stop: true, m: "\uC774 \uD300\uC758 \uD300\uC6D0\uC774 \uC544\uB2C8\uC5D0\uC694. \uC0C8 \uCD08\uB300\uC7A5\uC744 \uBC1B\uC544 \uC8FC\uC138\uC694." },
        4003: { stop: true, m: "\uC774 \uD300\uC5D0\uC11C \uB0B4\uBCF4\uB0B4\uC84C\uC5B4\uC694. \uB2E4\uC2DC \uB4E4\uC5B4\uAC00\uB824\uBA74 \uAD00\uB9AC\uC790\uAC00 \uAD8C\uD55C\uC744 \uB3CC\uB824\uC8FC\uC5B4\uC57C \uD574\uC694." },
        4004: { stop: true, m: "\uC11C\uBC84\uC5D0 \uC774 \uD300\uC774 \uC5C6\uC5B4\uC694. \uD300\uC7A5\uC774 \uD300\uC744 \uC9C0\uC6E0\uC744 \uC218 \uC788\uC5B4\uC694." },
        4006: { stop: true, m: "\uC774 \uCD08\uB300\uC7A5\uC740 \uB354 \uC4F8 \uC218 \uC5C6\uC5B4\uC694(\uAE30\uD55C\uC774 \uC9C0\uB0AC\uAC70\uB098, \uC4F8 \uC218 \uC788\uB294 \uD69F\uC218\uB97C \uB2E4 \uC37C\uAC70\uB098, \uC5C6\uC564 \uCD08\uB300\uC7A5). \uC0C8 \uCD08\uB300\uC7A5\uC744 \uBC1B\uC544 \uC8FC\uC138\uC694." },
        4007: { stop: true, m: "\uD300 \uC778\uC6D0\uC774 \uAC00\uB4DD \uCC3C\uC5B4\uC694." },
        4008: { stop: true, m: "\uAC19\uC740 \uC0AC\uB78C\uC774 \uB108\uBB34 \uB9CE\uC740 \uCC3D\uC5D0\uC11C \uB4E4\uC5B4\uC640 \uC788\uC5B4\uC694. \uB2E4\uB978 \uCC3D\uC744 \uB2EB\uC544 \uC8FC\uC138\uC694." },
        4009: { stop: true, m: "\uD655\uC7A5\uACFC \uC11C\uBC84\uC758 \uD310\uC774 \uB2EC\uB77C\uC694. \uD655\uC7A5\uC744 \uC0C8 \uD310\uC73C\uB85C \uBC14\uAFB8\uAC70\uB098, \uC11C\uBC84\uB97C \uC62C\uB9B0 \uC0AC\uB78C\uC5D0\uAC8C \uC54C\uB824 \uC8FC\uC138\uC694." },
        4010: { stop: true, m: '\uC774 \uAE30\uAE30\uC758 \uC5F0\uACB0\uC744 \uB04A\uC5C8\uC5B4\uC694(\uB2E4\uB978 \uAE30\uAE30\uC5D0\uC11C "\uB2E4\uB978 \uAE30\uAE30 \uBAA8\uB450 \uB04A\uAE30"\uB97C \uB204\uB984).' },
        4013: { wait: 6e4, m: "\uC11C\uBC84\uAC00 \uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694(\uD558\uB8E8 \uBB34\uB8CC \uD55C\uB3C4\uB098 \uC800\uC7A5 \uACF5\uAC04\uC774 \uCC3C\uC744 \uC218 \uC788\uC5B4\uC694). \uACE0\uCE5C \uAC83\uC740 \uC774 \uD654\uBA74\uC5D0 \uC788\uACE0, \uB2E4\uC2DC \uC774\uC5B4\uC9C0\uBA74 \uBCF4\uB0B4\uC694." },
        4014: { wait: 6e5, m: "\uC624\uB298 \uC774 \uD300\uC5D0\uC11C \uC4F8 \uC218 \uC788\uB294 \uC11C\uBC84 \uD55C\uB3C4\uB97C \uB2E4 \uC37C\uC5B4\uC694. \uC624\uC804 9\uC2DC\uAC00 \uC9C0\uB098\uBA74 \uB2E4\uC2DC \uC774\uC5B4\uC838\uC694. \uACE0\uCE5C \uAC83\uC740 \uC774 \uD654\uBA74\uC5D0 \uC788\uC73C\uB2C8 \uC5D4\uD2B8\uB9AC\uC5D0\uB3C4 \uC800\uC7A5\uD574 \uB450\uC138\uC694." },
        4029: { wait: 15e3, m: "\uC11C\uBC84\uAC00 \uC7A0\uC2DC \uC26C\uC5B4 \uB2EC\uB77C\uACE0 \uD588\uC5B4\uC694. \uACE7 \uB2E4\uC2DC \uC774\uC5B4\uC694." },
        4040: { wait: 1e4, m: "\uD300\uC7A5\uC774 \uC544\uC9C1 \uC774 \uD300\uC5D0 \uB4E4\uC5B4\uC640 \uC788\uC9C0 \uC54A\uC544\uC694. P2P \uD300\uC740 \uD300\uC7A5\uC774 \uB4E4\uC5B4\uC640 \uC788\uC5B4\uC57C \uD574\uC694. \uB4E4\uC5B4\uC624\uBA74 \uC800\uC808\uB85C \uC774\uC5B4\uC838\uC694." }
      };
      return { PROTOCOL, LEVEL: LEVEL2, NOBODY, newKey, sign, verify, authText, newToken, tokenHash, PUB, TEAM: TEAM2, TOKEN, MID, BR: BR2, LOCK: LOCK2, REASON: REASON2, cleanName, COLORS, roster, HOST, wsUrl, webUrl, readCreate, invite, readInvite, teamOk, WHY };
    });
  }
});

// ../extension/lib/merge.js
var require_merge = __commonJS({
  "../extension/lib/merge.js"(exports, module) {
    (function(root, factory) {
      const api = factory();
      if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = api;
      else root.ErcMerge = api;
    })(typeof self !== "undefined" ? self : exports, function() {
      "use strict";
      const LISTS = [
        ["scenes", "scene", "sceneOrder"],
        ["objects", "obj", "objOrder"],
        ["variables", "var", "varOrder"],
        ["messages", "msg", "msgOrder"],
        ["functions", "func", "funcOrder"],
        ["tables", "table", "tableOrder"]
      ];
      const LIST_FIELDS = new Set(LISTS.map((l) => l[0]));
      const LOCAL_FIELDS = /* @__PURE__ */ new Set(["interface", "_id", "entryRootBackupNotes"]);
      function stable(v) {
        if (v === void 0 || typeof v === "function") return void 0;
        if (v === null || typeof v !== "object") return JSON.stringify(v);
        if (Array.isArray(v)) return "[" + v.map((x) => {
          const s = stable(x);
          return s === void 0 ? "null" : s;
        }).join(",") + "]";
        const keys = Object.keys(v).filter((k) => v[k] !== void 0 && typeof v[k] !== "function").sort();
        return "{" + keys.map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
      }
      __name(stable, "stable");
      const round2 = /* @__PURE__ */ __name((n) => Math.round(n * 100) / 100, "round2");
      function parseScript(s) {
        if (Array.isArray(s)) return s;
        if (typeof s !== "string" || !s) return [];
        try {
          const v = JSON.parse(s);
          return Array.isArray(v) ? v : [];
        } catch {
          return [];
        }
      }
      __name(parseScript, "parseScript");
      function canonThreads(threads, off) {
        const [ox, oy] = off || [0, 0];
        return threads.map((th) => {
          if (!Array.isArray(th) || !th.length || !th[0] || typeof th[0] !== "object") return th;
          const f = th[0];
          if (typeof f.x !== "number" || typeof f.y !== "number") return th;
          return [{ ...f, x: round2(f.x - ox), y: round2(f.y - oy) }, ...th.slice(1)];
        });
      }
      __name(canonThreads, "canonThreads");
      function decanonThreads(threads, off, can) {
        threads = raiseFlow(threads, can);
        const [ox, oy] = off || [0, 0];
        if (!ox && !oy) return threads;
        return threads.map((th) => {
          if (!Array.isArray(th) || !th.length || !th[0] || typeof th[0] !== "object") return th;
          const f = th[0];
          if (typeof f.x !== "number" || typeof f.y !== "number") return th;
          return [{ ...f, x: f.x + ox, y: f.y + oy }, ...th.slice(1)];
        });
      }
      __name(decanonThreads, "decanonThreads");
      function canonVar(v) {
        if (v && v.value !== void 0 && v.value !== null && typeof v.value !== "object") return { ...v, value: String(v.value) };
        return v;
      }
      __name(canonVar, "canonVar");
      const FLOW_MARK = "entryroot_flow_";
      const FLOW_TYPE = /^entryroot_flow_[0-9a-f]{24}_([a-z][a-z0-9_]*)$/;
      const FLOW_KEEP = "erFlow";
      function mapBlocks(v, fn) {
        if (Array.isArray(v)) {
          let out = null;
          v.forEach((x, i) => {
            const y = mapBlocks(x, fn);
            if (y !== x) (out = out || v.slice())[i] = y;
          });
          return out || v;
        }
        if (!v || typeof v !== "object") return v;
        const params = mapBlocks(v.params, fn), statements = mapBlocks(v.statements, fn);
        const node = params === v.params && statements === v.statements ? v : { ...v, params, statements };
        const r = typeof node.type === "string" ? fn(node) : void 0;
        return r === void 0 ? node : r;
      }
      __name(mapBlocks, "mapBlocks");
      const flowKeep = /* @__PURE__ */ __name((b) => {
        const k = b[FLOW_KEEP];
        return k && typeof k === "object" && typeof k.as === "string" && typeof k.mode === "string" ? k : null;
      }, "flowKeep");
      const flowNative = /* @__PURE__ */ __name((as) => {
        const m = FLOW_TYPE.exec(as);
        return m ? m[1] : null;
      }, "flowNative");
      function lowerFlow(v) {
        return mapBlocks(v, (b) => {
          const m = FLOW_TYPE.exec(b.type);
          if (!m || !Array.isArray(b.params) || typeof b.params[b.params.length - 1] !== "string") return void 0;
          const mode = b.params[b.params.length - 1];
          const out = { ...b, params: b.params.slice(0, -1), type: m[1] };
          if (mode !== "default") out[FLOW_KEEP] = { as: b.type, mode };
          return out;
        });
      }
      __name(lowerFlow, "lowerFlow");
      function raiseFlow(v, can) {
        return mapBlocks(v, (b) => {
          const k = flowKeep(b);
          if (!k && !(FLOW_KEEP in b)) return void 0;
          const { [FLOW_KEEP]: _drop, ...rest } = b;
          if (!k || !can || flowNative(k.as) !== b.type || !can(k.as)) return rest;
          return { ...rest, type: k.as, params: [...Array.isArray(b.params) ? b.params : [], k.mode] };
        });
      }
      __name(raiseFlow, "raiseFlow");
      const portableThreads = /* @__PURE__ */ __name((threads, source) => typeof source !== "string" || source.includes(FLOW_MARK) ? lowerFlow(threads) : threads, "portableThreads");
      function keptFlow(room, can) {
        const out = /* @__PURE__ */ new Map();
        if (typeof room !== "string" || !room.includes('"' + FLOW_KEEP + '"')) return out;
        let tree;
        try {
          tree = JSON.parse(room);
        } catch {
          return out;
        }
        mapBlocks(Array.isArray(tree) ? tree : tree && tree.content, (b) => {
          const k = flowKeep(b);
          if (k && b.id != null && !(can && can(k.as))) out.set(String(b.id), k);
          return void 0;
        });
        return out;
      }
      __name(keptFlow, "keptFlow");
      function reattach(threads, kept) {
        if (!kept.size) return threads;
        return mapBlocks(threads, (b) => {
          const k = b.id != null && !(FLOW_KEEP in b) ? kept.get(String(b.id)) : null;
          return k && flowNative(k.as) === b.type ? { ...b, [FLOW_KEEP]: k } : void 0;
        });
      }
      __name(reattach, "reattach");
      function reattachCode(unit, room, can) {
        const kept = keptFlow(room, can);
        if (!kept.size || typeof unit !== "string") return unit;
        const t = parseScript(unit);
        const r = reattach(t, kept);
        return r === t ? unit : stable(r);
      }
      __name(reattachCode, "reattachCode");
      function reattachFunc(unit, room, can) {
        const kept = keptFlow(room, can);
        if (!kept.size || typeof unit !== "string") return unit;
        let f;
        try {
          f = JSON.parse(unit);
        } catch {
          return unit;
        }
        if (!f || !Array.isArray(f.content)) return unit;
        const r = reattach(f.content, kept);
        return r === f.content ? unit : JSON.stringify({ ...f, content: r });
      }
      __name(reattachFunc, "reattachFunc");
      function canonFunc(f, off) {
        if (!f || typeof f.content !== "string") return f;
        return { ...f, content: canonThreads(portableThreads(parseScript(f.content), f.content), off) };
      }
      __name(canonFunc, "canonFunc");
      function funcUnit(f, off) {
        return JSON.stringify(canonFunc(f, off));
      }
      __name(funcUnit, "funcUnit");
      function decanonFunc(f, off, can) {
        if (!f || !Array.isArray(f.content)) return f;
        return { ...f, content: JSON.stringify(decanonThreads(f.content, off, can)) };
      }
      __name(decanonFunc, "decanonFunc");
      function itemId(item, i) {
        const id = item && (item.id != null ? item.id : item._id);
        return id != null ? String(id) : "#" + i;
      }
      __name(itemId, "itemId");
      function codeUnit(threads, off, cache) {
        const canon = canonThreads(threads, off);
        if (!cache) return stable(canon);
        const parts = canon.map((th) => {
          const raw = JSON.stringify(th);
          let st = cache.get(raw);
          if (st === void 0) {
            st = stable(th);
            cache.set(raw, st);
          }
          return st === void 0 ? "null" : st;
        });
        return "[" + parts.join(",") + "]";
      }
      __name(codeUnit, "codeUnit");
      function canonPicture(pic) {
        if (!pic || !pic.dimension || pic.dimension.scaleX === void 0 && pic.dimension.scaleY === void 0) return pic;
        const { scaleX, scaleY, ...dimension } = pic.dimension;
        return { ...pic, dimension };
      }
      __name(canonPicture, "canonPicture");
      function objectUnits(item, off, cache) {
        const rest = { ...item };
        if (rest.sprite && Array.isArray(rest.sprite.pictures)) rest.sprite = { ...rest.sprite, pictures: rest.sprite.pictures.map(canonPicture) };
        delete rest.script;
        return { obj: stable(rest), code: codeUnit(portableThreads(parseScript(item.script), item.script), off, cache) };
      }
      __name(objectUnits, "objectUnits");
      function projectToUnits(p, offsetOf) {
        return globalUnits(p, offsetOf, true);
      }
      __name(projectToUnits, "projectToUnits");
      function globalUnits(p, offsetOf, withObjects = false) {
        const u = {};
        const meta = {};
        for (const k of Object.keys(p || {})) {
          if (LIST_FIELDS.has(k) || LOCAL_FIELDS.has(k) || p[k] === void 0) continue;
          meta[k] = p[k];
        }
        u.meta = stable(meta);
        for (const [field, pre, orderKey] of LISTS) {
          if (pre === "obj" && !withObjects) continue;
          const arr = Array.isArray(p && p[field]) ? p[field] : [];
          const ids = [];
          arr.forEach((item, i) => {
            if (!item || typeof item !== "object") return;
            const id = itemId(item, i);
            if (u[pre + ":" + id] !== void 0) return;
            ids.push(id);
            if (pre === "obj") {
              const ou = objectUnits(item, offsetOf && offsetOf("obj:" + id));
              u["obj:" + id] = ou.obj;
              u["code:" + id] = ou.code;
            } else if (pre === "func") {
              u["func:" + id] = funcUnit(item, offsetOf && offsetOf("func:" + id));
            } else if (pre === "var") {
              u["var:" + id] = stable(canonVar(item));
            } else {
              u[pre + ":" + id] = stable(item);
            }
          });
          u[orderKey] = stable(ids);
        }
        return u;
      }
      __name(globalUnits, "globalUnits");
      function unitsToProject(u, offsetOf, can) {
        const get = /* @__PURE__ */ __name((k) => u[k] == null ? null : JSON.parse(u[k]), "get");
        const p = get("meta") || {};
        for (const [field, pre, orderKey] of LISTS) {
          const listed = (get(orderKey) || []).map(String);
          const listedSet = new Set(listed);
          const extra = Object.keys(u).filter((k) => u[k] != null && k.startsWith(pre + ":")).map((k) => k.slice(pre.length + 1)).filter((id) => !listedSet.has(id)).sort();
          const ids = [...listed, ...extra];
          const out = [];
          for (const id of ids) {
            const item = get(pre + ":" + id);
            if (!item) continue;
            if (pre === "obj") {
              item.script = JSON.stringify(decanonThreads(get("code:" + id) || [], offsetOf && offsetOf("obj:" + id), can));
              out.push(item);
            } else if (pre === "func") {
              out.push(decanonFunc(item, offsetOf && offsetOf("func:" + id), can));
            } else {
              out.push(item);
            }
          }
          p[field] = out;
        }
        return p;
      }
      __name(unitsToProject, "unitsToProject");
      const same2 = /* @__PURE__ */ __name((a, c) => a.length === c.length && a.every((x, i) => x === c[i]), "same");
      function mergeOrderKeys(bk, tk, mk, finalSet) {
        const bs = new Set(bk), ts = new Set(tk), ms = new Set(mk);
        const inAll = /* @__PURE__ */ __name((x) => bs.has(x) && ts.has(x) && ms.has(x), "inAll");
        const cb = bk.filter(inAll), ct = tk.filter(inAll), cm = mk.filter(inAll);
        const primary = !same2(cm, cb) && same2(ct, cb) ? mk : tk;
        const res = [];
        const resSet = /* @__PURE__ */ new Set();
        for (const x of primary) if (finalSet.has(x) && !resSet.has(x)) {
          res.push(x);
          resSet.add(x);
        }
        const place = /* @__PURE__ */ __name((src) => {
          const srcSet = new Set(src);
          src.forEach((x, i) => {
            if (!finalSet.has(x) || resSet.has(x)) return;
            let k = i + 1;
            while (k < src.length && !resSet.has(src[k])) k++;
            let pos;
            if (k >= src.length) pos = res.length;
            else {
              let j = i - 1;
              while (j >= 0 && !resSet.has(src[j])) j--;
              if (j < 0) pos = res.indexOf(src[k]);
              else {
                pos = res.indexOf(src[j]) + 1;
                while (pos < res.length && !bs.has(res[pos]) && !srcSet.has(res[pos])) pos++;
              }
            }
            res.splice(pos, 0, x);
            resSet.add(x);
          });
        }, "place");
        place(primary === mk ? tk : mk);
        place(bk);
        for (const x of finalSet) if (!resSet.has(x)) {
          res.push(x);
          resSet.add(x);
        }
        return res;
      }
      __name(mergeOrderKeys, "mergeOrderKeys");
      function mergeOrder(B, T, M2) {
        const bs = new Set(B), ts = new Set(T), ms = new Set(M2);
        const fin = /* @__PURE__ */ new Set();
        for (const x of [...T, ...M2]) {
          if (bs.has(x) && (!ts.has(x) || !ms.has(x))) continue;
          fin.add(x);
        }
        return { value: mergeOrderKeys(B, T, M2, fin), conflict: false };
      }
      __name(mergeOrder, "mergeOrder");
      function indexBy(arr, keyOf) {
        const map = /* @__PURE__ */ new Map();
        const seen = /* @__PURE__ */ new Map();
        (arr || []).forEach((v, i) => {
          let k = keyOf(v, i);
          const n = seen.get(k) || 0;
          seen.set(k, n + 1);
          if (n) k += "#" + n;
          map.set(k, { v, s: stable(v) });
        });
        return map;
      }
      __name(indexBy, "indexBy");
      function mergeKeyed(B, T, M2, keyOf, itemMerge) {
        const ib = indexBy(B, keyOf), it = indexBy(T, keyOf), im = indexBy(M2, keyOf);
        const out = /* @__PURE__ */ new Map();
        let conflict = false;
        for (const k of /* @__PURE__ */ new Set([...ib.keys(), ...it.keys(), ...im.keys()])) {
          const b = ib.get(k), t = it.get(k), m = im.get(k);
          const bs = b && b.s, ts = t && t.s, ms = m && m.s;
          let r;
          if (ts === bs) r = m;
          else if (ms === bs || ms === ts) r = t;
          else if (itemMerge && b && t && m) {
            const x = itemMerge(b.v, t.v, m.v);
            if (x.conflict) conflict = true;
            r = { v: x.value };
          } else {
            r = t;
            conflict = true;
          }
          if (r) out.set(k, r.v);
        }
        const order = mergeOrderKeys([...ib.keys()], [...it.keys()], [...im.keys()], new Set(out.keys()));
        return { value: order.map((k) => out.get(k)), conflict };
      }
      __name(mergeKeyed, "mergeKeyed");
      const threadKey = /* @__PURE__ */ __name((th, i) => {
        const f = Array.isArray(th) ? th[0] : null;
        return f && typeof f === "object" && f.id != null ? "t:" + f.id : "i:" + i;
      }, "threadKey");
      const idKey = /* @__PURE__ */ __name((x, i) => x && x.id != null ? "id:" + x.id : "i:" + i, "idKey");
      const isObj = /* @__PURE__ */ __name((v) => v !== null && typeof v === "object" && !Array.isArray(v), "isObj");
      function mergeFields(B, T, M2, sub) {
        if (!isObj(B) || !isObj(T) || !isObj(M2)) return { value: T, conflict: true };
        const out = {};
        let conflict = false;
        for (const k of /* @__PURE__ */ new Set([...Object.keys(B), ...Object.keys(T), ...Object.keys(M2)])) {
          const bs = stable(B[k]), ts = stable(T[k]), ms = stable(M2[k]);
          let v;
          if (ts === bs) v = M2[k];
          else if (ms === bs || ms === ts) v = T[k];
          else if (sub && sub[k] && B[k] !== void 0 && T[k] !== void 0 && M2[k] !== void 0) {
            const r = sub[k](B[k], T[k], M2[k]);
            v = r.value;
            if (r.conflict) conflict = true;
          } else {
            v = T[k];
            conflict = true;
          }
          if (v !== void 0) out[k] = v;
        }
        return { value: out, conflict };
      }
      __name(mergeFields, "mergeFields");
      const listMerge = /* @__PURE__ */ __name((b, t, m) => mergeKeyed(Array.isArray(b) ? b : [], Array.isArray(t) ? t : [], Array.isArray(m) ? m : [], idKey), "listMerge");
      function mergeObject(B, T, M2) {
        const r = mergeFields(B, T, M2, {
          entity: /* @__PURE__ */ __name((b, t, m) => mergeFields(b, t, m), "entity"),
          sprite: /* @__PURE__ */ __name((b, t, m) => mergeFields(b, t, m, { pictures: listMerge, sounds: listMerge }), "sprite")
        });
        const o = r.value;
        if (o && o.sprite && Array.isArray(o.sprite.pictures)) {
          if (o.objectType !== "textBox" && !o.sprite.pictures.length && T.sprite && Array.isArray(T.sprite.pictures) && T.sprite.pictures.length) {
            o.sprite = { ...o.sprite, pictures: T.sprite.pictures };
            r.conflict = true;
          }
          const pics = o.sprite.pictures;
          if (o.selectedPictureId != null && pics.length && !pics.some((p) => p && p.id === o.selectedPictureId)) o.selectedPictureId = pics[0].id;
        }
        return r;
      }
      __name(mergeObject, "mergeObject");
      function blockIdCounts(threads) {
        const counts = /* @__PURE__ */ new Map();
        const walk = /* @__PURE__ */ __name((v) => {
          if (Array.isArray(v)) {
            for (const x of v) walk(x);
            return;
          }
          if (!v || typeof v !== "object") return;
          if (v.id != null && v.type != null) counts.set(v.id, (counts.get(v.id) || 0) + 1);
          for (const k of Object.keys(v)) {
            const x = v[k];
            if (x && typeof x === "object") walk(x);
          }
        }, "walk");
        walk(threads);
        return counts;
      }
      __name(blockIdCounts, "blockIdCounts");
      function makesDuplicateBlocks(result, T, M2) {
        const cr = blockIdCounts(result), ct = blockIdCounts(T), cm = blockIdCounts(M2);
        for (const [id, n] of cr) if (n > 1 && n > Math.max(ct.get(id) || 0, cm.get(id) || 0)) return true;
        return false;
      }
      __name(makesDuplicateBlocks, "makesDuplicateBlocks");
      function mergeUnit(key, b, t, m) {
        b = b == null ? null : b;
        t = t == null ? null : t;
        m = m == null ? null : m;
        if (t === b) return { value: m, conflict: false };
        if (m === b || m === t) return { value: t, conflict: false };
        if (b !== null && t !== null && m !== null) {
          try {
            const B = JSON.parse(b), T = JSON.parse(t), M2 = JSON.parse(m);
            let r = null;
            if (key.startsWith("code:")) {
              r = mergeKeyed(B, T, M2, threadKey);
              if (makesDuplicateBlocks(r.value, T, M2)) return { value: t, conflict: true };
            } else if (key.startsWith("obj:")) r = mergeObject(B, T, M2);
            else if (key === "meta") r = mergeFields(B, T, M2);
            else if (key.endsWith("Order")) r = mergeOrder(B, T, M2);
            if (r) return { value: stable(r.value), conflict: r.conflict };
          } catch (e) {
          }
        }
        return { value: t, conflict: true };
      }
      __name(mergeUnit, "mergeUnit");
      function normalize(state, added = []) {
        const changed = /* @__PURE__ */ new Map();
        const get = /* @__PURE__ */ __name((k) => {
          const v = state.get(k);
          return v == null ? null : v;
        }, "get");
        const set = /* @__PURE__ */ __name((k, v) => {
          if (get(k) !== v) {
            state.set(k, v);
            changed.set(k, v);
          }
        }, "set");
        const idsOf = /* @__PURE__ */ __name((pre) => {
          const out = [];
          for (const [k, v] of state) if (v != null && k.startsWith(pre + ":")) out.push(k.slice(pre.length + 1));
          return out.sort();
        }, "idsOf");
        const fixOrder = /* @__PURE__ */ __name((orderKey, pre) => {
          const exist = new Set(idsOf(pre));
          let list = [];
          try {
            list = JSON.parse(get(orderKey) || "[]");
          } catch {
            list = [];
          }
          const seen = /* @__PURE__ */ new Set();
          const res = [];
          for (const id of Array.isArray(list) ? list : []) if (exist.has(id) && !seen.has(id)) {
            res.push(id);
            seen.add(id);
          }
          for (const id of exist) if (!seen.has(id)) res.push(id);
          set(orderKey, stable(res));
          return res;
        }, "fixOrder");
        const scenes = fixOrder("sceneOrder", "scene");
        const sceneSet = new Set(scenes);
        const objIds = new Set(idsOf("obj"));
        for (const id of objIds) {
          const s = get("obj:" + id);
          let o;
          try {
            o = JSON.parse(s);
          } catch {
            continue;
          }
          if (scenes.length && !sceneSet.has(o.scene)) set("obj:" + id, stable({ ...o, scene: scenes[0] }));
          if (get("code:" + id) === null) set("code:" + id, "[]");
        }
        for (const id of idsOf("code")) if (!objIds.has(id)) set("code:" + id, null);
        for (const k of added) {
          if (!k.startsWith("var:")) continue;
          let v;
          try {
            v = JSON.parse(get(k));
          } catch {
            continue;
          }
          if (v && v.object && v.variableType !== "list" && !objIds.has(String(v.object))) set(k, null);
        }
        for (const [, pre, orderKey] of LISTS) if (pre !== "scene") fixOrder(orderKey, pre);
        return changed;
      }
      __name(normalize, "normalize");
      return {
        LISTS,
        stable,
        projectToUnits,
        unitsToProject,
        mergeUnit,
        mergeKeyed,
        mergeOrder,
        mergeFields,
        mergeObject,
        normalize,
        canonThreads,
        decanonThreads,
        threadKey,
        objectUnits,
        globalUnits,
        funcUnit,
        decanonFunc,
        codeUnit,
        canonPicture,
        reattachCode,
        reattachFunc
      };
    });
  }
});

// ../extension/src/repo.js
var require_repo = __commonJS({
  "../extension/src/repo.js"(exports, module) {
    (function(root, factory) {
      const isNode = typeof window === "undefined" && typeof module === "object" && module.exports;
      const api = factory(isNode ? require_merge() : root.ErcMerge, isNode ? require_util() : root.EtUtil);
      if (isNode) module.exports = api;
      else root.EtRepo = api;
    })(typeof self !== "undefined" ? self : exports, function(M2, U6) {
      "use strict";
      class MemStore {
        static {
          __name(this, "MemStore");
        }
        constructor() {
          this.b = /* @__PURE__ */ new Map();
          this.c = /* @__PURE__ */ new Map();
          this.kv = /* @__PURE__ */ new Map();
        }
        async open() {
          return { blobs: [...this.b.keys()], commits: [...this.c.values()].map((s) => JSON.parse(s)), kv: new Map([...this.kv].map(([k, v]) => [k, JSON.parse(v)])) };
        }
        async getBlobs(hs) {
          const o = /* @__PURE__ */ new Map();
          for (const h of hs) if (this.b.has(h)) o.set(h, this.b.get(h));
          return o;
        }
        async save({ b, c, kv }) {
          if (this.full) throw new Error("\uC790\uB9AC \uC5C6\uC74C(\uC2DC\uD5D8)");
          for (const [h, v] of b) this.b.set(h, v);
          for (const [id, x] of c) if (x == null) this.c.delete(id);
          else this.c.set(id, JSON.stringify(x));
          for (const [k, v] of kv) if (v == null) this.kv.delete(k);
          else this.kv.set(k, JSON.stringify(v));
        }
        async delBlobs(hs) {
          for (const h of hs) this.b.delete(h);
        }
        close() {
        }
      }
      const ZIP2 = 1024;
      const batch = /* @__PURE__ */ __name(() => ({ b: /* @__PURE__ */ new Map(), c: /* @__PURE__ */ new Map(), kv: /* @__PURE__ */ new Map() }), "batch"), size = /* @__PURE__ */ __name((q) => q.b.size + q.c.size + q.kv.size, "size");
      const join = /* @__PURE__ */ __name((a, b) => ({ b: new Map([...a.b, ...b.b]), c: new Map([...a.c, ...b.c]), kv: new Map([...a.kv, ...b.kv]) }), "join");
      class IdbStore {
        static {
          __name(this, "IdbStore");
        }
        constructor(name) {
          this.name = name;
        }
        req(r) {
          return new Promise((ok, no) => {
            r.onsuccess = () => ok(r.result);
            r.onerror = () => no(r.error);
          });
        }
        done(tx) {
          return new Promise((ok, no) => {
            tx.oncomplete = () => ok();
            tx.onerror = tx.onabort = () => no(tx.error || new Error("\uC800\uC7A5 \uC2E4\uD328"));
          });
        }
        async open() {
          const r = indexedDB.open(this.name, 1);
          r.onupgradeneeded = () => {
            for (const s of ["b", "c", "kv"]) r.result.createObjectStore(s);
          };
          this.db = await this.req(r);
          this.db.onversionchange = () => this.close();
          const tx = this.db.transaction(["b", "c", "kv"]);
          const [blobs, commits, ks, vs] = await Promise.all([this.req(tx.objectStore("b").getAllKeys()), this.req(tx.objectStore("c").getAll()), this.req(tx.objectStore("kv").getAllKeys()), this.req(tx.objectStore("kv").getAll())]);
          return { blobs, commits, kv: new Map(ks.map((k, i) => [k, vs[i]])) };
        }
        async getBlobs(hs) {
          const out = /* @__PURE__ */ new Map();
          if (!hs.length) return out;
          const st = this.db.transaction("b").objectStore("b");
          const raw = await Promise.all(hs.map((h) => this.req(st.get(h))));
          await Promise.all(raw.map(async (v, i) => {
            if (v !== void 0) out.set(hs[i], typeof v === "string" ? v : await U6.gunzip(v));
          }));
          return out;
        }
        // 조각·커밋·작업본·기록을 한 거래로 쓴다: 모두 저장되거나 하나도 안 된다. 그래서 없는 조각을 가리키는 작업본이 남지 않는다
        // raw: 창이 닫히는 중이라 압축을 기다릴 수 없을 때. 부르는 즉시 거래를 시작한다
        save(q, raw = false) {
          const put = /* @__PURE__ */ __name((rows) => {
            const tx = this.db.transaction(["b", "c", "kv"], "readwrite"), b = tx.objectStore("b"), c = tx.objectStore("c"), kv = tx.objectStore("kv");
            for (const [h, v] of rows) b.put(v, h);
            for (const [id, x] of q.c) if (x == null) c.delete(id);
            else c.put(x, id);
            for (const [k, v] of q.kv) if (v == null) kv.delete(k);
            else kv.put(v, k);
            if (raw && tx.commit) tx.commit();
            return this.done(tx);
          }, "put");
          if (raw) return put(q.b);
          return Promise.all([...q.b].map(async ([h, v]) => [h, v.length > ZIP2 ? await U6.gzip(v) : v])).then(put);
        }
        put(k, v) {
          return this.save({ b: /* @__PURE__ */ new Map(), c: /* @__PURE__ */ new Map(), kv: /* @__PURE__ */ new Map([[k, v]]) }, true);
        }
        async kvAll() {
          const st = this.db.transaction("kv").objectStore("kv"), [ks, vs] = await Promise.all([this.req(st.getAllKeys()), this.req(st.getAll())]);
          return new Map(ks.map((k, i) => [k, vs[i]]));
        }
        close() {
          try {
            this.db.close();
          } catch {
          }
        }
        async delBlobs(hs) {
          const tx = this.db.transaction("b", "readwrite"), st = tx.objectStore("b");
          for (const h of hs) st.delete(h);
          return this.done(tx);
        }
      }
      const commitId = /* @__PURE__ */ __name((c) => {
        const { id, ...b } = c;
        return U6.sha("commit|" + M2.stable(b));
      }, "commitId");
      const HASH = /^[0-9a-f]{24}$/;
      const goodCh = /* @__PURE__ */ __name((ch) => !!ch && typeof ch === "object" && !Array.isArray(ch) && Object.entries(ch).every(([k, e]) => goodKey(k) && (e === null || Array.isArray(e) && e.length === 2 && HASH.test(e[0]) && (e[1] === 0 || HASH.test(e[1])))), "goodCh");
      const goodCommit = /* @__PURE__ */ __name((c) => HASH.test(c.id) && Array.isArray(c.p) && c.p.length <= 2 && c.p.every((x) => HASH.test(x)) && Number.isSafeInteger(c.t) && ["br", "a", "n", "m"].every((f) => typeof c[f] === "string" && c[f].length <= 400) && (c.cf === void 0 || Array.isArray(c.cf) && c.cf.every((x) => typeof x === "string")) && goodCh(c.ch), "goodCommit");
      const goodWip = /* @__PURE__ */ __name((w) => !!w && (w.head === null || HASH.test(w.head)) && Number.isSafeInteger(w.t) && goodCh(w.ch), "goodWip");
      const goodKey = /* @__PURE__ */ __name((k) => typeof k === "string" && k.length <= 300 && (/^(meta|(obj|var|func|msg|scene|table)Order)$/.test(k) || /^(obj|code|var|func|msg|scene|table):./.test(k)), "goodKey");
      const isObj = /* @__PURE__ */ __name((x) => !!x && typeof x === "object" && !Array.isArray(x), "isObj");
      const UNIT = 5e6;
      const DEEP = 500, NODES = 8e5, NEST = 120;
      function light(t, nodes = NODES) {
        let d = 0, n = 0;
        for (let i = 0; i < t.length; i++) {
          const c = t.charCodeAt(i);
          if (c === 34) {
            for (i++; i < t.length; i++) {
              const x = t.charCodeAt(i);
              if (x === 92) i++;
              else if (x === 34) break;
            }
          } else if (c === 91 || c === 123) {
            if (++d > DEEP || ++n > nodes) return false;
          } else if (c === 93 || c === 125) d--;
          else if (c === 44 && ++n > nodes) return false;
        }
        return true;
      }
      __name(light, "light");
      const nested = /* @__PURE__ */ __name((x, d = 0) => d > NEST || (Array.isArray(x) ? x.some((y) => nested(y, d)) : isObj(x) && (nested(x.params, d + 1) || nested(x.statements, d + 1))), "nested");
      const URLISH = /url|src|href|path/i, FILE = /^(filename|ext|imageType)$|^externalModules/, OURS = /^https:\/\/(?:[a-z0-9-]+\.)*(?:playentry|play-entry)\.org(?=\/)/;
      const safePath = /* @__PURE__ */ __name((s) => !/[\x00-\x1f\x7f"<>\\?#:]|\/\/|%(?:2f|3a|5c)/i.test(s), "safePath");
      const safeUrl = /* @__PURE__ */ __name((s) => /^data:(?:image|audio|video|application)\/[^"\\\x00-\x20<>]*$/.test(s) || /^blob:https:\/\/playentry\.org\/[0-9a-f-]+$/.test(s) || safePath(s.replace(OURS, "")), "safeUrl");
      const inner = /* @__PURE__ */ __name((name, k) => URLISH.test(name) || FILE.test(name) ? name : k, "inner");
      const homely = /* @__PURE__ */ __name((v, name = "") => typeof v === "string" ? URLISH.test(name) ? safeUrl(v) : !FILE.test(name) || safePath(v) : Array.isArray(v) ? v.every((x) => homely(x, name)) : !isObj(v) || Object.entries(v).every(([k, x]) => homely(x, inner(name, k))), "homely");
      const ADDRESSED = /^((obj|table):|meta$)/;
      function check(k, v) {
        if (v === null) return null;
        if (typeof v !== "string") return "bad";
        if (!light(v)) return "deep";
        let j;
        const func = k.startsWith("func:");
        try {
          j = JSON.parse(v);
          if (func && isObj(j) && typeof j.content === "string") {
            if (!light(j.content)) return "deep";
            j.content = JSON.parse(j.content);
          }
        } catch {
          return "bad";
        }
        if (func && isObj(j) && nested(j.content) || k.startsWith("code:") && nested(j)) return "deep";
        if (ADDRESSED.test(k) && !homely(j)) return "url";
        return shapely(k, j) ? null : "shape";
      }
      __name(check, "check");
      function cleanUnit(k, v) {
        if (!ADDRESSED.test(k) || check(k, v) !== "url") return v;
        const fix = /* @__PURE__ */ __name((x, name) => typeof x === "string" ? homely(x, name) ? x : /^(fileurl|thumbUrl)$/.test(name) ? "/uploads/none" : "" : Array.isArray(x) ? x.map((y) => fix(y, name)) : isObj(x) ? Object.fromEntries(Object.entries(x).map(([n, y]) => [n, fix(y, inner(name, n))])) : x, "fix");
        return M2.stable(fix(JSON.parse(v), ""));
      }
      __name(cleanUnit, "cleanUnit");
      const goodBlock = /* @__PURE__ */ __name((b) => b === null || typeof b !== "object" || (Array.isArray(b) ? b.every(goodBlock) : (b.type === void 0 || typeof b.type === "string") && (b.params == null || Array.isArray(b.params) && b.params.every(goodBlock)) && (b.statements == null || Array.isArray(b.statements) && b.statements.every((s) => s === null || Array.isArray(s) && s.every(goodBlock)))), "goodBlock");
      const goodThreads = /* @__PURE__ */ __name((t) => Array.isArray(t) && t.every((th) => Array.isArray(th) && th.every((b) => isObj(b) && typeof b.type === "string" && goodBlock(b))), "goodThreads");
      const opt = /* @__PURE__ */ __name((v, t) => v == null || typeof v === t, "opt");
      const goodFile = /* @__PURE__ */ __name((x) => isObj(x) && opt(x.fileurl, "string") && (!!x.fileurl || typeof x.filename === "string"), "goodFile");
      function goodObj(j) {
        const e = j.entity, p = j.sprite, text2 = j.objectType === "textBox";
        if (!isObj(e) || typeof e.rotation !== "number" || !(e.direction === void 0 || typeof e.direction === "number") || text2 && !((e.font === void 0 || typeof e.font === "string") && !(typeof e.bgColor === "number" || isObj(e.bgColor)))) return false;
        if (!(text2 || j.objectType == null || j.objectType === "sprite") || !isObj(p)) return false;
        if (!(p.sounds == null || Array.isArray(p.sounds) && p.sounds.every(goodFile))) return false;
        if (!(Array.isArray(p.pictures) ? p.pictures.every((x) => goodFile(x) && isObj(x.dimension)) : text2 && p.pictures == null)) return false;
        return text2 || p.pictures.length > 0 && (j.selectedPictureId == null || p.pictures.some((x) => x.id === j.selectedPictureId));
      }
      __name(goodObj, "goodObj");
      const goodFunc = /* @__PURE__ */ __name((c) => c == null || goodThreads(c) && (!c.length || c.some((th) => th.length && /^function_create/.test(th[0].type) && (th[0].params === void 0 || Array.isArray(th[0].params) && (th[0].params[0] == null || typeof th[0].params[0] !== "object" || typeof th[0].params[0].type === "string")) && th[0].statements !== null)), "goodFunc");
      function shapely(k, j) {
        if (k === "meta") return isObj(j) && opt(j.speed, "number");
        if (!k.includes(":")) return Array.isArray(j) && j.every((x) => typeof x === "string");
        const name = k.slice(k.indexOf(":") + 1);
        if (k.startsWith("code:")) return goodThreads(j);
        if (!isObj(j)) return false;
        const id = j.id ?? j._id;
        if (id == null ? name[0] !== "#" : String(id) !== name) return false;
        if (k.startsWith("func:")) return goodFunc(j.content);
        if (k.startsWith("obj:")) return goodObj(j);
        if (k.startsWith("var:")) return typeof j.name === "string" && opt(j.visible, "boolean");
        if (k.startsWith("scene:")) return typeof j.name === "string";
        if (k.startsWith("table:")) return (j.fields === void 0 || Array.isArray(j.fields)) && (!Array.isArray(j.data) || !j.data.includes(null));
        return true;
      }
      __name(shapely, "shapely");
      const goodUnit = /* @__PURE__ */ __name((k, v) => check(k, v) === null, "goodUnit");
      class Live {
        static {
          __name(this, "Live");
        }
        constructor(br) {
          this.br = br;
          this.units = /* @__PURE__ */ new Map();
          this.bl = /* @__PURE__ */ new Map();
          this.head = null;
          this.t = 0;
          this.seq = 0;
          this.size = 0;
          this.touched = /* @__PURE__ */ new Set();
          this.hs = /* @__PURE__ */ new Map();
          this.blh = /* @__PURE__ */ new Map();
        }
        set(k, v) {
          this.size += (v == null ? 0 : v.length) - (this.units.get(k)?.length || 0);
          if (v == null) {
            this.units.delete(k);
            this.bl.delete(k);
            this.blh.delete(k);
          } else this.units.set(k, v);
          this.hs.delete(k);
          this.touched.add(k);
        }
        // 변경 하나(서버의 upd, 서버 일지의 한 줄)를 넣는다: v 조각의 패치, bl blame에서 달라진 것
        take(v, bl) {
          for (const [k, d] of Object.entries(v)) {
            if (!goodKey(k)) continue;
            const was = this.units.get(k) ?? null, now = U6.patch(was, d);
            if (was !== now) this.set(k, now);
          }
          this.takeBlame(bl);
        }
        takeBlame(bl) {
          for (const [k, d] of Object.entries(bl || {})) {
            if (!goodKey(k)) continue;
            const b = { ...this.bl.get(k), ...d.s };
            for (const id of d.i) b[id] = d.w;
            for (const id of d.d) delete b[id];
            this.setBlame(k, b);
          }
        }
        setBlame(k, b) {
          if (b && Object.keys(b).length) this.bl.set(k, b);
          else this.bl.delete(k);
          this.blh.delete(k);
          this.touched.add(k);
        }
      }
      class Repo {
        static {
          __name(this, "Repo");
        }
        constructor(store, { log: log2 = /* @__PURE__ */ __name(() => {
        }, "log"), limit = 48e6, saveMs = 1e3, manual = false } = {}) {
          this.manual = manual;
          this.store = store;
          this.log = log2;
          this.limit = limit;
          this.saveMs = saveMs;
          this.extra = /* @__PURE__ */ new Map();
          this.commits = /* @__PURE__ */ new Map();
          this.recs = /* @__PURE__ */ new Map();
          this.wips = /* @__PURE__ */ new Map();
          this.lives = /* @__PURE__ */ new Map();
          this.has = /* @__PURE__ */ new Set();
          this.mem = /* @__PURE__ */ new Map();
          this.memSize = 0;
          this.trees = /* @__PURE__ */ new Map();
          this.asideList = [];
          this.heads = /* @__PURE__ */ new Map();
          this.q = batch();
          this.going = null;
          this.saving = null;
          this.saveT = /* @__PURE__ */ new Map();
          this.entries = 0;
          this.recSize = 0;
        }
        async open() {
          const s = await this.store.open();
          for (const h of s.blobs) this.has.add(h);
          for (const c of s.commits) this.commits.set(c.id, this.manual ? this.lazy(c) : c);
          for (const [k, v] of s.kv) {
            if (k.startsWith("r:")) {
              this.recs.set(k.slice(2), v);
              this.recSize += this.weigh(v);
            } else if (k.startsWith("w:")) this.wips.set(k.slice(2), v);
            else if (k === "aside") this.asideList = v;
            else this.extra.set(k, v);
          }
          this.journal = s.journal || [];
          return this;
        }
        // ── 저장 ── 쓸 것을 모아 두었다가 한 거래로 쓴다. 실패하면(자리 부족 등) 버리지 않고 되돌려 놓고 조금 뒤 다시 해 본다
        later(ms = 0) {
          if (!this.manual && !this.wt && !this.closed) this.wt = setTimeout(() => {
            this.wt = null;
            this.drain();
          }, ms);
        }
        drain() {
          if (this.saving) return this.saving;
          if (!size(this.q) || this.closed) return Promise.resolve();
          const q = this.going = this.q;
          this.q = batch();
          this.saving = Promise.resolve().then(() => this.store.save(q)).then(() => true, (e) => {
            this.q = join(q, this.q);
            this.log("\uC800\uC7A5 \uC2E4\uD328", e);
            if (this.onStoreError) this.onStoreError(e);
            return false;
          }).then((ok) => {
            this.going = null;
            this.saving = null;
            if (ok) return this.drain();
            this.later(1e4);
          });
          return this.saving;
        }
        pending() {
          return size(this.q);
        }
        take() {
          const q = this.going = this.q;
          this.q = batch();
          return q;
        }
        // 창이 닫히는 중: 아직 안 끝난 것까지 모아 바로 쓴다
        saveNow() {
          this.settle();
          const q = this.going ? join(this.going, this.q) : this.q;
          if (!size(q) || this.closed) return;
          try {
            this.store.save(q, true).catch((e) => this.log("\uB2EB\uC73C\uBA70 \uC800\uC7A5", e));
          } catch (e) {
            this.log("\uB2EB\uC73C\uBA70 \uC800\uC7A5", e);
          }
        }
        close() {
          return this.flush().finally(() => {
            this.closed = true;
            clearTimeout(this.wt);
            this.store.close();
          });
        }
        // ── 조각 ──
        remember(h, v) {
          if (this.mem.has(h)) {
            this.mem.delete(h);
            this.mem.set(h, v);
            return;
          }
          this.mem.set(h, v);
          this.memSize += v.length;
          if (this.memSize > this.limit) for (const [k, x] of this.mem) {
            if (this.memSize <= this.limit) break;
            if (k === h) continue;
            this.mem.delete(k);
            this.memSize -= x.length;
          }
        }
        putBlob(v) {
          const h = U6.sha(v);
          this.addBlob(h, v);
          return h;
        }
        addBlob(h, v) {
          this.remember(h, v);
          if (this.has.has(h)) return;
          this.has.add(h);
          this.q.b.set(h, v);
          this.later();
        }
        unwritten() {
          let n = 0;
          for (const v of this.q.b.values()) n += v.length;
          return n;
        }
        unsaved(h) {
          return this.q.b.get(h) ?? (this.going ? this.going.b.get(h) : void 0);
        }
        async localBlobs(hs) {
          const out = /* @__PURE__ */ new Map(), miss = [];
          for (const h of new Set(hs)) {
            const v = this.mem.get(h) ?? this.unsaved(h);
            if (v !== void 0) out.set(h, v);
            else if (this.manual || this.has.has(h)) miss.push(h);
          }
          for (const [h, v] of await this.store.getBlobs(miss)) {
            out.set(h, v);
            this.has.add(h);
            this.remember(h, v);
          }
          return out;
        }
        // 내게 없는 것은 fetcher(서버)에게 받아 온다
        async getBlobs(hs) {
          const all = [...new Set(hs)], out = await this.localBlobs(all);
          let far = all.filter((h) => !out.has(h));
          while (far.length && this.fetcher) {
            const n = out.size;
            for (const [h, v] of Object.entries(await this.fetcher(far.slice(0, 400)) || {})) if (U6.sha(v) === h) {
              this.addBlob(h, v);
              out.set(h, v);
            }
            if (out.size === n) break;
            far = far.filter((h) => !out.has(h));
          }
          if (far.length) throw new Error(`\uC791\uD488 \uC870\uAC01 ${far.length}\uAC1C\uB97C \uBC1B\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC5F0\uACB0\uC744 \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.`);
          return out;
        }
        // ── 커밋 ──
        // own: 나만 갖는 커밋(my)은 내가 만들 때만 넣는다. 남이 보낸 것에 붙어 있으면 받지 않는다
        addCommits(list, own = false) {
          const fresh = (Array.isArray(list) ? list : []).filter((c) => c && c.id && !this.commits.has(c.id) && (own || !c.my) && goodCommit(c) && commitId(c) === c.id);
          for (const c of fresh) {
            if (!this.manual) {
              this.commits.set(c.id, c);
              this.q.c.set(c.id, c);
              continue;
            }
            const { ch, ...meta } = c, row = { ...meta, nc: Object.keys(ch).length };
            this.commits.set(c.id, this.lazy(row));
            this.q.c.set(c.id, row);
            this.q.kv.set("h:" + c.id, ch);
          }
          if (fresh.length) this.later();
          return fresh;
        }
        // 서버의 커밋: 바꾼 조각 목록(ch)은 기억에 두지 않고 볼 때마다 저장소에서 읽는다. 작품 전체를 바꾼 커밋이 쌓여도 기억이 넘치지 않는다
        lazy({ nc, ...c }) {
          this.entries += nc;
          return Object.defineProperty(c, "ch", { enumerable: true, get: /* @__PURE__ */ __name(() => this.chOf(c.id), "get") });
        }
        chOf(id) {
          const k = "h:" + id, v = this.q.kv.get(k) ?? (this.going && this.going.kv.get(k)) ?? this.store.get(k);
          if (!v) throw new Error("\uCEE4\uBC0B \uB0B4\uC6A9\uC774 \uC5C6\uC74C");
          return v;
        }
        // 그 커밋 때의 작품: Map 조각 → [내용 이름표, blame 이름표|0]
        tree(id) {
          if (!id) return /* @__PURE__ */ new Map();
          if (this.trees.has(id)) return this.trees.get(id);
          const chain = [];
          let at = id, base = null;
          while (at) {
            if (this.trees.has(at)) {
              base = this.trees.get(at);
              break;
            }
            const c = this.commits.get(at);
            if (!c) throw new Error("\uC55E \uCEE4\uBC0B \uAE30\uB85D\uC774 \uC5C6\uC5B4\uC694");
            chain.push(c);
            at = c.p[0] || null;
          }
          const t = new Map(base || []);
          for (const c of chain.reverse()) for (const [k, v] of Object.entries(c.ch)) {
            if (v) t.set(k, v);
            else t.delete(k);
          }
          this.trees.set(id, t);
          if (this.trees.size > (this.manual ? 6 : 12)) this.trees.delete(this.trees.keys().next().value);
          return t;
        }
        treeOf(head, ch) {
          const t = new Map(this.tree(head));
          for (const [k, v] of Object.entries(ch || {})) {
            if (v) t.set(k, v);
            else t.delete(k);
          }
          return t;
        }
        async unitsOf(tree, keys = null) {
          const ks = [...tree.keys()].filter((k) => !keys || keys.has(k));
          const blobs = await this.getBlobs(ks.map((k) => tree.get(k)[0]));
          return new Map(ks.map((k) => [k, blobs.get(tree.get(k)[0])]));
        }
        async blameOf(tree, keys = null) {
          const ks = [...tree.keys()].filter((k) => tree.get(k)[1] && (!keys || keys.has(k)));
          const blobs = await this.getBlobs(ks.map((k) => tree.get(k)[1]));
          return new Map(ks.map((k) => [k, JSON.parse(blobs.get(tree.get(k)[1]))]));
        }
        ancestors(id) {
          const s = /* @__PURE__ */ new Set(), q = [id];
          while (q.length) {
            const x = q.pop();
            if (!x || s.has(x)) continue;
            s.add(x);
            const c = this.commits.get(x);
            if (c) q.push(...c.p);
          }
          return s;
        }
        isAncestor(a, b) {
          return !a || this.ancestors(b).has(a);
        }
        lca(a, b) {
          const A = this.ancestors(a), both = [...this.ancestors(b)].filter((x) => A.has(x)), under = /* @__PURE__ */ new Set();
          for (const x of both) {
            const c = this.commits.get(x);
            if (c) for (const p of c.p) under.add(p);
          }
          const t = /* @__PURE__ */ __name((x) => this.commits.get(x)?.t || 0, "t");
          return both.filter((x) => !under.has(x)).sort((x, y) => t(y) - t(x) || (x < y ? -1 : 1))[0] || null;
        }
        history(head, n = 300) {
          const out = [], seen = /* @__PURE__ */ new Set(), q = [head], t = /* @__PURE__ */ __name((x) => this.commits.get(x)?.t || 0, "t");
          while (q.length && out.length < n) {
            q.sort((x2, y) => t(y) - t(x2));
            const x = q.shift();
            if (!x || seen.has(x)) continue;
            seen.add(x);
            const c = this.commits.get(x);
            if (c) {
              out.push(c);
              q.push(...c.p);
            }
          }
          return out;
        }
        // ── 작업본 ──
        branches() {
          return [...this.recs].filter(([k, r]) => k.startsWith("b/") && r.d && !r.d.del).map(([k, r]) => ({ name: k.slice(2), ...r.d })).sort((a, b) => (b.name === "main") - (a.name === "main") || (a.name < b.name ? -1 : 1));
        }
        headOf(br) {
          const L = this.lives.get(br);
          return L ? L.head : this.heads.has(br) ? this.heads.get(br)[0] : this.wips.get(br)?.head || null;
        }
        async live(br) {
          if (this.lives.has(br)) return this.lives.get(br);
          const w = this.wips.get(br);
          if (!w) return null;
          const t = this.treeOf(w.head, w.ch);
          const [units, bl] = await Promise.all([this.unitsOf(t), this.blameOf(t)]);
          if (this.lives.has(br)) return this.lives.get(br);
          return this.openWith(br, w, units, bl);
        }
        openWith(br, w, units, bl) {
          const L = new Live(br);
          Object.assign(L, { units, bl, head: w.head, t: w.t, seq: w.s || 0, touched: new Set(Object.keys(w.ch)) });
          for (const v of units.values()) L.size += v.length;
          for (const [k, [h, b]] of this.treeOf(w.head, w.ch)) {
            L.hs.set(k, h);
            if (b) L.blh.set(k, b);
          }
          this.wips.set(br, w);
          this.lives.set(br, L);
          return L;
        }
        touchAll(L) {
          L.touched = /* @__PURE__ */ new Set([...this.tree(L.head).keys(), ...L.units.keys()]);
        }
        entry(L, k) {
          if (!L.units.has(k)) return null;
          let h = L.hs.get(k);
          if (!h || !(this.manual || this.has.has(h))) {
            h = this.putBlob(L.units.get(k));
            L.hs.set(k, h);
          }
          let b = 0;
          if (L.bl.has(k)) {
            b = L.blh.get(k);
            if (!b || !(this.manual || this.has.has(b))) {
              b = this.putBlob(M2.stable(L.bl.get(k)));
              L.blh.set(k, b);
            }
          }
          return [h, b];
        }
        wip(br) {
          const L = this.lives.get(br);
          if (!L) return this.wips.get(br) || null;
          const base = this.tree(L.head), ch = {};
          for (const k of [...L.touched].sort()) {
            const e = this.entry(L, k), o = base.get(k) || null;
            if (M2.stable(e) === M2.stable(o)) L.touched.delete(k);
            else ch[k] = e;
          }
          return { head: L.head, t: L.t, ch, s: L.seq || 0 };
        }
        saveWip(br) {
          const w = this.wip(br);
          if (!w) return;
          this.wips.set(br, w);
          this.q.kv.set("w:" + br, w);
          this.later();
        }
        saveSoon(br) {
          if (this.manual || this.saveT.has(br)) return;
          this.saveT.set(br, setTimeout(() => {
            this.saveT.delete(br);
            try {
              this.saveWip(br);
            } catch (e) {
              this.log("\uC791\uC5C5\uBCF8 \uC800\uC7A5", e);
            }
          }, this.saveMs));
        }
        settle() {
          for (const [br, t] of this.saveT) {
            clearTimeout(t);
            try {
              this.saveWip(br);
            } catch (e) {
              this.log("\uC791\uC5C5\uBCF8 \uC800\uC7A5", e);
            }
          }
          this.saveT.clear();
        }
        async flush() {
          this.settle();
          for (let i = 0; i < 20 && (this.saving || size(this.q)); i++) {
            const n = this.q;
            await this.drain();
            if (this.q !== n && !this.going && this.wt) break;
          }
        }
        // 아직 팀에 못 보낸 편집: 지금 팀 작품(받은 데까지)에 얹은 커밋으로 남긴다. set: 조각 → 내 화면의 값
        keepUnits(br, set, why) {
          const L = this.lives.get(br);
          if (!L || !set.size) return null;
          let w = this.wip(br), base = w.head;
          if (Object.keys(w.ch).length) {
            const b = this.autoBody(br, w), c2 = { id: commitId(b), ...b };
            this.addCommits([c2]);
            base = c2.id;
          }
          const was = this.tree(base), ch = {};
          for (const [k, v] of [...set].sort(([a], [b]) => a < b ? -1 : 1)) {
            const o = was.get(k) || null, h = v === null ? null : this.putBlob(v);
            if ((o && o[0]) !== h) ch[k] = h && [h, o ? o[1] : 0];
          }
          if (!Object.keys(ch).length || this.asideList.some((x) => x.base === base && M2.stable(this.commits.get(x.id)?.ch) === M2.stable(ch))) return null;
          const body = { p: [base], br, a: "auto", n: "", t: Date.now(), m: "\uBCF4\uB0B4\uC9C0 \uBABB\uD55C \uB0B4 \uC791\uC5C5", auto: 1, my: 1, ch }, c = { id: commitId(body), ...body };
          this.addCommits([c], true);
          return this.addAside({ id: c.id, base, br, t: c.t, why });
        }
        addAside(a) {
          if (this.asideList.some((x) => x.id === a.id)) return null;
          this.setAside([a, ...this.asideList].slice(0, 20));
          return a.id;
        }
        // my가 붙은 커밋은 이 컴퓨터에만 있다. 목록에서 지우면 함께 지운다
        setAside(list) {
          for (const x of this.asideList) if (!list.some((y) => y.id === x.id) && this.commits.get(x.id)?.my) {
            this.commits.delete(x.id);
            this.trees.delete(x.id);
            this.q.c.set(x.id, null);
          }
          this.asideList = list;
          this.q.kv.set("aside", list);
          this.later();
        }
        aside() {
          return this.asideList;
        }
        setWip(br, w) {
          this.lives.delete(br);
          this.wips.set(br, w);
          this.q.kv.set("w:" + br, w);
          this.later();
        }
        dirty(br) {
          if (!this.lives.has(br) && this.heads.has(br)) return !!this.heads.get(br)[1];
          const w = this.wip(br);
          return !!w && Object.keys(w.ch).length > 0;
        }
        autoBody(br, w) {
          return { p: [w.head].filter(Boolean), br, a: "auto", n: "", t: w.t, m: "\uC790\uB3D9 \uC800\uC7A5", auto: 1, ch: w.ch };
        }
        // 작업본을 커밋으로. auto면 작업본 내용만으로 정해지는 커밋이라, 같은 작업본을 든 두 사람이 따로 만들어도 같은 커밋이 된다
        commit(br, { a, n, m, t, auto = false, p2 = null, cf = null }) {
          const L = this.lives.get(br), w = this.wip(br);
          const body = auto ? this.autoBody(br, w) : { p: [w.head, p2].filter(Boolean), br, a, n, t, m, ch: w.ch };
          if (cf && cf.length) body.cf = cf;
          const c = { id: commitId(body), ...body };
          this.addCommits([c]);
          if (!this.commits.has(c.id)) throw new Error("\uCEE4\uBC0B\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694. \uAE00\uC774 \uB108\uBB34 \uAE38 \uC218 \uC788\uC5B4\uC694.");
          L.head = c.id;
          L.touched.clear();
          this.saveWip(br);
          return c;
        }
        // ── 기록(팀원·브랜치·잠금·PR…) ── d가 null이면 지운 것
        weigh(r) {
          return this.manual && r ? JSON.stringify(r).length + 100 : 0;
        }
        setRec(r) {
          this.recSize += (r.d == null ? 0 : this.weigh(r)) - this.weigh(this.recs.get(r.k));
          if (r.d == null) {
            this.recs.delete(r.k);
            this.q.kv.set("r:" + r.k, null);
          } else {
            this.recs.set(r.k, r);
            this.q.kv.set("r:" + r.k, r);
          }
          this.later();
        }
        // 편집 도중에만 쓰이고 어느 커밋·작업본에도 안 남은 조각을 지운다(열었을 때 한 번)
        live_(pre = "") {
          const keep = /* @__PURE__ */ new Set(), add = /* @__PURE__ */ __name((h) => {
            if (h.startsWith(pre)) keep.add(h);
          }, "add"), scan = /* @__PURE__ */ __name((ch) => {
            for (const e of Object.values(ch)) if (e) {
              add(e[0]);
              if (e[1]) add(e[1]);
            }
          }, "scan");
          for (const c of this.commits.values()) scan(c.ch);
          for (const w of this.wips.values()) scan(w.ch);
          return keep;
        }
        drop(h) {
          this.has.delete(h);
          const v = this.mem.get(h);
          if (v !== void 0) {
            this.mem.delete(h);
            this.memSize -= v.length;
          }
        }
        async gc() {
          const keep = this.live_(), drop = [...this.has].filter((h) => !keep.has(h));
          if (drop.length < 200) return 0;
          for (const h of drop) this.drop(h);
          await this.store.delBlobs(drop);
          return drop.length;
        }
      }
      return { Repo, Live, MemStore, IdbStore, commitId, goodKey, goodUnit, check, cleanUnit, light, UNIT, goodCh, goodWip, HASH };
    });
  }
});

// ../extension/src/merge3.js
var require_merge3 = __commonJS({
  "../extension/src/merge3.js"(exports, module) {
    (function(root, factory) {
      const isNode = typeof window === "undefined" && typeof module === "object" && module.exports;
      const api = factory(isNode ? require_merge() : root.ErcMerge);
      if (isNode) module.exports = api;
      else root.EtMerge = api;
    })(typeof self !== "undefined" ? self : exports, function(M2) {
      "use strict";
      const nn2 = /* @__PURE__ */ __name((v) => v === void 0 ? null : v, "nn");
      const isBlock = /* @__PURE__ */ __name((v) => !!v && typeof v === "object" && !Array.isArray(v) && v.id != null && typeof v.type === "string", "isBlock");
      function split(threads) {
        const own = /* @__PURE__ */ new Map();
        let dup = false;
        const seq = /* @__PURE__ */ __name((list) => list.map(one), "seq");
        function one(b) {
          if (!isBlock(b)) return { raw: b };
          const { params, statements, ...rest } = b;
          const p = {}, slots = {};
          (Array.isArray(params) ? params : []).forEach((x, i) => {
            if (isBlock(x)) {
              p[i] = one(x);
              slots[i] = 1;
            }
          });
          const id = String(b.id);
          if (own.has(id)) dup = true;
          own.set(id, { ...rest, params: Array.isArray(params) ? params.map((x, i) => slots[i] ? { $: 1 } : x) : params, ns: Array.isArray(statements) ? statements.length : -1 });
          return { id, p, s: (Array.isArray(statements) ? statements : []).map((s) => Array.isArray(s) ? seq(s) : [{ raw: s }]) };
        }
        __name(one, "one");
        const shape = threads.map((t) => Array.isArray(t) ? seq(t) : [{ raw: t }]);
        return { shape, own, dup };
      }
      __name(split, "split");
      function join(shape, own) {
        const one = /* @__PURE__ */ __name((n) => {
          if (!("id" in n)) return n.raw;
          const { ns, params, ...rest } = own.get(n.id);
          const out = { ...rest };
          out.params = Array.isArray(params) ? params.map((x, i) => n.p[i] ? one(n.p[i]) : x && x.$ === 1 ? null : x) : params;
          if (Array.isArray(out.params)) {
            for (const i of Object.keys(n.p)) if (+i >= out.params.length) out.params[+i] = one(n.p[i]);
          }
          if (ns >= 0 || n.s.length) out.statements = n.s.map((s) => s.map(one));
          return out;
        }, "one");
        return shape.map((t) => t.map(one));
      }
      __name(join, "join");
      const ids = /* @__PURE__ */ __name((nodes, out = /* @__PURE__ */ new Set()) => {
        for (const n of nodes) if ("id" in n) {
          if (out.has(n.id)) out.dup = true;
          out.add(n.id);
          for (const i in n.p) ids([n.p[i]], out);
          for (const s of n.s) ids(s, out);
        }
        return out;
      }, "ids");
      const keyOf = /* @__PURE__ */ __name((n, i) => "id" in n ? "b:" + n.id : "i:" + i, "keyOf");
      function mergeOwn(b, t, m) {
        const bs = M2.stable(b), ts = M2.stable(t), ms = M2.stable(m);
        if (ts === bs) return { v: m, c: false };
        if (ms === bs || ms === ts) return { v: t, c: false };
        let c = false;
        const out = {};
        for (const k of /* @__PURE__ */ new Set([...Object.keys(t), ...Object.keys(m)])) {
          const x = M2.stable(b && b[k]), y = M2.stable(t[k]), z = M2.stable(m[k]);
          let v;
          if (y === x) v = m[k];
          else if (z === x || z === y) v = t[k];
          else if (k === "params" && b && [b[k], t[k], m[k]].every(Array.isArray) && b[k].length === t[k].length && b[k].length === m[k].length && b.type === t.type && b.type === m.type) {
            v = t[k].map((_, i) => {
              const p = M2.stable(b[k][i]), q = M2.stable(t[k][i]), r = M2.stable(m[k][i]);
              if (q === p) return m[k][i];
              if (r !== p && r !== q) c = true;
              return t[k][i];
            });
          } else {
            v = t[k];
            if (k !== "x" && k !== "y") c = true;
          }
          if (v !== void 0) out[k] = v;
        }
        if (c && b && (t.type !== b.type || m.type !== b.type)) return { v: t, c: true };
        return { v: out, c };
      }
      __name(mergeOwn, "mergeOwn");
      function pieces(v) {
        if (typeof v !== "string" || v[0] !== "[" || v[v.length - 1] !== "]") return null;
        const out = [], n = v.length - 1;
        let i = 1;
        while (i < n) {
          if (v[i] !== "[") return null;
          const from = i;
          let depth = 0;
          for (; i < n; i++) {
            const c = v.charCodeAt(i);
            if (c === 34) {
              for (i++; i < n; i++) {
                const q = v.charCodeAt(i);
                if (q === 92) i++;
                else if (q === 34) break;
              }
            } else if (c === 91 || c === 123) depth++;
            else if (c === 93 || c === 125) {
              if (!--depth) {
                i++;
                break;
              }
            }
          }
          if (depth) return null;
          out.push(v.slice(from, i));
          if (i < n && v[i++] !== ",") return null;
        }
        return out;
      }
      __name(pieces, "pieces");
      const names = /* @__PURE__ */ new Map();
      function nameOf(p) {
        let x = names.get(p);
        if (x === void 0) {
          if (names.size > 2e4) names.clear();
          const b = JSON.parse(p)[0];
          x = isBlock(b) ? String(b.id) : null;
          names.set(p, x);
        }
        return x;
      }
      __name(nameOf, "nameOf");
      function mergeCode(b, t, m, pick) {
        const P = [b, t, m].map(pieces);
        if (P.some((x) => !x)) return void 0;
        const S = P.map((x) => new Set(x)), N = P.map((x) => x.map(nameOf));
        if (N.some((x) => x.includes(null) || new Set(x).size !== x.length)) return void 0;
        const common = /* @__PURE__ */ __name((p) => S[0].has(p) && S[1].has(p) && S[2].has(p), "common"), cut = P.map((x) => x.filter((p) => !common(p)));
        const r = mergeThreads(...cut.map((x) => x.map((p) => JSON.parse(p))), pick);
        if (!r) return null;
        const all = /* @__PURE__ */ new Map(), keep = P[1].filter(common);
        for (const p of keep) all.set(nameOf(p), p);
        for (const th of r.value) {
          const k = isBlock(th[0]) ? String(th[0].id) : null;
          if (k === null || all.has(k)) return void 0;
          all.set(k, M2.stable(th));
        }
        const order = M2.mergeOrder(N[0], N[1], N[2]).value, seen = new Set(order);
        return { value: "[" + [...order.filter((k) => all.has(k)), ...[...all.keys()].filter((k) => !seen.has(k))].map((k) => all.get(k)).join(",") + "]", conflicts: r.conflicts };
      }
      __name(mergeCode, "mergeCode");
      function look(threads) {
        const type = /* @__PURE__ */ new Map(), near2 = /* @__PURE__ */ new Map();
        const one = /* @__PURE__ */ __name((b, up) => {
          if (!isBlock(b)) return up;
          const id = String(b.id);
          type.set(id, b.type);
          if (!near2.has(id)) near2.set(id, /* @__PURE__ */ new Set());
          if (up !== null) {
            near2.get(id).add(up);
            near2.get(up).add(id);
          }
          for (const p of Array.isArray(b.params) ? b.params : []) one(p, id);
          for (const s of Array.isArray(b.statements) ? b.statements : []) if (Array.isArray(s)) seq(s, id);
          return id;
        }, "one");
        const seq = /* @__PURE__ */ __name((l, up) => {
          for (const b of l) up = one(b, up);
        }, "seq");
        for (const t of threads) if (Array.isArray(t)) seq(t, null);
        return { type, near: near2 };
      }
      __name(look, "look");
      const tail = /* @__PURE__ */ __name((s) => {
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
        return (h >>> 0).toString(36).padStart(4, "0").slice(-4);
      }, "tail");
      function apart(T, MM, b, t, m) {
        const both = [...t.own.keys()].filter((id) => m.own.has(id) && !b.own.has(id));
        if (!both.length) return MM;
        const y = look(T), z = look(MM), re = /* @__PURE__ */ new Map();
        for (const id of both) {
          const p = y.near.get(id), q = z.near.get(id), alone = /* @__PURE__ */ __name((s, o) => [...s].some((x) => !b.own.has(x) && !o.own.has(x)), "alone");
          if (y.type.get(id) === z.type.get(id) && ([...p].some((x) => q.has(x)) || !alone(p, m) || !alone(q, t))) continue;
          let to = id, n = 0;
          do
            to = id + tail(id + "|" + n++ + "|" + M2.stable(m.own.get(id)) + "|" + [...q].sort());
          while ([b, t, m].some((s) => s.own.has(to)));
          re.set(id, to);
        }
        if (!re.size) return MM;
        const fix = /* @__PURE__ */ __name((x) => Array.isArray(x) ? x.map(fix) : isBlock(x) ? { ...x, id: re.get(String(x.id)) ?? x.id, ...Array.isArray(x.params) ? { params: x.params.map(fix) } : {}, ...Array.isArray(x.statements) ? { statements: x.statements.map(fix) } : {} } : x, "fix");
        return MM.map(fix);
      }
      __name(apart, "apart");
      function mergeThreads(B, T, MM, force = () => void 0) {
        const b = split(B), t = split(T);
        let m = split(MM);
        if (b.dup || t.dup || m.dup) return null;
        const other = apart(T, MM, b, t, m);
        if (other !== MM) m = split(other);
        const own = /* @__PURE__ */ new Map(), clash = /* @__PURE__ */ new Set();
        for (const id of /* @__PURE__ */ new Set([...t.own.keys(), ...m.own.keys()])) {
          const x = b.own.get(id), y = t.own.get(id), z = m.own.get(id);
          if (!y || !z) {
            own.set(id, y || z);
            continue;
          }
          const r = mergeOwn(x, y, z);
          own.set(id, r.v);
          if (r.c) clash.add(id);
        }
        const name = /* @__PURE__ */ __name((th) => th.length && "id" in th[0] ? th[0].id : null, "name");
        const forced = /* @__PURE__ */ new Map(), conflicts = /* @__PURE__ */ new Set();
        const same2 = /* @__PURE__ */ __name((p, q) => M2.stable(p) === M2.stable(q), "same");
        let bad;
        const slot = /* @__PURE__ */ __name((x, y, z) => {
          if (same2(y, x)) return z;
          if (same2(z, x) || same2(z, y)) return y;
          if (y && z && x && y.id === z.id && x.id === y.id) return node(x, y, z).value;
          bad = true;
          return y;
        }, "slot");
        const node = /* @__PURE__ */ __name((x, y, z) => {
          if (!("id" in y) || !("id" in z)) return { value: y, conflict: true };
          const out = { id: y.id, p: {}, s: [] };
          for (const i of /* @__PURE__ */ new Set([...Object.keys(y.p), ...Object.keys(z.p)])) {
            const v = slot(x.p[i], y.p[i], z.p[i]);
            if (v) out.p[i] = v;
          }
          for (let i = 0; i < Math.max(y.s.length, z.s.length); i++) out.s.push(seq(x.s[i] || [], y.s[i] || [], z.s[i] || []));
          return { value: out, conflict: false };
        }, "node");
        function seq(x, y, z) {
          if (same2(y, x)) return z;
          if (same2(z, x) || same2(z, y)) return y;
          const r = M2.mergeKeyed(x, y, z, keyOf, node);
          if (r.conflict) bad = true;
          return r.value;
        }
        __name(seq, "seq");
        const byName = /* @__PURE__ */ __name((s) => {
          const o = /* @__PURE__ */ new Map();
          s.shape.forEach((th, i) => o.set(name(th) ?? "i:" + i, th));
          return o;
        }, "byName");
        const bn = byName(b), tn = byName(t), mn = byName(m);
        const inB = /* @__PURE__ */ new Map();
        for (const [k, th] of bn) for (const id of ids(th)) inB.set(id, k);
        for (let round = 0; round < 60; round++) {
          const out = /* @__PURE__ */ new Map();
          for (const k of /* @__PURE__ */ new Set([...bn.keys(), ...tn.keys(), ...mn.keys()])) {
            const x = bn.get(k), y = tn.get(k), z = mn.get(k);
            let v;
            const f = forced.get(k);
            if (f) v = f === "m" ? z : y;
            else if (same2(y, x)) v = z;
            else if (same2(z, x) || same2(z, y)) v = y;
            else if (x && y && z) {
              bad = false;
              v = seq(x, y, z);
              if (bad) {
                conflicts.add(k);
                forced.set(k, force(k) || "t");
                v = forced.get(k) === "m" ? z : y;
              }
            } else {
              conflicts.add(k);
              forced.set(k, force(k) || "t");
              v = forced.get(k) === "m" ? z : y;
            }
            if (v && v.length) out.set(k, v);
          }
          const left = /* @__PURE__ */ new Set();
          for (const th of out.values()) for (const id of ids(th)) left.add(id);
          let again = false;
          for (const [id, k] of inB) {
            if (left.has(id) || forced.has(k)) continue;
            const x = M2.stable(b.own.get(id)), y = t.own.get(id), z = m.own.get(id);
            const edited = y && !z && M2.stable(y) !== x || z && !y && M2.stable(z) !== x;
            if (edited) {
              conflicts.add(k);
              forced.set(k, force(k) || "t");
              again = true;
            }
          }
          for (const id of clash) {
            const k = inB.get(id) ?? [...tn].find(([, th]) => ids(th).has(id))?.[0];
            if (k != null && !forced.has(k)) {
              conflicts.add(k);
              forced.set(k, force(k) || "t");
              again = true;
            }
          }
          if (again) continue;
          const order = M2.mergeOrder([...bn.keys()], [...tn.keys()], [...mn.keys()]).value;
          const keys = [...order.filter((k) => out.has(k)), ...[...out.keys()].filter((k) => !order.includes(k))];
          const seen = /* @__PURE__ */ new Set();
          for (const k of keys) {
            const s = ids(out.get(k));
            if (s.dup) return null;
            for (const id of s) {
              if (seen.has(id)) return null;
              seen.add(id);
            }
          }
          for (const [k, f] of forced) for (const src of [f === "m" ? m : t]) for (const id of ids((f === "m" ? mn : tn).get(k) || [])) own.set(id, src.own.get(id));
          return { value: join(keys.map((k) => out.get(k)), own), conflicts: [...conflicts] };
        }
        return null;
      }
      __name(mergeThreads, "mergeThreads");
      const HUGE = 12e6;
      function mergeUnit(key, b, t, m, pick = () => void 0) {
        b = nn2(b);
        t = nn2(t);
        m = nn2(m);
        if (t === b || t === m) return { value: t === b ? m : t, conflicts: [] };
        if (m === b) return { value: t, conflicts: [] };
        const isCode = key.startsWith("code:"), isFunc = key.startsWith("func:");
        const whole = /* @__PURE__ */ __name(() => ({ value: pick("*") === "m" ? m : t, conflicts: ["*"] }), "whole");
        if (b === null || t === null || m === null || b.length + t.length + m.length > HUGE) return whole();
        try {
          if (isCode && !pick("*")) {
            const r2 = mergeCode(b, t, m, pick);
            if (r2 === null) return whole();
            if (r2) return r2;
          }
          const B = JSON.parse(b), T = JSON.parse(t), X = JSON.parse(m);
          if (isCode || isFunc) {
            const c = /* @__PURE__ */ __name((v) => isFunc ? v.content : v, "c");
            if (![B, T, X].every((v) => Array.isArray(c(v)))) return whole();
            const r2 = pick("*") ? null : mergeThreads(c(B), c(T), c(X), pick);
            if (!r2) return whole();
            if (isCode) return { value: M2.stable(r2.value), conflicts: r2.conflicts };
            const strip = /* @__PURE__ */ __name((v) => ({ ...v, content: null }), "strip");
            const f = M2.mergeFields(strip(B), strip(T), strip(X));
            if (f.conflict) return whole();
            return { value: JSON.stringify({ ...f.value, content: r2.value }), conflicts: r2.conflicts };
          }
          if (key.endsWith("Order")) return { value: M2.stable(M2.mergeOrder(B, T, X).value), conflicts: [] };
          if (key.startsWith("obj:") && [T, X].some((v) => v.objectType !== B.objectType)) return whole();
          const go = /* @__PURE__ */ __name((y, z) => key.startsWith("obj:") ? M2.mergeObject(B, y, z) : M2.mergeFields(B, y, z), "go");
          let r = go(T, X);
          const conflicts = r.conflict ? ["*"] : [];
          if (r.conflict && pick("*") === "m") r = go(X, T);
          return { value: M2.stable(r.value), conflicts };
        } catch {
          return whole();
        }
      }
      __name(mergeUnit, "mergeUnit");
      function mergeAll(base, ours, theirs, picks = {}) {
        const out = /* @__PURE__ */ new Map(), conflicts = [];
        for (const k of /* @__PURE__ */ new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])) {
          const r = mergeUnit(k, base.get(k), ours.get(k), theirs.get(k), (id) => picks[k + "#" + id]);
          for (const id of r.conflicts) conflicts.push({ k, id, picked: picks[k + "#" + id] || null });
          if (r.value != null) out.set(k, r.value);
        }
        const added = [...out.keys()].filter((k) => !base.has(k));
        M2.normalize(out, added);
        for (const [k, v] of out) if (v == null) out.delete(k);
        return { units: out, conflicts };
      }
      __name(mergeAll, "mergeAll");
      const threadsOf = /* @__PURE__ */ __name((k, v) => {
        if (v == null) return [];
        try {
          const j = JSON.parse(v);
          const t = k.startsWith("func:") ? j.content : j;
          return Array.isArray(t) ? t : [];
        } catch {
          return [];
        }
      }, "threadsOf");
      const isTree = /* @__PURE__ */ __name((k) => k.startsWith("code:") || k.startsWith("func:"), "isTree");
      function ownIndex(k, v) {
        const out = /* @__PURE__ */ new Map(), s = split(threadsOf(k, v)), put = /* @__PURE__ */ __name((id, o) => {
          const { x, y, ...rest } = o, t = M2.stable(rest);
          out.set(id, out.has(id) ? out.get(id) + "\n" + t : t);
        }, "put");
        if (!s.dup) {
          for (const [id, o] of s.own) put(id, o);
          return out;
        }
        const walk = /* @__PURE__ */ __name((x) => {
          if (Array.isArray(x)) {
            x.forEach(walk);
            return;
          }
          if (!isBlock(x)) return;
          const { params, statements, ...rest } = x;
          put(String(x.id), { ...rest, params: Array.isArray(params) ? params.map((p) => isBlock(p) ? { $: 1 } : p) : params, ns: Array.isArray(statements) ? statements.length : -1 });
          walk(params);
          walk(statements);
        }, "walk");
        walk(threadsOf(k, v));
        return out;
      }
      __name(ownIndex, "ownIndex");
      function touchedBlocks(k, before, after) {
        return delta(k, before, after).hit;
      }
      __name(touchedBlocks, "touchedBlocks");
      function delta(k, before, after) {
        let x = before, y = after;
        const p = k.startsWith("code:") && pieces(before), q = p && pieces(after);
        if (q) {
          const s = new Set(p), r = new Set(q);
          x = "[" + p.filter((z) => !r.has(z)).join(",") + "]";
          y = "[" + q.filter((z) => !s.has(z)).join(",") + "]";
        }
        const a = ownIndex(k, x), b = ownIndex(k, y), hit = [], gone = [];
        for (const [id, s] of b) if (a.get(id) !== s) hit.push(id);
        for (const id of a.keys()) if (!b.has(id)) gone.push(id);
        return { hit, gone };
      }
      __name(delta, "delta");
      function subtree(k, v, id) {
        const hit = [];
        const walk = /* @__PURE__ */ __name((x) => {
          if (!x || typeof x !== "object") return;
          if (Array.isArray(x)) {
            x.forEach(walk);
            return;
          }
          if (isBlock(x) && String(x.id) === id) {
            const { x: _x, y: _y, ...rest } = x;
            hit.push(M2.stable(rest));
            return;
          }
          walk(x.params);
          walk(x.statements);
        }, "walk");
        walk(threadsOf(k, v));
        return hit.length ? hit.join("\n") : null;
      }
      __name(subtree, "subtree");
      function undoThread(k, b, m, id) {
        const p = k.startsWith("code:") && pieces(b), q = p && pieces(m);
        if (!q) return null;
        const has = /* @__PURE__ */ __name((t) => {
          const s = split([JSON.parse(t)]);
          return s.own;
        }, "has"), was = p.find((t) => t.includes(JSON.stringify(id)) && has(t).has(id));
        if (!was) return null;
        const name = nameOf(was), own = has(was), at = q.findIndex((t) => nameOf(t) === name), rest = q.filter((t) => nameOf(t) !== name);
        for (const t of rest) if (!p.includes(t)) {
          for (const x of has(t).keys()) if (own.has(x)) return null;
        }
        rest.splice(at < 0 ? Math.min(p.indexOf(was), rest.length) : Math.min(at, rest.length), 0, was);
        return "[" + rest.join(",") + "]";
      }
      __name(undoThread, "undoThread");
      const looks = /* @__PURE__ */ __name((v) => !!v && typeof v === "object" && !Array.isArray(v) && typeof v.type === "string", "looks");
      function lines(k, v) {
        const out = [];
        const inline = /* @__PURE__ */ __name((b, f) => {
          for (const p of b.params || []) if (looks(p)) {
            f(p);
            inline(p, f);
          }
        }, "inline");
        const stack = /* @__PURE__ */ __name((list, depth, th) => {
          for (const b of list) {
            if (!b || typeof b !== "object") continue;
            const inner = [];
            inline(b, (x2) => inner.push(String(x2.id ?? "")));
            const { statements, x, y, ...rest } = b;
            out.push({ id: String(b.id ?? ""), depth, th, b, inner, sig: M2.stable(strip(rest)) });
            for (const s of statements || []) if (Array.isArray(s)) stack(s, depth + 1, th);
          }
        }, "stack");
        const strip = /* @__PURE__ */ __name((x) => Array.isArray(x) ? x.map(strip) : looks(x) ? (({ id, x: _a, y: _b, statements, ...r }) => ({ ...r, params: strip(r.params) }))(x) : x, "strip");
        threadsOf(k, v).forEach((th) => {
          if (Array.isArray(th) && th.length) stack(th, 0, isBlock(th[0]) ? String(th[0].id) : "");
        });
        return out;
      }
      __name(lines, "lines");
      function diffLines(k, a, b) {
        const A = lines(k, a), B = lines(k, b), n = A.length, m = B.length;
        const eq = /* @__PURE__ */ __name((x, y) => x.id === y.id && x.depth === y.depth, "eq");
        let p = 0, s = 0;
        while (p < n && p < m && eq(A[p], B[p])) p++;
        while (s < n - p && s < m - p && eq(A[n - 1 - s], B[m - 1 - s])) s++;
        const X = A.slice(p, n - s), Y = B.slice(p, m - s), mid = [];
        if (X.length * Y.length <= 4e6) {
          const w = Y.length + 1, L = new Uint32Array((X.length + 1) * w);
          for (let i2 = X.length - 1; i2 >= 0; i2--) for (let j2 = Y.length - 1; j2 >= 0; j2--) L[i2 * w + j2] = eq(X[i2], Y[j2]) ? L[(i2 + 1) * w + j2 + 1] + 1 : Math.max(L[(i2 + 1) * w + j2], L[i2 * w + j2 + 1]);
          let i = 0, j = 0;
          while (i < X.length || j < Y.length) {
            if (i < X.length && j < Y.length && eq(X[i], Y[j])) mid.push([X[i++], Y[j++]]);
            else if (j >= Y.length || i < X.length && L[(i + 1) * w + j] >= L[i * w + j + 1]) mid.push([X[i++], null]);
            else mid.push([null, Y[j++]]);
          }
        } else {
          for (const x of X) mid.push([x, null]);
          for (const y of Y) mid.push([null, y]);
        }
        const pairs = [];
        for (let i = 0; i < p; i++) pairs.push([A[i], B[i]]);
        pairs.push(...mid);
        for (let i = s; i > 0; i--) pairs.push([A[n - i], B[m - i]]);
        return pairs.map(([x, y]) => !x ? { op: "+", line: y } : !y ? { op: "-", line: x } : x.sig !== y.sig ? { op: "~", line: y, old: x } : { op: " ", line: y });
      }
      __name(diffLines, "diffLines");
      return { mergeUnit, mergeAll, mergeThreads, mergeCode, pieces, delta, undoThread, touchedBlocks, ownIndex, subtree, lines, diffLines, threadsOf, isTree, split, isBlock, looks };
    });
  }
});

// src/index.js
var import_util5 = __toESM(require_util(), 1);
var import_ident3 = __toESM(require_ident(), 1);
import { DurableObject } from "cloudflare:workers";

// src/room.js
var import_util3 = __toESM(require_util(), 1);
var import_ident2 = __toESM(require_ident(), 1);
var import_repo3 = __toESM(require_repo(), 1);

// src/host.js
var import_merge = __toESM(require_merge(), 1);
var import_util2 = __toESM(require_util(), 1);
var import_ident = __toESM(require_ident(), 1);
var import_merge3 = __toESM(require_merge3(), 1);
var import_repo2 = __toESM(require_repo(), 1);

// src/live.js
var import_util = __toESM(require_util(), 1);
var import_repo = __toESM(require_repo(), 1);
var Part = class {
  static {
    __name(this, "Part");
  }
  constructor() {
    this.n = /* @__PURE__ */ new Map();
    this.v = /* @__PURE__ */ new Map();
  }
  // n: 있는 것 모두와 그 길이, v: 불러온 것
  has(k) {
    return this.n.has(k);
  }
  keys() {
    return this.n.keys();
  }
  get size() {
    return this.n.size;
  }
  get(k) {
    if (!this.n.has(k)) return void 0;
    const v = this.v.get(k);
    if (v === void 0) throw new Error("\uBD88\uB7EC\uC624\uC9C0 \uC54A\uC740 \uC870\uAC01\uC744 \uC77D\uC74C");
    return v;
  }
  set(k, v, n = 0) {
    this.n.set(k, n);
    this.v.delete(k);
    this.v.set(k, v);
  }
  delete(k) {
    this.n.delete(k);
    this.v.delete(k);
  }
};
var Ref = class {
  static {
    __name(this, "Ref");
  }
  constructor(h, length = 0) {
    this.h = h;
    this.length = length;
  }
};
var ServerLive = class _ServerLive extends import_repo.default.Live {
  static {
    __name(this, "ServerLive");
  }
  constructor(br, repo) {
    super(br);
    this.repo = repo;
    this.units = new Part();
    this.bl = new Part();
    this.quicks = /* @__PURE__ */ new Map();
  }
  static async open(repo, br) {
    const w = repo.wips.get(br);
    if (!w) return null;
    const L = new _ServerLive(br, repo), t = repo.treeOf(w.head, w.ch), len = await L.lengths([...t.values()].map((e) => e[0]));
    Object.assign(L, { head: w.head, t: w.t, seq: w.s || 0, touched: new Set(Object.keys(w.ch)) });
    for (const [k, [h, b]] of t) {
      const n = len.get(h);
      if (n === void 0) throw new Error("\uC791\uD488 \uC870\uAC01\uC774 \uC800\uC7A5\uC18C\uC5D0 \uC5C6\uC74C");
      L.units.n.set(k, n);
      L.hs.set(k, h);
      L.size += n;
      if (b) {
        L.bl.n.set(k, 0);
        L.blh.set(k, b);
      }
    }
    repo.lives.set(br, L);
    return L;
  }
  // 아직 안 쓴 것은 기억에서, 나머지는 저장소에서 길이만
  async lengths(hs) {
    const out = /* @__PURE__ */ new Map(), far = [];
    for (const h of new Set(hs)) {
      const v = this.repo.unsaved(h);
      if (v !== void 0) out.set(h, v.length);
      else far.push(h);
    }
    for (const [h, n] of this.repo.store.sizes(far)) out.set(h, n);
    return out;
  }
  set(k, v) {
    this.size += (v == null ? 0 : v.length) - (this.units.n.get(k) || 0);
    if (v == null) {
      this.units.delete(k);
      this.bl.delete(k);
      this.blh.delete(k);
    } else this.units.set(k, v, v.length);
    this.hs.delete(k);
    this.quicks.delete(k);
    this.touched.add(k);
  }
  // 글을 들지 않고 저장소의 글을 가리키게만 바꾼다. b: blame의 이름표
  point(k, ref, b) {
    this.size += ref.length - (this.units.n.get(k) || 0);
    this.units.n.set(k, ref.length);
    this.units.v.delete(k);
    this.hs.set(k, ref.h);
    this.quicks.delete(k);
    this.touched.add(k);
    this.bl.n.set(k, 0);
    this.bl.v.delete(k);
    this.blh.set(k, b.h);
  }
  quick(k) {
    let h = this.quicks.get(k);
    if (h === void 0) this.quicks.set(k, h = import_util.default.quick(this.units.get(k)));
    return h;
  }
  // 이 조각들의 글과 blame을 읽을 수 있게 한다
  async hold(keys) {
    const need = [], nb = [];
    for (const k of new Set(keys)) {
      if (this.units.n.has(k)) {
        const v = this.units.v.get(k);
        if (v === void 0) need.push(k);
        else {
          this.units.v.delete(k);
          this.units.v.set(k, v);
        }
      }
      if (this.bl.n.has(k) && !this.bl.v.has(k)) nb.push(k);
    }
    if (!need.length && !nb.length) return;
    const got = await this.repo.localBlobs([...need.map((k) => this.hs.get(k)), ...nb.map((k) => this.blh.get(k))]);
    for (const k of need) {
      const v = got.get(this.hs.get(k));
      if (v === void 0) throw new Error("\uC791\uD488 \uC870\uAC01\uC744 \uBABB \uC77D\uC74C");
      this.units.v.set(k, v);
    }
    for (const k of nb) {
      const v = got.get(this.blh.get(k));
      if (v === void 0) throw new Error("blame\uC744 \uBABB \uC77D\uC74C");
      this.bl.v.set(k, JSON.parse(v));
    }
  }
  // 들고 있는 글이 max를 넘으면 오래 안 쓴 것부터 내려놓는다. 저장소에 아직 없는 글은 내려놓을 수 없다. 돌려주는 값: 그런 글의 양
  trim(max) {
    let n = 0, stuck = 0;
    for (const v of this.units.v.values()) n += v.length;
    if (n > max) for (const [k, v] of this.units.v) {
      if (n <= max) break;
      if (!this.hs.has(k)) {
        stuck += v.length;
        continue;
      }
      this.units.v.delete(k);
      n -= v.length;
      if (this.blh.has(k)) this.bl.v.delete(k);
    }
    return stuck;
  }
};

// src/host.js
var nn = /* @__PURE__ */ __name((v) => v === void 0 ? null : v, "nn");
var { BR, LEVEL, LOCK, REASON } = import_ident.default;
var Refuse = class extends Error {
  static {
    __name(this, "Refuse");
  }
};
var fail = /* @__PURE__ */ __name((m) => {
  throw new Refuse(m);
}, "fail");
var ORDERS = [["objOrder", "obj:"], ["varOrder", "var:"], ["funcOrder", "func:"], ["msgOrder", "msg:"], ["sceneOrder", "scene:"], ["tableOrder", "table:"]];
var flawOf = /* @__PURE__ */ __name((k, was, m) => {
  const f = import_repo2.default.check(k, m);
  return f === "shape" && was !== null && import_repo2.default.check(k, was) === "shape" && likeUnit(was, m) ? null : f;
}, "flawOf");
var likeUnit = /* @__PURE__ */ __name((a, b) => {
  try {
    const x = JSON.parse(a), y = JSON.parse(b);
    return !!x && !!y && typeof x === "object" && typeof y === "object" && Array.isArray(x) === Array.isArray(y) && String(x.id) === String(y.id);
  } catch {
    return false;
  }
}, "likeUnit");
var weight = /* @__PURE__ */ __name((d) => typeof d === "string" ? d.length : d ? d[2].length : 0, "weight");
var sameText = /* @__PURE__ */ __name((n) => n === void 0 ? null : [n, 0, ""], "sameText");
var ORDER_KEYS = ORDERS.map((x) => x[0]);
var text = /* @__PURE__ */ __name((v, n) => (typeof v === "string" ? v : "").trim().slice(0, n), "text");
var DAY = 864e5;
var ID = /^[0-9a-f]{12}$/;
var ASKS = /* @__PURE__ */ new Set(["init", "up", "sync", "commits", "blobs", "wip", "commit", "branch", "delBranch", "protect", "lock", "merge", "restore", "prOpen", "prClose", "prReview", "prComment", "invite", "revoke", "setRole", "setApprovals", "device", "devices", "delTeam"]);
var READS = /* @__PURE__ */ new Set(["commits", "blobs"]);
function blameDiff(was, b, w) {
  const o = { w, i: [], s: {}, d: [] };
  for (const id in b) {
    const x = b[id], y = was[id];
    if (y && y[0] === x[0] && y[1] === x[1]) continue;
    if (x[0] === w[0] && x[1] === w[1]) o.i.push(id);
    else o.s[id] = x;
  }
  for (const id in was) if (!(id in b)) o.d.push(id);
  return o;
}
__name(blameDiff, "blameDiff");
var Host = class {
  static {
    __name(this, "Host");
  }
  // io: send(세션, 말), all(말, 거르는 함수), sessions() → [{ sid, mid, cid, key, br, where }], set(세션, 고칠 것), journal(변경),
  //     kick(거르는 함수, 닫힘 번호), erase(), full() → 저장 공간이 찼는가, done() → 한 가지 일이 끝남(저장할 때)
  constructor({ repo, io, limits, now = Date.now, log: log2 = /* @__PURE__ */ __name(() => {
  }, "log") }) {
    Object.assign(this, { repo, io, limits, now, log: log2 });
    this.old = /* @__PURE__ */ new Map();
    this.oldSize = 0;
    this.pids = new Map(repo.extra.get("pids") || []);
    this.q = Promise.resolve();
    this.waiting = 0;
    this.late = /* @__PURE__ */ new Map();
    this.refresh();
  }
  // 저장소를 연 뒤: 일지에 있는 변경을 브랜치별로 모아 두었다가 그 브랜치를 열 때 넣는다
  replay(journal) {
    for (const e of journal) {
      if (!(e.s > (this.repo.wips.get(e.br)?.s || 0))) continue;
      if (!this.late.has(e.br)) this.late.set(e.br, /* @__PURE__ */ new Map());
      this.late.get(e.br).set(e.s, e);
      if (e.c) this.pids.set(e.c, e.p);
    }
  }
  // 고치는 일은 하나씩 차례로 한다(중간에 기다림이 있어도 섞이지 않게)
  run(fn) {
    if (this.waiting > 400) return Promise.reject(new Refuse("\uC11C\uBC84\uAC00 \uBC14\uBE60\uC694. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694."));
    this.waiting++;
    const p = this.q.then(() => {
      if (this.stopped) throw new Refuse("\uB2E4\uC2DC \uC774\uC5B4\uC9C0\uB294 \uC911\uC774\uC5D0\uC694.");
      return fn();
    });
    this.q = p.catch(() => {
    }).then(() => {
      this.waiting--;
      if (!this.stopped) {
        this.sweep();
        this.io.done();
      }
    });
    return p;
  }
  refresh() {
    this.roster = import_ident.default.roster(this.repo.recs);
  }
  role(mid) {
    return this.roster.get(mid) || import_ident.default.NOBODY;
  }
  all(msg, f = () => true) {
    this.io.all(msg, f);
  }
  // ── 브랜치 열기·저장 ──
  has(br) {
    return typeof br === "string" && BR.test(br) && this.repo.branches().some((b) => b.name === br);
  }
  async live(br) {
    const was = this.repo.lives.get(br), L = was || await ServerLive.open(this.repo, br);
    if (!L || was) return L;
    L.saved = L.seq;
    const late = this.late.get(br);
    while (late && late.has(L.seq + 1)) {
      const e = late.get(L.seq + 1);
      await L.hold([...Object.keys(e.v), ...Object.keys(e.bl)]);
      L.take(e.v, e.bl);
      L.seq = e.s;
      L.t = e.t;
    }
    L.dirty = L.touched.size > 0;
    return L;
  }
  async liveOr(br) {
    if (!this.has(br)) fail(`'${text(br, 40)}' \uBE0C\uB79C\uCE58\uAC00 \uC5C6\uC5B4\uC694.`);
    return await this.live(br) || fail(`'${br}' \uC791\uD488\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.`);
  }
  save(br) {
    const L = this.repo.lives.get(br);
    if (L && L.saved !== L.seq) {
      this.repo.saveWip(br);
      L.saved = L.seq;
    }
    if (L) this.late.delete(br);
    return this.repo.wips.get(br);
  }
  // 일지를 비울 수 있게 모든 작업본을 저장한다
  async compact() {
    for (const br of /* @__PURE__ */ new Set([...this.late.keys(), ...this.repo.lives.keys()])) {
      await this.live(br);
      this.save(br);
    }
    this.savePids();
  }
  // 아무도 안 보는 브랜치는 저장하고 기억에서 뺀다
  sweep() {
    for (const br of [...this.repo.lives.keys()]) {
      if (this.io.sessions().some((s) => s.br === br)) {
        const L = this.repo.lives.get(br);
        const { held } = this.limits;
        if (L.trim(held) > held) {
          this.save(br);
          L.trim(held);
        }
        continue;
      }
      if (Object.keys(this.save(br)?.ch || {}).length > 500 && this.repo.entries < this.limits.entries) this.autoCommit(br);
      this.drop(br);
    }
  }
  drop(br) {
    this.repo.lives.delete(br);
    for (const k of [...this.old.keys()]) if (k.startsWith(br + "|")) this.forget(k);
  }
  people() {
    return this.io.sessions().map((s) => ({ sid: s.sid, mid: s.mid, br: s.br, where: s.where }));
  }
  // ── 물음에 답하기 ──
  ask(s, m, a) {
    if (!ASKS.has(m)) return Promise.reject(new Refuse("\uBAA8\uB974\uB294 \uC694\uCCAD\uC774\uC5D0\uC694. \uD655\uC7A5\uC744 \uC0C8 \uD310\uC73C\uB85C \uBC14\uAFD4 \uC8FC\uC138\uC694."));
    a = a && typeof a === "object" ? a : {};
    const go = /* @__PURE__ */ __name(async () => {
      if (this.role(s.mid).level < 0) fail("\uC774 \uD300\uC758 \uD300\uC6D0\uC774 \uC544\uB2C8\uC5D0\uC694.");
      return this["do_" + m](s, a);
    }, "go");
    return READS.has(m) ? go() : this.run(go);
  }
  mine(s, r) {
    return !r.k.startsWith("i/") || this.role(s.mid).level >= 2;
  }
  // 초대장 목록은 관리자에게만
  async do_sync(s) {
    const heads = {};
    for (const { name } of this.repo.branches()) {
      const L = this.repo.lives.get(name), w = this.repo.wips.get(name);
      if (L || w) heads[name] = [L ? L.head : w.head, L ? +L.dirty : +(this.late.has(name) || Object.keys(w.ch).length > 0)];
    }
    return { recs: [...this.repo.recs.values()].filter((r) => this.mine(s, r)), cids: [...this.repo.commits.keys()], heads };
  }
  async do_commits(s, { ids }) {
    const out = [];
    let n = 0;
    for (const id of Array.isArray(ids) ? ids.slice(0, 300) : []) {
      const it = typeof id === "string" && this.repo.commits.get(id);
      if (!it) continue;
      const c = { ...it };
      out.push(c);
      n += 200 + Object.keys(c.ch).length * 80;
      if (n > 4e5) break;
    }
    return out;
  }
  // 한 번에 조금씩만 준다. 큰 작품을 40명이 한꺼번에 받아도 서버 기억 공간이 넘치지 않게(다음 것은 받는 쪽이 다시 묻는다)
  async do_blobs(s, { hs }) {
    const want = (Array.isArray(hs) ? hs.slice(0, 400) : []).filter((h) => typeof h === "string" && import_repo2.default.HASH.test(h)), out = {};
    const len = this.repo.store.sizes(want), pick = [];
    let n = 0;
    for (const h of want) {
      const x = len.get(h) ?? this.repo.unsaved(h)?.length;
      if (x === void 0 || n && n + x > 6e5) continue;
      pick.push(h);
      n += x;
    }
    this.io.cost(s, n);
    for (const [h, v] of await this.repo.localBlobs(pick)) out[h] = v;
    return out;
  }
  async do_wip(s, { br }) {
    await this.liveOr(br);
    const { head, t, ch } = this.save(br);
    return { head, t, ch };
  }
  // 큰 글은 미리 조각으로 올려 두고 이름표로 가리킨다
  async do_up(s, { vs }) {
    this.need(s, 1, "\uC62C\uB9AC\uAE30");
    this.room(s);
    if (!Array.isArray(vs) || vs.length > 1e3 || !vs.every((v) => typeof v === "string" && v.length <= this.limits.unit)) fail("\uC62C\uB9B4 \uC218 \uC5C6\uB294 \uB0B4\uC6A9\uC774\uC5D0\uC694.");
    const n = vs.reduce((a, v) => a + v.length, 0);
    this.spend(s, vs.length, n);
    this.io.cost(s, n);
    const hs = vs.map((v) => this.repo.putBlob(v));
    if (this.repo.unwritten() > this.limits.heavy) await this.io.drain();
    return hs;
  }
  // 새 팀의 첫 작품
  async do_init(s, { u }) {
    this.need(s, 3, "\uCCAB \uC791\uD488 \uC62C\uB9AC\uAE30");
    if (this.repo.recs.has("b/main")) fail("\uC774\uBBF8 \uC791\uD488\uC774 \uC788\uC5B4\uC694.");
    const list = Object.entries(u && typeof u === "object" ? u : {});
    if (!list.length || list.length > this.limits.units || !list.every(([k, h]) => import_repo2.default.goodKey(k) && typeof h === "string" && import_repo2.default.HASH.test(h))) fail("\uC791\uD488\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.");
    const len = await new ServerLive("", this.repo).lengths(list.map((x) => x[1])), t = this.now(), first = this.repo.putBlob(import_merge.default.stable({ "*": [s.mid, Math.floor(t / 1e3)] })), ch = {};
    let n = 0;
    for (const [k, h] of list) {
      if (!len.has(h)) fail("\uC791\uD488 \uC870\uAC01\uC774 \uB2E4 \uC62C\uB77C\uC624\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.");
      n += len.get(h);
      ch[k] = [h, first];
    }
    if (n > this.limits.project) fail(REASON.big);
    for (let i = 0; i < list.length; ) {
      const part = [];
      for (let m = 0; i < list.length && (!part.length || m + len.get(list[i][1]) < 2e6); i++) {
        part.push(list[i][1]);
        m += len.get(list[i][1]);
      }
      const got = await this.repo.localBlobs(part);
      for (const [k, h] of list.slice(i - part.length, i)) {
        const flaw = import_repo2.default.check(k, got.get(h));
        if (flaw && flaw !== "shape") fail(flaw === "url" ? REASON.url : "\uC791\uD488\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.");
      }
    }
    const c = { p: [], br: "main", a: s.mid, n: this.role(s.mid).name, t, m: "\uD300 \uC791\uD488 \uC2DC\uC791", ch };
    c.id = import_repo2.default.commitId(c);
    if (!this.repo.addCommits([c]).length) fail("\uC791\uD488\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.");
    this.repo.setWip("main", { head: c.id, t, ch: {}, s: 0 });
    this.rec("b/main", { by: s.mid, t: this.now() }, s.mid);
    return true;
  }
  // ── 실시간 편집 ──
  async hello(s, br) {
    const L = await this.liveOr(br), moved = s.br !== br;
    this.io.set(s, { br });
    const { head, t, ch } = this.save(br);
    this.io.send(s, { t: "welcome", br, seq: L.seq, w: { head, t, ch }, lastPid: nn(this.pids.get(s.mid + "." + s.cid)), people: this.people() });
    if (moved) this.all({ t: "pr", one: { sid: s.sid, mid: s.mid, br, where: s.where } }, (o) => o.sid !== s.sid);
  }
  locks(br) {
    const pre = "l/" + br + "/", out = [];
    for (const [k, r] of this.repo.recs) if (r.d && k.startsWith(pre) && LOCK.test(k.slice(pre.length))) out.push({ ...r.d, target: k.slice(pre.length) });
    return out;
  }
  // 그 조각을 고칠 수 없는 까닭. null이면 고칠 수 있음
  deny(mid, br, k, locks = this.locks(br)) {
    const r = this.role(mid);
    if (r.level < 1) return "role";
    if (r.level < 2 && this.repo.recs.get("b/" + br)?.d.protect) return "protected";
    const id = k.slice(k.indexOf(":") + 1), isObj = k.startsWith("obj:") || k.startsWith("code:");
    if (r.scope && !(isObj && r.scope.objs.includes(id))) return "scope";
    const want = isObj ? "obj:" + id : k;
    return locks.some((l) => l.target === want && l.by !== mid) ? "lock" : null;
  }
  // 남이 잠근 블록(안에 든 블록 포함)이 달라지는가. 묶음째 자리를 옮기는 것은 괜찮다
  hitsBlockLock(mid, k, before, after, locks) {
    const pre = "blk:" + k + "#";
    return locks.some((l) => {
      if (l.by === mid || !l.target.startsWith(pre)) return false;
      const id = l.target.slice(pre.length), was = import_merge3.default.subtree(k, before, id);
      return was !== null && was !== import_merge3.default.subtree(k, after, id);
    });
  }
  // 보낸 사람이 바탕으로 삼은 글을 해시로 찾는다
  find(br, k, h) {
    if (h === 0) return null;
    const L = this.repo.lives.get(br);
    if (L.units.has(k) && L.quick(k) === h) return L.units.get(k);
    for (const o of this.old.get(br + "|" + k) || []) if (o.h === h) return o.v;
    return void 0;
  }
  forget(key) {
    for (const o of this.old.get(key) || []) this.oldSize -= o.v.length;
    this.old.delete(key);
  }
  // 지나간 값을 조금 들고 있는다(늦게 온 편집의 바탕). 넘치면 오래된 것부터 버리고, 없으면 보낸 사람에게 글 전체를 다시 받는다
  keepOld(key, v, h) {
    if (v.length > this.limits.old / 4) return;
    const o = this.old.get(key) || [];
    this.old.delete(key);
    this.old.set(key, o);
    o.unshift({ h, v });
    this.oldSize += v.length;
    while (o.length > (v.length > 2e5 ? 3 : 12)) this.oldSize -= o.pop().v.length;
    for (const k of this.old.keys()) {
      if (this.oldSize <= this.limits.old) break;
      this.forget(k);
    }
  }
  async onPut(s, msg) {
    const { br } = s, pid = typeof msg.pid === "string" && msg.pid.length <= 80 ? msg.pid : null, me = s.mid + "." + s.cid;
    const list = msg.ch && typeof msg.ch === "object" ? Object.entries(msg.ch) : [];
    if (!pid || !br || msg.br !== br || !this.has(br) || list.length > this.limits.units || this.pids.get(me) === pid) return;
    const L = await this.live(br);
    if (!L) return;
    const lost = [], again = /* @__PURE__ */ __name(() => this.io.send(s, { t: "again", pid, keys: lost }), "again");
    const ch = {}, denied = {}, conflicts = [], keep = /* @__PURE__ */ new Set(), locks = this.locks(br), ready = /* @__PURE__ */ new Map(), t = Math.floor(this.now() / 1e3);
    const bad = /* @__PURE__ */ __name((k, why = "bad") => {
      denied[k] = why;
      keep.add(k);
    }, "bad");
    let todo = [];
    for (const [k, c] of list) {
      const why = !import_repo2.default.goodKey(k) || !c || typeof c !== "object" ? "bad" : this.deny(s.mid, br, k, locks);
      if (why) bad(k, why);
      else todo.push([k, c]);
    }
    const isH = /* @__PURE__ */ __name((h) => typeof h === "string" && import_repo2.default.HASH.test(h), "isH"), named = /* @__PURE__ */ __name((c) => isH(c.h), "named"), hashes = /* @__PURE__ */ __name((list2) => list2.flatMap(([, c]) => [c.h, c.bh]).filter(isH), "hashes"), far = await L.lengths(hashes(todo)), work = /* @__PURE__ */ new Map();
    let sum = 0, all = 0, sent = 0;
    for (const [k, c] of todo) {
      const was = isH(c.bh) ? far.get(c.bh) : "full" in c ? String(c.full ?? "").length : L.units.n.get(k) || 0, n = named(c) ? far.get(c.h) : c.m == null ? 0 : typeof c.m === "string" ? c.m.length : was + String(c.m[2]).length;
      if (n === void 0 || was === void 0) {
        lost.push(k);
        continue;
      }
      work.set(k, was + n);
      sum += n;
      all += was + n;
      sent += named(c) || c.m == null ? 0 : typeof c.m === "string" ? n : n - was;
    }
    if (lost.length) return again();
    if (sum > this.limits.project * 1.2) {
      for (const [k] of todo) bad(k, "big");
      todo = [];
      all = 0;
    }
    this.io.cost(s, all);
    const { heavy: lot } = this.limits, heavy = all > lot;
    let moved = 0;
    for (let i = 0; i < todo.length; ) {
      const part = [];
      for (let n = 0; i < todo.length && (!part.length || n + work.get(todo[i][0]) <= lot); i++) {
        part.push(todo[i]);
        n += work.get(todo[i][0]);
      }
      await L.hold(part.map((x) => x[0]));
      const refs = await this.repo.localBlobs(hashes(part));
      for (const [k, c] of part) {
        const b = isH(c.bh) ? refs.get(c.bh) : "full" in c ? nn(c.full) : this.find(br, k, c.b), was = nn(L.units.get(k));
        let m;
        try {
          m = named(c) ? refs.get(c.h) : import_util2.default.patch(b, c.m);
        } catch {
          m = void 0;
        }
        if (b === void 0 || m === void 0) {
          lost.push(k);
          continue;
        }
        if (b !== null && typeof b !== "string" || m !== null && typeof m !== "string") {
          bad(k);
          continue;
        }
        if (m !== null && m.length > this.limits.unit) {
          bad(k, "big");
          continue;
        }
        const flaw = m === was ? null : flawOf(k, was, m);
        if (flaw) {
          bad(k, flaw === "shape" ? "bad" : flaw);
          continue;
        }
        if (!heavy) {
          ch[k] = { b, m };
          continue;
        }
        ch[k] = { b: b === null ? null : "", m: null, same: b === was };
        if (m === null) continue;
        if (b !== was) {
          const x = import_merge3.default.mergeUnit(k, b, was, m), odd = x.value === m || x.value === was ? null : flawOf(k, was, x.value);
          if (odd === "shape") continue;
          if (odd) {
            bad(k, odd);
            continue;
          }
          m = x.value;
          if (m === null) continue;
          if (x.conflicts.length) conflicts.push(k);
        }
        if (import_merge3.default.isTree(k) && this.hitsBlockLock(s.mid, k, was, m, locks)) {
          bad(k, "lock");
          continue;
        }
        ch[k].m = new Ref(named(c) && b === was ? c.h : this.repo.putBlob(m), m.length);
        const bb = this.blameOf(L, k, was, m, s.mid, t), d = import_util2.default.diff(was, m);
        moved += weight(d);
        ready.set(k, { d: moved > this.limits.bulk ? null : d, bd: blameDiff(L.bl.get(k) || {}, bb, [s.mid, t]), b: new Ref(this.repo.putBlob(import_merge.default.stable(bb))) });
      }
      if (heavy) {
        L.trim(this.limits.held);
        if (this.repo.unwritten() > lot) await this.io.drain();
      }
    }
    if (lost.length) return again();
    if (!Object.keys(ch).length) {
      this.done(me, pid);
      this.io.send(s, { t: "deny", pid, keys: denied, cf: [] });
      return;
    }
    const cur = /* @__PURE__ */ __name((k) => nn(L.units.get(k)), "cur"), same2 = /* @__PURE__ */ __name((k) => heavy ? ch[k].same : cur(k) === ch[k].b, "same");
    const varObj = /* @__PURE__ */ __name((v) => {
      try {
        const j = JSON.parse(v);
        return j && j.object != null && j.variableType !== "list" ? String(j.object) : null;
      } catch {
        return null;
      }
    }, "varObj");
    const gone = Object.keys(ch).filter((k) => k.startsWith("obj:") && ch[k].m === null && ch[k].b !== null), vars = /* @__PURE__ */ new Map();
    if (gone.length) {
      const ids = new Set(gone.map((k) => k.slice(4)));
      await this.scan(L, [...L.units.keys()].filter((k) => k.startsWith("var:")), (k, v) => {
        const o = varObj(v);
        if (ids.has(o)) vars.set(k, o);
      });
      if (!heavy) await L.hold([...gone.map((k) => "code:" + k.slice(4)), ...vars.keys()]);
    }
    for (const k of gone) {
      const id = k.slice(4), code = "code:" + id, group = [k, code];
      for (const [vk, o] of vars) if (o === id) group.push(vk);
      const stop2 = group.find((g) => keep.has(g)), mine = locks.filter((l) => l.target.startsWith("blk:" + code + "#"));
      if (mine.length) await L.hold([code]);
      const why = stop2 ? denied[stop2] : mine.length && this.hitsBlockLock(s.mid, code, cur(code), null, mine) ? "lock" : null;
      if (why) denied[k] = why;
      else if (group.some((g) => g in ch ? !same2(g) : L.units.has(g))) conflicts.push(k);
      else continue;
      for (const g of group) if (g in ch) keep.add(g);
    }
    await L.hold([...ORDER_KEYS, ...heavy ? [] : Object.keys(ch)]);
    const set = /* @__PURE__ */ new Map();
    for (const [k, c] of Object.entries(ch)) {
      if (keep.has(k)) continue;
      if (heavy) {
        if (c.m || c.same) set.set(k, c.m);
        else {
          conflicts.push(k);
          keep.add(k);
        }
        continue;
      }
      let r = import_merge3.default.mergeUnit(k, c.b, cur(k), c.m);
      if (r.value !== cur(k) && import_merge3.default.isTree(k) && this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
        denied[k] = "lock";
        let m = c.m;
        for (const l of locks) {
          const pre = "blk:" + k + "#";
          if (m !== null && l.by !== s.mid && l.target.startsWith(pre) && this.hitsBlockLock(s.mid, k, c.b, m, [l])) m = import_merge3.default.undoThread(k, c.b, m, l.target.slice(pre.length));
        }
        r = m === null ? null : import_merge3.default.mergeUnit(k, c.b, cur(k), m);
        if (!r || this.hitsBlockLock(s.mid, k, cur(k), r.value, locks)) {
          keep.add(k);
          continue;
        }
      }
      if (r.value !== c.m && r.value !== cur(k)) {
        const flaw = flawOf(k, cur(k), r.value);
        if (flaw === "shape") {
          conflicts.push(k);
          keep.add(k);
          continue;
        }
        if (flaw) {
          bad(k, flaw);
          continue;
        }
      }
      if (r.conflicts.length) conflicts.push(k);
      set.set(k, r.value);
    }
    let grow = 0, more = 0;
    for (const [k, v] of set) {
      grow += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0);
      more += !L.units.has(k) - (v === null);
    }
    const stop = !this.spend(s, Math.max(0, set.size - 3), sent, "quiet") ? "day" : grow <= 0 && more <= 0 ? null : L.size + grow > this.limits.project || L.units.size + more > this.limits.units ? "big" : this.io.full() ? "full" : null;
    if (stop) {
      for (const k of set.keys()) bad(k, stop);
      set.clear();
    }
    if (!set.size) {
      this.done(me, pid);
      this.io.send(s, { t: "deny", pid, keys: denied, cf: conflicts });
      return;
    }
    await this.text(set, (k) => ORDER_KEYS.includes(k));
    for (const [order, pre] of ORDERS) {
      if (!set.has(order)) continue;
      const now = JSON.parse(set.get(order) || "[]"), was = JSON.parse(cur(order) || "[]");
      for (const k of keep) {
        const id = k.slice(pre.length);
        if (!k.startsWith(pre) || !L.units.has(k) || now.includes(id)) continue;
        let j = was.indexOf(id) - 1;
        while (j >= 0 && !now.includes(was[j])) j--;
        now.splice(j < 0 ? 0 : now.indexOf(was[j]) + 1, 0, id);
      }
      set.set(order, import_merge.default.stable(now));
    }
    const added = Object.keys(ch).filter((k) => ch[k].b === null);
    if (moved <= this.limits.bulk) {
      await this.apply(L, set, { by: s.mid, s, pid, conflicts, denied, extra: [...keep].filter((k) => import_repo2.default.goodKey(k)), added, ready: heavy ? ready : null });
      return;
    }
    await this.normal(L, set, added);
    const bl = new Map([...ready].filter(([k]) => set.get(k) instanceof Ref).map(([k, x]) => [k, x.b]));
    await this.write(L, set, bl, s.mid, () => {
      this.done(me, pid);
      this.savePids();
    });
  }
  // 이 사람의 편집을 여기까지 처리했다. 작품을 바꾸기로 다 정해진 뒤에 적는다(도중에 멈추면 보낸 사람이 다시 보내게)
  done(me, pid) {
    this.pids.delete(me);
    this.pids.set(me, pid);
  }
  savePids() {
    this.repo.q.kv.set("pids", [...this.pids].slice(-300));
  }
  // 이 조각을 by가 고친 뒤의 blame
  blameOf(L, k, ov, nv, by, t = Math.floor(this.now() / 1e3)) {
    const was = L.bl.get(k) || {};
    let b = {};
    if (import_merge3.default.isTree(k)) {
      const { hit, gone } = import_merge3.default.delta(k, ov, nv);
      b = { ...was };
      for (const id of gone) delete b[id];
      for (const id of hit) b[id] = [by, t];
    }
    b["*"] = was["*"] || [by, t];
    b["!"] = [by, t];
    return b;
  }
  // 바뀐 조각을 작업본에 넣고 같은 브랜치 사람들에게 돌린다. blame을 주면 그것을, 아니면 by가 고친 것으로 적는다
  async apply(L, set, { by, s = null, pid = null, conflicts = [], denied = {}, extra = [], added = [], blame = null, ready = null }) {
    await this.normal(L, set, added);
    await L.hold([...set].filter(([, x]) => !ready || typeof x === "string").map((x) => x[0]));
    const v = {}, bl = {}, t = Math.floor(this.now() / 1e3), todo = [];
    for (const [k, x] of set) {
      if (x instanceof Ref) {
        const p = ready.get(k);
        if (L.hs.get(k) === x.h) {
          v[k] = sameText(x.length);
          continue;
        }
        v[k] = p.d;
        bl[k] = p.bd;
        todo.push([k, null, x, p.b, 0]);
        continue;
      }
      if (ready && x === null) {
        v[k] = null;
        if (L.units.has(k)) todo.push([k, null, null, null, 0]);
        continue;
      }
      const nv = nn(x), ov = nn(L.units.get(k));
      if (ov === nv) {
        v[k] = sameText(L.units.n.get(k));
        continue;
      }
      const b = nv === null ? null : blame && blame.get(k) || this.blameOf(L, k, ov, nv, by, t);
      v[k] = import_util2.default.diff(ov, nv);
      if (b) bl[k] = blameDiff(L.bl.get(k) || {}, b, [by, t]);
      todo.push([k, ov, nv, b, ov === null ? 0 : L.quick(k)]);
    }
    for (const k of extra) if (!(k in v)) v[k] = sameText(L.units.n.get(k));
    for (const [k, ov, nv, b, h] of todo) {
      if (nv instanceof Ref) {
        L.point(k, nv, b);
        continue;
      }
      if (ov !== null) this.keepOld(L.br + "|" + k, ov, h);
      L.set(k, nv);
      if (b) L.setBlame(k, b);
    }
    if (s) this.done(s.mid + "." + s.cid, pid);
    this.step(L, { by, v, bl }, s, s ? { pid, cf: conflicts, dn: denied } : null);
    if (!L.dirty) {
      L.dirty = true;
      this.all({ t: "head", br: L.br, head: L.head, d: 1, list: [] }, (o) => o.br !== L.br);
    }
  }
  // 차례 하나: 일지에 적고 같은 브랜치 사람들에게 보낸다. 보낸 사람(s)에게는 그 편집의 결과도 함께
  step(L, { by, v, bl }, s = null, more = null) {
    L.seq++;
    L.t = this.now();
    this.io.journal({ br: L.br, s: L.seq, t: L.t, v, bl, ...s ? { c: s.mid + "." + s.cid, p: more.pid } : {} });
    const msg = { t: "upd", br: L.br, seq: L.seq, at: L.t, by, v, bl };
    let n = 0;
    for (const x of Object.values(v)) n += weight(x);
    const to = /* @__PURE__ */ __name((o) => o.br === L.br && (!s || o.sid !== s.sid), "to");
    this.all(n > this.limits.bulk || n * this.io.sessions().filter(to).length > this.limits.mem ? { t: "redo", br: L.br } : msg, to);
    if (s) this.io.send(s, { ...msg, ...more });
  }
  // 순서 목록·장면·코드가 서로 맞게 다듬는다(lib/merge.js의 normalize). 그 판단에 쓰이는 글만 불러오고, 나머지 조각은 "있다"는 것만 알려 준다
  async normal(L, set, added) {
    const names = [...set.keys()], scene = names.some((k) => k === "sceneOrder" || k.startsWith("scene:"));
    await this.text(set, (k) => k.startsWith("obj:") || ORDER_KEYS.includes(k));
    await L.hold([...ORDER_KEYS, ...scene ? [...L.units.keys()].filter((k) => k.startsWith("obj:")) : names.filter((k) => k.startsWith("code:")).map((k) => "obj:" + k.slice(5))]);
    const state = /* @__PURE__ */ new Map();
    for (const k of L.units.keys()) state.set(k, L.units.v.get(k) ?? "?");
    for (const [k, v] of set) state.set(k, v);
    for (const [k, v] of import_merge.default.normalize(state, added)) set.set(k, v);
  }
  // 많은 조각을 조금씩 읽어 보기만 한다(들고 있지 않는다)
  async scan(L, keys, f) {
    for (let i = 0; i < keys.length; ) {
      const part = [];
      for (let n = 0; i < keys.length && (!part.length || n + L.units.n.get(keys[i]) < 2e6); i++) {
        part.push(keys[i]);
        n += L.units.n.get(keys[i]);
      }
      const far = part.filter((k) => !L.units.v.has(k)), got = await this.repo.localBlobs(far.map((k) => L.hs.get(k)));
      for (const k of part) {
        const v = L.units.v.get(k) ?? got.get(L.hs.get(k));
        if (v === void 0) throw new Error("\uC791\uD488 \uC870\uAC01\uC744 \uBABB \uC77D\uC74C");
        f(k, v);
      }
    }
  }
  // set에서 이름표로만 가리킨 것을 글로 바꾼다
  async text(set, f = () => true) {
    const want = [...set].filter(([k, v]) => v instanceof Ref && f(k));
    if (!want.length) return;
    const got = await this.repo.localBlobs(want.map((x) => x[1].h));
    for (const [k, r] of want) {
      const v = got.get(r.h);
      if (v === void 0) throw new Error("\uC791\uD488 \uC870\uAC01\uC744 \uBABB \uC77D\uC74C");
      set.set(k, v);
    }
  }
  // 커밋 나무에서 온 것을 작업본에 넣는다. set: 조각 → 글 | 이름표(Ref) | null, bl: 조각 → blame | 이름표. 돌려주는 값: 그 뒤의 작업본
  // then: 바꾸기로 다 정해진 뒤 부를 것. 있으면 언제나 이름표만 바꾸는 길로 간다
  async write(L, set, bl, by, then = null) {
    let n = 0;
    for (const v of set.values()) n += v === null ? 0 : v.length;
    if (n <= this.limits.bulk && !then) {
      await this.text(set);
      const names = [...bl].filter((x) => x[1] instanceof Ref), got = await this.repo.localBlobs(names.map((x) => x[1].h));
      for (const [k, r] of names) bl.set(k, JSON.parse(got.get(r.h)));
      await this.apply(L, set, { by, blame: bl });
      return L;
    }
    const { br } = L, w = this.save(br), tree = this.repo.treeOf(w.head, w.ch), base = this.repo.tree(w.head), ch = {};
    for (const [k, v] of set) {
      if (v === null) {
        tree.delete(k);
        continue;
      }
      const b = bl.get(k);
      tree.set(k, [v instanceof Ref ? v.h : this.repo.putBlob(v), b instanceof Ref ? b.h : b ? this.repo.putBlob(import_merge.default.stable(b)) : 0]);
    }
    for (const k of /* @__PURE__ */ new Set([...tree.keys(), ...base.keys()])) {
      const a = tree.get(k) || null, b = base.get(k) || null;
      if (import_merge.default.stable(a) !== import_merge.default.stable(b)) ch[k] = a;
    }
    if (then) then();
    this.drop(br);
    this.late.delete(br);
    this.repo.setWip(br, { head: w.head, t: this.now(), ch, s: L.seq + 1 });
    this.all({ t: "redo", br }, (o) => o.br === br);
    return this.live(br);
  }
  // ── 저장소 일 ──
  need(s, lv, what) {
    const r = this.role(s.mid);
    if (r.level < lv) fail(`${what}: ${lv >= 3 ? "\uD300\uC7A5" : lv >= 2 ? "\uAD00\uB9AC\uC790" : "\uD3B8\uC9D1"} \uAD8C\uD55C\uC774 \uC788\uC5B4\uC57C \uD574\uC694.`);
    return r;
  }
  room(s) {
    if (this.io.full()) fail("\uD300 \uC800\uC7A5 \uACF5\uAC04\uC774 \uAC00\uB4DD \uCC3C\uC5B4\uC694. \uC11C\uBC84\uB97C \uC62C\uB9B0 \uC0AC\uB78C\uC5D0\uAC8C \uC54C\uB824 \uC8FC\uC138\uC694.");
    if (this.repo.commits.size >= this.limits.commits || this.repo.entries >= this.limits.entries) fail("\uCEE4\uBC0B\uC774 \uB108\uBB34 \uB9CE\uC544\uC694. \uC9C0\uAE08 \uC791\uD488\uC73C\uB85C \uC0C8 \uD300\uC744 \uB9CC\uB4E4\uC5B4 \uC8FC\uC138\uC694.");
    if (this.repo.recSize >= this.limits.recs) fail("\uD300\uC758 \uAE30\uB85D(\uC758\uACAC\xB7PR\xB7\uC7A0\uAE08)\uC774 \uB108\uBB34 \uB9CE\uC544\uC694. \uC9C0\uAE08 \uC791\uD488\uC73C\uB85C \uC0C8 \uD300\uC744 \uB9CC\uB4E4\uC5B4 \uC8FC\uC138\uC694.");
    if (s) this.spend(s, 0);
  }
  // 하루에 쓸 수 있는 양은 팀 모두의 것이다. 한 사람이 다 써 버리지 못하게, 보통 쓰는 것보다 훨씬 많은 양(한꺼번에 많이 올리기·바꾸기)만 사람마다 세어 막는다
  // rows: 조각·커밋 항목 수, size: 글자 수. mode 'quiet': 넘쳤을 때 오류 대신 false, 'force': 이미 한 일이라 넘쳐도 적는다
  spend(s, rows, size = 0, mode = "") {
    const d = Math.floor(this.now() / DAY), old = this.repo.extra.get("use"), use = old && old.d === d ? old : { d, m: {} }, was = use.m[s.mid] || [0, 0], lv = this.role(s.mid).level, k = lv >= 3 ? Infinity : lv >= 2 ? 5 : 1;
    const now = [was[0] + rows, was[1] + size], max = [this.limits.rows * 0.3 * k, this.limits.team * 0.25 * k];
    if (mode !== "force" && now.some((x, i) => x > max[i])) {
      if (mode === "quiet") return false;
      fail(REASON.day);
    }
    use.m[s.mid] = now;
    this.repo.extra.set("use", use);
    if (old !== use || now.some((x, i) => Math.floor(x / max[i] * 10) !== Math.floor(was[i] / max[i] * 10))) this.repo.q.kv.set("use", use);
    return true;
  }
  count(pre, f = () => true) {
    let n = 0;
    for (const [k, r] of this.repo.recs) if (k.startsWith(pre) && f(r)) n++;
    return n;
  }
  rec(k, d, by) {
    this.setRecs([{ k, d, t: this.now(), by }]);
  }
  setRecs(list) {
    for (const r of list) this.repo.setRec(r);
    if (list.some((r) => r.k.startsWith("m/"))) this.refresh();
    const open = list.filter((r) => !r.k.startsWith("i/")), hid = list.length > open.length;
    this.all({ t: "recs", list }, (s) => !hid || this.role(s.mid).level >= 2);
    if (hid && open.length) this.all({ t: "recs", list: open }, (s) => this.role(s.mid).level < 2);
  }
  // 커밋이 생겼다: 새 머리를 모두에게
  heads(list, L) {
    L.saved = L.seq;
    L.dirty = false;
    this.late.delete(L.br);
    this.all({ t: "head", br: L.br, head: L.head, at: L.t, d: 0, list });
  }
  autoCommit(br) {
    const L = this.repo.lives.get(br);
    if (!L || !this.repo.dirty(br)) return null;
    const c = this.repo.commit(br, { auto: true });
    this.heads([c], L);
    return c;
  }
  commit(L, opt, s) {
    const c = this.repo.commit(L.br, { t: this.now(), ...opt });
    this.heads([c], L);
    this.spend(s, Object.keys(c.ch).length, 0, "force");
    return c;
  }
  async do_commit(s, { br, m }) {
    const r = this.need(s, 1, "\uCEE4\uBC0B"), L = await this.liveOr(br);
    this.room(s);
    if (!this.repo.dirty(br)) fail("\uB9C8\uC9C0\uB9C9 \uCEE4\uBC0B \uB4A4\uB85C \uBC14\uB010 \uAC83\uC774 \uC5C6\uC5B4\uC694.");
    return this.commit(L, { a: s.mid, n: r.name, m: text(m, 300) || "\uC791\uD488 \uC800\uC7A5" }, s).id;
  }
  async do_branch(s, { name, from, commit }) {
    this.need(s, 1, "\uBE0C\uB79C\uCE58 \uB9CC\uB4E4\uAE30");
    this.room(s);
    name = text(name, 100);
    if (!BR.test(name)) fail("\uBE0C\uB79C\uCE58 \uC774\uB984\uC740 1~40\uC790\uC774\uACE0, /\uB85C \uC2DC\uC791\uD558\uAC70\uB098 # | \uB97C \uC4F8 \uC218 \uC5C6\uC5B4\uC694.");
    if (this.has(name)) fail("\uAC19\uC740 \uC774\uB984\uC758 \uBE0C\uB79C\uCE58\uAC00 \uC788\uC5B4\uC694.");
    if (this.repo.branches().length >= 100 || this.count("b/") >= 1e3) fail("\uBE0C\uB79C\uCE58\uAC00 \uB108\uBB34 \uB9CE\uC544\uC694. \uB2E4 \uC4F4 \uBE0C\uB79C\uCE58\uB97C \uC9C0\uC6CC \uC8FC\uC138\uC694.");
    let head = commit;
    if (!head) {
      await this.liveOr(from);
      this.autoCommit(from);
      head = this.repo.headOf(from);
    }
    if (typeof head !== "string" || !this.repo.commits.has(head)) fail("\uADF8 \uCEE4\uBC0B\uC774 \uC5C6\uC5B4\uC694.");
    this.repo.setWip(name, { head, t: this.now(), ch: {}, s: (this.repo.wips.get(name)?.s || 0) + 1 });
    this.late.delete(name);
    this.rec("b/" + name, { by: s.mid, from: this.has(from) ? from : "", t: this.now() }, s.mid);
    this.all({ t: "head", br: name, head, d: 0, list: [] });
    return name;
  }
  async do_delBranch(s, { name }) {
    if (!this.has(name)) fail("\uADF8 \uBE0C\uB79C\uCE58\uAC00 \uC5C6\uC5B4\uC694.");
    const b = this.repo.recs.get("b/" + name);
    if (name === "main") fail("main\uC740 \uC9C0\uC6B8 \uC218 \uC5C6\uC5B4\uC694.");
    if (b.d.by !== s.mid || b.d.protect) this.need(s, 2, b.d.protect ? "\uBCF4\uD638\uB41C \uBE0C\uB79C\uCE58 \uC9C0\uC6B0\uAE30" : "\uB0A8\uC758 \uBE0C\uB79C\uCE58 \uC9C0\uC6B0\uAE30");
    else this.need(s, 1, "\uBE0C\uB79C\uCE58 \uC9C0\uC6B0\uAE30");
    if (this.io.sessions().some((x) => x.br === name)) fail("\uC9C0\uAE08 \uADF8 \uBE0C\uB79C\uCE58\uB97C \uBCF4\uACE0 \uC788\uB294 \uC0AC\uB78C\uC774 \uC788\uC5B4\uC694.");
    if (await this.live(name)) this.autoCommit(name);
    this.setRecs([{ k: "b/" + name, d: { ...b.d, del: true }, t: this.now(), by: s.mid }, ...this.locks(name).map((l) => ({ k: "l/" + name + "/" + l.target, d: null }))]);
    return true;
  }
  async do_protect(s, { name, on }) {
    this.need(s, 2, "\uBE0C\uB79C\uCE58 \uBCF4\uD638");
    if (!this.has(name)) fail("\uADF8 \uBE0C\uB79C\uCE58\uAC00 \uC5C6\uC5B4\uC694.");
    const b = this.repo.recs.get("b/" + name);
    this.rec("b/" + name, { ...b.d, protect: on === true }, b.by);
    return true;
  }
  async do_lock(s, { br, target, on, note }) {
    const r = this.need(s, 1, "\uC7A0\uADF8\uAE30");
    if (typeof target !== "string" || !LOCK.test(target)) fail("\uC7A0\uAE00 \uC218 \uC5C6\uB294 \uB300\uC0C1\uC774\uC5D0\uC694.");
    if (!this.has(br)) fail("\uADF8 \uBE0C\uB79C\uCE58\uAC00 \uC5C6\uC5B4\uC694.");
    const key = `l/${br}/${target}`, cur = this.repo.recs.get(key)?.d;
    if (!on) {
      if (!cur) return true;
      if (cur.by !== s.mid) this.need(s, 2, "\uB0A8\uC774 \uAC74 \uC7A0\uAE08 \uD480\uAE30");
      this.rec(key, null, s.mid);
      return true;
    }
    if (cur && cur.by !== s.mid) fail("\uC774\uBBF8 \uB2E4\uB978 \uC0AC\uB78C\uC774 \uC7A0\uAC14\uC5B4\uC694.");
    if (r.scope && !r.scope.objs.some((o) => target === "obj:" + o || target.startsWith(`blk:code:${o}#`))) fail(REASON.scope);
    if (!cur && this.locks(br).length >= 300) fail("\uC7A0\uADFC \uACF3\uC774 \uB108\uBB34 \uB9CE\uC544\uC694.");
    this.room(s);
    this.rec(key, { by: s.mid, t: this.now(), note: text(note, 60) }, s.mid);
    return true;
  }
  // L에 theirs 커밋을 합친다. 고를 것이 남으면 아무것도 바꾸지 않고 목록만 돌려준다. L은 방금 저장·커밋된 것이어야 한다(이름표가 모두 있음)
  // 한쪽만 바꾼 조각은 글을 볼 것도 없이 이름표로 정해지므로, 양쪽이 다 바꾼 조각만 불러와 합친다
  async mergeInto(L, theirs, picks, s) {
    const { mid } = s, bt = this.repo.tree(this.repo.lca(L.head, theirs)), tt = this.repo.tree(theirs), both = [], set = /* @__PURE__ */ new Map(), bl = /* @__PURE__ */ new Map(), conflicts = [];
    for (const k of /* @__PURE__ */ new Set([...bt.keys(), ...tt.keys()])) {
      const b = bt.get(k)?.[0] ?? null, m = tt.get(k)?.[0] ?? null, o = L.hs.get(k) ?? null;
      if (m === b || m === o) continue;
      if (o === b) {
        set.set(k, m && new Ref(m));
        if (m && tt.get(k)[1]) bl.set(k, new Ref(tt.get(k)[1]));
      } else both.push(k);
    }
    const len = await L.lengths(both.flatMap((k) => [bt.get(k)?.[0], tt.get(k)?.[0]]).filter(Boolean));
    let work = 0;
    for (const n2 of len.values()) work += n2;
    for (const k of both) work += L.units.n.get(k) || 0;
    this.io.cost(s, work);
    for (const k of both) {
      L.trim(this.limits.held);
      const e = tt.get(k), got = await this.repo.localBlobs([bt.get(k)?.[0], ...e || []].filter(Boolean)), B = got.get(bt.get(k)?.[0]), T = got.get(e?.[0]), tb = e && e[1] ? JSON.parse(got.get(e[1])) : null;
      await L.hold([k]);
      const r = import_merge3.default.mergeUnit(k, B, L.units.get(k), T, (id) => picks[k + "#" + id]), now = nn(L.units.get(k)), all = picks[k + "#*"];
      let v = nn(r.value);
      for (const id of r.conflicts) conflicts.push({ k, id, picked: picks[k + "#" + id] || null });
      if (v !== now && v !== T && v !== null && flawOf(k, now, v)) {
        if (!r.conflicts.includes("*")) conflicts.push({ k, id: "*", picked: all || null });
        if (!all) continue;
        v = all === "m" ? nn(T) : now;
      }
      if (v === now) continue;
      set.set(k, v);
      if (v === null) continue;
      if (v === T) {
        if (tb) bl.set(k, tb);
        continue;
      }
      const o = { ...L.bl.get(k) || {} };
      for (const [id, x] of Object.entries(tb || {})) if (!o[id] || id !== "*" && x[1] > o[id][1]) o[id] = x;
      if (import_merge3.default.isTree(k)) {
        const ids = import_merge3.default.ownIndex(k, v);
        for (const id of Object.keys(o)) if (id !== "*" && id !== "!" && !ids.has(id)) delete o[id];
      }
      bl.set(k, o);
    }
    if (conflicts.some((c) => !c.picked)) return conflicts;
    const added = [...set].filter(([k, v]) => v !== null && k.startsWith("var:") && !bt.has(k)).map((x) => x[0]), alive = /* @__PURE__ */ __name((id) => {
      const x = set.get("obj:" + id);
      return x === void 0 ? L.units.has("obj:" + id) : x !== null;
    }, "alive");
    for (let i = 0; i < added.length; i += 20) {
      const part = new Map(added.slice(i, i + 20).map((k) => [k, set.get(k)]));
      await this.text(part);
      for (const [k, v] of part) {
        let x = null;
        try {
          x = JSON.parse(v);
        } catch {
        }
        if (x && x.object && x.variableType !== "list" && !alive(String(x.object))) set.delete(k);
      }
    }
    if ([...set].some(([k, v]) => v === null && k.startsWith("obj:"))) await this.scan(L, [...L.units.keys()].filter((k) => k.startsWith("var:") && !bt.has(k) && !set.has(k)), (k, v) => {
      let x = null;
      try {
        x = JSON.parse(v);
      } catch {
      }
      if (x && x.object && x.variableType !== "list" && !alive(String(x.object))) set.set(k, null);
    });
    await this.normal(L, set, []);
    await this.measure(set);
    let n = L.size;
    for (const [k, v] of set) n += (v === null ? 0 : v.length) - (L.units.n.get(k) || 0);
    if (n > this.limits.project && n > L.size) fail(REASON.big);
    await this.checkLocks(mid, L, set);
    await this.write(L, set, bl, mid);
    return conflicts;
  }
  async measure(set) {
    const refs = [...set.values()].filter((v) => v instanceof Ref), len = await new ServerLive("", this.repo).lengths(refs.map((r) => r.h));
    for (const r of refs) {
      r.length = len.get(r.h) ?? fail("\uC791\uD488 \uC870\uAC01\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.");
    }
  }
  // set: 지금과 달라지는 조각들
  async checkLocks(mid, L, set) {
    const hit = /* @__PURE__ */ __name((l) => fail(`${this.role(l.by).name}\uB2D8\uC774 \uC7A0\uADFC \uBD80\uBD84\uC774 \uBC14\uB00C\uAC8C \uB3FC\uC694. \uC7A0\uAE08\uC744 \uD47C \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.`), "hit");
    for (const l of this.locks(L.br)) {
      if (l.by === mid) continue;
      const keys = l.target.startsWith("obj:") ? [l.target, "code:" + l.target.slice(4)] : l.target.startsWith("func:") ? [l.target] : [];
      if (keys.some((k) => set.has(k))) hit(l);
      const b = /^blk:(.+)#[^#]+$/.exec(l.target);
      if (!b || !set.has(b[1])) continue;
      const one = /* @__PURE__ */ new Map([[b[1], set.get(b[1])]]);
      await L.hold([b[1]]);
      await this.text(one);
      if (this.hitsBlockLock(mid, b[1], nn(L.units.get(b[1])), one.get(b[1]), [l])) hit(l);
    }
  }
  // 올린 사람 말고, 편집 권한이 있는 사람의 검토만 센다. 승인은 그때 본 커밋에만 통한다
  reviews(id, pr, head) {
    const out = { ok: [], no: [], stale: [] };
    for (const [k, r] of this.repo.recs) {
      if (!k.startsWith("v/" + id + "/") || !r.d || r.by === pr.by || this.role(r.by).level < 1) continue;
      if (r.d.v === "no") out.no.push(r.by);
      else if (r.d.v === "ok") (r.d.head === head ? out.ok : out.stale).push(r.by);
    }
    return out;
  }
  async do_merge(s, { from, to, picks, pr }) {
    const role = this.need(s, 1, "\uBCD1\uD569");
    if (role.scope) fail("\uB9E1\uC740 \uC624\uBE0C\uC81D\uD2B8\uB9CC \uACE0\uCE60 \uC218 \uC788\uB294 \uC0AC\uB78C\uC740 \uBCD1\uD569\uD560 \uC218 \uC5C6\uC5B4\uC694. PR\uC744 \uC62C\uB824 \uC8FC\uC138\uC694.");
    if (from === to) fail("\uAC19\uC740 \uBE0C\uB79C\uCE58\uC608\uC694.");
    this.room(s);
    const S = await this.liveOr(from), L = await this.liveOr(to);
    const P = pr ? this.pr(pr) : null;
    if (P && P.state !== "open") fail("\uC5F4\uB824 \uC788\uB294 PR\uC774 \uC544\uB2C8\uC5D0\uC694.");
    if (P && (P.from !== from || P.to !== to)) fail("PR\uC758 \uBE0C\uB79C\uCE58\uC640 \uB2EC\uB77C\uC694.");
    this.autoCommit(from);
    const theirs = S.head;
    if (role.level < 2) {
      if (!P && this.repo.recs.get("b/" + to)?.d.protect) fail(`'${to}'\uC740(\uB294) \uBCF4\uD638\uB41C \uBE0C\uB79C\uCE58\uB77C PR\uB85C\uB9CC \uD569\uCE60 \uC218 \uC788\uC5B4\uC694.`);
      if (P) {
        const want = this.repo.recs.get("s")?.d.approvals ?? 1, a = this.reviews(pr, P, theirs);
        if (a.no.length) fail("\uC218\uC815 \uC694\uCCAD\uC774 \uB0A8\uC544 \uC788\uC5B4\uC694.");
        if (a.ok.length < want) fail(`\uC2B9\uC778\uC774 ${want}\uBA85 \uD544\uC694\uD574\uC694(\uC9C0\uAE08 ${a.ok.length}\uBA85).${a.stale.length ? " \uC2B9\uC778 \uB4A4\uC5D0 \uC0C8\uB85C \uACE0\uCCD0\uC11C \uB2E4\uC2DC \uC2B9\uC778\uBC1B\uC544\uC57C \uD574\uC694." : ""}`);
      }
    }
    const close = /* @__PURE__ */ __name((c2) => P && this.rec("p/" + pr, { ...P, state: "merged", done: s.mid, at: this.now(), commit: c2 }, P.by), "close");
    if (this.repo.isAncestor(theirs, L.head)) {
      close(L.head);
      return { already: true };
    }
    this.autoCommit(to);
    const chosen = Object.entries(picks && typeof picks === "object" ? picks : {}).filter(([k, v]) => k !== "__proto__" && (v === "t" || v === "m"));
    const cf = await this.mergeInto(L, theirs, Object.fromEntries(chosen), s);
    if (cf.some((c2) => !c2.picked)) return { conflicts: cf, from: theirs, to: L.head };
    const c = this.commit(await this.live(to), { a: s.mid, n: role.name, m: P ? `PR \uBCD1\uD569: ${P.title}` : `'${from}' \uBCD1\uD569`, p2: theirs }, s);
    close(c.id);
    return { ok: true, commit: c.id };
  }
  // rescue: 작품이 안 열려서 되돌리는 것. 그때는 잠금을 풀 화면도 없으므로 관리자는 잠금과 상관없이 되돌린다
  async do_restore(s, { br, commit, objs, rescue }) {
    const role = this.need(s, 1, "\uB418\uB3CC\uB9AC\uAE30"), L = await this.liveOr(br);
    this.room(s);
    if (objs != null && !(Array.isArray(objs) && objs.length && objs.length <= 500 && objs.every((o) => typeof o === "string"))) fail("\uB418\uB3CC\uB9B4 \uC624\uBE0C\uC81D\uD2B8\uB97C \uACE8\uB77C \uC8FC\uC138\uC694.");
    if (role.level < 2 && this.repo.recs.get("b/" + br)?.d.protect) fail(REASON.protected);
    if (role.scope && !(objs && objs.every((o) => role.scope.objs.includes(o)))) fail(REASON.scope);
    const c = typeof commit === "string" && this.repo.commits.get(commit) || fail("\uADF8 \uCEE4\uBC0B\uC774 \uC5C6\uC5B4\uC694.");
    const tree = this.repo.tree(commit), keys = objs && new Set(objs.flatMap((id) => ["obj:" + id, "code:" + id]));
    if (objs && !objs.some((o) => tree.has("obj:" + o))) fail("\uADF8 \uCEE4\uBC0B\uC5D0\uB294 \uC774 \uC624\uBE0C\uC81D\uD2B8\uAC00 \uC5C6\uC5B4\uC694.");
    this.save(br);
    const set = /* @__PURE__ */ new Map(), bl = /* @__PURE__ */ new Map();
    for (const k of /* @__PURE__ */ new Set([...L.units.keys(), ...tree.keys()])) {
      const [h, b] = tree.get(k) || [null, 0];
      if (keys && !keys.has(k) || h === (L.hs.get(k) ?? null)) continue;
      set.set(k, h && new Ref(h));
      if (h && b) bl.set(k, new Ref(b));
    }
    if (keys) await this.normal(L, set, []);
    if (!set.size) fail("\uC9C0\uAE08 \uC791\uD488\uACFC \uAC19\uC544\uC694.");
    await this.measure(set);
    this.spend(s, 0);
    if (rescue !== true || role.level < 2) await this.checkLocks(s.mid, L, set);
    this.autoCommit(br);
    return this.commit(await this.write(L, set, bl, s.mid), { a: s.mid, n: role.name, m: `\uB418\uB3CC\uB9AC\uAE30: ${c.m.replace(/^(되돌리기: )+/, "").slice(0, 280)}${objs ? " (\uC624\uBE0C\uC81D\uD2B8\uB9CC)" : ""}` }, s).id;
  }
  async do_prOpen(s, { title, body, from, to }) {
    this.need(s, 1, "PR \uC62C\uB9AC\uAE30");
    this.room(s);
    if (from === to) fail("\uAC19\uC740 \uBE0C\uB79C\uCE58\uC608\uC694.");
    await this.liveOr(from);
    await this.liveOr(to);
    for (const [k, r] of this.repo.recs) if (k.startsWith("p/") && r.d.state === "open" && r.d.from === from && r.d.to === to) fail("\uAC19\uC740 \uBE0C\uB79C\uCE58\uB85C \uC774\uBBF8 \uC5F4\uB9B0 PR\uC774 \uC788\uC5B4\uC694.");
    if (this.count("p/") >= 2e3) fail("PR\uC774 \uB108\uBB34 \uB9CE\uC544\uC694.");
    this.autoCommit(from);
    if (this.repo.isAncestor(this.repo.headOf(from), this.repo.headOf(to))) fail("\uD569\uCE60 \uBCC0\uACBD\uC774 \uC5C6\uC5B4\uC694.");
    const id = import_util2.default.rid(6);
    this.rec("p/" + id, { title: text(title, 100) || `${from} \u2192 ${to}`, body: text(body, 4e3), from, to, by: s.mid, t: this.now(), state: "open" }, s.mid);
    return id;
  }
  pr(id) {
    return typeof id === "string" && ID.test(id) && this.repo.recs.get("p/" + id)?.d || fail("\uADF8 PR\uC774 \uC5C6\uC5B4\uC694.");
  }
  async do_prClose(s, { id }) {
    const p = this.pr(id);
    this.need(s, p.by === s.mid ? 1 : 2, "PR \uB2EB\uAE30");
    if (p.state !== "open") fail("\uC774\uBBF8 \uB2EB\uD614\uC5B4\uC694.");
    this.rec("p/" + id, { ...p, state: "closed", at: this.now() }, p.by);
    return true;
  }
  // head: 검토한 사람이 본 커밋. 보는 사이에 더 고쳐졌으면 승인하지 않는다(못 본 것을 승인하지 않게)
  async do_prReview(s, { id, v, head }) {
    this.need(s, 1, "\uAC80\uD1A0");
    const p = this.pr(id);
    if (p.state !== "open") fail("\uC774\uBBF8 \uB2EB\uD614\uC5B4\uC694.");
    if (p.by === s.mid) fail("\uB0B4\uAC00 \uC62C\uB9B0 PR\uC740 \uB2E4\uB978 \uC0AC\uB78C\uC774 \uAC80\uD1A0\uD574\uC57C \uD574\uC694.");
    this.room(s);
    await this.liveOr(p.from);
    this.autoCommit(p.from);
    if (v === "ok" && head !== this.repo.headOf(p.from)) fail("\uBCF4\uB294 \uC0AC\uC774\uC5D0 \uB0B4\uC6A9\uC774 \uBC14\uB00C\uC5C8\uC5B4\uC694. PR\uC744 \uB2E4\uC2DC \uC5F4\uC5B4 \uBCF8 \uB4A4 \uC2B9\uC778\uD574 \uC8FC\uC138\uC694.");
    this.rec(`v/${id}/${s.mid}`, { v: v === "ok" || v === "no" ? v : "none", head: this.repo.headOf(p.from), t: this.now() }, s.mid);
    return true;
  }
  async do_prComment(s, { id, text: t }) {
    this.pr(id);
    t = text(t, 2e3);
    if (!t) fail("\uB0B4\uC6A9\uC744 \uC801\uC5B4 \uC8FC\uC138\uC694.");
    if (this.count(`q/${id}/`) >= 500 || this.count("q/", (r) => r.by === s.mid) >= 1e3) fail("\uC758\uACAC\uC774 \uB108\uBB34 \uB9CE\uC544\uC694.");
    this.room(s);
    this.rec(`q/${id}/${import_util2.default.rid(6)}`, { text: t, t: this.now(), by: s.mid }, s.mid);
    return true;
  }
  // ── 팀원 ── 초대장과 기기 링크의 비밀(토큰)은 만든 사람에게 한 번만 주고, 서버에는 해시만 둔다
  //   k:열쇠해시 → { m 팀원, t }   t:토큰해시 → { i 초대장 } 또는 { m 팀원, keep, exp }   m:팀원 → { inv 들어올 때 쓴 초대장 }
  sec(k) {
    return this.repo.extra.get("x:" + k);
  }
  setSec(k, v) {
    if (v == null) this.repo.extra.delete("x:" + k);
    else this.repo.extra.set("x:" + k, v);
    this.repo.q.kv.set("x:" + k, v);
  }
  secs(pre, f = () => true) {
    const out = [];
    for (const [k, v] of this.repo.extra) if (k.startsWith("x:" + pre) && f(v)) out.push([k.slice(2), v]);
    return out;
  }
  scope(x) {
    if (x == null) return null;
    if (typeof x !== "object" || !Array.isArray(x.objs) || !x.objs.length || x.objs.length > 300 || !x.objs.every((o) => typeof o === "string" && o.length <= 100)) fail("\uB9E1\uAE38 \uC624\uBE0C\uC81D\uD2B8\uB97C \uACE8\uB77C \uC8FC\uC138\uC694.");
    return { objs: [...new Set(x.objs)] };
  }
  invOk(d) {
    return !!d && !d.off && d.exp > this.now() && d.used < d.max;
  }
  async do_invite(s, { role, scope, days, max }) {
    this.need(s, 2, "\uCD08\uB300\uC7A5 \uB9CC\uB4E4\uAE30");
    this.room(s);
    if (role !== "viewer" && role !== "editor") fail("\uCD08\uB300\uC7A5\uC73C\uB85C\uB294 \uBCF4\uAE30\uB098 \uD3B8\uC9D1 \uAD8C\uD55C\uB9CC \uC904 \uC218 \uC788\uC5B4\uC694.");
    scope = role === "editor" ? this.scope(scope) : null;
    days = Math.min(30, Math.max(1, Math.floor(+days) || 7));
    max = Math.min(this.limits.members, Math.max(1, Math.floor(+max) || 40));
    if (this.count("i/", (r) => this.invOk(r.d)) >= 50) fail("\uC4F8 \uC218 \uC788\uB294 \uCD08\uB300\uC7A5\uC774 \uB108\uBB34 \uB9CE\uC544\uC694. \uC548 \uC4F0\uB294 \uAC83\uC744 \uC5C6\uC560 \uC8FC\uC138\uC694.");
    const done = [...this.repo.recs.values()].filter((r) => r.k.startsWith("i/") && !this.invOk(r.d)).sort((a, b) => b.t - a.t).slice(50).map((r) => r.k.slice(2));
    for (const [k] of this.secs("t:", (v) => v.i && done.includes(v.i))) this.setSec(k, null);
    const id = import_util2.default.rid(6), token = import_ident.default.newToken(), t = this.now();
    this.setSec("t:" + import_ident.default.tokenHash(token), { i: id });
    this.setRecs([{ k: "i/" + id, d: { role, scope, t, exp: t + days * DAY, max, used: 0, by: s.mid }, t, by: s.mid }, ...done.map((x) => ({ k: "i/" + x, d: null }))]);
    return { id, token };
  }
  offInvites(ids) {
    for (const [k] of this.secs("t:", (v) => v.i && ids.includes(v.i))) this.setSec(k, null);
    return ids.map((id) => this.repo.recs.get("i/" + id)).filter((r) => r && !r.d.off).map((r) => ({ ...r, d: { ...r.d, off: true } }));
  }
  async do_revoke(s, { id }) {
    this.need(s, 2, "\uCD08\uB300\uC7A5 \uC5C6\uC560\uAE30");
    if (typeof id !== "string" || !this.repo.recs.has("i/" + id)) fail("\uADF8 \uCD08\uB300\uC7A5\uC774 \uC5C6\uC5B4\uC694.");
    this.setRecs(this.offInvites([id]));
    return true;
  }
  async do_setApprovals(s, { n }) {
    this.need(s, 2, "\uC2B9\uC778 \uC218 \uBC14\uAFB8\uAE30");
    if (!Number.isInteger(n) || n < 0 || n > 20) fail("\uC2B9\uC778 \uC218\uAC00 \uB9DE\uC9C0 \uC54A\uC544\uC694.");
    this.rec("s", { approvals: n }, s.mid);
    return true;
  }
  async do_setRole(s, { mid, role, scope }) {
    const me = this.need(s, 2, "\uAD8C\uD55C \uBC14\uAFB8\uAE30"), m = typeof mid === "string" && this.repo.recs.get("m/" + mid) || fail("\uADF8 \uD300\uC6D0\uC774 \uC5C6\uC5B4\uC694."), was = this.role(mid);
    if (mid === s.mid) fail("\uB0B4 \uAD8C\uD55C\uC740 \uB0B4\uAC00 \uBC14\uAFC0 \uC218 \uC5C6\uC5B4\uC694.");
    if (was.role === "owner") fail("\uD300\uC7A5\uC758 \uAD8C\uD55C\uC740 \uBC14\uAFC0 \uC218 \uC5C6\uC5B4\uC694.");
    if (!["none", "viewer", "editor", "admin"].includes(role)) fail("\uBAA8\uB974\uB294 \uAD8C\uD55C\uC774\uC5D0\uC694.");
    if (me.level < 3 && (was.level >= 2 || LEVEL[role] >= 2)) fail("\uAD00\uB9AC\uC790\uB97C \uC815\uD558\uAC70\uB098 \uBC14\uAFB8\uB294 \uAC83\uC740 \uD300\uC7A5\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694.");
    const list = [{ ...m, d: { ...m.d, role, scope: role === "editor" ? this.scope(scope) : null }, t: this.now(), by: s.mid }], off = /* @__PURE__ */ new Set();
    if (role === "none" && this.sec("m:" + mid)?.inv) off.add(this.sec("m:" + mid).inv);
    if (LEVEL[role] < 2) {
      for (const r of this.repo.recs.values()) if (r.k.startsWith("i/") && r.d.by === mid) off.add(r.k.slice(2));
    }
    list.push(...this.offInvites([...off]));
    if (role === "none") {
      for (const [k] of this.secs("t:", (v) => v.m === mid)) this.setSec(k, null);
      for (const [k, r] of this.repo.recs) if (k.startsWith("l/") && r.d.by === mid) list.push({ k, d: null });
    }
    this.setRecs(list);
    for (const o of this.io.sessions()) if (o.mid === mid) {
      this.io.set(o, { lv: LEVEL[role] });
      if (LEVEL[role] >= 2) this.io.send(o, { t: "recs", list: [...this.repo.recs.values()].filter((r) => r.k.startsWith("i/")) });
    }
    if (role === "none") this.io.kick((o) => o.mid === mid, 4003);
    return { off: list.filter((r) => r.k.startsWith("i/")).length };
  }
  // 내 다른 기기를 잇는 링크: 한 번만, 10분 동안. keep이면 브라우저를 잃었을 때 쓸 복구 링크(한 번만, 기한 없음, 새로 만들면 옛것은 무효)
  async do_device(s, { keep }) {
    const token = import_ident.default.newToken();
    keep = keep === true;
    for (const [k] of this.secs("t:", (v) => v.m === s.mid && v.keep === keep)) this.setSec(k, null);
    this.setSec("t:" + import_ident.default.tokenHash(token), { m: s.mid, keep, exp: keep ? null : this.now() + 6e5 });
    return { token };
  }
  async do_devices(s, { drop }) {
    if (drop === true) {
      for (const [k] of [...this.secs("k:", (v) => v.m === s.mid), ...this.secs("t:", (v) => v.m === s.mid)]) if (k !== "k:" + s.key) this.setSec(k, null);
      this.io.kick((o) => o.mid === s.mid && o.key !== s.key, 4010);
    }
    return { n: this.secs("k:", (v) => v.m === s.mid).length, keep: this.secs("t:", (v) => v.m === s.mid && v.keep).length > 0 };
  }
  async do_delTeam(s, { name }) {
    this.need(s, 3, "\uD300 \uC9C0\uC6B0\uAE30");
    if (name !== this.repo.extra.get("team").name) fail("\uD300 \uC774\uB984\uC774 \uB9DE\uC9C0 \uC54A\uC544\uC694.");
    await this.io.erase();
    return true;
  }
  // 남과 같은 이름(모양만 다른 글자·띄어쓰기 포함)으로 그 사람인 척하지 못하게 뒤에 번호를 붙인다
  freeName(name, mid) {
    const key = /* @__PURE__ */ __name((x) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, ""), "key"), used = new Set([...this.roster.values()].filter((m) => m.mid !== mid && m.level >= 0).map((m) => key(m.name)));
    name = import_ident.default.cleanName(name);
    for (let i = 2, n = name; ; i++) {
      if (!used.has(key(n))) return n;
      n = import_ident.default.cleanName(name, "\uD300\uC6D0", 16) + " " + i;
    }
  }
  // 본인 확인이 끝난 열쇠가 이 팀의 누구인지. 처음이면 초대장이나 기기 링크로 새로 들인다. 못 들어가면 닫힘 번호
  enter(keyHash, token, name) {
    const known = this.sec("k:" + keyHash), now = this.now();
    if (known) {
      const m = this.repo.recs.get("m/" + known.m);
      if (!m || this.role(known.m).level < 0) return 4003;
      const nm = name && this.freeName(name, known.m);
      if (nm && m.d.name !== nm) this.setRecs([{ ...m, d: { ...m.d, name: nm }, t: now }]);
      return known.m;
    }
    if (!token) return 4002;
    const key = "t:" + import_ident.default.tokenHash(token), x = this.sec(key);
    if (!x) return 4006;
    if (x.m) {
      if (x.exp && x.exp < now) {
        this.setSec(key, null);
        return 4006;
      }
      if (this.role(x.m).level < 0) return 4003;
      const had = this.secs("k:", (v) => v.m === x.m).sort((a, b) => a[1].t - b[1].t);
      if (had.length >= 8) this.setSec(had[0][0], null);
      this.setSec(key, null);
      this.setSec("k:" + keyHash, { m: x.m, t: now });
      return x.m;
    }
    const inv = this.repo.recs.get("i/" + x.i);
    if (!inv || !this.invOk(inv.d)) return 4006;
    if ([...this.roster.values()].filter((m) => m.level >= 0).length >= this.limits.members || this.roster.size >= this.limits.members * 3) return 4007;
    const mid = import_util2.default.rid(8);
    this.setSec("k:" + keyHash, { m: mid, t: now });
    this.setSec("m:" + mid, { inv: x.i });
    this.setRecs([{ k: "m/" + mid, d: { name: this.freeName(name, mid), role: inv.d.role, scope: inv.d.scope || null, first: now }, t: now, by: mid }, { ...inv, d: { ...inv.d, used: inv.d.used + 1 } }]);
    return mid;
  }
};

// src/gate.js
var GATE = { ip: 150, make: 30, team: 600, ask: 10, most: 2e4, ban: 6e5 };
function near(ip) {
  if (!ip.includes(":")) return ip;
  const [a, b] = ip.toLowerCase().split("::"), head = a ? a.split(":") : [], tail = b ? b.split(":") : [];
  const all = b === void 0 ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
__name(near, "near");
var Gate = class {
  static {
    __name(this, "Gate");
  }
  constructor({ now = Date.now, max = {} } = {}) {
    Object.assign(this, { now, max: { ...GATE, ...max } });
    this.n = /* @__PURE__ */ new Map();
    this.at = 0;
    this.yes = /* @__PURE__ */ new Set();
    this.no = /* @__PURE__ */ new Set();
    this.banned = /* @__PURE__ */ new Map();
    this.loading = null;
    this.gen = 0;
    this.got = 0;
  }
  roll() {
    const t = this.now();
    if (Math.abs(t - this.at) > 6e4) {
      this.n.clear();
      this.no.clear();
      this.at = t;
    }
  }
  // 1분에 max번까지. 기억이 꽉 차면 처음 보는 것은 세지 않고 들여보낸다(막으면 공격이 모두를 막는 셈이 된다)
  hit(key, max) {
    this.roll();
    const n = (this.n.get(key) || 0) + 1;
    if (n > 1 || this.n.size < this.max.most) this.n.set(key, n);
    return n <= max;
  }
  ban(ip) {
    if (this.banned.size >= this.max.most) this.banned.clear();
    this.banned.set(ip, this.now() + this.max.ban);
  }
  isBanned(ip) {
    const until = this.banned.get(ip);
    if (until === void 0) return false;
    if (this.now() < until) return true;
    this.banned.delete(ip);
    return false;
  }
  // 이 번호의 팀이 있는가: true 있음, false 없음, null 잠시 뒤 다시.  load(): 만든 팀 번호 모두(팀 명부)
  // 처음 보는 번호는 팀 서버에 묻지 않고 명부를 다시 읽어 안다. 명부는 1분에 몇 번만 읽으므로, 번호를 아무리 지어내 쏟아부어도 팀 서버는 하나도 깨지 않는다
  async may(id, load) {
    if (this.yes.has(id)) return true;
    this.roll();
    if (this.no.has(id)) return false;
    const mine = this.gen;
    for (; ; ) {
      if (!this.loading) {
        if (!this.hit("ask", this.max.ask)) return null;
        const g = ++this.gen;
        this.loading = Promise.resolve().then(load).then((ids) => {
          this.yes = new Set(ids);
          this.got = g;
        }).finally(() => {
          this.loading = null;
        });
      }
      try {
        await this.loading;
      } catch {
        return null;
      }
      if (this.yes.has(id)) return true;
      if (this.got > mine) {
        if (this.no.size < this.max.most) this.no.add(id);
        return false;
      }
    }
  }
  // 팀을 만들었거나(true) 지웠다(false)
  learn(id, is) {
    if (is) {
      this.no.delete(id);
      this.yes.add(id);
      return;
    }
    this.yes.delete(id);
    if (this.no.size < this.max.most) this.no.add(id);
  }
};

// src/meter.js
var DAY2 = 864e5;
var PART = 500;
var Meter = class {
  static {
    __name(this, "Meter");
  }
  constructor(store, { now, most, luck = Math.random }) {
    Object.assign(this, { store, now, most, luck });
  }
  get day() {
    const d = Math.floor(this.now() / DAY2);
    if (!this.v) {
      try {
        this.v = this.store.exists() && this.store.get("day") || null;
      } catch {
      }
    }
    if (!this.v || this.v.d !== d) this.v = { d, q: 0, t: 0, r: 0, w: 0 };
    return this.v;
  }
  // step보다 작은 것은 n/step의 확률로 step만큼 센다(맞는 값의 평균이 실제 값과 같다)
  some(n, step) {
    return n >= step ? n : this.luck() < n / step ? step : 0;
  }
  keep() {
    try {
      if (this.store.exists()) this.store.put("day", this.v);
    } catch {
    }
  }
  add(k, n) {
    if (!(n > 0)) return;
    const v = this.day, more = this.some(n, this.most[k] / PART);
    if (!more) return;
    v[k] += more;
    this.keep();
  }
  // 팀원 id가 오늘 시킨 일에 n을 더하고 합을 돌려준다
  who(id, n, step) {
    const v = this.day, more = n > 0 ? this.some(n, step) : 0;
    if (more) {
      (v.who ??= {})[id] = (v.who[id] || 0) + more;
      this.keep();
    }
    return v.who?.[id] || 0;
  }
  // 네 가지 가운데 가장 많이 쓴 것이 하루 한도의 얼마인가(1이면 다 씀)
  get part() {
    const v = this.day;
    return Math.max(...["q", "t", "r", "w"].map((k) => v[k] / this.most[k]));
  }
};

// src/room.js
var LIMITS = { members: 100, conns: 200, project: 4e7, unit: import_repo3.default.UNIT, units: 8e3, team: 4e8, commits: 2e4, entries: 1e6, recs: 3e6, rows: 1e5, q: 1e5, t: 101562, r: 5e6, share: 0.6, one: 0.1, journal: 400, old: 6e6, mem: 12e6, held: 6e6, heavy: 6e6, bulk: 15e5, msg: 12e6 };
var RATE = { all: [30, 600], cur: [5, 20], where: [5, 20], chat: [0.5, 6], put: [8, 40], ask: [30, 200], heavy: [2, 25] };
var STRIKES = 100;
var STRIKE_MS = 6e5;
var CHAT_MAX = 300;
var CHAT_KEEP = 50;
var LIGHT = /* @__PURE__ */ new Set(["commits", "blobs", "up", "lock"]);
var BULKY = 2e5;
var AIR = 12e6;
var AIR_ALL = 36e6;
var AIR_MS = 9e4;
var SLOW = 6e6;
var INN = 24e6;
var WORK = [5e6, 3e7];
var LINE = 60;
var AUTH_MS = 15e3;
var DEAD_MS = 15e4;
var DAY3 = 864e5;
var Room = class {
  static {
    __name(this, "Room");
  }
  // conns(): 지금 이어진 연결 모두. 연결은 { att, setAtt(값), send(글), close(번호), seen() → 마지막으로 살아 있던 때 }
  // att: 본인 확인 전 { s: 0, n 문제, h 서버 주소, at }, 뒤 { s: 1, sid, mid, cid, key, lv, br, where } — 서버가 잠들었다 깨어도 남는다
  // only(): 이 서버에 팀이 이 팀뿐인가
  constructor({ team: team2, store, conns, erase, only = /* @__PURE__ */ __name(async () => false, "only"), limits = {}, now = Date.now, log: log2 = /* @__PURE__ */ __name(() => {
  }, "log"), luck }) {
    Object.assign(this, { team: team2, store, conns, now, log: log2, only, onErase: erase, limits: { ...LIMITS, ...limits } });
    const { q, t, r, rows: w } = this.limits;
    this.meter = new Meter(store, { now, luck, most: { q, t, r, w } });
    this.seen = { r: 0, w: 0 };
    this.inside = 0;
    this.pend = [];
    this.out = [];
    this.at = 0;
    this.ips = /* @__PURE__ */ new Map();
    this.ipT = 0;
    this.bad = /* @__PURE__ */ new Map();
    this.badT = 0;
    this.paced = 1;
    this.air = 0;
    this.inn = 0;
    this.reading = 0;
    this.waits = [];
    this.debts = /* @__PURE__ */ new Map();
  }
  list() {
    return this.conns().filter((c) => c.att && c.att.s === 1).map((c) => ({ ...c.att, conn: c }));
  }
  // ── 오늘 쓴 양 ──
  // 요금이 매겨지는 것만 센다. 시간은 일을 하고 있거나 타이머가 남아 잠들지 못한 동안만(잠들 수 있는 채로 쉬는 시간은 무료)
  tick(q = 0) {
    const t = this.now(), { meter: m, store: s, seen } = this;
    if (q) m.add("q", q);
    if (this.awake) m.add("t", Math.min(120, (t - this.tickAt) / 1e3));
    this.tickAt = t;
    this.awake = !!(this.inside > 0 || this.timer || this.going || this.air > 0);
    const r = s.reads - seen.r, w = s.rows - seen.w;
    seen.r = s.reads;
    seen.w = s.rows;
    m.add("r", r);
    m.add("w", w);
    const k = this.pace();
    if (k !== this.paced && !this.dead) {
      this.paced = k;
      const text2 = JSON.stringify({ t: "pace", k });
      for (const s2 of this.list()) this.now_(s2.conn, text2);
    }
    if (!this.dead && !this.closing && this.freeDay !== m.day.d && m.part >= this.limits.share) {
      this.closing = true;
      this.shut().catch((e) => this.log("\uD558\uB8E8 \uBAAB", e));
    }
  }
  // 커서를 얼마나 덜 보낼지: 오늘 쓴 요청·시간이 몫의 40%를 넘으면 세 배 드물게(3), 70%를 넘으면 안 보냄(0)
  pace() {
    const { q, t, share } = this.limits, v = this.meter.day, mine = Number.isFinite(share) && this.freeDay !== v.d ? share : 1, used = Math.max(v.q / q, v.t / t) / mine;
    return used < 0.4 ? 1 : used < 0.7 ? 3 : 0;
  }
  // 이 팀의 하루 몫을 다 썼다: 들어온 편집을 저장하고 모두 끊는다. 서버에 이 팀뿐이면 나눌 상대가 없으므로 그대로 둔다
  async shut() {
    if (await this.only().catch(() => false)) {
      this.freeDay = this.meter.day.d;
      this.closing = false;
      return;
    }
    if (this.host) {
      let t;
      await Promise.race([this.host.run(() => {
      }).then(() => this.drain(true)), new Promise((go) => {
        t = setTimeout(go, 5e3);
      })]).catch(() => {
      });
      clearTimeout(t);
    }
    if (!this.dead) this.end(4014);
  }
  // 한 사람이 오늘 시킨 일: 보낸 말 하나에 1, 달라고 한 조각·커밋 하나에 0.5. 확장을 고쳐 쏟아붓는 팀원 하나가 팀의 하루 몫을 다 쓰지 못하게 한다.
  // 하루 기록에 적으므로 서버가 잠들었다 깨도(말을 몰아 보내고 쉬기를 되풀이해도) 지워지지 않는다
  spoke(mid, n = 0) {
    const max = this.limits.q * 20 * this.limits.one;
    return this.meter.who(mid, n, Math.max(1, Math.floor(max / 100))) <= max;
  }
  // 관리 명령(server/teams.mjs)에 보여 줄 것. 작품은 읽지 않는다
  stat() {
    if (!this.store.exists()) return null;
    const team2 = this.store.get("team") || {}, gc = this.store.get("gc");
    return { name: team2.name || "", made: team2.t || 0, last: Math.max(team2.t || 0, Array.isArray(gc) ? gc[0] : gc || 0), people: this.store.count("r:m/"), now: this.list().length, size: this.store.size(), part: this.meter.part };
  }
  // ── 저장소 ──
  create({ pub, name, teamName }) {
    if (this.store.exists()) throw new Error("\uC774\uBBF8 \uC788\uB294 \uD300");
    const mid = import_util3.default.rid(8), t = this.now();
    this.store.init();
    const kv = /* @__PURE__ */ new Map([["team", { name: import_ident2.default.cleanName(teamName, "\uD300", 30), t, id: this.team }], ["x:k:" + import_util3.default.sha(pub, 64), { m: mid, t }], ["r:m/" + mid, { k: "m/" + mid, t, by: mid, d: { name: import_ident2.default.cleanName(name), role: "owner", scope: null, first: t } }], ["r:s", { k: "s", t, by: mid, d: { approvals: 1 } }]]);
    this.store.write([], { c: /* @__PURE__ */ new Map(), kv }, null, false);
  }
  // 만들기만 하고 첫 작품을 안 올린 팀인가. 'later': 지금 누가 들어와 있어 아직 모름
  async unused() {
    return !this.store.exists() ? "empty" : (await this.load()).repo.branches().length ? "used" : this.list().length ? "later" : "empty";
  }
  load() {
    if (!this.loading) this.loading = (async () => {
      const repo = await new import_repo3.default.Repo(this.store, { manual: true, limit: this.limits.mem, log: this.log }).open();
      const host = new Host({
        repo,
        limits: this.limits,
        now: this.now,
        log: this.log,
        io: {
          sessions: /* @__PURE__ */ __name(() => this.list(), "sessions"),
          send: /* @__PURE__ */ __name((s, msg) => {
            this.send(s.conn, msg);
            if (msg.t === "redo") this.owe(s.conn);
          }, "send"),
          all: /* @__PURE__ */ __name((msg, f) => {
            let text2 = null;
            for (const s of this.list()) if (f(s)) {
              this.send(s.conn, text2 ??= JSON.stringify(msg));
              if (msg.t === "redo") this.owe(s.conn);
            }
          }, "all"),
          set: /* @__PURE__ */ __name((s, o) => {
            Object.assign(s, o);
            s.conn.setAtt({ ...s.conn.att, ...o });
          }, "set"),
          journal: /* @__PURE__ */ __name((e) => {
            this.pend.push(e);
          }, "journal"),
          kick: /* @__PURE__ */ __name((f, code) => {
            for (const s of this.list()) if (f(s)) this.drop(s.conn, code);
          }, "kick"),
          erase: /* @__PURE__ */ __name(() => this.erase(), "erase"),
          full: /* @__PURE__ */ __name(() => this.store.size() > this.limits.team, "full"),
          done: /* @__PURE__ */ __name(() => this.kick(), "done"),
          drain: /* @__PURE__ */ __name(() => this.drain(), "drain"),
          cost: /* @__PURE__ */ __name((s, n) => this.charge(s.mid, n), "cost")
        }
      });
      host.replay(repo.journal);
      repo.journal = null;
      this.repo = repo;
      this.host = host;
      return host;
    })();
    return this.loading;
  }
  // 하루에 쓸 수 있는 줄이 정해져 있어, 앞에 쓴 뒤 이만큼 지나기 전에 온 편집은 모았다가 한 번에 쓴다(그만큼 남에게 조금 늦게 보인다).
  // 조용하다가 온 편집은 기다리지 않는다. 여덟 명까지는 0.25초, 스무 명부터는 0.6초이고(39명이 쉬지 않고 고칠 때 줄 한도가 요청 한도보다 늦게 차는 만큼), 많이 쓴 날은 더 모은다
  gap() {
    const used = this.meter.day.w / this.limits.rows;
    return used < 0.2 ? Math.min(600, Math.max(250, this.conns().length * 30)) : used < 0.5 ? 2e3 : used < 0.8 ? 4e3 : 8e3;
  }
  busy() {
    return this.pend.length > 0 || this.out.length > 0 || !!(this.repo && this.repo.pending());
  }
  kick() {
    if (this.dead || this.going || !this.busy()) return;
    const t = this.now();
    if (this.at > t) this.at = 0;
    const wait = this.at + this.gap() - t;
    if (wait > 0) {
      if (!this.timer) this.timer = setTimeout(() => {
        this.tick();
        this.timer = null;
        this.kick();
      }, wait);
      return;
    }
    this.flush();
  }
  // 모아 둔 것을 한 거래로 쓰고, 그다음에야 기다리던 말을 내보낸다
  flush() {
    this.going = true;
    this.at = this.now();
    this.wrote = new Promise((ok) => {
      this.written = ok;
    });
    try {
      let text2 = this.pend.length ? JSON.stringify(this.pend) : null;
      if (text2 && text2.length > 3e5) for (const br of new Set(this.pend.map((e) => e.br))) this.host.save(br);
      const count = this.pend.length, reset = this.reset === true, q = this.repo.take(), out = this.out;
      const need = this.pend.filter((e) => e.s > (q.kv.get("w:" + e.br)?.s || 0));
      this.pend = [];
      this.out = [];
      this.reset = false;
      if (need.length !== count) text2 = need.length ? JSON.stringify(need) : null;
      const end = /* @__PURE__ */ __name((blobs) => {
        if (this.dead) return;
        this.store.write(blobs, q, text2, reset);
        this.repo.going = null;
        this.going = false;
        if (reset) {
          this.logged = 0;
          this.compacting = false;
        } else this.logged = (this.logged || 0) + (text2 ? text2.length : 0);
        for (const [c, t, u] of out) this.now_(c, t, u);
        this.written();
        this.tick();
        if (!this.compacting && (this.store.slot > this.limits.journal || this.logged > 4e6)) {
          this.compacting = true;
          this.host.run(async () => {
            await this.host.compact();
            this.reset = true;
          }).catch((e) => this.crash(e));
          if (this.tight()) this.tidy(this.host);
        }
        this.kick();
      }, "end");
      if (q.b.size) this.store.pack(q.b).then(end).catch((e) => this.crash(e));
      else end([]);
    } catch (e) {
      this.crash(e);
    }
  }
  // 지금까지 모은 것을 간격을 기다리지 않고 바로 쓴다. 큰 글을 여러 개 받을 때 기억에 쌓이지 않게
  // all: 아직 안 나간 편집과 답까지 모두
  async drain(all = false) {
    while (!this.dead && (this.going || (all ? this.busy() : this.repo.pending()))) {
      if (!this.going) {
        clearTimeout(this.timer);
        this.timer = null;
        this.flush();
      }
      await this.wrote;
    }
    if (this.dead) throw new Refuse("\uB2E4\uC2DC \uC774\uC5B4\uC9C0\uB294 \uC911\uC774\uC5D0\uC694.");
  }
  // 저장에 실패하면(하루 한도, 공간) 기억에 있는 것을 믿을 수 없다. 모두 끊고 저장된 데서 다시 시작한다.
  // 아직 답을 못 받은 편집은 보낸 사람이 갖고 있다가 다시 보낸다
  crash(e) {
    if (this.dead) return;
    this.log("\uC800\uC7A5 \uC2E4\uD328", e);
    this.end(4013);
  }
  end(code) {
    this.dead = true;
    if (this.host) this.host.stopped = true;
    if (this.written) this.written();
    this.wake();
    clearTimeout(this.timer);
    for (const c of this.conns()) this.drop(c, code);
  }
  async erase() {
    await this.onErase();
    setTimeout(() => this.end(4004), 200);
  }
  // ── 보내기 ──
  now_(conn, text2, upd = false) {
    if (upd && (conn.behind ||= this.air > SLOW && (conn.airN || 0) > SLOW / Math.max(1, this.conns().length))) return;
    try {
      conn.send(text2);
      if (!conn.att || conn.att.s !== 1) return;
      conn.sent = (conn.sent || 0) + text2.length;
      if (conn.sent < BULKY) return;
      const n = import_util3.default.rid(6), len = conn.sent;
      conn.sent = 0;
      (conn.air ??= /* @__PURE__ */ new Map()).set(n, len);
      this.air += len;
      conn.airN = (conn.airN || 0) + len;
      conn.airT ??= setTimeout(() => this.drop(conn, 4029), AIR_MS);
      conn.send(JSON.stringify({ t: "ok", n }));
      if (conn.air.size > 1 && conn.airN > AIR) this.drop(conn, 4029);
      else if (this.air > AIR_ALL) this.drop(this.list().map((s) => s.conn).sort((a, b) => (b.airN || 0) - (a.airN || 0))[0], 4029);
    } catch {
    }
  }
  landed(conn, n) {
    const len = conn.air && conn.air.get(n);
    if (!len) return;
    conn.air.delete(n);
    this.air -= len;
    conn.airN -= len;
    clearTimeout(conn.airT);
    conn.airT = conn.air.size ? setTimeout(() => this.drop(conn, 4029), AIR_MS) : void 0;
    this.wake();
    if (conn.behind && !conn.air.size && conn.att.s === 1) {
      conn.behind = false;
      if (conn.att.br) {
        this.send(conn, { t: "redo", br: conn.att.br });
        this.owe(conn);
      }
    }
  }
  forget(conn) {
    for (const n of [...(conn.air || /* @__PURE__ */ new Map()).keys()]) this.landed(conn, n);
  }
  wake() {
    for (const go of this.waits.splice(0)) go();
  }
  // 조각이나 커밋을 읽어 준다. 한 사람에게는 앞의 것이 다 간 다음에, 모두 합쳐 한꺼번에 넷까지만
  async read(conn, f) {
    await this.rest(conn);
    while (this.reading >= 4 || this.air > AIR || conn.reading || conn.air && conn.air.size) {
      if (this.dead || conn.att.s !== 1) return;
      await new Promise((go) => this.waits.push(go));
    }
    this.reading++;
    conn.reading = true;
    try {
      return await f();
    } finally {
      this.reading--;
      conn.reading = false;
      this.wake();
    }
  }
  // 아직 저장되지 않은 것이 있으면 그 뒤에 보낸다
  send(conn, msg) {
    const str = typeof msg === "string", text2 = str ? msg : JSON.stringify(msg), upd = str ? msg.startsWith('{"t":"upd"') : msg.t === "upd";
    if (this.going || this.busy()) this.out.push([conn, text2, upd]);
    else this.now_(conn, text2, upd);
  }
  // 까닭을 말로 먼저 보내고 끊는다. 닫힘 번호는 브라우저가 몇 초 늦게 알려 주거나, 중간에서 사라질 수 있다
  drop(conn, code) {
    conn.setAtt({ s: 9 });
    this.forget(conn);
    this.now_(conn, JSON.stringify({ t: "bye", c: code }));
    try {
      conn.close(code);
    } catch {
    }
  }
  // ── 들어오기 ──
  // 같은 주소에서 1분에 몇 번까지. 학교처럼 한 주소를 여럿이 쓰는 곳이 있어 넉넉하다. 주소는 기억에 1분만 두고 어디에도 적지 않는다
  here() {
    try {
      return this.store.exists();
    } catch {
      return true;
    }
  }
  // 읽지 못하면 open이 까닭을 알려 준다
  // 본인 확인에 실패한 연결의 주소에 벌점을 준다. 주소는 연결과 함께 기억에만 있고 어디에도 적지 않는다
  strike(conn, n) {
    const ip = conn.ip;
    if (ip === void 0) return;
    conn.ip = void 0;
    const t = this.now();
    if (Math.abs(t - this.badT) > STRIKE_MS) {
      this.bad.clear();
      this.badT = t;
    }
    if (this.bad.size < 5e3 || this.bad.has(ip)) this.bad.set(ip, (this.bad.get(ip) || 0) + n);
  }
  // 못 들어오는 까닭을 알리고 끊는다
  refuse(conn, code, n = 1) {
    this.strike(conn, n);
    this.drop(conn, code);
  }
  // true: 받음, 'ban': 본인 확인에 거듭 실패한 주소, false: 지금은 안 받음
  admit(from) {
    const t = this.now(), ip = near(from);
    if (Math.abs(t - this.ipT) > 6e4) {
      this.ips.clear();
      this.ipT = t;
    }
    if (Math.abs(t - this.badT) <= STRIKE_MS && this.bad.get(ip) >= STRIKES) return "ban";
    const n = (this.ips.get(ip) || 0) + 1;
    if (this.ips.size < 5e3 || n > 1) this.ips.set(ip, n);
    if (n > 150) return false;
    const all = this.conns(), wait = all.filter((c) => c.att && c.att.s === 0).sort((a, b) => a.att.at - b.att.at);
    while (wait.length && (wait.length >= 60 || Math.abs(t - wait[0].att.at) > AUTH_MS)) this.refuse(wait.shift(), 4029);
    return all.length < this.limits.conns + 60;
  }
  open(conn, host, from) {
    this.tick(1);
    const n = import_util3.default.rid(24);
    if (from !== void 0) conn.ip = near(from);
    conn.setAtt({ s: 0, n, h: host, tm: this.team, at: this.now() });
    try {
      if (!this.store.exists()) {
        this.drop(conn, 4004);
        return;
      }
    } catch (e) {
      this.log("\uC800\uC7A5\uC18C \uC5F4\uAE30", e);
      this.drop(conn, 4013);
      return;
    }
    this.now_(conn, JSON.stringify({ t: "hi", v: import_ident2.default.PROTOCOL, n }));
  }
  async auth(conn, m) {
    const { n, h, tm } = conn.att;
    conn.setAtt({ s: 2, at: this.now() });
    if (!m || m.t !== "auth" || m.v !== import_ident2.default.PROTOCOL) return this.refuse(conn, 4009, 5);
    const token = m.k == null ? null : m.k, cid = typeof m.cid === "string" && /^[0-9a-f]{12}$/.test(m.cid) ? m.cid : null;
    if (!cid || typeof m.pub !== "string" || token !== null && (typeof token !== "string" || !import_ident2.default.TOKEN.test(token))) return this.refuse(conn, 4001, 5);
    if (!await import_ident2.default.verify(m.pub, m.sig, import_ident2.default.authText({ host: h, team: tm, nonce: n, pub: m.pub, token }))) return this.refuse(conn, 4001, 5);
    const key = import_util3.default.sha(m.pub, 64);
    if (!this.loading && !this.store.get("x:k:" + key) && !(token && this.store.get("x:t:" + import_ident2.default.tokenHash(token)))) return this.refuse(conn, token ? 4006 : 4002);
    const host = await this.load();
    await host.run(() => {
      if (conn.att.s !== 2) return;
      const mid = host.enter(key, token, typeof m.name === "string" ? import_ident2.default.cleanName(m.name) : "");
      if (typeof mid === "number") return mid === 4007 ? this.drop(conn, mid) : this.refuse(conn, mid);
      if (!this.spoke(mid)) return this.drop(conn, 4014);
      const t = this.now();
      for (const s2 of this.list()) if (s2.mid === mid && s2.cid === cid || (s2.conn.seen() || t) < t - DEAD_MS) {
        this.drop(s2.conn, 4029);
        host.all({ t: "pr", gone: s2.sid });
      }
      const on = this.list();
      if (on.filter((s2) => s2.mid === mid).length >= 6) return this.drop(conn, 4008);
      if (on.length >= this.limits.conns) return this.drop(conn, 4007);
      const s = { s: 1, sid: import_util3.default.rid(6), mid, cid, key, lv: host.role(mid).level, br: null, where: null };
      conn.setAtt(s);
      this.send(conn, { t: "in", sid: s.sid, mid, team: this.repo.extra.get("team").name, pace: this.paced, chat: 1 });
      const past = host.sec("chat");
      if (past && past.length) this.send(conn, { t: "chat", list: past });
      host.all({ t: "pr", one: { sid: s.sid, mid, br: null, where: null } }, (o) => o.sid !== s.sid);
      if (!on.length) this.tidy(host);
    });
  }
  // 하루에 한 번, 아무도 없다가 첫 사람이 들어올 때 안 쓰는 조각을 지운다. 자리가 얼마 안 남았으면 한 시간에 한 번, 누가 있어도 한다
  // (올려 두고 아직 안 쓴 조각까지 지워질 수 있지만, 그러면 보낸 사람이 다시 올린다)
  tidy(host) {
    const was = this.repo.extra.get("gc") || [0, 0], at = Array.isArray(was) ? was : [was, 0], now = [this.now(), at[1] + 1];
    if (now[0] - at[0] < (this.tight() ? DAY3 / 24 : DAY3)) return;
    this.repo.extra.set("gc", now);
    this.repo.q.kv.set("gc", now);
    host.run(async () => {
      await host.compact();
      const pre = this.repo.entries > 1e5 ? (now[1] % 16).toString(16) : "";
      const keep = this.repo.live_(pre), old = this.store.hashes(pre).filter((x) => !keep.has(x.h) && !this.repo.unsaved(x.h)).slice(0, 5e3), drop = old.map((x) => x.h);
      if (drop.length < 300 && old.reduce((a, x) => a + x.n, 0) < 5e6) return;
      for (const h of drop) this.repo.drop(h);
      this.store.delBlobs(drop);
    }).catch((e) => this.crash(e));
  }
  tight() {
    return this.store.size() > this.limits.team * 0.6;
  }
  // ── 받기 ──
  // 한 사람이 시킨 일의 양(다룬 글자 수). 많이 시킨 사람은 그 사람의 다음 일을 시작하기 전에 쉬게 해서 남이 기다리지 않게 한다
  debt(mid) {
    const t = this.now(), d = this.debts.get(mid) || { n: 0, t };
    d.n = Math.max(0, d.n - Math.max(0, t - d.t) / 1e3 * WORK[0]);
    d.t = t;
    this.debts.set(mid, d);
    return d;
  }
  charge(mid, n) {
    this.debt(mid).n += n;
  }
  async rest(conn) {
    for (let over; conn.att.s === 1 && !this.dead && (over = this.debt(conn.att.mid).n - WORK[1]) > 0; ) await new Promise((go) => setTimeout(go, Math.min(1e3, over / WORK[0] * 1e3)));
  }
  // 한 연결이 보낸 일은 보낸 차례대로 한다
  line(conn, f) {
    if ((conn.jobs || 0) >= LINE) {
      this.drop(conn, 4029);
      return Promise.resolve();
    }
    conn.jobs = (conn.jobs || 0) + 1;
    const p = (conn.last || Promise.resolve()).then(async () => {
      await this.rest(conn);
      if (conn.att.s === 1 && !this.dead) return f();
    }).finally(() => {
      conn.jobs--;
    });
    conn.last = p.catch(() => {
    });
    return p;
  }
  owe(conn) {
    if (conn.rate?.heavy) conn.rate.heavy.n++;
  }
  // 다시 받으라고 한 만큼은 더 물어도 된다
  rate(conn, kind) {
    const [per, max] = RATE[kind], t = this.now(), b = (conn.rate ??= {})[kind] ??= { n: max, t };
    b.n = Math.min(max, b.n + Math.max(0, t - b.t) / 1e3 * per);
    b.t = t;
    if (b.n < 1) return false;
    b.n--;
    return true;
  }
  async message(conn, data) {
    this.inside++;
    this.tick(1 / 20);
    try {
      await this.take(conn, data);
    } finally {
      this.inside--;
      this.tick();
    }
  }
  async take(conn, data) {
    const a = conn.att;
    if (this.dead || !a || a.s === 9 || a.s === 2) return;
    if (a.s === 1 && !this.spoke(a.mid, 1)) return this.drop(conn, 4014);
    if (typeof data !== "string") return this.drop(conn, 4009);
    if (data.length > (a.s === 0 ? 2e3 : a.lv >= 1 ? this.limits.msg : 64e3) || !this.rate(conn, "all") || !import_repo3.default.light(data, 2e5)) return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5);
    if (data.length > 2e5 && this.inn > 0 && this.inn + data.length > INN) {
      const q = /^\{"t":"ask","q":(\d{1,15}),/.exec(data);
      if (!q) return this.drop(conn, 4029);
      this.now_(conn, JSON.stringify({ t: "ans", q: +q[1], e: "\uC11C\uBC84\uAC00 \uBC14\uBE60\uC694. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.", busy: 1 }));
      return;
    }
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return a.s ? this.drop(conn, 4029) : this.refuse(conn, 4001, 5);
    }
    this.inn += data.length;
    try {
      if (a.s === 0) {
        try {
          return await this.auth(conn, m);
        } finally {
          if (conn.att.s === 2) this.drop(conn, 4029);
        }
      }
      if (!m || typeof m !== "object") return this.drop(conn, 4029);
      if (m.t === "cur") {
        if (!this.rate(conn, "cur") || !a.where || !a.where.object) return;
        const t = JSON.stringify({ t: "cur", sid: a.sid, c: import_util3.default.cleanCur(m.c) });
        for (const s of this.list()) if (s.sid !== a.sid && s.br === a.br && s.where && s.where.object === a.where.object) this.now_(s.conn, t);
        return;
      }
      if (m.t === "where") {
        if (!this.rate(conn, "where")) return;
        conn.setAtt({ ...a, where: import_util3.default.cleanWhere(m.where) });
        const t = JSON.stringify({ t: "pr", one: { sid: a.sid, mid: a.mid, br: a.br, where: conn.att.where } });
        for (const s of this.list()) this.send(s.conn, t);
        return;
      }
      if (m.t === "ok") return this.landed(conn, m.n);
      if (m.t === "chat") return await this.chat(conn, m);
      if (m.t === "put") return await this.put(conn, m);
      if (m.t === "hello") return await this.hello(conn, m);
      if (m.t === "ask") return await this.ask(conn, m);
    } catch (e) {
      this.log("\uBC1B\uAE30", e);
      if (!this.host) {
        this.loading = null;
        this.crash(e);
      }
    } finally {
      this.inn -= data.length;
    }
  }
  me(conn) {
    return { ...conn.att, conn };
  }
  // 팀 채팅: 브랜치와 권한에 상관없이 모두에게 간다. 누가 보냈는지는 서버가 적는다
  async chat(conn, m) {
    const text2 = import_ident2.default.cleanName(m.m, "", CHAT_MAX);
    if (!text2) return;
    if (!this.rate(conn, "chat")) return this.send(conn, { t: "chat", slow: 1 });
    const host = await this.load();
    await this.line(conn, () => host.run(() => {
      if (conn.att.s !== 1) return;
      const one = { mid: conn.att.mid, at: this.now(), m: text2 };
      host.setSec("chat", [...host.sec("chat") || [], one].slice(-CHAT_KEEP));
      host.all({ t: "chat", one });
      this.kick();
    })).catch((e) => this.log("\uCC44\uD305", e));
  }
  async put(conn, m) {
    if (!this.rate(conn, "put")) return this.drop(conn, 4029);
    const host = await this.load(), pid = typeof m.pid === "string" ? m.pid.slice(0, 80) : null;
    await this.line(conn, () => host.run(() => conn.att.s === 1 && host.onPut(this.me(conn), m))).catch((e) => {
      this.log("\uD3B8\uC9D1", e);
      this.send(conn, { t: "again", pid });
    });
  }
  async hello(conn, m) {
    if (!this.rate(conn, "heavy")) return this.drop(conn, 4029);
    const host = await this.load();
    await this.line(conn, () => host.run(() => conn.att.s === 1 && host.hello(this.me(conn), m.br))).catch((e) => this.send(conn, { t: "err", br: typeof m.br === "string" ? m.br.slice(0, 40) : "", m: this.say(e) }));
  }
  async ask(conn, m) {
    const q = Number.isSafeInteger(m.q) ? m.q : 0, what = typeof m.m === "string" ? m.m : "", read = what === "blobs" || what === "commits";
    const ans = /* @__PURE__ */ __name((o) => {
      const t = { t: "ans", q, ...o };
      if (read) this.now_(conn, JSON.stringify(t));
      else this.send(conn, t);
    }, "ans");
    if (!this.rate(conn, "ask") || !LIGHT.has(what) && !this.rate(conn, "heavy") || (conn.asks || 0) >= 24) return ans({ e: "\uB108\uBB34 \uC790\uC8FC \uC694\uCCAD\uD588\uC5B4\uC694. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694." });
    const many = what === "blobs" ? m.a?.hs : what === "commits" ? m.a?.ids : null;
    if (Array.isArray(many) && !this.spoke(conn.att.mid, Math.min(many.length, 400) / 2)) return this.drop(conn, 4014);
    conn.asks = (conn.asks || 0) + 1;
    const go = /* @__PURE__ */ __name(async () => {
      const host = await this.load(), r = await host.ask(this.me(conn), what, m.a);
      ans({ r: r === void 0 ? null : r });
    }, "go");
    try {
      await (read ? this.read(conn, go) : this.line(conn, go));
    } catch (e) {
      if (!this.host) throw e;
      this.log("\uBB3C\uC74C", what, e);
      ans({ e: this.say(e) });
    } finally {
      conn.asks--;
    }
  }
  say(e) {
    return e instanceof Refuse ? e.message : "\uC11C\uBC84\uAC00 \uC774 \uC77C\uC744 \uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.";
  }
  // 연결이 끊김. a: 끊기 전의 att
  closed(conn) {
    const a = conn.att;
    if (a && a.s === 0) this.strike(conn, 1);
    conn.setAtt({ s: 9 });
    this.forget(conn);
    if (!a || a.s !== 1 || this.dead) return;
    for (const s of this.list()) this.send(s.conn, { t: "pr", gone: a.sid });
    this.tick();
    if (this.host) this.host.run(() => {
    }).catch(() => {
    });
  }
};

// src/store.js
var import_util4 = __toESM(require_util(), 1);
var PART2 = 9e5;
var ZIP = 512;
var MANY = 80;
var SqlStore = class {
  static {
    __name(this, "SqlStore");
  }
  // sql: { exec(글, ...값) → 줄들(rowsWritten 포함), databaseSize }, tx(f): 한 거래로
  constructor(sql, tx) {
    this.sql = sql;
    this.tx = tx;
    this.rows = 0;
    this.reads = 0;
    this.slot = 0;
  }
  // rows 쓴 줄, reads 읽은 줄: 이 실행기가 켜진 뒤의 합
  q(text2, ...v) {
    const c = this.sql.exec(text2, ...v), a = c.toArray();
    this.rows += c.rowsWritten || 0;
    this.reads += c.rowsRead || 0;
    return a;
  }
  exists() {
    return this.q("SELECT name FROM sqlite_master WHERE name = 'r'").length > 0;
  }
  init() {
    this.tx(() => {
      this.q("CREATE TABLE b (h TEXT, i INTEGER, n INTEGER, z INTEGER, d BLOB, PRIMARY KEY (h, i)) WITHOUT ROWID");
      this.q("CREATE TABLE r (k TEXT, i INTEGER, d TEXT, PRIMARY KEY (k, i)) WITHOUT ROWID");
      this.q("CREATE TABLE j (n INTEGER PRIMARY KEY, d TEXT)");
    });
  }
  size() {
    return this.sql.databaseSize;
  }
  open() {
    const all = /* @__PURE__ */ new Map();
    for (const { k, d } of this.q("SELECT k, i, d FROM r WHERE k < 'h:' OR k >= 'h;' ORDER BY k, i")) all.set(k, (all.get(k) || "") + d);
    const commits = [], kv = /* @__PURE__ */ new Map();
    for (const [k, d] of all) if (k.startsWith("c:")) commits.push(JSON.parse(d));
    else kv.set(k, JSON.parse(d));
    const rows = this.q("SELECT n, d FROM j ORDER BY n");
    this.slot = rows.length;
    return { blobs: [], commits, kv, journal: rows.flatMap((x) => JSON.parse(x.d)) };
  }
  // 하나만 읽는다. 커밋마다 바꾼 조각 목록(h:커밋)은 열 때 읽지 않고 이렇게 그때그때 읽는다
  get(k) {
    const a = this.q("SELECT d FROM r WHERE k = ? ORDER BY i", k);
    return a.length ? JSON.parse(a.map((x) => x.d).join("")) : void 0;
  }
  count(pre) {
    return this.q("SELECT COUNT(*) AS n FROM r WHERE i = 0 AND k >= ? AND k < ?", pre, pre + "\uFFFF")[0].n;
  }
  async getBlobs(hs) {
    const raw = /* @__PURE__ */ new Map(), out = /* @__PURE__ */ new Map();
    for (let i = 0; i < hs.length; i += MANY) {
      const part = hs.slice(i, i + MANY);
      for (const { h, z, d } of this.q(`SELECT h, i, z, d FROM b WHERE h IN (${part.map(() => "?").join()}) ORDER BY h, i`, ...part)) {
        if (!raw.has(h)) raw.set(h, { z, p: [] });
        raw.get(h).p.push(d);
      }
    }
    for (const [h, { z, p }] of raw) out.set(h, z ? await import_util4.default.gunzip(new Blob(p)) : p.join(""));
    return out;
  }
  // 글을 읽지 않고 길이만
  sizes(hs) {
    const out = /* @__PURE__ */ new Map();
    for (let i = 0; i < hs.length; i += MANY) {
      const p = hs.slice(i, i + MANY);
      for (const { h, n } of this.q(`SELECT h, n FROM b WHERE i = 0 AND h IN (${p.map(() => "?").join()})`, ...p)) out.set(h, n);
    }
    return out;
  }
  // 압축은 거래 밖에서 미리 한다. 거래 안은 기다림이 없어 모두 쓰이거나 하나도 안 쓰인다
  async pack(b) {
    const out = [];
    for (const [h, v] of b) out.push([h, v.length > ZIP ? await import_util4.default.gzip(v) : v, v.length]);
    return out;
  }
  write(blobs, q, journal, reset) {
    const slot = reset ? 0 : this.slot;
    this.tx(() => {
      for (const [h, v, n] of blobs) {
        if (typeof v === "string") {
          this.q("INSERT OR IGNORE INTO b VALUES (?, 0, ?, 0, ?)", h, n, v);
          continue;
        }
        for (let i = 0; i * PART2 < v.length; i++) this.q("INSERT OR IGNORE INTO b VALUES (?, ?, ?, 1, ?)", h, i, n, v.slice(i * PART2, (i + 1) * PART2));
      }
      for (const [id, c] of q.c) this.put("c:" + id, c);
      for (const [k, v] of q.kv) this.put(k, v);
      if (journal) this.q("INSERT OR REPLACE INTO j VALUES (?, ?)", slot, journal);
    });
    this.slot = slot + (journal ? 1 : 0);
  }
  put(k, v) {
    if (v == null) {
      this.q("DELETE FROM r WHERE k = ?", k);
      return;
    }
    const d = JSON.stringify(v);
    let i = 0;
    for (let at = 0; at < d.length; i++) {
      let n = Math.min(d.length, at + PART2 / 3);
      if (n < d.length && (d.charCodeAt(n) & 64512) === 56320) n--;
      this.q("INSERT OR REPLACE INTO r VALUES (?, ?, ?)", k, i, d.slice(at, n));
      at = n;
    }
    this.q("DELETE FROM r WHERE k = ? AND i >= ?", k, i);
  }
  // 이름이 pre(0~f 한 글자 또는 빈 글)로 시작하는 조각들과 그 길이
  hashes(pre = "") {
    return this.q("SELECT h, n FROM b WHERE i = 0 AND h >= ? AND h < ?", pre, pre + "g");
  }
  delBlobs(hs) {
    this.tx(() => {
      for (let i = 0; i < hs.length; i += MANY) {
        const p = hs.slice(i, i + MANY);
        this.q(`DELETE FROM b WHERE h IN (${p.map(() => "?").join()})`, ...p);
      }
    });
  }
};

// src/index.js
var num = /* @__PURE__ */ __name((v, def, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def;
}, "num");
var limitsOf = /* @__PURE__ */ __name((env) => {
  const rows = num(env.ROWS_PER_DAY, LIMITS.rows, 1e9), k = rows / LIMITS.rows, share = num(env.TEAM_SHARE, LIMITS.share * 100, 100) / 100;
  return { rows, q: LIMITS.q * k, t: LIMITS.t * k, r: LIMITS.r * k, share: share < 1 ? share : Infinity, members: num(env.MAX_MEMBERS, LIMITS.members, 500), project: num(env.MAX_PROJECT_MB, 40, 48) * 1e6, team: num(env.MAX_TEAM_MB, 400, 9e3) * 1e6 };
}, "limitsOf");
var origins = /* @__PURE__ */ __name((env) => String(env.ALLOW_ORIGIN || "https://playentry.org").split(",").map((s) => s.trim()).filter(Boolean), "origins");
var log = /* @__PURE__ */ __name((what, e) => console.warn(what, e instanceof Error ? e.name : ""), "log");
var HEAD = { "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; frame-ancestors 'none'", "referrer-policy": "no-referrer" };
var gate = new Gate();
var TEAM = /^[0-9a-f]{32}$/;
var EXT = /^chrome-extension:\/\/[a-p]{32}$/;
var strong = /* @__PURE__ */ __name((k) => typeof k === "string" && k.length >= 24, "strong");
var teamsOf = /* @__PURE__ */ __name((env) => num(env.MAX_TEAMS, 20, 1e4), "teamsOf");
var index = /* @__PURE__ */ __name((env) => env.INDEX.get(env.INDEX.idFromName("index")), "index");
var team = /* @__PURE__ */ __name((env, id) => env.TEAM.get(env.TEAM.idFromName(id)), "team");
var busy = /* @__PURE__ */ __name((cors) => json({ e: "\uB108\uBB34 \uC790\uC8FC \uC694\uCCAD\uD588\uC5B4\uC694. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694." }, 429, { "retry-after": "60", ...cors }), "busy");
var json = /* @__PURE__ */ __name((o, status = 200, more = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", ...HEAD, ...more } }), "json");
var index_default = {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get("origin"), ok = origins(env).includes(origin), cors = ok ? { "access-control-allow-origin": origin, vary: "origin" } : {};
    if (url.protocol !== "https:" && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) return json({ e: "https\uB9CC \uB429\uB2C8\uB2E4." }, 403);
    const ip = near(req.headers.get("cf-connecting-ip") || "-");
    if (url.pathname === "/new") {
      if (!ok) return json({ e: "\uC5EC\uAE30\uC11C\uB294 \uBD80\uB97C \uC218 \uC5C6\uC5B4\uC694." }, 403);
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...HEAD, ...cors, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600" } });
      if (!gate.hit("n" + ip, GATE.make)) return busy(cors);
      if (req.method !== "POST") return json({ e: "POST\uB9CC \uB429\uB2C8\uB2E4." }, 405, cors);
      return create(req, env, cors);
    }
    if (url.pathname === "/admin" && req.method === "POST" && (!origin || EXT.test(origin)) && strong(env.ADMIN_KEY)) {
      const back = origin ? { "access-control-allow-origin": origin, vary: "origin" } : {};
      return gate.hit("n" + ip, GATE.make) ? admin(req, env, back) : busy(back);
    }
    const id = url.pathname.startsWith("/t/") ? url.pathname.slice(3) : "";
    if (TEAM.test(id) && req.method === "GET") {
      if (!ok) return json({ e: "\uC5EC\uAE30\uC11C\uB294 \uBD80\uB97C \uC218 \uC5C6\uC5B4\uC694." }, 403);
      if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return json({ e: "\uC6F9\uC18C\uCF13\uB9CC \uB429\uB2C8\uB2E4." }, 426);
      if (gate.isBanned(ip + "|" + id) || !gate.hit("i" + ip, GATE.ip)) return busy();
      const may = await gate.may(id, () => index(env).all());
      if (may === false) return nobody();
      if (may === null || !gate.hit("t" + id, GATE.team)) return busy();
      const r = await team(env, id).fetch(req);
      if (r.headers.get("x-ban")) {
        gate.ban(ip + "|" + id);
        return busy();
      }
      if (r.status !== 404) return r;
      gate.learn(id, false);
      return nobody();
    }
    return json({ e: "\uC5C6\uB294 \uC8FC\uC18C\uC608\uC694." }, 404, cors);
  }
};
function nobody() {
  const [client, ws] = Object.values(new WebSocketPair());
  ws.accept();
  ws.send(JSON.stringify({ t: "bye", c: 4004 }));
  ws.close(4004);
  return new Response(null, { status: 101, webSocket: client });
}
__name(nobody, "nobody");
async function same(a, b) {
  const h = /* @__PURE__ */ __name(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), "h");
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
__name(same, "same");
async function readSmall(req, max) {
  const r = req.body && req.body.getReader(), parts = [];
  let n = 0;
  while (r) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      r.cancel().catch(() => {
      });
      return null;
    }
    parts.push(value);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
__name(readSmall, "readSmall");
async function create(req, env, cors) {
  if (!strong(env.CREATE_KEY)) return json({ e: "\uC11C\uBC84\uC5D0 \uB9CC\uB4E4\uAE30 \uC5F4\uC1E0\uAC00 \uC124\uC815\uB418\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC11C\uBC84\uB97C \uB9CC\uB4E0 \uC0AC\uB78C\uC774 \uC11C\uBC84\uB97C \uB2E4\uC2DC \uC62C\uB824\uC57C \uD574\uC694(\uD655\uC7A5\uC758 '\uC11C\uBC84 \uB9CC\uB4E4\uAE30' \uD654\uBA74\uC774\uB098 npm run setup)." }, 503, cors);
  let m;
  try {
    m = JSON.parse(await readSmall(req, 4e3));
  } catch {
    m = null;
  }
  if (!m || typeof m.key !== "string" || !await same(m.key, env.CREATE_KEY)) return json({ e: "\uB9CC\uB4E4\uAE30 \uC5F4\uC1E0\uAC00 \uB9DE\uC9C0 \uC54A\uC544\uC694." }, 403, cors);
  if (typeof m.pub !== "string" || !import_ident3.default.PUB.test(m.pub)) return json({ e: "\uC694\uCCAD \uBAA8\uC591\uC774 \uB9DE\uC9C0 \uC54A\uC544\uC694." }, 400, cors);
  const id = import_util5.default.rid(16);
  if (!await index(env).add(id, teamsOf(env))) return json({ e: "\uC774 \uC11C\uBC84\uC5D0 \uB9CC\uB4E4 \uC218 \uC788\uB294 \uD300 \uC218\uB97C \uB2E4 \uC37C\uC5B4\uC694." }, 409, cors);
  try {
    await team(env, id).create({ id, pub: m.pub, name: String(m.name || ""), teamName: String(m.team || "") });
  } catch (e) {
    log("\uD300 \uB9CC\uB4E4\uAE30", e);
    await index(env).remove(id);
    return json({ e: "\uD300\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC11C\uBC84\uC758 \uD558\uB8E8 \uBB34\uB8CC \uD55C\uB3C4\uAC00 \uCC3C\uC744 \uC218 \uC788\uC5B4\uC694." }, 500, cors);
  }
  gate.learn(id, true);
  return json({ id }, 200, cors);
}
__name(create, "create");
async function admin(req, env, back) {
  let m;
  try {
    m = JSON.parse(await readSmall(req, 1e3));
  } catch {
    m = null;
  }
  if (!m || typeof m.key !== "string" || !await same(m.key, env.ADMIN_KEY)) return json({ e: "\uAD00\uB9AC \uC5F4\uC1E0\uAC00 \uB9DE\uC9C0 \uC54A\uC544\uC694." }, 403, back);
  if (m.do === "list") {
    const ids = await index(env).list(TEAM.test(m.after) ? m.after : "", 40);
    return json({ teams: await Promise.all(ids.map(async (id) => ({ id, ...await team(env, id).stat().catch(() => ({ e: 1 })) }))), next: ids.length === 40 ? ids[39] : null }, 200, back);
  }
  if (m.do === "del" && TEAM.test(m.id)) {
    if (!await index(env).has(m.id)) return json({ e: "\uC5C6\uB294 \uD300\uC774\uC5D0\uC694." }, 404, back);
    await team(env, m.id).wipe();
    await index(env).remove(m.id);
    gate.learn(m.id, false);
    return json({ ok: 1 }, 200, back);
  }
  return json({ e: "\uC694\uCCAD \uBAA8\uC591\uC774 \uB9DE\uC9C0 \uC54A\uC544\uC694." }, 400, back);
}
__name(admin, "admin");
var Index = class extends DurableObject {
  static {
    __name(this, "Index");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS teams (id TEXT PRIMARY KEY, t INTEGER) WITHOUT ROWID");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY) WITHOUT ROWID");
  }
  get old() {
    return 864e5;
  }
  // 만들기만 하고 하루가 지나도록 첫 작품을 안 올린 팀을 치운다(올리다 창을 닫은 것 따위). 그러지 않으면 자리만 차지한다. 작품이 있는 팀은 절대 건드리지 않는다
  async tidy() {
    const sql = this.ctx.storage.sql, { TEAM: TEAM2 } = this.env;
    for (const { id } of sql.exec("SELECT id FROM teams WHERE t <= ? AND id NOT IN (SELECT id FROM used) LIMIT 20", Date.now() - this.old).toArray()) {
      const r = await TEAM2.get(TEAM2.idFromName(id)).unused().catch(() => "later");
      if (r === "empty") this.remove(id);
      else if (r === "used") sql.exec("INSERT OR IGNORE INTO used VALUES (?)", id);
    }
  }
  async add(id, max) {
    await this.tidy();
    const sql = this.ctx.storage.sql;
    if (sql.exec("SELECT COUNT(*) AS n FROM teams").one().n >= max) return false;
    sql.exec("INSERT INTO teams VALUES (?, ?)", id, Date.now());
    return true;
  }
  has(id) {
    return this.ctx.storage.sql.exec("SELECT id FROM teams WHERE id = ?", id).toArray().length > 0;
  }
  list(after, n) {
    return this.ctx.storage.sql.exec("SELECT id FROM teams WHERE id > ? ORDER BY id LIMIT ?", after, n).toArray().map((x) => x.id);
  }
  all() {
    return this.list("", 1e4);
  }
  only() {
    return this.list("", 2).length < 2;
  }
  remove(id) {
    for (const t of ["teams", "used"]) this.ctx.storage.sql.exec(`DELETE FROM ${t} WHERE id = ?`, id);
  }
};
var Team = class extends DurableObject {
  static {
    __name(this, "Team");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.map = /* @__PURE__ */ new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  conn(ws) {
    let c = this.map.get(ws);
    if (!c) {
      let att = null;
      try {
        att = ws.deserializeAttachment();
      } catch {
      }
      c = { att, setAtt: /* @__PURE__ */ __name((o) => {
        c.att = o;
        try {
          ws.serializeAttachment(o);
        } catch {
        }
      }, "setAtt"), send: /* @__PURE__ */ __name((t) => ws.send(t), "send"), close: /* @__PURE__ */ __name((code) => ws.close(code), "close"), seen: /* @__PURE__ */ __name(() => Math.max(c.born || 0, +(this.ctx.getWebSocketAutoResponseTimestamp(ws) || 0)), "seen"), born: Date.now() };
      this.map.set(ws, c);
    }
    return c;
  }
  get room() {
    if (!this.one || this.one.dead) {
      const { ctx, env } = this;
      this.one = new Room({
        store: new SqlStore(ctx.storage.sql, (f) => ctx.storage.transactionSync(f)),
        limits: limitsOf(env),
        log,
        conns: /* @__PURE__ */ __name(() => ctx.getWebSockets().filter((ws) => ws.readyState === 1).map((ws) => this.conn(ws)), "conns"),
        only: /* @__PURE__ */ __name(() => this.only(), "only"),
        erase: /* @__PURE__ */ __name(async () => {
          await index(env).remove(this.one.repo.extra.get("team").id);
          await ctx.storage.deleteAll();
        }, "erase")
      });
    }
    return this.one;
  }
  // 이 서버에 이 팀뿐인가. 10분에 한 번만 묻는다
  async only() {
    const t = Date.now();
    if (!this.asked || Math.abs(t - this.asked.t) > 6e5) this.asked = { t, v: await index(this.env).only() };
    return this.asked.v;
  }
  stat() {
    return this.room.stat();
  }
  async wipe() {
    this.room.end(4004);
    await this.ctx.storage.deleteAll();
  }
  create({ id, ...o }) {
    this.room.team = id;
    this.room.create(o);
  }
  // 첫 작품이 없는 빈 팀이면 지운다(명부가 부른다)
  async unused() {
    const { room } = this, r = await room.unused();
    if (r === "empty") {
      room.end(4004);
      await this.ctx.storage.deleteAll();
    }
    return r;
  }
  async fetch(req) {
    const url = new URL(req.url), room = this.room;
    room.team = url.pathname.slice(3);
    if (!room.here()) return json({ e: "\uC5C6\uB294 \uD300\uC774\uC5D0\uC694." }, 404);
    const from = req.headers.get("cf-connecting-ip") || "-", ok = room.admit(from);
    if (ok !== true) return json({ e: "\uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694." }, 429, ok === "ban" ? { "x-ban": "1" } : {});
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    const c = this.conn(ws);
    room.open(c, url.host, from);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) {
    await this.room.message(this.conn(ws), data);
  }
  async webSocketClose(ws, code) {
    this.gone(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1e3 : code);
    } catch {
    }
  }
  async webSocketError(ws) {
    this.gone(ws);
  }
  gone(ws) {
    const c = this.conn(ws);
    this.map.delete(ws);
    this.room.closed(c);
  }
};
export {
  Index,
  Team,
  index_default as default
};
//# sourceMappingURL=index.js.map
