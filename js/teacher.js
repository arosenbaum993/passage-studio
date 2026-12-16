import {
  TYPES, newActivity, newItem, loadAll, saveAll, getActivity, putActivity, deleteActivity,
  publicActivity, fingerprint, studentLink, readResultsCode, scoreItem, pointsEarned, totalPoints,
  parseDropdown, parseHottext, parseFixit, dragModel, wrapSentences, paragraphs, esc, uid, allItems, proofItem,
} from './core.js';
import { CATS, newProof, segments, snap, candidates, jumble, countByCat } from './proof.js';
import { renderItem, answerKey } from './render.js';

const app = document.getElementById('app');
const BASE = location.href.replace(/[#?].*$/, '').replace(/index\.html$/, '');

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

document.addEventListener('keydown', e => { if (e.key === 'Escape') { document.querySelectorAll('.modal-bg,.pop').forEach(m => m.remove()); } });

function route() {
  document.querySelectorAll('.modal-bg,.pop').forEach(m => m.remove());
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
      const types = [...new Set(allItems(a).map(i => TYPES[i.type].label))];
      const stds = [...new Set(a.items.map(i => i.standard).filter(Boolean))];
      return `<div class="panel act-card" data-id="${a.id}" tabindex="0" role="button">
        <h3>${esc(a.title)}</h3>
        <div class="muted" style="font-size:14px">${allItems(a).length} question${allItems(a).length === 1 ? '' : 's'} · ${totalPoints(a)} pts · ${(a.results || []).length} results · ${fmtDate(a.updated)}</div>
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
  act.proof = act.proof || newProof();
  const pf = act.proof;
  let saveTimer;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => putActivity(act), 250); };
  const s = act.settings;
  let mode = act.passage.trim() ? 'plant' : 'edit';

  app.innerHTML = `
  <div class="wrap wide">
    <div class="row" style="margin-bottom:14px">
      <a class="btn ghost small" href="#/">← All sets</a>
      <input type="text" class="title-input" id="title" value="${esc(act.title)}" aria-label="Set title" style="flex:1;min-width:200px">
      <button class="btn" id="preview">Preview</button>
      <a class="btn" href="#/key/${act.id}">Answer key</a>
      <a class="btn" href="#/results/${act.id}">Results</a>
      <button class="btn primary" id="share">Share</button>
    </div>
    <div class="editor">
      <section class="items-col">
        <div class="panel pcard">
          <div class="ptool">
            <div class="seg" role="tablist">
              <button class="seg-b" data-mode="edit">✎ Edit text</button>
              <button class="seg-b" data-mode="plant">Plant mistakes</button>
            </div>
            <span class="muted ptip" style="font-size:14px"></span>
          </div>
          <div class="pwrap"></div>
        </div>
        <div class="panel add-bar"><strong style="margin-right:6px">Add a question:</strong>
          ${Object.entries(TYPES).filter(([k]) => k !== 'proof').map(([k, t]) => `<button class="btn small" data-add="${k}">${t.icon} ${t.label}</button>`).join('')}
        </div>
        <div id="items" class="items-col"></div>
      </section>
      <aside class="side-col">
        <div class="panel side">
          <h3>Mistakes to plant</h3>
          <label class="check" style="margin-top:10px"><input type="checkbox" id="pon" ${pf.on ? 'checked' : ''}> Students proofread the passage (question 1)</label>
          <div class="row" style="margin:10px 0">
            <input type="number" id="pcount" min="1" max="40" value="${pf.count || 6}" style="width:76px" aria-label="How many mistakes">
            <button class="btn primary" id="jumble" title="Plant mistakes automatically">⤮ Jumble</button>
            <button class="btn small ghost danger" id="pclear">Clear all</button>
          </div>
          <div class="cats"></div>
          <p class="muted" style="font-size:13px;margin:8px 0 0">Jumble picks mistakes from the checked categories and spreads them through the passage. Or highlight words in the passage to plant one yourself.</p>
          <details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;font-size:14px">Question settings</summary>
            <label class="field">Directions students see</label>
            <input type="text" id="pprompt" value="${esc(pf.prompt || 'Find and fix the mistakes in the passage.')}">
            <div class="row" style="margin-top:8px"><input type="text" id="pstd" placeholder="Standard (e.g., ELAGSE8L1)" value="${esc(pf.standard || '')}" style="flex:1">
              <select class="input" id="pdok" style="width:90px">${['', '1', '2', '3'].map(d => `<option value="${d}" ${String(pf.dok || '') === d ? 'selected' : ''}>${d ? 'DOK ' + d : 'DOK'}</option>`).join('')}</select></div>
            <label class="check"><input type="checkbox" id="pshow" ${pf.showCount !== false ? 'checked' : ''}> Tell students how many mistakes there are</label>
            <p class="muted" style="font-size:13px">Worth 1 point per mistake. Changing a correct word costs a point.</p>
          </details>
        </div>
        <div class="panel side">
          <h3>Passage details</h3>
          <label class="field" for="ptitle">Passage title</label>
          <input type="text" id="ptitle" value="${esc(act.passageTitle)}">
          <label class="field" for="author">Author / source</label>
          <input type="text" id="author" value="${esc(act.author)}">
          <h3 style="margin-top:18px">Student settings</h3>
          <label class="check"><input type="checkbox" data-s="numberParagraphs" ${s.numberParagraphs ? 'checked' : ''}> Number the paragraphs</label>
          <label class="check"><input type="checkbox" data-s="allowCheck" ${s.allowCheck ? 'checked' : ''}> Students can check their work as they go</label>
          <label class="check"><input type="checkbox" data-s="showAnswers" ${s.showAnswers ? 'checked' : ''}> Students can show the answer after checking</label>
          <label class="check"><input type="checkbox" data-s="showScore" ${s.showScore ? 'checked' : ''}> Show the score when they finish</label>
          <label class="check"><input type="checkbox" data-s="partialCredit" ${s.partialCredit ? 'checked' : ''}> Partial credit on multi-part questions</label>
          <hr style="border:none;border-top:1px solid var(--line);margin:16px 0">
          <div class="row"><button class="btn small" id="dup">Duplicate set</button><button class="btn small danger" id="del">Delete set</button></div>
        </div>
      </aside>
    </div>
  </div>`;

  const $ = (q) => app.querySelector(q);
  const pwrap = $('.pwrap');
  let counts = null, countsFor = null;

  function drawCats() {
    if (countsFor !== act.passage) { counts = countByCat(act.passage); countsFor = act.passage; }
    $('.cats').innerHTML = Object.entries(CATS).map(([k, c]) => `<label class="cat-row"><input type="checkbox" data-cat="${k}" ${pf.cats[k] ? 'checked' : ''}>
      <span class="cat-ic cat-${k}">${c.icon}</span><span style="flex:1">${c.label}</span>
      <span class="muted" style="font-size:13px">${pf.mistakes.filter(m => m.cat === k).length} planted · ${counts[k]} possible</span></label>`).join('');
    $('.cats').querySelectorAll('[data-cat]').forEach(c => c.addEventListener('change', () => { pf.cats[c.dataset.cat] = c.checked; save(); }));
  }

  function drawPassage() {
    app.querySelectorAll('.seg-b').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    closePop();
    if (mode === 'edit') {
      $('.ptip').textContent = pf.mistakes.length ? 'Type the correct version. Planted mistakes move with their words.' : 'Paste or type the correct passage. A blank line starts a new paragraph.';
      pwrap.innerHTML = `<textarea id="passage" class="ptext" placeholder="Paste or type your passage here. Make sure it has no spelling or grammar mistakes: this is the correct version that students' work is checked against.">${esc(act.passage)}</textarea>`;
      const ta = pwrap.querySelector('textarea');
      const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(260, ta.scrollHeight + 4) + 'px'; };
      let before = act.passage;
      ta.addEventListener('input', () => { fit(); act.passage = ta.value; save(); });
      ta.addEventListener('change', () => { pf.mistakes = relocate(before, act.passage, pf.mistakes); before = act.passage; save(); drawCats(); });
      fit();
      return;
    }
    if (!act.passage.trim()) { pwrap.innerHTML = '<p class="muted" style="padding:30px;text-align:center">Add your passage in Edit text first.</p>'; $('.ptip').textContent = ''; return; }
    $('.ptip').textContent = 'Highlight text to add a mistake. Click a mistake to change or remove it.';
    pwrap.innerHTML = `<div class="plant" id="plant">${segments(act.passage, pf.mistakes).map(g => g.mi != null
      ? `<span class="pm cat-${pf.mistakes[g.mi].cat || 'custom'}" data-mi="${g.mi}" tabindex="0" role="button" title="Correct: ${esc(act.passage.slice(g.s, g.e))}"><span class="pm-badge" aria-hidden="true">${CATS[pf.mistakes[g.mi].cat]?.icon || '✎'}</span>${esc(g.text)}</span>`
      : `<span data-s="${g.s}">${esc(g.text)}</span>`).join('')}</div>`;
    const plant = pwrap.querySelector('#plant');
    plant.addEventListener('mouseup', onSelect);
    plant.addEventListener('keyup', e => { if (e.shiftKey) onSelect(); });
    plant.querySelectorAll('.pm').forEach(el => {
      const open = (e) => { e.stopPropagation(); editMistake(Number(el.dataset.mi), el); };
      el.addEventListener('click', open); el.addEventListener('keydown', e => e.key === 'Enter' && open(e));
    });
  }

  function offsetOf(node, off) {
    const el = node.nodeType === 3 ? node.parentElement : node;
    const span = el.closest('[data-s],[data-mi]');
    if (!span || span.dataset.mi != null) return null;
    return Number(span.dataset.s) + (node.nodeType === 3 ? off : 0);
  }

  function onSelect() {
    const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return;
    const r = sel.getRangeAt(0);
    let a = offsetOf(r.startContainer, r.startOffset), b = offsetOf(r.endContainer, r.endOffset);
    if (a == null || b == null) { toast('Pick text that is not already a mistake.'); return; }
    [a, b] = snap(act.passage, Math.min(a, b), Math.max(a, b));
    if (b <= a) return;
    if (pf.mistakes.some(m => a < m.e && b > m.s)) { toast('That overlaps a mistake you already planted.'); return; }
    const chosen = act.passage.slice(a, b);
    if (/\n/.test(chosen)) { toast('Keep a mistake inside one paragraph.'); return; }
    const sugg = []; const seen = new Set();
    candidates(act.passage, { spelling: 1, usage: 1, grammar: 1, syntax: 1, punct: 1 })
      .filter(c => c.s >= a && c.e <= b).forEach(c => { const w = act.passage.slice(a, c.s) + c.wrong + act.passage.slice(c.e, b); if (!seen.has(w)) { seen.add(w); sugg.push({ ...c, s: a, e: b, wrong: w }); } });
    const rect = r.getBoundingClientRect();
    openPop(rect, `<div class="pop-h">Plant a mistake in <q>${esc(chosen)}</q></div>
      ${sugg.length ? `<div class="sugg">${sugg.slice(0, 8).map((c, i) => `<button class="sugg-b" data-i="${i}"><span class="cat-ic cat-${c.cat}">${CATS[c.cat].icon}</span><span>${esc(c.wrong)}</span><small class="muted">${CATS[c.cat].label}</small></button>`).join('')}</div>` : ''}
      <label class="field" style="margin-top:8px">Or type the mistake</label>
      <input type="text" id="cw" value="${esc(chosen)}">
      <div class="row" style="margin-top:8px"><select class="input" id="cc" style="flex:1">${Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('')}</select>
      <button class="btn primary small" id="cadd">Plant</button></div>`, pop => {
      pop.querySelectorAll('.sugg-b').forEach(btn => btn.addEventListener('click', () => addMistake(sugg[Number(btn.dataset.i)])));
      const cw = pop.querySelector('#cw'); cw.focus(); cw.select();
      const custom = () => { if (cw.value === chosen) { toast('Change the text to make a mistake.'); return; } addMistake({ s: a, e: b, wrong: cw.value, cat: pop.querySelector('#cc').value, alts: [] }); };
      pop.querySelector('#cadd').addEventListener('click', custom);
      cw.addEventListener('keydown', e => e.key === 'Enter' && custom());
    });
  }

  function addMistake(m) { pf.mistakes.push({ s: m.s, e: m.e, wrong: m.wrong, cat: m.cat, alts: m.alts || [] }); pf.on = true; $('#pon').checked = true; getSelection().removeAllRanges(); save(); drawPassage(); drawCats(); }

  function editMistake(i, el) {
    const m = pf.mistakes[i];
    openPop(el.getBoundingClientRect(), `<div class="pop-h">Correct: <q>${esc(act.passage.slice(m.s, m.e))}</q></div>
      <label class="field">Students see</label><input type="text" id="ew" value="${esc(m.wrong)}">
      <label class="field">Category</label><select class="input" id="ec">${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${m.cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
      <label class="field">Also accept these fixes <span class="muted" style="font-weight:400">(separate with | )</span></label><input type="text" id="ea" value="${esc((m.alts || []).join(' | '))}" placeholder="e.g. sidewalk; most">
      <div class="row" style="margin-top:10px"><button class="btn small danger" id="erm">Remove mistake</button><span class="spacer"></span><button class="btn primary small" id="esv">Save</button></div>`, pop => {
      pop.querySelector('#esv').addEventListener('click', () => {
        const w = pop.querySelector('#ew').value; if (w === act.passage.slice(m.s, m.e)) { toast('That is the same as the correct text.'); return; }
        m.wrong = w; m.cat = pop.querySelector('#ec').value; m.alts = pop.querySelector('#ea').value.split('|').map(x => x.trim()).filter(Boolean);
        save(); drawPassage(); drawCats();
      });
      pop.querySelector('#erm').addEventListener('click', () => { pf.mistakes.splice(i, 1); save(); drawPassage(); drawCats(); });
    });
  }

  app.querySelectorAll('.seg-b').forEach(b => b.addEventListener('click', () => { if (mode === 'edit') { const ta = $('#passage'); if (ta) ta.dispatchEvent(new Event('change')); } mode = b.dataset.mode; drawPassage(); }));
  $('#pon').addEventListener('change', e => { pf.on = e.target.checked; save(); });
  $('#pcount').addEventListener('input', e => { pf.count = Number(e.target.value) || 6; save(); });
  $('#jumble').addEventListener('click', () => {
    if (!act.passage.trim()) { toast('Add your passage first.'); return; }
    if (!Object.values(pf.cats).some(Boolean)) { toast('Check at least one category.'); return; }
    const ms = jumble(act.passage, pf.count || 6, pf.cats);
    if (!ms.length) { toast('No mistakes of those kinds fit this passage.'); return; }
    if (ms.length < (pf.count || 6)) toast(`Only ${ms.length} fit with the categories checked.`);
    pf.mistakes = ms; pf.on = true; $('#pon').checked = true; mode = 'plant'; save(); drawPassage(); drawCats();
  });
  $('#pclear').addEventListener('click', () => { if (pf.mistakes.length && confirm('Remove all planted mistakes?')) { pf.mistakes = []; save(); drawPassage(); drawCats(); } });
  $('#pprompt').addEventListener('input', e => { pf.prompt = e.target.value; save(); });
  $('#pstd').addEventListener('input', e => { pf.standard = e.target.value; save(); });
  $('#pdok').addEventListener('change', e => { pf.dok = e.target.value; save(); });
  $('#pshow').addEventListener('change', e => { pf.showCount = e.target.checked; save(); });

  $('#title').addEventListener('input', e => { act.title = e.target.value; save(); });
  $('#ptitle').addEventListener('input', e => { act.passageTitle = e.target.value; save(); });
  $('#author').addEventListener('input', e => { act.author = e.target.value; save(); });
  app.querySelectorAll('[data-s]').forEach(c => c.addEventListener('change', () => { s[c.dataset.s] = c.checked; save(); }));
  app.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const it = newItem(b.dataset.add); act.items.push(it); putActivity(act); drawItems();
    setTimeout(() => document.querySelector(`[data-item="${it.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }));
  const flushText = () => { const ta = $('#passage'); if (ta) ta.dispatchEvent(new Event('change')); putActivity(act); };
  $('#preview').addEventListener('click', async () => { flushText(); window.open(await studentLink(act, BASE) + '&preview=1', '_blank'); });
  $('#share').addEventListener('click', () => { flushText(); shareModal(act); });
  $('#del').addEventListener('click', () => { if (confirm(`Delete "${act.title}"? This removes it and its saved results from this browser.`)) { deleteActivity(act.id); location.hash = '#/'; } });
  $('#dup').addEventListener('click', () => {
    const c = JSON.parse(JSON.stringify(act)); c.id = uid(); c.title += ' (copy)'; c.versions = {}; c.results = [];
    c.items.forEach(i => (i.id = uid())); putActivity(c); location.hash = `#/edit/${c.id}`;
  });

  function drawItems() {
    const box = $('#items'); box.innerHTML = '';
    const offset = proofItem(act) ? 1 : 0;
    act.items.forEach((it, idx) => box.appendChild(itemEditor(act, it, idx, save, drawItems, offset)));
  }
  drawPassage(); drawCats(); drawItems();
}

// Keep planted mistakes attached to their words when the passage text changes.
function relocate(oldText, newText, ms) {
  if (oldText === newText) return ms;
  const out = [];
  ms.forEach(m => {
    const cor = oldText.slice(m.s, m.e); let best = -1, bestD = Infinity, i = -1;
    while ((i = newText.indexOf(cor, i + 1)) >= 0) {
      const okL = i === 0 || /\s/.test(newText[i - 1]); const okR = i + cor.length === newText.length || /\s/.test(newText[i + cor.length]);
      if (okL && okR && Math.abs(i - m.s) < bestD) { best = i; bestD = Math.abs(i - m.s); }
    }
    if (best >= 0 && !out.some(o => best < o.e && best + cor.length > o.s)) out.push({ ...m, s: best, e: best + cor.length });
  });
  return out;
}

let popEl = null;
function closePop() { popEl?.remove(); popEl = null; }
function openPop(rect, html, wire) {
  closePop();
  popEl = document.createElement('div'); popEl.className = 'panel pop'; popEl.innerHTML = `<button class="pop-x" aria-label="Close">✕</button>${html}`;
  document.body.appendChild(popEl);
  const w = popEl.offsetWidth; const left = Math.min(window.innerWidth - w - 12, Math.max(12, rect.left + rect.width / 2 - w / 2));
  popEl.style.left = left + 'px'; popEl.style.top = (rect.bottom + window.scrollY + 8) + 'px';
  popEl.querySelector('.pop-x').addEventListener('click', closePop);
  wire(popEl);
}
document.addEventListener('mousedown', e => { if (popEl && !popEl.contains(e.target) && !e.target.closest('.plant')) closePop(); });

function itemEditor(act, it, idx, save, redraw, offset = 0) {
  const card = document.createElement('div');
  card.className = 'panel ed-item'; card.dataset.item = it.id;
  card.innerHTML = `
    <header>
      <span class="num">${idx + 1 + offset}</span>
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
    m.innerHTML = `<div class="grid2"><div><label class="field">How many can students select? <span class="muted" style="font-weight:400">(0 = number correct)</span></label><input type="number" min="0" max="10" value="${it.max || 0}"></div>
      <div><label class="field">How choices look</label><select class="input" data-look>
        <option value="dotted" ${!it.look || it.look === 'dotted' ? 'selected' : ''}>Dotted underline</option>
        <option value="underline" ${it.look === 'underline' ? 'selected' : ''}>Underlined (punctuation-style)</option>
        <option value="plain" ${it.look === 'plain' ? 'selected' : ''}>Plain text (select sentences)</option></select></div></div>`;
    m.querySelector('input').addEventListener('input', e => { it.max = Number(e.target.value); changed(); });
    m.querySelector('[data-look]').addEventListener('change', e => { it.look = e.target.value; changed(); });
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
  const off = proofItem(act) ? 1 : 0;
  const problems = act.items.flatMap((it, i) => validate(it).map(w => `Question ${i + 1 + off}: ${w}`));
  if (act.proof && act.proof.on && !proofItem(act)) problems.unshift('Proofreading is on, but no mistakes are planted yet.');
  if (!allItems(act).length) problems.unshift('There are no questions yet.');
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
      <p class="muted">${esc(act.passageTitle)}${act.author ? ' · ' + esc(act.author) : ''} · ${allItems(act).length} questions · ${totalPoints(act)} points</p>
      ${allItems(act).map((it, i) => `<div class="print-item" style="border-top:1px solid var(--line);padding-top:12px;margin-top:12px">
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
    const items = allItems(v).map((it, i) => ({ it, s: scoreItem(it, res.r[i]), pts: pointsEarned(v, it, res.r[i]) }));
    const earned = items.reduce((a, x) => a + x.pts, 0); const total = totalPoints(v);
    return { ...res, v, items, earned, total };
  });
  const ok = scored.filter(x => !x.unknown);
  const v = ok.length ? ok[ok.length - 1].v : publicActivity(act);
  const sameV = ok.filter(x => x.f === (ok[ok.length - 1] || {}).f);

  // Item analysis on the most recent version that has results.
  const vItems = allItems(v);
  const stats = vItems.map((it, i) => {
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
      <table class="results"><thead><tr><th>Student</th><th>Score</th><th>%</th>${vItems.map((it, i) => `<th title="${esc(it.prompt)}">${i + 1}</th>`).join('')}<th>Submitted</th><th></th></tr></thead>
      <tbody>${scored.map((x, ri) => x.unknown
        ? `<tr><td class="name">${esc(x.n)}</td><td colspan="${vItems.length + 3}" class="muted">Code is from a version of this set this browser hasn't seen (${esc(x.f)}).</td><td><button class="btn ghost small" data-rm="${ri}">✕</button></td></tr>`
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
    const head = ['Student', 'Earned', 'Possible', 'Percent', ...vItems.map((it, i) => `Item ${i + 1}${it.standard ? ' (' + it.standard + ')' : ''}`), 'Submitted'];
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
  <p>Paste the <strong>correct</strong> passage in <strong>Edit text</strong>. Then switch to <strong>Plant mistakes</strong>:</p>
  <ul>
    <li><strong>Jumble</strong> plants mistakes automatically from the categories you check (spelling, usage, grammar, syntax, punctuation &amp; capitals) and spreads them through the passage.</li>
    <li>Or highlight any word or phrase to plant one yourself: pick a suggestion or type your own.</li>
    <li>Click a planted mistake to change it, accept other fixes (like a semicolon instead of a period), or remove it.</li>
  </ul>
  <p>Students fix the passage by typing right in it, like a document. That's question 1. Add more questions below the passage; every question has a live student preview beside it.</p>
  <ul>
    <li><strong>Drop-down:</strong> <code>{{correct|wrong|wrong}}</code> inside a sentence. The first choice is the answer.</li>
    <li><strong>Hot text:</strong> <code>[[selectable]]</code> and <code>[[*correct]]</code>. "Copy in as sentences" turns a paragraph into selectable sentences in one click.</li>
    <li><strong>Drag: put in order:</strong> list the cards in the right order; students see them shuffled.</li>
    <li><strong>Drag: sort into groups:</strong> name the groups and list each group's cards. Distractors are optional.</li>
    <li><strong>Drag: match pairs:</strong> left side stays put; students drag the right side.</li>
    <li><strong>Find and fix (short excerpt):</strong> <code>{{wrong=>right}}</code> for a sentence or two in the question panel, separate from the passage.</li>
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
