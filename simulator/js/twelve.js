// A single-player possession with its own clock. No room input or settings are written here.
export function createTwelve({ E, cove, beep, sfx, savePlan, keys }) {
  const $ = (id) => document.getElementById(id);
  const game = $('twelve'),
    home = $('kickoff'),
    back = $('driveExit'),
    tools = $('driveTools'),
    edit = $('driveEdit'),
    rewind = $('lastPass'),
    deck = $('snapDeck'),
    hold = $('clockBall'),
    pins = $('receiving'),
    trail = $('chalk').firstElementChild,
    slider = $('chosenTime'),
    board = $('downBoard'),
    you = $('youTag'),
    goal = $('goalRibbon'),
    ball = $('pigskin');
  const aux = ['auxOne', 'auxTwo', 'auxThree'].map($);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const bounded = (x, a, b) => Math.min(b, Math.max(a, x));
  const place = (el, p, dy = 0) => {
    el.style.left = p.x + 'px';
    el.style.top = p.y + dy + 'px';
  };
  const n = (id) => (id === 'QB' ? 7 : keys.indexOf(id) + 1);
  let mode = '',
    age = 0,
    time = 0,
    cut = true,
    stage,
    previous = null,
    role;
  let held = null,
    tick = 0,
    startedAt = 0,
    clock = 0,
    index = 0,
    at = 0,
    paused = false,
    pinList = [],
    drag = null,
    pose,
    view,
    plan,
    edited,
    receipt;
  let hasProgress = false,
    playback,
    clip,
    prevCarrier = null,
    scan = 0,
    previewT = 0;
  const card = () =>
    mode === 'edit' || mode === 'preview'
      ? edited
      : mode === 'ready' || mode === 'read' || mode === 'intro' || mode === 'lineup' || mode === 'finish'
        ? stage
        : mode === 'pass' && !playback
          ? stage
          : previous?.card || stage;
  const live = () => game.open && !document.hidden;
  const lastFrame = (p) => p.film.at(-1);
  const pauseAt = () => (tick < stage.pause ? stage.pause : stage.last);
  function score(los, down, done = false) {
    const left = Math.max(0, 5 - down);
    $('distance').textContent = done ? '达阵！' : '还差 ' + (60 - los) + ' 码';
    $('countLeft').textContent = done ? '蓝队得分' : '还剩 ' + left + ' 次';
    Array.from($('chances').children).forEach((m, i) => m.classList.toggle('used', i >= left));
    $('chances').hidden = done;
    board.hidden = false;
  }
  new ResizeObserver(() => game.style.setProperty('--deck', deck.offsetHeight + 'px')).observe(deck);
  function message(title = '', note = '', ...buttons) {
    $('driveTask').textContent = title;
    $('driveHelp').textContent = note;
    aux.forEach((b, i) => {
      const option = buttons[i];
      b.hidden = !option;
      b.textContent = option ? option[0] : '';
      b.onclick = option ? option[1] : null;
    });
  }
  function clearPins() {
    pins.replaceChildren();
    pinList = [];
    trail.replaceChildren();
  }
  function setMode(name) {
    game.dataset.mode = mode = name;
    game.classList.remove('covering');
    age = 0;
    held = null;
    paused = false;
    hold.classList.remove('held');
    hold.classList.toggle('sunkey', name !== 'read');
    hold.hidden = true;
    hold.disabled = false;
    $('scrubber').hidden =
      rewind.hidden =
      edit.hidden =
      tools.hidden =
      goal.hidden =
      ball.hidden =
      you.hidden =
        true;
    $('cheer').replaceChildren();
    board.hidden = false;
    back.querySelector('span').textContent =
      ['edit', 'preview', 'rewind', 'change', 'compare', 'roles', 'role', 'bench', 'details'].includes(mode) ||
      playback
        ? '返回'
        : '首页';
    back.setAttribute('aria-label', back.querySelector('span').textContent);
    clearPins();
  }
  function makePins(kind, players = keys) {
    clearPins();
    for (const id of players) {
      const btn = document.createElement('button');
      btn.textContent = n(id);
      btn.type = 'button';
      btn.setAttribute(
        'aria-label',
        (kind === 'edit' ? '拖动跑线终点 · ' : kind === 'role' ? '扮演' : '传给') + n(id) + ' 号',
      );
      btn.dataset.mate = id;
      if (kind === 'cover') {
        btn.onclick = () => pick(id);
        btn.setAttribute('aria-label', '盯防 ' + n(id) + ' 号');
      } else if (kind === 'edit') {
        btn.classList.add('dragger');
        btn.onpointerdown = (e) => {
          if (!e.isPrimary) return;
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          drag = { id, which: e.pointerId };
        };
        btn.onpointermove = (e) => {
          if (drag?.id !== id || e.pointerId !== drag.which) return;
          const xy = view.unproject(e.clientX, e.clientY);
          if (xy) moveEnd(id, ...xy);
        };
        btn.onpointerup = () => {
          if (drag) {
            drag = null;
            preview();
          }
        };
        btn.onpointercancel = () => {
          drag = null;
          refreshPlan();
        };
        btn.onkeydown = (e) => {
          if (e.key.startsWith('Arrow')) {
            e.preventDefault();
            const [x, y] = pathFor(id).rt.at(-1);
            moveEnd(
              id,
              x + (e.key === 'ArrowRight') - (e.key === 'ArrowLeft'),
              y + (e.key === 'ArrowUp') - (e.key === 'ArrowDown'),
            );
            refreshPlan();
          } else if (e.key === 'Enter') preview();
        };
      } else btn.onclick = () => pick(id);
      pins.append(btn);
      pinList.push({ id, btn });
    }
  }
  function start() {
    if (game.open) return;
    if (previous?.result.ended) {
      previous = null;
      stage = E.finalTwelve({ seed: 1 + Math.floor(Math.random() * 2147483646) });
    }
    if (!stage) stage = E.finalTwelve();
    playback = null;
    clip = null;
    cut = true;
    time = performance.now();
    game.showModal();
    cove.greet();
    sfx.hike();
    if (!hasProgress && !reduced.matches) {
      setMode('intro');
      return;
    }
    resumeField();
  }
  home.onclick = start;
  $('clubhouse').addEventListener('click', (e) => {
    if (!e.target.closest('button')) cove.greet();
  });
  function leave() {
    held = drag = null;
    scan++;
    game.close();
    home.focus({ preventScroll: true });
    home.querySelector('span').textContent = hasProgress ? '继续最后 12 码' : '新手 · 最后 12 码';
    if (!hasProgress && previous?.result.ended) home.querySelector('span').textContent = '再练最后 12 码';
  }
  function backOut() {
    if (mode === 'intro') return leave();
    if (mode === 'preview' || mode === 'edit') {
      drag = null;
      return ready();
    }
    if (
      mode === 'role' ||
      mode === 'roles' ||
      mode === 'bench' ||
      mode === 'details' ||
      mode === 'change' ||
      mode === 'compare' ||
      mode === 'rewind' ||
      playback
    ) {
      scan++;
      if (mode === 'details' || mode === 'bench') return change();
      if (mode === 'role') return roles();
      return resumeField();
    }
    if (mode === 'pass' || mode === 'result' || mode === 'lineup') {
      if (mode === 'pass') commit();
      resumeField();
    }
    leave();
  }
  back.onclick = backOut;
  game.oncancel = (e) => {
    e.preventDefault();
    backOut();
  };
  function resumeField() {
    playback = null;
    clip = null;
    role = null;
    if (previous?.result.ended) return finish();
    if (tick > 0) {
      reading();
      return;
    }
    ready();
  }
  function replayEntry() {
    rewind.hidden = !previous;
    tools.hidden = !previous;
  }
  function ready() {
    tick = clock = 0;
    playback = null;
    role = null;
    setMode('ready');
    edit.hidden = false;
    hold.hidden = false;
    hold.querySelector('span').textContent = '按住开球';
    score(stage.config.los, stage.down);
    replayEntry();
    message(
      previous ? receipt : '你是蓝队 7 号',
      previous ? '从白线继续，按住开球，松手暂停' : '传给队友，带球过黄线得分 · 松手暂停',
    );
    pose = stage.frames[0];
  }
  function reading() {
    setMode('read');
    makePins('pass');
    score(stage.config.los, stage.down);
    hold.hidden = tick >= stage.last;
    hold.querySelector('span').textContent = '按住继续跑';
    message(
      '点蓝队队友，把球传给他',
      tick >= stage.last ? '红队快碰到你了，选人出手吧' : '时间停住了，找找谁身边有空位',
    );
    pose = stage.frames[tick];
  }
  function begin(key) {
    if (!live() || !['ready', 'read'].includes(mode) || held !== null || tick >= stage.last) return;
    if (mode === 'ready') sfx.hike();
    if (!tick) hasProgress = true;
    held = key;
    startedAt = clock = tick;
    at = pauseAt();
    clearPins();
    edit.hidden = rewind.hidden = tools.hidden = true;
    hold.classList.add('held');
    hold.querySelector('span').textContent = '松手暂停';
    message('留意红队跟着谁', '松手停住，点队友传球');
  }
  function release(key) {
    if (held !== key) return;
    // Even a quick tap advances the play visibly.
    tick = Math.min(at, Math.max(startedAt + 3, Math.round(clock)));
    reading();
  }
  hold.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    hold.setPointerCapture(e.pointerId);
    begin(e.pointerId);
  };
  // The ball in the player's hand and the bottom button share the exact same clock.
  game.onpointerdown = (e) => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.target.closest('button,#snapDeck,header,input') ||
      !view ||
      !['ready', 'read'].includes(mode)
    )
      return;
    if (
      Math.hypot(e.clientX - view.ball.x, e.clientY - view.ball.y) < 39 ||
      Math.hypot(e.clientX - view.points.QB.body.x, e.clientY - view.points.QB.body.y) < 34
    ) {
      e.preventDefault();
      game.setPointerCapture(e.pointerId);
      begin(e.pointerId);
    }
  };
  game.onpointerup = game.onpointercancel = game.onlostpointercapture = (e) => release(e.pointerId);
  hold.onpointerup = hold.onpointercancel = hold.onlostpointercapture = (e) => release(e.pointerId);
  hold.oncontextmenu = (e) => e.preventDefault();
  hold.onclick = (e) => {
    if (!e.detail && !held) {
      begin('assist');
      if (held === 'assist') clock = at;
      release('assist');
    }
  };
  function stopInput() {
    if (held !== null) release(held);
    if (mode === 'pass' && !paused) toggle();
    time = performance.now();
  }
  addEventListener('blur', () => {
    if (game.open) stopInput();
  });
  document.addEventListener('visibilitychange', () => {
    if (game.open && document.hidden) stopInput();
  });
  window.addEventListener('keydown', (e) => {
    if (!game.open) return;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.code === 'Space' && ['ready', 'read'].includes(mode)) {
      e.preventDefault();
      if (!e.repeat) begin('space');
    } else if (e.code === 'Space' && mode === 'pass') {
      e.preventDefault();
      if (!e.repeat) toggle();
    } else if (
      /^[1-6]$/.test(e.key) &&
      !e.repeat &&
      (['read', 'change', 'roles'].includes(mode) || game.classList.contains('covering'))
    ) {
      e.preventDefault();
      pick(keys[Number(e.key) - 1]);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (game.open && e.code === 'Space') {
      e.preventDefault();
      release('space');
    }
  });
  game.addEventListener('click', (e) => {
    if (e.target.closest('button,input,#snapDeck,header') || !view) return;
    if (!['read', 'change', 'roles'].includes(mode) && !game.classList.contains('covering')) return;
    const order = pinList
      .map(({ id }) => {
        const p = view.points[id];
        return {
          id,
          d: Math.hypot(p.body.x - e.clientX, p.body.y - e.clientY),
          r: Math.max(26, (p.foot.y - p.top.y) * 0.64),
        };
      })
      .sort((a, b) => a.d - b.d);
    if (order[0] && order[0].d <= order[0].r) pick(order[0].id);
  });
  function pick(id) {
    if (game.classList.contains('covering')) {
      const choice = pinList.findIndex((p) => p.id === id);
      if (choice >= 0) aux[choice].click();
      return;
    }
    if (mode === 'roles') return takeRole(id);
    if (mode === 'read') return showPass(stage.pass(tick, id), null);
    if (mode === 'change') showPass(previous.card.pass(+slider.value, id), 'try');
  }
  function showPass(result, type) {
    playback = type;
    clip = result;
    index = type === 'original' ? 0 : result.tick;
    prevCarrier = 'QB';
    pose = result.film[index];
    setMode('pass');
    if (type) board.hidden = true;
    if (type !== 'original') sfx.throw();
    passText();
  }
  function passText() {
    let title = '传给 ' + n(clip.id) + ' 号';
    if (prevCarrier !== 'QB' && prevCarrier) title = n(prevCarrier) + ' 号接住了！';
    if (index < clip.tick) title = '看队友跑位';
    message(
      paused ? '已暂停' : title,
      playback === 'try' ? '试传 · 不计分' : playback ? '原球慢放' : '带球越过黄线就得分',
      [paused ? '继续' : '暂停', toggle],
    );
  }
  function toggle() {
    paused = !paused;
    passText();
  }
  function describe(p) {
    if (p.scoring) return n(p.caughtBy || p.id) + ' 号达阵！';
    if (p.lost) return '红队截走了球';
    if (p.out === 'INC') return p.down < 4 ? '球没接住，原地再攻' : '球没接住';
    if (p.out === 'SACK') return '还没出手就被拔旗了';
    return (
      (p.out === 'OOB' ? '出界，' : p.grab ? '蓝队' : '停球，') +
      (p.gain < 0 ? '后退 ' : '推进 ') +
      Math.abs(p.gain) +
      ' 码'
    );
  }
  function commit() {
    previous = { result: clip, card: stage };
    tick = 0;
    hasProgress = !clip.ended;
    receipt = describe(clip);
    if (!clip.ended) stage = E.finalTwelve(clip.next);
  }
  function burst() {
    if (reduced.matches) return;
    for (let i = 0; i < 62; i++) {
      const bit = document.createElement('i');
      bit.style.cssText =
        'background:' +
        ['#fffdd0', '#ffbc0e', '#0ecbde', '#ff773d'][i % 4] +
        ';left:' +
        Math.random() * 97 +
        '%;animation-delay:' +
        Math.random() * 0.85 +
        's';
      $('cheer').append(bit);
    }
  }
  function arrived() {
    if (clip.scoring) sfx.td();
    else if (clip.grab) sfx.flag();
    else sfx.whistle();
    if (playback) {
      setMode('compare');
      board.hidden = true;
      message(
        describe(clip),
        playback === 'try' ? '试传不计分 · 原球' + shortResult(previous.result) : '原球慢放结束',
        ['换个传法', change],
        ['回球场', resumeField],
        ['多试几次', bench],
      );
      if (clip.scoring) burst();
      return;
    }
    commit();
    setMode('result');
    score(clip.spot, clip.down + 1, clip.scoring);
    if (clip.ended) {
      finish();
      return;
    }
    message(receipt, clip.grab ? '红队拔掉了腰旗，下一球从这里开始' : '再找找其他队友的空位');
  }
  const shortResult = (p) =>
    p.scoring ? '达阵' : p.lost ? '被截' : p.gain < 0 ? '后退 ' + -p.gain + ' 码' : '推进 ' + p.gain + ' 码';
  function finish() {
    clip = previous.result;
    playback = null;
    role = null;
    pose = lastFrame(clip);
    setMode('finish');
    score(clip.spot, clip.down + 1, clip.scoring);
    if (clip.scoring) {
      burst();
    }
    if (clip.lost) {
      $('distance').textContent = '球权易手';
      $('chances').hidden = true;
      $('countLeft').textContent = '进攻结束';
    }
    message(
      clip.scoring ? '达阵！蓝队得分' : clip.lost ? '红队抢先接住了球' : '四次机会用完了',
      clip.scoring
        ? '只用了 ' + clip.down + ' 次进攻，拿下最后 12 码'
        : clip.lost
          ? '防守方接到传球，进攻就结束了'
          : '距离得分还差 ' + (60 - clip.spot) + ' 码',
      ['开始正式比赛', () => { leave(); $('dayStart').click(); }],
      ['再来一局', restart],
    );
    replayEntry();
  }
  function restart() {
    previous = clip = playback = role = null;
    const next = Math.floor(Math.random() * 2147483646) + 1;
    stage = E.finalTwelve({ seed: next });
    hasProgress = false;
    tick = 0;
    sfx.hike();
    ready();
  }
  function animatePass(dt) {
    if (paused) return;
    const old = index,
      speed = index < clip.tick ? 0.54 : pose.b[0] === 1 ? 0.31 : 0.54;
    index = Math.min(clip.film.length - 1, index + (dt * speed) / E.DT);
    pose = clip.film[Math.floor(index)];
    if (old < clip.tick && index >= clip.tick) {
      sfx.throw();
      passText();
    }
    const carrier = pose.b[0] === 0 ? pose.e[pose.b[1]]?.[0] : null;
    if (carrier && carrier !== prevCarrier && keys.includes(carrier)) {
      prevCarrier = carrier;
      sfx.catch();
      passText();
    }
    if (index >= clip.film.length - 1) arrived();
  }
  rewind.onclick = () => {
    if (!previous) return;
    playback = 'original';
    clip = previous.result;
    setMode('rewind');
    board.hidden = true;
    pose = lastFrame(clip);
    message('回到刚才出手的瞬间', '这是试传，不会改变成绩');
    sfx.whoosh();
  };
  function change() {
    clip = previous.result;
    playback = 'try';
    setMode('change');
    board.hidden = true;
    makePins('pass');
    $('scrubber').hidden = false;
    slider.max = previous.card.last;
    slider.value = clip.tick;
    message(
      '这次想传给谁？',
      '原球传给 ' + n(clip.id) + ' 号，' + shortResult(clip) + ' · 试传不计分',
      ['重看原球', () => showPass(previous.result, 'original')],
      ['多试几次', bench],
      ['回球场', resumeField],
    );
    seek();
  }
  function seek() {
    pose = previous.card.frames[+slider.value];
    $('releaseTime').textContent = (+slider.value * E.DT).toFixed(2) + ' 秒';
  }
  slider.oninput = seek;
  function bench() {
    const when = mode === 'compare' ? clip.tick : +slider.value,
      token = ++scan;
    setMode('bench');
    board.hidden = true;
    pose = previous.card.frames[when];
    message(
      '想测试哪种阵容？',
      '同一时刻传给 ' + n(clip.id) + ' 号，每套防守各试 20 次',
      ['均衡竞技', () => test('balanced')],
      ['真实同学', () => test('classmate')],
      ['返回', change],
    );
    function test(rosterPreset) {
      const d = previous.card;
      let k = 0;
      const bins = ['cover1', 'iron_wall', 'cover3_match'].map((def, i) => ({
        def,
        label: ['盯人', '七人退防', '三区联防'][i],
        td: 0,
        lost: 0,
        yd: 0,
      }));
      function batch() {
        if (token !== scan || !game.open || mode !== 'bench') return;
        if (k === 60) {
          setMode('details');
          board.hidden = true;
          message(
            (rosterPreset === 'balanced' ? '均衡竞技' : '真实同学') + ' · 模拟 60 次',
            '传给 ' + n(clip.id) + ' 号，每种防线各 20 次',
            ['改传试试', change],
            ['回球场', resumeField],
          );
          const table = document.createElement('table');
          for (const row of [
            ['防线', '平均推进', '达阵', '被截'],
            ...bins.map((x) => [x.label, (x.yd / 20).toFixed(1) + ' 码', x.td, x.lost]),
          ]) {
            const tr = table.insertRow();
            row.forEach((txt) => {
              const cell = document.createElement(table.rows.length === 1 ? 'th' : 'td');
              cell.textContent = txt;
              tr.append(cell);
            });
          }
          $('driveHelp').append(table);
          return;
        }
        const bin = bins[k % 3],
          cfg = {
            ...d.config,
            def: bin.def,
            seed: (d.config.seed + (((k / 3) | 0) + 1) * 971) >>> 0,
            rosterPreset,
          };
        if (rosterPreset === 'classmate') {
          delete cfg.acc;
          delete cfg.spr;
        }
        const s = E.createSim(cfg);
        while (!s.done && s.step < 1000)
          E.stepSim(s, { QB: { yaw: 0, quickTgt: s.step === when ? clip.id : null } });
        bin.td += +(s.out === 'TD');
        bin.lost += +(s.out === 'INT');
        bin.yd += s.out === 'INT' || s.out === 'INC' ? 0 : s.yds || 0;
        k++;
        message('正在试传 ' + k + ' / 60', '按返回可随时停止');
        setTimeout(batch, 0);
      }
      batch();
    }
  }
  // Keep route edits in the possession until the player explicitly saves a copy.
  const pathFor = (id) => plan.offPlan.players.find((p) => p.id === id);
  function moveEnd(id, x, y) {
    const rt = pathFor(id).rt;
    rt[rt.length - 1] = [
      bounded(Math.round(x * 4) / 4, 1, 29),
      bounded(Math.round(y * 4) / 4, stage.config.los + 0.5, 67),
    ];
  }
  function refreshPlan() {
    edited = E.finalTwelve({ ...stage.config, down: stage.down, route: plan.offPlan });
  }
  function editRoutes() {
    setMode('edit');
    board.hidden = true;
    pose = edited.frames[0];
    makePins('edit');
    message(
      '拖动号码，改跑线终点',
      '松手预演 · 返回可放弃修改',
      ['用这套跑线', usePlan],
      ['预演', preview],
      ['存入战术本', save],
    );
  }
  edit.onclick = () => {
    edited = stage;
    plan = structuredClone(stage.plan);
    editRoutes();
  };
  function preview() {
    if (mode !== 'edit') return;
    refreshPlan();
    setMode('preview');
    board.hidden = true;
    message('看队友怎么跑', '预演不消耗进攻机会', ['返回改线', editRoutes]);
  }
  function usePlan() {
    refreshPlan();
    stage = edited;
    sfx.hike();
    ready();
    message('新跑线已排好', '按住球，看队友跑向新位置');
  }
  function save() {
    refreshPlan();
    const ok = savePlan(edited.plan);
    $('driveHelp').textContent = ok ? '已存入战术板的「我的战术本」' : '本机存储空间不足，请稍后再试';
  }
  function roles() {
    role = null;
    setMode('roles');
    board.hidden = true;
    pose = previous.card.frames[0];
    makePins('role');
    message(
      '换你跑一遍',
      '点蓝队号码练接球，或换到红队防守',
      ['我来防守', () => takeRole(previous.card.guardFor(previous.result.id))],
      ['回球场', resumeField],
    );
  }
  tools.onclick = roles;
  function takeRole(id, original = false) {
    const { card: d, result: r } = previous;
    const receiver = d.slots.off.includes(id);
    role = d.switchSide(receiver && !original ? id : r.id, r.tick, id);
    previewT = 0;
    setMode('role');
    board.hidden = true;
    refreshRole();
  }
  function refreshRole() {
    const id = role.me.id,
      tar = n(role.sim.ents[role.sim.tgI].id),
      def = role.def;
    pose = role.frames.at(-1);
    const action = (key) => () => {
      role.resume(key);
      refreshRole();
    };
    const r = previous.result;
    const { near, deep } = previous.card.flank(r.id);
    clearPins();
    const choosing = def && role.stage === 'ready';
    game.classList.toggle('covering', choosing);
    if (choosing) makePins('cover', [near, deep]);
    const choices = {
      ready: def
        ? [
            '你来防守，先守哪里？',
            '刚才传给了 ' + n(r.id) + ' 号。盯住人，再看球',
            ['守近处 ' + n(near) + ' 号', action('near')],
            ['守远处 ' + n(deep) + ' 号', action('deep')],
          ]
        : [
            '你是蓝队 ' + n(id) + ' 号',
            '跟着跑线，球到手边时再接',
            ['传给我', action()],
            id === r.id
              ? null
              : [
                  '看原球跑位',
                  () => {
                    takeRole(id, true);
                    role.resume();
                    refreshRole();
                  },
                ],
          ],
      motion: ['盯紧球的方向', '关键动作前会停下来'],
      pressure: ['追上 7 号', '靠近持球人就能拔旗', ['继续追', action()]],
      route: ['跑出空位', '等球传来再伸手', ['往前跑', action()]],
      incoming: ['球朝你来了', '往球落下的位置跑', ['追球', action()]],
      switch: ['球传向 ' + tar + ' 号', '现在换追接球人', ['追 ' + tar + ' 号', action()]],
      contest: ['能碰到球了！', '截住球就能夺回球权', ['抢球', action('intercept')], ['拍掉', action()]],
      catch: ['伸手接球！', '接住就能带球冲线', ['接球', action()]],
      track: ['看球往哪落', '队友也在追球', ['看落点', action()]],
      pull: ['够近了！', '伸手拔掉对方腰上的黄旗', ['拔旗', action()]],
      drive: [
        '向得分区冲！',
        '绕开红队，保护腰旗',
        ['直跑', action()],
        ['往左', action('left')],
        ['往右', action('right')],
      ],
      pursue: ['跟紧拿球的人', '靠近他，拔掉他的腰旗', ['追上他', action()]],
      watch: ['队友拿球了', '看看他能推进多远', ['看他跑', action('observe')]],
      flight: ['球飞出去了', '现在看落点', ['看他接', action('observe')]],
    };
    if (role.stage === 'done') {
      const outcome = role.sim.out;
      const title = role.me.pullSuccess
        ? '你拔掉了腰旗！'
        : role.sim.interceptedBy === id
          ? '你抢到了球！'
          : role.me.pbuCount && outcome === 'INC'
            ? '你拍掉了传球！'
            : {
                TD: '蓝队达阵！',
                INT: '红队截住了球',
                SACK: '7 号被拔旗了',
                FLAG: '红队拔掉了旗',
                INC: '没有接住',
                OOB: '跑出边线',
              }[outcome] || '这一球结束了';
      message(
        title,
        '蓝线是进攻脚印，红线是防守脚印 · 不计分',
        ['再练一次', () => takeRole(id)],
        ['换位置', roles],
        ['回球场', resumeField],
      );
      if (role.me.pullSuccess || role.me.pbuCount || (outcome === 'TD' && !def)) sfx.td();
      else sfx.whistle();
    } else message(...choices[role.stage]);
  }
  function drawPaths(definitions) {
    while (trail.childElementCount > definitions.length) trail.lastChild.remove();
    definitions.forEach(({ pts, colour, width = 3 }, i) => {
      let node = trail.children[i];
      if (!node) {
        node = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        node.setAttribute('fill', 'none');
        node.setAttribute('stroke-linecap', 'round');
        node.setAttribute('stroke-linejoin', 'round');
        trail.append(node);
      }
      node.setAttribute('stroke', colour);
      node.setAttribute('stroke-width', width);
      node.setAttribute('stroke-dasharray', mode === 'edit' ? '6 7' : '2 8');
      node.setAttribute('points', pts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' '));
    });
  }
  function labels() {
    const list = [],
      paths = [];
    const tiny = innerHeight < 550;
    const top = tiny ? 54 : innerWidth < 690 ? 90 : 92;
    const gap = tiny ? 33 : Math.max(40, Math.min(64, 0.056 * Math.min(innerWidth, innerHeight) + 6));
    const bottom = deck.getBoundingClientRect().top - gap * 0.69;
    for (const { btn, id } of pinList) {
      const p = view.points[id];
      const editLine = mode === 'edit';
      let xy;
      if (editLine) {
        const line = pathFor(id);
        const pts = [p.foot, ...line.rt.map((q) => view.ground(...q))];
        paths.push({ pts, colour: '#ffffffde', width: 3 });
        xy = pts.at(-1);
      } else {
        // Put numbers below the feet, so a defender just beyond the receiver remains visible.
        xy = { x: p.foot.x, y: p.foot.y + gap * 0.69 };
        if (xy.y > bottom) xy = { x: p.top.x, y: p.top.y - gap * 0.68 };
      }
      let x = bounded(xy.x, gap * 0.55, innerWidth - gap * 0.55),
        y = bounded(xy.y, top, bottom);
      if (mode === 'edit' && id === drag?.id) {
        x = xy.x;
        y = xy.y;
      } else
        for (let j = 0; j < 24 && list.some((q) => Math.hypot(q.x - x, q.y - y) < gap); j++) {
          const slope = j * 2.38,
            offset = gap * (1 + j * 0.071);
          x = bounded(xy.x + Math.cos(slope) * offset, gap * 0.55, innerWidth - gap * 0.55);
          y = bounded(xy.y + Math.sin(slope) * offset, top, bottom);
        }
      list.push({ x, y });
      place(btn, { x, y });
      if (!editLine)
        paths.push({ pts: [{ x, y }, y > p.foot.y ? p.foot : p.top], colour: '#fffaffcc', width: 2.4 });
    }
    if ((mode === 'ready' || (mode === 'read' && tick <= stage.pause)) && held === null) {
      for (const id of ['WR1', 'WR2']) {
        const line = stage.plan.offPlan.players.find((p) => p.id === id);
        const from = view.points[id].foot;
        const ahead = line.rt.map((q) => view.ground(...q)).filter((p) => p.y < from.y);
        if (ahead.length) paths.push({ pts: [from, ...ahead], colour: '#fffdf1ce', width: 3 });
      }
    }
    if (mode === 'role' && role.def && role.stage === 'ready') {
      for (const { id } of pinList) {
        const line = previous.card.plan.offPlan.players.find((p) => p.id === id);
        paths.push({ pts: [view.points[id].foot, ...line.rt.map((q) => view.ground(...q))], colour: '#ffffffcc' });
      }
    } else if (mode === 'role' && !['done', 'motion'].includes(role.stage)) {
      const d = role.destination();
      if (d)
        paths.push({
          pts: [view.points[role.me.id].foot, view.ground(d.x / E.YM, d.y / E.YM)],
          colour: '#fff8dd',
          width: 4,
        });
    }
    if (mode === 'role' && role.stage === 'done') {
      const m = role.me;
      const other = role.sim.ents
        .filter((e) => e.io !== m.io)
        .sort((x, y) => Math.hypot(x.x - m.x, x.y - m.y) - Math.hypot(y.x - m.x, y.y - m.y))[0];
      for (const obj of [m, other]) {
        const pts = role.frames
          .filter((_, i) => !(i % 6))
          .map((s) => view.ground(s.e[obj.i][1] / E.YM, s.e[obj.i][2] / E.YM));
        paths.push({ pts, colour: obj.io ? '#84f6ff' : '#ff9486', width: 4 });
      }
    }
    if (mode === 'change') {
      const trace = clip.film.slice(clip.tick).filter((f, i) => i % 3 === 0 && f.b[0] === 1);
      paths.push({
        pts: [view.points.QB.foot, ...trace.map((f) => view.ground(f.b[2] / E.YM, f.b[3] / E.YM))],
        colour: '#fff6a6',
      });
    }
    drawPaths(paths);
  }
  function regroup(k) {
    const s = stage.frames[0],
      end = lastFrame(clip);
    const ease = k * k * (3 - 2 * k);
    // Defenders may change assignments between downs. Preserve the kit by side and number.
    return {
      ...s,
      t: age,
      e: s.e.map((p, i) => {
        const q = end.e[i],
          to = p.slice();
        to[1] = q[1] + (p[1] - q[1]) * ease;
        to[2] = q[2] + (p[2] - q[2]) * ease;
        to[3] = p[1] - q[1];
        to[4] = p[2] - q[2];
        to[5] = Math.atan2(-to[3], to[4]);
        return to;
      }),
    };
  }
  function draw(now) {
    const dt = live() ? Math.max(0, Math.min(0.074, (now - time) * 0.001)) : 0;
    time = now;
    age += dt;
    if (mode === 'intro') {
      if (age < 0.6) {
        cove.title(now, age / 0.6);
        return;
      }
      pose = stage.frames[0];
      if (age > 1.22) ready();
    } else if (held !== null) {
      clock = Math.min(at, clock + (dt * 0.565) / E.DT);
      tick = Math.floor(clock);
      pose = stage.frames[tick];
      if (tick >= at) {
        release(held);
        beep(638, 0.09, 'sine', 0.05);
      }
    } else if (mode === 'pass') animatePass(dt);
    else if (mode === 'result' && age > 1.62) {
      setMode('lineup');
      message(receipt, '还有 ' + (5 - stage.down) + ' 次，从新位置继续');
    } else if (mode === 'lineup') {
      if (age > 0.92 || reduced.matches) ready();
      else pose = regroup(age / 0.92);
    } else if (mode === 'rewind') {
      const k = reduced.matches ? 1 : Math.min(1, age / 0.85);
      pose = clip.film[Math.round(clip.tick + (clip.film.length - 1 - clip.tick) * (1 - k) ** 2)];
      if (k >= 1) change();
    } else if (mode === 'preview') {
      const frame = Math.floor((age * 0.85) / E.DT);
      pose = edited.frames[Math.min(frame, edited.last)];
      if (frame > edited.last + 9) editRoutes();
    } else if (mode === 'role' && role.stage === 'motion') {
      previewT += dt * (pose.b[0] === 1 ? 0.27 : 0.51);
      while (previewT >= E.DT && role.stage === 'motion') {
        role.step();
        previewT -= E.DT;
      }
      pose = role.frames.at(-1);
      if (role.stage !== 'motion') {
        previewT = 0;
        refreshRole();
      }
    }
    const d = card(),
      active = mode === 'pass',
      settled = ['finish', 'result', 'compare'].includes(mode);
    const heading = mode === 'intro' ? bounded((age - 0.6) / 0.62, 0, 1) : 1;
    const target = active || settled ? clip.steal || clip.caughtBy || clip.id : role ? role.focus : 'QB';
    const finish = settled ? age + 0.01 : 0;
    const number = (id) => n(id) || 8 + d.slots.def.indexOf(id);
    const tactical = mode === 'edit' || mode === 'preview';
    const close = settled || (active && index > clip.tick + 3);
    view = cove.match(now, pose, {
      off: d.slots.off,
      number,
      los: mode === 'result' ? clip.spot : d.config.los,
      focus: target,
      self: role ? role.me.id : 'QB',
      intro: heading,
      edit: tactical,
      cut,
      close,
      finish,
      picking: !!pinList.length && !tactical,
      win: settled && clip.scoring,
      grab: settled && clip.grab,
      intercept: settled && clip.steal,
      carrier: settled && clip.caughtBy,
    });
    cut = false;
    const pt = view.points[role ? role.me.id : 'QB'];
    you.hidden =
      !['ready', 'read', 'role'].includes(mode) ||
      pt.foot.y > deck.getBoundingClientRect().top - (innerHeight < 520 ? 27 : 36);
    if (!you.hidden) {
      you.textContent = role ? '你' : '你 · 7 号';
      place(you, pt.foot, innerHeight < 520 ? 11 : 17);
    }
    goal.hidden = !(mode === 'ready' || mode === 'read') || view.goal.y < board.getBoundingClientRect().bottom + 24;
    if (!goal.hidden) {
      // Keep the goal sign clear of the safety lined up on the goal line.
      const atGoal = d.plan.defPlan.players.some((p) => Math.abs(p.x - 15) < 3 && Math.abs(p.y - E.FLEN) < 1.7);
      place(goal, atGoal ? view.ground(10.2, E.FLEN) : view.goal, -14);
    }
    ball.hidden = !(active || (mode === 'role' && pose.b[0] === 1));
    if (!ball.hidden) place(ball, view.ball);
    labels();
  }
  return {
    get active() {
      return game.open;
    },
    draw,
  };
}

// Match day: only the 3D scene and sound are shared with the networked room.
// Each snap records its seed and changes in player input for deterministic replays.
export function createMatchDay({ E, cove, sfx, savePlan }) {
  const m = E.competition,
    $ = (id) => document.getElementById(id),
    root = $('matchday'),
    home = $('dayStart');
  const esc = (x) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k],
    );
  const clean = (x) => x?.replace(/^[^a-zA-Z0-9一-鿿]+/u, '') || '自定义';
  const plays = Object.fromEntries(Object.entries(E.PLAY_NAMES).map(([k, v]) => [k, clean(v)]));
  const defs = {
    ...Object.fromEntries(Object.entries(E.DEF_NAMES).map(([k, v]) => [k, clean(v)])),
    user_custom: '三游弋防线',
  };
  Object.assign(plays, {
    spot_bunch: '密集三角',
    y_cross: '长短交叉',
    sail_trips: '三人右侧分层',
    center_leak_drag: '中锋横切',
    quick_out_smash: '快速外切',
    stick_quick: '短停接应',
    rb_angle_cross: '跑卫斜插',
    mesh: '交叉跑位',
    checkdown: '短传接应',
    double_qb: '双四分卫',
  });
  Object.assign(defs, { cover2: '双深区联防', cover1: '单深区盯人', cover3_match: '三区转盯人' });
  const offIdea = {
    spot_bunch: '短中长三点接应，找空的一层',
    y_cross: '让两条交叉路线分散盯防',
    sail_trips: '从同侧三层跑线里选空位',
    center_leak_drag: '中锋从人群后横切，准备快传',
    quick_out_smash: '先找边线，防守上抢再看深处',
    stick_quick: '趁冲传到位前找短停队友',
    rb_angle_cross: '跑卫先向外，再折回中间',
    mesh: '等两人交叉，找甩开防守的队友',
    flood: '同一侧有多条路线，可长可短',
    verts: '留意深区两名防守人之间的空隙',
    pa_slant: '先假传，再找往里切的队友',
    checkdown: '深处被封就短传跑卫',
    double_qb: '传给线后的队友，可再向前传球',
    sweep: '跑卫从外侧绕过人群',
  };
  const defIdea = {
    cover2: '两人守深区，注意中间空隙',
    cover1: '贴住接球人，留一人守深区',
    user_custom: '中路游防，封住横切路线',
    iron_wall: '全员退防，保护达阵线',
    double_blitz: '两人冲传，提防短传',
    cover3_match: '分三区保护，来人就跟',
  };
  const modes = { team: '全队操控', lock: '锁定球员', coach: '教练指挥', watch: '自动观赛' };
  const modeTips = {
    team: '你来传球、带球和防守。松开方向键，队友自动接应和追防。',
    lock: '只控制你选的球员。攻防交换时，跟着同一名球员换位置。',
    coach: '你决定攻防战术，球员在场上执行。每一档都能调整。',
    watch: '电脑带队打完全场。随时暂停，下一档可以接管球队。',
  };
  const times = { 30: '30 秒', 60: '1 分钟', 120: '2 分钟', 180: '3 分钟', 300: '5 分钟', 600: '10 分钟' };
  const rules = { yfl: 'YFL · 7 码禁跑', ifaf: '双线 5 码禁跑' };
  const level = { easy: '入门', normal: '标准', pro: '强适应', real: '真实' };
  const realistic = (game) => game.difficulty === 'real';
  const realTip = '1× 实时，不能停表读场。跑动或受压时更易传偏。';
  const pace = { 0.5: '0.5× · 慢速', 0.65: '0.65× · 从容', 1: '1× · 实时', 2: '2× · 快速', 4: '4× · 快进' };
  function setupTip() {
    if (realistic(settings)) return realTip;
    const cpu = settings.mode === 'watch' || settings.mode === 'coach';
    const assisted = !cpu && settings.speed === 0.65 && (settings.mode === 'team' || settings.lock === 0);
    const speed = assisted
      ? '首档传球会停表，等你选人。'
      : cpu
        ? '开球后由电脑执行战术。'
        : '开球后连续计时。';
    return (
      speed +
      {
        easy: '对手按球队风格布防。',
        normal: '对手偶尔会按你的传球习惯换防。',
        pro: '连续传给同一人，容易招来双人包夹。',
      }[settings.difficulty]
    );
  }
  const read = (key, d) => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? d;
    } catch {
      return d;
    }
  };
  const load = (k, d) => read('cove.v2.' + k, d);
  let warning = false;
  const save = (k, v) => {
    try {
      localStorage.setItem('cove.v2.' + k, JSON.stringify(v));
      return true;
    } catch {
      warning = true;
      return false;
    }
  };
  const plans = () =>
    read('yfl_plans', []).filter((p) => p.offPlan?.players?.length === 7 && p.defPlan?.players?.length === 7);
  const fmt = (n) => Number(n.toFixed(1)),
    dist = (n) => (n > 0 ? '+' : '') + fmt(n) + ' 码';
  const time = (x) => Math.floor(Math.ceil(x) / 60) + ':' + String(Math.ceil(x) % 60).padStart(2, '0');
  const half = (h) => ['', '上半场', '下半场', '加时赛'][h];
  const clamp = (x, l, r) => Math.max(l, Math.min(x, r));
  const join = (a, fn) => a.map(fn).join('');
  const btn = (act, name, style = '', attrs = '') =>
    `<button data-do="${act}" class="${style}" ${attrs}>${name}</button>`;
  const sel = (id, list, v, label = '', disabled = false) =>
    `<select aria-label="${label || id}" id="md-${id}" ${disabled ? 'disabled' : ''}>${join(Object.entries(list), ([k, x]) => `<option value="${esc(k)}" ${String(v) === k ? 'selected' : ''}>${esc(x)}</option>`)}</select>`;
  const rateField = (id, game) =>
    field(realistic(game) ? '固定速度' : '比赛速度', sel(id, pace, realistic(game) ? 1 : game.speed, '比赛速度', realistic(game)));
  function difficultyRow() {
    return `<div class="mdLevels"><span>比赛难度</span><div id="md-difficulty" role="group" aria-label="比赛难度">${join(Object.entries(level), ([id, name]) => {
      const active = settings.difficulty === id;
      return btn('difficulty-' + id, name, active ? 'on' : '', `aria-pressed="${active}"`);
    })}</div></div>`;
  }
  function setDifficulty(id) {
    settings.difficulty = id;
    save('settings', settings);
    for (const button of root.querySelectorAll('#md-difficulty button')) {
      const selected = button.dataset.do === 'difficulty-' + id;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    if ($('md-speed')) $('md-speed').closest('label').outerHTML = rateField('speed', settings);
    if ($('md-modeTip')) $('md-modeTip').textContent = modeTip(settings);
    if ($('md-setupTip')) $('md-setupTip').textContent = setupTip();
    if ($('md-leagueTip')) $('md-leagueTip').hidden = !realistic(settings);
    if ($('md-playA')) {
      stopWorker();
      $('md-result').replaceChildren();
    }
  }
  const field = (label, ctrl) => `<label><span>${label}</span>${ctrl}</label>`;
  const val = (k) => $('md-' + k)?.value;
  const names = () => teams.map((t) => t.name);
  const mapPlayers = (t) =>
    Object.fromEntries(t.players.map((p, i) => [i, p.num + ' 号 · ' + p.name + '  ' + m.slots[i]]));
  const stateKey = 'active';
  let teams = load('squads', m.squads()),
    settings = load('settings', {
      a: 0,
      b: 1,
      seconds: 120,
      difficulty: 'normal',
      rules: 'yfl',
      first: 0,
      ot: true,
      mode: 'team',
      lock: 0,
      speed: 0.65,
    }),
    current = load(stateKey, null),
    archive = load('records', []),
    league = load('league', null);
  let g,
    screen = '',
    back = null,
    worker,
    view,
    sim,
    call,
    film = [],
    log = [],
    clock = 0,
    stamp = 0,
    cut = true,
    age = 0,
    manual = '',
    paused = false,
    keys = new Set(),
    impulse = {},
    pad = [0, 0],
    loft = false,
    nextWatch = 0,
    info = '',
    focusRole = 1,
    editor = null,
    activeTeam = settings.a,
    selected = 0;
  let filmPos = 0,
    filmRate = 0.5,
    filmBack = null,
    filmGame,
    filmItem,
    filmSim,
    filmPaused = false,
    zoom = false,
    fullTimer,
    gameSpeed = settings.speed;
  const colors = ['#1855b5', '#c64336', '#b6790a', '#008975'];
  function crest(i) {
    const art = [
      '<path fill="#ff8b39" d="M16 17 38 28Q50 25 62 28L84 17 78 57 50 78 22 57Z"/><path fill="#fff6df" d="M18 45Q42 47 50 65Q58 47 82 45L77 60 50 79 23 60Z"/><path fill="#9e4236" d="M23 25 34 32 25 37ZM77 25 66 32 75 37Z"/>',
      '<g fill="#a7522c" stroke="#f4a061" stroke-width="4"><circle cx="27" cy="30" r="12"/><circle cx="73" cy="30" r="12"/></g><rect x="18" y="24" width="64" height="53" rx="26" fill="#cd733d"/><ellipse cx="50" cy="63" rx="19" ry="13" fill="#ffe2a1"/>',
      '<path fill="#ffdf58" d="M49 79Q9 65 12 33L26 38 30 23 43 27 50 16 57 27 70 23 74 38 88 33Q91 65 49 79Z"/><path fill="#fff" d="M25 54 50 66 75 54Q51 96 25 54"/>',
      '<path fill="#92ecce" d="M18 24Q50 38 82 24L78 61 50 79 22 61Z"/><g fill="white"><circle cx="36" cy="49" r="15"/><circle cx="64" cy="49" r="15"/></g>',
    ][i];
    return `<svg class="mdCrest" viewBox="0 0 100 100" aria-hidden="true"><path stroke="#fffef0" stroke-width="5" fill="${colors[i]}" d="M5 13 50 4 95 13 91 53Q90 77 50 96Q10 77 9 53Z"/ >${art}<g fill="#192e48"><ellipse cx="36" cy="49" rx="3.8" ry="5.5"/><ellipse cx="64" cy="49" rx="3.8" ry="5.5"/><path d="M43 62Q50 59 57 62Q50 75 43 62"/></g></svg>`.replace(
      '/ >',
      '/>',
    );
  }
  function resetInput() {
    movingRole = '';
    keys.clear();
    impulse = {};
    pad = [0, 0];
    loft = false;
  }
  function stopWorker() {
    worker?.terminate();
    worker = null;
  }
  function menu(title, contents, go = exit, eyebrow = '云谷腰旗  /  7 ON 7') {
    resetInput();
    stopWorker();
    clearTimeout(fullTimer);
    screen = 'menu';
    back = go;
    root.className = 'mdMenu';
    root.innerHTML = `<section class="mdSheet"><header>${btn('back', '‹ 返回', 'mdBack')}<div><small>${eyebrow}</small><h2>${title}</h2></div>${btn('exit', '首页', 'mdHome')}</header>${warning ? '<p class="mdWarn">存储空间不足，本次更改仅在当前页面有效。</p>' : ''}${contents}</section>`;
    if (!root.open) root.showModal();
    root.scrollTop = 0;
  }
  const updateHome = () => {
    home.querySelector('span').textContent = current ? '继续比赛' : '开始比赛';
  };
  function exit() {
    clearTimeout(fullTimer);
    stopWorker();
    resetInput();
    screen = '';
    root.close();
    updateHome();
    home.focus({ preventScroll: true });
  }
  function pair(i, side) {
    const t = teams[i],
      top = t.players.reduce((a, b) => (b.s > a.s ? b : a));
    return `<div class="mdSide ${side}">${crest(i)}<div><small>${side === 'a' ? '我方 · 蓝队' : '对手 · 红队'}</small>${sel(side, names(), i, side === 'a' ? '我方球队' : '对手球队')}<p>${m.styles[t.style]} · 最快 ${top.s} m/s</p></div></div>`;
  }
  function matchup() {
    return `<div class="mdMatch">${pair(settings.a, 'a')}<b>VS</b>${pair(settings.b, 'b')}</div>`;
  }
  function modeTip(game) {
    return realistic(game) && game.mode === 'team'
      ? '你来传球和防守。接球后用方向键或摇杆推进。'
      : modeTips[game.mode];
  }
  function modeRow(team, game) {
    const { mode, lock } = game;
    return `<div class="mdModes">${join(Object.entries(modes), ([id, name]) => btn('mode-' + id, name, mode === id ? 'on' : ''))}</div><p id="md-modeTip" class="mdTip">${modeTip(game)}</p>${mode === 'lock' ? field('锁定球员', sel('lock', mapPlayers(team), lock, '锁定球员')) : ''}`;
  }
  function setup() {
    menu(
      '比赛日',
      matchup() +
        modeRow(teams[settings.a], settings) +
        `<div class="mdGrid mdSettings">
   ${difficultyRow()}${field('每半场', sel('seconds', times, settings.seconds, '每半场'))}${rateField('speed', settings)}
   </div><p id="md-setupTip" aria-live="polite" class="mdTip">${setupTip()}</p><details><summary>开球、加时与规则</summary><div class="mdGrid">${field('先攻', sel('first', ['我方', '对手', '抽签'], settings.first))}${field('平局', sel('ot', ['允许平局', '轮流加时'], +settings.ot))}${field('禁跑区', sel('rules', rules, settings.rules))}</div>
   <p>60 码球场，5 码线起攻。四档过中线，再用四档达阵得 6 分。附加分可选 5 码得 1 分或 10 码得 2 分。每半场各有两次暂停。档间走表在确认下一档时结算。加时从 10 码轮流进攻，最多三轮。</p></details>
   <footer>${btn('season', '四队联赛')}${btn('begin', '进入球场 ›', 'gold')}</footer>`,
    );
  }
  function welcome() {
    if (!current) return setup();
    g = current;
    menu(
      '继续比赛',
      scoreBanner(g) +
        `<p>${half(g.half)} · ${time(g.time)}　${situation(g)}　${modes[g.mode]} · ${level[g.difficulty]}</p><footer>${btn('setup', '另开一场')}${btn('resume', '回到球场 ›', 'gold')}</footer>`,
    );
  }
  function scoreBanner(x) {
    return `<div class="mdMatch mdScore">${join(x.teams, (t, i) => `<div class="mdSide ${i ? 'b' : 'a'}">${crest(x.ids[i])}<div><small>${esc(t.name)}</small><strong>${x.score[i]}</strong></div></div>`)}<b>VS</b></div>`;
  }
  function begin(season = false, confirmed = false) {
    if (current && !confirmed)
      return menu(
        '替换未完比赛？',
        scoreBanner(current) +
          `<p>开新比赛会覆盖这场比赛的进度。已完赛记录将保留。</p><footer>${btn('resume', '继续原比赛')}${btn(season ? 'forceSeason' : 'force', '确认开新比赛', 'gold')}</footer>`,
        season ? seasonPage : setup,
      );
    const ids = season ? league.pairs[league.round][0] : [settings.a, settings.b];
    const opts = season ? league.settings : settings;
    const roster = season ? league.roster : teams;
    const first = opts.first === 2 ? Math.floor(Math.random() * 2) : opts.first;
    g = {
      ...m.fixture({ ...opts, teams: structuredClone(ids.map((i) => roster[i])), first }),
      ids,
      mode: settings.mode,
      lock: settings.lock,
      speed: realistic(opts) ? 1 : settings.speed,
      season: season ? league.key : null,
      stamp: Date.now(),
      off: preferred || 'mesh',
      def: 'cover2',
    };
    if (/^p\d+$/.test(g.off)) g.offPlan = withPlan(g.off);
    preferred = null;
    save('settings', settings);
    current = g;
    advanceToPre();
  }
  function storeGame() {
    current = g;
    save(stateKey, g);
    updateHome();
  }
  function swapTeams(which, v) {
    const other = which === 'a' ? 'b' : 'a';
    if (v === settings[other]) settings[other] = settings[which];
    settings[which] = v;
    save('settings', settings);
  }
  const tuning = {
    s: ['进攻速度 m/s', 4, 10, 0.1],
    ds: ['防守速度 m/s', 4, 10, 0.1],
    burst: ['爆发 %', 65, 135, 1],
    c: ['进攻变向 %', 40, 100, 1],
    dc: ['防守变向 %', 40, 100, 1],
    r: ['接球反应 ms', 80, 500, 5],
    dr: ['防守反应 ms', 80, 500, 5],
    hands: ['接球 %', 20, 100, 1],
    f: ['拔旗 %', 20, 100, 1],
    cm: ['身高 cm', 145, 210, 1],
    jump: ['弹跳 cm', 15, 100, 1],
    power: ['传球速度 m/s', 12, 32, 1],
    acc: ['传球精准 %', 45, 100, 1],
  };
  function club() {
    const t = teams[activeTeam],
      p = t.players[selected];
    menu(
      '我的球队',
      `<div class="mdClub">${crest(activeTeam)}${field('球队', sel('club', names(), activeTeam))}${field('队名', `<input id="md-name" maxlength="10" value="${esc(t.name)}">`)}${field('电脑带队时', sel('style', m.styles, t.style))}</div>
   <div class="mdRoster">${join(t.players, (v, i) => btn('player-' + i, `<small>${m.slots[i]}</small>${esc(v.name)}`, i === selected ? 'on' : ''))}</div>
   <div class="mdGrid">${field(m.roles[selected] + ' · ' + p.num + ' 号', `<input id="md-player" value="${esc(p.name)}" maxlength="8">`)}${field('调换攻防位置', sel('slot', mapPlayers(t), selected))}${field('防守顺序 · 双深区示例', sel('defSlot', ['1 冲传', '2 右边路', '3 左边路', '4 短区', '5 游防', '6 右深区', '7 左深区'], t.defOrder.indexOf(selected)))}</div>
   <div class="mdSliders">${join(
     Object.entries(tuning).filter(([k]) => !selected || !['power', 'acc'].includes(k)),
     ([k, [label, min, max, step]]) =>
       `<label>${label}<b>${p[k]}</b><input type="range" data-stat="${k}" min="${min}" max="${max}" step="${step}" value="${p[k]}"></label>`,
   )}</div>
   <p>本机自动保存。反应时间越短越快。调整将用于新比赛、新联赛和模拟实验室。</p><footer>${btn('resetTeam', '恢复这支队的默认值')}${btn('useTeam', '带队比赛 ›', 'gold')}</footer>`,
    );
  }
  function tactics(off = true, los = 5, mid = false, r = 'yfl') {
    const list = { ...(off ? plays : defs) },
      limited = off && E.isNoRunZone(los, mid, r);
    if (limited) delete list.sweep;
    if (off && r !== 'yfl') delete list.double_qb;
    plans().forEach((p, i) => {
      if (!limited || p.offPlan.type !== 'run') list['p' + i] = '★ ' + p.offPlan.name;
    });
    return list;
  }
  function withPlan(k, off = true) {
    const p = /^p\d+$/.test(k) && plans()[+k.slice(1)];
    return off
      ? p
        ? { play: p.offPlan.play || 'mesh', customOff: p.offPlan }
        : { play: plays[k] ? k : 'mesh' }
      : p
        ? { def: p.defPlan.def || 'user_custom', customDef: p.defPlan }
        : { def: defs[k] ? k : 'cover2' };
  }
  function makeCall(x, automatic = false) {
    const cpu = m.calls(x);
    if (automatic) return cpu;
    if (!x.pos) return { ...cpu, ...(x.offPlan || withPlan(x.off)), ...x.reads };
    return { ...cpu, ...(x.defPlan || withPlan(x.def, false)), watch: x.watch || 'WR2', reason: '' };
  }
  function situation(x) {
    if (x.phase === 'final') return '全场结束';
    if (x.phase === 'half') return '中场休息';
    if (x.phase === 'overtime') return '准备加时';
    if (x.phase === 'choice') return x.pos ? '对手选择附加分' : '我方选择附加分';
    const side = x.pos ? '我方防守' : '我方进攻';
    return (
      side +
      ' · ' +
      (x.xp
        ? '附加 ' + x.xp + ' 分'
        : x.half === 3
          ? '第 ' + (1 + Math.floor(x.tries / 2)) + ' 轮'
          : '第 ' + x.down + ' 档') +
      ' · 距' +
      (x.mid ? '达阵' : '中线') +
      ' ' +
      fmt((x.mid ? 60 : 30) - x.los) +
      ' 码'
    );
  }
  function advanceToPre() {
    if (realistic(g)) g.speed = 1;
    gameSpeed = g.speed;
    nextWatch = 0;
    if (g.phase === 'final') return finish();
    if (g.phase === 'choice' && g.pos === 1) m.conversion(g, m.xpChoice(g));
    if (g.phase !== 'ready') {
      storeGame();
      return post();
    }
    if (!g.pos && g.rules !== 'yfl' && g.off === 'double_qb') {
      g.off = 'mesh';
      g.offPlan = null;
      info = '当前规则不支持双四分卫，已改为交叉跑位。';
    }
    if (
      !g.pos &&
      (g.offPlan?.customOff?.type === 'run' || g.off === 'sweep') &&
      E.isNoRunZone(g.los, g.mid, g.rules)
    ) {
      g.off = 'quick_out_smash';
      g.offPlan = null;
      g.reads = null;
      info = '进入禁跑区，已改为快速传球。';
    }
    storeGame();
    call = makeCall(g, g.mode === 'watch');
    sim = m.prepare(m.config(g, call));
    film = [E.getSnapshot(sim)];
    log = [];
    manual = '';
    reading = false;
    cut = true;
    clock = 0;
    paused = false;
    age = 0;
    resetInput();
    pitch('pre');
    if (g.mode === 'watch') nextWatch = 1.6;
  }

  function header(x, row) {
    const badge = realistic(x) && (screen === 'pre' || screen === 'film') ? '<span class="mdReal">真实</span> · ' : '';
    return `<div class="mdTV"><div class="mdLine"><span>${row.pos === 0 ? '◆ ' : ''}${esc(x.teams[0].name)}</span><b>${(row.score || x.score)[0]}</b><div><small>${half(row.half)}</small><strong id="md-clock">${time(row.time)}</strong></div><b>${(row.score || x.score)[1]}</b><span>${esc(x.teams[1].name)}${row.pos ? ' ◆' : ''}</span></div><div class="mdSituation">${badge}${situation(row)}</div></div>`;
  }
  function control(s = sim) {
    const own = s.ents.filter((e) => e.io === !g.pos);
    if (g.mode === 'lock') return own.find((e) => e.personId === g.lock) || own[0];
    if (!g.pos && !s.intRet) return s.b.st === 0 ? s.ents[s.b.car] : s.ents[s.tgI] || own[0];
    if (s.intRet && g.pos) return s.ents[s.b.car] || own[0];
    if (manual && own.some((e) => e.id === manual)) return own.find((e) => e.id === manual);
    if (movingRole && own.some((e) => e.id === movingRole)) return own.find((e) => e.id === movingRole);
    const air = s.b.st === 1,
      tx = air ? s.b.tx : s.b.x,
      ty = air ? s.b.ty : s.b.y;
    const d = (e) => Math.hypot(tx - e.x, ty - e.y);
    return own.sort((a, b) => d(a) - d(b))[0];
  }
  const interactive = () => ['team', 'lock'].includes(g.mode);
  function onBall() {
    return sim.b.st === 0 && control()?.i === sim.b.car;
  }
  function qbHold() {
    return (
      onBall() &&
      !g.pos &&
      !sim.intRet &&
      !sim.forwardPassUsed &&
      !sim.qbUnlockedRun &&
      (control().id === 'QB' || sim.doubleQbActive)
    );
  }
  function role() {
    if (!interactive()) return 'auto';
    if (qbHold()) return 'qb';
    if (onBall()) return 'run';
    if ((g.pos && !sim.intRet) || (!g.pos && sim.intRet)) return sim.b.st === 1 ? 'pick' : 'def';
    return sim.b.st === 1 ? 'air' : 'route';
  }
  const hints = {
    qb: '点队友号码传球 · Shift 高抛 · F 假传 · H 交递',
    run: '方向键带球 · J 变向 · K 转身',
    def: '方向键追人 · J 拔旗 · Tab 换防',
    pick: '球在空中 · J 抄截 · K 拍球',
    route: '方向键跑位 · J 假动作',
    air: '迎向来球 · J 接球 · K 跳接',
    auto: '电脑执行战术 · 空格暂停',
  };
  function idea() {
    if (!g.pos) return call.customOff ? '自定跑线 · 金色为首选目标' : offIdea[call.play];
    if (call.customDef) return '按战术本的防线站位';
    if (call.def === 'bracket') return '两人包夹 ' + g.teams[1].players[m.slots.indexOf(call.watch)].name;
    return defIdea[call.def];
  }
  function hint() {
    if (info) return info;
    if (g.mode === 'watch') return '即将自动开球，点「切换」接管球队';
    if (g.mode === 'coach') return '电脑执行 · ' + idea();
    if (allowRead()) return '首档会停表读防守 · 点号码传球，或继续跑位';
    if (role() === 'qb' && sim.type === 'run') return '跑卫靠近时按 H 交递，或直接传球';
    if (role() === 'qb' && film[0]?.nr) return '禁跑区 · 必须传球，点队友头顶的号码';
    if (role() === 'def') return (g.mode === 'lock' ? '锁定防守' : '点号码换人') + ' · ' + idea();
    return role() === 'qb' ? idea() + ' · 点号码传球' : hints[role()];
  }
  function pitch(where) {
    screen = where;
    age = 0;
    nextWatch = 0;
    back = () => (where === 'film' ? filmBack() : where === 'live' ? togglePause() : options());
    const replay = where === 'film',
      pre = where === 'pre',
      live = where === 'live',
      x = replay ? filmGame : g,
      row = replay ? filmItem : g;
    root.className = 'mdPitch ' + where;
    const off = !row.pos,
      list = pre ? tactics(off, x.los, x.mid, x.rules) : {};
    let key = off ? x.off : x.def;
    const currentPlan = off ? x.offPlan?.customOff : x.defPlan?.customDef;
    if (pre && currentPlan) {
      key = 'adjusted';
      list.adjusted = '★ ' + currentPlan.name;
    }
    const corner = replay
      ? btn('zoom', zoom ? '全场' : '跟拍', 'mdFloat')
      : pre
        ? btn('controls', modes[g.mode] + ' · 切换', 'mdFloat')
        : realistic(g)
          ? '<span class="mdReal">真实 · 1×</span>'
          : btn('speed', g.speed + '×', 'mdFloat');
    root.innerHTML = `<div class="mdTop">${btn(replay ? 'endFilm' : live ? 'pause' : 'options', replay ? '‹ 返回' : live ? 'Ⅱ 暂停' : '☰ 菜单', 'mdFloat')}${header(x, row)}${corner}</div>
   <svg id="md-routes" aria-hidden="true"></svg><div id="md-pins"></div><div id="mdTag"></div>
   <div id="md-dock">${pre ? `<div class="mdHint" id="md-hint">${esc(hint())}</div><div class="mdBar">${g.mode !== 'watch' ? `<div class="mdPlay"><small>${off ? '进攻战术' : '防守战术'}</small>${sel('play', list, key, '选择战术')}</div>${btn('adjust', off ? '改跑线' : '对位', 'light')}` : ''}${btn('snap', g.mode === 'watch' ? '立即开球' : g.pos ? '开始防守' : '开球 ›', 'gold mdSnap')}</div>` : ''}</div>
   <div id="md-overlay"></div>`;
    if (!root.open) root.showModal();
    if (replay && picking) root.querySelector('[data-do="zoom"]').remove();
    root.querySelector('.mdSnap')?.focus({ preventScroll: true });
    if (pre) info = '';
    if (live) liveUI(true);
  }
  let uiRole = '',
    lastMsg = '',
    flash = '',
    flashT = 0,
    movingRole = '',
    reading = false,
    firstRead = false;
  function allowRead() {
    return (
      !realistic(g) &&
      g.speed === 0.65 &&
      !g.history.some((h) => !h.pos) &&
      !g.pos &&
      interactive() &&
      qbHold() &&
      sim.type !== 'run'
    );
  }
  function readField() {
    if (paused || screen !== 'live' || realistic(g) || role() !== 'qb') return;
    firstRead = false;
    reading = !reading;
    resetInput();
    clock = 0;
    stamp = performance.now();
    liveUI(true);
  }
  function liveUI(force = false) {
    const r = role(),
      me = control(),
      stat = r + me.id + (loft ? 'L' : '') + film.at(-1).nr;
    if (force || uiRole !== stat) {
      uiRole = stat;
      let actions = {
        qb: [
          ['fake', '假传 F'],
          ['loft', loft ? '高抛 ✓' : '高抛'],
          ...(!film.at(-1).nr ? [['give', '交递 H']] : []),
        ],
        run: [
          ['juke', '变向 J'],
          ['spin', '转身 K'],
        ],
        def: [['pull', '拔旗 J']],
        pick: [
          ['pick', '抄截 J'],
          ['swat', '拍球 K'],
        ],
        route: [['jab', '假动作 J']],
        air: [
          ['catch', '接球 J'],
          ['jump', '跳接 K'],
        ],
        auto: [],
      }[r];
      if (g.mode === 'team' && ['def', 'pick'].includes(r)) actions.unshift(['switch', '换人']);
      $('md-dock').innerHTML =
        `<div class="mdHint" id="md-hint"></div>${interactive() ? `<div class="mdStick" aria-label="拖动移动"><b></b><small>移动</small></div><div class="mdSkills">${join(actions, ([k, n], i) => btn(k, n, i === actions.length - 1 ? 'gold' : ''))}</div>` : btn('quick', '模拟至终场', 'mdQuick')}`;
      lastMsg = '';
    }
    const stance = r === 'qb' && realistic(g)
      ? (m.getPressureFactor(sim, me) > 0.25 ? '受压' : Math.hypot(me.vx, me.vy) > 0.85 ? '移动中' : '已站稳') + ' · '
      : '';
    const note = reading
      ? '已停表 · 点号码传球'
      : flashT > sim.t
        ? flash
        : r === 'qb'
          ? stance + '剩 ' + Math.max(0, 7 - sim.t).toFixed(1) + ' 秒 · 点号码传球'
          : r === 'run' && sim.intRet
            ? '抄截成功！向下回攻'
            : hints[r];
    if (note !== lastMsg) {
      const hint = $('md-hint');
      lastMsg = note;
      if (r === 'qb' && !realistic(g)) {
        if (!hint.firstChild)
          hint.innerHTML = '<span></span>' + btn('read', reading ? '继续跑位 ›' : '停表读场 R', 'mdRead');
        hint.firstChild.textContent = note;
      } else hint.textContent = note;
    }
  }
  function snap() {
    if (screen !== 'pre') return;
    resetInput();
    info = '';
    firstRead = allowRead();
    clock = 0;
    flashT = 0;
    stamp = performance.now();
    pitch('live');
    sfx.hike();
  }
  function press(k) {
    if (paused || !interactive()) return;
    if (reading && k && k !== 'loft') {
      const high = loft || keys.has('ShiftLeft') || keys.has('ShiftRight');
      readField();
      loft = high;
    }
    if (k === 'loft') {
      loft = !loft;
      liveUI(true);
      return;
    }
    if (k === 'switch') {
      if (g.mode !== 'team' || !['def', 'pick'].includes(role())) return;
      const own = sim.ents.filter((e) => e.io === !g.pos),
        me = control();
      manual = own[(own.indexOf(me) + 1) % own.length].id;
      return;
    }
    if (k.startsWith('pass-')) {
      if (!qbHold()) return;
      impulse.quickTgt = k.slice(5);
      impulse.quickLoft = loft || keys.has('ShiftLeft') || keys.has('ShiftRight');
      return;
    }
    if (k === 'give') {
      if (film.at(-1).nr || !onBall()) return;
      if (
        !sim.ents.some(
          (p) =>
            p.io &&
            p.id !== 'C' &&
            p.i !== control().i &&
            Math.hypot(p.x - control().x, p.y - control().y) <= 3,
        )
      ) {
        flash = '队友太远，靠近再交递';
        flashT = sim.t + 0.8;
      }
    }
    Object.assign(
      impulse,
      {
        give: { handoffAct: true },
        fake: { fakeAct: true },
        juke: { juke: true },
        spin: { spinAct: true },
        pull: { pullAct: true },
        pick: { intAct: true },
        swat: { swatAct: true },
        catch: { catchAct: true },
        jump: { jumpAct: true, catchAct: true },
        jab: { jabAct: true },
      }[k] || {},
    );
  }
  function inputs() {
    if (!interactive()) return null;
    const me = control(),
      held = (a, b) => +(keys.has(a) || keys.has(b)),
      x = pad[0] + held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA'),
      y = pad[1] + held('ArrowUp', 'KeyW') - held('ArrowDown', 'KeyS');
    const move = Math.hypot(x, y) > 0.09,
      action = Object.keys(impulse).length > 0;
    movingRole = move ? me.id : '';
    if (move || action) firstRead = false;
    if (!move && !action && !(realistic(g) ? onBall() : qbHold())) return null;
    const face = onBall() ? (move ? Math.atan2(-x, y) : 0) : Math.atan2(me.x - sim.b.x, sim.b.y - me.y);
    const input = {
      yaw: face,
      fwd: y * Math.cos(face) - x * Math.sin(face),
      right: x * Math.cos(face) + y * Math.sin(face),
      sprint: true,
      ...impulse,
    };
    impulse = {};
    return [me.id, input];
  }
  function tick(s, input) {
    s.humanSet.clear();
    if (input) s.humanSet.add(input[0]);
    E.stepSim(s, input ? { [input[0]]: input[1] } : {});
  }
  function step() {
    const input = inputs(),
      was = sim.b.st,
      carrier = sim.b.car;
    if ((!log.length && input) || (log.length && JSON.stringify(log.at(-1)[1]) !== JSON.stringify(input)))
      log.push([sim.step, input]);
    tick(sim, input);
    film.push(E.getSnapshot(sim));
    if (firstRead && sim.t >= 0.76 && !sim.done && qbHold()) readField();
    if (was === 0 && sim.b.st === 1) {
      sfx.throw();
      if (g.pos) manual = '';
    }
    if (was === 1 && sim.b.st === 0) {
      sfx.catch();
      manual = '';
    }
    if (carrier !== sim.b.car && was === 0 && sim.b.st === 0) flashT = 0;
    if (sim.done) {
      const item = m.resolve(g, sim);
      item.log = log;
      item.call = call;
      if (item.points.some(Boolean)) sfx.td();
      else if (item.flag != null) sfx.flag();
      else sfx.whistle();
      resetInput();
      storeGame();
      post();
    }
  }
  function post() {
    screen = 'post';
    paused = false;
    clock = 0;
    age = 0;
    const item = g.history.at(-1),
      p = g.phase;
    if (!item) return advanceToPre();
    if (!film.length || sim?.seed !== item.seed || !sim.done) {
      const r = m.replay(g, item);
      sim = r.sim;
      film = r.film;
      cut = true;
    }
    pitch('post');
    const next = {
      half: '下半场',
      choice: g.pos ? '对手附加分' : '选附加分',
      final: '全场战报',
      overtime: '进入加时',
      ready: g.pos ? '下一档防守' : '下一档进攻',
      break: g.runoff >= g.time ? (g.half === 1 ? '结束上半场' : '结束下半场') : '下一档',
    }[p];
    const who = item.points[0] ? '我方' : item.points[1] ? '对手' : '';
    const tip =
      p === 'half'
        ? '中场休息 · 交换先攻'
        : p === 'overtime'
          ? '平分 · 每队从 10 码外各攻一次'
          : p === 'final'
            ? '终场哨响'
            : p === 'choice'
              ? '5 码拿 1 分，10 码拿 2 分'
              : situation(g);
    const change = item.pos !== g.pos && !item.xp && !item.points.some(Boolean);
    const receiver = g.teams[item.pos].players[m.slots.indexOf(item.target)];
    const puller = g.teams[item.flagSide ?? 1 - item.pos].players[item.flag];
    const detail = [
      change && !item.label.includes('交换') ? '换边' : '',
      receiver ? item.throwTime.toFixed(2) + ' 秒传给' + receiver.name : '',
      item.release ? (item.release.fading ? '逆向' : item.release.moving ? '移动' : '站稳') + '出手 · 传距 ' + item.release.yards + ' 码' : '',
      item.pressured ? '受冲传干扰' : '',
      puller ? puller.name + '拔旗' : '',
      item.out === 'PEN_DEF' ? '冲传者未退足 7 码' : '',
      item.out === 'PEN_OFF' ? '进攻违例，罚退并减一档' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const actions =
      p === 'choice' && !g.pos && g.mode !== 'watch'
        ? btn('one', '1 分 · 5 码', 'gold') + btn('two', '2 分 · 10 码', 'gold')
        : btn('next', next + ' ›', 'gold');
    $('md-dock').innerHTML =
      `<div class="mdReport"><small>${esc(detail || (plays[item.play] || '自定进攻') + ' 对 ' + defs[item.def])}</small>
   <h2>${who}${item.label} ${item.yards && !who ? dist(item.yards) : ''}</h2>
   <p>${tip}${g.runoff ? (g.autoTimeout ? ' · 对手叫暂停' : ' · 走表 ' + fmt(Math.min(g.time, g.runoff)) + ' 秒') : ''}</p>
   ${item.call?.reason ? `<small>${esc(item.call.reason)}</small>` : ''}
   <footer>${btn('film', '慢回放')}${g.runoff && !g.autoTimeout && g.timeouts[0] ? btn('timeout', '叫暂停 ×' + g.timeouts[0]) : ''}${actions}</footer></div>`;
    if (g.mode === 'watch') nextWatch = 2.5;
  }
  function next(timeout = false) {
    if (g.phase === 'choice') m.conversion(g, m.xpChoice(g));
    else if (g.phase !== 'ready') m.advance(g, timeout);
    advanceToPre();
  }
  function togglePause() {
    if (screen !== 'live') return;
    paused = !paused;
    resetInput();
    stamp = performance.now();
    $('md-overlay').innerHTML = paused
      ? `<div class="mdPause${realistic(g) ? ' opaque' : ''}"><article><h2>比赛暂停</h2><p>${hints[role()]}</p><p>${realistic(g) ? '真实 · 1× 实时。传球限时 7 秒，站稳再传更准。' + (interactive() ? '接到球后用方向键或摇杆带球。' : '') : '方向键或 WASD 移动。松开方向键可交给电脑跑位。传球限时 7 秒。'}</p><footer>${btn('exit', '保存离场')}${realistic(g) ? '' : btn('speed', '速度 ' + g.speed + '×')}${btn('pause', '继续打 ›', 'gold')}</footer><small>离场后从本档开球前恢复</small></article></div>`
      : '';
  }
  function speed() {
    if (realistic(g)) return;
    const arr = [0.5, 0.65, 1, 2, 4];
    gameSpeed = g.speed = arr[(arr.indexOf(g.speed) + 1) % arr.length];
    if (g.speed !== 0.65) firstRead = false;
    storeGame();
    root.querySelectorAll('[data-do="speed"]').forEach((b) => (b.textContent = g.speed + '×'));
  }
  let returnPitch;
  function options() {
    if (screen === 'pre' || screen === 'post') returnPitch = screen === 'pre' ? advanceToPre : post;
    menu(
      realistic(g) ? '比赛菜单 · 真实' : '比赛菜单',
      scoreBanner(g) +
        modeRow(g.teams[0], g) +
        `<div class="mdGrid">${rateField('matchRate', g)}${btn('stats', '本场数据')}${btn('quick', '模拟至终场')}</div>
   <details><summary>操控与比赛规则</summary><p>蓝队是你，进攻向上，抄截后向下回攻。白线是开球线，金线是本次目标。四档过中线，再获四次达阵机会。每半场可叫两次暂停。最后 30 秒未接住或出界停表。</p><p>WASD 或方向键移动。${realistic(g) ? '站稳再传，接球后自己带球。' : '四分卫按 R 停表读防守，再按 R 继续，或直接点号码传球。'}1–6 传球，Shift 高抛，H 交递，F 假传。跑球 J 变向，K 转身。防守 Tab 换人，J 拔旗或抄截，K 破坏传球。锁定接球手时 J 接球，K 跳接。空格暂停。</p></details>
   <footer>${btn('exit', '保存离场')}${btn('matchBack', '回到球场 ›', 'gold')}</footer>`,
      () => {
        storeGame();
        returnPitch();
      },
    );
  }

  let replayFrames = [],
    sourceFilm,
    picking = false,
    tryHigh = false;
  function replay(x, h, go) {
    filmBack = go;
    filmGame = x;
    filmItem = h;
    sourceFilm = m.replay(x, h);
    zoom = false;
    tryHigh = false;
    showFilm();
  }
  function scrub(max, value = 0) {
    return `<input aria-label="回放进度" id="md-scrub" type="range" value="${value}" min="0" max="${max}">`;
  }
  function showFilm(alt = null) {
    picking = false;
    filmPaused = false;
    filmRate = 0.5;
    filmPos = alt ? Math.max(0, alt.step - 10) : 0;
    cut = true;
    const r = alt || sourceFilm,
      h = filmItem;
    replayFrames = r.film;
    filmSim = r.sim;
    pitch('film');
    const original = h.label + ' ' + dist(h.yards);
    const title = alt ? alt.title : original;
    const detail = alt
      ? '原球　' + original
      : (h.call?.customOff?.name || plays[h.play]) + '　对　' + (h.call?.customDef?.name || defs[h.def]);
    const change = sourceFilm.release >= 0 ? btn('tryPass', alt ? '再试一次' : '换人试传', 'gold') : '';
    $('md-dock').innerHTML =
      `<div class="mdReport"><h3>${esc(title)}</h3><p>${esc(detail)}</p>${scrub(r.film.length - 1, filmPos)}<footer>${btn('filmPause', '暂停')}${btn('filmRate', '0.5×')}${alt ? btn('original', '原球') : ''}${change || btn('endFilm', '返回 ›', 'gold')}</footer></div>`;
  }
  function tryPass() {
    picking = true;
    filmPaused = true;
    zoom = false;
    cut = true;
    replayFrames = sourceFilm.film;
    filmSim = sourceFilm.sim;
    filmPos = sourceFilm.release;
    pitch('film');
    $('md-dock').innerHTML =
      `<div class="mdReport"><h3>点号码试传 · 不改比分</h3><p>拖动可提前出手　<b id="md-moment">${(filmPos * E.DT).toFixed(2)} 秒</b></p>${scrub(filmPos, filmPos)}<footer>${btn('original', '看原球')}${btn('arc', tryHigh ? '高抛 ✓' : '平传 · 切换', 'gold')}</footer></div>`;
  }
  function alternative(target) {
    const branch = { step: Math.floor(filmPos), target, loft: tryHigh };
    const r = m.replay(filmGame, filmItem, branch);
    const playback = {
      ...filmGame,
      ...filmItem,
      phase: 'ready',
      history: [],
      score: [...filmItem.score],
      stats: structuredClone(filmGame.stats),
    };
    const result = m.resolve(playback, r.sim);
    const name = filmGame.teams[filmItem.pos].players[m.slots.indexOf(target)].name;
    showFilm({ ...r, ...branch, title: name + ' · ' + result.label + ' ' + dist(result.yards) });
  }
  function drawings(s, row, show) {
    const svg = $('md-routes');
    if (!svg) return;
    const target = row.mid ? 60 : 30,
      p = view.ground(0, target),
      q = view.ground(30, target);
    let markup = `<path d="M${p.x} ${p.y}L${q.x} ${q.y}" stroke="#ffe870" stroke-width="5"/>`;
    if (show)
      for (const e of s.ents) {
        if (e.io !== !row.pos) continue;
        const mine = e.io ? e.id === s.ents[s.tgI]?.id : e.role === 'blitz';
        const line = e.io
          ? e.rt.map((p) => view.ground(p.x / E.YM, p.y / E.YM))
          : e.role === 'blitz'
            ? [view.points.QB.foot]
            : e.role === 'man' && e.mtI >= 0
              ? [view.points[s.ents[e.mtI].id].foot]
              : e.rt?.length
                ? e.rt.map((p) => view.ground(p.x / E.YM, p.y / E.YM))
                : [view.ground(e.zx / E.YM, e.zy / E.YM)];
        if (!line.length || !Number.isFinite(line[0].x)) continue;
        if (!e.io && !['blitz', 'man', 'custom'].includes(e.role)) {
          const u = e.zx / E.YM,
            v = e.zy / E.YM,
            rx = Math.min((e.zr / E.YM) * 0.49, u, 30 - u),
            ry = Math.min(4, (e.zr / E.YM) * 0.34);
          const path = Array.from({ length: 24 }, (_, i) => {
            const angle = (i * Math.PI) / 12,
              p = view.ground(u + rx * Math.cos(angle), v + ry * Math.sin(angle));
            return (i ? 'L' : 'M') + p.x + ' ' + p.y;
          }).join('');
          markup += `<path fill="#1baeff3d" stroke="#eefffcce" stroke-width="2" stroke-dasharray="6 5" d="${path}Z"/>`;
        }
        const start = view.points[e.id].foot,
          color = mine ? '#ffed58' : '#edfffa';
        const d = 'M' + start.x + ' ' + start.y + join(line, (a) => 'L' + a.x + ' ' + a.y);
        markup += `<path fill="none" stroke="#09594d66" stroke-linejoin="round" d="${d}" stroke-width="6"/><path fill="none" stroke="${color}" stroke-linejoin="round" d="${d}" stroke-width="3.4" ${mine ? '' : 'stroke-dasharray="9 7"'}/><circle cx="${line.at(-1).x}" cy="${line.at(-1).y}" r="4" fill="${color}"/>`;
      }
    if (svg._routes !== markup) {
      svg._routes = markup;
      svg.innerHTML = markup;
    }
  }
  function drawPins(s, frame, me) {
    const panel = $('md-pins'),
      pre = screen === 'pre',
      live = screen === 'live',
      retry = screen === 'film' && picking;
    if (!panel || (!live && !pre && !retry)) return;
    const pass = retry || (interactive() && qbHold()),
      defense = !retry && interactive() && ['def', 'pick'].includes(role()) && g.mode === 'team';
    const targets = pass
      ? s.ents.filter((e) => e.io && e.i !== me.i)
      : defense
        ? s.ents.filter((e) => e.io === !g.pos)
        : [];
    const sig = targets.map((e) => e.id).join('|') + screen;
    if (panel.dataset.key !== sig) {
      panel.dataset.key = sig;
      panel.innerHTML = join(targets, (e) =>
        btn(
          (retry ? 'retry-' : pass ? 'pass-' : 'choose-') + e.id,
          e.person.num,
          'mdPin' + (me === e ? ' on' : ''),
          `aria-label="${pass ? '传给' : '控制'}${esc(e.person.name)} ${e.person.num}号"`,
        ),
      );
    }
    const spots = [],
      w = innerWidth,
      h = innerHeight,
      scoreBottom = root.querySelector('.mdTV').getBoundingClientRect().bottom;
    for (const [i, e] of targets.entries()) {
      const at = view.points[e.id].top,
        b = panel.children[i],
        size = b.offsetWidth || 32;
      const minY = scoreBottom + size * 0.65;
      let x = clamp(at.x, size * 0.6, w - size * 0.6),
        y = clamp(at.y - size * 0.75, minY, h - 40);
      for (let k = 0; k < 7 && spots.some((p) => Math.hypot(p.x - x, p.y - y) < size * 1.05); k++) {
        if (y - size * 1.08 > minY) y -= size * 1.08;
        else x += size * 1.08 * (x < w * 0.5 ? 1 : -1);
      }
      spots.push({ x, y });
      b.style.left = x + 'px';
      b.style.top = y + 'px';
      b.classList.toggle('on', me === e);
    }
    const tag = $('mdTag');
    if (retry || !interactive()) {
      tag.hidden = true;
      return;
    }
    const pt = view.points[me.id].foot;
    tag.textContent = me.person.num + ' ' + me.person.name;
    tag.style.left = clamp(pt.x, 45, w - 45) + 'px';
    tag.style.top = clamp(pt.y + 7, scoreBottom + 4, h - 45) + 'px';
  }
  function draw(now) {
    const dt = Math.min(0.1, Math.max(0, (now - stamp) / 1000));
    stamp = now;
    if (screen === 'menu' || !screen) return;
    age += dt;
    if (nextWatch && age >= nextWatch && !document.hidden) {
      nextWatch = 0;
      if (screen === 'pre') snap();
      else if (screen === 'post') next();
      return;
    }
    if (screen === 'live' && !paused && !reading) {
      clock += dt * gameSpeed;
      while (clock >= E.DT && screen === 'live' && !reading) {
        clock -= E.DT;
        step();
      }
      if (screen === 'live') {
        liveUI();
        $('md-clock').textContent = time(Math.max(0, g.time - (g.xp ? 0 : sim.t)));
      }
    }
    const rep = screen === 'film',
      done = screen === 'post',
      pre = screen === 'pre';
    if (rep) {
      $('md-clock').textContent = time(Math.max(0, filmItem.time - (filmItem.xp ? 0 : filmPos * E.DT)));
    }
    if (rep && !filmPaused) {
      filmPos = Math.min(replayFrames.length - 1, filmPos + (dt * filmRate) / E.DT);
      $('md-scrub').value = Math.floor(filmPos);
      if (filmPos >= replayFrames.length - 1) {
        filmPaused = true;
        root.querySelector('[data-do="filmPause"]').textContent = '重看';
      }
    }
    const s = rep ? filmSim : sim,
      frame = rep ? replayFrames[Math.floor(filmPos)] : film.at(-1),
      row = rep ? filmItem : done ? g.history.at(-1) : g;
    const holder = frame.b[0] === 0 ? s.ents[frame.b[1]] : null;
    const me =
      rep || done || !interactive()
        ? holder || s.ents.find((e) => e.id === frame.tg) || s.ents[s.qbI]
        : control();
    const tag = s.ents.find((e) => e.pullSuccess)?.id,
      win = done && ['TD', 'PICK6'].includes(row.out);
    view = cove.match(now, frame, {
      full: true,
      los: row.los,
      off: s.ents.filter((e) => e.io === !row.pos).map((e) => e.id),
      number: (id) => s.ents.find((e) => e.id === id).person.num,
      self: me.id,
      focus: holder?.id || me.id,
      win,
      scoringRed: !!row.points?.[1],
      grab: done ? tag : null,
      finish: done ? age : 0,
      close: rep ? zoom : done && (win || !!tag),
      cut,
    });
    cut = false;
    drawings(s, row, pre);
    drawPins(s, frame, me);
  }
  function edit() {
    const off = !g.pos;
    if (!off) {
      menu(
        '防守对位',
        `<p>包夹时重点限制哪一位接球手？其他防守体系仍按所选阵型站位。</p>${field('重点盯防', sel('watch', targets(g.teams[1]), g.watch || 'WR2'))}<footer>${btn('bracket', '改用双人包夹', 'gold')}</footer>`,
        advanceToPre,
      );
      return;
    }
    const cfg = m.config(g, call),
      data = E.buildOffLayout(cfg, 30, g.los, 10);
    const pack = (arr) => arr.map((o) => ({ ...o, rt: o.rt.map((v) => [v.x, v.y]) }));
    editor = {
      name: call.customOff?.name || plays[call.play],
      baseW: 30,
      baseLos: g.los,
      play: call.play,
      type: data.type,
      tt: cfg.tt ?? data.tt,
      ap: cfg.ap ?? data.ap,
      tgt: cfg.tgt || data.tgt,
      sec: cfg.sec || '',
      delays: { ...cfg.delays },
      players: pack(data.offs),
    };
    focusRole = Math.max(1, m.slots.indexOf(editor.tgt));
    editView();
  }
  function targets(t) {
    return Object.fromEntries(m.slots.slice(1).map((v, i) => [v, i + 1 + ' 号 · ' + t.players[i + 1].name]));
  }
  function editView() {
    const list = targets(g.teams[0]),
      id = m.slots[focusRole],
      p = editor.players.find((e) => e.id === id);
    menu(
      '现场改跑线',
      `<div class="mdEditor"><svg id="md-drawing" viewBox="0 0 300 390" aria-label="点击球场添加跑线"></svg><div>${field('选球员，在左侧点出路线', sel('runner', list, id))}
   <footer>${btn('undo', '撤回一段')}${btn('clear', '重画跑线')}</footer>
   ${field('延迟起跑（秒）', sel('delay', { 0: '无', 0.2: '0.2', 0.4: '0.4', 0.6: '0.6', 1: '1.0' }, editor.delays[id] || 0))}
   ${editor.type === 'run' ? '<p>跑球战术 · 跑卫与四分卫需要靠近交递。</p>' : field('电脑首选', sel('tgt', list, editor.tgt)) + field('被盯紧时备选', sel('sec', { '': '无', ...list }, editor.sec))}
   ${field('电脑出手时间（秒）', `<input id="md-tt" type="number" min=".3" max="6" step=".05" value="${editor.tt}">`)}
   </div></div><footer>${btn('saveRoute', '保存到战术本')}${btn('applyRoute', '本场使用 ›', 'gold')}</footer><p id="md-saveMsg"></p>`,
      advanceToPre,
    );
    const svg = $('md-drawing');
    const y = (v) => 320 - (v - g.los) * 10;
    function paint() {
      svg.innerHTML =
        `<path d="M0 320H300" stroke="white" stroke-width="2"/><path d="M0 ${y(60)}H300" stroke="gold" stroke-width="4"/>` +
        join(
          editor.players,
          (o) =>
            `<g fill="${o === p ? '#ffe350' : 'white'}"><path d="M${o.x * 10} ${y(o.y)}${join(o.rt, (v) => 'L' + v[0] * 10 + ' ' + y(v[1]))}" fill="none" stroke="${o === p ? '#ffe350' : '#ffffff99'}" stroke-width="${o === p ? 4 : 2}"/><circle cx="${o.x * 10}" cy="${y(o.y)}" r="10"/><text x="${o.x * 10}" y="${y(o.y) + 4}" text-anchor="middle" fill="#124679" font-size="12" font-weight="bold">${m.slots.indexOf(o.id) || 7}</text></g>`,
        );
    }
    paint();
    svg.onclick = (e) => {
      const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      if (p.rt.length < 12)
        p.rt.push([clamp(fmt(v.x / 10), 1, 29), clamp(fmt((320 - v.y) / 10 + g.los), -8, 69)]);
      else $('md-saveMsg').textContent = '每条跑线最多 12 个点，可先撤回一段。';
      paint();
    };
  }
  function applyRoute(persist) {
    if (persist) {
      const off = editor,
        def = g.defPlan?.customDef || {
          baseW: 30,
          baseLos: g.los,
          def: g.def,
          players: E.getDefData(g.def, 30, g.los, 10).map((e) => ({ ...e, rt: [] })),
        };
      const name = editor.name.slice(0, 12) + ' · ' + (plans().length + 1);
      if (savePlan({ offPlan: off, defPlan: def }, name)) {
        editor.name = name;
        $('md-saveMsg').textContent = '已保存「' + name + '」，可在实验室试跑。';
      } else $('md-saveMsg').textContent = '战术没有保存，请检查存储空间。';
      return;
    }
    g.offPlan = { play: editor.play, customOff: structuredClone(editor) };
    g.reads = null;
    info = '已使用自定跑线 · ' + editor.name;
    advanceToPre();
  }

  function records() {
    menu(
      '联赛与战绩',
      `<footer>${btn('season', league ? '查看联赛积分' : '参加四队联赛', 'gold')}${btn('trainingRecords', '训练记录')}</footer>
     <h3>最近完赛</h3>${archive.length ? join(archive, (x, i) => btn('record-' + i, `<span>${esc(x.teams[0].name)}　${x.score.join(' – ')}　${esc(x.teams[1].name)}</span><small>${new Date(x.stamp).toLocaleDateString()} ›</small>`, 'mdRow')) : '<p>打完一场比赛后，可在这里查看统计，回放每一档。</p>'}${btn('setup', '开始比赛 ›')}`,
    );
  }
  let reportGame, reportBack;
  function report(x, go) {
    reportGame = x;
    reportBack = go;
    const st = {
      plays: '进攻档数',
      pass: '传成 / 出手',
      yards: '净推进码数',
      first: '过中线',
      td: '进攻达阵',
      int: '抄截',
      flags: '拔旗',
      sacks: '擒杀',
      penalties: '犯规',
    };
    const label =
      x.phase !== 'final'
        ? '本场数据'
        : x.score[0] === x.score[1]
          ? '平局'
          : x.score[0] > x.score[1]
            ? '我方胜利！'
            : '对手获胜';
    const stat = (k, i) => (k === 'pass' ? x.stats[i].complete + ' / ' + x.stats[i].attempts : x.stats[i][k]);
    const regular = x.history.filter((h) => !h.xp && h.half <= 2 && !h.out.startsWith('PEN_'));
    const contributions = x.teams
      .map(
        (t, i) =>
          `<h3>${esc(t.name)}</h3>${join(t.players, (p, j) => {
            const targets = regular.filter((h) => h.pos === i && h.target === m.slots[j]),
              catches = targets.filter((h) => h.caught === m.slots[j]);
            const pulls = regular.filter((h) => (h.flagSide ?? 1 - h.pos) === i && h.flag === j).length;
            return `<div class="mdCompare"><b>${p.num} ${esc(p.name)}</b><span>${j ? catches.length + ' 接住 / ' + targets.length + ' 目标' : x.stats[i].attempts + ' 次出手'}</span><b>${pulls} 拔旗</b></div>`;
          })}`,
      )
      .join('');
    menu(
      realistic(x) ? label + ' · 真实' : label,
      scoreBanner(x) +
        `<footer>${x.phase === 'final' ? btn('rematch', '再赛一场') + (x.season && x.season === league?.key ? btn('season', '联赛积分', 'gold') : btn('setup', '换队比赛', 'gold')) : btn('back', '继续比赛', 'gold')}</footer>
     ${join(Object.entries(st), ([k, label]) => `<div class="mdCompare"><b>${stat(k, 0)}</b><span>${label}</span><b>${stat(k, 1)}</b></div>`)}
     <details><summary>球员表现</summary><p>技术统计仅含上下半场常规攻防。附加分和加时试攻可在逐档回放中查看。</p>${contributions}</details>
     <h3>逐档回放 · ${x.history.length} 档</h3>${join(x.history, (h, i) => btn('film-' + i, `<span><small>${half(h.half)} ${time(h.time)} · ${h.pos ? '红' : '蓝'}队 ${h.xp ? '附加分' : '第 ' + h.down + ' 档'} · ${esc(h.call?.customOff?.name || plays[h.play])}</small>${esc(h.label)}　${dist(h.yards)}</span>▷`, 'mdRow'))}`,
      go,
    );
  }
  function finish() {
    g.phase = 'final';
    if (!archive.some((x) => x.stamp === g.stamp)) {
      archive.unshift(g);
      archive.length = Math.min(8, archive.length);
      while (!save('records', archive) && archive.length > 1) archive.pop();
      if (g.season && league?.key === g.season && league.round < 3) {
        const pairs = league.pairs[league.round];
        const other = m.autoplay(
          m.fixture({ ...league.settings, teams: pairs[1].map((i) => league.roster[i]) }),
        );
        league.results.push([g.score, other.score]);
        league.round++;
        save('league', league);
      }
    }
    current = null;
    save(stateKey, null);
    updateHome();
    report(g, exit);
  }
  function newSeason() {
    const order = [settings.a, ...[0, 1, 2, 3].filter((i) => i !== settings.a)];
    const pairs = [1, 2, 3].map((i) => [[order[0], order[i]], order.filter((_, n) => n !== 0 && n !== i)]);
    league = {
      key: Date.now(),
      roster: structuredClone(teams),
      pairs,
      round: 0,
      results: [],
      settings: { ...settings, first: 0 },
    };
    save('league', league);
    seasonPage();
  }
  function seasonPage(choose = false) {
    if (!league || choose)
      return menu(
        '四队联赛',
        `<p>每队交手一次，三场决定排名。胜 3 分，平 1 分，同分看净胜分。参赛时锁定阵容和难度。</p><div class="mdGrid mdSettings">${difficultyRow()}${field('带队', sel('leagueTeam', names(), settings.a))}${field('每半场', sel('seconds', times, settings.seconds))}</div><p id="md-leagueTip" class="mdTip" ${realistic(settings) ? '' : 'hidden'}>${realTip}</p><footer>${btn('newSeason', '生成赛程 ›', 'gold')}</footer>`,
        records,
      );
    const l = league,
      n = l.roster.map((t) => t.name),
      board = n.map((name, i) => ({ name, i, points: 0, net: 0 }));
    l.results.forEach((round, j) =>
      round.forEach((scores, k) =>
        l.pairs[j][k].forEach((t, i) => {
          const diff = scores[i] - scores[1 - i];
          board[t].net += diff;
          board[t].points += diff > 0 ? 3 : diff ? 0 : 1;
        }),
      ),
    );
    board.sort((a, b) => b.points - a.points || b.net - a.net);
    menu(
      l.round === 3 ? '联赛完赛' : '四队联赛',
      `<p>${level[l.settings.difficulty]} · 每半场 ${times[l.settings.seconds]} · 已赛 ${l.round}/3 轮</p>${join(board, (row, i) => `<div class="mdCompare"><b>${i + 1}　${esc(row.name)}</b><span>净胜 ${row.net}</span><b>${row.points} 分</b></div>`)}
   <h3>赛程</h3>${join(l.pairs, (round, j) => join(round, ([a, b], k) => `<div class="mdCompare"><span>${esc(n[a])}</span><b>${l.results[j]?.[k].join(' – ') || '第 ' + (j + 1) + ' 轮'}</b><span>${esc(n[b])}</span></div>`))}
   <footer>${l.round < 3 ? (current?.season === l.key ? btn('resume', '继续联赛 ›', 'gold') : btn('round', '出战第 ' + (l.round + 1) + ' 轮 ›', 'gold')) : btn('configureSeason', '再来一个赛季', 'gold')}</footer>`,
      records,
    );
  }
  let preferred = null,
    trial = { playA: 'mesh', playB: 'verts', defense: 'cover2', line: 5, count: 100, seed: 7241 },
    results;
  function laboratory() {
    const list = tactics(true, trial.line, trial.line >= 30, settings.rules);
    if (!list[trial.playA]) trial.playA = 'mesh';
    if (!list[trial.playB]) trial.playB = 'verts';
    menu(
      '模拟实验室',
      matchup() +
        `<div class="mdGrid">${field('方案 A', sel('playA', list, trial.playA))}${field('方案 B', sel('playB', list, trial.playB))}${field('对阵防守', sel('defense', tactics(false), trial.defense))}${field('开球线', sel('line', { 5: '本方 5 码', 18: '本方 18 码', 30: '中线', 45: '距达阵 15 码', 55: '距达阵 5 码' }, trial.line))}
   ${field('每组次数', sel('count', { 30: '30 档', 100: '100 档', 500: '500 档', 1000: '1000 档' }, trial.count))}
   ${field('随机种子', `<input type="number" id="md-seed" min="1" max="2147483645" value="${trial.seed}">`)}</div>
   ${difficultyRow()}
   <p>两套进攻使用同一批随机种子、相同球员和防线，电脑出手。也可以让两队按临场策略打 10 场，每半场 ${times[settings.seconds]}。</p>
   <footer>${btn('advanced', '高级分析 ↗')}${btn('series', '模拟 10 场')}${btn('batch', '对比战术 ›', 'gold')}</footer><div id="md-result"></div>`,
    );
  }
  function runWorker(params, show, done) {
    stopWorker();
    worker = new Worker('./js/scan-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.error) {
        stopWorker();
        show.textContent = '模拟失败 · ' + data.error;
        return;
      }
      if (data.result) {
        stopWorker();
        done(data.result);
        return;
      }
      show.innerHTML = `<p>正在模拟　${data.done} / ${data.total}</p><progress value="${data.done}" max="${data.total}"></progress>${btn('cancel', '取消')}`;
    };
    worker.onerror = () => {
      stopWorker();
      show.textContent = '模拟中断，请重新尝试。';
    };
    worker.postMessage({ kind: 'fixture', params });
  }
  function batch(series) {
    const show = $('md-result'),
      ids = [settings.a, settings.b];
    show.innerHTML = '正在准备模拟…';
    show.scrollIntoView({ block: 'nearest' });
    const opts = { ...settings, first: 0, teams: ids.map((i) => teams[i]) };
    const calls = [trial.playA, trial.playB].map((k) => ({
      ...withPlan(k),
      ...withPlan(trial.defense, false),
    }));
    runWorker({ series, opts, calls, ...trial }, show, (r) => {
      if (series) {
        const w = r.filter((x) => x[0] > x[1]).length,
          d = r.filter((x) => x[0] === x[1]).length;
        show.innerHTML = `<h3>10 场 · 我方 ${w} 胜 ${d} 平 ${10 - w - d} 负</h3><p>${join(r, (s) => s.join('–') + '　')}</p>`;
      } else {
        const rows = {
          avg: '平均推进（码）',
          sd: '标准差（码）',
          td: '达阵率',
          comp: '传成率',
          pick: '被抄截率',
          goal: trial.line < 30 ? '过中线或达阵' : '达阵率',
          lost: '负推进率',
        };
        if (trial.line >= 30) delete rows.goal;
        show.innerHTML = `<h3>同场对比 · 每组 ${trial.count} 档</h3><div class="mdCompare"><b>方案 A</b><small>种子 ${trial.seed}</small><b>方案 B</b></div>${join(Object.entries(rows), ([k, n]) => `<div class="mdCompare"><b>${r[0][k]}</b><span>${n}</span><b>${r[1][k]}</b></div>`)}<footer>${btn('useA', '用 A 比赛')}${btn('useB', '用 B 比赛')}</footer>`;
      }
      show.scrollIntoView({ block: 'nearest' });
    });
  }
  let beforeFast;
  function quick() {
    beforeFast =
      screen === 'live'
        ? () => {
            pitch('live');
            clock = 0;
            paused = false;
            stamp = performance.now();
          }
        : options;
    menu(
      '模拟至终场',
      `<p>电脑将接管双方并打完剩余比赛。已有的比分和回放会保留。正在进行的这一档将从开球前交给电脑。</p><footer>${btn('back', '回到比赛')}${btn('simulate', '确认模拟', 'gold')}</footer><div id="md-result"></div>`,
      beforeFast,
    );
  }
  function simulate() {
    const show = $('md-result');
    show.textContent = '正在比赛…';
    runWorker({ game: g }, show, (result) => {
      g = result;
      finish();
    });
  }

  const resume = () => {
    g = current;
    film = [];
    advanceToPre();
  };
  const acts = {
    tryPass,
    original: () => showFilm(),
    arc: () => {
      tryHigh = !tryHigh;
      root.querySelector('[data-do="arc"]').textContent = tryHigh ? '高抛 ✓' : '平传 · 切换';
    },
    read: readField,
    back: () => back?.(),
    exit,
    setup,
    resume,
    begin: () => begin(),
    force: () => begin(false, true),
    snap,
    pause: togglePause,
    speed,
    options,
    controls: options,
    matchBack: () => {
      storeGame();
      returnPitch();
    },
    stats: () => report(g, options),
    next: () => next(),
    timeout: () => next(true),
    one: () => {
      m.conversion(g, 1);
      advanceToPre();
    },
    two: () => {
      m.conversion(g, 2);
      advanceToPre();
    },
    film: () => replay(g, g.history.at(-1), post),
    endFilm: () => filmBack(),
    zoom: () => {
      zoom = !zoom;
      root.querySelector('[data-do="zoom"]').textContent = zoom ? '全场' : '跟拍';
    },
    filmPause: () => {
      if (picking) return;
      if (filmPos >= replayFrames.length - 1) filmPos = 0;
      filmPaused = !filmPaused;
      root.querySelector('[data-do="filmPause"]').textContent = filmPaused ? '继续' : '暂停';
    },
    filmRate: () => {
      filmRate = filmRate === 0.5 ? 1 : filmRate === 1 ? 0.25 : 0.5;
      root.querySelector('[data-do="filmRate"]').textContent = filmRate + '×';
    },
    adjust: edit,
    bracket: () => {
      g.def = 'bracket';
      g.defPlan = null;
      advanceToPre();
    },
    undo: () => {
      editor.players.find((o) => o.id === m.slots[focusRole]).rt.pop();
      editView();
    },
    clear: () => {
      editor.players.find((o) => o.id === m.slots[focusRole]).rt = [];
      editView();
    },
    saveRoute: () => applyRoute(true),
    applyRoute: () => applyRoute(false),
    resetTeam: () =>
      menu(
        '恢复默认阵容？',
        `<p>将还原这支球队的球员和属性。</p><footer>${btn('back', '取消')}${btn('restore', '恢复默认')}</footer>`,
        club,
      ),
    restore: () => {
      teams[activeTeam] = m.squads()[activeTeam];
      save('squads', teams);
      club();
    },
    useTeam: () => {
      swapTeams('a', activeTeam);
      setup();
    },
    rematch: () => {
      const x = reportGame;
      Object.assign(settings, {
        a: x.ids[0],
        b: x.ids[1],
        seconds: x.seconds,
        rules: x.rules,
        ot: x.ot,
        first: x.first,
        difficulty: x.difficulty,
        mode: x.mode,
        lock: x.lock,
        speed: realistic(x) ? settings.speed : x.speed,
      });
      begin();
    },
    season: seasonPage,
    configureSeason: () => seasonPage(true),
    newSeason,
    round: () => begin(true),
    forceSeason: () => begin(true, true),
    quick,
    simulate,
    batch: () => batch(false),
    series: () => batch(true),
    cancel: () => {
      stopWorker();
      $('md-result').textContent = '已取消';
    },
    useA: () => {
      preferred = trial.playA;
      settings.first = 0;
      setup();
    },
    useB: () => {
      preferred = trial.playB;
      settings.first = 0;
      setup();
    },
    advanced: () => document.querySelector('#coachModes a').click(),
    trainingRecords: () => {
      exit();
      $('openHistory').click();
    },
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const k = b.dataset.do,
      [prefix, n] = k.split('-');
    if (acts[k]) return acts[k]();
    if (prefix === 'difficulty') return setDifficulty(n);
    if (prefix === 'mode') {
      if ($('md-matchRate')) {
        g.mode = n;
        storeGame();
        options();
      } else {
        settings.mode = n;
        setup();
      }
      return;
    }
    if (prefix === 'player') {
      selected = +n;
      return club();
    }
    if (prefix === 'record') return report(archive[+n], records);
    if (prefix === 'film')
      return replay(reportGame, reportGame.history[+n], () => report(reportGame, reportBack));
    if (prefix === 'retry' && picking) return alternative(n);
    if (prefix === 'choose') {
      manual = n;
      return;
    }
    if (screen === 'pre' && prefix === 'pass') {
      info = '先开球，再点 ' + sim.ents.find((o) => o.id === n).person.num + ' 号传球';
      $('md-hint').textContent = info;
      return;
    }
    if (screen === 'live' && e.detail === 0) press(k);
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.stat) {
      el.previousElementSibling.textContent = el.value;
      teams[activeTeam].players[selected][el.dataset.stat] = +el.value;
      save('squads', teams);
    }
    if (el.id === 'md-scrub') {
      filmPos = +el.value;
      filmPaused = true;
      if (picking) {
        $('md-moment').textContent = (filmPos * E.DT).toFixed(2) + ' 秒';
        return;
      }
      root.querySelector('[data-do="filmPause"]').textContent = '继续';
      cut = true;
    }
  });
  root.addEventListener('change', (e) => {
    const k = e.target.id.slice(3),
      v = e.target.value,
      i = +v,
      t = teams[activeTeam];
    if (k === 'a' || k === 'b') {
      swapTeams(k, i);
      return $('md-playA') ? laboratory() : setup();
    }
    if (k === 'matchRate') {
      if (realistic(g)) return;
      gameSpeed = g.speed = i;
      storeGame();
      return;
    }
    if (k === 'lock' && $('md-matchRate')) {
      g.lock = i;
      storeGame();
      return;
    }
    if (k in settings) {
      if (k === 'speed' && realistic(settings)) return;
      settings[k] = k === 'rules' ? v : k === 'ot' ? !!i : i;
      save('settings', settings);
      if ($('md-setupTip')) $('md-setupTip').textContent = setupTip();
      return;
    }
    if (k === 'leagueTeam') {
      swapTeams('a', i);
      return;
    }
    if (k === 'play') {
      if (v === 'adjusted') return;
      const off = !g.pos;
      g[off ? 'off' : 'def'] = v;
      g[off ? 'offPlan' : 'defPlan'] = /^p\d+$/.test(v) ? withPlan(v, off) : null;
      return advanceToPre();
    }
    if (k === 'club') {
      activeTeam = i;
      selected = 0;
      return club();
    }
    if (['player', 'name', 'slot', 'defSlot', 'style'].includes(k)) {
      if (k === 'player') t.players[selected].name = v.trim() || t.players[selected].name;
      if (k === 'name') t.name = v.trim() || t.name;
      if (k === 'style') t.style = v;
      if (k === 'slot') {
        const a = t.players;
        [a[i], a[selected]] = [a[selected], a[i]];
        a.forEach((p, j) => (p.num = j || 7));
        selected = i;
      }
      if (k === 'defSlot') {
        const a = t.defOrder,
          j = a.indexOf(selected);
        [a[i], a[j]] = [a[j], a[i]];
      }
      save('squads', teams);
      if (k !== 'name' && k !== 'player') club();
      else {
        root.querySelector('[data-do="player-' + selected + '"]').lastChild.textContent =
          t.players[selected].name;
        $('md-club').selectedOptions[0].textContent = t.name;
      }
      return;
    }
    if (k === 'watch') {
      g.watch = v;
      return;
    }
    if (k === 'runner') {
      focusRole = m.slots.indexOf(v);
      return editView();
    }
    if (k === 'delay') {
      editor.delays[m.slots[focusRole]] = i;
      return;
    }
    if (k === 'tgt' || k === 'sec') {
      editor[k] = v;
      return;
    }
    if (k === 'tt') {
      editor.tt = clamp(i, 0.3, 6);
      return;
    }
    if (k in trial) {
      trial[k] = ['count', 'line', 'seed'].includes(k) ? clamp(Math.floor(i), 1, 2147483645) : v;
      stopWorker();
      $('md-result').innerHTML = '';
      if (k === 'line') laboratory();
      if (k === 'seed') e.target.value = trial.seed;
    }
  });
  let stickPointer = -1;
  function pointer(e) {
    const box = root.querySelector('.mdStick')?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left - box.width * 0.5) / box.width) * 2,
      y = ((box.top + box.height * 0.5 - e.clientY) / box.height) * 2;
    const f = Math.max(1, Math.hypot(x, y));
    pad = [x / f, y / f];
    root.querySelector('.mdStick b').style.transform = `translate(${pad[0] * 55}%,${-pad[1] * 55}%)`;
  }
  root.addEventListener('pointerdown', (e) => {
    if (screen !== 'live' || paused) return;
    const action = e.target.closest('[data-do]')?.dataset.do;
    if (e.target.closest('.mdStick')) {
      stickPointer = e.pointerId;
      root.setPointerCapture(e.pointerId);
      pointer(e);
      return;
    }
    if (action?.startsWith('choose-')) {
      manual = action.slice(7);
      return;
    }
    if (action && (e.target.closest('.mdSkills') || action.startsWith('pass-'))) press(action);
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointer) pointer(e);
  });
  root.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === stickPointer) {
      stickPointer = -1;
      pad = [0, 0];
      const b = root.querySelector('.mdStick b');
      if (b) b.style.transform = '';
    }
  });
  root.addEventListener('cancel', (e) => {
    e.preventDefault();
    back?.();
  });
  addEventListener(
    'keydown',
    (e) => {
      if (!root.open || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('select,input:not(#md-scrub)'))
        return;
      const k = e.code;
      if (k === 'Space' && ['pre', 'live', 'film'].includes(screen) && !e.repeat) {
        e.preventDefault();
        if (screen === 'pre') snap();
        else if (screen === 'live') togglePause();
        else acts.filmPause();
        return;
      }
      if (screen === 'film' && picking && /^Digit[1-6]$/.test(k) && !e.repeat) {
        e.preventDefault();
        alternative(m.slots[+k.at(-1)]);
        return;
      }
      if (screen !== 'live' || paused || k === 'Escape') return;
      if (k === 'KeyR' && !e.repeat) {
        e.preventDefault();
        readField();
        return;
      }
      if (/^(Key|Digit|Arrow|Shift|Tab|Space)/.test(k)) {
        e.preventDefault();
        keys.add(k);
      }
      if (e.repeat) return;
      if (/^Digit[1-6]$/.test(k)) press('pass-' + m.slots[+k.at(-1)]);
      const j = { qb: 'fake', run: 'juke', def: 'pull', pick: 'pick', route: 'jab', air: 'catch' },
        second = { run: 'spin', pick: 'swat', air: 'jump' };
      press({ KeyJ: j[role()], KeyK: second[role()], KeyF: 'fake', KeyH: 'give', Tab: 'switch' }[k] || '');
    },
    true,
  );
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => {
    if (screen === 'live' && !paused) togglePause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'live' && !paused) togglePause();
  });
  home.onclick = welcome;
  $('dayTeam').onclick = () => {
    activeTeam = settings.a;
    club();
  };
  $('dayRecord').onclick = records;
  $('dayLab').onclick = laboratory;
  $('dayFriends').onclick = () => $('invite').click();
  updateHome();
  return {
    draw,
    get active() {
      return root.open;
    },
  };
}
