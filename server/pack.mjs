// 확장에 넣을 서버 꾸러미를 만든다: npm run pack     (extension/server/에 씀. 서버 코드·public·wrangler.jsonc를 고치면 다시 돌린다)
// 진짜 wrangler를 이 컴퓨터 안의 가짜 Cloudflare API에 대고 돌려서, 보내는 것을 그대로 받아 적는다.
// 그래서 확장의 '서버 만들기'가 올리는 서버는 npm run setup이 올리는 것과 한 글자도 다르지 않다. Cloudflare에는 닿지 않고 로그인도 쓰지 않는다.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), OUT = path.resolve(process.argv[2] || path.join(HERE, '../extension/server')), CLI = path.join(HERE, 'node_modules/wrangler/bin/wrangler.js');
const stop = m => { console.error('\n[멈춤] ' + m); process.exit(1); };
if (!fs.existsSync(CLI)) stop('먼저 이 폴더에서 npm install 을 해 주세요.');

// 주석이 있는 JSON(wrangler.jsonc)을 읽는다. 글 안의 //는 건드리지 않는다
function jsonc(text) {
  let out = '', i = 0;
  while (i < text.length) {
    const c = text[i], d = text[i + 1];
    if (c === '"') { const j = i; for (i++; text[i] !== '"'; i++) if (text[i] === '\\') i++; out += text.slice(j, ++i); }
    else if (c === '/' && d === '/') { while (i < text.length && text[i] !== '\n') i++; }
    else if (c === '/' && d === '*') { i = text.indexOf('*/', i) + 2; }
    else { out += c; i++; }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}
function parts(buf, type) {
  const b = /boundary=(?:"([^"]+)"|([^;]+))/.exec(type), sep = Buffer.from('--' + (b[1] || b[2])), res = [];
  for (let i = buf.indexOf(sep); i >= 0;) { const j = buf.indexOf(sep, i + sep.length); if (j < 0) break; const p = buf.subarray(i + sep.length + 2, j - 2), h = p.indexOf('\r\n\r\n'), head = p.subarray(0, h).toString(); res.push({ name: /name="([^"]*)"/.exec(head)[1], type: (/content-type: *(.+)/i.exec(head) || [])[1] || '', body: p.subarray(h + 4) }); i = j; }
  return res;
}

// 가짜 API: 처음 올리는 계정인 것처럼 답한다. 모르는 요청이 오면 wrangler가 달라진 것이니 멈춘다
const got = {}, strange = [];
const api = http.createServer((q, r) => {
  const chunks = [];
  q.on('data', d => chunks.push(d)).on('end', () => {
    const body = Buffer.concat(chunks), p = new URL(q.url, 'http://x').pathname.replace(/^\/client\/v4\/accounts\/[0-9a-f]{32}\/workers/, ''), m = q.method;
    const ok = (result, status = 200) => { r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify({ success: true, errors: [], messages: [], result })); };
    const no = code => { r.writeHead(404, { 'content-type': 'application/json' }); r.end(JSON.stringify({ success: false, errors: [{ code, message: 'not found' }], messages: [], result: null })); };
    if (m === 'GET' && /^\/services\/[^/]+$/.test(p)) return no(10090);
    if (m === 'GET' && /^\/workers\/[^/]+$/.test(p)) return no(10007);
    if (m === 'GET' && /^\/scripts\/[^/]+\/secrets$/.test(p)) return ok([]);
    if (m === 'GET' && /^\/scripts\/[^/]+\/deployments$/.test(p)) return ok({ deployments: [] });
    if (m === 'GET' && /^\/scripts\/[^/]+\/settings$/.test(p)) return ok({ bindings: [] });
    if (m === 'GET' && p === '/subdomain') return ok({ subdomain: 'pack' });
    if (m === 'POST' && /^\/scripts\/[^/]+\/assets-upload-session$/.test(p)) { got.manifest = JSON.parse(body).manifest; return ok({ jwt: 'pack', buckets: [Object.values(got.manifest).map(x => x.hash)] }); }
    if (m === 'POST' && p === '/assets/upload') { got.files = parts(body, q.headers['content-type']); return ok({ jwt: 'pack' }, 201); }
    if (m === 'PUT' && /^\/scripts\/[^/]+$/.test(p)) { got.upload = parts(body, q.headers['content-type']); got.query = new URL(q.url, 'http://x').search; return ok({ id: 'pack', etag: 'pack', startup_time_ms: 1, deployment_id: 'pack', tag: 'pack' }); }
    if (/^\/scripts\/[^/]+\/subdomain$/.test(p)) { if (m === 'POST') got.sub = { body: JSON.parse(body), date: q.headers['cloudflare-workers-script-api-date'] }; return ok({ enabled: m === 'POST', previews_enabled: false }); }
    strange.push(m + ' ' + p); no(7003);
  });
});
await new Promise(go => api.listen(0, '127.0.0.1', go));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLOUDFLARE|CF|WRANGLER)_/i.test(k)));
const run = spawn(process.execPath, [CLI, 'deploy'], { cwd: HERE, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, CI: '1', NO_COLOR: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${api.address().port}/client/v4`, CLOUDFLARE_API_TOKEN: 'pack-'.repeat(8), CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32) } });
let said = ''; for (const s of [run.stdout, run.stderr]) s.on('data', d => { said += d; });
const code = await new Promise(go => run.on('close', go)); api.close();
if (code !== 0 || strange.length || !got.upload || !got.manifest || !got.files || !got.sub) stop(`wrangler가 예상과 다르게 움직였어요(${code}). ${strange.join(', ')}\n${said.slice(-3000)}`);

const conf = jsonc(fs.readFileSync(path.join(HERE, 'wrangler.jsonc'), 'utf8')), meta = JSON.parse(got.upload.find(x => x.name === 'metadata').body.toString());
const mod = got.upload.filter(x => x.name !== 'metadata');
if (mod.length !== 1 || mod[0].name !== meta.main_module || mod[0].type !== 'application/javascript+module') stop('서버가 파일 하나로 묶이지 않았어요: ' + mod.map(x => x.name));
if (mod[0].body.includes('\r')) stop('묶은 서버에 줄바꿈(CR)이 섞였어요.');
if (meta.bindings.some(b => /secret/.test(b.type))) stop('꾸러미에 비밀 값이 들어가려 했어요.');
// 처음 올릴 때 wrangler가 보낸 것이 설정의 migrations와 맞는지. 확장은 서버가 이미 있으면 여기서 필요한 만큼만 보낸다(extension/src/cf.js의 migrate)
const first = { new_tag: conf.migrations.at(-1).tag, steps: conf.migrations.map(({ tag, ...rest }) => rest) };
if (JSON.stringify(meta.migrations) !== JSON.stringify(first)) stop('migrations가 예상과 달라요: ' + JSON.stringify(meta.migrations));
if (got.sub.body.enabled !== true || got.sub.body.previews_enabled !== false) stop('주소 설정이 예상과 달라요.');
delete meta.migrations; delete meta.package_dependencies; delete meta.assets.jwt;
const version = JSON.parse(fs.readFileSync(path.join(HERE, '../extension/manifest.json'), 'utf8')).version, shown = JSON.parse(fs.readFileSync(path.join(HERE, 'public/version.json'), 'utf8')).entrylink;
if (shown !== version) stop(`server/public/version.json(${shown})과 extension/manifest.json(${version})의 판이 달라요.`);
const assets = Object.entries(got.manifest).map(([file, { hash, size }]) => {
  const f = got.files.find(x => x.name === hash), bytes = Buffer.from(f.body.toString(), 'base64'), text = bytes.toString('utf8');
  if (bytes.length !== size || !Buffer.from(text, 'utf8').equals(bytes) || text.includes('\r')) stop(file + ': 글이 아니거나 줄바꿈(CR)이 섞였어요.');
  return { path: file, hash, type: f.type, text };
}).sort((a, b) => (a.path < b.path ? -1 : 1));
const pack = { v: version, name: conf.name, module: mod[0].name, sha: createHash('sha256').update(mod[0].body).digest('hex'), query: got.query, date: got.sub.date, meta, migrations: conf.migrations, assets };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'worker.js'), mod[0].body);
fs.writeFileSync(path.join(OUT, 'pack.json'), JSON.stringify(pack, null, 1) + '\n');
console.log(`꾸러미를 만들었어요: ${OUT}\n  판 ${version} · 서버 ${(mod[0].body.length / 1024).toFixed(0)}KB · 고정 파일 ${assets.map(a => a.path).join(' ')}`);
