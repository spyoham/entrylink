// 큰 작품을 40명이 함께 쓸 때 서버가 쓰는 기억을 잰다(Cloudflare는 128MB까지): node mem.mjs 조각.json [사람 수] [힙 한도 MB]
// 조각.json은 편집하는 모양의 { 조각 이름: 글 }. 서버만 힙이 따로 있는 일꾼(worker)에서 돌리고 그 기억만 잰다. 한도를 넘으면 일꾼이 죽는다.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import fs from 'node:fs';
import v8 from 'node:v8';
process.argv.splice(1, 1, 'mem'); const [, , file, people = '40', heap = '100'] = process.argv; process.argv[2] = undefined;
const { Server, Raw, I, U, S, sleep } = await import('./lib.mjs');
if (!isMainThread) {
  v8.setFlagsFromString('--expose-gc'); const gc = (await import('node:vm')).runInNewContext('gc');
  const sv = new Server({ log: (...a) => console.log('[서버]', ...a.map(x => (x && x.stack) || x)) }), socks = new Map(), now = () => { gc(); const h = v8.getHeapStatistics(); return h.used_heap_size + h.external_memory; };
  let peak = 0, sec = 0; const base = now();
  setInterval(() => { peak = Math.max(peak, now() - base); }, 60);
  parentPort.on('message', async m => {
    if (m.make) { const id = await sv.make(...m.make); sv.room(sv.team(id)).rate = () => true; parentPort.postMessage({ made: id }); }
    else if (m.open) { const w = new sv.WS(m.open); socks.set(m.i, w); w.onopen = () => {}; w.onmessage = e => parentPort.postMessage({ i: m.i, data: e.data }); w.onclose = e => parentPort.postMessage({ i: m.i, code: e.code }); }
    else if (m.data) { try { socks.get(m.i).send(m.data); } catch { /* 닫힘 */ } }
    else if (m.stat) { const c = process.threadCpuUsage?.() || { user: 0 }, x = c.user + (c.system || 0); parentPort.postMessage({ stat: { peak, now: now() - base, cpu: (x - sec) / 1000, db: sv.team(m.stat).sql.databaseSize, writes: sv.team(m.stat).sql.writes } }); peak = 0; sec = x; }
  });
  await new Promise(() => {});
}
const w = new Worker(new URL(import.meta.url), { argv: ['-'], resourceLimits: { maxOldGenerationSizeMb: +heap, maxYoungGenerationSizeMb: 8 } });
w.on('error', e => { console.log('서버가 죽음:', e.message); process.exit(1); });
const socks = new Map(); let wait = null, n0 = 0;
w.on('message', m => { if (m.i === undefined) { wait(m); return; } const s = socks.get(m.i); if (m.code) { s.onclose?.({ code: m.code }); socks.delete(m.i); } else s.onmessage?.({ data: m.data }); });
const tell = m => new Promise(ok => { wait = ok; w.postMessage(m); });
const net = { host: 'srv.test', WS: class { constructor(u) { this.i = ++n0; socks.set(this.i, this); w.postMessage({ i: this.i, open: u }); } send(data) { w.postMessage({ i: this.i, data }); } close() {} } };
const units = JSON.parse(fs.readFileSync(file, 'utf8')), get = k => units[k], MB = n => (n / 1048576).toFixed(0) + 'MB';
let t0 = Date.now();
let last; const step = async name => { const ms = Date.now() - t0, { stat: x } = await tell({ stat: id }); last = x; console.log(name.padEnd(34), String(ms).padStart(7) + 'ms', ' 서버 계산', String(Math.round(x.cpu)).padStart(6) + 'ms', ' 기억 가장 많이', MB(x.peak).padStart(6), ' 지금', MB(x.now)); t0 = Date.now(); };
const must = r => { if (r.e) throw new Error(r.e); return r.r; };

const key = await I.newKey(), id = (await tell({ make: [key.pub, '팀장', '큰 팀'] })).made, a = new Raw(net, id); await a.auth(key);
const keys = Object.keys(units), hs = {}; let part = [], n = 0, all = 0;
const push = async () => { if (part.length) must(await a.ask('up', { vs: part })); part = []; n = 0; };
for (const k of keys) { const v = get(k); hs[k] = U.sha(v); if (n + v.length > 9e5) await push(); part.push(v); n += v.length; all += v.length; }
await push(); console.log('작품', Math.round(all / 1e4) + '만 글자,', keys.length, '조각,', people + '명'); await step('올리기');
must(await a.ask('init', { u: hs })); await step('팀 만들기');
const inv = must(await a.ask('invite', { role: 'editor', max: 100 })), team = [a];
await Promise.all(Array.from({ length: people - 1 }, async () => { const r = new Raw(net, id); await r.auth(await I.newKey(), { token: inv.token }); team.push(r); }));
// 모두 한꺼번에 들어와 작품 전체를 받는다
const pull = async (r, want) => { for (let i = 0; i < want.length;) { const o = must(await r.ask('blobs', { hs: want.slice(i, i + 300) })); const got = new Set(Object.keys(o)); if (!got.size) throw new Error('못 받음'); while (i < want.length && got.has(want[i])) i++; } };
const list = [...new Set(Object.values(hs))];
await Promise.all(team.map(async r => { r.send({ t: 'hello', br: 'main' }); await r.wait('welcome', 60000); r.got = []; await pull(r, list); })); await step('모두 한꺼번에 들어와 다 받기');
// 저마다 큰 함수를 고친다
const big = keys.filter(k => k.startsWith('func:')).sort((x, y) => get(y).length - get(x).length), cur = new Map();
let late = 0; // 밀려서 다시 받으라고 들은 횟수
const edit = async (r, k, tag) => { const v = cur.get(k) ?? get(k), j = JSON.parse(v), th = JSON.parse(typeof j.content === 'string' ? j.content : JSON.stringify(j.content)); th.push([{ id: U.rid(3).slice(0, 4), type: 'move_x', params: [{ type: 'number', params: [tag] }, null], statements: [] }]); j.content = typeof j.content === 'string' ? JSON.stringify(th) : th; const w = S(j); const pid = U.rid(4); r.got = []; r.send({ t: 'put', br: 'main', pid, ch: { [k]: { b: U.quick(v), m: U.diff(v, w) } } }); for (let i = 0; i < 6000; i++) { if (r.code) throw new Error('끊김 ' + r.code); if (r.got.some(x => x.t === 'redo')) { late++; r.got = r.got.filter(x => x.pid); r.send({ t: 'hello', br: 'main' }); if ((await r.wait('welcome', 60000)).lastPid === pid) break; } const m = r.got.find(x => x.pid); if (m) { if (m.t !== 'upd') throw new Error(S(m).slice(0, 300)); break; } await sleep(5); } cur.set(k, w); };
for (let j = 0; j < 5; j++) await Promise.all(team.map((r, i) => edit(r, big[(i + j * people) % big.length], 'a' + j))); for (const r of team) r.got = []; await step('저마다 큰 함수를 다섯 번씩 고침'); if (late) console.log('  밀려서 다시 받은 횟수', late);
const c1 = must(await a.ask('commit', { br: 'main', m: '하나' })); await step('커밋');
must(await a.ask('branch', { name: 'b', from: 'main' }));
for (const r of team.slice(0, 5)) r.send({ t: 'hello', br: 'b' }); await sleep(300);
for (let i = 0; i < 5; i++) { const r = team[i], k = big[i + 1], v = cur.get(k), j = JSON.parse(v); j.memo = 'b' + i; const w = S(j); r.got = []; r.send({ t: 'put', br: 'b', pid: 'p' + i, ch: { [k]: { b: U.quick(v), m: U.diff(v, w) } } }); } await sleep(800); for (const r of team) r.got = []; await step('다른 브랜치에서 고침');
const m = must(await a.ask('merge', { from: 'b', to: 'main' })); if (m.conflicts) console.log('겹침', m.conflicts.length); for (const r of team) r.got = []; await step('병합');
const hist = must(await a.ask('sync', {})); const first = must(await a.ask('commits', { ids: hist.cids })).find(c => c.m === '팀 작품 시작');
must(await a.ask('restore', { br: 'main', commit: first.id })); for (const r of team) r.got = []; await step('처음으로 되돌리기');
must(await a.ask('restore', { br: 'main', commit: c1.id || c1 })); for (const r of team) r.got = []; await step('다시 고친 것으로');
console.log('저장소', MB(last.db), ' 쓴 줄', last.writes); process.exit(0);
