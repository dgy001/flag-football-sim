const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const net = require('node:net');

test('Every play and coverage finishes with finite coordinates, grades and a valid result', () => {
  let decisions = 0;
  for (const play of Object.keys(E.PLAY_NAMES))
    for (const def of Object.keys(E.DEF_NAMES)) {
      for (const los of [5, 20, 54]) {
        const s = E.createSim({
          play,
          def,
          los,
          ez: 10,
          seed: 149,
          readCoverage: true,
          startLive: true,
          rosterPreset: 'classmate',
        });
        assert.equal(new Set(s.ents.map((e) => e.id)).size, 14);
        for (let i = 0; i < 640 && !s.done; i++) E.stepSim(s);
        assert.ok(s.done && s.out && Number.isFinite(s.yds), play + ' ' + def);
        if (s.switched) decisions++;
        const frame = E.getSnapshot(s);
        assert.ok(frame.b.every(Number.isFinite));
        for (const e of frame.e) assert.ok(e.slice(1).every(Number.isFinite));
        const win = E.computeGrades(s).bestMissedWindow;
        if (win) assert.ok(win.t <= (s.throwTime ?? s.t) + 1e-6);
      }
    }
  assert.ok(decisions > 0);
});
test('Drill criteria reject late releases, missed catches and touchdowns conceded near the end zone', () => {
  const s = {
    throwTime: 1.5,
    cYds: 3.8,
    qbLookOffTime: 0.45,
    caughtBy: 'WR2',
    humanSet: new Set(['WR2']),
    out: 'FLAG',
    yds: 4,
  };
  const won = (name, patch) => E.drillPassed(name, { ...s, ...patch });
  for (const name of ['qb_read', 'look_off', 'wr_academy', 'def_pursuit']) assert.equal(won(name), true);
  assert.equal(won('qb_read', { throwTime: 1.52, yds: 22 }), false);
  assert.equal(won('qb_read', { cYds: null }), false);
  assert.equal(won('look_off', { qbLookOffTime: 0.44 }), false);
  assert.equal(won('wr_academy', { caughtBy: 'RB' }), false);
  assert.equal(won('def_pursuit', { out: 'TD', yds: 1 }), false);
});
test('Alternate routes reproduce the original pocket up to release without changing the source', () => {
  const trial = {
    config: { humanSlots: ['QB'], play: 'mesh', def: 'double_blitz', seed: 1964 },
    inputs: Array.from({ length: 56 }, (_, i) => ({
      yaw: i / 100,
      lookYaw: i / 110,
      right: 0.4,
      fwd: 0,
      cut: i === 20,
    })),
  };
  const before = JSON.stringify(trial);
  const a = E.comparePass(trial, 1, 'WR1'),
    b = E.comparePass(trial, 1, 'WR3', true);
  assert.deepEqual(a.frames.slice(0, 51), b.frames.slice(0, 51));
  assert.notDeepEqual(a.frames[51].b, b.frames[51].b);
  assert.deepEqual(a, E.comparePass(trial, 1, 'WR1'));
  assert.equal(JSON.stringify(trial), before);
  assert.equal(b.target, 'WR3');
  assert.equal(E.comparePass(trial, 10, 'C').time.toFixed(2), '1.10');
});
test('Default drill keeps the scripted target', () => {
  const s = E.createSim({ play: 'y_cross', def: 'cover2', seed: 10, startLive: true });
  for (let i = 0; !s.done && i < 500; i++) E.stepSim(s);
  assert.equal(s.passTarget, 'C');
  assert.equal(s.switched, false);
});

async function newServer(t) {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  await once(probe, 'close');
  const proc = spawn(process.execPath, [require.resolve('../server.js'), '--local'], {
    env: { ...process.env, PORT: String(port), PUBLIC_TUNNEL: '0', FLAG_MATCH_SAVE: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => proc.kill());
  await once(proc.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  return 'http://127.0.0.1:' + port;
}
async function join(t, base, room, id, onField = true) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws3d');
  t.after(() => ws.close());
  const packets = [];
  ws.onmessage = (e) => packets.push(JSON.parse(e.data));
  await once(ws, 'open');
  const send = (type, args = {}) => ws.send(JSON.stringify({ type, ...args }));
  async function wait(type, filter = () => true) {
    const end = Date.now() + 14000;
    while (Date.now() < end) {
      const i = packets.findIndex((x) => x.type === type && filter(x));
      if (i >= 0) return packets.splice(0, i + 1).at(-1);
      await delay(10);
    }
    throw Error('Timeout ' + type + ' ' + room);
  }
  send('JOIN', { room, preferredSlot: id, name: id, fetchReplay: true, onField });
  const welcome = await wait('FPS_WELCOME');
  return { send, wait, welcome };
}
test(
  'LAN lifecycle, solo comparison parity, occupied slots, swapping and AI-controlled coach play',
  { timeout: 45000 },
  async (t) => {
    const base = await newServer(t);
    const info = await (await fetch(base + '/api/info')).json();
    assert.equal(info.localOnly, true);
    const a = await join(t, base, 'PRACTICE', 'QB');
    const b = await join(t, base, 'PRACTICE', 'WR1', false);
    b.send('CLAIM_SLOT', { slot: 'QB' });
    await b.wait('FPS_ERROR');
    a.send('CONFIG', { speed: 0.75, rosterPreset: 'balanced' });
    await a.wait('FPS_STATE', (s) => s.speed === 0.75);
    a.send('ENTER_3D');
    a.send('INPUT', { seq: 1, fwd: 0, yaw: 0.2, right: 0.1 });
    a.send('HIKE');
    const start = Date.now();
    await a.wait('FPS_SNAP', (p) => !p.preSnap && p.snap.t >= 0.8);
    assert.ok(Date.now() - start >= 950);
    a.send('INPUT', { quickTgt: 'WR3', seq: 2, yaw: 0.2 });
    const end = await a.wait('FPS_PLAY_END');
    assert.equal(end.result.target, 'WR3');
    assert.ok(end.result.canCompare);
    const url = base + '/api/3d/replay?room=PRACTICE&id=' + end.state.replayId;
    const trial = await (await fetch(url + '&trial=1')).json();
    const frames = await (await fetch(url)).json();
    const again = E.comparePass(trial, end.grades.qbTime, 'WR3');
    const release = Math.round(end.grades.qbTime / E.DT) + 1;
    assert.deepEqual(again.frames[release].b, frames[release].b);
    assert.deepEqual(again.frames[release].e, frames[release].e);
    assert.equal(again.out, end.result.out);
    a.send('NEXT_SNAP');
    await a.wait('FPS_STATE', (s) => s.phase === 'PRE_SNAP');
    a.send('SWAP_TEAMS');
    const swapped = await a.wait('FPS_SLOT_SET');
    const state = await a.wait('FPS_STATE', (s) => s.slots.def.includes(swapped.slot));
    assert.equal(state.occupants[swapped.slot], 'QB');
    a.send('CONFIG', { mode: 'match' });
    const match = await a.wait('FPS_STATE', (s) => s.mode === 'match');
    assert.equal(match.speed, 1);
    assert.equal(match.los, 5);
    assert.equal(match.occupants[swapped.slot], 'QB');
    const coach = await join(t, base, 'COACH', 'SPEC');
    assert.equal(coach.welcome.slot, 'SPEC');
    coach.send('HIKE');
    const ai = await coach.wait('FPS_PLAY_END');
    assert.ok(ai.grades.qbTime > 0);
    assert.ok(!ai.result.canCompare);
  },
);

test('Lab uses the in-game roster, honors sample counts and preserves the drawn play', async () => {
  require('../js/analysis.js');
  const C = {
    play: 'y_cross',
    def: 'user_custom',
    w: 30,
    ez: 10,
    los: 20,
    tgt: 'C',
    type: 'pass',
    tt: 1.1,
    ap: 2.6,
    rosterPreset: 'classmate',
    qbS: 21.6,
    acc: 0.84,
    eye: 0.18,
    spr: 0.75,
    press: true,
    geo: true,
    autoT: false,
    autoAp: false,
  };
  const offs = E.getOffData(C.play, C.w, C.los, C.ez).offs;
  const defs = E.getDefData(C.def, C.w, C.los, C.ez, C.tgt, offs);
  const players = [...offs, ...defs].map((p) => {
    const stats = E.ROSTER_PRESETS[C.rosterPreset][p.side];
    return {
      ...p,
      maxSpeed: p.id === 'QB' ? 6.2 : stats.s,
      react: p.id === 'QB' ? 0.18 : stats.r,
      cod: p.id === 'QB' ? 0.78 : stats.c,
      flag: stats.f ?? 0.65,
      route: p.rt,
    };
  });
  const before = JSON.stringify(players);
  const analysis = globalThis.makeAnalysis(E, C, () => players);
  const stats = (s) => s.ents.map((p) => [p.id, p.ms, p.rea, p.wrSkill, p.cod, p.flg]);
  assert.deepEqual(
    stats(analysis.mkSim({ seed: 47 })),
    stats(E.createSim({ ...C, startLive: true, seed: 47 })),
  );
  const progress = [];
  const scan = await analysis.scan(50, (completed, total) => progress.push(completed / total));
  assert.equal(progress.length, 8);
  assert.equal(progress.at(-1), 1);
  assert.equal(scan.passRows.length, 6);
  for (const row of scan.passRows) {
    assert.equal(row.st.N, 50);
    assert.equal(row.curve[0].st.N, 24);
    assert.ok(Number.isFinite(row.st.score));
  }
  assert.equal(scan.dualRow.st.N, 50);
  const book = [
    {
      pk: C.play,
      pName: 'Single',
      offD: { type: 'pass', offs: players.filter((p) => p.side === 'off') },
      defenses: [players.filter((p) => p.side === 'def')],
    },
  ];
  const [result] = await analysis.playbook(book, () => {});
  assert.ok(offs.some((p) => p.id === result.recommendation.id));
  assert.equal(JSON.stringify(players), before);
});
