importScripts('../engine.js', './analysis.js');
self.onmessage = async ({ data: { config, players, kind, params } }) => {
  try {
    if(kind==="fixture") return fixtures(params);
    const analysis = makeAnalysis(FlagEngine, config, () => players);
    const result = await analysis[kind](params, (done, total) => postMessage({ done, total }));
    postMessage({ result });
  } catch (error) {
    postMessage({ error: error.message });
  }
};

function fixtures({ game, series, opts, calls, line, count, seed }) {
  const m = FlagEngine.competition;
  if (game) return postMessage({ result: m.autoplay(game) });
  const result = series
    ? []
    : calls.map(() => ({ sum: 0, sq: 0, td: 0, comp: 0, passes: 0, pick: 0, goal: 0, lost: 0 }));
  const total = series ? 10 : count;
  for (let i = 0; i < total; i++) {
    const key = m.roll(seed, i);
    const g = m.fixture({ ...opts, seed: key, first: series ? i % 2 : 0 });
    if (series) result.push(m.autoplay(g).score);
    else {
      m.change(g, 0, line);
      calls.forEach((call, j) => {
        const r = result[j],
          s = m.run(m.config(g, { ...call, seed: key }));
        const h = m.resolve(structuredClone(g), s);
        r.sum += h.yards;
        r.sq += h.yards ** 2;
        r.td += +(h.out === 'TD');
        r.goal += +(line + h.yards >= 30);
        r.passes += +(s.throwTime !== null);
        r.comp += +(s.cYds != null && !s.intRet);
        r.pick += +['INT', 'PICK6'].includes(h.out);
        r.lost += +(h.yards < 0);
      });
    }
    if (series || i % 5 === 0) postMessage({ done: i + 1, total });
  }
  if (series) return postMessage({ result });
  const pct = (x, n = count) => (n ? ((100 * x) / n).toFixed(1) + '%' : '—');
  postMessage({
    result: result.map((r) => ({
      avg: (r.sum / count).toFixed(2),
      sd: Math.sqrt(Math.max(0, r.sq / count - (r.sum / count) ** 2)).toFixed(2),
      td: pct(r.td),
      goal: pct(r.goal),
      comp: pct(r.comp, r.passes),
      pick: pct(r.pick),
      lost: pct(r.lost),
    })),
  });
}
