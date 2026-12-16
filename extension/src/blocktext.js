// 블록을 사람이 읽는 글로: "10 번 반복하기", "점수 를 (대답) 로 정하기". 차이 보기·blame·PR 화면에서 쓴다.
(function (root) {
  'use strict';
  const M = root.ErcMerge, M3 = root.EtMerge;
  const E = () => root.Entry, L = () => root.Lang || {};
  const parse = v => { try { return v == null ? null : JSON.parse(v); } catch { return null; } };

  // units(그 시점의 작품)에서 변수·신호·장면·오브젝트·모양·소리의 이름을 찾는다
  function namer(units, objId) {
    const get = k => (units instanceof Map ? units.get(k) : units[k]);
    const obj = objId && parse(get('obj:' + objId));
    const sys = { mouse: '마우스포인터', wall: '벽', wall_up: '위쪽 벽', wall_down: '아래쪽 벽', wall_left: '왼쪽 벽', wall_right: '오른쪽 벽', self: '자신', null: '대상 없음' };
    return id => {
      for (const pre of ['var:', 'msg:', 'scene:', 'obj:', 'table:']) { const j = parse(get(pre + id)); if (j && j.name != null) return String(j.name); }
      if (obj && obj.sprite) for (const x of [...(obj.sprite.pictures || []), ...(obj.sprite.sounds || [])]) if (x && x.id === id) return String(x.name ?? id);
      return sys[id] ?? null;
    };
  }
  function funcName(f) { // 함수 정의의 이름 칸을 이어 붙인다
    const out = [];
    const walk = b => { if (!M3.isBlock(b)) return; if (b.type === 'function_field_label') out.push(String(b.params?.[0] ?? '')); else if (b.type === 'function_field_string') out.push('(글자/숫자값)'); else if (b.type === 'function_field_boolean') out.push('<판단값>'); for (const p of b.params || []) walk(p); };
    const head = (f && Array.isArray(f.content) ? f.content : []).flat().find(b => b && /^function_create/.test(b.type));
    if (head) walk(head.params?.[0]);
    return out.join(' ').trim() || '함수';
  }

  function text(b, units, objId, depth = 0) {
    const name = namer(units, objId);
    const get = k => (units instanceof Map ? units.get(k) : units[k]);
    if (!M3.isBlock(b)) return b == null ? '' : String(b);
    if (depth > 24) return '…';
    const ps = b.params || [];
    if (b.type === 'number' || b.type === 'text' || b.type === 'angle' || b.type === 'positive_number') return String(ps[0] ?? '');
    const fn = /^func_(.+)$/.exec(b.type);
    if (fn) {
      const f = parse(get('func:' + fn[1]));
      const args = ps.filter(M3.isBlock).map(p => wrap(p, units, objId, depth));
      let i = 0;
      const t = f ? funcName(f).replace(/\(글자\/숫자값\)|<판단값>/g, m => args[i++] ?? m) : '(없는 함수)';
      return `${t}${i < args.length ? ' ' + args.slice(i).join(' ') : ''}`;
    }
    const schema = (E() && E().block && E().block[b.type]) || null;
    let tpl = (schema && schema.template) || (L().template && L().template[b.type]);
    if (/^function_create/.test(b.type)) tpl = '함수 정의하기 %1';
    if (b.type === 'function_field_label') tpl = '%1 %2';
    if (typeof tpl !== 'string') return `${b.type}${ps.length ? ` (${ps.filter(p => p != null).map(p => wrap(p, units, objId, depth)).join(', ')})` : ''}`;
    const one = i => {
      const v = ps[i], s = schema && schema.params && schema.params[i];
      if (M3.isBlock(v)) return wrap(v, units, objId, depth);
      if (s && (s.type === 'Indicator' || s.type === 'LineBreak')) return '';
      if (s && s.type === 'Text') return String(s.text ?? '');
      if (v == null) return s && s.type && /Dropdown/.test(s.type) ? '[대상 없음]' : '';
      if (s && s.type === 'Keyboard') { try { return `[${E().getKeyCodeMap()[v] ?? v}]`; } catch { return `[${v}]`; } }
      if (s && s.type === 'Color') return `[${v}]`;
      const opt = s && Array.isArray(s.options) && s.options.find(o => Array.isArray(o) && String(o[1]) === String(v));
      return `[${opt ? opt[0] : name(String(v)) ?? v}]`;
    };
    return tpl.replace(/%(\d+)/g, (_, n) => one(+n - 1)).replace(/\s+/g, ' ').trim() || b.type;
  }
  const wrap = (p, units, objId, depth) => { if (!M3.isBlock(p)) return String(p); const t = text(p, units, objId, depth + 1); return /^(number|text|angle|positive_number)$/.test(p.type) ? t : /^(function_field)/.test(p.type) ? t : `(${t})`; };
  const color = b => { const s = E() && E().block && E().block[b.type]; return (s && typeof s.color === 'string' && s.color) || '#8aa0c8'; };

  // 작품 둘을 견주어 사람이 볼 목록으로: [{ key, kind, title, state: 'add'|'del'|'mod', notes: [글], lines: diffLines 결과|null }]
  const FIELD = { name: '이름', entity: '위치·크기·방향', sprite: '모양·소리', rotateMethod: '회전 방식', lock: '잠금', scene: '장면', text: '글', selectedPictureId: '고른 모양', objectType: '종류' };
  const KIND = { obj: '오브젝트', func: '함수', var: '변수', msg: '신호', scene: '장면', table: '데이터 테이블' };
  function changes(A, B) {
    const get = (U, k) => U.get(k) ?? null, out = [], objs = new Map();
    const keys = [...new Set([...A.keys(), ...B.keys()])].filter(k => get(A, k) !== get(B, k));
    for (const k of keys) {
      const pre = k.slice(0, k.indexOf(':')), id = k.slice(k.indexOf(':') + 1), a = get(A, k), b = get(B, k);
      if (pre === 'code' || pre === 'obj') { if (!objs.has(id)) { objs.set(id, 1); out.push(object(id)); } continue; }
      if (k.indexOf(':') < 0) { if (k === 'meta') out.push({ key: k, kind: '작품 설정', title: '작품 설정', state: 'mod', notes: fields(parse(a) || {}, parse(b) || {}), lines: null }); continue; }
      const ja = parse(a), jb = parse(b), j = jb || ja || {}, state = a === null ? 'add' : b === null ? 'del' : 'mod';
      const it = { key: k, kind: KIND[pre] || pre, title: pre === 'func' ? funcName(j) : String(j.name ?? id), state, notes: [], lines: null };
      if (pre === 'func') it.lines = M3.diffLines(k, a, b);
      else if (pre === 'var') {
        if (j.variableType === 'list') { it.kind = '리스트'; const n = x => (x && Array.isArray(x.array) ? x.array.length : 0); if (state !== 'mod' || n(ja) !== n(jb)) it.notes.push(state === 'mod' ? `항목 ${n(ja)}개 → ${n(jb)}개` : `항목 ${n(j)}개`); else it.notes.push(M.stable(ja.array) !== M.stable(jb.array) ? '항목 내용 바뀜' : '자리·보이기 바뀜'); }
        else if (state === 'mod' && ja.value !== jb.value) it.notes.push(`기본값 ${short(ja.value)} → ${short(jb.value)}`); else if (state === 'mod') it.notes.push('자리·보이기 바뀜');
        if (ja && jb && ja.name !== jb.name) it.notes.unshift(`이름 ${ja.name} → ${jb.name}`);
      } else if (ja && jb && ja.name !== jb.name) it.notes.push(`이름 ${ja.name} → ${jb.name}`);
      out.push(it);
    }
    if (!out.length && keys.length) out.push({ key: 'order', kind: '순서', title: '목록 순서', state: 'mod', notes: ['오브젝트·변수·장면 등의 순서만 바뀌었어요.'], lines: null });
    const rank = { '오브젝트': 0, '함수': 1 };
    return out.sort((x, y) => (rank[x.kind] ?? 2) - (rank[y.kind] ?? 2));

    function object(id) {
      const a = get(A, 'obj:' + id), b = get(B, 'obj:' + id), ja = parse(a), jb = parse(b);
      const it = { key: 'code:' + id, obj: id, kind: '오브젝트', title: String((jb || ja || {}).name ?? id), state: a === null ? 'add' : b === null ? 'del' : 'mod', notes: [], lines: null };
      if (ja && jb && a !== b) it.notes = fields(ja, jb);
      if (get(A, 'code:' + id) !== get(B, 'code:' + id)) it.lines = M3.diffLines('code:' + id, get(A, 'code:' + id), get(B, 'code:' + id));
      return it;
    }
    function fields(x, y) {
      const n = [];
      for (const f of new Set([...Object.keys(x), ...Object.keys(y)])) {
        if (M.stable(x[f]) === M.stable(y[f])) continue;
        if (f === 'name') n.push(`이름 ${x.name} → ${y.name}`);
        else if (f === 'sprite') {
          for (const [g, t] of [['pictures', '모양'], ['sounds', '소리']]) {
            const p = (x.sprite?.[g] || []), q = (y.sprite?.[g] || []), add = q.filter(i => !p.some(o => o.id === i.id)), del = p.filter(i => !q.some(o => o.id === i.id));
            if (add.length) n.push(`${t} 더함: ${add.map(i => i.name).join(', ')}`);
            if (del.length) n.push(`${t} 지움: ${del.map(i => i.name).join(', ')}`);
            if (!add.length && !del.length && M.stable(p) !== M.stable(q)) n.push(`${t} 바뀜`);
          }
        } else n.push(`${FIELD[f] || f} 바뀜`);
      }
      return n;
    }
  }
  const short = v => { const s = String(v ?? ''); return s.length > 30 ? s.slice(0, 30) + '…' : s === '' ? '(빈 값)' : s; };
  function keyTitle(units, k) { const pre = k.slice(0, k.indexOf(':')), id = k.slice(k.indexOf(':') + 1), get = x => (units instanceof Map ? units.get(x) : units[x]); if (pre === 'code' || pre === 'obj') return `오브젝트 '${parse(get('obj:' + id))?.name ?? '지워짐'}'`; const j = parse(get(k)); return `${KIND[pre] || k} '${pre === 'func' ? funcName(j) : j?.name ?? '지워짐'}'`; }

  root.EtText = { text, color, changes, funcName, keyTitle, parse };
})(typeof self !== 'undefined' ? self : this);
