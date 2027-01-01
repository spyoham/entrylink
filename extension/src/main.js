// 엔트리링크: 편집기·저장소·통신·화면을 잇는다.
(function (root) {
  'use strict';
  if (root.__entrylinkLoaded) return;
  root.__entrylinkLoaded = true;
  const { ErcSync: Sync, ErcEntry, ErcMerge: M, EtUtil: U, EtIdent: I, EtMerge: M3, EtRepo: R, EtGuest: G, EtNet: N, EtText: T, EtOverlay, EtUi, EtP2P: P2P } = root;
  const VERSION = '2.3';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 안 될 때 "문제 기록 복사"로 붙여 넣을 수 있게 최근 기록을 모아 둔다(작품 내용은 넣지 않음)
  const diag = [];
  const brief = x => { if (x instanceof Error) return `${x.name}: ${x.message} ${String(x.stack || '').split('\n').slice(1, 3).join(' ')}`.slice(0, 300); if (typeof x === 'string') return x.slice(0, 300); try { return String(JSON.stringify(x)).slice(0, 300); } catch { return String(x).slice(0, 200); } };
  // 서버 주소와, 팀 번호·열쇠·초대장처럼 긴 번호는 가린다: 이 글은 공개된 곳에 붙여 넣기 쉽다
  const hide = s => (app.team && app.team.host ? s.split(app.team.host).join('(서버)') : s).replace(/[0-9a-f]{16,}|[\w-]{30,}/gi, x => x.slice(0, 4) + '…');
  const log = (...a) => { diag.push(new Date().toTimeString().slice(0, 8) + ' ' + hide(a.map(brief).join(' '))); if (diag.length > 100) diag.shift(); try { console.debug('[엔트리링크]', ...a); } catch { /* 콘솔 없음 */ } };

  const app = { phase: 'home', busyText: '', repo: null, team: null, me: null, guest: null, net: null };
  // 이 브라우저가 아는 팀들: { team: { id, host, name }, me: { key, mid, name, token, ok, why, owner }, links: { 초대장 번호: 토큰 } }
  // 비밀 열쇠(key.priv)는 브라우저가 쥐고 있고 꺼내 볼 수 없다. old: 서버가 없던 v1(P2P)의 팀 — 작품만 꺼낼 수 있다
  let book = null, opening = null, entries = [];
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
  const openBook = () => (opening ||= (async () => {
    const b = new R.IdbStore('entrylink'), kv = (await b.open()).kv;
    // v1.0은 모든 팀을 한 칸에 적었다
    for (const e of Array.isArray(kv.get('teams')) ? kv.get('teams') : []) if (e && e.team && typeof e.team.id === 'string' && !kv.has('t:' + e.team.id)) await b.put('t:' + e.team.id, e);
    if (kv.has('teams')) await b.put('teams', null);
    book = b;
    await readBook();
  })().catch(e => { opening = null; throw e; }));
  // 팀 목록을 다시 읽는다(다른 탭에서 바뀌었을 수 있음). 모양이 어긋난 것은 건너뛴다 — 하나 때문에 다른 팀까지 못 열면 안 된다
  async function readBook() {
    if (!book) return;
    const list = [];
    for (const [k, e] of await book.kvAll()) {
      if (!e || !e.team || !e.me) continue;
      if (k.startsWith('t:') && /^[\w-]{4,64}$/.test(e.team.id)) list.push({ team: { id: e.team.id, name: I.cleanName(e.team.name, '팀', 30) }, me: {}, old: true });
      else if (k.startsWith('t3:') && I.teamOk(e.team) && e.me.key && typeof e.me.key.pub === 'string' && e.me.key.priv) { const had = entries.find(x => !x.old && x.team.id === e.team.id); list.push(had && app.me === had.me ? had : e); }
    }
    entries = list;
  }
  const saveEntry = e => book.put('t3:' + e.team.id, e);
  const hubDb = id => 'entrylink-hub-' + id; // P2P 팀의 방장이 팀을 담아 두는 곳
  const dropDb = name => new Promise((ok, no) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = ok; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('다른 탭에서 이 팀을 쓰고 있어 저장소를 지우지 못했어요.')); });
  const entryOf = id => entries.find(x => x.team.id === id);
  const dbOf = e => (e.old ? 'entrylink-' : 'entrylink3-') + e.team.id;
  app.refreshTeams = () => readBook().then(() => render()).catch(e => log('팀 목록', e));
  app.teams = () => entries.map(e => ({ team: e.team, p2p: !!e.team.host && P2P.isP2P(e.team.host), hub: !!e.hub, old: !!e.old, owner: !!e.me.owner, been: e.me.ok !== undefined, why: e.me.ok === false && I.WHY[e.me.why] ? I.WHY[e.me.why].m : '' }));

  // 같은 팀을 탭 두 개에서 열면 이 컴퓨터의 사본을 둘이 고쳐 서로의 작업을 지운다. 한 탭만 연다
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
  async function screenUnits() {
    let units = null;
    for (let i = 0; i < 60 && !(units = adapter.exportUnits()); i++) await sleep(100);
    if (!units) throw new Error('작품을 읽지 못했어요.');
    return Object.fromEntries(Object.entries(units).filter(([, v]) => v != null));
  }
  // where: 서버를 올린 사람이 받은 만들기 주소(https://서버/#열쇠). 이 주소는 저장하지 않는다
  // 서버가 받아 주지 않을 것을 팀을 만들기 전에 알아본다. 바깥 주소는 units에서 빼고, 뺀 곳의 이름을 돌려준다
  function fitTeam(units) {
    const out = [], title = k => T.keyTitle(new Map(Object.entries(units)), k);
    let sum = 0;
    for (const [k, v] of Object.entries(units)) {
      if (v == null) continue;
      const flaw = R.check(k, v);
      sum += v.length;
      if (v.length > R.UNIT) throw new Error(`${title(k)}의 내용이 너무 커서(${Math.ceil(v.length / 1e4)}만 자) 팀 작품으로 쓸 수 없어요. 조각 하나는 ${R.UNIT / 1e4}만 자까지예요. 큰 리스트는 나누거나 줄여 주세요.`);
      if (flaw === 'deep') throw new Error(`${title(k)}: ${I.REASON.deep}`);
      if (flaw === 'url') { out.push(title(k)); units[k] = R.cleanUnit(k, v); }
    }
    if (sum > 48e6) throw new Error(`작품이 너무 커서(${Math.ceil(sum / 1e4)}만 자) 팀 작품으로 쓸 수 없어요.`);
    return out;
  }
  // mode: 'server' 내 서버(Cloudflare), 'p2p' 서버 없이 내 브라우저가 팀의 중심
  app.createTeam = async (name, my, where, mode) => {
    needEditor();
    if (!name) throw new Error('팀 이름을 적어 주세요.');
    const p2p = mode === 'p2p', srv = p2p ? null : I.readCreate(where);
    if (!p2p && !srv) throw new Error("만들기 주소가 맞지 않아요. 서버를 만들 때 나온 'https://…workers.dev/#…' 줄을 그대로 붙여 넣어 주세요.");
    const units = await screenUnits(), out = fitTeam(units);
    if (out.length && await ui.ask('엔트리 밖의 주소를 뺄까요?', `${out.slice(0, 5).join(', ')}${out.length > 5 ? ` 등 ${out.length}곳` : ''}에 엔트리 밖의 주소로 된 그림·소리·모델이 있어요. 그대로 두면 작품을 여는 팀원의 인터넷 주소(IP)가 그곳에 알려져서 팀 작품에는 넣을 수 없어요.\n빼고 만들거나, 파일을 내려받아 엔트리에 올린 뒤 다시 만들어 주세요.`, [{ label: '빼고 만들기', kind: 'main' }, { label: '취소' }]) !== 0) return;
    if (p2p && await ui.ask('P2P로 팀을 만들까요?', '서버 없이 내 브라우저가 팀의 중심이 돼요.\n· 초대 링크를 받은 사람은 내 인터넷 주소(IP)를 알아낼 수 있고(팀에서 내보낸 뒤에도), 나도 팀원의 IP를 알 수 있어요. 팀원끼리는 알 수 없어요.\n· 내가 이 팀에 들어와 있을 때만 팀원이 함께할 수 있어요.\n· 팀 작품은 이 브라우저에 저장돼요. 브라우저의 사이트 데이터를 지우면 사라져요.', [{ label: 'P2P로 만들기', kind: 'main' }, { label: '취소' }]) !== 0) return false;
    await openBook();
    const key = await I.newKey(), hub = p2p ? await I.newKey() : null;
    let id, host;
    if (p2p) {
      id = U.rid(16); host = P2P.hostOf(hub.pub);
      const disk = new P2P.IdbDisk(hubDb(id));
      await P2P.create({ Room: root.EtRoom.Room, disk, id, pub: key.pub, name: my, teamName: name });
      disk.close();
    } else { host = srv.host; id = await N.create(srv, { pub: key.pub, name: my, team: name }); }
    const e = { team: { id, host, name: I.cleanName(name, '팀', 30) }, me: { key, mid: null, name: my, owner: true }, links: {}, ...(hub ? { hub } : {}) };
    entries.push(e); await saveEntry(e); setName(my);
    await start(e, { units });
  };
  app.join = async (text, my) => {
    await openBook(); await readBook();
    const v = I.readInvite(text);
    if (!v) throw new Error('초대 링크가 아니에요. 받은 글을 그대로 붙여 넣어 주세요.');
    let e = entryOf(v.team.id);
    // 번호는 같고 주소만 다른 링크로 지금 팀을 다른 서버로 옮겨 가게 할 수 없다
    if (e && e.team.host !== v.team.host) throw new Error('이 브라우저에 있는 팀과 번호는 같은데 서버 주소가 다른 링크예요. 보낸 분에게 확인해 주세요.');
    if (e && e.me.ok) ui.toast('이미 이 팀에 들어와 있어서 지금 권한 그대로 들어가요. 이 링크는 쓰지 않았어요.', '', 9000);
    else {
      if (!e) {
        const p2p = P2P.isP2P(v.team.host);
        const body = v.device ? `'${v.team.name}' 팀에 다른 기기의 나와 같은 사람으로 들어가요. 내가 만든 링크일 때만 쓰세요.` : '아는 사람이 보낸 초대장일 때만 들어가세요.';
        if (await ui.ask(v.device ? '이 기기를 이을까요?' : `'${v.team.name}' 팀에 들어갈까요?`, p2p ? `${body}\n\n이 팀은 P2P 방식이에요. 서버 없이 팀장의 브라우저에 바로 이어져서, 팀장이 내 인터넷 주소(IP)를 알 수 있고 나도 팀장의 IP를 알 수 있어요(다른 팀원은 알 수 없어요). 팀장이 들어와 있을 때만 함께할 수 있어요.` : `${body}\n\n서버: ${v.team.host}\n팀 작품과 내가 적은 이름은 이 서버에 저장되고, 서버를 올린 사람은 그것과 내 인터넷 주소(IP)를 알 수 있어요. 팀원끼리는 서로의 주소를 알 수 없어요.`, [{ label: '들어가기', kind: 'main' }, { label: '취소' }]) !== 0) return;
        e = { team: v.team, me: { key: await I.newKey(), mid: null, name: my }, links: {} };
        entries.push(e);
      }
      e.me.token = v.token;
      await saveEntry(e);
    }
    return app.open(e.team.id, my);
  };
  // 이 컴퓨터에 남은 작품을 화면에 꺼낸다(v1의 팀, 없어진 서버의 팀). 이것으로 새 팀을 만들거나 엔트리에 저장할 수 있다
  app.salvage = async id => {
    needEditor();
    const e = entryOf(id);
    if (!e) throw new Error('모르는 팀이에요.');
    const free = await holdTeam(id, 1500), b = new R.Repo(new R.IdbStore(dbOf(e)), { log });
    try {
      await b.open();
      const names = [...b.wips.keys()].sort((x, y) => (y === 'main') - (x === 'main')).slice(0, 8);
      if (!names.length) throw new Error('이 컴퓨터에 남은 작품이 없어요.');
      const i = await ui.ask('작품을 꺼낼까요?', `${adapter.isDefaultProject() ? '' : '지금 화면의 작품이 사라지고 팀의 작품으로 바뀌어요.\n'}이 컴퓨터가 마지막으로 받은 때의 작품이에요.`, [...names.map((n, j) => ({ label: names.length > 1 ? `'${n}' 브랜치 꺼내기` : '꺼내기', kind: j ? '' : 'main' })), { label: '취소' }]);
      if (i >= names.length) return;
      const w = b.wips.get(names[i]), u = await b.unitsOf(b.treeOf(w.head, w.ch));
      adapter.loadAll(Object.fromEntries([...u].filter(([k]) => R.goodKey(k)).map(([k, v]) => [k, R.cleanUnit(k, v)])), { fresh: true }); // v1 때 받은 작품은 서버가 거른 적이 없다
      ui.toast("작품을 꺼냈어요. 엔트리에 저장하거나, '지금 작품으로 팀 만들기'로 새 팀을 만들 수 있어요.", '', 9000);
    } finally { b.close(); free(); }
  };
  // opts.again: 새로고침 뒤 자동으로 다시 들어감(묻지 않음)
  app.open = async (id, my, opts = {}) => {
    const e = entryOf(id);
    if (!e || e.old) throw new Error('모르는 팀이에요.');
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

  // units: 방금 만든 팀의 첫 작품(지금 화면). br: 들어갈 브랜치
  async function start(e, opts = {}) {
    if (app.starting) return;
    app.starting = true;
    let repo = null;
    try {
      if (app.net) await app.leave(true);
      Object.assign(app, { phase: 'busy', team: e.team, me: e.me, cancel: false, conn: null });
      busy('팀 저장소를 여는 중…');
      release = await holdTeam(e.team.id, opts.again ? 8000 : 1500); // 새로고침 직후에는 앞 페이지가 닫히기를 잠깐 기다린다
      repo = await new R.Repo(new R.IdbStore(dbOf(e)), { log }).open();
      if (e.hub && P2P.isP2P(e.team.host)) app.hub = await P2P.serve({ Room: root.EtRoom.Room, Peer: root.Peer, disk: new P2P.IdbDisk(hubDb(e.team.id)), team: e.team, key: e.hub, log, onErase: async () => { indexedDB.deleteDatabase(hubDb(e.team.id)); } });
    } catch (x) { if (release) release(); release = null; Object.assign(app, { phase: 'home', busyText: '' }); render(true); throw x; } finally { app.starting = false; }
    app.cancel = true;
    repo.onStoreError = () => { if (!app.warned) { app.warned = true; ui.toast('브라우저 저장 공간에 쓰지 못했어요. 팀 작품은 서버에 있지만, 못 보낸 내 작업은 이 컴퓨터에 남지 않을 수 있어요. 디스크 공간을 확인해 주세요.', 'warn', 12000); } };
    app.repo = repo;
    repo.gc().catch(x => log('정리', x));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // 열쇠가 저절로 지워지지 않게
    cid = U.rid(6);
    const g = app.guest = new G.Guest({ repo, me: e.me, adapter, cid, log, hooks });
    const net = app.net = new N.Net({
      team: e.team, me: e.me, cid, log,
      WS: app.hub ? app.hub.Socket : P2P.isP2P(e.team.host) ? P2P.socket({ Peer: root.Peer, log }) : undefined,
      hooks: {
        onUp: link => { up(e, g, link, opts).catch(x => failed(net, g, link, x)); },
        onDown: () => { g.detach(); soon(); },
        onMessage: m => g.onMessage(m),
        onState: (s, d) => {
          if (app.net !== net) return;
          app.conn = { state: s, detail: d };
          if (s === 'refused') { refused(e, d).catch(x => log('나가기', x)); return; }
          if (s === 'retry' && (d === 4013 || d === 4014) && app.phase === 'team' && Date.now() - (app.warnAt || 0) > 6e5) { app.warnAt = Date.now(); ui.toast(I.WHY[d].m, 'warn', 15000); }
          if (app.phase === 'busy') busy({ search: P2P.isP2P(e.team.host) ? '팀장에게 잇는 중…' : '서버에 잇는 중…', on: '팀 작품을 받는 중…', retry: I.WHY[d] ? I.WHY[d].m : P2P.isP2P(e.team.host) ? '팀장에게 닿지 못했어요. 팀장이 들어와 있는지 확인해 주세요. 계속 다시 해 봐요.' : '서버에 닿지 못했어요. 인터넷을 확인해 주세요. 계속 다시 해 보고 있어요.' }[s]);
          soon();
        },
      },
    });
    net.start();
  }
  // 서버가 받아 주지 않음. 한 번도 들어간 적 없는 팀은 목록에서 지운다(못 쓰는 초대장)
  async function refused(e, code) {
    ui.toast(I.WHY[code].m, 'warn', 15000);
    const gone = [4001, 4002, 4003, 4004, 4006, 4010].includes(code);
    await new Promise(r => setTimeout(r, 0));
    await app.leave(true);
    if (!gone) return;
    delete e.me.token;
    if (e.me.ok === undefined && !e.me.owner) await app.forget(e.team.id); else { Object.assign(e.me, { ok: false, why: code }); await saveEntry(e); }
    render(true);
  }
  // 들어가다 멈춤. 끊겨서 멈춘 것은 다시 이어지면 처음부터 다시 한다
  function failed(net, g, link, x) {
    if (app.guest !== g || app.net !== net || g.link !== link || x.lost) return;
    log('들어가기', x);
    ui.toast(x.message, 'warn', 12000);
    if (app.phase === 'busy') app.leave(true); else net.fell(net.ws, 0);
  }
  async function up(e, g, link, opts) {
    const here = () => app.guest === g && g.link === link, first = app.phase !== 'team';
    Object.assign(e.me, { mid: link.mid, ok: true, why: 0 }); delete e.me.token; e.team.name = link.name; // 쓴 초대장은 지운다. 이제 이 브라우저의 열쇠로 들어간다
    await saveEntry(e).catch(x => log('팀 목록 저장', x));
    if (app.guest !== g) return;
    await g.attach(link);
    if (!here()) return;
    if (e.me.owner !== (g.role.level === 3)) { e.me.owner = g.role.level === 3; saveEntry(e).catch(x => log('팀 목록 저장', x)); }
    let br = g.br || opts.br || 'main';
    if (!app.repo.branches().length) { // 방금 만든 팀: 첫 작품을 올린다
      if (g.role.level < 3) throw new Error('팀장이 아직 첫 작품을 올리지 않았어요. 잠시 뒤 다시 들어와 주세요.');
      const units = opts.units || await screenUnits();
      busy('작품을 서버에 올리는 중… 작품이 크면 조금 걸려요.');
      await g.init(units);
      if (!here()) return;
      if (!g.client) { g.client = g.makeClient(); g.client.startAsHost(units); } // 지금 화면이 곧 팀 작품이라 편집기를 다시 불러오지 않는다
      g.br = br = 'main';
    }
    if (!app.repo.branches().some(b => b.name === br)) { if (g.br && br !== 'main') g.stash(`'${br}' 브랜치가 지워져서 못 보냄`); br = 'main'; }
    for (let r; (r = await enterOr(g, link, br)) !== true;) if (r) br = r; // 예전 커밋으로 되돌렸거나 다른 브랜치를 골랐으면 다시
    if (!here()) return;
    await pruneAside(br).catch(x => log('남겨 둔 작업', x));
    if (!here()) return;
    hookCommands();
    app.phase = 'team'; app.cancel = false; lastWhere = '';
    if (first && opts.units) { opts.units = null; ui.open('set'); ui.toast('팀을 만들었어요. 초대장을 만들어 팀원에게 보내고, 아래의 복구 링크도 받아 두세요.', '', 9000); } else if (first) ui.toast(`'${app.team.name}' 팀에 들어왔어요.`);
    if (first && app.aside().length) ui.toast(`팀에 들어가지 못한 내 작업이 ${app.aside().length}개 있어요. '기록' 탭에서 보고 다시 넣을 수 있어요.`, 'warn', 12000);
    render(true);
  }
  // 작품이 안 열리면(깨진 내용이 들어옴) 예전 커밋으로 되돌릴 길을 준다. 그러지 않으면 아무도 이 브랜치에 들어갈 수 없다
  async function enterOr(g, link, br) {
    try { await g.enter(br); return true; } catch (e) {
      if (!e.load || app.guest !== g || g.link !== link) throw e;
      log('작품이 안 열림', e);
      const r = g.role, can = r.level >= (app.repo.recs.get('b/' + br)?.d.protect ? 2 : 1) && !r.scope, all = can ? app.repo.history(app.repo.headOf(br), 1000) : [], brs = app.repo.branches().map(b => b.name).filter(n => n !== br);
      let at = 0, list, i, go;
      // 커밋을 여섯 개씩 넘겨 본다. 깨진 내용이 들어온 지 오래됐어도 그 앞의 커밋까지 갈 수 있게
      for (;;) {
        list = all.slice(at, at + 6);
        const more = at + 6 < all.length, acts = [...list.map(c => () => c), more && (() => { at += 6; }), at > 0 && (() => { at = 0; }), brs.length && (() => 'br'), () => 'again', () => 'quit'].filter(Boolean);
        i = await ui.ask(`'${br}' 작품을 열지 못했어요`, `엔트리가 이 작품을 불러오다 멈췄어요. 깨진 내용이 들어갔을 수 있어요.${list.length ? '\n예전 커밋으로 되돌리면 이 브랜치의 모두에게 적용돼요. 지금 내용도 기록에는 남아요.' : '\n관리자나 편집 권한이 있는 사람이 예전 커밋으로 되돌려야 해요.'}`, [...list.map(c => ({ label: `'${c.m}'(으)로 되돌리기 (${EtUi.ago(c.t)})` })), more && { label: '더 예전 커밋 보기' }, at > 0 && { label: '처음부터 보기' }, brs.length && { label: '다른 브랜치로 들어가기' }, { label: '다시 해 보기', kind: 'main' }, { label: '팀 작업 끝내기' }].filter(Boolean));
        if (app.guest !== g || g.link !== link) throw e;
        go = acts[i] && acts[i]();
        if (go === 'br') { const n = await ui.ask('어느 브랜치로 들어갈까요?', '', [...brs.slice(0, 12).map(label => ({ label })), { label: '뒤로' }]); if (app.guest !== g || g.link !== link) throw e; if (n < Math.min(12, brs.length)) return brs[n]; continue; }
        if (go !== undefined) break;
      }
      if (go === 'quit') { setTimeout(() => app.leave(true), 0); throw Object.assign(e, { lost: true }); }
      if (go !== 'again') await g.ask('restore', { br, commit: go.id, rescue: true }).catch(x => ui.toast(x.message, 'warn'));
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
    beforeLoad: async units => { // 끄는 중·실행 중이면 끝난 뒤 바꾼다. 큰 작품은 엔트리가 불러오는 동안 멈추므로 미리 알린다
      for (let i = 0; i < 100 && (adapter.isBusy() || adapter.isRunning()); i++) { if (adapter.isRunning()) adapter.stopRunning(); await sleep(100); }
      for (let i = 0; i < 150 && adapter.flowPending(units); i++) await sleep(100);
      busy('작품을 화면에 넣는 중… 작품이 크면 잠시 멈춰요.');
      await sleep(60);
    },
    onChange: what => { if (what === 'people' || what === 'recs') lastWhere = what === 'people' ? lastWhere : ''; soon(); },
    onCursor: (sid, c) => overlay.onCursor(sid, c),
    onChat: one => { // one: 방금 온 글(들어올 때 받는 지난 글은 null)
      if (one && one.mid !== app.me.mid && !ui.seeingChat()) { app.unread++; ui.toast(`${app.person(one.mid).name}: ${one.m}`, '', 4000); }
      ui.chat();
    },
    onNote: (kind, m) => ui.toast(m, kind, 9000),
    onDenied: d => {
      const k = Object.keys(d)[0], why = d[k], lock = why === 'lock' && app.locks().find(l => l.target.includes(k.slice(k.indexOf(':') + 1)));
      ui.toast(`${lock ? `${app.person(lock.by).name}님이 잠근 부분이에요.` : I.REASON[why] || '고칠 수 없는 부분이에요.'} 방금 고친 것은 원래대로 돌아가요.`, 'warn', 6000);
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
    if (app.hub) { app.hub.stop(); app.hub = null; }
    const repo = app.repo, free = release;
    release = null;
    Object.assign(app, { unread: 0, phase: 'home', guest: null, cancel: false, conn: null, busyText: '' });
    pauseReason = null; clearTimeout(extT); overlay.clear(); overlay.banner(null);
    adapter.releaseSavedForm();
    render(true);
    if (repo) await repo.close().catch(e => log('저장소 닫기', e));
    if (free) free();
  };
  app.forget = async id => {
    if (app.team && app.team.id === id) await app.leave(true);
    const e = entryOf(id);
    if (!e) return;
    const free = await holdTeam(id, 1500);
    try {
      await book.put((e.old ? 't:' : 't3:') + id, null); entries = entries.filter(x => x !== e);
      await dropDb(dbOf(e));
      if (e.hub) await dropDb(hubDb(id)); // P2P 팀의 방장: 팀 자체가 지워진다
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
    // 보낸 편집의 답이 오래 없으면 연결을 새로 한다(서버가 하루 한도에 가까우면 8초쯤 모았다 답하므로 넉넉히 기다린다)
    const g = app.guest;
    if (c.inflight && g.link && g.sentAt && Date.now() - g.sentAt > 45000) { g.sentAt = 0; app.net.fell(app.net.ws, 0); }
  }, 1500);
  window.addEventListener('online', () => { if (app.net) app.net.poke(); });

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
  app.unread = 0;
  app.isP2P = () => !!app.team && !!app.team.host && P2P.isP2P(app.team.host);
  app.isHub = () => !!app.hub;
  app.chats = () => (app.guest ? app.guest.chats : []);
  app.canChat = () => !!app.guest && app.guest.canChat;
  app.say = text => !!app.guest && app.guest.say(text);
  app.person = mid => { const m = app.guest && app.guest.roster.get(mid); return { name: m ? m.name : mid === 'auto' ? '자동' : '나간 사람', color: (m && m.color) || '#667' }; };
  app.locks = () => { const g = app.guest; if (!g || !g.br) return []; const pre = 'l/' + g.br + '/', o = []; for (const [k, r] of app.repo.recs) if (r.d && k.startsWith(pre) && I.LOCK.test(k.slice(pre.length))) o.push({ ...r.d, target: k.slice(pre.length) }); return o; };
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
    if (w.head) await app.guest.needCommits([w.head]);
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
    // 지금 보여 주는 내용이 커밋되면 붙을 번호. 승인할 때 함께 보내서, 본 것만 승인되게 한다
    const seen = Object.keys(a.ch).length ? R.commitId(app.repo.autoBody(p.from, a)) : a.head;
    return [...await Promise.all([app.unitsAt(app.repo.lca(a.head, b.head)), app.repo.unitsOf(app.repo.treeOf(a.head, a.ch))]), seen];
  };
  // ── 초대장·권한·기기 ── 막는 것은 모두 서버가 한다
  // 초대장의 비밀(토큰)은 링크와, 만든 사람의 브라우저에만 있다. 그래서 다시 복사하는 것도 만든 사람만 할 수 있다
  const linkOf = (token, device) => `https://playentry.org/ws/new#entrylink=${I.invite({ host: app.team.host, team: app.team.id, name: app.team.name, token, device })}`;
  app.inviteLink = id => { const t = entryOf(app.team.id)?.links?.[id]; if (!t) throw new Error('이 초대장을 만든 사람의 브라우저에서만 복사할 수 있어요. 새로 만들어 주세요.'); return linkOf(t); };
  app.makeInvite = async (role, scope, days, max) => {
    const r = await app.act('invite', { role, scope, days, max }), e = entryOf(app.team.id), live = new Set(app.invites().map(i => i.id));
    e.links = Object.fromEntries([...Object.entries(e.links || {}).filter(([id]) => live.has(id)), [r.id, r.token]]);
    await saveEntry(e);
    return app.inviteLink(r.id);
  };
  app.invites = () => [...app.repo.recs.values()].filter(r => r.k.startsWith('i/') && r.d).sort((a, b) => b.d.t - a.d.t).map(r => { const d = r.d, id = r.k.slice(2); return { ...d, id, mine: !!entryOf(app.team.id)?.links?.[id], dead: d.off ? '없앰' : d.exp <= Date.now() ? '기한 지남' : d.used >= d.max ? '다 씀' : '' }; });
  app.revoke = i => app.act('revoke', { id: i.id }, '이 초대장으로는 더 들어올 수 없어요. 이미 들어온 사람은 그대로 있어요.');
  app.setApprovals = n => app.act('setApprovals', { n }, '바꿨어요.');
  app.setRole = async (mid, role, scope) => {
    const r = await app.act('setRole', { mid, role, scope });
    ui.toast(role !== 'none' ? '권한을 바꿨어요.' : r.off ? '내보냈어요. 이 사람이 쓴 초대장도 없앴으니, 다른 사람은 새 초대장으로 들이세요.' : '내보냈어요.', '', 7000);
  };
  app.deviceLink = async () => linkOf((await app.act('device', {})).token, true);
  app.recovery = async () => {
    const link = linkOf((await app.act('device', { keep: true })).token, true), a = document.createElement('a');
    const text = `엔트리링크 복구 링크 (${app.team.name} - ${app.me.name})\n\n브라우저를 잃거나 기록을 지웠을 때, 이 글을 엔트리링크의 '초대받았어요' 칸에 붙여 넣으면 이 팀에 같은 사람으로 다시 들어갑니다.\n이 글을 가진 사람은 누구나 그렇게 할 수 있으니 남에게 주지 마세요.\n한 번만 쓸 수 있고, 새로 받으면 이것은 못 쓰게 됩니다.\n\n${link}\n`;
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = `엔트리링크 복구 링크 (${app.team.name} - ${app.me.name}).txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  app.dropDevices = () => app.act('devices', { drop: true }, '이 브라우저만 남기고 모두 끊었어요. 전에 받은 복구 링크와 기기 링크도 못 쓰게 됐어요.');
  app.delTeam = async name => { await app.act('delTeam', { name }); };
  // 진단 정보는 남에게 붙여 보내는 글이라, 브라우저를 가려낼 만한 것은 빼고 크롬 판과 운영체제 종류만 적는다
  const browserName = () => { const u = navigator.userAgent; return `Chrome ${/Chrome\/(\d+)/.exec(u)?.[1] || '?'} · ${/Windows|Mac OS|CrOS|Android|Linux/.exec(u)?.[0] || '?'}`; };
  app.diagnostics = () => [`엔트리링크 v${VERSION} · ${location.pathname} · ${app.phase}`, `연결 ${JSON.stringify(app.conn)} · 사람 ${app.guest ? app.guest.people.size : 0}`, `맞추기 ${JSON.stringify(client() ? client().status() : null)} · 멈춤 ${pauseReason || '-'}`, app.repo ? `커밋 ${app.repo.commits.size} · 조각 ${app.repo.has.size}` : '', browserName(), '--- 최근 기록 ---', ...diag].join('\n');

  // ── 페이지가 닫히거나 새로 열릴 때 ──
  // 엔트리는 새 작품을 처음 저장하면 그 작품 주소로 페이지를 새로 연다. 같은 작품이면 같은 브랜치에 다시 들어간다
  const GO = 'entrylink-go', BACK = 'entrylink-back';
  window.addEventListener('pagehide', () => {
    if (!app.net) return;
    // 닫히는 중에는 기다릴 수 없다. 못 보낸 편집은 따로 남기고(이미 간 것이면 다음에 열 때 지워진다), 지금 있는 것을 바로 쓴다
    const repo = app.repo;
    try { adapter.stopRunning(); const c = client(); if (c) c.flush(); if (app.guest) app.guest.stash('창이 닫힐 때 아직 못 보냄'); } catch { /* 닫히는 중 */ }
    repo.saveNow();
    app.net.stop();
    if (app.hub) app.hub.stop(true);
    if (app.phase === 'team') { let objs = []; try { objs = JSON.parse(client().server.get('objOrder') || '[]'); } catch { /* 빈 목록 */ } try { sessionStorage.setItem(BACK, JSON.stringify({ code: app.team.id, cid: app.guest.br, at: Date.now(), objs })); } catch { /* 다시 누르면 됨 */ } }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (app.repo && app.net) app.repo.flush().catch(() => {}); } else if (app.phase === 'home') app.refreshTeams(); else if (app.net) app.net.poke(); });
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

  // 아래 줄은 시험(test/browser.mjs)이 확장을 베낀 사본에서만 안을 들여다보는 한 줄로 바꾼다. 배포하는 확장에는 그 길이 없다
  // (시험 자리)
})(typeof self !== 'undefined' ? self : this);
