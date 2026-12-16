import { unpack, fingerprint, scoreItem, pointsEarned, totalPoints, makeResultsCode, esc, allItems, shuffle } from './core.js';
import { applyMistakes, tokenize, align, diffEdits, scoreProof, paraRanges, hotSpans } from './proof.js';
import { renderItem } from './render.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.hash.slice(1));
const preview = params.get('preview') === '1';
let A, FP, KEY, S, ITEMS;
const pending = {};

const answered = (it, r) => {
  if (r == null) return false;
  if (it.type === 'dropdown' || it.type === 'pdropdown') return r.some(x => x >= 0);
  if (['hottext', 'proof', 'pfix', 'phot'].includes(it.type)) return r.length > 0;
  if (it.type === 'fixit') return Object.keys(r).length > 0;
  return r.some(x => x >= 0);
};

init();
async function init() {
  try { A = await unpack(params.get('a') || ''); }
  catch { app.innerHTML = `<div class="panel center-card"><h2>This link didn't open</h2><p class="muted">It may have been cut off when it was copied. Ask your teacher for the link again.</p></div>`; return; }
  document.title = `${A.title} · Passage Studio`;
  FP = fingerprint(A);
  ITEMS = allItems(A);
  KEY = `passage-studio-progress-${FP}`;
  try { S = preview ? null : JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S || S.items.length !== ITEMS.length) S = fresh();
  if (!S.name) return start();
  S.finished ? finishScreen() : main();
}
const fresh = () => ({ name: preview ? 'Preview' : '', items: ITEMS.map(() => ({ seed: Math.floor(Math.random() * 1e9) })), finished: false });
const persist = () => { if (!preview) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

function start() {
  app.innerHTML = `<div class="panel center-card">
    <div class="kicker" style="color:var(--accent);font-weight:700;letter-spacing:.08em;font-size:12px;text-transform:uppercase">Passage practice</div>
    <h1 style="margin:6px 0">${esc(A.title)}</h1>
    <p class="muted">${ITEMS.length} question${ITEMS.length === 1 ? '' : 's'}. Your work saves on this device as you go.</p>
    <form id="f"><input type="text" id="nm" placeholder="Type your first and last name" autocomplete="name" required aria-label="Your name">
    <button class="btn primary" style="width:100%;justify-content:center;padding:12px">Start</button></form></div>`;
  app.querySelector('#nm').focus();
  app.querySelector('#f').addEventListener('submit', e => {
    e.preventDefault(); const n = app.querySelector('#nm').value.trim(); if (!n) return;
    S.name = n; persist(); main();
  });
}

// ---------------- document ----------------
function main() {
  const ranges = paraRanges(A.passage);
  const qByPara = {}; ITEMS.forEach((it, i) => { if (it.para != null) qByPara[it.para] = i; });
  const num = A.settings.numberParagraphs;
  const extra = ITEMS.map((it, i) => i).filter(i => ITEMS[i].para == null);
  app.innerHTML = `
    <header class="s-top">
      <div><div class="kicker">${preview ? 'Teacher preview' : 'Passage practice'}</div><h1>${esc(A.title)}</h1></div>
      <span class="spacer"></span><span class="muted" id="prog"></span><span class="muted">${esc(S.name)}</span>
      <button class="btn primary" id="finish">Finish</button>
    </header>
    <main class="doc-wrap">
      ${A.passage.trim() ? `<article class="doc" aria-label="Passage">
        ${A.passageTitle ? `<h2 class="doc-title">${esc(A.passageTitle)}</h2>` : ''}${A.author ? `<div class="doc-by">${esc(A.author)}</div>` : ''}
        ${ranges.map((r, pi) => {
          if (qByPara[pi] != null) return `<section class="pq" data-q="${qByPara[pi]}"></section>`;
          return `<p class="para ${num ? 'numbered' : ''}">${num ? `<span class="pn">${pi + 1}</span>` : ''}${esc(A.passage.slice(r.s, r.e))}</p>`;
        }).join('')}
      </article>` : ''}
      ${extra.map(i => `<section class="doc qcard" data-q="${i}"></section>`).join('')}
      <div class="finish-bar"><button class="btn primary" id="finish2">Finish and get my code</button></div>
    </main>`;
  app.querySelector('#finish').addEventListener('click', finish);
  app.querySelector('#finish2').addEventListener('click', finish);
  ITEMS.forEach((_, i) => drawQ(i));
  progress();
}

function progress() {
  const n = ITEMS.filter((it, i) => answered(it, S.items[i].r)).length;
  const el = app.querySelector('#prog'); if (el) el.textContent = `${n} of ${ITEMS.length} answered ·`;
}

function footHTML(it, st, sc) {
  return `${!st.revealed && answered(it, st.r) ? '<button class="btn ghost small" data-a="reset">↺ Reset</button>' : ''}
    ${A.settings.allowCheck && !st.revealed ? '<button class="btn small" data-a="check">Check</button>' : ''}
    ${A.settings.showAnswers && st.checked && !st.revealed && !sc.full ? '<button class="btn small" data-a="show">Show answer</button>' : ''}
    <span class="fb"></span>`;
}

function wireFoot(sec, i) {
  const it = ITEMS[i]; const st = S.items[i];
  sec.querySelectorAll('.pq-foot [data-a]').forEach(b => b.addEventListener('click', () => {
    flush(i);
    const a = b.dataset.a;
    if (a === 'reset') { if (!confirm('Start this question over?')) return; st.r = null; st.checked = false; st.picked = null; delete st.text; }
    if (a === 'check') { if (!answered(it, st.r)) { sec.querySelector('.fb').innerHTML = '<span class="result-msg part">Answer it first.</span>'; return; } st.checked = true; }
    if (a === 'show') { st.revealed = true; st.picked = null; }
    persist(); drawQ(i); progress();
  }));
}

function drawQ(i) {
  const sec = app.querySelector(`[data-q="${i}"]`); if (!sec) return;
  const it = ITEMS[i]; const st = S.items[i];
  const num = A.settings.numberParagraphs;
  const sc = scoreItem(it, st.r);
  sec.innerHTML = `<div class="pq-dir"><span class="pq-num">${i + 1}</span><span class="pq-text">${esc(it.prompt)}</span><span class="pq-pts">${it.points || 1} pt${(it.points || 1) > 1 ? 's' : ''}</span></div>
    ${it.para != null ? `<div class="para ${num ? 'numbered' : ''}">${num ? `<span class="pn">${it.para + 1}</span>` : ''}<div class="pbody mode-${it.type}"></div></div>` : '<div class="pbody qbody"></div>'}
    <div class="pq-foot">${footHTML(it, st, sc)}</div>`;
  const body = sec.querySelector('.pbody');
  if (it.type === 'pdropdown') drawDropPara(body, it, st, i);
  else if (it.type === 'phot') drawHotPara(body, it, st, i);
  else if (it.type === 'pfix') drawFixPara(body, it, st, i);
  else renderItem(body, it, st, r => { st.r = r; st.checked = false; persist(); drawQ(i); progress(); });

  if (st.checked || st.revealed) {
    const p = sc.proof;
    sec.querySelector('.fb').innerHTML = st.revealed ? '<span class="result-msg part">Answer shown.</span>'
      : sc.full ? '<span class="result-msg ok">Correct!</span>'
      : p && p.fixed === p.total ? `<span class="result-msg part">Every mistake is fixed, but a change you made needs another look (red).</span>`
      : p ? `<span class="result-msg part">Fixed ${p.fixed} of ${p.total}. Green is right${p.introduced ? '; red needs another look' : ''}.</span>`
      : sc.frac > 0 ? '<span class="result-msg part">Partly correct. Try the red ones again.</span>'
      : '<span class="result-msg bad">Not yet. Reread and try again.</span>';
  }
  wireFoot(sec, i);
}

// Drop-downs sitting in the paragraph text.
function drawDropPara(el, it, st, i) {
  if (st.r == null) st.r = it.mistakes.map(() => -1);
  let html = ''; let pos = 0;
  it.mistakes.forEach((m, k) => {
    html += esc(it.text.slice(pos, m.s));
    const choices = [it.text.slice(m.s, m.e), ...(m.options && m.options.length ? m.options : [m.wrong])];
    const order = shuffle(choices.map((_, j) => j), (st.seed || 1) + k * 7919);
    const cls = st.checked || st.revealed ? (st.r[k] === 0 ? 'ok' : 'bad') : '';
    html += `<span class="dd-holder"><select class="dd ms ${cls}" data-k="${k}" aria-label="Drop-down ${k + 1}" ${st.revealed ? 'disabled' : ''}>
      <option value="-1"></option>${order.map(j => `<option value="${j}" ${st.r[k] === j ? 'selected' : ''}>${esc(choices[j])}</option>`).join('')}</select>${st.revealed && st.r[k] !== 0 ? `<span class="key">${esc(choices[0])}</span>` : ''}</span>`;
    pos = m.e;
  });
  el.innerHTML = html + esc(it.text.slice(pos));
  el.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => {
    st.r[Number(sel.dataset.k)] = Number(sel.value); st.checked = false; persist(); drawQ(i); progress();
  }));
}

// Underlined parts: select the ones with errors.
function drawHotPara(el, it, st, i) {
  if (st.r == null) st.r = [];
  const spans = hotSpans(it); const max = spans.filter(x => x.bad).length;
  let html = ''; let pos = 0;
  spans.forEach((x, k) => {
    html += esc(it.text.slice(pos, x.s));
    const on = st.r.includes(k); const cls = ['ht', 'u-ht'];
    if (on) cls.push('on');
    if ((st.checked || st.revealed) && on) cls.push(x.bad ? 'ok' : 'bad');
    if (st.revealed && x.bad) cls.push('answer');
    html += `<button type="button" class="${cls.join(' ')}" data-k="${k}" aria-pressed="${on}" ${st.revealed ? 'disabled' : ''}>${esc(x.shown)}</button>`;
    pos = x.e;
  });
  el.innerHTML = html + esc(it.text.slice(pos));
  el.querySelectorAll('button.ht').forEach(b => b.addEventListener('click', () => {
    const k = Number(b.dataset.k); let r = st.r.slice();
    if (r.includes(k)) r = r.filter(x => x !== k);
    else if (max === 1) r = [k];
    else if (r.length < max) r.push(k);
    else { el.closest('section').querySelector('.fb').innerHTML = `<span class="result-msg part">You can select ${max}. Unselect one first.</span>`; return; }
    st.r = r; st.checked = false; persist(); drawQ(i); progress();
  }));
}

// Find and fix: the paragraph is editable like a document.
function drawFixPara(el, it, st, i, caret) {
  const planted = applyMistakes(it.text, it.mistakes); const pt = tokenize(planted).map(t => t.t);
  const text = st.text ?? planted; const stoks = tokenize(text).map(t => t.t);
  const same = new Set(align(pt, stoks).map(p => p[1]));
  let marks = {}; const after = {}, before = {};
  if (st.checked || st.revealed) {
    const res = scoreProof(it.text, it.mistakes, stoks); marks = res.sMarks;
    if (st.revealed) res.results.filter(r => !r.ok).forEach(r => { const c = it.text.slice(r.m.s, r.m.e); if (r.sTo > r.sFrom) after[r.sTo - 1] = c; else before[r.sFrom] = c; });
  }
  let gi = 0;
  el.innerHTML = text.split(/(\s+)/).map(part => {
    if (!part) return ''; if (/^\s+$/.test(part)) return part;
    const k = gi++; const cls = ['w'];
    if (!same.has(k)) cls.push('edited');
    // On Check only mark words the student changed; unfound mistakes stay hidden until Show answer.
    if (marks[k] && (st.revealed || !same.has(k))) cls.push(marks[k]);
    return `${before[k] ? `<span class="key" contenteditable="false">${esc(before[k])}</span> ` : ''}<span class="${cls.join(' ')}">${esc(part)}</span>${after[k] ? ` <span class="key" contenteditable="false">${esc(after[k])}</span>` : ''}`;
  }).join('');
  el.contentEditable = st.revealed ? 'false' : 'true';
  el.spellcheck = false; el.classList.add('fixable');
  el.setAttribute('aria-label', 'Paragraph. Type to fix the mistakes.');
  el.addEventListener('input', () => { clearTimeout(pending[i]); pending[i] = setTimeout(() => commit(i, true), 900); });
  // Deferred so a click on Check right after typing isn't swallowed by the redraw.
  el.addEventListener('focusout', () => { clearTimeout(pending[i]); pending[i] = setTimeout(() => commit(i, false), 250); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  el.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' ')); });
  el.addEventListener('drop', e => e.preventDefault());
  if (caret != null) setCaret(el, caret);
}

function flush(i) { if (pending[i]) { clearTimeout(pending[i]); pending[i] = null; commit(i, false); } }

function commit(i, keepCaret) {
  pending[i] = null;
  const sec = app.querySelector(`[data-q="${i}"]`); if (!sec) return;
  const el = sec.querySelector('.pbody'); const it = ITEMS[i]; const st = S.items[i];
  if (!el || el.contentEditable !== 'true') return;
  const planted = applyMistakes(it.text, it.mistakes);
  const text = el.textContent;
  if (text === (st.text ?? planted)) return;
  const caret = keepCaret ? getCaret(el) : null;
  st.text = text; st.r = diffEdits(tokenize(planted).map(t => t.t), tokenize(text).map(t => t.t)); st.checked = false;
  persist();
  if (caret != null) {
    // Still typing: redraw only the words (keeps the cursor), then refresh the buttons.
    const fresh = el.cloneNode(false); el.replaceWith(fresh); drawFixPara(fresh, it, st, i, caret);
    sec.querySelector('.pq-foot').innerHTML = footHTML(it, st, scoreItem(it, st.r)); wireFoot(sec, i);
  } else drawQ(i);
  progress();
}

function getCaret(el) {
  const sel = getSelection(); if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0); if (!el.contains(r.endContainer)) return null;
  const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.endContainer, r.endOffset);
  return pre.toString().length;
}
function setCaret(el, off) {
  el.focus();
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, left = off;
  while ((n = w.nextNode())) {
    if (left <= n.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; }
    left -= n.length;
  }
}

// ---------------- finish ----------------
function finish() {
  ITEMS.forEach((_, i) => flush(i));
  const left = ITEMS.filter((it, i) => !answered(it, S.items[i].r)).length;
  if (left && !confirm(`You have ${left} question${left > 1 ? 's' : ''} with no answer. Finish anyway?`)) return;
  S.finished = true; S.code = null; persist(); finishScreen();
}

async function finishScreen() {
  const rows = ITEMS.map((it, i) => ({ it, pts: pointsEarned(A, it, S.items[i].r) }));
  const earned = Math.round(rows.reduce((a, x) => a + x.pts, 0) * 100) / 100; const total = totalPoints(A);
  if (!S.code) { S.code = await makeResultsCode(FP, S.name, S.items.map(s => s.r ?? null)); persist(); }
  app.innerHTML = `<div class="panel center-card" style="max-width:620px">
    <h1>Nice work, ${esc(S.name.split(' ')[0])}!</h1>
    ${A.settings.showScore ? `<div class="score-big">${earned} / ${total}</div>
      <table class="sum-table"><tr><th>Question</th><th>Points</th></tr>${rows.map((x, i) => `<tr><td>${i + 1}. ${esc(x.it.prompt.slice(0, 70))}${x.it.prompt.length > 70 ? '…' : ''}</td><td>${x.pts} / ${x.it.points || 1}</td></tr>`).join('')}</table>`
      : '<p class="muted">Your answers are saved in the code below.</p>'}
    <h3 style="text-align:left;margin-top:16px">Your results code</h3>
    <p class="muted" style="text-align:left;font-size:14px;margin:4px 0 8px">Copy this code and turn it in the way your teacher asked.</p>
    <div class="code-box" id="code">${esc(S.code)}</div>
    <div class="row" style="justify-content:center;margin-top:14px">
      <button class="btn primary" id="copy">Copy code</button>
      <button class="btn" id="back">Look back at my answers</button>
      ${preview ? '<button class="btn" id="again">Reset preview</button>' : ''}
    </div></div>`;
  app.querySelector('#copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(S.code); } catch { const r = document.createRange(); r.selectNodeContents(app.querySelector('#code')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); }
    app.querySelector('#copy').textContent = 'Copied ✓';
  });
  app.querySelector('#back').addEventListener('click', () => { S.finished = false; persist(); main(); });
  app.querySelector('#again')?.addEventListener('click', () => { S = fresh(); S.name = 'Preview'; main(); });
}
