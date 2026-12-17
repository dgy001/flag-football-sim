const E = require('../engine.js');
for (const readCoverage of [false, true]) {
  let n = 0,
    swaps = 0,
    comps = 0,
    ints = 0,
    yards = 0,
    th = 0,
    td = 0;
  for (const play of Object.keys(E.PLAY_NAMES).filter((k) => k !== 'sweep'))
    for (const def of Object.keys(E.DEF_NAMES))
      for (let seed = 1; seed <= 12; seed++) {
        const s = E.createSim({
          play,
          def,
          los: 20,
          w: 30,
          ez: 10,
          readCoverage,
          seed,
          rosterPreset: 'classmate',
          startLive: true,
        });
        while (!s.done) E.stepSim(s);
        n++;
        swaps += +s.switched;
        comps += +(s.cYds !== null);
        ints += +(s.out === 'INT');
        td += +(s.out === 'TD');
        th += +(s.throwTime !== null);
        yards += s.yds;
      }
  console.log({ readCoverage, n, swaps, comps, ints, td, th, yards: yards / n });
}
