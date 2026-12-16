// 누구인지와 무엇을 할 수 있는지. 서버가 없으므로 팀장의 공개 열쇠를 뿌리로 하는 서명으로 확인한다.
//  - 팀원마다 열쇠 한 쌍. 팀원 번호(mid)는 공개 열쇠의 해시(128비트)라 남의 번호를 쓸 수 없다.
//  - 초대장마다도 열쇠 한 쌍이 있다. 기록에는 공개 열쇠만 남고 비밀 열쇠는 초대 링크에만 있다. 들어오는 사람은 그 열쇠로 자기 번호에
//    서명한다(js). 그래서 팀원끼리 나눠 갖는 기록을 베껴서는 다른 사람으로 다시 들어올 수 없다.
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
  const midOf = pub => U.sha('mid|' + pub, 32);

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
    if (!needsSig(r.k) || !await sigOk(team, r) || r.k === 'c/' + midOf(team.owner)) return false;
    if (r.k.startsWith('i/') && (typeof r.d.key !== 'string' || !(LEVEL[r.d.role] <= LEVEL.editor))) return false; // 초대장으로는 편집자까지만
    const isC = r.k.startsWith('c/');
    if (r.d.by === team.owner) return !isC || !('prev' in r.d);
    const c = recs.get('c/' + midOf(r.d.by));
    if (!c || c.d.role !== 'admin' || c.d.by !== team.owner || !await sigOk(team, c)) return false;
    // 관리자가 쓴 권한 기록에는 팀장이 마지막으로 정한 기록(prev)이 들어 있다. 팀장이 정한 것을 모르고 쓴 기록은 언제 썼든 팀장 것에
    // 지므로(repo.js의 newer) 기록을 받은 차례와 상관없이 모두가 같은 권한을 본다. 팀장이 올린 관리자는 다른 관리자가 건드릴 수 없다
    if (isC) { const p = r.d.prev; if (p !== null && (!p || typeof p !== 'object' || p.k !== r.k || !p.d || p.d.by !== team.owner || 'prev' in p.d || p.d.role === 'admin' || !await sigOk(team, p))) return false; }
    return r.k === 's' || (LEVEL[r.d.role] ?? 9) < LEVEL.admin;
  }
  // 권한 기록 만들기. 관리자가 만들 때는 팀장이 마지막으로 정한 기록을 함께 넣는다(issuerOk 참고)
  async function roleRec(team, key, recs, mid, role, scope, t) {
    const c = recs.get('c/' + mid), prev = key.pub === team.owner || !c ? null : c.d.by === team.owner ? c : c.d.prev;
    return signRec(team, key, 'c/' + mid, { role, scope: scope || null, ...(key.pub === team.owner ? {} : { prev: prev || null }) }, t);
  }
  // 초대장 열쇠로 "이 번호가 들어온다"에 한 서명
  const joinText = (team, mid) => `join|${team.id}|${mid}`;
  async function newInvite(team, key, { role, scope }, t) { const k = await newKey(); return { rec: await signRec(team, key, 'i/' + U.rid(8), { role, scope: scope || null, key: k.pub }, t), jwk: k.jwk }; }
  const joinSig = (team, jwk, mid) => sign({ jwk }, joinText(team, mid));
  const okJoins = new Set();
  const meText = (team, mid, t, d) => `me|${team.id}|${mid}|${t}|${M.stable([d.pub, d.name, d.first, d.js || null, d.inv ? d.inv.k + '|' + d.inv.sig : null])}`;
  // me: { key, mid, name, first, inv, js }
  async function memberRec(team, me, t) {
    const d = { pub: me.key.pub, name: cleanName(me.name), first: me.first || t };
    if (me.inv && me.key.pub !== team.owner) { d.inv = me.inv; d.js = me.js; }
    d.ms = await sign(me.key, meText(team, me.mid, t, d));
    return { k: 'm/' + me.mid, t, by: me.mid, d };
  }
  // 컴퓨터 날짜가 앞서 있을 때 적은 기록은 남들이 받아 주지 않으므로, 내가 적을 수 있는 것을 지금 시각으로 다시 적는다.
  // 혼자서는 전에 앞서 있었는지 지금 늦은 것인지 알 수 없다. 그래서 상대의 시계(now)가 내 것과 맞을 때만 한다 — 늦은 시계로 남의 새 기록을 옛것으로 만들지 않는다
  const near = now => Math.abs(Date.now() - now) < DAY / 2;
  async function fixDates(team, me, repo, now) {
    if (!near(now)) return;
    for (const r of [...repo.recs.values()].filter(r => r.t > Date.now() + DAY / 2)) {
      if (r.k === 'm/' + me.mid) repo.recs.delete(r.k);
      else if (!needsSig(r.k)) { if (!r.k.startsWith('m/')) repo.setRec({ ...r, t: Date.now() }); } else if (r.d.by === me.key.pub) { const { by, ...d } = r.d, n = await signRec(team, me.key, r.k, d, Date.now()); if (repo.recs.get(r.k) === r) repo.setRec(n); }
    }
  }
  // 내 기록이 저장소에 없거나 이름·초대장이 바뀌었으면 새로 서명해 넣는다
  async function selfRec(team, me, repo) {
    const had = repo.recs.get('m/' + me.mid), inv = me.key.pub === team.owner ? null : me.inv;
    if (had && had.d.pub === me.key.pub && had.d.name === cleanName(me.name) && (had.d.inv ? had.d.inv.sig : null) === (inv ? inv.sig : null)) return had;
    const r = await memberRec(team, { ...me, first: had && Math.min(had.d.first, Date.now()) }, repo.clock('m/' + me.mid));
    repo.putRec(r);
    return r;
  }
  // m/ 기록이 정말 초대장으로 들어온 것인가(초대한 사람이 지금도 관리자인지는 따로 본다)
  async function joinOk(team, r) {
    const d = r && r.d, mid = r && String(r.k).slice(2);
    if (!d || typeof d.pub !== 'string' || midOf(d.pub) !== mid || typeof d.name !== 'string' || !Number.isSafeInteger(d.first)) return false;
    const self = d.ms + '|' + meText(team, mid, r.t, d);
    if (!okJoins.has(self)) { if (!await verify(d.pub, d.ms, meText(team, mid, r.t, d))) return false; okJoins.add(self); }
    if (d.pub === team.owner) return true;
    if (!d.inv || typeof d.inv.k !== 'string' || !d.inv.k.startsWith('i/') || typeof d.js !== 'string' || !await sigOk(team, d.inv) || d.inv.d.off || typeof d.inv.d.key !== 'string') return false;
    const id = d.inv.d.key + '|' + d.js + '|' + mid;
    if (okJoins.has(id)) return true;
    if (!await verify(d.inv.d.key, d.js, joinText(team, mid))) return false;
    okJoins.add(id);
    return true;
  }
  // 없앤 초대장인가. 없애기 전에 이미 들어와 있던 사람(keep)에게는 그대로 통한다. 없앤 뒤 같은 링크로 새 사람인 척하는 것은 누가 중계를 맡아도 안 된다
  const invOff = (recs, inv, mid) => { const o = recs.get(inv.k); return !!(o && o.d && o.d.off) && !(Array.isArray(o.d.keep) && o.d.keep.includes(mid)); };
  // 서명된 기록만 보고, 이 사람이 팀원이 아니라고 말할 수 있는 까닭. 모르면 null
  async function outOf(team, recs, mid, inv) {
    if (mid === midOf(team.owner)) return null;
    const c = recs.get('c/' + mid);
    if (c && await issuerOk(team, recs, c)) return (LEVEL[c.d.role] ?? -1) >= 0 ? null : 'kicked';
    if (!inv || !inv.d) return null;
    if (invOff(recs, inv, mid)) return 'off';
    const a = inv.d.by !== team.owner && typeof inv.d.by === 'string' && recs.get('c/' + midOf(inv.d.by));
    return a && !(a.d.role === 'admin' && a.d.by === team.owner) ? 'inv' : null;
  }
  // 그 까닭을 상대가 스스로 확인할 수 있게 함께 보내는 서명 기록들
  function proof(recs, mid, inv) {
    const issuer = r => r && r.d && typeof r.d.by === 'string' && recs.get('c/' + midOf(r.d.by)), a = [recs.get('c/' + mid), inv && recs.get(inv.k), issuer(inv)].filter(Boolean);
    return [...new Set([...a, ...a.map(issuer).filter(Boolean)])].filter(r => needsSig(r.k));
  }
  // 들어가지 못하는 까닭. 상대가 보낸 글을 그대로 보이지 않고 이 가운데서 고른다
  const WHY = {
    kicked: '이 팀에서 내보내진 계정이에요. 다시 초대받았다면 팀 목록에서 이 팀을 잊은 뒤 새 초대장으로 들어가세요.',
    off: '이 초대장은 더 이상 쓸 수 없어요. 새 초대장을 받아 주세요.',
    inv: '초대장이 이 팀의 것이 아니거나, 초대한 사람이 이제 관리자가 아니에요. 새 초대장을 받아 주세요.',
    role: '들어갈 권한을 확인하지 못했어요. 새 초대장을 받아 주세요.',
    apart: '지금 접속한 팀원 가운데 나를 아직 팀원으로 알지 못하는 사람이 있어서 서로 따로 편집하고 있어요. 팀장이나 초대한 관리자가 접속하면 이어지고, 따로 고친 것은 합쳐져요.',
    date: '이 컴퓨터와 중계를 맡은 팀원의 컴퓨터 날짜가 크게 달라서 이어지지 못했어요. 두 컴퓨터의 날짜와 시간을 확인해 주세요.',
  };
  const VIEW = { role: 'none', level: -1, scope: null };
  const roleOut = (role, scope) => ({ role, level: LEVEL[role] ?? -1, scope: scope && Array.isArray(scope.objs) ? { objs: scope.objs.map(String) } : null });
  async function roleOf(team, recs, mid) {
    if (mid === midOf(team.owner)) return roleOut('owner', null);
    const c = recs.get('c/' + mid);
    if (c && await issuerOk(team, recs, c)) return roleOut(c.d.role, c.d.scope);
    const m = recs.get('m/' + mid);
    const inv = m && m.d && m.d.inv;
    if (inv && await joinOk(team, m) && !invOff(recs, inv, mid) && await issuerOk(team, recs, inv)) return roleOut(inv.d.role, inv.d.scope);
    return VIEW;
  }
  // 이름은 남이 적은 값이다. 화면에 넣기 전에 여기서 한 번에 거른다(줄바꿈·글 방향 바꾸기 같은 보이지 않는 글자 포함)
  const cleanName = s => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, '').trim().slice(0, 20) || '팀원';

  // 받은 기록들 가운데 확인을 통과한 새것만 저장소에 넣는다. 권한 기록이 다른 기록의 근거가 되므로 더 들어가는 것이 없을 때까지 되풀이한다
  // slack: 앞선 시각을 얼마나 봐주나. 중계가 받아 준 것을 팀원이 거절하지 않도록 팀원 쪽이 더 넉넉하다
  async function takeRecs(team, repo, list, slack) {
    const ok = [];
    // 관리자가 내려오면 그가 쓴 권한 기록이 무효가 된다. 무효인 기록이 팀장의 결정을 가리고 있지 않게 치우고, 받은 것을 다시 본다
    for (let i = 0; i < 5; i++) {
      const got = await takeOnce(team, repo, list, slack);
      ok.push(...got);
      if (!got.some(r => r.k.startsWith('c/'))) break;
      let n = 0;
      for (const r of [...repo.recs.values()]) {
        if (!r.k.startsWith('c/') || await issuerOk(team, repo.recs, r)) continue;
        n++;
        if (r.d.prev && await issuerOk(team, repo.recs, r.d.prev)) { repo.setRec(r.d.prev); ok.push(r.d.prev); } else repo.dropRec(r.k);
      }
      if (!n) break;
    }
    return ok;
  }
  async function takeOnce(team, repo, list, slack) {
    let left = (Array.isArray(list) ? list : []).filter(r => r && typeof r.k === 'string' && repo.newer(r, repo.recs.get(r.k))).sort((a, b) => b.k.startsWith('c/') - a.k.startsWith('c/') || a.t - b.t);
    const ok = [];
    for (let n = -1; left.length && n !== ok.length;) {
      n = ok.length;
      const wait = [];
      for (const r of left) { if (!repo.newer(r, repo.recs.get(r.k))) continue; if (await acceptable(team, repo.recs, r, slack)) { if (repo.putRec(r)) ok.push(r); } else if (needsSig(r.k) || r.k.startsWith('m/')) wait.push(r); }
      left = wait;
    }
    return ok;
  }

  // 남에게서 받은 기록을 저장해도 되는가. 모양이 맞고, 서명이 필요한 것은 서명한 사람의 권한까지 맞아야 한다
  const BR = /^(?!__proto__$)[^\s/|#][^|#\r\n]{0,39}$/;
  const KEY = /^(s|[cm]\/[0-9a-f]{32}|i\/[0-9a-f]{4,32}|b\/(?!__proto__$)[^\s/|#][^|#\r\n]{0,39}|l\/[^|\r\n]{1,400}|p\/[0-9a-f]{4,32}|v\/[0-9a-f]{4,32}\/[0-9a-f]{32}|q\/[0-9a-f]{4,32}\/[0-9a-f]{4,32})$/;
  const DAY = 864e5, MID = /^[0-9a-f]{32}$/, ID = /^[0-9a-f]{24}$/, int = Number.isSafeInteger;
  const txt = (x, n) => typeof x === 'string' && x.length <= n, opt = (x, f) => x === undefined || f(x);
  const scopeOk = s => s === null || s === undefined || (typeof s === 'object' && Array.isArray(s.objs) && s.objs.every(o => txt(o, 100)));
  // 갈래마다 화면과 중계가 읽는 칸의 모양
  const SHAPE = {
    s: d => int(d.approvals) && d.approvals >= 0 && d.approvals <= 99,
    c: d => Object.hasOwn(LEVEL, d.role) && d.role !== 'owner' && scopeOk(d.scope) && opt(d.prev, x => x === null || typeof x === 'object'),
    i: d => (d.role === 'viewer' || d.role === 'editor') && scopeOk(d.scope) && txt(d.key, 100) && opt(d.keep, x => Array.isArray(x) && x.every(m => MID.test(m))),
    m: () => true, // joinOk가 본다
    b: d => MID.test(d.by) && int(d.t) && opt(d.from, x => txt(x, 40)) && opt(d.protect, x => typeof x === 'boolean') && opt(d.del, x => typeof x === 'boolean'),
    l: d => MID.test(d.by) && int(d.t) && opt(d.note, x => txt(x, 60)),
    p: d => MID.test(d.by) && int(d.t) && txt(d.title, 100) && txt(d.body, 4000) && BR.test(d.from) && BR.test(d.to) && ['open', 'merged', 'closed'].includes(d.state) && opt(d.at, int) && opt(d.done, x => MID.test(x)) && (d.state === 'merged' ? ID.test(d.commit) : opt(d.commit, x => ID.test(x))),
    v: (d, r) => r.by === r.k.split('/')[2] && ['ok', 'no', 'none'].includes(d.v) && opt(d.head, x => x === null || ID.test(x)) && int(d.t),
    q: d => MID.test(d.by) && int(d.t) && txt(d.text, 2000),
  };
  async function acceptable(team, recs, r, slack = DAY) {
    const now = Date.now();
    if (!r || typeof r !== 'object' || typeof r.k !== 'string' || !KEY.test(r.k) || !Number.isSafeInteger(r.t) || r.t <= 0) return false;
    if (r.t > now + slack && !(r.t <= (recs.get(r.k)?.t || 0) + 1)) return false; // 먼 앞날로 적으면 아무도 다시 못 고친다. 이미 그런 것이 있으면 바로 다음 시각까지는 받아야 고칠 수 있다
    if (r.d === undefined || (r.d !== null && typeof r.d !== 'object') || JSON.stringify(r).length > 30000) return false;
    if (r.d && !SHAPE[r.k[0]](r.d, r)) return false;
    if (needsSig(r.k)) return issuerOk(team, recs, r);
    if (r.k.startsWith('m/')) {
      const mid = r.k.slice(2);
      if (!await joinOk(team, r)) return false;
      if (r.d.pub === team.owner || !invOff(recs, r.d.inv, mid)) return true;
      const c = recs.get('c/' + mid); // 초대장은 없어졌어도 관리자가 권한을 따로 적어 준 사람
      return !!c && (LEVEL[c.d.role] ?? -1) >= 0 && await issuerOk(team, recs, c);
    }
    if (r.k === 'b/main' && (!r.d || r.d.del)) return false; // main은 언제나 있다
    return r.d !== null || r.k.startsWith('l/');
  }

  const COLORS = ['#e5484d', '#2e6ff2', '#30a46c', '#b86e00', '#8e4ec6', '#0086b3', '#e93d82', '#0f8f7f', '#a04000', '#3e63dd', '#5b7f00', '#c2298a'];
  // 색은 들어온 차례로 정한다. 모두 같은 기록을 보므로 따로 주고받지 않아도 같은 색이 된다
  async function roster(team, recs) {
    const out = new Map(), list = [...recs].filter(([k, r]) => k.startsWith('m/') && r.d).sort(([a, x], [b, y]) => (x.d.first || 0) - (y.d.first || 0) || (a < b ? -1 : 1));
    for (const [i, [k, r]] of list.entries()) { const mid = k.slice(2); out.set(mid, { mid, name: cleanName(r.d.name), color: COLORS[i % COLORS.length], pub: r.d.pub, ...await roleOf(team, recs, mid) }); }
    return out;
  }
  const canHost = r => !!r && r.level >= 1 && !r.scope;

  const PRE = 'ET2.';
  const invite = (team, { rec, jwk, by }) => PRE + U.textB64(JSON.stringify({ n: team.name, t: team.id, s: team.secret, o: team.owner, i: rec, p: [jwk.x, jwk.y, jwk.d], ...(by ? { c: by } : {}) }));
  // 남이 보낸 글이다: 저장소 이름·열쇠로 쓰이는 칸은 모양을 꼭 확인한다
  const teamOk = t => !!t && /^[0-9a-f]{12,64}$/.test(t.id) && /^[0-9a-f]{16,128}$/.test(t.secret) && /^[\w-]{87}$/.test(t.owner);
  function readInvite(text) {
    const m = /ET2\.[A-Za-z0-9_-]+/.exec(String(text || ''));
    if (!m) { if (/ET1\.[\w-]{20}/.test(String(text || ''))) throw new Error('예전 판(v1.0)에서 만든 초대장이에요. 초대한 분이 엔트리링크를 새 판으로 바꾸고 새 초대장을 만들어야 해요.'); return null; }
    try {
      const j = JSON.parse(U.unTextB64(m[0].slice(PRE.length)));
      const team = { id: j.t, name: cleanName(j.n).replace(/^팀원$/, '팀'), secret: j.s, owner: j.o };
      if (!teamOk(team) || !j.i || !j.i.d || !Array.isArray(j.p) || j.p.length !== 3 || !j.p.every(x => /^[\w-]{43}$/.test(x))) return null;
      return { team, inv: j.i, jwk: { kty: 'EC', crv: 'P-256', x: j.p[0], y: j.p[1], d: j.p[2], ext: true }, by: j.c && typeof j.c === 'object' ? j.c : null };
    } catch { return null; }
  }
  return { LEVEL, newKey, midOf, sign, verify, signRec, sigOk, needsSig, issuerOk, roleOf, roster, canHost, outOf, proof, WHY, roleRec, newInvite, near, fixDates, joinSig, memberRec, selfRec, joinOk, acceptable, BR, DAY, takeRecs, cleanName, teamOk, COLORS, invite, readInvite };
});
