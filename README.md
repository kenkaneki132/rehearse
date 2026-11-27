# 🎙️ Rehearse: private mock-interview coach

Practice interview answers **out loud** and get coaching instantly. Rehearse asks a question (it can read it aloud like an interviewer), records your answer, transcribes it **on your device** with Whisper, and scores it:

- **STAR structure** (Situation / Task / Action / Result), quoting the exact sentence that satisfied each part
- **Delivery:** words per minute, filler words per 100 words (grammatical "like" isn't counted, e.g. *"I'd like to"*), hedging ("I think", "maybe")
- **Impact:** quantified results (%, $, time, users)
- **Ownership:** "I" vs "we"
- **Length** against the ideal range for the question type

It also generates **questions from your own résumé**, one probing question per achievement bullet (*"Your résumé says you launched a Redis-backed UPI service… how did you measure the impact?"*), and tracks your **progress** over time.

**Live:** https://kenkaneki132.github.io/rehearse/ (installable as an app; the shell works offline)

> **Inspiration:** AI interview coaches are a recurring hackathon favorite, e.g. [WiNG.it](https://cise.ufl.edu/2026/05/with-an-eye-on-successful-job-interviews-these-students-are-not-winging-it/) (Best New Hackers, UF WiNGHacks) and many Devpost entries. Most send your voice to cloud APIs. Rehearse is an independent build that keeps everything on-device and makes the scoring **transparent and testable** instead of "ask an LLM for a grade".

## Why it's useful

- 🔒 **Private:** audio and transcripts never leave your browser, so it's safe for practicing answers about real employers.
- 🧾 **Explainable scores:** every number links to a rule you can read in `src/analysis.js`.
- 📈 **Progress:** score trend chart, per-category averages, filler-rate history, JSON export.
- ⌨️ **Mic optional:** type an answer if you're somewhere quiet.

## Architecture

```
src/analysis.js    fillers, hedges, STAR detection with evidence, quantifiers, ownership, pace, rubric score, tips
src/questions.js   question bank (intro / behavioral / technical) + résumé → questions
src/store.js       history persistence (any {getItem,setItem} storage) + progress stats
src/app.js         UI, MediaRecorder, transformers.js Whisper (tiny.en / base.en), SVG chart
sw.js              offline app shell
test/              19 node:test tests
```

## Run it on a new machine

**Requirements:** a recent Chrome or Edge (the browsers it was tested in), any static web server, and **Node.js 20+** for the tests. There is no `npm install`, no API key and no build step: the app is plain HTML and JavaScript, and it loads [transformers.js](https://github.com/huggingface/transformers.js) 3.8.1 from the jsDelivr CDN.

```bash
git clone https://github.com/kenkaneki132/rehearse.git
cd rehearse
npx serve .                 # or: python -m http.server 8080
# open the address it prints
npm test                    # 19 tests (node:test), zero dependencies
```

The first answer downloads a Whisper speech model (about 40 MB for tiny.en) and caches it. The microphone only works on `localhost` or HTTPS. Your sessions are kept in `localStorage`.

**What the tests cover:** A strong STAR answer scores ≥ 75 and a vague one ≤ 40, grammatical "like" isn't flagged, fillers and hedges are counted, STAR evidence sentences are extracted, technical questions aren't penalized for missing STAR, pace tips fire outside 120–160 wpm, résumé bullet extraction and question templating, seeded question picking, storage corruption recovery and progress-trend math.

**Deploy:** push to GitHub and set *Settings → Pages → Source: GitHub Actions*. `.github/workflows/pages.yml` runs the tests on every push and pull request and publishes the folder when they pass.

## License

MIT
