const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const m = E.competition;
const snap = (g, out, yds = 0, extra = {}) => m.resolve(g, { out, yds, t: 2, ...extra });
test('Four downs to midfield, reset once, failed fourth down and two independent timeout banks', () => {
  const g = m.fixture({ seconds: 120 });
  snap(g, 'FLAG', 10);
  assert.equal(g.down, 2);
  assert.equal(g.runoff, 14);
  m.advance(g, true);
  assert.deepEqual(g.timeouts, [1, 2]);
  assert.equal(g.time, 118);
  snap(g, 'FLAG', 15);
  m.advance(g);
  assert.equal(g.time, 102);
  assert.equal(g.down, 1);
  assert.equal(g.los, 30);
  assert(g.mid);
  for (let i = 1; i <= 4; i++) {
    assert.equal(g.down, i);
    snap(g, 'INC');
    m.advance(g);
  }
  assert.equal(g.pos, 1);
  assert.equal(g.los, 5);
  assert.equal(g.down, 1);
  assert(!g.mid);
  assert.equal(g.stats[0].first, 1);
  assert.equal(g.stats[0].yards, 25);
});
test('Conversion after the horn, halftime possession and clock, stops in last 30 seconds', () => {
  const g = m.fixture({ seconds: 30, first: 1 });
  snap(g, 'INC');
  assert.equal(g.runoff, 0);
  snap(g, 'OOB', 11);
  assert.equal(g.runoff, 0);
  g.time = 0.1;
  const h = snap(g, 'TD');
  assert.deepEqual(h.score, [0, 0]);
  assert.equal(g.time, 0);
  assert.equal(g.phase, 'choice');
  m.conversion(g, 2);
  assert.equal(g.los, 50);
  snap(g, 'TD');
  assert.equal(g.phase, 'half');
  assert.deepEqual(g.score, [0, 8]);
  m.advance(g);
  assert.equal(g.pos, 0);
  assert.equal(g.half, 2);
  assert.equal(g.time, 30);
  assert.deepEqual(g.timeouts, [2, 2]);
  snap(g, 'FLAG', 1);
  assert.equal(g.runoff, 9);
});
test('Safety, interception spot, six-point interception return, extra point and two-point defensive return', () => {
  const g = m.fixture({ seconds: 30 });
  snap(g, 'SACK', -6);
  assert.deepEqual(g.score, [0, 2]);
  assert.equal(g.pos, 1);
  snap(g, 'INT', 15);
  assert.equal(g.pos, 0);
  assert.equal(g.los, 40);
  assert(g.mid);
  snap(g, 'PICK6');
  assert.equal(g.pos, 1);
  assert.deepEqual(g.score, [0, 8]);
  m.conversion(g, 1);
  assert.equal(g.los, 55);
  snap(g, 'PICK6');
  assert.deepEqual(g.score, [2, 8]);
  assert.equal(g.pos, 0);
  assert.equal(g.stats[1].int, 1);
});
test('Defensive foul grants untimed down, offensive loss of down turns over', () => {
  const g = m.fixture({ seconds: 30 });
  g.down = 4;
  g.time = 1;
  snap(g, 'PEN_DEF', 5, { penYds: 5 });
  assert.equal(g.time, 0);
  assert.equal(g.los, 10);
  assert.equal(g.phase, 'ready');
  assert.equal(g.down, 4);
  snap(g, 'PEN_OFF', -5, { penYds: -5, penLossDown: true });
  assert.equal(g.pos, 1);
  assert.equal(g.phase, 'half');
  assert.equal(g.stats[0].penalties, 1);
  assert.equal(g.stats[1].penalties, 1);
});
test('Paired overtime possessions, three tied rounds at most', () => {
  for (const winner of [false, true]) {
    const g = m.fixture({ seconds: 1 });
    snap(g, 'INC');
    m.advance(g);
    snap(g, 'INC');
    assert.equal(g.phase, 'overtime');
    m.advance(g);
    assert.equal(g.los, 50);
    snap(g, winner ? 'TD' : 'INC');
    assert.equal(g.phase, 'ready');
    assert.equal(g.pos, 1);
    snap(g, 'INC');
    if (winner) assert.equal(g.phase, 'final');
    else {
      for (let n = 0; n < 2; n++) {
        m.advance(g);
        snap(g, 'INC');
        snap(g, 'INC');
      }
      assert.equal(g.tries, 6);
      assert.equal(g.phase, 'final');
    }
  }
});
test('All fourteen live athletes use their own physical attributes, custom routes, stagger and coverage', () => {
  const g = m.fixture({ seed: 12 });
  const t = g.teams[0];
  t.players[0].power = 27;
  t.players[1].s = 9;
  t.players[1].hands = 64;
  t.players[1].r = 275;
  g.teams[1].defOrder.reverse();
  const call = { ...m.calls(g), play: 'mesh', def: 'bracket', watch: 'WR1' };
  const plan = E.buildOffLayout(call, 30, 5, 10);
  call.customOff = {
    ...plan,
    baseLos: 5,
    baseW: 30,
    players: plan.offs.map((o) => ({ ...o, rt: o.rt.map((v) => [v.x, v.y]) })),
    delays: { WR1: 0.4 },
    tgt: 'WR1',
  };
  call.customOff.players.find((p) => p.id === 'WR1').rt = [[10, 7]];
  const s = m.prepare(m.config(g, call));
  assert.equal(s.qbS, 27);
  assert.equal(s.ents.length, 14);
  const a = s.ents.find((e) => e.id === 'WR1');
  assert.equal(a.person, t.players[1]);
  assert.equal(a.wrSkill, 0.64);
  assert.equal(a.rea, 0.275);
  assert(a.sd >= 0.4);
  assert(a.ms > 8.1);
  assert.equal(a.rt[0].x, 10 * E.YM);
  assert.equal(s.ents[7].person, g.teams[1].players[g.teams[1].defOrder[0]]);
  assert.equal(s.ents.filter((d) => d.id.startsWith('BRK') && s.ents[d.mtI] === a).length, 2);
  m.change(g, 0, 53);
  assert.notEqual(m.config(g, { play: 'sweep' }).play, 'sweep');
});
test('Coverage responds to repeated targets without seeing the new play', () => {
  const g = m.fixture({ seed: 17, difficulty: 'pro' });
  g.history = [1, 2, 3].map(() => ({ pos: 0, target: 'WR3', throwTime: 1.3, yards: 7 }));
  const call = m.calls(g);
  assert.equal(call.def, 'bracket');
  assert.equal(call.watch, 'WR3');
  assert(call.reason);
  g.off = 'quick_out_smash';
  assert.deepEqual(m.calls(g), call);
  g.difficulty = 'easy';
  assert.equal(m.calls(g).reason, '');
});
test('Game and all logged CPU snaps replay identically from the roster, seed and play calls', () => {
  const game = m.fixture({ seed: 4191, seconds: 60 });
  const saved = structuredClone(game);
  const a = m.autoplay(game),
    b = m.autoplay(saved);
  assert.deepEqual(a, b);
  assert.equal(a.phase, 'final');
  assert(a.history.length > 4);
  for (const row of JSON.parse(JSON.stringify(a.history))) {
    const s = m.run(m.config({ ...a, ...row }, row.call));
    assert.equal(s.seed, row.seed);
    assert.equal(s.t, row.duration);
    assert.equal(s.txt, row.detail);
    assert.equal(s.passTarget || null, row.target);
  }
});
test('Simulation worker uses matched seeds and is repeatable, including the ten-game series', () => {
  const code = require('node:fs').readFileSync(require.resolve('../js/scan-worker.js'), 'utf8');
  const context = {
    importScripts() {},
    FlagEngine: E,
    structuredClone,
    self: {},
    postMessage(d) {
      if (d.result) context.result = d.result;
    },
  };
  require('node:vm').runInNewContext(code, context);
  const opts = { seconds: 30, teams: m.squads().slice(0, 2) },
    call = { play: 'mesh', def: 'cover2' };
  const params = { opts, count: 12, line: 5, calls: [call, call], seed: 721 };
  context.fixtures(params);
  const a = context.result;
  assert.deepEqual(a[0], a[1]);
  context.fixtures(params);
  assert.deepEqual(a, context.result);
  context.fixtures({ ...params, series: true });
  assert.equal(context.result.length, 10);
  assert(context.result.every((r) => r.every(Number.isFinite)));
});

test('Counterfactual uses the same pre-release positions and human inputs without changing official results', () => {
  const g = m.fixture({ seed: 4351 });
  const call = { ...m.calls(g), play: 'mesh', def: 'cover2' },
    s = m.prepare(m.config(g, call));
  const log = [
    [0, ['QB', { yaw: 0, fwd: 0, right: -0.6 }]],
    [24, ['QB', { yaw: 0, fwd: 0, right: 0, quickTgt: 'WR2' }]],
    [25, null],
  ];
  let inp = null,
    i = 0;
  while (!s.done) {
    if (log[i]?.[0] === s.step) inp = log[i++][1];
    s.humanSet.clear();
    if (inp) s.humanSet.add(inp[0]);
    E.stepSim(s, inp ? { [inp[0]]: inp[1] } : {});
  }
  const row = m.resolve(g, s);
  Object.assign(row, { call, log });
  const copy = structuredClone(g);
  const orig = m.replay(g, row);
  assert.equal(orig.release, 24);
  assert.equal(orig.sim.txt, s.txt);
  const alt = m.replay(g, row, { target: 'WR3', step: 18, loft: true });
  assert.equal(alt.sim.passTarget, 'WR3');
  assert.deepEqual(alt.film.slice(0, 19), orig.film.slice(0, 19));
  assert.deepEqual(g, copy);
  assert.throws(() => m.replay(g, row, { target: 'WR2', step: 25 }));
});

test('Real difficulty keeps the same athletes, without changing existing difficulty presets', () => {
  const call = { play: 'mesh', def: 'cover2', seed: 731 };
  const prepare = (difficulty) => m.prepare(m.config(m.fixture({ difficulty }), call));
  const attributes = (s) => s.ents.map(({ id, ms, ac, cod, flg, wrSkill, rea, person }) =>
    ({ id, ms, ac, cod, flg, wrSkill, rea, person }));
  const real = prepare('real');
  assert.equal(real.realistic, true);
  for (const difficulty of ['easy', 'normal', 'pro', undefined]) {
    const s = prepare(difficulty);
    assert.equal(s.realistic, undefined);
    assert.equal(s.objective, undefined);
    assert.deepEqual(attributes(s), attributes(real));
  }
});

test('Real passes have the same dispersion for both QBs and lose precision in motion or under pressure', () => {
  function pass({ human = true, right = 0, press = false, difficulty = 'real' } = {}, accurate = false) {
    const g = m.fixture({ difficulty });
    const call = { play: 'mesh', def: 'cover2', seed: 4125, tgt: 'WR2', tt: 0 };
    const s = m.prepare(m.config(g, call));
    const qb = s.ents[s.qbI];
    qb.vx = right * 5;
    if (press) Object.assign(s.ents[7], { x: qb.x, y: qb.y + 1.6 });
    if (accurate) s.spr = 0;
    s.rng.gauss = () => 1;
    if (human) s.humanSet.add('QB');
    E.stepSim(s, human ? { QB: { yaw: 0, right, quickTgt: 'WR2' } } : {});
    assert.equal(s.passTarget, 'WR2');
    return s;
  }
  function error(opts) {
    const a = pass(opts).b, b = pass(opts, true).b;
    return Math.hypot(a.tx - b.tx, a.ty - b.ty);
  }
  const human = pass(), cpu = pass({ human: false });
  assert.deepEqual([human.b.tx, human.b.ty], [cpu.b.tx, cpu.b.ty]);
  assert.equal(human.release.moving, false);
  assert.equal(pass({ right: -1 }).release.fading, true);
  assert.equal(pass({ press: true }).qbPressuredAtThrow, true);
  assert(error() > error({ difficulty: 'normal' }));
  assert(error({ right: -1 }) > error());
  assert(error({ press: true }) > error());
});

test('Real QB sidesteps a closing rush, sets in a clear pocket and takes time to change reads', () => {
  const g = m.fixture({ difficulty: 'real' });
  const take = (def) => m.run(m.config(g, { seed: 12, play: 'verts', def, tt: 1.86 }));
  const rushed = take('double_blitz'), clear = take('iron_wall');
  assert(rushed.release.moving);
  assert(!clear.release.moving);
  const changed = [rushed, clear, take('cover2'), take('cover1')].find((s) => s.switched && s.release);
  assert(changed);
  assert(changed.throwTime >= changed.tt + changed.ents[changed.qbI].rea);
});

test('Real calls protect the sticks or the end zone using only the score, clock and previous plays', () => {
  const g = m.fixture({ seed: 17, difficulty: 'real' });
  Object.assign(g, { los: 27, down: 4 });
  assert.deepEqual(m.config(g).objective, { yards: 3, mustReach: true, lastChance: false });
  assert(['cover1', 'double_blitz'].includes(m.calls(g).def));
  g.history = [1, 2].map(() => ({ pos: 0, target: 'WR3', throwTime: 1.5, yards: 7 }));
  assert.equal(m.calls(g).def, 'bracket');
  Object.assign(g, { down: 1, half: 2, time: 4, score: [0, 6] });
  assert.deepEqual(m.config(g).objective, { yards: 33, mustReach: true, lastChance: true });
  const call = m.calls(g);
  assert(['verts', 'flood', 'y_cross', 'sail_trips'].includes(call.play));
  assert(['cover3_match', 'iron_wall', 'cover2'].includes(call.def));
  g.off = 'quick_out_smash';
  assert.deepEqual(m.calls(g), call);
  g.score = [6, 0];
  assert.equal(m.config(g).objective.lastChance, false);
  m.change(g, 1, 50);
  g.half = 3;
  assert.deepEqual(m.config(g).objective, { yards: 10, mustReach: true, lastChance: false });
});

test('Real game reproduces every saved snap including release, pressure and situational reads', () => {
  const game = m.autoplay(m.fixture({ seed: 4191, difficulty: 'real', seconds: 60 }));
  const saved = JSON.parse(JSON.stringify(game));
  assert.equal(saved.phase, 'final');
  assert(saved.history.some((row) => row.release?.yards > 0));
  for (const row of saved.history) {
    const { sim } = m.replay(saved, row);
    assert.equal(sim.txt, row.detail);
    assert.equal(sim.t, row.duration);
    assert.equal(sim.passTarget || null, row.target);
    assert.equal(sim.qbPressuredAtThrow, row.pressured);
    assert.deepEqual(sim.release, row.release);
  }
});
