// 실제 만들기 화면(playentry.org/ws/new, 로그인 없음)을 여러 브라우저로 열고, 서버는 이 컴퓨터의 진짜 Cloudflare 실행기로 돌린다.
// 엔트리에는 아무것도 저장하지 않는다. e2e*.mjs가 함께 쓴다.   --show: 창을 보이게
import { chromium } from '@playwright/test';
import { Real, KEY } from './real.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), EXT = path.resolve(HERE, process.env.EXT || '../extension'), SHOTS = path.join(HERE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
// LIVE=1이면 이 컴퓨터의 실행기 대신 실제로 올린 서버(server/MY-KEY.txt)에 붙고, 만든 팀은 끝에 지운다. 서버를 껐다 켜는 시험(e2e, e2e_features)에는 쓸 수 없다
const LIVE = process.env.LIVE && /^\s*(https:\/\/(\S+?)\/#[0-9A-Za-z_-]{24,})\s*$/m.exec(fs.readFileSync(path.join(HERE, '../server/MY-KEY.txt'), 'utf8'));
export const sv = LIVE ? { host: LIVE[2], kill() {}, async down() {}, clean() {} } : new Real(8790); if (!LIVE) await sv.up({ vars: { MAX_TEAMS: '20' } });
const WHERE = LIVE ? LIVE[1] : `http://${sv.host}/#${KEY}`;
let pass = 0, fail = 0;
export const ok = (c, n, x) => { if (c) { pass++; console.log('  ok  ', n); } else { fail++; console.log('  FAIL', n, x === undefined ? '' : JSON.stringify(x)?.slice(0, 500)); } };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const until = async (f, ms = 20000) => { const t = Date.now(); let v, e; for (;;) { try { v = await f(); e = null; } catch (x) { e = x; } if (v) return v; if (Date.now() - t > ms) { if (e) console.log('       ', e.message.slice(0, 300)); return null; } await sleep(150); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-'));
const users = [];
export const frames = []; // 브라우저가 서버와 주고받은 말 모두: [이름, 'in' | 'out', 글]
// 확장의 안을 들여다보게 한 사본(src/main.js 끝의 '(시험 자리)'를 바꾼다). 그 자리가 없는 옛 판은 localStorage의 값을 보던 판이라 그것도 적어 준다
const copies = new Map();
function hooked(from) {
  if (copies.has(from)) return copies.get(from);
  const to = path.join(tmp, 'ext' + copies.size), main = path.join(to, 'src/main.js');
  fs.cpSync(from, to, { recursive: true });
  fs.writeFileSync(main, fs.readFileSync(main, 'utf8').replace('// (시험 자리)', 'root.__entrylink = { app, adapter, overlay, ui, version: VERSION };'));
  copies.set(from, to);
  return to;
}
// opts: ext 다른 확장 폴더, dir 다시 쓸 브라우저 폴더
export async function user(name, { ext: from = EXT, dir = path.join(tmp, 'u' + users.length) } = {}) {
  const ext = hooked(from);
  const ctx = await chromium.launchPersistentContext(dir, { channel: 'chromium', headless: !process.argv.includes('--show'), viewport: { width: 1400, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--disable-features=LocalNetworkAccessChecks'] }); // 마지막 것은 사이트가 이 컴퓨터의 서버에 붙어도 되냐는 물음을 끔(진짜 서버에서는 안 물음)
  await ctx.addInitScript(() => { try { localStorage.setItem('entrylink-test', '1'); } catch { /* 다른 창 */ } }); // 옛 판(e2e_upgrade)은 이 값을 보고 안을 내놓는다
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://playentry.org' });
  const u = { name, ctx, dir, page: ctx.pages()[0] || await ctx.newPage(), errs: [] };
  u.page.on('websocket', w => { if (!w.url().includes('/t/')) return; w.on('framesent', f => frames.push([name, 'out', String(f.payload)])); w.on('framereceived', f => frames.push([name, 'in', String(f.payload)])); });
  u.page.on('pageerror', e => { if (/EtUi|EtNet|entrylink|chrome-extension/.test(e.stack || '')) u.errs.push(e.message); });
  u.ev = (f, a) => u.page.evaluate(f, a);
  u.ui = s => u.page.locator('#entrylink-root').locator(s);
  u.open = async (hash = '') => {
    for (let i = 0; ; i++) { try { await u.page.goto('https://playentry.org/ws/new' + hash, { waitUntil: 'domcontentloaded', timeout: 60000 }); break; } catch (e) { if (i >= 2) throw e; console.log('       엔트리가 늦음, 다시 엶'); } }
    // 엔트리가 "저장하지 않은 작품을 먼저 열까요?"를 물으면 아니요
    u.page.getByText('아니요', { exact: true }).first().click({ timeout: 20000 }).catch(() => {});
    await u.page.waitForFunction(() => window.__entrylink && __entrylink.adapter.ready(), null, { timeout: 45000 }).catch(async e => { await u.shot('notready_' + name); console.log('준비 안 됨', await u.ev(() => ({ url: location.href, loaded: !!window.__entrylinkLoaded, api: !!window.__entrylink, entry: typeof Entry, vis: document.visibilityState, txt: document.body.innerText.slice(0, 300) }))); throw e; });
    await sleep(1500);
    for (let i = 0; i < 8; i++) { const n = u.page.locator('div.next:visible').first(); if (await n.count()) await n.click({ timeout: 2000 }).catch(() => {}); else { const d = u.page.getByText('완료', { exact: true }).first(); if (await u.page.locator('.tooltipGuide').count() && await d.count()) await d.click({ timeout: 2000 }).catch(() => {}); else break; } await sleep(400); }
  };
  // 팀에 들어가기를 누르고 묻는 창마다 들어간다고 답한다
  u.enter = async () => {
    await u.ui('button').filter({ hasText: '팀에 들어가기' }).click();
    for (const t of [/^들어가기$/, /^바꾸고 들어가기$/]) await u.ui('.modal button.main').filter({ hasText: t }).click({ timeout: 2500 }).catch(() => {});
  };
  // 지금 작품으로 팀 만들기
  u.make = async team => { await u.panel(); await u.ui('[data-n=name]').fill(name); await u.ui('[data-n=team]').fill(team); await u.ui('[data-n=where]').fill(WHERE); await u.ui('button').filter({ hasText: '지금 작품으로 팀 만들기' }).click(); return until(async () => (await u.state()).phase === 'team', 90000); };
  u.join = async (link, as = name) => { await u.panel(); await u.ui('[data-n=inv]').fill(link); await u.ui('[data-n=name]').fill(as); await u.enter(); };
  u.mid = () => u.ev(() => __entrylink.app.me.mid);
  u.panel = async t => { await u.ev(t => __entrylink.ui.open(t), t); };
  u.state = () => u.ev(() => ({ phase: __entrylink.app.phase, conn: __entrylink.app.conn, busy: __entrylink.app.busyText, st: __entrylink.app.status(), br: __entrylink.app.guest?.br }));
  u.units = () => u.ev(() => { const a = __entrylink.adapter; a.markAllDirty(); return a.exportUnits(); });
  u.code = () => u.ev(() => JSON.stringify(Entry.playground.object.script.toJSON()));
  // 블록 묶음 하나를 지금 오브젝트에 더한다(사람이 놓는 것과 같은 명령)
  u.add = (blocks, x = 60, y = 60) => u.ev(({ blocks, x, y }) => { const b = JSON.parse(JSON.stringify(blocks)); b[0].x = x; b[0].y = y; Entry.do('addThread', b, Entry.playground.object.script.getThreads().length); }, { blocks, x, y });
  u.shot = n => u.page.screenshot({ path: path.join(SHOTS, n + '.png') });
  users.push(u);
  return u;
}
export const num = n => ({ type: 'number', params: [String(n)] });
export const move = n => ({ type: 'move_direction', params: [num(n), null] });
export const start = { type: 'when_run_button_click', params: [null] };
export const same = async (...us) => until(async () => { const a = await Promise.all(us.map(u => u.code())); return a.every(x => x === a[0]); }, 15000);
export async function done() { if (LIVE) for (const u of users) { const gone = await u.ev(async () => { const a = __entrylink.app; if (a.guest?.role?.role !== 'owner') return null; await a.delTeam(a.team.name); return true; }).catch(e => e.message); if (gone !== null) console.log('       시험팀 지우기:', gone); }
  for (const u of users) { if (u.errs.length) ok(false, `${u.name} 페이지 오류 없음`, u.errs); await u.ctx.close().catch(() => {}); } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 잠긴 파일 */ } await sv.down(); sv.clean(); console.log(`\n${pass} 통과, ${fail} 실패`); process.exit(fail ? 1 : 0); }
process.on('unhandledRejection', async e => { console.log('멈춤', e); for (const u of users) { try { console.log(u.name, await u.ev(() => __entrylink.app.diagnostics())); await u.shot('stop_' + u.name); } catch { /* 닫힘 */ } } fail++; await done(); });
process.on('exit', () => sv.kill()); // 시험이 중간에 죽어도 내가 켠 서버는 남기지 않는다
export { fs, tmp, path };
