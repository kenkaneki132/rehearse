// Practice history persisted in localStorage (or any {getItem,setItem} storage for tests).

export function createStore(storage, key = 'rehearse:v1') {
  const read = () => { try { return JSON.parse(storage.getItem(key)) || { sessions: [], resume: '' }; } catch { return { sessions: [], resume: '' }; } };
  const write = (d) => { try { storage.setItem(key, JSON.stringify(d)); } catch { /* storage full or blocked */ } };
  return {
    all: () => read().sessions,
    resume: () => read().resume,
    setResume(text) { const d = read(); d.resume = text; write(d); },
    add(session) {
      const d = read();
      const s = { id: (d.sessions.at(-1)?.id || 0) + 1, at: new Date().toISOString(), ...session };
      d.sessions.push(s);
      if (d.sessions.length > 300) d.sessions.shift();
      write(d);
      return s;
    },
    remove(id) { const d = read(); d.sessions = d.sessions.filter((s) => s.id !== id); write(d); },
    clear() { write({ sessions: [], resume: read().resume }); },
    export: () => JSON.stringify(read(), null, 2),
  };
}

/** Progress summary across sessions (oldest → newest). */
export function progress(sessions, window = 5) {
  if (!sessions.length) return { count: 0, avgScore: 0, recentAvg: 0, firstAvg: 0, trend: 0, avgFillerRate: 0, best: null, byKind: {} };
  const avg = (arr, f) => (arr.length ? arr.reduce((a, s) => a + f(s), 0) / arr.length : 0);
  const recent = sessions.slice(-window), first = sessions.slice(0, window);
  const byKind = {};
  for (const s of sessions) (byKind[s.kind] ??= []).push(s.metrics.score);
  return {
    count: sessions.length,
    avgScore: Math.round(avg(sessions, (s) => s.metrics.score)),
    recentAvg: Math.round(avg(recent, (s) => s.metrics.score)),
    firstAvg: Math.round(avg(first, (s) => s.metrics.score)),
    trend: Math.round(avg(recent, (s) => s.metrics.score) - avg(first, (s) => s.metrics.score)),
    avgFillerRate: +avg(sessions, (s) => s.metrics.fillerRate).toFixed(2),
    best: sessions.reduce((b, s) => (!b || s.metrics.score > b.metrics.score ? s : b), null),
    byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, Math.round(v.reduce((a, b) => a + b, 0) / v.length)])),
  };
}
