// 엔트리링크: 편집기·저장소·통신·화면을 잇는다.
(function (root) {
  'use strict';
  if (root.__entrylinkLoaded) return;
  root.__entrylinkLoaded = true;
  const { ErcSync: Sync, ErcEntry, ErcMerge: M, EtUtil: U, EtIdent: I, EtMerge: M3, EtRepo: R, EtHost: H, EtGuest: G, EtNet: N, EtText: T, EtOverlay, EtUi } = root;
  const VERSION = '1.1';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 안 될 때 "문제 기록 복사"로 붙여 넣을 수 있게 최근 기록을 모아 둔다(작품 내용은 넣지 않음)
  const diag = [];
  const brief = x => { if (x instanceof Error) return `${x.name}: ${x.message} ${String(x.stack || '').split('\n').slice(1, 3).join(' ')}`.slice(0, 300); if (typeof x === 'string') return x.slice(0, 300); try { return String(JSON.stringify(x)).slice(0, 300); } catch { return String(x).slice(0, 200); } };
  // 방 이름·팀원 번호·열쇠처럼 긴 번호는 앞 네 글자만: 이 글은 공개된 곳에 붙여 넣기 쉽다
  const hide = s => s.replace(/[0-9a-f]{16,}|[\w-]{40,}/gi, x => x.slice(0, 4) + '…');
  const log = (...a) => { diag.push(new Date().toTimeString().slice(0, 8) + ' ' + hide(a.map(brief).join(' '))); if (diag.length > 100) diag.shift(); try { console.debug('[엔트리링크]', ...a); } catch { /* 콘솔 없음 */ } };

  const app = { phase: 'home', busyText: '', repo: null, team: null, me: null, guest: null, net: null };
  let book = null, entries = []; // 이 브라우저가 아는 팀들: { team, me: { key, mid, name, inv, js }, invs: { 초대장: 비밀 열쇠 } }
  let release = null, pauseReason = null, asking = false, extT = null, kickT = null, lastWhere = '', cid = U.rid(6);
  const MY = 'entrylink-name';
  const ui = EtUi.create(app);
  const adapter = ErcEntry.create({ onLocalChange: kick, onExternalLoad, isOwnUi: n => ui.isOwn(n), log });
  const overlay = EtOverlay.create({ guest: () => (app.phase === 'team' ? app.guest : null), adapter, where: () => app.where(), person: m => app.person(m), locks: () => app.locks() });
  const nn = v => (v === undefined ? null : v);
  const render = f => { try { ui.render(f); } catch (e) { log('그리기', e); } };
  let drawT = null;
  const soon = () => { if (!drawT) drawT = setTimeout(() => { drawT = null; render(); }, 150); };
  const busy = t => { app.busyText = t; render(true); };
  const client = () => (app.guest ? app.guest.client : null);

  // ── 팀 목록(이 브라우저) ──
  async function openBook() {
    if (book) return;
    const b = new R.IdbStore('entrylink'), kv = (await b.open()).kv;
    // v1.0은 모든 팀을 한 칸에 적었다. 탭 두 개가 서로의 팀을 지울 수 있어 팀마다 따로 적는다
    for (const e of Array.isArray(kv.get('teams')) ? kv.get('teams') : []) if (e && e.team && typeof e.team.id === 'string' && !kv.has('t:' + e.team.id)) await b.put('t:' + e.team.id, e);
    if (kv.has('teams')) await b.put('teams', null);
    book = b;
    await readBook();
  }
  // 팀 목록을 다시 읽는다(다른 탭에서 바뀌었을 수 있음). 모양이 어긋난 것은 건너뛴다 — 하나 때문에 다른 팀까지 못 열면 안 된다
  async function readBook() {
    if (!book) return;
    const list = [];
    for (const [k, e] of await book.kvAll()) {
      if (!k.startsWith('t:') || !e || !I.teamOk(e.team) || !e.me || !e.me.key || typeof e.me.key.pub !== 'string' || !e.me.key.jwk) continue;
      const old = e.me.mid !== I.midOf(e.me.key.pub); // v1.0의 팀: 번호 길이와 서명이 달라 다른 사람과 이을 수 없다
      list.push(entries.find(x => x.team.id === e.team.id && x.me.mid === e.me.mid && Object.assign(x, e)) || Object.assign(e, { old }));
    }
    entries = list;
  }
  const saveEntry = e => { const { old, ...x } = e; return book.put('t:' + e.team.id, x); };
  const entryOf = id => entries.find(x => x.team.id === id);
  app.refreshTeams = () => readBook().then(() => render()).catch(e => log('팀 목록', e));
  app.teams = () => entries.map(e => ({ team: e.team, old: !!e.old, owner: e.team.owner === e.me.key.pub }));

  // 같은 팀을 탭 두 개에서 열면 같은 저장소를 둘이 고쳐 서로의 작업을 지운다. 한 탭만 연다
  function holdTeam(id, ms) {
    if (!navigator.locks) return Promise.resolve(() => {});
    return new Promise((ok, no) => {
      navigator.locks.request('entrylink-' + id, { signal: AbortSignal.timeout(ms) }, () => new Promise(free => ok(free))).catch(() => no(new Error('이 팀이 다른 탭에서 열려 있어요. 그 탭을 쓰거나, 닫은 뒤 다시 눌러 주세요.')));
    });
  }
  app.myName = () => { try { return localStorage.getItem(MY) || ''; } catch { return ''; } };
  const setName = n => { try { localStorage.setItem(MY, n); } catch { /* 다음에 다시 물음 */ } };

  // ── 팀 만들기·들어가기 ──
  function needEditor() { if (!adapter.ready()) throw new Error('엔트리 편집기가 아직 준비되지 않았어요. 잠시 뒤 다시 눌러 주세요.'); if (adapter.isRunning()) throw new Error('실행을 멈춘 뒤 해 주세요.'); adapter.ensureHooks(); }
  app.createTeam = async (name, my) => {
    needEditor();
    if (!name) throw new Error('팀 이름을 적어 주세요.');
    let units = null;
    for (let i = 0; i < 60 && !(units = adapter.exportUnits()); i++) await sleep(100);
    if (!units) throw new Error('작품을 읽지 못했어요.');
    await openBook();
    const key = await I.newKey(), me = { key, mid: key.mid, name: my }, team = { id: U.rid(8), name: name.slice(0, 30), secret: U.rid(16), owner: key.pub };
    const store = new R.IdbStore('entrylink-' + team.id), repo = await new R.Repo(store, { log }).open(), t = Date.now();
    await I.selfRec(team, me, repo);
    repo.putRec({ k: 'b/main', t, by: key.mid, d: { by: key.mid, t } });
    repo.create('main', units, me);
    await repo.flush();
    const e = { team, me };
    entries.push(e); await saveEntry(e); setName(my);
    await start(e, { repo, keep: true });
    ui.open('set');
    ui.toast('팀을 만들었어요. 초대장을 만들어 팀원에게 보내 주세요.', '', 7000);
  };
  app.join = async (text, my) => {
    await openBook(); await readBook();
    const k = /ETK(\d)\.([A-Za-z0-9_-]+)/.exec(text);
    if (k) return joinByKey(k, my);
    const v = I.readInvite(text);
    if (!v) throw new Error('초대 링크가 아니에요. 받은 글을 그대로 붙여 넣어 주세요.');
    let e = entryOf(v.team.id);
    if (e && (e.team.owner !== v.team.owner || e.team.secret !== v.team.secret)) throw new Error('이 브라우저에 있는 팀과 번호만 같고 내용이 다른 초대장이에요. 초대한 분에게 확인해 주세요.');
    if (!e) {
      if (await ui.ask(`'${v.team.name}' 팀에 들어갈까요?`, '아는 사람이 보낸 초대장일 때만 들어가세요.\n팀원끼리는 브라우저가 직접 이어져서 서로의 인터넷 주소(IP)를 알 수 있고, 팀 작품이 이 화면에서 열려요.', [{ label: '들어가기', kind: 'main' }, { label: '취소' }]) !== 0) return;
      const key = await I.newKey();
      e = { team: v.team, me: { key, mid: key.mid, name: my } };
      entries.push(e);
    }
    // 이미 팀원이면 초대장을 바꾸지 않는다(편집자가 보기 초대장을 눌러 보기가 되거나, 못 쓰는 초대장 때문에 못 들어가는 일이 없게)
    if (e.me.ok && e.me.inv) ui.toast('이미 이 팀의 팀원이라 지금 권한 그대로 들어가요. 권한은 팀장이나 관리자가 바꿀 수 있어요.', '', 9000);
    else if (e.team.owner !== e.me.key.pub) Object.assign(e.me, { inv: v.inv, js: await I.joinSig(e.team, v.jwk, e.me.mid), by: v.by });
    await saveEntry(e);
    return app.open(e.team.id, my);
  };
  // 열쇠 파일: 이 파일을 가진 사람은 그 팀원이 된다. 모양을 확인하고, 이미 있는 열쇠는 묻지 않고 바꾸지 않는다
  async function joinByKey(k, my) {
    if (k[1] !== '2') throw new Error('예전 판(v1.0)에서 받은 열쇠 파일이라 이 판에서는 쓸 수 없어요.');
    let x;
    try { x = JSON.parse(U.unTextB64(k[2])); } catch { throw new Error('열쇠 파일 내용이 깨졌어요.'); }
    const key = x && x.me && x.me.key, j = key && key.jwk;
    if (!x || !I.teamOk(x.team) || !j || typeof key.pub !== 'string' || ![j.x, j.y, j.d].every(s => /^[\w-]{43}$/.test(s))) throw new Error('열쇠 파일 내용이 맞지 않아요.');
    const me = { key: { pub: key.pub, mid: I.midOf(key.pub), jwk: { kty: 'EC', crv: 'P-256', x: j.x, y: j.y, d: j.d, ext: true } }, mid: I.midOf(key.pub), name: I.cleanName(x.me.name) };
    if (!await I.verify(key.pub, await I.sign(me.key, 'test').catch(() => ''), 'test')) throw new Error('열쇠 파일 내용이 맞지 않아요.');
    const team = { id: x.team.id, name: I.cleanName(x.team.name), secret: x.team.secret, owner: x.team.owner };
    if (key.pub !== team.owner) { if (!x.me.inv || !x.me.inv.d || typeof x.me.js !== 'string') throw new Error('열쇠 파일 내용이 맞지 않아요.'); Object.assign(me, { inv: x.me.inv, js: x.me.js, by: x.me.by && typeof x.me.by === 'object' ? x.me.by : null }); }
    const had = entryOf(team.id);
    if (had && (had.team.owner !== team.owner || had.team.secret !== team.secret)) throw new Error('이 브라우저에 있는 팀과 번호만 같고 내용이 다른 열쇠 파일이에요.');
    if (had && had.me.mid !== me.mid && had.me.key.pub === had.team.owner) throw new Error('이 브라우저에는 이 팀의 팀장 열쇠가 있어서 다른 열쇠로 바꾸지 않았어요.');
    if (!had || had.me.mid !== me.mid) {
      if (await ui.ask('열쇠 파일로 들어갈까요?', `'${team.name}' 팀에 '${me.name}'님으로 들어가요. 내가 받아 둔 열쇠 파일일 때만 쓰세요.${had ? `\n이 브라우저에 있던 '${had.me.name}'님의 열쇠는 지워져요.` : ''}`, [{ label: '들어가기', kind: 'main' }, { label: '취소' }]) !== 0) return;
      const e = { team, me };
      entries = [...entries.filter(y => y !== had), e];
      await saveEntry(e);
    }
    return app.open(team.id, my);
  }
  // v1.0의 팀: 이 컴퓨터에 남은 작품만 화면에 꺼내 새 팀을 만들 수 있게 한다
  app.salvage = async id => {
    needEditor();
    const b = new R.Repo(new R.IdbStore('entrylink-' + id), { log });
    await b.open();
    try {
      const L = await b.live('main');
      if (!L) throw new Error('이 컴퓨터에 남은 작품이 없어요.');
      if (!adapter.isDefaultProject() && await ui.ask('팀 작품을 꺼낼까요?', '지금 화면의 작품이 사라지고 팀의 작품으로 바뀌어요.', [{ label: '꺼내기', kind: 'main' }, { label: '취소' }]) !== 0) return;
      adapter.loadAll(Object.fromEntries(L.units), { fresh: true });
      ui.toast("작품을 꺼냈어요. '지금 작품으로 팀 만들기'로 새 팀을 만들 수 있어요.", '', 9000);
    } finally { b.close(); }
  };
  // opts.again: 새로고침 뒤 자동으로 다시 들어감(묻지 않음)
  app.open = async (id, my, opts = {}) => {
    const e = entryOf(id);
    if (!e) throw new Error('모르는 팀이에요.');
    if (e.old) throw new Error('v1.0에서 만든 팀이라 이 판에서는 들어갈 수 없어요.');
    if (my) { e.me.name = I.cleanName(my); setName(my); await saveEntry(e); }
    if (!opts.again) {
      if (location.pathname.replace(/\/+$/, '') !== '/ws/new') {
        const i = await ui.ask('새 작품 화면에서 들어가요', '지금 열린 작품에서 들어가면, 엔트리 저장하기를 누를 때 이 작품이 팀 작품으로 덮어써질 수 있어요.', [{ label: '새 작품 화면에서 들어가기', kind: 'main' }, { label: '이 작품에서 들어가기(저장하면 덮어씀)' }, { label: '취소' }]);
        if (i === 0) { try { sessionStorage.setItem(GO, JSON.stringify({ id, at: Date.now() })); } catch { /* 새 화면에서 다시 누르면 됨 */ } location.href = '/ws/new'; return; }
        if (i !== 1) return;
      } else if (adapter.ready() && !adapter.isDefaultProject()) {
        if (await ui.ask('팀 작품으로 바꿀까요?', '지금 화면의 작품이 팀 작품으로 바뀌고, 이 화면에서 만든 것은 사라져요.', [{ label: '바꾸고 들어가기', kind: 'main' }, { label: '취소' }]) !== 0) return;
      }
    }
    needEditor();
    await start(e, opts);
  };

  // keep: 지금 화면이 곧 팀 작품(방금 만든 팀)이라 다시 불러오지 않는다
  async function start(e, opts = {}) {
    let { repo = null, keep = false, br = null } = opts;
    if (app.starting) return;
    app.starting = true;
    if (app.net) await app.leave(true);
    Object.assign(app, { phase: 'busy', team: e.team, me: e.me, cancel: false });
    busy('팀 저장소를 여는 중…');
    try {
      release = await holdTeam(e.team.id, opts.again ? 8000 : 1500); // 새로고침 직후에는 앞 페이지가 닫히기를 잠깐 기다린다
      if (!repo) repo = await new R.Repo(new R.IdbStore('entrylink-' + e.team.id), { log }).open();
      if (e.me.by) await I.takeRecs(e.team, repo, [e.me.by], 2 * I.DAY);
      await I.selfRec(e.team, e.me, repo);
    } catch (x) { if (release) release(); release = null; Object.assign(app, { phase: 'home', busyText: '' }); render(true); throw x; } finally { app.starting = false; }
    app.cancel = true;
    repo.onStoreError = () => { if (!app.warned) { app.warned = true; ui.toast('브라우저 저장 공간에 쓰지 못했어요. 이 컴퓨터에는 작업이 남지 않을 수 있어요. 디스크 공간을 확인해 주세요.', 'warn', 12000); } };
    app.repo = repo;
    repo.gc().catch(x => log('정리', x));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    cid = U.rid(6);
    const g = app.guest = new G.Guest({ repo, team: e.team, me: e.me, adapter, cid, log, hooks });
    g.want_br = br || 'main';
    if (keep) g.keepScreen = true;
    const net = app.net = new N.Net({
      repo, team: e.team, me: e.me, cid, log,
      hooks: {
        makeHost: async io => { const h = new H.Host({ repo, team: e.team, log, ...io }); await h.start(); return h; },
        onHost: (link, host) => { app.host = host; return enter(g, link); },
        onGuest: (link, mid) => { app.host = null; app.hostMid = mid; return enter(g, link); },
        onDown: () => { const n = app.host ? 0 : g.turn(); app.host = null; g.detach(); soon(); return n; },
        onMessage: m => g.onMessage(m),
        onAsk: async (m, a) => {
          if (m === 'commits') return (a.ids || []).map(i => repo.commits.get(i)).filter(c => c && !c.my);
          if (m === 'wip') return repo.wip(a.br);
          if (m === 'blobs') { const o = {}; let n = 0; for (const [h, v] of await repo.localBlobs(a.hs || [])) { if (n > 3e6) break; o[h] = v; n += v.length; } return o; }
          throw new Error('모르는 요청');
        },
        // 어떤 중계가 나를 안 받아 주지만 그 까닭이 확인되지 않음: 따로 편집하게 되므로 알려 준다(10분에 한 번)
        onWarn: why => { if (Date.now() - (app.warnAt || 0) < 6e5) return; app.warnAt = Date.now(); ui.toast(why === 'date' ? I.WHY.date : I.WHY.apart, 'warn', 15000); },
        onRescue: () => ui.toast('이 컴퓨터에 저장된 작업이 깨져서, 온전한 마지막 커밋으로 열었어요.', 'warn', 12000),
        onState: (s, d) => {
          if (app.net !== net) return;
          app.conn = { state: s, detail: d };
          if (s === 'refused') { ui.toast(I.WHY[d] || '들어갈 수 없어요.', 'warn', 12000); setOk(e.team.id, false); setTimeout(() => app.leave(true), 0); return; }
          if (app.phase === 'busy') busy({ search: '팀원을 찾는 중…', wait: I.WHY[d] ? `${I.WHY[d]} 다른 팀원이 들어오는지 계속 보고 있어요.` : d === 'signal' ? '연결 서버(PeerJS)에 닿지 못했어요. 인터넷을 확인해 주세요. 계속 다시 해 보고 있어요.' : '지금 접속한 편집자가 없어요. 편집 권한이 있는 팀원이 들어오면 바로 시작돼요.', guest: '팀 작품을 받는 중…', host: '작품을 여는 중…', solo: '작품을 여는 중…' }[s] || app.busyText);
          soon();
        },
      },
    });
    net.start(keep);
  }
  // 팀에 받아들여진 적이 있는지 적어 둔다(새 초대장을 눌렀을 때 지금 것을 지킬지 정함). net.js가 이미 켜 두었을 수 있으니 견주지 말고 늘 저장한다
  function setOk(id, ok) { const x = entryOf(id); if (x) { x.me.ok = ok; saveEntry(x).catch(e => log('팀 목록 저장', e)); } }
  async function enter(g, link) {
    await g.attach(link);
    g.sid = link.sid;
    let br = g.br || g.want_br;
    if (!app.repo.branches().some(b => b.name === br)) br = 'main';
    if (g.keepScreen) { // 편집기를 다시 불러오지 않고, 지금 화면을 팀 작품과 같은 것으로 본다
      g.keepScreen = false;
      g.client = g.makeClient(); g.br = br;
      g.client.startAsHost(Object.fromEntries((await app.repo.live(br)).units));
    }
    while (!await enterOr(g, link, br)) { /* 예전 커밋으로 되돌린 뒤 다시 */ }
    if (app.guest !== g) return;
    await pruneAside(br).catch(e => log('남겨 둔 작업', e));
    if (app.guest !== g) return;
    hookCommands();
    const first = app.phase !== 'team';
    app.phase = 'team'; app.cancel = false; lastWhere = ''; setOk(app.team.id, true);
    if (first) ui.toast(`'${app.team.name}' 팀에 들어왔어요.`);
    if (first && app.aside().length) ui.toast(`팀에 들어가지 못한 내 작업이 ${app.aside().length}개 있어요. '기록' 탭에서 보고 다시 넣을 수 있어요.`, 'warn', 12000);
    render(true);
  }
  // 작품이 안 열리면(깨진 내용이 들어옴) 예전 커밋으로 되돌릴 길을 준다. 그러지 않으면 아무도 이 브랜치에 들어갈 수 없다
  async function enterOr(g, link, br) {
    try { await g.enter(br); return true; } catch (e) {
      if (!e.load || app.guest !== g || g.link !== link) throw e;
      log('작품이 안 열림', e);
      const r = g.role, can = r.level >= (app.repo.recs.get('b/' + br)?.d.protect ? 2 : 1) && !r.scope, list = can ? app.repo.history(app.repo.headOf(br), 100).filter(c => !c.auto).slice(0, 3) : [];
      const i = await ui.ask(`'${br}' 작품을 열지 못했어요`, `엔트리가 이 작품을 불러오다 멈췄어요. 깨진 내용이 들어갔을 수 있어요.${list.length ? '\n예전 커밋으로 되돌리면 이 브랜치의 모두에게 적용돼요. 지금 내용도 기록에는 남아요.' : '\n관리자나 편집 권한이 있는 사람이 예전 커밋으로 되돌려야 해요.'}`, [...list.map(c => ({ label: `'${c.m}'(으)로 되돌리기 (${EtUi.ago(c.t)})` })), { label: '다시 해 보기', kind: 'main' }, { label: '팀 작업 끝내기' }]);
      if (app.guest !== g) throw e;
      if (i === list.length + 1) { setTimeout(() => app.leave(true), 0); throw e; }
      if (i < list.length) await g.ask('restore', { br, commit: list[i].id, rescue: true }).catch(x => ui.toast(x.message, 'warn'));
      return false;
    }
  }

  // ── 팀에 들어가지 못한 내 작업 ── (연결이 끊긴 채 닫음, 그사이 권한이 바뀜 등. 내 컴퓨터에만 있다)
  app.aside = () => (app.repo ? app.repo.aside() : []);
  async function mergeAside(a) {
    const repo = app.repo, cur = adapter.exportUnits();
    if (!cur) throw new Error('지금은 작품을 읽을 수 없어요. 블록을 놓거나 실행을 멈춘 뒤 다시 해 주세요.');
    const B = await app.unitsAt(a.base || repo.lca(repo.headOf(app.guest.br), a.id)), T2 = await app.unitsAt(a.id), now = new Map(Object.entries(cur).filter(([, v]) => v != null));
    const r = M3.mergeAll(B, now, T2), set = {};
    for (const k of new Set([...now.keys(), ...r.units.keys()])) if (nn(now.get(k)) !== nn(r.units.get(k))) set[k] = nn(r.units.get(k));
    return { cur, set, n: r.conflicts.length };
  }
  async function pruneAside(br) { // 알고 보니 이미 팀에 들어간 것은 조용히 지운다
    for (const a of [...app.aside()]) if (a.br === br) { const r = await mergeAside(a); if (!Object.keys(r.set).length && !r.n) app.dropAside(a.id); }
  }
  app.dropAside = id => { app.repo.setAside(app.aside().filter(x => x.id !== id)); soon(); };
  app.takeAside = async a => {
    const c = client(), r = await mergeAside(a), keys = Object.keys(r.set);
    if (pauseReason || !c || c.inflight) throw new Error('잠시 뒤 다시 해 주세요.');
    if (!keys.length) { app.dropAside(a.id); ui.toast('이미 지금 작품에 모두 들어 있어요.'); return; }
    if (!adapter.isSafe(r.set, r.cur)) throw new Error('블록을 놓거나 입력을 마친 뒤 다시 해 주세요.');
    const full = adapter.apply(r.set, r.cur, k => nn(r.cur[k]), () => {}), E2 = adapter.exportUnits() || {};
    if (full) for (const k of new Set([...Object.keys(r.cur), ...Object.keys(E2)])) if (!(k in r.set) && nn(r.cur[k]) === nn(c.seen.get(k))) c.seen.set(k, nn(E2[k]));
    c.reconcile(); // 여기서부터는 내가 방금 고친 것과 같다: 권한과 잠금도 똑같이 확인된다
    if (!r.n) app.dropAside(a.id);
    ui.toast(r.n ? `넣었어요. ${r.n}곳은 그사이 다른 사람이 고쳐서 지금 작품 쪽을 남겼어요. 남겨 둔 작업은 지우지 않았어요.` : '지금 작품에 넣었어요.', r.n ? 'warn' : '', 9000);
  };
  const hooks = {
    beforeLoad: async msg => { // 끄는 중·실행 중이면 끝난 뒤 바꾼다. 큰 작품은 엔트리가 불러오는 동안 멈추므로 미리 알린다
      for (let i = 0; i < 100 && (adapter.isBusy() || adapter.isRunning()); i++) { if (adapter.isRunning()) adapter.stopRunning(); await sleep(100); }
      for (let i = 0; i < 150 && adapter.flowPending(msg.units); i++) await sleep(100);
      busy('작품을 화면에 넣는 중… 작품이 크면 잠시 멈춰요.');
      await sleep(60);
    },
    onRoster: r => { if (app.net) app.net.recheck(r); },
    onAside: () => ui.toast("혼자 편집해 둔 것이 팀 작품에 합쳐지지 못했어요. 지우지 않고 '기록' 탭에 따로 남겨 두었어요.", 'warn', 12000),
    onChange: what => { if (what === 'people' || what === 'recs') lastWhere = what === 'people' ? lastWhere : ''; soon(); },
    onCursor: (sid, c) => overlay.onCursor(sid, c),
    onNote: (kind, m) => ui.toast(m, kind, 9000),
    onKicked: () => { ui.toast('이제 이 팀의 팀원이 아니에요(내보내졌거나, 쓰던 초대장이 없어졌어요). 화면의 작품은 그대로 있어요.', 'warn', 12000); setOk(app.team.id, false); app.leave(true); },
    onDenied: d => {
      const k = Object.keys(d)[0], why = d[k], lock = why === 'lock' && app.locks().find(l => l.target.includes(k.slice(k.indexOf(':') + 1)));
      ui.toast(`${lock ? `${app.person(lock.by).name}님이 잠근 부분이에요.` : H.REASON[why] || '고칠 수 없는 부분이에요.'} 방금 고친 것은 원래대로 돌아가요.`, 'warn', 6000);
    },
    onConflict: keys => {
      const names = [...new Set(keys.filter(k => /^(code|obj):/.test(k)).map(k => adapter.objectName(k.slice(k.indexOf(':') + 1))).filter(Boolean))];
      ui.toast(`${names.length ? `'${names.join("', '")}' ` : ''}같은 부분을 다른 사람이 먼저 고쳐서, 내 변경 일부가 반영되지 않았어요.`, 'warn', 7000);
    },
    onApplyError: e => { log('작품 반영 실패', e); pause('applyError', '받은 변경을 화면에 넣지 못했어요', '엔트리가 팀 작품을 불러오다 멈춰서 맞추기를 멈췄어요.\n팀 작품을 처음부터 다시 받아 볼까요?', '다시 받기'); },
    onSuspicious: ({ gone, total, wiped }) => pause('suspicious', wiped ? '블록이 한꺼번에 모두 사라졌어요' : '오브젝트가 한꺼번에 사라졌어요',
      (wiped ? `'${wiped.map(k => adapter.objectName(k.slice(5))).filter(Boolean).join("', '")}'의 블록이 한 번에 모두 사라져서` : `오브젝트 ${total}개 중 ${gone || total}개가 한 번에 사라져서`) + ' 팀에 보내기 전에 멈췄어요.\n일부러 지운 게 아니면 팀 작품으로 되돌리세요.', '팀 작품으로 되돌리기', '팀 작품에서도 지우기'),
    onMixedForm: () => { // 엔트리루트 플러그인 블록을 처음 놓음: 화면을 편집 모양으로 바꾼 뒤 이어 간다(lib/entry-adapter.js)
      pauseReason = 'mixed';
      let n = 0;
      const go = () => { const c = client(); if (!c || pauseReason !== 'mixed') return; const r = adapter.convertSavedForm(); if (r === 'done') { pauseReason = null; c.resume(); render(); } else if (r === 'later' && ++n < 40) setTimeout(go, 500); else pause('mixed', '플러그인 블록 모양으로 바꾸지 못했어요', '이 작품에서는 엔트리루트 플러그인 블록을 쓸 수 없어 팀에 보내지 않았어요.', '팀 작품으로 되돌리기'); };
      setTimeout(go, 0);
    },
  };
  // 맞추기를 멈추고 묻는다(한 번에 하나만)
  async function pause(why, title, body, back, keepText) {
    pauseReason = why; render();
    if (asking) return;
    asking = true;
    const i = await ui.ask(title, body, [{ label: back, kind: 'main' }, ...(keepText ? [{ label: keepText, kind: 'red' }] : []), { label: '팀 작업 끝내기' }]).finally(() => { asking = false; });
    const c = client();
    if (!c) return;
    if (i === 0) { try { c.resetToServer(); pauseReason = null; c.reconcile(); } catch (e) { log('다시 받기 실패', e); ui.toast('작품을 불러오지 못해 팀 작업을 끝냈어요.', 'warn', 9000); app.leave(true); } } else if (keepText && i === 1) { pauseReason = null; c.resume({ allowMassDelete: true }); } else app.leave(true);
    render();
  }
  // 엔트리가 작품을 비우거나 다른 작품을 불러오면(우리가 한 것이 아닌 것) 곧바로 멈추고, 같은 작품인지 본다
  function onExternalLoad() {
    const c = client();
    if (!c) return;
    c.paused = true;
    if (!pauseReason) pauseReason = 'external';
    clearTimeout(extT);
    extT = setTimeout(() => {
      const now = client();
      if (!now || pauseReason !== 'external') return;
      const u = adapter.exportUnits();
      if (!u) { onExternalLoad(); return; }
      if (!now.dirtyKeys(u).length) { pauseReason = null; now.resume(); render(); return; }
      pause('external', '다른 작품이 열렸어요', '팀 작품과 맞추는 걸 잠시 멈췄어요.\n되돌리면 지금 화면은 팀 작품으로 바뀝니다.', '팀 작품으로 되돌리기');
    }, 800);
  }
  app.leave = async quiet => {
    const n = app.net;
    if (!n) { app.phase = 'home'; render(true); return; }
    if (quiet !== true && await ui.ask('팀 작업을 끝낼까요?', '작품은 화면에 그대로 있고, 이 뒤로 고치는 것은 팀에 가지 않아요.', [{ label: '끝내기', kind: 'main' }, { label: '취소' }]) !== 0) return;
    app.net = null;
    try {
      const c = client();
      adapter.stopRunning(); // 실행 중에는 작품을 읽을 수 없어, 실행 직전에 고친 것을 놓친다
      if (c) c.flush();
      for (let i = 0; i < (quiet === true ? 3 : 20) && c && c.inflight && app.guest && app.guest.link; i++) await sleep(100);
      if (app.guest) app.guest.stash('팀에서 나갈 때 아직 못 보냄');
    } catch (e) { log('마지막 보내기', e); }
    n.stop();
    const repo = app.repo, free = release;
    release = null;
    Object.assign(app, { phase: 'home', guest: null, host: null, cancel: false, conn: null, busyText: '' });
    pauseReason = null; clearTimeout(extT); overlay.clear(); overlay.banner(null);
    adapter.releaseSavedForm();
    render(true);
    if (repo) await repo.close().catch(e => log('저장소 닫기', e));
    if (free) free();
  };
  app.forget = async id => {
    if (app.team && app.team.id === id) await app.leave(true);
    const free = await holdTeam(id, 1500);
    try {
      await book.put('t:' + id, null); entries = entries.filter(x => x.team.id !== id);
      await new Promise((ok, no) => { const r = indexedDB.deleteDatabase('entrylink-' + id); r.onsuccess = ok; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('다른 탭에서 이 팀을 쓰고 있어 저장소를 지우지 못했어요.')); });
    } finally { free(); }
  };
  app.go = async br => {
    const g = app.guest, c = client();
    if (br === g.br) return;
    if (pauseReason) throw new Error('먼저 멈춘 까닭을 풀어 주세요.');
    if (adapter.isRunning()) adapter.stopRunning();
    // 아직 안 간 내 편집을 먼저 보낸다
    let sent = false;
    for (let i = 0; i < 50 && !sent; i++) { c.flush(); const u = adapter.exportUnits(); sent = !c.inflight && !!u && !c.dirtyKeys(u).length; if (!sent) await sleep(100); }
    if (!sent) throw new Error('아직 팀에 보내지 못한 수정이 있어요. 연결을 확인하고 잠시 뒤 다시 해 주세요.');
    await g.enter(br);
    lastWhere = ''; render(true);
    ui.toast(`'${br}' 브랜치로 옮겼어요.`);
  };

  // ── 편집 감지 ── 바뀐 오브젝트만 읽고, 명령을 거치지 않은 변경은 1.5초마다 조금씩 돌아가며 찾는다
  function kick() { if (!app.guest) return; clearTimeout(kickT); kickT = setTimeout(() => { const c = client(); if (c) { c.reconcile(); soon(); } }, 250); }
  // 어댑터는 마우스를 뗄 때 알려 준다. 키보드로 한 편집(숫자 입력·붙여넣기·되돌리기)도 바로 보내려고 엔트리 명령이 실행될 때마다 본다
  let hooked = null;
  function hookCommands() { const c = root.Entry && root.Entry.commander; if (c && c !== hooked && c.doEvent && c.doEvent.attach) { c.doEvent.attach(null, kick); hooked = c; } }
  setInterval(() => {
    const c = client();
    if (!c) { try { adapter.releaseSavedForm(); } catch { /* 엔트리 준비 전 */ } return; }
    adapter.ensureHooks(); hookCommands(); adapter.scanSome(3); c.reconcile();
  }, 1500);
  setInterval(() => { if (app.guest && app.phase === 'team') app.guest.fill().then(more => { if (more) soon(); }); }, 2500);

  // ── 지금 보는 곳 ──
  app.where = () => {
    const w = adapter.where() || {};
    try {
      const F = root.Entry.Func;
      if (F && F.isEdit && F.targetFunc) { w.func = String(F.targetFunc.id); w.funcName = String(F.targetFunc.description || '').trim() || '함수'; }
      w.run = adapter.isRunning();
    } catch { /* 엔트리 준비 전 */ }
    return w;
  };
  setInterval(() => {
    const g = app.guest;
    if (!g || app.phase !== 'team' || !g.link) { overlay.banner(null); return; }
    const w = app.where(), s = M.stable(w);
    if (s !== lastWhere) { lastWhere = s; g.link.send({ t: 'where', where: w }); soon(); }
    const r = g.role, lock = w.object && app.locks().find(l => l.target === 'obj:' + w.object && l.by !== app.me.mid), prot = r.level < 2 && app.repo.recs.get('b/' + g.br)?.d.protect;
    overlay.banner(w.func ? null : lock ? `${app.person(lock.by).name}님이 잠근 오브젝트예요. 여기서 고친 것은 되돌아가요.` : r.level < 1 ? '보기 권한으로 들어와 있어요. 고친 것은 되돌아가요. 실행해 볼 수는 있어요.' : prot ? `'${g.br}'은(는) 보호된 브랜치예요. 고치려면 엔트리링크 창의 브랜치에서 새로 만들어 주세요.` : r.scope && w.object && !r.scope.objs.includes(w.object) ? '맡은 오브젝트가 아니에요. 여기서 고친 것은 되돌아가요.' : null);
  }, 500);
  let lastSel = null;
  app.selected = () => { try { const b = root.Entry.getMainWS().board; return b.code.object && b.selectedBlockView ? String(b.selectedBlockView.block.id) : null; } catch { return null; } };
  setInterval(() => { const s = app.selected(); if (s !== lastSel) { lastSel = s; if (app.phase === 'team') soon(); } }, 300);

  // ── 화면(ui.js)이 쓰는 것 ──
  app.status = () => { const c = client(), s = c ? c.status() : {}; return { state: app.conn ? app.conn.state : 'off', detail: app.conn && app.conn.detail, sending: s.sending, waiting: s.waiting, paused: pauseReason ? { external: '다른 작품이 열림', applyError: '반영 실패', suspicious: '한꺼번에 지워짐', mixed: '플러그인 블록' }[pauseReason] : null }; };
  app.person = mid => { const m = app.guest && app.guest.roster.get(mid); return { name: m ? m.name : mid === 'auto' ? '자동' : '나간 사람', color: (m && m.color) || '#667' }; };
  app.hostSid = () => (app.host ? app.guest.sid : [...app.guest.people.values()].find(p => p.mid === app.hostMid)?.sid);
  app.locks = () => { const g = app.guest; if (!g || !g.br) return []; const pre = 'l/' + g.br + '/', o = []; for (const [k, r] of app.repo.recs) if (r.d && k.startsWith(pre) && H.LOCK.test(k.slice(pre.length))) o.push({ ...r.d, target: k.slice(pre.length) }); return o; };
  const liveUnits = () => app.repo.lives.get(app.guest.br)?.units || new Map();
  app.lockTitle = l => { const b = /^blk:(.+)#([^#]+)$/.exec(l.target), u = liveUnits(); return b ? `${T.keyTitle(u, b[1])}의 블록` : T.keyTitle(u, l.target); };
  app.blameOf = (bl, ids) => { let best = null; for (const id of ids) { const x = bl[id] || bl['*']; if (x && (!best || x[1] > best[1])) best = x; } return best; };
  app.blockText = id => { const o = app.where().object, u = liveUnits(); let hit = null; const walk = x => { if (hit || !x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(walk); if (x.id === id) { hit = x; return; } walk(x.params); walk(x.statements); }; walk(M3.threadsOf('code:' + o, u.get('code:' + o) ?? null)); return hit ? T.text(hit, u, o) : '(새 블록)'; };
  app.objects = () => { const u = liveUnits(), o = T.parse(u.get('objOrder')) || []; return o.map(id => ({ id, name: T.parse(u.get('obj:' + id))?.name ?? id })); };
  app.follow = w => { try { const e = root.Entry, sc = w.scene && e.scene.getSceneById(w.scene); if (sc && e.scene.selectedScene !== sc) e.scene.selectScene(sc); if (w.object && e.container.getObject(w.object)) e.container.selectObject(w.object); } catch (e) { log('따라가기', e); } };
  app.changedCount = () => { const L = app.repo.lives.get(app.guest.br); if (!L) return 0; try { const s = new Set(); for (const k of Object.keys(app.repo.wip(app.guest.br).ch)) if (k.includes(':')) s.add(k.replace(/^code:/, 'obj:')); else if (k === 'meta') s.add(k); return s.size || (Object.keys(app.repo.wip(app.guest.br).ch).length ? 1 : 0); } catch { return 0; } };
  app.act = async (m, a, done) => { const r = await app.guest.ask(m, a); if (done) ui.toast(done); soon(); return r; };
  app.unitsAt = async id => (id ? app.repo.unitsOf(app.repo.tree(id)) : new Map());
  async function fresh(br) { // 다른 브랜치의 지금 작업본
    const w = await app.guest.ask('wip', { br });
    if (!w) throw new Error(`'${br}' 작품을 찾지 못했어요.`);
    if (w.head && !app.repo.commits.has(w.head)) { const s = await app.guest.ask('sync', { recs: [], cids: [], lives: {} }); app.repo.addCommits(await app.guest.ask('commits', { ids: s.cids.filter(i => !app.repo.commits.has(i)) })); }
    return w;
  }
  app.unitsOf = async br => { if (br === app.guest.br) return new Map(liveUnits()); const w = await fresh(br); return app.repo.unitsOf(app.repo.treeOf(w.head, w.ch)); };
  app.needApprovals = () => app.repo.recs.get('s')?.d.approvals ?? 1;
  app.prs = () => {
    const list = [], by = new Map();
    for (const [k, r] of app.repo.recs) if (k.startsWith('p/')) { const p = { id: k.slice(2), ...r.d, ok: [], no: [], stale: [], comments: [] }; list.push(p); by.set(p.id, p); }
    for (const [k, r] of app.repo.recs) {
      const p = r.d && by.get(k.split('/')[1]);
      if (!p) continue;
      if (k.startsWith('q/')) p.comments.push(r.d);
      if (k.startsWith('v/') && r.by !== p.by) { if (r.d.v === 'no') p.no.push(r.by); else if (r.d.v === 'ok') (p.state !== 'open' || (r.d.head === app.repo.headOf(p.from) && !app.repo.dirty(p.from)) ? p.ok : p.stale).push(r.by); }
    }
    list.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)).forEach((p, i) => { p.n = i + 1; p.comments.sort((a, b) => a.t - b.t); });
    return list.sort((a, b) => (b.state === 'open') - (a.state === 'open') || b.t - a.t);
  };
  app.prUnits = async p => {
    if (p.state === 'merged') { const c = app.repo.commits.get(p.commit); return Promise.all([app.unitsAt(c.p[0]), app.unitsAt(c.id)]); }
    const a = await fresh(p.from), b = await fresh(p.to);
    return Promise.all([app.unitsAt(app.repo.lca(a.head, b.head)), app.repo.unitsOf(app.repo.treeOf(a.head, a.ch))]);
  };
  // 서명이 필요한 일(관리자·팀장)
  const sign = (k, d) => I.signRec(app.team, app.me.key, k, d, app.repo.clock(k));
  const roleRec = (mid, role, scope) => I.roleRec(app.team, app.me.key, app.repo.recs, mid, role, scope, app.repo.clock('c/' + mid));
  // 초대장의 비밀 열쇠는 링크와, 만든 사람의 브라우저에만 있다. 그래서 다시 복사하는 것도 만든 사람만 할 수 있다
  app.inviteLink = r => { const jwk = entryOf(app.team.id)?.invs?.[r.k]; if (!jwk) throw new Error('이 초대장을 만든 사람의 브라우저에서만 복사할 수 있어요. 새로 만들어 주세요.'); return `https://playentry.org/ws/new#entrylink=${I.invite(app.team, { rec: app.repo.recs.get(r.k) || r, jwk, by: app.repo.recs.get('c/' + I.midOf(r.d.by)) })}`; };
  app.makeInvite = async (role, scope) => {
    const v = await I.newInvite(app.team, app.me.key, { role, scope }, app.repo.clock()), e = entryOf(app.team.id);
    await app.act('rec', { list: [v.rec] });
    e.invs = { ...e.invs, [v.rec.k]: v.jwk }; await saveEntry(e);
    return app.inviteLink(v.rec);
  };
  app.invites = () => [...app.repo.recs.values()].filter(r => r.k.startsWith('i/')).sort((a, b) => b.t - a.t).map(r => ({ ...r, mine: !!entryOf(app.team.id)?.invs?.[r.k], used: [...app.repo.recs.values()].filter(m => m.k.startsWith('m/') && m.d.inv && m.d.inv.k === r.k).length }));
  // 없앨 때 이미 이 초대장으로 들어와 있던 사람(keep)을 함께 적는다. 그 밖의 사람은 어느 길로 와도 이 초대장으로는 팀원이 못 된다
  const offInvite = (i, out = null) => sign(i.k, { role: i.d.role, scope: i.d.scope, key: i.d.key, off: true, keep: i.d.off ? i.d.keep || [] : [...app.repo.recs.values()].filter(r => r.k.startsWith('m/') && r.d.inv && r.d.inv.k === i.k).map(r => r.k.slice(2)).filter(m => m !== out && (app.guest.roster.get(m)?.level ?? -1) >= 0) });
  app.revoke = async i => app.act('rec', { list: [await offInvite(i)] }, '이 초대장으로는 더 들어올 수 없어요. 내가 아직 만난 적 없는 사람이 이 초대장으로 들어와 있었다면, 그 사람도 새 초대장이 필요해요.');
  app.setApprovals = async n => app.act('rec', { list: [await sign('s', { approvals: n })] }, '바꿨어요.');
  app.setRole = async (mid, role, scope) => {
    const list = [], t = app.guest.roster.get(mid);
    if (t && t.role === 'admin' && role !== 'admin') { // 관리자를 내리면 그가 서명한 것이 무효가 되므로, 그가 들인 사람들의 권한은 내 서명으로 다시 적는다
      for (const m of app.guest.roster.values()) { const c = app.repo.recs.get('c/' + m.mid), inv = app.repo.recs.get('m/' + m.mid)?.d.inv; if (m.mid !== mid && m.role !== 'owner' && (c ? c.d.by === t.pub : inv && inv.d.by === t.pub)) list.push(await roleRec(m.mid, m.role, m.scope)); }
      for (const r of app.repo.recs.values()) if (r.k.startsWith('i/') && r.d.off && r.d.by === t.pub) list.push(await offInvite(r)); // 그가 없앤 초대장이 되살아나지 않게
      const s = app.repo.recs.get('s'); if (s && s.d.by === t.pub) list.push(await sign('s', { approvals: s.d.approvals }));
    }
    list.push(await roleRec(mid, role, scope));
    // 내보낸 사람이 같은 링크로 새 사람인 척 다시 들어오지 못하게 그 초대장도 없앤다(이미 들어온 다른 사람은 그대로)
    const used = role === 'none' && app.repo.recs.get(app.repo.recs.get('m/' + mid)?.d.inv?.k), off = used && !used.d.off;
    if (off) list.push(await offInvite(used, mid));
    return app.act('rec', { list }, role !== 'none' ? '권한을 바꿨어요.' : off ? '내보냈어요. 이 사람이 쓴 초대장도 없앴으니, 다른 사람은 새 초대장으로 들이세요. 내가 아직 만난 적 없는 사람이 같은 초대장으로 들어와 있었다면, 그 사람도 새 초대장이 필요해요.' : '내보냈어요.');
  };
  app.exportKey = () => {
    const e = entryOf(app.team.id), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['ETK2.' + U.textB64(JSON.stringify({ team: e.team, me: e.me }))], { type: 'text/plain' })); a.download = `엔트리링크 열쇠 (${app.team.name} - ${app.me.name}).txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  app.diagnostics = () => [`엔트리링크 v${VERSION} · ${location.pathname} · ${app.phase}`, `연결 ${JSON.stringify(app.conn)} · 중계 ${app.host ? '나' : '남'} · 사람 ${app.guest ? app.guest.people.size : 0}`, `맞추기 ${JSON.stringify(client() ? client().status() : null)} · 멈춤 ${pauseReason || '-'}`, app.repo ? `커밋 ${app.repo.commits.size} · 조각 ${app.repo.has.size} · 못 받은 조각 ${app.repo.missing().length}` : '', navigator.userAgent, '--- 최근 기록 ---', ...diag].join('\n');

  // ── 페이지가 닫히거나 새로 열릴 때 ──
  // 엔트리는 새 작품을 처음 저장하면 그 작품 주소로 페이지를 새로 연다. 같은 작품이면 같은 브랜치에 다시 들어간다
  const GO = 'entrylink-go', BACK = 'entrylink-back';
  window.addEventListener('pagehide', () => {
    if (!app.net) return;
    // 닫히는 중에는 기다릴 수 없다. 못 보낸 편집은 따로 남기고(이미 간 것이면 다음에 열 때 지워진다), 지금 있는 것을 바로 쓴다.
    // 내가 중계면 방금 보낸 편집이 곧 작업본에 들어가므로, 그다음에 한 번 더 쓴다
    const repo = app.repo, h = app.host;
    try { adapter.stopRunning(); const c = client(); if (c) c.flush(); if (app.guest) app.guest.stash('창이 닫힐 때 아직 못 보냄'); } catch { /* 닫히는 중 */ }
    repo.saveNow();
    if (h) h.run(() => repo.saveNow());
    app.net.leaving();
    if (app.phase === 'team') { let objs = []; try { objs = JSON.parse(client().server.get('objOrder') || '[]'); } catch { /* 빈 목록 */ } try { sessionStorage.setItem(BACK, JSON.stringify({ code: app.team.id, cid: app.guest.br, at: Date.now(), objs })); } catch { /* 다시 누르면 됨 */ } }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (app.repo && app.net) app.repo.flush().catch(() => {}); } else if (app.phase === 'home') app.refreshTeams(); });
  window.addEventListener('pageshow', e => { if (e.persisted && app.net) location.reload(); });
  const take = k => { try { const v = JSON.parse(sessionStorage.getItem(k) || 'null'); sessionStorage.removeItem(k); return v; } catch { return null; } };
  (async () => {
    await openBook();
    render();
    const path = location.pathname.replace(/\/+$/, ''), t0 = Date.now(), go = take(GO), back = take(BACK), inv = (() => { try { const v = sessionStorage.getItem('entrylink-inv'); sessionStorage.removeItem('entrylink-inv'); return v; } catch { return null; } })();
    if (inv) ui.set('inv', inv);
    const ready = async () => { while (!adapter.ready()) { if (Date.now() - t0 > 120000) return false; await sleep(300); } return true; };
    if (inv) { if (await ready()) ui.open(); return; }
    if (go && t0 - go.at < 60000 && await ready()) { await app.open(go.id, null, { again: adapter.isDefaultProject() }); return; }
    if (back && t0 - back.at < Sync.REJOIN_MS && await ready()) for (let i = 0; i < 60 && app.phase === 'home'; i++) { // 저장한 작품은 엔트리가 페이지를 연 뒤 늦게 불러온다
      if (Sync.rejoinTarget(back, { path, objIds: adapter.objectIds(), isDefault: path === '/ws/new' && adapter.isDefaultProject(), now: t0 })) { await app.open(back.code, null, { again: true, br: back.cid }); return; }
      await sleep(500);
    }
  })().catch(e => { log('시작', e); ui.toast(e.message, 'warn'); });

  // 시험에서만 안을 들여다본다(test/). 평소에는 다른 스크립트가 팀 열쇠를 쉽게 집어 가지 못하게 내놓지 않는다
  try { if (localStorage.getItem('entrylink-test') === '1') root.__entrylink = { app, adapter, overlay, ui, version: VERSION }; } catch { /* 저장소 없음 */ }
})(typeof self !== 'undefined' ? self : this);
