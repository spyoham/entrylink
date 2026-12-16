// 실제 엔트리 화면 하나(중계) + 편집기 없는 팀원 39명을 실제 PeerJS·WebRTC로 붙여 잰다. 모두 한 컴퓨터라 회선 지연은 들어 있지 않다.
//   node load40.mjs [사람 수=39] [오브젝트 수=1] [오브젝트마다 블록 묶음 수=0]
// 사람들은 오브젝트를 나누어 고친다. PROF=1이면 중계 화면의 프로파일도 낸다
import { chromium } from '@playwright/test';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url'; import http from 'node:http';
const HERE = path.dirname(url.fileURLToPath(import.meta.url)), EXT = path.resolve(HERE, process.env.EXT || '../extension');
const N = +(process.argv[2] || 39), OBJS = +(process.argv[3] || 1), BIG = +(process.argv[4] || 0), PER = 4;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(50); } throw new Error('기다림 초과 ' + what); };
const libs = ['lib/peerjs.min.js', 'lib/merge.js', 'lib/sync.js', 'lib/conn.js', 'src/util.js', 'src/ident.js', 'src/merge3.js', 'src/repo.js', 'src/host.js', 'src/guest.js', 'src/net.js'];
const srv = http.createServer((q, r) => { const p = decodeURIComponent(q.url.slice(1)); if (libs.includes(p)) { r.setHeader('content-type', 'text/javascript; charset=utf-8'); r.end(fs.readFileSync(path.join(EXT, p))); } else { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>load</title>' + libs.map(l => `<script src="/${l}"></script>`).join('')); } }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entrylink-'));
const ctx = await chromium.launchPersistentContext(path.join(tmp, 'a'), { channel: 'chromium', headless: true, viewport: { width: 1400, height: 860 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
await ctx.addInitScript(() => { try { localStorage.setItem('entrylink-test', '1'); } catch { /* 다른 창 */ } });
const A = ctx.pages()[0];
await A.goto('https://playentry.org/ws/new', { waitUntil: 'domcontentloaded' });
await A.waitForFunction(() => window.__entrylink && __entrylink.adapter.ready(), null, { timeout: 90000 });
await sleep(1500);
if (BIG || OBJS > 1) await A.evaluate(({ n, objs }) => {
  const p = Entry.exportProject(), o = p.objects[0], num = (v, id) => ({ id, type: 'number', params: [String(v)] });
  const mk = k => JSON.stringify(Array.from({ length: n || 1 }, (_, i) => [{ id: 'h' + k + '_' + i, type: 'when_run_button_click', params: [null], x: (i % 10) * 300, y: Math.floor(i / 10) * 400 }, ...Array.from({ length: 8 }, (_, j) => ({ id: 'm' + k + '_' + i + '_' + j, type: 'move_direction', params: [num(i * 10 + j, 'n' + k + '_' + i + '_' + j), null] }))]));
  p.objects = Array.from({ length: objs }, (_, k) => { const c = JSON.parse(JSON.stringify(o)); c.id = 'ob' + String(k).padStart(2, '0'); c.name = '오브젝트' + k; c.script = mk(k); return c; });
  Entry.clearProject(); Entry.loadProject(p); __entrylink.adapter.markAllDirty();
}, { n: BIG, objs: OBJS });
await sleep(1500);
const link = await A.evaluate(async () => { const a = __entrylink.app; await a.createTeam('부하', '중계'); while (a.phase !== 'team') await new Promise(r => setTimeout(r, 100)); return a.makeInvite('editor', null); });
console.log('작품 크기', Math.round(await A.evaluate(() => JSON.stringify(__entrylink.adapter.exportUnits()).length) / 1024), 'KB');
const brs = [], pages = [];
for (let i = 0; i < Math.ceil(N / PER); i++) { const b = await chromium.launch({ channel: 'chromium' }); brs.push(b); const p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/`); pages.push(p); }
const t0 = Date.now();
await Promise.all(pages.map((p, pi) => p.evaluate(async ({ link, from, n }) => {
  const { ErcMerge: M, EtIdent: I, EtRepo: R, EtGuest: G, EtNet: N, EtHost: H, EtUtil: U } = window;
  class Ed { constructor() { this.u = {}; } exportUnits() { return { ...this.u }; } isSafe() { return true; } loadAll(x) { this.u = {}; for (const [k, v] of Object.entries(x)) if (v != null) this.u[k] = v; } apply(a, c, p, re) { re({ ...this.u }, false); for (const [k, v] of Object.entries(a)) if (v == null) delete this.u[k]; else this.u[k] = v; return false; } }
  window.us = [];
  await Promise.all(Array.from({ length: n }, async (_, j) => {
    await new Promise(r => setTimeout(r, (from + j) * 120)); // 사람들이 5초 사이에 몰려 들어옴
    const v = I.readInvite(link), key = await I.newKey(), me = { key, mid: key.mid, name: '손님' + (from + j), inv: v.inv, js: await I.joinSig(v.team, v.jwk, key.mid), by: v.by }, cid = U.rid(6), u = { ed: new Ed(), t0: performance.now() };
    const repo = u.repo = await new R.Repo(new R.MemStore(), {}).open();
    const g = u.g = new G.Guest({ repo, team: v.team, me, adapter: u.ed, cid, hooks: {} });
    const enter = async l => { await g.attach(l); g.sid = l.sid; await g.enter('main'); u.joined ??= performance.now() - u.t0; };
    u.net = new N.Net({ repo, team: v.team, me, cid, log: () => {}, hooks: { makeHost: async io => { const h = new H.Host({ repo, team: v.team, log() {}, ...io }); await h.start(); return h; }, onHost: enter, onGuest: enter, onDown: () => { const t = g.turn(); g.detach(); return t; }, onMessage: m => g.onMessage(m), onAsk: async (m, a) => (m === 'commits' ? a.ids.map(i => repo.commits.get(i)).filter(Boolean) : m === 'wip' ? repo.wip(a.br) : Object.fromEntries(await repo.localBlobs(a.hs))) } });
    u.net.start(); window.us.push(u);
    setInterval(() => { if (g.client) g.client.reconcile(); }, 300);
  }));
}, { link, from: pi * PER, n: Math.min(PER, N - pi * PER) })));
const all = async f => (await Promise.all(pages.map(p => p.evaluate(typeof f === "string" ? `(${f})()` : f)))).flat();
await until(async () => (await all(() => us.filter(u => u.joined).length)).reduce((a, b) => a + b, 0) === N, 120000, '들어오기').catch(async e => { console.log(e.message, JSON.stringify(await all(() => us.map(u => u.net.state)))); });
const js = (await all(() => us.map(u => u.joined || 0))).filter(Boolean).sort((a, b) => a - b);
console.log(`들어온 사람 ${js.length}/${N}, 전체 ${Date.now() - t0}ms, 한 사람 가운데값 ${Math.round(js[js.length >> 1])}ms, 가장 느린 ${Math.round(js.at(-1))}ms`);
// 중계 화면의 보낸 양과 끊김 재기
const sent = async () => A.evaluate(async () => { let n = 0; for (const cs of Object.values(__entrylink.app.net.room.connections)) for (const c of cs) if (c.peerConnection) for (const r of (await c.peerConnection.getStats()).values()) if (r.type === 'data-channel') n += r.bytesSent; return n; });
await A.evaluate(() => { window.__stall = []; let t = performance.now(); setInterval(() => { const n = performance.now(); if (n - t > 60) __stall.push(Math.round(n - t)); t = n; }, 10); });
const s0 = await sent(), lat = [];
for (const p of pages) await p.evaluate(() => { window.G = []; for (const u of us) { const g = u.g, f = g.onMessage.bind(g); g.onMessage = m => { f(m); if (m.t === 'upd') G.push(Date.now()); }; } });
for (let i = 0; i < 5; i++) {
  await all(() => { G.length = 0; return []; });
  const t = await A.evaluate(m => { const t = Date.now(); Entry.do('addThread', [{ type: 'move_direction', params: [{ type: 'number', params: [m] }, null], x: 50, y: 50 }], Entry.playground.object.script.getThreads().length); return t; }, String(900001 + i));
  await sleep(2500);
  const g = await all(() => G); lat.push(g.length === N ? Math.max(...g) - t : '못 받은 사람 ' + (N - g.length));
}
console.log('편집 하나가 마지막 사람에게 닿기까지', lat.join(', '), 'ms · 보낸 양', Math.round((await sent() - s0) / 5 / 1024), 'KB/편집');
await A.evaluate(() => { __stall.length = 0; });
const had = await A.evaluate(() => (Object.values(__entrylink.adapter.exportUnits() || {}).join('').match(/"77"/g) || []).length);
const EDITS = +(process.env.EDITS || 5), IDS = +(process.env.IDS || 4); // IDS=2: 블록 번호가 우연히 겹치는 일을 일부러 자주 만든다(엔트리는 4글자)
const cdp = process.env.PROF ? await ctx.newCDPSession(A) : null;
if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 2000 }); await cdp.send('Profiler.start'); }
// 모두가 5초 동안 1초에 한 번쯤 편집 + 커서 움직임
for (let i = 0; i < pages.length; i++) await pages[i].evaluate(i => { window.PI = i; }, i);
const t1 = Date.now(), s1 = await sent();
await all(`async () => { await Promise.all(us.map(async (u, j) => { const obj = u.g.repo.lives.get('main'), ks = Object.keys(u.ed.u).filter(x => x.startsWith('code:')).sort(), k = ks[(j + 4 * PI) % ks.length]; u.g.link.send({ t: 'where', where: { object: k.slice(5) } }); for (let n = 0; n < ${EDITS}; n++) { const a = JSON.parse(u.ed.u[k]); const b = JSON.parse(JSON.stringify(a.flat().find(b => b.type === 'move_direction'))), id = () => { let x; do x = Math.random().toString(36).slice(2, 2 + ${IDS}); while (u.ed.u[k].includes('"' + x + '"') || x === b.id); return x; }; b.id = id(); b.params[0].id = id(); b.params[0].params = ['77']; b.x = 20 + (n * 137) % 600; b.y = 30 + j * 40; a.push([b]); u.ed.u[k] = ErcMerge.stable(a); u.g.client.reconcile(); for (let q = 0; q < 3; q++) { u.g.link.send({ t: 'cur', c: { x: n * 10 + q, y: j, sel: null } }); await new Promise(r => setTimeout(r, 330)); } } })); return []; }`);
const want = N * EDITS + had;
const count = () => A.evaluate(() => { __entrylink.adapter.markAllDirty(); return (Object.values(__entrylink.adapter.exportUnits() || {}).join('').match(/"77"/g) || []).length; });
let took = 0;
// 무거운 확인은 가끔만: 조용해진 때(마지막으로 받은 때)를 걸린 시간으로 본다
for (let i = 0; i < 60; i++) { await sleep(1500); const last = Math.max(...await all(() => G.slice(-1))); if (Date.now() - last > 3000) { took = last - t1; break; } }
if (cdp) {
  const { profile } = await cdp.send('Profiler.stop'), self = new Map(), tot = new Map(), by = new Map(profile.nodes.map(n => [n.id, n])), par = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) par.set(c, n.id);
  const nm = n => n.callFrame.functionName + ' ' + n.callFrame.url.split('/').pop().slice(0, 24) + ':' + n.callFrame.lineNumber;
  profile.samples.forEach((id, i) => { const d = profile.timeDeltas[i] / 1000, n = by.get(id); self.set(nm(n), (self.get(nm(n)) || 0) + d); const seen = new Set(); for (let x = id; x; x = par.get(x)) { const k = nm(by.get(x)); if (!seen.has(k)) { seen.add(k); tot.set(k, (tot.get(k) || 0) + d); } } });
  const top = (m, n) => [...m].filter(([k]) => !/^\((idle|root|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => Math.round(v) + 'ms ' + k).join('\n  ');
  console.log('스스로 쓴 시간\n  ' + top(self, 14) + '\n안쪽까지\n  ' + top(tot, 40));
}
const st = await A.evaluate(() => ({ stall: __stall.slice() }));
const views = new Set(await all(() => us.map(u => EtUtil.sha(ErcMerge.stable(u.ed.u))))), got = (await all(() => us.slice(0, 1).map(u => (Object.values(u.ed.u).join('').match(/"77"/g) || []).length)))[0];
console.log('팀원 화면이 서로 같음:', views.size === 1, '· 손님에게 남은 편집', got + '/' + want);
 st.sent = await sent() - s1;
console.log(`${N}명이 ${EDITS}번씩 편집(${N * EDITS}번): 다 맞춰질 때까지 ${took}ms, 중계의 실제 엔트리 화면에 남은 편집 ${await count()}/${want}, 중계가 보낸 양 ${(st.sent / 1048576).toFixed(1)}MB (평균 ${(st.sent * 8 / 1e6 / (took / 1000)).toFixed(1)}Mbps), 중계 화면 멈칫 ${st.stall.length}번 가장 길게 ${Math.max(0, ...st.stall)}ms 합 ${st.stall.reduce((a, b) => a + b, 0)}ms`);
// 중계가 갑자기 나감
const t2 = Date.now(); await ctx.close();
const back = async () => (await all(() => us.map(u => u.net.state + (u.g.link ? '' : '?')))).filter(s => s === 'guest' || s === 'host').length;
await until(async () => (await all(() => us.filter(u => u.net.host).length)).reduce((a, b) => a + b, 0) === 1 && (await back()) === N, 90000, '이어받기').catch(async e => console.log(e.message, await back()));
console.log(`중계가 나간 뒤 ${N}명이 다시 다 모이기 ${Date.now() - t2}ms, 중계 ${(await all(() => us.filter(u => u.net.host).length)).reduce((a, b) => a + b, 0)}명`);
for (const b of brs) await b.close(); srv.close(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 잠긴 파일 */ }
process.exit(0);
