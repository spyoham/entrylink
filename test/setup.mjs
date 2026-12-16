// 서버 올리기(server/setup.mjs) 시험. Cloudflare에는 닿지 않는다: wrangler를 흉내 내는 가짜를 쓴다
import { spawn } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { ok, test, done } from './lib.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-setup-test-')), f = n => path.join(dir, n), src = path.resolve(import.meta.dirname, '../server');
fs.mkdirSync(f('node_modules/wrangler/bin'), { recursive: true }); fs.copyFileSync(path.join(src, 'setup.mjs'), f('setup.mjs')); fs.writeFileSync(f('package.json'), '{"type":"module"}');
fs.writeFileSync(f('node_modules/wrangler/package.json'), '{"type":"commonjs"}');
fs.writeFileSync(f('node_modules/wrangler/bin/wrangler.js'), `const fs = require('fs'), a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(f('calls'))}, a.join(' ') + '\\n');
if (a[0] === 'whoami') console.log(JSON.stringify({ loggedIn: fs.existsSync(${JSON.stringify(f('in'))}) })); else if (a[0] === 'login') fs.writeFileSync(${JSON.stringify(f('in'))}, '');
else { if (fs.existsSync(${JSON.stringify(f('broken'))})) process.exit(1); fs.copyFileSync(a[a.indexOf('--secrets-file') + 1], ${JSON.stringify(f('secret'))}); fs.writeFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, JSON.stringify({ type: 'wrangler-session' }) + '\\n' + JSON.stringify({ type: 'deploy', targets: [process.env.HOME_URL] }) + '\\n'); }`);
const bodies = [], web = http.createServer((q, r) => { let t = ''; q.on('data', d => { t += d; }).on('end', () => { const m = JSON.parse(t); bodies.push([q.method, q.url, q.headers.origin, m]); r.statusCode = m.key === JSON.parse(fs.readFileSync(f('secret'), 'utf8')).CREATE_KEY ? 400 : 403; r.end('{}'); }); });
await new Promise(go => web.listen(0, 'localhost', go)); const home = 'http://localhost:' + web.address().port;
const run = (...a) => new Promise(go => { const p = spawn(process.execPath, [f('setup.mjs'), ...a], { env: { ...process.env, HOME_URL: home } }); let t = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { t += d; }); p.on('close', code => go({ code, t })); });
const mine = () => fs.readFileSync(f('MY-KEY.txt'), 'utf8'), secret = () => JSON.parse(fs.readFileSync(f('secret'), 'utf8')).CREATE_KEY, temps = () => fs.readdirSync(os.tmpdir()).filter(x => x.startsWith('entrylink-setup-') && !x.startsWith('entrylink-setup-test-')).length, t0 = temps();
let k1;
await test('처음: 로그인하고, 열쇠를 만들고, 올리고, 주소를 알려 줌', async () => { const r = await run(); k1 = secret(); ok(r.code === 0 && /다 됐어요/.test(r.t) && r.t.includes(`${home}/#${k1}`) && k1.length >= 32, '결과', r); ok(mine().includes(`${home}/#${k1}`), '파일'); const c = fs.readFileSync(f('calls'), 'utf8'); ok(/login/.test(c) && !c.includes(k1), '명령줄에 열쇠가 없음', c); ok(bodies[0][0] === 'POST' && bodies[0][1] === '/new' && bodies[0][2] === 'https://playentry.org', '확인'); ok(temps() === t0, '비밀이 든 임시 폴더를 지움'); });
await test('다시 돌리면 열쇠는 그대로, --new-key면 새것', async () => { await run(); ok(secret() === k1, '그대로'); await run('--new-key'); ok(secret() !== k1 && mine().includes(secret()) && !mine().includes(k1), '새것'); });
await test('올리지 못하면 그렇다고 하고, 열쇠는 잃지 않음', async () => { const k = secret(); fs.writeFileSync(f('broken'), ''); const r = await run(); ok(r.code === 1 && /올리지 못했어요/.test(r.t) && !/다 됐어요/.test(r.t), '실패', r); fs.rmSync(f('broken')); await run(); ok(secret() === k, '열쇠'); ok(temps() === t0, '임시 폴더'); });
web.close(); fs.rmSync(dir, { recursive: true, force: true }); done();
