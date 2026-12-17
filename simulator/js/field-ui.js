import { FilmCanvas } from './huddle2d.js';

const $ = (id) => document.getElementById(id);
// The real-time HUD preference must never disable coaching or a saved replay.
export function soloPractice(state, slot) {
  return (
    state?.mode === 'drill' &&
    state.drill === 'scrimmage' &&
    state.clientCount === 1 &&
    slot !== 'SPEC' &&
    !state.pendingXP
  );
}

const icons = {
  shirt: 'M3 4l5-2q4 6 8 0l5 2 2 5-4 2-1-2v13H6V9l-1 2-4-2zM10 10h4l-2 7',
  settings:
    'M21 8l-3 1-2-2 1-3-4-2-2 3-3 1-3-1-2 4 2 2v3l-2 2 3 4 3-1 2 1 1 2 5-1v-3l2-2 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  volume: 'M3 9h4l6-5v16l-6-5H3ZM16 8q4 4 0 8m3-11q6 7 0 14',
  book: 'M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1ZM12 5v16',
  menu: 'M3 5h18M3 12h18M3 19h18',
  home: 'M2 11 12 3l10 8m-17-2v12h5v-7h4v7h5V9',
  left: 'M15 5 8 12l7 7',
  right: 'M9 5l7 7-7 7',
  modes: 'M3 4h7v7H3zM14 14h7v7h-7zM3 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M17.5 3 22 7.5 17.5 12 13 7.5z',
  plan: 'M3 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0m6 0h6a3 3 0 0 0 3-3V4m-4 4 4-4 4 4M4 4l5 5M9 4 4 9',
  cup: 'M6 3h12v5c0 9-12 9-12 0zM6 5H2q0 7 6 7m10-7h4q0 7-6 7m-4 3v6m-5 0h10',
  shield: 'M12 2 3 6q0 12 9 16 9-4 9-16Z M8 12l3 3 5-6',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  history: 'M3 11A9 9 0 1 1 5 18m-3-13v6h6m4-4v6l3 2',
  chart: 'M4 20v-6m8 6V4m8 16V9',

  back: 'M20 12H4m7 7-7-7 7-7',
  external: 'M6 18 19 5M7 5h12v12',
  users: 'M2 21v-3c0-6 14-6 14 0v3M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M16 3a4 4 0 0 1 0 8m2 3q4 1 4 5v2',
  help: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M9 9c0-5 8-4 6 0-1 2-3 1.8-3 4m0 4v.1',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  target: 'M21 12a9 9 0 1 1-9-9m4 9a4 4 0 1 1-4-4m0 4 9-9m-5 5V4l3-3v4h4l-3 3z',
  play: 'M6 4v16l14-8z',
  eye: 'M2 12Q12-4 22 12 12 28 2 12zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  pin: 'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  pointer: 'M4 3l6 17 3-7 7-3zM14 14l6 6',
  route: 'M3 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18h9a3 3 0 1 0 0-6H8a3 3 0 0 1 0-6h12m-3-3 3 3-3 3',
  board: 'M2 4h20v16H2zM12 4v16M2 9h4v6H2m20 0h-4V9h4M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
};
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="' +
    (el.dataset.icon === 'play' ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
    icons[el.dataset.icon] +
    '"/></svg>';
});
export const quickKeys = ['WR1', 'WR2', 'WR3', 'WR4', 'RB', 'C'];
const short = (text) => text?.replace(/^[^\p{L}\p{N}]+/u, '') || '';
const titles = {
  QB: '四分卫',
  RB: '跑卫',
  C: '中锋',
  WR: '外接手',
  RUSH: '冲传手',
  RSH: '冲传手',
  CON: '边路防守',
  LB: '线卫',
  CB: '角卫',
  FS: '游卫',
  SS: '强卫',
  ROB: '扫荡卫',
  NB: '镍卫',
  BRK: '包夹卫',
  SPEC: '教练',
};
export const position = (id) => titles[id.replace(/\d/g, '')] || '球员';
const colors = ['#4e9cff', '#ff686e', '#ffdc40'];
const coarse = matchMedia('(pointer: coarse)');
const plansKey = 'yfl_plans';
const element = (tag, text, cls) => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
export const escapeText = (value) =>
  element('div', String(value)).innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const modeName = (st) =>
  st.mode === 'match'
    ? '连续攻防'
    : st.drill === 'scrimmage'
      ? '自由演练'
      : short(globalThis.FlagEngine.DRILL_MODES[st.drill]?.label);
function fillOptions(select, data) {
  select.replaceChildren(...Object.entries(data).map(([k, v]) => new Option(short(v), k)));
}
export function initFieldUI({ sandbox, config, claim, save, refresh, sendPlan, warn, enter, sound, changeRoom }) {
  const E = globalThis.FlagEngine;
  fillOptions($('attack'), E.PLAY_NAMES);
  fillOptions($('cover'), { ...E.DEF_NAMES, user_custom: '三游弋防线' });
  let state,
    me,
    showPaths = true,
    pins = [],
    lastView = '';
  const opening = $('joinOverlay');
  const modeButtons = Array.from(document.querySelectorAll('[data-game]'));
  const primary = () => (sandbox ? $('btnQuickPlay3D') : $('dayStart'));
  const onPitch = () => opening.classList.contains('picking');
  const moveFocus = (elements, offset) => {
    const visible = elements.filter((el) => !el.disabled && !el.hidden);
    if (!visible.length) return;
    const current = visible.indexOf(document.activeElement);
    visible[current < 0 ? 0 : (current + offset + visible.length) % visible.length].focus({
      preventScroll: true,
    });
  };
  function setPicking(on) {
    lastView = '';
    opening.classList.toggle('picking', on);
    if (!on) primary().focus({ preventScroll: true });
    else {
      document.querySelector('.roleInfo').open = false;
      $('confirmRole').focus({ preventScroll: true });
    }
  }
  const games = $('games');
  const pages = [$('allModes'), $('drillModes'), $('coachModes')];
  let shelf = 0;
  function showShelf(i) {
    const from = shelf;
    shelf = i;
    pages.forEach((page, index) => (page.hidden = i !== index));
    $('gamesTitle').textContent = ['想怎么玩？', '专项挑战', '教练室'][i];
    $('learnAgain').hidden = i !== 0;
    $('shelfBack').hidden = i === 0;
    const resets = i === 1 && state?.mode === 'match';
    $('modeNotice').hidden = !resets;
    if (resets) $('modeNotice').textContent = '开始专项挑战会结束本房间的比赛并清空比分。';
    if (!games.open) games.showModal();
    const restore = !i && from && $(from === 1 ? 'drillShelf' : 'coachShelf');
    (restore || pages[i].querySelector('button:enabled,a'))?.focus({ preventScroll: true });
  }
  $('pickMode').onclick = () => {
    shelf = 0;
    showShelf(0);
  };
  $('drillShelf').onclick = () => showShelf(1);
  $('coachShelf').onclick = () => showShelf(2);
  $('shelfBack').onclick = () => showShelf(0);
  games.oncancel = (event) => {
    if (!shelf) return;
    event.preventDefault();
    showShelf(0);
  };
  $('menuKey').onclick = () => $('gameMenu').showModal();
  $('roleGoals').onclick = (e) => {
    const button = e.target.closest('button');
    if (button?.dataset.player && !button.disabled) claim(button.dataset.player);
  };
  $('leaveLineup').onclick = () => {
    clearRequest();
    setPicking(false);
    showShelf(0);
  };
  document.addEventListener('keydown', (e) => {
    if (!opening.classList.contains('show') || e.metaKey || e.altKey || e.ctrlKey || e.defaultPrevented) return;
    if (document.querySelector('dialog[open]:not(#games)')) return;
    if (onPitch()) {
      if (e.target.matches('select,input')) return;
      if (e.code.startsWith('Arrow')) {
        const choices = pins.filter((p) => !p.btn.disabled);
        const at = choices.findIndex((p) => p.p.id === me);
        const direction = ['ArrowRight', 'ArrowDown'].includes(e.code) ? 1 : -1;
        const next = choices[(at + direction + choices.length) % choices.length];
        if (next) claim(next.p.id);
        e.preventDefault();
      }
      if (e.code === 'Escape') {
        $('leaveLineup').click();
        e.preventDefault();
      }
      return;
    }
    const axis = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (!axis) return;
    e.preventDefault();
    if (!games.open) {
      if (document.activeElement === document.body) primary().focus({ preventScroll: true });
      return moveFocus([...$('clubhouse').querySelectorAll('button')], axis);
    }
    const columns = getComputedStyle(pages[shelf]).gridTemplateColumns.split(' ').length;
    const items = [...pages[shelf].children, $('learnAgain')];
    moveFocus(items, axis * (['ArrowUp', 'ArrowDown'].includes(e.code) ? columns : 1));
  });
  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('#clubhouse button,#games button,#confirmRole,#leaveLineup');
      if (!btn || btn.disabled || btn.id === 'titleSound') return;
      sound(620, 0.11, 'sine', 0.045);
      if (btn.parentElement === $('opening') || btn.dataset.game) setTimeout(() => sound(920, 0.14, 'sine', 0.04), 65);
    },
    true,
  );

  // Slot changes and drill changes are acknowledged independently by the room.
  // Only leave the menu after both have arrived, even over a slow connection.
  let request = null,
    requestTimer;
  function clearRequest() {
    clearTimeout(requestTimer);
    request = null;
  }
  function modeError(message) {
    clearRequest();
    if (!games.open) return warn(message);
    $('modeNotice').hidden = false;
    $('modeNotice').textContent = message;
  }
  function joinWhenReady() {
    if (!request || state.phase === 'LIVE' || state.pendingXP) return;
    if (me !== request.slot && !request.configSent) return;
    if (request.config) {
      const changes = request.config;
      request.config = null;
      request.configSent = true;
      config(changes);
      return;
    }
    if (state.drill !== request.drill || state.mode !== request.mode) return;
    if (request.configSent && me === 'SPEC' && request.slot !== 'SPEC') {
      return modeError('这套阵型没有你的位置，请重新选位');
    }
    const pick = request.pick;
    clearRequest();
    games.close();
    if (pick) return setPicking(true);
    setPicking(false);
    enter();
  }
  function chooseMode(key) {
    if (!state || request || state.phase === 'LIVE' || state.pendingXP) return;
    $('modeNotice').hidden = true;
    const free = (id) => !state.occupants[id] || id === me;
    let slot = me;
    if (['qb_read', 'look_off'].includes(key)) {
      if (!free('QB')) return modeError('四分卫已经有人，试试跑线接球吧');
      slot = 'QB';
    } else if (key === 'wr_academy' && !quickKeys.includes(me)) {
      slot = quickKeys.find(free);
      if (!slot) return modeError('接球位置已经满了');
    } else if (key === 'def_pursuit' && !state.slots.def.includes(me)) {
      slot = state.slots.def.find(free);
      if (!slot) return modeError('防守位置已经满了');
    } else if (key === 'watch') slot = 'SPEC';
    else if (me === 'SPEC') slot = [...state.slots.off, ...state.slots.def].find(free) || me;
    // Opening the lineup during a match must not reset the shared score.
    const picking = key === 'scrimmage';
    const changes =
      key === 'watch' || (picking && state.mode === 'match')
        ? { drill: state.drill, mode: state.mode }
        : {
            drill: ['match', 'practice'].includes(key) ? 'scrimmage' : key,
            mode: key === 'match' ? 'match' : 'drill',
          };
    if (!['scrimmage', 'practice', 'match', 'def_pursuit', 'watch'].includes(key) && state.offLayout.type === 'run')
      changes.play = 'y_cross';
    const update = state.mode !== changes.mode || state.drill !== changes.drill || changes.play;
    request = { slot, ...changes, pick: picking, config: update ? changes : null };
    requestTimer = setTimeout(() => modeError('还没收到球场回应，请再试一次'), 6000);
    if (me !== slot) claim(slot);
    else joinWhenReady();
  }
  games.addEventListener('close', () => {
    if (!games.open && !onPitch()) clearRequest();
  });
  modeButtons.forEach((button) => (button.onclick = () => chooseMode(button.dataset.game)));
  $('watchPlay').onclick = () => chooseMode('watch');
  $('leaveMatch').onclick = () => chooseMode('practice');
  $('confirmRole').onclick = () => {
    if (state.phase === 'LIVE' || request) return;
    setPicking(false);
    enter();
  };
  for (const [id, key] of [
    ['level', 'rosterPreset'],
    ['speed', 'speed'],
    ['attack', 'play'],
    ['cover', 'def'],
  ]) {
    $(id).onchange = (e) => config({ [key]: key === 'speed' ? Number(e.target.value) : e.target.value });
  }
  $('assist').onclick = (e) => {
    if (e.target.dataset.level) config({ assistTier: +e.target.dataset.level });
  };
  $('toggleRoutes').onclick = () => {
    showPaths = !showPaths;
    $('toggleRoutes').setAttribute('aria-pressed', String(showPaths));
    $('routes').style.display = showPaths ? '' : 'none';
  };
  $('helpBtn').onclick = () => $('guide').showModal();
  $('fullBtn').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      warn('此浏览器不支持全屏');
    }
  };
  $('invite').onclick = () => {
    if (state) $('inJoinRoom').value = state.room;
    refresh();
    $('rooms').showModal();
  };
  $('roomForm').onsubmit = (e) => {
    e.preventDefault();
    changeRoom();
  };
  $('editBoard').onclick = () => $('btnEnterHuddle').click();
  $('btnJoinSpec').onclick = () => chooseMode('watch');
  $('lineup').onclick = (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) claim(b.dataset.slot);
  };
  // Give actual nameplates priority, then hit-test the projected player bodies.
  $('stadium').addEventListener('click', (e) => {
    if (e.target !== e.currentTarget) return;
    let nearest = null,
      distance = 1;
    for (const pin of pins) {
      if (!pin.body) continue;
      const [x, y, rx, ry] = pin.body;
      const d = Math.hypot((e.offsetX - x) / rx, (e.offsetY - y) / ry);
      if (d < distance) {
        distance = d;
        nearest = pin;
      }
    }
    if (nearest && !nearest.btn.disabled) claim(nearest.p.id);
  });
  document.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) e.target.closest('dialog').close();
    if (e.target.matches('dialog')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });
  let plans = [];
  try {
    plans = sandbox ? [] : JSON.parse(localStorage.getItem(plansKey) || '[]');
  } catch {}
  function updatePlans() {
    $('plans').replaceChildren(
      ...(plans.length ? plans.map((p, i) => new Option(p.offPlan.name, i)) : [new Option('我的战术本', '')]),
    );
    $('restorePlan').disabled = $('deletePlan').disabled = !plans.length;
  }
  function persistPlans(next) {
    try {
      if (!sandbox) localStorage.setItem(plansKey, JSON.stringify(next));
      plans = next;
      updatePlans();
      return true;
    } catch {
      warn('本机存储空间不足，战术未保存');
    }
  }
  $('savePlan').onclick = () => {
    const name = prompt('战术名称', '自定义战术 ' + (plans.length + 1))
      ?.trim()
      .slice(0, 24);
    if (!name) return;
    const plan = save();
    plan.offPlan.name = plan.defPlan.name = name;
    persistPlans([plan, ...plans]);
  };
  $('deletePlan').onclick = () => {
    const i = +$('plans').value;
    if (confirm('删除本机战术「' + plans[i].offPlan.name + '」？')) persistPlans(plans.filter((_, j) => j !== i));
  };
  $('restorePlan').onclick = () => {
    const { offPlan, defPlan } = plans[+$('plans').value];
    sendPlan({ offPlan, defPlan });
  };
  updatePlans();
  function sync(st, slot) {
    state = st;
    me = slot;
    lastView = '';
    const off = st.slots.off.includes(me),
      watch = me === 'SPEC',
      live = st.phase === 'LIVE';
    const mode = st.mode === 'match' ? 'match' : st.drill;
    $('joinConnPill').textContent = st.room;
    $('joinConnPill').className = 'ready';
    $('inviteRoom').textContent = st.room;
    $('btnQuickPlay3D').disabled = false;
    $('dayStart').hidden = $('kickoff').hidden = $('story').hidden = sandbox;
    $('btnQuickPlay3D').hidden = !(
      sandbox ||
      live ||
      st.clientCount > 1 ||
      st.phase === 'POST_PLAY' ||
      mode !== 'scrimmage'
    );
    if (sandbox && $('btnQuickPlay3D').parentNode !== $('opening')) $('opening').prepend($('btnQuickPlay3D'));
    $('enterText').textContent =
      st.phase === 'POST_PLAY'
        ? soloPractice(st, me) && st.replayId
          ? '看上次回放'
          : '查看结果'
        : watch
          ? '继续观战'
          : live || mode === 'match'
            ? '进入比赛'
            : mode === 'scrimmage'
              ? '继续练习'
              : '继续挑战';
    const locked = live || st.pendingXP;
    for (const button of [
      ...modeButtons,
      $('btnEnterHuddle'),
      $('editBoard'),
      $('watchPlay'),
      $('learnAgain'),
      $('btnJoinSpec'),
    ])
      button.disabled = locked;
    $('drillShelf').disabled = locked;
    $('homeBoard').disabled = locked;
    $('school').disabled = sandbox;
    $('inviteLabel').textContent = st.clientCount > 1 ? st.room + ' · ' + st.clientCount + ' 人' : '和朋友进同一房间';
    if (locked) {
      clearRequest();
      if (onPitch()) setPicking(false);
    }
    $('oneJob').textContent = watch
      ? '从高处观察全场'
      : me === 'QB'
        ? st.offLayout.type === 'run'
          ? '把球交给跑卫'
          : '找到空位，把球传给队友'
        : me === 'RB'
          ? '接到球，带球跑过得分线'
          : me === 'C'
            ? '开球后跑出空位接球'
            : off
              ? '摆脱防守，回头接球'
              : st.defLayout.find((p) => p.id === me)?.role === 'blitz'
                ? '追上拿球的人，拔掉他的腰旗'
                : '盯住对手，拿到球就拔他的旗';
    $('level').value = st.rosterPreset;
    $('speed').value = st.speed;
    $('level').disabled = live || st.pendingXP;
    $('speed').disabled = live || st.pendingXP || mode === 'match';
    for (const [id, key, title] of [
      ['attack', st.play, st.customOffName],
      ['cover', st.def, st.customDefName],
    ]) {
      const sel = $(id);
      sel.querySelector('[value="custom"]')?.remove();
      const restricted =
        (id === 'cover' && ['qb_read', 'look_off'].includes(mode)) || (id === 'attack' && mode === 'def_pursuit');
      const custom = restricted && mode !== 'look_off' ? '随机阵型' : title;
      if (custom) sel.add(new Option(custom, 'custom'));
      sel.value = custom ? 'custom' : key;
      sel.disabled = restricted || live || st.pendingXP;
    }
    $('positionName').textContent = position(me);
    $('positionID').textContent = watch ? '' : ' ' + me;
    const build = E.playerBuild(me);
    $('joinReach').textContent = watch
      ? 'AI 将接管所有空位'
      : Math.round(build.height * 100) + ' cm  ·  起跳摸高 ' + (build.touch + build.vertical).toFixed(2) + ' m';
    const task = st.defLayout.find((d) => d.id === me);
    const jobs = {
      blitz: '从冲传线后起跑，逼近四分卫，赶在出手前拔旗。',
      man: '跟紧 ' + (task?.mt || '对位球员') + '，封住内切路线，传球出手后转身找球。',
      robber: '观察四分卫的视线，切入传球路线完成抄截。',
      contain: '守住外侧，迫使持球人向场内切，贴近后拔旗。',
    };
    $('job').textContent = watch
      ? '从高位观察攻防变化。按空格开球，哨响后可切到任何球员的第一视角。'
      : me === 'QB'
        ? coarse.matches
          ? '滑动转向，点接球手编号传球。按住传球键可挑传。'
          : '开球后按 1–6 快传，或瞄准队友点击左键。长按可挑传。'
        : off
          ? '沿跑线摆脱防守，回头看球。左键稳接，空格跳接，接球后向端区推进。'
          : jobs[task?.role] || '守住防区，出球后追向持球人。左键拔旗，右键抄截，E 拍球。';
    for (const btn of $('assist').children) {
      const on = +btn.dataset.level === st.assistTier;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.disabled = live || st.pendingXP;
    }
    const hide = st.blindDef && st.phase === 'PRE_SNAP' && off;
    const match = st.mode === 'match';
    $('lineupName').textContent = match ? '选个位置' : '自由练习';
    $('lineupTask').textContent = match ? '换人或改为自由练习' : '选个位置上场';
    $('leaveMatch').hidden = !match;
    const free = (id) => !state.occupants[id] || id === me;
    const choices = {
      pass: st.slots.off.filter((id) => id === 'QB'),
      catch: st.slots.off
        .filter((id) => id !== 'QB')
        .sort((a, b) => Number(b === st.offLayout.tgt) - Number(a === st.offLayout.tgt)),
      defend: st.slots.def,
    };
    const run = st.offLayout.type === 'run';
    for (const button of $('roleGoals').children) {
      const role = button.dataset.skill,
        ids = choices[role];
      const id = ids.includes(me) ? me : ids.find(free);
      button.textContent =
        role === 'pass' ? (run ? '交球' : '传球') : role === 'catch' ? (run ? '跑位' : '接球') : '防守';
      button.setAttribute('aria-pressed', String(id === me));
      button.disabled = !id || live || st.pendingXP;
      button.dataset.player = id || '';
    }
    const job = watch
      ? '观战'
      : me === 'QB'
        ? run
          ? '练交球'
          : '练传球'
        : off
          ? run
            ? '练跑位'
            : '练接球'
          : '练防守';
    $('confirmRole').textContent = watch ? '观战' : match ? '继续比赛' : mode === 'scrimmage' ? job : '上场';
    $('hint').lastElementChild.textContent = hide ? '盲读防守 · 上场后观察阵型' : '点击场上位置换人，空位由 AI 补齐';
    pins = [...st.offLayout.offs, ...(hide ? [] : st.defLayout)].map((p) => {
      const mine = p.id === me,
        human = st.occupants[p.id],
        isOff = st.slots.off.includes(p.id);
      const number = p.id === 'QB' ? 7 : isOff ? quickKeys.indexOf(p.id) + 1 : st.slots.def.indexOf(p.id) + 8;
      const btn = element(
        'button',
        !sandbox &&
          st.mode === 'drill' &&
          st.drill === 'scrimmage' &&
          st.assistTier === 1 &&
          st.clientCount === 1 &&
          number > 0
          ? String(number)
          : p.id,
        'pin ' + (isOff ? 'off' : 'def') + (mine ? ' mine' : ''),
      );
      btn.title = position(p.id) + ' · ' + (mine ? '当前选择' : human || 'AI 补位');
      btn.dataset.slot = p.id;
      btn.setAttribute('aria-label', (isOff ? '蓝队' : '红队') + position(p.id) + ' ' + p.id);
      btn.disabled = !!human && !mine;
      btn.setAttribute('aria-pressed', String(mine));
      if (human && !mine) btn.append(element('small', human));
      return { btn, p };
    });
    $('lineup').replaceChildren(...pins.map((v) => v.btn));
    if (request) queueMicrotask(joinWhenReady);
  }

  // Aim the stadium camera through the centre of the actual uncovered viewport.
  // Pin locations and route endpoints share this same projection.
  function overhead(camera, vec, st, snap, lobby) {
    if (lastView === 'idle' && lobby && st.phase === 'PRE_SNAP') return;
    const box = lobby ? $('stadium').getBoundingClientRect() : { x: 0, y: 0, width: innerWidth, height: innerHeight };
    const { width: w, height: h, x, y } = box;
    const live = st.phase === 'LIVE' || st.phase === 'POST_PLAY';
    const signature = [x, y, w, h, st.los, st.w, st.phase, lobby, live ? snap.t : 0].join('/');
    if (lastView === signature) return;
    lastView = signature;
    const YM = E.YM,
      depth = st.los * YM,
      half = (st.w * YM) / 2;
    const centerX = x + w * 0.5,
      centerY = y + h * (h < 470 ? 0.46 : 0.51);
    const f = Math.min(w / (2 * half + 3.4), h / 22) * 22;
    camera.fov = (360 / Math.PI) * Math.atan(innerHeight / (2 * f));
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      innerWidth / 2 - centerX,
      innerHeight / 2 - centerY,
      innerWidth,
      innerHeight,
    );
    const focus = live ? Math.max(depth - 1, Math.min(depth + 38, snap.b[3])) : depth + 3.6;
    camera.position.set(0, 14, 17.8 - focus);
    camera.lookAt(0, 0, -focus);
    camera.updateMatrixWorld();
    if (!lobby) return;
    const project = (px, py, pz = 0) => {
      vec.set(px - half, pz, -py).project(camera);
      return [Math.round(((vec.x + 1) * innerWidth) / 2 - x), Math.round(((1 - vec.y) * innerHeight) / 2 - y)];
    };
    const placed = [];
    for (const pin of pins) {
      const { btn, p } = pin;
      const at = live ? snap.e.find((e) => e[0] === p.id) : null;
      const ax = at ? at[1] : p.x * YM,
        ay = at ? at[2] : p.y * YM;
      const [px, py] = project(ax, ay, 1.98),
        [fx, fy] = project(ax, ay);
      pin.body = [(px + fx) / 2, (py + fy) / 2, Math.max(16, (fy - py) * 0.5), Math.max(17, (fy - py) * 0.65)];
      const bw = (pin.width ??= btn.offsetWidth),
        bh = (pin.height ??= btn.offsetHeight);
      const pad = bw / 2 + 5;
      let sx = Math.max(pad, Math.min(w - pad, px)),
        sy = Math.max(bh + 8, Math.min(h - 74, py - 4));
      // Try nearby positions in order of distance, including at the sideline.
      const conflicts = (x, y) =>
        placed.some((r) => Math.abs(x - r.x) < (r.w + bw) / 2 + 4 && y > r.y - r.h - 6 && y - bh < r.y + 6);
      if (conflicts(sx, sy)) {
        let cost = Infinity;
        for (let dx = -3; dx <= 3; dx++)
          for (let dy = -4; dy <= 3; dy++) {
            const x = sx + dx * (bw + 6),
              y = sy + dy * (bh + 8);
            const dist = Math.hypot(x - sx, y - sy) + (dy > 0 ? 20 : 0);
            if (x >= pad && x <= w - pad && y >= bh + 8 && y <= h - 72 && dist < cost && !conflicts(x, y)) {
              cost = dist;
              pin.adjusted = [x, y];
            }
          }
        if (Number.isFinite(cost)) [sx, sy] = pin.adjusted;
      }
      btn.style.left = sx + 'px';
      btn.style.top = sy + 'px';
      placed.push({ x: sx, y: sy, w: bw, h: bh });
    }
    if (live) {
      $('routes').replaceChildren();
      return;
    }
    const lines = st.offLayout.offs
      .map((p) => {
        if (!p.rt?.length) return '';
        const path = [p, ...p.rt].map((q) => project(q.x * YM, q.y * YM));
        const primary = me === 'QB' ? st.offLayout.tgt === p.id : me === p.id;
        const [a, b] = path.slice(-2);
        const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
        return (
          '<g stroke="' +
          (primary ? colors[2] : '#e2f3ff') +
          '" fill="none" opacity="' +
          (primary ? 1 : 0.47) +
          '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
          (primary ? 3 : 2) +
          '"><polyline points="' +
          path.join(' ') +
          '" stroke-dasharray="' +
          (primary ? 'none' : '7 5') +
          '"/><path transform="translate(' +
          b +
          ') rotate(' +
          angle +
          ')" d="M-8-5 0 0-8 5"/></g>'
        );
      })
      .join('');
    const player = pins.find((q) => q.p.id === me)?.p;
    const foot = player ? project(player.x * YM, player.y * YM) : null;
    lastView = 'idle';
    $('routes').innerHTML =
      lines +
      (foot
        ? '<ellipse cx="' +
          foot[0] +
          '" cy="' +
          foot[1] +
          '" rx="24" ry="16" fill="#c2fa4822" stroke="#c2fa48" stroke-width="2"/>'
        : '');
  }
  addEventListener('resize', () => {
    lastView = '';
    for (const pin of pins) {
      pin.width = pin.height = null;
    }
  });
  function leaveOverhead(camera, restore) {
    if (camera.view?.enabled) {
      camera.clearViewOffset();
      lastView = '';
      restore();
    }
  }
  return {
    sync,
    modeError,
    saveLocal(plan,name) {
      if (sandbox) return false;
      const copy = structuredClone(plan);
      copy.offPlan.name = copy.defPlan.name = name || '最后 12 码 · ' + (plans.length + 1);
      return persistPlans([copy, ...plans]);
    },
    resetRequest: clearRequest,
    pickRoom() {
      games.close();
      if (state.phase === 'PRE_SNAP' && !state.pendingXP) setPicking(true);
      else enter();
    },
    primary,
    overhead,
    leaveOverhead,
    onPitch,
    reset() {
      if (onPitch()) setPicking(false);
    },
  };
}

export function metrics(res, grades, slot, summary = false) {
  const score = grades?.players?.[slot]?.score;
  const lines = [
    ['推进', (res.yds > 0 ? '+' : '') + res.yds + ' 码'],
    ['出手', grades?.qbTime == null ? '—' : grades.qbTime.toFixed(2) + ' s'],
  ];
  if (!summary && score != null) lines.push(['个人评分', score]);
  if (res.passed != null) lines.push(['本组', res.passed ? '达标' : '未达标']);
  return lines.map(([key, v]) => '<div>' + v + '<small>' + key + '</small></div>').join('');
}
export function chapters(el, frames, grades, jump) {
  el.replaceChildren();
  const add = (label, t) => {
    if (t == null) return;
    const idx = frames.findIndex((f) => f.t >= t);
    const btn = element('button', label + ' ' + t.toFixed(2) + 's');
    btn.onclick = () => jump(idx < 0 ? frames.length - 1 : idx);
    el.append(btn);
  };
  add('开球', 0);
  const win = grades?.bestMissedWindow;
  if (win) add(win.id + ' 空位', win.t);
  add('出手', grades?.qbTime);
  const end = frames.find((f, i) => i && frames[i - 1].b[0] === 1 && f.b[0] === 0);
  if (end) add('接球', end.t);
  add('哨响', frames.at(-1)?.t);
}

// Replays live in a bounded, origin-local store. Watching an older drive never
// overwrites the current room, camera, input buffer or latest server replay.
let db;
function openArchive() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('yfl-film', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('plays', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
const read = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const pending = new Map();
export function archivePlay(state, slot) {
  const { room, replayId: id, lastResult: res, lastGrades: grades } = state;
  if (!id || !res?.start || pending.has(id)) return;
  const time = Date.now();
  const task = (async () => {
    const response = await fetch('/api/3d/replay?' + new URLSearchParams({ room, id }));
    if (!response.ok) throw Error('回放已过期');
    const data = await response.blob();
    const store = (await openArchive()).transaction('plays', 'readwrite').objectStore('plays');
    const rows = await read(store.getAll());
    if (rows.some((r) => r.id === id)) return;
    rows
      .sort((a, b) => b.time - a.time)
      .slice(19)
      .forEach((row) => store.delete(row.id));
    await read(store.put({ id, time, room, slot, res, grades, data }));
  })();
  pending.set(id, task);
  task
    .catch(() => {
      $('history').querySelector('p').textContent = '部分回放未能保存。请检查浏览器的本地存储空间。';
    })
    .finally(() => pending.delete(id));
}
let historyTimer, practiceFilm;
export function setPracticeFilm(row) {
  practiceFilm = row;
}
$('history').onclose = () => {
  clearInterval(historyTimer);
  $('recent').replaceChildren();
};
$('openHistory').onclick = async () => {
  const host = $('recent');
  if (!$('history').open) $('history').showModal();
  clearInterval(historyTimer);
  host.textContent = '正在读取…';
  $('totals').replaceChildren();
  try {
    await Promise.allSettled(pending.values());
    const rows = practiceFilm
      ? [practiceFilm]
      : await read((await openArchive()).transaction('plays').objectStore('plays').getAll());
    rows.sort((a, b) => b.time - a.time);
    if (!rows.length) {
      host.textContent = '打完一球，回放就会出现在这里。';
      return;
    }
    const passes = rows.filter((r) => r.slot === 'QB' && r.grades?.qbTime != null);
    const totals = [
      ['已记录', rows.length + ' 档'],
      ['四分卫传成', passes.filter((r) => r.res.cYds != null).length + ' / ' + passes.length],
      [
        '平均出手',
        passes.length ? (passes.reduce((v, r) => v + r.grades.qbTime, 0) / passes.length).toFixed(2) + ' s' : '—',
      ],
    ];
    $('totals').innerHTML = totals.map(([k, v]) => '<div>' + v + '<small>' + k + '</small></div>').join('');
    host.replaceChildren(
      ...rows.map((r) => {
        const outcome = {
          TD: '达阵',
          FLAG: '拔旗',
          OOB: '出界',
          PICK6: '抄截达阵',
          SACK: '擒杀',
          INT: '抄截',
          INC: '未接到球',
        };
        const b = element(
          'button',
          position(r.slot) +
            ' · ' +
            modeName(r.res.start) +
            ' · ' +
            (outcome[r.res.out] || r.res.out) +
            '  ' +
            r.res.yds +
            ' 码',
        );
        b.append(
          element(
            'span',
            new Date(r.time).toLocaleString('zh-CN', {
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }) + '  ▶',
          ),
        );
        b.onclick = async () => {
          const frames = JSON.parse(await r.data.text());
          host.innerHTML =
            '<div class="row"><button id="allPlays">‹ 全部记录</button><span id="archiveTitle"></span></div><div class="board-wrap"><canvas id="archiveFilm"></canvas></div><div class="row"><button id="archivePlay">暂停</button><input aria-label="回放时间" style="flex:1" type="range" min="0" id="archiveTime"><span id="archiveClock"></span></div><div id="archiveMarks" class="row" style="flex-wrap:wrap;margin-top:12px"></div>';
          $('allPlays').onclick = $('openHistory').onclick;
          $('archiveTitle').textContent = r.res.summary;
          $('totals').innerHTML = metrics(r.res, r.grades, r.slot);
          const film = new FilmCanvas($('archiveFilm'));
          film.load(r.res.start, frames, r.grades);
          const slider = $('archiveTime'),
            btn = $('archivePlay');
          slider.max = frames.length - 1;
          let idx = 0;
          function pause() {
            clearInterval(historyTimer);
            historyTimer = null;
            btn.textContent = '播放';
          }
          function seek(i) {
            idx = i;
            slider.value = i;
            film.renderFrame(i);
            $('archiveClock').textContent = frames[i].t.toFixed(2) + ' s';
          }
          function play() {
            if (idx >= frames.length - 1) seek(0);
            btn.textContent = '暂停';
            historyTimer = setInterval(() => {
              if (idx >= frames.length - 1) pause();
              else seek(idx + 1);
            }, globalThis.FlagEngine.DT * 2000);
          }
          chapters($('archiveMarks'), frames, r.grades, (i) => {
            pause();
            seek(i);
          });
          slider.oninput = () => {
            pause();
            seek(+slider.value);
          };
          btn.onclick = () => (historyTimer ? pause() : play());
          seek(0);
          play();
        };
        return b;
      }),
    );
  } catch {
    host.textContent = '无法读取本机记录，请允许浏览器存储数据。';
  }
};
