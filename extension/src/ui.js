// 엔트리링크 버튼·창·알림. 엔트리 화면 글꼴·색에 휘둘리지 않게 Shadow DOM 안에 그린다.
(function (root) {
  'use strict';
  const M3 = root.EtMerge, T = root.EtText, I = root.EtIdent;
  // 이 확장의 주소(chrome-extension://…/). 이 스크립트는 페이지 세계에서 돌아 chrome.runtime이 없어서, 오류 글에 찍히는 제 주소에서 읽는다. 못 읽으면 길을 말로 알려 준다
  const HOME = (/chrome-extension:\/\/[a-p]{32}\//.exec(String(new Error().stack)) || [''])[0];
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Pretendard","NanumGothic","Malgun Gothic",sans-serif; }
  [hidden] { display: none !important; }
  .fab { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 2147482000; display: flex; align-items: center; gap: 7px; padding: 7px 14px; border-radius: 999px; border: 1px solid #c9d3e6; background: #fff; color: #233; font-size: 13px; font-weight: 700; box-shadow: 0 2px 8px rgba(0,0,0,.15); cursor: pointer; }
  .fab:hover { background: #f4f7fc; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: #aab2bf; flex: none; }
  .dot.on { background: #30a46c; } .dot.warn { background: #f5a524; } .dot.bad { background: #e5484d; }
  .panel { position: fixed; right: 12px; bottom: 56px; z-index: 2147482001; width: 372px; height: min(640px, calc(100vh - 80px)); display: flex; flex-direction: column; background: #fff; color: #222; border: 1px solid #d5dbe6; border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.2); font-size: 13px; }
  .panel.home { height: auto; max-height: calc(100vh - 80px); }
  .head { padding: 12px 14px 8px; border-bottom: 1px solid #e6eaf1; }
  .body { padding: 12px 14px; overflow: auto; flex: 1; }
  .ttl { display: flex; justify-content: space-between; align-items: center; font-size: 15px; font-weight: 800; }
  .x { border: 0; background: none; font-size: 18px; line-height: 1; cursor: pointer; color: #667; padding: 4px; }
  .st { display: flex; align-items: center; gap: 6px; color: #556; font-size: 12px; margin-top: 4px; }
  .chat { height: 300px; overflow-y: auto; overflow-wrap: anywhere; }
  .chat .msg { margin-bottom: 7px; font-size: 13px; line-height: 1.45; } .chat .when { margin-left: 6px; font-size: 11px; color: #889; }
  .modes .mode { display: flex; gap: 7px; align-items: flex-start; margin-top: 6px; padding: 7px 9px; border: 1px solid #d5dbe8; border-radius: 8px; font-size: 12px; font-weight: 400; line-height: 1.5; cursor: pointer; } .modes .mode.on { border-color: #2e6ff2; background: #f1f5fe; } .modes .mode input { width: auto; margin: 3px 0 0; }
  .tabs { display: flex; gap: 2px; margin-top: 8px; }
  .tabs button { flex: 1; border: 0; background: none; padding: 7px 0; font-size: 13px; font-weight: 700; color: #667; cursor: pointer; border-radius: 6px; }
  .tabs button.on { background: #e8effd; color: #1d55c9; }
  label { display: block; margin: 10px 0 4px; color: #556; font-size: 12px; }
  input, textarea, select { width: 100%; padding: 7px 9px; border: 1px solid #c9d3e6; border-radius: 7px; font-size: 13px; color: #222; background: #fff; }
  input[type=checkbox], input[type=radio] { width: auto; margin: 0 6px 0 0; }
  textarea { resize: vertical; min-height: 54px; }
  button.b { padding: 7px 11px; border-radius: 7px; font-size: 12.5px; font-weight: 700; cursor: pointer; background: #fff; color: #2e5fd0; border: 1px solid #b9cdf7; white-space: nowrap; }
  button.b:hover { background: #f3f7ff; } button.b:disabled { opacity: .5; cursor: default; }
  button.main { background: #2e6ff2; color: #fff; border-color: #2e6ff2; } button.main:hover { background: #215fdd; }
  button.red { color: #d33a40; border-color: #f0b6b8; } button.red:hover { background: #fff5f5; }
  button.wide { width: 100%; margin-top: 8px; padding: 9px; }
  .row { display: flex; gap: 6px; align-items: center; } .row > .g:not(.chip) { flex: 1; min-width: 0; }
  .wrap { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
  h4 { margin: 16px 0 6px; font-size: 12px; color: #556; font-weight: 800; } h4:first-child { margin-top: 0; }
  .note { color: #667; font-size: 12px; line-height: 1.55; margin: 6px 0 0; }
  .it { padding: 8px 0; border-bottom: 1px solid #eef1f6; } .it.click { cursor: pointer; } .it.click:hover { background: #f8faff; }
  .it .nm { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sub { color: #778; font-size: 12px; }
  .chip { display: inline-block; font-size: 11px; font-weight: 700; border-radius: 4px; padding: 1px 5px; background: #edf1f8; color: #456; white-space: nowrap; }
  .chip.g { background: #e0f4e8; color: #1c7a48; } .chip.r { background: #fde8e8; color: #b92b31; } .chip.y { background: #fff1d6; color: #865100; } .chip.p { background: #efe6fb; color: #6d35ab; } .chip.blue { background: #e8effd; color: #1d55c9; }
  .box { border: 1px solid #e1e7f1; border-radius: 9px; padding: 9px 11px; margin-bottom: 10px; background: #fafbfe; }
  .back { position: fixed; inset: 0; z-index: 2147482003; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; }
  .modal { background: #fff; color: #222; border-radius: 12px; padding: 18px; width: 380px; max-height: calc(100vh - 60px); overflow: auto; box-shadow: 0 10px 30px rgba(0,0,0,.3); font-size: 13px; }
  .modal.big { width: min(860px, calc(100vw - 40px)); height: calc(100vh - 80px); display: flex; flex-direction: column; padding: 0; overflow: hidden; }
  .big .mh { padding: 14px 18px 10px; border-bottom: 1px solid #e6eaf1; } .big .mb { padding: 12px 18px; overflow: auto; flex: 1; } .big .mf { padding: 10px 18px; border-top: 1px solid #e6eaf1; display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
  .modal p { line-height: 1.6; margin: 8px 0; white-space: pre-line; }
  .toasts { position: fixed; left: 50%; bottom: 60px; transform: translateX(-50%); z-index: 2147482004; display: flex; flex-direction: column; gap: 6px; align-items: center; pointer-events: none; }
  .toast { background: #233; color: #fff; padding: 9px 14px; border-radius: 8px; font-size: 13px; line-height: 1.5; max-width: 440px; box-shadow: 0 4px 14px rgba(0,0,0,.25); } .toast.warn { background: #8a4b00; }
  .d { border: 1px solid #dfe5ef; border-radius: 8px; margin-bottom: 12px; overflow: hidden; }
  .d > .dh { display: flex; gap: 8px; align-items: center; padding: 8px 10px; background: #f5f7fb; font-weight: 700; } .d > .dn { padding: 6px 10px; color: #556; font-size: 12px; }
  .ln { display: flex; align-items: stretch; font-size: 12.5px; line-height: 1.75; border-top: 1px solid #f3f5f9; }
  .ln .op { width: 22px; flex: none; text-align: center; font-weight: 800; color: #99a; } .ln .who { width: 150px; flex: none; color: #778; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 8px; border-right: 1px solid #eef1f6; }
  .ln .tx { flex: 1; padding: 0 8px 0 0; word-break: break-all; } .ln .bar { display: inline-block; width: 4px; height: 12px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; }
  .ln.add { background: #eaf8ef; } .ln.add .op { color: #1c7a48; } .ln.del { background: #fdeeee; } .ln.del .op { color: #b92b31; } .ln.mod { background: #fff8e6; } .ln.mod .op { color: #865100; } .ln.skip { color: #99a; background: #fafbfd; }
  .old { color: #b92b31; text-decoration: line-through; margin-right: 8px; }
  .two { display: flex; gap: 10px; } .two > label { flex: 1; min-width: 0; border: 2px solid #dfe5ef; border-radius: 8px; padding: 8px; margin: 0; cursor: pointer; color: #222; } .two > label.on { border-color: #2e6ff2; background: #f5f9ff; }
  a { color: #2e5fd0; } .secret { -webkit-text-security: disc; }`;

  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v; else if (k === 'style') n.style.cssText = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') n[k] = v;
      else if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    return n;
  };
  // 안을 통째로 바꾼다. 목록은 펴고 빈 것(null·false)은 건너뛴다
  const fill = (n, ...kids) => { n.textContent = ''; for (const c of kids.flat(3)) if (c != null && c !== false && c !== '') n.append(c); };
  const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? '방금' : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : s < 86400 * 7 ? `${Math.floor(s / 86400)}일 전` : new Date(t).toLocaleDateString('ko-KR', { year: '2-digit', month: 'short', day: 'numeric' }); };
  const until = t => { const h = (t - Date.now()) / 36e5; return h <= 0 ? '기한 지남' : h < 24 ? `${Math.ceil(h)}시간 남음` : `${Math.ceil(h / 24)}일 남음`; };
  const ROLE = { owner: '팀장', admin: '관리자', editor: '편집', viewer: '보기', none: '내보냄' };
  const roleName = r => (r.scope ? `편집(담당 ${r.scope.objs.length}개)` : ROLE[r.role] || r.role);

  function create(app) {
    const host = el('div', { id: 'entrylink-root' });
    const sh = host.attachShadow({ mode: 'open' });
    sh.append(el('style', {}, CSS));
    const dot = el('span', { class: 'dot' }), fabT = el('span', {}, '엔트리링크');
    const fab = el('button', { class: 'fab', type: 'button', onclick: () => { panel.hidden = !panel.hidden; render(true); } }, dot, fabT);
    const panel = el('div', { class: 'panel', hidden: true }), toasts = el('div', { class: 'toasts' });
    sh.append(fab, panel, toasts);
    document.documentElement.appendChild(host);
    // 창 안에서 누른 키가 엔트리 단축키(블록 지우기 등)로 새지 않게
    for (const t of ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut']) host.addEventListener(t, e => e.stopPropagation());

    let tab = 'team', modal = null, auto = false;
    const form = {};
    const B = (text, fn, cls = '', more = {}) => el('button', { type: 'button', class: 'b ' + cls, ...more, onclick: async e => { e.stopPropagation(); const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await fn(); } catch (x) { toast(x.message || String(x), 'warn'); } finally { b.disabled = !!more.disabled; } } }, text);
    const input = (name, attrs = {}) => el(attrs.area ? 'textarea' : 'input', { 'data-n': name, value: form[name] ?? attrs.def ?? '', ...attrs, oninput: e => { form[name] = e.target.value; } });
    const val = (name, def = '') => String(form[name] ?? def).trim();
    const person = mid => app.person(mid);
    const who = mid => el('span', { style: `color:${person(mid).color};font-weight:700` }, person(mid).name);
    const ask = (title, body, buttons) => new Promise(done => {
      const close = i => { m.remove(); done(i); };
      const m = el('div', { class: 'back' }, el('div', { class: 'modal' }, el('div', { class: 'ttl' }, title), el('p', {}, body), buttons.map((b, i) => el('button', { class: 'b wide ' + (b.kind || ''), type: 'button', onclick: () => close(i) }, b.label))));
      sh.append(m);
    });
    const prompt = (title, body, def = '', okText = '확인') => new Promise(done => {
      const inp = el('input', { value: def, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) close(inp.value); if (e.key === 'Escape') close(null); } });
      const close = v => { m.remove(); done(v); };
      const m = el('div', { class: 'back' }, el('div', { class: 'modal' }, el('div', { class: 'ttl' }, title), body && el('p', {}, body), inp, el('div', { class: 'row', style: 'margin-top:12px;justify-content:flex-end' }, el('button', { class: 'b', onclick: () => close(null) }, '취소'), el('button', { class: 'b main', onclick: () => close(inp.value) }, okText))));
      sh.append(m); inp.focus(); inp.select();
    });
    function big(title, sub) {
      if (modal) modal.close();
      const b = el('div', { class: 'mb' }), f = el('div', { class: 'mf' }), h = el('div', { class: 'mh' }, el('div', { class: 'ttl' }, title, el('button', { class: 'x', onclick: () => modal.close() }, '×')), sub && el('div', { class: 'sub' }, sub));
      const m = el('div', { class: 'back', onclick: e => { if (e.target === m) modal.close(); } }, el('div', { class: 'modal big' }, h, b, f));
      sh.append(m);
      modal = { body: b, foot: f, close: () => { m.remove(); modal = null; } };
      b.append(el('p', { class: 'note' }, '불러오는 중…'));
      return modal;
    }
    function toast(text, kind = '', ms = 5000) { const t = el('div', { class: 'toast ' + kind }, text); toasts.append(t); while (toasts.children.length > 4) toasts.firstChild.remove(); setTimeout(() => t.remove(), ms); }

    // ── 차이 보기 ──
    const lineText = (l, units, obj) => [el('span', { class: 'bar', style: `background:${T.color(l.b)}` }), T.text(l.b, units, obj)];
    function diffView(A, B2) {
      const list = T.changes(A, B2), out = [];
      if (!list.length) return [el('p', { class: 'note' }, '달라진 것이 없어요.')];
      for (const c of list) {
        const obj = c.obj || null, chip = { add: ['g', '더함'], del: ['r', '지움'], mod: ['y', '고침'] }[c.state];
        const box = el('div', { class: 'd' }, el('div', { class: 'dh' }, el('span', { class: 'chip ' + chip[0] }, chip[1]), el('span', {}, `${c.kind} ${c.title}`), c.lines && el('span', { class: 'sub', style: 'margin-left:auto' }, `+${c.lines.filter(x => x.op === '+').length} -${c.lines.filter(x => x.op === '-').length} ~${c.lines.filter(x => x.op === '~').length}`)));
        if (c.notes.length) box.append(el('div', { class: 'dn' }, c.notes.join(' · ')));
        if (c.lines) {
          const near = new Set();
          c.lines.forEach((x, i) => { if (x.op !== ' ') for (let j = i - 2; j <= i + 2; j++) near.add(j); });
          let skip = 0, shown = 0;
          const flush = () => { if (skip) box.append(el('div', { class: 'ln skip' }, el('span', { class: 'op' }), el('span', { class: 'tx' }, `⋯ 그대로인 블록 ${skip}줄`))); skip = 0; };
          for (const [i, x] of c.lines.entries()) {
            if (!near.has(i)) { skip++; continue; }
            if (shown++ > 1500) { box.append(el('div', { class: 'ln skip' }, el('span', { class: 'op' }), '나머지는 너무 길어 줄였어요.')); break; }
            flush();
            const pad = `padding-left:${x.line.depth * 18}px`, U = x.op === '-' ? A : B2;
            box.append(el('div', { class: 'ln ' + ({ '+': 'add', '-': 'del', '~': 'mod' }[x.op] || '') }, el('span', { class: 'op' }, x.op.trim()), el('span', { class: 'tx', style: pad }, x.op === '~' && T.text(x.old.b, A, obj) !== T.text(x.line.b, B2, obj) ? el('span', { class: 'old' }, T.text(x.old.b, A, obj)) : null, lineText(x.line, U, obj))));
          }
          flush();
        }
        out.push(box);
      }
      return out;
    }
    async function showDiff(title, sub, load, buttons = []) {
      const m = big(title, sub);
      try { const [A, B2] = await load(); fill(m.body, ...diffView(A, B2)); } catch (e) { fill(m.body, el('p', {}, e.message)); }
      fill(m.foot, ...buttons);
    }
    function commitModal(c) {
      const p = app.repo.commits.get(c.p[0]);
      showDiff(c.m, `${c.auto ? '자동 저장' : c.n} · ${new Date(c.t).toLocaleString('ko-KR')} · ${c.id.slice(0, 8)}${c.p[1] ? ' · 병합' : ''}`, () => Promise.all([app.unitsAt(c.p[0]), app.unitsAt(c.id)]), [
        p && B('앞 커밋', () => commitModal(p)),
        B('지금 작품과 비교', () => showDiff(`'${c.m}' → 지금 (${app.guest.br})`, '', async () => [await app.unitsAt(c.id), await app.unitsOf(app.guest.br)])),
        B('여기서 브랜치', async () => { const n = await prompt('새 브랜치 이름', '이 커밋 때의 작품에서 갈라져 나와요.'); if (n) { await app.act('branch', { name: n, commit: c.id }, '브랜치를 만들었어요.'); modal?.close(); await app.go(n.trim()); } }),
        B('지금 오브젝트만 되돌리기', () => restore(c, true)), B('이 상태로 되돌리기', () => restore(c), 'red'),
      ].filter(Boolean));
    }
    async function restore(c, one) {
      const w = app.where(), objs = one ? [w.object] : undefined;
      if (one && !w.object) throw new Error('오브젝트를 먼저 골라 주세요.');
      if (await ask('되돌릴까요?', `${one ? `'${w.objectName}' 오브젝트를` : `'${app.guest.br}' 브랜치 작품 전체를`} '${c.m}' (${ago(c.t)}) 때로 되돌려요.\n지금 상태도 기록에 남아서 다시 돌아올 수 있어요. 같은 브랜치의 모두에게 적용돼요.`, [{ label: '되돌리기', kind: 'main' }, { label: '취소' }]) !== 0) return;
      await app.act('restore', { br: app.guest.br, commit: c.id, objs }, '되돌렸어요.');
      modal?.close();
    }
    // 블록마다 마지막으로 고친 사람
    async function blameModal() {
      const w = app.where(), key = w.func ? 'func:' + w.func : 'code:' + w.object, L = app.repo.lives.get(app.guest.br);
      const m = big(`누가 고쳤나 · ${T.keyTitle(L.units, key)}`, '블록마다 마지막으로 고친 사람과 때예요.');
      const bl = L.bl.get(key) || {}, rows = M3.lines(key, L.units.get(key));
      fill(m.body, el('div', { class: 'd' }, rows.slice(0, 3000).map(l => { const b = app.blameOf(bl, [l.id, ...l.inner]); return el('div', { class: 'ln' }, el('span', { class: 'who' }, b ? [who(b[0]), ' ' + ago(b[1] * 1000)] : ''), el('span', { class: 'tx', style: `padding-left:${8 + l.depth * 18}px` }, lineText(l, L.units, w.object))); })), rows.length ? null : el('p', { class: 'note' }, '블록이 없어요.'));
    }
    // 겹친 곳 고르기
    async function mergeFlow(from, to, pr) {
      const picks = {};
      for (;;) {
        const r = await app.act('merge', { from, to, picks, pr });
        if (r.already) { toast('이미 모두 들어 있어요.'); return true; }
        if (r.ok) { toast(`'${from}'을(를) '${to}'에 합쳤어요.`); modal?.close(); return true; }
        const list = r.conflicts.filter(c => !c.picked);
        const [A, B2] = await Promise.all([app.unitsAt(r.to), app.unitsAt(r.from)]);
        const go = await new Promise(done => {
          const m = big('겹친 곳 고르기', `양쪽에서 같은 부분을 다르게 고친 곳이 ${list.length}군데예요. 남길 쪽을 골라 주세요.`), shut = m.close;
          m.close = () => { shut(); done(false); };
          const draw = () => {
            fill(m.body, ...list.map(c => {
              const k = c.k + '#' + c.id, side = (U, v, name) => {
                let ls = M3.isTree(c.k) ? M3.lines(c.k, U.get(c.k) ?? null) : null;
                if (ls && c.id !== '*') ls = ls.filter(l => l.th === c.id);
                const obj = c.k.startsWith('code:') ? c.k.slice(5) : null;
                return el('label', { class: picks[k] === v ? 'on' : '' }, el('div', {}, el('input', { type: 'radio', name: k, checked: picks[k] === v, onchange: () => { picks[k] = v; draw(); } }), el('b', {}, name)), ls ? (ls.length ? ls.slice(0, 80).map(l => el('div', { style: `padding-left:${l.depth * 14}px;line-height:1.7;font-size:12px` }, lineText(l, U, obj))) : el('div', { class: 'sub' }, '(지움)')) : el('div', { class: 'sub', style: 'word-break:break-all' }, U.has(c.k) ? T.changes(new Map([[c.k, (v === 't' ? B2 : A).get(c.k) ?? '{}']]), new Map([[c.k, U.get(c.k)]])).flatMap(x => x.notes).join(' · ') || '이 쪽 값' : '(지움)'));
              };
              return el('div', { style: 'margin-bottom:16px' }, el('div', { class: 'nm', style: 'margin-bottom:6px;font-weight:700' }, T.keyTitle(A.has(c.k) || A.has('obj:' + c.k.split(':')[1]) ? A : B2, c.k) + (c.id === '*' ? '' : '의 블록 묶음')), el('div', { class: 'two' }, side(A, 't', `${to} 쪽`), side(B2, 'm', `${from} 쪽`)));
            }));
          };
          fill(m.foot, B(`모두 ${to} 쪽`, () => { for (const c of list) picks[c.k + '#' + c.id] = 't'; draw(); }), B(`모두 ${from} 쪽`, () => { for (const c of list) picks[c.k + '#' + c.id] = 'm'; draw(); }), B('고른 대로 병합', () => { if (list.some(c => !picks[c.k + '#' + c.id])) throw new Error('아직 고르지 않은 곳이 있어요.'); shut(); done(true); }, 'main'));
          draw();
        });
        if (!go) return false;
      }
    }

    // ── 탭 ──
    function teamTab() {
      const g = app.guest, w = app.where(), me = g.role, locks = app.locks(), out = [];
      if (w.object) {
        const lk = locks.find(l => l.target === 'obj:' + w.object), sel = app.selected(), bt = sel && 'blk:code:' + w.object + '#' + sel, bk = sel && locks.find(l => l.target === bt);
        const L = app.repo.lives.get(g.br), bl = sel && L && app.blameOf(L.bl.get('code:' + w.object) || {}, [sel]);
        const toggle = (t, l) => B(l ? '잠금 풀기' : '잠그기', () => app.act('lock', { br: g.br, target: t, on: !l }, l ? '잠금을 풀었어요.' : '잠갔어요. 나만 고칠 수 있어요.'), '', { disabled: me.level < 1 });
        out.push(el('div', { class: 'box' }, el('div', { class: 'row' }, el('div', { class: 'g' }, el('div', { class: 'nm' }, w.objectName), el('div', { class: 'sub' }, lk ? ['잠근 사람: ', who(lk.by)] : '지금 보는 오브젝트')), toggle('obj:' + w.object, lk), B('누가 고쳤나', blameModal)),
          sel && !w.func && el('div', { class: 'row', style: 'margin-top:8px;border-top:1px solid #e6eaf1;padding-top:8px' }, el('div', { class: 'g' }, el('div', { class: 'nm' }, '고른 블록: ' + app.blockText(sel)), el('div', { class: 'sub' }, bk ? ['잠근 사람: ', who(bk.by)] : bl ? ['마지막 수정: ', who(bl[0]), ' ' + ago(bl[1] * 1000)] : '')), toggle(bt, bk))));
      }
      const on = [...g.people.values()], mids = new Set(on.map(p => p.mid));
      out.push(el('h4', {}, `접속 중 ${mids.size}명`));
      for (const p of on.sort((a, b) => (b.sid === g.sid) - (a.sid === g.sid) || (a.br === g.br ? 0 : 1) - (b.br === g.br ? 0 : 1))) {
        const r = g.roster.get(p.mid) || {}, x = p.where || {}, same = p.br === g.br;
        out.push(el('div', { class: 'it row' + (same && x.object && p.sid !== g.sid ? ' click' : ''), title: '누르면 그 오브젝트로 갑니다', onclick: () => same && p.sid !== g.sid && app.follow(x) }, el('span', { class: 'dot', style: `background:${person(p.mid).color}` }), el('div', { class: 'g' }, el('div', { class: 'nm' }, person(p.mid).name, p.sid === g.sid ? ' (나)' : ''), el('div', { class: 'sub' }, [same ? null : `${p.br || '…'} · `, x.funcName ? `함수 '${x.funcName}' 편집 중` : x.objectName ? `'${x.objectName}' 보는 중` : ''])), x.run && el('span', { class: 'chip p' }, '테스트 실행 중'), el('span', { class: 'chip blue' }, roleName(r))));
      }
      const off = [...g.roster.values()].filter(m => !mids.has(m.mid) && m.role !== 'none');
      if (off.length) out.push(el('h4', {}, `나가 있는 사람 ${off.length}명`), el('div', { class: 'sub', style: 'line-height:1.8' }, off.map(m => m.name).join(', ')));
      if (locks.length) out.push(el('h4', {}, '잠근 곳'), ...locks.map(l => el('div', { class: 'it row' }, el('div', { class: 'g' }, el('div', { class: 'nm' }, app.lockTitle(l)), el('div', { class: 'sub' }, who(l.by), ' ' + ago(l.t))), (l.by === app.me.mid || me.level >= 2) && B('풀기', () => app.act('lock', { br: g.br, target: l.target, on: false }, '잠금을 풀었어요.')))));
      return out;
    }
    function logTab() {
      const g = app.guest, head = app.repo.headOf(g.br), list = app.repo.history(head, 400), n = app.changedCount();
      const rows = list.filter(c => auto || !c.auto);
      return [
        el('div', { class: 'box' }, el('div', { class: 'nm' }, n ? `마지막 커밋 뒤로 ${n}곳 바뀜` : '마지막 커밋 그대로예요'), el('div', { class: 'row', style: 'margin-top:8px' }, el('div', { class: 'g' }, input('msg', { placeholder: '무엇을 바꿨나요?', maxlength: 300 })), B('커밋', async () => { await app.act('commit', { br: g.br, m: val('msg') }, '커밋했어요.'); form.msg = ''; render(true); }, 'main', { disabled: g.role.level < 1 })),
          el('div', { class: 'wrap' }, B('바뀐 것 보기', () => showDiff('마지막 커밋 뒤로 바뀐 것', g.br, async () => [await app.unitsAt(head), await app.unitsOf(g.br)]), '', { disabled: !n }))),
        app.aside().length ? el('div', { class: 'box' }, el('div', { class: 'nm' }, '팀에 들어가지 못한 내 작업'), el('div', { class: 'sub' }, '지우지 않고 이 컴퓨터에 남겨 두었어요. 지금 작품에 다시 넣을 수 있어요.'), app.aside().map(a => el('div', { class: 'it' }, el('div', {}, `${a.br} · ${ago(a.t)}`), el('div', { class: 'sub' }, a.why || ''), el('div', { class: 'wrap' }, B('바뀐 것 보기', () => showDiff('팀에 들어가지 못한 내 작업', a.br, async () => [await app.unitsAt(a.base || app.repo.lca(app.repo.headOf(g.br), a.id)), await app.unitsAt(a.id)])), a.br === g.br ? B('지금 작품에 넣기', () => app.takeAside(a), 'main') : B(`'${a.br}'(으)로 이동`, () => app.go(a.br)), B('지우기', async () => { if (await ask('지울까요?', '이 작업을 목록에서 지워요.', [{ label: '지우기', kind: 'red' }, { label: '취소' }]) === 0) { app.dropAside(a.id); render(true); } }, 'red'))))) : null,
        el('label', { class: 'row' }, el('input', { type: 'checkbox', checked: auto, onchange: e => { auto = e.target.checked; render(true); } }), '자동 저장도 보기'),
        rows.slice(0, 200).map(c => el('div', { class: 'it click', onclick: () => commitModal(c) }, el('div', { class: 'nm' }, c.m), el('div', { class: 'sub' }, c.a === 'auto' ? (c.n || '자동') : el('span', { style: `color:${person(c.a).color};font-weight:700` }, c.n), ` · ${ago(c.t)} · ${Object.keys(c.ch).filter(k => k.includes(':')).length}곳`, c.p[1] && ' · 병합', c.cf && el('span', { class: 'chip y', style: 'margin-left:6px' }, `겹침 ${c.cf.length}`)))),
      ];
    }
    function branchTab() {
      const g = app.guest, me = g.role;
      return [
        el('div', { class: 'box' }, el('div', { class: 'nm' }, `'${g.br}'에서 새 브랜치`), el('div', { class: 'row', style: 'margin-top:8px' }, el('div', { class: 'g' }, input('br', { placeholder: '예: 점프기능', maxlength: 40 })), B('만들고 이동', async () => { const n = val('br'); await app.act('branch', { name: n, from: g.br }, `'${n}' 브랜치를 만들었어요.`); form.br = ''; await app.go(n); render(true); }, 'main', { disabled: me.level < 1 })), el('p', { class: 'note' }, '브랜치는 따로 떨어진 작업 공간이에요. 거기서 고친 것은 합치기 전까지 다른 브랜치에 나타나지 않아요.')),
        app.repo.branches().map(b => {
          const here = b.name === g.br, n = new Set([...g.people.values()].filter(p => p.br === b.name).map(p => p.mid)).size;
          return el('div', { class: 'it' }, el('div', { class: 'row' }, el('div', { class: 'g nm' }, b.name), here && el('span', { class: 'chip g' }, '지금 여기'), b.protect && el('span', { class: 'chip y', title: '관리자만 바로 고칠 수 있고, 다른 사람은 PR로 합칩니다' }, '보호됨'), n > 0 && el('span', { class: 'chip' }, n + '명')),
            el('div', { class: 'wrap' }, !here && B('이동', () => app.go(b.name)), !here && B('비교', () => showDiff(`${g.br} → ${b.name}`, '초록은 그 브랜치에만 있는 것', async () => [await app.unitsOf(g.br), await app.unitsOf(b.name)])),
              !here && B(`여기로 합치기`, async () => { if (await ask('합칠까요?', `'${b.name}'에서 바뀐 것을 '${g.br}'에 합쳐요.`, [{ label: '합치기', kind: 'main' }, { label: '취소' }]) === 0) await mergeFlow(b.name, g.br); }, '', { disabled: me.level < 1 }),
              me.level >= 2 && B(b.protect ? '보호 풀기' : '보호하기', () => app.act('protect', { name: b.name, on: !b.protect })),
              !here && b.name !== 'main' && (b.by === app.me.mid || me.level >= 2) && B('지우기', async () => { if (await ask('브랜치를 지울까요?', `'${b.name}' 브랜치를 목록에서 지워요. 커밋 기록은 남아요.`, [{ label: '지우기', kind: 'red' }, { label: '취소' }]) === 0) await app.act('delBranch', { name: b.name }, '지웠어요.'); }, 'red')));
        }),
      ];
    }
    const prState = { open: ['g', '열림'], merged: ['p', '병합됨'], closed: ['r', '닫힘'] };
    function prTab() {
      const g = app.guest, list = app.prs(), brs = app.repo.branches().map(b => b.name), from = form.prFrom && brs.includes(form.prFrom) ? form.prFrom : g.br, to = form.prTo && brs.includes(form.prTo) ? form.prTo : 'main';
      const pick = (n, v) => el('select', { onchange: e => { form[n] = e.target.value; } }, brs.map(b => el('option', { value: b, selected: b === v }, b)));
      return [
        el('div', { class: 'box' }, el('div', { class: 'nm' }, 'PR 올리기: 내 수정을 검토받고 합치기'), el('div', { class: 'row', style: 'margin-top:8px' }, el('div', { class: 'g' }, pick('prFrom', from)), '→', el('div', { class: 'g' }, pick('prTo', to))), el('div', { style: 'margin-top:6px' }, input('prT', { placeholder: '제목', maxlength: 100 })), el('div', { style: 'margin-top:6px' }, input('prB', { area: true, placeholder: '무엇을 왜 바꿨는지' })),
          el('div', { class: 'wrap' }, B('PR 올리기', async () => { const id = await app.act('prOpen', { title: val('prT'), body: val('prB'), from: form.prFrom || from, to: form.prTo || to }, 'PR을 올렸어요.'); form.prT = form.prB = ''; render(true); prModal(id); }, 'main', { disabled: g.role.level < 1 }))),
        list.length ? null : el('p', { class: 'note' }, '아직 PR이 없어요.'),
        list.map(p => el('div', { class: 'it click', onclick: () => prModal(p.id) }, el('div', { class: 'row' }, el('div', { class: 'g nm' }, `#${p.n} ${p.title}`), el('span', { class: 'chip ' + prState[p.state][0] }, prState[p.state][1])), el('div', { class: 'sub' }, who(p.by), ` · ${p.from} → ${p.to} · ${ago(p.t)}`, p.state === 'open' && ` · 승인 ${p.ok.length}/${app.needApprovals()}`, p.no.length > 0 && ' · 수정 요청'))),
      ];
    }
    async function prModal(id) {
      let p = app.prs().find(x => x.id === id);
      if (!p) return;
      const m = big(`#${p.n} ${p.title}`, `${person(p.by).name} · ${p.from} → ${p.to} · ${ago(p.t)}`);
      const info = el('div'), diff = el('div', {}, el('p', { class: 'note' }, '변경을 불러오는 중…'));
      let note = '', seen = null; // 화면에 보여 준 내용의 커밋 번호. 다 보여 준 뒤에만 승인할 수 있다
      const draw = () => {
        p = app.prs().find(x => x.id === id);
        const me = app.guest.role, mine = p.by === app.me.mid, text = el('textarea', { placeholder: '의견 남기기', oninput: e => { note = e.target.value; } });
        text.value = note;
        fill(info, el('div', { class: 'wrap' }, el('span', { class: 'chip ' + prState[p.state][0] }, prState[p.state][1]), p.ok.map(x => el('span', { class: 'chip g' }, person(x).name + ' 승인')), p.no.map(x => el('span', { class: 'chip r' }, person(x).name + ' 수정 요청')), p.stale.map(x => el('span', { class: 'chip y' }, person(x).name + ' 승인(그 뒤 바뀜)'))),
          p.body && el('p', {}, p.body), el('h4', {}, `의견 ${p.comments.length}`), p.comments.map(c => el('div', { class: 'it' }, el('div', {}, who(c.by), el('span', { class: 'sub' }, ' ' + ago(c.t))), el('div', { style: 'white-space:pre-wrap;line-height:1.6' }, c.text))),
          el('div', { style: 'margin-top:8px' }, text), el('div', { class: 'wrap' }, B('의견 남기기', async () => { await app.act('prComment', { id, text: text.value }); note = ''; draw(); }),
            p.state === 'open' && !mine && me.level >= 1 && B('승인', async () => { await app.act('prReview', { id, v: 'ok', head: seen }, '승인했어요.'); draw(); }, '', { disabled: !seen, title: seen ? '' : '바뀐 것을 다 불러온 뒤에 누를 수 있어요' }), p.state === 'open' && !mine && me.level >= 1 && B('수정 요청', async () => { await app.act('prReview', { id, v: 'no' }); draw(); })), el('h4', {}, '바뀐 것'));
        fill(m.foot, ...[p.state === 'open' && (mine || me.level >= 2) && B('닫기(합치지 않음)', async () => { await app.act('prClose', { id }, 'PR을 닫았어요.'); draw(); }, 'red'), p.state === 'open' && B('브랜치로 이동', async () => { modal?.close(); await app.go(p.from); }), p.state === 'open' && B('병합', () => mergeFlow(p.from, p.to, id), 'main', { disabled: me.level < 1 })].filter(Boolean));
      };
      draw(); fill(m.body, info, diff);
      try { const [A, B2, head] = await app.prUnits(p); fill(diff, ...diffView(A, B2)); seen = head; draw(); } catch (e) { fill(diff, el('p', { class: 'note' }, e.message)); }
    }
    function objPicker(title, have) {
      return new Promise(done => {
        const set = new Set(have), close = v => { m.remove(); done(v); };
        const m = el('div', { class: 'back' }, el('div', { class: 'modal' }, el('div', { class: 'ttl' }, title), el('p', {}, '고른 오브젝트의 블록·모양·소리만 고칠 수 있어요. 변수·함수·장면은 못 고쳐요.'), app.objects().map(o => el('label', { class: 'row', style: 'margin:4px 0' }, el('input', { type: 'checkbox', checked: set.has(o.id), onchange: e => { if (e.target.checked) set.add(o.id); else set.delete(o.id); } }), o.name)), el('div', { class: 'row', style: 'margin-top:12px;justify-content:flex-end' }, el('button', { class: 'b', onclick: () => close(null) }, '취소'), el('button', { class: 'b main', onclick: () => close([...set]) }, '확인'))));
        sh.append(m);
      });
    }
    function setTab() {
      const g = app.guest, me = g.role, out = [], sel = (n, list, def) => el('select', { onchange: e => { form[n] = e.target.value; } }, list.map(([v, t]) => el('option', { value: v, selected: String(v) === String(form[n] || def) }, t)));
      if (me.level >= 2) {
        const role = form.invRole || 'editor';
        out.push(el('div', { class: 'box' }, el('div', { class: 'nm' }, '초대장 만들기'), el('div', { class: 'row', style: 'margin-top:8px' }, el('div', { class: 'g' }, el('select', { onchange: e => { form.invRole = e.target.value; } }, [['editor', '편집'], ['scope', '편집(맡은 오브젝트만)'], ['viewer', '보기만']].map(([v, t]) => el('option', { value: v, selected: v === role }, t)))),
          B('만들고 복사', async () => { let scope = null, r = form.invRole || 'editor'; if (r === 'scope') { const o = await objPicker('맡길 오브젝트', []); if (!o) return; scope = { objs: o }; r = 'editor'; } const link = await app.makeInvite(r, scope, +(form.invDays || 7), +(form.invMax || 40)); await copy(link, '초대 링크를 복사했어요. 팀원에게 보내 주세요.'); }, 'main')),
          el('div', { class: 'row', style: 'margin-top:6px' }, el('div', { class: 'g' }, sel('invDays', [[1, '하루 동안'], [7, '7일 동안'], [30, '30일 동안']], 7)), el('div', { class: 'g' }, sel('invMax', [[1, '1명만'], [5, '5명까지'], [40, '40명까지'], [100, '100명까지']], 40))), el('p', { class: 'note' }, '팀원도 이 확장이 깔려 있어야 해요. 링크를 가진 사람은 누구나 들어올 수 있으니 공개된 곳에 올리지 마세요.')));
        const inv = app.invites();
        if (inv.length) out.push(el('h4', {}, '초대장'), inv.slice(0, 50).map(i => el('div', { class: 'it row' }, el('div', { class: 'g' }, el('div', { class: 'nm' }, roleName(i)), el('div', { class: 'sub' }, who(i.by), ` · ${i.used}/${i.max}명 들어옴 · ${until(i.exp)}`)), i.dead ? el('span', { class: 'chip r' }, i.dead) : [i.mine && B('복사', () => copy(app.inviteLink(i.id), '복사했어요.')), B('없애기', () => app.revoke(i), 'red')])));
      }
      out.push(el('h4', {}, '팀원'));
      for (const m of [...g.roster.values()].sort((a, b) => b.level - a.level)) {
        const can = m.mid !== app.me.mid && m.role !== 'owner' && (me.level === 3 || (me.level === 2 && m.level < 2)), cur = m.scope ? 'scope' : m.role;
        out.push(el('div', { class: 'it row' }, el('span', { class: 'dot', style: `background:${m.color}` }), el('div', { class: 'g nm' }, m.name, m.mid === app.me.mid ? ' (나)' : ''), can ? el('select', { style: 'width:150px', onchange: async e => { const v = e.target.value; try { let scope = null; if (v === 'scope') { const o = await objPicker(`${m.name}님이 맡을 오브젝트`, m.scope?.objs || []); if (!o) return render(true); scope = { objs: o }; } if (v === 'none' && await ask('내보낼까요?', `${m.name}님은 더 이상 이 팀에 들어올 수 없어요. 그분 브라우저에 이미 받은 작품은 지울 수 없어요.`, [{ label: '내보내기', kind: 'red' }, { label: '취소' }]) !== 0) return render(true); await app.setRole(m.mid, v === 'scope' ? 'editor' : v, scope); } catch (x) { toast(x.message, 'warn'); } render(true); } }, [me.level === 3 && ['admin', '관리자'], ['editor', '편집'], ['scope', '편집(담당만)'], ['viewer', '보기'], ['none', m.role === 'none' ? '내보냄' : '내보내기']].filter(Boolean).map(([v, t]) => el('option', { value: v, selected: v === cur }, t))) : el('span', { class: 'chip blue' }, roleName(m))));
      }
      if (me.level >= 2) out.push(el('h4', {}, 'PR 병합에 필요한 승인 수'), el('select', { onchange: e => app.setApprovals(+e.target.value).catch(x => toast(x.message, 'warn')) }, [0, 1, 2, 3].map(n => el('option', { value: n, selected: n === app.needApprovals() }, n ? n + '명' : '승인 없이도 병합'))), el('p', { class: 'note' }, '관리자는 승인 없이도 병합할 수 있어요.'));
      out.push(el('h4', {}, '이 컴퓨터'), el('div', { class: 'wrap' }, B('복구 링크 받기', async () => { await app.recovery(); toast('복구 링크를 파일로 받았어요. 남이 못 보는 곳에 두세요. 전에 받은 것은 이제 못 써요.', '', 8000); }), B('다른 기기 잇기', async () => copy(await app.deviceLink(), '링크를 복사했어요. 10분 안에 내 다른 기기의 엔트리링크에 붙여 넣으세요. 한 번만 쓸 수 있고, 남에게 주면 안 돼요.')), B('다른 기기 모두 끊기', async () => { if (await ask('다른 기기를 모두 끊을까요?', '이 브라우저만 남고, 내 다른 기기와 복구 링크로는 이 팀에 들어올 수 없게 돼요. 컴퓨터를 잃어버렸거나 링크가 샌 것 같을 때 쓰세요.', [{ label: '모두 끊기', kind: 'red' }, { label: '취소' }]) === 0) await app.dropDevices(); }), B('문제 기록 복사', () => copy(app.diagnostics(), '복사했어요.')), B('팀 작업 끝내기', () => app.leave(), 'red')),
        el('p', { class: 'note' }, (me.role === 'owner' ? '팀장 권한은 이 브라우저에만 있어요. 브라우저 기록을 지우면 사라지니 복구 링크를 꼭 받아 두세요. ' : '브라우저 기록을 지우면 이 팀에 다시 들어올 수 없으니, 필요하면 복구 링크를 받아 두세요. ') + '복구 링크와 기기 링크를 가진 사람은 이 팀에서 내가 돼요.'),
        el('p', { class: 'note' }, app.isP2P() ? (app.isHub() ? '통신: P2P — 이 브라우저가 팀의 중심이에요. 이 화면을 닫으면 팀원이 함께할 수 없어요.' : '통신: P2P — 팀장의 브라우저에 바로 이어져 있어요.') : '통신: 서버 — ' + app.team.host),
        me.role === 'owner' && el('div', { class: 'wrap' }, B('팀 지우기', async () => { const n = await prompt('팀을 지울까요?', `서버에 있는 작품·기록·팀원이 모두 지워지고 되살릴 수 없어요. 팀원 컴퓨터에 이미 받은 작품은 남아요.\n지우려면 팀 이름 '${app.team.name}'을(를) 적어 주세요.`, '', '지우기'); if (n !== null) await app.delTeam(n.trim()); }, 'red')));
      return out;
    }
    async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { await prompt('복사해 주세요', 'Ctrl+C로 복사하세요.', text); } }

    function home() {
      const mode = () => (form.mode === 'p2p' ? 'p2p' : 'server'), p2p = mode() === 'p2p';
      const teams = app.teams(), name = () => { const n = val('name', app.myName()); if (!n) throw new Error('내 이름을 먼저 적어 주세요.'); return n; };
      if (app.phase === 'busy') return [el('p', {}, app.busyText || '연결하는 중…'), app.cancel && B('그만두기', () => app.leave(), 'red')];
      return [
        el('label', {}, '내 이름'), input('name', { def: app.myName(), maxlength: 20, placeholder: '팀원에게 보일 이름' }),
        teams.length ? el('h4', {}, '내 팀') : null,
        teams.map(t => el('div', { class: 'it row' }, el('div', { class: 'g' }, el('div', { class: 'nm' }, t.team.name), (t.old || t.why || t.p2p) && el('div', { class: 'sub' }, t.old ? '예전 판(v1)의 팀이에요. 작품을 꺼내 새 팀을 만들 수 있어요.' : t.why || (t.hub ? 'P2P · 내가 방장' : 'P2P · 팀장이 들어와 있어야 해요'))), !t.old && B('들어가기', () => app.open(t.team.id, name()), 'main'), (t.old || t.been) && B('꺼내기', () => app.salvage(t.team.id), '', { title: '이 컴퓨터에 남은 작품을 화면에 꺼냅니다(서버 없이)' }), B('잊기', async () => { if (await ask('이 팀을 잊을까요?', '이 브라우저에 있는 팀 작품 사본과 내 열쇠를 지워요. 서버의 팀은 그대로 있지만, 다시 들어오려면 새 초대장이나 복구 링크가 필요해요.' + (t.hub ? '\nP2P 팀의 방장이에요! 팀 작품과 기록이 이 브라우저에만 있어서, 잊으면 팀이 없어져요.' : t.owner ? '\n팀장 열쇠예요! 복구 링크가 없으면 이 팀을 관리할 수 없게 돼요.' : ''), [{ label: '지우기', kind: 'red' }, { label: '취소' }]) === 0) await app.forget(t.team.id); render(true); }, 'red'))),
        el('h4', {}, '초대받았어요'), input('inv', { area: true, placeholder: '초대 링크(또는 복구 링크)를 붙여 넣으세요' }), B('팀에 들어가기', () => app.join(val('inv'), name()).then(() => { form.inv = ''; }), 'main wide'),
        el('h4', {}, '새 팀 만들기'), input('team', { maxlength: 30, placeholder: '팀 이름' }),
        el('div', { class: 'modes' }, [['server', '내 서버 (안전)', '팀원끼리도, 팀장에게도 IP가 알려지지 않아요. 서버를 한 번 만들어야 해요.'], ['p2p', 'P2P 직접 연결', '서버가 필요 없지만 팀장과 팀원이 서로의 IP를 알 수 있고, 팀장이 들어와 있어야 해요.']].map(([k, t, d]) =>
          el('label', { class: 'mode' + (mode() === k ? ' on' : '') }, el('input', { type: 'radio', name: 'mode', 'data-mode': k, checked: mode() === k, onchange: () => { form.mode = k; render(true); } }), el('span', {}, el('b', {}, t), el('br'), d)))),
        !p2p && el('div', { style: 'margin-top:6px' }, input('where', { class: 'secret', autocomplete: 'off', spellcheck: 'false', placeholder: '만들기 주소 (https://…workers.dev/#…)' })),
        B('지금 작품으로 팀 만들기', async () => { if (await app.createTeam(val('team'), name(), val('where'), mode()) !== false) form.where = form.team = ''; }, 'wide'),
        p2p && el('p', { class: 'note' }, '지금 열린 작품이 팀 작품의 시작이 돼요. 작품은 이 브라우저에 저장되고, 팀원은 내 브라우저에 바로 이어져요. 서로 찾는 데에만 PeerJS 공개 서버를 써요.'),
        !p2p && el('p', { class: 'note' }, '지금 열린 작품이 팀 작품의 시작이 돼요. 작품은 만들기 주소의 서버(Cloudflare)에 저장돼요. 만들기 주소는 서버를 만든 사람이 갖고 있어요. 서버가 아직 없으면 ', HOME ? el('a', { href: HOME + 'setup.html', target: '_blank', rel: 'noopener' }, '여기서 무료로 만들 수 있어요') : '브라우저 주소창 오른쪽의 퍼즐 조각 → 엔트리링크 → 서버 만들기에서 무료로 만들 수 있어요', '.'),
      ];
    }
    // ── 채팅 ──
    let chatBox = null;
    const chatLines = () => (app.chats().length ? app.chats().map(c => el('div', { class: 'msg' }, who(c.mid), el('span', { class: 'when' }, ago(c.at)), el('div', {}, c.m))) : [el('p', { class: 'note' }, '아직 나눈 말이 없어요.')]);
    const seeingChat = () => !panel.hidden && tab === 'chat' && app.phase === 'team' && !document.hidden;
    function paintChat() {
      if (!chatBox || !chatBox.isConnected) return;
      const down = chatBox.scrollHeight - chatBox.scrollTop - chatBox.clientHeight < 40;
      fill(chatBox, ...chatLines());
      if (down) chatBox.scrollTop = chatBox.scrollHeight;
    }
    function chatTab() {
      if (!app.canChat()) return el('p', { class: 'note' }, '이 팀의 서버가 옛 판이라 채팅을 쓸 수 없어요. 서버를 올린 사람이 새 판으로 바꾸면 쓸 수 있어요.');
      chatBox = el('div', { class: 'chat' }, chatLines());
      const send = () => { const t = val('say'); if (!t || !app.say(t)) return; form.say = ''; box.value = ''; };
      const box = input('say', { maxlength: 300, placeholder: '메시지를 쓰고 Enter', autocomplete: 'off', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) send(); } });
      setTimeout(() => { if (chatBox) chatBox.scrollTop = chatBox.scrollHeight; });
      return [chatBox, el('div', { class: 'row', style: 'margin-top:8px' }, el('div', { class: 'g' }, box), B('보내기', send, 'main'))];
    }
    // 새 글이 옴: 글을 치는 중이어도 목록만 바꾼다
    function chat() { if (seeingChat()) { app.unread = 0; paintChat(); } else render(); }

    const CONN = { search: ['warn', '서버에 잇는 중…'], on: ['on', '연결됨'], retry: ['warn', '끊김 · 다시 잇는 중. 고친 것은 이 화면에 있고, 이어지면 보내요'], refused: ['bad', ''], off: ['', ''] };
    const body = f => { try { return f(); } catch (e) { return el('p', { class: 'note' }, '이 화면을 그리지 못했어요: ' + e.message); } }; // 한 탭이 안 그려져도 다른 탭은 쓸 수 있게
    function render(force) {
      const on = app.phase === 'team', st = app.status(), c = CONN[st.state] || ['', ''];
      dot.className = 'dot ' + (on ? (st.paused ? 'bad' : c[0]) : app.phase === 'busy' ? 'warn' : '');
      const n = on ? new Set([...app.guest.people.values()].map(p => p.mid)).size : 0;
      if (seeingChat()) app.unread = 0;
      fabT.textContent = on ? `${app.team.name} · ${app.guest.br || '…'} · ${n}명${app.unread ? ` · 새 글 ${app.unread}` : ''}` : '엔트리링크';
      if (panel.hidden) return;
      const act = sh.activeElement;
      if (!force && act && panel.contains(act) && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName)) return; // 글자를 치는 중에는 다시 그리지 않는다
      const old = panel.querySelector('.body'), top = old && !force ? old.scrollTop : 0;
      panel.className = 'panel' + (on ? '' : ' home');
      const close = el('button', { class: 'x', onclick: () => { panel.hidden = true; } }, '×');
      if (!on) { fill(panel, el('div', { class: 'head' }, el('div', { class: 'ttl' }, '엔트리링크', close), el('div', { class: 'st' }, '여럿이 한 작품을 함께 만들기')), el('div', { class: 'body' }, home())); return; }
      const tabs = { team: ['사람', teamTab], chat: ['채팅', chatTab], log: ['기록', logTab], br: ['브랜치', branchTab], pr: ['PR', prTab], set: ['관리', setTab] };
      const open = app.prs().filter(p => p.state === 'open').length;
      const line = st.paused ? '멈춤: ' + st.paused : st.state === 'retry' && I.WHY[st.detail] ? I.WHY[st.detail].m : c[1];
      fill(panel, 
        el('div', { class: 'head' }, el('div', { class: 'ttl' }, `${app.team.name} / ${app.guest.br || ''}`, close), el('div', { class: 'st' }, el('span', { class: dot.className }), line, st.waiting ? ` · 받은 변경 ${st.waiting}개 대기` : '', st.sending ? ' · 보내는 중' : ''),
          el('div', { class: 'tabs' }, Object.entries(tabs).map(([k, [t]]) => el('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; render(true); } }, k === 'pr' && open ? `${t} ${open}` : k === 'chat' && app.unread ? `${t} ${app.unread}` : t)))),
        el('div', { class: 'body' }, app.guest.client ? body(tabs[tab][1]) : el('p', { class: 'note' }, app.busyText || '작품을 받는 중…')));
      panel.querySelector('.body').scrollTop = top;
    }
    return { render, toast, ask, prompt, chat, seeingChat, open: t => { panel.hidden = false; if (t) tab = t; render(true); }, isOwn: n => n === host || host.contains(n) || n?.id === 'entrylink-overlay', set: (k, v) => { form[k] = v; }, _root: sh, modalOpen: () => !!modal };
  }
  root.EtUi = { create, ago };
})(typeof self !== 'undefined' ? self : this);
