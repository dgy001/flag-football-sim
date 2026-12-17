// Shared by the preview, batch simulator and scan worker. The page can swap
// formations while a worker holds an independent snapshot of its own field.
globalThis.makeAnalysis = function (E, C, currentPlayers) {
  const { YM, MY, solveBall } = E;
  const sharedScratch = E.createSimScratch();
  function predPos(p, t, codOvr = null) {
    const res = E.predPos(
      {
        x: p.x,
        y: p.y,
        maxSpeed: p.maxSpeed,
        ac: E.runningAcceleration(p.maxSpeed),
        cod: codOvr ?? p.cod,
        route: p.route,
      },
      t,
      C.w,
    );
    return { x: res.x * MY, y: res.y * MY };
  }

  function mkSim(o = {}) {
    const offPlayers = currentPlayers()
      .filter((p) => p.side === 'off')
      .map((p) => {
        const ms = Math.max(4, p.maxSpeed + (o.oSpd || 0));
        const cod = Math.min(1, p.cod + (o.oCod || 0));
        return { id: p.id, x: p.x, y: p.y, rt: p.route.map((q) => [q.x, q.y]), s: ms, c: cod, r: p.react };
      });
    const defPlayers = currentPlayers()
      .filter((p) => p.side === 'def')
      .map((p) => {
        const ms = Math.max(4, p.maxSpeed + (o.dSpd || 0));
        const rea = Math.max(0.07, p.react + (o.dRea || 0));
        const flg = Math.min(1.0, p.flag + (o.dFlg || 0));
        return {
          id: p.id,
          x: p.x,
          y: p.y,
          role: p.role,
          mt: p.mt,
          lev: p.lev,
          zx: p.zx,
          zy: p.zy,
          zr: p.zr,
          rt: p.route.map((q) => [q.x, q.y]),
          s: ms,
          c: p.cod,
          r: rea,
          f: flg,
        };
      });
    const tgt = o.tgt ?? C.tgt;
    const type = o.type ?? C.type;
    const tt = o.tt ?? C.tt;
    const ap = o.ap ?? C.ap;
    return E.createSim({
      play: C.play,
      def: C.def,
      los: C.los,
      w: C.w,
      ez: C.ez,
      customOff: { type, tgt, tt, ap, baseW: C.w, baseLos: C.los, players: offPlayers },
      customDef: { def: C.def, baseW: C.w, baseLos: C.los, players: defPlayers },
      type,
      tgt,
      tt,
      ap,
      useCustomAp: true,
      dual: !!o.dual,
      sec: o.sec,
      secT: o.secT ?? tt + 0.32,
      secAp: o.secAp ?? null,
      qbS: o.qbS ?? C.qbS,
      acc: o.acc ?? C.acc,
      spr: o.spr ?? C.spr,
      eye: o.eye ?? C.eye,
      press: o.press !== undefined ? o.press : C.press,
      pSc: o.pSc !== undefined ? o.pSc : C.press ? 1 : 0,
      geo: o.geo !== undefined ? o.geo : C.geo,
      seed: o.seed,
      jit: o.jit,
      sync: !!o.sync,
      hl: !!o.hl,
      scratch: o.hl ? sharedScratch : null,
      startLive: true,
      rulesMode: 'yfl',
      enforceNoRun: false,
      liveIntReturn: false,
      rosterPreset: C.rosterPreset || 'dec6',
      wrSkillOverride: o.wrSkillOverride,
    });
  }

  function stepSim(s) {
    E.stepSim(s);
  }

  function createDriveRng(seed = 1337) {
    let st = seed >>> 0 || 1;
    return () => {
      let t = (st += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ===================== SOLO BATCH MC (CRN + SITUATIONAL DRIVE + FAILURE BREAKDOWN) =====================
  function runBatch(N, opts) {
    let td = 0,
      comp = 0,
      inc = 0,
      ints = 0,
      intLane = 0,
      intCatch = 0,
      sack = 0,
      pbu = 0,
      drop = 0,
      miss = 0,
      badHandoff = 0,
      yds = 0,
      cSum = 0,
      cCnt = 0,
      firstDown = 0;
    const trials = new Array(N);
    const seedBase = opts.seedBase || 20261;
    for (let i = 0; i < N; i++) {
      const s = mkSim({ ...opts, hl: true, jit: true, seed: seedBase + i });
      while (!s.done) stepSim(s);
      const y =
        s.out === 'INC' || s.out === 'INT' || s.out === 'PEN_OFF'
          ? 0
          : s.out === 'PEN_DEF'
            ? s.penYds || 5
            : s.yds;
      if (s.out === 'TD') {
        td++;
        comp++;
      } else if (s.out === 'FLAG' || s.out === 'OOB') comp++;
      else if (s.out === 'INC' || s.out === 'PEN_OFF') {
        inc++;
        if (s.failType === 'PBU') pbu++;
        else if (s.failType === 'DROP') drop++;
        else if (s.failType === 'BAD_HANDOFF') badHandoff++;
        else miss++;
      } else if (s.out === 'INT') {
        ints++;
        if (s.failType === 'INT_LANE') intLane++;
        else intCatch++;
      } else if (s.out === 'SACK') sack++;
      if (s.cYds !== null) {
        cSum += s.cYds;
        cCnt++;
      } else if (s.out === 'TD') {
        cSum += s.yds;
        cCnt++;
      }
      const newLos = C.los + y;
      if (s.out === 'TD' || (C.los < 30 && newLos >= 30) || (C.los >= 30 && y >= 7.5)) firstDown++;
      yds += y;
      trials[i] = { o: s.out, y };
    }
    // Honest situational drive simulation starting from current C.los using seeded CRN
    let midOK = 0,
      tdOK = 0;
    const M = 800;
    const drng = createDriveRng(98765);
    for (let d = 0; d < M; d++) {
      let pos = C.los,
        down = 1,
        gotMid = C.los >= 30;
      for (let k = 0; k < 8; k++) {
        const tr = trials[(drng() * N) | 0];
        if (tr.o === 'INT' || tr.o === 'TO') break;
        if (tr.o === 'TD' && pos >= C.los - 2) {
          if (!gotMid) midOK++;
          tdOK++;
          break;
        }
        if (tr.o !== 'INC') {
          pos += tr.o === 'TD' ? 60 - C.los : tr.y;
        }
        if (pos <= 0) break; // Safety
        if (pos >= 60) {
          if (!gotMid) midOK++;
          tdOK++;
          break;
        }
        if (!gotMid && pos >= 30) {
          gotMid = true;
          midOK++;
          down = 1;
          continue;
        }
        down++;
        if (down > 4) break;
      }
    }
    const avgY = yds / N,
      avgCY = cCnt ? cSum / cCnt : 0,
      intR = ints / N,
      sackR = sack / N,
      tdR = td / N,
      compR = comp / N;
    const pbuR = pbu / N,
      dropR = drop / N,
      missR = miss / N,
      badHandoffR = badHandoff / N,
      firstDownR = firstDown / N;
    const midR = midOK / M,
      drvTD = tdOK / M;
    const sitR = C.los < 30 ? midR : firstDownR;
    const score =
      sitR * 30 +
      drvTD * 44 +
      compR * 14 +
      Math.min(18, Math.max(-4, avgY)) * 0.9 -
      intR * 62 -
      sackR * 24 -
      badHandoffR * 40;
    return {
      N,
      avgY,
      avgCY,
      tdR,
      compR,
      incR: inc / N,
      intR,
      intLaneR: intLane / N,
      intCatchR: intCatch / N,
      sackR,
      pbuR,
      dropR,
      missR,
      badHandoffR,
      riskR: intR + sackR,
      firstDownR,
      midR,
      drvTD,
      score,
    };
  }

  function getApCands(tgt, t) {
    if (!C.autoAp) return [C.ap];
    const qb = currentPlayers().find((p) => p.id === 'QB'),
      pObj = currentPlayers().find((p) => p.id === tgt);
    if (!qb || !pObj) return [C.ap];
    let pd = { x: pObj.x, y: pObj.y },
      sol = solveBall(qb.x, qb.y, pd.x, pd.y, C.qbS, 2.8);
    for (let k = 0; k < 2; k++) {
      pd = predPos(pObj, t + sol.T);
      sol = solveBall(qb.x, qb.y, pd.x, pd.y, C.qbS, 2.8);
    }
    const minAp = E.minBulletApex(sol.dM, C.qbS);
    const raw = [minAp + 0.15, minAp + 0.85, Math.min(7.5, minAp + 1.85)].map(
      (a) => +Math.max(2.1, Math.min(7.5, a)).toFixed(1),
    );
    return [...new Set(raw)];
  }

  function probePocketTime(extra = {}) {
    const nProbe = 30;
    const sackTimes = [];
    for (let i = 0; i < nProbe; i++) {
      const s = mkSim({
        ...extra,
        type: 'pass',
        tgt: C.tgt,
        tt: 6.5,
        ap: 2.8,
        hl: true,
        jit: true,
        seed: 88001 + i,
      });
      while (!s.done) stepSim(s);
      if (s.out === 'SACK') sackTimes.push(s.t);
    }
    sackTimes.sort((a, b) => a - b);
    const sackRate = sackTimes.length / nProbe;
    const sackP25 = sackTimes.length ? sackTimes[Math.floor(sackTimes.length * 0.25)] : null;
    const sackMed = sackTimes.length ? sackTimes[Math.floor(sackTimes.length * 0.5)] : null;
    const grid = [];
    if (sackRate > 0.25 && sackMed !== null) {
      const maxT = Math.max(1.35, Math.min(3.4, sackMed + 0.45));
      const startT = sackP25 && sackP25 < 1.25 ? 0.6 : 0.75;
      for (let t = startT; t <= maxT + 0.01; t += 0.2) grid.push(+t.toFixed(2));
    } else {
      grid.push(0.8, 1.05, 1.3, 1.55, 1.85, 2.15, 2.5, 2.85, 3.2);
    }
    return { sackRate, sackP25, sackMed, grid };
  }

  function checkRunFeasibility() {
    const qb = currentPlayers().find((p) => p.id === 'QB'),
      rb = currentPlayers().find((p) => p.id === 'RB');
    if (!qb || !rb) return { ok: false, bestT: 0.65, minDist: 99 };
    const s = mkSim({ type: 'run', tgt: 'RB', tt: 5.0, hl: true, jit: false, seed: 1 });
    let minDist = 99,
      bestT = 0.65;
    const ly = C.los * YM;
    for (let k = 0; k < 45 && !s.done; k++) {
      stepSim(s);
      if (s.t >= 0.3 && s.t <= 1.2) {
        const qbE = s.ents[s.qbI],
          rbE = s.ents[s.tgI];
        if (qbE && rbE && rbE.y <= ly + 0.25 && qbE.y <= ly + 0.25) {
          const d = Math.hypot(rbE.x - qbE.x, rbE.y - qbE.y);
          if (d < minDist) {
            minDist = d;
            bestT = +s.t.toFixed(2);
          }
        }
      }
    }
    return { ok: minDist <= 2.4, bestT, minDist };
  }

  function findBestTargetParams(tgt, type, extra = {}, fast = false, pocket = null) {
    const nS = fast ? 18 : 24;
    if (type === 'run') {
      const feas = checkRunFeasibility();
      if (!feas.ok)
        return { tt: 0.7, ap: C.ap, curve: [], winStart: 0.7, winEnd: 0.7, winWidth: 0, infeasibleRun: true };
      const cands = C.autoT
        ? [
            Math.max(0.4, +(feas.bestT - 0.15).toFixed(2)),
            feas.bestT,
            Math.min(1.15, +(feas.bestT + 0.15).toFixed(2)),
          ]
        : [Math.min(C.tt, 0.95)];
      const uniq = [...new Set(cands)];
      let bestT = uniq[0],
        bestS = -1e9;
      const curve = [];
      for (const t of uniq) {
        const st = runBatch(nS, { ...extra, tgt, type, tt: t, ap: C.ap, seedBase: 31001 });
        curve.push({ t, ap: C.ap, st });
        if (st.score > bestS) {
          bestS = st.score;
          bestT = t;
        }
      }
      return {
        tt: bestT,
        ap: C.ap,
        curve,
        winStart: bestT,
        winEnd: bestT,
        winWidth: 0.2,
        infeasibleRun: false,
      };
    }
    const pk = pocket || probePocketTime(extra);
    const tCands = C.autoT
      ? fast
        ? pk.grid.filter((_, idx) => idx % 2 === 0 || idx === pk.grid.length - 1)
        : pk.grid
      : [C.tt];
    let bestT = tCands[0],
      bestAp = C.ap,
      bestS = -1e9;
    const curve = [];
    for (const t of tCands) {
      const aps = getApCands(tgt, t);
      let rowBest = null;
      for (const ap of aps) {
        const st = runBatch(nS, { ...extra, tgt, type, tt: t, ap, seedBase: 41001 });
        if (!rowBest || st.score > rowBest.st.score) rowBest = { t, ap, st };
      }
      curve.push(rowBest);
      if (rowBest.st.score > bestS) {
        bestS = rowBest.st.score;
        bestT = t;
        bestAp = rowBest.ap;
      }
    }
    if (C.autoT && !fast) {
      for (const dt of [-0.08, 0.08]) {
        const t = +(bestT + dt).toFixed(2);
        if (t >= 0.55) {
          const st = runBatch(32, { ...extra, tgt, type, tt: t, ap: bestAp, seedBase: 51001 });
          if (st.score > bestS) {
            bestS = st.score;
            bestT = t;
          }
        }
      }
    }
    // Golden open-window width calculation
    let peakIdx = 0;
    for (let i = 1; i < curve.length; i++) if (curve[i].st.score > curve[peakIdx].st.score) peakIdx = i;
    const thr = curve.length ? curve[peakIdx].st.score * 0.82 : 0;
    let wL = peakIdx,
      wR = peakIdx;
    while (wL > 0 && curve[wL - 1].st.score >= thr && curve[wL - 1].st.riskR <= 0.24) wL--;
    while (wR < curve.length - 1 && curve[wR + 1].st.score >= thr && curve[wR + 1].st.riskR <= 0.24) wR++;
    const winStart = curve[wL]?.t ?? bestT,
      winEnd = curve[wR]?.t ?? bestT;
    return {
      tt: bestT,
      ap: bestAp,
      curve,
      winStart,
      winEnd,
      winWidth: +(winEnd - winStart).toFixed(2),
      infeasibleRun: false,
    };
  }

  async function scan(N, progress) {
    const players = currentPlayers();
    const pocket = probePocketTime();
    const opts = [
      ...players
        .filter((p) => p.side === 'off' && p.id !== 'QB')
        .map((p) => ({ id: p.id, type: 'pass', lbl: p.id + ' 接球' })),
      { id: 'RB', type: 'run', lbl: 'RB 交递跑球' },
    ];
    const rows = [];
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i];
      const opt = findBestTargetParams(o.id, o.type, {}, false, pocket);
      if (opt.infeasibleRun) {
        rows.push({
          ...o,
          tt: opt.tt,
          ap: opt.ap,
          curve: [],
          winStart: opt.tt,
          winEnd: opt.tt,
          winWidth: 0,
          infeasibleRun: true,
          st: {
            N: 0,
            avgY: 0,
            avgCY: 0,
            tdR: 0,
            compR: 0,
            incR: 1,
            intR: 0,
            intLaneR: 0,
            intCatchR: 0,
            sackR: 0,
            pbuR: 0,
            dropR: 0,
            missR: 0,
            badHandoffR: 1,
            riskR: 0,
            firstDownR: 0,
            midR: 0,
            drvTD: 0,
            score: -999,
          },
          rankScore: -999,
          isDual: false,
        });
      } else {
        const st = runBatch(N, { tgt: o.id, type: o.type, tt: opt.tt, ap: opt.ap, seedBase: 61001 });
        const rankScore = st.score + Math.min(6, opt.winWidth * 8);
        rows.push({
          ...o,
          tt: opt.tt,
          ap: opt.ap,
          curve: opt.curve,
          winStart: opt.winStart,
          winEnd: opt.winEnd,
          winWidth: opt.winWidth,
          infeasibleRun: false,
          st,
          rankScore,
          isDual: false,
        });
      }
      await progress(i + 1, opts.length + 1);
    }
    rows.sort((a, b) => b.rankScore - a.rankScore);

    const passRows = rows.filter((r) => r.type === 'pass');
    let dualRow = null,
      dualBeat = false;
    if (passRows.length >= 2) {
      const r1 = passRows[0];
      const secCands = passRows
        .slice(1)
        .sort((a, b) => b.st.compR - b.st.riskR * 2.5 - (a.st.compR - a.st.riskR * 2.5))
        .slice(0, 2);
      for (const r2 of secCands) {
        // Pick Read 2's best open timestamp >= r1.tt + 0.26 (respecting pocket rush time!)
        const minSecT = r1.tt + 0.26;
        const validPts = (r2.curve || []).filter((c) => c.t >= minSecT);
        let bestR2Pt = validPts.length ? validPts.reduce((a, b) => (b.st.score > a.st.score ? b : a)) : null;
        const secT = bestR2Pt ? bestR2Pt.t : +(r1.tt + 0.34).toFixed(2);
        const secAp = bestR2Pt ? bestR2Pt.ap : r2.ap;
        const stD = runBatch(N, {
          type: 'pass',
          tgt: r1.id,
          tt: r1.tt,
          ap: r1.ap,
          dual: true,
          sec: r2.id,
          secT,
          secAp,
          seedBase: 61001,
        });
        const dRank = stD.score + Math.min(6, r1.winWidth * 6);
        if (!dualRow || dRank > dualRow.rankScore)
          dualRow = { r1, r2, secT, secAp, st: stD, rankScore: dRank, isDual: true };
      }
      if (dualRow && dualRow.st.score > r1.st.score) dualBeat = true;
    }

    await progress(opts.length + 1, opts.length + 1);
    return { pocket, rows, passRows, dualRow, dualBeat };
  }
  async function playbook(book, progress) {
    const results = [];

    const total = book.reduce((n, item) => n + item.defenses.length, 0);
    let done = 0;
    for (const { pk, pName, offD, defenses } of book) {
      let sumMid = 0,
        sumTD = 0,
        sumY = 0,
        sumRisk = 0,
        sumScore = 0,
        bestInfo = '',
        recommendation = null;
      for (const dList of defenses) {
        const suitePlayers = [...offD.offs, ...dList];
        const { probePocketTime, findBestTargetParams, runBatch } = makeAnalysis(
          E,
          { ...C, play: pk },
          () => suitePlayers,
        );
        const pocket = probePocketTime();
        const cands =
          offD.type === 'run'
            ? [{ id: 'RB', type: 'run' }]
            : offD.offs.filter((o) => o.id !== 'QB').map((o) => ({ id: o.id, type: 'pass' }));
        let top = null;
        for (const cd of cands) {
          const opt = findBestTargetParams(cd.id, cd.type, {}, true, pocket);
          if (opt.infeasibleRun) continue;
          const st = runBatch(140, { tgt: cd.id, type: cd.type, tt: opt.tt, ap: opt.ap, seedBase: 71001 });
          if (!top || st.score > top.st.score) top = { ...cd, tt: opt.tt, ap: opt.ap, st };
        }
        if (!top)
          top = {
            id: 'WR1',
            type: 'pass',
            tt: 1.0,
            ap: 2.6,
            st: runBatch(140, { tgt: 'WR1', type: 'pass', tt: 1.0, ap: 2.6, seedBase: 71001 }),
          };
        sumMid += C.los < 30 ? top.st.midR : top.st.firstDownR;
        sumTD += top.st.drvTD;
        sumY += top.st.avgY;
        sumRisk += top.st.riskR;
        sumScore += top.st.score;
        await progress(++done, total);
        if (!recommendation) recommendation = { id: top.id, type: top.type, tt: top.tt, ap: top.ap };
        if (!bestInfo)
          bestInfo = `${top.id}${top.type === 'run' ? '(跑)' : '(' + top.tt.toFixed(1) + 's/' + top.ap.toFixed(1) + 'm)'}`;
      }
      const nD = defenses.length;
      results.push({
        pk,
        pName,
        midR: sumMid / nD,
        drvTD: sumTD / nD,
        avgY: sumY / nD,
        riskR: sumRisk / nD,
        score: sumScore / nD,
        bestInfo,
        recommendation,
      });
    }
    return results;
  }

  async function training(mode, progress) {
    const N = 350;
    let bT = C.tt,
      bAp = C.ap;
    if (C.autoT) {
      const opt = findBestTargetParams(C.tgt, C.type, {}, false);
      bT = opt.tt;
      bAp = opt.ap;
    }
    const baseOpts = {
      type: C.type,
      tgt: C.tgt,
      tt: bT,
      ap: bAp,
      dual: C.dual,
      sec: C.sec,
      secT: C.secT,
      secAp: C.secAp,
      seedBase: 81001,
    };
    const base = runBatch(N, baseOpts);

    const items =
      mode === 'off'
        ? [
            {
              name: '🎯 练中短传准度与落点 (准度+12%,散布-0.4m)',
              hard: false,
              o: { acc: Math.min(0.96, C.acc + 0.12), spr: Math.max(0.2, C.spr - 0.4) },
            },
            { name: '🏹 练低平快弹道控制 (弧线压至 2.4m)', hard: false, o: { ap: 2.4 } },
            {
              name: '👀 练QB眼神欺骗 (不死盯目标,读眼-0.20s)',
              hard: false,
              o: { eye: Math.max(0.04, C.eye - 0.2) },
            },
            { name: '⏱️ 练开球齐步与节拍 (起跑同步+减少抖动)', hard: false, o: { sync: true } },
            { name: '⚡ 练急停沉重心切角 (接球手敏捷+0.12)', hard: false, o: { oCod: 0.12 } },
            { name: '🦶 练抗冲传快速垫步 (冲传压迫影响减60%)', hard: false, o: { pSc: C.press ? 0.4 : 0 } },
            { name: '💪 练绝对扔球臂力 (球速 +1.5 m/s)', hard: false, o: { qbS: Math.min(26, C.qbS + 1.5) } },
            { name: '🧬 [极难练对照] 全员纯绝对跑速 +0.4 m/s', hard: true, o: { oSpd: 0.4 } },
          ]
        : [
            { name: '🖐️ 练封角度双手拔旗 (全队拔旗率 +18%)', hard: false, o: { dFlg: 0.18 } },
            {
              name: '👁️ 练读QB眼神与协同预判 (读眼+0.20s,反应-0.05s)',
              hard: false,
              o: { eye: Math.min(0.6, C.eye + 0.2), dRea: -0.05 },
            },
            { name: '⚡ 练跟防脚步与反应 (防守反应快 0.07s)', hard: false, o: { dRea: -0.07 } },
            { name: '🧬 [极难练对照] 防守全员纯跑速 +0.4 m/s', hard: true, o: { dSpd: 0.4 } },
          ];

    const out = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i],
        st = runBatch(N, { ...baseOpts, ...it.o });
      const dMid =
        (C.los < 30 ? st.midR - base.midR : st.firstDownR - base.firstDownR) *
        100 *
        (mode === 'off' ? 1 : -1);
      const dTD = (st.drvTD - base.drvTD) * 100 * (mode === 'off' ? 1 : -1);
      const dY = (st.avgY - base.avgY) * (mode === 'off' ? 1 : -1);
      const dRisk = (base.riskR - st.riskR) * 100 * (mode === 'off' ? 1 : -1);
      const impact = dMid * 0.7 + dTD * 1.1 + dRisk * 1.2 + Math.max(-5, Math.min(5, dY)) * 0.8;
      out.push({ ...it, st, dMid, dTD, dY, dRisk, impact });
      await progress(i + 1, items.length);
    }
    return { base, bT, bAp, out };
  }

  return {
    predPos,
    mkSim,
    stepSim,
    runBatch,
    probePocketTime,
    findBestTargetParams,
    scan,
    playbook,
    training,
  };
};
