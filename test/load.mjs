// 진짜 Cloudflare 실행기에 여러 명을 붙여 무료 한도를 얼마나 쓰는지 잰다: node load.mjs [사람 수] [몇 초] [조각.json]
// 모두 한 컴퓨터에서 돌므로 인터넷 지연은 빠져 있다. 시간당 값은 잰 값을 늘려 셈한 것
import fs from 'node:fs';
import { U, S, M, User, project, blk, thread, sleep, until } from './lib.mjs';
import { Real } from './real.mjs';
const n = +(process.argv[2] || 39), secs = +(process.argv[3] || 60), units = process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : project(20);
process.argv[2] = undefined;
const sv = new Real(8798); await sv.up(); process.on('exit', () => sv.kill());
let sent = 0, got = 0, opens = 0, waits = []; const Base = sv.WS;
const WS = class extends Base { constructor(u) { super(u); opens++; this.addEventListener('message', e => { got += e.data.length; }); } send(s) { if (s !== 'ping') sent++; super.send(s); } };
const server = { host: sv.host, WS, make: (p, name, team) => sv.make(p, name, team) };
let t0 = Date.now(); const a = await User.boss(server, units); await until(() => a.ready, '팀장', 120000); console.log(`작품 ${Math.round(Object.values(units).reduce((x, v) => x + v.length, 0) / 1e4)}만 글자, 팀 만들기 ${Date.now() - t0}ms`);
const tok = (await a.invite({ max: 99 })).token; t0 = Date.now();
const us = [a, ...await Promise.all(Array.from({ length: n - 1 }, (_, i) => a.with('팀원' + i, tok)))]; await until(() => us.every(u => u.ready), '모두 들어옴', 120000); console.log(`${n}명 모두 들어오기 ${Date.now() - t0}ms, 받은 양 ${(got / 1e6).toFixed(0)}MB`); await sleep(1500);
const objs = JSON.parse(a.ed.u.objOrder), probe = () => sv.probe(a.id), p0 = await probe(); sent = 0; got = 0; opens = 0; t0 = Date.now(); let k = 0; const lat = [];
// 저마다 2초에 한 번 고치고, 마우스를 쉬지 않고 움직인다(확장이 보내는 간격 그대로: util.js의 curGap)
const people = us.map(async (u, i) => { let o = objs[i % objs.length]; u.link.send({ t: 'where', where: { object: o, objectName: 'x' } }); await sleep(Math.random() * 2000); const move = (async () => { for (let m = 0; Date.now() - t0 < secs * 1000; m++) { u.link.send({ t: 'cur', c: { x: i, y: m } }); await sleep(U.curGap(n, u.guest.pace) || 1000); } })(); while (Date.now() - t0 < secs * 1000) { const id = 'L' + k++, at = Date.now(), z = us[(i + 7) % us.length]; u.ed.edit('code:' + o, t => [...t, thread(blk('x', [], [], id))]); lat.push(until(() => z.ed.u['code:' + o].includes(`"${id}"`), '닿기', 60000).then(() => Date.now() - at)); await sleep(2000); } await move; });
await Promise.all(people); const s = (Date.now() - t0) / 1000, l = (await Promise.all(lat)).sort((x, y) => x - y); await sleep(1000); const p1 = await probe();
await until(() => us.every(u => S(u.ed.u) === S(a.ed.u)), '모두 같음', 60000); let lost = 0; const all = S(a.ed.u); for (let i = 0; i < k; i++) if (!all.includes(`"L${i}"`) && !all.includes(`\\"L${i}\\"`)) lost++;
const h = x => Math.round(x / s * 3600).toLocaleString();
console.log(`${Math.round(s)}초 동안 편집 ${k}개, 잃은 것 ${lost}, 상대 화면에 닿기까지 가운데 ${l[l.length >> 1]}ms / 95% ${l[Math.floor(l.length * 0.95)]}ms / 가장 늦은 것 ${l.at(-1)}ms`);
console.log(`보낸 말 ${sent}개 → 요청 ${h(sent / 20)}/시간(하루 10만),  쓴 줄 ${p1.rows - p0.rows} → ${h(p1.rows - p0.rows)}/시간(하루 10만),  서버가 보낸 양 ${(got / s / 1e6 * 8).toFixed(1)}Mbps`);
for (const u of us) u.stop(); await sleep(300); await sv.down(); sv.clean(); process.exit(lost ? 1 : 0); void U; void M;
