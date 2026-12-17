const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

test('Changing the pass target changes the outcome with the same starting formation', () => {
  const open = E.passExample('C');
  const guarded = E.passExample('WR1');
  assert.deepEqual(open.frames[0], guarded.frames[0]);
  for (const { frames, receiver } of [open, guarded]) {
    const last = frames.at(-1);
    const index = last.e.findIndex((e) => e[0] === receiver);
    assert.ok(frames.some((f) => f.b[0] === 1));
    assert.equal(last.b[1], index);
    assert.equal(last.b[0], 0);
    // The dead-ball event is resolved before the next clock tick.
    assert.ok(frames.slice(1, -1).every((f, i) => frames[i].t < f.t));
    assert.ok(last.t >= frames.at(-2).t);
  }
  assert.equal(open.out, 'TD');
  assert.ok(open.frames.at(-1).b[3] >= E.FLEN * E.YM);
  assert.equal(guarded.out, 'FLAG');
  assert.ok(guarded.frames.at(-1).b[3] < E.FLEN * E.YM);
  assert.deepEqual(E.passExample('WR1'), guarded);
  assert.throws(() => E.passExample('CB1'), RangeError);
});
