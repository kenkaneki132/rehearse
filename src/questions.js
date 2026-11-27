// Question bank + résumé-driven question generation (pure; tested in test/questions.test.js).

export const BANK = {
  intro: [
    'Tell me about yourself.',
    'Why are you interested in this role?',
    'Walk me through your résumé.',
    'What are you looking for in your next team?',
  ],
  behavioral: [
    'Tell me about a time you disagreed with a teammate. How did you resolve it?',
    'Describe a project that failed or went off track. What did you learn?',
    'Tell me about a time you had to deliver under a tight deadline.',
    'Give an example of when you took ownership of something outside your role.',
    'Tell me about a time you had to learn a new technology quickly.',
    'Describe a time you received critical feedback. What did you do with it?',
    'Tell me about the most technically challenging bug you have debugged.',
    'Describe a decision you made with incomplete information.',
    'Tell me about a time you improved a process or system for your team.',
    'Tell me about a time you had to influence someone without authority.',
  ],
  technical: [
    'How would you make a payment API safe to retry?',
    'Explain the trade-offs between SQL and NoSQL for a high-write workload.',
    'How would you design a rate limiter for a public API?',
    'Explain retrieval-augmented generation and when you would use it instead of fine-tuning.',
    'How do you find and fix a memory leak in a long-running service?',
    'Walk me through what happens when you type a URL into a browser.',
    'How would you design a URL shortener that handles 10,000 writes per second?',
    'How would you evaluate whether an LLM feature is working in production?',
  ],
};

export const KINDS = Object.keys(BANK);

/** Extracts achievement bullets from pasted résumé text. */
export function resumeBullets(text) {
  return text
    .split(/\r?\n|•|▪|◦/)
    .map((l) => l.replace(/^[\s\-*–—○◦]+/, '').trim())
    .filter((l) => l.split(/\s+/).length >= 6 && /^[A-Z]/.test(l) && /\b(ed|led|built|ran|won|shipped|made)\b|ed\b/i.test(l.split(/\s+/)[0]));
}

/** Shortens a bullet into a phrase usable inside a question. */
export function toPhrase(bullet, max = 110) {
  let p = bullet.replace(/[.;]+$/, '').replace(/\s+/g, ' ');
  p = p.charAt(0).toLowerCase() + p.slice(1);
  if (p.length > max) p = p.slice(0, p.lastIndexOf(' ', max)).replace(/[,;:\-–]+$/, '') + '…';
  return p;
}

const TEMPLATES = [
  (p) => `Your résumé says you ${p}. Walk me through how you did it. What was the hardest part?`,
  (p) => `Tell me about the time you ${p}. What would you do differently today?`,
  (p) => `How did you measure the impact when you ${p}?`,
  (p) => `When you ${p}, what trade-offs did you consider, and who disagreed?`,
];

/** Résumé-grounded behavioral questions, one per bullet, with rotating templates. */
export function resumeQuestions(text) {
  return resumeBullets(text).map((b, i) => ({ kind: 'behavioral', source: 'resume', text: TEMPLATES[i % TEMPLATES.length](toPhrase(b)), bullet: b }));
}

/** Small seeded PRNG so picks are reproducible in tests. */
export function rng(seed = Date.now()) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Picks the next question, avoiding recently asked ones.
 * @param kind 'intro'|'behavioral'|'technical'|'resume'|'mixed'
 */
export function pickQuestion(kind, { resumeText = '', recent = [], random = Math.random } = {}) {
  let pool;
  if (kind === 'resume') pool = resumeQuestions(resumeText);
  else if (kind === 'mixed') pool = [...KINDS.flatMap((k) => BANK[k].map((text) => ({ kind: k, text }))), ...resumeQuestions(resumeText)];
  else pool = (BANK[kind] || []).map((text) => ({ kind, text }));
  if (!pool.length) return null;
  const fresh = pool.filter((q) => !recent.includes(q.text));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(random() * from.length)];
}
