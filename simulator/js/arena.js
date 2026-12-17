import { createTwelve, createMatchDay } from './twelve.js';
// 60 FPS Interpolated Narrow-One-Style 3D First-Person Arena, Huddle & Film Room Controller
import * as THREE from '../vendor/three.module.min.js';
import '../engine.js';
import {soloPractice, setPracticeFilm,initFieldUI, metrics, chapters, archivePlay, escapeText, quickKeys, position} from './field-ui.js';
import {
  createCove, createDaylightEnvironment, createBallShadow,
  createStylizedPlayer, createPlayerBatches,
  animateStylizedPlayer,
  createFootballMesh,
  createDroppedFlag,
  createBallTrail,
  createPacingGhost,
  createFirstPersonViewmodel,
  updateViewmodel,
  makeLabelTex
} from './models.js';
import {mountAcademy,unitMap,passed,skillScenario, HuddleBoard, FilmCanvas } from './huddle2d.js';

const E = globalThis.FlagEngine;
const $ = id => document.getElementById(id);
const YM = E.YM, MY = E.MY, FLEN = E.FLEN;

const urlParams = new URLSearchParams(location.search);
const unit = unitMap.get(urlParams.get('course'));
const sandbox = !!unit && unit.index!==4;
let practiceView = null, practiceTrial = null;
const initRoom = (urlParams.get('room') || 'FIELD1').trim().toUpperCase().slice(0, 12) || 'FIELD1';
const from2d = urlParams.get('from2d') === '1';
let storedName = '同学', storedSlot = '', storedToken = '';
let myHFov = 95, mySens = 1.0, myInvertY = false, myShadows = true, myShowTags = false;
let myNoUi = false, myFpHands = true;
try {
  storedName = localStorage.getItem('flag3d_name') || '同学';
  storedSlot = localStorage.getItem('flag3d_slot') || '';
  storedToken = localStorage.getItem('flag3d_token') || '';
  if (!storedToken) {
    storedToken = (crypto.randomUUID ? crypto.randomUUID() : ('tok-' + Math.random().toString(36).slice(2) + Date.now()));
    if(!sandbox)localStorage.setItem('flag3d_token', storedToken);
  }
  const sf = Number(localStorage.getItem('flag3d_hfov'));
  if (Number.isFinite(sf) && sf >= 85 && sf <= 125) myHFov = sf;
  const ss = Number(localStorage.getItem('flag3d_sens'));
  if (Number.isFinite(ss) && ss >= 0.3 && ss <= 2.5) mySens = ss;
  myInvertY = localStorage.getItem('flag3d_invy') === '1';
  const sh = localStorage.getItem('flag3d_shadows');
  if (sh !== null) myShadows = sh !== '0';
  const stg = localStorage.getItem('flag3d_tags');
  if (stg !== null) myShowTags = stg === '1';
  myNoUi = localStorage.getItem('flag3d_noui') === '1';
  const sfh = localStorage.getItem('flag3d_fphands');
  if (sfh !== null) myFpHands = sfh !== '0';
} catch (_) {}
if(sandbox)myNoUi=false;
const myClientToken = storedToken || ('tok-' + Math.random().toString(36).slice(2));
const initName = (urlParams.get('name') || storedName || '同学').trim().slice(0, 14) || '同学';
const initPreferredSlot = (urlParams.get('slot') || storedSlot || '').trim();
$('inJoinName').value = initName;
$('inJoinRoom').value = initRoom;

// ===================== LIGHTWEIGHT SYNTH AUDIO (OFFLINE) =====================
let audioCtx = null, muted = false;
try { muted = localStorage.getItem('flag3d_mute')==='1'; } catch {}
function beep(freq, dur, type = 'sine', vol = 0.11) {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}
let noiseBuf = null;
function noiseBurst(dur, filterFreq, q = 1.5, vol = 0.08) {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (!noiseBuf) {
      noiseBuf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * 0.3), audioCtx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = audioCtx.createBufferSource(); src.buffer = noiseBuf;
    const flt = audioCtx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = filterFreq; flt.Q.value = q;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    src.connect(flt); flt.connect(g); g.connect(audioCtx.destination);
    src.start(); src.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}
// One inhalation / exhalation per respiratory cycle. Air noise fades in and
// changes resonance through the breath instead of clicking on like a step.
let breathSource = null;
function breathe(inhale, effort) {
  if (muted || document.hidden || !audioCtx || audioCtx.state !== 'running') return;
  if (!noiseBuf) return;
  const t = audioCtx.currentTime,
    duration = (inhale ? 0.45 : 0.64) - effort * 0.1;
  const air = audioCtx.createBufferSource(),
    filter = audioCtx.createBiquadFilter(),
    amp = audioCtx.createGain();
  air.buffer = noiseBuf;
  air.loop = true;
  filter.type = 'bandpass';
  filter.Q.value = inhale ? 0.65 : 0.78;
  filter.frequency.setValueAtTime(inhale ? 820 : 620, t);
  filter.frequency.exponentialRampToValueAtTime(inhale ? 1360 : 360, t + duration);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(
    0.007 + effort * (inhale ? 0.046 : 0.063),
    t + duration * 0.26
  );
  amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  air.connect(filter);
  filter.connect(amp);
  amp.connect(audioCtx.destination);
  air.start(t, Math.random() * noiseBuf.duration);
  air.stop(t + duration);
  breathSource = air;
  air.onended = () => {
    air.disconnect();
    filter.disconnect();
    amp.disconnect();
    if (breathSource === air) breathSource = null;
  };
}
function unlockFieldAudio() {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (_) {}
}
document.addEventListener('pointerdown', unlockFieldAudio);
document.addEventListener('keydown', unlockFieldAudio);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) silenceBreath();
});
function silenceBreath() {
  if (breathSource) {
    breathSource.stop();
    breathSource = null;
  }
}

const sfx = {
  whistle: () => { beep(2200, 0.12, 'triangle', 0.1); setTimeout(() => beep(2450, 0.20, 'triangle', 0.1), 110); },
  hike: () => { beep(240, 0.08, 'triangle', 0.1); setTimeout(() => beep(430, 0.12, 'triangle', 0.14), 110); },
  throw: () => { beep(340, 0.08, 'sawtooth', 0.06); noiseBurst(0.10, 900, 1.2, 0.06); },
  ballAir: () => beep(640, 0.07, 'sine', 0.06),
  whoosh: () => noiseBurst(0.14, 1400, 2.2, 0.07),
  step: (sprint) => noiseBurst(0.045, sprint ? 320 : 240, 1.8, sprint ? 0.045 : 0.028),
  catch: () => { beep(180, 0.08, 'sine', 0.12); noiseBurst(0.06, 650, 1.2, 0.07); },
  bounce: () => { beep(135, 0.06, 'sine', 0.09); noiseBurst(0.05, 420, 1.4, 0.05); },
  rip: () => noiseBurst(0.12, 2400, 1.6, 0.11),
  flag: () => { noiseBurst(0.12, 2400, 1.6, 0.11); setTimeout(() => beep(290, 0.14, 'square', 0.08), 70); },
  td: () => { beep(523, 0.12, 'triangle', 0.11); setTimeout(() => beep(659, 0.12, 'triangle', 0.11), 110); setTimeout(() => beep(784, 0.25, 'triangle', 0.13), 220); }
};

// ===================== THREE.JS PBR FILMIC RENDERER & CAMPUS STADIUM =====================
const scene = new THREE.Scene();
const athleteBatches = createPlayerBatches(scene);
const camera = new THREE.PerspectiveCamera(88, innerWidth / innerHeight, 0.08, 220);
camera.rotation.order = 'YXZ';
scene.add(camera);

let curAppliedHFov = 0;
function applyCameraFov(hFovDeg) {
  const h = Math.max(85, Math.min(125, Number(hFovDeg) || 118));
  const asp = Math.max(0.5, camera.aspect || (innerWidth / Math.max(1, innerHeight)));
  const vDeg = (2 * Math.atan(Math.tan((h * Math.PI) / 360) / asp) * 180) / Math.PI;
  if (Math.abs(vDeg - camera.fov) > 0.04) {
    camera.fov = vDeg;
    camera.updateProjectionMatrix();
  }
  curAppliedHFov = h;
}
applyCameraFov(myHFov);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .96;
renderer.shadowMap.enabled = myShadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.className = 'gl';
let qualModes = [
  { label: '画质: 1.25x', dpr: Math.min(1.25, window.devicePixelRatio || 1) },
  { label: '画质: 流畅1x', dpr: 1.0 },
  { label: '画质: 高清1.5x', dpr: Math.min(1.6, window.devicePixelRatio || 1) }
];
let qualIdx = 0;
renderer.setPixelRatio(qualModes[qualIdx].dpr);
renderer.setSize(innerWidth, innerHeight);
$('btnQual').textContent = qualModes[qualIdx].label;
$('btnQual').onclick = () => {
  qualIdx = (qualIdx + 1) % qualModes.length;
  renderer.setPixelRatio(qualModes[qualIdx].dpr);
  $('btnQual').textContent = qualModes[qualIdx].label;
};
$('canvasWrap').appendChild(renderer.domElement);

const env = createDaylightEnvironment(scene, YM, FLEN, renderer);
env.setShadowsEnabled(myShadows);
let curW = 30, curEz = 12, curWM = 30 * YM;
const p2t = (px, py, pz = 0) => ({ x: px - curWM * 0.5, y: pz, z: -py });

// Viewmodel + World Ball + Pacing Ghost + 3D Target/Arc Visuals
const vm = createFirstPersonViewmodel();
scene.add(vm.group);

const worldBall = createFootballMesh();
scene.add(worldBall);
const ballTrail = createBallTrail(18);
scene.add(ballTrail.line);
const droppedFlagMesh = createDroppedFlag(true);
scene.add(droppedFlagMesh);
worldBall.traverse(part => { part.castShadow = false; });
const ballShadow = createBallShadow(env.sunDirection);
scene.add(ballShadow.mesh);

const pacingGhost = createPacingGhost();
scene.add(pacingGhost);

// Flight landing target markers (exact engine CATCH_CORE_R / CATCH_MAX_R)
const flightTargetGroup = new THREE.Group();
flightTargetGroup.visible = false;
scene.add(flightTargetGroup);
const flightCoreRing = new THREE.Mesh(
  new THREE.RingGeometry(E.CATCH_CORE_R - 0.08, E.CATCH_CORE_R, 32),
  new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
);
flightCoreRing.rotation.x = -Math.PI / 2; flightCoreRing.position.y = 0.04;
flightTargetGroup.add(flightCoreRing);
const flightOuterRing = new THREE.Mesh(
  new THREE.RingGeometry(E.CATCH_MAX_R - 0.06, E.CATCH_MAX_R, 36),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
);
flightOuterRing.rotation.x = -Math.PI / 2; flightOuterRing.position.y = 0.03;
flightTargetGroup.add(flightOuterRing);
const flightStem = new THREE.Mesh(
  new THREE.CylinderGeometry(0.014, 0.014, E.HC, 6),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.35 })
);
flightStem.position.y = E.HC * 0.5;
flightTargetGroup.add(flightStem);
const flightChestOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.075, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.68 })
);
flightChestOrb.position.y = E.HC;
flightTargetGroup.add(flightChestOrb);

// Live QB 3D Trajectory Arc + Chest Catch Marker
const aimGroup = new THREE.Group();
aimGroup.visible = false;
scene.add(aimGroup);
const aimArcMat = new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.52 });
const aimArcGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 25 }, () => new THREE.Vector3()));
const aimArcLine = new THREE.Line(aimArcGeo, aimArcMat);
aimGroup.add(aimArcLine);
const aimDots = [];
const aimDotGeo = new THREE.SphereGeometry(0.022, 8, 6);
const aimDotMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.45 });
for (let i = 0; i < 10; i++) { const d = new THREE.Mesh(aimDotGeo, aimDotMat); aimGroup.add(d); aimDots.push(d); }
const aimCoreMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
const aimCoreRing = new THREE.Mesh(new THREE.RingGeometry(E.CATCH_CORE_R - 0.08, E.CATCH_CORE_R, 32), aimCoreMat);
aimCoreRing.rotation.x = -Math.PI / 2; aimCoreRing.position.y = 0.05;
aimGroup.add(aimCoreRing);
const aimMaxRing = new THREE.Mesh(
  new THREE.RingGeometry(E.CATCH_MAX_R - 0.05, E.CATCH_MAX_R, 36),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
);
aimMaxRing.rotation.x = -Math.PI / 2; aimMaxRing.position.y = 0.04;
aimGroup.add(aimMaxRing);
const aimChestBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(0.013, 0.013, E.HC, 6),
  new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.32 })
);
aimChestBeam.position.y = E.HC * 0.5;
aimGroup.add(aimChestBeam);
const aimChestOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.075, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.65 })
);
aimChestOrb.position.y = E.HC;
aimGroup.add(aimChestOrb);

// AR Route & Zone Group (visibility respects Assist Tier 1/2/3!)
const arGroup = new THREE.Group();
scene.add(arGroup);
let lastArSig = '';
// Draw the runner's path in world space so a turn stays aligned as the player looks around.
function markMyRoute(pts){
  const vertices=[];
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],len=Math.hypot(b.x-a.x,b.z-a.z);
    if(len<.35)continue;
    const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
    const count=Math.max(1,Math.floor(len/1.65));
    for(let j=0;j<count;j++){
      const d=len*(j+.65)/count;
      const vertex=(along,across)=>vertices.push(a.x+dx*(d+along)-dz*across,.09,a.z+dz*(d+along)+dx*across);
      for(const side of [-1,1]){
        vertex(.26,0);vertex(-.04,side*.35);vertex(-.22,side*.35);
        vertex(.26,0);vertex(-.22,side*.35);vertex(.08,0);
      }
    }
  }
  if(!vertices.length)return;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const material=new THREE.MeshBasicMaterial({color:0xffdf38,side:THREE.DoubleSide,transparent:true,opacity:.96,toneMapped:false});
  arGroup.add(new THREE.Mesh(geo,material));
}
function rebuildARGuides(state) {
  while (arGroup.children.length) {
    const child=arGroup.children[0];
    arGroup.remove(child);
    child.geometry.dispose();
    child.material.dispose();
  }
  lastAimKey='';
  if (!state || state.assistTier === 3) return;
  const offD = state.offLayout || E.getOffData(state.play, curW, state.los, curEz);
  const defD = state.defLayout || E.getDefData(state.def, curW, state.los, curEz, offD.tgt, offD.offs);
  const showOff = (!mySlot || state.slots.off.includes(mySlot) || mySlot === 'SPEC');
  const showDef = (!state.blindDef) && (!mySlot || state.slots.def.includes(mySlot) || mySlot === 'SPEC');

  if (showOff) {
    for (const o of offD.offs) {
      if (!o.rt || !o.rt.length) continue;
      if(mySlot!=='QB'&&mySlot!=='SPEC'&&o.id!==mySlot)continue;
      const pts = [o, ...o.rt].map(p => { const v = p2t(p.x * YM, p.y * YM, 0.08); return new THREE.Vector3(v.x, v.y, v.z); });
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      if(o.id===mySlot)markMyRoute(pts);
      const col = (o.id === mySlot || o.id === offD.tgt) ? 0xfacc15 : 0x38bdf8;
      arGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85 })));
      const endP = pts[pts.length - 1];
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.32, 14), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      dot.rotation.x = -Math.PI / 2; dot.position.copy(endP);
      arGroup.add(dot);
    }
  }
  if (showDef) {
    for (const d of defD) {
      if(mySlot!=='SPEC'&&mySlot!==d.id)continue;
      if (['zone', 'match', 'robber', 'contain'].includes(d.role)) {
        const v = p2t(d.zx * YM, d.zy * YM, 0.06);
        const rg = new THREE.Mesh(
          new THREE.RingGeometry(d.zr * YM - 0.12, d.zr * YM, 32),
          new THREE.MeshBasicMaterial({ color: 0xf87171, side: THREE.DoubleSide, transparent: true, opacity: 0.36 })
        );
        rg.rotation.x = -Math.PI / 2; rg.position.set(v.x, v.y, v.z);
        arGroup.add(rg);
      } else if (d.role === 'custom' && d.rt && d.rt.length) {
        const pts = [d, ...d.rt].map(p => { const v = p2t(p.x * YM, p.y * YM, 0.08); return new THREE.Vector3(v.x, v.y, v.z); });
        arGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.8 })));
      }
    }
  }
}

// ===================== STATE, PREDICTION & INTERPOLATION BUFFERS =====================
const playerMeshes = new Map();
let ws = null, myClientId = null, mySlot = initPreferredSlot || 'QB', desiredSlot = initPreferredSlot;
let fpsState = null, prevSnap = null, curSnap = null, lastSnapTime = performance.now();
const snapBuf = [];
const playbackClock = { t: 0, frameAt: null, jitter: 0, cadence: 40 };
let pendingCorrection = null;
let hasEnteredArena = from2d, filmModalOpen = false;
let replayData = [], replayIdx = 0, replayPlaying = false, replaySpeed = 0.5, replayPov = 'ALL22', filmPeeking3D = false;

let myYaw = 0, myPitch = 0, freeLookYaw = 0, charging = false, chargeStart = 0, downYaw = 0, downPitch = 0, lockedTargetId = null, lockedFreeSpot = null;
let qbAimMode = 'lock', curAim = null, lastAimKey = '', lastChipT = 0;
let ballWasInAir = false;
const keys = {};

// CS-Grade Local Prediction, seq/ack Reconciliation & Camera Smoothing State
let inputSeq = 0;
let lastReadyYaw = NaN, lastReadyLook = NaN, lastReadyPitch = NaN;
const pendingMoves = [];
const queuedActs = { cut: false, juke: false, spinAct: false, diveAct: false, lungeAct: false, jumpAct: false };
const predState = {
  x: 0, y: 0, vx: 0, vy: 0, yaw: 0, io: true,
  ms: 6.68, ac: E.runningAcceleration(6.68), cod: 0.72, stam: 1,
  cutT: 0, cutCd: 0, jumpT: 0, jumpCd: 0, jumpZ: 0, jumpVz: 0,
  diveT: 0, diveCd: 0, spinT: 0, spinCd: 0, jukeT: 0, jukeCd: 0,
  pullCd: 0, pullAnimT: 0, stg: 0, crouch: false
};
let camErrX = 0, camErrY = 0, camErrZ = 0, wasInAir = false, landDip = 0, camRoll = 0, jukeTilt = 0;
const eyeWorld = new THREE.Vector3();
let eyeOwner = null, settledEyeY = 0;
let predViewX = 0, predViewY = 0, predViewZ = 0;

function resetPredictionFromSnap() {
  lastReadyYaw = NaN;
  if (!curSnap) return;
  eyeOwner = null;
  const me = curSnap.e.find(e => e[0] === mySlot);
  const isOff = fpsState ? fpsState.slots.off.includes(mySlot) : true;
  const cfgList = fpsState ? (isOff ? fpsState.offLayout?.offs : fpsState.defLayout) : null;
  const cfg = cfgList?.find(o => o.id === mySlot);
  predState.io = isOff;
  predState.build = E.playerBuild(mySlot);
  const preset = E.ROSTER_PRESETS[fpsState?.rosterPreset] || E.ROSTER_PRESETS.dec6;
  predState.ms = cfg?.s ?? (mySlot === 'QB' ? 6.2 : (isOff ? preset.off.s : preset.def.s));
  predState.cod = cfg?.c || (mySlot === 'QB' ? 0.78 : (isOff ? 0.62 : 0.90));
  predState.ac = E.runningAcceleration(predState.ms);
  if (me) {
    predState.x = me[1]; predState.y = me[2]; predState.vx = me[3]; predState.vy = me[4];
    predState.stam = me[6]; predState.jumpZ = me[9] || 0;
  }
  predState.cutT = 0; predState.cutCd = 0; predState.jumpT = 0; predState.jumpCd = 0; predState.jumpVz = 0;
  predState.diveT = 0; predState.diveCd = 0; predState.spinT = 0; predState.spinCd = 0;
  predState.jukeT = 0; predState.jukeCd = 0; predState.pullCd = 0; predState.pullAnimT = 0;
  predState.stg = 0; predState.crouch = false;
  pendingMoves.length = 0;
  pendingCorrection = null;
  camErrX = 0; camErrY = 0; camErrZ = 0; wasInAir = false; landDip = 0; camRoll = 0; jukeTilt = 0;
  predViewX = predState.x; predViewY = predState.y; predViewZ = predState.jumpZ;
}

let sprintSpent = false;
const gaze = { yaw: 0, pitch: 0, manualUntil: 0, shoulder: 1, followingPass: false };
const gazeDirection = new THREE.Vector3();
function viewTurn() {
  return THREE.MathUtils.clamp(gaze.yaw + freeLookYaw, -2.35, 2.35);
}
function shoulderTurn() {
  // Share a deep glance between the shoulders and neck. The server accepts
  // up to 85 degrees of neck rotation independently of the body's heading.
  const turn = viewTurn();
  return turn - THREE.MathUtils.clamp(turn, -1.42, 1.42);
}

function updateGaze(dt, now, ent, snap, ball, carrier) {
  let yaw = 0,
    pitch = 0;
  const manual = keys.AltLeft || keys.AltRight || keys.KeyV || now < gaze.manualUntil;
  const playing =
    !filmPeeking3D && hasEnteredArena && fpsState?.phase === 'LIVE' && !postPlayGrace.active;
  const flight = snap.b[0] === 1;
  const qb = playerMeshes.get('QB');
  const tracking = playing && ent.id !== 'QB' && ent.id !== carrier && !manual &&
    (runPointer==null || (ent.io && carrier!==ent.id));
  if (!flight || !tracking) gaze.followingPass = false;
  else {
    // A distant pass moving away behind the player should not pull their head around.
    const dx = ball.position.x - camera.position.x,
      dz = ball.position.z - camera.position.z;
    const rvx = snap.b[5] - ent.vx,
      rvz = ent.vy - snap.b[6];
    const t = THREE.MathUtils.clamp(
      -(dx * rvx + dz * rvz) / Math.max(0.01, rvx * rvx + rvz * rvz),
      0,
      1.6
    );
    const distance = Math.hypot(dx, dz);
    const visible =
      camera
        .getWorldDirection(gazeDirection)
        .dot(_vLook.copy(ball.position).sub(camera.position).normalize()) > 0.5;
    gaze.followingPass =
      Math.hypot(dx + rvx * t, dz + rvz * t) < 8 ||
      (distance < 26 && (visible || gaze.followingPass));
  }
  if (
    tracking &&
    (gaze.followingPass || (!flight && carrier === 'QB' && qb && Math.hypot(ent.vx, ent.vy) > 1.4))
  ) {
    const target = flight ? ball.position : qb.g.position;
    const dx = target.x - camera.position.x,
      dz = target.z - camera.position.z;
    const horizontal = Math.hypot(dx, dz);
    const dy = (flight ? target.y : qb.build.eye) - camera.position.y;
    const bearing = lerpAngle(0, Math.atan2(-dx, -dz) - myYaw, 1);
    // Keep the same shoulder when the ball crosses the seam directly behind.
    if (Math.abs(bearing) < 2.88 && Math.abs(bearing) > 0.1) gaze.shoulder = Math.sign(bearing);
    const relative = Math.abs(bearing) > 2.88 ? gaze.shoulder * Math.abs(bearing) : bearing;
    // Brief checks of the passer leave time to read the route. An in-flight
    // pass is followed continuously until possession changes.
    const glanceTime = (snap.t + 0.22) % 2.65;
    const glance = flight
      ? 1
      : THREE.MathUtils.smoothstep(glanceTime, 0.43, 0.84) *
        (1 - THREE.MathUtils.smoothstep(glanceTime, 1.69, 2.11));
    yaw = THREE.MathUtils.clamp(relative, -2.35, 2.35) * glance;
    pitch = THREE.MathUtils.clamp(Math.atan2(dy, horizontal) - myPitch, -1.12, 1.12) * glance;
    // Azimuth is undefined for a pass directly overhead.
    if (flight && horizontal < 0.45) yaw = gaze.yaw;
  }
  const response = flight ? 8 : 6;
  const blend = 1 - Math.exp(-response * dt);
  gaze.yaw += THREE.MathUtils.clamp((yaw - gaze.yaw) * blend, -5.2 * dt, 5.2 * dt);
  gaze.pitch += THREE.MathUtils.clamp((pitch - gaze.pitch) * blend, -3.6 * dt, 3.6 * dt);
}

// Stamina changes quickly; breathing rises over several strides and takes
// longer to settle during the dead ball. Each athlete keeps a separate phase.
function updateExertion(av, stam, speed, dt, live, resting) {
  const demand = live ? Math.max(1 - stam, 0.68 * THREE.MathUtils.smoothstep(speed, 4, 7.5)) : 0;
  const rate = demand > av.effort ? 1.25 : 0.19;
  av.effort += (demand - av.effort) * (1 - Math.exp(-dt * rate));
  const target = resting ? THREE.MathUtils.smoothstep(av.effort, 0.26, 0.61) : 0;
  av.recovery += (target - av.recovery) * (1 - Math.exp(-dt * (resting ? 4 : 12)));
  const previous = av.breathPhase;
  av.breathPhase = (previous + dt * (0.23 + 0.62 * av.effort)) % 1;
  return av.breathPhase < previous ? 1 : previous < 0.42 && av.breathPhase >= 0.42 ? -1 : 0;
}

function getLiveMoveInput() {
  let fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  let right = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if(runPointer!=null && followPoint && canGuideRun()){
    const dx=followPoint.x-predState.x,dy=followPoint.y-predState.y;
    const distance=Math.hypot(dx,dy);
    const angle=distance>.42?Math.atan2(-dx,dy):myYaw;
    const stop=followPoint.action==='pullAct'?1.08: .44;
    const move=distance>stop?1:0;
    const turn=shoulderTurn();
    return {fwd:move*Math.cos(turn),right:move*Math.sin(turn),sprint:!sprintSpent,crouch:false,
      yaw:angle+turn,lookYaw:angle+viewTurn(),pitch:myPitch+gaze.pitch};
  }
  const size = Math.hypot(fwd, right);
  const speed = Math.hypot(predState.vx, predState.vy);
  if (size) {
    fwd /= size;
    right /= size;
    // At low stamina a planted cut carries a little of the old momentum.
    const fatigue =
      (1 - THREE.MathUtils.smoothstep(predState.stam, 0.06, 0.54)) *
      THREE.MathUtils.smoothstep(speed, 1.2, 4) *
      (predState.jumpZ > 0.02 ? 0 : 0.32);
    if (fatigue > 0) {
      const s = Math.sin(myYaw),
        c = Math.cos(myYaw);
      fwd += (fatigue * (-s * predState.vx + c * predState.vy)) / speed;
      right += (fatigue * (c * predState.vx + s * predState.vy)) / speed;
      const norm = Math.hypot(fwd, right);
      fwd /= norm;
      right /= norm;
    }
  }
  const turn = shoulderTurn(),
    c = Math.cos(turn),
    s = Math.sin(turn);
  return {
    fwd: c * fwd - s * right,
    right: s * fwd + c * right,
    yaw: myYaw + turn,
    lookYaw: myYaw + viewTurn(),
    pitch: THREE.MathUtils.clamp(myPitch + gaze.pitch, -1.3, 1.3),
    sprint: !!(keys.ShiftLeft || keys.ShiftRight) && !sprintSpent,
    crouch: !!(keys.KeyC || keys.ControlLeft || keys.ControlRight)
  };
}

function getLocalCollisionObstacles(snap = curSnap) {
  const obs = [];
  if (!snap || !snap.e) return obs;
  for (let i = 0; i < snap.e.length; i++) {
    const e = snap.e[i];
    if (e[0] === mySlot) continue;
    obs.push({ x: e[1], y: e[2], jumpZ: e[9] || 0 });
  }
  return obs;
}

function stepLocalPrediction(dt) {
  if (!ws || !fpsState || fpsState.phase !== 'LIVE' || replayPlaying || mySlot === 'SPEC') return;
  if (predState.stam <= .068) sprintSpent = true;
  else if (predState.stam >= .3 && !(keys.ShiftLeft || keys.ShiftRight)) sprintSpent = false;
  const move = getLiveMoveInput();
  const inp = { ...move };
  for (const k of Object.keys(queuedActs)) {
    if (queuedActs[k]) { inp[k] = true; queuedActs[k] = false; }
  }
  const fw = curWM;
  const ly = fpsState.los * YM;
  const isOff = fpsState.slots.off.includes(mySlot);
  const holdingQb = (mySlot === 'QB' && curSnap && curSnap.b[0] === 0 && curSnap.b[1] === 0);
  const canScramble = (curSnap?.rm === 'yfl') ? !!curSnap?.qbrun : !!curSnap?.bc;
  const trig = E.stepHumanMovement(predState, inp, dt, fw, curEz, ly, holdingQb, isOff, mySlot === 'QB', canScramble);
  const obs = getLocalCollisionObstacles(curSnap);
  E.resolveLocalPlayerCollision(predState, obs, fw, curEz, ly, holdingQb, canScramble);
  if (trig.juked) jukeTilt = (inp.right !== 0 ? Math.sign(inp.right) : 1) * -0.09;

  pendingMoves.push({ seq: inputSeq + 1, dt, inp, holdingQb, isOff, canScramble });
  if (pendingMoves.length > 96) pendingMoves.shift();

  const decay = Math.exp(-18 * dt);
  camErrX *= decay; camErrY *= decay; camErrZ *= decay;
  predViewX = predState.x + camErrX;
  predViewY = predState.y + camErrY;
  predViewZ = Math.max(0, predState.jumpZ + camErrZ);

  const inAir = predState.jumpZ > 0.02;
  if (wasInAir && !inAir) landDip = -0.11;
  wasInAir = inAir;
  landDip *= Math.exp(-15 * dt);
  jukeTilt *= Math.exp(-12 * dt);
}

function reconcilePrediction(snap, ackMap) {
  if (!snap || mySlot === 'SPEC' || replayPlaying) return;
  const me = snap.e.find(e => e[0] === mySlot);
  if (!me) return;
  const oldVisX = predState.x + camErrX;
  const oldVisY = predState.y + camErrY;
  const oldVisZ = predState.jumpZ + camErrZ;

  const ackSeq = (ackMap && typeof ackMap[mySlot] === 'number') ? ackMap[mySlot] : 0;
  if (ackSeq > 0) {
    while (pendingMoves.length && pendingMoves[0].seq <= ackSeq) pendingMoves.shift();
  }

  const flags = me[7] || 0;
  const baseStg = (flags & 16) !== 0 ? Math.max(predState.stg, 0.22) : 0;

  if (fpsState?.phase !== 'LIVE') {
    predState.x = me[1]; predState.y = me[2]; predState.vx = me[3]; predState.vy = me[4];
    predState.stam = me[6]; predState.jumpZ = me[9] || 0; predState.jumpVz = me[10] || 0; predState.stg = baseStg;
    pendingMoves.length = 0;
    camErrX = 0; camErrY = 0; camErrZ = 0;
    predViewX = predState.x; predViewY = predState.y; predViewZ = predState.jumpZ;
    return;
  }

  // Replay unacknowledged moves on a scratch clone so cooldown timers never double-decrement
  const replaySt = {
    ...predState,
    x: me[1], y: me[2], vx: me[3], vy: me[4],
    stam: me[6], jumpZ: me[9] || 0, jumpVz: me[10] || 0, stg: baseStg
  };
  const fw = curWM, ly = fpsState.los * YM;
  const snapObs = getLocalCollisionObstacles(snap);
  for (let i = 0; i < pendingMoves.length; i++) {
    const m = pendingMoves[i];
    E.stepHumanMovement(replaySt, m.inp, m.dt, fw, curEz, ly, m.holdingQb, m.isOff, mySlot === 'QB', !!m.canScramble);
    E.resolveLocalPlayerCollision(replaySt, snapObs, fw, curEz, ly, m.holdingQb, !!m.canScramble);
  }
  predState.x = replaySt.x; predState.y = replaySt.y;
  predState.vx = replaySt.vx; predState.vy = replaySt.vy;
  predState.stam = replaySt.stam; predState.jumpZ = replaySt.jumpZ;
  predState.jumpVz = replaySt.jumpVz; predState.stg = replaySt.stg;

  const errDist = Math.hypot(predState.x - oldVisX, predState.y - oldVisY);
  if (errDist > 2.2) {
    camErrX = 0; camErrY = 0; camErrZ = 0;
  } else {
    camErrX = oldVisX - predState.x;
    camErrY = oldVisY - predState.y;
    camErrZ = oldVisZ - predState.jumpZ;
  }
  predViewX = predState.x + camErrX;
  predViewY = predState.y + camErrY;
  predViewZ = Math.max(0, predState.jumpZ + camErrZ);
}

// ===================== 2D HUDDLE & FILM ROOM INSTANCES =====================
const huddleBoard = new HuddleBoard($('huddleCanvas'), {
  onSelect: p => syncHuddleInspector(p),
  onCommit: payload => {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'SET_CUSTOM_PLAY', keepHuddle: true, ...payload }));
    }
  }
});
const filmCanvas = new FilmCanvas($('filmCanvas'));

function syncHuddleInspector(p) {
  const drawing = huddleBoard.mode === 'route';
  $('huddleSelHint').textContent = drawing
    ? p?.id==='QB' ? '点一个接球手，再点空地画路线' : '正在画 '+(p?.id || '')+' 的路线，点草地加一个转弯点'
    : p?.side === 'def' ? '拖动球员改变站位，在防守阵型里调整他的任务' : '拖动球员换位置，点「画路线」安排他怎么跑';
  $('huddleOverlay').classList.toggle('drawing',drawing);
  if (!p || p.side !== 'def' || fpsState?.blindDef) {
    $('hudDefInsp').style.display = 'none';
    return;
  }
  if (huddleBoard.viewSide !== 'def') selectBoardTab('def');
  $('hudDefInsp').style.display = 'block';
  $('inspTitle').textContent = `防守职责: ${p.id}`;
  $('inspRole').value = p.role;
  const offIds = fpsState?.slots.off.filter(id => id !== 'QB') || ['WR1', 'WR2', 'WR3', 'WR4', 'RB', 'C'];
  $('inspManT').innerHTML = offIds.map(id => `<option value="${id}" ${id === p.mt ? 'selected' : ''}>盯 ${id}</option>`).join('');
  $('inspManT').style.display = p.role === 'man' ? 'block' : 'none';
  $('rInspZr').value = p.zr || 8;
  $('vInspZr').textContent = (p.zr || 8).toFixed(1);
}

$('inspRole').onchange = e => huddleBoard.updateSelectedDef({ role: e.target.value });
$('inspManT').onchange = e => huddleBoard.updateSelectedDef({ mt: e.target.value });
$('rInspZr').oninput = e => { $('vInspZr').textContent = (+e.target.value).toFixed(1); };
$('rInspZr').onchange = e => huddleBoard.updateSelectedDef({ zr: +e.target.value });

// Populate Play / Def / Drill lists in Huddle
function initHuddleCatalog() {
  $('sDrill').innerHTML = Object.entries(E.DRILL_MODES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('hudPlayGrid').innerHTML = Object.entries(E.PLAY_NAMES).map(([k, v]) => `<button class="sm" data-play="${k}">${v.replace(/^[^\p{L}\p{N}]+/u,'')}</button>`).join('');
  $('hudDefGrid').innerHTML = Object.entries(E.DEF_NAMES).map(([k, v]) => `<button class="sm" data-def="${k}">${v.replace(/^[^\p{L}\p{N}]+/u,'')}</button>`).join('');

  $('hudPlayGrid').onclick = e => {
    const k = e.target.dataset?.play;
    if (k && ws) ws.send(JSON.stringify({ type: 'CONFIG', play: k, keepHuddle: true }));
  };
  $('hudDefGrid').onclick = e => {
    const k = e.target.dataset?.def;
    if (k && ws) ws.send(JSON.stringify({ type: 'CONFIG', def: k, keepHuddle: true }));
  };
}
initHuddleCatalog();

// ===================== OVERLAYS & UI SYNC =====================
const touchScreen=matchMedia('(pointer:coarse)');
// Assisted movement is opt-in, scoped to a solo practice. It uses ordinary
// movement inputs, never changes the room settings, and stops on release.
let runPointer = null,
  followPoint = null,
  routeIndex = 0,
  handAction = '',
  keyOverride = false;
function canGuideRun() {
  if(sandbox)return false;
  return (
    hasEnteredArena &&
    fpsState?.clientCount === 1 &&
    fpsState.mode === 'drill' &&
    fpsState.assistTier === 1 &&
    !myNoUi &&
    mySlot !== 'QB' &&
    mySlot !== 'SPEC' &&
    !filmModalOpen &&
    !fpsState.huddleOpen &&
    !document.pointerLockElement &&
    !$('settingsDrawer').classList.contains('show') &&
    $('slotDrawer').style.display !== 'block'
  );
}
function stopGuide() {
  runPointer = null;
  $('snapBtn').classList.remove('held');
}
function assistedAction() {
  if (!canGuideRun() || !handAction || fpsState.phase !== 'LIVE') return false;
  sendInput({ [handAction]: true });
  return true;
}
const followButton = $('snapBtn');
followButton.onpointerdown = (e) => {
  if (!canGuideRun() || e.button !== 0 || runPointer != null) return;
  e.preventDefault();
  if (fpsState.phase === 'PRE_SNAP') {
    routeIndex = 0;
    sendRoom({ type: 'HIKE' });
  } else if (fpsState.phase !== 'LIVE' || assistedAction()) return;
  runPointer = e.pointerId;
  followButton.setPointerCapture(runPointer);
  followButton.classList.add('held');
  sendInput();
};
followButton.onpointerup = (e) => {
  if (e.pointerId !== runPointer) return;
  stopGuide();
  if (!assistedAction()) sendInput();
};
followButton.onpointercancel = followButton.onlostpointercapture = (e) => {
  if (e.pointerId === runPointer) {
    stopGuide();
    sendInput();
  }
};
function followTarget(st, s, live) {
  const find = (id) => s.e.find((p) => p[0] === id);
  const me = find(mySlot);
  if (!me) return null;
  const x = me[1],
    y = me[2];
  const carrier = s.b[0] === 0 ? s.e[s.b[1]] : null;
  const pt = (px, py, tag, verb, action = '', h = 0.22) => ({ x: px, y: py, tag, verb, action, h });
  const player = (p, tag, verb, act) => ({ ...pt(p[1], p[2], tag, verb, act, 2.12), who: p[0] });
  const airborne = s.b[0] === 1;
  const distance = (p) => Math.hypot(p[1] - x, p[2] - y);
  if (carrier === me) return pt(x, (s.ir ? 0 : E.FLEN) * YM, '得分线', '向前冲');
  const landing = () =>
    pt(s.b[8], s.b[9], '接球点', '跑去接球', Math.max(0, s.b[10] - s.b[11]) < 0.39 ? 'catchAct' : '');
  if (st.slots.def.includes(mySlot) !== !!s.ir) {
    const duty = st.defLayout.find((d) => d.id === mySlot);
    if (airborne) {
      const dest = find(s.tg);
      if (dest) return player(dest, '追他', '追上他');
      return pt(s.b[8], s.b[9], '落点', '追球');
    }
    if (!carrier) return null;
    if (carrier[0] !== 'QB' || s.ir || duty?.role === 'blitz' || s.bc || carrier[2] >= st.los * YM) {
      const close = distance(carrier) <= 1.58;
      return player(carrier, close ? '拔旗！' : '追他', '追上他', close ? 'pullAct' : '');
    }
    if (duty?.role === 'man' && find(duty.mt)) {
      const p = find(duty.mt);
      return { ...player(p, '盯住他', '跟防'), y: Math.max(st.los * YM + 0.85, p[2] + 0.72) };
    }
    if (duty) return pt(duty.zx * YM, duty.zy * YM, '守这里', '去防区');
    return null;
  }
  if (airborne && s.tg === mySlot) return landing();
  if (airborne || carrier?.[0] !== 'QB') return null;
  const route = st.offLayout.offs.find((p) => p.id === mySlot)?.rt;
  if (st.offLayout.type === 'run' && mySlot === 'RB') return player(carrier, '去接球', '靠近队友');
  if (!route?.length) return pt(x, E.FLEN * YM, '', '跑位');
  if (!live) routeIndex = 0;
  while (live && routeIndex < route.length - 1) {
    const t = route[routeIndex];
    if (Math.hypot(x - t.x * YM, y - t.y * YM) > 0.98) break;
    routeIndex++;
  }
  const target = route[Math.min(routeIndex, route.length - 1)];
  return pt(target.x * YM, target.y * YM, '', '跑位');
}
function guideRun() {
  const marker = $('assignment'),
    st = fpsState,
    s = curSnap,
    can = canGuideRun();
  const live = st?.phase === 'LIVE';
  handAction = '';
  followPoint = null;
  if (runPointer != null && (!can || st?.phase === 'POST_PLAY')) stopGuide();
  if (live && !can && !$('drivePrompt').hidden) $('drivePrompt').hidden = true;
  if (
    !hasEnteredArena ||
    !s ||
    !st ||
    st.assistTier !== 1 ||
    st.huddleOpen ||
    filmModalOpen ||
    myNoUi ||
    mySlot === 'SPEC' ||
    mySlot === 'QB' ||
    st.phase === 'POST_PLAY'
  ) {
    marker.hidden = true;
    return;
  }
  const point = followTarget(st, s, live);
  followPoint = point;
  marker.hidden = !point?.tag;
  if (point?.tag) {
    const avatar = point.who && playerMeshes.get(point.who);
    if (avatar?.g.visible) {
      _vProj.copy(avatar.g.position);
      _vProj.y += point.h;
    } else _vProj.set(point.x - curWM * 0.5, point.h, -point.y);
    _vProj.project(camera);
    const behind = _vProj.z > 1,
      side = (behind ? -1 : 1) * _vProj.x;
    const out = behind || Math.abs(side) > 0.88;
    const x = out ? (side < 0 ? 57 : innerWidth - 57) : innerWidth * (1 + side) * 0.5;
    const y = out
      ? innerHeight * 0.41
      : Math.max(
          innerHeight <= 490 ? 63 : 95,
          Math.min(innerHeight * 0.63, innerHeight * (1 - _vProj.y) * 0.5),
        );
    const label = out ? (side < 0 ? '‹ ' + point.tag : point.tag + ' ›') : point.tag;
    if (marker.textContent !== label) marker.textContent = label;
    marker.classList.toggle('edge', out);
    marker.style.left = x + 'px';
    marker.style.top = y + 'px';
  }
  if (!can || !live) return;
  if (keyOverride && touchScreen.matches) $('touchPad').classList.remove('compactActions');
  const active = !!point && !keyOverride;
  $('drivePrompt').hidden = !active;
  if (!active) {
    if (!point) stopGuide();
    return;
  }
  $('liveCue').hidden = true;
  handAction = point.action;
  const act = handAction === 'pullAct' ? '拔旗' : handAction === 'catchAct' ? '接球' : '';
  const holding = runPointer != null;
  const t = act ? (holding ? '松手' : '点我') + act : holding ? '继续按住' : '按住' + point.verb;
  if (followButton.textContent !== t) followButton.textContent = t;
  followButton.classList.toggle('goNow', !!act);
  const cue = act ? '现在！' : holding ? '' : point.verb === '跑位' ? '跟着黄色箭头跑' : '';
  if ($('cue').textContent !== cue) $('cue').textContent = cue;
}

function readyHint(st,slot) {
  if(myNoUi)return '开球后隐藏提示，可在「更多」中恢复';
  if(slot==='SPEC')return '空位由 AI 接管，看看双方怎么跑';
  if(st.assistTier===3)return '';
  const touch=touchScreen.matches;
  if(canGuideRun()){
    if(st.slots.off.includes(slot)){
      if(st.offLayout.type==='run')return slot==='RB'?'靠近队友接过球，继续按住往前冲':'按住沿箭头跑，帮拿球的队友拉开防守';
      if(st.drill==='scrimmage'&&slot!==st.offLayout.tgt)return '沿箭头跑，帮队友引开防守';
      return '跟着箭头跑，看到「松手接球」就松开';
    }
    return st.defLayout.find(p=>p.id===slot)?.role==='blitz'?'跟着标记追人，靠近后松手拔旗':'跟着标记防守，靠近拿球的人后松手拔旗';
  }
  if(slot==='QB'){
    if(st.offLayout.type==='run')return touch?'靠近跑卫，点「交递」':'靠近跑卫，按 F 把球交给他';
    if(st.drill==='qb_read')return '开球后 1.5 秒内，点没人防的队友传球';
    if(st.drill==='look_off')return '拖动画面看另一侧，等半秒再传球';
    const key=quickKeys.indexOf(st.offLayout.tgt)+1;
    if(!key)return '开球后，找空位队友传球';
    return touch?'开球后，点队友头上的号码':'开球后，点号码传球，或按 '+key;
  }
  if(st.slots.off.includes(slot)){
    if(st.offLayout.type==='run'&&slot==='RB')return '靠近四分卫，接过球往前跑';
    return touch?'沿黄色箭头跑，球到身边点「接球」':'按 W 沿箭头跑，球到身边点左键接球';
  }
  const defender=st.defLayout.find(d=>d.id===slot);
  const duty=defender?.role==='blitz'?'冲向四分卫':defender?.role==='man'?'跟住 '+defender.mt:'守住防区';
  return duty+(touch?'，靠近持球人点「拔旗」':'，靠近持球人点左键拔旗');
}
function coachDuringPlay(){
  const st=fpsState,s=curSnap,el=$('liveCue');
  if(!s||!st||st.assistTier!==1||mySlot==='SPEC'||!hasEnteredArena||filmModalOpen||myNoUi||st.phase!=='LIVE'){
    if(!el.hidden)el.hidden=true;return;
  }
  const touch=touchScreen.matches;
  const locked=document.pointerLockElement===renderer.domElement;
  const carrier=s.b[0]===0?s.e[s.b[1]]?.[0]:null;
  const off=st.slots.off.includes(mySlot)!==!!s.ir;
  let text='';
  if(carrier===mySlot){
    if(isMyThrowEligible()){
      text=st.offLayout.type==='run'?(touch?'点「交递」给跑卫':'按 F 交给跑卫'):
        qbAimMode==='free'?(touch?'按住传球，松手出球':'按住左键瞄准，松开出球'):
        (touch?'点队友的号码传球':locked?'按 1–6 快传，或瞄准后点左键':'点队友头上的号码传球');
    }else text=touch?'朝端区跑，避开防守':'按住 Shift 冲向端区';
  }else if(off){
    if(mySlot!=='QB'||s.ir)text=s.b[0]===1&&s.tg===mySlot?(touch?'球来了，点接球':'球来了，点左键接球'):carrier==='QB'?(touch?'沿跑线找空位':'WASD 跑位，Shift 冲刺'):'';
  }else if(s.b[0]===1)text=touch?'点「抄截」抢球':'按右键抄截';
  else if(carrier)text=touch?'靠近持球人拔旗':'靠近持球人，点左键拔旗';
  if(el.textContent!==text)el.textContent=text;
  if(el.hidden===!!text)el.hidden=!text;
}

function updateVisibleOverlays() {
  if (!fpsState) return;
  const st = fpsState;
  solo.sync();
  const showJoin = !hasEnteredArena;
  const showFilm = hasEnteredArena && filmModalOpen && !filmPeeking3D && replayData.length > 0;
  const showPeek = hasEnteredArena && filmPeeking3D && replayData.length > 0;
  const showHuddle = hasEnteredArena && !filmModalOpen && st.huddleOpen && st.phase === 'PRE_SNAP';

  $('joinOverlay').classList.toggle('show', showJoin);
  $('filmOverlay').classList.toggle('show', showFilm);
  $('replayPeekBar').style.display = showPeek ? 'flex' : 'none';
  $('huddleOverlay').classList.toggle('show', showHuddle);

  if (showJoin&&ws?.readyState===1) field.sync(st,mySlot);
  if(lesson.active && st.phase==='LIVE')lesson.exit();
  if ((showJoin || showFilm || showHuddle || showPeek) && document.pointerLockElement) document.exitPointerLock();
  document.body.classList.toggle('playing',!showJoin && !showFilm && !showPeek && st.phase==='LIVE');
  $('lobbyBtn').disabled=st.phase==='LIVE';
  $('btnOpenHuddle').disabled=st.phase==='LIVE'||st.pendingXP;
  $('drivePrompt').hidden=showJoin||showFilm||showPeek||showHuddle||(st.phase!=='PRE_SNAP'&&!(st.phase==='LIVE'&&canGuideRun()&&runPointer!=null));
  document.body.classList.toggle('onField',!showJoin&&!showFilm&&!showHuddle&&!showPeek);
  document.body.classList.toggle('preparing',st.phase==='PRE_SNAP');
  document.body.classList.toggle('watching',mySlot==='SPEC');
  if(st.phase!=='PRE_SNAP'||showJoin||showFilm||showHuddle||showPeek)$('morePlay').open=false;
  if(st.phase!=='LIVE'){
    $('snapBtn').classList.remove('goNow');
    $('snapBtn').textContent=mySlot==='SPEC'?'开始观战':canGuideRun()?'按住开球':'开球';
  }
  if(st.phase==='PRE_SNAP'){keyOverride=false;routeIndex=0;}
  document.body.classList.toggle('canFollow',canGuideRun());
  document.body.classList.toggle('guidedSolo',st.mode==='drill' && st.assistTier===1 && st.clientCount===1 && mySlot!=='SPEC');
  const compact=st.drill==='scrimmage' && st.offLayout.type==='pass' && qbAimMode==='lock';
  $('touchPad').classList.toggle('compactActions',compact);
  $('cue').textContent=readyHint(st,mySlot);
  $('gameScore').hidden=st.mode!=='match';
  if (showHuddle) {
    huddleBoard.hydrateFromState(st);
    setTimeout(() => huddleBoard.render(), 0);
  }
  const canLock = mySlot!=='SPEC' && st.phase!=='POST_PLAY' && !showJoin && !showHuddle && !showFilm && !showPeek && $('slotDrawer').style.display !== 'block' && !$('settingsDrawer').classList.contains('show');
  const locked = document.pointerLockElement === renderer.domElement;
  document.body.classList.toggle('ptr-locked', locked);
  $('lockPrompt').style.display = (canLock && !locked && !postPlayGrace.active && !myNoUi) ? 'block' : 'none';
}

function notify(text, persistent=false) {
  clearTimeout(notify.timer);
  $('connection').textContent=text;
  $('connection').hidden=false;
  if(!persistent) notify.timer=setTimeout(()=>$('connection').hidden=true,2700);
}
function sendRoom(payload){
  if(ws?.readyState===1)ws.send(JSON.stringify(payload));
  else notify('正在重连球场，请稍后重试');
}
$('morePlay').addEventListener('click',e=>{if(e.target.closest('button'))$('morePlay').open=false;});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#morePlay'))$('morePlay').open=false;});
// Preview one formation at a time. The same buttons also power the full list.
const formationTips = {
  spot_bunch:'三名队友分开站成三角。找没人防的那个。',
  y_cross:'看中路的队友横切。等他跑过防守人，再传给他。',
  sail_trips:'三人在同一侧跑出不同深度，先看边线。',
  center_leak_drag:'中锋开球后横跑，找机会短传。',
  quick_out_smash:'靠边的队友向外切，观察防守人跟着谁。',
  stick_quick:'接球手转身就传，别让防守赶上。',
  rb_angle_cross:'跑卫先往外跑，再切回中路接球。',
  flood:'把接球手集中到一边，让防守顾不过来。',
  mesh:'两名队友迎面交叉。等他们分开，看谁甩掉了防守。',
  verts:'四个人一起往前冲，留意身后没人追的队友。',
  pa_slant:'先用跑球动作吸引防守，再找斜切的队友。',
  checkdown:'远处被封住时，把球传给近处的队友。',
  sweep:'把球交给跑卫，让他从边路绕过去。',
  double_qb:'留意第二个传球点，等防守移动后再出手。',
  user_custom:'看中路的防守人如何补位。点任意红队球员就能改他的任务。',
  iron_wall:'七个人一起防传球，留意短传空隙。',
  cover3_match:'三个人保护后场，有人跑进防区就跟上。',
  double_blitz:'两个人追四分卫，逼他早点出手。',
  bracket:'两人一起封住重点接球手，其他人补位。',
  cover2:'两人各守一半后场，盯住长传。',
  cover1:'各自盯住一人，留一人在后面补防。',
};
const formationGrid = () => $(huddleBoard.viewSide === 'def' ? 'hudDefGrid' : 'hudPlayGrid');
function refreshFormation() {
  if (!fpsState) return;
  const def = huddleBoard.viewSide === 'def';
  const key = def ? fpsState.def : fpsState.play;
  const custom = def ? fpsState.customDefName : fpsState.customOffName;
  const current = formationGrid().querySelector('.active');
  $('formationName').textContent = custom || current?.textContent || '自定义';
  $('formationTip').textContent = custom ? '拖动球员微调站位，满意后收进战术本。' : formationTips[key] || '';
  $('hudPlayGrid').hidden = def;
  $('hudDefGrid').hidden = !def;
}
function showCatalog(open) {
  $('playChooser').setAttribute('aria-expanded',String(open));
  $('playChooser').lastElementChild.textContent = open ? '收起阵型　⌃' : '全部阵型　⌄';
}
function selectBoardTab(side) {
  huddleBoard.viewSide = side;
  for(const b of $('playTabs').children)b.setAttribute('aria-pressed', String(b.dataset.side === side));
  showCatalog(false);
  refreshFormation();
  huddleBoard.render();
}
$('playTabs').onclick=e=>{
  const side = e.target.dataset.side;
  if (!side) return;
  if(side==='off' && huddleBoard.getSelected()?.side==='def') {
    huddleBoard.selectedId=huddleBoard.tgt;
    syncHuddleInspector(huddleBoard.getSelected());
  }
  selectBoardTab(side);
};
$('playChooser').onclick = () => showCatalog($('playChooser').getAttribute('aria-expanded') !== 'true');
for(const [id,step] of [['playPrev',-1],['playNext',1]]) $(id).onclick=()=>{
  const options=[...formationGrid().children];
  const current=options.findIndex(b=>b.classList.contains('active'));
  options[current===-1 ? 0 : (current+step+options.length)%options.length].click();
};
for (const id of ['hudPlayGrid','hudDefGrid']) $(id).addEventListener('click',e=>{
  if(e.target.closest('button'))showCatalog(false);
});
function selectFilmTab(panel) {
  $('filmOverlay').dataset.panel=panel;
  for(const b of $('filmTabs').children)b.setAttribute('aria-pressed',String(b.dataset.panel===panel));
  if(panel==='review'&&originalFilm)$('actualPlay').click();
}
$('filmTabs').onclick=e=>{if(e.target.dataset.panel)selectFilmTab(e.target.dataset.panel);};
let joiningRoom=false;
const field=initFieldUI({sandbox,
  sound:beep,
  config: options=>sendRoom({type:'CONFIG',...options}), claim:claimSlot, save:()=>huddleBoard.getPayload(),
  refresh:fetchInfo,sendPlan:plan=>sendRoom({type:'SET_CUSTOM_PLAY',keepHuddle:true,...plan}),warn:notify,
  enter:()=>enterField(false,true),changeRoom:()=>{
    if(ws?.readyState!==1){$('rooms').close();notify('尚未连接球场');return;}
    const room=$('inJoinRoom').value.trim().toUpperCase().slice(0,12)||'FIELD1';
    $('inJoinRoom').value=room;
    $('rooms').close();
    joiningRoom=!sandbox;
    persistPrefs();
    sendRoom({type:'JOIN',onField:false,room,name:$('inJoinName').value,preferredSlot:mySlot,fetchReplay:true,clientToken:myClientToken});
  }
});
function enterField(lock=true,fromLineup=false){
  if(!fpsState||!ws)return;
  hasEnteredArena=true;
  persistPrefs();
  document.activeElement?.blur();
  if(fromLineup&&fpsState.phase==='POST_PLAY'&&!fpsState.pendingXP&&fpsState.clientCount===1&&fpsState.mode==='drill'){
    sendRoom({type:'ENTER_3D'});
    goNextSamePlay();
    return;
  }
  if(fpsState.phase==='POST_PLAY') {
    showFinishedPlay({state:fpsState,result:fpsState.lastResult,grades:fpsState.lastGrades,replayFrames:replayData});
    return;
  }
  fpsState.huddleOpen=false;
  sendRoom({type:'ENTER_3D'});
  updateVisibleOverlays();
  solo.start();
  if(lock&&fpsState.phase==='LIVE'&&mySlot!=='SPEC')tryLockPointer();
}
function home(){
  followingSnap=false;
  if(fpsState?.phase==='LIVE')return;
  if(document.pointerLockElement)document.exitPointerLock();
  field.reset();stopFilmTimer();restoreFilm();clearGraceState();
  sendRoom({type:'PRESENCE',onField:false});
  // Viewing the last snap is read-only. A new practice starts from the lineup or the retry button.
  const keepReplay = soloPractice(fpsState, mySlot) && fpsState.replayId;
  if(!keepReplay&&fpsState.phase==='POST_PLAY'&&!fpsState.pendingXP&&fpsState.clientCount===1)sendRoom({type:'NEXT_SNAP'});
  replayPlaying=filmPeeking3D=filmModalOpen=hasEnteredArena=false;
  $('settingsDrawer').classList.remove('show');
  $('slotDrawer').style.display='none';
  $('inJoinRoom').value=fpsState.room;
  const latest=snapBuf.at(-1)?.snap;
  if(latest)curSnap=prevSnap=latest;
  syncAllUI();
}
$('resultHome').onclick=$('filmHome').onclick=$('boardHome').onclick=$('lobbyBtn').onclick=home;
$('btnQuickPlay3D').onclick=()=>{enterField();};
$('btnEnterHuddle').onclick=()=>{
  if(!fpsState||fpsState.phase==='LIVE'||fpsState.pendingXP)return;
  $('games').close();
  field.reset();
  hasEnteredArena=true;
  clearGraceState();
  sendRoom({type:'OPEN_HUDDLE'});
  updateVisibleOverlays();
};
$('snapBtn').onclick=()=>{
  if(!fpsState||fpsState.phase!=='PRE_SNAP')return;
  if(!canGuideRun()&&!touchScreen.matches&&mySlot!=='SPEC'&&(mySlot!=='QB'||fpsState.assistTier===3||qbAimMode==='free'))tryLockPointer();
  sendRoom({type:'HIKE'});
};

// Zero-UI Mode + Settings Drawer
let noUiToastTimer = null;
function applyNoUiMode(showToast = false) {
  document.body.classList.toggle('no-ui', myNoUi);
  if (showToast) {
    const el = $('noUiToast');
    el.textContent = myNoUi ? '已隐藏实战提示，按 H 恢复' : '已恢复实战提示';
    el.classList.add('show');
    if (noUiToastTimer) clearTimeout(noUiToastTimer);
    noUiToastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }
}
applyNoUiMode(false);

function syncSettingsUI() {
  $('rFov').value = myHFov;
  $('vFov').textContent = `${Math.round(myHFov)}°`;
  document.querySelectorAll('#fovPresets button').forEach(b => b.classList.toggle('active', Number(b.dataset.fov) === Math.round(myHFov)));
  $('rSens').value = mySens.toFixed(2);
  $('vSens').textContent = `${mySens.toFixed(2)}×`;
  $('chkShadows').checked = myShadows;
  $('chkTags').checked = myShowTags;
  $('chkInvY').checked = myInvertY;
  $('chkSfx').checked = !muted;
  $('titleSound').setAttribute('aria-pressed', String(!muted));
  $('chkNoUi').checked = myNoUi;
  $('chkFpHands').checked = myFpHands;
}
syncSettingsUI();
$('btnSettings').onclick = () => {
  const dr = $('settingsDrawer');
  const open = !dr.classList.contains('show');
  dr.classList.toggle('show', open);
  if (open && document.pointerLockElement) document.exitPointerLock();
  updateVisibleOverlays();
};
$('btnCloseSettings').onclick = () => {
  $('settingsDrawer').classList.remove('show');
  updateVisibleOverlays();
  if (mySlot !== 'SPEC' && hasEnteredArena && fpsState?.phase==='LIVE' && !filmModalOpen) tryLockPointer();
};
$('rFov').oninput = e => {
  myHFov = Math.max(85, Math.min(125, Number(e.target.value) || 118));
  applyCameraFov(myHFov); syncSettingsUI(); persistPrefs();
};
$('fovPresets').onclick = e => {
  const f = Number(e.target.dataset?.fov);
  if (!f) return;
  myHFov = f; applyCameraFov(myHFov); syncSettingsUI(); persistPrefs();
};
$('rSens').oninput = e => {
  mySens = Math.max(0.3, Math.min(2.5, Number(e.target.value) || 1.0));
  syncSettingsUI(); persistPrefs();
};
$('chkShadows').onchange = e => {
  myShadows = !!e.target.checked;
  renderer.shadowMap.enabled = myShadows;
  env.setShadowsEnabled(myShadows);
  persistPrefs();
};
$('chkTags').onchange = e => { myShowTags = !!e.target.checked; persistPrefs(); };
$('chkInvY').onchange = e => { myInvertY = !!e.target.checked; persistPrefs(); };
$('chkSfx').onchange = e => { muted = !e.target.checked; if(muted) silenceBreath(); syncSettingsUI(); persistPrefs(); };
$('titleSound').onclick = () => { $('chkSfx').click(); if(!muted)beep(780,.14); };
$('chkNoUi').onchange = e => { myNoUi = !!e.target.checked; applyNoUiMode(true); persistPrefs(); };
$('chkFpHands').onchange = e => { myFpHands = !!e.target.checked; persistPrefs(); };

for (const key of ['Quick','Book','Adv']) {
  $('tabHud'+key).onclick = () => {
    for(const section of ['Quick','Book','Adv']) {
      const active = key === section;
      $('tabHud'+section).classList.toggle('active',active);
      $('tabHud'+section).setAttribute('aria-pressed',String(active));
      $('hudTab'+section+'Pane').style.display = active ? 'flex' : 'none';
      $('hudTab'+section+'Pane').hidden = !active;
    }
    $('hudTab'+key+'Pane').parentElement.scrollTop=0;
  };
}

function scoresByTeam(st) {
  return st.possession==='B' ? [st.score.def,st.score.off] : [st.score.off,st.score.def];
}
function syncAllUI() {
  if (!fpsState) return;
  const st = fpsState;
  for(const link of document.querySelectorAll('a[href^="/lab"]')){
    link.href='/lab?'+new URLSearchParams({from3d:1,room:st.room,slot:mySlot});
  }
  curW = st.w || 30; curEz = st.ez || 12; curWM = curW * YM;
  env.updateFieldDims(curW, curEz);
  env.updateSunFocus(-(st.los * YM));

  // The server swaps the offense and defense totals at every change of possession.
  // The screen always keeps A on the left and B on the right.
  const [scoreA,scoreB] = scoresByTeam(st);
  $('hudScore').textContent = scoreA+' : '+scoreB;
  let sit = '';
  if (st.drill !== 'scrimmage') {
    const drillTitle = document.querySelector('[data-game="'+st.drill+'"] span')?.firstChild.textContent||st.drill;
    sit = `${drillTitle} 第${Math.min((st.drillStats?.rep || 0) + (st.phase === 'POST_PLAY' ? 0 : 1), st.drillStats?.total || 10)}/${st.drillStats?.total || 10}组`;
  } else {
    sit = st.mode === 'drill' ? `练习 · ${st.los} 码` : (st.isXP ? `${st.xpPts}分附加分` : `第 ${st.down}/4 档 · ${st.gotMid ? '达阵' : '过中线'}还差 ${Math.max(0,(st.gotMid?60:30)-st.los)} 码`);
  }
  const line=st.mode==='match'?sit:st.drill==='scrimmage'?'自由练习':sit;
  $('hudSit').textContent=(st.mode==='match'?st.possession+' 攻 · ':'')+line+(st.speed<1?' · '+st.speed+'×':'');
  $('rHudLos').disabled=st.mode==='match';
  env.updateScoreboard(scoreA, scoreB, sit);

  document.body.classList.toggle('isMatch',st.mode==='match');
  $('hudSlot').textContent = mySlot === 'SPEC' ? '观战' : (st.assistTier===1?position(mySlot):mySlot);
  document.body.classList.toggle('field-vision',st.assistTier === 3);

  // Host indicator in Huddle
  const isHost = (st.hostId && st.hostId === myClientId);
  $('huddleHostBadge').textContent = st.clientCount===1?'':isHost ? '👑 你是战术主控' : `👑 主控: ${st.hostName || '同学'}`;
  $('btnClaimHost').style.display = isHost ? 'none' : 'inline-block';
  huddleBoard.canEdit = true;

  // Huddle settings sync
  const ds = st.drillStats || { rep: 0, total: 10, wins: 0 };
  $('sDrill').value = st.drill || 'scrimmage';
  $('drillDesc').textContent = E.DRILL_MODES[st.drill]?.desc || '';
  $('drillProgressLbl').textContent = st.drill !== 'scrimmage' ? `完成 ${ds.rep}/${ds.total} · 达标 ${ds.wins}` : '自由模式';
  $('sHudMode').value = st.mode;
  $('sHudRoster').value = st.rosterPreset;
  $('sHudRules').value = st.rulesMode || 'yfl';
  $('rHudLos').value = st.los;
  $('vHudLos').textContent = st.los;
  $('chkBlindDef').checked = !!st.blindDef;
  $('hudOnlineCount').textContent = `${st.clientCount} 人在线`;

  document.querySelectorAll('#tierBtns button').forEach(b => b.classList.toggle('active', Number(b.dataset.tier) === st.assistTier));
  const tDescs = {
    1: '跑线看黄色箭头，传球看队友号码。',
    2: '开球前预览跑线，开球后只保留落点提示。',
    3: '根据球影和队友动作判断落点。'
  };
  $('tierDesc').textContent = tDescs[st.assistTier] || '';

  document.querySelectorAll('#hudPlayGrid button').forEach(b => b.classList.toggle('active', b.dataset.play === st.play && !st.customOffName));
  document.querySelectorAll('#hudDefGrid button').forEach(b => b.classList.toggle('active', b.dataset.def === st.def && !st.customDefName));

  refreshFormation();
  // Slot pickers (Huddle + Quick Drawer)
  const mkSlotBtn = id => {
    const occ = st.occupants[id];
    const busy = occ && id !== mySlot;
    const cls = id === mySlot ? 'primary sm' : (occ ? 'success sm' : 'sm');
    return `<button class="${cls}" data-claim="${escapeText(id)}" ${busy ? 'disabled' : ''}>${id}${occ ? '·' + escapeText(occ.slice(0, 4)) : ''}</button>`;
  };
  $('hudOffSlots').innerHTML = st.slots.off.map(mkSlotBtn).join('');
  $('hudDefSlots').innerHTML = st.slots.def.map(mkSlotBtn).join('');
  $('quickOffSlots').innerHTML = st.slots.off.map(mkSlotBtn).join('');
  $('quickDefSlots').innerHTML = st.slots.def.map(mkSlotBtn).join('');

  // QB Assist bar visibility (only QB & Tier 1 or 2)
  $('qbPassBar').style.display = (mySlot === 'QB' && st.phase !== 'POST_PLAY' && st.assistTier < 3) ? 'flex' : 'none';
  $('btnOpenFilm').style.display = ((replayData.length > 0 || st.replayId) && st.phase !== 'LIVE') ? '' : 'none';

  // Short role label above the stamina meter
  if (mySlot === 'QB') {
    $('hudRoleTitle').textContent = '四分卫 QB';
  } else if (st.slots.off.includes(mySlot)) {
    $('hudRoleTitle').textContent = (mySlot==='RB'?'跑卫 ':mySlot==='C'?'中锋 ':'外接手 ')+mySlot;
  } else if (st.slots.def.includes(mySlot)) {
    $('hudRoleTitle').textContent = `防守 ${mySlot}`;
  } else {
    $('hudRoleTitle').textContent = '观战视角';
  }

  updateTouchActions();
  updateVisibleOverlays();
}

function claimSlot(slot) {
  if (slot === mySlot) return;
  sendRoom({ type:'CLAIM_SLOT',slot });
}
$('huddleOverlay').addEventListener('click', e => { const s = e.target.dataset?.claim; if (s) claimSlot(s); });
$('slotDrawer').addEventListener('click', e => { const s = e.target.dataset?.claim; if (s) claimSlot(s); });

// Huddle UI bindings
$('boardZoom').onclick=()=>{
  huddleBoard.full=!huddleBoard.full;
  $('boardZoom').textContent=huddleBoard.full?'放大':'全场';
  huddleBoard.render();
};
$('hudToolDrag').onclick = () => { huddleBoard.setTool('drag'); $('hudToolDrag').classList.add('active'); $('hudToolRoute').classList.remove('active'); syncHuddleInspector(huddleBoard.getSelected()); };
$('hudToolRoute').onclick = () => { huddleBoard.setTool('route'); $('hudToolRoute').classList.add('active'); $('hudToolDrag').classList.remove('active'); syncHuddleInspector(huddleBoard.getSelected()); };
$('hudBtnUndo').onclick = () => huddleBoard.undoPoint();
$('hudBtnClear').onclick = () => huddleBoard.clearRoute();
$('chkBlindDef').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', blindDef: e.target.checked, keepHuddle: true }));
$('sDrill').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', drill: e.target.value, keepHuddle: true }));
$('sHudMode').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', mode: e.target.value, keepHuddle: true }));
$('sHudRoster').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', rosterPreset: e.target.value, keepHuddle: true }));
$('sHudRules').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', rulesMode: e.target.value, keepHuddle: true }));
$('rHudLos').oninput = e => { $('vHudLos').textContent = e.target.value; };
$('rHudLos').onchange = e => ws?.send(JSON.stringify({ type: 'CONFIG', los: +e.target.value, keepHuddle: true }));
$('tierBtns').onclick = e => { const t = Number(e.target.dataset?.tier); if (t) ws?.send(JSON.stringify({ type: 'CONFIG', assistTier: t, keepHuddle: true })); };
$('btnClaimHost').onclick = () => ws?.send(JSON.stringify({ type: 'CLAIM_HOST' }));
$('btnGo3DTop').onclick = () => {
  hasEnteredArena = true;
  ws?.send(JSON.stringify({ type: 'ENTER_3D' }));
  $('btnGo3DTop').blur();
};

// Top HUD & Slot Drawer buttons
function openFilmModalOnDemand() {
  if ((!replayData.length && !fpsState?.replayId) || fpsState?.phase === 'LIVE') return;
  clearGraceState();
  filmModalOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  openFilmRoom(fpsState?.lastResult, fpsState?.lastGrades);
  syncAllUI();
}
$('btnOpenHuddle').onclick = () => { if (fpsState?.phase !== 'LIVE') { filmModalOpen = false; ws?.send(JSON.stringify({ type: 'OPEN_HUDDLE' })); } };
$('btnOpenFilm').onclick = openFilmModalOnDemand;
$('btnToggleSlots').onclick = () => {
  const sd = $('slotDrawer');
  const open = sd.style.display !== 'block';
  sd.style.display = open ? 'block' : 'none';
  if (open && document.pointerLockElement) document.exitPointerLock();
  updateVisibleOverlays();
};
$('btnCloseSlots').onclick = () => {
  $('slotDrawer').style.display = 'none';
  updateVisibleOverlays();
  if (mySlot !== 'SPEC' && hasEnteredArena && fpsState?.phase==='LIVE' && !filmModalOpen) tryLockPointer();
};
$('btnQuickSpec').onclick = () => claimSlot('SPEC');
$('btnQuickSwap').onclick = () => ws?.send(JSON.stringify({ type: 'SWAP_TEAMS' }));
$('btnQuickHike').onclick = () => { $('slotDrawer').style.display = 'none'; ws?.send(JSON.stringify({ type: 'HIKE' })); };

// ===================== WEBSOCKET CONNECTION =====================
function persistPrefs() {
  if(sandbox)return;
  try {
    const nm = $('inJoinName').value.trim() || '同学';
    localStorage.setItem('flag3d_name', nm);
    localStorage.setItem('flag3d_mute',muted?'1':'0');
    if (desiredSlot) localStorage.setItem('flag3d_slot', desiredSlot);
    localStorage.setItem('flag3d_hfov', String(Math.round(myHFov)));
    localStorage.setItem('flag3d_sens', mySens.toFixed(2));
    localStorage.setItem('flag3d_invy', myInvertY ? '1' : '0');
    localStorage.setItem('flag3d_shadows', myShadows ? '1' : '0');
    localStorage.setItem('flag3d_tags', myShowTags ? '1' : '0');
    localStorage.setItem('flag3d_noui', myNoUi ? '1' : '0');
    localStorage.setItem('flag3d_fphands', myFpHands ? '1' : '0');
  } catch (_) {}
}

let baseLoft = 0, snapAnimEnd = 0, whooshPlayedThisThrow = false;
let snapOriginPos = { x: 13.7, y: 18.0 };
const postPlayGrace = {
  active: false, startAt: 0, dur: 2400, waitingXp: false,
  result: null, grades: null,
  ballActive: false, bx: 13.7, by: 20, bz: 0.4, bvx: 0, bvy: 0, bvz: 0, bounces: 0,
  flagDrop: null
};

function clearGraceState() {
  review.clear();
  postPlayGrace.active = false;
  postPlayGrace.waitingXp = false;
  postPlayGrace.ballActive = false;
  postPlayGrace.flagDrop = null;
  droppedFlagMesh.visible = false;
  $('bannerXpBtns').style.display = 'none';
  $('bannerBarTrack').style.display = '';
  $('playBanner').classList.remove('show');
  for (const av of playerMeshes.values()) av.flagR.visible = true;
}

function finishPostPlayGrace(action = 'next') {
  if (!postPlayGrace.active && action !== 'next') return;
  const res = postPlayGrace.result;
  const gr = postPlayGrace.grades;
  clearGraceState();
  if (action === 'next') {
    goNextSamePlay();
  } else {
    filmModalOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    openFilmRoom(res, gr);
    syncAllUI();
  }
}

$('btnBannerNext').onclick = () => {
  finishPostPlayGrace('next');
};
$('btnBannerFilm').onclick = () => finishPostPlayGrace('film');
$('btnBannerXp1').onclick = () => {
  clearGraceState(); filmModalOpen = false;
  ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: 1 }));
};
$('btnBannerXp2').onclick = () => {
  clearGraceState(); filmModalOpen = false;
  ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: 2 }));
};

let reconnectDelay = 350;
function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = sandbox ? practiceRoom() : new WebSocket(`${proto}//${location.host}/ws3d`);
  socket.onopen = () => {
    ws = socket;
    $('connection').hidden=true;
    $('joinConnPill').textContent = '🟢 已连接 3D 主机';
    $('joinConnPill').className = 'pill gn';
    ws.send(JSON.stringify({
      type: 'JOIN',onField:hasEnteredArena,
      room: fpsState?.room || $('inJoinRoom').value,
      name: $('inJoinName').value,
      preferredSlot: fpsState ? mySlot : desiredSlot,
      fetchReplay: true, clientToken: myClientToken
    }));
  };
  socket.onclose = ev => {
    ws = null;
    joiningRoom=false;
    field.resetRequest();
    myClientId = null;
    pendingMoves.length = 0;
    pendingCorrection = null;
    charging = false;
    for (const k of Object.keys(queuedActs)) queuedActs[k] = false;
    if(lesson.active)lesson.exit();
    if(solo.active)solo.close();
    review.clear();followingSnap=false;
    const replaced = ev.code === 4001;
    stopGuide();
    $('joinConnPill').textContent = replaced ? '此位置已在另一页打开' : '连接中断，正在重连…';
    $('joinConnPill').className = 'pill warn';
    $('btnQuickPlay3D').disabled=true;
    if(document.pointerLockElement)document.exitPointerLock();
    notify($('joinConnPill').textContent+(replaced?'，刷新可重新加入':''),true);
    if (!replaced) {
      setTimeout(connectWs, reconnectDelay + Math.random() * 160);
      reconnectDelay = Math.min(6000, reconnectDelay * 2);
    }
  };
  socket.onmessage = ev => {
    let msg; try { msg = JSON.parse(ev.data); } catch (_) { return; }
    if (msg.type === 'FPS_WELCOME') {
      followingSnap=false;playSlot=null;
      const keepLook = fpsState?.room === msg.state.room && fpsState.phase === 'LIVE' &&
        msg.state.phase === 'LIVE' && fpsState.snapNum === msg.state.snapNum && mySlot === msg.slot;
      restoreFilm();
      if (fpsState?.room !== msg.state.room || fpsState?.replayId !== msg.state.replayId) replayData = [];
      stopFilmTimer();
      filmModalOpen = filmPeeking3D = replayPlaying = false;
      clearGraceState();
      reconnectDelay = 350;
      myClientId = msg.clientId;
      mySlot = msg.slot;
      fpsState = msg.state;
      $('inJoinRoom').value=fpsState.room;
      if(networkInfo)renderServerNetworkInfo(networkInfo);
      const url=new URL(location.href);
      url.searchParams.set('room',fpsState.room);url.searchParams.delete('name');url.searchParams.delete('slot');url.searchParams.delete('from2d');
      const lessonRequested=url.searchParams.get('learn')==='1';
      url.searchParams.delete('learn');
      history.replaceState(null,'',url);
      if(fpsState.phase==='LIVE') playSlot=mySlot;
      if (msg.snap) {
        const now = performance.now();
        bufferSnapshot(msg.snap, now, true);
        prevSnap = msg.snap; curSnap = msg.snap; lastSnapTime = now; resetPredictionFromSnap();
      }
      persistPrefs();
      if (!keepLook) resetCameraToSlot();
      if (fpsState.phase === 'POST_PLAY' && fpsState.lastResult) {
        showFinishedPlay({ state: fpsState, result: fpsState.lastResult, grades: fpsState.lastGrades, replayFrames: replayData });
      } else {
        syncAllUI();
      }
      rebuildARGuides(fpsState);
      if(joiningRoom){ joiningRoom=false; field.pickRoom(); }
      else if(sandbox)startUnit(unit.id);
      else if(lessonRequested&&!fpsState.pendingXP)lesson.start();
      else if(/^group[0-4]$/.test(urlParams.get('learn')))academy.open(+urlParams.get('learn').slice(-1));
      urlParams.delete('learn');
    } else if (msg.type === 'FPS_SLOT_SET') {
      mySlot = msg.slot;
      if (msg.explicit) { desiredSlot = msg.slot; persistPrefs(); }
      resetCameraToSlot();
      resetPredictionFromSnap();
      syncAllUI();
      rebuildARGuides(fpsState);
    } else if (msg.type === 'FPS_STATE') {
      const prevPhase = fpsState?.phase;
      if (fpsState?.replayId !== msg.replayId) {restoreFilm();replayData = [];}
      fpsState = msg;
      if (msg.phase === 'PRE_SNAP' && (prevPhase !== 'PRE_SNAP' || (msg.huddleOpen && filmModalOpen))) {
        stopFilmTimer();restoreFilm();
        replayPlaying = false; filmPeeking3D = false; filmModalOpen = false; charging = false; lockedFreeSpot = null; lockedTargetId = null; ballWasInAir = false;
        clearGraceState();
        ballTrail.reset();
        snapBuf.length = 0;
        sfx.whistle();
        resetCameraToSlot();
        resetPredictionFromSnap();
      }
      if (msg.phase === 'LIVE' && prevPhase !== 'LIVE') {
        playSlot=mySlot;
        seenEvs.clear();
        $('hudEvents').replaceChildren();
        stopFilmTimer(); restoreFilm(); replayPlaying = false; filmPeeking3D = false;
        filmModalOpen = false; charging = false; lockedFreeSpot = null; lockedTargetId = null; ballWasInAir = false;
        clearGraceState();
        ballTrail.reset();
        snapBuf.length = 0;
        const cEnt = curSnap?.e?.find(e => e[0] === 'C');
        snapOriginPos = cEnt ? { x: cEnt[1], y: cEnt[2] } : { x: curWM * 0.5, y: (msg.los || 20) * YM };
        snapAnimEnd = performance.now() + 220;
        sfx.hike();
        $('slotDrawer').style.display = 'none';
        $('settingsDrawer').classList.remove('show');
        resetPredictionFromSnap();
      }
      const arSig = JSON.stringify([msg.los, msg.w, msg.ez, msg.play, msg.def, msg.customOffName, msg.customDefName, msg.assistTier, msg.blindDef, mySlot, msg.offLayout?.tgt, msg.offLayout?.offs, msg.defLayout]);
      if (arSig !== lastArSig) { lastArSig = arSig; rebuildARGuides(msg); }
      syncAllUI();
      if(followingSnap&&msg.phase==='PRE_SNAP'){
        followingSnap=false;
        solo.start();
      }
    } else if (msg.type === 'FPS_SNAP') {
      if (!replayPlaying) {
        const now = performance.now();
        bufferSnapshot(msg.snap, now, msg.preSnap);
        prevSnap = curSnap || msg.snap;
        curSnap = msg.snap;
        lastSnapTime = now;
        if (msg.preSnap) {resetPredictionFromSnap();lastAimKey='';}
        else pendingCorrection = { snap: curSnap, ack: msg.ack };
        handleSnapEvents(curSnap.ev);
        if (curSnap.b[0] === 1 && !ballWasInAir) {
          ballWasInAir = true;
          whooshPlayedThisThrow = false;
          ballTrail.reset();
          if (!myNoUi && fpsState?.assistTier < 3 && mySlot !== 'QB' && fpsState.slots.off.includes(mySlot)) sfx.ballAir();
        } else if (curSnap.b[0] === 0 && ballWasInAir) {
          ballWasInAir = false;
          whooshPlayedThisThrow = false;
          ballTrail.reset();
        }
      }
    } else if (msg.type === 'FPS_PLAY_END') {
      if(!sandbox&&hasEnteredArena) archivePlay(msg.state,playSlot||mySlot);
      showFinishedPlay(msg);
    } else if (msg.type === 'FPS_ERROR') {
      field.modeError(msg.text);
    }
  };
}

let playSlot=null;
function showFinishedPlay(msg) {
  restoreFilm();
  if (document.pointerLockElement) document.exitPointerLock();

  $('btnBannerNext').hidden=!!msg.state.pendingXP;
  pendingCorrection = null;
  fpsState = msg.state;
  charging = false; lockedFreeSpot = null; lockedTargetId = null;
  $('chargeWrap').style.display = 'none'; $('chargeTierLbl').style.display = 'none';
  replayData = msg.replayFrames || [];
  const out = msg.result?.out;
  if (out === 'TD' || out === 'PICK6') sfx.td();
  else if (out === 'FLAG' || out === 'SACK') sfx.flag();
  else if (out === 'INT') sfx.whistle();
  else sfx.whistle();

  postPlayGrace.active = true;
  postPlayGrace.startAt = performance.now();
  postPlayGrace.waitingXp = !!fpsState?.pendingXP;
  postPlayGrace.result = msg.result;
  postPlayGrace.grades = msg.grades;
  postPlayGrace.ballActive = false;
  postPlayGrace.flagDrop = null;

  const b = curSnap?.b;
  if (b && out === 'INC') {
    postPlayGrace.ballActive = true;
    postPlayGrace.bx = b[2]; postPlayGrace.by = b[3]; postPlayGrace.bz = Math.max(0.18, b[4]);
    postPlayGrace.bounces = 0;
    if (msg.result?.txt?.includes('拍') || msg.result?.txt?.includes('弹飞') || msg.result?.txt?.includes('脱手')) {
      postPlayGrace.bvx = b[5] * 0.25 + (Math.random() - 0.5) * 4.2;
      postPlayGrace.bvy = -b[6] * 0.25 + (Math.random() - 0.5) * 2.5;
      postPlayGrace.bvz = 2.6;
    } else {
      postPlayGrace.bvx = b[5] * 0.58;
      postPlayGrace.bvy = b[6] * 0.58;
      postPlayGrace.bvz = Math.min(-0.6, b[7] * 0.55);
    }
  }
  if (b && (out === 'FLAG' || out === 'SACK')) {
    const carIdx = b[1] >= 0 ? b[1] : 0;
    const carE = curSnap?.e?.[carIdx];
    if (carE) {
      const avCar = playerMeshes.get(carE[0]);
      if (avCar) avCar.flagR.visible = false;
      postPlayGrace.flagDrop = { x: carE[1] + 0.22, y: carE[2], z: 0.85, vx: carE[3] * 0.35 + 1.1, vy: carE[4] * 0.35 - 0.5, vz: 1.8, rot: 0 };
    }
  }

  const outcome=msg.result, offense=outcome.start?.slots?.off||fpsState.slots.off;
  const defender=(playSlot||mySlot)!=='SPEC'&&!offense.includes(playSlot||mySlot);
  const caught=outcome.caughtBy&&['FLAG','OOB'].includes(out);
  const titles={TD:'达阵！',PICK6:'抄截回攻达阵！',INT:defender?'抄截成功！':'传球被抄截',SACK:defender?'擒杀成功！':'被擒杀了',FLAG:defender?'成功拔旗！':'腰旗被拔下了',OOB:'跑出边线',INC:defender?'守住了！':'这球没接住'};
  let title=caught&&!defender?'接住了！':titles[out]||'本档结束';
  let detail=outcome.summary||outcome.txt||'';
  if(caught)detail=outcome.caughtBy+' 接球后'+(out==='OOB'?'跑出边线':'被拔旗');
  if(out==='TD')detail='攻方成功冲进端区';
  if(!defender&&playSlot==='QB'&&['INC','INT','SACK'].includes(out)){
    const win=msg.grades?.bestMissedWindow;
    const number=win?quickKeys.indexOf(win.id)+1:0;
    if(number)detail='第 '+win.t.toFixed(2)+' 秒，'+number+' 号队友有空位。回放里可以试试。';
    else if(out==='SACK')detail='下次试着早点出手，先看近处的队友。';
    else if(out==='INT')detail='下次留意传球路线上有没有防守人。';
    else if(/脱手|背弹|没回头|背身/.test(detail))detail='接球手没能拿稳，试试换个时机。';
  }
  if(fpsState.assistTier===1 && fpsState.mode==='drill' && (playSlot||mySlot)!=='SPEC'){
    const id=playSlot||mySlot;
    if(defender){
      const ownFlag=outcome.txt.includes('被 '+id+' ');
      if((out==='FLAG'||out==='SACK')&&outcome.txt.includes('被 ')){
        title=ownFlag?'你拔到了！':'队友拔到了！';
        detail=out==='SACK'?'对手还没传出球，就被拔掉了旗。':'腰旗被拔下的地方，就是这次进攻的终点。';
      }else if(out==='TD'){
        title='对手得分了';
        detail='球一传出，就跟着「追他」标记去找接球人。';
      }else if(out==='INT'){
        title=outcome.txt.includes('被 '+id+' ')?'你抢到球了！':'队友抢到球了！';
        detail='防守方接到了对手的传球，这叫抄截。';
      }else if(out==='INC')detail='对手没能把球传成，这次进攻结束。';
    }else if(id!=='QB'&&out==='INT'){
      title='对手抢到了球';detail='防守人接走了传球，这次进攻结束。';
    }else if(id!=='QB'&&outcome.caughtBy&&outcome.caughtBy!==id&&out!=='TD'){
      title='队友接到了';
      detail='想自己接球？在「专项挑战」里选「跑线接球」。';
    }else if(id!=='QB'&&out==='INC'&&outcome.target===id){
      title='差一点！';detail='沿箭头跑位，看到接球提示再出手。';
    }else if(caught)detail=(outcome.caughtBy===id?'你':'队友')+'接球后'+(out==='OOB'?'跑出了边线。':'被对手拔掉了旗。');
    else if(out==='TD')detail='带球越过得分线，进攻成功。';
    else if(out==='SACK'&&id==='QB'){title='出手前被拔旗了';}
  }
  if(outcome.passed!=null){
    const ds=fpsState.drillStats;
    $('progressText').textContent='第 '+ds.rep+' / '+ds.total+' 档　已达标 '+ds.wins+' 次';
    title=outcome.passed?'挑战成功！':title;
    if(!outcome.passed&&fpsState.drill==='qb_read'&&msg.grades.qbTime>1.5)
      detail='出手慢了 '+(msg.grades.qbTime-1.5).toFixed(2)+' 秒，下次再快一点。';
    if(!outcome.passed&&fpsState.drill==='look_off')detail='先看向另一侧至少 0.45 秒，再传给目标队友。';
    if(!outcome.passed&&fpsState.drill==='wr_academy'&&caught)detail=outcome.caughtBy===playSlot?'接到了！试着把推进距离拉到 4 码。':'这球由队友接到。下一档试着跑出空位。';
    if(!outcome.passed&&fpsState.drill==='def_pursuit'&&out!=='TD')detail='下次再靠近一点，把推进限制在 4 码以内。';
  }
  if(!defender&&fpsState.mode==='drill'&&fpsState.assistTier===1&&out==='INC'){
    if(outcome.failure==='PBU'){
      title='对手拍掉了球';
      detail=(playSlot||mySlot)==='QB'?'下次找身边没有红队球员的队友。':'防守人贴得很近，试着换个方向甩开他。';
    }else if(outcome.failure==='OOB')detail='球或球员出了边线，试着往场内靠一点。';
    else if(outcome.failure==='SACK'){title='传球超时了';detail='要在 7 秒内把球传出去。';}
    else if(outcome.failure==='BAD_HANDOFF'){title='没能交接球';detail='传球手和跑卫需要先靠近。';}
    else if(outcome.failure==='MISS'&&outcome.target===(playSlot||mySlot))detail='球落在了身旁，下一次往「接球点」靠近。';
    else if((playSlot||mySlot)!=='QB'&&outcome.target&&outcome.target!==(playSlot||mySlot)){
      title='队友没接住';detail='这球传给了另一名队友。想接球可以选「跑线接球」。';
    }
  }
  const match = fpsState.mode==='match';
  if (match) {
    const [a,b] = scoresByTeam(fpsState);
    $('progressText').textContent = 'A 队　'+a+' ︰ '+b+'　B 队';
    const start = outcome.start;
    const changed = start?.possession && start.possession!==fpsState.possession;
    if(fpsState.pendingXP) title='达阵！ +6 分';
    else if(changed) {
      if(/附加分/.test(outcome.summary)) title=out==='TD'?'附加分成功！':'附加分没进';
      detail='攻守交换，接下来由 '+fpsState.possession+' 队进攻。';
    } else if(start?.los<30 && fpsState.los>=30 && fpsState.gotMid){
      detail='冲过中线了！再用四次机会冲进端区。';
    } else if(!['PEN_OFF','PEN_DEF'].includes(out)){
      detail='还有 '+Math.max(0,5-fpsState.down)+' 次机会，向前 '+Math.max(0,(fpsState.gotMid?60:30)-fpsState.los)+' 码就能'+(fpsState.gotMid?'达阵。':'过中线。');
    }
  }
  $('progressText').hidden=!match&&outcome.passed==null;
  const good = defender ? ['INT','SACK','FLAG','PICK6'].includes(out) : ['TD','FLAG','OOB'].includes(out) && outcome.yds>0;
  const gain = !defender && outcome.yds>0 && !fpsState.pendingXP && ['FLAG','OOB'].includes(out) && outcome.passed==null;
  $('playBanner').classList.toggle('madePlay',outcome.passed ?? good);
  $('bannerTitle').textContent=title+(gain?'  +'+outcome.yds+' 码':'');
  $('bannerSub').textContent=postPlayGrace.waitingXp?'再进一次端区可以加分。选一个起跑距离。':detail;
  const receiver=playSlot||mySlot;
  if(fpsState.clientCount===1 && fpsState.mode==='drill' && fpsState.drill==='scrimmage' &&
      fpsState.assistTier===1 && quickKeys.includes(receiver) && mySlot===receiver &&
      outcome.target && outcome.target!==receiver && outcome.caughtBy!==receiver &&
      fpsState.offLayout.type==='pass' && !postPlayGrace.waitingXp){
    const switchDrill=document.createElement('button');
    switchDrill.id='practiceCatches';
    switchDrill.textContent='练接球，让队友传给我 →';
    switchDrill.onclick=()=>{
      if(fpsState.clientCount!==1||fpsState.phase!=='POST_PLAY'||mySlot!==receiver){
        notify('房间或位置已经变化，请从首页切换练习');return;
      }
      sendRoom({type:'CONFIG',drill:'wr_academy',huddleOpen:false});
      sendRoom({type:'ENTER_3D'});
    };
    $('bannerSub').textContent='这球传给了另一名队友。';
    $('bannerSub').append(switchDrill);
  }
  $('bannerXpBtns').style.display=postPlayGrace.waitingXp?'flex':'none';
  $('btnBannerNext').textContent=match?'下一档':'再来一球';
  $('btnBannerFilm').textContent='看回放';
  $('resultHome').hidden=postPlayGrace.waitingXp;
  if(outcome.passed!=null&&fpsState.drillStats.rep===fpsState.drillStats.total)$('btnBannerNext').textContent='再练一组';
  $('playBanner').classList.add('show');
  syncAllUI();
  review.start(msg.state,msg.result,playSlot||mySlot);
}

const seenEvs = new Set();
function handleSnapEvents(evs) {
  if (!evs) return;
  for (const v of evs) {
    const k = v.t + '@' + v.x;
    if (!seenEvs.has(k)) {
      seenEvs.add(k);
      if (v.t.includes('出手')) sfx.throw();
      if (v.t.includes('接球')) sfx.catch();
      if (v.t.includes('拔旗') || v.t.includes('SACK')) sfx.flag();
      if(fpsState?.assistTier!==1||fpsState.mode!=='drill'||fpsState.clientCount!==1||mySlot==='SPEC')toastEvent(v.t, v.c);
    }
  }
  if (seenEvs.size > 40) seenEvs.clear();
}
function toastEvent(txt, col = '#38bdf8') {
  const el = document.createElement('div');
  el.className = 'ev-toast'; el.style.borderLeftColor = col; el.textContent = txt;
  $('hudEvents').prepend(el);
  setTimeout(() => el.remove(), 2500);
}

// ===================== FILM ROOM LOGIC (ALL-22 + MULTI-POV 3D) =====================
let filmTimer = null;
function stopFilmTimer() { if (filmTimer) { clearInterval(filmTimer); filmTimer = null; } }

let loadingFilm = null;
let originalFilm = null, filmSession = 0;
function restoreFilm(){
  if(originalFilm) replayData=originalFilm;
  originalFilm=null;
  filmSession++;
  $('tryPass').hidden=true;
  $('compare').hidden=true;
  $('filmOverlay').classList.remove('trial');
}
async function setupComparison(res,grades){
  const session=++filmSession;
  $('tryPass').hidden=true;
  $('compare').hidden=true;
  if (!res?.canCompare || !fpsState.replayId) return;
  const params=new URLSearchParams({room:fpsState.room,id:fpsState.replayId,trial:1});
  let trial=practiceTrial;
  if(!trial)try{
    const response=await fetch('/api/3d/replay?'+params);
    if(!response.ok)return;
    trial=await response.json();
  }catch{return;}
  if (!trial || session!==filmSession || !filmModalOpen) return;
  const source=replayData;
  const time=$('choiceTime'),output=$('alternative');
  time.max=grades.qbTime;
  time.value=grades.qbTime;
  $('choiceLabel').textContent=grades.qbTime.toFixed(2)+' s';
  $('lob').checked=false;
  $('tryPass').hidden=false;
  $('compare').hidden=false;
  const original='原球 · '+(res.target||'自由传球')+'  '+grades.qbTime.toFixed(2)+' s  /  '+res.yds+' 码';
  output.textContent=original;
  function replaceClip(alt,t){
    stopFilmTimer();
    originalFilm=alt?source:null;
    replayData=alt?alt.frames:source;
    $('filmOverlay').classList.toggle('trial',!!alt);
    $('btnFilmPlayPause').textContent='▶ 播放';
    $('rFilmScrub').max=$('peekScrub').max=replayData.length-1;
    const insight=alt?{qbTime:alt.time}:grades;
    filmCanvas.load(res.start,replayData,insight);
    chapters($('milestones'),replayData,insight,i=>{
      stopFilmTimer();$('btnFilmPlayPause').textContent='▶ 继续';setFilmFrame(i);
    });
    setFilmFrame(Math.round(t/E.DT));
    if(!alt)output.textContent=original;
  }
  time.oninput=()=>{
    $('choiceLabel').textContent=(+time.value).toFixed(2)+' s';
    replaceClip(null,+time.value);
  };
  $('actualPlay').onclick=()=>{
    time.value=grades.qbTime;
    time.oninput();
    setFilmFrame(Math.max(0,replayIdx-20));
    startFilmPlayback();
  };
  $('options').replaceChildren(...quickKeys.map(id=>{
    const button=document.createElement('button');
    button.textContent=id;
    button.onclick=()=>{
      const at=+time.value;
      const alt=E.comparePass(trial,at,id,$('lob').checked);
      if(alt.time==null){output.textContent='该时刻无法出手，试试更早的时间。';return;}
      replaceClip(alt,Math.max(0,at-.4));
      output.textContent=original+'\n试传 · '+id+'  '+at.toFixed(2)+' s  /  '+alt.text;
      startFilmPlayback();
    };
    return button;
  }));
  // The coaching note leads directly to a playable alternative.
  const opening=grades?.bestMissedWindow;
  const target=opening?quickKeys.indexOf(opening.id):-1;
  if(target>=0){
    const test=document.createElement('button');
    test.id='tryWindow';test.textContent='试传给 '+opening.id+'  →';
    test.onclick=()=>{
      selectFilmTab('compare');
      time.value=opening.t;time.oninput();$('lob').checked=false;
      $('options').children[target].click();
    };
    $('filmMissedWindow').append(test);
  }
}
async function openFilmRoom(res, grades) {
  restoreFilm();
  if (!replayData.length) {
    const id = fpsState?.replayId;
    if (!id || loadingFilm === id) return;
    loadingFilm = id;
    toastEvent('正在载入本档回放…', '#38bdf8');
    try {
      const params = new URLSearchParams({ room: fpsState.room, id });
      const response = await fetch('/api/3d/replay?' + params);
      if (!response.ok) throw new Error('film unavailable');
      const frames = await response.json();
      if (fpsState.replayId !== id || !filmModalOpen || fpsState.phase === 'LIVE') return;
      replayData = frames;
    } catch {
      if (fpsState.replayId === id && filmModalOpen) {
        filmModalOpen = false;
        toastEvent('回放载入失败，点击复盘可重试', '#fb923c');
      }
      return;
    } finally {
      if (loadingFilm === id) loadingFilm = null;
    }
  }
  filmPeeking3D = false;
  replayPov = 'ALL22';
  replaySpeed = 0.5;
  replayPlaying = false;
  filmCanvas.load(res?.start||fpsState, replayData, grades);
  selectFilmTab('review');

  $('originalGrades').open = false;
  $('filmMetrics').innerHTML=metrics(res,grades,playSlot||mySlot);
  chapters($('milestones'),replayData,grades,i=>{
    stopFilmTimer();
    $('btnFilmPlayPause').textContent='▶ 继续';
    setFilmFrame(i);
  });
  $('peekScrub').max=replayData.length-1;
  for(const id of ['btnFilmNext','btnFilmHuddle'])$(id).hidden=!!fpsState?.pendingXP;
  setFilmSpeed(.5);
  $('rFilmScrub').max = Math.max(1, replayData.length - 1);
  setFilmFrame(0);
  startFilmPlayback();

  $('filmResultSummary').textContent = res?.summary || res?.txt || '回合结束';
  const bmw = grades?.bestMissedWindow;
  if (bmw) {
    $('filmMissedWindow').style.display = 'block';
    $('filmMissedWindow').textContent = bmw.t.toFixed(2)+' 秒时，'+bmw.id+' 身边有 '+bmw.sep.toFixed(1)+' 米空位。';
  } else {
    $('filmMissedWindow').style.display = 'none';
  }

  setupComparison(res,grades);
  // Drill scoreboard
  const ds = fpsState?.drillStats;
  if (fpsState && fpsState.drill !== 'scrimmage' && ds) {
    $('filmDrillBox').style.display = 'block';
    const avgRel = ds.releaseCnt > 0 ? (ds.releaseSum / ds.releaseCnt).toFixed(2) + 's' : '—';
    const avgSc = ds.rep > 0 ? Math.round(ds.scoreSum / ds.rep) : 0;
    const doneTxt = ds.rep >= ds.total ? ' <b style="color:#4ade80">[本轮10组完成!]</b>' : '';
    $('filmDrillStats').innerHTML = `进度: <b>${ds.rep}/${ds.total}</b>${doneTxt} · 达标: <b style="color:#4ade80">${ds.wins}</b> · 接成: <b>${ds.comps}</b> · 被抄截: <b style="color:#f87171">${ds.ints}</b> · 均出手: <b>${avgRel}</b> · 均分: <b style="color:#fde047">${avgSc}</b>`;
  } else {
    $('filmDrillBox').style.display = 'none';
  }

  // Report Cards
  const gEntries = Object.entries(grades?.players || {});
  if (!gEntries.length) {
    $('filmGradesList').innerHTML = `<div class="tiny">本回合全员 AI 或观战，可切换任意球员 3D 视角观察跑位节奏。</div>`;
  } else {
    $('filmGradesList').innerHTML = gEntries.map(([id, info]) => `
      <div style="display:flex;gap:10px;align-items:flex-start;background:#070c18;border:1px solid var(--bd);border-radius:8px;padding:7px 9px">
        <div class="grade-badge grade-${info.grade || 'B'}">${info.grade || 'B'}</div>
        <div style="flex:1">
          <div style="font-size:12px;font-weight:700;color:#e2e8f0">${id} <span style="color:#94a3b8;font-weight:500">(${info.score || 75}分)</span></div>
          <div class="tiny" style="margin-top:2px">${(info.bullets || [info.note]).map(b => `• ${b}`).join('<br>')}</div>
        </div>
      </div>
    `).join('');
  }

  const allSlots = [...(fpsState?.slots.off || []), ...(fpsState?.slots.def || [])];
  $('sFilmPov').innerHTML = allSlots.map(id => `<option value="${id}" ${id === mySlot ? 'selected' : ''}>${position(id)} · ${id}</option>`).join('');
  $('filmXpBox').style.display = fpsState?.pendingXP ? 'grid' : 'none';
  updateVisibleOverlays();
}

function setFilmFrame(idx) {
  replayIdx = Math.max(0, Math.min(Math.max(0, replayData.length - 1), idx));
  $('peekScrub').value = $('rFilmScrub').value = replayIdx;
  const f = replayData[replayIdx];
  $('lblFilmTime').textContent = f ? f.t.toFixed(2) + 's' : '0.00s';
  if (filmPeeking3D && f) {
    curSnap = f;
  } else {
    filmCanvas.renderFrame(replayIdx);
  }
}

function startFilmPlayback() {
  stopFilmTimer();
  if (!replayData.length) return;
  if (replayIdx >= replayData.length - 1) setFilmFrame(0);
  $('btnFilmPlayPause').textContent = '⏸ 暂停';
  $('btnPeekPlayPause').textContent = '⏸ 暂停';
  filmTimer = setInterval(() => {
    if (filmPeeking3D) return; // 3D loop advances replayIdx cleanly at 60 FPS!
    const nxt = replayIdx + 1;
    if (nxt >= replayData.length) {
      stopFilmTimer();
      $('btnFilmPlayPause').textContent = '▶ 重播';
      return;
    }
    setFilmFrame(nxt);
  }, Math.round(((E.DT || 0.02) * 1000) / replaySpeed));
}

function setFilmSpeed(spd) {
  replaySpeed = spd;
  [$('btnFilm03'), $('btnFilm05'), $('btnFilm10'), $('btnPeek03'), $('btnPeek05'), $('btnPeek10')].forEach(b => b.classList.remove('active'));
  if (spd < 0.4) { $('btnFilm03').classList.add('active'); $('btnPeek03').classList.add('active'); }
  else if (spd < 0.8) { $('btnFilm05').classList.add('active'); $('btnPeek05').classList.add('active'); }
  else { $('btnFilm10').classList.add('active'); $('btnPeek10').classList.add('active'); }
  if (filmTimer) startFilmPlayback();
}

$('btnFilmPlayPause').onclick = () => { if (filmTimer) { stopFilmTimer(); $('btnFilmPlayPause').textContent = '▶ 继续'; } else startFilmPlayback(); };
$('rFilmScrub').oninput = e => { stopFilmTimer(); $('btnFilmPlayPause').textContent = '▶ 继续'; setFilmFrame(+e.target.value); };
$('btnFilm03').onclick = () => setFilmSpeed(0.3);
$('btnFilm05').onclick = () => setFilmSpeed(0.5);
$('btnFilm10').onclick = () => setFilmSpeed(1.0);
$('btnPeek03').onclick = () => setFilmSpeed(0.3);
$('btnPeek05').onclick = () => setFilmSpeed(0.5);
$('btnPeek10').onclick = () => setFilmSpeed(1.0);

function enter3DPeekReplay(povSlot) {
  if (!replayData.length) return;
  stopFilmTimer();
  eyeOwner = null;
  for (const av of playerMeshes.values()) av.gait.active = false;
  replayPov = povSlot || $('sFilmPov').value || mySlot;
  if (replayPov === 'SPEC') replayPov = 'QB';
  filmPeeking3D = true;
  replayPlaying = true;
  replayAcc=0;
  setFilmFrame(replayIdx>=replayData.length-1?0:replayIdx);
  $('peekPovLbl').textContent = `🎥 ${replayPov} 视角复盘中`;
  $('btnPeekPlayPause').textContent = '⏸ 暂停';
  updateVisibleOverlays();
}
$('btnWatch3DPov').onclick = () => enter3DPeekReplay($('sFilmPov').value);
$('btnPeekPlayPause').onclick = () => {
  replayPlaying = !replayPlaying;
  $('btnPeekPlayPause').textContent = replayPlaying ? '⏸ 暂停' : '▶ 重播';
  if (replayPlaying && replayIdx >= replayData.length - 1) replayIdx = 0;
};
$('peekScrub').oninput=()=>{
  replayPlaying=false;
  $('btnPeekPlayPause').textContent='▶ 继续';
  setFilmFrame(+$('peekScrub').value);
};
$('btnPeekBack').onclick = () => {
  replayPlaying = false;
  filmPeeking3D = false;
  updateVisibleOverlays();
  setFilmFrame(replayIdx);
  $('btnFilmPlayPause').textContent='▶ 继续';
  if (snapBuf.length)curSnap=prevSnap=snapBuf.at(-1).snap;
};

let followingSnap=false;
function goNextSamePlay() {
  followingSnap = !sandbox && fpsState.phase === 'POST_PLAY' && fpsState.assistTier === 1 &&
    soloPractice(fpsState, mySlot);
  stopFilmTimer(); restoreFilm(); replayPlaying = false; filmPeeking3D = false; filmModalOpen = false;
  clearGraceState();
  if(fpsState.phase==='PRE_SNAP'){
    updateVisibleOverlays();
    if(fpsState.huddleOpen)sendRoom({type:'ENTER_3D'});
  }else sendRoom({type:'NEXT_SNAP'});
}
function goBackToHuddle() {
  stopFilmTimer(); restoreFilm(); replayPlaying = false; filmPeeking3D = false; filmModalOpen = false;
  ws?.send(JSON.stringify({ type: 'OPEN_HUDDLE' }));
}
$('btnFilmNext').onclick=goNextSamePlay;
$('btnFilmHuddle').onclick = goBackToHuddle;
$('btnResetDrill').onclick = () => { stopFilmTimer(); filmModalOpen = false; ws?.send(JSON.stringify({ type: 'RESET_DRILL' })); };
$('btnFilmXp1').onclick = () => { stopFilmTimer(); filmModalOpen = false; if (mySlot !== 'SPEC') tryLockPointer(); ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: 1 })); };
$('btnFilmXp2').onclick = () => { stopFilmTimer(); filmModalOpen = false; if (mySlot !== 'SPEC') tryLockPointer(); ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: 2 })); };

// ===================== INPUT, CAMERA & AIM SOLVER =====================
function resetCameraToSlot() {
  if (!fpsState) return;
  myYaw = fpsState.slots.def.includes(mySlot) ? Math.PI : 0;
  myPitch = 0;
  freeLookYaw = 0;
  gaze.yaw = gaze.pitch = gaze.manualUntil = 0;
  gaze.followingPass = false;
  sprintSpent = false;
}

function setQbAimMode(mode) {
  qbAimMode = mode === 'free' ? 'free' : 'lock';
  const pill = $('qbModePill');
  if (qbAimMode === 'free') {
    pill.textContent = 'Q　自由瞄准';
    pill.classList.add('free');
  } else {
    pill.textContent = 'Q　辅助瞄准';
    pill.classList.remove('free');
  }
  lastAimKey = '';
}
$('qbModePill').onclick = () => setQbAimMode(qbAimMode === 'lock' ? 'free' : 'lock');
setQbAimMode('lock');

function sendInput(extra = {}) {
  if(solo.active)return;
  if (!ws || ws.readyState !== 1 || mySlot === 'SPEC' || filmModalOpen || !hasEnteredArena) return;
  const input = getLiveMoveInput();
  inputSeq += 1;
  lastReadyYaw = input.yaw; lastReadyLook = input.lookYaw; lastReadyPitch = input.pitch;
  ws.send(JSON.stringify({
    type: 'INPUT', seq: inputSeq, ...input,
    ...extra
  }));
}

setInterval(() => {
  if (!filmModalOpen && fpsState && (fpsState.phase === 'LIVE' || fpsState.phase === 'PRE_SNAP') && mySlot !== 'SPEC' && !replayPlaying && hasEnteredArena && !fpsState.huddleOpen) {
    if (fpsState.phase === 'PRE_SNAP') {
      const { yaw, lookYaw, pitch } = getLiveMoveInput();
      if (yaw === lastReadyYaw && lookYaw === lastReadyLook && pitch === lastReadyPitch) return;
    }
    sendInput();
  }
}, 1000 / 30);

function tryLockPointer() {
  if(sandbox)return;
  if(matchMedia('(pointer:coarse)').matches)return;
  try {
    const p = renderer.domElement.requestPointerLock({ unadjustedMovement: true });
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        try {
          const fb = renderer.domElement.requestPointerLock();
          if (fb && typeof fb.catch === 'function') fb.catch(() => {});
        } catch (_) {}
      });
    }
  } catch (_) {
    try {
      const fb = renderer.domElement.requestPointerLock();
      if (fb && typeof fb.catch === 'function') fb.catch(() => {});
    } catch (__) {}
  }
}

// In guided mode, a click on the actual shirt is just as intentional as a click on the number.
function directReceiver(e){
  if(fpsState?.phase!=='LIVE'||fpsState.assistTier!==1||mySlot!=='QB'||
     !isMyThrowEligible()||myNoUi||document.pointerLockElement||qbAimMode!=='lock')return null;
  let score=1, target=null;
  for(const id of quickKeys){
    const p=playerMeshes.get(id);
    if(!p?.g.visible)continue;
    _vProj.copy(p.g.position);_vProj.y+=.9;_vProj.project(camera);
    if(_vProj.z>1)continue;
    const x=innerWidth*(.5+.5*_vProj.x),y=innerHeight*(.5-.5*_vProj.y);
    _vProj.copy(p.g.position);_vProj.project(camera);
    const radius=Math.max(13,innerHeight*(.5-.5*_vProj.y)-y);
    const distance=Math.hypot((e.clientX-x)/Math.max(15,.5*radius),(e.clientY-y)/(radius*1.2));
    if(distance<score){target=id;score=distance;}
  }
  return target;
}
renderer.domElement.addEventListener('click', e => {
  if (mySlot==='SPEC'||filmModalOpen||postPlayGrace.active||replayPlaying || !hasEnteredArena || fpsState?.huddleOpen || (fpsState?.phase === 'POST_PLAY' && !postPlayGrace.active)) return;
  $('settingsDrawer').classList.remove('show');
  if(draggedView)return;
  const id=directReceiver(e);
  if(id){sendInput({quickTgt:id,quickLoft:e.shiftKey});return;}
  if(canGuideRun()&&fpsState.phase==='LIVE'&&!keyOverride)return;
  if(mySlot==='QB'&&fpsState?.phase==='LIVE'&&fpsState.assistTier===1&&qbAimMode==='lock'&&!e.shiftKey&&!myNoUi&&!document.pointerLockElement){
    notify(touchScreen.matches?'点队友的数字传球':'点队友的数字传球，拖动草地转头');return;
  }
  if(!touchScreen.matches&&document.pointerLockElement!==renderer.domElement)tryLockPointer();
});
$('lockPrompt').onclick = () => {
  $('slotDrawer').style.display = 'none';
  $('settingsDrawer').classList.remove('show');
  tryLockPointer();
};
document.addEventListener('pointerlockchange', updateVisibleOverlays);

addEventListener('wheel', e => {
  if (mySlot !== 'QB' || qbAimMode !== 'lock' || !hasEnteredArena || fpsState?.huddleOpen || fpsState?.phase === 'POST_PLAY') return;
  baseLoft = Math.max(0, Math.min(0.85, baseLoft + (e.deltaY < 0 ? 0.12 : -0.12)));
  lastAimKey = '';
}, { passive: true });

addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement) return;
  if (Math.abs(e.movementX)+Math.abs(e.movementY)>1) gaze.manualUntil = performance.now()+850;
  const inv = myInvertY ? -1 : 1;
  if (keys.AltLeft || keys.AltRight || keys.KeyV) {
    const limit = mySlot === 'QB' ? 1.42 : 2.35;
    freeLookYaw = THREE.MathUtils.clamp(viewTurn() - e.movementX * 0.0022 * mySens,-limit,limit);
    gaze.yaw = 0;
  } else {
    myYaw -= e.movementX * 0.0022 * mySens;
  }
  myPitch = Math.max(-1.15, Math.min(1.15, myPitch - e.movementY * 0.0020 * mySens * inv));
});

function isMyThrowEligible() {
  if (!curSnap || !fpsState || curSnap.b[0] !== 0 || curSnap.b[1] < 0) return false;
  const carEnt = curSnap.e[curSnap.b[1]];
  if (!carEnt || carEnt[0] !== mySlot) return false;
  if (curSnap.qbrun) return false;
  const isBehindLos = carEnt[2] <= fpsState.los * YM + 0.15;
  return isBehindLos && (mySlot === 'QB' || !!curSnap.dqb);
}

addEventListener('mousedown', e => {
  if(!hasEnteredArena||!fpsState||fpsState.phase!=='LIVE'||filmModalOpen)return;
  if(document.pointerLockElement!==renderer.domElement&&(isMyThrowEligible()||e.target!==renderer.domElement||touchScreen.matches))return;
  if (e.button === 0) {
    if (isMyThrowEligible()) {
      charging = true;
      chargeStart = performance.now();
      downYaw = myYaw; downPitch = myPitch;
      lockedTargetId = (qbAimMode === 'lock' && curAim?.lockedId) ? curAim.lockedId : null;
      lockedFreeSpot = (qbAimMode === 'free' && curAim) ? { tx: curAim.tx, ty: curAim.ty } : null;
    } else if (fpsState.slots.off.includes(mySlot) && curSnap?.ir) {
      sendInput({ pullAct: true });
    } else if (fpsState.slots.off.includes(mySlot) && mySlot !== 'QB') {
      sendInput({ catchAct: true });
    } else if (fpsState.slots.def.includes(mySlot)) {
      sendInput({ pullAct: true });
    }
  } else if (e.button === 2) {
    if (mySlot === 'QB') sendInput({ fakeAct: true });
    else if (fpsState.slots.off.includes(mySlot)) {
      queuedActs.spinAct = true;
      sendInput({ spinAct: true });
    } else if (fpsState.slots.def.includes(mySlot)) {
      sendInput({ intAct: true });
    }
  }
});

addEventListener('mouseup', e => {
  if (e.button === 0 && charging) {
    const heldMs = performance.now() - chargeStart;
    charging = false;
    $('chargeWrap').style.display = 'none';
    $('chargeTierLbl').style.display = 'none';
    if (qbAimMode === 'free') {
      const charge01 = 0.42 + 0.58 * Math.min(1, heldMs / 750);
      const throwPitch = Math.max(0.03, Math.min(0.95, myPitch + 0.16));
      sendInput({ throwRel: { yaw: myYaw, pitch: throwPitch, charge: charge01 } });
    } else if (lockedTargetId || curAim?.lockedId) {
      const loft = Math.min(1, baseLoft + (heldMs < 140 ? 0 : (heldMs - 140) / 560));
      const id = lockedTargetId || curAim.lockedId;
      const dYaw = downYaw - myYaw, dPit = myPitch - downPitch;
      const leadX = Math.abs(dYaw) > 0.03 ? Math.max(-1.6, Math.min(1.6, dYaw * 4.2)) : 0;
      const leadY = Math.abs(dPit) > 0.03 ? Math.max(-1.2, Math.min(1.2, dPit * 3.2)) : 0;
      sendInput({ throwTarget: { id, loft, leadX, leadY } });
    } else if (curAim) {
      const loft = Math.min(1, baseLoft + (heldMs < 140 ? 0 : (heldMs - 140) / 560));
      const tx = lockedFreeSpot ? lockedFreeSpot.tx : curAim.tx;
      const ty = lockedFreeSpot ? lockedFreeSpot.ty : curAim.ty;
      sendInput({ throwPoint: { tx, ty, loft } });
    } else {
      const charge01 = 0.42 + 0.58 * Math.min(1, heldMs / 750);
      const throwPitch = Math.max(0.03, Math.min(0.95, myPitch + 0.16));
      sendInput({ throwRel: { yaw: myYaw, pitch: throwPitch, charge: charge01 } });
    }
    lockedFreeSpot = null; lockedTargetId = null;
  }
});
addEventListener('contextmenu', e => e.preventDefault());

const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyC', 'ControlLeft', 'ControlRight']);
function sendMovementChange(code) {
  if (movementKeys.has(code) && hasEnteredArena && !fpsState?.huddleOpen &&
      (fpsState?.phase === 'LIVE' || fpsState?.phase === 'PRE_SNAP')) sendInput();
}
addEventListener('keydown', e => {
  if(document.querySelector('dialog[open]') || e.ctrlKey && e.code!=='ControlLeft' || e.metaKey)return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
    if(!hasEnteredArena||!['KeyB','KeyP','KeyR','Space','Escape'].includes(e.code))return;
    if(e.target.type==='checkbox'&&e.code==='Space')return;
    e.target.blur();
  }
  if(!hasEnteredArena){
    if(e.repeat&&['Space','Enter'].includes(e.code)){e.preventDefault();return;}
    if((e.code==='Enter'||e.code==='Space')&&e.target===document.body&&!e.repeat){e.preventDefault();(field.onPitch()?$('confirmRole'):field.primary()).click();}
    return;
  }
  if(e.repeat&&!movementKeys.has(e.code)){e.preventDefault();return;}
  if(e.code==='Escape'){
    if($('morePlay').open)$('morePlay').open=false;
    else if(filmPeeking3D)$('btnPeekBack').click();
    else if($('settingsDrawer').classList.contains('show'))$('btnCloseSettings').click();
    else if($('slotDrawer').style.display==='block')$('btnCloseSlots').click();
    else if(fpsState?.huddleOpen||filmModalOpen||(!document.pointerLockElement&&fpsState?.phase!=='LIVE'&&!fpsState?.pendingXP))home();
    return;
  }
  if ((fpsState?.huddleOpen || filmModalOpen) && ['Space','Enter'].includes(e.code) &&
      e.target.closest('button,summary,select,input,a')) return;
  if(filmModalOpen && e.code==='Space'){
    e.preventDefault();$(filmPeeking3D?'btnPeekPlayPause':'btnFilmPlayPause').click();return;
  }
  if(fpsState?.pendingXP&&['KeyB','KeyR','Space'].includes(e.code)){e.preventDefault();return;}
  if ((e.code === 'AltLeft' || e.code === 'AltRight') && document.pointerLockElement === renderer.domElement) {
    e.preventDefault();
  }
  if(['KeyW','KeyA','KeyS','KeyD'].includes(e.code)&&canGuideRun()){
    stopGuide();keyOverride=true;
  }
  keys[e.code] = true;
  if (!e.repeat) sendMovementChange(e.code);

  if (postPlayGrace.active) {
    if(e.target.closest('#reviewToggle')&&['Space','Enter'].includes(e.code))return;
    if (fpsState?.pendingXP && (e.code === 'Digit1' || e.code === 'Digit2')) {
      e.preventDefault(); clearGraceState(); filmModalOpen = false;
      ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: e.code === 'Digit1' ? 1 : 2 }));
      return;
    }
    if (e.target.closest('#playBanner button')&&e.code==='Enter')return;
    if (!fpsState?.pendingXP && (e.code === 'KeyR' || e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault(); finishPostPlayGrace('next'); return;
    }
    if (e.code === 'KeyP') { e.preventDefault(); finishPostPlayGrace('film'); return; }
  }
  if (e.code === 'KeyP' && hasEnteredArena && fpsState?.phase !== 'LIVE' && (replayData.length || fpsState?.replayId)) {
    e.preventDefault(); openFilmModalOnDemand(); return;
  }
  if (fpsState?.phase === 'POST_PLAY' && fpsState?.pendingXP && (e.code === 'Digit1' || e.code === 'Digit2')) {
    e.preventDefault(); clearGraceState(); filmModalOpen = false;
    ws?.send(JSON.stringify({ type: 'CHOOSE_XP', pts: e.code === 'Digit1' ? 1 : 2 }));
    return;
  }

  if (e.code === 'KeyH') {
    e.preventDefault();
    myNoUi = !myNoUi;
    applyNoUiMode(true);
    syncSettingsUI();
    persistPrefs();
    updateVisibleOverlays();
    return;
  }
  if (e.code === 'Tab') {
    e.preventDefault();
    if (hasEnteredArena && !fpsState?.huddleOpen && fpsState?.phase !== 'POST_PLAY') $('btnToggleSlots').click();
    return;
  }
  if (e.code === 'KeyB' && fpsState && fpsState.phase !== 'LIVE') {
    e.preventDefault();
    stopFilmTimer();restoreFilm();
    replayPlaying=filmPeeking3D=filmModalOpen=false;
    if (postPlayGrace.active) clearGraceState();
    if (fpsState.huddleOpen) { hasEnteredArena = true; ws?.send(JSON.stringify({ type: 'ENTER_3D' })); }
    else ws?.send(JSON.stringify({ type: 'OPEN_HUDDLE' }));
    return;
  }
  if (e.code === 'KeyR' && (filmModalOpen || fpsState?.phase === 'POST_PLAY')) {
    e.preventDefault(); goNextSamePlay(); return;
  }
  if (e.code === 'KeyM') { muted = !muted; if(muted) silenceBreath(); syncSettingsUI(); persistPrefs(); }
  if (e.code === 'KeyQ' && mySlot === 'QB') { setQbAimMode(qbAimMode === 'lock' ? 'free' : 'lock'); updateVisibleOverlays(); return; }

  if (!fpsState || !hasEnteredArena) return;
  if (fpsState.huddleOpen && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    ws?.send(JSON.stringify({ type: 'ENTER_3D' }));
    return;
  }
  if (fpsState.phase === 'PRE_SNAP' && !fpsState.huddleOpen && !filmModalOpen &&
      (e.code==='Space'||e.code==='KeyE'||e.code==='Enter'&&e.target===document.body)) {
    if(e.target.closest('#morePlay,#lobbyBtn,#settingsDrawer,#slotDrawer')||$('morePlay').open||$('settingsDrawer').classList.contains('show')||$('slotDrawer').style.display==='block')return;
    e.preventDefault();
    $('snapBtn').click();
    return;
  }
  if (fpsState.phase === 'LIVE') {
    if (e.code === 'KeyQ' && fpsState.slots.off.includes(mySlot) && mySlot !== 'QB') {
      sendInput({ jabAct: true });
      return;
    }
    if (e.code === 'KeyG' && mySlot !== 'SPEC') {
      sendInput({ lateralAct: true });
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (mySlot === 'QB') {
        queuedActs.cut = true; sendInput({ cut: true });
      } else if (fpsState.slots.off.includes(mySlot)) {
        const bState = curSnap?.b;
        const holdingMe = bState && bState[0] === 0 && bState[1] >= 0 && curSnap.e[bState[1]]?.[0] === mySlot;
        if (bState && bState[0] === 1) { queuedActs.jumpAct = true; sendInput({ jumpAct: true }); }
        else if (holdingMe) { queuedActs.juke = true; sendInput({ juke: true }); }
        else { queuedActs.cut = true; sendInput({ cut: true }); }
      } else if (fpsState.slots.def.includes(mySlot)) {
        queuedActs.jumpAct = true; sendInput({ jumpAct: true });
      }
    }
    if (e.code === 'KeyE') {
      if (fpsState.slots.off.includes(mySlot) && mySlot !== 'QB') {
        queuedActs.diveAct = true; sendInput({ diveAct: true });
      } else if (fpsState.slots.def.includes(mySlot)) {
        sendInput({ swatAct: true });
      }
    }
    if (e.code === 'KeyF') {
      if (curSnap?.ir && fpsState.slots.off.includes(mySlot)) {
        queuedActs.lungeAct = true; sendInput({ lungeAct: true });
      } else if (fpsState.slots.off.includes(mySlot)) {
        sendInput({ handoffAct: true });
      } else if (fpsState.slots.def.includes(mySlot)) {
        queuedActs.lungeAct = true; sendInput({ lungeAct: true });
      }
    }
    if (mySlot === 'QB' || curSnap?.dqb) {
      const qMap = { Digit1: 'WR1', Digit2: 'WR2', Digit3: 'WR3', Digit4: 'WR4', Digit5: 'RB', Digit6: 'C' };
      if (qMap[e.code]) sendInput({ quickTgt: qMap[e.code], quickLoft: !!(keys.ShiftLeft || keys.ShiftRight) });
    }
  }
});
addEventListener('keyup', e => {
  const held = keys[e.code];
  keys[e.code] = false;
  if (held) sendMovementChange(e.code);
});

// Scratch Vector3 to avoid per-frame allocations in animate()
const _vProj = new THREE.Vector3();
const _vVel = new THREE.Vector3();
const _vLook = new THREE.Vector3();
const catchTarget = new THREE.Vector3(), povCatchTarget = new THREE.Vector3();

function computeQbAim(qbPos, loft01, leadX, leadY, freeCharge01 = 0.85, qbVx = 0, qbVy = 0) {
  if (!curSnap || !fpsState) return null;
  const qbS = fpsState.qbS || 21.6;
  const offCfgList = fpsState.offLayout?.offs || [];
  const occ = fpsState.occupants || {};
  const recs = [];

  for (const e of curSnap.e) {
    const [id, px, py, vx, vy, , , , wi] = e;
    if (!fpsState.slots.off.includes(id) || id === mySlot) continue;
    let sep = 99;
    for (const d of curSnap.e) {
      if (!fpsState.slots.def.includes(d[0])) continue;
      sep = Math.min(sep, Math.hypot(d[1] - px, d[2] - py));
    }
    const tp = p2t(px, py, 1.35);
    _vProj.set(tp.x, tp.y, tp.z).project(camera);
    const screenDist = _vProj.z < 1 ? Math.hypot(_vProj.x, _vProj.y) : 99;
    recs.push({ id, px, py, vx, vy, wi: wi || 0, sep, front: _vProj.z < 1, screenDist });
  }

  let lockedId = null;
  let pass, pts;

  if (qbAimMode === 'lock') {
    let chosen = null;
    if (charging && lockedTargetId) chosen = recs.find(r => r.id === lockedTargetId) || null;
    if (!chosen) {
      let best = null, bestC = null;
      for (const r of recs) {
        if (!r.front) continue;
        if (!bestC || r.screenDist < bestC.screenDist) bestC = r;
        if (r.screenDist < 0.65 && (!best || r.screenDist < best.screenDist)) best = r;
      }
      chosen = best || bestC;
    }
    if (!chosen) return { recs, lockedId: null, laneBlocked: false, outOfRange: false, pass: null, pts: [] };
    lockedId = chosen.id;
    const cfgRec = offCfgList.find(o => o.id === chosen.id);
    const simE = {
      x: chosen.px, y: chosen.py, vx: chosen.vx, vy: chosen.vy, wi: chosen.wi,
      ms: cfgRec?.s || 6.68, ac: 6.5, cod: cfgRec?.c || 0.62,
      rt: (cfgRec?.rt || []).map(pt => ({ x: pt.x * YM, y: pt.y * YM }))
    };
    const isH = !!occ[chosen.id];
    let pd = { x: chosen.px, y: chosen.py };
    pass = E.solvePassToPoint(qbPos.x, qbPos.y, pd.x, pd.y, qbS, loft01);
    for (let k = 0; k < 3; k++) {
      pd = E.predPosFromState(simE, pass.T, curW, isH);
      const ax = Math.max(0.6, Math.min(curWM - 0.6, pd.x + leadX));
      const ay = Math.max(-curEz * YM + 0.8, Math.min((FLEN + curEz) * YM - 0.8, pd.y + leadY));
      pass = E.solvePassToPoint(qbPos.x, qbPos.y, ax, ay, qbS, loft01);
    }
    pts = E.sampleTrajectory(qbPos.x, qbPos.y, E.H0, pass.bvx, pass.bvy, pass.bvz, pass.T, 24);
  } else {
    const ch01 = Math.max(0.42, Math.min(1.0, Number(freeCharge01) || 0.85));
    const throwPitch = Math.max(0.03, Math.min(0.95, myPitch + 0.16));
    const spd = qbS * (0.48 + 0.52 * ch01);
    const cp2 = Math.cos(throwPitch);
    const sx = qbPos.x + Math.cos(myYaw) * 0.18, sy = qbPos.y + Math.sin(myYaw) * 0.18;
    const bvx = -Math.sin(myYaw) * cp2 * spd + qbVx * 0.30;
    const bvy = Math.cos(myYaw) * cp2 * spd + qbVy * 0.30;
    const bvz = Math.sin(throwPitch) * spd;
    const land = E.solveLandingFromVel(sx, sy, E.H0, bvx, bvy, bvz);
    const ap = E.H0 + (bvz > 0 ? (bvz / E.KD - (E.G / (E.KD * E.KD)) * Math.log(1 + E.KD * bvz / E.G)) : 0);
    const dM = Math.hypot(land.tx - sx, land.ty - sy);
    pass = { sol: { ok: true, dM }, bvx, bvy, bvz, tx: land.tx, ty: land.ty, T: land.T, ap };
    pts = E.sampleTrajectory(sx, sy, E.H0, bvx, bvy, bvz, land.T, 24);
    let bd = 99;
    for (const r of recs) {
      const d = Math.hypot(r.px - land.tx, r.py - land.ty);
      if (d < bd && d < 5.0) { bd = d; lockedId = r.id; }
    }
  }

  let laneBlocked = false;
  for (let i = 3; i < pts.length - 3 && !laneBlocked; i++) {
    const pt = pts[i];
    if (pt.z > E.DREACH) continue;
    for (const d of curSnap.e) {
      if (!fpsState.slots.def.includes(d[0])) continue;
      if (Math.hypot(d[1] - pt.x, d[2] - pt.y) < 1.25) { laneBlocked = true; break; }
    }
  }
  return { recs, lockedId, tx: pass.tx, ty: pass.ty, pass, pts, laneBlocked, outOfRange: !pass.sol.ok && pass.sol.why === 'range' };
}

// ===================== 60–120 FPS RENDER LOOP =====================
let lastFrameT = performance.now(), replayAcc = 0, fpsFrames = 0, fpsLastT = performance.now();
let lastStamTxt = '', lastStamW = '', lastVigOp = -1, lastHintTxt = '';
const lerpAngle = (a, b, t) => {
  let d = b - a;
  while (d > Math.PI) d -= 6.283185307;
  while (d < -Math.PI) d += 6.283185307;
  return a + d * t;
};

const qbChipPool = [];
function updateQbRecChipsInPlace(recs, lockedId) {
  const host = $('qbRecChips');
  if (!qbChipPool.length) {
    host.textContent = '';
    for (let i = 0; i < 6; i++) {
      const chip = document.createElement('div');
      chip.className = 'qb-chip';
      chip.onclick=()=>{if(fpsState?.phase==='LIVE'&&isMyThrowEligible())sendInput({quickTgt:quickKeys[i]});};
      const dot = document.createElement('span'); dot.className = 'qb-dot mid';
      const keyEl = document.createElement('b');
      const idEl = document.createElement('span');
      const sepEl = document.createElement('span'); sepEl.style.color = '#94a3b8'; sepEl.style.fontWeight = '500';
      chip.append(keyEl,idEl,dot,sepEl);
      host.appendChild(chip);
      qbChipPool.push({ chip, dot, keyEl, idEl, sepEl, lastCls: '', lastDot: '', lastTxt: '' });
    }
  }
  const kMap = {WR1:1,WR2:2,WR3:3,WR4:4,RB:5,C:6};
  for (let i = 0; i < qbChipPool.length; i++) {
    const p = qbChipPool[i];
    const r = recs.find(v=>v.id===quickKeys[i]);
    if (!r) { p.chip.style.display = 'none'; continue; }
    p.chip.style.display = '';
    const dCls = r.sep >= 2.2 ? 'qb-dot open' : (r.sep >= 1.3 ? 'qb-dot mid' : 'qb-dot tight');
    const selected = !document.pointerLockElement&&fpsState.assistTier===1&&qbAimMode==='lock'
      ? fpsState.drill==='scrimmage'&&fpsState.mode==='drill'&&fpsState.clientCount===1&&fpsState.offLayout.type==='pass'&&r.id===fpsState.offLayout.tgt
      : r.id===lockedId;
    const cCls = selected ? 'qb-chip locked' : 'qb-chip';
    if (p.lastCls !== cCls) { p.lastCls = cCls; p.chip.className = cCls; }
    if (p.lastDot !== dCls) { p.lastDot = dCls; p.dot.className = dCls; }
    const sepStr = ` ${r.sep.toFixed(1)}m`;
    const fullSig = `${r.id}|${sepStr}|${fpsState.assistTier}|${!!document.pointerLockElement}`;
    if (p.lastTxt !== fullSig) {
      p.lastTxt = fullSig;
      p.keyEl.textContent = kMap[r.id] || '';
      p.idEl.textContent = fpsState.assistTier===1&&!document.pointerLockElement ? position(r.id):r.id;
      p.sepEl.textContent = sepStr;
    }
  }
}

// Sample the simulation clock so packets delivered in one Wi-Fi burst keep their spacing.
function bufferSnapshot(snap, now, reset) {
  const t = snap.t * 1000;
  const last = snapBuf[snapBuf.length - 1];
  if (reset || !last || t < last.t) {
    snapBuf.length = 0;
    Object.assign(playbackClock, { t: t - 55, frameAt: now, jitter: 0, cadence: 40 });
  } else if (t === last.t) {
    last.snap = snap;
    return;
  } else {
    const step = t - last.t;
    const arrivalGap = (now - last.recvAt)*(fpsState.speed||1);
    playbackClock.cadence += 0.1 * (Math.min(step, 60) - playbackClock.cadence);
    playbackClock.jitter = Math.min(105, Math.max(arrivalGap - step,
      playbackClock.jitter * Math.exp(-step / 1600)));
  }
  snapBuf.push({ t, recvAt: now, snap });
  if (snapBuf.length > 32) snapBuf.shift();
}

function sampleInterpolatedSnaps(now) {
  if (!snapBuf.length) return { s0: prevSnap || curSnap, s1: curSnap, alpha: 1, extDt: 0 };
  const first = snapBuf[0], last = snapBuf[snapBuf.length - 1];
  if (fpsState?.phase !== 'LIVE') return { s0: last.snap, s1: last.snap, alpha: 1, extDt: 0 };
  const elapsed = Math.max(0, now - playbackClock.frameAt)*(fpsState.speed||1);
  const delay = playbackClock.cadence + 18 + playbackClock.jitter;
  const target = last.t + Math.max(0, Math.min(160, (now - last.recvAt)*(fpsState.speed||1))) - delay;
  const error = target - playbackClock.t;
  // A background tab may miss seconds. Resume near current play when it wakes.
  const rate = Math.max(0.86, Math.min(1.14, 1 + error / 520));
  playbackClock.t = Math.min(last.t + 55, Math.max(first.t - delay,
    elapsed > 300 || error > 350 ? Math.max(playbackClock.t, target) : playbackClock.t + elapsed * rate));
  playbackClock.frameAt = now;
  const t = playbackClock.t;
  if (t <= first.t || snapBuf.length === 1) return { s0: first.snap, s1: first.snap, alpha: 0, extDt: 0 };
  for (let i = 1; i < snapBuf.length; i++) {
    const b = snapBuf[i];
    if (b.t >= t) {
      const a = snapBuf[i - 1];
      return { s0: a.snap, s1: b.snap, alpha: (t - a.t) / (b.t - a.t), extDt: 0 };
    }
  }
  return { s0: snapBuf[snapBuf.length - 2].snap, s1: last.snap, alpha: 1, extDt: (t - last.t) / 1000 };
}

function animate(now) {
  requestAnimationFrame(animate);
  if(document.body.classList.contains('ac-away')){lastFrameT=now;return;}
  if(practiceView){practiceView(now);lastFrameT=now;return;}
  if (day.active) {day.draw(now);lastFrameT=now;return;}
  if (drive.active) {drive.draw(now);lastFrameT=now;return;}
  // Keep GPU work low while lineup, diagrams or film cover the scene.
  if ((filmModalOpen && !filmPeeking3D || hasEnteredArena && fpsState?.huddleOpen) && now-lastFrameT<200) return;
  if (!lesson.active && !hasEnteredArena && !field.onPitch()) {
    if (now-lastFrameT >= 32) {
      cove.title(now);
      lastFrameT=now;
    }
    return;
  }
  const dt = Math.min(0.05, (now - lastFrameT) / 1000);
  lastFrameT = now;

  if (lesson.active) {lesson.frame(dt,now);return;}
  if (solo.active) {solo.tick(dt,now);return;}
  if(review.tick(dt,now))return;
  // Live FPS counter
  fpsFrames++;
  if (now - fpsLastT >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastT));
    $('hudFps').textContent = `${fps} FPS`;
    fpsFrames = 0; fpsLastT = now;
  }

  // Advance 3D Peek Replay if active
  const stepSec = E.DT || 0.02;
  if (replayPlaying && replayData.length) {
    replayAcc += dt * replaySpeed;
    while (replayAcc >= stepSec) {
      replayAcc -= stepSec;
      replayIdx++;
      if (replayIdx >= replayData.length) {
        replayIdx = replayData.length - 1;
        replayPlaying = false;
        $('btnPeekPlayPause').textContent = '▶ 重播';
        break;
      }
    }
    $('peekScrub').value=replayIdx;
    curSnap = replayData[replayIdx];
    prevSnap = replayData[Math.max(0, replayIdx - 1)];
    lastSnapTime = now;
  }

  if (fpsState) {
    env.losLine.position.z = -(fpsState.los * YM);
    env.blitzLine.position.z = -((fpsState.los + E.BLITZ) * YM);
    // AR guides visible per Assist Tier: Lv1 always, Lv2 PRE_SNAP only, Lv3 or Zero-UI never!
    env.losLine.visible = env.blitzLine.visible = !myNoUi && fpsState.assistTier < 3;
    arGroup.visible = !myNoUi && (fpsState.assistTier === 1 || (fpsState.assistTier === 2 && fpsState.phase === 'PRE_SNAP'));
  }

  if (!(keys.AltLeft || keys.AltRight || keys.KeyV) && Math.abs(freeLookYaw) > 0.001) {
    freeLookYaw *= Math.exp(-18 * dt);
    if (Math.abs(freeLookYaw) < 0.002) freeLookYaw = 0;
  }

  if (pendingCorrection) {
    reconcilePrediction(pendingCorrection.snap, pendingCorrection.ack);
    pendingCorrection = null;
  }
  if(runPointer!=null&&followPoint&&canGuideRun()){
    const dx=followPoint.x-predState.x,dy=followPoint.y-predState.y;
    if(Math.hypot(dx,dy)>.5)myYaw=lerpAngle(myYaw,Math.atan2(-dx,dy),1-Math.exp(-10*dt));
  }
  stepLocalPrediction(dt*(fpsState?.speed||1));

  if (curSnap) {
    const tier = fpsState?.assistTier || 1;
    const lobby=!hasEnteredArena;
    const povId = lobby?'SPEC':filmPeeking3D ? replayPov : mySlot;
    const overview=povId==='SPEC';
    if(!overview)field.leaveOverhead(camera,()=>applyCameraFov(myHFov));
    if(lobby)arGroup.visible=env.blitzLine.visible=env.losLine.visible=false;
    const occ = fpsState?.occupants || {};
    const interp = filmPeeking3D ? { s0: replayData[replayIdx], s1: replayData[replayIdx], alpha: 1, extDt: 0 } : sampleInterpolatedSnaps(now);
    const snapA = interp.s0 || curSnap, snapB = interp.s1 || curSnap;
    const alpha = interp.alpha, extDt = interp.extDt;
    const b = snapB.b, b0 = snapA.b;
    let myEnt = null;
    const qbSnapEnt = snapB.e[0];
    const betweenPlays = !filmPeeking3D && (postPlayGrace.active || fpsState?.phase === 'POST_PLAY');
    const coastFactor = betweenPlays ? Math.max(0, 1 - (now - postPlayGrace.startAt) / 1500) : 1;

    // 7-Second Pass Clock & Live Rules HUD
    const pcEl = $('hudPassClock');
    const carId = (b[0] === 0 && b[1] >= 0 && snapB.e[b[1]]) ? snapB.e[b[1]][0] : null;
    if (fpsState?.phase === 'LIVE' && snapB.pc > 0) {
      pcEl.style.display = '';
      pcEl.textContent = `⏱ ${snapB.pc.toFixed(1)}s`;
      pcEl.className = snapB.pc <= 2.0 ? 'pill warn' : 'pill gd';
    } else {
      pcEl.style.display = 'none';
    }
    const rpEl = $('hudRulePill');
    if (fpsState.phase==='LIVE' && fpsState.drill==='qb_read' && b[0]===0 && carId==='QB') {
      pcEl.style.display='';
      pcEl.textContent='读防 '+Math.max(0,1.5-snapB.t).toFixed(2)+' s';
      pcEl.className=snapB.t>1?'pill warn':'pill gn';
    }
    if (snapB.ir) {
      rpEl.style.display = ''; rpEl.textContent = '🔥 抄截回攻中!'; rpEl.className = 'pill warn';
    } else if (snapB.dqb && b[0] === 0 && !snapB.qbrun) {
      rpEl.style.display = ''; rpEl.textContent = '👯 双QB·可肩上传球(禁跑过线)'; rpEl.className = 'pill gd';
    } else if (snapB.qbrun && povId === 'QB' && b[0] === 0 && b[1] === 0) {
      rpEl.style.display = ''; rpEl.textContent = '🔄 2次交递完成·QB可跑球'; rpEl.className = 'pill gn';
    } else if (snapB.bc && snapB.rm !== 'yfl' && povId === 'QB' && b[0] === 0 && b[1] === 0) {
      rpEl.style.display = ''; rpEl.textContent = '⚡ 冲传过线·QB可跑'; rpEl.className = 'pill gn';
    } else if (snapB.nr) {
      rpEl.style.display = ''; rpEl.textContent = snapB.rm === 'yfl' ? '🚫 YFL 7码非跑区·必传球' : '🚫 禁跑区·必传球'; rpEl.className = 'pill warn';
    } else {
      rpEl.style.display = 'none';
    }

    const poseDt = filmPeeking3D ? (replayPlaying ? dt * replaySpeed : 0) : dt*(fpsState.speed||1);
    for (const av of playerMeshes.values()) av.g.visible = false;
    for (let i = 0; i < snapB.e.length; i++) {
      const curE = snapB.e[i];
      const prevE = snapA.e?.[i] || curE;
      const id = curE[0];
      const io = fpsState ? fpsState.slots.off.includes(id) : ['QB', 'C', 'RB', 'WR1', 'WR2', 'WR3', 'WR4'].includes(id);

      let px, py, yaw, jumpZ = curE[9] || 0;
      const predicted = id === povId && !filmPeeking3D && fpsState?.phase === 'LIVE';
      if (predicted) {
        px = predViewX;
        py = predViewY;
        jumpZ = predViewZ;
        yaw = myYaw + shoulderTurn();
      } else {
        px = prevE[1] + (curE[1] - prevE[1]) * alpha + curE[3] * extDt;
        py = prevE[2] + (curE[2] - prevE[2]) * alpha + curE[4] * extDt;
        yaw = lerpAngle(prevE[5], curE[5], Math.min(1, alpha));
        const jz0 = prevE[9] || 0, jz1 = curE[9] || 0;
        jumpZ = jz0 + (jz1 - jz0) * alpha;
      }
      const vx = predicted ? predState.vx : curE[3] * coastFactor;
      const vy = predicted ? predState.vy : curE[4] * coastFactor;
      const stam = predicted ? predState.stam : curE[6];
      let flags = curE[7];
      if (predicted) {
        flags = (flags & ~(1 | 64 | 1024)) | (predState.jumpT > 0 ? 1 : 0)
          | (predState.diveT > 0 ? 64 : 0) | (predState.crouch ? 1024 : 0);
      }

      let av = playerMeshes.get(id);
      if (!av) { av = createStylizedPlayer(id, io); scene.add(av.g); athleteBatches.register(av); playerMeshes.set(id, av); }
      const tp = p2t(px, py, 0);
      av.g.position.x = tp.x;
      av.g.position.z = tp.z;
      av.isPov = id === povId;
      av.g.visible = !av.isPov;
      av.spr.visible = !lobby && tier < 3 && !myNoUi && myShowTags && (id !== povId);

      const tag = occ[id] ? `[${occ[id]}] ${id}` : id;
      if (av.lastTag !== tag) {
        av.lastTag = tag;
        av.spr.material.map?.dispose();
        av.spr.material.map = makeLabelTex(tag, occ[id] ? 'rgba(3,105,161,0.85)' : (io ? 'rgba(29,78,216,0.78)' : 'rgba(185,28,28,0.78)'));
        av.spr.material.needsUpdate = true;
      }

      // Compute head-turn relative to body direction (uses live lookYaw when available + tracks ball/QB)
      let headRel = 0;
      const snapLook = predicted ? myYaw+viewTurn() : typeof curE[11] === 'number' ? curE[11] : yaw;
      if (Math.abs(lerpAngle(0, snapLook - yaw, 1)) > 0.08) {
        headRel = lerpAngle(0, snapLook - yaw, 1);
      } else if (b[0] === 1 && id !== 'QB') {
        const angToBall = Math.atan2(-(b[2] - px), b[3] - py);
        headRel = lerpAngle(0, angToBall - yaw, 1);
      } else if (!io && qbSnapEnt && Math.hypot(vx, vy) > 0.5) {
        const angToQb = Math.atan2(-(qbSnapEnt[1] - px), qbSnapEnt[2] - py);
        headRel = lerpAngle(0, angToQb - yaw, 1);
      }

      const spd = Math.hypot(vx, vy);
      const vDot = spd > 0.6 ? (-Math.sin(yaw) * vx + Math.cos(yaw) * vy) : 0;
      const effFlags = flags | ((spd > 0.6 && vDot < -0.35 * spd) ? 4096 : 0);
      // Hips travel down the route as the chest opens over one shoulder.
      // Other clients already send chest yaw, gaze and velocity in their snapshots.
      let chestTurn = predicted ? shoulderTurn() : 0;
      if (!predicted && spd > 1.2 && Math.abs(headRel) > .9 && vDot > .4*spd) {
        const movementYaw = Math.atan2(-vx,vy);
        const twist = lerpAngle(0,yaw-movementYaw,1);
        if (twist*headRel > 0) chestTurn = THREE.MathUtils.clamp(twist,-.93,.93);
      }
      av.g.rotation.y = yaw - chestTurn;
      let incomingHeight = null;
      if (b[0] === 1) {
        // Raise the hands as a pass approaches. Account for relative motion
        // so a receiver running alongside the ball reaches at the right time.
        const dx = b[2] - px, dy = b[3] - py;
        const rvx = b[5] - vx, rvy = b[6] - vy;
        const t = THREE.MathUtils.clamp(-(dx * rvx + dy * rvy) / Math.max(0.01, rvx * rvx + rvy * rvy), 0, 0.14);
        const nearX = dx + rvx * t, nearY = dy + rvy * t;
        const z = b[4] + b[7] * t - 0.5 * E.G * t * t;
        if (Math.hypot(nearX, nearY) < 1.05 && z >= 0.2 && z <= av.build.touch + jumpZ + 0.18) {
          catchTarget.set(tp.x + nearX, z, tp.z - nearY);
          incomingHeight = z;
        }
      }
      const carryingBall = b[0] === 0 && b[1] === i && !(betweenPlays && postPlayGrace.ballActive);
      const breathEdge = filmPeeking3D ? 0 : updateExertion(av,stam,spd,dt,
        fpsState?.phase === 'LIVE' && !betweenPlays, betweenPlays && spd<0.5 && !carryingBall);
      const recovery = betweenPlays ? av.recovery : 0;
      av.povRecovery = av.isPov && recovery > 0.12;
      av.povHands = myFpHands;
      av.torsoMesh.visible = !av.isPov;
      av.g.visible = !av.isPov || av.povRecovery;
      if (av.isPov && breathEdge && av.effort > .26 && hasEnteredArena && !fpsState.huddleOpen && !filmModalOpen) {
        breathe(breathEdge>0,av.effort);
      }
      animateStylizedPlayer(av, poseDt, now, spd, effFlags, headRel, jumpZ, fpsState?.phase === 'PRE_SNAP' && !postPlayGrace.active, incomingHeight, carryingBall, vx, -vy, incomingHeight === null ? null : catchTarget, recovery, chestTurn);

      if (!myNoUi && tier === 1 && povId === 'QB' && io && id !== 'QB' && !postPlayGrace.active) {
        let md = 99;
        for (const d of snapB.e) {
          if (!fpsState.slots.off.includes(d[0])) md = Math.min(md, Math.hypot(d[1] - px, d[2] - py));
        }
        av.halo.visible = true;
        av.halo.material.color.setHex(md >= 2.2 ? 0x22c55e : (md >= 1.3 ? 0xfacc15 : 0xef4444));
        av.halo.scale.set(1, 1, 1);
      } else av.halo.visible = false;

      if (lobby && fpsState.blindDef && !io && fpsState.slots.off.includes(mySlot) && fpsState.phase==='PRE_SNAP') av.g.visible=false;
      if (id === povId) myEnt = { id, reachTarget: incomingHeight === null ? null : povCatchTarget.copy(catchTarget), av, px, py, jumpZ, vx, vy, yaw, stam, flags, io };
    }

    // WR Pacing Ghost ("节奏兔") in Lv1 LIVE for human receivers!
    if (!myNoUi && tier === 1 && !replayPlaying && fpsState?.phase === 'LIVE' && myEnt?.io && povId !== 'QB' && b[0] === 0 && b[1] === 0) {
      const cfg = fpsState.offLayout?.offs?.find(o => o.id === povId);
      if (cfg && cfg.rt && cfg.rt.length) {
        const gp = E.predPos({ x: cfg.x, y: cfg.y, maxSpeed: cfg.s || 6.68, cod: cfg.c || 0.62, route: cfg.rt }, curSnap.t, curW);
        const gt = p2t(gp.x, gp.y, 0);
        pacingGhost.position.set(gt.x, 0, gt.z);
        pacingGhost.visible = true;
      } else pacingGhost.visible = false;
    } else pacingGhost.visible = false;

    // Dropped Flag physics during post-whistle grace
    if (postPlayGrace.active && postPlayGrace.flagDrop) {
      const fd = postPlayGrace.flagDrop;
      if (fd.z > 0.06 || fd.vz > 0) {
        fd.x += fd.vx * dt; fd.y += fd.vy * dt;
        fd.z += fd.vz * dt - 0.5 * 9.81 * dt * dt;
        fd.vz -= 9.81 * dt;
        fd.rot += dt * 11;
        if (fd.z <= 0.06) { fd.z = 0.06; fd.vz = 0; fd.vx *= 0.25; fd.vy *= 0.25; }
      }
      const fp = p2t(fd.x, fd.y, fd.z);
      droppedFlagMesh.position.set(fp.x, fp.y, fp.z);
      droppedFlagMesh.rotation.set(Math.PI * 0.48, fd.rot, 0.35);
      droppedFlagMesh.visible = true;
    } else {
      droppedFlagMesh.visible = false;
    }

    // Football snapshot interpolation, shotgun snap animation, post-whistle turf bounce & trail
    let bx = b[2], by = b[3], bz = b[4];
    let inSnapFly = false;
    if (postPlayGrace.active && postPlayGrace.ballActive) {
      const pg = postPlayGrace;
      if (pg.bz > 0.14 || Math.abs(pg.bvz) > 0.25 || Math.hypot(pg.bvx, pg.bvy) > 0.25) {
        pg.bx += pg.bvx * dt; pg.by += pg.bvy * dt;
        pg.bz += pg.bvz * dt - 0.5 * 9.81 * dt * dt;
        pg.bvz -= 9.81 * dt;
        if (pg.bz <= 0.14) {
          pg.bz = 0.14;
          if (Math.abs(pg.bvz) > 0.85 && pg.bounces < 4) {
            pg.bvz = -pg.bvz * 0.44;
            pg.bvx = pg.bvx * 0.68 + (Math.random() - 0.5) * 1.4;
            pg.bvy = pg.bvy * 0.68 + (Math.random() - 0.5) * 1.4;
            pg.bounces++;
            sfx.bounce();
          } else {
            pg.bvz = 0; pg.bvx *= Math.exp(-5.5 * dt); pg.bvy *= Math.exp(-5.5 * dt);
          }
        }
      }
      bx = pg.bx; by = pg.by; bz = pg.bz;
    } else if (now < snapAnimEnd && b[0] === 0 && b[1] === 0 && !replayPlaying) {
      inSnapFly = true;
      const sf = Math.max(0, Math.min(1, 1 - (snapAnimEnd - now) / 220));
      bx = snapOriginPos.x + (b[2] - snapOriginPos.x) * sf;
      by = snapOriginPos.y + (b[3] - snapOriginPos.y) * sf;
      bz = 0.75 + Math.sin(sf * Math.PI) * 0.35 + (E.H0 - 0.75) * sf;
    } else if (!replayPlaying && b[0] === 1 && b0[0] === 1 && extDt === 0) {
      bx = b0[2] + (b[2] - b0[2]) * alpha;
      by = b0[3] + (b[3] - b0[3]) * alpha;
      bz = b0[4] + (b[4] - b0[4]) * alpha;
    } else if (b[0] === 1 && !replayPlaying && extDt > 0) {
      bx += b[5] * extDt;
      by += b[6] * extDt;
      bz = Math.max(0, bz + b[7] * extDt - 0.5 * 9.81 * extDt * extDt);
    }
    const liningUp = fpsState?.phase === 'PRE_SNAP' && !filmPeeking3D && !postPlayGrace.active;
    const visibleCarrier = liningUp && playerMeshes.has('C') ? 'C' : carId;
    const bp = p2t(bx, by, bz);
    worldBall.position.set(bp.x, bp.y, bp.z);
    const carrier = playerMeshes.get(visibleCarrier);
    if(carrier && !inSnapFly && !(postPlayGrace.active && postPlayGrace.ballActive)) {
      const grip = carrier.elbowR;
      grip.updateWorldMatrix(true,false);
      worldBall.position.set(-.025,-.29,-.040).applyMatrix4(grip.matrixWorld);
      grip.getWorldQuaternion(worldBall.quaternion);
      worldBall.rotateX(-.70);
    }

    worldBall.visible = inSnapFly ? (povId !== 'QB' || now < snapAnimEnd - 40) : (postPlayGrace.active && postPlayGrace.ballActive ? true : (visibleCarrier !== povId));

    if (postPlayGrace.active && postPlayGrace.ballActive) {
      worldBall.rotateX(Math.hypot(postPlayGrace.bvx, postPlayGrace.bvy) * dt * 2.5);
      worldBall.rotateZ(dt * 7.5);
      ballTrail.reset();
      flightTargetGroup.visible = false;
    } else if (b[0] === 1) {
      const ivx = b[5] * Math.exp(-E.KD * 0.01), ivy = b[6] * Math.exp(-E.KD * 0.01), ivz = b[7] - 9.81 * 0.01;
      _vVel.set(ivx, ivz, -ivy);
      if (_vVel.lengthSq() > 0.1) { _vLook.copy(worldBall.position).add(_vVel); worldBall.lookAt(_vLook); }
      const wobble = fpsState?.qbPressured ? Math.sin(now * 0.032) * 0.22 : 0;
      worldBall.rotateX(wobble);
      worldBall.rotateZ(now * 0.032);
      if (tier < 3 && !myNoUi) ballTrail.push(bp.x, bp.y, bp.z);
      else ballTrail.reset();
      if (!myNoUi && tier < 3 && !postPlayGrace.active) {
        const lp = p2t(b[8], b[9], 0);
        flightTargetGroup.position.set(lp.x, 0, lp.z);
        flightTargetGroup.visible = true;
        const isHumanRec = !!(myEnt && myEnt.io && povId !== 'QB');
        const outerScale = isHumanRec ? (E.CATCH_HUMAN_ACT_R / E.CATCH_MAX_R) : 1.0;
        flightOuterRing.scale.set(outerScale, outerScale, 1);
        const pulse = 1 + Math.sin(now * 0.015) * 0.06;
        flightCoreRing.scale.set(pulse, pulse, 1);
      } else flightTargetGroup.visible = false;
    } else {
      ballTrail.reset();
      flightTargetGroup.visible = false;
    }

    // Camera & Viewmodel (Human Hor+ FOV, realistic stance eye-heights & spatial field audio)
    if (myEnt) {
      const localCrouch = !!(myEnt.flags & 1024);
      const { av } = myEnt;
      const spd = Math.hypot(myEnt.vx, myEnt.vy);
      av.headPivot.localToWorld(eyeWorld.set(0, 0.120, -0.094));
      // Stabilize the head over each stride. Keep the jump arc in real metres.
      const bodyEyeY = eyeWorld.y - myEnt.jumpZ;
      const settle = av.gait.active ? 10 : 22;
      if (eyeOwner !== av) settledEyeY = bodyEyeY;
      else settledEyeY += (bodyEyeY - settledEyeY) * (1 - Math.exp(-settle * dt));
      eyeOwner = av;
      camera.position.set(eyeWorld.x, settledEyeY + myEnt.jumpZ + (filmPeeking3D ? 0 : landDip), eyeWorld.z);
      updateGaze(dt,now,myEnt,snapB,worldBall,visibleCarrier);
      const walkPhase = av.gait.cycle * Math.PI * 4;
      if (av.gait.footStrike && fpsState?.phase === 'LIVE' && !filmPeeking3D && !postPlayGrace.active) {
        sfx.step(!!(keys.ShiftLeft || keys.ShiftRight));
      }
      if (b[0] === 1 && !whooshPlayedThisThrow && !replayPlaying && Math.hypot(bx - myEnt.px, by - myEnt.py) < 4.5) {
        whooshPlayedThisThrow = true;
        sfx.whoosh();
      }
      const moveRight = !replayPlaying ? ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)) : 0;
      const targetRoll = -moveRight * 0.016 + jukeTilt;
      camRoll += (targetRoll - camRoll) * (1 - Math.exp(-16 * dt));

      const sprinting = !replayPlaying && !!(keys.ShiftLeft || keys.ShiftRight) && !localCrouch && !sprintSpent && myEnt.stam > 0.06 && spd > 2.5;
      const targetHFov = Math.min(125, myHFov + (sprinting ? 3.5 : 0));
      if (Math.abs(targetHFov - curAppliedHFov) > 0.1) {
        applyCameraFov(curAppliedHFov + (targetHFov - curAppliedHFov) * (1 - Math.exp(-12 * dt)));
      }

      if (filmPeeking3D) {
        const pov = snapB.e.find(e=>e[0]===povId);
        camera.rotation.y = pov?.[11] ?? myEnt.yaw;
        const elevation = b[0]===1 && povId!=='QB' ? Math.atan2(bz-camera.position.y, Math.hypot(bx-myEnt.px,by-myEnt.py)) : 0;
        camera.rotation.x += (THREE.MathUtils.clamp(elevation,-1.2,1.2)-camera.rotation.x)*(1-Math.exp(-8*poseDt));
        camera.rotation.z = 0;
      }
      else { camera.rotation.y = myYaw + viewTurn(); camera.rotation.x = THREE.MathUtils.clamp(myPitch+gaze.pitch,-1.30,1.30); camera.rotation.z = camRoll; }
      if (!filmPeeking3D) {
        const breath = Math.sin(av.breathPhase * Math.PI * 2);
        const load = THREE.MathUtils.smoothstep(av.effort,0.26,0.88);
        camera.position.y += breath * load * 0.007;
        camera.rotation.x += breath * load * 0.004 - (betweenPlays ? av.recovery * .38 : 0);
      }
      camera.updateMatrixWorld();

      // GPU-only Blitz Vignette (opacity only!)
      let vigOp = 0;
      if (tier < 3 && !myNoUi && povId === 'QB' && fpsState.phase === 'LIVE' && b[0] === 0 && b[1] === 0) {
        let minD = 99;
        for (const d of snapB.e) if (!fpsState.slots.off.includes(d[0])) minD = Math.min(minD, Math.hypot(d[1] - myEnt.px, d[2] - myEnt.py));
        vigOp = minD < 3.8 ? Math.min(0.85, (3.8 - minD) / 2.6) : 0;
      }
      if (Math.abs(vigOp - lastVigOp) > 0.02) {
        lastVigOp = vigOp;
        $('pressureVignette').style.opacity = vigOp.toFixed(2);
      }

      // Dirty-checked Stamina HUD
      const pct = Math.round(myEnt.stam * 100);
      const stTxt = `体力 ${pct}%`, stW = pct + '%';
      if (stTxt !== lastStamTxt) { lastStamTxt = stTxt; $('hudStamPct').textContent = stTxt; }
      if (stW !== lastStamW) { lastStamW = stW; $('hudStamFill').style.width = stW; }

      const heldMs = charging ? (now - chargeStart) : 0;
      const loft01 = qbAimMode === 'lock' ? Math.min(1, baseLoft + (charging ? (heldMs < 140 ? 0 : (heldMs - 140) / 560) : 0)) : 0;
      const chProg = charging ? Math.min(1, heldMs / 750) : 0;
      const freeCh = charging ? (0.42 + 0.58 * chProg) : 0.85;
      const holdingMyBall = visibleCarrier === povId && !(inSnapFly && povId === 'QB' && now < snapAnimEnd - 40);
      vm.group.visible = myFpHands || holdingMyBall;
      vm.armL.visible = vm.armR.visible = myFpHands && !av.povRecovery;
      // Looking over a shoulder leaves the hands and held ball with the body.
      av.torsoPivot.localToWorld(vm.group.position.set(0, 0.65, -0.094));
      vm.group.position.y = camera.position.y;
      vm.group.rotation.y = myEnt.yaw;
      vm.group.scale.setScalar(av.build.height / 1.75);
      updateViewmodel(vm, {
        holdingBall: holdingMyBall,
        chargeProg: chProg,
        reachTarget: myEnt.reachTarget && vm.group.worldToLocal(myEnt.reachTarget),
        spd: av.gait.active ? spd : 0,
        walkPhase,
        flags: myEnt.flags,
        dt: poseDt,
        playerId: povId, isOff: myEnt.io, hFov: curAppliedHFov
      });

      const myHoldingBehindLos = !!(myEnt && myEnt.io && carId === povId && myEnt.py <= fpsState.los * YM + 0.15 && !snapB.qbrun && (povId === 'QB' || snapB.dqb));
      const canAimPass = (!replayPlaying && !postPlayGrace.active && myHoldingBehindLos && (fpsState.phase === 'LIVE' || fpsState.phase === 'PRE_SNAP'));
      const showAimArc = canAimPass && !myNoUi && tier === 1;
      const showAimHud = canAimPass && !myNoUi && tier < 3;
      const ring = $('chRing');
      let hintTxt = '';
      ring.style.display = 'none'; ring.className = 'ch-ring';

      if (canAimPass) {
        const dYaw = charging ? (downYaw - myYaw) : 0, dPit = charging ? (myPitch - downPitch) : 0;
        const leadX = (qbAimMode === 'lock' && Math.abs(dYaw) > 0.03) ? Math.max(-1.6, Math.min(1.6, dYaw * 4.2)) : 0;
        const leadY = (qbAimMode === 'lock' && Math.abs(dPit) > 0.03) ? Math.max(-1.2, Math.min(1.2, dPit * 3.2)) : 0;
        const aimKey = `${fpsState.play}|${fpsState.los}|${fpsState.def}|${snapB.t}|${povId}|${myYaw.toFixed(2)}|${myPitch.toFixed(2)}|${loft01.toFixed(2)}|${freeCh.toFixed(2)}|${leadX.toFixed(2)}|${qbAimMode}|${charging}`;
        if (aimKey !== lastAimKey) {
          lastAimKey = aimKey;
          curAim = computeQbAim({ x: myEnt.px, y: myEnt.py }, loft01, leadX, leadY, freeCh, myEnt.vx, myEnt.vy);
        }
        if (curAim && curAim.pts.length >= 2) {
          aimGroup.visible = showAimArc;
          if (showAimArc) {
            const posArr = aimArcGeo.attributes.position.array;
            for (let i = 0; i < curAim.pts.length && i < 25; i++) {
              const pt = p2t(curAim.pts[i].x, curAim.pts[i].y, curAim.pts[i].z);
              posArr[i * 3] = pt.x; posArr[i * 3 + 1] = pt.y; posArr[i * 3 + 2] = pt.z;
            }
            aimArcGeo.attributes.position.needsUpdate = true;
            for (let i = 0; i < aimDots.length; i++) {
              const idx = Math.min(curAim.pts.length - 1, Math.round(((i + 2.5) / (aimDots.length + 3)) * (curAim.pts.length - 1)));
              const pt = p2t(curAim.pts[idx].x, curAim.pts[idx].y, curAim.pts[idx].z);
              aimDots[i].position.set(pt.x, pt.y, pt.z);
            }
            const lp = p2t(curAim.tx, curAim.ty, 0);
            aimCoreRing.position.set(lp.x, 0.05, lp.z);
            aimMaxRing.position.set(lp.x, 0.04, lp.z);
            aimChestBeam.position.set(lp.x, E.HC * 0.5, lp.z);
            aimChestOrb.position.set(lp.x, E.HC, lp.z);
            const arcCol = curAim.outOfRange ? 0xef4444 : (curAim.laneBlocked ? 0xf97316 : (curAim.lockedId ? 0x4ade80 : 0x38bdf8));
            aimArcMat.color.setHex(arcCol); aimDotMat.color.setHex(arcCol); aimCoreMat.color.setHex(arcCol);
          }

          if (showAimHud && charging) {
            $('chargeWrap').style.display = 'block';
            $('chargeTierLbl').style.display = 'block';
            if (qbAimMode === 'free') {
              const pctPwr = Math.round(freeCh * 100);
              $('chargeFill').style.width = pctPwr + '%';
              $('chargeTierLbl').textContent = `力度 ${pctPwr}% · ${(curAim.pass.sol.dM * MY).toFixed(0)}码`;
            } else {
              $('chargeFill').style.width = Math.max(12, Math.round(loft01 * 100)) + '%';
              $('chargeTierLbl').textContent = loft01 < 0.25 ? '⚡ 平快' : (loft01 < 0.62 ? '🌊 弧线' : '🌈 高吊');
            }
          } else {
            $('chargeWrap').style.display = 'none';
            if (showAimHud && qbAimMode === 'lock' && baseLoft > 0.05) {
              $('chargeTierLbl').style.display = 'block';
              $('chargeTierLbl').textContent = `预设: ${baseLoft < 0.35 ? '⚡平快' : (baseLoft < 0.65 ? '🌊弧线' : '🌈高吊')}`;
            } else {
              $('chargeTierLbl').style.display = 'none';
            }
            if (showAimHud) {
              if (fpsState.phase === 'LIVE' && myEnt.py >= fpsState.los * YM - 0.38) hintTxt = '⚠️ 过线禁传';
              else if (curAim.outOfRange) hintTxt = '⚠️ 超出臂力';
              else if (curAim.laneBlocked && tier === 1) hintTxt = '⚠️ 路径有防守';
            }
          }

          if (showAimHud && now - lastChipT > 140) {
            lastChipT = now;
            updateQbRecChipsInPlace(curAim.recs, curAim.lockedId);
          }
        } else { aimGroup.visible = false; $('chargeWrap').style.display = 'none'; $('chargeTierLbl').style.display = 'none'; }
      } else { aimGroup.visible = false; curAim = null; $('chargeWrap').style.display = 'none'; $('chargeTierLbl').style.display = 'none'; }

      if (tier < 3 && !myNoUi && !myEnt.io && b[0] === 0 && carId) {
        const carEnt = snapB.e[b[1]];
        const cd = Math.hypot(carEnt[1] - myEnt.px, carEnt[2] - myEnt.py);
        if (cd <= 2.08) {
          ring.style.display = 'block'; ring.classList.add('pull');
          hintTxt = cd <= 1.58 ? '左键拔旗 / F 飞扑' : 'F 飞扑拔旗';
        }
      } else if (tier < 3 && !myNoUi && !myEnt.io && b[0] === 1) {
        const bd = Math.hypot(bx - myEnt.px, by - myEnt.py);
        const fx = -Math.sin(camera.rotation.y), fy = Math.cos(camera.rotation.y);
        const dotB = bd > 0.25 ? (fx * (bx - myEnt.px) + fy * (by - myEnt.py)) / bd : 1;
        if (bd <= 5.5) {
          ring.style.display = 'block'; ring.classList.add('pull');
          hintTxt = dotB < 0.25 ? '⚠️ 转头看球才能抄截' : '右键抄截 / E 拍球';
        }
      } else if (tier < 3 && !myNoUi && myEnt.io && povId !== 'QB' && b[0] === 1) {
        const dLand = Math.hypot(b[8] - myEnt.px, b[9] - myEnt.py);
        const fx = -Math.sin(camera.rotation.y), fy = Math.cos(camera.rotation.y);
        const bd = Math.hypot(bx - myEnt.px, by - myEnt.py);
        const dotB = bd > 0.30 ? (fx * (bx - myEnt.px) + fy * (by - myEnt.py)) / bd : 1;
        if (dotB < 0.22 && dLand <= 8.5) {
          hintTxt = '⚠️ 背对无法接球';
        } else if (tier < 3) {
          if (dLand <= E.CATCH_CORE_R) {
            ring.style.display = 'block'; ring.classList.add('catch'); hintTxt = '左键稳接';
          } else if (dLand <= 2.25) {
            ring.style.display = 'block'; ring.classList.add('catch'); hintTxt = '左键/E 飞扑接';
          }
        }
      }

      if (hintTxt !== lastHintTxt) { lastHintTxt = hintTxt; $('reticleHint').textContent = hintTxt; }

      if (tier < 3 && !myNoUi && b[0] === 1) {
        _vProj.copy(worldBall.position).project(camera);
        if (_vProj.z > 1 || Math.abs(_vProj.x) > 0.92 || Math.abs(_vProj.y) > 0.92) {
          const sx = Math.max(40, Math.min(innerWidth - 120, (_vProj.z > 1 ? -_vProj.x : _vProj.x) * 0.5 * innerWidth + innerWidth * 0.5));
          const sy = Math.max(70, Math.min(innerHeight - 50, (_vProj.z > 1 ? _vProj.y : -_vProj.y) * 0.5 * innerHeight + innerHeight * 0.5));
          $('ballArrow').style.display = 'block'; $('ballArrow').style.left = sx + 'px'; $('ballArrow').style.top = sy + 'px';
        } else $('ballArrow').style.display = 'none';
      } else $('ballArrow').style.display = 'none';
    } else {
      aimGroup.visible = false; curAim = null; pacingGhost.visible = false;
      vm.group.visible = false; $('ballArrow').style.display = 'none';
      eyeOwner = null;
      field.overhead(camera,_vProj,fpsState,snapB,lobby);
    }
  }

  updateReceiverLabels();coachDuringPlay();guideRun();
  ballShadow.update(curSnap ? (worldBall.visible ? worldBall : (vm.group.visible && vm.ball.visible ? vm.ball : null)) : null);
  env.updateDaylight(camera,dt);
  for(const av of playerMeshes.values()) if(av.g.visible) av.g.updateMatrixWorld();
  athleteBatches.sync();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  applyCameraFov(curAppliedHFov || myHFov);
  renderer.setSize(innerWidth, innerHeight);
  if (fpsState?.huddleOpen) huddleBoard.render();
  if(filmModalOpen)filmCanvas.renderFrame(replayIdx);
});

window.addEventListener('error', e => toastEvent('⚠️ ' + (e.message || '运行异常'), '#ef4444'));
window.addEventListener('unhandledrejection', e => toastEvent('⚠️ ' + (e.reason?.message || e.reason || '异步异常'), '#ef4444'));
if (!from2d) $('joinOverlay').classList.add('show');

let latestPublicUrl = '', networkInfo=null;
let tunnelPollTimer = null;

function renderServerNetworkInfo(d) {
  networkInfo=d;
  const room=encodeURIComponent(fpsState?.room||initRoom);
  $('rooms').querySelector('h3+p').textContent = d.localOnly
    ? '当前仅本机可访问。要邀请队友，请改用 start_lan.command。'
    : '同一局域网内，队友打开下方地址即可进入当前房间。';
  const ips=(d.ips||[]).map(ip=>'http://'+ip+':'+d.port);
  $('lanUrlsBox').replaceChildren(...(ips.length?ips:[location.origin]).map(origin=>{
    const line=document.createElement('div');line.className='row';
    const code=document.createElement('code'),copy=document.createElement('button');
    code.textContent=origin+'/?room='+room;
    copy.textContent='复制';
    copy.onclick=async()=>{
      if(sandbox){copy.textContent='练习完成';return;}
      try{await navigator.clipboard.writeText(code.textContent);copy.textContent='已复制';}
      catch{const r=document.createRange();r.selectNodeContents(code);getSelection().removeAllRanges();getSelection().addRange(r);copy.textContent='请手动复制';}
    };
    line.append(code,copy);return line;
  }));
  if(sandbox){$('btnStartTunnel').disabled=true;return;}
  $('stopTunnel').hidden=!d.isLocalHost||!['starting','ready'].includes(d.tunnelStatus);
  $('stopTunnel').onclick=async()=>{await fetch('/api/tunnel/stop',{method:'POST'});fetchInfo();};
  const isHostLocal = !!d.isLocalHost;
  const startBtn = $('btnStartTunnel');
  const copyBtn = $('btnCopyPublicUrl');
  const box = $('publicUrlBox');
  startBtn.style.display = isHostLocal ? '' : 'none';
  if (d.tunnelStatus === 'ready' && d.publicUrl) {
    const rmCode = room;
    latestPublicUrl = `${d.publicUrl}/?room=${rmCode}`;
    startBtn.disabled = false;
    startBtn.textContent = `✅ 公网联机已就绪 (${d.tunnelProvider || 'tunnel'})`;
    copyBtn.style.display = '';
    box.innerHTML = `<span style="color:#4ade80;font-weight:700">🌐 跨BSSID/学校网/外网可直连：</span><code>${latestPublicUrl}</code>`;
  } else if (d.tunnelStatus === 'starting') {
    startBtn.disabled = true;
    startBtn.textContent = '⏳ 正在创建公网 HTTPS/WSS 隧道...';
    copyBtn.style.display = 'none';
    box.textContent = '正在打通跨路由器隧道 (约 3-8 秒)，请稍候...';
    if (!tunnelPollTimer) {
      tunnelPollTimer = setTimeout(() => {
        tunnelPollTimer = null;
        fetchInfo();
      }, 1200);
    }
  } else if (d.tunnelStatus === 'error') {
    startBtn.disabled = false;
    startBtn.textContent = '🔄 重试开启跨BSSID公网链接';
    copyBtn.style.display = 'none';
    box.innerHTML = `<span style="color:#fb923c">${d.tunnelError || '隧道启动失败'}</span>`;
  } else {
    startBtn.disabled = false;
    box.textContent=isHostLocal?'':'请在主机上开启公网联机。';
    startBtn.textContent = '开启公网链接';
    copyBtn.style.display = 'none';
  }
}

function fetchInfo() {
  if(sandbox)return;
  fetch('/api/info').then(r => r.json()).then(renderServerNetworkInfo).catch(() => {});
}

$('btnStartTunnel').onclick = () => {
  $('btnStartTunnel').disabled = true;
  $('btnStartTunnel').textContent = '⏳ 正在启动隧道...';
  fetch('/api/tunnel/start', { method: 'POST' })
    .then(r => r.json())
    .then(d => { fetchInfo(); if (d.tunnelStatus === 'error') $('publicUrlBox').textContent = d.tunnelError || '启动失败'; })
    .catch(() => { $('btnStartTunnel').disabled = false; });
};

$('btnCopyPublicUrl').onclick = async () => {
  if (!latestPublicUrl) return;
  try {
    await navigator.clipboard.writeText(latestPublicUrl);
    $('btnCopyPublicUrl').textContent = '✅ 已复制!';
    setTimeout(() => { $('btnCopyPublicUrl').textContent = '📋 复制公网链接'; }, 1500);
  } catch (_) {
    toastEvent('请手动复制上方公网链接: ' + latestPublicUrl, '#38bdf8');
  }
};

const labels=quickKeys.map((id,i)=>{
  const label=document.createElement('span');label.textContent=i+1;
  label.onpointerdown=e=>{
    if(fpsState?.phase==='LIVE'&&isMyThrowEligible()&&!document.pointerLockElement){
      e.preventDefault();sendInput({quickTgt:id,quickLoft:e.shiftKey});
    }
  };
  $('receivers').append(label);
  return label;
});
function updateReceiverLabels(){
  const active=hasEnteredArena&&mySlot==='QB'&&fpsState?.assistTier<3&&!filmModalOpen&&!myNoUi&&
    fpsState.phase!=='POST_PLAY'&&isMyThrowEligible();
  $('qbPassBar').hidden=!active||fpsState.phase!=='LIVE'||(fpsState.assistTier===1&&!document.pointerLockElement&&qbAimMode==='lock');
  $('receivers').hidden=!active||fpsState.assistTier!==1||qbAimMode==='free'||!!document.pointerLockElement;
  if($('receivers').hidden)return;
  let left=0,right=0;
  for(let i=0;i<labels.length;i++){
    const p=playerMeshes.get(quickKeys[i]),el=labels[i];
    if(!p?.g.visible){el.hidden=true;continue;}
    _vProj.copy(p.g.position);_vProj.y+=2.06;_vProj.project(camera);
    const x = _vProj.z>1 ? -_vProj.x : _vProj.x;
    const edge = _vProj.z>1 || Math.abs(x)>.95;
    const side = x<0?-1:1;
    el.hidden=false;
    const main=quickKeys[i]===fpsState.offLayout.tgt&&fpsState.offLayout.type!=='run';
    const preview=fpsState.phase==='PRE_SNAP'&&fpsState.drill!=='qb_read';
    const practice=fpsState.drill==='scrimmage'&&fpsState.mode==='drill'&&fpsState.clientCount===1;
    const dist=curAim?.recs?.find(r=>r.id===quickKeys[i])?.sep;
    el.classList.toggle('suggested',main&&(preview||practice && (dist==null||dist>=1.3)));
    const n = edge?(side<0?'‹ '+(i+1):(i+1)+' ›'):String(i+1);
    if(el.textContent!==n)el.textContent=n;
    const stack = edge?(side<0?left++:right++):0;
    if(el.hidden)continue;

    el.style.setProperty('--quality',dist>=2.2?'#86f9a2':dist>=1.3?'#ffd176':'#ff7777');
    el.style.left=(edge?(side<0?29:innerWidth-29):(.5+x*.5)*innerWidth)+'px';
    el.style.top=(edge?innerHeight*.35+stack*41:Math.max(96,Math.min(innerHeight-68,(.5-_vProj.y*.5)*innerHeight)))+'px';
  }
}
let finger=null,draggedView=false;
const surface=renderer.domElement;
surface.addEventListener('pointerdown',e=>{
  draggedView=false;
  const mouse=e.pointerType==='mouse';
  if(mySlot==='SPEC'||!hasEnteredArena||filmModalOpen||document.pointerLockElement||
    (mouse&&(e.button!==0||mySlot!=='QB'||fpsState?.assistTier!==1||qbAimMode!=='lock')))return;
  surface.setPointerCapture(e.pointerId);
  finger={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.pointerId};
});
surface.addEventListener('pointermove',e=>{
  if(e.pointerId!==finger?.id)return;
  if(!draggedView&&Math.hypot(e.clientX-finger.startX,e.clientY-finger.startY)<5)return;
  draggedView=true;
  myYaw-=(e.clientX-finger.x)*.006*mySens;
  myPitch=THREE.MathUtils.clamp(myPitch-(e.clientY-finger.y)*.005*mySens*(myInvertY?-1:1),-1.15,1.15);
  gaze.manualUntil=performance.now()+850;
  finger.x=e.clientX;finger.y=e.clientY;
});
surface.onlostpointercapture=()=>{finger=null;};
const stick=$('stick');
function moveStick(e){
  if(!stick.hasPointerCapture(e.pointerId))return;
  if(canGuideRun()){stopGuide();keyOverride=true;}
  const r=stick.getBoundingClientRect(),dx=e.clientX-r.x-r.width/2,dy=e.clientY-r.y-r.height/2;
  const d=Math.hypot(dx,dy),mul=Math.min(1,37/Math.max(1,d));
  stick.firstElementChild.style.transform='translate('+dx*mul+'px,'+dy*mul+'px)';
  keys.KeyW=dy*mul<-12;keys.KeyS=dy*mul>12;keys.KeyA=dx*mul<-12;keys.KeyD=dx*mul>12;
  keys.ShiftLeft=d>44;
}
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);moveStick(e);};
stick.onpointermove=moveStick;
function clearInput(){
  stopGuide();
  for(const k in keys)keys[k]=false;
  for(const k in queuedActs)queuedActs[k]=false;
  stick.firstElementChild.style.transform='';
  charging=false;lockedTargetId=lockedFreeSpot=null;
  if(hasEnteredArena&&fpsState?.phase==='LIVE')sendInput();
}
stick.onlostpointercapture=clearInput;
window.addEventListener('blur',clearInput);
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)clearInput();});
$('showActions').onclick=()=>{
  const expanded=$('showActions').getAttribute('aria-expanded')!=='true';
  $('showActions').setAttribute('aria-expanded',String(expanded));
  $('showActions').textContent=expanded?'收起':'更多动作';
};
function updateTouchActions(){
  const off=fpsState.slots.off.includes(mySlot);
  const actions=mySlot==='SPEC'?[]:mySlot==='QB'?[['传球','pass'],['假传','fakeAct'],['交递','handoffAct'],['变向','cut']]:
    off?[['接球','catchAct'],['跳接','jumpAct'],['飞扑','diveAct'],['闪避','juke']]:
    [['拔旗','pullAct'],['抄截','intAct'],['拍球','swatAct'],['飞扑','lungeAct']];
  $('actions').replaceChildren(...actions.map(([title,act])=>{
    const b=document.createElement('button');b.textContent=title;
    b.onpointerdown=e=>{
      e.preventDefault();
      if(act==='pass'){
        b.setPointerCapture(e.pointerId);
        charging=true;chargeStart=performance.now();downYaw=myYaw;downPitch=myPitch;
        lockedTargetId=curAim?.lockedId||null;
      }else sendInput({[act]:true});
    };
    b.onpointerup=()=>{
      if(act==='pass'&&charging)window.dispatchEvent(new MouseEvent('mouseup',{button:0}));
    };
    b.onpointercancel=()=>{charging=false;};
    return b;
  }));
}

// The room stays at the line of scrimmage. Only this player advances the
// local copy. Joining players and changes of formation always take priority.
function createSoloPractice() {
  const dialog = $('slowPlay'),
    primary = $('stepAction'),
    alt = $('stepAlt'),
    right = $('stepRight'),
    target = $('stepTarget'),
    buttons = $('passChoices'),
    label = $('stepText');
  let game,
    slot,
    config,
    signature,
    phase,
    choice,
    acc = 0,
    epoch = 0,
    paused = false,
    replay = 0;
  let pins = [],
    frame = null,
    cut = false,
    objective = '';
  const eligible = () =>
    !sandbox &&
    fpsState?.phase === 'PRE_SNAP' &&
    fpsState.assistTier === 1 &&
    soloPractice(fpsState, mySlot);
  const current = () =>
    JSON.stringify([
      fpsState.room,
      mySlot,
      fpsState.play,
      fpsState.def,
      fpsState.offLayout,
      fpsState.defLayout,
      fpsState.los,
      fpsState.rosterPreset,
    ]);
  const num = (id) =>
    id === 'QB' ? 7 : quickKeys.includes(id) ? quickKeys.indexOf(id) + 1 : 8 + config.slots.def.indexOf(id);
  const who = (id) => (id === game.me.id ? '你' : num(id) + ' 号');
  const description = () => {
    const { sim, def } = game;
    const a = sim.ents.find((p) => p.pullSuccess),
      b = sim.ents.find((p) => p.id === sim.contestedBy) || sim.ents.find((p) => p.pbuCount);
    const carrier = sim.caughtBy || sim.ents[sim.b.car]?.id || sim.ents[sim.tgI]?.id;
    const yards = Math.round(Math.abs(sim.yds || 0) * 10) / 10 + ' 码';
    const gain = '蓝队' + (sim.yds < 0 ? '退了 ' : '推进 ') + yards;
    if (sim.out === 'TD') return [def ? '蓝队达阵' : '达阵得分！', who(carrier) + '带球越过了得分线'];
    if (a)
      return [
        who(a.id) + '拔掉了' + (carrier === game.me.id ? '你的' : ' ' + who(carrier) + '的') + '旗',
        gain + '，拔旗后就要停球',
      ];
    if (sim.out === 'INT') return [(b ? who(b.id) : '红队') + '抢到了球', '防守方接住了传球，这次进攻结束'];
    if (sim.out === 'OOB') return ['持球人跑出边线', gain + '，出界后要停球'];
    if (sim.out === 'FLAG') return ['持球人倒地', gain + '，倒地后要停球'];
    if (sim.failType === 'BAD_HANDOFF') return ['交球没成功', '跑卫离四分卫太远，没能拿到球'];
    if (sim.failType === 'PEN') return ['这球犯规了', sim.txt.replace(/^[^一-龥]+/, '')];
    if (b || sim.failType === 'PBU')
      return [(b ? who(b.id) : '红队') + '把球拍掉了', '球没接住，这一档结束，不用再拔旗'];
    if (sim.failType === 'OOB') return ['球飞出了边线', '传球没接成，下一次试试离边线远一点'];
    if (sim.out === 'SACK' || sim.failType === 'SACK') return ['四分卫没能出手', '传球前被拦住，这一档结束'];
    if (sim.failType === 'DROP') return ['球没接稳', '球在接住前落地，这一档结束'];
    if (sim.out === 'INC') return ['这球没传成', '接球人没能接住，进攻停在原地'];
    return ['这一档结束', sim.txt || gain];
  };
  function prompt(head, detail, action, more, last) {
    label.firstElementChild.textContent = head;
    label.lastElementChild.textContent = detail || '';
    for (const [button, text] of [
      [primary, action],
      [alt, more],
      [right, last],
    ]) {
      button.hidden = !text;
      button.textContent = text || '';
    }
    $('stepButtons').hidden = !action;
    dialog.dataset.phase = phase;
    if (!primary.hidden) primary.focus({ preventScroll: true });
    else dialog.focus({ preventScroll: true });
  }
  function refresh() {
    acc = 0;
    phase = game.stage;
    if (phase === 'throw' || phase === 'ready') cut = true;
    dialog.dataset.phase = phase;
    buttons.replaceChildren();
    pins = [];
    const { def, me, focus, sim } = game,
      isQB = slot === 'QB',
      rush = me.role === 'blitz';
    const actor = who(focus),
      name = position(slot);
    const aim = sim.ents[sim.tgI]?.id;
    const role = def
      ? rush
        ? '先追蓝队 7 号。球传出去，就换追接球人。'
        : me.role === 'man'
          ? '贴近你要盯的蓝队球员。'
          : '先到白点指向的位置，守住这片区域。'
      : isQB
        ? sim.type === 'run'
          ? '把球交给跑卫，让他往前冲。'
          : '开球后，选一位没人盯的队友传球。'
        : sim.type === 'pass'
          ? '沿白点跑，球传来时会停下等你接。'
          : '跟着白点跑，观察跑卫拿球。';
    objective = '';
    switch (phase) {
      case 'ready':
        prompt('你是' + (def ? '红队' : '蓝队') + name, role, '分步开球');
        break;
      case 'pressure':
        prompt(
          rush ? '7 号还拿着球' : '球还在四分卫手里',
          rush ? '继续靠近他，够得到腰旗时会停下。' : '跟住进攻球员，留意四分卫传给谁。',
          rush ? '继续追' : '继续防守',
        );
        break;
      case 'route':
        prompt('队友在等你跑出空位', '沿白点继续跑，球来时再回头。', '继续跑');
        break;
      case 'throw': {
        const opponents = sim.ents.filter((p) => !p.io);
        const mates = sim.ents
          .filter((p) => p.io && p.id !== slot)
          .map((p) => ({
            id: p.id,
            space: Math.min(...opponents.map((d) => Math.hypot(p.x - d.x, p.y - d.y))),
          }))
          .sort((a, b) => b.space - a.space);
        if (!mates.length) {
          prompt('没有接球人', '换一套有接球手的战术再试。', '换位置');
          break;
        }
        choice = mates[0].id;
        prompt('传给谁？', '点队友传球。' + who(choice) + '身边最空。', '传给 ' + who(choice));
        for (const { id } of mates) {
          const node = document.createElement('button');
          node.type = 'button';
          node.textContent = num(id);
          node.className = 'passOption' + (id === choice ? ' recommended' : '');
          node.setAttribute('aria-label', '传给' + who(id) + position(id));
          node.onclick = () => advance(id);
          buttons.append(node);
          pins.push({ node, id });
        }
        break;
      }
      case 'handoff':
        prompt('跑卫来接球了', '把球交到他手里，由他往前跑。', '交球');
        break;
      case 'switch':
        prompt('球传给了 ' + who(aim), '不用再追四分卫。跟着球，换防接球人。', '追 ' + who(aim));
        break;
      case 'contest':
        prompt('球快到了！', '拍掉球就能阻止接球，也可以试着抢下它。', '拍掉球', '抢球');
        break;
      case 'incoming':
        prompt('球朝你飞来了', '先跑向金色落点，球到手边再接。', '跑向落点');
        break;
      case 'catch':
        prompt('现在伸手接球', '看着来球，把它接稳。', '接球');
        break;
      case 'flight':
        prompt('球飞向 ' + who(aim), '换到接球人身上，接住自己传出的球。', '我来接', '看队友接');
        break;
      case 'track':
        prompt(
          '球要落下了',
          def ? '队友离球更近，看看他能不能拦住。' : '看接球人能不能在防守前接住球。',
          '看落点',
        );
        break;
      case 'pull':
        prompt('够近了！', '拔掉持球人腰间的黄旗，进攻就会停下。', '拔旗');
        break;
      case 'pursue':
        prompt(actor + '拿着球', '跟紧他，靠近了才能拔旗。', '追上他');
        break;
      case 'watch':
        prompt(actor + '拿着球', '你可以接手带球，也可以看队友跑完。', '我来跑', '看他跑');
        break;
      case 'drive':
        prompt('球在你手里', '选个方向，躲开红队继续冲。', '直跑', '向左', '向右');
        break;
      case 'done': {
        const [head, detail] = description();
        prompt(head, detail, '再来一球', '慢回放');
        if (me.pullSuccess || me.pbuCount || (!def && sim.out === 'TD')) sfx.td();
        else sfx.whistle();
        break;
      }
    }
    if (phase === 'switch' || phase === 'incoming' || phase === 'flight') sfx.throw();
    if ((phase === 'drive' || phase === 'watch' || phase === 'pursue') && game.frames.at(-2)?.b[0] === 1)
      sfx.catch();
    if (phase === 'pull' || phase === 'catch' || phase === 'contest') beep(843, 0.103);
  }
  function begin() {
    game = E.pacedPractice(config, slot);
    frame = game.frames[0];
    cut = true;
    paused = false;
    replay = 0;
    refresh();
  }
  function togglePause() {
    paused = !paused;
    if (paused) prompt('已暂停', '准备好再继续。', '继续');
    else prompt(objective, '', '暂停');
  }
  function advance(id) {
    if (!game) return;
    if (phase === 'motion' || phase === 'film') {
      togglePause();
      return;
    }
    if (phase === 'done') {
      if (id === 'film') {
        replay = 0;
        cut = true;
        frame = game.frames[0];
        phase = 'film';
        objective = '慢动作回放';
        prompt(objective, '', '暂停');
        return;
      }
      begin();
      return;
    }
    if (phase === 'throw' && !pins.length) {
      $('slowRole').click();
      return;
    }
    if (phase === 'ready') sfx.hike();
    else if (phase === 'contest' || phase === 'pull') sfx.whoosh();
    else if (phase === 'catch') sfx.ballAir();
    else beep(512, 0.085, 'sine', 0.046);
    const action = phase === 'throw' ? id || choice : id;
    objective =
      id === 'observe'
        ? alt.textContent
        : phase === 'throw'
          ? '传给 ' + who(action)
          : id === 'left'
            ? '向左跑'
            : id === 'right'
              ? '向右跑'
              : id === 'intercept'
                ? '试着抢球'
                : primary.textContent;
    game.resume(action);
    if (game.stage !== 'motion') {
      refresh();
      return;
    }
    phase = 'motion';
    paused = false;
    acc = 0;
    buttons.replaceChildren();
    pins = [];
    prompt(objective, '', '暂停');
  }
  primary.onclick = () => advance();
  alt.onclick = () =>
    advance(
      phase === 'done' ? 'film' : phase === 'drive' ? 'left' : phase === 'contest' ? 'intercept' : 'observe',
    );
  right.onclick = () => advance('right');
  target.onclick = () => advance();
  dialog.addEventListener('click', (e) => {
    if (phase !== 'throw' || e.target.closest('button,#slowDeck,header')) return;
    const near = pins
      .filter((p) => p.body)
      .map((pin) => ({
        id: pin.id,
        distance: Math.hypot(pin.body.x - e.clientX, pin.body.y - e.clientY),
        r: pin.radius,
      }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (near && near.distance < near.r) advance(near.id);
  });
  function close() {
    epoch++;
    game = null;
    frame = null;
    if (dialog.open) dialog.close();
    document.body.classList.remove('soloTime');
    $('slowSwitch').hidden = !eligible();
    lastFrameT = 0;
    clearInput();
  }
  async function start() {
    if (!eligible() || dialog.open || !hasEnteredArena || filmModalOpen || fpsState.huddleOpen) return;
    const request = ++epoch;
    signature = current();
    slot = mySlot;
    game = null;
    phase = 'loading';
    clearInput();
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.add('soloTime');
    dialog.showModal();
    prompt('正在布置球场', '');
    try {
      const response = await fetch('/api/3d/room?room=' + encodeURIComponent(fpsState.room), {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('球场信息暂时不可用');
      const room = await response.json();
      if (epoch !== request) return;
      if (!eligible() || current() !== signature || room.clientCount !== 1 || room.phase !== 'PRE_SNAP') {
        close();
        return;
      }
      config = { ...room, rulesMode: fpsState.rulesMode };
      begin();
    } catch (err) {
      if (epoch !== request) return;
      console.warn(err);
      prompt('没能读到阵型', '请回首页重试，或切到实时模式。');
    }
  }
  $('slowHome').onclick = () => {
    close();
    home();
  };
  $('slowRole').onclick = () => {
    close();
    home();
    field.pickRoom();
  };
  $('slowReal').onclick = () => {
    close();
    updateVisibleOverlays();
    $('snapBtn').focus({ preventScroll: true });
  };
  $('slowSwitch').onclick = () => {
    $('morePlay').open = false;
    start();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    $('slowHome').click();
  };
  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (phase === 'throw' && /^[1-9]$/.test(e.key)) {
      const mate = pins.find((p) => num(p.id) === +e.key);
      if (mate && !e.repeat) advance(mate.id);
    }
    if (phase === 'drive' && ['ArrowLeft', 'ArrowRight'].includes(e.code) && !e.repeat) {
      e.preventDefault();
      advance(e.code === 'ArrowLeft' ? 'left' : 'right');
    }
    if ((e.code === 'Space' || e.code === 'Enter') && (e.target === dialog || e.target === primary || e.repeat)) {
      e.preventDefault();
      if (!e.repeat) advance();
    }
  });
  window.addEventListener('blur', () => {
    if (game && ['motion', 'film'].includes(phase) && !paused) togglePause();
  });
  function sync() {
    $('slowSwitch').hidden = !eligible();
    if (
      dialog.open &&
      (!eligible() || current() !== signature || fpsState.huddleOpen || filmModalOpen || !hasEnteredArena)
    ) {
      const joined = fpsState.clientCount > 1;
      close();
      if (joined) notify('有人加入，已回到实时球场');
    }
  }
  let lastIdleDraw = 0;
  function tick(dt, now) {
    if (!game) return;
    if (paused || !['motion', 'film'].includes(phase)) {
      if (!cut && now - lastIdleDraw < 32) return;
      lastIdleDraw = now;
    }
    if (!document.hidden && !paused) {
      if (phase === 'film') {
        replay += (dt * 0.29) / E.DT;
        frame = game.frames[Math.min(game.frames.length - 1, Math.floor(replay))];
        if (replay >= game.frames.length) refresh();
      } else if (phase === 'motion') {
        acc += dt * (game.sim.b.st === 1 ? 0.151 : 0.339);
        while (acc >= E.DT) {
          acc -= E.DT;
          game.step();
          frame = game.frames.at(-1);
          if (game.stage !== 'motion') {
            refresh();
            break;
          }
        }
      }
    }
    const flight = frame.b[0] === 1;
    const focus = flight ? frame.tg : frame.e[frame.b[1]]?.[0] || frame.tg;
    const { def, me } = game;
    const self = phase === 'film' ? game.changes.findLast((c) => c.frame <= replay)?.id || slot : me.id;
    const plain = phase === 'ready' || phase === 'pressure' || phase === 'route' || phase === 'drive';
    const destination = plain ? game.destination() : null;
    const isMark = game.stage !== 'throw' && focus !== self && phase !== 'done';
    const { points, ball, flag } = cove.pitch(now, frame, {
      self,
      stage: phase,
      def,
      focus,
      number: num,
      mark: isMark,
      cut,
      destination,
      off: config.slots.off,
      width: config.w * YM,
      wide: phase === 'throw',
      intercept: phase === 'done' && game.sim.out === 'INT' ? game.sim.ents.find((p) => p.pbuCount)?.id : null,
      win: phase === 'done' && (me.pullSuccess || me.pbuCount || (!def && game.sim.out === 'TD')),
    });
    cut = false;
    const bound = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function place(node, pt, off = 0) {
      node.style.left = bound(pt.x, 31, innerWidth - 31) + 'px';
      node.style.top = bound(pt.y + off, innerHeight < 500 ? 59 : 83, innerHeight * 0.764) + 'px';
    }
    const you = $('stepYou');
    you.hidden = phase === 'throw';
    place(you, points[self].foot, 18);
    target.hidden = (!isMark && !flight) || phase === 'film' || phase === 'motion' || phase === 'done';
    if (!target.hidden) {
      const point =
        phase === 'pull' ? flag : flight && ['catch', 'contest'].includes(phase) ? ball : points[focus].top;
      const text = phase === 'pull' ? '旗' : point === ball ? '球' : num(focus) + ' 号';
      target.classList.toggle('ballPoint', point === ball || point === flag);
      if (target.textContent !== text) target.textContent = text;
      place(target, point, point === flag || point === ball ? 0 : -19);
    }
    const used = [];
    for (const pin of pins) {
      const pt = points[pin.id].top;
      pin.body = points[pin.id].body;
      pin.radius = Math.max(24, 0.64 * Math.abs(pt.y - points[pin.id].foot.y));
      let left = bound(pt.x, 28, innerWidth - 28),
        top = bound(pt.y - 21, innerHeight < 500 ? 74 : 92, innerHeight * 0.714);
      const size = pin.node.offsetWidth + 4;
      for (let j = 0; j < 10 && used.some((p) => Math.hypot(p.x - left, p.y - top) < size); j++) {
        const angle = j * pi * 0.69;
        left = bound(pt.x + Math.sin(angle) * size, 28, innerWidth - 28);
        top = bound(pt.y - 26 - Math.cos(angle) * size, innerHeight < 500 ? 74 : 92, innerHeight * 0.714);
      }
      used.push({ x: left, y: top });
      place(pin.node, used.at(-1));
    }
  }
  return {
    sync,
    start,
    close,
    tick,
    get active() {
      return dialog.open;
    },
  };
}
function initFirstBall() {
  const dialog = $('firstBall'),
    action = $('lessonAct'),
    prompt = $('lessonPrompt');
  const mate = $('openMate'),
    covered = $('guardedMate'),
    pin = $('fieldMark'),
    you = $('playerMark'),
    ballPin = $('ballMark');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let play,
    age = 0,
    clock = 0,
    held = false,
    hint = false,
    pointer = null,
    stride = 0;
  let hitAreas = [];
  const phases = {
    ready: ['球在你手里', '开球后，看看哪位蓝队队友身边没人', '开球', '空格', 'snap'],
    snap: ['队友在跑位', '等他们停下，再选人传球'],
    choose: ['传给没人防的队友', '点蓝队球员，或点他头顶的数字'],
    pass: ['传出去了！', '球正飞向 6 号，换你来接'],
    receive: ['现在你是 6 号', '点一下球，把它接住', '接球', '左键', 'catch'],
    catch: ['双手接稳！', ''],
    run: ['接住了！', '带球跑过黄线就能得分', '按住往前跑', 'W'],
    scored: ['达阵得分！', '带球越过得分线，进攻就成功了', '换边防守', '空格', 'defend'],
    chase: ['换你当红队了', '追上拿球的人，拔掉他腰间的旗', '按住追上他', 'W'],
    pull: ['够近了！', '点他腰间的黄旗，拦住这次进攻', '拔旗', '左键', 'flag'],
    complete: ['拔旗成功！', '你学会了传球、接球得分和拔旗', '自由练习', '空格', 'finish'],
    retry: ['再试一次', '动作慢一点也没关系', '重新开始', '空格', 'retry'],
  };
  const running = () => play.phase === 'run' || play.phase === 'chase';
  const say = (title, text) => {
    prompt.firstElementChild.textContent = title;
    prompt.lastElementChild.textContent = text;
  };
  function nudge(wrong) {
    hint = true;
    dialog.classList.add('hinted');
    say(wrong ? '右边的队友被盯住了' : '左边的队友身边没人防', '点亮起来的数字 6，把球传给他');
    if (wrong) {
      beep(260, 0.12, 'sine', 0.055);
      if (!reduced.matches)
        covered.animate([{ translate: '0' }, { translate: '-7px' }, { translate: '7px' }, { translate: '0' }], {
          duration: 240,
        });
    }
  }
  function celebrate() {
    if (reduced.matches) return;
    const burst = $('goalBurst');
    burst.replaceChildren();
    for (let i = 0; i < 44; i++) {
      const flake = document.createElement('i');
      flake.style.background = ['#ffdf32', '#57cbff', '#fff', '#ff6868'][i % 4];
      burst.append(flake);
      const sign = i % 2 ? 1 : -1;
      flake.animate(
        [
          { transform: 'translate(' + sign * 48 + 'vw, 0) rotate(0deg)' },
          {
            transform:
              'translate(' +
              sign * (25 * Math.random()) +
              'vw, -' +
              (25 + Math.random() * 39) +
              'vh) rotate(280deg)',
            offset: 0.44,
          },
          { transform: 'translate(' + -sign * 30 * Math.random() + 'vw, 40vh) rotate(620deg)' },
        ],
        { duration: 1100 + Math.random() * 750, delay: Math.random() * 170, fill: 'both' },
      );
    }
  }
  function refreshLesson() {
    age = 0;
    clock = 0;
    held = hint = false;
    pointer = null;
    const key = play.phase,
      [title, text, label, shortcut] = phases[key];
    $('skipLesson').firstChild.nodeValue = fpsState.phase === 'POST_PLAY' ? '下一球' : '跳过教学';
    const choose = key === 'choose',
      done = key === 'complete';
    dialog.dataset.phase = key;
    dialog.classList.remove('hinted', 'holding');
    const step = done ? 3 : play.defense ? 2 : ['pass', 'receive', 'catch', 'run', 'scored'].includes(key) ? 1 : 0;
    Array.from($('lessonSteps').children).forEach((li, i) => {
      li.classList.toggle('achieved', i < step);
      li.classList.toggle('current', i === step);
      li.firstElementChild.textContent = i < step ? '✓' : i + 1;
    });
    say(title, text);
    action.hidden = !label;
    action.firstElementChild.textContent = sandbox && done ? '选下一项' : label || '';
    action.querySelector('kbd').textContent = shortcut || '';
    action.classList.toggle('hold', running());
    mate.hidden = covered.hidden = !choose;
    ballPin.hidden = key !== 'receive' && key !== 'pull';
    pin.hidden = you.hidden = true;
    $('skipLesson').hidden = done;
    $('nextLessons').hidden = !done || sandbox;
    if (sandbox) $('skipLesson').firstChild.nodeValue = '回到课程';

    if (done) passed('first');
    if (!reduced.matches) {
      $('lessonDeck').animate(
        [
          { opacity: 0, translate: '0 12px' },
          { opacity: 1, translate: '0' },
        ],
        { duration: 185 },
      );
    }
    if (key === 'ready') beep(590, 0.135, 'sine', 0.061);
    if (key === 'snap') sfx.hike();
    if (key === 'pass') sfx.throw();
    if (key === 'receive') sfx.ballAir();
    if (key === 'run') sfx.catch();
    if (key === 'pull') beep(880, 0.12, 'sine', 0.07);
    if (key === 'scored' || done) {
      if (done) {
        sfx.flag();
      }
      sfx.td();
      celebrate();
    }
    if (key === 'chase' || key === 'ready') $('goalBurst').replaceChildren();
    if (key === 'chase' || key === 'ready') env.updateSunFocus(-play.sim.los * YM);
    if (!action.hidden) action.focus({ preventScroll: true });
    else if (choose) mate.focus({ preventScroll: true });
    else dialog.focus({ preventScroll: true });
  }
  function advance(op) {
    if (!play || !op) return;
    const phase = play.phase;
    if (op === 'finish') {
      if (sandbox) {
        academy.menu();
        return;
      }
      exit(true);
      return;
    }
    if (phase === 'choose' && op !== 'C') {
      nudge(op === 'WR1');
      return;
    }
    play.act(op);
    if (play.phase !== phase) refreshLesson();
  }
  function move(on) {
    if (!play || !running() || held === on) return;
    held = on;
    dialog.classList.toggle('holding', held);
    if (on) say(play.phase === 'chase' ? '追上拿球的人' : '跑过黄线！', '继续按住');
    if (!on) {
      say(
        play.phase === 'chase' ? '再靠近一点' : '继续往前跑',
        touchScreen.matches ? '按住黄色按钮不松手' : '按住 W 或黄色按钮不松手',
      );
    }
  }
  function start() {
    if (!fpsState || fpsState.phase === 'LIVE' || hasEnteredArena || play || ws?.readyState !== 1) return;
    for (const sheet of document.querySelectorAll('dialog.sheet[open]')) sheet.close();
    play = E.firstBall();
    clearInput();
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.add('learning');
    dialog.showModal();
    camera.clearViewOffset();
    refreshLesson();
  }
  function exit(toField = false) {
    if (!play) return;
    play = null;
    held = false;
    pointer = null;
    for (const av of playerMeshes.values()) av.pulledSide = null;
    dialog.close();
    $('goalBurst').replaceChildren();
    document.body.classList.remove('learning');

    ballTrail.reset();
    droppedFlagMesh.visible = false;
    env.updateSunFocus(-fpsState.los * YM);
    camera.clearViewOffset();
    applyCameraFov(myHFov);
    lastFrameT = 0;
    if (toField) {
      if (fpsState.phase === 'POST_PLAY' && !fpsState.pendingXP && fpsState.clientCount === 1) {
        hasEnteredArena = true;
        sendRoom({ type: 'ENTER_3D' });
        goNextSamePlay();
      } else enterField(false);
    } else field.primary().focus({ preventScroll: true });
  }
  $('learnAgain').onclick = start;
  $('skipLesson').onclick = () => exit(true);
  $('leaveLesson').onclick = () => exit();
  dialog.oncancel = (e) => {
    e.preventDefault();
    exit();
  };
  mate.onclick = () => advance('C');
  covered.onclick = () => advance('WR1');
  dialog.addEventListener('click', (e) => {
    if (!play || e.target.closest('button')) return;
    if (play.phase === 'choose') {
      const near = hitAreas.find((a) => Math.abs(a.x - e.clientX) < a.w && Math.abs(a.y - e.clientY) < a.h);
      if (near) advance(near.id);
      else nudge(false);
    } else if (play.phase === 'receive' || play.phase === 'pull' || play.phase === 'ready') {
      advance(phases[play.phase][4]);
    }
  });
  let wasHold = false;
  action.onpointerdown = (e) => {
    wasHold = play && running();
    if (!play || e.button !== 0 || !running()) return;
    e.preventDefault();
    pointer = e.pointerId;
    action.setPointerCapture(pointer);
    move(true);
  };
  action.onlostpointercapture =
    action.onpointercancel =
    action.onpointerup =
      (e) => {
        if (pointer === e.pointerId) {
          pointer = null;
          move(false);
        }
      };
  action.onclick = (e) => {
    if (play && !running() && (!e.detail || !wasHold)) advance(phases[play.phase][4]);
  };
  dialog.addEventListener('keydown', (e) => {
    if (!play || e.altKey || e.ctrlKey || e.metaKey) return;
    const code = e.code,
      key = play.phase;
    if (!['KeyW', 'ArrowUp', 'Digit1', 'Digit6', 'Numpad1', 'Numpad6', 'Enter', 'Space'].includes(code)) return;
    if (
      (code === 'Space' || code === 'Enter') &&
      e.target.closest('#leaveLesson,#skipLesson,#nextLessons,#guardedMate')
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (key === 'choose') {
      if (code.endsWith('1')) advance('WR1');
      else if (code.endsWith('6') || code === 'Enter' || code === 'Space') advance('C');
    } else if (running() && !code.match(/\d/)) move(true);
    else if (code === 'Space' || code === 'Enter') advance(phases[key][4]);
  });
  window.addEventListener('keyup', (e) => {
    if (['KeyW', 'ArrowUp', 'Space', 'Enter'].includes(e.code)) move(false);
  });
  window.addEventListener('blur', () => move(false));
  const place = (el, pt) => {
    el.hidden = false;
    el.style.left = pt.x + 'px';
    el.style.top = pt.y + 'px';
  };
  function frame(dt, now) {
    if (!play) return;
    age += dt;
    const key = play.phase;
    const slow = key === 'pass' || key === 'catch';
    if (!document.hidden) clock += dt * (slow ? 0.167 : key === 'snap' ? 0.39 : 0.58);
    while (clock >= E.DT) {
      clock -= E.DT;
      play.step(held);
      if (play.phase !== key) {
        refreshLesson();
        break;
      }
    }
    if (play.phase === 'choose' && !hint && age > 3.6) nudge(false);
    if (held && running() && (stride -= dt) <= 0) {
      stride = 0.27;
      sfx.step(true);
    }
    draw(now);
  }
  function draw(now) {
    const stage = play.phase,
      snap = E.getSnapshot(play.sim),
      def = play.defense,
      won = stage === 'complete' || stage === 'scored',
      self = def ? 'RUSH' : ['pass', 'receive', 'catch', 'run', 'scored'].includes(stage) ? 'C' : 'QB';
    const { points, ball, goal, flag } = cove.pitch(now, snap, {
      self,
      stage,
      lesson: true,
      def,
      focus: def ? 'QB' : 'C',
      win: won,
      mark: stage === 'chase',
      width: 30 * YM,
      off: ['QB', 'C', 'WR1'],
      number: (id) => ({ QB: 7, WR1: 1, C: 6, RUSH: 3, CB1: 2 })[id],
      destination:
        stage === 'run'
          ? { x: snap.e[1][1], y: E.FLEN * YM }
          : def && !won
            ? { x: snap.e[0][1], y: snap.e[0][2] }
            : null,
    });
    hitAreas = [];
    if (stage === 'choose')
      for (const [id, button] of [
        ['C', mate],
        ['WR1', covered],
      ]) {
        const p = points[id];
        place(button, p.top);
        hitAreas.push({
          id,
          ...p.body,
          w: Math.max(28, (p.foot.y - p.top.y) * 0.42),
          h: Math.max(32, (p.foot.y - p.top.y) * 0.68),
        });
      }
    if (['ready', 'run', 'chase'].includes(stage)) {
      const p = points[self];
      place(you, { x: p.foot.x, y: p.foot.y + 34 });
    }
    if (stage === 'run' && goal.y > innerHeight * 0.145 && goal.y < innerHeight * 0.45) {
      pin.textContent = '得分线';
      place(pin, goal);
    } else pin.hidden = true;
    if (stage === 'receive' || stage === 'pull') place(ballPin, stage === 'pull' ? flag : ball);
  }
  return {
    frame,
    exit,
    start,
    get active() {
      return !!play;
    },
  };
}
// A local session for guided practice. It uses the normal controls, layouts,
// result cards and film player, without a socket, a seat or an archive entry.
function practiceRoom() {
  let slot = 'QB',
    state = {
      room: '练习场',
      clientCount: 1,
      hostId: 'local',
      mode: 'drill',
      drill: 'scrimmage',
      phase: 'PRE_SNAP',
      assistTier: 1,
      w: 30,
      ez: 12,
      los: 20,
      score: { off: 0, def: 0 },
      speed: 1,
      play: 'y_cross',
      def: 'user_custom',
      rulesMode: 'yfl',
      rosterPreset: 'balanced',
      possession: 'A',
      down: 1,
      gotMid: false,
      huddleOpen: false,
      blindDef: false,
    };
  const emit = (msg) => socket.onmessage({ data: JSON.stringify(msg) });
  function layout() {
    state.offLayout = E.buildOffLayout(state, state.w, state.los, state.ez);
    state.defLayout = E.buildDefLayout(
      state,
      state.w,
      state.los,
      state.ez,
      state.offLayout.tgt,
      state.offLayout.offs,
    );
    state.slots = { off: state.offLayout.offs.map((p) => p.id), def: state.defLayout.map((p) => p.id) };
    state.customOffName = state.customOff?.name;
    state.customDefName = state.customDef?.name;
    state.occupants = slot === 'SPEC' ? {} : { [slot]: '你' };
    return E.getSnapshot(E.createSim({ ...state, jit: false, seed: 19 }));
  }
  function sync() {
    const snap = layout();
    emit({ ...state, type: 'FPS_STATE' });
    emit({ type: 'FPS_SNAP', snap, preSnap: true });
    if (mySlot !== slot) emit({ type: 'FPS_SLOT_SET', slot });
  }
  function receive(m) {
    if (m.type === 'JOIN') {
      if (fpsState) {
        state.room = m.room;
        sync();
        renderServerNetworkInfo({ localOnly: true, ips: [] });
        return;
      }
      const snap = layout();
      emit({ type: 'FPS_WELCOME', clientId: 'local', slot, state, snap });
      return;
    }
    switch (m.type) {
      case 'CONFIG':
        if (m.play) delete state.customOff;
        if (m.def) delete state.customDef;
        for (const k of [
          'play',
          'def',
          'mode',
          'drill',
          'los',
          'assistTier',
          'rulesMode',
          'rosterPreset',
          'blindDef',
          'speed',
        ])
          if (m[k] != null) state[k] = m[k];
        break;
      case 'SET_CUSTOM_PLAY':
        state.customOff = m.offPlan;
        state.customDef = m.defPlan;
        break;
      case 'CLAIM_SLOT':
        slot = m.slot;
        break;
      case 'SWAP_TEAMS':
        slot = state.slots.off.includes(slot) ? state.slots.def[0] : 'QB';
        break;
      case 'ENTER_3D':
        state.huddleOpen = false;
        break;
      case 'OPEN_HUDDLE':
        state.huddleOpen = true;
        break;
      case 'HIKE':
        if (unit.id === 'coach') watchDemo();
        return;
      case 'CHOOSE_XP':
        state.mode = 'match';
        state.gotMid = true;
        state.score.off = 6;
        state.isXP = true;
        state.xpPts = m.pts;
        state.los = m.pts === 1 ? 55 : 50;
        break;
      default:
        return;
    }
    sync();
  }
  const socket = { readyState: 1, send: (json) => receive(JSON.parse(json)) };
  queueMicrotask(() => socket.onopen());
  return socket;
}
function samplePlay(watching = false) {
  const start = structuredClone(fpsState);
  const config = {
    ...start,
    humanSlots: watching ? [] : ['QB'],
    seed: 19,
    jit: false,
    rosterPreset: 'balanced',
    startLive: true,
  };
  const sim = E.createSim(config),
    frames = [E.getSnapshot(sim)],
    inputs = [];
  while (!sim.done && sim.step < 700) {
    const qb = { yaw: 0 };
    if (sim.step <= 55) inputs.push(qb);
    E.stepSim(sim, watching ? {} : { QB: sim.step === 55 ? { ...qb, quickTgt: 'C' } : qb });
    frames.push(E.getSnapshot(sim));
  }
  const grades = E.computeGrades(sim);
  const res = {
    start,
    canCompare: !watching,
    target: sim.passTarget,
    txt: sim.txt,
    summary: sim.txt,
    out: sim.out,
    yds: +sim.yds.toFixed(1),
    cYds: sim.cYds,
    caughtBy: sim.caughtBy,
  };
  practiceTrial = { config, inputs };
  return { frames, grades, res };
}
function watchDemo() {
  const { frames, grades, res } = samplePlay(true);
  fpsState.phase = 'LIVE';
  syncAllUI();
  let i = 0,
    last = performance.now();
  function advance(t) {
    i = Math.min(frames.length - 1, i + Math.max(0, Math.min(4, (t - last) / (E.DT * 1000))));
    last = t;
    curSnap = frames[Math.floor(i)];
    bufferSnapshot(curSnap, t, true);
    if (i < frames.length - 1) return requestAnimationFrame(advance);
    fpsState.phase = 'POST_PLAY';
    showFinishedPlay({ state: fpsState, grades, result: res, replayFrames: frames });
  }
  requestAnimationFrame(advance);
}
function startUnit(id) {
  const board = huddleBoard;
  const hit = (target, title, text, opts = {}) => ({ target, title, text, ...opts });
  const change = (target, title, text, check) => hit(target, title, text, { event: 'change', check });
  const go = hit('#btnQuickPlay3D', '上场看看', '这次只在练习场里试，随时可以退出。');
  const more = hit('#morePlay summary', '点开「更多」', '开球前，可以换人、改设置或重新布阵。');
  const options = hit('#pickMode', '点「训练场」', '从这里可以选位置、找队友和布置战术。');
  const coach = hit('#coachShelf', '进入教练室', '布阵、观战和回放都在这里。');
  const openBoard = hit('#btnEnterHuddle', '打开战术板', '这块练习板随便改，原来的战术会保留。');
  const menu = hit('#menuKey', '打开设置', '右上角的齿轮可以调整游戏速度和辅助。');
  const pick = hit('#seeRoles', '点「自由练习」', '展开全场，看看大家都站在哪儿。');
  const role = (slot, title, text) =>
    hit('[data-slot="' + slot + '"]', title, text, { until: () => mySlot === slot });
  const select = (id, title, text, val) => change('#' + id, title, text, (e) => e.target.value === val);
  const point = (x, y, size = 34) => {
    const v = board.V;
    if (!v) return null;
    const r = board.cv.getBoundingClientRect();
    return {
      x: r.left + v.ox + x * v.pp - size / 2,
      y: r.top + v.oy + (v.maxY - y) * v.pp - size / 2,
      w: size,
      h: size,
    };
  };
  const player = (key) => () => {
    const p = [...board.offPlayers, ...board.defPlayers].find((p) => p.id === key);
    return p && point(p.x, p.y);
  };
  const boardTap = (title, text, mark, check, extra = {}) =>
    hit('#huddleCanvas', title, text, {
      point: mark,
      event: 'pointerup',
      avoid: ['#huddleCanvas'],
      check,
      ...extra,
    });
  const start = (steps, win, tip) => academy.start({ id, name: unit.title, steps, win, tip });
  const enterFilm = () => {
    const { frames, grades, res } = samplePlay();
    hasEnteredArena = true;
    fpsState.replayId = 'sample';
    fpsState.lastResult = res;
    fpsState.lastGrades = grades;
    replayData = frames;
    openFilmModalOnDemand();
  };
  if (id === 'first') {
    $('skipLesson').onclick = $('leaveLesson').onclick = () => academy.menu();
    $('firstBall').oncancel = (e) => {
      e.preventDefault();
      academy.menu();
    };
    lesson.start();
    window.frameElement?.showExercise?.();
    return;
  }
  if (id === 'roles')
    return start(
      [
        options,
        pick,
        role('RUSH', '选红队的 RUSH', '红队负责防守。冲传手要在对方传球前拔旗。'),
        role('WR1', '再选蓝队的 WR1', '蓝队负责进攻。外接手要跑到没人防的地方接球。'),
        hit('#toggleRoutes', '收起跑线', '看看没有路线时，谁和谁站得最近。'),
        change('#attack', '换一种进攻', '选一个不同的战术，蓝队会重新站位。'),
        change('#cover', '换一种防守', '看红队的站位会怎么变。'),
        hit('#toggleRoutes', '再打开跑线', '看你的路线会经过哪些防守人。'),
        hit('#confirmRole', '确定上场位置', '下次也可以直接点场上的人。'),
      ],
      '会挑位置了！',
      '蓝队找空位，红队守住他。空着的位置由电脑补上。',
    );
  if (id === 'settings')
    return start(
      [
        menu,
        select('speed', '先把节奏放慢', '选 0.5×，留出更多时间观察队友。', '0.5'),
        change('#level', '换一组球员', '选其他能力预设，试试不同的接球水平。'),
        hit('#assist [data-level="2"]', '试试赛前预览', '这个档位只在开球前显示跑线。'),
        hit('#assist [data-level="1"]', '换回新手引导', '开球后也能看到跑线和接球提示。'),
        hit('#gameMenu [data-close]', '关上菜单', '接下来调自己的视角。'),
        go,
        more,
        hit('#btnSettings', '打开操作设置', '这里调整你自己的画面和声音。'),
        hit('#fovPresets [data-fov="106"]', '把视野调宽', '试试 106°，能看见更多两侧的队友。'),
        change('#rSens', '调调转身速度', '向右转得更快，向左更方便微调。'),
        change('#chkTags', '切换头顶标签', '还记不清位置时，打开标签更好认。'),
        change('#chkSfx', '切换现场声音', '平时也可以按 M 开关声音。'),
        hit('#btnCloseSettings', '关闭设置', '下次在正常球场调整，就会保留你的选择。'),
      ],
      '找到适合你的手感了',
      '在首页调速度和引导，在场上调视野和声音。练习设置只在这里有效。',
    );
  if (id === 'display')
    return start(
      [
        go,
        more,
        hit('#btnSettings', '打开操作设置', '先根据设备选择画质。'),
        hit('#btnQual', '切换画质', '画面卡顿时可以调低画质。旁边的数字是每秒显示的画面数。'),
        change('#chkShadows', '切换日照阴影', '关掉阴影，能减轻设备负担。'),
        change('#chkInvY', '试试反转上下', '反转后，向上移动鼠标时视线朝下。'),
        change('#chkFpHands', '切换第一人称手套', '看看要不要保留自己手臂的动作。'),
        change('#chkNoUi', '隐藏比赛界面', '纯净模式适合看球。按 H 可以恢复。'),
        change('#chkNoUi', '把界面打开', '再点一次，恢复比分和操作提示。'),
        hit('#btnCloseSettings', '回到球场', '这些设置都只在本次跟练中生效。'),
      ],
      '画面调整完成',
      '如果球场上找不到按钮，先按 H 恢复界面，再打开「更多」。',
    );
  if (id === 'friends') {
    renderServerNetworkInfo({ localOnly: true, ips: [] });
    $('inJoinRoom').value = 'TEAM7';
    $('inJoinName').value = '小蓝';
    $('inJoinRoom').required = false;
    $('inJoinName').required = false;
    $('rooms').querySelector('h3+p').textContent = '联机演练 · 仅练习，复制按钮不会改动剪贴板。';
    return start(
      [
        options,
        hit('#invite', '点「一起玩」', '用练习昵称和房间号走一遍，不会真的换房。'),
        hit('#inJoinRoom', '认准房间号', '点进输入框。让队友填同一个房间号，比如 TEAM7。', {
          allow: '#inJoinName',
        }),
        hit('#btnJoinRefresh', '进同一个房间', '可以直接用练习昵称。实战中这里会切换到你填的房间。', {
          allow: '#inJoinName,#inJoinRoom',
          check: () => !$('rooms').open,
        }),
        hit('#invite', '回来找邀请链接', '现在邀请区里是刚选的房间。'),
        hit(
          '#lanUrlsBox button',
          '试着复制邀请',
          '这里只演练复制。同一网络需用局域网版启动，localhost 仅自己能用。',
        ),
        hit('#rooms [data-close]', '关掉邀请窗口', '异地联机需由主机手动开启公网链接，用完记得关闭。'),
        pick,
        role('WR1', '选一个空位', '如果名字已显示在别人的位置旁，就换个空位。'),
        hit('#confirmRole', '准备上场', '等大家都选好位置再开球。'),
      ],
      '组队流程学会了',
      '同一个地址、同一个房间、不同的位置。这次没有发送邀请或开启公网。',
    );
  }
  if (id === 'coach')
    return start(
      [
        hit('#pickMode', '打开玩法列表', '想先看别人怎么跑？这里有电脑示范。'),
        coach,
        hit('#watchPlay', '坐上教练席', '电脑会接管全队，你可以俯瞰球场。', { allow: '#btnJoinSpec' }),
        hit('#snapBtn', '开始观战', '留意蓝队接球手在哪里摆脱了防守。'),
        {
          title: '看球往哪儿去',
          text: '等哨响后，就可以慢放刚才那一球。',
          busy: true,
          until: () => fpsState.phase === 'POST_PLAY',
        },
        hit('#btnBannerFilm', '点「看回放」', '刚才没看清的动作，都可以重看。'),
        hit('#btnFilm03', '放慢到 0.3 倍', '再观察一次传球前的站位。'),
      ],
      '你也能当教练了',
      '想从某个人的位置看球，试试「换视角」。',
    );
  if (id === 'lineup')
    return start(
      [
        go,
        more,
        hit('#btnToggleSlots', '打开换位置', '开球前按 Tab 也可以打开。'),
        hit('#quickOffSlots [data-claim="WR1"]', '改打外接手', '点一个空位，原来的人会交给电脑。'),
        hit('#btnQuickSwap', '互换攻防', '这会让两边交换，联机时先和队友商量好。'),
        hit('#btnQuickSpec', '试试观战', '退到场外，电脑接手你的位置。'),
        hit('#btnCloseSlots', '看全场', '关上面板，观察双方的阵型。'),
      ],
      '换人、换边、观战都学会了',
      '再次打开换位置，点一个空位就能回到场上。',
    );
  if (id === 'routes') {
    const c = () => board.offPlayers.find((p) => p.id === 'C');
    const mark = () => point(11, 18.5);
    // A 17 px hit radius can swallow an otherwise valid point on a phone.
    function emptySpot(x, y) {
      if (!board.V) return null;
      const { pp, maxY } = board.V;
      const players = [...board.offPlayers, ...board.defPlayers];
      for (let radius = 0; radius <= 12; radius++) {
        for (let angle = 0; angle < 16; angle++) {
          const tx = x + radius * Math.cos((angle * Math.PI) / 8),
            ty = y + radius * Math.sin((angle * Math.PI) / 8);
          if (tx < 1 || tx > 29 || ty >= maxY - 1 || ty < board.los + 3) continue;
          if (players.every((p) => pp * Math.hypot(p.x - tx, p.y - ty) > 26)) return point(tx, ty);
        }
      }
      return point(x, y);
    }
    function reselect() {
      board.selectedId = 'C';
      board.render();
      syncHuddleInspector(c());
    }
    const route = (n, x, y, title, text) =>
      boardTap(
        title,
        text,
        () => emptySpot(x, y),
        () => {
          reselect();
          return c().rt.length === n;
        },
        {
          enter: reselect,
          hint: '点黄圈里的空地。点到其他人会换人，再点这里就好。',
        },
      );
    return start(
      [
        options, coach, openBoard,
        boardTap(
          '拖动蓝色的 C',
          '把中锋拖到虚线圈附近，松手放下。',
          player('C'),
          () => {
            reselect();
            return Math.abs(c().x - 15) > 0.45 || c().y < 19;
          },
          {
            ghost: mark,
            hint: '按住 C 往左拖，再松手。也可以点下方按钮示范。',
            label: '帮我挪到圈里',
            action: ({ next }) => {
              board.selectedId = 'C';
              Object.assign(c(), { x: 11, y: 18.5 });
              board.emitCommit();
              next();
            },
          },
        ),
        hit('#hudToolRoute', '切到画路线', '接下来，每点一块空地就能加一个拐点。'),
        hit('#hudBtnClear', '清掉旧跑线', '这次只清除中锋自己的路线。'),
        route(1, 11, 29, '先往前跑', '点黄圈，在前面留一个拐点。'),
        route(2, 21, 31, '再往右切', '再点一块空地，形成转弯。'),
        hit('#hudBtnUndo', '撤回最后一点', '只撤掉最后一步，前面画的会保留。'),
        route(2, 7, 34, '改成向左切', '点左侧黄圈，把跑线补完。'),
        hit('#boardZoom', '拉远看全场', '检查跑线有没有挤在一起。'),
      ],
      '你画出了自己的跑线！',
      '回到自己的战术板，可以用「保存战术」把跑线收进战术本。',
    );
  }
  if (id === 'coverage')
    return start(
      [
        options, coach, openBoard,
        hit('#playTabs [data-side="def"]', '切到防守阵型', '先给红队选一套起始站位。'),
        hit('#playChooser','展开防守阵型','点击中间的阵型名称，看看还有哪些防守选择。'),
        hit('[data-def="cover1"]', '选 Cover1 盯人', '每个人认准自己的对手。'),
        boardTap(
          '点红色的 RUSH',
          '选中冲传手，看看能给他分配哪些任务。',
          player('RUSH'),
          () => board.selectedId === 'RUSH',
        ),
        select('inspRole', '改成「盯人」', '让他跟紧一名蓝队接球手。', 'man'),
        select('inspManT', '指定盯防 C', '选「盯 C」，让他跟住中锋。', 'C'),
        select('inspRole', '改成「区域」', '这次只守一块场地，谁进来就防谁。', 'zone'),
        change('#rInspZr', '调整防区大小', '向右拉，防区半径会变大。'),
      ],
      '你能安排防守了',
      '盯人跟着对手，区域守住空地。还可以拖动防区中心。',
    );
  if (id === 'book')
    return start(
      [
        options, coach, openBoard,
        hit('#playChooser','展开进攻战术','也可以用左右箭头逐一切换。'),
        hit('[data-play="mesh"]', '选交叉跑线', '先挑一套想重复练的战术。'),
        hit('#tabHudBook', '打开战术本', '在这台设备上收藏你喜欢的战术。'),
        hit('#savePlan', '给它起个名字', '这次只保存到练习场。直接确认默认名称也可以。', {
          check: () => !$('restorePlan').disabled,
        }),
        hit('#tabHudQuick','回到选阵型','试试另一套。'),
        hit('#playChooser','展开进攻战术','也可以用左右箭头逐一切换。'),
        hit('[data-play="flood"]', '换套战术', '换成强侧过载，看蓝队怎么重新站位。'),
        hit('#tabHudBook', '回到战术本', '找到刚才保存的那一套。'),
        hit('#restorePlan', '载入刚才那套', '战术本会一起恢复进攻和防守。', {
          check: () => !!fpsState.customOffName,
        }),
        hit('#btnGo3DTop', '带着战术上场', '上场后还可以用「更多」回到战术板。'),
      ],
      '交叉跑线找回来了',
      '正式保存的战术在本机浏览器里，练习副本会自动丢弃。',
    );
  if (id === 'rules')
    return start(
      [
        options, coach, openBoard,
        hit('#tabHudAdv', '打开「规则」', '这里可以改变规则和开球位置。'),
        select('sDrill', '试试接球专项', '选「新手跑线节拍学院」，练习沿跑线接球。', 'wr_academy'),
        select('sDrill', '切回实战对抗', '选 7v7 实战对抗，可以自由改变训练条件。', 'scrimmage'),
        select('sHudRules', '换成国际规则', '选 IFAF，试试不同的禁跑区规则。', 'ifaf'),
        change('#rHudLos', '移动开球线', '往右拉，球队就更接近得分线。连续比赛由比赛进度决定开球线。'),
        change('#sHudRoster', '换一组球员', '不同的能力预设会影响冲刺和接球表现。'),
        hit('#tierBtns [data-tier="3"]', '试试真实视野', '上场后要靠球影和人来判断落点。'),
        change('#chkBlindDef', '藏起红队', '开球前先不看防守阵型，练习临场判断。'),
      ],
      '条件设好了',
      '想降低难度，可以打开新手引导、取消隐藏防守。',
    );
  if (id === 'history') {
    const { frames, res, grades } = samplePlay();
    setPracticeFilm({ slot: 'QB', res, grades, time: Date.now(), data: new Blob([JSON.stringify(frames)]) });
    return start(
      [
        options, coach,
        hit('#openHistory', '打开训练记录', '这里用一档示例演练，不会读取你的记录。'),
        hit('#recent>button', '点开这一档', '上方能看到传成次数和平均出手时间。'),
        hit('#archiveMarks button:last-child', '跳到哨响', '看看这档最后停在什么位置。'),
        change('#archiveTime', '往回拖动', '把时间轴拉回出手前。'),
        hit('#archivePlay', '从这里继续播放', '历史记录也能随时暂停重看。'),
        hit('#allPlays', '回到全部记录', '下一次可以挑另一档做比较。'),
      ],
      '知道去哪儿找回放了',
      '正常上场打完一档后，浏览器会在本机保留最近 20 档。',
    );
  }
  if (unit.index === 3) {
    enterFilm();
    if (id === 'film')
      return start(
        [
          hit(
            () => [...$('milestones').children].find((b) => b.textContent.startsWith('出手')),
            '点「出手」',
            '画面会停在球离手的那一刻。',
          ),
          change('#rFilmScrub', '拖动时间轴', '来回拖动，看看传球之前防守人离队友有多远。'),
          hit('#btnFilm03', '调到 0.3 倍', '放慢一点，看清这次跑位。'),
          hit('#btnFilmPlayPause', '开始播放', '留意球飞过了哪些防守人。'),
          hit('#milestones button:last-child', '跳到哨响', '看最后推进了多少码。'),
        ],
        '会找关键一秒了',
        '先点事件，再拖时间轴微调。想换个传球目标就点「换人试传」。',
      );
    if (id === 'compare')
      return start(
        [
          hit('#tryPass', '点「换人试传」', '保留原球，再用相同的起始站位试另一种传法。'),
          change('#choiceTime', '往左拖，提前出手', '这个时间就是新一球的出手时刻。'),
          hit('#options button:first-child', '改传给 WR1', '看看外接手接球后能推进多少码。', {
            check: () => !!originalFilm,
          }),
          change('#lob', '勾选高吊', '让球飞得更高，试试能不能越过防守。'),
          hit('#options button:first-child', '再传给同一个人', '对照下面的两行结果，原球仍保留着。', {
            check: () => !!originalFilm,
          }),
          hit('#actualPlay', '回到原球', '试传只改变回放，不改比赛成绩。'),
        ],
        '同一球，试出了不同传法',
        '以后可以先看空位时刻，再改变出手时间或目标。',
      );
    return start(
      [
        hit('#filmTabs [data-panel="pov"]', '切到「换视角」', '从防守人的角度，看看对方是怎么摆脱你的。'),
        select('sFilmPov', '选择 RUSH 冲传手', '在名单里找到 RUSH，换到他的位置。', 'RUSH'),
        hit('#btnWatch3DPov', '进入第一视角', '现在你看到的是冲传手面前的球场。'),
        change('#peekScrub', '拖回出手前', '往回拉，找找传球手在看谁。'),
        hit('#btnPeek03', '调到慢放', '再看一次进攻队员的动作。'),
        hit('#btnPeekPlayPause', '继续播放', '再看一次刚才的传球。'),
        hit('#btnPeekBack', '切回全场', '对比场上球员能看见的范围。'),
      ],
      '你会换视角复盘了',
      '下一次也可以从接球手的位置看自己的传球。',
    );
  }
  startSkill(id, start);
}

// On-field lessons share the player rigs and physics with a regular snap.
// Snapshot playback is gated by the user's real press, hold and release.
function startSkill(id, start) {
  const drill = skillScenario(E, id);
  let snap = drill.initial,
    clip = null,
    key = '',
    last = 0,
    pressed = false,
    heldKey = '',
    charge = 0,
    throwReady = false;
  const panel = document.createElement('div');
  panel.id = 'practicePitch';
  panel.innerHTML =
    '<span id="skillMe"></span><button id="skillSix">6</button><button id="skillOne">1</button><span id="skillHint"></span><span id="skillBall"></span><button id="skillBtn"><span></span><kbd></kbd></button>';
  document.body.append(panel);
  document.body.classList.add('skill-practice');
  $('joinOverlay').classList.remove('show');
  const btn = $('skillBtn'),
    me = $('skillMe'),
    six = $('skillSix'),
    one = $('skillOne'),
    hint = $('skillHint'),
    pin = $('skillBall');
  const mark = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.72, 56),
    new THREE.MeshBasicMaterial({ color: 0xffde31, side: THREE.DoubleSide, toneMapped: false }),
  );
  mark.rotation.x = -Math.PI / 2;
  scene.add(mark);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(30 * YM, 0.23), mark.material);
  line.rotation.x = -Math.PI / 2;
  scene.add(line);
  const v = new THREE.Vector3();
  camera.clearViewOffset();
  vm.group.visible =
    arGroup.visible =
    flightTargetGroup.visible =
    aimGroup.visible =
    pacingGhost.visible =
    env.blitzLine.visible =
    env.losLine.visible =
      false;
  const on = (el, yes) => {
    if (el.hidden === !!yes) el.hidden = !yes;
  };
  const place = (el, x, y, z) => {
    v.set(x, y, z).project(camera);
    const half = el.offsetWidth / 2 + 7;
    const px = Math.max(half, Math.min(innerWidth - half, ((1 + v.x) * innerWidth) / 2));
    el.style.left = px + 'px';
    el.style.top = Math.max(45, Math.min(innerHeight - 80, ((1 - v.y) * innerHeight) / 2)) + 'px';
  };
  const name = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  function at(e, el, label, h = 2.05) {
    if (!e) return;
    if (label) name(el, label);
    place(el, e[1] - curWM / 2, h + e[9], -e[2]);
  }
  let aimShift = 0,
    dragStart = null;
  const reticle = document.createElement('button');
  reticle.id = 'skillAim';
  reticle.textContent = '＋';
  reticle.hidden = true;
  reticle.setAttribute('aria-label', '拖动准星');
  panel.append(reticle);
  const angles = ['side', 'dash'];
  if (id === 'footwork') {
    panel.append(stick);
    const checkStick = () => {
      if (clip || !angles.includes(key)) return;
      if ((key === 'side' && keys.KeyD) || (key === 'dash' && keys.ShiftLeft && keys.KeyW)) play();
    };
    for (const type of ['pointerdown', 'pointermove']) stick.addEventListener(type, checkStick);
    stick.addEventListener('pointerup', () => {
      if (!clip && angles.includes(key))
        academy.feedback(
          key === 'side' ? '往右推摇杆' : '再往前推一点',
          key === 'side' ? '按住摇杆向右滑，也可以按 D。' : '往上推到最远，或同时按 Shift 和 W。',
        );
    });
  }
  reticle.onpointerdown = (e) => {
    dragStart = e.clientX - aimShift;
    reticle.setPointerCapture(e.pointerId);
  };
  reticle.onpointermove = (e) => {
    if (dragStart == null || clip) return;
    aimShift = Math.max(-innerWidth * 0.28, Math.min(innerWidth * 0.28, e.clientX - dragStart));
    if (Math.abs(aimShift) < 24) {
      aimShift = 0;
      dragStart = null;
      play();
    }
  };
  reticle.onpointerup = () => {
    if (dragStart != null && !clip) academy.feedback('再往左一点', '把准星拖到队友胸前，或直接点他。');
    dragStart = null;
  };
  const drive = new Set(['route', 'chase', 'sprint']);
  const slow = new Set(['jump', 'dive', 'catch', 'pull', 'int', 'swat', 'lunge', 'throw']);
  const playing = () => !!clip && (!drive.has(key) || pressed);

  function focusId() {
    if (id === 'pull' || ['reRush', 'lunge'].includes(key)) return 'RUSH';
    if (id === 'block') return 'CB1';
    if (['moves', 'catch', 'footwork'].includes(id)) return 'C';
    return key === 'return' ? 'RB' : 'QB';
  }
  function draw(dt, now) {
    const { e: all, b } = snap,
      pick = (k) => all.find((p) => p[0] === k);
    const qb = pick('QB'),
      c = pick('C'),
      r = pick('RUSH'),
      cb = pick('CB1');
    const hero = pick(focusId()) || qb;
    const self = p2t(hero[1], hero[2]),
      carrier = b[0] === 0 ? all[b[1]]?.[0] : null;
    const ratio = innerWidth / innerHeight,
      small = ratio < 1.05;
    const extra = small
      ? Math.max(0, 1 / ratio - 1) * (['quick', 'look', 'aim', 'footwork'].includes(id) ? 0.88 : 2.5)
      : 0;
    const focusing = slow.has(key) || ['juke', 'spin'].includes(key);
    const side =
      !!r ||
      id === 'block' ||
      id === 'match' ||
      (id === 'catch' && !['sprint'].includes(key)) ||
      ['jump', 'dive', 'lob', 'jumpPass', 'divePass'].includes(key);
    const runGame = ['run', 'moves', 'footwork'].includes(id);
    const wide = id === 'match' || key === 'lob';
    const fov = small ? Math.min(96, Math.max(47, (2 * Math.atan(0.48 / ratio) * 180) / Math.PI)) : 44;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (r) {
      const d = r[2] - qb[2],
        near = d < 2.5;
      camera.position.set(near ? -3.75 - extra : 2.3, near ? 1.94 : 3.35, -r[2] - (near ? 0.65 : 5.3 + extra));
      camera.lookAt(0, near ? 1 : 0.56, -r[2] + Math.min(4, d * 0.5));
    } else if (side) {
      const span = Math.abs((c || hero)[2] - qb[2]);
      const gap = focusing ? 4.8 : Math.max(wide ? 11 : 7, span * 0.85);
      const mid = focusing ? hero[2] - 1 : (qb[2] + (c || hero)[2]) * 0.5;
      camera.position.set(gap + extra, wide ? 4.9 : 2.5, -mid + 1.35);
      camera.lookAt(0, wide ? 1.65 : 1.18, -mid);
    } else {
      const offset = runGame ? 1.55 : -1.3;
      camera.position.set(self.x + offset, runGame ? 2.7 : 2.65, self.z + 4.9 + extra);
      camera.lookAt(self.x + (runGame ? 0.25 : 1.6), 0.85, self.z - (runGame ? 1.7 : 3.55));
    }
    camera.updateMatrixWorld();
    for (const av of playerMeshes.values()) av.g.visible = false;
    for (const e of all) {
      const slot = e[0],
        off = drill.sim.ents.find((p) => p.id === slot)?.io;
      let av = playerMeshes.get(slot);
      if (!av) {
        av = createStylizedPlayer(slot, off);
        playerMeshes.set(slot, av);
        scene.add(av.g);
        athleteBatches.register(av);
      }
      av.g.position.set(e[1] - curWM / 2, e[9], -e[2]);
      av.g.rotation.y = e[5];
      av.isPov = av.povRecovery = false;
      av.g.visible = av.torsoMesh.visible = true;
      av.spr.visible = av.halo.visible = false;
      const catchTarget = b[0] === 1 && [c, cb].includes(e) ? v.set(b[2] - curWM / 2, b[4], -b[3]) : null;
      animateStylizedPlayer(
        av,
        dt,
        now,
        Math.hypot(e[3], e[4]),
        e[7],
        e[11] - e[5],
        0,
        snap.t === 0,
        catchTarget ? b[4] : null,
        carrier === slot,
        e[3],
        -e[4],
        catchTarget,
        0,
        0,
      );
      av.g.updateMatrixWorld();
    }
    worldBall.visible = true;
    if (carrier) {
      const grip = playerMeshes.get(carrier).elbowR;
      worldBall.position.set(-0.025, -0.29, -0.04).applyMatrix4(grip.matrixWorld);
      grip.getWorldQuaternion(worldBall.quaternion);
      worldBall.rotateX(-0.7);
    } else {
      worldBall.position.set(b[2] - curWM / 2, b[4], -b[3]);
      worldBall.rotation.set(0, Math.PI, snap.t * 38);
    }
    mark.position.set(self.x, 0.074, self.z);
    line.visible = id === 'match';
    line.position.set(0, 0.08, -(key === 'mid' ? 30 : 60) * YM);
    const choosing = key === 'throw' && !clip;
    if (id === 'footwork') stick.hidden = !angles.includes(key);
    on(reticle, key === 'target' && !clip);
    if (!reticle.hidden) {
      at(c, reticle, null, 1.18);
      reticle.style.left = parseFloat(reticle.style.left) + aimShift + 'px';
    }
    if (key === 'target' && !clip) {
      at(c, hint, '瞄这里', 2.08);
    }
    const looking = key === 'look';
    on(me, (!focusing && !wide && !r && !['route', 'target'].includes(key)) || (r && r[2] - qb[2] > 4));
    if (!me.hidden) at(hero, me, '你', 1.98);
    on(six, choosing || looking);
    on(one, choosing || looking);
    if (!six.hidden) {
      at(c, six, '6', 2.36);
      at(pick('WR1'), one, '1', 2.36);
    }
    on(pin, b[0] === 1 && focusing && !clip);
    if (!pin.hidden) place(pin, worldBall.position.x, worldBall.position.y, worldBall.position.z);
    on(
      hint,
      (key === 'target' && !clip) ||
        !!r ||
        id === 'match' ||
        id === 'run' ||
        key === 'lob' ||
        key === 'route' ||
        (key === 'look' && !!clip),
    );
    if (r) at(qb, hint, r[2] - qb[2] < 2.4 ? '腰旗' : '追他', r[2] - qb[2] < 2.4 ? 1.35 : 2.05);
    else if (id === 'match') place(hint, 0, 0.34, -(key === 'mid' ? 30 : 60) * YM);
    else if (id === 'run') at(pick(key === 'return' ? 'QB' : 'RB'), hint, key === 'return' ? '传球手' : '跑卫');
    else if (key === 'lob' || key === 'route') at(c, hint, key === 'route' ? '接球手' : '6 号');
    else if (key === 'look' && clip) at(pick('WR1'), hint, '看这里', 2.95);
    ballShadow.update(worldBall);
    env.updateDaylight(camera, dt);
    athleteBatches.sync();
    renderer.render(scene, camera);
  }
  function play() {
    if (clip || academy.complete || !key) return;
    if (key === 'freeMode') setQbAimMode('free');
    const result = drill.doMove(key, { charge: 0.42 + 0.58 * Math.min(1, charge / 0.75) });
    if (!result.ok) {
      academy.feedback('再试一球', '这次没有成功，点下方按钮从头再练。', 60000);
      btn.hidden = false;
      btn.textContent = '重新开始';
      btn.onclick = () => location.reload();
      return;
    }
    clip = { ...result, t: 0 };
    throwReady = false;
    if (!drive.has(key)) btn.hidden = true;
    if (key === 'snap' || key === 'route' || key === 'chase') sfx.hike();
    if (key === 'throw' || key === 'lob') sfx.throw();
    if (['catch', 'jump', 'dive', 'int'].includes(key)) sfx.catch();
    if (['pull', 'lunge'].includes(key)) sfx.flag();
  }
  function down() {
    if (pressed || academy.complete) return;
    if (drive.has(key)) {
      pressed = true;
      btn.classList.add('held');
      play();
    } else if (['lob', 'freeThrow'].includes(key) && !clip) {
      pressed = true;
      charge = 0;
      btn.classList.add('held');
    } else play();
  }
  function release() {
    if (!pressed) return;
    pressed = false;
    btn.classList.remove('held');
    if (['lob', 'freeThrow'].includes(key) && !clip) {
      if (charge >= 0.48 || key === 'freeThrow') play();
      else academy.feedback('再按久一点', '按住直到变成「松手高吊」，再松开。');
      btn.style.removeProperty('--hold');
    } else if (drive.has(key) && clip) {
      academy.feedback('再跑近一点', '继续按住黄色按钮，时间会跟着你走。', 1250);
    } else if (['catch', 'pull'].includes(key)) play();
  }
  practiceView = (now) => {
    if (!clip && !pressed && now - last < 45) return;
    const dt = Math.max(0, Math.min(0.065, (now - last) / 1000));
    last = now;
    if (pressed && ['lob', 'freeThrow'].includes(key) && !clip) {
      charge += dt;
      btn.style.setProperty('--hold', Math.min(100, (charge / 0.48) * 100) + '%');
      if (charge >= 0.48) name(btn.firstElementChild, key === 'lob' ? '松手高吊' : '松手传球');
    }
    if (clip && playing()) {
      clip.t += dt;
      const speed = slow.has(key) ? 0.52 : 1;
      const index = Math.min(clip.frames.length - 1, Math.floor((clip.t * speed) / E.DT));
      snap = clip.frames[index];
      if (clip.t >= (clip.frames.length * E.DT) / speed + (drive.has(key) ? 0 : 0.33)) {
        clip = null;
        if (key === 'goal') sfx.td();
        if (key === 'sprint') pressed = false;
        academy.next();
        if (academy.complete) panel.hidden = true;
      }
    }
    draw(clip && playing() ? dt : 0, now);
  };
  btn.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    down();
  };
  btn.onpointerup = release;
  btn.onpointercancel = () => {
    pressed = false;
    btn.classList.remove('held');
  };
  btn.onclick = (e) => {
    if (e.detail === 0 && !drive.has(key) && key !== 'lob') play();
  };
  six.onclick = () => {
    if (throwReady) play();
    else if (key === 'look') academy.feedback('先往右看', '点右边的 1 号，再把球传回中路。');
  };
  one.onclick = () => {
    if (key === 'look') play();
    else academy.feedback('右边有人盯防', '选左边的 6 号，他身边没有红队球员。');
  };
  panel.addEventListener('click', (e) => {
    if (e.target.closest('button') || clip || pressed || academy.complete) return;
    if (
      key === 'target' &&
      Math.abs(e.clientX - (parseFloat(reticle.style.left) - aimShift)) < 44 &&
      Math.abs(e.clientY - parseFloat(reticle.style.top)) < 85
    )
      play();
    if (['jump', 'catch', 'pull', 'dive', 'lunge', 'swat', 'int', 'assistThrow'].includes(key)) play();
    else if (key === 'throw' || key === 'look') {
      const dist = (el) => {
        const b = el.getBoundingClientRect();
        return Math.hypot(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2);
      };
      const left = dist(six) < dist(one);
      const zone = (left ? six : one).getBoundingClientRect();
      if (
        Math.abs(e.clientX - zone.x - zone.width / 2) > Math.max(36, innerHeight * 0.066) ||
        e.clientY < zone.top - 15 ||
        e.clientY > zone.bottom + innerHeight * 0.36
      ) {
        academy.feedback('点队友头上的号码', key === 'look' ? '先看 1 号，吸引防守。' : '试试左边的 6 号。');
        return;
      }
      if ((left && key === 'throw') || (!left && key === 'look')) play();
      else
        academy.feedback(
          key === 'look' ? '先往右看' : '右边有人盯防',
          key === 'look' ? '点右边的 1 号，球暂时留在手里。' : '点 6 号，左边的队友有空位。',
        );
    }
  });
  panel.oncontextmenu = (e) => {
    e.preventDefault();
    if (['int', 'spin', 'fake'].includes(key)) play();
  };
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === heldKey) {
        heldKey = '';
        release();
      }
    },
    true,
  );
  window.addEventListener('blur', () => {
    pressed = false;
    heldKey = '';
    btn.classList.remove('held');
  });
  const say = {
    side: ['向右移动', '按住左下摇杆往右推。键盘用 W、A、S、D 控制四个方向。', '向右跑', 'D'],
    dash: ['向前冲刺', '把摇杆往上推到底。用键盘就按住 Shift 和 W。冲刺会消耗体力。', '向前冲刺', '⇧ W'],
    duck: ['降低重心', '按住 C 可以压低身体，松开后恢复站姿。', '降低重心', 'C'],
    glance: ['转头观察队友', '按住 Alt 或 V 移动鼠标，可以只转头看球，松开回正。', '向左看', 'V'],
    target: [
      '把准星移到队友身上',
      '把圆圈往左拖到队友胸口。实战中滑动转向，或点击草地后移动鼠标。',
      '帮我瞄准',
      '←',
    ],
    assistThrow: ['辅助瞄准已锁定', '轻点传球。实战中系统会根据队友的跑动预判落点。', '轻点传球', '左键'],
    freeMode: ['再试自由瞄准', '点按钮或按 Q 切换，球会按你的朝向和力度飞出去。', '切换自由瞄准', 'Q'],
    freeThrow: [
      '按住蓄力，松手传球',
      '瞄准方向已备好。按得越久，球速越快。试试自己控制力度。',
      '按住蓄力',
      '左键',
    ],
    snap: ['观察两个接球手', '开球后会停住。实战要在 1.5 秒内把球传出去。', '开球', '空格'],
    throw: ['谁身边没有红队？', '点 6 号，把球传给空位队友。', '传给 6 号', '6'],
    look: ['先看右边，别急着传', '点右边的 1 号，看他半秒。实战可以滑动视角看向另一侧。', '看向 1 号', '1'],
    fake: ['先做传球动作', '点假传，手臂会动，球还留在手里。', '假传', '右键'],
    lob: ['把球送过红队头顶', '按住蓄力，等按钮变绿再松开。也可以按 Shift + 6。', '按住高吊', '⇧ 6'],
    route: ['你是蓝队接球手', '按住跑向空位。球飞过来时会停住，等你接。', '按住跑线', 'W'],
    catch: ['球来了，松手接球', '看着球松开按钮，已经松开就点一下接球。', '接球', '左键'],
    sprint: ['接稳了，向前冲！', '跑线接球专项要推进至少 4 码。按住向前跑。', '按住冲刺', 'W'],
    chase: ['你是红队冲传手', '按住追他，靠近传球手再松开。', '按住追人', 'W'],
    pull: ['够近了，松手拔旗', '对准腰间的黄旗。已经松开就点一下拔旗。', '拔旗', '左键'],
    handoff: ['把球交到跑卫手上', '还没过开球线，跑卫就在你身旁。点交递。', '交递', 'F'],
    return: [
      '换你当跑卫了',
      '离传球手还很近，再交回去。在云谷规则下，两次交递后他才能带球过线。',
      '交还传球手',
      'F',
    ],
    lateral: ['另试一球，往后抛', '队友站在侧后方。过开球线之前，还能向后抛球。', '向后抛球', 'G'],
    jab: ['想接球，先晃肩', '还没拿球时，晃一下肩膀，骗对手往另一边走。', '晃肩', 'Q'],
    cut: ['趁现在急转', '没有拿球时，空格能帮助快速改变方向。', '向右急切', '空格'],
    jumpPass: ['换一球，试试高球', '这次先看球飞到身边。', '让队友传球', '空格'],
    jump: ['来球有点高', '球还在空中，按空格起跳接球。', '跳接', '空格'],
    juke: ['拿稳球再变向', '拿球后，同样的空格会变成闪避。', '闪避', '空格'],
    spin: ['转身护住腰旗', '带球时可以转身，降低被拔旗的机会。', '转身', '右键'],
    divePass: ['再试一次远处的来球', '这次练飞扑。云谷规则禁止拿着球跳跃或飞扑。', '让队友传球', '空格'],
    dive: ['伸手够球', '趁球还没到手，向前飞扑接住它。', '飞扑接球', 'E'],
    interceptPass: ['你是红队角卫', '站进传球路线，面向传球手。等球飞近再动手。', '看传球', '空格'],
    int: ['球就在眼前', '面向来球，伸手接住对手的传球。', '抄截', '右键'],
    swatPass: ['换一种防法', '再看一次相同的传球。这次只要破坏对手的接球。', '再来一次', '空格'],
    swat: ['把它拍开', '来不及抓稳时，伸出一只手改变球的方向。', '拍球', 'E'],
    reRush: ['改追拿球的人', '这次换回冲传手。等你靠近，会停下来。', '追上去', 'W'],
    lunge: ['还差一步够不到', '向前飞扑拔旗。扑空会来不及立刻再拔。', '飞扑拔旗', 'F'],
    mid: ['四次机会过中线', '一次进攻叫一档。现在从 27 码开始，把球传过 30 码黄线。', '传过中线', '6'],
    goal: [
      '过线！再有四次机会',
      '跳到离得分线还差 6 码的一档。让队友带球过黄线，达阵得 6 分。',
      '传球冲达阵',
      '6',
    ],
  };
  const sequence = {
    footwork: 'side dash duck glance',
    aim: 'target assistThrow freeMode freeThrow',
    quick: 'snap throw',
    look: 'look throw',
    pass: 'fake lob',
    catch: 'route catch sprint',
    run: 'handoff return lateral',
    pull: 'chase pull',
    moves: 'jab cut jumpPass jump juke spin divePass dive',
    block: 'interceptPass int swatPass swat reRush lunge',
    match: 'mid goal',
  };
  const wins = {
    footwork: ['会自己跑位了', '推摇杆或用 WASD 跑位。别一直冲刺，留点体力给最后几码。'],
    aim: [
      '会切换两种瞄准了',
      () =>
        drill.sim.caughtBy
          ? '队友接住了！按 Q 可切回辅助瞄准。瞄准时用滚轮也能调整弧度。'
          : '球传出去了。想提高命中率，可以按 Q 切回辅助瞄准，再试一次。',
    ],
    quick: [
      '快传成功！',
      () => drill.sim.throwTime.toFixed(2) + ' 秒就出手了。正式专项要在 1.5 秒内出手，还要传成。',
    ],
    look: [
      '看右边，传中路！',
      () => '传球前，你移开视线 ' + drill.sim.qbLookOffTime.toFixed(2) + ' 秒。实战中试着把扫荡卫引开。',
    ],
    pass: ['高吊传成！', '轻点传得快，长按飞得高。高球留给防守反应的时间也更多。'],
    catch: ['接住并推进了！', '按住跑位，松手接球。拿球后继续往得分线跑。'],
    pull: ['赶在出手前拔旗！', '先追近，再拔旗。实战时如果球传出去了，改追新拿球的人。'],
    run: ['会交递也会回传了', '靠近时交递，拉开一点距离可以向后抛。别忘了看禁跑区提示。'],
    moves: ['空手和持球都练到了', '没拿球时可以晃肩、急切、跳接和扑接。持球后用闪避和转身。'],
    block: ['三种防守都试过了', '看着来球，能接住就抄截，来不及就拍掉。对方持球时再拔旗。'],
    match: [
      '附加分已选好',
      () => '从 ' + fpsState.los + ' 码再打一档，成功就加 ' + fpsState.xpPts + ' 分。随后双方交换攻防。',
    ],
  };
  const steps = sequence[id].split(' ').map((code) => {
    const [title, text, label, shortcut] = say[code];
    return {
      title,
      text,
      target: angles.includes(code)
        ? '#stick'
        : code === 'target'
          ? '#skillAim'
          : code === 'throw'
            ? '#skillSix'
            : '#skillBtn',
      dock: 0,
      noScroll: true,
      allow: '#practicePitch',
      until: () => false,
      enter: () => {
        key = code;
        throwReady = code === 'throw';
        if (key === 'target') aimShift = Math.min(140, innerWidth * 0.255);
        btn.hidden = false;
        name(btn.firstElementChild, label);
        name(btn.lastElementChild, shortcut);
        btn.classList.toggle('held', pressed);
        if (id === 'match') name(hint, key === 'mid' ? '30 码中线' : '得分线');
        env.updateSunFocus(-drill.sim.los * YM);
      },
      keyDown: (e) => {
        if (
          !e.repeat &&
          ((code === 'target' && e.code === 'ArrowLeft') ||
            (code === 'dash' && e.code === 'KeyW' && e.shiftKey) ||
            (shortcut === '⇧ 6' && e.code === 'Digit6' && e.shiftKey) ||
            e.code === 'Enter' ||
            e.code === 'Space' ||
            e.code === 'Key' + shortcut ||
            e.code === 'Digit' + shortcut)
        ) {
          if (code === 'lob' && e.code === 'Digit6') play();
          else {
            heldKey = e.code;
            down();
          }
          return true;
        }
        if (code === 'throw' && e.code === 'Digit1') one.click();
        return !['Tab', 'Escape'].includes(e.code);
      },
    };
  });
  if (id === 'match')
    steps.push({
      title: '达阵！选一次附加分',
      text: '从 5 码外进攻值 1 分，从 10 码外进攻值 2 分。任选一种。',
      target: '#bannerXpBtns',
      hit: '#btnBannerXp1,#btnBannerXp2',
      enter: () => {
        key = '';
        pressed = false;
        panel.hidden = true;
        hasEnteredArena = true;
        $('bannerTitle').textContent = '达阵  +6';
        $('bannerSub').textContent = '再攻一次，争取加分';
        $('progressText').hidden = true;
        $('bannerActBtns').style.display = 'none';
        $('resultHome').hidden = true;
        $('bannerXpBtns').style.display = 'flex';
        $('playBanner').classList.add('show');
        $('btnBannerXp1').textContent = '1 分 · 5 码';
        $('btnBannerXp2').textContent = '2 分 · 10 码';
      },
      check: () => fpsState.isXP,
    });
  const menuNames = {
    quick: '快速传球',
    look: '眼神假动作',
    pull: '追防拔旗',
    catch: '跑线接球',
    match: '连续比赛',
  };
  const [win, tip] = wins[id];
  start(steps, win, () => {
    const result = typeof tip === 'function' ? tip() : tip;
    if (id==='match') return result+' 在「训练场」里选「连续比赛」。';
    return menuNames[id] ? result + ' 在「专项挑战」里选「' + menuNames[id] + '」。' : result;
  });
}

// The action is often shorter than human reaction time. Use the actual
// recorded frames, with the whole pass in view and a controllable clock.
function createSnapReview() {
  const bar = $('reviewBar'),
    toggle = $('reviewToggle'),
    player = $('reviewPlayer'),
    ball = $('reviewBall');
  let clip = null,
    version = 0;
  function clear() {
    version++;
    clip = null;
    document.body.classList.remove('reviewing');
    bar.hidden = player.hidden = ball.hidden = true;
  }
  const alive = () => hasEnteredArena && postPlayGrace.active && fpsState?.phase === 'POST_PLAY' && !filmModalOpen;
  async function start(state, result, slot) {
    clear();
    if (
      !alive() ||
      sandbox ||
      !soloPractice(state, slot) ||
      !state.replayId
    )
      return;
    const request = version;
    let data = replayData;
    if (!data.length) {
      try {
        const response = await fetch(
          '/api/3d/replay?' + new URLSearchParams({ room: state.room, id: state.replayId }),
        );
        if (!response.ok) return;
        data = await response.json();
      } catch {
        return;
      }
    }
    if (
      request !== version ||
      !alive() ||
      state.replayId !== fpsState.replayId ||
      data.length < 2 ||
      !data[0].e.some((p) => p[0] === slot)
    )
      return;
    replayData = data;
    const end = data.at(-1),
      off = state.slots.off,
      def = state.slots.def;
    const number = (id) =>
      id === 'QB' ? 7 : quickKeys.includes(id) ? quickKeys.indexOf(id) + 1 : def.indexOf(id) + 8;
    const labels = String(result.txt || '').match(/[A-Z]+[0-9]*/g) || [];
    const thief = result.out === 'INT' ? def.find((id) => labels.includes(id)) : null;
    const caught = result.caughtBy,
      aim = result.target || caught;
    if (result.out === 'INT' && thief) {
      const actor = thief === slot ? '你' : (off.includes(slot) ? '红队' : '队友') + number(thief) + ' 号';
      $('bannerTitle').textContent = actor + '截住了球';
      $('bannerSub').textContent = aim
        ? '蓝队想传给 ' + number(aim) + ' 号，' + actor + '抢先接住，进攻结束。'
        : '防守方抢先接到传球，进攻结束。';
    }
    clip = {
      data,
      slot,
      number,
      off,
      def: def.includes(slot),
      width: state.w * YM,
      end: end.t,
      frame: 0,
      time: 0,
      paused: false,
      thief,
      first: true,
    };
    document.body.classList.add('reviewing');
    toggle.textContent = '暂停';
    bar.hidden = false;
    $('btnBannerFilm').textContent = '完整回放';
    if (state.assistTier === 1) $('btnBannerNext').textContent = '分步再练';
  }
  toggle.onclick = () => {
    if (!clip) return;
    if (clip.time >= clip.end) {
      clip.time = 0;
      clip.frame = 0;
      clip.first = true;
      clip.paused = false;
    } else clip.paused = !clip.paused;
    toggle.textContent = clip.paused ? '继续' : '暂停';
  };
  function tick(dt, now) {
    if (!clip) return false;
    if (!alive()) {
      clear();
      return false;
    }
    const c = clip;
    if (!document.hidden && !c.paused) c.time = Math.min(c.end, c.time + dt * 0.3);
    while (c.frame < c.data.length - 1 && c.data[c.frame + 1].t <= c.time) c.frame++;
    const s = c.data[c.frame],
      air = s.b[0] === 1,
      atEnd = c.time >= c.end;
    const focus = (s.b[0] === 0 ? s.e[s.b[1]]?.[0] : s.tg) || c.slot;
    const view = cove.pitch(now, s, {
      self: c.slot,
      def: c.def,
      number: c.number,
      off: c.off,
      width: c.width,
      stage: 'review',
      focus,
      intercept: atEnd ? c.thief : null,
      mark: false,
      cut: c.first,
      review: true,
    });
    c.first = false;
    const place = (el, pt, dy) => {
      el.hidden = false;
      el.style.left = Math.max(27, Math.min(innerWidth - 27, pt.x)) + 'px';
      el.style.top = Math.max(57, Math.min(innerHeight * 0.664, pt.y + dy)) + 'px';
    };
    place(player, view.points[c.slot].foot, 15);
    place(ball, view.ball, 0);
    $('reviewProgress').style.transform = 'scaleX(' + c.time / Math.max(0.01, c.end) + ')';
    const name = (id) => (id === c.slot ? '你' : c.number(id) + ' 号');
    const text = atEnd ? '回放结束' : air ? '传向 ' + name(focus) : name(focus) + '持球';
    if ($('reviewFocus').textContent !== text) $('reviewFocus').textContent = text;
    if (atEnd && !c.paused) {
      c.paused = true;
      toggle.textContent = '重看';
    }
    return true;
  }
  return { tick, clear, start };
}

const cove = createCove(renderer);
const drive = createTwelve({ E, cove, beep, sfx, savePlan: field.saveLocal, keys: quickKeys });
const day = createMatchDay({E,cove,sfx,savePlan:field.saveLocal});
const review = createSnapReview();

$('homeBoard').onclick = () => $('btnEnterHuddle').click();
const solo = createSoloPractice();
const lesson = initFirstBall();
const academy=mountAcademy({room:()=>fpsState?.room||initRoom,openFirst:()=>{
  if(!fpsState||hasEnteredArena||fpsState.pendingXP||fpsState.phase==='LIVE')return false;
  lesson.start();return true;
},sound:beep});
$('school').onclick=()=>{ $('games').close(); academy.open(); };
$('roleLesson').onclick=()=>{
  if(!fpsState||sandbox)return;
  const drill={qb_read:'quick',look_off:'look',wr_academy:'catch',def_pursuit:'pull'}[fpsState.drill];
  const role=mySlot==='SPEC'?'coach':mySlot==='QB'?(fpsState.offLayout.type==='run'?'run':'quick'):fpsState.slots.off.includes(mySlot)?'catch':'pull';
  academy.launch(fpsState.mode==='match'?'match':drill||role);
};
$('nextLessons').onclick=()=>{lesson.exit();if(sandbox)academy.menu();else academy.open(1);};
for(const b of document.querySelectorAll('[data-group]'))b.onclick=()=>academy.open(+b.dataset.group);
for(const b of document.querySelectorAll('[data-learn]'))b.onclick=()=>academy.launch(b.dataset.learn);
if(!sandbox)fetchInfo();
connectWs();

