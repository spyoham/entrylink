// 내 Cloudflare 계정에 엔트리링크 서버를 올린다(확장의 '서버 만들기' 화면이 쓴다). 명령창 없이 토큰 하나로.
// 보내는 것은 wrangler가 보내는 것과 같다: server/pack.mjs가 진짜 wrangler의 요청을 받아 적어 server/pack.json과 worker.js로 넣어 두었다.
// 토큰은 받은 자리에서만 쓰고 어디에도 적지 않으며, 요청은 api.cloudflare.com으로만 간다.
(function (root, factory) {
  const api = factory();
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) module.exports = api;
  else root.EtCf = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const API = 'https://api.cloudflare.com/client/v4';
  const NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/, ACC = /^[0-9a-f]{32}$/, TOKEN = /^[A-Za-z0-9_-]{20,300}$/;
  // 토큰을 만드는 화면. 권한이 미리 골라져 있다: Workers 프로그램 고치기(서버 올리기), 계정 정보 읽기(내 계정 번호 알아내기)
  const TOKEN_PAGE = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent(JSON.stringify([{ key: 'workers_scripts', type: 'edit' }, { key: 'account_settings', type: 'read' }])) + '&accountId=*&zoneId=all&name=EntryLink';

  class CfError extends Error { constructor(text, why, more) { super(text); this.why = why; Object.assign(this, more); } }
  const TEXT = {
    token: "토큰이 아닌 것 같아요. '토큰 만드는 화면 열기'에서 만든 토큰을 그대로 붙여 넣어 주세요(빈칸이나 다른 글이 섞이면 안 돼요).",
    net: 'Cloudflare에 닿지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.',
    auth: "토큰이 맞지 않거나, 지워졌거나, 권한이 모자라요. '토큰 만드는 화면 열기'로 토큰을 새로 만들어 주세요.",
    email: 'Cloudflare 계정의 이메일 확인이 아직 안 됐어요. 가입할 때 받은 확인 메일의 링크를 누른 뒤 다시 눌러 주세요. 메일이 없으면 Cloudflare에 로그인하면 다시 보낼 수 있어요.',
    taken: '그 이름은 다른 사람이 쓰고 있어요. 다른 이름을 적어 주세요.',
    busy: 'Cloudflare가 잠시 뒤에 다시 하래요. 1분쯤 뒤에 다시 눌러 주세요.',
  };
  // Cloudflare의 오류를 쉬운 말로. 모르는 것은 받은 글을 그대로 붙인다(토큰은 들어 있지 않다)
  function why(status, e) {
    const code = e && e.code, msg = String((e && e.message) || '').slice(0, 300);
    if (code === 10034 || /email_verification_required/.test(msg)) return 'email';
    if (code === 10031) return 'taken';
    if (status === 429) return 'busy';
    if (status === 401 || [1000, 6003, 6111, 9106, 9109, 10000].includes(code)) return 'auth';
    return null;
  }

  // token으로 Cloudflare를 부르는 도구. opts는 시험에서만 쓴다
  function client(token, opts) {
    const f = (opts && opts.fetch) || ((...a) => fetch(...a)), base = (opts && opts.base) || API;
    if (typeof token !== 'string' || !TOKEN.test(token)) throw new CfError(TEXT.token, 'token');
    const call = async (method, path, o) => {
      const { body, headers, auth } = o || {};
      let r, j = null;
      try { r = await f(base + path, { method, body, headers: { authorization: 'Bearer ' + (auth || token), ...headers }, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch { throw new CfError(TEXT.net, 'net'); }
      try { j = await r.json(); } catch { /* Cloudflare의 오류 화면 */ }
      if (r.ok && j && j.success === true) return j.result;
      const e = (j && Array.isArray(j.errors) && j.errors[0]) || {}, w = why(r.status, e);
      throw new CfError(w ? TEXT[w] : `Cloudflare가 받아 주지 않았어요(${r.status}${e.code ? ' · ' + e.code : ''}): ${String(e.message || '까닭을 알려 주지 않았어요').slice(0, 300)}`, w || 'other', { status: r.status, code: e.code });
    };
    return { call, get: path => call('GET', path), send: (method, path, o, headers) => call(method, path, { body: JSON.stringify(o), headers: { 'content-type': 'application/json', ...headers } }) };
  }
  const none = e => e instanceof CfError && (e.status === 404 || e.code === 10007 || e.code === 10090);

  // 이 토큰으로 쓸 수 있는 계정들
  async function accounts(c) { return (await c.get('/accounts?per_page=50') || []).filter(a => a && ACC.test(a.id)).map(a => ({ id: a.id, name: String(a.name || '').slice(0, 80) })); }
  // 계정의 주소 이름(○○.workers.dev의 ○○). 아직 없으면 null
  async function subdomain(c, acc) { try { return (await c.get(`/accounts/${acc}/workers/subdomain`)).subdomain || null; } catch (e) { if (none(e)) return null; throw e; } }
  async function claim(c, acc, name) { if (!NAME.test(name)) throw new CfError('이름은 영어 소문자·숫자·-만 쓸 수 있고, -로 시작하거나 끝날 수 없어요.', 'name'); return (await c.send('PUT', `/accounts/${acc}/workers/subdomain`, { subdomain: name })).subdomain; }
  // 그 이름의 프로그램이 계정에 이미 있는가. ours: 엔트리링크 서버인가(다른 프로그램을 덮어쓰지 않으려고), tag: 저장소 모양의 판, vars: 지금 설정(명령창으로 바꿔 올렸는지 보려고)
  async function look(c, acc, name) {
    let svc;
    try { svc = await c.get(`/accounts/${acc}/workers/services/${name}`); } catch (e) { if (none(e)) return { exists: false }; throw e; }
    const script = (svc && svc.default_environment && svc.default_environment.script) || {}, set = await c.get(`/accounts/${acc}/workers/scripts/${name}/settings`);
    const has = (n, cls) => ((set && set.bindings) || []).some(b => b.type === 'durable_object_namespace' && b.name === n && b.class_name === cls);
    const vars = Object.fromEntries(((set && set.bindings) || []).filter(b => b.type === 'plain_text' && typeof b.text === 'string').map(b => [String(b.name), b.text]));
    return { exists: true, ours: has('TEAM', 'Team') && has('INDEX', 'Index'), tag: script.migration_tag || null, vars };
  }
  // 저장소 모양을 어디서부터 바꿔야 하는가(wrangler의 getMigrationsToUpload와 같다). 이미 최신이면 undefined
  function migrate(list, tag) {
    const last = list[list.length - 1].tag, steps = l => l.map(({ tag: _, ...rest }) => rest);
    if (!tag) return { new_tag: last, steps: steps(list) };
    const at = list.findIndex(m => m.tag === tag);
    if (at < 0) throw new CfError('이 서버는 이 확장보다 새 판으로 올린 것이에요. 확장을 새 판으로 바꾼 뒤 다시 해 주세요.', 'newer');
    return at === list.length - 1 ? undefined : { old_tag: tag, new_tag: last, steps: steps(list.slice(at + 1)) };
  }
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const b64 = text => { const u = new TextEncoder().encode(text); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const newKey = () => { const u = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

  // 서버를 올린다. pack: server/pack.json, code: server/worker.js의 글, tag: look()이 알려 준 것(처음이면 없음)
  // keys: { create, admin } 새로 넣을 열쇠. 없으면 서버에 있던 열쇠를 그대로 둔다. uploaded: 서버 프로그램이 올라간 바로 뒤에 부른다
  async function deploy(c, acc, name, pack, code, { keys, tag, say = () => {}, uploaded } = {}) {
    if (!ACC.test(acc) || !NAME.test(name)) throw new CfError('계정이나 서버 이름이 맞지 않아요.', 'name');
    if (hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))) !== pack.sha) throw new CfError('확장에 든 서버 파일이 달라졌어요. 확장을 다시 받아 덮어쓴 뒤 해 주세요.', 'broken');
    const at = `/accounts/${acc}/workers/scripts/${name}`, meta = JSON.parse(JSON.stringify(pack.meta)), move = migrate(pack.migrations, tag);
    say('고정 파일 올리는 중…');
    const session = await c.send('POST', at + '/assets-upload-session', { manifest: Object.fromEntries(pack.assets.map(a => [a.path, { hash: a.hash, size: new TextEncoder().encode(a.text).length }])) });
    let jwt = session.jwt;
    for (const bucket of session.buckets || []) {
      const form = new FormData();
      for (const hash of bucket) { const a = pack.assets.find(x => x.hash === hash); if (!a) throw new CfError('Cloudflare가 모르는 파일을 달라고 했어요.', 'other'); form.append(hash, new File([b64(a.text)], hash, { type: a.type })); }
      jwt = ((await c.call('POST', `/accounts/${acc}/workers/assets/upload?base64=true`, { body: form, auth: session.jwt })) || {}).jwt || null;
    }
    if (!jwt) throw new CfError('고정 파일을 올렸다는 확인을 받지 못했어요. 다시 눌러 주세요.', 'other');
    meta.assets.jwt = jwt;
    if (move) meta.migrations = move;
    if (keys) meta.bindings.push({ name: 'CREATE_KEY', type: 'secret_text', text: keys.create }, { name: 'ADMIN_KEY', type: 'secret_text', text: keys.admin });
    say('서버 프로그램 올리는 중…');
    const form = new FormData();
    form.set('metadata', JSON.stringify(meta));
    form.set(pack.module, new File([code], pack.module, { type: 'application/javascript+module' }));
    await c.call('PUT', at + pack.query, { body: form });
    if (uploaded) uploaded();
    say('주소 여는 중…');
    await c.send('POST', at + '/subdomain', { enabled: true, previews_enabled: false }, { 'cloudflare-workers-script-api-date': pack.date });
  }
  const home = (name, sub) => `https://${name}.${sub}.workers.dev`;
  // 두 판을 견준다: a가 b보다 새것이면 양수
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };

  return { API, TOKEN_PAGE, NAME, ACC, TOKEN, CfError, TEXT, client, accounts, subdomain, claim, look, migrate, deploy, newKey, home, newer };
});
