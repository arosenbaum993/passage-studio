// Shared item rendering for the student page and the editor preview.
import { CATS } from './proof.js';
import { parseDropdown, parseHottext, parseFixit, dragModel, scoreItem, emptyResponse, shuffle, esc } from './core.js';

// state: { r, seed, checked, revealed }  onChange(newR)
export function renderItem(el, item, state, onChange) {
  el.innerHTML = '';
  el.className = 'item-body type-' + item.type;
  if (state.r == null) state.r = emptyResponse(item);
  if (!state.seed) state.seed = Math.floor(Math.random() * 1e9);
  const score = (state.checked || state.revealed) ? scoreItem(item, state.r) : null;
  const fns = { dropdown, hottext, order: drag, sort: drag, match: drag, fixit, proof: proofPanel };
  fns[item.type](el, item, state, onChange, score);
}

function dropdown(el, item, state, onChange, score) {
  const { parts, blanks } = parseDropdown(item.text);
  const wrap = document.createElement('div'); wrap.className = 'dd-text';
  parts.forEach(p => {
    if (p.t === 'text') { appendText(wrap, p.v); return; }
    const opts = blanks[p.i];
    const sel = document.createElement('select');
    sel.className = 'dd'; sel.setAttribute('aria-label', `Blank ${p.i + 1}`);
    sel.innerHTML = '<option value="-1">Select…</option>' +
      shuffle(opts.map((o, i) => i), state.seed + p.i).map(i => `<option value="${i}">${esc(opts[i])}</option>`).join('');
    sel.value = String(state.r[p.i] ?? -1);
    sel.disabled = !!state.revealed;
    if (score) sel.classList.add(state.r[p.i] === 0 ? 'ok' : 'bad');
    sel.addEventListener('change', () => { const r = state.r.slice(); r[p.i] = Number(sel.value); onChange(r); });
    const holder = document.createElement('span'); holder.className = 'dd-holder';
    holder.appendChild(sel);
    if (state.revealed && state.r[p.i] !== 0) {
      const k = document.createElement('span'); k.className = 'key'; k.textContent = opts[0]; holder.appendChild(k);
    }
    wrap.appendChild(holder);
  });
  el.appendChild(wrap);
}

function hottext(el, item, state, onChange, score) {
  const { parts, spans } = parseHottext(item.text);
  const need = spans.filter(s => s.correct).length;
  const max = Number(item.max) > 0 ? Number(item.max) : need;
  const note = document.createElement('p'); note.className = 'hint';
  note.textContent = max === 1 ? 'Select one.' : `Select ${max}.`;
  el.appendChild(note);
  const wrap = document.createElement('div'); wrap.className = 'ht-text ' + (item.look === 'underline' ? 'u' : item.look === 'plain' ? 'plain' : '');
  parts.forEach(p => {
    if (p.t === 'text') { appendText(wrap, p.v); return; }
    const s = spans[p.i];
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ht';
    b.textContent = s.v;
    const on = state.r.includes(p.i);
    b.setAttribute('aria-pressed', on);
    if (on) b.classList.add('on');
    if (score && on) b.classList.add(s.correct ? 'ok' : 'bad');
    if (state.revealed && s.correct) b.classList.add('answer');
    b.disabled = !!state.revealed;
    b.addEventListener('click', () => {
      let r = state.r.slice();
      if (r.includes(p.i)) r = r.filter(x => x !== p.i);
      else if (max === 1) r = [p.i];
      else if (r.length < max) r.push(p.i);
      else { note.classList.add('flash'); setTimeout(() => note.classList.remove('flash'), 600); return; }
      onChange(r);
    });
    wrap.appendChild(b);
  });
  el.appendChild(wrap);
}

// Drag-and-drop with click-to-place fallback (works with touch and keyboard).
function drag(el, item, state, onChange, score) {
  const { zones, cards } = dragModel(item);
  let picked = state.picked ?? null;
  const tip = document.createElement('p'); tip.className = 'hint';
  tip.textContent = 'Drag each card into place, or click a card and then click where it goes.';
  el.appendChild(tip);

  const move = (ci, zi) => {
    const r = state.r.slice();
    if (zi >= 0 && zones[zi].cap === 1) {
      const occ = r.findIndex((z, i) => z === zi && i !== ci);
      if (occ >= 0) r[occ] = r[ci]; // swap occupant to where the card came from
    }
    r[ci] = zi; state.picked = null; onChange(r);
  };

  const cardEl = (ci) => {
    const c = document.createElement('button'); c.type = 'button'; c.className = 'card';
    c.textContent = cards[ci].v; c.draggable = !state.revealed; c.dataset.ci = ci;
    if (picked === ci) c.classList.add('picked');
    if (score && (state.r[ci] >= 0 || cards[ci].z >= 0)) c.classList.add(state.r[ci] === cards[ci].z ? 'ok' : 'bad');
    if (state.revealed && state.r[ci] !== cards[ci].z) {
      const k = document.createElement('small'); k.className = 'key';
      k.textContent = cards[ci].z >= 0 ? ` → ${zones[cards[ci].z].label}` : ' → not used';
      c.appendChild(k);
    }
    c.disabled = !!state.revealed;
    c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', String(ci)); });
    c.addEventListener('click', e => {
      e.stopPropagation();
      state.picked = picked === ci ? null : ci;
      renderItem(el, item, state, onChange);
    });
    return c;
  };

  const target = (node, zi) => {
    node.addEventListener('dragover', e => { e.preventDefault(); node.classList.add('over'); });
    node.addEventListener('dragleave', () => node.classList.remove('over'));
    node.addEventListener('drop', e => { e.preventDefault(); node.classList.remove('over'); move(Number(e.dataTransfer.getData('text/plain')), zi); });
    node.addEventListener('click', () => { if (state.picked != null && !state.revealed) move(state.picked, zi); });
  };

  const order = shuffle(cards.map((_, i) => i), state.seed);
  const bank = document.createElement('div'); bank.className = 'bank';
  bank.innerHTML = '<div class="zone-label">Cards</div>';
  const bankCards = document.createElement('div'); bankCards.className = 'cards';
  order.filter(ci => state.r[ci] < 0).forEach(ci => bankCards.appendChild(cardEl(ci)));
  if (!bankCards.children.length) bankCards.innerHTML = '<span class="empty">All cards placed</span>';
  bank.appendChild(bankCards); target(bank, -1);

  const zwrap = document.createElement('div'); zwrap.className = 'zones zones-' + item.type;
  zones.forEach((z, zi) => {
    const zone = document.createElement('div'); zone.className = 'zone' + (state.picked != null ? ' ready' : '');
    zone.innerHTML = `<div class="zone-label">${esc(z.label)}</div>`;
    const zc = document.createElement('div'); zc.className = 'cards';
    order.filter(ci => state.r[ci] === zi).forEach(ci => zc.appendChild(cardEl(ci)));
    if (!zc.children.length) zc.innerHTML = '<span class="empty">Drop here</span>';
    zone.appendChild(zc); target(zone, zi); zwrap.appendChild(zone);
  });
  el.appendChild(zwrap);
  el.appendChild(bank);
}

function fixit(el, item, state, onChange, score) {
  const toks = parseFixit(item.text);
  const planted = toks.filter(t => t.planted).length;
  if (item.showCount !== false) {
    const n = document.createElement('p'); n.className = 'hint';
    n.textContent = `There ${planted === 1 ? 'is 1 mistake' : `are ${planted} mistakes`} to find. Click a word to change it. Press Esc to undo a change.`;
    el.appendChild(n);
  }
  const marks = {}; if (score) score.parts.forEach(p => (marks[p.i] = p.ok));
  const wrap = document.createElement('div'); wrap.className = 'fx-text';
  toks.forEach((t, i) => {
    if (t.sep) { appendText(wrap, t.sep); return; }
    const edited = Object.prototype.hasOwnProperty.call(state.r, i);
    const w = document.createElement('span'); w.className = 'fx'; w.tabIndex = state.revealed ? -1 : 0;
    w.textContent = edited ? (state.r[i] || '∅') : t.shown;
    if (edited) w.classList.add('edited');
    if (i in marks) w.classList.add(marks[i] ? 'ok' : 'bad');
    if (state.revealed && t.planted && !marks[i]) {
      const k = document.createElement('span'); k.className = 'key'; k.textContent = t.correct; wrap.appendChild(w); wrap.appendChild(k); return;
    }
    const open = () => {
      if (state.revealed) return;
      const inp = document.createElement('input'); inp.className = 'fx-input';
      inp.value = edited ? state.r[i] : t.shown;
      inp.size = Math.max(3, inp.value.length + 1);
      let done = false;
      const commit = (revert) => {
        if (done) return; done = true;
        const r = { ...state.r };
        if (revert || inp.value === t.shown) delete r[i]; else r[i] = inp.value;
        onChange(r);
      };
      inp.addEventListener('input', () => (inp.size = Math.max(3, inp.value.length + 1)));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') commit(false); if (e.key === 'Escape') commit(true); });
      inp.addEventListener('blur', () => commit(false));
      w.replaceWith(inp); inp.focus(); inp.select();
    };
    w.addEventListener('click', open);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    wrap.appendChild(w);
  });
  el.appendChild(wrap);
}

// The passage itself is the editing surface (see student.js); this panel holds the instructions and feedback.
function proofPanel(el, item, state, onChange, score) {
  const n = item.mistakes.length;
  el.innerHTML = `<p class="hint">Click in the passage and type to fix each mistake, just like in a document. Words you change turn red.</p>
    ${item.showCount !== false ? `<p class="proof-count"><strong>${n} mistake${n === 1 ? '' : 's'}</strong> to find</p>` : ''}`;
  if (score && score.proof) {
    const p = score.proof;
    const d = document.createElement('div'); d.className = 'proof-sum';
    d.innerHTML = `<div><span class="dot ok"></span> Fixed: <strong>${p.fixed} of ${p.total}</strong></div>
      <div><span class="dot bad"></span> Still wrong: <strong>${p.total - p.fixed}</strong></div>
      ${p.introduced ? `<div><span class="dot extra"></span> Changes that made something wrong: <strong>${p.introduced}</strong></div>` : ''}`;
    el.appendChild(d);
  }
}

function appendText(parent, s) {
  const lines = s.split('\n');
  lines.forEach((ln, i) => { if (i) parent.appendChild(document.createElement('br')); if (ln) parent.appendChild(document.createTextNode(ln)); });
}

// Answer-key text for printing / teacher view.
export function answerKey(item) {
  switch (item.type) {
    case 'dropdown': return parseDropdown(item.text).blanks.map((b, i) => `Blank ${i + 1}: ${b[0]}`);
    case 'hottext': return parseHottext(item.text).spans.filter(s => s.correct).map(s => s.v);
    case 'order': return item.list.filter(Boolean).map((v, i) => `${i + 1}. ${v}`);
    case 'sort': return item.groups.map(g => `${g.name}: ${g.cards.filter(Boolean).join('; ')}`).concat((item.extras || []).filter(Boolean).length ? [`Not used: ${item.extras.filter(Boolean).join('; ')}`] : []);
    case 'match': return item.pairs.map(p => `${p.left} → ${p.right}`);
    case 'fixit': return parseFixit(item.text).filter(t => t.planted).map(t => `${t.shown} → ${t.correct}`);
    case 'pfix': return item.mistakes.map(m => `${CATS[m.cat]?.label || 'Custom'}: "${m.wrong}" → "${item.text.slice(m.s, m.e)}"${m.alts && m.alts.length ? ` (also accepted: ${m.alts.join(' / ')})` : ''}`);
    case 'pdropdown': return item.mistakes.map((m, i) => `Drop-down ${i + 1}: ${item.text.slice(m.s, m.e)}  (wrong choices: ${(m.options || [m.wrong]).join(' / ')})`);
    case 'phot': return [...item.mistakes.map(m => `Select "${m.wrong}" (should be "${item.text.slice(m.s, m.e)}")`), ...(item.decoys.length ? [`Underlined but correct: ${item.decoys.map(d => item.text.slice(d.s, d.e)).join(', ')}`] : [])];
    case 'proof': return [...item.mistakes].sort((a, b) => a.s - b.s).map(m => `${CATS[m.cat]?.label || 'Custom'}: "${m.wrong}" → "${item.text.slice(m.s, m.e)}"${m.alts && m.alts.length ? ` (also accepted: ${m.alts.join(' / ')})` : ''}`);
  }
  return [];
}
