// 가짜 Cloudflare API. 진짜 wrangler도, 확장의 '서버 만들기'(extension/src/cf.js)도 여기에 대고 돌려 본다. Cloudflare에는 닿지 않는다.
// 받은 요청을 모두 적어 두고(log), 올라온 서버를 이 컴퓨터의 진짜 실행기로 켤 수 있게 꺼내 준다(unpack).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
export const ACC = 'a'.repeat(32), TOKEN = 'tok_' + 'T'.repeat(36);
export function parts(buf, type) {
  const b = /boundary=(?:"([^"]+)"|([^;]+))/.exec(type), sep = Buffer.from('--' + (b[1] || b[2])), res = [];
  for (let i = buf.indexOf(sep); i >= 0;) { const j = buf.indexOf(sep, i + sep.length); if (j < 0) break; const p = buf.subarray(i + sep.length + 2, j - 2), h = p.indexOf('\r\n\r\n'), head = p.subarray(0, h).toString(); res.push({ name: /name="([^"]*)"/.exec(head)[1], file: (/filename="([^"]*)"/.exec(head) || [])[1], type: (/content-type: *(.+)/i.exec(head) || [])[1] || '', body: p.subarray(h + 4) }); i = j; }
  return res;
}
export class FakeCf {
  // sub: 계정의 주소 이름(없으면 아직 안 정한 새 계정), verified: 이메일 확인을 했는가, taken: 남이 쓰는 주소 이름
  constructor({ token = TOKEN, accounts = [{ id: ACC, name: '내 계정' }], sub = null, verified = true, taken = ['taken'] } = {}) {
    Object.assign(this, { token, accounts, sub, verified, taken, scripts: new Map(), files: new Map(), jwts: new Map(), log: [], n: 0 });
  }
  // 한 요청에 답한다: { status, json }
  handle(method, target, headers, body = Buffer.alloc(0)) {
    const u = new URL(target, 'http://x'), p = u.pathname.replace(/^\/client\/v4/, ''), auth = String(headers.authorization || ''), type = String(headers['content-type'] || '');
    const e = { method, path: p, query: u.search, auth, headers, body, parts: type.startsWith('multipart/') ? parts(body, type) : null };
    this.log.push(e);
    const ok = (result, status = 200) => ({ status, json: { success: true, errors: [], messages: [], result } }), no = (status, code, message) => ({ status, json: { success: false, errors: [{ code, message }], messages: [], result: null } });
    const m = /^\/accounts\/([0-9a-f]{32})\/workers(\/.*)$/.exec(p), up = m && m[2] === '/assets/upload';
    if (up ? !this.jwts.has(auth.replace(/^Bearer /, '')) : auth !== 'Bearer ' + this.token) return no(401, 10000, 'Authentication error');
    if (p === '/accounts') return { status: 200, json: { ...ok(this.accounts).json, result_info: { page: 1, per_page: 50, count: this.accounts.length, total_count: this.accounts.length } } };
    if (p === '/memberships') return no(403, 9109, 'Unauthorized to access requested resource');
    if (!m || !this.accounts.some(a => a.id === m[1])) return no(404, 7003, 'No route for the URI');
    const [, , rest] = m, s = /^\/scripts\/([^/]+)(\/.*)?$/.exec(rest), name = s && s[1], sc = s && this.scripts.get(name), json = () => JSON.parse(body.toString());
    if (rest === '/subdomain') {
      if (method === 'GET') return this.sub ? ok({ subdomain: this.sub }) : no(404, 10007, 'workers.api.error.not_found');
      const want = json().subdomain;
      if (this.taken.includes(want)) return no(409, 10031, 'workers.api.error.subdomain_unavailable');
      this.sub = want; return ok({ subdomain: want });
    }
    if (/^\/subdomains\/[^/]+$/.test(rest)) return no(404, 10032, 'not found');
    if (/^\/services\/[^/]+$/.test(rest)) { const x = this.scripts.get(rest.slice(10)); return x ? ok({ id: rest.slice(10), default_environment: { environment: 'production', script: { tag: 't', last_deployed_from: 'wrangler', ...(x.tag ? { migration_tag: x.tag } : {}) } } }) : no(404, 10090, 'workers.api.error.service_not_found'); }
    if (/^\/workers\/[^/]+$/.test(rest)) return no(404, 10007, 'workers.api.error.not_found');
    if (up) {
      const session = this.jwts.get(auth.replace(/^Bearer /, ''));
      for (const f of e.parts) { if (!session.want.includes(f.name)) return no(400, 10304, 'unexpected file'); this.files.set(f.name, { type: f.type, bytes: Buffer.from(f.body.toString(), 'base64') }); }
      const done = 'done-' + ++this.n; this.jwts.set(done, { done: session.manifest });
      return ok({ jwt: done }, 201);
    }
    if (!s) return no(404, 7003, 'No route for the URI');
    if (s[2] === '/assets-upload-session' && method === 'POST') {
      const manifest = json().manifest, want = Object.values(manifest).map(x => x.hash).filter(h => !this.files.has(h)), jwt = (want.length ? 'session-' : 'done-') + ++this.n;
      for (const [k, v] of Object.entries(manifest)) if (!k.startsWith('/') || !/^[0-9a-f]{32}$/.test(v.hash) || !Number.isInteger(v.size)) return no(400, 10304, 'bad manifest');
      this.jwts.set(jwt, want.length ? { want, manifest } : { done: manifest });
      return ok({ jwt, buckets: want.length ? [want] : [] });
    }
    if (!s[2] && method === 'PUT') {
      if (!this.verified) return no(403, 10034, 'workers.api.error.email_verification_required');
      const meta = JSON.parse(e.parts.find(x => x.name === 'metadata').body.toString()), mod = e.parts.find(x => x.name === meta.main_module), mig = meta.migrations, assets = meta.assets && this.jwts.get(meta.assets.jwt);
      if (!mod || mod.type !== 'application/javascript+module') return no(400, 10021, 'no main module');
      if (meta.assets && (!assets || !assets.done)) return no(400, 10304, 'assets not uploaded');
      const tag = sc ? sc.tag : null, needs = meta.bindings.filter(b => b.type === 'durable_object_namespace').map(b => b.class_name), have = new Set(sc ? sc.classes : []);
      if (mig) { if ((mig.old_tag || null) !== tag) return no(412, 10079, 'migration tag precondition failed'); for (const st of mig.steps || []) for (const c of st.new_sqlite_classes || []) { if (have.has(c)) return no(400, 10074, 'class already exists'); have.add(c); } }
      if (needs.some(c => !have.has(c))) return no(400, 10061, 'Durable Object class has no migration');
      const secrets = { ...(sc && (meta.keep_bindings || []).includes('secret_text') ? sc.secrets : {}) };
      for (const b of meta.bindings) if (b.type === 'secret_text') secrets[b.name] = b.text;
      this.scripts.set(name, { meta, module: mod.body, manifest: assets ? assets.done : {}, tag: mig ? mig.new_tag : tag, classes: [...have], secrets, enabled: sc ? sc.enabled : false, ups: (sc ? sc.ups : 0) + 1 });
      return ok({ id: name, etag: 'e', startup_time_ms: 3, deployment_id: 'd', tag: 't' });
    }
    if (!sc) return no(404, 10007, 'workers.api.error.script_not_found');
    if (s[2] === '/settings') return ok({ bindings: sc.meta.bindings.map(({ text, ...b }) => (b.type === 'secret_text' ? b : { ...b, text })), compatibility_date: sc.meta.compatibility_date });
    if (s[2] === '/secrets') return ok(Object.keys(sc.secrets).map(n => ({ name: n, type: 'secret_text' })));
    if (s[2] === '/deployments') return ok({ deployments: [] });
    if (s[2] === '/subdomain') { if (method === 'POST') sc.enabled = json().enabled === true; return ok({ enabled: sc.enabled, previews_enabled: false }); }
    return no(404, 7003, 'No route for the URI');
  }
  // 진짜 주소로 듣는다(wrangler나 node에서 부를 때)
  async listen() {
    this.http = http.createServer((q, r) => { const chunks = []; q.on('data', d => chunks.push(d)).on('end', () => { let a; try { a = this.handle(q.method, q.url, q.headers, Buffer.concat(chunks)); } catch (x) { a = { status: 500, json: { success: false, errors: [{ code: 0, message: 'fake: ' + x.message }] } }; } r.writeHead(a.status, { 'content-type': 'application/json' }); r.end(JSON.stringify(a.json)); }); });
    await new Promise(go => this.http.listen(0, '127.0.0.1', go));
    this.base = `http://127.0.0.1:${this.http.address().port}/client/v4`;
    return this;
  }
  close() { if (this.http) this.http.close(); }
  // 올라온 서버를 폴더에 풀어, wrangler가 묶지 않고 그대로 돌리게 한다. 돌려주는 것: 설정 파일의 길
  unpack(name, dir) {
    const sc = this.scripts.get(name), cfg = sc.meta.assets.config, pub = path.join(dir, 'public');
    fs.mkdirSync(pub, { recursive: true }); fs.writeFileSync(path.join(dir, sc.meta.main_module), sc.module);
    for (const [file, { hash }] of Object.entries(sc.manifest)) fs.writeFileSync(path.join(pub, file), this.files.get(hash).bytes);
    if (cfg._headers) fs.writeFileSync(path.join(pub, '_headers'), cfg._headers);
    const vars = Object.fromEntries(sc.meta.bindings.filter(b => b.type === 'plain_text').map(b => [b.name, b.text]));
    fs.writeFileSync(path.join(dir, 'wrangler.json'), JSON.stringify({ name, main: sc.meta.main_module, no_bundle: true, compatibility_date: sc.meta.compatibility_date, assets: { directory: 'public', run_worker_first: cfg.run_worker_first },
      durable_objects: { bindings: sc.meta.bindings.filter(b => b.type === 'durable_object_namespace').map(b => ({ name: b.name, class_name: b.class_name })) }, migrations: [{ tag: sc.tag, new_sqlite_classes: sc.classes }], vars }));
    return path.join(dir, 'wrangler.json');
  }
}
