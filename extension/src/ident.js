// 누구인지와 무엇을 할 수 있는지. 서버가 없으므로 팀장의 공개 열쇠를 뿌리로 하는 서명으로 확인한다.
//  - 팀원마다 열쇠 한 쌍. 팀원 번호(mid)는 공개 열쇠의 해시라 남의 번호를 쓸 수 없다.
//  - 초대(i/…)와 권한(c/…), 팀 설정(s)은 팀장·관리자가 서명한 기록이라, 누가 중계를 맡아도 다르게 꾸밀 수 없다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('../lib/merge.js') : root.ErcMerge, isNode ? require('./util.js') : root.EtUtil);
  if (isNode) module.exports = api; else root.EtIdent = api;
})(typeof self !== 'undefined' ? self : this, function (M, U) {
  'use strict';
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
  const LEVEL = { none: -1, viewer: 0, editor: 1, admin: 2, owner: 3 };
  const enc = s => new TextEncoder().encode(s);
  const midOf = pub => U.sha('mid|' + pub, 12);

  async function newKey() {
    const k = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
    const pub = U.b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)));
    return { pub, mid: midOf(pub), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
  }
  const privs = new WeakMap(), pubs = new Map();
  async function sign(key, text) {
    if (!privs.has(key)) privs.set(key, await crypto.subtle.importKey('jwk', key.jwk, ALG, false, ['sign']));
    return U.b64(new Uint8Array(await crypto.subtle.sign(SIG, privs.get(key), enc(text))));
  }
  async function verify(pub, sig, text) {
    try {
      if (!pubs.has(pub)) pubs.set(pub, await crypto.subtle.importKey('raw', U.unb64(pub), ALG, false, ['verify']));
      return await crypto.subtle.verify(SIG, pubs.get(pub), U.unb64(sig), enc(text));
    } catch { return false; }
  }

  // 기록(rec): { k, d, t, by, sig? }. 같은 k는 t가 큰 것이 남는다. 서명하는 기록의 d에는 서명한 사람의 공개 열쇠(by)가 든다
  const recText = (team, r) => `rec|${team}|${r.k}|${r.t}|${M.stable(r.d)}`;
  const needsSig = k => k === 's' || k.startsWith('c/') || k.startsWith('i/');
  async function signRec(team, key, k, d, t) {
    const r = { k, d: { ...d, by: key.pub }, t, by: key.mid };
    r.sig = await sign(key, recText(team.id, r));
    return r;
  }
  const okSigs = new Set();
  async function sigOk(team, r) {
    if (!r || !r.sig || !r.d || !r.d.by) return false;
    const text = recText(team.id, r), id = r.sig + r.d.by + text;
    if (okSigs.has(id)) return true;
    if (!await verify(r.d.by, r.sig, text)) return false;
    okSigs.add(id);
    return true;
  }
  // 서명한 사람이 그만한 권한이 있는가: 팀장이거나, 팀장이 관리자로 올린 사람(관리자는 관리자를 만들 수 없음)
  async function issuerOk(team, recs, r) {
    if (!await sigOk(team, r)) return false;
    if (r.d.by === team.owner) return true;
    const c = recs.get('c/' + midOf(r.d.by));
    if (!c || c.d.role !== 'admin' || c.d.by !== team.owner || !await sigOk(team, c)) return false;
    return r.k === 's' || (LEVEL[r.d.role] ?? 9) < LEVEL.admin;
  }
  const VIEW = { role: 'none', level: -1, scope: null };
  const roleOut = (role, scope) => ({ role, level: LEVEL[role] ?? -1, scope: scope && Array.isArray(scope.objs) ? { objs: scope.objs.map(String) } : null });
  async function roleOf(team, recs, mid) {
    if (mid === midOf(team.owner)) return roleOut('owner', null);
    const c = recs.get('c/' + mid);
    if (c && await issuerOk(team, recs, c)) return roleOut(c.d.role, c.d.scope);
    const m = recs.get('m/' + mid);
    const inv = m && m.d && m.d.inv;
    if (inv && m.d.pub && midOf(m.d.pub) === mid && await issuerOk(team, recs, inv)) return roleOut(inv.d.role, inv.d.scope);
    return VIEW;
  }
  async function roster(team, recs) {
    const out = new Map();
    for (const [k, r] of recs) if (k.startsWith('m/') && r.d) { const mid = k.slice(2); out.set(mid, { mid, name: r.d.name, color: r.d.color, pub: r.d.pub, ...await roleOf(team, recs, mid) }); }
    return out;
  }
  const canHost = r => !!r && r.level >= 1 && !r.scope;

  const PRE = 'ET1.';
  const invite = (team, rec, chain) => PRE + U.textB64(JSON.stringify({ n: team.name, t: team.id, s: team.secret, o: team.owner, i: rec, c: chain || undefined }));
  function readInvite(text) {
    const m = /ET1\.[A-Za-z0-9_-]+/.exec(String(text || ''));
    if (!m) return null;
    try {
      const j = JSON.parse(U.unTextB64(m[0].slice(PRE.length)));
      if (!j.t || !j.s || !j.o || !j.i) return null;
      return { team: { id: j.t, name: String(j.n || '팀'), secret: j.s, owner: j.o }, inv: j.i, chain: j.c || null };
    } catch { return null; }
  }
  return { LEVEL, newKey, midOf, sign, verify, signRec, sigOk, needsSig, issuerOk, roleOf, roster, canHost, invite, readInvite };
});
