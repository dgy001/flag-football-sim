// Shared 7v7 Flag Football 3D Physics, AI & First-Person Control Engine (Node.js + Browser)
(function (root) {
  'use strict';

  const YM = 0.9144, MY = 1 / YM, G = 9.81, KD = 0.088, DT = 0.02;
  const FLEN = 60, BLITZ = 7, DREACH = 2.45, H0 = 1.92, HC = 1.65, FPULL = 1.32;
  const CATCH_CORE_R = 0.55, CATCH_MAX_R = 0.94, CATCH_HUMAN_ACT_R = 1.02;
  const CATCH_MIN_Z = 0.35, CATCH_MAX_Z = 2.35, CATCH_ACT_MAX_Z = 2.65;
  const MAXT = 12.0, PASS_CLOCK = 7.0, MSTP = 640, MENT = 16;
  const PLAYER_R = 0.34;
  // Representative school roster, not measurements of individual students.
  // Estimated height (cm), vertical jump (cm), and alternating footfalls/min at 6 m/s.
  const schoolRoster = {
    QB:[175,40,233], C:[182,32,225], RB:[168,43,246], WR1:[185,46,228], WR2:[178,50,238], WR3:[172,39,240], WR4:[165,35,248],
    RUSH:[178,44,243], RSH1:[176,40,235], RSH2:[181,41,230], CON1:[180,36,226], CON2:[171,38,241], ROB:[176,43,236],
    LB1:[183,36,224], LB2:[174,40,232], NB:[170,39,242], NB1:[172,38,237], NB2:[167,41,245], CB1:[174,48,249],
    CB2:[179,44,234], CB3:[168,42,244], FS:[181,47,231], SS:[177,39,229], BRK1:[170,37,247], BRK2:[173,42,239]
  };
  function measurements(cm, jumpCm, stepsAtSix) {
    const height=cm/100, vertical=jumpCm/100, touch=height*1.28;
    return Object.freeze({height, vertical, touch, stepsAtSix, eye:height*.936, catchReach:touch-.12, jumpVelocity:Math.sqrt(2*G*vertical)});
  }
  const builds = Object.fromEntries(Object.entries(schoolRoster).map(([id,pair])=>[id,measurements(...pair)]));
  function playerBuild(id) { return builds[id] || builds.QB; }

  function runningAcceleration(speed) {
    return Math.min(6.5, Math.max(4.7, speed * .85));
  }

  function advanceJump(player, dt) {
    player.jumpT=Math.max(0,player.jumpT-dt);
    player.jumpCd=Math.max(0,player.jumpCd-dt);
    if (player.jumpZ<=0 && player.jumpVz===0) return;
    player.jumpZ += player.jumpVz*dt - .5*G*dt*dt;
    player.jumpVz -= G*dt;
    if (player.jumpZ<=0) {player.jumpZ=0;player.jumpVz=0;}
  }
  function takeOff(player) {
    const build=player.build || playerBuild(player.id);
    player.jumpVz=build.jumpVelocity;
    player.jumpT=2*player.jumpVz/G;
    player.jumpCd=player.jumpT+.36;
  }
  // The nearer the pass is to maximum height, the less arm span is left to reach sideways.
  function ballReach(player, distance=0, oneHand=false) {
    const build=player.build || playerBuild(player.id);
    const top=oneHand?build.touch:build.catchReach;
    const shoulder=build.height*.82;
    const arm=top-shoulder;
    const dive=player.diveT>0;
    const extension=Math.max(0,distance-(dive?.78:.22));
    if(extension>arm+.085) return -Infinity;
    const arc=Math.sqrt(Math.max(0,arm*arm-extension*extension));
    const drop=dive ? .60 : (player.crouch?.24:0);
    return shoulder+arc+(player.jumpZ||0)-drop;
  }
  function anticipateHighBall(player,ball,oneHand) {
    if(ball.st!==1 || player.jumpCd>0 || player.jumpZ>0 || player.jumpVz>0)return;
    const build=player.build, t=build.jumpVelocity/G;
    const f=(1-Math.exp(-KD*t))/KD;
    const z=ball.z+(ball.vz+G/KD)*f-G*t/KD;
    const dx=ball.x+ball.vx*f-player.x-player.vx*t;
    const dy=ball.y+ball.vy*f-player.y-player.vy*t;
    const reach=ballReach(player,Math.hypot(dx,dy),oneHand);
    if(z>reach-.03 && z<=reach+build.vertical && ball.vz-G*t<1)takeOff(player);
  }


  const PLAY_NAMES = {
    spot_bunch: '🔺 Spot三角',
    y_cross: '✈️ Y-Cross交叉',
    sail_trips: '⛵ Trips Sail',
    center_leak_drag: '🎯 中锋Drag',
    quick_out_smash: '⚡ Quick Smash',
    stick_quick: '📐 Quick Stick',
    rb_angle_cross: '🔀 RB Angle',
    flood: '🌊 强侧过载',
    mesh: '✖️ 交叉Mesh',
    verts: '🚀 四纵深',
    pa_slant: '🎭 假跑斜线',
    checkdown: '🩹 破铁壁短拉',
    sweep: '🏃 边路跑球',
    double_qb: '👯 双QB战术(YFL)'
  };

  const RULES_MODES = {
    yfl: '🏫 YFL 云谷联赛 7v7 (默认)',
    ifaf: '🌐 IFAF 国际标准 7v7'
  };

  const DEF_NAMES = {
    user_custom: '🎯 你的定制防线',
    iron_wall: '🧱 7人铁壁',
    cover3_match: '🕸️ Cover3转盯',
    double_blitz: '⚡ 双冲传',
    bracket: '🔒 双人包夹',
    cover2: '🛡️ Cover2',
    cover1: '🏃 Cover1盯人'
  };

  const DRILL_MODES = {
    scrimmage:   { label: '🏆 7v7 实战对抗',       reps: 0,  desc: '完整比赛或自由演练，攻防全员协同' },
    qb_read:     { label: '🎯 QB 1.5s 闪电读防',   reps: 10, desc: '每档随机隐藏防线，1.5 秒内出手并完成传球' },
    look_off:    { label: '👀 骗眼破 Robber 专项', reps: 10, desc: '专打对手三游弋防线，视线离开目标至少 0.45 秒再传成' },
    wr_academy:  { label: '🏃 新手跑线节拍学院',   reps: 10, desc: 'AI QB 按精准节拍出球，亲自完成接球并推进至少 4 码或达阵' },
    def_pursuit: { label: '🛡️ 防守盯防与拔旗训练', reps: 10, desc: '阻止达阵并将推进限制在 4 码以内' }
  };

  const ROSTER_PRESETS = {
    classmate: {
      label: '😅 真实同学 (半会不会·不爱回头/易脱手)',
      qbS: 21.6, acc: 0.84, spr: 0.75, eye: 0.18,
      off: { s: 6.68, c: 0.62, r: 0.36, wrSkill: 0.45 },
      def: { s: 9.50, c: 0.98, r: 0.08, f: 1.00 }
    },
    dec6: {
      label: '12/6实战 (稳健接球AI · 攻8s vs 防6s 100%拔旗)',
      qbS: 21.6, acc: 0.84, spr: 0.75, eye: 0.18,
      off: { s: 6.68, c: 0.62, r: 0.28, wrSkill: 1.0 },
      def: { s: 9.50, c: 0.98, r: 0.08, f: 1.00 }
    },
    balanced: {
      label: '均衡竞技 (攻防同速 7.0m/s / 75%拔旗)',
      qbS: 21.0, acc: 0.80, spr: 0.90, eye: 0.25,
      off: { s: 7.00, c: 0.82, r: 0.21, wrSkill: 1.0 },
      def: { s: 7.00, c: 0.82, r: 0.20, f: 0.75 }
    }
  };

  const cx = (x, w) => Math.max(1, Math.min(w - 1, x));
  const cy = (y, ez) => Math.max(-ez + 1, Math.min(FLEN + ez - 1, y));
  const isNoRunZone = (los, gotMid, rulesMode = 'yfl') => (
    rulesMode === 'yfl'
      ? (los >= FLEN - 7 && los < FLEN)
      : ((!gotMid && los >= 25 && los < 30) || (los >= 55 && los < 60))
  );

  const zD = (vz, t) => H0 + (vz / KD + G / (KD * KD)) * (1 - Math.exp(-KD * t)) - (G / KD) * t;
  const apD = vz => H0 + vz / KD - (G / (KD * KD)) * Math.log(1 + KD * vz / G);

  function _tFromVzExact(vz) {
    let lo = Math.log(1 + KD * Math.max(0, vz) / G) / KD, hi = lo + 6;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) * 0.5; zD(vz, m) > HC ? lo = m : hi = m; }
    return (lo + hi) * 0.5;
  }

  function _vzFromApExact(ap) {
    const t = Math.max(H0 + 0.08, ap);
    let lo = 0.2, hi = 30;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) * 0.5; apD(m) < t ? lo = m : hi = m; }
    return (lo + hi) * 0.5;
  }

  const LUT_N = 128;
  const AP_MIN = H0 + 0.04, AP_MAX = 11.5, AP_STEP = (AP_MAX - AP_MIN) / LUT_N;
  const VZ_LUT = new Float64Array(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) VZ_LUT[i] = _vzFromApExact(AP_MIN + i * AP_STEP);

  const VZ_MIN = 0.0, VZ_MAX = 26.0, VZ_STEP = (VZ_MAX - VZ_MIN) / LUT_N;
  const TVZ_LUT = new Float64Array(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) TVZ_LUT[i] = _tFromVzExact(VZ_MIN + i * VZ_STEP);

  function tFromVz(vz) {
    if (vz <= VZ_MIN || vz >= VZ_MAX) return _tFromVzExact(vz);
    const f = (vz - VZ_MIN) / VZ_STEP;
    const i = Math.min(LUT_N - 1, f | 0);
    return TVZ_LUT[i] + (TVZ_LUT[i + 1] - TVZ_LUT[i]) * (f - i);
  }

  function vzFromAp(ap) {
    const t = Math.max(AP_MIN, ap);
    if (t >= AP_MAX) return _vzFromApExact(t);
    const f = (t - AP_MIN) / AP_STEP;
    const i = Math.min(LUT_N - 1, f | 0);
    return VZ_LUT[i] + (VZ_LUT[i + 1] - VZ_LUT[i]) * (f - i);
  }

  function solveBall(x0, y0, tx, ty, vMax, ap) {
    const dist = Math.hypot((tx - x0) * YM, (ty - y0) * YM);
    if (dist < 0.4) return { ok: true, T: 0.15, vz: 0.6, ap: H0 + 0.1, vReq: 3, dM: dist, ax: tx, ay: ty };
    const vz = vzFromAp(ap), T = tFromVz(vz);
    const vx = (dist * KD) / Math.max(1e-4, 1 - Math.exp(-KD * T)), vReq = Math.hypot(vx, vz);
    if (vReq <= vMax) return { ok: true, T, vz, ap, vReq, dM: dist, ax: tx, ay: ty };
    let mR = 0, mS = null, bf = null, be = 1e9, pd = 0;
    for (let dg = 6; dg <= 64; dg += 2) {
      const a = dg * Math.PI / 180, vx2 = vMax * Math.cos(a), vz2 = vMax * Math.sin(a);
      const T2 = tFromVz(vz2), d2 = (vx2 / KD) * (1 - Math.exp(-KD * T2)), a2 = apD(vz2);
      if (d2 > mR) { mR = d2; mS = { T: T2, vz: vz2, ap: a2 }; }
      if ((pd <= dist && d2 >= dist) || (pd >= dist && d2 <= dist)) {
        const e = Math.abs(a2 - ap);
        if (e < be) { be = e; bf = { T: T2, vz: vz2, ap: a2 }; }
      }
      pd = d2;
    }
    if (dist > mR * 0.99 || !bf) {
      const r = Math.min(1, mR * 0.98 / dist);
      return { ok: false, why: 'range', T: mS.T, vz: mS.vz, ap: mS.ap, vReq, dM: dist, ax: x0 + (tx - x0) * r, ay: y0 + (ty - y0) * r };
    }
    return { ok: false, why: 'loft', T: bf.T, vz: bf.vz, ap: bf.ap, vReq, dM: dist, ax: tx, ay: ty };
  }

  function maxThrowRangeM(vMax) {
    let best = 0;
    for (let dg = 24; dg <= 46; dg += 2) {
      const a = dg * Math.PI / 180;
      const T = tFromVz(vMax * Math.sin(a));
      const r = (vMax * Math.cos(a) / KD) * (1 - Math.exp(-KD * T));
      if (r > best) best = r;
    }
    return best;
  }

  function solveLandingFromVel(sx, sy, sz, vx, vy, vz) {
    const zAt = t => sz + ((vz + G / KD) / KD) * (1 - Math.exp(-KD * t)) - (G / KD) * t;
    const tPeak = vz > 0 ? Math.log(1 + KD * vz / G) / KD : 0;
    let lo = tPeak, hi = tPeak + 5.0;
    const targetZ = Math.min(sz, HC);
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) * 0.5;
      zAt(m) > targetZ ? lo = m : hi = m;
    }
    const T = Math.max(0.12, (lo + hi) * 0.5);
    const f = (1 - Math.exp(-KD * T)) / KD;
    return { T, tx: sx + vx * f, ty: sy + vy * f };
  }

  function getOffData(k, W, L, ez = 12) {
    const m = W / 2, R = W - 2.2, RS = W - 7.5, LS = 7.5, LL = 2.2;
    const P = {
      spot_bunch: { t: 'pass', tg: 'WR2', tt: 1.25, ap: 2.4, a: [['QB', m, L - 4.2, []], ['RB', m, L - 6.4, [[m - 2.8, L - 5.2], [m - 7.0, L - 1.8]]], ['C', m, L - 0.3, [[m, L + 2.5], [m - 7.5, L + 3.5]]], ['WR4', 3.5, L - 0.3, [[3.5, L + 11.5], [11.5, L + 29.0]]], ['WR3', m + 4.8, L - 2.2, [[m + 4.8, L + 2.2], [W - 2.2, L + 3.8]]], ['WR2', m + 7.2, L - 0.3, [[m + 7.2, L + 7.0], [m + 6.5, L + 6.0]]], ['WR1', m + 9.8, L - 2.2, [[m + 10.4, L + 8.0], [W - 1.6, L + 19.5]]]] },
      flood: { t: 'pass', tg: 'WR2', tt: 1.8, ap: 3.5, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m - 3, L + 3.5], [m - 7, L + 5]]], ['RB', m + 2.8, L - 4.2, [[W - 4, L + 1], [R, L + 5.5]]], ['WR1', R, L - 0.5, [[R, L + 12], [R, L + 25]]], ['WR2', RS, L - 1, [[RS, L + 9.5], [R, L + 13.5]]], ['WR3', LS, L - 1, [[LS, L + 7], [m + 2, L + 15]]], ['WR4', LL, L - 0.5, [[LL, L + 9], [7, L + 15]]]] },
      mesh: { t: 'pass', tg: 'WR2', tt: 1.65, ap: 2.7, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m, L + 8.5], [m - 3, L + 12]]], ['RB', m - 3, L - 4.2, [[3.5, L + 1.5], [2.5, L + 9]]], ['WR1', R, L - 0.5, [[R, L + 11], [W - 6, L + 20]]], ['WR2', RS, L - 1, [[RS, L + 4.8], [6, L + 6.2], [2.5, L + 11]]], ['WR3', LS, L - 1, [[LS, L + 5.8], [W - 5, L + 7.2], [W - 2.5, L + 12]]], ['WR4', LL, L - 0.5, [[LL, L + 11], [6.5, L + 20]]]] },
      verts: { t: 'pass', tg: 'WR2', tt: 2.05, ap: 5.0, a: [['QB', m, L - 5, []], ['C', m, L - 0.3, [[m, L + 5], [m + 4.5, L + 6]]], ['RB', m - 3, L - 4.5, [[m - 5, L + 2], [3.5, L + 5]]], ['WR1', R, L - 0.5, [[R, L + 28]]], ['WR2', W - 8.5, L - 1, [[W - 8.5, L + 10], [W - 6.8, L + 26]]], ['WR3', 8.5, L - 1, [[8.5, L + 10], [6.8, L + 26]]], ['WR4', LL, L - 0.5, [[LL, L + 28]]]] },
      pa_slant: { t: 'pass', tg: 'WR1', tt: 1.4, ap: 2.6, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m - 2, L + 5], [m - 7, L + 8]]], ['RB', m - 2.5, L - 4.8, [[m + 2, L - 3.2], [W - 3.5, L + 2.5]]], ['WR1', R, L - 0.5, [[R, L + 4.8], [m + 1, L + 10.5], [m - 4, L + 17]]], ['WR2', RS, L - 1, [[RS, L + 9], [R, L + 15]]], ['WR3', LS, L - 1, [[LS, L + 8], [2.5, L + 8.5]]], ['WR4', LL, L - 0.5, [[LL, L + 5.5], [m - 2.5, L + 11.5]]]] },
      checkdown: { t: 'pass', tg: 'RB', tt: 1.2, ap: 2.5, a: [['QB', m, L - 4.2, []], ['C', m, L - 0.3, [[m, L + 6.5], [m - 3.5, L + 5.2]]], ['RB', m + 2.8, L - 4, [[W - 4.2, L + 1], [R, L + 5], [R, L + 16]]], ['WR1', R, L - 0.5, [[R, L + 16]]], ['WR2', RS, L - 1, [[RS, L + 8.5], [W - 9.5, L + 7]]], ['WR3', LS, L - 1, [[LS, L + 8.5], [LL, L + 11]]], ['WR4', LL, L - 0.5, [[LL, L + 16]]]] },
      sweep: { t: 'run', tg: 'RB', tt: 0.7, ap: 2.6, a: [['QB', m, L - 3.8, []], ['C', m, L - 0.3, [[m - 4, L + 7], [5, L + 11]]], ['RB', m - 3, L - 4.6, [[m + 1.5, L - 3.4], [W - 5.2, L - 1.2], [W - 2.4, L + 6], [W - 3, L + 22]]], ['WR1', R, L - 0.5, [[W - 6.5, L + 8], [m - 1, L + 15]]], ['WR2', RS, L - 1, [[m, L + 9], [6, L + 15]]], ['WR3', LS, L - 1, [[LS, L + 12]]], ['WR4', LL, L - 0.5, [[LL, L + 18]]]] },
      y_cross: { t: 'pass', tg: 'C', tt: 1.10, ap: 2.6, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m, L + 5.0]]], ['RB', m + 2.8, L - 4.2, [[W - 4.0, L + 1.2], [R, L + 4.5]]], ['WR1', R, L - 0.5, [[R, L + 18.0]]], ['WR2', RS, L - 1.0, [[RS, L + 3.0], [m - 3.0, L + 4.2], [LL + 1.5, L + 5.5]]], ['WR3', LS, L - 1.0, [[LS, L + 7.5], [m + 3.0, L + 11.5], [R - 1.5, L + 15.0]]], ['WR4', LL, L - 0.5, [[LL, L + 9.0], [LL + 1.5, L + 8.5]]]] },
      sail_trips: { t: 'pass', tg: 'C', tt: 1.10, ap: 2.6, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m - 3.0, L + 4.0], [LS, L + 5.5]]], ['RB', m + 2.8, L - 4.2, [[W - 4.0, L + 1.2], [R, L + 3.5]]], ['WR1', R, L - 0.5, [[R, L + 18.0]]], ['WR2', W - 5.5, L - 1.0, [[W - 5.5, L + 9.0], [R, L + 12.0]]], ['WR3', W - 9.0, L - 1.0, [[W - 9.0, L + 15.0]]], ['WR4', LL, L - 0.5, [[LL, L + 3.0], [m + 2.0, L + 4.5], [W - 5.0, L + 6.0]]]] },
      center_leak_drag: { t: 'pass', tg: 'C', tt: 1.05, ap: 2.4, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m + 3.5, L + 2.5], [RS, L + 4.0], [R - 1.5, L + 5.0]]], ['RB', m - 2.8, L - 4.2, [[4.5, L + 1.5], [LL, L + 4.5]]], ['WR1', R, L - 0.5, [[R, L + 18.0]]], ['WR2', RS, L - 1.0, [[RS, L + 16.0]]], ['WR3', LS, L - 1.0, [[LS, L + 16.0]]], ['WR4', LL, L - 0.5, [[LL, L + 4.5], [m, L + 6.0], [R - 2.0, L + 7.5]]]] },
      quick_out_smash: { t: 'pass', tg: 'C', tt: 1.05, ap: 2.5, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m, L + 4.5]]], ['RB', m - 2.5, L - 4.2, [[4.5, L + 1.5], [LL, L + 4.5]]], ['WR1', R, L - 0.5, [[R, L + 4.5], [W - 1.2, L + 5.0]]], ['WR2', RS, L - 1.0, [[RS, L + 8.0], [R, L + 13.0]]], ['WR3', LS, L - 1.0, [[LS, L + 8.0], [LL, L + 13.0]]], ['WR4', LL, L - 0.5, [[LL, L + 4.5], [1.2, L + 5.0]]]] },
      stick_quick: { t: 'pass', tg: 'WR2', tt: 1.05, ap: 2.5, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m - 1.5, L + 4.5]]], ['RB', m + 2.8, L - 4.2, [[W - 4.0, L + 1.2], [R, L + 3.5]]], ['WR1', R, L - 0.5, [[R, L + 16.0]]], ['WR2', RS, L - 1.0, [[RS, L + 5.5], [RS + 1.2, L + 5.5]]], ['WR3', LS, L - 1.0, [[LS, L + 4.5], [m - 1.0, L + 9.0]]], ['WR4', LL, L - 0.5, [[LL, L + 5.0]]]] },
      rb_angle_cross: { t: 'pass', tg: 'RB', tt: 1.30, ap: 2.6, a: [['QB', m, L - 4.5, []], ['C', m, L - 0.3, [[m - 4.0, L + 3.5], [LL + 2.0, L + 5.5]]], ['RB', m + 2.5, L - 4.5, [[m + 6.5, L + 1.5], [m + 6.5, L + 3.5], [m, L + 7.5]]], ['WR1', R, L - 0.5, [[R, L + 18.0]]], ['WR2', RS, L - 1.0, [[RS, L + 4.0], [m - 3.0, L + 5.5], [3.5, L + 8.0]]], ['WR3', LS, L - 1.0, [[LS, L + 16.0]]], ['WR4', LL, L - 0.5, [[LL, L + 18.0]]]] },
      double_qb: { t: 'pass', tg: 'WR2', tt: 1.35, ap: 2.8, a: [['QB', m - 2.2, L - 4.5, []], ['C', m, L - 0.3, [[m, L + 5.8]]], ['RB', m + 4.2, L - 5.2, [[m + 5.2, L - 4.8]]], ['WR1', R, L - 0.5, [[R, L + 11.0], [m + 2.0, L + 22.0]]], ['WR2', RS, L - 1.0, [[RS, L + 8.0], [R, L + 14.0]]], ['WR3', LS, L - 1.0, [[LS, L + 6.0], [m + 3.0, L + 9.5]]], ['WR4', LL, L - 0.5, [[LL, L + 18.0]]]] }
    };
    const pk = P[k] || P.y_cross;
    return {
      type: pk.t, tgt: pk.tg, tt: pk.tt, ap: pk.ap,
      offs: pk.a.map(q => ({
        id: q[0], side: 'off', x: cx(q[1], W), y: cy(q[2], ez),
        rt: q[3].map(pt => ({ x: cx(pt[0], W), y: cy(pt[1], ez) }))
      }))
    };
  }

  function getDefData(k, W, L, ez = 12, tgt = 'WR2', offs = []) {
    const m = W / 2, b = L + BLITZ;
    const mk = (id, x, y, o = {}) => ({
      id, side: 'def', x: cx(x, W), y: cy(y, ez),
      role: o.role || 'man', mt: o.mt || 'WR1', lev: o.lev || 'neutral',
      zx: cx(o.zx ?? x, W), zy: cy(o.zy ?? (y + 4), ez), zr: o.zr ?? 8, rt: []
    });
    if (k === 'user_custom') return [
      mk('RUSH', m, b, { role: 'blitz' }),
      mk('CON1', W - 4.5, L + 4.5, { role: 'man', mt: 'WR1', lev: 'deep' }),
      mk('ROB', m + 3.8, L + 4.5, { role: 'zone', zx: m + 3.8, zy: L + 6.5, zr: 8.5 }),
      mk('CON2', 7.5, L + 5.0, { role: 'match', zx: 4.5, zy: L + 6.0, zr: 7.5 }),
      mk('CB1', W - 3.0, L + 9.5, { role: 'contain', zx: W - 2.0, zy: L + 9.5, zr: 10.0 }),
      mk('FS', m + 0.5, L + 16.8, { role: 'robber', zx: m + 2.5, zy: L + 14.0, zr: 11.0 }),
      mk('CB2', 2.5, L + 12.0, { role: 'robber', zx: 4.5, zy: L + 17.0, zr: 10.0 })
    ];
    if (k === 'iron_wall') return [
      mk('ROB', m, L + 6.5, { role: 'robber', zx: m, zy: L + 8, zr: 8.5 }),
      mk('CON1', W - 3.2, L + 3.5, { role: 'contain', zx: W - 3.5, zy: L + 4.5, zr: 6.5 }),
      mk('CON2', 3.2, L + 3.5, { role: 'contain', zx: 3.5, zy: L + 4.5, zr: 6.5 }),
      mk('LB1', W - 8, L + 8, { role: 'match', zx: W - 7.5, zy: L + 10, zr: 8 }),
      mk('LB2', 8, L + 8, { role: 'match', zx: 7.5, zy: L + 10, zr: 8 }),
      mk('SS', W * 0.72, L + 15.5, { role: 'match', zx: W * 0.74, zy: L + 18, zr: 11 }),
      mk('FS', W * 0.28, L + 15.5, { role: 'match', zx: W * 0.26, zy: L + 18, zr: 11 })
    ];
    if (k === 'cover3_match') return [
      mk('RUSH', m, b, { role: 'blitz' }),
      mk('CON1', W - 4, L + 4.5, { role: 'contain', zx: W - 4, zy: L + 6, zr: 7.5 }),
      mk('ROB', m, L + 7.5, { role: 'robber', zx: m, zy: L + 9, zr: 8.5 }),
      mk('CON2', 4, L + 4.5, { role: 'contain', zx: 4, zy: L + 6, zr: 7.5 }),
      mk('CB1', W - 3.5, L + 12.5, { role: 'match', zx: W - 4.2, zy: L + 17, zr: 10 }),
      mk('FS', m, L + 15.5, { role: 'zone', zx: m, zy: L + 19.5, zr: 11 }),
      mk('CB2', 3.5, L + 12.5, { role: 'match', zx: 4.2, zy: L + 17, zr: 10 })
    ];
    if (k === 'double_blitz') return [
      mk('RSH1', m + 3, b, { role: 'blitz' }), mk('RSH2', m - 3, b, { role: 'blitz' }),
      mk('CB1', W - 2.5, L + 2.5, { role: 'man', mt: 'WR1', lev: 'press' }),
      mk('NB1', W - 7.5, L + 3.5, { role: 'man', mt: 'WR2', lev: 'inside' }),
      mk('NB2', 7.5, L + 3.5, { role: 'man', mt: 'WR3', lev: 'inside' }),
      mk('CB2', 2.5, L + 2.5, { role: 'man', mt: 'WR4', lev: 'press' }),
      mk('FS', m, L + 14, { role: 'robber', zx: m, zy: L + 14.5, zr: 12 })
    ];
    if (k === 'bracket') {
      const to = offs.find(o => o.id === tgt) || { x: W - 7.5 };
      return [
        mk('RUSH', m, b, { role: 'blitz' }),
        mk('BRK1', to.x, L + 2.5, { role: 'man', mt: tgt, lev: 'inside' }),
        mk('BRK2', to.x, L + 12.5, { role: 'man', mt: tgt, lev: 'deep' }),
        mk('CON1', W - 3, L + 5.5, { role: 'zone', zx: W - 4, zy: L + 8.5, zr: 8.5 }),
        mk('ROB', m, L + 7.5, { role: 'robber', zx: m, zy: L + 9, zr: 8.5 }),
        mk('CB2', 4, L + 6, { role: 'match', zx: 5, zy: L + 10, zr: 9 }),
        mk('FS', W * 0.35, L + 16, { role: 'zone', zx: W * 0.35, zy: L + 19, zr: 12 })
      ];
    }
    if (k === 'cover2') return [
      mk('RUSH', m, b, { role: 'blitz' }),
      mk('CON1', W - 3.2, L + 4.5, { role: 'contain', zx: W - 4, zy: L + 6.5, zr: 7.5 }),
      mk('CON2', 3.2, L + 4.5, { role: 'contain', zx: 4, zy: L + 6.5, zr: 7.5 }),
      mk('LB1', m + 4, L + 7, { role: 'zone', zx: m + 4.5, zy: L + 9, zr: 8 }),
      mk('ROB', m - 3.5, L + 7, { role: 'robber', zx: m - 3, zy: L + 9, zr: 8.5 }),
      mk('SS', W * 0.72, L + 14.5, { role: 'zone', zx: W * 0.73, zy: L + 18, zr: 11.5 }),
      mk('FS', W * 0.28, L + 14.5, { role: 'zone', zx: W * 0.27, zy: L + 18, zr: 11.5 })
    ];
    return [
      mk('RUSH', m, b, { role: 'blitz' }),
      mk('CB1', W - 2.5, L + 3.5, { role: 'man', mt: 'WR1', lev: 'outside' }),
      mk('NB', W - 7.5, L + 4, { role: 'man', mt: 'WR2', lev: 'inside' }),
      mk('LB1', m + 2.5, L + 5, { role: 'man', mt: 'RB' }),
      mk('CB3', 2.5, L + 3.5, { role: 'man', mt: 'WR4', lev: 'outside' }),
      mk('CB2', 7.5, L + 4, { role: 'man', mt: 'WR3', lev: 'inside' }),
      mk('FS', m, L + 15, { role: 'robber', zx: m, zy: L + 16, zr: 12 })
    ];
  }

  function buildOffLayout(cfg = {}, W = 30, L = 20, ez = 12) {
    const cOff = cfg.customOff;
    if (cOff && Array.isArray(cOff.players) && cOff.players.length) {
      const baseW = Number(cOff.baseW) || W;
      const baseLos = Number.isFinite(Number(cOff.baseLos)) ? Number(cOff.baseLos) : L;
      const rW = W / baseW;
      const dL = L - baseLos;
      const offs = cOff.players.map(o => ({
        id: o.id,
        side: 'off',
        x: cx((Number(o.x) || 0) * rW, W),
        y: cy((Number(o.y) || 0) + dL, ez),
        rt: (o.rt || []).map(pt => ({ x: cx((Number(pt[0]) || 0) * rW, W), y: cy((Number(pt[1]) || 0) + dL, ez) })),
        s: typeof o.s === 'number' ? o.s : undefined,
        c: typeof o.c === 'number' ? o.c : undefined,
        r: typeof o.r === 'number' ? o.r : undefined
      }));
      return {
        type: cOff.type || 'pass',
        tgt: cOff.tgt || 'WR2',
        tt: Number(cOff.tt) || 1.2,
        ap: Number(cOff.ap) || 2.6,
        offs
      };
    }
    return getOffData(cfg.play || 'y_cross', W, L, ez);
  }

  function buildDefLayout(cfg = {}, W = 30, L = 20, ez = 12, tgt = 'WR2', offs = []) {
    const cDef = cfg.customDef;
    if (cDef && Array.isArray(cDef.players) && cDef.players.length) {
      const baseW = Number(cDef.baseW) || W;
      const baseLos = Number.isFinite(Number(cDef.baseLos)) ? Number(cDef.baseLos) : L;
      const rW = W / baseW;
      const dL = L - baseLos;
      return cDef.players.map(d => ({
        id: d.id,
        side: 'def',
        x: cx((Number(d.x) || 0) * rW, W),
        y: cy((Number(d.y) || 0) + dL, ez),
        role: d.role || 'man',
        mt: d.mt || 'WR1',
        lev: d.lev || 'neutral',
        zx: cx((Number(d.zx ?? d.x) || 0) * rW, W),
        zy: cy((Number(d.zy ?? d.y) || 0) + dL, ez),
        zr: Number(d.zr) || 8,
        rt: (d.rt || []).map(pt => ({ x: cx((Number(pt[0]) || 0) * rW, W), y: cy((Number(pt[1]) || 0) + dL, ez) })),
        s: typeof d.s === 'number' ? d.s : undefined,
        c: typeof d.c === 'number' ? d.c : undefined,
        r: typeof d.r === 'number' ? d.r : undefined,
        f: typeof d.f === 'number' ? d.f : undefined
      }));
    }
    return getDefData(cfg.def || 'user_custom', W, L, ez, tgt, offs);
  }

  function routeContinuesUpfield(rt, sy) {
    if (!rt || !rt.length) return false;
    const last = rt[rt.length - 1], prev = rt.length >= 2 ? rt[rt.length - 2] : { x: last.x, y: sy };
    const dx = last.x - prev.x, dy = last.y - prev.y;
    return dy > Math.abs(dx) * 0.75 && (last.y - sy) > 10 * YM;
  }

  function steer(vx, vy, dx, dy, ms, ac, cod) {
    const d = Math.hypot(dx, dy);
    if (d < 0.05) {
      const sp = Math.hypot(vx, vy), ns = Math.max(0, sp - ac * 1.6 * DT);
      return sp > 1e-4 ? [vx / sp * ns, vy / sp * ns] : [0, 0];
    }
    const ux = dx / d, uy = dy / d, dvx = ux * ms - vx, dvy = uy * ms - vy;
    const dv = Math.hypot(dvx, dvy), sp = Math.hypot(vx, vy);
    let md = ac * DT;
    if (sp > 1 && (vx * ux + vy * uy) / sp < 0.7) md = ac * (0.55 + 0.95 * cod) * DT;
    let nvx = dv <= md ? ux * ms : vx + dvx / dv * md;
    let nvy = dv <= md ? uy * ms : vy + dvy / dv * md;
    const ns = Math.hypot(nvx, nvy);
    if (ns > ms) { nvx = nvx / ns * ms; nvy = nvy / ns * ms; }
    return [nvx, nvy];
  }

  /** Kinematic arrival, breakdown deceleration & target velocity-matching steering for intelligent defenders. */
  function steerSmart(x, y, vx, vy, gx, gy, tvx, tvy, maxSpd, ac, cod, breakDist = 2.4, isBreakdown = false) {
    const dx = gx - x, dy = gy - y;
    const d = Math.hypot(dx, dy);
    const brakeDec = (ac * (1.32 + 0.36 * cod)) * (isBreakdown ? 1.2 : 1.0);
    const sprintAc = ac * 1.05;

    let desVx = 0, desVy = 0;
    const tSpd = Math.hypot(tvx, tvy);
    const matchW = Math.max(0, Math.min(1, 1 - d / (breakDist + 1.4)));

    if (d < 0.04) {
      desVx = tvx * matchW;
      desVy = tvy * matchW;
    } else {
      const ux = dx / d, uy = dy / d;
      const vClose = d < breakDist ? Math.min(maxSpd, Math.sqrt(2 * brakeDec * d) + 0.25) : maxSpd;
      desVx = ux * vClose + tvx * matchW;
      desVy = uy * vClose + tvy * matchW;
    }
    const desSpd = Math.hypot(desVx, desVy);
    if (desSpd > maxSpd && desSpd > 1e-4) {
      desVx = (desVx / desSpd) * maxSpd;
      desVy = (desVy / desSpd) * maxSpd;
    }

    const curSpd = Math.hypot(vx, vy);
    const dvx = desVx - vx, dvy = desVy - vy, dv = Math.hypot(dvx, dvy);
    if (dv < 1e-4) return [desVx, desVy];
    const dot = (curSpd > 0.4 && desSpd > 0.2) ? (vx * desVx + vy * desVy) / (curSpd * desSpd) : 1;
    const isSlowing = (dot < 0.55) || (Math.min(maxSpd, desSpd) < curSpd - 0.15) || isBreakdown;
    const maxDv = (isSlowing ? brakeDec : sprintAc) * DT;

    let nvx = dv <= maxDv ? desVx : vx + (dvx / dv) * maxDv;
    let nvy = dv <= maxDv ? desVy : vy + (dvy / dv) * maxDv;
    const ns = Math.hypot(nvx, nvy);
    if (ns > maxSpd && ns > 1e-4) { nvx = (nvx / ns) * maxSpd; nvy = (nvy / ns) * maxSpd; }
    if (d < 0.08 && tSpd < 0.25 && ns < 0.25) return [0, 0];
    return [nvx, nvy];
  }

  function stepWP(e, fwM, up) {
    const r = e.rt;
    if (e.wi < r.length && Math.hypot(r[e.wi].x - e.x, r[e.wi].y - e.y) < 0.58) {
      const ps = Math.hypot(e.vx, e.vy);
      e.wi++;
      if (e.wi < r.length && ps > 0.5) {
        const nx = r[e.wi].x - e.x, ny = r[e.wi].y - e.y, nd = Math.hypot(nx, ny);
        if (nd > 0.01) {
          const dot = Math.max(-1, Math.min(1, (e.vx * nx + e.vy * ny) / (ps * nd)));
          const kp = Math.max(0.1, 1 - (1 - e.cod) * (Math.acos(dot) / Math.PI) - 0.52 * (1 - dot) * 0.5);
          e.vx = nx / nd * ps * kp; e.vy = ny / nd * ps * kp;
        }
      }
    }
    let tx, ty;
    if (e.wi < r.length) { tx = r[e.wi].x; ty = r[e.wi].y; }
    else if (up && e.cont) { tx = Math.max(1.2, Math.min(fwM - 1.2, e.x)); ty = e.y + 10; }
    else if (r.length) { const lst = r[r.length - 1]; tx = lst.x; ty = lst.y; }
    else { tx = e.x; ty = e.y; }
    const [nvx, nvy] = steer(e.vx, e.vy, tx - e.x, ty - e.y, e.ms, e.ac, e.cod);
    e.vx = nvx; e.vy = nvy; e.x += nvx * DT; e.y += nvy * DT;
  }

  function predPos(e, t, w = 30) {
    const rt = e.rt || e.route.map(q => ({ x: q.x * YM, y: q.y * YM }));
    const sy = e.sy !== undefined ? e.sy : e.y * YM;
    const simE = {
      x: e.sy !== undefined ? e.x : e.x * YM, y: sy, vx: e.vx || 0, vy: e.vy || 0,
      wi: e.wi || 0, ms: e.ms || e.maxSpeed, ac: e.ac || 6.5, cod: e.cod,
      rt, cont: routeContinuesUpfield(rt, sy)
    };
    const st = Math.max(0, Math.round(t / DT)), fw = w * YM;
    for (let i = 0; i < st; i++) stepWP(simE, fw, true);
    return { x: simE.x, y: simE.y };
  }

  function createRng(seed) {
    let st = (Number(seed) >>> 0) || 1;
    const next = () => {
      let t = (st += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => {
      let u = 0, v = 0;
      while (!u) u = next();
      while (!v) v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v);
    };
    return { next, gauss };
  }

  function predPosFromState(e, dtSec, w = 30, isHuman = false) {
    const dt = Math.max(0, dtSec);
    if (isHuman || !e.rt || !e.rt.length) {
      const fw = w * YM;
      return {
        x: Math.max(0.8, Math.min(fw - 0.8, e.x + (e.vx || 0) * dt * 0.88)),
        y: e.y + (e.vy || 0) * dt * 0.88
      };
    }
    const simE = {
      x: e.x, y: e.y, vx: e.vx || 0, vy: e.vy || 0,
      wi: e.wi || 0, ms: e.ms || 6.68, ac: e.ac || 6.5, cod: e.cod || 0.7,
      rt: e.rt, cont: e.cont ?? routeContinuesUpfield(e.rt, e.sy ?? e.y)
    };
    const st = Math.max(0, Math.round(dt / DT)), fw = w * YM;
    for (let i = 0; i < st; i++) stepWP(simE, fw, true);
    return { x: simE.x, y: simE.y };
  }

  function minBulletApex(dM, vMax = 21.6) {
    const dist = Math.max(0, Number(dM) || 0);
    const vB = Math.max(12.0, vMax * 0.96);
    const t0 = tFromVz(0), r0 = vB / KD * (1 - Math.exp(-KD * t0));
    if (dist <= r0) return H0 + 0.04;
    let lo = 0.0, hi = 0.65;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) * 0.5;
      const vz = vB * Math.sin(m), vx = vB * Math.cos(m);
      const r = (vx / KD) * (1 - Math.exp(-KD * tFromVz(vz)));
      r < dist ? lo = m : hi = m;
    }
    return apD(vB * Math.sin((lo + hi) * 0.5)) + 0.04;
  }

  function autoApexForDist(dM, loft01 = 0, vMax = 21.6) {
    const l = Math.max(0, Math.min(1, Number(loft01) || 0));
    const minAp = minBulletApex(dM, vMax);
    const loftRange = 1.55 + Math.min(2.2, dM * 0.075);
    return Math.max(H0 + 0.04, Math.min(10.5, minAp + l * loftRange));
  }

  function sampleTrajectory(sx, sy, sz, bvx, bvy, bvz, T, steps = 20) {
    const pts = [];
    const totalT = Math.max(0.12, T);
    for (let i = 0; i <= steps; i++) {
      const t = (totalT * i) / steps;
      const e = Math.exp(-KD * t);
      const f = (1 - e) / KD;
      pts.push({
        x: sx + bvx * f,
        y: sy + bvy * f,
        z: Math.max(0, sz + ((bvz + G / KD) / KD) * (1 - e) - (G / KD) * t)
      });
    }
    return pts;
  }

  function solvePassToPoint(qbX, qbY, txM, tyM, vMax, loft01 = 0, apOverride = null) {
    const dist = Math.hypot(txM - qbX, tyM - qbY);
    const ap = apOverride !== null && apOverride !== undefined ? apOverride : autoApexForDist(dist, loft01, vMax);
    const sol = solveBall(qbX * MY, qbY * MY, txM * MY, tyM * MY, vMax, ap);
    const axM = sol.ax * YM, ayM = sol.ay * YM;
    const dx = axM - qbX, dy = ayM - qbY, hDist = Math.hypot(dx, dy);
    const f = (1 - Math.exp(-KD * sol.T)) / KD;
    const hSpeed = hDist / Math.max(0.1, f);
    const bvx = hDist > 0.02 ? (dx / hDist) * hSpeed : 0;
    const bvy = hDist > 0.02 ? (dy / hDist) * hSpeed : 0;
    return { sol, bvx, bvy, bvz: sol.vz, tx: axM, ty: ayM, T: sol.T, ap: sol.ap };
  }

  function createSimScratch() {
    return {
      hX: new Float32Array(MSTP * MENT),
      hY: new Float32Array(MSTP * MENT),
      hVx: new Float32Array(MSTP * MENT),
      hVy: new Float32Array(MSTP * MENT),
      hBS: new Uint8Array(MSTP),
      hCar: new Int8Array(MSTP),
      hBTx: new Float32Array(MSTP),
      hBTy: new Float32Array(MSTP),
      hQbYaw: new Float32Array(MSTP)
    };
  }

  function createSim(cfg = {}) {
    const w = cfg.w || 30, ez = cfg.ez || 12, los = cfg.los ?? 20;
    const preset = ROSTER_PRESETS[cfg.rosterPreset || 'dec6'] || ROSTER_PRESETS.dec6;
    const offD = buildOffLayout(cfg, w, los, ez);
    const defs = buildDefLayout(cfg, w, los, ez, cfg.watch || offD.tgt, offD.offs);
    const seed = cfg.seed ?? ((Math.random() * 2147483646) | 0) + 1;
    const rng = createRng(seed);
    const humanSet = new Set(cfg.humanSlots || []);
    const jit = cfg.jit !== false;
    const syncSd = !!cfg.sync;

    const rawList = [...offD.offs, ...defs];
    const idMap = {};
    rawList.forEach((p, i) => idMap[p.id] = i);

    const ents = rawList.map((p, i) => {
      const io = p.side === 'off';
      const baseMs = typeof p.s === 'number' ? p.s : (io ? (p.id === 'QB' ? 6.2 : preset.off.s) : preset.def.s);
      const baseCod = typeof p.c === 'number' ? p.c : (io ? (p.id === 'QB' ? 0.78 : preset.off.c) : preset.def.c);
      const baseRea = typeof p.r === 'number' ? p.r : (io ? (p.id === 'QB' ? 0.18 : preset.off.r) : preset.def.r);
      const baseFlg = typeof p.f === 'number' ? p.f : (io ? 0.65 : preset.def.f);
      const isHuman = humanSet.has(p.id);
      const ms = (isHuman || !jit) ? baseMs : Math.max(4, baseMs * (1 + rng.gauss() * 0.03));
      const rea = isHuman ? 0.07 : (!jit ? Math.max(0.07, baseRea) : Math.max(0.07, baseRea + rng.gauss() * 0.02));
      const baseWrSkill = (typeof cfg.wrSkillOverride === 'number')
        ? cfg.wrSkillOverride
        : ((io && typeof preset.off.wrSkill === 'number') ? preset.off.wrSkill : 1.0);
      let wrSkill = 1.0;
      if (io && p.id !== 'QB' && !isHuman && baseWrSkill < 0.99) {
        const tierShift = (p.id === 'WR1' || p.id === 'WR2') ? 0.10 : -0.05;
        wrSkill = Math.max(0.25, Math.min(0.78, baseWrSkill + tierShift + (jit ? rng.gauss() * 0.08 : 0)));
      }
      const rt = (p.rt || []).map(q => ({ x: q.x * YM, y: q.y * YM }));
      const sy = p.y * YM;
      return {
        i, id: p.id, build: playerBuild(p.id), io, x: p.x * YM, y: sy, sx: p.x * YM, sy,
        vx: 0, vy: 0, yaw: io ? 0 : Math.PI, lookYaw: io ? 0 : Math.PI, pitch: 0,
        ms, ac: runningAcceleration(ms), cod: baseCod, rea, flg: baseFlg, wrSkill,
        rt, wi: 0, cont: io ? routeContinuesUpfield(rt, sy) : false,
        sd: (io && p.id !== 'QB' && !isHuman && jit) ? rng.next() * (syncSd ? 0.04 : 0.10) : 0,
        role: p.role || 'man', mtI: idMap[p.mt] ?? -1, lev: p.lev || 'neutral',
        zx: (p.zx ?? p.x) * YM, zy: (p.zy ?? p.y) * YM, zr: (p.zr ?? 8) * YM,
        canRush: !io && (p.y >= los + BLITZ - 0.15), steppedOob: false, forgotTurn: false,
        mI: -1, cd: 0, stg: 0, tip: false, catchTried: false, intTried: false, doveWithBall: false, backpedal: false,
        // FPS Skills & Telemetry
        stam: 1.0, cutT: 0, cutCd: 0, catchWin: 0, catchCd: 0,
        jumpT: 0, jumpCd: 0, jumpZ: 0, jumpVz: 0,
        diveT: 0, diveCd: 0, spinT: 0, spinCd: 0, jukeT: 0, jukeCd: 0,
        jabT: 0, jabCd: 0, lateralCd: 0,
        swatWin: 0, swatCd: 0, intWin: 0, intCd: 0, crouch: false,
        pullCd: 0, pullAnimT: 0, fakeT: 0, fakeCd: 0, throwAnimT: 0, seeBallTicks: 0,
        routeErrSum: 0, routeSamples: 0, pullAttempts: 0, pullSuccess: false, maxSep: 0,
        lookedAtBall: false, headTurnedOnBreak: false, depthErrAtBreak: null,
        pbuCount: 0, pullGoodAngles: 0, qbStareTicks: 0
      };
    });

    const qbI = idMap.QB ?? 0;
    const tgtId = cfg.tgt || offD.tgt;
    const tgI = (cfg.forceTargetSlot && idMap[cfg.forceTargetSlot] !== undefined && idMap[cfg.forceTargetSlot] !== qbI)
      ? idMap[cfg.forceTargetSlot] : (idMap[tgtId] ?? idMap[offD.tgt] ?? 1);
    const secI = (cfg.sec && idMap[cfg.sec] !== undefined && idMap[cfg.sec] !== qbI) ? idMap[cfg.sec] : -1;
    const sc = cfg.scratch || createSimScratch();
    const { hX, hY, hVx, hVy, hBS, hCar, hBTx, hBTy, hQbYaw } = sc;
    const tt = typeof cfg.tt === 'number' ? cfg.tt : offD.tt;
    const apOverride = (typeof cfg.ap === 'number') ? cfg.ap : (cfg.useCustomAp ? offD.ap : null);
    const press = cfg.press !== false;

    const sim = {
      w, ez, los, play: cfg.play || 'y_cross', def: cfg.def || 'user_custom',
      type: cfg.type || offD.type, qbI, tgI, secI, lookIdx: tgI,
      tt, ap: typeof cfg.ap === 'number' ? cfg.ap : offD.ap, apOverride,
      dual: !!cfg.dual, switched: false, readCoverage: !!cfg.readCoverage, checkedCoverage:false,
      secT: typeof cfg.secT === 'number' ? cfg.secT : (tt + 0.32),
      secAp: typeof cfg.secAp === 'number' ? cfg.secAp : null,
      qbS: cfg.qbS ?? preset.qbS, acc: cfg.acc ?? preset.acc, spr: cfg.spr ?? preset.spr, eye: cfg.eye ?? preset.eye,
      press, pSc: typeof cfg.pSc === 'number' ? cfg.pSc : (press ? 1 : 0),
      geo: cfg.geo !== false, hl: !!cfg.hl,
      humanSet, rng, seed,
      phase: cfg.startLive ? 'LIVE' : 'PRE_SNAP',
      rulesMode: cfg.rulesMode === 'ifaf' ? 'ifaf' : 'yfl',
      gotMid: !!cfg.gotMid, enforceNoRun: !!cfg.enforceNoRun, liveIntReturn: !!cfg.liveIntReturn,
      blitzCrossed: false, intRet: false,
      handoffCount: 0, qbHandedOff: false, qbUnlockedRun: false,
      doubleQbActive: false, doubleQbRelay: false, forwardPassUsed: false, ballTransferred: false,
      penYds: 0, penLossDown: false,
      t: 0, step: 0, done: false, out: null, failType: null, txt: '', yds: 0, cYds: null,
      throwTime: null, qbPressuredAtThrow: false,
      qbLookOffTime: 0, qbTotalPreThrowTicks: 0, robberShiftM: 0,
      ents, evs: [],
      hX, hY, hVx, hVy, hBS, hCar, hBTx, hBTy, hQbYaw,
      b: { st: 0, car: qbI, x: ents[qbI].x, y: ents[qbI].y, z: H0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, tx: 0, ty: 0, T: 0, el: 0, eAcc: cfg.acc ?? preset.acc, byHuman: false, tipped: false, tipBy: '', isLateral: false, fromCar: -1 }
    };
    resolvePlayerCollisions(sim, w * YM, los * YM);
    if (sim.ents[qbI]) {
      sim.b.x = sim.ents[qbI].x;
      sim.b.y = sim.ents[qbI].y;
    }
    return sim;
  }

  function wrapAngle(a) {
    let x = a;
    while (x > Math.PI) x -= 6.283185307;
    while (x < -Math.PI) x += 6.283185307;
    return x;
  }

  function recSnap(s) {
    const st = Math.min(MSTP - 1, s.step), b = st * MENT, es = s.ents;
    for (let i = 0; i < es.length; i++) {
      s.hX[b + i] = es[i].x; s.hY[b + i] = es[i].y;
      s.hVx[b + i] = es[i].vx; s.hVy[b + i] = es[i].vy;
    }
    s.hBS[st] = s.b.st; s.hCar[st] = s.b.car; s.hBTx[st] = s.b.tx; s.hBTy[st] = s.b.ty;
    if (s.hQbYaw && es[s.qbI]) s.hQbYaw[st] = es[s.qbI].yaw;
  }

  function getPressureFactor(s, qb = s.ents[s.qbI]) {
    const pSc = typeof s.pSc === 'number' ? s.pSc : (s.press ? 1 : 0);
    if (pSc <= 0) return 0;
    let mRD = 99;
    for (const d of s.ents) if (!d.io) mRD = Math.min(mRD, Math.hypot(d.x - qb.x, d.y - qb.y));
    return mRD < 3.8 ? Math.min(1, ((3.8 - mRD) / 2.6) * pSc) : 0;
  }

  function humanSpreadScale(qb, pr) {
    const moveSpd = Math.hypot(qb.vx, qb.vy);
    const footMul = moveSpd < 0.85 ? 0.72 : (moveSpd > 3.0 ? 1.45 : 1.0 + (moveSpd - 0.85) * 0.21);
    const movePen = Math.max(0, Math.min(1, (moveSpd - 0.85) / 5.2));
    return (0.04 + 0.28 * movePen + 0.55 * pr) * footMul;
  }

  function launchPass3D(s, bvx, bvy, bvz, targetIdx = -1, spreadScale = 1.0, byHuman = false, recenterFromQbCenter = false, throwerIdx = s.qbI) {
    const qb = s.ents[throwerIdx >= 0 ? throwerIdx : s.qbI] || s.ents[s.qbI];
    const pr = getPressureFactor(s, s.realistic ? qb : undefined);
    const eA = s.acc * (1 - 0.36 * pr);
    const rx = Math.cos(qb.yaw) * 0.18, ry = Math.sin(qb.yaw) * 0.18;
    const sx = qb.x + rx, sy = qb.y + ry;
    const landCenter = solveLandingFromVel(qb.x, qb.y, H0, bvx, bvy, bvz);
    const fBase = (1 - Math.exp(-KD * landCenter.T)) / KD;
    const adjBvx = recenterFromQbCenter ? (bvx - rx / Math.max(0.25, fBase)) : bvx;
    const adjBvy = recenterFromQbCenter ? (bvy - ry / Math.max(0.25, fBase)) : bvy;
    const land = solveLandingFromVel(sx, sy, H0, adjBvx, adjBvy, bvz);
    const dM = Math.hypot(land.tx - sx, land.ty - sy);
    if (s.realistic) {
      // Both passers use the same error cone. A step into the pass is
      // steadier than throwing across the body or fading away.
      const speed = Math.hypot(qb.vx, qb.vy);
      const along = (qb.vx * (land.tx - sx) + qb.vy * (land.ty - sy)) / Math.max(0.1, dM);
      const across = Math.sqrt(Math.max(0, speed * speed - along * along));
      const motion = Math.max(0, speed - 0.85);
      spreadScale = 1 + 0.12 * motion + 0.16 * Math.min(motion, across) + 0.19 * Math.min(motion, Math.max(0, -along));
      if (s.throwTime === null) {
        s.release = { yards: +(dM * MY).toFixed(1), moving: motion > 0, fading: along < -1.5 };
      }
    }
    const sig = s.spr * Math.max(0.35, dM / (20 * YM)) * (1 + 0.85 * pr) * spreadScale;
    const ex = sig > 0.01 ? s.rng.gauss() * sig * 0.72 : 0;
    const ey = sig > 0.01 ? s.rng.gauss() * sig * 0.72 : 0;
    // Apply slight spread perturbation into initial horizontal velocity
    const f = (1 - Math.exp(-KD * land.T)) / KD;
    const fvx = adjBvx + ex / Math.max(0.25, f);
    const fvy = adjBvy + ey / Math.max(0.25, f);

    for (const ent of s.ents) {
      ent.tip = false; ent.catchTried = false; ent.intTried = false; ent.seeBallTicks = 0; ent.lookedAtBall = false; ent.forgotTurn = false;
      if (ent.io && ent.i !== qb.i && !s.humanSet.has(ent.id) && (ent.wrSkill ?? 1.0) < 0.85) {
        // Real rookie teammates sprinting downfield on vertical/deep routes often forget to look back!
        const nextWp = (ent.wi < ent.rt.length) ? ent.rt[ent.wi] : null;
        const verticalStem = ent.cont || (nextWp && nextWp.y > ent.y + 2.5);
        if (verticalStem && ent.vy > 2.4 && ent.y > qb.y + 3.0) {
          ent.forgotTurn = s.rng.next() < (1 - ent.wrSkill) * 0.65;
        }
      }
    }

    s.b.st = 1; s.b.car = -1;
    s.b.sx = sx; s.b.sy = sy; s.b.x = sx; s.b.y = sy; s.b.z = H0;
    s.b.vx = fvx; s.b.vy = fvy; s.b.vz = bvz;
    s.b.tx = land.tx + ex; s.b.ty = land.ty + ey; s.b.T = land.T;
    s.b.el = 0; s.b.eAcc = eA; s.b.byHuman = !!byHuman;
    s.b.tipped = false; s.b.tipBy = ''; s.b.isLateral = false; s.b.fromCar = qb.i;
    s.ballTransferred = true;
    if ((land.ty + ey) > qb.y + 0.25 || (land.ty + ey) > s.los * YM + 0.1) s.forwardPassUsed = true;
    if (targetIdx >= 0) s.tgI = targetIdx;
    qb.throwAnimT = 0.40;
    if (s.throwTime === null) {
      s.throwTime = s.t;
      s.passTarget = s.ents[targetIdx]?.id || null;
    }
    s.qbPressuredAtThrow = pr > 0.25;
    if (byHuman && targetIdx >= 0) {
      const tgtEnt = s.ents[targetIdx];
      s.qbLookOffTime = Math.max(0, (s.qbTotalPreThrowTicks - (tgtEnt?.qbStareTicks || 0)) * DT);
      let minRob = 99, shift = 0;
      for (const d of s.ents) {
        if (d.io || (d.role !== 'robber' && d.role !== 'zone' && d.id !== 'FS')) continue;
        const dd = Math.hypot(d.sx - tgtEnt.x, d.sy - tgtEnt.y);
        if (dd < minRob) {
          minRob = dd;
          const dNow = Math.hypot(d.x - tgtEnt.x, d.y - tgtEnt.y);
          shift = Math.max(0, dNow - Math.hypot(d.sx - tgtEnt.x, d.sy - tgtEnt.y));
        }
      }
      s.robberShiftM = +shift.toFixed(2);
    }
    if (!s.hl) s.evs.push({ x: qb.x, y: qb.y, t: (pr > 0.3 ? '受压出手' : '出手') + (targetIdx >= 0 ? '→' + s.ents[targetIdx].id : ''), c: '#facc15', l: 1.3 });
  }

  function launchLeadPassToTarget(s, targetIdx, apOverride = null, loft01 = 0, isHumanQb = false, leadX = 0, leadY = 0, throwerIdx = s.qbI) {
    const qb = s.ents[throwerIdx >= 0 ? throwerIdx : s.qbI] || s.ents[s.qbI], te = s.ents[targetIdx];
    const pr = getPressureFactor(s, s.realistic ? qb : undefined), eV = s.qbS * (1 - 0.18 * pr);
    const isHumanRec = s.humanSet.has(te.id);
    const lx = Math.max(-1.8, Math.min(1.8, Number(leadX) || 0));
    const ly2 = Math.max(-1.8, Math.min(1.8, Number(leadY) || 0));
    const fw = s.w * YM;
    let pd = { x: te.x, y: te.y };
    let pass = solvePassToPoint(qb.x, qb.y, pd.x, pd.y, eV, loft01, apOverride);
    for (let k = 0; k < 3; k++) {
      pd = predPosFromState(te, pass.T, s.w, isHumanRec);
      const ax = Math.max(0.6, Math.min(fw - 0.6, pd.x + lx));
      const ay = Math.max(-s.ez * YM + 0.8, Math.min((FLEN + s.ez) * YM - 0.8, pd.y + ly2));
      pass = solvePassToPoint(qb.x, qb.y, ax, ay, eV, loft01, apOverride);
    }
    const dx = pass.tx - qb.x, dy = pass.ty - qb.y;
    if (Math.hypot(dx, dy) > 0.15) qb.yaw = Math.atan2(-dx, dy);
    const spreadScale = isHumanQb ? humanSpreadScale(qb, pr) : 1.0;
    launchPass3D(s, pass.bvx, pass.bvy, pass.bvz, targetIdx, spreadScale, isHumanQb, true, qb.i);
  }

  function launchPassToPoint(s, txM, tyM, loft01 = 0, targetIdx = -1, apOverride = null, isHumanQb = false, throwerIdx = s.qbI) {
    const qb = s.ents[throwerIdx >= 0 ? throwerIdx : s.qbI] || s.ents[s.qbI];
    const pr = getPressureFactor(s, s.realistic ? qb : undefined), eV = s.qbS * (1 - 0.16 * pr);
    const pass = solvePassToPoint(qb.x, qb.y, txM, tyM, eV, loft01, apOverride);
    let bestI = targetIdx;
    if (bestI < 0) {
      let bd = 99;
      for (const e of s.ents) {
        if (!e.io || e.i === qb.i) continue;
        const distNow = Math.hypot(e.x - pass.tx, e.y - pass.ty);
        const pred = predPosFromState(e, pass.T, s.w, s.humanSet.has(e.id));
        const distPred = Math.hypot(pred.x - pass.tx, pred.y - pass.ty);
        const d = Math.min(distNow, distPred);
        if (d < bd) { bd = d; bestI = e.i; }
      }
    }
    const dx = pass.tx - qb.x, dy = pass.ty - qb.y;
    if (Math.hypot(dx, dy) > 0.15) qb.yaw = Math.atan2(-dx, dy);
    const spreadScale = isHumanQb ? humanSpreadScale(qb, pr) : 1.0;
    launchPass3D(s, pass.bvx, pass.bvy, pass.bvz, bestI, spreadScale, isHumanQb, true, qb.i);
  }

  function launchManualThrow(s, yaw, pitch, charge01, throwerIdx = s.qbI) {
    const qb = s.ents[throwerIdx >= 0 ? throwerIdx : s.qbI] || s.ents[s.qbI];
    const pr = getPressureFactor(s);
    const ch = Math.max(0.15, Math.min(1.0, charge01));
    const spd = s.qbS * (0.48 + 0.52 * ch) * (1 - 0.16 * pr);
    const cp = Math.cos(pitch);
    const bvx = -Math.sin(yaw) * cp * spd + qb.vx * 0.30;
    const bvy = Math.cos(yaw) * cp * spd + qb.vy * 0.30;
    const bvz = Math.sin(pitch) * spd;
    // Find closest receiver to predicted landing for HUD/separation telemetry
    const sx = qb.x + Math.cos(yaw) * 0.18, sy = qb.y + Math.sin(yaw) * 0.18;
    const land = solveLandingFromVel(sx, sy, H0, bvx, bvy, bvz);
    let bestI = s.tgI, bd = 99;
    for (const e of s.ents) {
      if (!e.io || e.i === qb.i) continue;
      const d = Math.hypot(e.x - land.tx, e.y - land.ty);
      if (d < bd) { bd = d; bestI = e.i; }
    }
    qb.yaw = yaw;
    launchPass3D(s, bvx, bvy, bvz, bestI, humanSpreadScale(qb, pr), true, false, qb.i);
  }

  /** Shared deterministic human kinematics for both 50 Hz server and 60-120+ FPS client prediction. */
  function stepHumanMovement(st, inp, dt, fw, ez, ly, holdingQb = false, isOff = true, isQb = false, canScramble = false) {
    const stepDt = Math.max(0.0005, Math.min(0.05, dt || DT));
    if (st.cutT > 0) st.cutT = Math.max(0, st.cutT - stepDt);
    if (st.cutCd > 0) st.cutCd = Math.max(0, st.cutCd - stepDt);
    advanceJump(st, stepDt);
    if (st.diveT > 0) st.diveT = Math.max(0, st.diveT - stepDt);
    if (st.diveCd > 0) st.diveCd = Math.max(0, st.diveCd - stepDt);
    if (st.spinT > 0) st.spinT = Math.max(0, st.spinT - stepDt);
    if (st.spinCd > 0) st.spinCd = Math.max(0, st.spinCd - stepDt);
    if (st.jukeT > 0) st.jukeT = Math.max(0, st.jukeT - stepDt);
    if (st.jukeCd > 0) st.jukeCd = Math.max(0, st.jukeCd - stepDt);
    if (st.pullCd > 0) st.pullCd = Math.max(0, st.pullCd - stepDt);
    if (st.pullAnimT > 0) st.pullAnimT = Math.max(0, st.pullAnimT - stepDt);

    if (typeof inp.yaw === 'number') st.yaw = inp.yaw;
    if (typeof inp.pitch === 'number') st.pitch = inp.pitch;

    const trig = { jumped: false, dove: false, lunged: false, spun: false, juked: false, cut: false };

    if (st.stg > 0) {
      st.stg = Math.max(0, st.stg - stepDt);
      const sdmp = Math.exp(-5.4 * stepDt);
      st.vx *= sdmp; st.vy *= sdmp;
      st.x += st.vx * stepDt; st.y += st.vy * stepDt;
      st.x = Math.max(-0.35, Math.min(fw + 0.35, st.x));
      st.y = Math.max(-ez * YM + 0.5, Math.min((FLEN + ez) * YM - 0.5, st.y));
      if (holdingQb && !canScramble) st.y = Math.min(ly - 0.35, st.y);
      return trig;
    }

    const fwd = Math.max(-1, Math.min(1, Number(inp.fwd) || 0));
    const right = Math.max(-1, Math.min(1, Number(inp.right) || 0));
    const fx = -Math.sin(st.yaw), fy = Math.cos(st.yaw);
    const rx = Math.cos(st.yaw), ry = Math.sin(st.yaw);

    st.crouch = !!(inp.crouch && st.diveT <= 0 && st.jumpZ <= 0.02);

    if (inp.jumpAct && st.jumpCd <= 0 && st.jumpZ <= 0.02 && st.diveT <= 0) {
      takeOff(st);
      trig.jumped = true;
    }
    if (inp.cut && st.cutCd <= 0 && isOff) {
      st.cutT = 0.26; st.cutCd = isQb ? 0.85 : 1.0;
      if (isQb && Math.abs(right) > 0.1) { st.vx += rx * Math.sign(right) * 1.4; st.vy += ry * Math.sign(right) * 1.4; }
      trig.cut = true;
    }
    if (inp.juke && st.jukeCd <= 0 && isOff && !isQb) {
      const dir = Math.abs(right) > 0.1 ? Math.sign(right) : 1;
      st.vx += rx * dir * 2.5; st.vy += ry * dir * 2.5;
      st.jukeT = 0.28; st.jukeCd = 0.90;
      trig.juked = true;
    }
    if (inp.spinAct && st.spinCd <= 0 && isOff && !isQb) {
      st.spinT = 0.36; st.spinCd = 1.15;
      trig.spun = true;
    }
    if (inp.diveAct && st.diveCd <= 0 && isOff && !isQb && st.diveT <= 0) {
      const dirX = Math.abs(fwd) + Math.abs(right) > 0.1 ? (fx * fwd + rx * right) : fx;
      const dirY = Math.abs(fwd) + Math.abs(right) > 0.1 ? (fy * fwd + ry * right) : fy;
      const dl = Math.max(0.01, Math.hypot(dirX, dirY));
      st.vx += (dirX / dl) * 2.5; st.vy += (dirY / dl) * 2.5;
      st.diveT = 0.42; st.diveCd = 1.45; st.crouch = false;
      trig.dove = true;
    }
    if (inp.lungeAct && !isOff && st.pullCd <= 0 && st.diveT <= 0) {
      st.vx += fx * 2.15; st.vy += fy * 2.15;
      st.diveT = 0.28; st.pullAnimT = 0.32; st.crouch = false;
      trig.lunged = true;
    }

    let mx = fx * fwd + rx * right, my = fy * fwd + ry * right;
    const mLen = Math.hypot(mx, my);
    const sprinting = !!(inp.sprint && !st.crouch && st.stam > 0.06 && mLen > 0.1);
    if (sprinting) st.stam = Math.max(0, st.stam - 0.34 * stepDt);
    else st.stam = Math.min(1.0, st.stam + 0.26 * stepDt);

    // Realistic biomechanics: full forward sprint vs ~72% backpedal vs ~84% lateral shuffle
    let topSpd;
    const isBackpedal = (fwd < -0.22 && Math.abs(fwd) >= Math.abs(right) * 0.65);
    if (isBackpedal) {
      topSpd = st.ms * (sprinting ? 0.76 : 0.72);
    } else if (Math.abs(fwd) <= 0.25 && Math.abs(right) > 0.1) {
      topSpd = st.ms * (sprinting ? 1.00 : 0.84);
    } else if (fwd > 0.1 && Math.abs(right) > 0.1) {
      topSpd = st.ms * (sprinting ? 1.13 : 0.96) * 0.94;
    } else {
      topSpd = st.ms * (sprinting ? 1.13 : 0.96);
    }
    if (st.crouch) topSpd *= 0.62;
    if (st.diveT > 0) topSpd *= 1.18;
    if (st.spinT > 0) topSpd *= 0.88;

    const inAir = st.jumpZ > 0.02;
    const baseAc = (st.ac || runningAcceleration(st.ms)) * (st.cutT > 0 ? 1.45 : 1.0);
    const effAc = inAir ? baseAc * 0.28 : baseAc;

    if (mLen > 0.05) {
      const ux = mx / mLen, uy = my / mLen;
      const tvx = ux * topSpd, tvy = uy * topSpd;
      const sp = Math.hypot(st.vx, st.vy);
      const isCounter = !inAir && sp > 0.45 && (st.vx * ux + st.vy * uy) / sp < 0.2;
      const dvx = tvx - st.vx, dvy = tvy - st.vy, dv = Math.hypot(dvx, dvy);
      const maxDv = effAc * (isCounter ? 1.55 : 1.0) * stepDt;
      if (dv <= maxDv) { st.vx = tvx; st.vy = tvy; }
      else { st.vx += (dvx / dv) * maxDv; st.vy += (dvy / dv) * maxDv; }
      const nSpd = Math.hypot(st.vx, st.vy);
      const maxCap = st.diveT > 0 ? st.ms * 1.38 : topSpd;
      if (nSpd > maxCap) { st.vx = (st.vx / nSpd) * maxCap; st.vy = (st.vy / nSpd) * maxCap; }
    } else {
      const sp = Math.hypot(st.vx, st.vy);
      const stopDec = (inAir ? 1.6 : baseAc * 1.5) * stepDt;
      if (sp <= stopDec) { st.vx = 0; st.vy = 0; }
      else { st.vx -= (st.vx / sp) * stopDec; st.vy -= (st.vy / sp) * stopDec; }
    }

    st.x += st.vx * stepDt; st.y += st.vy * stepDt;
    st.x = Math.max(-0.35, Math.min(fw + 0.35, st.x));
    st.y = Math.max(-ez * YM + 0.5, Math.min((FLEN + ez) * YM - 0.5, st.y));
    if (holdingQb && !canScramble) st.y = Math.min(ly - 0.35, st.y);
    return trig;
  }

  /** Push an entity horizontally out of a circular obstacle and cancel inward velocity. */
  function pushOutOfStaticCircle(ent, cx, cy, minDist) {
    const dx = ent.x - cx, dy = ent.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minDist * minDist) return;
    let nx, ny, dist;
    if (d2 < 1e-6) {
      nx = 1; ny = 0; dist = 0;
    } else {
      dist = Math.sqrt(d2);
      nx = dx / dist; ny = dy / dist;
    }
    const push = minDist - dist;
    ent.x += nx * push;
    ent.y += ny * push;
    const vn = ent.vx * nx + ent.vy * ny;
    if (vn < 0) {
      ent.vx -= vn * nx;
      ent.vy -= vn * ny;
    }
  }

  /** Authoritative 2-iteration circle-circle body collision + post-collision rule clamps. */
  function resolvePlayerCollisions(s, fw, ly) {
    const es = s.ents, n = es.length;
    const minSep = PLAYER_R * 2, minSep2 = minSep * minSep;
    const ez = s.ez || 12;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < n; i++) {
        const a = es[i];
        const az = a.jumpZ || 0;
        for (let j = i + 1; j < n; j++) {
          const b = es[j];
          if (Math.abs(az - (b.jumpZ || 0)) > 1.05) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minSep2) continue;

          let nx, ny, dist;
          if (d2 < 1e-6) {
            const ang = i * 1.7 + j * 2.3;
            nx = Math.cos(ang); ny = Math.sin(ang); dist = 0;
          } else {
            dist = Math.sqrt(d2);
            nx = dx / dist; ny = dy / dist;
          }
          const overlap = minSep - dist;
          const spA = Math.hypot(a.vx, a.vy), spB = Math.hypot(b.vx, b.vy);
          let wA = 0.5, wB = 0.5;
          if (spA < 0.35 && spB >= 0.35) { wA = 0.32; wB = 0.68; }
          else if (spB < 0.35 && spA >= 0.35) { wA = 0.68; wB = 0.32; }

          a.x -= nx * overlap * wA; a.y -= ny * overlap * wA;
          b.x += nx * overlap * wB; b.y += ny * overlap * wB;

          const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rvn < 0) {
            const imp = -(1 + 0.08) * rvn;
            a.vx -= imp * wA * nx; a.vy -= imp * wA * ny;
            b.vx += imp * wB * nx; b.vy += imp * wB * ny;
            if (rvn < -1.8) {
              a.vx *= 0.95; a.vy *= 0.95;
              b.vx *= 0.95; b.vy *= 0.95;
            }
          }
          // Gentle deterministic lateral slip for AI entities blocked nearly head-on so routes don't deadlock
          if (!s.humanSet.has(a.id) && Math.hypot(a.vx, a.vy) < 0.8) {
            const sign = ((i + j) & 1) ? 1 : -1;
            a.vx += -ny * 0.45 * sign; a.vy += nx * 0.45 * sign;
          }
          if (!s.humanSet.has(b.id) && Math.hypot(b.vx, b.vy) < 0.8) {
            const sign = ((i + j) & 1) ? -1 : 1;
            b.vx += -ny * 0.45 * sign; b.vy += nx * 0.45 * sign;
          }
        }
      }
    }

    // Post-collision boundary & rule re-clamp (prevents collision-induced false OOB or YFL Illegal Rush)
    const canScramble = (s.rulesMode === 'yfl') ? s.qbUnlockedRun : s.blitzCrossed;
    const minY = -ez * YM + 0.5, maxY = (FLEN + ez) * YM - 0.5;
    for (let i = 0; i < n; i++) {
      const e = es[i];
      if (!s.humanSet.has(e.id)) {
        e.x = Math.max(0.12, Math.min(fw - 0.12, e.x));
      } else {
        e.x = Math.max(-0.35, Math.min(fw + 0.35, e.x));
      }
      e.y = Math.max(minY, Math.min(maxY, e.y));
      if (s.b.st === 0 && s.b.car === s.qbI && i === s.qbI && !canScramble) {
        if (e.y > ly - 0.35) { e.y = ly - 0.35; if (e.vy > 0) e.vy = 0; }
      }
      if (s.rulesMode === 'yfl' && !s.intRet && !s.ballTransferred && s.b.st === 0 && s.b.car === s.qbI) {
        if (!e.io && !e.canRush && !s.humanSet.has(e.id) && e.y < ly + 0.15) {
          e.y = ly + 0.15;
          if (e.vy < 0) e.vy = 0;
        }
      }
    }
  }

  /** Client-side first-person local prediction collision against other players. */
  function resolveLocalPlayerCollision(st, obstacles, fw, ez, ly, holdingQb = false, canScramble = false) {
    const minSep = PLAYER_R * 2;
    const obsLen = obstacles ? obstacles.length : 0;

    for (let iter = 0; iter < 2; iter++) {
      const sz = st.jumpZ || 0;
      for (let i = 0; i < obsLen; i++) {
        const o = obstacles[i];
        if (Math.abs(sz - (o.jumpZ || 0)) > 1.05) continue;
        pushOutOfStaticCircle(st, o.x, o.y, minSep);
      }
    }

    st.x = Math.max(-0.35, Math.min(fw + 0.35, st.x));
    st.y = Math.max(-(ez || 12) * YM + 0.5, Math.min((FLEN + (ez || 12)) * YM - 0.5, st.y));
    if (holdingQb && !canScramble && st.y > ly - 0.35) {
      st.y = ly - 0.35;
      if (st.vy > 0) st.vy = 0;
    }
  }

  /** Shared flag-pull resolution for precision pull, diving lunge, and AI/body-bump pulls. */
  function attemptFlagPull(s, d, car, maxReach, minDot, ly, isLunge, fw) {
    const dist = Math.hypot(car.x - d.x, car.y - d.y);
    if (dist <= maxReach) {
      const toCarX = (car.x - d.x) / Math.max(0.01, dist);
      const toCarY = (car.y - d.y) / Math.max(0.01, dist);
      const dfx = -Math.sin(d.yaw), dfy = Math.cos(d.yaw);
      const dot = dfx * toCarX + dfy * toCarY;
      if (dot > minDot || dist < 0.78) {
        d.pullGoodAngles += 1;
        let pp = d.flg;
        if (!s.realistic && pp >= 0.995) pp = 1.0;
        else {
          pp += dot * 0.12 + (isLunge ? 0.05 : 0);
          if (s.realistic) {
            pp -= Math.max(0, dist - 0.8) * 0.35;
            pp -= Math.max(0, 0.5 - dot) * 0.22;
          }
          if (s.geo && car.i !== s.qbI) {
            const sd = Math.min(car.x, fw - car.x);
            if (sd < 2.2) pp += (1 - sd / 2.2) * 0.18;
          }
          const rs = Math.hypot(car.vx - d.vx, car.vy - d.vy);
          if (rs > 3.5) pp -= Math.min(0.16, (rs - 3.5) * 0.04);
          if (car.jukeT > 0) pp -= 0.28;
          if (car.spinT > 0) pp -= 0.35;
          if (car.diveT > 0) pp -= 0.15;
          pp = Math.max(0.12, Math.min(0.98, pp));
        }
        if (s.rng.next() < pp) {
          d.pullSuccess = true;
          s.done = true; s.yds = (car.y - ly) * MY;
          if (car.i === s.qbI) { s.out = 'SACK'; s.failType = 'SACK'; s.txt = `被 ${d.id} 擒杀 (${s.yds.toFixed(1)}码)`; if (!s.hl) s.evs.push({ x: car.x, y: car.y, t: 'SACK!', c: '#ef4444', l: 2 }); }
          else { s.out = 'FLAG'; s.txt = `被 ${d.id} 拔旗 (${s.yds >= 0 ? '+' : ''}${s.yds.toFixed(1)}码)`; if (!s.hl) s.evs.push({ x: car.x, y: car.y, t: '拔旗!', c: '#f97316', l: 1.8 }); }
          return true;
        }
      }
    }
    return false;
  }

  function triggerPenalty(s, outType, penYds, lossDown, txt, evTag = '🚩 犯规!') {
    s.done = true;
    s.out = outType;
    s.failType = 'PEN';
    s.penYds = penYds;
    s.penLossDown = !!lossDown;
    s.yds = penYds;
    s.txt = txt;
    if (!s.hl) s.evs.push({ x: s.b.x, y: s.b.y, t: evTag, c: '#facc15', l: 2.0 });
  }

  function stepHumanEntity(s, e, inp, fw, ly) {
    // Non-kinematic skill cooldowns
    if (e.catchWin > 0) e.catchWin = Math.max(0, e.catchWin - DT);
    if (e.catchCd > 0) e.catchCd = Math.max(0, e.catchCd - DT);
    if (e.swatWin > 0) e.swatWin = Math.max(0, e.swatWin - DT);
    if (e.swatCd > 0) e.swatCd = Math.max(0, e.swatCd - DT);
    if (e.intWin > 0) e.intWin = Math.max(0, e.intWin - DT);
    if (e.intCd > 0) e.intCd = Math.max(0, e.intCd - DT);
    if (e.fakeT > 0) e.fakeT = Math.max(0, e.fakeT - DT);
    if (e.fakeCd > 0) e.fakeCd = Math.max(0, e.fakeCd - DT);
    if (e.jabT > 0) e.jabT = Math.max(0, e.jabT - DT);
    if (e.jabCd > 0) e.jabCd = Math.max(0, e.jabCd - DT);
    if (e.lateralCd > 0) e.lateralCd = Math.max(0, e.lateralCd - DT);
    if (e.throwAnimT > 0) e.throwAnimT = Math.max(0, e.throwAnimT - DT);

    if (typeof inp.yaw === 'number') e.yaw = inp.yaw;
    if (typeof inp.lookYaw === 'number') {
      const rel = Math.max(-1.48, Math.min(1.48, wrapAngle(inp.lookYaw - e.yaw)));
      e.lookYaw = e.yaw + rel;
    } else {
      e.lookYaw = e.yaw;
    }
    if (typeof inp.pitch === 'number') e.pitch = inp.pitch;

    if (s.phase === 'PRE_SNAP') {
      e.vx = 0; e.vy = 0;
      return;
    }

    const holdingQb = e.i === s.qbI && s.b.st === 0 && s.b.car === s.qbI;
    const canScramble = (s.rulesMode === 'yfl') ? s.qbUnlockedRun : s.blitzCrossed;
    const trig = stepHumanMovement(e, inp, DT, fw, s.ez, ly, holdingQb, e.io, e.i === s.qbI, canScramble);
    e.backpedal = (!e.io && (Number(inp.fwd) || 0) < -0.22 && Math.hypot(e.vx, e.vy) > 0.25);

    // YFL Rule 1.3 / 1.6: Ball carrier strictly prohibited from diving or hurdling (jumping)!
    if (s.rulesMode === 'yfl' && !s.intRet && s.b.st === 0 && s.b.car === e.i && (trig.dove || trig.jumped)) {
      triggerPenalty(s, 'PEN_OFF', -10, true, '🚩 YFL进攻违体: 持球禁止俯冲/跳跃 (-10码·减1档)', '🚩 持球禁扑/跳 -10码!');
      return;
    }

    // Skill windows & feedback cues
    if (trig.juked) s.evs.push({ x: e.x, y: e.y, t: e.id + ' 急停变向!', c: '#38bdf8', l: 0.7 });
    if (trig.spun) s.evs.push({ x: e.x, y: e.y, t: e.id + ' 陀螺转身!', c: '#38bdf8', l: 0.8 });
    if (trig.dove) { e.catchWin = 0.44; s.evs.push({ x: e.x, y: e.y, t: e.id + ' 飞扑!', c: '#facc15', l: 0.8 }); }
    if (inp.catchAct && e.catchCd <= 0 && e.io && e.i !== s.qbI) { e.catchWin = 0.40; e.catchCd = 0.80; }
    if (inp.swatAct && e.swatCd <= 0 && !e.io) { e.swatWin = 0.36; e.swatCd = 0.85; }
    if (inp.intAct && e.intCd <= 0 && !e.io) { e.intWin = 0.38; e.intCd = 1.15; }
    if (inp.fakeAct && e.fakeCd <= 0 && holdingQb) {
      e.fakeT = 0.35; e.fakeCd = 1.0;
      s.evs.push({ x: e.x, y: e.y, t: '假传晃人!', c: '#c084fc', l: 0.9 });
    }
    if (inp.jabAct && e.jabCd <= 0 && e.io && e.i !== s.qbI && !(s.b.st === 0 && s.b.car === e.i)) {
      e.jabT = 0.24; e.jabCd = 1.10;
      const rx = Math.cos(e.yaw), ry = Math.sin(e.yaw);
      const dir = Math.abs(Number(inp.right) || 0) > 0.1 ? Math.sign(Number(inp.right)) : (s.rng.next() < 0.5 ? 1 : -1);
      e.vx += rx * dir * 1.5; e.vy += ry * dir * 1.5;
      for (const d of s.ents) {
        if (d.io || s.humanSet.has(d.id)) continue;
        if (Math.hypot(d.x - e.x, d.y - e.y) <= 2.5) d.stg = Math.max(d.stg, 0.22);
      }
      s.evs.push({ x: e.x, y: e.y, t: e.id + ' 晃肩假动作!', c: '#38bdf8', l: 0.7 });
    }

    // Legal Backward Lateral Pitch (any ball carrier pressing G!)
    if (inp.lateralAct && s.b.st === 0 && s.b.car === e.i && e.lateralCd <= 0) {
      if (s.rulesMode === 'yfl' && s.intRet) {
        e.lateralCd = 0.45;
        s.evs.push({ x: e.x, y: e.y, t: '🚫 YFL规则: 抄截回攻禁止传球!', c: '#f97316', l: 0.9 });
      } else if (s.rulesMode === 'yfl' && e.y > ly + 0.15) {
        e.lateralCd = 0.45;
        s.evs.push({ x: e.x, y: e.y, t: '🚫 YFL规则: 过开球线后禁止任何抛球/交递!', c: '#f97316', l: 0.9 });
      } else {
        const lfx = -Math.sin(e.lookYaw), lfy = Math.cos(e.lookYaw);
        let bestTgt = null, bestSc = -1e9;
        for (const o of s.ents) {
          if (o.i === e.i || o.io !== e.io) continue;
          const legalBehind = s.intRet ? (o.y >= e.y - 0.20) : (o.y <= e.y + 0.20);
          if (!legalBehind) continue;
          const dist = Math.hypot(o.x - e.x, o.y - e.y);
          if (dist < 1.2 || dist > 12.5) continue;
          const dot = (lfx * (o.x - e.x) + lfy * (o.y - e.y)) / dist;
          const sc = dot * 3.0 - dist * 0.25;
          if (sc > bestSc) { bestSc = sc; bestTgt = o; }
        }
        if (bestTgt) {
          const dist = Math.hypot(bestTgt.x - e.x, bestTgt.y - e.y);
          const dtLead = Math.min(0.45, dist / 12.5);
          const tx = Math.max(0.5, Math.min(fw - 0.5, bestTgt.x + bestTgt.vx * dtLead));
          let ty = bestTgt.y + bestTgt.vy * dtLead;
          ty = s.intRet ? Math.max(e.y - 0.05, ty) : Math.min(e.y + 0.05, ty);
          const sol = solvePassToPoint(e.x, e.y, tx, ty, 15.5, 0.12);
          for (const ent of s.ents) { ent.tip = false; ent.catchTried = false; ent.intTried = false; ent.seeBallTicks = 2; ent.lookedAtBall = true; }
          e.catchTried = true;
          s.b.st = 1; s.b.car = -1;
          s.b.sx = e.x; s.b.sy = e.y; s.b.x = e.x; s.b.y = e.y; s.b.z = 1.25;
          s.b.vx = sol.bvx; s.b.vy = sol.bvy; s.b.vz = sol.bvz;
          s.b.tx = sol.tx; s.b.ty = sol.ty; s.b.T = sol.T;
          s.b.el = 0; s.b.eAcc = 0.96; s.b.byHuman = true;
          s.b.tipped = false; s.b.tipBy = ''; s.b.isLateral = true; s.b.fromCar = e.i;
          s.ballTransferred = true;
          s.tgI = bestTgt.i;
          e.lateralCd = 0.85; e.throwAnimT = 0.28;
          s.evs.push({ x: e.x, y: e.y, t: `${e.id} 回传横抛→${bestTgt.id}!`, c: '#38bdf8', l: 1.2 });
          return;
        } else {
          e.lateralCd = 0.45;
          s.evs.push({ x: e.x, y: e.y, t: '后方无队友可合法横抛', c: '#94a3b8', l: 0.7 });
        }
      }
    }

    const fx = -Math.sin(e.lookYaw), fy = Math.cos(e.lookYaw);

    // Track route discipline, break depth & strict vision-cone ball tracking for human WR/RB/C
    if (e.io && e.i !== s.qbI) {
      if (s.b.st === 0 && s.b.car === s.qbI && e.rt.length) {
        const ideal = predPos({ ...e, x: e.sx, y: e.sy, vx: 0, vy: 0, wi: 0 }, s.t, s.w);
        e.routeErrSum += Math.hypot(e.x - ideal.x, e.y - ideal.y);
        e.routeSamples += 1;
        if (e.depthErrAtBreak === null && (s.t >= 1.1 || Math.hypot(e.x - e.rt[0].x, e.y - e.rt[0].y) < 1.1)) {
          e.depthErrAtBreak = +Math.abs(e.y - e.rt[0].y).toFixed(2);
        }
        if (s.t >= 0.75) {
          const qb = s.ents[s.qbI];
          const qdx = qb.x - e.x, qdy = qb.y - e.y, qd = Math.hypot(qdx, qdy);
          if (qd > 0.2 && (fx * qdx + fy * qdy) / qd > 0.35) e.headTurnedOnBreak = true;
        }
      }
      if (s.b.st === 1) {
        const bdx = s.b.x - e.x, bdy = s.b.y - e.y, bd = Math.hypot(bdx, bdy);
        const inVx = -s.b.vx, inVy = -s.b.vy, inSpd = Math.hypot(inVx, inVy);
        const dotBall = bd > 0.30 ? (fx * bdx + fy * bdy) / bd : (inSpd > 0.5 ? (fx * inVx + fy * inVy) / inSpd : 1);
        const overShoulder = s.b.el > 0.12 && e.vy > 2.5 && (s.b.vx * e.vx + s.b.vy * e.vy) > 4.0 && dotBall >= -0.35;
        if (dotBall >= 0.25 || overShoulder) {
          e.seeBallTicks += 1;
          if (e.seeBallTicks >= 2 || s.b.el <= 0.18) e.lookedAtBall = true;
        }
      }
    }

    // Offensive Behind-LOS Actions: Handoff (YFL 2-handoff unlock & no Center sneak) & Passing (QB + YFL Double QB)
    const carryingBehindLos = !s.intRet && e.io && s.b.st === 0 && s.b.car === e.i && e.y <= ly + 0.15;
    if (carryingBehindLos && inp.handoffAct) {
      if (s.enforceNoRun && isNoRunZone(s.los, s.gotMid, s.rulesMode)) {
        s.evs.push({ x: e.x, y: e.y, t: s.rulesMode === 'yfl' ? '🚫 YFL 7码非跑区禁止跑球!' : '🚫 禁跑区 (<5码必须传球!)', c: '#f97316', l: 1.2 });
      } else if (s.rulesMode === 'yfl') {
        if (e.i === s.qbI && s.handoffCount === 0) {
          let bestTm = null, bd = 3.0;
          for (const o of s.ents) {
            if (!o.io || o.i === e.i || o.id === 'C') continue;
            const d = Math.hypot(o.x - e.x, o.y - e.y);
            if (d <= bd) { bd = d; bestTm = o; }
          }
          if (!bestTm) {
            const cEnt = s.ents.find(o => o.id === 'C');
            if (cEnt && Math.hypot(cEnt.x - e.x, cEnt.y - e.y) <= 3.0) {
              s.evs.push({ x: e.x, y: e.y, t: '🚫 YFL规则: 禁止中锋偷球交递!', c: '#f97316', l: 1.2 });
            }
          } else {
            s.b.car = bestTm.i; s.b.x = bestTm.x; s.b.y = bestTm.y; s.b.z = 1.2;
            s.type = 'run'; s.tgI = bestTm.i;
            s.handoffCount = 1; s.qbHandedOff = true; s.ballTransferred = true;
            s.evs.push({ x: bestTm.x, y: bestTm.y, t: `交递 ${bestTm.id}!`, c: '#38bdf8', l: 1.2 });
            return;
          }
        } else if (e.i !== s.qbI && s.handoffCount === 1) {
          const qbEnt = s.ents[s.qbI];
          if (qbEnt && qbEnt.y <= ly + 0.15 && Math.hypot(qbEnt.x - e.x, qbEnt.y - e.y) <= 3.0) {
            s.b.car = qbEnt.i; s.b.x = qbEnt.x; s.b.y = qbEnt.y; s.b.z = 1.2;
            s.type = 'run'; s.tgI = qbEnt.i;
            s.handoffCount = 2; s.qbUnlockedRun = true;
            s.evs.push({ x: qbEnt.x, y: qbEnt.y, t: '🔄 2次清晰交递! QB解锁跑球过线(仅限跑球)', c: '#38bdf8', l: 1.5 });
            return;
          }
        }
      } else if (e.i === s.qbI) {
        const rb = s.ents.find(o => o.id === 'RB');
        if (rb && Math.hypot(rb.x - e.x, rb.y - e.y) <= 2.8) {
          s.b.car = rb.i; s.b.x = rb.x; s.b.y = rb.y; s.b.z = 1.2;
          s.type = 'run'; s.tgI = rb.i; s.ballTransferred = true;
          s.evs.push({ x: rb.x, y: rb.y, t: '交递 RB!', c: '#38bdf8', l: 1.2 });
          return;
        }
      }
    }

    const canPassBehindLos = carryingBehindLos && !s.qbUnlockedRun && !s.forwardPassUsed && (e.i === s.qbI || (s.rulesMode === 'yfl' && s.doubleQbActive));
    if (canPassBehindLos) {
      if (inp.throwTarget && inp.throwTarget.id) {
        const tgtEnt = s.ents.find(o => o.id === inp.throwTarget.id && o.io && o.i !== e.i);
        if (tgtEnt) {
          launchLeadPassToTarget(s, tgtEnt.i, null, Number(inp.throwTarget.loft) || 0, true, inp.throwTarget.leadX, inp.throwTarget.leadY, e.i);
          return;
        }
      }
      if (inp.throwPoint && Number.isFinite(Number(inp.throwPoint.tx)) && Number.isFinite(Number(inp.throwPoint.ty))) {
        const tgtEnt = inp.throwPoint.tgtId ? s.ents.find(o => o.id === inp.throwPoint.tgtId && o.io && o.i !== e.i) : null;
        launchPassToPoint(s, Number(inp.throwPoint.tx), Number(inp.throwPoint.ty), Number(inp.throwPoint.loft) || 0, tgtEnt ? tgtEnt.i : -1, null, true, e.i);
        return;
      }
      if (inp.quickTgt) {
        const tgtEnt = s.ents.find(o => o.id === inp.quickTgt && o.io && o.i !== e.i);
        if (tgtEnt) {
          launchLeadPassToTarget(s, tgtEnt.i, inp.quickLoft ? 4.4 : null, inp.quickLoft ? 0.8 : 0.0, true, 0, 0, e.i);
          return;
        }
      }
      if (inp.throwRel) {
        launchManualThrow(s, Number(inp.throwRel.yaw) || e.yaw, Number(inp.throwRel.pitch) || 0.25, Number(inp.throwRel.charge) || 0.7, e.i);
      }
    }

    // Manual Flag Pull (Defense normally, or Offense during live INT return!)
    const canPull = s.intRet ? e.io : !e.io;
    if (canPull && (inp.pullAct || trig.lunged) && e.pullCd <= 0 && (!s.realistic || e.cd <= 0) && s.b.st === 0 && s.b.car >= 0) {
      const isLunge = !!trig.lunged;
      const car = s.ents[s.b.car];
      e.pullAttempts += 1;
      if (!isLunge) e.pullAnimT = 0.24;
      if (attemptFlagPull(s, e, car, isLunge ? 2.08 : 1.58, isLunge ? 0.25 : 0.32, ly, isLunge, fw)) return;
      e.pullCd = isLunge ? 0.85 : 0.55;
      e.stg = isLunge ? 0.48 : 0.22;
      s.evs.push({ x: e.x, y: e.y, t: e.id + (isLunge ? ' 飞扑空了!' : ' 扑空!'), c: '#38bdf8', l: 0.9 });
    }
  }

  function launchTippedBall(s, defEnt, deadTxt) {
    defEnt.pbuCount += 1;
    if (s.b.tipped || s.b.z < 0.42) {
      s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'PBU';
      s.txt = deadTxt;
      if (!s.hl) s.evs.push({ x: defEnt.x, y: defEnt.y, t: '拍飞 PBU!', c: '#f97316', l: 2 });
      return true;
    }
    const sideSign = s.rng.next() < 0.5 ? -1 : 1;
    const spdH = Math.hypot(s.b.vx, s.b.vy);
    const nx = spdH > 0.5 ? -s.b.vy / spdH : 1, ny = spdH > 0.5 ? s.b.vx / spdH : 0;
    s.b.vx = -s.b.vx * 0.18 + nx * sideSign * (2.6 + s.rng.next() * 1.4);
    s.b.vy = -s.b.vy * 0.18 + ny * sideSign * (2.6 + s.rng.next() * 1.4);
    s.b.vz = 3.0 + s.rng.next() * 1.4;
    const land = solveLandingFromVel(s.b.x, s.b.y, s.b.z, s.b.vx, s.b.vy, s.b.vz);
    s.b.tx = land.tx; s.b.ty = land.ty; s.b.T = land.T; s.b.el = 0.14;
    s.b.tipped = true; s.b.tipBy = defEnt.id;
    for (const ent of s.ents) {
      if (ent.i === defEnt.i) { ent.tip = true; ent.intTried = true; continue; }
      ent.tip = false; ent.catchTried = false; ent.intTried = false; ent.seeBallTicks = 0;
    }
    if (!s.hl) s.evs.push({ x: s.b.x, y: s.b.y, t: `⚡ ${defEnt.id} 拍球变线! 活球!`, c: '#facc15', l: 1.5 });
    return false;
  }

  function triggerInterception(s, d, txtLabel, failKind = 'INT_CATCH') {
    d.pbuCount += 1;
    s.interceptedBy = d.id;
    if (!s.liveIntReturn) {
      s.done = true; s.b.st = 2; s.out = 'INT'; s.failType = failKind;
      s.txt = txtLabel;
      if (!s.hl) s.evs.push({ x: d.x, y: d.y, t: 'INT!', c: '#ef4444', l: 2 });
      return;
    }
    s.intRet = true;
    s.b.st = 0; s.b.car = d.i;
    s.b.x = d.x; s.b.y = d.y; s.b.z = 1.3;
    if (!s.hl) s.evs.push({ x: d.x, y: d.y, t: '抄截回攻 PICK-SIX!', c: '#ef4444', l: 2.0 });
  }

  function resolveReceiverCatch(s, rec, hd, reachR, ly, gy) {
    rec.catchTried = true;
    const fw = s.w * YM;
    if (rec.x < 0.18 || rec.x > fw - 0.18) {
      s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'OOB';
      s.txt = '边线界外接球无效!';
      if (!s.hl) s.evs.push({ x: rec.x, y: rec.y, t: '出界接球无效!', c: '#f97316', l: 1.4 });
      return true;
    }
    if (s.rulesMode === 'yfl' && rec.steppedOob) {
      s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'OOB';
      s.txt = '界外/端区外返回场内接球无效 (YFL 1.4)';
      if (!s.hl) s.evs.push({ x: rec.x, y: rec.y, t: '出界返场接球无效!', c: '#f97316', l: 1.4 });
      return true;
    }
    const es = s.ents;
    let dd = 99, nd = null;
    for (const de of es) {
      if (de.io) continue;
      const k = Math.hypot(de.x - s.b.x, de.y - s.b.y);
      if (k < dd) { dd = k; nd = de; }
    }
    const isHumanRec = s.humanSet.has(rec.id);
    const timedCatch = isHumanRec && (rec.catchWin > 0 || rec.diveT > 0);

    // Strict vision check (uses independent lookYaw): no blind catches; allow over-the-shoulder basket catch when sprinting deep!
    const rLook = typeof rec.lookYaw === 'number' ? rec.lookYaw : rec.yaw;
    const rfx = -Math.sin(rLook), rfy = Math.cos(rLook);
    const bdx = s.b.x - rec.x, bdy = s.b.y - rec.y, bd = Math.hypot(bdx, bdy);
    const inVx = -s.b.vx, inVy = -s.b.vy, inSpd = Math.hypot(inVx, inVy);
    const recDot = bd > 0.30 ? (rfx * bdx + rfy * bdy) / bd : (inSpd > 0.5 ? (rfx * inVx + rfy * inVy) / inSpd : 1);
    const overShoulder = s.b.el > 0.12 && rec.vy > 2.5 && (s.b.vx * rec.vx + s.b.vy * rec.vy) > 4.0 && recDot >= -0.35;
    if (!isHumanRec && !s.b.isLateral && rec.forgotTurn) {
      s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'DROP';
      s.txt = `${rec.id} 只顾往前跑没回头，球砸后背弹飞!`;
      if (!s.hl) s.evs.push({ x: s.b.x, y: s.b.y, t: '🙈 没回头!', c: '#f97316', l: 1.5 });
      return true;
    }

    const blindMiss = isHumanRec && !s.b.isLateral && ((!rec.lookedAtBall && s.b.el > 0.18) || (recDot < 0.20 && !overShoulder));
    if (blindMiss) {
      s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'DROP';
      s.txt = '背对来球，球砸在后背弹飞! (转身或斜后侧余光追球才可接)';
      if (!s.hl) s.evs.push({ x: s.b.x, y: s.b.y, t: '未回头漏接!', c: '#f97316', l: 1.5 });
      return true;
    }

    const wrSk = isHumanRec && !s.realistic ? 1.0 : (rec.wrSkill ?? 1.0);
    const assisted = s.b.byHuman && !s.realistic;
    const ballSpd = Math.hypot(s.b.vx, s.b.vy, s.b.vz);
    let cp;
    if (hd <= CATCH_CORE_R) {
      cp = assisted ? Math.max(0.96, s.b.eAcc + 0.14) : Math.min(0.95, s.b.eAcc + 0.08);
      if (timedCatch) cp = Math.min(0.99, cp + 0.04);
    } else {
      const stretch = (hd - CATCH_CORE_R) / Math.max(0.15, reachR - CATCH_CORE_R);
      cp = (assisted ? 0.90 : s.b.eAcc) * (1 - 0.38 * stretch) + (timedCatch ? 0.22 : 0);
    }
    if (overShoulder && recDot < 0.20 && !timedCatch) cp -= 0.08;
    if (s.b.z < 0.65 || s.b.z > rec.build.eye + rec.jumpZ) cp -= timedCatch ? 0.02 : 0.08;
    if (wrSk < 0.95) {
      const raw = 1 - wrSk;
      cp *= (0.72 + 0.28 * wrSk);
      if (hd > CATCH_CORE_R) cp -= raw * 0.45;
      if (ballSpd > 16.5) cp -= raw * Math.min(0.32, (ballSpd - 16.5) * 0.045);
    }

    let ip = 0;
    if (!s.b.isLateral) {
      if (dd < 1.05) {
        cp *= timedCatch ? 0.48 : 0.35;
        ip = dd <= hd + 0.20 ? 0.42 : 0.22;
      } else if (dd < 2.15) {
        const k = 1 - (dd - 1.05) / 1.10;
        cp *= 1 - (timedCatch ? 0.36 : 0.48) * k;
        ip = 0.04 + 0.18 * k;
      }
      if (wrSk < 0.95 && dd < 2.15) cp *= (0.78 + 0.22 * wrSk);
    }
    cp = Math.max(0.05, Math.min(0.99, cp));
    ip = Math.max(0, Math.min(0.85, ip));

    const r = s.rng.next();
    if (nd && s.b.z > ballReach(nd, Math.hypot(nd.x-s.b.x,nd.y-s.b.y))) ip=0;
    if (r < ip && nd) {
      triggerInterception(s, nd, `落点被 ${nd.id} 抄截!`, 'INT_CATCH');
      return true;
    }
    if (r < ip + cp) {
      s.b.st = 0; s.b.car = rec.i; s.tgI = rec.i;
      s.b.x = rec.x; s.b.y = rec.y; s.b.z = HC;
      if (!s.intRet) { s.cYds = (rec.y - ly) * MY; s.caughtBy = rec.id; }
      if (!s.intRet && s.rulesMode === 'yfl' && rec.y <= ly - 0.05 && (s.play === 'double_qb' || s.b.isLateral)) {
        s.doubleQbActive = true;
        s.doubleQbRelay = true;
        s.ballTransferred = true;
      }
      const winY = s.intRet ? rec.y <= 0 : rec.y >= gy;
      if (winY) {
        s.done = true;
        s.out = s.intRet ? 'PICK6' : 'TD';
        s.yds = s.intRet ? 0 : (gy - ly) * MY;
        s.txt = s.intRet ? `${rec.id} 接横抛抄截回攻达阵 PICK-SIX!` : (rec.diveT > 0 ? '端区飞扑达阵 TD!' : '端区接球达阵 TD!');
        if (!s.hl) s.evs.push({ x: rec.x, y: rec.y, t: s.intRet ? 'PICK-SIX!' : 'TD!', c: s.intRet ? '#ef4444' : '#22c55e', l: 1.8 });
      } else if (rec.diveT > 0) {
        s.done = true; s.out = s.intRet ? 'INT' : 'FLAG'; s.yds = (rec.y - ly) * MY;
        s.txt = `${rec.id} 飞扑稳稳接球倒地 (${s.yds >= 0 ? '+' : ''}${s.yds.toFixed(1)}码)`;
        if (!s.hl) s.evs.push({ x: rec.x, y: rec.y, t: rec.id + ' 飞扑接球!', c: '#22c55e', l: 1.6 });
      } else {
        if (!s.hl) s.evs.push({ x: rec.x, y: rec.y, t: rec.id + (s.b.tipped ? ' 补接变线球!' : (hd > CATCH_CORE_R ? ' 飞身接球!' : ' 接球成功!')), c: '#22c55e', l: 1.3 });
      }
      return true;
    }
    s.done = true; s.b.st = 2; s.out = 'INC';
    s.failType = dd < 2.15 ? 'PBU' : 'DROP';
    if (dd < 2.15) { s.contestedBy = nd.id; s.txt = `贴防干扰拍掉 (${nd.id})`; }
    else if (wrSk < 0.95 && ballSpd > 17.5) s.txt = `${rec.id} 球速太快弹手脱手! (试着轻挑给柔球)`;
    else if (wrSk < 0.95 && hd > CATCH_CORE_R) s.txt = `${rec.id} 脚步没跟上够球脱手`;
    else if (wrSk < 0.95) s.txt = `${rec.id} 黄油手脱手!`;
    else s.txt = hd > CATCH_CORE_R ? `极限够球脱手 (偏 ${hd.toFixed(1)}m)` : '接球脱手';
    if (!s.hl) s.evs.push({ x: s.b.x, y: s.b.y, t: dd < 2.15 ? '干扰PBU!' : '脱手!', c: '#f97316', l: 1.4 });
    return true;
  }

  /** Shared 3-phase Man Coverage target & velocity-matching calculator (Cushion -> Hip-Pocket -> Break Undercut). */
  function computeManTarget(s, d, targetIdx, bs, fw, qb, eyeOn, lookIdx, levOverride = null) {
    const mx = s.hX[bs + targetIdx], my = s.hY[bs + targetIdx];
    const mvx = s.hVx[bs + targetIdx], mvy = s.hVy[bs + targetIdx];
    const mSpd = Math.hypot(mvx, mvy);
    const lev = levOverride || d.lev || 'neutral';
    const qdx = qb.x - mx, qdy = qb.y - my, qd = Math.hypot(qdx, qdy) || 1;
    const uqx = qdx / qd, uqy = qdy / qd;
    const toCenterX = mx > fw * 0.5 ? -1 : 1;
    const toSideX = -toCenterX;
    const nearSide = (mx < 3.0 || mx > fw - 3.0);

    let lx = 0;
    if (lev === 'inside') lx = toCenterX * 0.65;
    else if (lev === 'outside') lx = toSideX * (nearSide ? 0.15 : 0.65);
    else lx = ((eyeOn && lookIdx === targetIdx) ? uqx : toCenterX) * 0.35;

    let gx, gy2, tvx = mvx, tvy = mvy;
    let maxSpd = d.ms, breakDist = 1.8, isBreakdown = false, crouch = false, forceBackpedal = false;

    if (s.t > 0.78 && my > s.los * YM + 2.2 && mSpd < 3.4 && mvy < 3.2 && Math.abs(mvx) < 2.2) {
      // Stop / Curl / Hitch / Comeback -> step past WR's shoulder into the QB-WR throwing window!
      const jumpSide = Math.abs(lx) > 0.08 ? Math.sign(lx) : toCenterX;
      gx = mx + jumpSide * 0.72 + uqx * 0.35 + mvx * 0.06;
      gy2 = my + mvy * 0.06 + uqy * 0.60;
      tvx = mvx * 0.55; tvy = mvy * 0.55;
      breakDist = 1.6; isBreakdown = true;
      crouch = Math.hypot(gx - d.x, gy2 - d.y) < 1.8;
    } else if (Math.abs(mvx) > 2.3 && mvy < 3.0) {
      // Horizontal Break (Slant / Drag / In / Out) -> drive across upfield/QB hip
      const leadT = 0.13, cutDir = Math.sign(mvx);
      gx = mx + mvx * leadT + cutDir * 0.35 + uqx * 0.35;
      gy2 = my + mvy * leadT + 0.35;
      breakDist = 1.6;
    } else if (mvy >= 2.2) {
      if (my > d.y + 0.5) {
        // Out-of-phase recovery sprint to regain top leverage
        gx = mx + mvx * 0.24 + lx * 0.4;
        gy2 = my + mvy * 0.24 + 1.0;
        breakDist = 1.2;
      } else if (d.y > my + 2.6 && lev !== 'press') {
        // Cushion backpedal matching vertical stem speed
        const cyo = lev === 'deep' ? 1.85 : 1.35;
        gx = mx + mvx * 0.12 + lx;
        gy2 = my + mvy * 0.12 + cyo;
        tvx = mvx * 0.9; tvy = mvy * 0.95;
        breakDist = 2.0; forceBackpedal = true;
      } else {
        // Hip-pocket mirror on WR high shoulder
        const cyo = lev === 'press' ? 0.55 : 0.90;
        gx = mx + mvx * 0.12 + lx;
        gy2 = my + mvy * 0.12 + cyo;
        breakDist = 1.8;
      }
    } else {
      const cyo = lev === 'press' ? 0.65 : (lev === 'deep' ? 1.9 : 1.35);
      gx = mx + mvx * 0.15 + lx;
      gy2 = my + mvy * 0.15 + cyo;
      tvx = mvx * 0.9; tvy = mvy * 0.9;
      breakDist = 1.8;
      forceBackpedal = (d.y > my + 1.8 && d.y > s.los * YM + 2.0);
    }

    // Pick / Rub avoidance: go cleanly over top of crossing receivers instead of colliding
    const toGx = gx - d.x, toGy = gy2 - d.y;
    for (let j = 0; j < s.ents.length; j++) {
      const oe = s.ents[j];
      if (!oe.io || oe.i === s.qbI || oe.i === targetIdx) continue;
      const dx = oe.x - d.x, dy = oe.y - d.y;
      if (Math.hypot(dx, dy) < 1.55 && (dx * toGx + dy * toGy) > 0) {
        gy2 += 0.75;
        break;
      }
    }

    gx = Math.max(0.45, Math.min(fw - 0.45, gx));
    return { gx, gy2, tvx, tvy, maxSpd, breakDist, isBreakdown, crouch, forceBackpedal, faceQb: crouch || forceBackpedal };
  }

  /** Smart Zone coverage helper handling 0 threats, deep/underneath leverage, and 2-threat high-low splits. */
  function computeZoneSplitTarget(s, d, bs, fw, ly, qb, eyeOn, lookIdx) {
    const es = s.ents, n = es.length;
    const threats = [];
    const passStage = (s.b.st === 0 && s.b.car === s.qbI);
    for (let j = 0; j < n; j++) {
      if (!es[j].io || j === s.qbI) continue;
      const ex = s.hX[bs + j], ey = s.hY[bs + j], evx = s.hVx[bs + j], evy = s.hVy[bs + j];
      if (passStage && ey < ly - 0.2) continue;
      const dd = Math.hypot(ex - d.zx, ey - d.zy);
      if (dd <= d.zr * 1.18) {
        const sv = (d.zr * 1.2 - dd) + Math.max(0, ey - ly) * 0.25 + ((eyeOn && j === lookIdx) ? 3.5 : 0);
        threats.push({ j, ex, ey, evx, evy, dd, sv });
      }
    }
    threats.sort((a, b) => b.sv - a.sv);

    const clampZone = (tx, ty, lim = d.zr * 1.12) => {
      const od = Math.hypot(tx - d.zx, ty - d.zy);
      return od > lim ? [d.zx + ((tx - d.zx) / od) * lim, d.zy + ((ty - d.zy) / od) * lim] : [tx, ty];
    };

    if (threats.length === 0) {
      if (eyeOn && Math.hypot(s.hX[bs + lookIdx] - d.zx, s.hY[bs + lookIdx] - d.zy) < d.zr * 1.45) {
        const lx = s.hX[bs + lookIdx], ly2 = s.hY[bs + lookIdx], lvx = s.hVx[bs + lookIdx], lvy = s.hVy[bs + lookIdx];
        const [gx, gy2] = clampZone(lx * 0.8 + qb.x * 0.2 + lvx * 0.2, ly2 * 0.8 + qb.y * 0.2 + lvy * 0.2, d.zr * 1.2);
        return { gx, gy2, tvx: lvx * 0.7, tvy: lvy * 0.7, maxSpd: d.ms, breakDist: 2.0, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: true };
      }
      const distHome = Math.hypot(d.zx - d.x, d.zy - d.y);
      return { gx: d.zx, gy2: d.zy, tvx: 0, tvy: 0, maxSpd: distHome < 1.2 ? d.ms * 0.55 : d.ms, breakDist: 1.8, isBreakdown: distHome < 1.6, crouch: false, forceBackpedal: false, faceQb: distHome < 1.5 };
    }

    if (threats.length === 1) {
      const t0 = threats[0];
      const isDeep = d.zy > ly + 11 * YM;
      let lx = t0.ex + t0.evx * 0.16, ly2 = t0.ey + t0.evy * 0.16;
      if (isDeep) {
        ly2 += 1.20;
      } else {
        const qdx = qb.x - lx, qdy = qb.y - ly2, qd = Math.hypot(qdx, qdy) || 1;
        lx += (qdx / qd) * 0.75;
        ly2 += (qdy / qd) * 0.75;
      }
      const [gx, gy2] = clampZone(lx, ly2, d.zr * 1.15);
      const dist = Math.hypot(gx - d.x, gy2 - d.y);
      return { gx, gy2, tvx: t0.evx * 0.75, tvy: t0.evy * 0.75, maxSpd: d.ms, breakDist: 2.2, isBreakdown: dist < 1.8, crouch: false, forceBackpedal: false, faceQb: dist < 1.4 };
    }

    // 2+ Threats -> High-Low Split midpoint weighted toward primary/QB-eyed threat
    const t0 = threats[0], t1 = threats[1];
    const mx = (t0.ex + t0.evx * 0.12) * 0.58 + (t1.ex + t1.evx * 0.12) * 0.42;
    const my = (t0.ey + t0.evy * 0.12) * 0.58 + (t1.ey + t1.evy * 0.12) * 0.42;
    const [gx, gy2] = clampZone(mx, my, d.zr);
    return {
      gx: Math.max(0.5, Math.min(fw - 0.5, gx)),
      gy2,
      tvx: (t0.evx + t1.evx) * 0.35,
      tvy: (t0.evy + t1.evy) * 0.35,
      maxSpd: d.ms,
      breakDist: 2.0,
      isBreakdown: true,
      crouch: false,
      forceBackpedal: false,
      faceQb: true
    };
  }

  /** Master Defensive AI coordinator for Ball-in-Air, Pursuit, Rusher Breakdown, Man, Robber, Contain, Match & Zone. */
  function computeSmartDefenseMove(s, d, i, ps, bs, pbs, pcr, fw, ly, qb, eyeOn, lookIdx) {
    const es = s.ents, n = es.length;

    // 1. Live INT Return
    if (s.intRet && s.b.car >= 0) {
      if (s.b.car === d.i) {
        let gx = d.x, gy2 = -15;
        for (let j = 0; j < n; j++) {
          const o = es[j]; if (!o.io) continue;
          const dx = d.x - o.x, dy = d.y - o.y, ds = Math.hypot(dx, dy);
          if (ds < 4.5 && o.y <= d.y + 1.2) gx += (dx >= 0 ? 1 : -1) * ((4.5 - ds) / 4.5) * 5;
        }
        if (d.x < 2.2) gx += (2.2 - d.x) * 3.5;
        if (d.x > fw - 2.2) gx -= (d.x - (fw - 2.2)) * 3.5;
        return { gx, gy2, tvx: 0, tvy: 0, maxSpd: d.ms, breakDist: 1.0, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: false };
      }
      const retCar = es[s.b.car];
      return { gx: retCar.x + (d.x >= retCar.x ? 2.5 : -2.5), gy2: retCar.y - 3.0, tvx: retCar.vx * 0.7, tvy: retCar.vy * 0.7, maxSpd: d.ms, breakDist: 1.5, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: false };
    }

    // 2. Ball-In-Air Trajectory Hawking + Timed Jump
    if (pbs === 1) {
      // A deep safety protects the sideline and goal while closer defenders contest the catch.
      if (s.competition && d.y > s.b.ty + 3.0 && Math.abs(d.x - s.b.tx) > 2) {
        const cushion = Math.min(7, Math.abs(d.x - s.b.tx)*.6 + 2);
        return {gx:s.b.tx, gy2:s.b.ty+cushion, tvx:0,tvy:0,maxSpd:d.ms,breakDist:1,isBreakdown:false,faceQb:true};
      }
      const tRem = Math.max(0.05, s.b.T - s.b.el);
      let bestGx = s.hBTx[ps], bestGy = s.hBTy[ps], found = false;
      const fracs = [0.35, 0.60, 0.82, 1.0];
      for (let k = 0; k < fracs.length; k++) {
        const dtS = tRem * fracs[k];
        const e = Math.exp(-KD * dtS), f = (1 - e) / KD;
        const px = s.b.x + s.b.vx * f, py = s.b.y + s.b.vy * f;
        const pz = Math.max(0, s.b.z + (s.b.vz + G / KD) * f - (G / KD) * dtS);
        const dist = Math.hypot(px - d.x, py - d.y);
        if (pz <= d.build.touch + d.build.vertical && dist <= d.ms * dtS * 1.08 + 1.1) {
          bestGx = px; bestGy = py; found = true; break;
        }
      }
      if (!found) {
        const qdx = qb.x - bestGx, qdy = qb.y - bestGy, qd = Math.hypot(qdx, qdy) || 1;
        bestGx += (qdx / qd) * 0.45;
        bestGy += (qdy / qd) * 0.45;
      }
      anticipateHighBall(d, s.b, true);
      return { gx: bestGx, gy2: bestGy, tvx: 0, tvy: 0, maxSpd: d.ms, breakDist: 1.4, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: false };
    }

    // 3. Open-Field Ball-Carrier Pursuit & Breakdown
    if (pbs === 0 && pcr >= 0 && pcr !== s.qbI) {
      const cx2 = s.hX[bs + pcr], cy2 = s.hY[bs + pcr], cvx = s.hVx[bs + pcr], cvy = s.hVy[bs + pcr];
      const dist = Math.hypot(cx2 - d.x, cy2 - d.y);
      let rank = 0;
      for (let j = 0; j < n; j++) {
        if (es[j].io || j === i) continue;
        if (Math.hypot(cx2 - es[j].x, cy2 - es[j].y) < dist - 0.1) rank++;
      }
      if (s.competition) {
        // Project from delayed observations. Outside support takes a deeper cut-off angle.
        const lead = Math.min(2.2, d.rea + dist / (d.ms + 2.4));
        const gx = Math.max(0.25, Math.min(fw - 0.25, cx2 + cvx * Math.min(lead, .68)));
        const gy2 = cy2 + Math.max(cvy, 2.5) * lead + (rank > 1 && dist > 3 ? 1.5 : 0);
        return { gx, gy2, tvx:0, tvy:0, maxSpd:d.ms, breakDist:.5, isBreakdown:false, crouch:dist<1.8 };
      }
      if (d.role === 'contain' && d.y >= cy2 - 1.5 && dist > 2.1) {
        const edgeX = Math.max(0.6, Math.min(fw - 0.6, cx2 + (cx2 >= fw * 0.5 ? 1.25 : -1.25)));
        return { gx: edgeX, gy2: cy2 + cvy * 0.25 + 0.5, tvx: cvx * 0.85, tvy: cvy * 0.8, maxSpd: d.ms, breakDist: 2.2, isBreakdown: dist < 2.6, crouch: dist < 1.85, forceBackpedal: false, faceQb: false };
      }
      if (rank < 2) {
        const lt = Math.min(0.38, dist / (d.ms * 1.25));
        const gx = cx2 + cvx * lt;
        const gy2 = cy2 + cvy * lt + (dist > 2.0 ? 0.45 : 0.15);
        return { gx, gy2, tvx: cvx * 0.85, tvy: cvy * 0.75, maxSpd: d.ms, breakDist: 2.6, isBreakdown: dist < 2.6, crouch: dist < 1.85, forceBackpedal: false, faceQb: false };
      }
      // Trailing safety pursuit angle: deeper & wider so defenders don't clump
      const sideSign = d.x >= cx2 ? 1 : -1;
      return {
        gx: Math.max(0.8, Math.min(fw - 0.8, cx2 + cvx * 0.4 + sideSign * Math.min(3.0, rank * 0.9))),
        gy2: cy2 + cvy * 0.4 + 1.6,
        tvx: cvx * 0.75, tvy: cvy * 0.75,
        maxSpd: d.ms, breakDist: 2.2, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: false
      };
    }

    // 4. Blitz / Rusher: Lane Bracketing + Blocker Avoidance + Pump-Fake Reaction + QB Breakdown
    if (d.role === 'blitz') {
      const qx = s.hX[bs + s.qbI], qy = s.hY[bs + s.qbI], qvx = s.hVx[bs + s.qbI], qvy = s.hVy[bs + s.qbI];
      const dist = Math.hypot(qx - d.x, qy - d.y);
      let laneOff = 0;
      const blitzers = [];
      for (let j = 0; j < n; j++) if (!es[j].io && es[j].role === 'blitz') blitzers.push(es[j]);
      if (blitzers.length >= 2) {
        blitzers.sort((a, b) => a.sx - b.sx);
        const idxB = blitzers.indexOf(d);
        if (idxB >= 0) laneOff = (idxB === 0 ? -0.80 : 0.80);
      }

      if (dist <= 3.0) {
        // Athletic Breakdown in the pocket: chop feet, drop hips, mirror QB sidestep so rusher NEVER overruns!
        const approachMax = d.ms * (dist < 1.8 ? 0.66 : 0.78) * (qb.fakeT > 0.12 ? 0.82 : 1.0);
        return {
          gx: qx + laneOff * 0.4 + qvx * 0.10,
          gy2: qy + 0.38 + qvy * 0.08,
          tvx: qvx * 0.92,
          tvy: qvy * 0.82,
          maxSpd: approachMax,
          breakDist: 3.0,
          isBreakdown: true,
          crouch: dist < 2.35,
          forceBackpedal: false,
          faceQb: true
        };
      }

      const leadT = Math.min(0.24, dist / (d.ms * 1.55));
      let gx = qx + qvx * leadT + laneOff + (Math.abs(qvx) > 0.8 ? Math.sign(qvx) * 0.35 : 0);
      let gy2 = qy + qvy * leadT + 0.35;
      // Avoid slamming straight into Center / RB along the rush path
      for (let j = 0; j < n; j++) {
        const oe = es[j];
        if (!oe.io || oe.i === s.qbI) continue;
        const bx = oe.x - d.x, by = oe.y - d.y, bd = Math.hypot(bx, by);
        if (bd < 1.8 && (bx * (qx - d.x) + by * (qy - d.y)) > 0) {
          gx += (d.x >= oe.x ? 0.95 : -0.95);
          break;
        }
      }
      const fakeSlow = (qb.fakeT > 0.12 && dist < 4.8) ? 0.68 : 1.0;
      return { gx, gy2, tvx: qvx * 0.5, tvy: qvy * 0.5, maxSpd: d.ms * fakeSlow, breakDist: 3.0, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: true };
    }

    // 5. Man Coverage
    if (d.role === 'man' && d.mtI >= 0) {
      return computeManTarget(s, d, d.mtI, bs, fw, qb, eyeOn, lookIdx);
    }

    // 6. Robber (Midfield Rat / Passing-Lane Hawk)
    if (d.role === 'robber') {
      if (qb.fakeT > 0.12) {
        // Brief flash-look toward QB pump fake so realistic fakes buy space
        const fx = -Math.sin(qb.lookYaw ?? qb.yaw), fy = Math.cos(qb.lookYaw ?? qb.yaw);
        return { gx: Math.max(1.0, Math.min(fw - 1.0, d.zx + fx * 2.2)), gy2: d.zy + fy * 1.0, tvx: 0, tvy: 0, maxSpd: d.ms * 0.8, breakDist: 2.0, isBreakdown: true, crouch: false, forceBackpedal: false, faceQb: true };
      }
      if (eyeOn && Math.hypot(s.hX[bs + lookIdx] - d.zx, s.hY[bs + lookIdx] - d.zy) < d.zr * 1.65) {
        const lx = s.hX[bs + lookIdx], ly2 = s.hY[bs + lookIdx], lvx = s.hVx[bs + lookIdx], lvy = s.hVy[bs + lookIdx];
        const px = lx + lvx * 0.48, py = ly2 + lvy * 0.48;
        return { gx: qb.x * 0.26 + px * 0.74, gy2: qb.y * 0.26 + py * 0.74, tvx: lvx * 0.75, tvy: lvy * 0.75, maxSpd: d.ms, breakDist: 1.8, isBreakdown: false, crouch: false, forceBackpedal: false, faceQb: true };
      }
      // Guard deep seams or hunt in-breaking crossers in the throwing lane
      let bi = -1, bs2 = -1e9;
      for (let j = 0; j < n; j++) {
        if (!es[j].io || j === s.qbI) continue;
        const ex = s.hX[bs + j], ey = s.hY[bs + j], evx = s.hVx[bs + j], evy = s.hVy[bs + j];
        const dd = Math.hypot(ex - d.zx, ey - d.zy);
        const crossingIn = Math.abs(evx) > 1.8 && Math.sign(evx) === Math.sign(fw * 0.5 - ex);
        const deepSeam = Math.abs(ex - fw * 0.5) < 5.5 && ey > d.zy - 2.0 && evy > 4.0;
        if (dd <= d.zr * 1.35 || deepSeam) {
          const sv = (d.zr * 1.4 - dd) + (crossingIn ? 3.5 : 0) + (deepSeam ? 4.2 : 0);
          if (sv > bs2) { bs2 = sv; bi = j; }
        }
      }
      if (bi >= 0) {
        const tx = s.hX[bs + bi] + s.hVx[bs + bi] * 0.25, ty = s.hY[bs + bi] + s.hVy[bs + bi] * 0.25;
        return { gx: qb.x * 0.26 + tx * 0.74, gy2: qb.y * 0.26 + ty * 0.74, tvx: s.hVx[bs + bi] * 0.7, tvy: s.hVy[bs + bi] * 0.7, maxSpd: d.ms, breakDist: 2.0, isBreakdown: Math.hypot(tx - d.x, ty - d.y) < 2.2, crouch: false, forceBackpedal: false, faceQb: true };
      }
      const dHome = Math.hypot(d.zx - d.x, d.zy - d.y);
      return { gx: d.zx, gy2: d.zy, tvx: 0, tvy: 0, maxSpd: dHome < 1.2 ? d.ms * 0.55 : d.ms, breakDist: 1.8, isBreakdown: dHome < 1.6, crouch: false, forceBackpedal: false, faceQb: true };
    }

    // 7. Contain (Outside Flat / Edge Seal)
    if (d.role === 'contain') {
      const rtS = d.zx >= fw * 0.5;
      let bi = -1, bs2 = -1e9;
      for (let j = 0; j < n; j++) {
        if (!es[j].io || j === s.qbI) continue;
        const ex = s.hX[bs + j], ey = s.hY[bs + j], dd = Math.hypot(ex - d.zx, ey - d.zy);
        if ((rtS ? ex > fw * 0.42 : ex < fw * 0.58) && dd < d.zr * 1.3 && ey < d.zy + d.zr) {
          const sv = (d.zr - dd) + (rtS ? ex : fw - ex) * 0.35;
          if (sv > bs2) { bs2 = sv; bi = j; }
        }
      }
      if (eyeOn && Math.hypot(s.hX[bs + lookIdx] - d.zx, s.hY[bs + lookIdx] - d.zy) < d.zr * 1.35) bi = lookIdx;
      if (bi >= 0) {
        const tx = s.hX[bs + bi] + s.hVx[bs + bi] * 0.20, ty = s.hY[bs + bi] + s.hVy[bs + bi] * 0.20;
        const gx = Math.max(0.7, Math.min(fw - 0.7, tx + (rtS ? 0.95 : -0.95)));
        const gy2 = Math.max(ly + 0.4, ty + 0.50);
        return { gx, gy2, tvx: s.hVx[bs + bi] * 0.85, tvy: s.hVy[bs + bi] * 0.85, maxSpd: d.ms, breakDist: 2.0, isBreakdown: Math.hypot(gx - d.x, gy2 - d.y) < 1.8, crouch: false, forceBackpedal: false, faceQb: true };
      }
      const dHome = Math.hypot(d.zx - d.x, d.zy - d.y);
      return { gx: d.zx, gy2: d.zy, tvx: 0, tvy: 0, maxSpd: dHome < 1.2 ? d.ms * 0.55 : d.ms, breakDist: 1.8, isBreakdown: dHome < 1.5, crouch: false, forceBackpedal: false, faceQb: true };
    }

    // 8. Pattern-Match (Carry vertical + Pass-off shallow crossers)
    if (d.role === 'match') {
      if (d.mI >= 0) {
        const mex = s.hX[bs + d.mI], mey = s.hY[bs + d.mI];
        const leftZoneShallow = (mey < d.zy - 3.6 && Math.abs(mex - d.zx) > d.zr * 1.05);
        if (leftZoneShallow) {
          for (let j = 0; j < n; j++) {
            if (!es[j].io || j === s.qbI || j === d.mI) continue;
            const ey = s.hY[bs + j], evy = s.hVy[bs + j];
            if (Math.hypot(s.hX[bs + j] - d.zx, ey - d.zy) <= d.zr && ey > ly + 2.5 * YM && evy > 1.2) {
              d.mI = -1; // Pass off shallow crosser cleanly!
              break;
            }
          }
        }
      }
      if (d.mI < 0) {
        let bi = -1, bs2 = -1e9;
        for (let j = 0; j < n; j++) {
          if (!es[j].io || j === s.qbI) continue;
          const ex = s.hX[bs + j], ey = s.hY[bs + j], evy = s.hVy[bs + j];
          const dd = Math.hypot(ex - d.zx, ey - d.zy);
          if (dd <= d.zr * 0.95 && ey > ly + 2.5 * YM && evy > 1.2) {
            const sv = (ey - ly) + (d.zr - dd) * 0.7;
            if (sv > bs2) { bs2 = sv; bi = j; }
          }
        }
        if (bi >= 0) d.mI = bi;
      }
      if (d.mI >= 0) {
        return computeManTarget(s, d, d.mI, bs, fw, qb, eyeOn, lookIdx, 'deep');
      }
      return computeZoneSplitTarget(s, d, bs, fw, ly, qb, eyeOn, lookIdx);
    }

    // 9. Zone (default)
    return computeZoneSplitTarget(s, d, bs, fw, ly, qb, eyeOn, lookIdx);
  }

  // At the final drop step, scan routes once. Leave a real read interval
  // before the release, so a defender can still break on the passer's gaze.
  function readCoverage(s) {
    const qb = s.ents[s.qbI], lead = Math.max(0,s.tt-s.t);
    const arm = s.qbS*(1-.18*getPressureFactor(s));
    // Project defenders from the QB's last observation, with a delay
    // determined by that player's reaction time.
    const delay = s.realistic ? Math.min(s.step, Math.round(qb.rea / DT)) : 0;
    const base = (s.step - delay) * MENT;
    let best = -Infinity, choice = s.tgI;
    for (const r of s.ents) {
      if (!r.io || r.i===s.qbI || r.steppedOob) continue;
      const human = s.humanSet.has(r.id);
      const initial = predPosFromState(r,lead+.45,s.w,human);
      const first = solvePassToPoint(qb.x,qb.y,initial.x,initial.y,arm);
      const goal = predPosFromState(r,lead+first.T,s.w,human);
      const pass = solvePassToPoint(qb.x,qb.y,goal.x,goal.y,arm);
      if (!pass.sol.ok || pass.ty > (FLEN+s.ez)*YM) continue;
      const arc = sampleTrajectory(qb.x,qb.y,H0,pass.bvx,pass.bvy,pass.bvz,pass.T,10);
      let space = 5, lane = 3;
      for (const d of s.ents) {
        if (d.io) continue;
        const index = base + d.i;
        const x = delay ? s.hX[index] : d.x, y = delay ? s.hY[index] : d.y;
        const vx = delay ? s.hVx[index] : d.vx, vy = delay ? s.hVy[index] : d.vy;
        for (let k=2;k<=10;k++) {
          const point = arc[k],dt = delay*DT + Math.min(.55,lead+pass.T*k/10);
          const gap = Math.hypot(point.x-x-vx*dt,point.y-y-vy*dt);
          if (k===10) space=Math.min(space,gap);
          else if (point.z<=DREACH) lane=Math.min(lane,gap);
        }
      }
      const gain = Math.min(FLEN,pass.ty*MY)-s.los;
      let score = 1.5*space + Math.min(14,gain)*.32 + Math.min(2,lane)
        - (lane<1.3?5:0) - (space<1.5?4:0) + (r.i===s.tgI?2:0);
      if (s.realistic && s.objective) {
        const short = Math.max(0, s.objective.yards - gain);
        if (!short) score += s.objective.mustReach ? 6 : 1.5;
        else if (s.objective.mustReach) score -= Math.min(12, short * 0.75);
      }
      if (score>best) {best=score;choice=r.i;}
    }
    return choice;
  }

  // Read a closing rusher from the same delayed view as the coverage read.
  // Move across the rush, keeping enough room to stop before the sideline.
  function moveInPocket(s, qb, fw) {
    const delay = Math.min(s.step, Math.round(qb.rea / DT));
    const base = (s.step - delay) * MENT;
    let nearest = 4.2, side = 0;
    for (const d of s.ents) {
      if (d.io) continue;
      const i = base + d.i;
      const dx = s.hX[i] + s.hVx[i] * delay * DT - qb.x;
      const dy = s.hY[i] + s.hVy[i] * delay * DT - qb.y;
      const gap = Math.hypot(dx, dy);
      if (gap >= nearest || (gap > 2 && dx * s.hVx[i] + dy * s.hVy[i] >= 0)) continue;
      nearest = gap;
      side = dx > 0 ? -1 : 1;
    }
    if (side && (qb.x < 2.5 || qb.x > fw - 2.5)) side = qb.x < fw / 2 ? 1 : -1;
    const depth = (s.los - 5.2) * YM;
    const drop = qb.y > depth ? -1 : 0;
    const speed = side ? qb.ms * 0.78 : drop ? 2.2 : qb.ms;
    [qb.vx, qb.vy] = steer(qb.vx, qb.vy, side, drop, speed, qb.ac, qb.cod);
    qb.x += qb.vx * DT;
    qb.y += qb.vy * DT;
  }

  function stepSim(s, humanInputs = {}) {
    if (s.done) return;
    if (s.phase === 'PRE_SNAP') {
      for (const e of s.ents) {
        const inp = humanInputs[e.id];
        if (inp) stepHumanEntity(s, e, inp, s.w * YM, s.los * YM);
      }
      recSnap(s);
      return;
    }

    if (s.step === 0) recSnap(s);
    const fw = s.w * YM, gy = FLEN * YM, ly = s.los * YM, es = s.ents, n = es.length, qb = es[s.qbI], te = es[s.tgI];
    if (s.competition && s.b.st === 0 && s.b.car >= 0 && s.b.car !== s.qbI) {
      // Securing the ball limits the carrier's stride. Keep this identical for human and CPU runs.
      const runner = es[s.b.car];
      runner.ms = runner.freeSpeed * 0.87;
    }
    const qbHuman = s.humanSet.has('QB');
    if (s.realistic) {
      // A failed reach still costs time when control changes hands.
      for (const e of es) {
        const manual = s.humanSet.has(e.id) && humanInputs[e.id];
        if (e.pullCd > 0 && !manual) e.pullCd = Math.max(0, e.pullCd - DT);
        if (e.cd > 0 && (e.io || manual)) e.cd = Math.max(0, e.cd - DT);
        if (e.io && !manual && e.stg > 0) e.stg = Math.max(0, e.stg - DT);
      }
    }

    // Detect Blitzers Crossing LOS -> unlock QB Scramble (IFAF mode only; YFL requires 2 handoffs!)
    if (s.b.st === 0 && s.b.car === s.qbI && !s.blitzCrossed) {
      for (const d of es) {
        if (!d.io && d.y < ly - 0.15) {
          s.blitzCrossed = true;
          if (s.rulesMode !== 'yfl') {
            s.evs.push({ x: qb.x, y: qb.y, t: '冲传过线! QB 可持球冲跑!', c: '#38bdf8', l: 1.3 });
          }
          break;
        }
      }
    }

    // 1. AI QB Throw / Handoff (only when QB is AI)
    if (!qbHuman && s.b.st === 0 && s.b.car === s.qbI) {
      if (s.type === 'run' && s.t >= s.tt) {
        const handoffDist = Math.hypot(te.x - qb.x, te.y - qb.y);
        if (handoffDist <= 2.4 && te.y <= ly + 0.25 && qb.y <= ly + 0.25) {
          s.b.car = s.tgI; s.b.x = te.x; s.b.y = te.y; s.b.z = 1.2;
          s.ballTransferred = true;
          if (!s.hl) s.evs.push({ x: te.x, y: te.y, t: '交递 ' + te.id, c: '#38bdf8', l: 1.2 });
        } else if (s.t >= s.tt + 0.45) {
          s.done = true; s.out = 'INC'; s.failType = 'BAD_HANDOFF';
          s.txt = '交递失败: 跑卫远离交递点';
          return;
        }
      } else if (s.type === 'pass') {
        if (s.readCoverage && !s.checkedCoverage && s.t>=s.tt-.26) {
          s.checkedCoverage=true;
          const choice=readCoverage(s);
          if (choice!==s.tgI) {
            s.switched=true;
            s.secI=choice;
            // Leaving the first read costs a reaction beat before the new throw.
            s.secT = s.realistic ? s.tt + qb.rea : Math.max(s.t + .22, s.tt);
          }
        }
        if (!s.switched && s.t >= s.tt) {
          if (s.dual && s.secI >= 0 && s.secI !== s.tgI) {
            const fx = te.x + te.vx * 0.45, fy = te.y + te.vy * 0.45;
            let locked = false, r1MinD = 99;
            for (let i = 0; i < n; i++) {
              const d = es[i]; if (d.io) continue;
              const curD = Math.hypot(d.x - te.x, d.y - te.y);
              if (curD < r1MinD) r1MinD = curD;
              const futD = Math.hypot((d.x + d.vx * 0.35) - fx, (d.y + d.vy * 0.35) - fy);
              if ((curD < 1.50 && d.y >= te.y - 0.65) || curD < 1.15 || futD < 1.85) { locked = true; break; }
            }
            if (!locked) {
              const pr = getPressureFactor(s), eV = s.qbS * (1 - 0.18 * pr);
              const pd = predPosFromState(te, 0.45, s.w, s.humanSet.has(te.id));
              const pass = solvePassToPoint(qb.x, qb.y, pd.x, pd.y, eV, 0, s.apOverride);
              const pts = sampleTrajectory(qb.x, qb.y, H0, pass.bvx, pass.bvy, pass.bvz, pass.T, 12);
              for (let k = 2; k < pts.length - 1 && !locked; k++) {
                const pt = pts[k];
                for (let i = 0; i < n; i++) {
                  const d = es[i]; if (d.io) continue;
                  const hd = Math.hypot(d.x - pt.x, d.y - pt.y);
                  if (hd < 1.20 && pt.z <= ballReach(d, hd, true)) { locked = true; break; }
                }
              }
            }
            const r2 = es[s.secI];
            let r2MinD = 99;
            for (let i = 0; i < n; i++) {
              const d = es[i]; if (d.io) continue;
              const cd = Math.hypot(d.x - r2.x, d.y - r2.y);
              if (cd < r2MinD) r2MinD = cd;
            }
            if (locked && r2MinD >= r1MinD - 0.25) {
              s.switched = true;
              s.lookIdx = s.secI;
              s.secT = Math.max(s.t + 0.26, s.secT);
              if (!s.hl) s.evs.push({ x: qb.x, y: qb.y, t: te.id + '受阻→看二读' + r2.id, c: '#38bdf8', l: 1.1 });
            } else {
              launchLeadPassToTarget(s, s.tgI, s.apOverride);
            }
          } else {
            launchLeadPassToTarget(s, s.tgI, s.apOverride);
          }
        } else if (s.switched && s.t >= s.secT) {
          const secAp = s.secAp !== null && s.secAp !== undefined ? s.secAp : s.apOverride;
          launchLeadPassToTarget(s, s.secI, secAp);
        }
      }
    }

    // 2. Step Offense
    for (let i = 0; i < n; i++) {
      const e = es[i]; if (!e.io) continue;
      if (s.humanSet.has(e.id) && humanInputs[e.id]) {
        stepHumanEntity(s, e, humanInputs[e.id], fw, ly);
        if (s.done) return;
        continue;
      }
      advanceJump(e, DT);
      anticipateHighBall(e, s.b, false);
      if (s.intRet && s.b.car >= 0) {
        const retCar = es[s.b.car];
        const [vx, vy] = steer(e.vx, e.vy, retCar.x - e.x, retCar.y - e.y, e.ms, e.ac, e.cod);
        e.vx = vx; e.vy = vy; e.x += vx * DT; e.y += vy * DT;
        if (Math.hypot(vx, vy) > 0.3) e.yaw = Math.atan2(-vx, vy);
        continue;
      }
      if (i === s.qbI) {
        if (s.type === 'run' && s.b.st === 0 && s.b.car === s.qbI) {
          const [vx, vy] = steer(e.vx, e.vy, te.x - e.x, te.y - e.y, e.ms * 0.68, e.ac, e.cod);
          e.vx = vx; e.vy = vy; e.x += vx * DT; e.y += vy * DT;
        } else if (s.realistic && s.b.st === 0 && s.b.car === s.qbI) {
          moveInPocket(s, e, fw);
        } else if (s.b.st === 0 && s.b.car === s.qbI && e.y > (s.los - 5.2) * YM) {
          e.vy = -2.2; e.y += e.vy * DT;
        } else { const qd = Math.exp(-6.6 * DT); e.vx *= qd; e.vy *= qd; }
        const read = s.switched && s.secI>=0 ? es[s.secI] : te;
        e.yaw = Math.atan2(-(read.x - e.x), Math.max(0.5, read.y - e.y));
        e.lookYaw = e.yaw;
        if (e.throwAnimT > 0) e.throwAnimT = Math.max(0, e.throwAnimT - DT);
        continue;
      }
      if (s.t < e.sd) continue;
      let trackingIncoming = false;
      if (s.b.st === 0 && s.b.car === i) {
        if (s.type === 'run' && e.wi < e.rt.length) stepWP(e, fw, true);
        else {
          let gx = 0, gy2 = 10;
          for (let j = 0; j < n; j++) {
            const d = es[j]; if (d.io) continue;
            const dx = e.x - d.x, dy = e.y - d.y, ds = Math.hypot(dx, dy);
            if (ds < 4.5 && d.y >= e.y - 1.2) gx += (dx >= 0 ? 1 : -1) * ((4.5 - ds) / 4.5) * 5;
          }
          if (e.x < 2.2) gx += (2.2 - e.x) * 3.5;
          if (e.x > fw - 2.2) gx -= (e.x - (fw - 2.2)) * 3.5;
          const [vx, vy] = steer(e.vx, e.vy, gx, gy2, e.ms, e.ac, e.cod);
          e.vx = vx; e.vy = vy; e.x += vx * DT; e.y += vy * DT;
        }
      } else if (s.b.st === 1 && !e.forgotTurn && s.b.el >= e.rea * ((s.realistic ? 1 : 0.35) + (1 - (e.wrSkill ?? 1)) * 1.45)) {
        const aimX = s.b.el > s.b.T ? s.b.x : s.b.tx;
        const aimY = s.b.el > s.b.T ? s.b.y : s.b.ty;
        const distToLand = Math.hypot(aimX - e.x, aimY - e.y);
        let isClosestToLand = (i === s.tgI);
        if (!isClosestToLand && distToLand < 12.0) {
          isClosestToLand = true;
          for (const oe of es) {
            if (!oe.io || oe.i === s.qbI || oe.i === i) continue;
            if (Math.hypot(aimX - oe.x, aimY - oe.y) < distToLand - 0.15) { isClosestToLand = false; break; }
          }
        }
        if (isClosestToLand || distToLand < 4.0) {
          const [vx, vy] = steer(e.vx, e.vy, aimX - e.x, aimY - e.y, e.ms, e.ac, e.cod);
          e.vx = vx; e.vy = vy; e.x += vx * DT; e.y += vy * DT;
          if (distToLand < 5.5 || s.b.el >= s.b.T * 0.52) trackingIncoming = true;
        } else {
          stepWP(e, fw, true);
        }
      } else {
        stepWP(e, fw, true);
      }
      if (trackingIncoming && Math.hypot(s.b.x - e.x, s.b.y - e.y) > 0.2) e.yaw = Math.atan2(-(s.b.x - e.x), s.b.y - e.y);
      else if (Math.hypot(e.vx, e.vy) > 0.35) e.yaw = Math.atan2(-e.vx, e.vy);
    }

    // 3. Determine where QB is looking (for AI Robbers/Zones to read HUMAN QB's actual eyes!)
    let lookIdx = s.switched && s.secI >= 0 ? s.secI : s.tgI;
    let eyeOn = false;
    if (s.b.st === 0 && s.b.car === s.qbI) {
      if (qbHuman) {
        // Find offensive receiver closest to human QB's gaze ray (supports Alt free-look lookOff!)
        const qLook = typeof qb.lookYaw === 'number' ? qb.lookYaw : qb.yaw;
        const qfx = -Math.sin(qLook), qfy = Math.cos(qLook);
        let bestDot = -2;
        for (const e of es) {
          if (!e.io || e.i === s.qbI) continue;
          const dx = e.x - qb.x, dy = e.y - qb.y, ds = Math.hypot(dx, dy);
          if (ds > 0.2) {
            const dot = (dx * qfx + dy * qfy) / ds;
            if (dot > bestDot) { bestDot = dot; lookIdx = e.i; }
            if (s.t >= 0.20 && dot > 0.90) e.qbStareTicks += 1;
          }
        }
        if (s.t >= 0.20) s.qbTotalPreThrowTicks += 1;
        eyeOn = (s.t >= 0.45 && bestDot > 0.82 && qb.fakeT <= 0);
      } else {
        const lookT = s.switched ? s.secT : s.tt;
        eyeOn = (s.type === 'pass' && s.eye > 0.01 && s.t >= Math.max(0.42, lookT - s.eye));
      }
    }
    s.lookIdx = lookIdx;

    // 4. Step Defense
    for (let i = 0; i < n; i++) {
      const d = es[i]; if (d.io) continue;
      if (s.humanSet.has(d.id) && humanInputs[d.id]) {
        stepHumanEntity(s, d, humanInputs[d.id], fw, ly);
        if (s.done) return;
        continue;
      }
      advanceJump(d, DT);
      d.crouch = false;
      d.backpedal = false;

      if (d.cd > 0) d.cd -= DT;
      if (d.stg > 0) { d.stg -= DT; const sdmp = Math.exp(-5.4 * DT); d.vx *= sdmp; d.vy *= sdmp; d.x += d.vx * DT; d.y += d.vy * DT; continue; }
      const ps = Math.max(0, s.step - Math.max(0, Math.round(d.rea / DT))), bs = ps * MENT, pbs = s.hBS[ps], pcr = s.hCar[ps];

      if (d.role === 'custom' && d.rt && d.rt.length && pbs !== 1 && !(pbs === 0 && pcr >= 0 && pcr !== s.qbI) && !s.intRet) {
        stepWP(d, fw, false);
        if (Math.hypot(d.vx, d.vy) > 0.4) d.yaw = Math.atan2(-d.vx, d.vy);
        else d.yaw = Math.atan2(-(qb.x - d.x), qb.y - d.y);
        continue;
      }

      const plan = computeSmartDefenseMove(s, d, i, ps, bs, pbs, pcr, fw, ly, qb, eyeOn, lookIdx);
      const [vx, vy] = steerSmart(d.x, d.y, d.vx, d.vy, plan.gx, plan.gy2, plan.tvx, plan.tvy, plan.maxSpd, d.ac, d.cod, plan.breakDist, plan.isBreakdown);
      d.vx = vx; d.vy = vy; d.x += vx * DT; d.y += vy * DT;
      d.crouch = !!plan.crouch;

      // YFL Rule 2.3: Non-7yd AI defenders must respect the rush line until ball is transferred
      if (s.rulesMode === 'yfl' && !s.intRet && s.b.st === 0 && s.b.car === s.qbI && !s.ballTransferred && !d.canRush && d.y < ly + 0.15) {
        d.y = ly + 0.15;
        if (d.vy < 0) d.vy = 0;
      }
      // Realistic DB backpedal -> hip-flip turn
      let isBk = !!plan.forceBackpedal;
      if (!isBk && !s.intRet && pbs === 0 && pcr === s.qbI && d.vy > 0.35 && d.y > ly + 2.2) {
        let minWr = 99, wrBehind = false;
        for (const oe of es) {
          if (!oe.io || oe.i === s.qbI) continue;
          const distW = Math.hypot(oe.x - d.x, oe.y - d.y);
          if (distW < minWr) minWr = distW;
          if (oe.y >= d.y - 1.0 && distW < 6.0) wrBehind = true;
        }
        if (minWr > 3.2 && !wrBehind) isBk = true;
      }
      d.backpedal = isBk;
      if (isBk || plan.faceQb) {
        d.yaw = Math.atan2(-(qb.x - d.x), qb.y - d.y);
      } else if (pbs === 1 && Math.hypot(s.b.x - d.x, s.b.y - d.y) > 0.3) {
        d.yaw = Math.atan2(-(s.b.x - d.x), s.b.y - d.y);
      } else if (Math.hypot(d.vx, d.vy) > 0.4) {
        d.yaw = Math.atan2(-d.vx, d.vy);
      } else {
        d.yaw = Math.atan2(-(qb.x - d.x), qb.y - d.y);
      }
    }

    // Resolve solid player-to-player & goalpost collisions before OOB/rush/pull checks
    resolvePlayerCollisions(s, fw, ly);

    // YFL Track OOB receivers & check Illegal Rush (non-7yd defender crossing LOS before ball transfer)
    for (const e of es) {
      if (e.io && e.i !== s.qbI && !(s.b.st === 0 && s.b.car === e.i)) {
        if (e.x < 0.05 || e.x > fw - 0.05 || e.y > (FLEN + s.ez) * YM - 0.05) e.steppedOob = true;
      }
    }
    if (s.rulesMode === 'yfl' && !s.intRet && s.b.st === 0 && s.b.car === s.qbI && !s.ballTransferred) {
      for (const d of es) {
        if (!d.io && !d.canRush && d.y < ly - 0.30) {
          triggerPenalty(s, 'PEN_DEF', 5, false, `🚩 YFL非法杀四 (${d.id} 未满7码线越线冲传 · 防守罚5码不减档)`, '🚩 非法杀四 +5码!');
          return;
        }
      }
    }

    // Track separation telemetry
    for (const e of es) {
      if (!e.io || e.i === s.qbI) continue;
      let md = 99;
      for (const d of es) if (!d.io) md = Math.min(md, Math.hypot(d.x - e.x, d.y - e.y));
      if (md > e.maxSep) e.maxSep = md;
    }

    // 5. Ball & Resolution
    if (s.b.st === 0) {
      const car = es[s.b.car];
      s.b.x = car.x; s.b.y = car.y; s.b.z = 1.3;
      if (s.intRet) {
        if (car.x < 0 || car.x > fw) { s.done = true; s.out = 'INT'; s.yds = (car.y - ly) * MY; s.txt = `${car.id} 抄截回攻出界`; return; }
        if (car.y <= 0) { s.done = true; s.out = 'PICK6'; s.yds = 0; s.txt = `${car.id} 抄截回攻达阵 PICK-SIX!`; s.evs.push({ x: car.x, y: car.y, t: 'PICK-SIX!', c: '#ef4444', l: 2.2 }); return; }
        for (let i = 0; i < n; i++) {
          const o = es[i]; if (!o.io || o.cd > 0 || o.stg > 0) continue;
          if (s.realistic && o.pullCd > 0) continue;
          const pullRad = s.realistic ? 1.05 : s.humanSet.has(o.id) ? 0.90 : FPULL;
          if (Math.hypot(o.x - car.x, o.y - car.y) <= pullRad) {
            if (attemptFlagPull(s, o, car, pullRad, -1.0, ly, false, fw)) {
              s.out = 'INT'; s.txt = `${car.id} 抄截回攻后被 ${o.id} 拔旗!`;
              return;
            }
            o.cd = 0.62; o.stg = 0.34;
          }
        }
      } else {
        if (car.x < 0 || car.x > fw) { s.done = true; s.out = 'OOB'; s.yds = (car.y - ly) * MY; s.txt = `出界 (${s.yds.toFixed(1)}码)`; return; }
        if (s.rulesMode === 'yfl' && s.doubleQbRelay && car.y > ly + 0.25) {
          triggerPenalty(s, 'PEN_OFF', -5, true, '🚩 YFL犯规: 双四分位传导后非法跑球 (-5码·减1档)', '🚩 双QB非法跑球!');
          return;
        }
        if (car.y >= gy) { s.done = true; s.out = 'TD'; s.yds = (gy - ly) * MY; s.txt = `达阵 TD! (+${s.yds.toFixed(1)}码)`; if (!s.hl) s.evs.push({ x: car.x, y: car.y, t: 'TD!', c: '#22c55e', l: 2 }); return; }

        // Runner Dive Down-by-Contact (realistic flag rule: knees/elbows touching turf = dead ball at spot)
        if (s.b.car !== s.qbI) {
          if (car.diveT > 0.05) car.doveWithBall = true;
          else if (car.doveWithBall && car.diveT <= 0.04) {
            s.done = true; s.out = 'FLAG'; s.yds = (car.y - ly) * MY;
            s.txt = `${car.id} 倒地即死球 (${s.yds >= 0 ? '+' : ''}${s.yds.toFixed(1)}码)`;
            if (!s.hl) s.evs.push({ x: car.x, y: car.y, t: '倒地死球!', c: '#f97316', l: 1.4 });
            return;
          }
        }

        // 7-Second Pass Clock Violation (cleared once QB scrambles across LOS!)
        if (s.b.car === s.qbI && (s.type === 'pass' || s.competition && !s.qbUnlockedRun) && qb.y <= ly + 0.1 && s.t >= PASS_CLOCK) {
          s.done = true; s.out = 'INC'; s.failType = 'SACK'; s.yds = 0;
          s.txt = '7秒传球超时违例 (死球消耗一档)';
          if (!s.hl) s.evs.push({ x: qb.x, y: qb.y, t: '7秒超时!', c: '#ef4444', l: 1.8 });
          return;
        }

        for (let i = 0; i < n; i++) {
          const d = es[i]; if (d.io || d.cd > 0 || d.stg > 0) continue;
          const isHumanDef = s.humanSet.has(d.id);
          if (s.realistic && d.pullCd > 0) continue;
          const pullRad = s.realistic ? 1.05 : isHumanDef ? 0.82 : FPULL;
          if (Math.hypot(d.x - car.x, d.y - car.y) <= pullRad) {
            if (attemptFlagPull(s, d, car, pullRad, -1.0, ly, false, fw)) return;
            d.cd = 0.62; d.stg = 0.34;
            if (!s.hl) s.evs.push({ x: car.x, y: car.y, t: d.id + ' 拔空!', c: '#38bdf8', l: 0.9 });
          }
        }
      }
    } else if (s.b.st === 1) {
      // Exact 3D aerodynamic step
      const e = Math.exp(-KD * DT), f = (1 - e) / KD;
      s.b.x += s.b.vx * f; s.b.y += s.b.vy * f;
      s.b.z = Math.max(0, s.b.z + (s.b.vz + G / KD) * f - (G / KD) * DT);
      s.b.vx *= e; s.b.vy *= e; s.b.vz = (s.b.vz + G / KD) * e - G / KD;
      s.b.el += DT;

      // Immediate out-of-bounds check
      if (s.b.x < -0.5 || s.b.x > fw + 0.5 || s.b.y > (FLEN + s.ez) * YM + 0.5 || s.b.y < -s.ez * YM - 0.5) {
        s.done = true; s.b.st = 2; s.out = 'INC'; s.failType = 'OOB'; s.txt = '传球出界'; return;
      }

      const u = s.b.el, T = Math.max(0.15, s.b.T);

      // Active human defender INT (RMB, strict vision check) & PBU Swat (E, live tipped ball!)
      if (u >= 0.10) {
        for (let i = 0; i < n; i++) {
          const d = es[i]; if (d.io || !s.humanSet.has(d.id)) continue;
          const hd = Math.hypot(d.x - s.b.x, d.y - s.b.y);
          const dLook = typeof d.lookYaw === 'number' ? d.lookYaw : d.yaw;
          const dfx = -Math.sin(dLook), dfy = Math.cos(dLook);
          const bdx = s.b.x - d.x, bdy = s.b.y - d.y, bd = Math.hypot(bdx, bdy);
          const inVx = -s.b.vx, inVy = -s.b.vy, inSpd = Math.hypot(inVx, inVy);
          const defDot = bd > 0.25 ? (dfx * bdx + dfy * bdy) / bd : (inSpd > 0.5 ? (dfx * inVx + dfy * inVy) / inSpd : 1);

          if (d.intWin > 0 && !d.intTried && hd <= 1.60 && s.b.z >= 0.25 && s.b.z <= ballReach(d, hd)) {
            d.intTried = true;
            if (defDot < 0.25) {
              s.evs.push({ x: d.x, y: d.y, t: '背对来球无法抄截!', c: '#fb923c', l: 1.0 });
            } else {
              const ip = Math.min(0.94, 0.72 + 0.18 * (1 - hd / 1.65));
              if (s.rng.next() < ip) { triggerInterception(s, d, `被 ${d.id} 飞身抄截!`); return; }
              if (launchTippedBall(s, d, `被 ${d.id} 干脆拍掉!`)) return;
              break;
            }
          }
          if (d.swatWin > 0 && !d.tip && hd <= 1.92 && s.b.z >= 0.20 && s.b.z <= ballReach(d, hd, true) && (defDot >= 0.05 || hd < 0.85)) {
            d.tip = true;
            const sp = Math.min(0.94, 0.78 + 0.16 * (1 - hd / 1.95));
            if (s.rng.next() < sp) {
              if (launchTippedBall(s, d, `被 ${d.id} 凌空拍飞 PBU!`)) return;
              break;
            }
          }
        }
      }

      if (u / T > 0.12 && u / T < 0.92 && !s.b.isLateral) {
        for (let i = 0; i < n; i++) {
          const d = es[i]; if (d.io || d.tip) continue;
          const isH = s.humanSet.has(d.id);
          const hd = Math.hypot(d.x - s.b.x, d.y - s.b.y);
          const dLook = typeof d.lookYaw === 'number' ? d.lookYaw : d.yaw;
          const dfx = -Math.sin(dLook), dfy = Math.cos(dLook);
          const bdx = s.b.x - d.x, bdy = s.b.y - d.y, bd = Math.hypot(bdx, bdy);
          const defDot = bd > 0.25 ? (dfx * bdx + dfy * bdy) / bd : 1;
          const reachZ = ballReach(d, hd, true);
          const reachR = isH ? (d.jumpZ > 0.1 ? 1.35 : 1.15) : 1.25;
          if (hd < reachR && (defDot >= (isH ? 0.25 : 0.05) || hd < 0.60)) {
            if (s.b.z <= reachZ) {
              d.tip = true;
              const tpBase = isH ? 0.24 : 0.30;
              const tp = Math.min(0.92, tpBase + 0.62 * Math.max(0.2, (reachZ - s.b.z) / 1.05) * Math.max(0.25, 1 - hd / (reachR + 0.1)));
              if (s.rng.next() < tp) {
                const intRate = s.b.z > ballReach(d, hd) ? 0 : (defDot >= 0.25) ? (d.jumpZ > 0.1 ? 0.62 : 0.45) : 0.08;
                if (s.rng.next() < intRate) { triggerInterception(s, d, `半路被 ${d.id} 抄截!`, 'INT_LANE'); return; }
                if (launchTippedBall(s, d, `半路被 ${d.id} 拍掉!`)) return;
                break;
              }
            }
          }
        }
      }

      // 3D mid-flight & arrival receiver catch detection (supports laterals & live tipped balls!)
      if (u >= 0.12 && s.b.z >= CATCH_MIN_Z) {
        const cands = [];
        for (const oe of es) {
          if (oe.catchTried) continue;
          if (s.intRet) {
            if (oe.io || oe.i === s.b.fromCar) continue;
          } else {
            if (!oe.io) continue;
            if (!s.b.isLateral && oe.i === s.qbI) continue;
            if (s.b.isLateral && oe.i === s.b.fromCar) continue;
          }
          cands.push({ oe, hd: Math.hypot(oe.x - s.b.x, oe.y - s.b.y) });
        }
        cands.sort((a, b) => a.hd - b.hd);
        for (const { oe, hd } of cands) {
          const isHumanRec = s.humanSet.has(oe.id);
          const timedCatch = isHumanRec && (oe.catchWin > 0 || oe.diveT > 0);
          const maxZ = ballReach(oe, hd) - (isHumanRec && !timedCatch ? 0.08 : 0);
          if (s.b.z > maxZ) continue;
          // Prevent early snag by non-targeted teammates on rising deep throws
          if (!timedCatch && !s.b.tipped && !s.b.isLateral && oe.i !== s.tgI && u < T * 0.58 && s.b.vz > 0.3) continue;
          const reachR = (oe.diveT > 0 ? 2.25 : (timedCatch ? CATCH_HUMAN_ACT_R : ((u >= T * 0.80 || s.b.vz <= 0.2) ? CATCH_MAX_R : CATCH_CORE_R)));
          if (hd <= reachR) {
            const relDot = (s.b.x - oe.x) * (s.b.vx - oe.vx) + (s.b.y - oe.y) * (s.b.vy - oe.vy);
            const nextHd = Math.hypot((s.b.x + s.b.vx * DT) - (oe.x + oe.vx * DT), (s.b.y + s.b.vy * DT) - (oe.y + oe.vy * DT));
            if (hd <= 0.40 || relDot >= 0 || nextHd >= hd || u >= T || (s.b.z <= 0.55 && s.b.vz < 0)) {
              resolveReceiverCatch(s, oe, hd, reachR, ly, gy);
              if (s.done || s.b.st !== 1) {
                if (s.done) return;
                break;
              }
            }
          }
        }
      }

      // Live Tip-Drill defender INT opportunity if tipped ball drops near another defender
      if (s.b.st === 1 && s.b.tipped && s.b.z >= 0.30) {
        for (const de of es) {
          if (de.io || de.tip || de.intTried) continue;
          if (s.b.z <= ballReach(de, Math.hypot(de.x-s.b.x,de.y-s.b.y))) {
            de.intTried = true;
            if (s.rng.next() < 0.62) { triggerInterception(s, de, `${de.id} 补接变线球抄截!`, 'INT_LANE'); return; }
          }
        }
      }

      // Uncontested defender arrival INT check
      if (s.b.st === 1 && !s.b.isLateral && u >= T && s.b.z >= 0.4) {
        let rd = 99, dd = 99, nd = null;
        for (const oe of es) if (oe.io && oe.i !== s.qbI) rd = Math.min(rd, Math.hypot(oe.x - s.b.x, oe.y - s.b.y));
        for (const de of es) if (!de.io) { const k = Math.hypot(de.x - s.b.x, de.y - s.b.y); if (k < dd) { dd = k; nd = de; } }
        if (rd > 2.2 && nd && dd < 1.45 && !nd.tip && s.b.z <= ballReach(nd,dd)) {
          nd.tip = true;
          if (s.rng.next() < 0.78) {
            triggerInterception(s, nd, `传偏被 ${nd.id} 抄截!`, 'INT_CATCH');
            return;
          }
        }
      }

      // Actual turf impact
      if (s.b.st === 1 && (s.b.z <= 0.22 || u >= T + 1.8)) {
        let rec = null, rd = 99;
        for (const oe of es) {
          if (!oe.io || oe.i === s.qbI) continue;
          const k = Math.hypot(oe.x - s.b.x, oe.y - s.b.y);
          if (k < rd) { rd = k; rec = oe; }
        }
        s.done = true; s.b.st = 2; s.out = 'INC';
        s.failType = s.b.tipped ? 'PBU' : 'MISS';
        s.txt = s.b.tipped ? `被 ${s.b.tipBy} 拍球变线后落地 PBU!` : (rec ? `传偏落地未接住 (距 ${rec.id} ${rd.toFixed(1)}m)` : '传偏落地未接住');
        return;
      }
    }

    for (let i = s.evs.length - 1; i >= 0; i--) { s.evs[i].l -= DT; if (s.evs[i].l <= 0) s.evs.splice(i, 1); }
    s.t += DT; s.step++; recSnap(s);
    if (s.t >= MAXT) { s.done = true; s.out = 'TO'; const c = s.b.car >= 0 ? es[s.b.car] : null; s.yds = c ? (c.y - ly) * MY : 0; s.txt = '超时'; }
  }

  function getSnapshot(s) {
    return {
      t: +s.t.toFixed(2),
      ph: s.phase,
      pc: (s.b.st === 0 && s.b.car === s.qbI && s.type === 'pass' && (s.ents[s.qbI]?.y ?? 0) <= s.los * YM + 0.1) ? +Math.max(0, PASS_CLOCK - s.t).toFixed(2) : 0,
      bc: (s.rulesMode === 'yfl' ? s.qbUnlockedRun : s.blitzCrossed) ? 1 : 0,
      ir: s.intRet ? 1 : 0,
      nr: (s.enforceNoRun && isNoRunZone(s.los, s.gotMid, s.rulesMode)) ? 1 : 0,
      rm: s.rulesMode,
      dqb: (s.rulesMode === 'yfl' && s.doubleQbActive && !s.forwardPassUsed && !s.qbUnlockedRun) ? 1 : 0,
      qbrun: s.qbUnlockedRun ? 1 : 0,
      tg: s.ents[s.tgI]?.id || '',
      look: s.ents[s.lookIdx]?.id || '',
      b: [s.b.st, s.b.car, +s.b.x.toFixed(2), +s.b.y.toFixed(2), +s.b.z.toFixed(2), +s.b.vx.toFixed(2), +s.b.vy.toFixed(2), +s.b.vz.toFixed(2), +s.b.tx.toFixed(2), +s.b.ty.toFixed(2), +s.b.T.toFixed(2), +s.b.el.toFixed(2)],
      e: s.ents.map(e => [
        e.id, +e.x.toFixed(2), +e.y.toFixed(2), +e.vx.toFixed(2), +e.vy.toFixed(2),
        +e.yaw.toFixed(3), +e.stam.toFixed(2),
        (e.jumpT > 0 || e.jumpZ > 0.02 ? 1 : 0) |
        (e.catchWin > 0 ? 2 : 0) |
        (e.fakeT > 0 ? 4 : 0) |
        (e.throwAnimT > 0 ? 8 : 0) |
        (e.stg > 0 ? 16 : 0) |
        (e.cutT > 0 ? 32 : 0) |
        (e.diveT > 0 ? 64 : 0) |
        (e.spinT > 0 ? 128 : 0) |
        (e.swatWin > 0 ? 256 : 0) |
        (e.intWin > 0 ? 512 : 0) |
        (e.crouch ? 1024 : 0) |
        (e.pullAnimT > 0 ? 2048 : 0) |
        (e.backpedal ? 4096 : 0) |
        (e.jabT > 0 ? 8192 : 0) |
        ((s.phase === 'PRE_SNAP' && e.canRush && (e.role === 'blitz' || e.id === 'RUSH' || e.id.startsWith('RSH'))) ? 16384 : 0),
        e.wi,
        +e.jumpZ.toFixed(2),
        +e.jumpVz.toFixed(2),
        +((typeof e.lookYaw === 'number' ? e.lookYaw : e.yaw).toFixed(3))
      ]),
      ev: s.evs.map(v => ({ x: +v.x.toFixed(2), y: +v.y.toFixed(2), t: v.t, c: v.c }))
    };
  }

  function gradeFromScore(sc) {
    if (sc >= 90) return 'S';
    if (sc >= 78) return 'A';
    if (sc >= 62) return 'B';
    return 'C';
  }

  function computeGrades(s) {
    const out = {
      qbTime: s.throwTime !== null ? +s.throwTime.toFixed(2) : null,
      qbLookOffTime: +s.qbLookOffTime.toFixed(2),
      robberShiftM: +s.robberShiftM.toFixed(2),
      qbPressured: s.qbPressuredAtThrow,
      bestMissedWindow: null,
      players: {}
    };

    // Scan recorded frames for Best Missed Open Window (All-22 coach diagnostic!)
    const maxCheckSt = Math.min(s.step - 1, Math.floor((s.throwTime ?? s.t) / DT));
    const minCheckSt = Math.round(0.55 / DT);
    let bestWin = null;
    for (let st = minCheckSt; st <= maxCheckSt; st += 2) {
      const b = st * MENT;
      for (let i = 0; i < s.ents.length; i++) {
        const oe = s.ents[i];
        if (!oe.io || i === s.qbI) continue;
        const ox = s.hX[b + i], oy = s.hY[b + i];
        let sep = 99;
        for (let j = 0; j < s.ents.length; j++) {
          if (s.ents[j].io) continue;
          const sepD = Math.hypot(s.hX[b + j] - ox, s.hY[b + j] - oy);
          if (sepD < sep) sep = sepD;
        }
        // Separation alone favours idle checkdowns. Check a plausible passing
        // lane using only positions and velocities available at this instant.
        if (sep < 2.4 || oy < s.los * YM + 0.5 || (bestWin && sep <= bestWin.sep)) continue;
        const qx = s.hX[b + s.qbI], qy = s.hY[b + s.qbI];
        const pass = solvePassToPoint(qx, qy, ox, oy, s.qbS);
        if (!pass.sol.ok) continue;
        const arc = sampleTrajectory(qx, qy, H0, pass.bvx, pass.bvy, pass.bvz, pass.T, 12);
        const covered = arc.some((pt, k) => {
          if (k < 2 || pt.z > DREACH) return false;
          const dt = Math.min(.45, pass.T * k / 12);
          return s.ents.some((d,j) => !d.io &&
            Math.hypot(s.hX[b+j] + dt * s.hVx[b+j] - pt.x, s.hY[b+j] + dt * s.hVy[b+j] - pt.y) < 1.35);
        });
        if (!covered) {
          bestWin = { id: oe.id, i, t: +(st * DT).toFixed(2), sep: +sep.toFixed(1), x: +ox.toFixed(2), y: +oy.toFixed(2) };
        }
      }
    }
    const caughtPlay = s.cYds !== null || s.out === 'TD' || s.out === 'FLAG';
    if (bestWin && s.type === 'pass' && (!caughtPlay || bestWin.i !== s.tgI || s.out === 'SACK' || s.out === 'INT')) {
      out.bestMissedWindow = {
        ...bestWin,
        note: `t=${bestWin.t.toFixed(2)}s 时 ${bestWin.id} 处于 ${bestWin.sep.toFixed(1)}m 大空位`
      };
    }

    for (const e of s.ents) {
      if (!s.humanSet.has(e.id)) continue;
      if (e.id === 'QB') {
        let sc = 72;
        const bullets = [];
        if (s.throwTime === null) {
          if (s.out === 'SACK') { sc = 38; bullets.push('未出手即被擒杀，请练习 <1.35s 决断或右键假传骗时间'); }
          else { sc = 78; bullets.push('交递 / 持球跑动推进'); }
        } else {
          if (s.throwTime <= 1.35) { sc += 14; bullets.push(`出手 ${s.throwTime.toFixed(2)}s (节奏极快，避开冲传窗口)`); }
          else if (s.throwTime <= 1.75) { sc += 6; bullets.push(`出手 ${s.throwTime.toFixed(2)}s (节奏稳定)`); }
          else { sc -= 8; bullets.push(`出手偏慢 ${s.throwTime.toFixed(2)}s (易遭 9.5m/s 冲传封锁)`); }
          if (s.qbLookOffTime >= 0.45) {
            sc += 10;
            bullets.push(`骗眼离开目标 ${s.qbLookOffTime.toFixed(2)}s${s.robberShiftM >= 0.5 ? `，把扫荡者拉偏 ${s.robberShiftM.toFixed(1)}m` : ''}`);
          } else {
            bullets.push(`眼神直盯目标 (骗眼仅 ${s.qbLookOffTime.toFixed(2)}s，可先看向另侧再转头)`);
          }
          if (s.out === 'TD') sc += 10;
          else if (s.cYds !== null) sc += 6;
          else if (s.out === 'INT') { sc -= 28; bullets.push('传球被抄截，注意避开 Robber 扫描路径或按住左键抬弧越顶'); }
          else sc -= 10;
        }
        if (out.bestMissedWindow) bullets.push('💡 ' + out.bestMissedWindow.note);
        sc = Math.max(20, Math.min(100, Math.round(sc)));
        out.players.QB = { role: 'QB', score: sc, grade: gradeFromScore(sc), bullets, note: bullets.slice(0, 2).join(' · ') };
      } else if (e.io) {
        const avgErr = e.routeSamples > 0 ? +(e.routeErrSum / e.routeSamples).toFixed(2) : 0;
        let sc = 75;
        const bullets = [];
        if (avgErr <= 0.8) { sc += 12; bullets.push(`跑线非常精准 (平均偏差 ${avgErr.toFixed(1)}m)`); }
        else if (avgErr <= 1.6) { sc += 4; bullets.push(`跑线偏差 ${avgErr.toFixed(1)}m`); }
        else { sc -= 12; bullets.push(`跑线偏移较大 (${avgErr.toFixed(1)}m)，可参照草地节奏兔跟跑`); }
        if (e.maxSep >= 2.2) { sc += 8; bullets.push(`甩开防守 ${e.maxSep.toFixed(1)}m 创造窗口`); }
        if (e.headTurnedOnBreak || e.lookedAtBall) { sc += 5; bullets.push('拐点后及时回头找球 👍'); }
        else if (s.tgI === e.i && s.throwTime !== null) { sc -= 12; bullets.push('过拐点未把视角转回 QB/来球'); }
        sc = Math.max(25, Math.min(100, Math.round(sc)));
        out.players[e.id] = { role: 'WR/RB/C', score: sc, grade: gradeFromScore(sc), bullets, note: bullets.slice(0, 2).join(' · ') };
      } else {
        let sc = 72;
        const bullets = [`尝试拔旗 ${e.pullAttempts} 次${e.pullSuccess ? ' (✅ 成功拔旗!)' : ''}`];
        if (e.pullSuccess) sc += 20;
        if (e.pbuCount > 0) { sc += 20; bullets.push(`成功破坏/抄截来球 ${e.pbuCount} 次!`); }
        if (s.out === 'INC' || s.out === 'INT' || s.out === 'SACK') sc += 8;
        else if (s.out === 'TD') sc -= 15;
        if (e.pullAttempts > 0 && e.pullGoodAngles === 0) bullets.push('注意正对持球人髋部迎前拔旗');
        sc = Math.max(25, Math.min(100, Math.round(sc)));
        out.players[e.id] = { role: 'DEF', score: sc, grade: gradeFromScore(sc), bullets, note: bullets.slice(0, 2).join(' · ') };
      }
    }
    return out;
  }

  // Pure counterfactual playback. The caller supplies the original pre-throw
  // samples. After release the user remains still and the AI completes the play.
  function comparePass(trial, at, id, loft = false) {
    const {config, inputs} = trial;
    const s = createSim({...config, startLive: true});
    s.humanSet = new Set(['QB']);
    if (!s.ents.some(e => e.io && e.id === id && id !== 'QB')) throw Error('无效接球人');
    const tick = Math.max(0,Math.min(inputs.length-1,Math.round(at/DT)));
    const frames = [getSnapshot(s)];
    for(let i=0; i<MSTP && !s.done; i++) {
      let qb = i<=tick ? inputs[i] : {yaw:s.ents[s.qbI].yaw};
      if(i===tick) qb = {...qb, quickTgt:id, quickLoft:loft};
      stepSim(s, qb ? {QB:qb} : {});
      frames.push(getSnapshot(s));
    }
    return {frames, target:s.passTarget, time:s.throwTime, out:s.out, text:s.txt, yards:+s.yds.toFixed(1)};
  }

  function drillPassed(drill, s) {
    const complete = s.throwTime !== null && s.cYds !== null && !s.intRet;
    switch (drill) {
      case 'qb_read': return complete && s.throwTime <= 1.5 + 1e-8;
      case 'look_off': return complete && s.qbLookOffTime >= 0.45;
      case 'wr_academy': return complete && s.humanSet.has(s.caughtBy) && (s.yds >= 4 || s.out === 'TD');
      case 'def_pursuit': return ['INT','INC','SACK','PEN_OFF'].includes(s.out) ||
        (['FLAG','OOB','TO'].includes(s.out) && s.yds <= 4);
      default: return false;
    }
  }

  // A private half-field exercise. Use the same input paths as live play, but
  // stop the simulation clock at each decision, including in the middle of a pass.
  function firstBall() {
    let sim, phase, defending, thrown, reached;
    function reset(defense = false) {
      defending = defense;
      thrown = reached = false;
      const los = defense ? 20 : 51;
      const players = defense
        ? [
            { id: 'QB', x: 15, y: los - 3.5 },
            { id: 'WR1', x: 3, y: los - 1 },
          ]
        : [
            { id: 'QB', x: 15, y: los - 5 },
            { id: 'C', x: 15, y: los - 0.3 },
            { id: 'WR1', x: 18.5, y: los - 0.4 },
          ];
      const rivals = defense
        ? [{ id: 'RUSH', role: 'blitz', x: 15, y: los + 7, f: 1 }]
        : [{ id: 'CB1', role: 'man', mt: 'WR1', x: 19.8, y: los + 0.55 }];
      sim = createSim({
        seed: 19,
        startLive: true,
        los,
        jit: false,
        rosterPreset: 'balanced',
        customOff: { players, tgt: defense ? 'WR1' : 'C' },
        customDef: { players: rivals },
        humanSlots: [...players, ...rivals].map((p) => p.id),
      });
      phase = defense ? 'chase' : 'ready';
    }
    function act(action) {
      if (phase === 'ready' && action === 'snap') phase = 'snap';
      else if (phase === 'choose' && action === 'C') phase = 'pass';
      else if (phase === 'receive' && action === 'catch') phase = 'catch';
      else if (phase === 'scored' && action === 'defend') reset(true);
      else if (phase === 'pull' && action === 'flag') {
        stepSim(sim, { QB: { yaw: 0 }, RUSH: { yaw: Math.PI, pullAct: true } });
        phase = sim.ents.at(-1).pullSuccess ? 'complete' : 'retry';
      } else if (phase === 'retry' && action === 'retry') reset(defending);
    }
    function step(moving) {
      if (phase === 'chase' && moving) {
        const rush = sim.ents.at(-1),
          qb = sim.ents[0];
        stepSim(sim, { QB: { yaw: 0 }, RUSH: { yaw: Math.PI, fwd: 1, sprint: true } });
        if (Math.hypot(rush.x - qb.x, rush.y - qb.y) <= 1.38) phase = 'pull';
      } else if (['snap', 'pass', 'catch'].includes(phase) || (phase === 'run' && moving)) {
        const running = phase === 'run',
          release = phase === 'pass' && !thrown;
        const grab = phase === 'catch' && !reached;
        const c = sim.ents[1];
        stepSim(sim, {
          QB: { yaw: 0, quickTgt: release ? 'C' : null },
          C: {
            yaw: running ? 0 : Math.PI * 0.79,
            lookYaw: running ? 0 : Math.PI,
            fwd: running ? 1 : 0,
            sprint: true,
            catchAct: grab,
          },
          WR1: { yaw: 0, fwd: sim.step < 40 ? 1 : 0 },
          CB1: { yaw: Math.PI, fwd: sim.step < 40 ? -1 : 0 },
        });
        thrown ||= release;
        reached ||= grab;
        if (phase === 'snap' && sim.step >= 40) phase = 'choose';
        if (phase === 'pass' && sim.b.st === 1 && Math.hypot(sim.b.x - c.x, sim.b.y - c.y) < 2.65)
          phase = 'receive';
        if (phase === 'catch' && sim.b.car === c.i) phase = 'run';
      } else return;
      if (sim.done) phase = sim.out === 'TD' ? 'scored' : 'retry';
    }
    reset();
    return {
      act,
      step,
      get phase() {
        return phase;
      },
      get defense() {
        return defending;
      },
      get sim() {
        return sim;
      },
    };
  }

  // Two passes from the same spot. Only the target changes. This example
  // runs in its own simulation and never sends an input to the shared room.
  function passExample(target) {
    if (!['C', 'WR1'].includes(target)) throw new RangeError('Choose a receiver');
    const players = [
      { id: 'QB', x: 15, y: 48 },
      { id: 'C', x: 12.25, y: 53.45 },
      { id: 'WR1', x: 17.45, y: 53.45 },
    ];
    const rivals = [{ id: 'CB1', role: 'man', mt: 'WR1', x: 18.8, y: 54.53, f: 1 }];
    const sim = createSim({
      seed: 1,
      startLive: true,
      los: 54,
      jit: false,
      rosterPreset: 'balanced',
      customOff: { players, tgt: 'C' },
      customDef: { players: rivals },
      humanSlots: [...players, ...rivals].map((p) => p.id),
    });
    const frames = [getSnapshot(sim)],
      receiver = sim.ents.find((p) => p.id === target),
      guard = sim.ents.at(-1);
    for (let i = 0; i < 250 && !sim.done; i++) {
      const b = sim.b,
        held = b.car === receiver.i && b.st === 0;
      const toward = Math.atan2(guard.x - receiver.x, receiver.y - guard.y);
      const controls = {
        QB: { quickTgt: i === 0 ? target : null, yaw: 0 },
        C: { yaw: Math.PI },
        WR1: { yaw: Math.PI },
        CB1: { yaw: toward, fwd: held ? 1 : 0, sprint: true, pullAct: held },
      };
      controls[target] = {
        yaw: held ? 0 : Math.PI,
        lookYaw: held ? 0 : Math.atan2(receiver.x - b.x, b.y - receiver.y),
        catchAct: i === 12,
        fwd: held ? 1 : 0,
        sprint: true,
      };
      stepSim(sim, controls);
      frames.push(getSnapshot(sim));
    }
    return { frames, out: sim.out, receiver: target };
  }
  // In solo practice the simulation owns the clock. No wall time passes at a
  // decision, even on a background tab or while the camera is settling.
  function pacedPractice(config, slot) {
    const receiver = config.slots.off.includes(slot) && slot !== 'QB';
    // The replay repeats the passer's input. Keep the route intact until
    // release, then hand the receiver's movement and catch to the player.
    const replay = config.replayPass;
    let cover = null;
    const sim = replay ? createSim({ ...config, humanSlots: receiver ? ['QB'] : ['QB', slot] }) : createSim({
      play: config.play,
      def: config.def,
      los: config.los,
      w: config.w,
      ez: config.ez,
      gotMid: config.gotMid,
      rosterPreset: config.rosterPreset,
      rulesMode: config.rulesMode,
      customOff: config.customOff,
      customDef: config.customDef,
      useCustomAp: !!config.customOff,
      ...config.customRules,
      forceTargetSlot: receiver && config.offLayout.type === 'pass' ? slot : null,
      seed: config.seed,
      startLive: true,
      humanSlots: [slot],
    });
    let me = sim.ents.find((e) => e.id === slot);
    if (!me) throw new Error('此阵型没有这个位置');
    const qb = sim.ents[sim.qbI],
      def = !me.io;
    const dist = (p) => Math.hypot(p.x - me.x, p.y - me.y);
    let stage = 'ready',
      pending = {},
      route = 0,
      next = 0,
      cut = 0,
      cutTime = 0;
    let released = false,
      attempted = false,
      shield = false,
      planned = false;
    const frames = [getSnapshot(sim)];
    const target = () => sim.ents[sim.tgI];
    const carrier = () => (sim.b.st === 0 ? sim.ents[sim.b.car] : null);
    function destination() {
      const car = carrier(),
        b = sim.b;
      if (def) {
        if (b.st === 1) return { x: b.tx, y: b.ty };
        if (car === qb && cover) return cover;
        if (car !== qb || me.role === 'blitz' || sim.blitzCrossed || sim.t > 2) return car;
        if (me.role === 'man' && me.mtI >= 0) return sim.ents[me.mtI];
        return { x: me.zx ?? me.x, y: me.zy ?? me.y };
      }
      if (car === me) {
        if (slot === 'QB' && !released) return null;
        return { x: Math.min(config.w * YM - 0.65, Math.max(0.65, me.x + cut * 4)), y: me.y + 5 };
      }
      if (b.st === 1 && target() === me) return { x: b.tx, y: b.ty };
      if (slot === 'QB' || car !== qb) return null;
      if (sim.type === 'run' && slot === 'RB') return qb;
      while (route < me.rt.length - 1 && dist(me.rt[route]) < 0.88) route++;
      return me.rt[route] || { x: me.x, y: me.y + 5 };
    }
    const changes = [];
    function takeControl(player) {
      sim.humanSet.delete(slot);
      me = player;
      slot = me.id;
      sim.humanSet.add(slot);
      changes.push({ id: slot, frame: frames.length - 1 });
      route = 0;
    }
    function resume(choice) {
      if (stage === 'done' || stage === 'motion') return;
      if (stage === 'ready' && def && replay) {
        const mark = choice === 'deep' ? replay.deep : replay.near;
        const path = sim.ents.find(e => e.id === mark).rt;
        const point = choice === 'deep' ? path[0] : path.at(-1);
        cover = { x: point.x, y: Math.max((config.los + 1) * YM, Math.min(point.y, (FLEN - .6) * YM)) };
      }
      if (stage === 'flight' && choice !== 'observe' && target()?.io && target() !== qb) {
        takeControl(target());
      } else if (stage === 'watch' && choice !== 'observe' && carrier()?.io) {
        takeControl(carrier());
        stage = 'drive';
        return;
      } else if (stage === 'throw') {
        if (!sim.ents.some((p) => p.io && p !== qb && p.id === choice)) return;
        const p = sim.ents.find((p) => p.id === choice);
        pending = { quickTgt: choice, yaw: Math.atan2(qb.x - p.x, p.y - qb.y) };
      } else if (stage === 'handoff') {
        pending = { handoffAct: true };
      } else if (stage === 'catch') {
        pending = { catchAct: true };
        attempted = true;
      } else if (stage === 'contest') {
        pending = choice === 'intercept' ? { intAct: true } : { swatAct: true };
        attempted = true;
      } else if (stage === 'pull') {
        pending = { pullAct: true };
      } else if (stage === 'drive') {
        cut = choice === 'left' ? -1 : choice === 'right' ? 1 : 0;
        cutTime = sim.t + 0.62;
      } else if (stage === 'track') {
        shield = true;
      }
      next = stage === 'watch' ? Infinity : sim.t + (stage === 'ready' ? 0.66 : stage === 'drive' ? 1.3 : 1.08);
      stage = 'motion';
    }
    function step() {
      if (stage !== 'motion') return;
      if (sim.t > cutTime) cut = 0;
      const aim = destination(),
        b = sim.b,
        before = carrier(),
        inFlight = b.st === 1;
      const yaw = aim ? Math.atan2(me.x - aim.x, aim.y - me.y) : me.yaw;
      const look = inFlight ? Math.atan2(me.x - b.x, b.y - me.y) : yaw;
      const input = { sprint: true, fwd: aim && dist(aim) > 0.27 ? 1 : 0, yaw, lookYaw: look, ...pending };
      pending = {};
      if (replay) {
        // Brake before the assigned spot. A full sprint otherwise carries
        // the defender several yards past the ball even on a good read.
        if (def && aim && (inFlight || before === qb)) {
          const braking = (me.vx ** 2 + me.vy ** 2) / (3 * me.ac);
          if (dist(aim) <= braking + 0.22) input.fwd = 0;
          if (inFlight && !input.fwd) input.yaw = look;
        }
        const inputs = { QB: { yaw: 0, quickTgt: sim.step === replay.tick ? replay.id : null } };
        if (sim.humanSet.has(slot)) inputs[slot] = input;
        stepSim(sim, inputs);
        if (receiver && b.st === 1 && target() === me) sim.humanSet.add(slot);
      } else {
        stepSim(sim, { [slot]: input });
      }
      frames.push(getSnapshot(sim));
      const car = carrier();
      if (sim.done) {
        stage = 'done';
        return;
      }
      if (!inFlight && b.st === 1) {
        released = true;
        attempted = false;
        stage = def ? 'switch' : target() === me ? 'incoming' : 'flight';
        return;
      }
      if (b.st === 1) {
        const time = b.T - b.el;
        if (!attempted && time < 0.315) {
          if (def && dist({ x: b.tx, y: b.ty }) < 3.15) stage = 'contest';
          else if (target() === me) stage = 'catch';
          else if (!shield) stage = 'track';
        }
        return;
      }
      if (!car) return;
      if (def && dist(car) <= 1.46 && me.pullCd <= 0) {
        stage = 'pull';
        return;
      }
      if (before !== car) {
        released = true;
        stage = def ? 'pursue' : car === me ? 'drive' : 'watch';
        return;
      }
      if (!planned && sim.t >= 0.64 && slot === 'QB' && car === qb) {
        planned = true;
        stage = sim.type === 'run' ? 'handoff' : 'throw';
      } else if (sim.t >= next && !(replay && car === qb)) {
        stage = def ? (car === qb ? 'pressure' : 'pursue') : car === me ? 'drive' : car === qb ? 'route' : 'watch';
      }
    }
    return {
      sim,
      def,
      frames,
      changes,
      destination,
      resume,
      step,
      get stage() {
        return stage;
      },
      get me() {
        return me;
      },
      get focus() {
        return (carrier() || target() || qb).id;
      },
    };
  }
  // Local red-zone possession. Ticks are simulation steps, never wall time.
  // Re-running the same configuration is also how a different throw is tried.
  function finalTwelve(options = {}) {
    const { seed = 37, los = 48, down = 1, route = null, rosterPreset = 'balanced' } = options;
    const w = 30,
      ez = 10,
      play = 'quick_out_smash';
    const fronts = ['cover3_match', 'cover1', 'cover2', 'bracket'];
    // Some openings crowd the deep receiver, leaving the quick out free.
    const opening = ['iron_wall', 'cover3_match', 'cover1'][seed % 3];
    const def = options.def || (down === 1 ? opening : fronts[((seed >>> 6) + down) % fronts.length]);
    const config = {
      w,
      ez,
      play,
      def,
      los,
      seed,
      rosterPreset,
      gotMid: true,
      rulesMode: 'yfl',
      enforceNoRun: true,
      startLive: true,
      humanSlots: ['QB'],
      ...(rosterPreset === 'balanced' ? { acc: 0.95, spr: 0.27 } : {}),
    };
    if (route) config.customOff = structuredClone(route);
    const offLayout = buildOffLayout(config, w, los, ez);
    const defense = buildDefLayout(config, w, los, ez, offLayout.tgt, offLayout.offs);
    const slots = { off: offLayout.offs.map((p) => p.id), def: defense.map((p) => p.id) };
    const pos = (p) => ({ id: p.id, x: p.x, y: p.y, rt: p.rt.map((q) => [q.x, q.y]) });
    const plan = {
      offPlan: {
        name: '最后 12 码',
        baseW: w,
        baseLos: los,
        play,
        type: 'pass',
        tgt: 'WR2',
        tt: 1.28,
        ap: 2.5,
        players: offLayout.offs.map(pos),
      },
      defPlan: {
        name: '最后 12 码',
        baseW: w,
        baseLos: los,
        def,
        players: defense.map((o) => ({ ...o, ...pos(o) })),
      },
    };
    // The player can study every frame. Store the latest legal opportunity,
    // so a long press can never use up a down before the pass.
    const read = createSim(config),
      frames = [getSnapshot(read)];
    const wait = { QB: { yaw: 0 } };
    while (!read.done && read.step < Math.round(3.4 / DT)) {
      stepSim(read, wait);
      if (!read.done) frames.push(getSnapshot(read));
    }
    const last = Math.max(0, frames.length - 3);
    frames.length = last + 1;
    const pause = Math.min(last, Math.round((def === 'cover1' ? 1.38 : 1.08) / DT));
    function pass(tick, id) {
      if (!slots.off.includes(id) || id === 'QB' || !Number.isInteger(tick) || tick < 0 || tick > last)
        throw RangeError('传球时刻或队友无效');
      const sim = createSim(config);
      const film = [getSnapshot(sim)];
      while (!sim.done && sim.step < MSTP) {
        stepSim(sim, sim.step === tick ? { QB: { quickTgt: id, yaw: 0 } } : wait);
        film.push(getSnapshot(sim));
      }
      const { out, caughtBy, txt } = sim;
      const scoring = out === 'TD',
        lost = out === 'INT' || out === 'PICK6';
      const spot = scoring
        ? FLEN
        : lost || out === 'INC'
          ? los
          : Math.max(1, Math.min(FLEN - 1, Math.round(los + sim.yds)));
      const grab = sim.ents.find((p) => p.pullSuccess)?.id;
      const steal = lost ? sim.interceptedBy : null;
      return {
        film,
        tick,
        id,
        out,
        scoring,
        lost,
        caughtBy,
        spot,
        grab,
        steal,
        txt,
        gain: spot - los,
        down,
        ended: lost || scoring || down >= 4,
        next: {
          seed: (Math.imul(seed, 1664525) + 1013904223) >>> 0 || 1,
          los: spot,
          down: down + 1,
          route,
          rosterPreset,
        },
      };
    }
    function flank(id) {
      if (id === 'C') return { near: 'C', deep: 'WR2' };
      if (id === 'RB') return { near: 'RB', deep: 'WR3' };
      const left = offLayout.offs.find((p) => p.id === id).x < w / 2;
      return left ? { near: 'WR4', deep: 'WR3' } : { near: 'WR1', deep: 'WR2' };
    }
    function guardFor(id) {
      const aim = offLayout.offs.find((p) => p.id === flank(id).near);
      const dist = (p) => (p.role === 'blitz' ? Infinity : Math.hypot(p.x - aim.rt.at(-1).x, p.y - los - 4));
      return defense.slice().sort((a, b) => dist(a) - dist(b))[0].id;
    }
    function switchSide(id, tick, slot) {
      if (
        !slots.off.includes(id) ||
        id === 'QB' ||
        !Number.isInteger(tick) ||
        tick < 0 ||
        tick > last ||
        slot === 'QB'
      )
        throw RangeError('换位参数无效');
      return pacedPractice({ ...config, offLayout, slots, replayPass: { id, tick, ...flank(id) } }, slot);
    }
    return { frames, slots, config, plan, down, pause, last, pass, switchSide, guardFor, flank };
  }
// Local fixtures. The browser, batch worker and deterministic tests use the same clock,
// play calls, roster mapping and on-field simulation. All distances in the ledger are yards.
function competition() {
  const slots = ['QB', 'WR1', 'WR2', 'WR3', 'WR4', 'RB', 'C'];
  const styles = {
    adaptive: '临场应变',
    pressure: '强势冲传',
    zone: '保护深区',
    man: '贴身盯人',
    mix: '混合防守',
  };
  const roles = ['四分卫', '右外接', '右槽位', '左槽位', '左外接', '跑卫', '中锋'];
  const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
  const randomSeed = () => 1 + Math.floor(Math.random() * 2147483645);
  const roll = (seed, n) =>
    1 + ((Math.imul((seed + Math.imul(n + 1, 2654435761)) | 0, 1597334677) >>> 0) % 2147483645);
  function squads() {
    return [
      ['云谷蓝狐', 'adaptive', 'balanced', '小七 阿澈 小满 飞飞 星野 晨风 大树'],
      ['山谷赤熊', 'pressure', 'balanced', '阿烈 橙子 阿杉 凯凯 虎牙 阿吉 石头'],
      ['银杏联队', 'zone', 'dec6', '阿哲 小鹿 秋实 林森 小阳 阿洛 安安'],
      ['青岚同学', 'man', 'classmate', '阿禾 乐乐 夏天 小川 小宇 青青 大海'],
    ].map(([name, style, preset, names], t) => {
      const base = ROSTER_PRESETS[preset];
      return {
        name,
        style,
        preset,
        defOrder: [5, 1, 6, 3, 4, 0, 2],
        players: names.split(' ').map((name, i) => {
          const [cm, jump] = schoolRoster[slots[i]];
          const boost = [-0.5, 0.35, 0.18, 0.1, 0.4, 0.48, -0.32][i] + (t === 1 ? -0.06 : 0);
          return {
            name,
            num: i || 7,
            cm,
            jump,
            s: +(base.off.s + boost).toFixed(2),
            ds: +(base.def.s + boost * 0.5).toFixed(2),
            c: Math.round(base.off.c * 100),
            dc: Math.round(base.def.c * 100),
            r: Math.round(base.off.r * 1000),
            dr: Math.round(base.def.r * 1000),
            f: Math.round(base.def.f * 100),
            hands: Math.round(base.off.wrSkill * 100) - (i === 4 ? 7 : 0),
            power: base.qbS - (i ? 2 : 0),
            acc: Math.round(base.acc * 100) + (i ? -7 : t === 0 ? 6 : 3),
            burst: i === 5 ? 109 : 100,
          };
        }),
      };
    });
  }
  const stats = () => ({
    plays: 0,
    attempts: 0,
    complete: 0,
    yards: 0,
    td: 0,
    int: 0,
    flags: 0,
    sacks: 0,
    penalties: 0,
    first: 0,
  });
  function fixture({
    teams = squads().slice(0, 2),
    seconds = 120,
    rules = 'yfl',
    seed = randomSeed(),
    difficulty = 'normal',
    ot = true,
    first = 0,
  } = {}) {
    return {
      teams,
      seconds,
      rules,
      seed,
      difficulty,
      ot,
      first,
      half: 1,
      time: seconds,
      timeouts: [2, 2],
      pos: first,
      score: [0, 0],
      stats: [stats(), stats()],
      los: 5,
      down: 1,
      mid: false,
      phase: 'ready',
      xp: 0,
      runoff: 0,
      history: [],
      tries: 0,
    };
  }
  function change(g, side = 1 - g.pos, spot = 5) {
    g.pos = side;
    g.los = spot;
    g.mid = spot >= 30;
    g.down = 1;
    g.xp = 0;
    g.runoff = 0;
  }
  // The last snap is allowed to finish. A touchdown always gets its conversion.
  function period(g) {
    if (g.time > 0 || g.xp || g.phase === 'choice') return;
    g.runoff = 0;
    if (g.half === 1) {
      g.phase = 'half';
      return;
    }
    if (g.ot && g.score[0] === g.score[1] && g.tries < 6) {
      g.phase = 'overtime';
      return;
    }
    g.phase = 'final';
  }
  function advance(g, timeout = false) {
    if (g.phase === 'half') {
      g.half = 2;
      g.time = g.seconds;
      g.timeouts = [2, 2];
      change(g, 1 - g.first);
    } else if (g.phase === 'overtime') {
      g.half = 3;
      change(g, (g.first + Math.floor(g.tries / 2)) % 2, 50);
    } else if (g.phase === 'break') {
      const side = g.autoTimeout ? 1 : timeout ? 0 : -1;
      if (g.runoff && side >= 0 && g.timeouts[side] > 0) {
        g.timeouts[side]--;
        g.history.at(-1).timeout = side;
      } else g.time = Math.max(0, g.time - g.runoff);
      g.autoTimeout = false;
      g.runoff = 0;
      g.phase = 'ready';
      period(g);
      return;
    } else return;
    g.phase = 'ready';
  }
  function conversion(g, n) {
    if (g.phase !== 'choice' || ![1, 2].includes(n)) return;
    change(g, g.pos, n === 2 ? 50 : 55);
    g.xp = n;
    g.phase = 'ready';
  }
  function xpChoice(g) {
    const diff = g.score[g.pos] - g.score[1 - g.pos];
    return diff === -2 || (diff === -1 && g.half === 2 && g.time < 30) || diff === 5 ? 2 : 1;
  }
  function resolve(g, s) {
    if (g.phase !== 'ready') throw Error('必须先完成档间选择');
    const side = g.pos,
      other = 1 - side,
      st = g.stats[side],
      ds = g.stats[other],
      xp = g.xp,
      ot = g.half === 3;
    const old = {
      score: [...g.score],
      tries: g.tries,
      los: g.los,
      mid: g.mid,
      down: g.down,
      time: g.time,
      half: g.half,
      pos: side,
      xp,
    };
    const out = s.intRet && s.out !== 'PICK6' ? 'INT' : s.out,
      pen = ['PEN_DEF', 'PEN_OFF'].includes(out),
      pick = out === 'INT' || out === 'PICK6';
    const yards = pen
      ? s.penYds
      : pick || out === 'INC'
        ? 0
        : out === 'TD'
          ? +(60 - g.los).toFixed(1)
          : Math.round(s.yds * 10) / 10;
    const item = {
      ...old,
      out,
      yards,
      pressured: !!s.qbPressuredAtThrow,
      ...(s.release ? { release: s.release } : {}),
      flagSide: pick ? side : other,
      flag: s.ents?.find((e) => e.pullSuccess)?.personId,
      returner: s.intRet ? s.ents[s.b.car]?.personId : null,
      play: s.play,
      def: s.def,
      target: s.passTarget || null,
      throwTime: s.throwTime,
      caught: s.caughtBy,
      duration: s.t,
      seed: s.seed,
      detail: s.txt,
      points: [0, 0],
      label: '',
    };
    const score = (i, n) => {
      item.points[i] = n;
      g.score[i] += n;
    };
    g.history.push(item);
    g.autoTimeout = false;
    g.runoff = 0;
    if (!xp && !ot) g.time = Math.max(0, +(g.time - Math.max(0.02, s.t)).toFixed(2));
    if (!pen && !xp && !ot) {
      st.plays++;
      st.yards = +(st.yards + yards).toFixed(1);
      if (s.throwTime != null) {
        st.attempts++;
        if (s.cYds != null && !pick) st.complete++;
      }
      if (out === 'TD') st.td++;
      if (pick) ds.int++;
      if (out === 'SACK') ds.sacks++;
      if (item.flag != null) g.stats[item.flagSide].flags++;
    }
    g.phase = 'ready';
    if (pen) {
      (out === 'PEN_DEF' ? ds : st).penalties++;
      g.los = clamp(+(g.los + yards).toFixed(1), 1, 59);
      item.label = out === 'PEN_DEF' ? '防守犯规' : '进攻犯规';
      if (!g.mid && g.los >= 30) {
        g.mid = true;
        g.down = 1;
        st.first++;
        item.label += ' · 过中线';
      }
      if (out === 'PEN_OFF' && s.penLossDown) {
        if (xp || ot) {
          item.label += ' · 试攻失败';
          change(g);
        } else if (++g.down > 4) {
          item.label += ' · 交换球权';
          change(g);
        }
      } else {
        // An accepted defensive foul grants an untimed down. Retry a conversion or shootout.
        if (out === 'PEN_DEF' || xp || ot) return item;
      }
    } else if (xp || ot) {
      const n = xp || 2;
      if (out === 'TD') {
        score(side, n);
        item.label = (ot ? '加时得分' : '附加分成功') + ' +' + n;
      } else if (out === 'PICK6') {
        score(other, 2);
        item.label = '回攻成功 +2';
      } else item.label = ot ? '加时未得分' : '附加分未进';
      change(g);
    } else if (out === 'TD' || out === 'PICK6') {
      if (out === 'PICK6') g.pos = other;
      score(g.pos, 6);
      item.label = out === 'TD' ? '达阵 +6' : '抄截回攻达阵 +6';
      g.phase = 'choice';
    } else if (pick) {
      const end = 60 - g.los - (s.yds || 0);
      change(g, other, end <= 0 ? 5 : clamp(+end.toFixed(1), 1, 59.9));
      item.label = '抄截 · 交换球权';
    } else {
      const next = +(g.los + yards).toFixed(1);
      item.label =
        {
          INC:
            s.failType === 'BAD_HANDOFF'
              ? '交递失败'
              : s.failType === 'SACK'
                ? '传球超时'
                : s.failType === 'PBU'
                  ? '传球被破坏'
                  : s.failType === 'DROP'
                    ? '脱手'
                    : '未传成',
          SACK: '四分卫被拔旗',
          OOB: '出界',
          FLAG: '拔旗',
          TO: '本档结束',
        }[out] || '本档结束';
      if (next <= 0) {
        score(other, 2);
        item.label = '安全分 +2';
        change(g);
      } else {
        g.los = Math.min(59.9, next);
        if (!g.mid && g.los >= 30) {
          g.mid = true;
          g.down = 1;
          st.first++;
          item.label += ' · 过中线';
        } else if (++g.down > 4) {
          item.label += ' · 四档用尽';
          change(g);
        }
        if (g.pos === side && g.time > 0 && (g.time > 30 || ['FLAG', 'SACK', 'TO'].includes(out))) {
          g.runoff = g.time > 30 ? Math.min(14, g.time - 30) : 9;
        }
      }
    }
    if (!xp && !ot && g.phase === 'ready' && g.pos !== side && g.time > 30)
      g.runoff = Math.min(8, g.time - 30);
    if (ot) {
      g.tries++;
      if (g.tries % 2) {
        change(g, other, 50);
        return item;
      }
    }
    period(g);
    if (g.runoff) {
      g.phase = 'break';
      g.autoTimeout = g.half === 2 && g.time <= 45 && g.score[1] < g.score[0] && g.timeouts[1] > 0;
    }
    return item;
  }
  // Derive the objective from the pre-snap scoreboard, also available on replay.
  function objective(g) {
    const trailing = g.score[g.pos] <= g.score[1 - g.pos];
    const lastChance = !g.xp && g.half < 3 && g.time <= 6 && (g.half === 1 || trailing);
    const goal = g.mid || lastChance ? 60 : 30;
    return { yards: goal - g.los, mustReach: !!g.xp || g.half === 3 || g.down === 4 || lastChance, lastChance };
  }
  // Calls are locked before revealing the user's choice. Use only observed prior snaps.
  function calls(g) {
    const n = g.history.length,
      rand = createRng(roll(g.seed, n)),
      take = (a) => a[Math.floor(rand.next() * a.length)];
    const prev = g.history.filter((h) => h.pos === g.pos && !h.xp).slice(-5);
    const short = prev.filter((h) => h.throwTime != null && h.throwTime < 1.42).length;
    const deep = prev.filter((h) => h.yards >= 10).length;
    const common = prev.map((h) => h.target).find((t) => t && prev.filter((h) => h.target === t).length >= 2);
    const heat = prev.filter((h) => h.def === 'double_blitz' || h.out === 'SACK').length;
    const dist = (g.mid ? 60 : 30) - g.los,
      late = g.down >= 3 && dist > 10;
    const style = g.teams[1 - g.pos].style;
    let play =
      rand.next() < (dist < 8 ? 0.28 : 0.1) && !isNoRunZone(g.los, g.mid, g.rules)
        ? 'sweep'
        : heat >= 2
          ? take(['checkdown', 'quick_out_smash', 'center_leak_drag'])
          : late
            ? take(['verts', 'flood', 'mesh', 'pa_slant'])
            : take([
                'spot_bunch',
                'mesh',
                'flood',
                'quick_out_smash',
                'y_cross',
                'rb_angle_cross',
                'stick_quick',
                'sail_trips',
                'center_leak_drag',
                'pa_slant',
                'verts',
              ]);
    const pool = {
      zone: ['cover3_match', 'iron_wall', 'cover2'],
      pressure: ['double_blitz', 'double_blitz', 'cover1', 'user_custom'],
      man: ['cover1', 'bracket', 'cover1'],
      mix: Object.keys(DEF_NAMES),
    };
    let def = take(pool[style] || pool.mix),
      reason = '';
    const real = g.difficulty === 'real';
    const adapt =
      g.difficulty === 'easy' ? 0 : g.difficulty === 'pro' || real ? 0.95 : style === 'adaptive' ? 0.86 : 0.58;
    const target = real ? objective(g) : null;
    if (target?.mustReach && target.yards > 10) {
      play = take(['verts', 'flood', 'y_cross', 'sail_trips']);
      def = take(pool.zone);
      reason = target.lastChance ? '半场将结束，防守退到深区' : '末档距离较远，防守保护深区';
    } else if (target?.mustReach && target.yards <= 5) {
      if (play !== 'sweep') play = take(['mesh', 'stick_quick', 'quick_out_smash']);
      def = common ? 'bracket' : take(['cover1', 'double_blitz']);
      reason = common ? '关键球，防守包夹常用接球手' : '只差几码，防守压上封短传';
    } else if (rand.next() < adapt) {
      if (common) {
        def = 'bracket';
        reason = '重复找同一接球手，防守改用包夹';
      } else if (short >= 2) {
        def = take(['cover1', 'double_blitz']);
        reason = '连续快传，防守向前压';
      } else if (deep >= 2 || late) {
        def = take(pool.zone);
        reason = '防守加强深区保护';
      }
    }
    return { play, def, reason, watch: common || 'WR2', seed: roll(g.seed, n + 7919) };
  }
  function config(g, call = calls(g)) {
    const offense = g.teams[g.pos],
      defense = g.teams[1 - g.pos],
      qb = offense.players[0];
    const plan = call.customOff,
      defPlan = call.customDef;
    const noRun = isNoRunZone(g.los, g.mid, g.rules);
    const lay = plan?.type === 'run' && noRun ? null : plan;
    const play = noRun && call.play === 'sweep' ? 'quick_out_smash' : call.play;
    return {
      los: g.los,
      w: 30,
      ez: 10,
      gotMid: g.mid,
      rulesMode: g.rules,
      liveIntReturn: true,
      enforceNoRun: true,
      seed: call.seed,
      startLive: true,
      play,
      def: call.def,
      customOff: lay,
      customDef: defPlan,
      watch: call.watch || 'WR2',
      readCoverage: !lay && !call.tgt && g.difficulty !== 'easy',
      tgt: call.tgt || lay?.tgt,
      tt: call.tt ?? lay?.tt,
      dual: !!(call.sec || lay?.sec),
      sec: call.sec || lay?.sec,
      ap: call.ap ?? lay?.ap,
      teams: [offense, defense],
      rosterPreset: offense.preset,
      qbS: qb.power,
      acc: qb.acc / 100,
      spr: Math.max(0.18, (108 - qb.acc) * 0.027),
      delays: call.delays || lay?.delays || {},
      difficulty: g.difficulty,
      ...(g.difficulty === 'real' ? { objective: objective(g) } : {}),
    };
  }
  function prepare(cfg) {
    const sim = createSim(cfg);
    sim.competition = true;
    if (cfg.difficulty === 'real') {
      sim.realistic = true;
      sim.objective = cfg.objective;
    }
    let j = 0;
    for (const e of sim.ents) {
      const team = cfg.teams[e.io ? 0 : 1];
      const idx = e.io ? slots.indexOf(e.id) : team.defOrder[j++];
      const p = team.players[idx];
      if (!p) throw Error('战术与七人名单不匹配');
      e.person = p;
      e.personId = idx;
      const speed = e.io ? p.s : p.ds;
      e.ms = Math.max(3, speed * (1 + sim.rng.gauss() * 0.023));
      e.ac = (runningAcceleration(e.ms) * p.burst) / 100;
      e.freeSpeed = e.ms;
      e.build = measurements(p.cm, p.jump, playerBuild(e.id).stepsAtSix);
      e.cod = (e.io ? p.c : p.dc) / 100;
      e.flg = p.f / 100;
      e.wrSkill = p.hands / 100;
      e.rea = (e.io ? p.r : p.dr) / 1000;
      if (e.io) e.sd += cfg.delays[e.id] || 0;
    }
    return sim;
  }
  function run(cfg, film) {
    const s = prepare(cfg);
    if (film) film.push(getSnapshot(s));
    while (!s.done) {
      stepSim(s);
      if (film) film.push(getSnapshot(s));
    }
    return s;
  }
  // A replay never mutates the match ledger. A branch inherits every input before
  // release, then changes a single QB decision and lets the AI play out the catch.
  function replay(game, row, branch = null) {
    const cfg = config({ ...game, ...row }, row.call || { play: row.play, def: row.def, seed: row.seed });
    const sim = prepare(cfg),
      film = [getSnapshot(sim)];
    const release = row.throwTime == null ? -1 : Math.round(row.throwTime / DT);
    if (
      branch &&
      (!Number.isInteger(branch.step) ||
        branch.step < 0 ||
        branch.step > release ||
        !slots.slice(1).includes(branch.target))
    )
      throw Error('试传时间或接球手无效');
    let index = 0,
      input = null;
    while (!sim.done) {
      if (row.log?.[index]?.[0] === sim.step) input = row.log[index++][1];
      if (branch && sim.step >= branch.step) {
        if (sim.step === branch.step) {
          const prev = input?.[0] === 'QB' ? input[1] : { yaw: 0, fwd: 0, right: 0 };
          input = ['QB', { ...prev, quickTgt: branch.target, quickLoft: branch.loft, handoffAct: false }];
        } else input = null;
      }
      sim.humanSet.clear();
      if (input) sim.humanSet.add(input[0]);
      stepSim(sim, input ? { [input[0]]: input[1] } : {});
      film.push(getSnapshot(sim));
    }
    return { sim, film, release };
  }
  function autoplay(g, limit = 400) {
    while (g.phase !== 'final' && limit-- > 0) {
      if (g.phase === 'ready') {
        const call = calls(g);
        resolve(g, run(config(g, call))).call = call;
      } else if (g.phase === 'choice') conversion(g, xpChoice(g));
      else advance(g, g.half === 2 && g.score[0] < g.score[1] && g.time < 45);
    }
    if (g.phase !== 'final') throw Error('比赛未能正常终场');
    return g;
  }
  return {
    slots,
    getPressureFactor,
    roles,
    styles,
    roll,
    squads,
    fixture,
    change,
    advance,
    conversion,
    xpChoice,
    resolve,
    calls,
    config,
    prepare,
    run,
    replay,
    autoplay,
  };
}

  const api = {
    competition:competition(),
    finalTwelve,
    passExample,
    pacedPractice,
    firstBall, drillPassed, comparePass,
    YM, MY, G, KD, DT, FLEN, BLITZ, DREACH, H0, HC, FPULL, PASS_CLOCK, PLAYER_R,
    CATCH_CORE_R, CATCH_MAX_R, CATCH_HUMAN_ACT_R, CATCH_MIN_Z, CATCH_MAX_Z, CATCH_ACT_MAX_Z,
    PLAY_NAMES, DEF_NAMES, DRILL_MODES, ROSTER_PRESETS, RULES_MODES,
    getOffData, getDefData, buildOffLayout, buildDefLayout, isNoRunZone,
    steer, solveBall, solveLandingFromVel, maxThrowRangeM, predPos, predPosFromState,
    minBulletApex, autoApexForDist, solvePassToPoint, sampleTrajectory,
    playerBuild, runningAcceleration, ballReach, stepHumanMovement, resolvePlayerCollisions, resolveLocalPlayerCollision,
    createSimScratch, createSim, stepSim, getSnapshot, computeGrades
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlagEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
