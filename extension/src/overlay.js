// 만들기 화면 위에 겹쳐 그리는 것: 다른 팀원의 마우스 커서, 고른 블록 테두리, 오브젝트 목록의 사람·잠금 표시, 안내 띠.
// 커서 자리는 "블록 화면 좌표 - 내 스크롤 몫"으로 주고받아서, 사람마다 스크롤·확대가 달라도 같은 블록 위를 가리킨다.
(function (root) {
  'use strict';
  const E = () => root.Entry;
  const CSS = `
  :host { all: initial; }
  .box { position: fixed; overflow: hidden; pointer-events: none; z-index: 900; }
  .cur { position: absolute; left: 0; top: 0; transition: transform .35s linear; will-change: transform; }
  .cur svg { display: block; filter: drop-shadow(0 1px 1px rgba(0,0,0,.35)); }
  .tag { position: absolute; left: 13px; top: 15px; font: 700 11px/1.5 "NanumGothic","Malgun Gothic",sans-serif; color: #fff; padding: 0 6px; border-radius: 4px; white-space: nowrap; }
  .sel { position: absolute; border: 2px solid; border-radius: 5px; }
  .sel .tag { left: -2px; top: -19px; }
  .lock { position: absolute; border: 2px dashed #8a4b00; border-radius: 5px; background: rgba(245,165,36,.10); }
  .lock .tag { left: auto; right: -2px; top: -19px; background: #8a4b00; }
  .bar { position: fixed; transform: translateX(-50%); z-index: 901; pointer-events: none; background: #fff7e6; color: #6b4300; border: 1px solid #f5c26b; padding: 5px 12px; border-radius: 8px; font: 12px/1.5 "NanumGothic","Malgun Gothic",sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.12); max-width: 460px; }
  [hidden] { display: none; }`;

  // get: { guest(): Guest|null, adapter, where(): 지금 보는 곳, person(mid): {name,color}, locks(): [{target, by}], myMid }
  function create(get) {
    const host = document.createElement('div');
    host.id = 'entrylink-overlay';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><div class="box"></div><div class="bar" hidden></div>`;
    document.documentElement.appendChild(host);
    const box = sh.querySelector('.box'), bar = sh.querySelector('.bar');
    const curs = new Map(); // sid → { c, at, el, sel }
    let mouse = null, lastSent = '', lastCur = null, lastAt = 0;
    // 손이 조금 떨린 것(6 안쪽)은 보내지 않는다
    const still = (a, c) => !!a && !!c && a.sel === c.sel && a.a === c.a && a.x !== null && c.x !== null && Math.abs(a.x - c.x) < 6 && Math.abs(a.y - c.y) < 6 && (!a.a || (Math.abs(a.ax - c.ax) < 4 && Math.abs(a.ay - c.ay) < 4));

    // 엔트리는 확대·축소해도 블록 묶음의 자리는 그대로 두고 블록 크기만 바꾼다(묶음의 transform은 자리 ÷ 배율).
    // 그래서 가까운 묶음이 있으면 "그 묶음의 첫 블록에서 블록 크기로 잰 만큼"(a, ax, ay)을 보내고, 빈 곳은 묶음 자리로 잰 값(x, y)을 보낸다.
    // 서로 배율이 달라도 같은 블록 위에 보인다. x, y는 a를 모르는 옛 서버·확장을 위해서도 늘 보낸다
    const NEAR = 60;
    const zoom = b => (Number.isFinite(b.scale) && b.scale > 0 ? b.scale : 1);
    const headCtm = v => { try { const g = v && v.view && v.view.svgGroup; return (g && g.getScreenCTM && g.getScreenCTM()) || null; } catch { return null; } };
    // 이 화면의 점(px)에서 가장 가까운(NEAR 안쪽) 블록 묶음
    function anchorAt(b, p) {
      let best = null, far = NEAR, size = Infinity;
      for (const t of b.code.getThreads()) {
        const head = t.getFirstBlock && t.getFirstBlock(), g = head && head.view && head.view.svgGroup;
        if (!g) continue;
        const r = g.getBoundingClientRect();
        if (!r.width) continue;
        const d = Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom)), s = r.width * r.height;
        if (d < far || (d === far && s < size)) { best = head; far = d; size = s; }
      }
      return best;
    }
    function pointOf(b, m, p, off) {
      const s = zoom(b), c = { x: Math.round((p.x - m.e) / m.a * s - off[0]), y: Math.round((p.y - m.f) / m.d * s - off[1]) };
      const head = anchorAt(b, p), h = headCtm(head);
      if (h) Object.assign(c, { a: String(head.id), ax: Math.round((p.x - h.e) / h.a), ay: Math.round((p.y - h.f) / h.d) });
      return c;
    }
    // 받은 값 → 이 화면의 점(px)
    function screenOf(b, m, c, off) {
      if (c.a) { const v = b.code.findById(c.a), h = headCtm(v); if (h) return [c.ax * h.a + h.e, c.ay * h.d + h.f]; }
      const s = zoom(b);
      return [(c.x + off[0]) / s * m.a + m.e, (c.y + off[1]) / s * m.d + m.f];
    }

    const board = () => { try { const e = E(); if ((e.playground.getViewMode ? e.playground.getViewMode() : e.playground.viewMode_) !== 'code' || e.isTextMode) return null; const ws = e.getMainWS(); return ws && ws.board && ws.board.code ? ws.board : null; } catch { return null; } };
    const offset = b => { const o = b.code.object; return (o && get.adapter._offsets.get('obj:' + o.id)) || [0, 0]; };
    const ctm = b => { try { const g = b.svgBlockGroup; return (g && g.getScreenCTM && g.getScreenCTM()) || null; } catch { return null; } };
    const onObject = b => b.code.object && !(E().Func && E().Func.isEdit);

    window.addEventListener('pointermove', ev => { mouse = { x: ev.clientX, y: ev.clientY }; }, { capture: true, passive: true });
    document.addEventListener('pointerleave', () => { mouse = null; });

    // 같은 오브젝트를 보는 사람이 있을 때만, 움직였을 때만 보낸다. 간격은 util.js의 curGap(무료 한도를 아끼려고)
    function sendCursor() {
      const g = get.guest();
      if (!g || !g.link || !g.client || document.hidden) return;
      if (!g.near(get.where()).length) { lastSent = ''; lastCur = null; return; }
      const now = Date.now(), gap = root.EtUtil.curGap(g.people.size, g.pace);
      if (!gap || now - lastAt < gap) return;
      const b = board();
      let c = null;
      if (b && onObject(b)) {
        const m = ctm(b), r = b.svg.getBoundingClientRect(), off = offset(b);
        const inside = mouse && m && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
        const sel = b.selectedBlockView && b.selectedBlockView.block ? String(b.selectedBlockView.block.id) : null;
        c = { ...(inside ? pointOf(b, m, mouse, off) : { x: null, y: null }), sel };
      }
      const s = JSON.stringify(c);
      if (s === lastSent || still(lastCur, c)) return;
      lastSent = s; lastCur = c; lastAt = now;
      g.link.send({ t: 'cur', c });
    }
    function onCursor(sid, c) { let x = curs.get(sid); if (!x) curs.set(sid, x = {}); x.c = c; x.at = Date.now(); }

    // 남에게서 온 값(이름·색)은 글로만 넣고 HTML로 풀지 않는다
    const svg = (tag, at) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
    const arrow = col => { const s = svg('svg', { width: 18, height: 20, viewBox: '0 0 18 20' }); s.append(svg('path', { d: 'M2 1l13.5 9.2-6.3 1.2L5.8 17z', fill: col, stroke: '#fff', 'stroke-width': 1.4 })); return s; };
    const el = cls => { const d = document.createElement('div'); d.className = cls; box.appendChild(d); return d; };
    const tag = (name, col) => { const t = document.createElement('span'); t.className = 'tag'; t.textContent = name; if (col) t.style.background = col; return t; };
    const rectOf = (b, id) => { try { const v = b.code.findById(id); const p = v && v.view && (v.view._path || v.view.svgGroup); const r = p && p.getBoundingClientRect(); return r && r.width ? r : null; } catch { return null; } };
    const place = (d, r, o, pad = 3) => { d.hidden = !r; if (r) { d.style.left = r.left - o.left - pad + 'px'; d.style.top = r.top - o.top - pad + 'px'; d.style.width = r.width + pad * 2 - 4 + 'px'; d.style.height = r.height + pad * 2 - 4 + 'px'; } };
    const lockEls = new Map();

    function draw() {
      const g = get.guest(), b = g && g.client ? board() : null;
      const live = new Set();
      if (b && onObject(b)) {
        const r = b.svg.getBoundingClientRect(), m = ctm(b), off = offset(b);
        Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        for (const p of g.near(get.where())) {
          const x = curs.get(p.sid);
          if (!x || !x.c) continue;
          live.add(p.sid);
          const who = get.person(p.mid);
          if (!x.el || x.name !== who.name) { if (x.el) x.el.remove(); if (x.sel) x.sel.remove(); x.name = who.name; x.el = el('cur'); x.el.append(arrow(who.color), tag(who.name, who.color)); x.sel = el('sel'); x.sel.style.borderColor = who.color; x.sel.append(tag(who.name, who.color)); }
          const show = g.pace !== 0 && x.c.x !== null && m && Date.now() - x.at < 120000; // 커서를 쉬는 날은 멈춘 커서를 남기지 않는다
          x.el.hidden = !show;
          if (show) { const [px, py] = screenOf(b, m, x.c, off); x.el.style.transform = `translate(${px - r.left}px, ${py - r.top}px)`; }
          place(x.sel, x.c.sel ? rectOf(b, x.c.sel) : null, r);
        }
        const pre = 'blk:code:' + b.code.object.id + '#', now = new Set();
        for (const l of get.locks()) {
          if (!l.target.startsWith(pre)) continue;
          now.add(l.target);
          let d = lockEls.get(l.target);
          if (!d) { d = el('lock'); d.append(tag('잠김 · ' + get.person(l.by).name)); lockEls.set(l.target, d); }
          place(d, rectOf(b, l.target.slice(pre.length)), r, 4);
        }
        for (const [k, d] of lockEls) if (!now.has(k)) { d.remove(); lockEls.delete(k); }
      } else { for (const d of lockEls.values()) d.remove(); lockEls.clear(); }
      for (const [sid, x] of curs) if (!live.has(sid)) { if (x.el) { x.el.remove(); x.sel.remove(); x.el = null; } if (!g || !g.people.has(sid)) curs.delete(sid); }
    }

    // 오브젝트 목록 줄에 보고 있는 사람 점과 잠금 표시
    function badges() {
      const g = get.guest(), by = new Map();
      if (g && g.client) {
        for (const p of g.people.values()) if (p.sid !== g.sid && p.br === g.br && p.where && p.where.object) { const a = by.get(p.where.object) || by.set(p.where.object, { who: [] }).get(p.where.object); a.who.push(get.person(p.mid)); }
        for (const l of get.locks()) if (l.target.startsWith('obj:')) { const id = l.target.slice(4), a = by.get(id) || by.set(id, { who: [] }).get(id); a.lock = get.person(l.by).name; }
      }
      for (const li of document.querySelectorAll('li.entryContainerListElementWorkspace')) {
        const a = by.get(li.id), sig = a ? JSON.stringify(a) : '';
        let d = li.querySelector(':scope > .entrylink-badge');
        if (!a) { if (d) d.remove(); continue; }
        if (d && d.dataset.sig === sig) continue;
        if (!d) { d = document.createElement('span'); d.className = 'entrylink-badge'; d.style.cssText = 'position:absolute;right:5px;bottom:3px;display:flex;gap:2px;align-items:center;pointer-events:none;z-index:2;font:700 10px/14px sans-serif'; if (getComputedStyle(li).position === 'static') li.style.position = 'relative'; li.appendChild(d); }
        d.dataset.sig = sig; d.textContent = '';
        if (a.lock) { const s = document.createElement('span'); s.textContent = '잠김'; s.style.cssText = 'background:#8a4b00;color:#fff;border-radius:3px;padding:0 4px'; d.append(s); }
        for (const w of a.who.slice(0, 5)) { const s = document.createElement('span'); s.textContent = [...w.name][0] || '?'; s.style.cssText = `background:${w.color};color:#fff;border-radius:7px;min-width:14px;text-align:center;padding:0 3px`; d.append(s); }
        if (a.who.length > 5) d.append('+' + (a.who.length - 5));
      }
    }
    function banner(t) { const b = board(); bar.hidden = !t || !b; if (!bar.hidden) { bar.textContent = t; const r = b.svg.getBoundingClientRect(); bar.style.left = r.left + r.width / 2 + 'px'; bar.style.top = r.top + 8 + 'px'; } }

    setInterval(() => { try { sendCursor(); draw(); } catch { /* 엔트리 화면이 바뀌는 중 */ } }, 60);
    setInterval(() => { try { badges(); } catch { /* 목록이 다시 그려지는 중 */ } }, 600);
    return { onCursor, banner, clear: () => curs.forEach(x => { if (x.el) { x.el.remove(); x.sel.remove(); x.el = null; } }), count: () => [...curs.values()].filter(x => x.el && !x.el.hidden).length, _root: sh };
  }
  root.EtOverlay = { create };
})(typeof self !== 'undefined' ? self : this);
