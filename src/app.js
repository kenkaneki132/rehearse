import { analyze, highlight } from './analysis.js';
import { pickQuestion, resumeQuestions, resumeBullets } from './questions.js';
import { createStore, progress } from './store.js';

const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const TARGET_SECONDS = 120;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let storage;
try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); storage = localStorage; } catch { const m = new Map(); storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; }
const store = createStore(storage);

let kind = 'mixed', current = null, recent = [];
let asr = null, asrModel = null;

// ── tabs ──
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  for (const t of ['practice', 'progress', 'resume']) $(`#tab-${t}`).hidden = t !== b.dataset.tab;
  if (b.dataset.tab === 'progress') renderProgress();
});

// ── question selection ──
$('#kinds').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  kind = b.dataset.kind;
  document.querySelectorAll('#kinds .chip').forEach((x) => x.classList.toggle('on', x === b));
  nextQuestion();
});
function nextQuestion() {
  const q = pickQuestion(kind, { resumeText: store.resume(), recent });
  if (!q) {
    current = null;
    $('#qKind').textContent = 'résumé';
    $('#qText').textContent = 'Paste your résumé in the “My résumé” tab to get questions about your own bullets.';
    return;
  }
  current = q;
  recent = [...recent, q.text].slice(-12);
  $('#qKind').textContent = q.source === 'resume' ? 'from your résumé' : q.kind;
  $('#qText').textContent = q.text;
  $('#result').hidden = true;
  $('#typed').value = '';
}
$('#next').addEventListener('click', nextQuestion);
$('#next2').addEventListener('click', () => { nextQuestion(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#retry').addEventListener('click', () => { $('#result').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#speak').addEventListener('click', () => {
  if (!current || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(current.text); u.rate = 0.98; speechSynthesis.speak(u);
});

// ── recording ──
let recorder, chunks = [], startedAt = 0, tickTimer;
$('#rec').addEventListener('click', async () => {
  if (!current) nextQuestion();
  if (recorder?.state === 'recording') { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(tickTimer);
      $('#rec').classList.remove('on'); $('#rec').textContent = '●'; $('#recHint').textContent = 'Transcribing on your device…';
      const seconds = (Date.now() - startedAt) / 1000;
      try {
        const text = await transcribe(new Blob(chunks, { type: recorder.mimeType }));
        $('#recHint').textContent = 'Answer out loud. Transcription happens on your device.';
        if (!text.trim()) { $('#recHint').textContent = 'No speech detected. Try again closer to the mic.'; return; }
        showResult(text, seconds);
      } catch (err) { $('#recHint').textContent = '⚠ ' + err.message; }
    };
    recorder.start();
    startedAt = Date.now();
    tickTimer = setInterval(tick, 250);
    $('#rec').classList.add('on'); $('#rec').textContent = '■'; $('#recHint').textContent = 'Recording… click to stop.';
  } catch (err) { $('#recHint').textContent = 'Microphone unavailable (' + err.message + '). You can type your answer instead.'; $('#typeBox').open = true; }
});
function tick() {
  const s = (Date.now() - startedAt) / 1000;
  $('#clock').textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#clockBar').style.width = `${Math.min(100, (s / TARGET_SECONDS) * 100)}%`;
  $('#clockBar').classList.toggle('over', s > TARGET_SECONDS);
}

async function transcribe(blob) {
  const model = $('#model').value;
  $('#loader').hidden = false;
  if (!asr || asrModel !== model) {
    const { pipeline } = await import(TRANSFORMERS);
    const files = new Map();
    asr = await pipeline('automatic-speech-recognition', model, {
      progress_callback: (p) => {
        if (p.status !== 'progress' || !p.total) return;
        files.set(p.file, p);
        const done = [...files.values()].reduce((a, f) => a + f.loaded, 0), total = [...files.values()].reduce((a, f) => a + f.total, 0);
        $('#prog').max = total; $('#prog').value = done;
        $('#status').textContent = `Downloading speech model ${(done / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB (first time only)`;
      },
    });
    asrModel = model;
  }
  $('#status').textContent = 'Transcribing…';
  const ctx = new AudioContext({ sampleRate: 16000 });
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  const out = await asr(buf.getChannelData(0), { chunk_length_s: 30, stride_length_s: 5 });
  $('#loader').hidden = true;
  return out.text;
}

$('#analyzeTyped').addEventListener('click', () => {
  if (!current) nextQuestion();
  const text = $('#typed').value.trim();
  if (text) showResult(text, null);
});

// ── results ──
function showResult(text, seconds) {
  const k = current?.kind || 'behavioral';
  const r = analyze(text, { seconds, kind: k });
  store.add({ kind: k, question: current?.text || '', transcript: text, metrics: { score: r.score, fillerRate: r.fillerRate, wpm: r.wpm, star: r.star.count, words: r.words } });
  $('#result').hidden = false;
  $('#ring').style.setProperty('--p', r.score);
  $('#score').textContent = r.score;
  const labels = { structure: k === 'behavioral' ? 'STAR' : 'Structure', delivery: 'Delivery', impact: 'Impact', ownership: 'Ownership', length: 'Length' };
  $('#parts').innerHTML = Object.entries(r.parts).map(([key, v]) => `<div class="part">${labels[key]}<span><i style="width:${Math.round(v * 100)}%"></i></span><em>${Math.round(v * 100)}</em></div>`).join('');
  $('#star').innerHTML = ['situation', 'task', 'action', 'result'].map((p) => `<li>${r.star[p].present ? '✅' : '⬜'}<div><b>${p[0].toUpperCase() + p.slice(1)}</b>${r.star[p].present ? `<q>${esc(r.star[p].evidence)}</q>` : `<q>${k === 'behavioral' ? 'Not found' : 'Optional for this question type'}</q>`}</div></li>`).join('');
  const tile = (v, label, cls = '') => `<div class="tile ${cls}"><b>${v}</b><span>${label}</span></div>`;
  $('#tiles').innerHTML = [
    tile(r.wpm ?? '—', 'words / minute', r.wpm == null ? '' : r.wpm >= 110 && r.wpm <= 170 ? 'good' : 'warn'),
    tile(r.fillerRate.toFixed(1), 'fillers / 100 words', r.fillerRate <= 2 ? 'good' : r.fillerRate <= 5 ? 'warn' : 'bad'),
    tile(r.hedges, 'hedges', r.hedges <= 1 ? 'good' : r.hedges <= 3 ? 'warn' : 'bad'),
    tile(r.numbers, 'numbers / metrics', r.numbers >= 2 ? 'good' : r.numbers ? 'warn' : 'bad'),
    tile(`${r.ownership.i}:${r.ownership.we}`, '“I” : “we”', r.ownership.ratio >= 0.5 ? 'good' : 'warn'),
    tile(r.words, seconds ? `words in ${Math.round(seconds)}s` : 'words'),
  ].join('');
  $('#tips').innerHTML = r.tips.map((t) => `<li>${esc(t)}</li>`).join('');
  $('#transcript').innerHTML = highlight(esc(text));
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── progress ──
function renderProgress() {
  const sessions = store.all();
  const p = progress(sessions);
  const tile = (v, label) => `<div class="tile"><b>${v}</b><span>${label}</span></div>`;
  $('#pStats').innerHTML = [tile(p.count, 'answers practiced'), tile(p.avgScore, 'average score'), tile(`${p.trend >= 0 ? '+' : ''}${p.trend}`, 'first 5 → last 5'), tile(p.avgFillerRate, 'avg fillers / 100 words'),
    ...Object.entries(p.byKind).map(([k, v]) => tile(v, `${k} avg`))].join('');
  $('#pTrend').textContent = p.count ? `best ${p.best.metrics.score}` : '';
  const W = 600, H = 180, pad = 24;
  const pts = sessions.map((s, i) => [pad + (sessions.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (sessions.length - 1)), H - pad - (s.metrics.score / 100) * (H - 2 * pad)]);
  $('#chart').innerHTML = `
    ${[0, 50, 100].map((v) => `<line x1="${pad}" x2="${W - pad}" y1="${H - pad - (v / 100) * (H - 2 * pad)}" y2="${H - pad - (v / 100) * (H - 2 * pad)}" stroke="currentColor" opacity=".12"/><text x="2" y="${H - pad - (v / 100) * (H - 2 * pad) + 4}" font-size="10" fill="currentColor" opacity=".5">${v}</text>`).join('')}
    ${pts.length > 1 ? `<polyline points="${pts.map((q) => q.join(',')).join(' ')}" fill="none" stroke="var(--brand)" stroke-width="2.5"/>` : ''}
    ${pts.map((q) => `<circle cx="${q[0]}" cy="${q[1]}" r="4" fill="var(--brand)"/>`).join('')}
    ${!pts.length ? `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".5">Practice a few answers to see your trend</text>` : ''}`;
  $('#sessions').innerHTML = sessions.slice().reverse().map((s) => `<li><span class="s">${s.metrics.score}</span><div>${esc(s.question)}<br><small>${new Date(s.at).toLocaleString()} · ${s.kind} · ${s.metrics.words} words · ${s.metrics.fillerRate.toFixed(1)} fillers/100</small></div><button class="link" data-del="${s.id}">delete</button></li>`).join('') || '<li><span></span><small>No sessions yet.</small></li>';
}
$('#sessions').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { store.remove(+b.dataset.del); renderProgress(); } });
$('#export').addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.export()], { type: 'application/json' })); a.download = 'rehearse-history.json'; a.click(); });
$('#clear').addEventListener('click', () => { if (confirm('Delete all practice history? Your saved résumé is kept.')) { store.clear(); renderProgress(); } });

// ── résumé ──
function renderResume() {
  const text = $('#resume').value;
  const bullets = resumeBullets(text);
  $('#resumeInfo').textContent = text.trim() ? `${bullets.length} achievement bullet${bullets.length === 1 ? '' : 's'} found → ${bullets.length} practice questions.` : '';
  $('#resumeQs').innerHTML = resumeQuestions(text).slice(0, 8).map((q) => `<li>${esc(q.text)}</li>`).join('');
}
$('#resume').value = store.resume();
$('#resume').addEventListener('input', () => { store.setResume($('#resume').value); renderResume(); });
renderResume();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
nextQuestion();
