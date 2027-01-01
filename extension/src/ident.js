// 누구인지와 무엇을 할 수 있는지. 확장과 서버(server/)가 같은 것을 쓴다.
//  - 팀마다·기기마다 열쇠 한 쌍. 비밀 열쇠는 브라우저 밖으로 꺼낼 수 없게 만들고(extractable: false), 서버에는 공개 열쇠만 간다.
//  - 들어갈 때는 서버가 낸 한 번짜리 문제(nonce)에 서명한다. 서명에 서버 주소와 팀 번호가 들어 있어서, 다른 서버가 받아다 되쓸 수 없다.
//  - 권한은 서버의 명부에만 있다. 화면이 아는 권한은 보여 주기 위한 것이고, 막는 것은 서버다.
(function (root, factory) {
  const isNode = typeof window === 'undefined' && typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('./util.js') : root.EtUtil);
  if (isNode) module.exports = api; else root.EtIdent = api;
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';
  const PROTOCOL = 3;
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
  const LEVEL = { none: -1, viewer: 0, editor: 1, admin: 2, owner: 3 };
  const enc = s => new TextEncoder().encode(s);

  async function newKey() {
    const k = await crypto.subtle.generateKey(ALG, false, ['sign', 'verify']);
    return { pub: U.b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), priv: k.privateKey };
  }
  const sign = async (key, text) => U.b64(new Uint8Array(await crypto.subtle.sign(SIG, key.priv, enc(text))));
  async function verify(pub, sig, text) {
    if (!PUB.test(pub) || typeof sig !== 'string' || !/^[\w-]{86}$/.test(sig)) return false;
    try { return await crypto.subtle.verify(SIG, await crypto.subtle.importKey('raw', U.unb64(pub), ALG, false, ['verify']), U.unb64(sig), enc(text)); } catch { return false; }
  }
  // 서명하는 글. 초대장(token)도 묶어서, 가운데서 다른 초대장으로 바꿔치기할 수 없다
  const authText = ({ host, team, nonce, pub, token }) => ['entrylink-auth', PROTOCOL, host, team, nonce, pub, token ? tokenHash(token) : '-'].join('|');
  const newToken = () => U.b64(crypto.getRandomValues(new Uint8Array(24)));
  const tokenHash = t => U.sha('token|' + t, 64); // 서버는 이것만 저장한다

  const PUB = /^[\w-]{87}$/, TEAM = /^[0-9a-f]{32}$/, TOKEN = /^[\w-]{32}$/, MID = /^[0-9a-f]{16}$/;
  const BR = /^(?!__proto__$)[^\s/|#][^|#\r\n]{0,39}$/;
  const LOCK = /^(obj|func|blk):.{1,360}$/;
  const REASON = { role: '보기 권한이라 고칠 수 없어요.', protected: '보호된 브랜치라 바로 고칠 수 없어요. 새 브랜치에서 고친 뒤 PR을 올려 주세요.', scope: '맡은 오브젝트가 아니라 고칠 수 없어요.', lock: '다른 사람이 잠근 부분이에요.', bad: '작품에 넣을 수 없는 내용이에요.', big: '팀 작품이 서버가 정한 크기를 넘어요.', full: '팀이 쓸 수 있는 서버 저장 공간이 찼어요. 줄이는 것만 할 수 있어요.', url: '엔트리 밖의 주소로 된 그림·소리·모델은 팀 작품에 넣을 수 없어요. 여는 사람의 인터넷 주소(IP)가 그곳에 알려지기 때문이에요. 파일을 내려받아 엔트리에 올려 쓰세요.', deep: '블록이 너무 깊게 겹쳐 있거나 너무 잘게 나뉘어 있어 넣을 수 없어요.', day: '오늘 올릴 수 있는 양을 다 썼어요. 오전 9시 뒤에 다시 하거나 팀장에게 알려 주세요.' };
  // 이름은 남이 적은 값이다. 화면에 넣기 전에 여기서 한 번에 거른다(줄바꿈·글 방향 바꾸기 같은 보이지 않는 글자 포함)
  const HIDDEN = new RegExp('[' + [[0, 0x1f], [0x7f, 0x9f], [0xad, 0xad], [0x61c, 0x61c], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff], [0xfff9, 0xfffb]].map(r => r.map(x => '\\u' + x.toString(16).padStart(4, '0')).join('-')).join('') + ']', 'g');
  const cleanName = (s, def = '팀원', n = 20) => (typeof s === 'string' ? s : '').replace(HIDDEN, '').trim().slice(0, n) || def;

  const COLORS = ['#e5484d', '#2e6ff2', '#30a46c', '#b86e00', '#8e4ec6', '#0086b3', '#e93d82', '#0f8f7f', '#a04000', '#3e63dd', '#5b7f00', '#c2298a'];
  const roleOut = d => ({ role: Object.hasOwn(LEVEL, d.role) ? d.role : 'none', level: Object.hasOwn(LEVEL, d.role) ? LEVEL[d.role] : -1, scope: d.scope && Array.isArray(d.scope.objs) ? { objs: d.scope.objs.map(String) } : null });
  const NOBODY = { role: 'none', level: -1, scope: null, name: '?' };
  // 명부: 기록(m/…)에서 만든다. 색은 들어온 차례로 정한다
  function roster(recs) {
    const out = new Map(), list = [...recs].filter(([k, r]) => k.startsWith('m/') && r.d).sort(([a, x], [b, y]) => (x.d.first || 0) - (y.d.first || 0) || (a < b ? -1 : 1));
    for (const [i, [k, r]] of list.entries()) { const mid = k.slice(2); out.set(mid, { mid, name: cleanName(r.d.name), color: COLORS[i % COLORS.length], ...roleOut(r.d) }); }
    return out;
  }

  // 서버 주소. 암호화된 연결(wss)만 쓴다. 이 컴퓨터에서 시험할 때만 예외
  const HOST = /^(?=.{1,200}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/;
  const local = h => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h);
  const wsUrl = (host, team) => `${local(host) ? 'ws' : 'wss'}://${host}/t/${team}`;
  const webUrl = (host, path) => `${local(host) ? 'http' : 'https'}://${host}${path}`;
  // 팀 만들기 열쇠: 서버를 올린 사람이 받는 https://주소/#열쇠
  function readCreate(text) {
    const m = /(https?):\/\/([^\s/#?]+)\/?#([\w-]{24,200})/i.exec(String(text || ''));
    if (!m) return null;
    const host = m[2].toLowerCase();
    return HOST.test(host) && (m[1].toLowerCase() === 'https' || local(host)) ? { host, key: m[3] } : null;
  }
  const PRE = 'ET3.';
  // 초대장(d: 내 다른 기기를 잇는 링크). 링크에만 있고 서버에는 해시만 있다
  const invite = ({ host, team, name, token, device }) => PRE + U.textB64(JSON.stringify({ h: host, t: team, n: name, k: token, ...(device ? { d: 1 } : {}) }));
  function readInvite(text) {
    const m = /ET3\.([A-Za-z0-9_-]{20,4000})/.exec(String(text || ''));
    if (!m) { if (/ET[12]\.[\w-]{20}|ETK\d\.[\w-]{20}/.test(String(text || ''))) throw new Error('예전 판(P2P, v1)에서 만든 초대장이나 열쇠 파일이에요. 초대한 분이 새 판으로 바꾸고 새 초대장을 만들어야 해요.'); return null; }
    try {
      const j = JSON.parse(U.unTextB64(m[1])), host = String(j.h).toLowerCase();
      if (!HOST.test(host) || !TEAM.test(j.t) || !TOKEN.test(j.k)) return null;
      return { team: { id: j.t, host, name: cleanName(j.n, '팀', 30) }, token: j.k, device: j.d === 1 };
    } catch { return null; }
  }
  const teamOk = t => !!t && TEAM.test(t.id) && typeof t.host === 'string' && HOST.test(t.host);

  // 연결이 끝난 까닭(웹소켓 닫힘 번호). stop: 다시 해 봐도 소용없으므로 멈춘다
  const WHY = {
    4001: { stop: true, m: '본인 확인에 실패했어요. 새 초대장으로 다시 들어와 주세요.' },
    4002: { stop: true, m: '이 팀의 팀원이 아니에요. 새 초대장을 받아 주세요.' },
    4003: { stop: true, m: '이 팀에서 내보내졌어요. 다시 들어가려면 관리자가 권한을 돌려주어야 해요.' },
    4004: { stop: true, m: '서버에 이 팀이 없어요. 팀장이 팀을 지웠을 수 있어요.' },
    4006: { stop: true, m: '이 초대장은 더 쓸 수 없어요(기한이 지났거나, 쓸 수 있는 횟수를 다 썼거나, 없앤 초대장). 새 초대장을 받아 주세요.' },
    4007: { stop: true, m: '팀 인원이 가득 찼어요.' },
    4008: { stop: true, m: '같은 사람이 너무 많은 창에서 들어와 있어요. 다른 창을 닫아 주세요.' },
    4009: { stop: true, m: '확장과 서버의 판이 달라요. 확장을 새 판으로 바꾸거나, 서버를 올린 사람에게 알려 주세요.' },
    4010: { stop: true, m: '이 기기의 연결을 끊었어요(다른 기기에서 "다른 기기 모두 끊기"를 누름).' },
    4013: { wait: 60000, m: '서버가 저장하지 못했어요(하루 무료 한도나 저장 공간이 찼을 수 있어요). 고친 것은 이 화면에 있고, 다시 이어지면 보내요.' },
    4014: { wait: 600000, m: '오늘 이 팀에서 쓸 수 있는 서버 한도를 다 썼어요. 오전 9시가 지나면 다시 이어져요. 고친 것은 이 화면에 있으니 엔트리에도 저장해 두세요.' },
    4029: { wait: 15000, m: '서버가 잠시 쉬어 달라고 했어요. 곧 다시 이어요.' },
    4040: { wait: 10000, m: '팀장이 아직 이 팀에 들어와 있지 않아요. P2P 팀은 팀장이 들어와 있어야 해요. 들어오면 저절로 이어져요.' },
  };
  return { PROTOCOL, LEVEL, NOBODY, newKey, sign, verify, authText, newToken, tokenHash, PUB, TEAM, TOKEN, MID, BR, LOCK, REASON, cleanName, COLORS, roster, HOST, wsUrl, webUrl, readCreate, invite, readInvite, teamOk, WHY };
});
