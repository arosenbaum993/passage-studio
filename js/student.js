import { unpack, fingerprint, scoreItem, pointsEarned, totalPoints, makeResultsCode, paragraphs, esc, allItems } from './core.js';
import { applyMistakes, tokenize, align, diffEdits, scoreProof } from './proof.js';
import { renderItem } from './render.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.hash.slice(1));
const preview = params.get('preview') === '1';
let A, FP, KEY, S, ITEMS, PI = -1, PLANTED = '', PT = [];
let pending = null;

const answered = (it, r) => {
  if (r == null) return false;
  if (it.type === 'dropdown') return r.some(x => x >= 0);
  if (it.type === 'hottext' || it.type === 'proof') return r.length > 0;
  if (it.type === 'fixit') return Object.keys(r).length > 0;
  return r.some(x => x >= 0);
};

init();
async function init() {
  try { A = await unpack(params.get('a') || ''); }
  catch { app.innerHTML = `<div class="panel center-card"><h2>This link didn't open</h2><p class="muted">It may have been cut off when it was copied. Ask your teacher for the link again.</p></div>`; return; }
  document.title = `${A.title} · Passage Studio`;
  ITEMS = allItems(A);
  PI = ITEMS.findIndex(it => it.type === 'proof');
  if (PI >= 0) { PLANTED = applyMistakes(A.passage, ITEMS[PI].mistakes); PT = tokenize(PLANTED).map(t => t.t); }
  FP = fingerprint(A);
  KEY = `passage-studio-progress-${FP}`;
  try { S = preview ? null : JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S || S.items.length !== ITEMS.length) S = { name: preview ? 'Preview' : '', cur: 0, items: ITEMS.map(() => ({})), finished: false };
  if (!S.name) return start();
  S.finished ? finishScreen() : main();
}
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

function main() {
  const hasP = !!A.passage.trim();
  app.innerHTML = `
    <header class="s-top">
      <div><div class="kicker">${preview ? 'Teacher preview' : 'Passage practice'}</div><h1>${esc(A.title)}</h1></div>
      <span class="spacer"></span><span class="muted">${esc(S.name)}</span>
      <button class="btn primary" id="finish">Finish</button>
    </header>
    <div class="s-main ${hasP ? '' : 'no-passage'}">
      ${hasP ? `<article class="panel passage ${A.settings.numberParagraphs ? 'numbered' : ''}" aria-label="Passage">
        ${A.passageTitle ? `<h2>${esc(A.passageTitle)}</h2>` : ''}${A.author ? `<div class="by">${esc(A.author)}</div>` : ''}
        <div id="pbody"></div></article>` : ''}
      <section class="panel qpanel" aria-live="polite"></section></div>`;
  app.querySelector('#finish').addEventListener('click', finish);
  if (hasP) wirePassage();
  drawQ();
}

// ---------------- passage ----------------
function wirePassage() {
  const body = app.querySelector('#pbody');
  body.addEventListener('input', () => { clearTimeout(pending); pending = setTimeout(() => commit(true), 900); });
  // Deferred so a click on Check or Next right after typing isn't swallowed by the redraw.
  body.addEventListener('focusout', () => { clearTimeout(pending); pending = setTimeout(() => commit(false), 250); });
  body.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  body.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' ')); });
  body.addEventListener('drop', e => e.preventDefault());
}
const flush = () => { if (pending) { clearTimeout(pending); pending = null; commit(false); } };

function readBody(body) { return [...body.querySelectorAll('p')].map(p => p.textContent).join('\n\n'); }

function commit(keepCaret) {
  pending = null;
  if (PI < 0) return;
  const body = app.querySelector('#pbody'); if (!body || body.contentEditable !== 'true') return;
  const st = S.items[PI]; const text = readBody(body);
  if (text === (st.text ?? PLANTED)) return;
  const caret = keepCaret ? getCaret(body) : null;
  st.text = text; st.r = diffEdits(PT, tokenize(text).map(t => t.t)); st.checked = false;
  persist(); drawPassage(caret); drawQ(true);
}

function drawPassage(caret) {
  const body = app.querySelector('#pbody'); if (!body) return;
  const num = A.settings.numberParagraphs;
  if (PI < 0) {
    body.contentEditable = 'false';
    body.innerHTML = paragraphs(A.passage).map((p, i) => `<p ${num ? `data-n="${i + 1}"` : ''}>${esc(p)}</p>`).join('');
    return;
  }
  const st = S.items[PI]; const it = ITEMS[PI];
  const text = st.text ?? PLANTED;
  const editable = S.cur === PI && !st.revealed;
  const paras = paragraphs(text);
  const stoks = tokenize(paras.join('\n\n')).map(t => t.t);
  // red = changed from what the student was given
  const same = new Set(align(PT, stoks).map(p => p[1]));
  let marks = {}, keysAfter = {}, keysBefore = {};
  if (st.checked || st.revealed) {
    const res = scoreProof(it.text, it.mistakes, stoks); marks = res.sMarks;
    if (st.revealed) res.results.filter(r => !r.ok).forEach(r => {
      const correct = it.text.slice(r.m.s, r.m.e);
      if (r.sTo > r.sFrom) keysAfter[r.sTo - 1] = correct; else keysBefore[r.sFrom] = correct;
    });
  }
  let gi = 0;
  body.innerHTML = paras.map((p, pi) => `<p ${num ? `data-n="${pi + 1}"` : ''}>${p.split(/(\s+)/).map(part => {
    if (!part) return '';
    if (/^\s+$/.test(part)) return part;
    const i = gi++; const cls = ['w'];
    if (!same.has(i)) cls.push('edited');
    // On Check, only mark words the student changed; untouched mistakes stay hidden until Show answer.
    if (marks[i] && (st.revealed || !same.has(i))) cls.push(marks[i]);
    const before = keysBefore[i] ? `<span class="key" contenteditable="false">${esc(keysBefore[i])}</span> ` : '';
    const after = keysAfter[i] ? ` <span class="key" contenteditable="false">${esc(keysAfter[i])}</span>` : '';
    return `${before}<span class="${cls.join(' ')}">${esc(part)}</span>${after}`;
  }).join('')}</p>`).join('');
  body.contentEditable = editable ? 'true' : 'false';
  body.spellcheck = false;
  body.classList.toggle('editing', editable);
  body.setAttribute('aria-label', editable ? 'Passage. Type to fix mistakes.' : 'Passage');
  if (caret) setCaret(body, caret);
}

function getCaret(body) {
  const sel = getSelection(); if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0); if (!body.contains(r.endContainer)) return null;
  const ps = [...body.querySelectorAll('p')]; const p = ps.find(x => x.contains(r.endContainer)); if (!p) return null;
  const pre = document.createRange(); pre.selectNodeContents(p); pre.setEnd(r.endContainer, r.endOffset);
  return { pi: ps.indexOf(p), off: pre.toString().length };
}
function setCaret(body, { pi, off }) {
  const p = body.querySelectorAll('p')[pi]; if (!p) return;
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n, left = off;
  while ((n = w.nextNode())) {
    if (left <= n.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; }
    left -= n.length;
  }
}

// ---------------- questions ----------------
function drawQ(skipPassage) {
  const q = app.querySelector('.qpanel'); const i = S.cur; const it = ITEMS[i]; const st = S.items[i];
  const nav = ITEMS.map((x, j) => {
    const s = S.items[j]; let cls = j === i ? 'current' : answered(x, s.r) ? 'answered' : '';
    if (s.checked || s.revealed) cls += scoreItem(x, s.r).full ? ' ok' : ' bad';
    return `<button class="${cls}" data-go="${j}" aria-label="Question ${j + 1}">${j + 1}</button>`;
  }).join('');
  const s0 = scoreItem(it, st.r);
  q.innerHTML = `<nav class="qnav" aria-label="Questions">${nav}</nav>
    <div class="q-head"><span class="qn">Question ${i + 1} of ${ITEMS.length}</span><span class="muted" style="font-size:13px">${it.points || 1} point${(it.points || 1) > 1 ? 's' : ''}</span></div>
    <p class="q-prompt">${esc(it.prompt)}</p>
    <div class="ibox"></div><div class="fb"></div>
    <div class="q-actions">
      <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>← Back</button>
      ${!st.revealed && answered(it, st.r) ? '<button class="btn ghost" id="reset" title="Start this question over">↺ Reset</button>' : ''}
      ${A.settings.allowCheck && !st.revealed ? '<button class="btn" id="check">Check</button>' : ''}
      ${A.settings.showAnswers && st.checked && !st.revealed && !s0.full ? '<button class="btn" id="show">Show answer</button>' : ''}
      <span class="spacer"></span>
      ${i < ITEMS.length - 1 ? '<button class="btn primary" id="next">Next →</button>' : '<button class="btn primary" id="fin2">Finish</button>'}
    </div>`;
  const ibox = q.querySelector('.ibox');
  renderItem(ibox, it, st, r => { st.r = r; st.checked = false; persist(); drawQ(); });
  if (st.checked || st.revealed) {
    q.querySelector('.fb').innerHTML = st.revealed ? `<div class="result-msg part">Answer shown${it.type === 'proof' ? ' in green in the passage' : ''}. This item is locked.</div>`
      : s0.full ? '<div class="result-msg ok">Correct!</div>'
      : s0.proof && s0.proof.fixed === s0.proof.total ? `<div class="result-msg part">You fixed every mistake, but ${s0.proof.introduced === 1 ? 'one of your changes' : s0.proof.introduced + ' of your changes'} made a correct part wrong. Look for the red highlight.</div>`
      : s0.frac > 0 || (s0.proof && s0.proof.fixed) ? `<div class="result-msg part">${it.type === 'proof' ? `Green words are fixed. ${s0.proof.total - s0.proof.fixed} still to find${s0.proof.introduced ? ', and red words are changes that need another look' : ''}.` : 'Partly correct. Look at the red parts and try again.'}</div>`
      : '<div class="result-msg bad">Not yet. Go back to the passage and try again.</div>';
  }
  q.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));
  q.querySelector('#prev')?.addEventListener('click', () => go(i - 1));
  q.querySelector('#next')?.addEventListener('click', () => go(i + 1));
  q.querySelector('#fin2')?.addEventListener('click', finish);
  q.querySelector('#check')?.addEventListener('click', () => {
    flush();
    if (!answered(it, st.r)) { q.querySelector('.fb').innerHTML = `<div class="result-msg part">${it.type === 'proof' ? 'Fix at least one mistake in the passage first.' : 'Answer the question first.'}</div>`; return; }
    st.checked = true; persist(); drawQ();
  });
  q.querySelector('#reset')?.addEventListener('click', () => {
    if (!confirm('Start this question over?')) return;
    st.r = null; st.checked = false; st.picked = null; if (it.type === 'proof') delete st.text; persist(); drawQ();
  });
  q.querySelector('#show')?.addEventListener('click', () => { st.revealed = true; st.picked = null; persist(); drawQ(); });
  if (!skipPassage) drawPassage();
}
function go(j) { flush(); S.cur = j; S.items.forEach(s => (s.picked = null)); persist(); drawQ(); }

function finish() {
  flush();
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
  app.querySelector('#again')?.addEventListener('click', () => { S = { name: 'Preview', cur: 0, items: ITEMS.map(() => ({})), finished: false }; main(); });
}
