const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const tactics = import('../js/huddle2d.js');

const paths = {
  footwork: 'side dash duck glance',
  aim: 'target assistThrow freeMode freeThrow',
  quick: 'snap throw',
  look: 'look throw',
  pass: 'fake lob',
  catch: 'route catch sprint',
  pull: 'chase pull',
  run: 'handoff return lateral',
  moves: 'jab cut jumpPass jump juke spin divePass dive',
  block: 'interceptPass int swatPass swat reRush lunge',
  match: 'mid goal',
};

test('Every course has a unique entry and all field exercises have a test', async () => {
  const { units, unitMap } = await tactics;
  assert.equal(units.flatMap(([, list]) => list).length, unitMap.size);
  for (const [key] of units[1][1]) assert.ok(paths[key], key);
});

for (const [course, path] of Object.entries(paths)) {
  test('Practice plays use actual game outcomes for ' + course, async () => {
    const { skillScenario } = await tactics;
    const practice = skillScenario(E, course);
    assert.equal(practice.initial.t, 0);
    for (const key of path.split(' ')) {
      const { frames, sim, ok } = practice.doMove(key);
      assert.ok(ok, key + ' ' + sim.txt);
      assert.ok(frames.length > 0);
      assert.deepEqual(frames.at(-1), E.getSnapshot(sim));
      switch (key) {
        case 'mid':
          assert.ok(sim.ents[sim.b.car].y >= 30 * E.YM);
          break;
        case 'goal':
          assert.equal(sim.out, 'TD');
          break;
        case 'pull':
        case 'lunge':
          assert.equal(sim.out, 'SACK');
          break;
        case 'int':
          assert.equal(sim.out, 'INT');
          break;
        case 'swat':
          assert.ok(sim.b.tipped);
          break;
        case 'jump':
        case 'dive':
        case 'lob':
          assert.equal(sim.caughtBy, 'C');
          break;
        case 'return':
          assert.ok(sim.qbUnlockedRun);
          break;
        case 'lateral':
          assert.equal(sim.ents[sim.b.car].id, 'RB');
          break;
      }
    }
    if (course === 'catch') assert.ok(E.drillPassed('wr_academy', practice.sim));
  });
}
