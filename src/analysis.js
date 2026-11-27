// Rehearse answer analysis: pure functions, no DOM, no model (tested in test/analysis.test.js).

// Lowercase, unify apostrophes, drop punctuation (keeping decimals like 3.5) so phrase matching sees whole words.
const norm = (s) => ` ${s.toLowerCase().replace(/[’]/g, "'").replace(/\.(?!\d)/g, ' ').replace(/[^a-z0-9'%$.\s-]/g, ' ').replace(/\s+/g, ' ').trim()} `;
export const wordList = (text) => text.toLowerCase().match(/[a-z0-9'%$.-]+/g)?.filter((w) => /[a-z0-9]/.test(w)) || [];
export const sentences = (text) => text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.split(' ').length >= 3);

// ── fillers & hedges ─────────────────────────────────────────────────────────
const FILLER_PHRASES = ['you know', 'i mean', 'sort of', 'kind of', 'so yeah', 'or something', 'and stuff'];
const FILLER_WORDS = ['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'basically', 'literally', 'actually', 'like'];
// "like" is a filler only when it isn't doing grammatical work.
const LIKE_OK = /(would|'d|i|you|we|they|didn't|don't|really|feel|felt|look|looks|looked|seem|seems|something|anything|nothing|things)\s+like\s*$/;

export function countFillers(text) {
  const t = norm(text);
  const counts = {};
  for (const p of FILLER_PHRASES) {
    const n = t.split(` ${p} `).length - 1;
    if (n) counts[p] = n;
  }
  const words = t.trim().split(' ');
  words.forEach((w, i) => {
    if (!FILLER_WORDS.includes(w)) return;
    if (w === 'like') {
      const before = words.slice(Math.max(0, i - 2), i + 1).join(' ');
      const next = words[i + 1] || '';
      if (LIKE_OK.test(before) || next === 'to' || next === 'this') return;
    }
    counts[w] = (counts[w] || 0) + 1;
  });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { total, counts };
}

const HEDGES = ['i think', 'i guess', 'i feel like', 'maybe', 'probably', 'i\'m not sure', 'not sure', 'hopefully', 'kind of', 'sort of', 'i suppose', 'more or less'];
export function countHedges(text) {
  const t = norm(text);
  return HEDGES.reduce((a, h) => a + (t.split(` ${h} `).length - 1), 0);
}

// ── STAR structure ───────────────────────────────────────────────────────────
export const STAR = {
  situation: [/\b(when i was|while i was|at my (previous|last|current)|at (my|our) company|in my (role|internship|job)|the (situation|context|problem|issue) was|we (had|were facing|faced)|our (team|system|service|customers?)|during (my|a|the)|last (year|semester|summer))\b/i],
  task: [/\b(my (role|task|job|responsibility|goal) (was|is)|i was (responsible|asked|tasked|assigned)|i (needed|had) to|the goal was|i owned|responsible for|our goal was|we needed to)\b/i],
  action: [/\bi (built|designed|implemented|led|created|wrote|developed|refactored|migrated|automated|analy[sz]ed|proposed|reached out|coordinated|debugged|optimi[sz]ed|introduced|set up|added|investigated|prototyped|negotiated|organized|mentored|trained|benchmarked|redesigned|rewrote|decided|split|scheduled|talked|met|worked)\b/i, /\b(first|then|next|after that|so i|i started by|my approach)\b/i],
  result: [/\b(as a result|resulted in|which (led|resulted)|in the end|ultimately|outcome|impact|we (shipped|launched|delivered|reduced|improved|increased|saved)|it (reduced|improved|increased|cut|saved)|(reduced|improved|increased|cut|saved|grew|boosted|decreased) .{0,40}(by|to|from) ?\d|learned|lesson)\b/i, /\d+(\.\d+)?\s?(%|percent|x\b|times)/i],
};

export function starCoverage(text) {
  const sents = sentences(text).length ? sentences(text) : [text];
  const out = {};
  for (const [part, res] of Object.entries(STAR)) {
    const hit = sents.find((s) => res.some((re) => re.test(s)));
    out[part] = hit ? { present: true, evidence: hit } : { present: false, evidence: null };
  }
  out.count = Object.values(out).filter((v) => v.present).length;
  return out;
}

// ── impact, ownership, length ────────────────────────────────────────────────
export function quantifiers(text) {
  return (text.match(/(\$\s?\d[\d,.]*\s?(k|m|million|billion)?|\d[\d,.]*\s?(%|percent|x\b|times|ms|seconds|minutes|hours|days|weeks|months|users|customers|requests|transactions|engineers|people|million|k\b))/gi) || []).length;
}

export function ownership(text) {
  const w = wordList(text);
  const i = w.filter((x) => x === 'i' || x === "i'm" || x === "i've" || x === "i'd" || x === 'my' || x === 'me').length;
  const we = w.filter((x) => x === 'we' || x === "we're" || x === "we've" || x === 'our' || x === 'us').length;
  return { i, we, ratio: i + we ? i / (i + we) : 0.5 };
}

export function pace(words, seconds) {
  if (!seconds || seconds <= 0) return null;
  return Math.round((words / seconds) * 60);
}

export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Full analysis + rubric score.
 * @param text transcript
 * @param {{seconds?: number, kind?: 'behavioral'|'technical'|'intro'}} opts
 */
export function analyze(text, { seconds = null, kind = 'behavioral' } = {}) {
  const words = wordList(text).length;
  const fillers = countFillers(text);
  const hedges = countHedges(text);
  const star = starCoverage(text);
  const numbers = quantifiers(text);
  const own = ownership(text);
  const wpm = pace(words, seconds);
  const fillerRate = words ? (fillers.total / words) * 100 : 0;

  // Rubric (0–100). Behavioral answers are judged on STAR; technical/intro on clarity instead.
  const structure = kind === 'behavioral' ? star.count / 4 : clamp01(sentences(text).length / 5);
  const delivery = clamp01(1 - fillerRate / 8) * 0.6 + clamp01(1 - hedges / 6) * 0.2 + (wpm == null ? 0.2 : wpm >= 110 && wpm <= 170 ? 0.2 : wpm >= 90 && wpm <= 190 ? 0.1 : 0);
  const impact = kind === 'behavioral' ? clamp01(numbers / 2) * 0.6 + (star.result.present ? 0.4 : 0) : clamp01(numbers / 1) * 0.3 + 0.7 * clamp01(words / 120);
  const own01 = kind === 'technical' ? 1 : clamp01(own.ratio / 0.6);
  const [lo, hi] = kind === 'intro' ? [90, 220] : kind === 'technical' ? [80, 300] : [140, 330];
  const length = words < lo ? clamp01(words / lo) : words > hi ? clamp01(1 - (words - hi) / hi) : 1;
  const score = Math.round(100 * (0.35 * structure + 0.25 * delivery + 0.2 * impact + 0.1 * own01 + 0.1 * length));

  return { words, seconds, wpm, fillers, fillerRate, hedges, star, numbers, ownership: own, score, parts: { structure, delivery, impact, ownership: own01, length }, tips: tips({ kind, words, wpm, fillers, fillerRate, hedges, star, numbers, own, lo, hi }) };
}

export function tips({ kind, words, wpm, fillers, fillerRate, hedges, star, numbers, own, lo, hi }) {
  const t = [];
  if (kind === 'behavioral') {
    const missing = ['situation', 'task', 'action', 'result'].filter((p) => !star[p].present);
    if (missing.length) t.push(`Add the missing STAR part${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
    if (!numbers) t.push('Quantify the result (%, time saved, users, $). Numbers make impact believable.');
    if (own.ratio < 0.45 && own.we > 2) t.push(`You said "we" ${own.we}× vs "I" ${own.i}×. Make your own actions explicit.`);
  }
  if (fillerRate > 3) {
    const top = Object.entries(fillers.counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `"${w}" ×${n}`).join(', ');
    t.push(`Cut filler words (${fillerRate.toFixed(1)} per 100 words: ${top}). Pause silently instead.`);
  }
  if (hedges >= 3) t.push(`Hedging ${hedges}× ("I think", "maybe"…). State decisions with confidence.`);
  if (wpm != null && wpm > 175) t.push(`You spoke fast (${wpm} wpm). Aim for 120–160.`);
  if (wpm != null && wpm < 100) t.push(`Pace was slow (${wpm} wpm). Tighten long pauses.`);
  if (words < lo) t.push(`Answer was short (${words} words). Add context and outcome.`);
  if (words > hi) t.push(`Answer ran long (${words} words). Lead with the headline and trim detail.`);
  if (!t.length) t.push('Strong answer. Practice delivering it in under 2 minutes without notes.');
  return t;
}

/** Wraps fillers and hedges in <mark> for display (input must already be HTML-escaped). */
export function highlight(escapedText) {
  const terms = [...FILLER_PHRASES, ...HEDGES, 'um', 'uh', 'erm', 'basically', 'literally', 'actually'].sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${terms.map((x) => x.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).join('|')})\\b`, 'gi');
  return escapedText.replace(re, '<mark>$1</mark>');
}
