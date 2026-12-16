// P2P로 쓰던 사람(v1.1)이 확장만 새 판으로 바꿨을 때: 그때 팀의 작품을 꺼내 새 팀을 만들 수 있는가. 옛 확장은 이 저장소의 기록에서 꺼낸다
import { execFileSync } from 'node:child_process';
import { user, ok, until, sleep, done, tmp, path, fs, move, start } from './browser.mjs';
const OLD = '7370bce', dir = path.join(tmp, 'v1'); fs.mkdirSync(dir);
for (const f of execFileSync('git', ['ls-tree', '-r', '--name-only', OLD, '--', '../extension'], { cwd: import.meta.dirname, encoding: 'utf8' }).split('\n').filter(Boolean)) { const p = path.join(dir, f.replace(/^\.\.\//, '')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, execFileSync('git', ['show', `${OLD}:./${f}`], { cwd: import.meta.dirname, maxBuffer: 3e7 })); }
const O = await user('옛사람', { ext: path.join(dir, 'extension') }); await O.open();
await O.panel(); await O.ui('[data-n=name]').fill('옛사람'); await O.ui('[data-n=team]').fill('옛 팀'); await O.ui('button').filter({ hasText: '지금 작품으로 팀 만들기' }).click();
ok(await until(async () => (await O.state()).phase === 'team', 60000), 'v1.1로 팀을 만듦', await O.state());
await O.add([start, move(7301)]); await sleep(1500); await O.ev(() => __entrylink.app.act('commit', { br: 'main', m: '옛 커밋' })); await O.add([start, move(7302)], 300, 300); await sleep(3000); // 뒤의 것은 커밋하지 않은 채
await O.ctx.close();
const N = await user('옛사람', { dir: O.dir }); await N.open();
ok(!(await N.code()).includes('7301'), '(새 화면은 빈 작품)'); await N.panel(); const body = await N.ui('.body').innerText(); ok(body.includes('옛 팀'), '옛 팀이 목록에 보임', body.slice(0, 300)); await N.shot('12_upgrade');
await N.ui('button').filter({ hasText: '꺼내기' }).first().click(); await N.ui('.modal button.main').click();
ok(await until(() => N.ui('.toast').filter({ hasText: '작품을 꺼냈어요' }).count(), 15000), '꺼냄', await N.ui('.toast').allInnerTexts());
ok(await until(async () => { const c = await N.code(); return c.includes('"7301"') && c.includes('"7302"'); }), '커밋한 것과 커밋하지 않은 것이 모두 있음', (await N.code()).slice(0, 300));
ok(await N.make('새 팀'), '꺼낸 작품으로 새 팀을 만듦', await N.state()); ok((await N.code()).includes('"7302"'), '새 팀의 작품');
await done();
