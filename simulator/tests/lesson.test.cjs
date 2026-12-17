const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
test('First ball waits at every decision and uses a real reception, touchdown and sack', () => {
  const training = E.firstBall();
  const freeze = (phase) => {
    assert.equal(training.phase, phase);
    const old = E.getSnapshot(training.sim);
    for (let i = 0; i < 500; i++) training.step(false);
    assert.deepEqual(E.getSnapshot(training.sim), old);
  };
  const until = (phase, moving = false) => {
    for (let i = 0; i < 300 && training.phase !== phase; i++) training.step(moving);
    freeze(phase);
  };
  freeze('ready');
  training.act('snap');
  until('choose');
  training.act('WR1');
  freeze('choose');
  training.act('C');
  until('receive');
  assert.equal(training.sim.b.st, 1);
  training.act('catch');
  until('run');
  assert.equal(training.sim.caughtBy, 'C');
  for (let i = 0; i < 23; i++) training.step(true);
  freeze('run');
  until('scored', true);
  assert.equal(training.sim.out, 'TD');
  training.act('defend');
  freeze('chase');
  training.act('flag');
  freeze('chase');
  until('pull', true);
  assert.equal(training.sim.ents.at(-1).pullAttempts, 0);
  training.act('flag');
  freeze('complete');
  assert.equal(training.sim.out, 'SACK');
  assert.equal(training.sim.ents.at(-1).pullSuccess, true);
});

