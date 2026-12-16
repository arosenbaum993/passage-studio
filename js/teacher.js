import {
  TYPES, newActivity, newItem, loadAll, saveAll, getActivity, putActivity, deleteActivity,
  publicActivity, fingerprint, studentLink, readResultsCode, scoreItem, pointsEarned, totalPoints,
  parseDropdown, parseHottext, parseFixit, dragModel, wrapSentences, paragraphs, esc, uid,
} from './core.js';
import { renderItem, answerKey } from './render.js';

const app = document.getElementById('app');
const BASE = location.href.replace(/[#?].*$/, '').replace(/index\.html$/, '');

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal-bg').forEach(m => m.remove()); });

function route() {
  document.querySelectorAll('.modal-bg').forEach(m => m.remove());
  const h = location.hash || '#/';
  const [, view, id] = h.split('/');
  if (view === 'edit' && id) return editor(id);
  if (view === 'results' && id) return results(id);
  if (view === 'key' && id) return keyView(id);
  if (view === 'help') return help();
  return library();
}
window.addEventListener('hashchange', route);
route();

// ================= LIBRARY =================
function library() {
  const list = loadAll().sort((a, b) => b.updated - a.updated);
  app.innerHTML = `
  <div class="wrap">
    <div class="lib-head">
      <div><h1>Your passage sets</h1>
      <p class="muted">Each set is a passage with drop-down, hot text, drag-and-drop, and find-and-fix items. Students open it from a link. Sets are saved in this browser, so export a backup now and then.</p></div>
      <span class="spacer"></span>
      <button class="btn" id="imp">Import</button>
      <button class="btn" id="exp" ${list.length ? '' : 'disabled'}>Export all</button>
      <button class="btn primary" id="new">+ New passage set</button>
      <input type="file" id="file" accept=".json,application/json" hidden>
    </div>
    ${list.length ? `<div class="cards-grid">${list.map(a => {
      const types = [...new Set(a.items.map(i => TYPES[i.type].label))];
      const stds = [...new Set(a.items.map(i => i.standard).filter(Boolean))];
      return `<div class="panel act-card" data-id="${a.id}" tabindex="0" role="button">
        <h3>${esc(a.title)}</h3>
        <div class="muted" style="font-size:14px">${a.items.length} item${a.items.length === 1 ? '' : 's'} · ${totalPoints(a)} pts · ${(a.results || []).length} results · ${fmtDate(a.updated)}</div>
        <div class="chips">${types.map(t => `<span class="chip">${esc(t)}</span>`).join('')}${stds.slice(0, 4).map(s => `<span class="chip" style="background:#e9eef9">${esc(s)}</span>`).join('')}</div>
      </div>`; }).join('')}</div>`
    : `<div class="panel empty-state"><h2>No passage sets yet</h2><p class="muted">Start one, paste a passage, and add items.</p><div class="row" style="justify-content:center"><button class="btn" id="sample">Try a sample set</button><button class="btn primary" id="new2">+ New passage set</button></div></div>`}
  </div>
  <div class="footer">Passage Studio · built for McIntosh County Schools by Alicia Rosenbaum</div>`;
  const create = () => { const a = newActivity(); putActivity(a); location.hash = `#/edit/${a.id}`; };
  app.querySelector('#new')?.addEventListener('click', create);
  app.querySelector('#new2')?.addEventListener('click', create);
  app.querySelector('#sample')?.addEventListener('click', async () => {
    try { const a = await (await fetch('samples/marsh.json')).json(); a.id = uid(); a.updated = Date.now(); putActivity(a); location.hash = `#/edit/${a.id}`; }
    catch { toast('Could not load the sample.'); }
  });
  app.querySelectorAll('.act-card').forEach(c => {
    const open = () => (location.hash = `#/edit/${c.dataset.id}`);
    c.addEventListener('click', open); c.addEventListener('keydown', e => e.key === 'Enter' && open());
  });
  app.querySelector('#exp').addEventListener('click', () => download(`passage-studio-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(loadAll(), null, 1)));
  const file = app.querySelector('#file');
  app.querySelector('#imp').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    try {
      let data = JSON.parse(await file.files[0].text());
      if (!Array.isArray(data)) data = [data];
      const cur = loadAll(); let n = 0;
      data.forEach(a => { if (a && a.items) { const i = cur.findIndex(x => x.id === a.id); if (i >= 0) cur[i] = a; else cur.push(a); n++; } });
      saveAll(cur); toast(`Imported ${n} set${n === 1 ? '' : 's'}`); library();
    } catch { toast('That file could not be read.'); }
  });
}

function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ================= EDITOR =================
function editor(id) {
  const act = getActivity(id);
  if (!act) { location.hash = '#/'; return; }
  let saveTimer;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => putActivity(act), 250); };
  const s = act.settings;

  app.innerHTML = `
  <div class="wrap">
    <div class="row" style="margin-bottom:14px">
      <a class="btn ghost small" href="#/">← All sets</a>
      <input type="text" class="title-input" id="title" value="${esc(act.title)}" aria-label="Set title" style="flex:1;min-width:200px">
      <button class="btn" id="preview">Preview</button>
      <a class="btn" href="#/key/${act.id}">Answer key</a>
      <a class="btn" href="#/results/${act.id}">Results</a>
      <button class="btn primary" id="share">Share</button>
    </div>
    <div class="editor">
      <aside class="panel side">
        <h3>Passage</h3>
        <label class="field" for="ptitle">Passage title</label>
        <input type="text" id="ptitle" value="${esc(act.passageTitle)}">
        <label class="field" for="author">Author / source</label>
        <input type="text" id="author" value="${esc(act.author)}">
        <label class="field" for="passage">Text <span class="muted" style="font-weight:400">(a blank line starts a new paragraph; leave empty for items with no passage)</span></label>
        <textarea id="passage" rows="14">${esc(act.passage)}</textarea>
        <h3 style="margin-top:18px">Student settings</h3>
        <label class="check"><input type="checkbox" data-s="numberParagraphs" ${s.numberParagraphs ? 'checked' : ''}> Number the paragraphs</label>
        <label class="check"><input type="checkbox" data-s="allowCheck" ${s.allowCheck ? 'checked' : ''}> Students can check each item as they go</label>
        <label class="check"><input type="checkbox" data-s="showAnswers" ${s.showAnswers ? 'checked' : ''}> Students can show the answer after checking</label>
        <label class="check"><input type="checkbox" data-s="showScore" ${s.showScore ? 'checked' : ''}> Show the score when they finish</label>
        <label class="check"><input type="checkbox" data-s="partialCredit" ${s.partialCredit ? 'checked' : ''}> Partial credit on multi-part items</label>
        <hr style="border:none;border-top:1px solid var(--line);margin:16px 0">
        <div class="row"><button class="btn small" id="dup">Duplicate set</button><button class="btn small danger" id="del">Delete set</button></div>
      </aside>
      <section class="items-col">
        <div class="panel add-bar"><strong style="margin-right:6px">Add item:</strong>
          ${Object.entries(TYPES).map(([k, t]) => `<button class="btn small" data-add="${k}">${t.icon} ${t.label}</button>`).join('')}
        </div>
        <div id="items" class="items-col"></div>
      </section>
    </div>
  </div>`;

  const $ = (q) => app.querySelector(q);
  $('#title').addEventListener('input', e => { act.title = e.target.value; save(); });
  $('#ptitle').addEventListener('input', e => { act.passageTitle = e.target.value; save(); });
  $('#author').addEventListener('input', e => { act.author = e.target.value; save(); });
  $('#passage').addEventListener('input', e => { act.passage = e.target.value; save(); });
  app.querySelectorAll('[data-s]').forEach(c => c.addEventListener('change', () => { s[c.dataset.s] = c.checked; save(); }));
  app.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const it = newItem(b.dataset.add); act.items.push(it); putActivity(act); drawItems();
    setTimeout(() => document.querySelector(`[data-item="${it.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }));
  $('#preview').addEventListener('click', async () => { putActivity(act); window.open(await studentLink(act, BASE) + '&preview=1', '_blank'); });
  $('#share').addEventListener('click', () => { putActivity(act); shareModal(act); });
  $('#del').addEventListener('click', () => { if (confirm(`Delete "${act.title}"? This removes it and its saved results from this browser.`)) { deleteActivity(act.id); location.hash = '#/'; } });
  $('#dup').addEventListener('click', () => {
    const c = JSON.parse(JSON.stringify(act)); c.id = uid(); c.title += ' (copy)'; c.versions = {}; c.results = [];
    c.items.forEach(i => (i.id = uid())); putActivity(c); location.hash = `#/edit/${c.id}`;
  });

  function drawItems() {
    const box = $('#items'); box.innerHTML = '';
    if (!act.items.length) box.innerHTML = '<div class="panel empty-state muted">No items yet. Use the buttons above to add one.</div>';
    act.items.forEach((it, idx) => box.appendChild(itemEditor(act, it, idx, save, drawItems)));
  }
  drawItems();
}

function itemEditor(act, it, idx, save, redraw) {
  const card = document.createElement('div');
  card.className = 'panel ed-item'; card.dataset.item = it.id;
  card.innerHTML = `
    <header>
      <span class="num">${idx + 1}</span>
      <span class="tlabel">${TYPES[it.type].icon} ${TYPES[it.type].label}</span>
      <span class="spacer"></span>
      <input type="text" data-f="standard" placeholder="Standard (e.g., ELAGSE8RI1)" value="${esc(it.standard)}" style="width:190px;padding:4px 8px;font-size:13px">
      <select class="input" data-f="dok" style="width:82px;padding:4px;font-size:13px" aria-label="DOK">
        ${['', '1', '2', '3', '4'].map(d => `<option value="${d}" ${String(it.dok) === d ? 'selected' : ''}>${d ? 'DOK ' + d : 'DOK'}</option>`).join('')}
      </select>
      <input type="number" data-f="points" min="1" max="10" value="${it.points || 1}" style="width:58px;padding:4px 6px;font-size:13px" aria-label="Points" title="Points">
      <button class="btn ghost small" data-act="up" title="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
      <button class="btn ghost small" data-act="down" title="Move down" ${idx === act.items.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="btn ghost small" data-act="copy" title="Duplicate">⧉</button>
      <button class="btn ghost small danger" data-act="del" title="Delete">✕</button>
    </header>
    <div class="body">
      <div class="form">
        <label class="field">Question</label>
        <textarea data-f="prompt" rows="2">${esc(it.prompt)}</textarea>
        <div class="typeform"></div>
        <div class="warns"></div>
      </div>
      <div><div class="preview-box"><div class="plabel">Student view (try it)</div><p class="q-prompt pv-prompt"></p><div class="pv"></div></div></div>
    </div>`;

  const pvState = { r: null, seed: 12345 };
  const refresh = () => {
    card.querySelector('.pv-prompt').textContent = it.prompt;
    pvState.r = null; pvState.checked = false;
    const pv = card.querySelector('.pv');
    const draw = () => renderItem(pv, it, pvState, r => { pvState.r = r; draw(); });
    try { draw(); } catch (e) { pv.innerHTML = '<p class="warn">Preview error: check the item text.</p>'; }
    card.querySelector('.warns').innerHTML = validate(it).map(w => `<p class="warn">⚠ ${esc(w)}</p>`).join('');
  };
  const changed = () => { save(); refresh(); };

  card.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('input', () => {
    it[inp.dataset.f] = inp.type === 'number' ? Number(inp.value) : inp.value; changed();
  }));
  card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act; const items = act.items;
    if (a === 'up') [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
    if (a === 'down') [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
    if (a === 'copy') items.splice(idx + 1, 0, { ...JSON.parse(JSON.stringify(it)), id: uid() });
    if (a === 'del' && !confirm('Delete this item?')) return;
    if (a === 'del') items.splice(idx, 1);
    putActivity(act); redraw();
  }));

  typeForm(card.querySelector('.typeform'), act, it, changed);
  refresh();
  return card;
}

// Wrap the textarea selection.
function wrapSel(ta, fn) {
  const { selectionStart: a, selectionEnd: b, value } = ta;
  if (a === b) { toast('Highlight some text in the box first.'); return false; }
  const out = fn(value.slice(a, b)); if (out == null) return false;
  ta.value = value.slice(0, a) + out + value.slice(b);
  ta.focus(); ta.setSelectionRange(a, a + out.length);
  ta.dispatchEvent(new Event('input'));
  return true;
}

function paraPicker(act) {
  const ps = paragraphs(act.passage);
  return `<select class="input para" style="width:auto;padding:4px 6px;font-size:13px">
    <option value="all">Whole passage</option>${ps.map((p, i) => `<option value="${i}">Paragraph ${i + 1}: ${esc(p.slice(0, 30))}…</option>`).join('')}</select>`;
}
const pickedText = (act, sel) => { const ps = paragraphs(act.passage); return sel.value === 'all' ? ps.join('\n\n') : ps[Number(sel.value)] || ''; };

function typeForm(el, act, it, changed) {
  const textBox = (rows, help, tools) => {
    el.innerHTML = `<label class="field">Item text</label>
      <div class="tools">${tools}</div>
      <textarea class="mono" data-t rows="${rows}">${esc(it.text)}</textarea>
      <p class="syntax">${help}</p>`;
    const ta = el.querySelector('[data-t]');
    ta.addEventListener('input', () => { it.text = ta.value; changed(); });
    return ta;
  };

  if (it.type === 'dropdown') {
    const ta = textBox(5, 'Write the sentence(s). Each blank looks like <code>{{correct|wrong|wrong}}</code>. The first choice is the answer; students see the choices shuffled.',
      `<button class="btn small" data-b="blank">Turn highlighted words into a blank</button>
       ${paraPicker(act)}<button class="btn small" data-b="pull">Copy in</button>`);
    el.querySelector('[data-b=blank]').addEventListener('click', () => wrapSel(ta, s => `{{${s}|distractor 1|distractor 2}}`));
    el.querySelector('[data-b=pull]').addEventListener('click', () => { ta.value = pickedText(act, el.querySelector('.para')); ta.dispatchEvent(new Event('input')); });
  }

  if (it.type === 'hottext') {
    const ta = textBox(7, 'Selectable parts look like <code>[[text]]</code>. Correct ones get a star: <code>[[*text]]</code>. Plain text around them cannot be clicked.',
      `${paraPicker(act)}<button class="btn small" data-b="sent">Copy in as sentences</button>
       <button class="btn small" data-b="span">Make highlighted selectable</button>
       <button class="btn small" data-b="star">Mark highlighted correct</button>`);
    el.querySelector('[data-b=sent]').addEventListener('click', () => { ta.value = wrapSentences(pickedText(act, el.querySelector('.para'))); ta.dispatchEvent(new Event('input')); });
    el.querySelector('[data-b=span]').addEventListener('click', () => wrapSel(ta, s => `[[${s.replace(/^\[\[\*?|\]\]$/g, '')}]]`));
    el.querySelector('[data-b=star]').addEventListener('click', () => wrapSel(ta, s => `[[*${s.replace(/^\[\[\*?|\]\]$/g, '')}]]`));
    const m = document.createElement('div');
    m.innerHTML = `<label class="field">How many can students select? <span class="muted" style="font-weight:400">(0 = same as the number of correct parts)</span></label><input type="number" min="0" max="10" value="${it.max || 0}" style="width:90px">`;
    m.querySelector('input').addEventListener('input', e => { it.max = Number(e.target.value); changed(); });
    el.appendChild(m);
  }

  if (it.type === 'fixit') {
    const ta = textBox(7, 'Each planted mistake looks like <code>{{wrong=>right}}</code>, e.g. <code>{{there=>their}}</code> or a missing comma: <code>{{However=>However,}}</code>. Students can click and edit any word; changing a correct word counts against them.',
      `${paraPicker(act)}<button class="btn small" data-b="pull">Copy in</button>
       <button class="btn small" data-b="plant">Plant a mistake in highlighted word(s)</button>`);
    el.querySelector('[data-b=pull]').addEventListener('click', () => { ta.value = pickedText(act, el.querySelector('.para')); ta.dispatchEvent(new Event('input')); });
    el.querySelector('[data-b=plant]').addEventListener('click', () => wrapSel(ta, s => {
      const wrong = prompt(`Correct text: "${s}"\nType the version with the mistake in it:`, s);
      return wrong == null || wrong === s ? null : `{{${wrong}=>${s}}}`;
    }));
    const m = document.createElement('label'); m.className = 'check';
    m.innerHTML = `<input type="checkbox" ${it.showCount !== false ? 'checked' : ''}> Tell students how many mistakes there are`;
    m.querySelector('input').addEventListener('change', e => { it.showCount = e.target.checked; changed(); });
    el.appendChild(m);
  }

  if (it.type === 'order') {
    const draw = () => {
      el.innerHTML = `<label class="field">Cards, in the correct order</label><div class="rows"></div>
        <button class="btn small" data-b="add">+ Add card</button><p class="syntax">Students see the cards shuffled and drag them into numbered slots.</p>`;
      const rows = el.querySelector('.rows');
      it.list.forEach((v, i) => {
        const r = document.createElement('div'); r.className = 'list-row';
        r.innerHTML = `<span class="muted" style="width:20px">${i + 1}.</span><input type="text" value="${esc(v)}"><button class="btn ghost small danger" title="Remove">✕</button>`;
        r.querySelector('input').addEventListener('input', e => { it.list[i] = e.target.value; changed(); });
        r.querySelector('button').addEventListener('click', () => { it.list.splice(i, 1); changed(); draw(); });
        rows.appendChild(r);
      });
      el.querySelector('[data-b=add]').addEventListener('click', () => { it.list.push(''); changed(); draw(); el.querySelector('.rows .list-row:last-child input')?.focus(); });
    };
    draw();
  }

  if (it.type === 'sort') {
    const draw = () => {
      el.innerHTML = `<label class="field">Groups and the cards that belong in each (one card per line)</label><div class="groups"></div>
        <button class="btn small" data-b="add">+ Add group</button>
        <label class="field">Distractor cards that belong in no group <span class="muted" style="font-weight:400">(optional, one per line)</span></label>
        <textarea data-x rows="2">${esc((it.extras || []).join('\n'))}</textarea>`;
      const gbox = el.querySelector('.groups');
      it.groups.forEach((g, gi) => {
        const b = document.createElement('div'); b.className = 'group-box';
        b.innerHTML = `<div class="list-row"><input type="text" placeholder="Group name" value="${esc(g.name)}"><button class="btn ghost small danger">✕</button></div>
          <textarea rows="3" placeholder="One card per line">${esc(g.cards.join('\n'))}</textarea>`;
        b.querySelector('input').addEventListener('input', e => { g.name = e.target.value; changed(); });
        b.querySelector('textarea').addEventListener('input', e => { g.cards = e.target.value.split('\n'); changed(); });
        b.querySelector('button').addEventListener('click', () => { it.groups.splice(gi, 1); changed(); draw(); });
        gbox.appendChild(b);
      });
      el.querySelector('[data-b=add]').addEventListener('click', () => { it.groups.push({ name: '', cards: [] }); changed(); draw(); });
      el.querySelector('[data-x]').addEventListener('input', e => { it.extras = e.target.value.split('\n'); changed(); });
    };
    draw();
  }

  if (it.type === 'match') {
    const draw = () => {
      el.innerHTML = `<label class="field">Pairs <span class="muted" style="font-weight:400">(left stays fixed; students drag the right side)</span></label><div class="rows"></div>
        <button class="btn small" data-b="add">+ Add pair</button>
        <label class="field">Extra right-side cards that match nothing <span class="muted" style="font-weight:400">(optional, one per line)</span></label>
        <textarea data-x rows="2">${esc((it.extras || []).join('\n'))}</textarea>`;
      const rows = el.querySelector('.rows');
      it.pairs.forEach((p, i) => {
        const r = document.createElement('div'); r.className = 'list-row';
        r.innerHTML = `<input type="text" placeholder="Left" value="${esc(p.left)}"><span>→</span><input type="text" placeholder="Right" value="${esc(p.right)}"><button class="btn ghost small danger">✕</button>`;
        const [l, rr] = r.querySelectorAll('input');
        l.addEventListener('input', e => { p.left = e.target.value; changed(); });
        rr.addEventListener('input', e => { p.right = e.target.value; changed(); });
        r.querySelector('button').addEventListener('click', () => { it.pairs.splice(i, 1); changed(); draw(); });
        rows.appendChild(r);
      });
      el.querySelector('[data-b=add]').addEventListener('click', () => { it.pairs.push({ left: '', right: '' }); changed(); draw(); });
      el.querySelector('[data-x]').addEventListener('input', e => { it.extras = e.target.value.split('\n'); changed(); });
    };
    draw();
  }
}

function validate(it) {
  const w = [];
  if (!it.prompt.trim()) w.push('Add the question students will read.');
  if (it.type === 'dropdown') {
    const { blanks } = parseDropdown(it.text);
    if (!blanks.length) w.push('No blanks yet. Add {{correct|wrong|wrong}}.');
    blanks.forEach((b, i) => { if (b.length < 2) w.push(`Blank ${i + 1} needs at least two choices.`); if (new Set(b).size < b.length) w.push(`Blank ${i + 1} repeats a choice.`); });
  }
  if (it.type === 'hottext') {
    const { spans } = parseHottext(it.text); const c = spans.filter(s => s.correct).length;
    if (spans.length < 2) w.push('Add at least two selectable parts with [[ ]].');
    if (!c) w.push('Mark at least one part correct with [[* ]].');
    if (it.max && it.max < c) w.push(`Students can select ${it.max}, but ${c} parts are marked correct.`);
  }
  if (it.type === 'fixit' && !parseFixit(it.text).some(t => t.planted)) w.push('Plant at least one mistake with {{wrong=>right}}.');
  if (['order', 'sort', 'match'].includes(it.type)) {
    const m = dragModel(it); if (m.cards.length < 2) w.push('Add at least two cards.');
    if (it.type === 'match' && it.pairs.some(p => !p.left.trim() || !p.right.trim())) w.push('Every pair needs both sides filled in.');
    if (it.type === 'sort' && it.groups.some(g => !g.name.trim())) w.push('Every group needs a name.');
  }
  return w;
}

// ================= SHARE =================
async function shareModal(act) {
  const pub = publicActivity(act); const fp = fingerprint(pub);
  act.versions = act.versions || {};
  if (!act.versions[fp]) { act.versions[fp] = { snap: pub, at: Date.now() }; putActivity(act); }
  const link = await studentLink(act, BASE);
  const problems = act.items.flatMap((it, i) => validate(it).map(w => `Item ${i + 1}: ${w}`));
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="panel modal" role="dialog" aria-label="Share">
    <h2>Share with students</h2>
    ${problems.length ? `<div class="warn" style="margin-bottom:10px"><strong>Fix before sharing:</strong><br>${problems.map(esc).join('<br>')}</div>` : ''}
    <p class="muted">Everything is inside this link: post it in Google Classroom. Students type their name, work the items, and get a <strong>results code</strong> at the end to turn in. Paste those codes on the Results page to score them.</p>
    <div class="linkbox"><input type="text" readonly value="${esc(link)}"><button class="btn primary" data-c>Copy link</button><a class="btn" href="${esc(link)}" target="_blank">Open</a></div>
    <p class="muted" style="font-size:13px">Version ${fp} · ${link.length.toLocaleString()} characters. Editing the set makes a new link. Links you already posted keep working, and their codes still score correctly on this computer.</p>
    <p class="muted" style="font-size:13px">Heads up: like PassageProof, the answers ride along inside the link. This is built for practice, not secure testing.</p>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-x>Close</button></div>
  </div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', e => e.target === bg && close());
  bg.querySelector('[data-x]').addEventListener('click', close);
  bg.querySelector('[data-c]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { bg.querySelector('input').select(); document.execCommand('copy'); toast('Link copied'); }
  });
}

// ================= ANSWER KEY =================
function keyView(id) {
  const act = getActivity(id); if (!act) { location.hash = '#/'; return; }
  app.innerHTML = `<div class="wrap">
    <div class="row no-print" style="margin-bottom:14px"><a class="btn ghost small" href="#/edit/${act.id}">← Back to editor</a><span class="spacer"></span><button class="btn primary" onclick="print()">Print</button></div>
    <div class="panel" style="padding:24px">
      <h1>${esc(act.title)}: Answer key</h1>
      <p class="muted">${esc(act.passageTitle)}${act.author ? ' · ' + esc(act.author) : ''} · ${act.items.length} items · ${totalPoints(act)} points</p>
      ${act.items.map((it, i) => `<div class="print-item" style="border-top:1px solid var(--line);padding-top:12px;margin-top:12px">
        <strong>${i + 1}. ${esc(it.prompt)}</strong>
        <div class="muted" style="font-size:13px">${TYPES[it.type].label}${it.standard ? ' · ' + esc(it.standard) : ''}${it.dok ? ' · DOK ' + it.dok : ''} · ${it.points || 1} pt</div>
        <ul>${answerKey(it).map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`).join('')}
    </div></div>`;
}

// ================= RESULTS =================
function results(id) {
  const act = getActivity(id); if (!act) { location.hash = '#/'; return; }
  act.results = act.results || [];
  const curFp = fingerprint(publicActivity(act));
  const versionOf = (fp) => (act.versions && act.versions[fp] ? act.versions[fp].snap : fp === curFp ? publicActivity(act) : null);

  const scored = act.results.map(res => {
    const v = versionOf(res.f);
    if (!v) return { ...res, unknown: true };
    const items = v.items.map((it, i) => ({ it, s: scoreItem(it, res.r[i]), pts: pointsEarned(v, it, res.r[i]) }));
    const earned = items.reduce((a, x) => a + x.pts, 0); const total = totalPoints(v);
    return { ...res, v, items, earned, total };
  });
  const ok = scored.filter(x => !x.unknown);
  const v = ok.length ? ok[ok.length - 1].v : publicActivity(act);
  const sameV = ok.filter(x => x.f === (ok[ok.length - 1] || {}).f);

  // Item analysis on the most recent version that has results.
  const stats = v.items.map((it, i) => {
    const fr = sameV.map(x => x.items[i].s.frac);
    return { i, it, avg: fr.length ? fr.reduce((a, b) => a + b, 0) / fr.length : null };
  });
  const byStd = {};
  stats.forEach(st => { if (st.avg == null) return; const k = st.it.standard || '(no standard)'; (byStd[k] = byStd[k] || []).push(st.avg); });

  app.innerHTML = `<div class="wrap">
    <div class="row" style="margin-bottom:14px"><a class="btn ghost small" href="#/edit/${act.id}">← Back to editor</a><h1 style="font-size:22px">Results: ${esc(act.title)}</h1></div>
    <div class="panel" style="padding:16px;margin-bottom:16px">
      <label class="field" for="codes" style="margin-top:0">Paste student results codes (one per line, or paste a whole column from a Google Sheet or Classroom)</label>
      <textarea id="codes" rows="4" class="mono" placeholder="PS1-..."></textarea>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="add">Add codes</button><span id="msg" class="muted"></span><span class="spacer"></span>
        <button class="btn small" id="csv" ${scored.length ? '' : 'disabled'}>Download CSV</button>
        <button class="btn small danger" id="clear" ${scored.length ? '' : 'disabled'}>Clear results</button></div>
    </div>
    ${scored.length ? `
    <div class="panel" style="padding:16px;margin-bottom:16px;overflow:auto">
      <h3 style="margin-bottom:10px">Students (${scored.length})</h3>
      <table class="results"><thead><tr><th>Student</th><th>Score</th><th>%</th>${v.items.map((it, i) => `<th title="${esc(it.prompt)}">${i + 1}</th>`).join('')}<th>Submitted</th><th></th></tr></thead>
      <tbody>${scored.map((x, ri) => x.unknown
        ? `<tr><td class="name">${esc(x.n)}</td><td colspan="${v.items.length + 3}" class="muted">Code is from a version of this set this browser hasn't seen (${esc(x.f)}).</td><td><button class="btn ghost small" data-rm="${ri}">✕</button></td></tr>`
        : `<tr><td class="name">${esc(x.n)}</td><td>${x.earned}/${x.total}</td><td>${Math.round(100 * x.earned / x.total)}%</td>
          ${x.items.map(c => `<td class="${c.s.full ? 'c-full' : c.s.frac > 0 ? 'c-part' : 'c-zero'}">${c.pts}</td>`).join('')}
          <td class="muted">${new Date(x.t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td><button class="btn ghost small" data-rm="${ri}" title="Remove">✕</button></td></tr>`).join('')}</tbody></table>
    </div>
    <div class="grid2">
      <div class="panel" style="padding:16px"><h3>Items, lowest first</h3><p class="muted" style="font-size:13px">Average credit earned on each item.</p>
        ${stats.filter(s => s.avg != null).sort((a, b) => a.avg - b.avg).map(s => `<div class="item-stats"><strong>#${s.i + 1}</strong><span title="${esc(s.it.prompt)}">${esc(TYPES[s.it.type].label)}${s.it.standard ? ' · ' + esc(s.it.standard) : ''}${s.it.dok ? ' · DOK ' + s.it.dok : ''}</span><div class="bar"><span style="width:${Math.round(s.avg * 100)}%"></span></div><span>${Math.round(s.avg * 100)}%</span></div>`).join('')}
      </div>
      <div class="panel" style="padding:16px"><h3>Standards</h3><p class="muted" style="font-size:13px">Average across the items tagged to each standard.</p>
        ${Object.entries(byStd).map(([k, arr]) => [k, arr.reduce((a, b) => a + b, 0) / arr.length, arr.length]).sort((a, b) => a[1] - b[1]).map(([k, avg, n]) => `<div class="item-stats" style="grid-template-columns:1fr 160px 60px"><span><strong>${esc(k)}</strong> <span class="muted">(${n} item${n > 1 ? 's' : ''})</span></span><div class="bar"><span style="width:${Math.round(avg * 100)}%"></span></div><span>${Math.round(avg * 100)}%</span></div>`).join('')}
      </div>
    </div>` : '<div class="panel empty-state muted">No results yet. Students get a code when they finish; paste the codes above.</div>'}
  </div>`;

  const $ = (q) => app.querySelector(q);
  $('#add').addEventListener('click', async () => {
    const raw = $('#codes').value.match(/PS1-[A-Za-z0-9_-]+/g) || [];
    let added = 0, bad = 0, dup = 0;
    for (const c of raw) {
      try {
        const res = await readResultsCode(c);
        if (act.results.some(x => x.n === res.n && x.t === res.t)) { dup++; continue; }
        // Same student, same version, resubmitted: keep the newest attempt.
        const prev = act.results.findIndex(x => x.n.toLowerCase() === res.n.toLowerCase() && x.f === res.f);
        if (prev >= 0) { if (act.results[prev].t > res.t) { dup++; continue; } act.results.splice(prev, 1); }
        act.results.push(res); added++;
      } catch { bad++; }
    }
    putActivity(act); results(id);
    toast(`Added ${added}${dup ? `, ${dup} already here` : ''}${bad ? `, ${bad} unreadable` : ''}`);
  });
  app.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { act.results.splice(Number(b.dataset.rm), 1); putActivity(act); results(id); }));
  $('#clear')?.addEventListener('click', () => { if (confirm('Remove all results for this set from this browser?')) { act.results = []; putActivity(act); results(id); } });
  $('#csv')?.addEventListener('click', () => {
    const head = ['Student', 'Earned', 'Possible', 'Percent', ...v.items.map((it, i) => `Item ${i + 1}${it.standard ? ' (' + it.standard + ')' : ''}`), 'Submitted'];
    const rows = ok.map(x => [x.n, x.earned, x.total, Math.round(100 * x.earned / x.total), ...x.items.map(c => c.pts), new Date(x.t).toISOString()]);
    const csv = [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    download(`${act.title.replace(/[^\w ]+/g, '').trim() || 'results'} results.csv`, csv, 'text/csv');
  });
}

// ================= HELP =================
function help() {
  app.innerHTML = `<div class="wrap" style="max-width:820px"><div class="panel" style="padding:26px">
  <h1>How Passage Studio works</h1>
  <h3 style="margin-top:18px">1. Build a set</h3>
  <p>Paste a passage, then add items. Every item has a live student preview beside it so you can test it as you write.</p>
  <ul>
    <li><strong>Drop-down:</strong> <code>{{correct|wrong|wrong}}</code> inside a sentence. The first choice is the answer.</li>
    <li><strong>Hot text:</strong> <code>[[selectable]]</code> and <code>[[*correct]]</code>. "Copy in as sentences" turns a paragraph into selectable sentences in one click.</li>
    <li><strong>Drag: put in order:</strong> list the cards in the right order; students see them shuffled.</li>
    <li><strong>Drag: sort into groups:</strong> name the groups and list each group's cards. Distractors are optional.</li>
    <li><strong>Drag: match pairs:</strong> left side stays put; students drag the right side.</li>
    <li><strong>Find and fix:</strong> <code>{{wrong=>right}}</code> plants a mistake. Students click any word to edit it.</li>
  </ul>
  <p>Tag each item with a standard and DOK so the Results page can roll up by standard.</p>
  <h3 style="margin-top:18px">2. Share</h3>
  <p>Share gives you one link with the whole set inside it. Nothing is stored on a server. Post it in Google Classroom.</p>
  <h3 style="margin-top:18px">3. Collect results</h3>
  <p>When students finish they get a results code. Have them paste it into a Google Form, a Classroom private comment, or a Sheet. Paste all the codes on the set's Results page for a score table, items ranked lowest first, and a standards rollup. Download it as a CSV if you need it.</p>
  <h3 style="margin-top:18px">Good to know</h3>
  <ul>
    <li>Your sets live in this browser. Use <strong>Export all</strong> on the home page for a backup, and <strong>Import</strong> to move them to another computer.</li>
    <li>Results codes are scored against the exact version the student took, so editing a set after sharing won't scramble earlier results on this computer.</li>
    <li>The answers travel inside the link, so this is for practice, not secure testing.</li>
  </ul>
  <p><a class="btn" href="#/">← Back to my sets</a></p></div></div>`;
}
