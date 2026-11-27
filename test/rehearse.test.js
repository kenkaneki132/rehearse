import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countFillers, countHedges, starCoverage, quantifiers, ownership, pace, analyze, highlight } from '../src/analysis.js';
import { resumeBullets, toPhrase, resumeQuestions, pickQuestion, rng, BANK } from '../src/questions.js';
import { createStore, progress } from '../src/store.js';

const STRONG = `At my previous job at a payments company, our UPI service was timing out during peak hours and customers were getting charged twice.
My role was to fix reliability before the festival sale. I analyzed the logs and found retries without idempotency keys.
I designed a Redis-backed idempotency layer and I added exponential backoff with jitter. Then I load-tested it at three times normal traffic.
As a result, duplicate charges dropped to zero and transaction reliability improved by 40% within two weeks.`;

const WEAK = `Um, so basically we had, like, a project and, uh, we kind of worked on it. I think it went okay, you know. Maybe we could have done better.`;

// ── fillers / hedges ──
test('countFillers counts fillers but not grammatical "like"', () => {
  assert.equal(countFillers("I'd like to explain. It looks like a cache issue. I would like that.").total, 0);
  const f = countFillers(WEAK);
  assert.ok(f.counts.um === 1 && f.counts.uh === 1 && f.counts.like === 1 && f.counts.basically === 1);
  assert.equal(f.counts['you know'], 1);
  assert.equal(f.counts['kind of'], 1);
});

test('countHedges', () => {
  assert.equal(countHedges(WEAK), 3);       // kind of, i think, maybe
  assert.equal(countHedges(STRONG), 0);
});

// ── STAR ──
test('starCoverage finds all four parts with evidence in a strong answer', () => {
  const s = starCoverage(STRONG);
  assert.equal(s.count, 4);
  assert.match(s.situation.evidence, /At my previous job/);
  assert.match(s.task.evidence, /My role was/);
  assert.match(s.action.evidence, /I (analyzed|designed)/);
  assert.match(s.result.evidence, /As a result/);
});

test('starCoverage on a vague answer misses parts', () => {
  const s = starCoverage(WEAK);
  assert.ok(s.count <= 1);
  assert.equal(s.result.present, false);
});

// ── impact / ownership / pace ──
test('quantifiers', () => {
  assert.equal(quantifiers('Cut latency by 40% and saved $12,000 for 3 million users in 2 weeks.'), 4);
  assert.equal(quantifiers('It went fine.'), 0);
});

test('ownership ratio', () => {
  assert.deepEqual(ownership('I built it and we shipped it'), { i: 1, we: 1, ratio: 0.5 });
  assert.equal(ownership('no pronouns here').ratio, 0.5);
});

test('pace', () => {
  assert.equal(pace(150, 60), 150);
  assert.equal(pace(150, 0), null);
});

// ── rubric ──
test('a strong STAR answer scores much higher than a weak one', () => {
  const a = analyze(STRONG, { seconds: 50 });
  const b = analyze(WEAK, { seconds: 15 });
  assert.ok(a.score >= 75, `strong scored ${a.score}`);
  assert.ok(b.score <= 40, `weak scored ${b.score}`);
  assert.ok(a.score - b.score >= 35);
});

test('tips target the specific problems', () => {
  const t = analyze(WEAK, { seconds: 15 }).tips.join(' ');
  assert.match(t, /STAR/);
  assert.match(t, /Quantify/);
  assert.match(t, /filler/i);
  assert.match(t, /short/);
  assert.deepEqual(analyze(STRONG, { seconds: 50 }).tips.filter((x) => /STAR|Quantify/.test(x)), []);
});

test('pace tips fire outside the 120–160 range', () => {
  assert.ok(analyze(STRONG, { seconds: 20 }).tips.some((t) => /fast/.test(t)));
  assert.ok(analyze(STRONG, { seconds: 140 }).tips.some((t) => /slow/.test(t)));
});

test('technical answers are not penalized for missing STAR', () => {
  const tech = 'I would make the API idempotent. Each request carries an idempotency key. The server stores the result in Redis with a TTL. Retries with the same key return the stored result. A lock prevents concurrent duplicates. This keeps retries safe even if responses are lost.';
  const r = analyze(tech, { kind: 'technical', seconds: 40 });
  assert.ok(!r.tips.some((t) => /STAR/.test(t)));
  assert.ok(r.score >= 60, `technical scored ${r.score}`);
});

test('highlight marks fillers and hedges', () => {
  assert.equal(highlight('Um I think it was basically fine'), '<mark>Um</mark> <mark>I think</mark> it was <mark>basically</mark> fine');
});

// ── questions ──
const RESUME = `Software Engineer, Wibmo
- Designed secure, high-throughput RESTful microservices for payment workflows processing millions of transactions
- Launched a Redis-backed UPI payment service, improving transaction reliability by 40%
• Partnered with external teams on deployments
Skills: Python, Java
Education`;

test('resumeBullets keeps achievement bullets only', () => {
  const b = resumeBullets(RESUME);
  assert.equal(b.length, 3);
  assert.ok(b[0].startsWith('Designed'));
});

test('toPhrase lowercases, strips punctuation and truncates on a word boundary', () => {
  assert.equal(toPhrase('Built a thing.'), 'built a thing');
  const p = toPhrase('Designed ' + 'very '.repeat(40) + 'long', 50);
  assert.ok(p.endsWith('…') && p.length <= 52);
});

test('resumeQuestions rotates templates and references the bullet', () => {
  const q = resumeQuestions(RESUME);
  assert.equal(q.length, 3);
  assert.match(q[0].text, /^Your résumé says you designed secure/);
  assert.match(q[1].text, /^Tell me about the time you launched a Redis-backed UPI/);
  assert.equal(q[0].kind, 'behavioral');
});

test('pickQuestion avoids recent questions and is reproducible with a seed', () => {
  const recent = BANK.intro.slice(0, 3);
  for (let i = 0; i < 20; i++) assert.equal(pickQuestion('intro', { recent }).text, BANK.intro[3]);
  assert.deepEqual(pickQuestion('mixed', { resumeText: RESUME, random: rng(7) }), pickQuestion('mixed', { resumeText: RESUME, random: rng(7) }));
  assert.equal(pickQuestion('resume', { resumeText: '' }), null);
});

// ── store ──
function mem() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; }

test('store persists sessions and résumé text', () => {
  const st = createStore(mem());
  st.setResume('my resume');
  const a = st.add({ kind: 'behavioral', question: 'q', metrics: { score: 50, fillerRate: 4 } });
  st.add({ kind: 'technical', question: 'q2', metrics: { score: 80, fillerRate: 1 } });
  assert.equal(a.id, 1);
  assert.equal(st.all().length, 2);
  assert.equal(st.resume(), 'my resume');
  st.remove(1);
  assert.equal(st.all().length, 1);
  st.clear();
  assert.equal(st.all().length, 0);
  assert.equal(st.resume(), 'my resume');
});

test('store survives corrupted storage', () => {
  const m = mem(); m.setItem('rehearse:v1', '{oops');
  assert.deepEqual(createStore(m).all(), []);
});

test('progress computes trend, averages and per-kind scores', () => {
  const s = [40, 45, 50, 70, 80, 85].map((score, i) => ({ kind: i % 2 ? 'technical' : 'behavioral', metrics: { score, fillerRate: 6 - i } }));
  const p = progress(s, 2);
  assert.equal(p.count, 6);
  assert.equal(p.firstAvg, 43);
  assert.equal(p.recentAvg, 83);
  assert.equal(p.trend, 40);
  assert.equal(p.best.metrics.score, 85);
  assert.deepEqual(p.byKind, { behavioral: 57, technical: 67 });   // (40+50+80)/3, (45+70+85)/3
  assert.equal(progress([]).count, 0);
});
