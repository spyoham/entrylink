// 확장의 '서버 만들기 · 내 서버' 화면(setup.html).
// 웹 페이지가 아니라 확장의 화면이라, 엔트리나 다른 사이트의 스크립트는 여기 적는 토큰과 열쇠를 볼 수 없다.
// 토큰은 저장하지 않는다. 만들기 열쇠와 관리 열쇠는 이 확장의 저장소(localStorage)에만 두고, 내 서버 말고는 어디에도 보내지 않는다.
(async () => {
  'use strict';
  if (window.top !== window) { document.documentElement.replaceChildren(); return; } // 다른 화면 안에 끼워 넣어 누르게 하지 못하게(manifest의 frame-ancestors와 겹으로)
  const C = self.EtCf, $ = id => document.getElementById(id), SAVE = 'entrylink-server', HOSTS = { origins: [new URL(C.API).origin + '/*'] };
  const BASE = /^https:\/\/[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/, KEY = /^[\w-]{24,200}$/;
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'on') n.addEventListener('click', v); else if (v === true) n.setAttribute(k, ''); else if (v != null && v !== false) n.setAttribute(k, v); }
    n.append(...kids.flat().filter(x => x != null && x !== false && x !== ''));
    return n;
  };
  const B = (text, on, kind = '') => el('button', { class: 'b ' + kind, type: 'button', on }, text);
  const clean = s => String(s ?? '').replace(/\p{C}/gu, '').slice(0, 80); // 팀 이름과 서버의 답은 남이 적은 글이다
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const load = () => { try { const o = JSON.parse(localStorage.getItem(SAVE)); return o && BASE.test(o.base) ? { base: o.base, v: typeof o.v === 'string' ? o.v.slice(0, 12) : '', key: KEY.test(o.key) ? o.key : null, admin: KEY.test(o.admin) ? o.admin : null } : null; } catch { return null; } };
  const store = o => localStorage.setItem(SAVE, JSON.stringify(o));
  const [pack, code] = await Promise.all([fetch('server/pack.json').then(r => r.json()), fetch('server/worker.js').then(r => r.text())]);
  const log = $('log'), go = $('go'), tokenBox = $('token'), nameBox = $('name');

  // ── 묻고 기다리기
  class Quit extends Error {}
  const ask = (host, make) => new Promise((ok, no) => {
    const box = el('div', { class: 'ask' }), end = f => v => { box.remove(); f(v); };
    box.append(...make(end(ok), end(() => no(new Quit()))).flat().filter(Boolean));
    host.append(box); box.scrollIntoView({ block: 'nearest' });
    const i = box.querySelector('input'); if (i) i.focus();
  });
  const typed = (host, text, word) => ask(host, (done, quit) => {
    const i = el('input', { maxlength: 10, autocomplete: 'off', placeholder: word }), send = () => (i.value.trim() === word ? done(true) : quit());
    i.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    return [el('p', {}, text), el('p', { class: 'note' }, `정말 하려면 아래에 '${word}'라고 적어 주세요.`), el('div', { class: 'row' }, i, B(word, send, 'red'), B('취소', quit))];
  }).catch(e => { if (e instanceof Quit) return false; throw e; });

  // ── 서버의 판(누구나 읽을 수 있는 고정 파일). 아직 안 열렸거나 옛 판(2.0)이면 null
  async function version(base) {
    try { const r = await fetch(base + '/version.json', { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }), j = r.ok ? await r.json() : null; return j && typeof j.entrylink === 'string' && /^\d{1,4}(\.\d{1,4}){0,2}$/.test(j.entrylink) ? j.entrylink : null; } catch { return null; }
  }
  async function wait(base, ms = 240000) { for (const t = Date.now(); ;) { if (await version(base) === pack.v) return true; if (Date.now() - t > ms) return false; await sleep(3000); } }

  // ── 서버 만들기 · 새 판으로 바꾸기
  let last = null, busy = false;
  const say = (text, cls = '') => { const p = el('p', { class: cls }, text); log.append(p); p.scrollIntoView({ block: 'nearest' }); return p; };
  const step = text => { if (last) last.className = 'ok'; last = say(text); };
  const pick = accs => ask(log, (done, quit) => [el('p', {}, '이 토큰으로 쓸 수 있는 계정이 여러 개예요. 서버를 만들 계정을 골라 주세요.'), el('div', { class: 'row' }, accs.map(a => B(clean(a.name) || a.id.slice(0, 8), () => done(a))), B('그만두기', quit, 'red'))]);
  async function askSub(c, acc) {
    for (let why = ''; ;) {
      const name = await ask(log, (done, quit) => {
        const i = el('input', { maxlength: 63, autocomplete: 'off', spellcheck: 'false', placeholder: '예: starcoding' }), send = () => done(i.value.trim().toLowerCase());
        i.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
        return [el('p', {}, el('b', {}, '내 주소 이름을 정해 주세요.'), ' 서버 주소가 ', el('code', {}, 'https://서버 이름.내 주소 이름.workers.dev'), '가 돼요.'),
          el('p', { class: 'note' }, '이 이름은 초대 링크에 들어가 팀원에게 보여요. 실명이나 학교 이름은 피하고, 나중에 바꾸면 이미 만든 팀과 이어지지 않으니 바꾸지 않을 이름으로 정하세요. 영어 소문자·숫자·-만 쓸 수 있어요.'),
          why && el('p', { class: 'err' }, why), el('div', { class: 'row' }, i, B('이 이름으로', send, 'main'), B('그만두기', quit, 'red'))];
      });
      try { return await C.claim(c, acc, name); } catch (e) { if (!(e instanceof C.CfError) || !['taken', 'name'].includes(e.why)) throw e; why = e.message; }
    }
  }
  // changed: 서버의 설정 가운데 이 확장이 올릴 값과 다른 것들(명령창으로 wrangler.jsonc를 고쳐 올린 서버)
  const choose = (known, changed) => ask(log, (done, quit) => [
    el('p', {}, el('b', {}, '이 계정에 엔트리링크 서버가 이미 있어요.'), ' 어느 쪽을 골라도 팀과 작품은 그대로 남아요.'),
    changed.length && el('p', { class: 'err' }, `이 서버는 설정을 바꿔서 올린 것 같아요(${changed.slice(0, 4).join(', ')}). 여기서 올리면 기본값으로 돌아가요. 그대로 두려면 그만두고 명령창(npm run setup)으로 올려 주세요.`),
    el('div', { class: 'row' }, B('새 판으로 바꾸기 (열쇠는 그대로)', () => done(false), 'main'), B('열쇠도 새로 만들기', () => done(true)), B('그만두기', quit, 'red')),
    el('p', { class: 'note' }, "'열쇠도 새로 만들기'를 하면 전에 나눠 준 만들기 주소로는 더 팀을 만들 수 없어요. 만들기 주소가 샜거나 열쇠 파일을 잃어버렸을 때 고르세요." + (known ? '' : ' 이 브라우저에는 이 서버의 열쇠가 없어요. 열쇠 파일이 있으면 그대로 두고 올린 뒤에 불러오면 돼요.')),
  ]);
  async function run() {
    if (busy) return;
    busy = true; go.disabled = true; log.replaceChildren(); last = null;
    try {
      const name = nameBox.value.trim() || pack.name;
      if (!C.NAME.test(name)) throw new Error('서버 이름은 영어 소문자·숫자·-만 쓸 수 있고, -로 시작하거나 끝날 수 없어요.');
      const c = C.client(tokenBox.value.trim());
      // 처음 한 번, 브라우저가 "api.cloudflare.com의 데이터를 읽고 바꾸게 할까요?"라고 묻는다
      if (!await chrome.permissions.request(HOSTS)) throw new Error("Cloudflare에 서버를 올리려면 방금 브라우저가 물은 창에서 '허용'을 눌러야 해요. 다시 눌러 주세요.");
      step('계정 확인하는 중…');
      const accs = await C.accounts(c);
      if (!accs.length) throw new Error("이 토큰으로 쓸 수 있는 계정이 없어요. '토큰 만드는 화면 열기'로 토큰을 새로 만들어 주세요.");
      const acc = (accs.length === 1 ? accs[0] : await pick(accs)).id, had = await C.look(c, acc, name);
      if (had.exists && !had.ours) throw new Error(`내 Cloudflare 계정에 '${name}'이라는 다른 프로그램이 이미 있어요. 덮어쓰지 않게 멈췄어요. '서버 이름 바꾸기'에서 다른 이름을 적고 다시 눌러 주세요.`);
      const sub = await C.subdomain(c, acc) || await askSub(c, acc), base = C.home(name, sub);
      if (!BASE.test(base)) throw new Error('서버 주소를 알아내지 못했어요.');
      const saved = load(), old = saved && saved.base === base ? { key: saved.key || undefined, admin: saved.admin || undefined } : {};
      if (saved && saved.base !== base && (saved.key || saved.admin) && !await typed(log, `이 브라우저에는 다른 서버(${saved.base})의 열쇠가 저장돼 있어요. 계속하면 그 열쇠가 여기서 지워져요. 열쇠 파일을 받아 두었는지 확인하세요.`, '계속')) throw new Quit();
      let fresh = true;
      if (had.exists) {
        const theirs = await version(base);
        if (theirs && C.newer(theirs, pack.v) > 0) throw new Error(`이 서버는 이 확장보다 새 판(${theirs})이에요. 확장을 새 판으로 바꾼 뒤 해 주세요.`);
        const plain = Object.fromEntries(pack.meta.bindings.filter(b => b.type === 'plain_text').map(b => [b.name, b.text]));
        fresh = await choose(!!(old.key && old.admin), Object.entries(had.vars || {}).filter(([k, v]) => k in plain && plain[k] !== v).map(([k, v]) => `${clean(k)}: ${clean(v).slice(0, 20)} → ${plain[k]}`));
      }
      const keys = fresh ? { create: C.newKey(), admin: C.newKey() } : null;
      // 올라간 그 자리에서 열쇠를 적어 둔다(뒤의 단계에서 멈춰도 잃지 않게)
      await C.deploy(c, acc, name, pack, code, { keys, tag: had.tag, say: step, uploaded: () => store({ base, v: pack.v, ...(keys ? { key: keys.create, admin: keys.admin } : old) }) });
      tokenBox.value = ''; mine();
      step('서버가 열리기를 기다리는 중… 새 주소는 몇 분 걸리기도 해요.');
      const up = await wait(base);
      if (up) last.className = 'ok';
      say(up ? "다 됐어요! 위의 '내 서버'에서 만들기 주소를 복사해 팀을 만들어 보세요." : '서버는 올라갔는데 주소가 아직 열리지 않았어요. 몇 분 뒤에 써 보세요.', 'good');
      mine(); $('mine').scrollIntoView({ block: 'start' }); if (up) teams();
    } catch (e) {
      say(e instanceof Quit ? '그만뒀어요. 바뀐 것은 없어요.' : e instanceof C.CfError || e.constructor === Error ? e.message : '문제가 생겨 멈췄어요: ' + clean(e && e.message), 'err');
    } finally { busy = false; go.disabled = false; }
  }
  go.addEventListener('click', run);
  tokenBox.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });

  // ── 내 서버
  let shown = false;
  const fileText = s => `엔트리링크 서버 열쇠 — 이 파일은 비밀번호예요. 아무에게도 보내지 마세요.\n\n서버: ${s.base}\n${s.key ? `만들기 주소(팀을 만들 사람에게만): ${s.base}/#${s.key}\n` : ''}${s.admin ? `관리 열쇠(아무에게도 주지 마세요): ${s.admin}\n` : ''}\n되찾는 법: 엔트리링크 확장의 아이콘 → 서버 만들기 · 내 서버 → 열쇠 파일 불러오기\n`;
  function mine() {
    const s = load();
    $('mine').hidden = !s; $('forget-wrap').hidden = !s; $('join').hidden = !!s; // 서버가 이미 있으면 가입 안내는 접는다
    $('make-title').textContent = s ? '서버 새 판으로 바꾸기 · 열쇠 바꾸기' : '서버 만들기'; go.textContent = s ? '서버 올리기' : '서버 만들기';
    if (!s) return;
    $('base').textContent = s.base; $('ver').textContent = s.v ? '판 ' + s.v : ''; $('has-key').hidden = !s.key; $('no-key').hidden = !!s.key;
    $('addr').textContent = s.key ? `${s.base}/#${s.key}` : ''; $('addr').classList.toggle('secret', !shown); $('show').textContent = shown ? '가리기' : '보기';
  }
  const named = () => { const s = load(); nameBox.value = s ? new URL(s.base).hostname.split('.')[0] : pack.name; }; // 서버 이름 칸: 내 서버가 있으면 그 이름
  const flash = (b, text) => { const was = b.textContent; b.textContent = text; setTimeout(() => { b.textContent = was; }, 1500); };
  $('show').addEventListener('click', () => { shown = !shown; mine(); });
  $('copy').addEventListener('click', async () => { const s = load(); try { await navigator.clipboard.writeText(`${s.base}/#${s.key}`); flash($('copy'), '복사했어요'); } catch { shown = true; mine(); } });
  $('file').addEventListener('click', () => { const a = el('a', { href: URL.createObjectURL(new Blob([fileText(load())], { type: 'text/plain' })), download: '엔트리링크 서버 열쇠.txt' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); });
  $('forget').addEventListener('click', async () => { if (await typed($('forget-wrap').parentNode, '이 브라우저에서 내 서버의 주소와 열쇠를 지워요. 서버와 팀은 그대로 있어요. 열쇠 파일이 없으면 열쇠를 되찾을 수 없어요.', '잊기')) { localStorage.removeItem(SAVE); mine(); named(); } });

  // ── 서버에 있는 팀(관리 열쇠로). 작품 내용은 받지 않는다
  async function admin(s, o) {
    let r, j = null;
    try { r = await fetch(s.base + '/admin', { method: 'POST', body: JSON.stringify({ key: s.admin, ...o }), credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' }); } catch { throw new Error('서버에 닿지 못했어요. 인터넷을 확인해 주세요. 하루 무료 한도가 찼다면 오전 9시에 다시 열려요.'); }
    try { j = await r.json(); } catch { /* Cloudflare의 오류 화면 */ }
    if (!r.ok || !j) throw new Error((j && clean(j.e)) || `서버가 답하지 못했어요(${r.status}). 방금 서버를 올렸다면 2~3분 뒤에 다시 해 주세요.`);
    return j;
  }
  async function teams() {
    const s = load(), box = $('teams');
    if (!s) return;
    if (!s.admin) { box.replaceChildren(el('p', { class: 'note' }, '이 브라우저에 관리 열쇠가 없어 볼 수 없어요. 열쇠 파일을 불러와 주세요.')); return; }
    box.replaceChildren(el('p', { class: 'note' }, '읽는 중…'));
    try {
      const v = await version(s.base);
      if (!v) throw new Error('서버가 아직 열리지 않았거나 옛 판(2.0)이에요. 방금 만들었다면 몇 분 뒤에 다시 누르고, 옛 판이면 아래에서 새 판으로 바꿔 주세요.');
      if (v !== s.v) { store({ ...s, v }); $('ver').textContent = '판 ' + v; }
      const all = [];
      for (let after = ''; after !== null && all.length < 4000;) { const j = await admin(s, { do: 'list', after }); all.push(...(Array.isArray(j.teams) ? j.teams : [])); after = typeof j.next === 'string' ? j.next : null; }
      const n = x => (Number.isFinite(+x) ? +x : 0), day = t => (n(t) ? new Date(n(t)).toLocaleDateString('ko-KR') : '-');
      all.sort((a, b) => n(b.part) - n(a.part));
      box.replaceChildren(all.length ? el('p', { class: 'note' }, `팀 ${all.length}개 (오늘 많이 쓴 차례)`) : el('p', { class: 'note' }, '아직 팀이 없어요.'), ...all.map(t => {
        const row = el('div', { class: 'team' }), name = clean(t.name) || '(이름 없음)';
        row.append(el('div', {}, el('b', {}, t.name === undefined ? '(읽지 못함)' : name), el('span', { class: 'note' }, t.name === undefined ? String(t.id).slice(0, 8) : `${n(t.people)}명(지금 ${n(t.now)}) · ${(n(t.size) / 1e6).toFixed(1)}MB · 마지막 ${day(t.last)} · 오늘 하루 한도의 ${Math.round(n(t.part) * 100)}%`)),
          B('지우기', async () => { if (!await typed(box, `'${name}' 팀의 작품·커밋·팀원이 서버에서 모두 지워지고 되살릴 수 없어요.`, '지우기')) return; try { await admin(s, { do: 'del', id: t.id }); } catch (e) { box.prepend(el('p', { class: 'err' }, e.message)); return; } teams(); }, 'red small'));
        return row;
      }));
    } catch (e) { box.replaceChildren(el('p', { class: 'err' }, e.message)); }
  }
  $('reload').addEventListener('click', teams);

  // ── 열쇠 파일 불러오기: 이 화면이 만든 파일, 또는 명령창(npm run setup)이 만든 MY-KEY.txt · ADMIN-KEY.txt
  function read(texts) {
    const o = {};
    for (const t of texts) {
      const make = /(https:\/\/[a-z0-9.-]+)\/#([\w-]{24,200})/.exec(t), srv = /^(?:서버|주소): (https:\/\/[a-z0-9.-]+)\s*$/m.exec(t);
      const boss = /^관리 열쇠[^:\n]*: ([\w-]{24,200})\s*$/m.exec(t) || (/^엔트리링크 관리 열쇠/.test(t) && /^열쇠: ([\w-]{24,200})\s*$/m.exec(t)) || null;
      for (const b of [make && make[1], srv && srv[1]]) if (b) { if (o.base && o.base !== b) throw new Error('고른 파일들의 서버 주소가 서로 달라요. 같은 서버의 파일만 골라 주세요.'); o.base = b; }
      if (make) o.key = make[2];
      if (boss) o.admin = boss[1];
    }
    if (!o.base || (!o.key && !o.admin)) throw new Error('열쇠 파일이 아닌 것 같아요.');
    if (!BASE.test(o.base)) throw new Error('여기서는 ○○.workers.dev 주소의 서버만 볼 수 있어요. 내 도메인을 붙인 서버는 명령창의 npm run teams를 써 주세요.');
    return o;
  }
  $('pick').addEventListener('change', async e => {
    const out = $('pick-say'); out.className = 'note';
    try {
      const files = [...e.target.files].slice(0, 4);
      if (files.some(f => f.size > 10000)) throw new Error('열쇠 파일이 아닌 것 같아요.');
      const o = read(await Promise.all(files.map(f => f.text()))), s = load();
      if (s && s.base !== o.base && (s.key || s.admin)) throw new Error("이 브라우저에 다른 서버가 저장돼 있어요. 먼저 '이 브라우저에서 내 서버 잊기'를 눌러 주세요(열쇠 파일을 받아 둔 뒤에).");
      const had = s && s.base === o.base ? s : {}, now = { base: o.base, v: had.v || '', key: o.key || had.key || undefined, admin: o.admin || had.admin || undefined }; // 같은 서버의 파일을 하나씩 골라도 합쳐진다
      store(now);
      out.textContent = '불러왔어요.' + (now.key && now.admin ? '' : now.key ? ' 관리 열쇠는 들어 있지 않았어요(팀 목록을 보려면 ADMIN-KEY.txt도 골라 주세요).' : ' 만들기 주소는 들어 있지 않았어요(MY-KEY.txt도 골라 주세요).'); out.className = 'good';
      mine(); named(); teams(); $('mine').scrollIntoView({ block: 'start' });
    } catch (x) { out.textContent = x.message; out.className = 'err'; }
    e.target.value = '';
  });

  $('token-page').href = C.TOKEN_PAGE;
  mine(); named(); if (load()) teams();
  document.documentElement.dataset.ready = '1'; // 시험이 기다리는 표시
})();
