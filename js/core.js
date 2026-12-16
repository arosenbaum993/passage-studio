// Passage Studio core: data model, encoding, parsing, scoring.
import { newProof, applyMistakes, tokenize, scoreProof, applyEdits, passageQuestions, hotSpans, paraRanges } from './proof.js';

// No backend. Activities live in the teacher's browser (localStorage) and
// travel to students inside the link. Student results travel back as a code.

export const TYPES = {
  dropdown: { label: 'Drop-down', icon: '▾' },
  hottext:  { label: 'Hot text', icon: '✎' },
  order:    { label: 'Drag: put in order', icon: '⇅' },
  sort:     { label: 'Drag: sort into groups', icon: '▦' },
  match:    { label: 'Drag: match pairs', icon: '⇄' },
  fixit:    { label: 'Find and fix (short excerpt)', icon: '✓' },
  proof:    { label: 'Proofread the passage', icon: '✓' },
  pfix:     { label: 'Paragraph: find and fix', icon: '✓' },
  pdropdown:{ label: 'Paragraph: drop-downs', icon: '▾' },
  phot:     { label: 'Paragraph: underlined parts', icon: '✎' },
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export function newActivity() {
  return {
    id: uid(),
    title: 'Untitled passage set',
    passageTitle: '',
    author: '',
    passage: '',
    settings: { numberParagraphs: true, allowCheck: true, showAnswers: false, showScore: true, partialCredit: true },
    items: [],
    proof: newProof(),
    versions: {},
    updated: Date.now(),
  };
}

export function newItem(type) {
  const base = { id: uid(), type, prompt: '', standard: '', dok: '', points: 1 };
  switch (type) {
    case 'dropdown':
      return { ...base, prompt: 'Choose the word or phrase that best completes each sentence.', text: 'The tide {{rises|sinks|stays}} twice a day.' };
    case 'hottext':
      return { ...base, prompt: 'Select the sentence that best supports the answer.', text: '[[*First sentence that is correct.]] [[Second sentence.]] [[Third sentence.]]', max: 0 };
    case 'order':
      return { ...base, prompt: 'Put the events in the order they happen in the passage.', list: ['First event', 'Second event', 'Third event'] };
    case 'sort':
      return { ...base, prompt: 'Sort each detail into the correct group.', groups: [{ name: 'Group A', cards: ['Card 1', 'Card 2'] }, { name: 'Group B', cards: ['Card 3'] }], extras: [] };
    case 'match':
      return { ...base, prompt: 'Match each word to its meaning.', pairs: [{ left: 'Word', right: 'Meaning' }, { left: 'Word 2', right: 'Meaning 2' }], extras: [] };
    case 'fixit':
      return { ...base, prompt: 'Find and fix the mistakes. Click a word to change it.', text: 'The marsh behind {{hour=>our}} school floods twice a day.', showCount: true };
  }
}

// ---------- parsing ----------

// Drop-down: {{correct|wrong|wrong}}. First option is correct.
export function parseDropdown(text) {
  const parts = []; const blanks = [];
  const re = /\{\{([^}]*)\}\}/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ t: 'text', v: text.slice(last, m.index) });
    const opts = m[1].split('|').map(s => s.trim()).filter(Boolean);
    parts.push({ t: 'blank', i: blanks.length });
    blanks.push(opts);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ t: 'text', v: text.slice(last) });
  return { parts, blanks };
}

// Hot text: [[selectable]] and [[*correct]].
export function parseHottext(text) {
  const parts = []; const spans = [];
  const re = /\[\[(\*?)([\s\S]*?)\]\]/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ t: 'text', v: text.slice(last, m.index) });
    parts.push({ t: 'span', i: spans.length });
    spans.push({ v: m[2], correct: m[1] === '*' });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ t: 'text', v: text.slice(last) });
  return { parts, spans };
}

// Find and fix: {{wrong=>right}} planted mistakes; every other word is clickable too.
export function parseFixit(text) {
  const tokens = []; // {shown, correct, planted, sep}
  const re = /\{\{([\s\S]*?)=>([\s\S]*?)\}\}/g; let last = 0, m;
  const pushPlain = (s) => {
    const bits = s.split(/(\s+)/);
    for (const b of bits) {
      if (!b) continue;
      if (/^\s+$/.test(b)) tokens.push({ sep: b });
      else tokens.push({ shown: b, correct: b, planted: false });
    }
  };
  while ((m = re.exec(text))) {
    if (m.index > last) pushPlain(text.slice(last, m.index));
    tokens.push({ shown: m[1], correct: m[2], planted: true });
    last = re.lastIndex;
  }
  if (last < text.length) pushPlain(text.slice(last));
  return tokens;
}

// Split plain text into [[sentence]] spans for hot text.
export function wrapSentences(text) {
  return text.split(/\n+/).map(p =>
    (p.match(/[^.!?]+[.!?]+["”’')]*\s*|[^.!?]+$/g) || [])
      .map(s => s.trim()).filter(Boolean).map(s => `[[${s}]]`).join(' ')
  ).join('\n\n');
}

export const paragraphs = (passage) => passage.split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean);

// ---------- cards for drag items ----------
// Each drag item becomes: cards (with correct zone index, -1 = leave in bank) + zones.
export function dragModel(item) {
  if (item.type === 'order') {
    const list = item.list.filter(Boolean);
    return { zones: list.map((_, i) => ({ label: String(i + 1), cap: 1 })), cards: list.map((v, i) => ({ v, z: i })) };
  }
  if (item.type === 'sort') {
    const groups = item.groups.filter(g => g.name || g.cards.length);
    const cards = [];
    groups.forEach((g, gi) => g.cards.filter(Boolean).forEach(v => cards.push({ v, z: gi })));
    (item.extras || []).filter(Boolean).forEach(v => cards.push({ v, z: -1 }));
    return { zones: groups.map(g => ({ label: g.name, cap: 0 })), cards };
  }
  if (item.type === 'match') {
    const pairs = item.pairs.filter(p => p.left || p.right);
    const cards = pairs.map((p, i) => ({ v: p.right, z: i }));
    (item.extras || []).filter(Boolean).forEach(v => cards.push({ v, z: -1 }));
    return { zones: pairs.map(p => ({ label: p.left, cap: 1 })), cards };
  }
}

// ---------- empty responses ----------
export function emptyResponse(item) {
  switch (item.type) {
    case 'dropdown': return parseDropdown(item.text).blanks.map(() => -1);
    case 'hottext': return [];
    case 'order': case 'sort': case 'match': return dragModel(item).cards.map(() => -1);
    case 'fixit': return {};
    case 'proof': case 'pfix': case 'phot': return [];
    case 'pdropdown': return item.mistakes.map(() => -1);
  }
}

// ---------- scoring ----------
// Returns { frac 0..1, parts:[{ok}] , full:boolean }
const norm = s => (s || '').replace(/\s+/g, ' ').trim();

export function scoreItem(item, r) {
  if (r == null) r = emptyResponse(item);
  switch (item.type) {
    case 'dropdown': {
      const { blanks } = parseDropdown(item.text);
      const parts = blanks.map((_, i) => ({ ok: r[i] === 0 }));
      return finish(parts.filter(p => p.ok).length, blanks.length, parts);
    }
    case 'hottext': {
      const { spans } = parseHottext(item.text);
      const need = spans.filter(s => s.correct).length;
      let hit = 0, miss = 0;
      (r || []).forEach(i => (spans[i] && spans[i].correct ? hit++ : miss++));
      return finish(Math.max(0, hit - miss), need, spans.map((s, i) => ({ ok: s.correct === (r || []).includes(i) })));
    }
    case 'order': case 'match': {
      const { cards, zones } = dragModel(item);
      const parts = cards.map((c, i) => ({ ok: r[i] === c.z }));
      const real = cards.filter(c => c.z >= 0).length;
      const good = cards.filter((c, i) => c.z >= 0 && r[i] === c.z).length;
      return finish(good, Math.min(real, zones.length), parts);
    }
    case 'sort': {
      const { cards } = dragModel(item);
      const parts = cards.map((c, i) => ({ ok: r[i] === c.z }));
      const real = cards.filter(c => c.z >= 0).length;
      const good = cards.filter((c, i) => c.z >= 0 && r[i] === c.z).length;
      const wrongExtras = cards.filter((c, i) => c.z < 0 && r[i] >= 0).length;
      return finish(Math.max(0, good - wrongExtras), real, parts);
    }
    case 'fixit': {
      const toks = parseFixit(item.text);
      let fixed = 0, broke = 0, planted = 0; const parts = [];
      toks.forEach((t, i) => {
        if (t.sep) return;
        const edited = Object.prototype.hasOwnProperty.call(r || {}, i);
        const now = edited ? r[i] : t.shown;
        if (t.planted) { planted++; const ok = norm(now) === norm(t.correct); if (ok) fixed++; parts.push({ i, ok }); }
        else if (edited && norm(now) !== norm(t.correct)) { broke++; parts.push({ i, ok: false }); }
      });
      return finish(Math.max(0, fixed - broke), planted, parts);
    }
    case 'pfix': {
      const pt = tokenize(applyMistakes(item.text, item.mistakes)).map(t => t.t);
      const res = scoreProof(item.text, item.mistakes, applyEdits(pt, r));
      return { frac: res.frac, full: res.frac === 1, parts: [], proof: res };
    }
    case 'pdropdown': {
      const parts = item.mistakes.map((_, i) => ({ ok: r[i] === 0 }));
      return finish(parts.filter(x => x.ok).length, parts.length, parts);
    }
    case 'phot': {
      const spans = hotSpans(item); const need = spans.filter(x => x.bad).length; let hit = 0, miss = 0;
      (r || []).forEach(i => (spans[i] && spans[i].bad ? hit++ : miss++));
      return finish(Math.max(0, hit - miss), need, spans.map((x, i) => ({ ok: x.bad === (r || []).includes(i) })));
    }
    case 'proof': {
      const pt = tokenize(applyMistakes(item.text, item.mistakes)).map(t => t.t);
      const res = scoreProof(item.text, item.mistakes, applyEdits(pt, r));
      return { frac: res.frac, full: res.frac === 1, parts: [], proof: res };
    }
  }
  return finish(0, 1, []);
}

// The passage proofreading task, when it's on, is question 1.
export function proofItem(a) {
  const p = a.proof;
  if (!p || !p.on || !p.mistakes || !p.mistakes.length || !a.passage.trim()) return null;
  return { id: 'proof', type: 'proof', prompt: p.prompt || 'Find and fix the mistakes in the passage.', text: a.passage, mistakes: p.mistakes, points: p.mistakes.length, standard: p.standard || '', dok: p.dok || '', showCount: p.showCount !== false };
}
export function allItems(a) { migrate(a); return [...passageQuestions(a), ...a.items]; }

// Older sets planted mistakes without paragraph modes: treat those paragraphs as find-and-fix.
export function migrate(a) {
  const p = a.proof; if (!p || p.modes) return a;
  p.modes = {}; p.decoys = p.decoys || []; p.prompts = p.prompts || {};
  if (p.on) paraRanges(a.passage).forEach((r, pi) => { if (p.mistakes.some(m => m.s >= r.s && m.e <= r.e)) p.modes[pi] = 'fix'; });
  return a;
}

function finish(n, d, parts) {
  const frac = d > 0 ? Math.min(1, n / d) : 0;
  return { frac, full: frac === 1, parts };
}

export function pointsEarned(activity, item, r) {
  const s = scoreItem(item, r);
  const pts = Number(item.points) || 1;
  return activity.settings.partialCredit ? Math.round(s.frac * pts * 100) / 100 : (s.full ? pts : 0);
}

export function totalPoints(activity) {
  return allItems(activity).reduce((a, it) => a + (Number(it.points) || 1), 0);
}

// ---------- encoding ----------
const b64url = (bytes) => {
  let s = ''; bytes.forEach(b => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (str) => {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function pipe(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function pack(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return b64url(await pipe(bytes, new CompressionStream('deflate-raw')));
}
export async function unpack(str) {
  const bytes = await pipe(unb64url(str.trim()), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// What students receive (no teacher-only fields).
export function publicActivity(a) {
  return { v: 1, title: a.title, passageTitle: a.passageTitle, author: a.author, passage: a.passage, settings: a.settings, proof: a.proof, items: a.items };
}

// Short fingerprint so results codes can be matched to the version a student took.
export function fingerprint(obj) {
  const s = JSON.stringify(obj); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(-6);
}

export async function studentLink(activity, base) {
  const pub = publicActivity(activity);
  return `${base}activity.html#a=${await pack(pub)}`;
}

// Results code: "PS1-" + packed {f, n, r, t}
export async function makeResultsCode(fp, name, responses) {
  return 'PS1-' + await pack({ f: fp, n: name, r: responses, t: Date.now() });
}
export async function readResultsCode(code) {
  const c = code.trim().replace(/^PS1-/, '');
  return unpack(c);
}

// ---------- storage (teacher) ----------
const KEY = 'passage-studio-activities';
export function loadAll() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function saveAll(list) { localStorage.setItem(KEY, JSON.stringify(list)); }
export function getActivity(id) { return loadAll().find(a => a.id === id); }
export function putActivity(a) {
  a.updated = Date.now();
  const list = loadAll(); const i = list.findIndex(x => x.id === a.id);
  if (i >= 0) list[i] = a; else list.unshift(a);
  saveAll(list);
}
export function deleteActivity(id) { saveAll(loadAll().filter(a => a.id !== id)); }

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function shuffle(arr, seed) {
  const a = arr.slice(); let s = seed || Math.floor(Math.random() * 1e9);
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
