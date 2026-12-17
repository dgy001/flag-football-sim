const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

function lineup(play = 'y_cross', def = 'user_custom', seed = 2) {
  const offLayout = E.buildOffLayout({ play }, 30, 20, 10);
  const defense = E.buildDefLayout({ def }, 30, 20, 10, offLayout.tgt, offLayout.offs);
  const slots = { off: offLayout.offs.map((p) => p.id), def: defense.map((p) => p.id) };
  return { w: 30, los: 20, ez: 10, play, def, seed, rosterPreset: 'classmate', slots, offLayout };
}
function waitForPlayer(g) {
  const state = E.getSnapshot(g.sim);
  const frames = g.frames.length;
  for (let i = 0; i < 500; i++) g.step();
  assert.deepEqual(E.getSnapshot(g.sim), state);
  assert.equal(g.frames.length, frames);
}
function playToDecision(g, action) {
  g.resume(action);
  for (let i = 0; i < 1000 && g.stage === 'motion'; i++) g.step();
  assert.notEqual(g.stage, 'motion');
  waitForPlayer(g);
  return g.stage;
}
test('The crossing play waits for the rusher before release, on release and at the catch point', () => {
  const g = E.pacedPractice(lineup(), 'RUSH');
  assert.equal(g.stage, 'ready');
  waitForPlayer(g);
  assert.equal(playToDecision(g), 'pressure');
  assert.ok(g.sim.t < 1.1);
  assert.equal(playToDecision(g), 'switch');
  assert.equal(g.focus, 'C');
  assert.equal(g.sim.b.st, 1);
  assert.equal(playToDecision(g), 'contest');
  assert.equal(g.sim.done, false);
  playToDecision(g, 'intercept');
  assert.ok(g.sim.ents.find((p) => p.id === 'RUSH').intCd > 0);
});
test('QB can catch their own pass, make a cut or leave the catch to a teammate', () => {
  const config = lineup();
  const initial = structuredClone(config);
  for (const observe of [false, true]) {
    const g = E.pacedPractice(config, 'QB');
    assert.equal(playToDecision(g), 'throw');
    assert.equal(playToDecision(g, 'UNKNOWN'), 'throw');
    assert.equal(playToDecision(g, 'WR3'), 'flight');
    const stage = playToDecision(g, observe ? 'observe' : undefined);
    assert.equal(g.me.id, observe ? 'QB' : 'WR3');
    if (!observe) {
      assert.equal(stage, 'catch');
      assert.equal(playToDecision(g), 'drive');
      const x = g.me.x;
      playToDecision(g, 'left');
      assert.ok(g.me.x < x);
    }
    for (let i = 0; g.stage !== 'done' && i < 24; i++) playToDecision(g, 'observe');
    assert.equal(g.stage, 'done');
    assert.equal(g.frames[0].t, 0);
    assert.deepEqual(g.frames.at(-1), E.getSnapshot(g.sim));
    assert.deepEqual(config, initial);
  }
});
test('Paced practice reaches an outcome in every built-in offense, defense and position', () => {
  for (const play of Object.keys(E.PLAY_NAMES))
    for (const def of Object.keys(E.DEF_NAMES)) {
      const config = lineup(play, def, 7);
      for (const slot of [...config.slots.off, ...config.slots.def]) {
        const g = E.pacedPractice(config, slot);
        for (let i = 0; i < 1700 && g.stage !== 'done'; i++) {
          if (g.stage !== 'motion') g.resume(g.stage === 'throw' ? 'WR2' : undefined);
          g.step();
        }
        assert.equal(g.stage, 'done', play + ' ' + def + ' ' + slot);
        assert.ok(g.sim.out);
        assert.ok(g.sim.ents.every((p) => Number.isFinite(p.x + p.y)));
      }
    }
});
