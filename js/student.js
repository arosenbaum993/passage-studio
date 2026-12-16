import { unpack, fingerprint, scoreItem, pointsEarned, totalPoints, makeResultsCode, paragraphs, esc } from './core.js';
import { renderItem } from './render.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.hash.slice(1));
const preview = params.get('preview') === '1';
let A, FP, KEY, S;

const answered = (it, r) => {
  if (r == null) return false;
  if (it.type === 'dropdown') return r.some(x => x >= 0);
  if (it.type === 'hottext') return r.length > 0;
  if (it.type === 'fixit') return Object.keys(r).length > 0;
  return r.some(x => x >= 0);
};

init();
async function init() {
  try { A = await unpack(params.get('a') || ''); }
  catch { app.innerHTML = `<div class="panel center-card"><h2>This link didn't open</h2><p class="muted">It may have been cut off when it was copied. Ask your teacher for the link again.</p></div>`; return; }
  document.title = `${A.title} · Passage Studio`;
  FP = fingerprint(A);
  KEY = `passage-studio-progress-${FP}`;
  try { S = preview ? null : JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S) S = { name: preview ? 'Preview' : '', cur: 0, items: A.items.map(() => ({})), finished: false };
  if (S.items.length !== A.items.length) S.items = A.items.map(() => ({}));
  if (!S.name) return start();
  S.finished ? finishScreen() : main();
}
const persist = () => { if (!preview) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

function start() {
  app.innerHTML = `<div class="panel center-card">
    <div class="kicker" style="color:var(--accent);font-weight:700;letter-spacing:.08em;font-size:12px;text-transform:uppercase">Passage practice</div>
    <h1 style="margin:6px 0">${esc(A.title)}</h1>
    <p class="muted">${A.items.length} question${A.items.length === 1 ? '' : 's'}. Your work saves on this device as you go.</p>
    <form id="f"><input type="text" id="nm" placeholder="Type your first and last name" autocomplete="name" required aria-label="Your name">
    <button class="btn primary" style="width:100%;justify-content:center;padding:12px">Start</button></form></div>`;
  app.querySelector('#nm').focus();
  app.querySelector('#f').addEventListener('submit', e => {
    e.preventDefault(); const n = app.querySelector('#nm').value.trim(); if (!n) return;
    S.name = n; persist(); main();
  });
}

function passageHTML() {
  if (!A.passage.trim()) return '';
  const ps = paragraphs(A.passage); const num = A.settings.numberParagraphs;
  return `<article class="panel passage ${num ? 'numbered' : ''}" aria-label="Passage">
    ${A.passageTitle ? `<h2>${esc(A.passageTitle)}</h2>` : ''}${A.author ? `<div class="by">${esc(A.author)}</div>` : ''}
    ${ps.map((p, i) => `<p>${num ? `<span class="pn">${i + 1}</span>` : ''}${esc(p)}</p>`).join('')}</article>`;
}

function main() {
  const hasP = !!A.passage.trim();
  app.innerHTML = `
    <header class="s-top">
      <div><div class="kicker">${preview ? 'Teacher preview' : 'Passage practice'}</div><h1>${esc(A.title)}</h1></div>
      <span class="spacer"></span><span class="muted">${esc(S.name)}</span>
      <button class="btn primary" id="finish">Finish</button>
    </header>
    <div class="s-main ${hasP ? '' : 'no-passage'}">${passageHTML()}<section class="panel qpanel" aria-live="polite"></section></div>`;
  app.querySelector('#finish').addEventListener('click', finish);
  drawQ();
}

function drawQ() {
  const q = app.querySelector('.qpanel'); const i = S.cur; const it = A.items[i]; const st = S.items[i];
  const nav = A.items.map((x, j) => {
    const s = S.items[j]; let cls = j === i ? 'current' : answered(x, s.r) ? 'answered' : '';
    if (s.checked || s.revealed) cls += scoreItem(x, s.r).full ? ' ok' : ' bad';
    return `<button class="${cls}" data-go="${j}" aria-label="Question ${j + 1}">${j + 1}</button>`;
  }).join('');
  q.innerHTML = `<nav class="qnav" aria-label="Questions">${nav}</nav>
    <div class="q-head"><span class="qn">Question ${i + 1} of ${A.items.length}</span><span class="muted" style="font-size:13px">${it.points || 1} point${(it.points || 1) > 1 ? 's' : ''}</span></div>
    <p class="q-prompt">${esc(it.prompt)}</p>
    <div class="ibox"></div><div class="fb"></div>
    <div class="q-actions">
      <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>← Back</button>
      ${A.settings.allowCheck && !st.revealed ? '<button class="btn" id="check">Check</button>' : ''}
      ${A.settings.showAnswers && st.checked && !st.revealed && !scoreItem(it, st.r).full ? '<button class="btn" id="show">Show answer</button>' : ''}
      <span class="spacer"></span>
      ${i < A.items.length - 1 ? '<button class="btn primary" id="next">Next →</button>' : '<button class="btn primary" id="fin2">Finish</button>'}
    </div>`;
  const ibox = q.querySelector('.ibox');
  const draw = () => renderItem(ibox, it, st, r => { st.r = r; st.checked = false; persist(); drawQ(); });
  draw();
  if (st.checked || st.revealed) {
    const s = scoreItem(it, st.r);
    q.querySelector('.fb').innerHTML = st.revealed ? '<div class="result-msg part">Answer shown. This item is locked.</div>'
      : s.full ? '<div class="result-msg ok">Correct!</div>'
      : s.frac > 0 ? '<div class="result-msg part">Partly correct. Look at the red parts and try again.</div>'
      : '<div class="result-msg bad">Not yet. Go back to the passage and try again.</div>';
  }
  q.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));
  q.querySelector('#prev')?.addEventListener('click', () => go(i - 1));
  q.querySelector('#next')?.addEventListener('click', () => go(i + 1));
  q.querySelector('#fin2')?.addEventListener('click', finish);
  q.querySelector('#check')?.addEventListener('click', () => {
    if (!answered(it, st.r)) { q.querySelector('.fb').innerHTML = '<div class="result-msg part">Answer the question first.</div>'; return; }
    st.checked = true; st.checks = (st.checks || 0) + 1; persist(); drawQ();
  });
  q.querySelector('#show')?.addEventListener('click', () => { st.revealed = true; st.picked = null; persist(); drawQ(); });
}
function go(j) { S.cur = j; S.items.forEach(s => (s.picked = null)); persist(); drawQ(); }

function finish() {
  const left = A.items.filter((it, i) => !answered(it, S.items[i].r)).length;
  if (left && !confirm(`You have ${left} question${left > 1 ? 's' : ''} with no answer. Finish anyway?`)) return;
  S.finished = true; S.code = null; persist(); finishScreen();
}

async function finishScreen() {
  const rows = A.items.map((it, i) => ({ it, pts: pointsEarned(A, it, S.items[i].r), s: scoreItem(it, S.items[i].r) }));
  const earned = rows.reduce((a, x) => a + x.pts, 0); const total = totalPoints(A);
  if (!S.code) {
    S.code = await makeResultsCode(FP, S.name, S.items.map(s => s.r ?? null));
    S.doneAt = Date.now(); persist();
  }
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
  app.querySelector('#again')?.addEventListener('click', () => { S = { name: 'Preview', cur: 0, items: A.items.map(() => ({})), finished: false }; main(); });
}
