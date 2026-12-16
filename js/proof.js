// Passage-level proofreading, PassageProof style.
// The teacher's passage is the CORRECT text. Mistakes are stored as
// { s, e, wrong, cat, alts } where passage.slice(s, e) is the correct text
// and `wrong` is what students see. Students edit the planted passage like a
// document; their version is aligned to the correct text word by word.

export const CATS = {
  spelling: { label: 'Spelling', icon: 'Aa' },
  usage:    { label: 'Usage', icon: '⇄' },
  grammar:  { label: 'Grammar', icon: 'G' },
  syntax:   { label: 'Syntax', icon: '‹›' },
  punct:    { label: 'Punctuation & capitals', icon: '❞' },
};

export function newProof() {
  return { on: false, mistakes: [], count: 6, cats: { spelling: true, usage: true, grammar: true, syntax: true, punct: true } };
}

// ---------- tokens ----------
export function tokenize(text) {
  const out = []; const re = /\S+/g; let m;
  while ((m = re.exec(text))) out.push({ t: m[0], s: m.index, e: m.index + m[0].length });
  return out;
}
const split = (w) => { const m = w.match(/^([^A-Za-z0-9']*)([A-Za-z0-9'’-]*[A-Za-z0-9])?([\s\S]*)$/); return m ? { pre: m[1], core: m[2] || '', post: m[3] } : { pre: '', core: w, post: '' }; };
const isCap = (w) => /^[A-Z][a-z]/.test(w);
const matchCase = (src, w) => (isCap(src) ? w[0].toUpperCase() + w.slice(1) : src === src.toUpperCase() && src.length > 1 ? w.toUpperCase() : w);
export const norm = (s) => (s || '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export function applyMistakes(text, ms) {
  let out = text;
  [...ms].sort((a, b) => b.s - a.s).forEach(m => { out = out.slice(0, m.s) + m.wrong + out.slice(m.e); });
  return out;
}

// Segments of the correct text for teacher rendering: [{s, e, text, mi?}]
export function segments(text, ms) {
  const sorted = ms.map((m, i) => ({ ...m, i })).sort((a, b) => a.s - b.s);
  const segs = []; let pos = 0;
  sorted.forEach(m => {
    if (m.s > pos) segs.push({ s: pos, e: m.s, text: text.slice(pos, m.s) });
    segs.push({ s: m.s, e: m.e, text: m.wrong, mi: m.i });
    pos = m.e;
  });
  if (pos < text.length) segs.push({ s: pos, e: text.length, text: text.slice(pos) });
  return segs;
}

// Snap a character range to whole words.
export function snap(text, s, e) {
  while (s > 0 && /\S/.test(text[s - 1])) s--;
  while (e < text.length && /\S/.test(text[e])) e++;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return [s, e];
}

// ---------- generators ----------
const SPELL = {
  weather: 'wether', whether: 'wether', separate: 'seperate', definitely: 'definately', believe: 'beleive', receive: 'recieve',
  necessary: 'neccessary', beginning: 'begining', different: 'diffrent', because: 'becuase', friend: 'freind', friends: 'freinds',
  through: 'thru', which: 'wich', until: 'untill', tomorrow: 'tommorow', finally: 'finaly', really: 'realy', usually: 'usualy',
  carefully: 'carefuly', beautiful: 'beutiful', surprise: 'suprise', surprised: 'suprised', interesting: 'intresting', business: 'buisness',
  government: 'goverment', environment: 'enviroment', library: 'libary', probably: 'probly', February: 'Febuary', island: 'iland',
  neighborhood: 'nieghborhood', neighbor: 'nieghbor', curious: 'curous', photographs: 'fotographs', explained: 'explaned', discovered: 'discoverd',
  traveled: 'traveld', unusual: 'unusuall', treasures: 'tresures', abandoned: 'abandonned', mysterious: 'misterious', mystery: 'mistery',
  people: 'poeple', their: 'thier', said: 'sed', again: 'agian', thought: 'thougt', enough: 'enuf', piece: 'peice', field: 'feild',
  science: 'sceince', scientist: 'sceintist', scientists: 'sceintists', animals: 'animles', across: 'accross', address: 'adress', already: 'allready',
  around: 'arround', disappear: 'dissapear', disappears: 'dissapears', embarrass: 'embarass', excited: 'exited', favorite: 'favrite',
  immediately: 'immediatly', knowledge: 'knowlege', minute: 'minit', occurred: 'occured', opened: 'opend', rhythm: 'rythm', schedule: 'shedule',
  similar: 'simular', sincerely: 'sincerly', strength: 'strenth', truly: 'truely', village: 'villige', weird: 'wierd', written: 'writen',
};
function misspell(w) {
  const lw = w.toLowerCase();
  if (SPELL[lw]) return matchCase(w, SPELL[lw]);
  if (w.length < 6) return null;
  let m;
  if ((m = w.match(/([b-df-hj-np-tv-z])\1/i))) return w.replace(m[0], m[1]);           // drop a double consonant
  if (/ie/.test(w)) return w.replace('ie', 'ei');
  if (/ei/.test(w)) return w.replace('ei', 'ie');
  if (/tion$/.test(w)) return w.replace(/tion$/, 'shun');
  if (/ful$/.test(w)) return w + 'l';
  if (/lly$/.test(w)) return w.replace(/lly$/, 'ly');
  if (/ent$/.test(w)) return w.replace(/ent$/, 'ant');
  if (/ible$/.test(w)) return w.replace(/ible$/, 'able');
  if (/ence$/.test(w)) return w.replace(/ence$/, 'ance');
  if (/ious$/.test(w)) return w.replace(/ious$/, 'ous');
  if (/ght$/.test(w)) return w.replace(/ght$/, 'gt');
  return null;
}

const CONFUSE = [
  ['their', 'there', "they're"], ['to', 'too', 'two'], ['your', "you're"], ['its', "it's"], ['then', 'than'],
  ['affect', 'effect'], ['accept', 'except'], ['lose', 'loose'], ['whether', 'weather'], ['know', 'no'], ['hear', 'here'],
  ['where', 'were'], ['piece', 'peace'], ['by', 'buy'], ['knew', 'new'], ['threw', 'through'], ['passed', 'past'],
  ['whose', "who's"], ['break', 'brake'], ['write', 'right'], ['our', 'are'], ['allowed', 'aloud'], ['weak', 'week'],
  ['which', 'witch'], ['wait', 'weight'], ['sea', 'see'], ['meet', 'meat'], ['principal', 'principle'], ['quiet', 'quite'],
];
const GRAM = {
  was: 'were', were: 'was', is: 'are', are: 'is', has: 'have', have: 'has', does: 'do', do: 'does', "doesn't": "don't", "don't": "doesn't",
  "wasn't": "weren't", "weren't": "wasn't", fewer: 'less', went: 'gone', saw: 'seen', did: 'done', came: 'come', ran: 'run', began: 'begun',
  himself: 'hisself', themselves: 'theirselves', better: 'more better', faster: 'more faster', taller: 'more taller', bigger: 'more bigger',
  stood: 'standed', brought: 'brung', took: 'taked', knew: 'knowed', thought: 'thinked', caught: 'catched',
};

function sentenceStarts(text, toks) {
  const starts = new Set();
  toks.forEach((tk, i) => {
    if (i === 0) { starts.add(i); return; }
    const prev = toks[i - 1];
    if (/[.!?]["”’')]*$/.test(prev.t) || /\n/.test(text.slice(prev.e, tk.s))) starts.add(i);
  });
  return starts;
}

export function candidates(text, cats) {
  const toks = tokenize(text); const starts = sentenceStarts(text, toks); const out = [];
  const proper = new Set(toks.filter((tk, i) => !starts.has(i) && isCap(split(tk.t).core)).map(tk => split(tk.t).core));
  const add = (i, j, wrong, cat, alts) => {
    const s = toks[i].s, e = toks[j].e; const cor = text.slice(s, e);
    if (wrong && wrong !== cor && !/\n/.test(cor)) out.push({ s, e, wrong, cat, alts: alts || [] });
  };
  toks.forEach((tk, i) => {
    const { pre, core, post } = split(tk.t); if (!core) return;
    const lc = core.toLowerCase().replace(/’/g, "'");
    if (cats.spelling && /^[A-Za-z]+$/.test(core) && core.length >= 5 && !(isCap(core) && !starts.has(i))) {
      const w = misspell(core); if (w && w !== core) add(i, i, pre + w + post, 'spelling');
    }
    if (cats.usage) {
      const g = CONFUSE.find(g => g.includes(lc));
      if (g) { const alt = g.filter(x => x !== lc); add(i, i, pre + matchCase(core, alt[Math.floor(Math.random() * alt.length)]) + post, 'usage'); }
    }
    if (cats.grammar) {
      if (GRAM[lc]) add(i, i, pre + matchCase(core, GRAM[lc]) + post, 'grammar');
      else if (/^[a-z]{4,}ly$/.test(core) && !/(only|family|early|daily|holy|ugly|silly|lonely|friendly|lovely|likely|rely|reply|apply|supply|July|fly|belly|jelly|hilly|curly|elderly)$/.test(core)) add(i, i, pre + core.replace(/ily$/, 'y').replace(/ly$/, '') + post, 'grammar');
      else if ((lc === 'a' || lc === 'an') && toks[i + 1]) {
        const nx = split(toks[i + 1].t).core.toLowerCase(); const vowel = /^[aeiou]/.test(nx);
        if (lc === 'a' && !vowel) add(i, i, pre + matchCase(core, 'an') + post, 'grammar');
        if (lc === 'an' && vowel) add(i, i, pre + matchCase(core, 'a') + post, 'grammar');
      } else if (lc === 'i' && i > 0 && /^and$/i.test(toks[i - 1].t)) add(i, i, pre + 'me' + post, 'grammar');
    }
    if (cats.punct) {
      if (/,$/.test(tk.t) && core) add(i, i, tk.t.replace(/,$/, ''), 'punct');
      if (!starts.has(i) && isCap(core) && core !== 'I') add(i, i, pre + core.toLowerCase() + post, 'punct');
      if (/'s$|’s$/.test(core)) add(i, i, pre + core.replace(/['’]s$/, 's') + post, 'punct');
      if (/\?["”’]*$/.test(tk.t)) add(i, i, tk.t.replace(/\?/, '.'), 'punct');
    }
    // syntax: sentence boundary "word. Next" -> run-on or comma splice
    if (cats.syntax && toks[i + 1] && starts.has(i + 1) && /[A-Za-z]\.$/.test(tk.t) && !/\n/.test(text.slice(tk.e, toks[i + 1].s))) {
      const nx = toks[i + 1]; const nxCore = split(nx.t).core;
      const keepCap = nxCore === 'I' || proper.has(nxCore);
      const lower = keepCap ? nx.t : nx.t.replace(/^([^A-Za-z]*)([A-Z])/, (m, a, b) => a + b.toLowerCase());
      const base = tk.t.slice(0, -1);
      const semi = [`${base}; ${lower}`];
      add(i, i + 1, `${base} ${keepCap ? nx.t : lower}`, 'syntax', semi);   // run-on
      add(i, i + 1, `${base}, ${lower}`, 'syntax', semi);                     // comma splice
    }
  });
  return out;
}

export function countByCat(text) {
  const all = candidates(text, { spelling: 1, usage: 1, grammar: 1, syntax: 1, punct: 1 });
  const c = {}; Object.keys(CATS).forEach(k => (c[k] = new Set(all.filter(x => x.cat === k).map(x => x.s)).size));
  return c;
}

// Plant n mistakes spread through the passage, rotating through the chosen categories.
export function jumble(text, n, cats) {
  const pool = candidates(text, cats); if (!pool.length) return [];
  const byCat = {}; pool.forEach(c => (byCat[c.cat] = byCat[c.cat] || []).push(c));
  Object.values(byCat).forEach(a => a.sort(() => Math.random() - 0.5));
  const order = Object.keys(byCat).sort(() => Math.random() - 0.5);
  const chosen = []; const gap = Math.max(12, Math.floor(text.length / (n * 3)));
  const clash = (c) => chosen.some(m => c.s < m.e + gap && c.e > m.s - gap);
  for (let pass = 0; pass < 2 && chosen.length < n; pass++) {
    let progress = true;
    while (chosen.length < n && progress) {
      progress = false;
      for (const cat of order) {
        if (chosen.length >= n) break;
        const list = byCat[cat]; const k = list.findIndex(c => (pass ? !chosen.some(m => c.s < m.e && c.e > m.s) : !clash(c)));
        if (k >= 0) { chosen.push(list.splice(k, 1)[0]); progress = true; }
      }
    }
  }
  return chosen.sort((a, b) => a.s - b.s);
}

// ---------- alignment ----------
// Pairs [i, j] of equal tokens in a and b, in order (longest common subsequence).
export function align(a, b) {
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const A = a.slice(p, a.length - q), B = b.slice(p, b.length - q);
  const n = A.length, m = B.length; const pairs = [];
  for (let i = 0; i < p; i++) pairs.push([i, i]);
  if (n && m) {
    const dp = new Uint32Array((n + 1) * (m + 1)); const W = m + 1;
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i * W + j] = A[i] === B[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { pairs.push([i + p, j + p]); i++; j++; }
      else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) i++; else j++;
    }
  }
  for (let k = 0; k < q; k++) pairs.push([a.length - q + k, b.length - q + k]);
  return pairs;
}

// Student response = edits against the planted token list: [[pi, del, [ins...]], ...]
export function diffEdits(pt, st) {
  const pairs = align(pt, st); const edits = []; let pi = 0, si = 0;
  const flush = (pEnd, sEnd) => { if (pEnd > pi || sEnd > si) edits.push([pi, pEnd - pi, st.slice(si, sEnd)]); };
  pairs.forEach(([a, b]) => { flush(a, b); pi = a + 1; si = b + 1; });
  flush(pt.length, st.length);
  return edits;
}
export function applyEdits(pt, edits) {
  const out = []; let pi = 0;
  (edits || []).forEach(([at, del, ins]) => { while (pi < at) out.push(pt[pi++]); out.push(...ins); pi += del; });
  while (pi < pt.length) out.push(pt[pi++]);
  return out;
}

// Score a student's token list against the correct passage.
// Returns { fixed, total, introduced, frac, sMarks: {sIdx: 'ok'|'bad'|'extra'}, results: [{ok, sFrom, sTo}] }
export function scoreProof(text, ms, st) {
  const ctoks = tokenize(text); const ct = ctoks.map(t => t.t);
  const pairs = align(ct.map(norm), st.map(norm));
  const sMarks = {}; const inWindow = new Set(); const cInRange = new Set();
  const results = [...ms].sort((a, b) => a.s - b.s).map(m => {
    const a = ctoks.findIndex(t => t.s >= m.s); let b = a; while (b < ctoks.length && ctoks[b].e <= m.e) b++;
    for (let k = a; k < b; k++) cInRange.add(k);
    let prevS = -1, nextS = st.length;
    for (const [ci, si] of pairs) { if (ci < a) prevS = si; else if (ci >= b) { nextS = si; break; } }
    const win = st.slice(prevS + 1, nextS).join(' ');
    const ok = [text.slice(m.s, m.e), ...(m.alts || [])].some(x => norm(x) === norm(win));
    for (let k = prevS + 1; k < nextS; k++) { inWindow.add(k); sMarks[k] = ok ? 'ok' : 'bad'; }
    return { ok, sFrom: prevS + 1, sTo: nextS, m };
  });
  // Anything else that changed between matched words is a new error the student introduced.
  let introduced = 0; const anchors = [[-1, -1], ...pairs, [ct.length, st.length]];
  for (let k = 0; k < anchors.length - 1; k++) {
    const [c0, s0] = anchors[k], [c1, s1] = anchors[k + 1];
    let hit = false;
    for (let c = c0 + 1; c < c1; c++) if (!cInRange.has(c)) hit = true;
    for (let x = s0 + 1; x < s1; x++) if (!inWindow.has(x)) { hit = true; sMarks[x] = 'extra'; }
    if (hit) introduced++;
  }
  const fixed = results.filter(r => r.ok).length; const total = ms.length;
  return { fixed, total, introduced, frac: total ? Math.max(0, fixed - introduced) / total : 0, sMarks, results };
}
