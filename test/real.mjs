// 진짜 Cloudflare 실행기(workerd)로 서버를 켠다. wrangler가 이 컴퓨터에서만 돌린다(로그인·배포 없음)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { create } from './lib.mjs';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), SRV = path.resolve(HERE, '../server');
export const ORIGIN = 'https://playentry.org', KEY = 'test-key-' + 'x'.repeat(24), ADMIN = 'test-admin-' + 'y'.repeat(24);
export class Real {
  // conf: 다른 설정 파일로 켤 때(확장이 올린 서버를 그대로 돌려 보는 시험)
  constructor(port = 8799, conf = path.join(HERE, 'worker/wrangler.jsonc')) { this.port = port; this.conf = conf; this.key = KEY; this.host = 'localhost:' + port; this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-srv-')); this.text = ''; }
  async up({ key = KEY, admin = ADMIN, vars = {} } = {}) {
    this.key = key || KEY;
    const args = [path.join(SRV, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--local', '--port', String(this.port), '--inspector-port', String(this.port + 1000), '-c', this.conf, '--persist-to', this.dir, '--show-interactive-dev-session=false'];
    if (key) args.push('--var', 'CREATE_KEY:' + key, '--var', 'ADMIN_KEY:' + admin);
    for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`);
    this.p = spawn(process.execPath, args, { cwd: path.dirname(this.conf), env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [this.p.stdout, this.p.stderr]) s.on('data', d => { this.text = (this.text + d).slice(-20000); if (process.env.V) process.stdout.write(d); });
    for (let i = 0; i < 240; i++) { try { if ((await fetch(`http://${this.host}/`)).ok) return this; } catch { /* 아직 */ } await new Promise(r => setTimeout(r, 250)); }
    throw new Error('서버가 안 켜짐\n' + this.text);
  }
  // 내가 켠 것(과 그 자식)만 끈다
  kill() { const p = this.p; if (!p) return; this.p = null; if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { p.kill(); } } else p.kill('SIGKILL'); }
  async down() { const p = this.p; if (!p) return; const end = new Promise(r => p.once('exit', r)); this.kill(); await end; }
  clean() { try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch { /* 잠긴 파일 */ } }
  get WS() { return class extends WebSocket { constructor(u) { super(u, { headers: { origin: ORIGIN } }); } }; }
  make(pub, name, team) { return create({ host: this.host, key: this.key }, { pub, name, team }, (u, o) => fetch(u, { ...o, headers: { ...o.headers, origin: ORIGIN } })); }
  async probe(t, more = '') { return (await fetch(`http://${this.host}/probe?t=${t}${more}`)).json(); }
}
