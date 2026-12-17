const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

test('The first drive freezes on a live 7v7 play, with all six receivers available', () => {
  const d = E.finalTwelve();
  assert.equal(E.FLEN - d.config.los, 12);
  assert.equal(d.down, 1);
  assert.equal(d.slots.def.length, 7);
  assert.equal(d.slots.off.length, 7);
  assert.ok(d.pause > 0 && d.pause < d.last);
  assert.ok(d.frames.every((f) => f.b[0] === 0 && f.e[f.b[1]][0] === 'QB'));
  for (const id of d.slots.off.filter((id) => id !== 'QB')) {
    const p = d.pass(d.pause, id);
    assert.deepEqual(p.film.slice(0, d.pause + 1), d.frames.slice(0, d.pause + 1));
    assert.equal(p.film[d.pause + 1].b[0], 1);
    assert.ok(p.out);
  }
  for (const [tick, id] of [
    [-1, 'WR1'],
    [d.last + 1, 'WR1'],
    [0.5, 'WR1'],
    [3, 'QB'],
    [4, 'RUSH'],
  ])
    assert.throws(() => d.pass(tick, id), RangeError);
});

test('Every scrubber position allows the ball to be released, even with late pressure', () => {
  const d = E.finalTwelve();
  for (let i = 0; i <= d.last; i++) {
    const p = d.pass(i, 'WR1');
    assert.equal(p.film[i + 1].b[0], 1, 'step ' + i);
    assert.notEqual(p.out, 'SACK');
    assert.ok(p.out && Number.isFinite(p.spot));
  }
  for (const def of ['cover1', 'cover2', 'bracket', 'cover3_match']) {
    const down = E.finalTwelve({ los: 59, down: 4, def });
    assert.equal(down.pass(down.last, 'WR2').film[down.last + 1].b[0], 1);
  }
});

test('A short completion advances the spot. A different receiver or release time cannot change the original', () => {
  const d = E.finalTwelve();
  const p = d.pass(d.pause, 'WR1');
  assert.equal(p.grab, 'CON1');
  assert.equal(p.gain, 5);
  assert.equal(p.ended, false);
  const copy = structuredClone(p);
  const alt = d.pass(d.pause, 'WR2');
  assert.ok(alt.scoring && alt.ended);
  assert.equal(alt.spot, E.FLEN);
  const early = d.pass(35, 'WR1');
  assert.equal(early.out, 'INC');
  assert.equal(early.gain, 0);
  assert.equal(early.next.down, 2);
  assert.deepEqual(p, copy);
  assert.deepEqual(d.pass(d.pause, 'WR1'), copy);
  const next = E.finalTwelve(p.next);
  assert.equal(next.config.los, 53);
  assert.equal(next.down, 2);
  assert.ok(next.pass(next.pause, 'WR2').scoring);
});

test('An interception and an unsuccessful fourth down both end the drive', () => {
  const d = E.finalTwelve();
  const intercepted = d.pass(d.pause, 'C');
  assert.ok(intercepted.lost && intercepted.ended);
  assert.ok(d.slots.def.includes(intercepted.steal));
  const last = E.finalTwelve({ down: 4 });
  const short = last.pass(last.pause, 'WR1');
  assert.ok(short.ended && !short.scoring && !short.lost);
});

test('A changed route is previewed, carried forward and reusable as a regular plan', () => {
  const original = E.finalTwelve();
  const route = structuredClone(original.plan.offPlan);
  const line = (plan) => plan.players.find((p) => p.id === 'WR2').rt;
  line(route)[1] = [15, 59];
  const edited = E.finalTwelve({ route });
  assert.deepEqual(line(edited.plan.offPlan)[1], [15, 59]);
  assert.notDeepEqual(line(original.plan.offPlan), line(route));
  assert.notDeepEqual(edited.frames.at(-1).e, original.frames.at(-1).e);
  const p = edited.pass(edited.pause, 'WR1');
  const next = E.finalTwelve(p.next);
  assert.deepEqual(line(next.plan.offPlan)[1], [15, 59 + p.gain]);
  const sim = E.createSim({ ...edited.config, customDef: edited.plan.defPlan });
  assert.equal(sim.ents.length, 14);
});

test('Switching roles reuses the release tick, waits for the player and rewards reading deep coverage', () => {
  const d = E.finalTwelve();
  function play(id, slot, pick) {
    const r = d.switchSide(id, d.pause, slot);
    const seen = [];
    for (let i = 0; i < 1000 && r.stage !== 'done'; i++) {
      if (r.stage !== 'motion') {
        const n = r.frames.length;
        r.step();
        assert.equal(r.frames.length, n);
        seen.push(r.stage);
        r.resume(r.stage === 'ready' ? pick : r.stage === 'contest' ? 'intercept' : 'observe');
      }
      r.step();
    }
    assert.equal(r.stage, 'done');
    assert.equal(Math.round(r.sim.throwTime / E.DT), d.pause);
    return { r, seen };
  }
  for (const id of ['WR1', 'WR2', 'WR3', 'WR4']) {
    const { r, seen } = play(id, id);
    assert.ok(seen.includes('catch') && seen.includes('drive'));
    assert.equal(r.sim.caughtBy, id);
    assert.deepEqual(r.frames.slice(0, d.pause + 1), d.frames.slice(0, d.pause + 1));
  }
  const guard = d.guardFor('WR2');
  const near = play('WR2', guard, 'near');
  const deep = play('WR2', guard, 'deep');
  assert.equal(near.r.sim.out, 'TD');
  assert.ok(deep.seen.includes('contest'));
  assert.equal(deep.r.sim.interceptedBy, guard);
});

test('A different defense can reverse the near and deep choices', () => {
  const d = E.finalTwelve({ seed: 6 });
  assert.equal(d.config.def, 'iron_wall');
  assert.ok(d.pass(d.pause, 'WR1').scoring);
  assert.ok(d.pass(d.pause, 'WR2').lost);
});
