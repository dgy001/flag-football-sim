import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
const JERSEY_NUMS = {
  QB: '12',
  C: '55',
  RB: '24',
  WR1: '11',
  WR2: '88',
  WR3: '17',
  WR4: '84',
  RUSH: '99',
  RSH1: '91',
  RSH2: '97',
  CON1: '54',
  CON2: '58',
  ROB: '52',
  LB1: '50',
  LB2: '44',
  NB: '25',
  NB1: '25',
  NB2: '27',
  CB1: '21',
  CB2: '23',
  CB3: '28',
  FS: '32',
  SS: '29',
  BRK1: '22',
  BRK2: '31'
};

export function makeLabelTex(text, bg = 'rgba(15,23,42,0.82)', fg = '#f8fafc') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, 256, 64);
  x.strokeStyle = 'rgba(255,255,255,0.38)';
  x.lineWidth = 3;
  x.strokeRect(2, 2, 252, 60);
  x.fillStyle = fg;
  x.font = '700 28px ui-sans-serif,sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

// A ring specifies height, half width, half depth and fore/aft offset in metres.
// The UV seam falls under the left arm so the numbers wrap with the shirt.
function profile(rings, steps = 24, folds = 0) {
  const vertices = [],
    uv = [],
    indices = [];
  for (let j = 0; j < rings.length; j++) {
    const [y, rx, rz, dz = 0] = rings[j];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        a = (u - 0.25) * Math.PI * 2;
      const ripple = 1 + folds * Math.cos(9 * a + 5 * y);
      vertices.push(
        -rx * Math.sin(a) * ripple,
        y,
        dz - rz * Math.cos(a) * ripple
      );
      uv.push(u, (y - rings[0][0]) / (rings.at(-1)[0] - rings[0][0]));
      if (j < rings.length - 1 && i < steps) {
        const k = j * (steps + 1) + i;
        indices.push(
          k,
          k + 1,
          k + steps + 1,
          k + 1,
          k + steps + 2,
          k + steps + 1
        );
      }
    }
  }
  for (const j of [0, rings.length - 1]) {
    const [y, , , z = 0] = rings[j],
      cap = vertices.length / 3;
    vertices.push(0, y, z);
    uv.push(0.5, j === 0 ? 0 : 1);
    for (let i = 0; i < steps; i++) {
      const k = j * (steps + 1) + i;
      if (j === 0) indices.push(cap, k + 1, k);
      else indices.push(cap, k, k + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const normals = geo.attributes.normal,
    mid = new THREE.Vector3(),
    end = new THREE.Vector3();
  for (let j = 0; j < rings.length; j++) {
    const k = j * (steps + 1);
    mid
      .fromBufferAttribute(normals, k)
      .add(end.fromBufferAttribute(normals, k + steps))
      .normalize();
    normals.setXYZ(k, mid.x, mid.y, mid.z);
    normals.setXYZ(k + steps, mid.x, mid.y, mid.z);
  }
  return geo;
}
const solid = (color, roughness = 0.82) =>
  new THREE.MeshStandardMaterial({ color, roughness });
const loader = new THREE.TextureLoader();
function readTexture(file, srgb = false) {
  const t = loader.load('./assets/' + file);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const geometryLoader = new THREE.BufferGeometryLoader();
function sharedShape(file, fallback, onLoad) {
  geometryLoader.load('./assets/' + file, (shape) => {
    fallback.copy(shape);
    fallback.computeBoundingSphere();
    onLoad?.(fallback);
  });
  return fallback;
}
const gHead = sharedShape(
  'head.json',
  new THREE.SphereGeometry(0.095, 16, 12).translate(0, 0.105, 0)
);
const gRightHand = new THREE.BufferGeometry();
function mirrorHand(left) {
  gRightHand.copy(left).scale(-1, 1, 1);
  const index = gRightHand.index;
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
  index.needsUpdate = true;
}
const gHand = sharedShape(
  'glove.json',
  new THREE.SphereGeometry(0.04, 12, 8)
    .scale(1, 0.5, 1.6)
    .translate(0, 0, -0.06),
  mirrorHand
);
mirrorHand(gHand);
const faceTexture = readTexture('face.webp', true);
faceTexture.flipY = false;
const skinMats = [0xc89170, 0xba8061, 0xac7659, 0xcf9978].map((c) =>
  solid(c, 0.83)
);
const faceMats = [0xffeee0, 0xe9d6c5, 0xd3bdab, 0xfff4eb].map(
  (c) =>
    new THREE.MeshStandardMaterial({
      color: c,
      map: faceTexture,
      roughness: 0.89,
      vertexColors: true
    })
);
const graphite = solid(0x19232a),
  sockMat = solid(0xd6d7c8),
  rubber = solid(0x273039, 0.69);
const uniform = [solid(0x155286), solid(0x963832)],
  flags = [solid(0xe9b738), solid(0x6cbeca)];
const gloveMat = new THREE.MeshStandardMaterial({
  color: 0xf3efdf,
  vertexColors: true,
  roughness: 0.72
});
const gTorso = profile(
  [
    [-0.085, 0.159, 0.117],
    [-0.032, 0.164, 0.119],
    [0.014, 0.166, 0.112],
    [0.065, 0.154, 0.105],
    [0.13, 0.157, 0.112],
    [0.21, 0.175, 0.125, -0.003],
    [0.292, 0.193, 0.135, -0.005],
    [0.353, 0.203, 0.132],
    [0.391, 0.207, 0.111, 0.003],
    [0.421, 0.174, 0.095],
    [0.448, 0.08, 0.074]
  ],
  36,
  0.016
);
const gPelvis = profile(
  [
    [-0.12, 0.15, 0.106, 0.008],
    [-0.075, 0.176, 0.123, 0.012],
    [0.035, 0.166, 0.123],
    [0.074, 0.154, 0.112]
  ],
  24
);
const gBelt = profile(
  [
    [0.029, 0.167, 0.126],
    [0.055, 0.166, 0.125]
  ],
  24
);
const gSleeve = profile(
  [
    [-0.175, 0.064, 0.065],
    [-0.15, 0.067, 0.068],
    [-0.065, 0.078, 0.08],
    [0, 0.077, 0.078],
    [0.037, 0.052, 0.064],
    [0.052, 0.01, 0.02]
  ],
  20,
  0.017
);
const gArm = profile(
  [
    [-0.278, 0.043, 0.045],
    [-0.24, 0.049, 0.05],
    [-0.176, 0.062, 0.056, -0.004],
    [-0.1, 0.066, 0.063],
    [0, 0.053, 0.056]
  ],
  16
);
const gForearm = profile(
  [
    [-0.25, 0.03, 0.027],
    [-0.19, 0.034, 0.035],
    [-0.115, 0.044, 0.049, 0.005],
    [-0.055, 0.052, 0.05],
    [0, 0.044, 0.043],
    [0.016, 0.035, 0.033]
  ],
  16
);
const gTape = profile(
  [
    [-0.245, 0.032, 0.03],
    [-0.207, 0.034, 0.034]
  ],
  16
);
const gShort = profile(
  [
    [-0.245, 0.09, 0.095],
    [-0.223, 0.091, 0.099],
    [-0.12, 0.098, 0.102, 0.008],
    [-0.036, 0.107, 0.111, 0.01],
    [0.035, 0.093, 0.097]
  ],
  22,
  0.018
);
const gThigh = profile(
  [
    [-0.402, 0.057, 0.06],
    [-0.34, 0.067, 0.068, -0.008],
    [-0.27, 0.079, 0.084],
    [-0.18, 0.08, 0.082]
  ],
  18
);
const gShin = profile(
  [
    [-0.385, 0.039, 0.042, 0.007],
    [-0.28, 0.045, 0.049, 0.016],
    [-0.19, 0.06, 0.069, 0.019],
    [-0.115, 0.066, 0.074, 0.015],
    [-0.035, 0.057, 0.059],
    [0.02, 0.052, 0.057]
  ],
  18
);
const gSock = profile(
  [
    [-0.388, 0.04, 0.043, 0.008],
    [-0.28, 0.047, 0.052, 0.016],
    [-0.2, 0.061, 0.07, 0.017],
    [-0.183, 0.062, 0.071, 0.017]
  ],
  18
);
const gShoe = profile(
  [
    [-0.051, 0.044, 0.112, -0.038],
    [-0.039, 0.053, 0.137, -0.045],
    [-0.012, 0.054, 0.133, -0.047],
    [0.008, 0.048, 0.109, -0.038],
    [0.036, 0.041, 0.065],
    [0.048, 0.027, 0.039, 0.011]
  ],
  22
);
const gElbow = new THREE.SphereGeometry(1, 12, 10).scale(0.043, 0.047, 0.043);
const G_TORSO = gTorso,
  G_HEAD = new THREE.SphereGeometry(0.105, 12, 10),
  G_HALO = new THREE.RingGeometry(0.46, 0.54, 40);
const M_GHOST = new THREE.MeshBasicMaterial({
  color: 0x22d3ee,
  transparent: true,
  opacity: 0.36,
  depthWrite: false
});
const G_FLAG = profile(
  [
    [-0.32, 0.008, 0.029, 0.043],
    [-0.28, 0.009, 0.031, 0.031],
    [-0.2, 0.008, 0.032, 0.02],
    [-0.11, 0.008, 0.032, 0.006],
    [0, 0.008, 0.03]
  ],
  10
);
function attach(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
function pivot(parent, x, y, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function contactShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'),
    g = x.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, 'rgba(20,27,15,.54)');
  g.addColorStop(0.45, 'rgba(18,23,13,.24)');
  g.addColorStop(1, 'rgba(20,27,15,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    transparent: true,
    depthWrite: false
  });
}
const contactMat = contactShadow(),
  contactGeo = new THREE.PlaneGeometry(0.7, 0.53);
const jerseyMats = new Map();
function kit(id, off, num) {
  const key = id + '-' + off;
  if (jerseyMats.has(key)) return jerseyMats.get(key);
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 384;
  const x = c.getContext('2d');
  x.fillStyle = off ? '#114775' : '#9a302b';
  x.fillRect(0, 0, 768, 384);
  for (const side of [0, 384, 768]) {
    x.fillStyle = off ? '#193143' : '#582b2a';
    x.beginPath();
    x.moveTo(side - 49, 45);
    x.lineTo(side + 49, 45);
    x.lineTo(side + 17, 384);
    x.lineTo(side - 17, 384);
    x.fill();
  }
  x.fillStyle = off ? '#c9ab74' : '#dad6c6';
  x.fillRect(0, 0, 768, 11);
  for (let y = 13; y < 384; y += 4) {
    x.fillStyle = 'rgba(6,16,24,.10)';
    for (let a = y % 8; a < 768; a += 5) x.fillRect(a, y, 1, 2);
  }
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  for (const [cx, name] of [
    [192, 'YFL'],
    [576, id]
  ]) {
    x.font = 'bold 30px "Arial Narrow",sans-serif';
    x.fillStyle = '#ede7d4';
    x.fillText(name, cx, 73);
    x.font = 'bold 169px Impact,"Arial Narrow",sans-serif';
    x.lineWidth = 6;
    x.strokeStyle = off ? '#142e46' : '#572120';
    x.strokeText(num, cx, 194);
    x.fillStyle = '#f2ecd9';
    x.fillText(num, cx, 194);
  }
  x.fillStyle = 'rgba(22,21,18,.4)';
  x.fillRect(0, 365, 768, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.89 });
  jerseyMats.set(key, mat);
  return mat;
}
export function createStylizedPlayer(id, isOff) {
  const g = new THREE.Group(),
    num = JERSEY_NUMS[id] || '80',
    team = isOff ? 0 : 1,
    variant = Number(num) % 4;
  const profileData = globalThis.FlagEngine.playerBuild(id),
    scale = profileData.height / 1.7225;
  const skin = skinMats[variant],
    blob = attach(g, contactGeo, contactMat, 0, 0.009);
  blob.rotation.x = -Math.PI / 2;
  blob.castShadow = false;
  const halo = attach(
    g,
    G_HALO,
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    }),
    0,
    0.019
  );
  halo.castShadow = false;
  halo.rotation.x = -Math.PI / 2;
  halo.visible = false;
  const rig = pivot(g, 0, 0);
  rig.scale.setScalar(scale);
  const hipRoot = pivot(rig, 0, 0.89),
    pelvisPivot = pivot(hipRoot, 0, 0),
    torsoPivot = pivot(pelvisPivot, 0, 0.08);
  attach(pelvisPivot, gPelvis, graphite);
  attach(pelvisPivot, gBelt, rubber);
  const flagL = attach(pelvisPivot, G_FLAG, flags[team], -0.177, 0.053),
    flagR = attach(pelvisPivot, G_FLAG, flags[team], 0.177, 0.053);
  const torsoMesh = attach(torsoPivot, gTorso, kit(id, isOff, num));
  const headPivot = pivot(torsoPivot, 0, 0.53);
  attach(headPivot, gHead, faceMats[variant]);
  function arm(side) {
    const sh = pivot(torsoPivot, side * 0.204, 0.385),
      elbow = pivot(sh, 0, -0.3);
    attach(sh, gArm, skin).scale.y = 1.1;
    attach(sh, gSleeve, uniform[team]);
    attach(elbow, gElbow, skin);
    attach(elbow, gForearm, skin);
    attach(elbow, gTape, sockMat);
    const hand = attach(
      elbow,
      side < 0 ? gHand : gRightHand,
      gloveMat,
      0,
      -0.25
    );
    hand.rotation.set(-Math.PI / 2, 0, -side * 1.05);
    return [sh, elbow];
  }
  function leg(side) {
    const hip = pivot(pelvisPivot, side * 0.097, -0.035);
    attach(hip, gThigh, skin);
    attach(hip, gShort, graphite);
    const knee = pivot(hip, 0, -0.393);
    attach(knee, gShin, skin);
    attach(knee, gSock, sockMat);
    const foot = pivot(knee, 0, -0.384);
    attach(foot, gShoe, rubber);
    return [hip, knee, foot];
  }
  const [armL, elbowL] = arm(-1),
    [armR, elbowR] = arm(1),
    [legL, kneeL, footL] = leg(-1),
    [legR, kneeR, footR] = leg(1);
  const spr = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeLabelTex(id), transparent: true })
  );
  spr.position.y = profileData.height + 0.27;
  spr.scale.set(0.95, 0.24, 1);
  g.add(spr);
  return {
    id,
    g,
    rig,
    blob,
    scale,
    build: profileData,
    hipRoot,
    pelvisPivot,
    torsoPivot,
    headPivot,
    armL,
    elbowL,
    armR,
    elbowR,
    legL,
    kneeL,
    footL,
    legR,
    kneeR,
    footR,
    flagL,
    flagR,
    spr,
    halo,
    torsoMesh,
    effort: 0, recovery: 0, breathPhase: (Number(num)*.137)%1,
    lastTag: id,
    gait: {
      active: false,
      footStrike: false,
      cycle: (Number(num) * 0.27) % 1,
      prevX: 0,
      prevZ: 0,
      legs: [
        [legL, kneeL, footL],
        [legR, kneeR, footR]
      ].map(([hip, knee, foot]) => ({
        hip,
        knee,
        foot,
        x: 0,
        z: 0,
        planted: false,
        offsetX: 0,
        offsetZ: 0,
        lift: 0
      }))
    },
    phase: Number(num) * 1.27,
    spinAngle: 0
  };
}
function fieldPaint(length, ez) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 2048;
  const ctx = c.getContext('2d'),
    total = length + 2 * ez;
  const at = (yard) => ((length + ez - yard) / total) * c.height;
  ctx.fillStyle = '#eeeede';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < length; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? '#efefeb' : '#dee0d8';
    ctx.fillRect(0, at(y + 5), c.width, at(y) - at(y + 5) + 1);
  }
  for (const y of [-ez, length]) {
    ctx.fillStyle = '#a7b5a2';
    ctx.fillRect(0, at(y + ez), c.width, at(y) - at(y + ez));
  }
  const paint = '#fff';
  ctx.strokeStyle = paint;
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, c.width - 5, c.height - 5);
  ctx.fillStyle = paint;
  for (let y = 0; y <= length; y++) {
    const py = at(y);
    if (y % 5 === 0) {
      ctx.fillRect(
        0,
        py - 1.6,
        c.width,
        y === 0 || y === length || y === length / 2 ? 5 : 3.2
      );
    } else {
      for (const x of [0.018, 0.36, 0.64, 0.982])
        ctx.fillRect(x * c.width - 7, py - 1.35, 14, 2.7);
    }
    if (y === 0 || y === length || y % 10) continue;
    const label = String(Math.min(y, length - y));
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side < 0 ? 110 : c.width - 110, py);
      ctx.rotate((side * Math.PI) / 2);
      ctx.font = 'bold 57px "Impact","Arial Narrow",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = paint;
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }
  // In this map white is paint, muted greens modulate the grass photograph.
  ctx.save();
  ctx.strokeStyle = '#f7d279';
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(0, at(length - 7));
  ctx.lineTo(c.width, at(length - 7));
  ctx.stroke();
  ctx.restore();
  for (const [label, y, angle] of [
    ['Y F L', -ez / 2, Math.PI],
    ['Y F L', length + ez / 2, 0]
  ]) {
    ctx.save();
    ctx.translate(c.width / 2, at(y));
    ctx.rotate(angle);
    ctx.font = 'bold 96px "Impact","Arial Narrow",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdfdfc';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// The soft shadow is the projection of the ball's ellipsoid along the same
// sun rays that light the players. The finite solar disc widens its penumbra.
export function createBallShadow(sunDirection) {
  const uniforms = { feather: { value: 0.1 }, density: { value: 0.52 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec2 point; void main(){point=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 point; uniform float feather, density;
      void main(){
        float r=length(point);
        float edge=max(feather, fwidth(r));
        float shade=1.0-smoothstep(1.0-edge,1.0,r);
        gl_FragColor=vec4(0.055,0.070,0.045,shade*density);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.x = -Math.PI / 2;
  mesh.visible = false;
  const center = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    rotation = new THREE.Quaternion();
  const sx = sunDirection.x / sunDirection.y,
    sz = sunDirection.z / sunDirection.y;
  function update(ball) {
    mesh.visible = !!ball;
    if (!ball) return;
    ball.getWorldPosition(center);
    axis.set(0, 0, 1).applyQuaternion(ball.getWorldQuaternion(rotation));
    const ax = axis.x - sx * axis.y,
      az = axis.z - sz * axis.y;
    const rr = 0.085 ** 2,
      elongation = 0.142 ** 2 - rr;
    const xx = rr * (1 + sx * sx) + elongation * ax * ax;
    const zz = rr * (1 + sz * sz) + elongation * az * az;
    const xz = rr * sx * sz + elongation * ax * az;
    const delta = Math.hypot(xx - zz, 2 * xz);
    const major = Math.sqrt((xx + zz + delta) * 0.5),
      minor = Math.sqrt((xx + zz - delta) * 0.5);
    const height = Math.max(0, center.y);
    const blur = 0.005 + (height * Math.tan(0.00465)) / sunDirection.y;
    const width = major + blur / sunDirection.y,
      depth = minor + blur;
    mesh.position.set(center.x - height * sx, 0.012, center.z - height * sz);
    mesh.rotation.y = -0.5 * Math.atan2(2 * xz, xx - zz);
    mesh.scale.set(width, depth, 1);
    uniforms.feather.value = Math.min(1, (2 * blur) / depth);
    uniforms.density.value = 0.58 * Math.sqrt((major * minor) / (width * depth));
  }
  return { mesh, update };
}

function createSunGlare(scene, renderer, direction, blockers) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [r, color] of [
    [0, 'rgba(255,255,246,1)'],
    [0.026, 'rgba(255,252,230,1)'],
    [0.034, 'rgba(255,245,216,.71)'],
    [0.055, 'rgba(255,238,201,.40)'],
    [0.16, 'rgba(255,236,205,.18)'],
    [0.53, 'rgba(255,242,218,.055)'],
    [1, 'rgba(255,245,225,0)']
  ])
    glow.addColorStop(r, color);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false
    })
  );
  sun.scale.set(49, 49, 1);
  scene.add(sun);
  // Light scattered inside the eye veils foreground silhouettes as well as sky.
  const veilUniforms = {
    light: { value: new THREE.Vector3() },
    strength: { value: 0 },
    fov: { value: new THREE.Vector2() }
  };
  const veil = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: veilUniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader:
        'varying vec2 screen; void main(){ screen=position.xy; gl_Position=vec4(screen,0.0,1.0); }',
      fragmentShader: `varying vec2 screen; uniform vec2 fov; uniform vec3 light; uniform float strength;
      void main(){vec3 ray=normalize(vec3(screen*fov,-1.0));float d=max(0.0,1.0-dot(ray,light));
        gl_FragColor=vec4(1.0,.95,.83,strength*(.035+.12*exp(-24.0*d)));}
    `
    })
  );
  veil.frustumCulled = false;
  veil.renderOrder = 100;
  veil.visible = false;
  scene.add(veil);
  const facing = new THREE.Vector3(),
    ray = new THREE.Raycaster(),
    hits = [];
  let adaptation = 0,
    transmission = 1,
    untilSample = 0;
  const baseExposure = renderer.toneMappingExposure;
  return function updateDaylight(camera, dt) {
    sun.position.copy(camera.position).addScaledVector(direction, 160);
    const alignment = camera.getWorldDirection(facing).dot(direction);
    const direct = THREE.MathUtils.smoothstep(alignment, 0.91, 0.999);
    untilSample -= dt;
    if (direct > 0 && untilSample <= 0) {
      untilSample = 0.12;
      ray.set(camera.position, direction);
      ray.far = 160;
      hits.length = 0;
      ray.intersectObjects(blockers, false, hits);
      transmission = hits.some((hit) => !hit.object.material.alphaTest) ? 0 : hits.length ? 0.3 : 1;
    }
    const target = transmission * direct;
    adaptation += (target - adaptation) * (1 - Math.exp(-dt * (target > adaptation ? 4.5 : 1.6)));
    renderer.toneMappingExposure = baseExposure * (1 - 0.25 * adaptation);
    scene.backgroundIntensity = 0.86 * (1 - 0.18 * adaptation);
    veil.visible = target > 0.001;
    if (veil.visible) {
      veilUniforms.light.value.copy(direction).transformDirection(camera.matrixWorldInverse);
      const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
      veilUniforms.fov.value.set(tangent * camera.aspect, tangent);
      veilUniforms.strength.value = target;
    }
  };
}

export function createDaylightEnvironment(scene, YM, FLEN, renderer) {
  const centerZ = (-FLEN * YM) / 2;
  const aniso = Math.min(12, renderer.capabilities.getMaxAnisotropy());
  const sky = readTexture('sky.webp', true);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundIntensity = 0.86;
  scene.environment = sky;
  scene.environmentIntensity = 0.34;
  scene.fog = new THREE.FogExp2(0xd1dcdf, 0.0028);
  const sunBlockers = [];
  new GLTFLoader().load('./assets/campus.glb', ({ scene: campus }) => {
    // The model is in metres. Place its 3.5 cm turf surface at gameplay y=0.
    campus.position.set(0, -0.035, centerZ);
    const leaves = new Map();
    campus.traverse((object) => {
      if (!object.isMesh) return;
      sunBlockers.push(object);
      const material = object.material;
      if (material.alphaTest > 0 && material.map) {
        // Each cutout already carries the light baked from the original leaf meshes.
        if (!leaves.has(material))
          leaves.set(
            material,
            new THREE.MeshBasicMaterial({
              map: material.map,
              side: THREE.DoubleSide,
              alphaTest: 0.38,
              color: 0xe5e3d3
            })
          );
        object.material = leaves.get(material);
      }
      object.receiveShadow = true;
      // Inside the field the moving athletes cast the local shadow map.
      // Campus geometry stays outside the playing rectangle.
      object.castShadow = false;
    });
    scene.add(campus);
  });
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x8b805c, 1.28));
  // Align the panorama's bright cloud opening (u=.605, v=.244 from the top)
  // with the field light. Keep its sideways direction along the campus pitch.
  scene.backgroundRotation.y = scene.environmentRotation.y = -1.938;
  const sunOffset = new THREE.Vector3(-38,Math.hypot(38,23)*Math.tan(.804),23);
  const sunDirection = sunOffset.clone().normalize();
  const updateDaylight = createSunGlare(scene,renderer,sunDirection,sunBlockers);
  const sun = new THREE.DirectionalLight(0xffe1b6, 2.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -27,
    right: 27,
    top: 23,
    bottom: -23,
    near: 1,
    far: 120
  });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00018;
  scene.add(sun, sun.target);
  function updateSunFocus(losZ) {
    const z = Number.isFinite(losZ) ? losZ - 5 : centerZ;
    sun.target.position.set(0, 0, z);
    sun.position.copy(sun.target.position).add(sunOffset);
    sun.target.updateMatrixWorld();
  }
  updateSunFocus(centerZ);
  const turf = readTexture('turf.webp', true),
    normal = readTexture('turf-normal.webp');
  for (const t of [turf, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
  }
  const lawnMat = new THREE.MeshStandardMaterial({
    map: turf,
    roughness: 0.98,
    color: 0xe0e2d5
  });
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(54.32, 73), lawnMat);
  lawn.geometry
    .getAttribute('uv')
    .array.set([0, 73 / 2.3, 54.32 / 2.3, 73 / 2.3, 0, 0, 54.32 / 2.3, 0]);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(0, -0.004, centerZ);
  lawn.receiveShadow = true;
  scene.add(lawn);

  const fieldGeo = new THREE.PlaneGeometry(1, 1);
  const paint = fieldPaint(FLEN, 12);
  const fieldMat = new THREE.MeshStandardMaterial({
    map: paint,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.96
  });
  // Field markings use the regulation dimensions. The grass and normal maps use
  // metres so changing the end zones or the width never stretches individual blades.
  const repeats = new THREE.Vector2((30 * YM) / 2.3, ((FLEN + 24) * YM) / 2.3);
  fieldMat.onBeforeCompile = (shader) => {
    shader.uniforms.grassAlbedo = { value: turf };
    shader.uniforms.grassRepeat = { value: repeats };
    shader.vertexShader =
      'uniform vec2 grassRepeat;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvNormalMapUv *= grassRepeat;'
      );
    shader.fragmentShader =
      'uniform sampler2D grassAlbedo;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 markings = texture2D(map, vMapUv).rgb;
      vec3 detail = texture2D(grassAlbedo, vNormalMapUv).rgb;
      float ink = smoothstep(.90,.99, markings.r);
      float gold = smoothstep(.32,.48,markings.r-markings.b);
      float blade = dot(detail,vec3(.25,.62,.13));
      vec3 grass = detail * markings * 1.38;
      vec3 chalk = vec3(.68,.70,.64) * (.75 + blade * 1.6);
      diffuseColor.rgb *= mix(mix(grass,chalk,ink),vec3(.74,.51,.12)*(.76+blade),gold);
    `
      );
  };
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  fieldMesh.rotation.x = -Math.PI / 2;
  fieldMesh.position.z = centerZ;
  fieldMesh.receiveShadow = true;
  scene.add(fieldMesh);
  function aidLine(color, opacity) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.075),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.012;
    scene.add(mesh);
    return mesh;
  }
  const losLine = aidLine(0x55dafa, 0.64),
    blitzLine = aidLine(0xe9a251, 0.6);
  const steel = new THREE.MeshStandardMaterial({
    color: 0x6c7478,
    metalness: 0.65,
    roughness: 0.5
  });
  const foam = new THREE.MeshStandardMaterial({
    color: 0xe35c1d,
    roughness: 0.9
  });
  function mesh(parent, geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const pylons = [];
  const pylonGeo = new THREE.BoxGeometry(0.13, 0.46, 0.13);
  for (let i = 0; i < 8; i++)
    pylons.push(mesh(scene, pylonGeo, foam, 0, 0.23, 0));
  const sidelines = [];
  // Folded aluminium team benches and wedge-shaped yard markers.
  const wedge = new THREE.CylinderGeometry(0.34, 0.34, 0.47, 3);
  wedge.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const group = new THREE.Group();
    scene.add(group);
    sidelines.push(group);
    for (const dz of [-6, 6]) {
      mesh(
        group,
        new THREE.BoxGeometry(0.42, 0.065, 4.6),
        steel,
        side * 1.75,
        0.46,
        centerZ + dz
      );
      mesh(
        group,
        new THREE.BoxGeometry(0.075, 0.24, 4.6),
        steel,
        side * 1.94,
        0.78,
        centerZ + dz
      );
      for (const z of [-1.65, 1.65])
        mesh(
          group,
          new THREE.BoxGeometry(0.3, 0.44, 0.09),
          steel,
          side * 1.75,
          0.22,
          centerZ + dz + z
        );
    }
    for (let y = 10; y < FLEN; y += 10) {
      const marker = mesh(group, wedge, foam, side * 0.8, 0.16, -y * YM);
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 96;
      const x = c.getContext('2d');
      x.fillStyle = '#e87738';
      x.fillRect(0, 0, 128, 96);
      x.fillStyle = '#222429';
      x.font = 'bold 72px Impact,sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(String(Math.min(y, FLEN - y)), 64, 48);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const face = mesh(
        group,
        new THREE.PlaneGeometry(0.42, 0.28),
        new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }),
        marker.position.x,
        0.19,
        marker.position.z + 0.194
      );
      face.rotation.x = -Math.PI / 6;
    }
  }
  const board = new THREE.Group();
  board.position.set(43.1, 3.98, centerZ + 32);
  board.rotation.y = -Math.PI / 2;
  scene.add(board);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 216;
  const ctx = canvas.getContext('2d'),
    boardTex = new THREE.CanvasTexture(canvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  mesh(
    board,
    new THREE.PlaneGeometry(7.9, 4.0),
    new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false }),
    0,
    0,
    0.02
  );
  let lastScore;
  function updateScoreboard(off, def, situation) {
    const key = [off, def, situation].join('/');
    if (key === lastScore) return;
    lastScore = key;
    ctx.fillStyle = '#1d292c';
    ctx.fillRect(0, 0, 512, 216);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d4d9cc';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('HOME', 125, 45);
    ctx.fillText('AWAY', 387, 45);
    ctx.fillStyle = '#ffd275';
    ctx.font = 'bold 90px monospace';
    ctx.fillText(off, 125, 140);
    ctx.fillText(def, 387, 140);
    ctx.fillStyle = '#c5c9bb';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(situation || 'YFL  /  7V7', 256, 190);
    boardTex.needsUpdate = true;
  }
  updateScoreboard(0, 0, 'YFL  /  7V7');
  let curW = 30,
    curEz = 12;
  fieldMesh.scale.set(curW * YM, (FLEN + 2 * curEz) * YM, 1);
  function updateFieldDims(w, ez) {
    w = Number(w) || 30;
    ez = Number(ez) || 12;
    if (w === curW && ez === curEz && losLine.scale.x !== 1) return;
    if (ez !== curEz) {
      const old = fieldMat.map;
      fieldMat.map = fieldPaint(FLEN, ez);
      old.dispose();
    }
    curW = w;
    curEz = ez;
    const fw = w * YM,
      fl = (FLEN + 2 * ez) * YM;
    fieldMesh.scale.set(fw, fl, 1);
    repeats.set(fw / 2.3, fl / 2.3);
    losLine.scale.x = blitzLine.scale.x = fw;
    let i = 0;
    for (const y of [-ez, 0, FLEN, FLEN + ez])
      for (const side of [-1, 1])
        pylons[i++].position.set(side * (fw / 2 + 0.08), 0.23, -y * YM);

    sidelines[0].position.x = -fw / 2;
    sidelines[1].position.x = fw / 2;
  }
  updateFieldDims(30, 12);
  return {
    fieldMesh,
    losLine,
    blitzLine,
    updateFieldDims,
    updateScoreboard,
    updateSunFocus, sunDirection, updateDaylight,
    setShadowsEnabled(enabled) {
      sun.castShadow = !!enabled;
    }
  };
}
// Each stance keeps the ankle over one point on the turf. During swing, the next
// foothold follows the runner's velocity, including lateral cuts and backpedals.
const thighLength = 0.393,
  shinLength = 0.384,
  soleDepth = 0.051;
// Alternating steps per minute. The walking-to-running transition is steeper
// than the increase from a run to a sprint.
const cadenceCurve = [[0, 68], [1.4, 126], [2.2, 168], [3, 188],
  [4.5, 212], [6, 230], [8, 252], [10, 267]];
function stepRate(speed, build) {
  let i = 1;
  while (i < cadenceCurve.length - 1 && speed > cadenceCurve[i][0]) i++;
  const [a, from] = cadenceCurve[i - 1], [b, to] = cadenceCurve[i];
  const base = THREE.MathUtils.lerp(from, to, Math.min(1, (speed - a) / (b - a)));
  return base * (1 + (build.stepsAtSix / 230 - 1) * Math.min(1, 0.55 + speed * 0.12));
}
function groundStride(av, speed, vx, vz, low, crouching, dt) {
  const gait = av.gait,
    { x, z } = av.g.position;
  const yaw = av.g.rotation.y + av.pelvisPivot.rotation.y;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const travel = Math.hypot(x - gait.prevX, z - gait.prevZ);
  const reset = !gait.active || travel > Math.max(0.75, speed * dt * 3);
  gait.active = true;
  gait.prevX = x;
  gait.prevZ = z;
  const effort = THREE.MathUtils.clamp((speed - 1.4) / 4.6, 0, 1);
  const period = 120 / (stepRate(speed, av.build) * (low ? 1.09 : 1));
  const stride = speed * period;
  // Cap how far the body travels over one planted foot, in leg-length units.
  const duty = Math.min(
    0.6 - 0.3 * effort,
    (av.scale * (low ? 0.61 : 0.75)) / stride
  );
  if (!reset) gait.cycle = (gait.cycle + travel / stride) % 1;
  av.phase = (gait.cycle + 0.09) * Math.PI * 2 + Math.PI / 2;
  const forward = THREE.MathUtils.clamp((-sin * vx - cos * vz) / speed, 0, 1);
  const toeRoll = low ? 0.15 : forward * (0.32 + effort * 0.48);
  let pelvis = (crouching ? 0.65 : low ? 0.73 : 0.832) - 0.019 * effort
    - 0.016 * Math.cos((gait.cycle - duty * 0.44) * Math.PI * 4);
  for (let i = 0; i < 2; i++) {
    const leg = gait.legs[i],
      phase = (gait.cycle + i * 0.5) % 1;
    const lateral = (i ? 1 : -1) * (low ? 0.15 : 0.105) * av.scale;
    const laneX = x + cos * lateral,
      laneZ = z - sin * lateral;
    const stance = phase < duty;
    const leadTime = duty * 0.45 * period;
    if (stance && (reset || !leg.planted)) {
      if (!reset) gait.footStrike = true;
      leg.x = laneX + vx * (leadTime - phase * period);
      leg.z = laneZ + vz * (leadTime - phase * period);
    }
    let footX = leg.x,
      footZ = leg.z;
    // Roll off the ball of the foot, fold the heel early in recovery and
    // open the knee before contact. Backpedals and shuffles stay lower.
    let toeDown = toeRoll * THREE.MathUtils.smoothstep(phase / duty, 0.57, 1);
    let clearance = 0;
    if (!stance) {
      const t = (phase - duty) / (1 - duty),
        blend = t * t * (3 - 2 * t);
      const swingTime = (1 - duty) * period;
      if (reset || leg.planted) {
        leg.releaseX = reset ? vx * (leadTime - duty * period) : leg.x - laneX + vx * t * swingTime;
        leg.releaseZ = reset ? vz * (leadTime - duty * period) : leg.z - laneZ + vz * t * swingTime;
      }
      // Match the turf speed at both ends of swing without overstriding.
      const retract = swingTime * t * (1 - t) * (Math.exp(-(1 - t) / 0.075) - Math.exp(-t / 0.075));
      footX = laneX + leg.releaseX * (1 - blend) + vx * (leadTime * blend + retract);
      footZ = laneZ + leg.releaseZ * (1 - blend) + vz * (leadTime * blend + retract);
      const early = Math.sin(Math.PI * (t + 0.16 * Math.sin(Math.PI * t)));
      clearance = (low ? 0.095 : 0.085 + effort * 0.30 * forward) * early ** 1.5;
      toeDown *= 1 - THREE.MathUtils.smoothstep(t, 0.10, 0.80);
    }
    leg.planted = stance;
    const rollForward = 0.15 * (1 - Math.cos(toeDown)) + soleDepth * Math.sin(toeDown);
    leg.footPitch = -toeDown;
    leg.lift = clearance + 0.15 * Math.sin(toeDown) + soleDepth * (Math.cos(toeDown) - 1);
    const dx = (footX - x) / av.scale - sin * rollForward,
      dz = (footZ - z) / av.scale - cos * rollForward;
    leg.offsetX = cos * dx - sin * dz - leg.hip.position.x;
    leg.offsetZ = sin * dx + cos * dz;
    // A hard turn can move the target outside the leg's reach. Keep a small
    // bend in the knee and release that displaced plant instead of stretching.
    const span = Math.hypot(leg.offsetX, leg.offsetZ);
    if (span > 0.53) {
      leg.offsetX *= 0.53 / span;
      leg.offsetZ *= 0.53 / span;
      if (stance) {
        const lx = (leg.offsetX + leg.hip.position.x) * av.scale,
          lz = leg.offsetZ * av.scale;
        leg.x = x + cos * lx + sin * lz;
        leg.z = z - sin * lx + cos * lz;
      }
    }
    const maxDrop = Math.sqrt(
      (thighLength + shinLength - 0.002) ** 2 -
        leg.offsetX ** 2 -
        leg.offsetZ ** 2
    );
    pelvis = Math.min(pelvis, maxDrop + 0.035 + soleDepth + leg.lift);
  }
  av.hipRoot.position.y = pelvis;
  for (const leg of gait.legs) {
    const drop = pelvis - 0.035 - soleDepth - leg.lift;
    const vertical = Math.hypot(leg.offsetX, drop);
    const distance = Math.hypot(vertical, leg.offsetZ);
    const knee = -Math.acos(
      THREE.MathUtils.clamp(
        (distance ** 2 - thighLength ** 2 - shinLength ** 2) /
          (2 * thighLength * shinLength),
        -1,
        1
      )
    );
    const hip =
      Math.atan2(-leg.offsetZ, vertical) -
      Math.atan2(
        shinLength * Math.sin(knee),
        thighLength + shinLength * Math.cos(knee)
      );
    leg.hip.rotation.set(hip, 0, Math.atan2(leg.offsetX, drop), 'ZXY');
    leg.knee.rotation.x = knee;
    leg.foot.quaternion
      .copy(leg.hip.quaternion)
      .multiply(leg.knee.quaternion)
      .invert();
    leg.foot.rotateX(leg.footPitch);
  }
}

const hingeAxis = new THREE.Vector3(1, 0, 0);
const torsoBall = new THREE.Vector3(),
  localHand = new THREE.Vector3();
const aimRay = new THREE.Vector3(),
  elbowPole = new THREE.Vector3(),
  elbowAt = new THREE.Vector3();
const shoulderRotation = new THREE.Quaternion(),
  elbowRotation = new THREE.Quaternion(),
  inverseShoulder = new THREE.Quaternion();
function reachForPass(arm, elbow, side, shrug, target, weight) {
  const upper = 0.3,
    foreToTips = 0.398;
  arm.position.set(side * (0.204 - shrug * 0.4), 0.385 + shrug, 0);
  aimRay.copy(target).sub(arm.position);
  const distance = THREE.MathUtils.clamp(
    aimRay.length(),
    0.14,
    upper + foreToTips - 0.0001
  );
  aimRay.normalize();
  const along = (upper ** 2 - foreToTips ** 2 + distance ** 2) / (2 * distance);
  elbowPole.set(side * 0.83, -0.72, 0.28);
  elbowPole.addScaledVector(aimRay, -elbowPole.dot(aimRay)).normalize();
  elbowAt
    .copy(arm.position)
    .addScaledVector(aimRay, along)
    .addScaledVector(
      elbowPole,
      Math.sqrt(Math.max(0, upper ** 2 - along ** 2))
    );
  localHand.copy(arm.position).addScaledVector(aimRay, distance);
  shoulderRotation.setFromUnitVectors(
    downAxis,
    aimRay.copy(elbowAt).sub(arm.position).normalize()
  );
  elbowRotation.setFromUnitVectors(
    downAxis,
    aimRay.copy(localHand).sub(elbowAt).normalize()
  );
  elbowRotation.premultiply(inverseShoulder.copy(shoulderRotation).invert());
  arm.quaternion.slerp(shoulderRotation, weight);
  elbow.quaternion.slerp(elbowRotation, weight);
}

export function animateStylizedPlayer(
  av,
  dt,
  now,
  spd,
  flags,
  headRelYaw = 0,
  jumpZ = 0,
  isPreSnap = false,
  incomingHeight = null,
  carrying = false,
  vx = -Math.sin(av.g.rotation.y) * spd,
  vz = -Math.cos(av.g.rotation.y) * spd,
  ballTarget = null,
  recovery = 0,
  chestTurn = 0
) {
  const isJump = (flags & 1) !== 0 || jumpZ > 0.02;
  const isCatch = (flags & 2) !== 0;
  const isFake = (flags & 4) !== 0;
  const isThrow = (flags & 8) !== 0;
  const isStagger = (flags & 16) !== 0;
  const isCut = (flags & 32) !== 0;
  const isDive = (flags & 64) !== 0;
  const isSpin = (flags & 128) !== 0;
  const isSwat = (flags & 256) !== 0;
  const isInt = (flags & 512) !== 0;
  const isCrouch = (flags & 1024) !== 0;
  const isPull = (flags & 2048) !== 0;
  const isBackpedal = (flags & 4096) !== 0;
  const isJab = (flags & 8192) !== 0;
  const isRusherSignal = (flags & 16384) !== 0;

  const smooth = 1 - Math.exp(-16 * Math.max(0, dt));
  av.gait.footStrike = false;
  const running = spd > 0.4 && !isJump && !isDive && !isPreSnap;
  const runAmp = Math.min(0.9, spd * 0.115);
  // Vertical root & hip height
  av.rig.position.y = jumpZ;
  av.blob.scale.setScalar(1 + jumpZ * 0.35);

  let hipY = 0.89;
  if (isDive) hipY = 0.42;
  else if (isCrouch || isBackpedal) hipY = 0.74;
  else if (isPreSnap) hipY = 0.78;
  else if (isCut || isJab) hipY = 0.79;
  av.hipRoot.position.y += (hipY - av.hipRoot.position.y) * smooth;

  // Athletic torso lean (-X rotation leans forward toward -Z) & hip rotation
  let torsoLean = -Math.min(0.24, 0.065 + spd * 0.022);
  if (isDive) torsoLean = -1.25;
  else if (isPreSnap) torsoLean = -0.34;
  else if (isCrouch) torsoLean = -0.38;
  else if (isBackpedal) torsoLean = -0.26;
  else if (isStagger) torsoLean = 0.24;
  else if (isCut || isJab) torsoLean = -0.32;
  torsoLean = THREE.MathUtils.lerp(torsoLean,-0.91,recovery);
  av.torsoPivot.rotation.x += (torsoLean - av.torsoPivot.rotation.x) * smooth;

  // Spin move / throw shoulder coil / jab-step fake
  if (isSpin) av.spinAngle = (av.spinAngle + dt * 19.0) % (Math.PI * 2);
  else av.spinAngle += (0 - av.spinAngle) * smooth;
  av.pelvisPivot.rotation.y = av.spinAngle;
  if (running)
    groundStride(av, spd, vx, vz, isCrouch || isBackpedal || isCut, isCrouch, dt);
  else av.gait.active = false;
  const sL = Math.sin(av.phase) * (isBackpedal ? -1 : 1);
  const torsoTwist = isJab
    ? Math.sin(now * 0.04) * 0.42
    : isThrow
      ? 0.38
      : isFake
        ? -0.32
        : spd > 1.0 && !isBackpedal
          ? -sL * runAmp * 0.18
          : 0;
  av.torsoPivot.rotation.y += (torsoTwist + chestTurn - av.torsoPivot.rotation.y) * smooth;

  // Independent head tracking
  const clampedHead = Math.max(-1.15, Math.min(1.15, headRelYaw));
  av.headPivot.rotation.y += (clampedHead - av.headPivot.rotation.y) * smooth;
  const headPitch = isDive ? 0.30 : -av.torsoPivot.rotation.x * 0.72;
  av.headPivot.rotation.x += (headPitch - av.headPivot.rotation.x) * smooth;

  // Airborne and stationary leg poses use the same hip and knee pivots.
  let lHip = 0,
    rHip = 0,
    lKnee = -0.06,
    rKnee = -0.06;
  if (isDive) {
    lHip = -0.8;
    rHip = -0.95;
    lKnee = -0.25;
    rKnee = -0.25;
  } else if (isPreSnap) {
    lHip = 0.70;
    rHip = 0.36;
    lKnee = -1.22;
    rKnee = -1.15;
  } else if (isCrouch) {
    const cr = sL * runAmp * 0.45;
    lHip = 0.86 + cr;
    rHip = 0.86 - cr;
    lKnee = -1.58;
    rKnee = -1.58;
  } else if (isJump) {
    lHip = 0.55;
    rHip = -0.22;
    lKnee = -0.95;
    rKnee = -0.45;
  } else {
    // A player waiting for the ball keeps weight on bent knees.
    lHip = 0.36;
    rHip = 0.27;
    lKnee = -0.69;
    rKnee = -0.57;
  }
  if (!running) {
    lHip = THREE.MathUtils.lerp(lHip,.69,recovery);
    rHip = THREE.MathUtils.lerp(rHip,.62,recovery);
    lKnee = THREE.MathUtils.lerp(lKnee,-1.14,recovery);
    rKnee = THREE.MathUtils.lerp(rKnee,-1.08,recovery);
    av.legL.rotation.x += (lHip - av.legL.rotation.x) * smooth;
    av.legR.rotation.x += (rHip - av.legR.rotation.x) * smooth;
    av.legL.rotation.z *= 1 - smooth;
    av.legR.rotation.z *= 1 - smooth;
    av.kneeL.rotation.x += (lKnee - av.kneeL.rotation.x) * smooth;
    av.kneeR.rotation.x += (rKnee - av.kneeR.rotation.x) * smooth;
  }

  // Rest, ball carriage and follow-through provide the base arm poses.
  let lShX = 0.08,
    rShX = 0.08,
    lElX = 0.28,
    rElX = 0.28,
    lShZ = 0.06,
    rShZ = -0.06;
  if (isDive) {
    lShX = 2.7;
    rShX = 2.7;
    lElX = 0.18;
    rElX = 0.18;
  } else if (isThrow || isFake) {
    rShX = 2.1;
    rElX = 0.42;
    lShX = 0.48;
    lElX = 1.15;
  } else if (isSwat) {
    rShX = 0.52;
    rShZ = -0.2;
    rElX = 0.85;
    lShX = 0.45;
    lElX = 0.85;
  } else if (isInt || isCatch) {
    lShX = 2.15;
    rShX = 2.15;
    lShZ = -0.18;
    rShZ = 0.18;
    lElX = 0.38;
    rElX = 0.38;
  } else if (isJump) {
    lShX = 0.64;
    rShX = 0.93;
    lElX = 0.86;
    rElX = 0.72;
  } else if (isPull) {
    rShX = 1.45;
    lShX = 1.15;
    rElX = 0.25;
    lElX = 0.35;
  } else if (isPreSnap && isRusherSignal) {
    rShX = 2.85;
    rElX = 0.12;
    lShX = 0.48;
    lElX = 1.05;
  } else if (isPreSnap || isBackpedal) {
    lShX = 0.55;
    rShX = 0.55;
    lElX = 1.15;
    rElX = 1.15;
  } else if (spd > 0.4) {
    const drive = 0.22 + runAmp * 0.88;
    lShX = -sL * drive - 0.06;
    rShX = sL * drive - 0.06;
    lElX = 0.42 + runAmp + Math.max(0, -sL) * drive * 0.42;
    rElX = 0.42 + runAmp + Math.max(0, sL) * drive * 0.42;
  }
  if (!running) {
    let legDrop = 0;
    for (const { hip, knee, foot } of av.gait.legs) {
      const pitch = hip.rotation.x + knee.rotation.x;
      foot.rotation.set(
        -(isJump || isDive ? 0.28 : 0.88) * pitch,
        0,
        -hip.rotation.z
      );
      legDrop = Math.max(
        legDrop,
        thighLength * Math.cos(hip.rotation.x) +
          shinLength * Math.cos(pitch) +
          soleDepth
      );
    }
    if (!isDive && !isJump) av.hipRoot.position.y = 0.035 + legDrop;
  }
  if (isPreSnap && av.id === 'C') av.torsoPivot.rotation.x = -0.82;
  const reaching =
    !isDive &&
    !carrying &&
    (incomingHeight !== null || isCatch || isInt || isSwat);
  const ceiling = isSwat ? av.build.touch : av.build.catchReach;
  const height = Math.min(ceiling, (incomingHeight ?? ceiling + jumpZ) - jumpZ);
  const lift = reaching
    ? THREE.MathUtils.smoothstep(height, av.build.eye, ceiling)
    : 0;
  av.torsoPivot.position.y = 0.08 + 0.045 * lift;
  if (reaching) {
    if (isJump) av.hipRoot.position.y = 0.863 + 0.035 * lift;
    av.torsoPivot.rotation.x *= 1 - lift * 0.85;
    if (ballTarget) {
      torsoBall.copy(ballTarget);
      av.torsoPivot.worldToLocal(torsoBall);
    } else {
      torsoBall.set(
        isSwat ? 0.14 : 0,
        height / av.scale - av.hipRoot.position.y - av.torsoPivot.position.y,
        -0.055
      );
    }
  }
  if (carrying && !isPreSnap && !isThrow && !isFake) {
    rShX = 0.3;
    rElX = 1.62;
  } else if (isPreSnap && av.id === 'C') {
    rShX = 0.02;
    rElX = 0.1;
  }
  const swatSide = torsoBall.x < 0 ? -1 : 1;
  for (const side of [-1, 1]) {
    const left = side < 0,
      arm = left ? av.armL : av.armR,
      elbow = left ? av.elbowL : av.elbowR;
    if (recovery > 0.02) {
      // Both hands rest on the fronts of the thighs just above the kneecaps.
      const knee = left ? av.kneeL : av.kneeR;
      knee.localToWorld(torsoBall.set(side*.025,.057,-.049));
      av.torsoPivot.worldToLocal(torsoBall);
      reachForPass(arm,elbow,side,0,torsoBall,smooth*recovery);
    } else if (reaching && (!isSwat || side === swatSide)) {
      const shrug =
        THREE.MathUtils.clamp(torsoBall.y - 0.385 - 0.695, 0, 0.17) * lift;
      const target = localHand.copy(torsoBall);
      if (!isSwat) target.x += side * 0.054;
      reachForPass(arm, elbow, side, shrug, target, 1 - Math.exp(-56 * dt));
    } else {
      arm.position.x += (side * 0.204 - arm.position.x) * smooth;
      arm.position.y += (0.385 - arm.position.y) * smooth;
      shoulderRotation.setFromEuler(
        handAngles.set(left ? lShX : rShX, 0, left ? lShZ : rShZ, 'XYZ')
      );
      elbowRotation.setFromAxisAngle(hingeAxis, left ? lElX : rElX);
      arm.quaternion.slerp(shoulderRotation, smooth);
      elbow.quaternion.slerp(elbowRotation, smooth);
    }
  }
  // Natural waist flag sway
  const flutter = 0.08 + spd * 0.035;
  av.flagL.rotation.x = av.flagR.rotation.x = -Math.min(0.85, spd * 0.075);
  av.flagL.rotation.z = -0.1 - Math.sin(now * 0.012 + av.phase) * flutter;
  av.flagR.rotation.z = 0.06 + Math.sin(now * 0.012 + av.phase) * flutter;
}

const G_BALL_SPHEROID = (() => {
  const rings = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    rings.push(
      new THREE.Vector2(
        0.085 * Math.pow(Math.sin(Math.PI * t), 0.75),
        (t - 0.5) * 0.284
      )
    );
  }
  return new THREE.LatheGeometry(rings, 56).rotateX(Math.PI / 2);
})();
const pebble = readTexture('football-grain.webp');
const leather = new THREE.MeshStandardMaterial({
  map: readTexture('football.webp', true),
  bumpMap: pebble,
  bumpScale: 0.00065,
  roughness: 0.67
});
const laceMat = solid(0xdfd6bb, 0.75);
const stitches = [];
function stitch(points, radius) {
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    12,
    radius,
    6,
    false
  );
}
const surface = (x, z) =>
  Math.sqrt(
    Math.max(
      0,
      (0.085 * Math.pow(Math.cos((Math.PI * z) / 0.284), 0.75)) ** 2 - x * x
    )
  );
for (const side of [-1, 1]) {
  const x = side * 0.0035;
  stitches.push(
    stitch(
      [-0.049, -0.025, 0, 0.025, 0.049].map((z) => [
        x,
        surface(x, z) + 0.001,
        z
      ]),
      0.0024
    )
  );
}
for (let n = 0; n < 8; n++) {
  const z = (n - 3.5) * 0.0113;
  stitches.push(
    stitch(
      [-0.012, -0.008, 0, 0.008, 0.012].map((x) => [
        x,
        surface(x, z) + 0.0037 - 0.003 * (x / 0.012) ** 2,
        z + 0.0006 * Math.sin(n)
      ]),
      0.0021
    )
  );
}
export function createFootballMesh() {
  const group = new THREE.Group();
  attach(group, G_BALL_SPHEROID, leather);
  for (const geo of stitches) attach(group, geo, laceMat);
  return group;
}
export function createDroppedFlag(isOff = true) {
  const flag = new THREE.Mesh(G_FLAG, flags[isOff ? 0 : 1]);
  flag.castShadow = true;
  flag.visible = false;
  return flag;
}
export function createBallTrail(count = 18) {
  const arr = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(arr, 3);
  geo.setAttribute('position', attr);
  const mat = new THREE.LineBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.55
  });
  const line = new THREE.Line(geo, mat);
  line.visible = false;
  line.frustumCulled = false;
  let filled = 0;

  function reset(x = 0, y = 0, z = 0) {
    filled = 1;
    for (let i = 0; i < count; i++) {
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = z;
    }
    geo.setDrawRange(0, 0);
    attr.needsUpdate = true;
    line.visible = false;
  }

  function push(x, y, z) {
    if (filled === 0) {
      reset(x, y, z);
      return;
    }
    for (let i = count - 1; i > 0; i--) {
      arr[i * 3] = arr[(i - 1) * 3];
      arr[i * 3 + 1] = arr[(i - 1) * 3 + 1];
      arr[i * 3 + 2] = arr[(i - 1) * 3 + 2];
    }
    arr[0] = x;
    arr[1] = y;
    arr[2] = z;
    if (filled < count) filled++;
    geo.setDrawRange(0, filled);
    attr.needsUpdate = true;
    line.visible = filled >= 2;
  }

  return { line, geo, reset, push };
}

export function createPacingGhost() {
  const g = new THREE.Group();
  const torso = new THREE.Mesh(G_TORSO, M_GHOST);
  torso.position.y = 1.18;
  g.add(torso);
  const head = new THREE.Mesh(G_HEAD, M_GHOST);
  head.position.y = 1.68;
  g.add(head);
  const ring = new THREE.Mesh(G_HALO, M_GHOST);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);
  g.visible = false;
  return g;
}

export function createFirstPersonViewmodel() {
  const group = new THREE.Group();
  function arm(side) {
    const body = pivot(group, 0, 0);
    const upper = attach(body, gArm, skinMats[0]);
    const forearm = attach(body, gForearm, skinMats[0]);
    const cuff = attach(body, gTape, graphite);
    const glove = attach(body, side < 0 ? gHand : gRightHand, gloveMat);
    body.traverse((part) => {
      part.castShadow = false;
    });
    body.userData = {
      side,
      upper,
      forearm,
      cuff,
      glove,
      shoulder: new THREE.Vector3(side * 0.193, -0.214, 0.042),
      wrist: new THREE.Vector3(side * 0.24, -0.31, -0.32)
    };
    return body;
  }
  const armL = arm(-1),
    armR = arm(1),
    ball = createFootballMesh();
  ball.traverse((part) => {
    part.castShadow = false;
  });
  group.add(ball);
  return { group, armL, armR, ball, followTime: 0, throwing: false };
}

const downAxis = new THREE.Vector3(0, -1, 0);
const armDirection = new THREE.Vector3(),
  elbowBend = new THREE.Vector3(),
  wristTarget = new THREE.Vector3();
const handAngles = new THREE.Euler(0, 0, 0, 'YXZ'),
  handRotation = new THREE.Quaternion();
const upperLength = 0.3,
  foreLength = 0.255;
const ballGrip = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0.12, -0.98, 0.24)
);
const gripRotation = new THREE.Quaternion(),
  gripOffset = new THREE.Vector3();

function poseHand(arm, x, y, z, rx, ry, rz, skin, blend, grip = false) {
  const { side, upper, forearm, cuff, glove, shoulder, wrist } = arm.userData;
  wrist.lerp(wristTarget.set(x, y, z), blend);
  armDirection.copy(wrist).sub(shoulder);
  const distance = THREE.MathUtils.clamp(
    armDirection.length(),
    0.06,
    upperLength + foreLength - 0.002
  );
  armDirection.normalize();
  wrist.copy(shoulder).addScaledVector(armDirection, distance);
  // The elbow lies on the intersection of two spheres around shoulder and wrist.
  // The outward/downward pole selects the anatomical side of that circle.
  const along =
    (upperLength ** 2 - foreLength ** 2 + distance ** 2) / (2 * distance);
  elbowBend.set(side * 0.56, -0.96, 0.42);
  elbowBend
    .addScaledVector(armDirection, -elbowBend.dot(armDirection))
    .normalize();
  forearm.position
    .copy(shoulder)
    .addScaledVector(armDirection, along)
    .addScaledVector(
      elbowBend,
      Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2))
    );
  upper.position.copy(shoulder);
  upper.scale.y = upperLength / 0.278;
  upper.quaternion.setFromUnitVectors(
    downAxis,
    armDirection.copy(forearm.position).sub(shoulder).normalize()
  );
  forearm.scale.y = foreLength / 0.25;
  forearm.quaternion.setFromUnitVectors(
    downAxis,
    armDirection.copy(wrist).sub(forearm.position).normalize()
  );
  upper.material = forearm.material = skin;
  cuff.position.copy(forearm.position);
  cuff.scale.copy(forearm.scale);
  cuff.quaternion.copy(forearm.quaternion);
  glove.position.copy(wrist);
  handRotation.setFromEuler(handAngles.set(rx, ry, rz, 'YXZ'));
  if (grip) handRotation.premultiply(gripRotation);
  glove.quaternion.slerp(handRotation, blend);
}

export function updateViewmodel(
  vm,
  {
    holdingBall,
    chargeProg = 0,
    handsUp = false,
    reachTarget = null,
    spd = 0,
    walkPhase = 0,
    flags = 0,
    dt = 0.016,
    playerId = 'QB'
  }
) {
  const build = globalThis.FlagEngine.playerBuild(playerId);
  vm.group.scale.setScalar(build.height / 1.75);
  vm.ball.scale.setScalar(1 / vm.group.scale.x);
  vm.ball.visible = !!holdingBall;
  const blend = 1 - Math.exp(-25 * dt);
  const skin = skinMats[Number(JERSEY_NUMS[playerId] || 80) % 4];
  const sway = Math.min(1, spd / 5) * 0.016;
  const sx = Math.cos(walkPhase * 0.5) * sway,
    sy = Math.sin(walkPhase) * sway;
  const throwing = !!(flags & (8 | 4));
  if (throwing && !vm.throwing) vm.followTime = 0;
  if (throwing) vm.followTime += dt;
  vm.throwing = throwing;
  const wind = holdingBall
    ? Math.max(
        chargeProg,
        flags & 4 ? Math.sin(Math.min(1, vm.followTime / 0.35) * Math.PI) : 0
      )
    : 0;
  gripRotation.setFromAxisAngle(downAxis, -wind * 0.55);
  let lrx = 0.04,
    rrx = 0.12;
  let lx = -0.24,
    ly = -0.3,
    lz = -0.34,
    lry = -0.28,
    lrz = 0.55;
  let rx = 0.24,
    ry = -0.3,
    rz = -0.34,
    rry = 0.28,
    rrz = -0.55;
  if (holdingBall) {
    // The guide hand cups the near end until the throwing hand draws back.
    lx = 0.024 - wind * 0.18;
    ly = -0.236 + wind * 0.042;
    lz = -0.417 + wind * 0.032;
    lrx = 0.139;
    lry = -0.63;
    lrz = 1.176;
    rx = 0.213 + wind * 0.072;
    ry = -0.162 + wind * 0.24;
    rz = -0.454 + wind * 0.235;
    rrx = 1.035;
    rry = 0.508;
    rrz = -0.34;
  } else if (throwing) {
    const follow = THREE.MathUtils.smoothstep(vm.followTime, 0.05, 0.34);
    rx = 0.16 - follow * 0.16;
    ry = 0.12 - follow * 0.32;
    rz = -0.39 - follow * 0.065;
    rry = 0.22 + follow * 0.2;
    rrz = -0.85 + follow * 0.42;
  } else if (reachTarget || handsUp || flags & (2 | 256 | 512 | 2048 | 64)) {
    const x = reachTarget ? THREE.MathUtils.clamp(reachTarget.x, -0.4, 0.4) : 0;
    const y = reachTarget
      ? THREE.MathUtils.clamp(reachTarget.y, -0.48, 0.36)
      : -0.055;
    const z = reachTarget
      ? THREE.MathUtils.clamp(reachTarget.z + 0.1, -0.49, -0.23)
      : -0.46;
    const swatting = !!(flags & 256);
    if (!swatting || x < 0) {
      lx = x - 0.092;
      ly = y - 0.035;
      lz = z;
      lry = -0.32;
      lrz = 0.92;
    }
    if (!swatting || x >= 0) {
      rx = x + 0.092;
      ry = y - 0.035;
      rz = z;
      rry = 0.32;
      rrz = -0.92;
    }
  } else {
    const pump = Math.min(1, spd / 6) * 0.095 * Math.cos(walkPhase * 0.5 + 0.55);
    lz += pump;
    rz -= pump;
    ly -= pump * 0.34;
    ry += pump * 0.34;
  }
  poseHand(
    vm.armL,
    lx + (holdingBall ? sx : -sx),
    ly + (holdingBall ? -sy : sy),
    lz,
    lrx,
    lry,
    lrz,
    skin,
    blend
  );
  poseHand(
    vm.armR,
    rx + sx,
    ry - sy,
    rz,
    rrx,
    rry,
    rrz,
    skin,
    blend,
    holdingBall
  );
  gripOffset.set(-0.1083, 0.0087, -0.0959).applyQuaternion(gripRotation);
  vm.ball.position.copy(vm.armR.userData.wrist).add(gripOffset);
  vm.ball.quaternion.copy(gripRotation).multiply(ballGrip);
}
// Uniform pieces move with the existing joint rig. Submit identical pieces from
// all visible athletes in one draw, including their dynamic shadow pass.
export function createPlayerBatches(scene) {
  const groups = new Map(),
    batches = [];
  function register(avatar) {
    const arms = new Set();
    avatar.armL.traverse(p=>arms.add(p));
    avatar.armR.traverse(p=>arms.add(p));
    avatar.rig.traverse((part) => {
      if (!part.isMesh || part.geometry === gTorso) return;
      let materials = groups.get(part.geometry);
      if (!materials) {
        materials = new Map();
        groups.set(part.geometry, materials);
      }
      let batch = materials.get(part.material);
      if (!batch) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, 64);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        scene.add(mesh);
        batch = { mesh, parts: [] };
        materials.set(part.material, batch);
        batches.push(batch);
      }
      batch.parts.push({ part, avatar, head: part.parent === avatar.headPivot, arm: arms.has(part) });
      part.visible = false;
    });
  }
  function sync() {
    for (const batch of batches) {
      let count = 0;
      for (const { part, avatar, head, arm } of batch.parts) {
        if (!avatar.g.visible || part === avatar.pulledSide || (avatar.isPov && (head || (arm && !avatar.povHands)))) continue;
        batch.mesh.setMatrixAt(count++, part.matrixWorld);
      }
      batch.mesh.count = count;
      batch.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { register, sync };
}

// A little coastal pitch shared by the title, the first pass and solo practice.
export function createCove(renderer) {
  const world = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(32, 1, 0.06, 220);
  const pi = Math.PI,
    V = THREE.Vector3,
    white = '#fffaf0',
    gold = '#ffbe13',
    coral = '#fb4738',
    sea = '#1462dc';
  const lowMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let seed = 343;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const light = (hex, energy, x, y, z) => {
    const l = new THREE.DirectionalLight(hex, energy);
    l.position.set(x, y, z);
    world.add(l);
    return l;
  };
  world.fog = new THREE.FogExp2(0xc7f4ff, 0.005);
  world.add(new THREE.HemisphereLight(0xfff7ee, 0xffe6d7, 1.55));
  const sun = light(0xfff3db, 1.98, -4, 8, 5);
  light(0xc0e8ff, 0.83, 6, 4, 1);
  light(0xfff1c8, 2.05, 2, 4, -6);
  const materials = new Map(),
    sphere = new THREE.SphereGeometry(1, 36, 24),
    simple = new THREE.SphereGeometry(1, 14, 10),
    square = new THREE.PlaneGeometry(),
    box = new THREE.BoxGeometry();
  function coat(c) {
    if (typeof c === 'object') return c;
    if (!materials.has(c)) materials.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 }));
    return materials.get(c);
  }
  function put(g, o, x = 0, y = 0, z = 0) {
    g.add(o);
    o.position.set(x, y, z);
    return o;
  }
  const group = (g, ...p) => put(g, new THREE.Group(), ...p);
  function shape(g, geo, c, x, y, z, w = 1, h = 1, d = 1) {
    const o = put(g, new THREE.Mesh(geo, coat(c)), x, y, z);
    o.scale.set(w, h, d);
    o.castShadow = o.receiveShadow = true;
    return o;
  }
  const egg = (g, c, ...p) => shape(g, sphere, c, ...p);
  const pebble = (g, c, ...p) => shape(g, simple, c, ...p);
  const cube = (g, c, ...p) => shape(g, box, c, ...p);
  const column = (g, c, x, y, z, a, b, h, n = 32) => shape(g, new THREE.CylinderGeometry(a, b, h, n), c, x, y, z);
  function line(g, c, r, ...points) {
    const pts = points.map((p) => new V(...p));
    shape(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), points.length * 5, r, 10), c, 0, 0, 0);
    for (const pt of [points[0], points.at(-1)]) pebble(g, c, ...pt, r, r, r);
  }
  function paint(w, h, draw) {
    const paper = document.createElement('canvas');
    paper.width = w;
    paper.height = h;
    draw(paper.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(paper);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  const shadowTex = paint(128, 128, (c, w) => {
    let grad = c.createRadialGradient(64, 64, 1, 64, 64, 64);
    grad.addColorStop(0, '#1c4446bf');
    grad.addColorStop(0.58, '#14504473');
    grad.addColorStop(1, '#12504400');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, w);
  });
  function shade(g, x, z, w, d, y = 0.012) {
    const o = shape(
      g,
      square,
      new THREE.MeshBasicMaterial({ transparent: true, map: shadowTex, depthWrite: false }),
      x,
      y,
      z,
      w,
      d,
    );
    o.castShadow = false;
    o.rotation.x = -pi / 2;
    return o;
  }
  function sweep(g, c, pts, slices = 28) {
    const rings = pts.map(([x, y, z, r, a]) => ({ p: new V(x, y, z), r, a: a ?? r }));
    const geo = new THREE.BufferGeometry(),
      xyz = [],
      faces = [];
    rings.forEach(({ p, r, a }, i) => {
      const axis = rings[Math.min(i + 1, rings.length - 1)].p
        .clone()
        .sub(rings[Math.max(i - 1, 0)].p)
        .normalize();
      const u = new V().crossVectors(axis, new V(0, 0, 1)).normalize(),
        v = new V().crossVectors(axis, u);
      for (let j = 0; j < slices; j++) {
        let t = (2 * pi * j) / slices;
        xyz.push(
          ...p
            .clone()
            .addScaledVector(u, Math.cos(t) * r)
            .addScaledVector(v, Math.sin(t) * a)
            .toArray(),
        );
        if (i) {
          let l = i * slices + j,
            k = i * slices + ((j + 1) % slices);
          faces.push(l - slices, k - slices, l, k - slices, k, l);
        }
      }
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    return shape(g, geo, c, 0, 0, 0);
  }
  function football(g) {
    const ball = group(g);
    const hide = new THREE.MeshStandardMaterial({ color: '#ae4425', roughness: 0.58 });
    const profile = [];
    for (let i = 0; i <= 40; i++) {
      let t = (pi * i) / 40;
      profile.push(new THREE.Vector2(0.257 * Math.sin(t) ** 1.34, -0.448 * Math.cos(t)));
    }
    shape(ball, new THREE.LatheGeometry(profile, 48), hide, 0, 0, 0).rotation.z = pi / 2;
    for (const sign of [-1, 1]) {
      column(ball, white, 0.28 * sign, 0, 0, 0.168, 0.204, 0.051).rotation.z = (-pi / 2) * sign;
      line(
        ball,
        '#723021',
        0.007,
        [0.402 * sign, 0, 0.083],
        [0.24 * sign, 0, 0.2],
        [0.1 * sign, 0, 0.244],
        [0, 0, 0.253],
      );
    }
    line(ball, white, 0.014, [-0.161, 0.026, 0.231], [0, 0.028, 0.259], [0.161, 0.026, 0.231]);
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.061,
        z = 0.258 - 0.81 * x * x;
      line(ball, white, 0.013, [x, -0.015, z], [x, 0.027, z], [x, 0.074, z - 0.012]);
    }
    return ball;
  }
  const coats = [false, true].map((def) => {
    const map = paint(2048, 1024, (c, w, h) => {
      c.fillStyle = def ? '#a95b32' : '#ff791d';
      c.fillRect(0, 0, w, h);
      c.fillStyle = def ? '#ffe3b1' : '#fff3d6';
      c.beginPath();
      c.moveTo(0, 648);
      for (let i = 0; i <= w; i++)
        c.lineTo(
          i,
          640 -
            87 * Math.exp(-(((i - 512) / 117) ** 2)) -
            63 * Math.exp(-(((i - 814) / 97) ** 2)) -
            63 * Math.exp(-(((i - 210) / 97) ** 2)),
        );
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.fill();
    });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
  });
  const roundDark = new THREE.MeshStandardMaterial({ color: '#261b29', roughness: 0.235 });
  const shine = new THREE.MeshBasicMaterial({ color: 'white' });
  function mascot(def = false, hero = false, num = 7) {
    const root = group(world),
      body = group(root),
      head = group(body, 0, 2.12, 0);
    const ginger = def ? '#a95b32' : '#ff761a',
      sand = def ? '#ffe3b1' : '#fff3d6',
      kit = def ? coral : sea;
    const navy = def ? '#8f1d33' : '#113780',
      ink = '#47222a';
    const eyes = [],
      legs = [],
      arms = [],
      flags = [];
    const tail = group(body, 0.28, 0.88, -0.29);
    if (!def) {
      sweep(tail, ginger, [
        [0, 0, 0, 0.08],
        [0.21, 0.038, -0.06, 0.167],
        [0.37, 0.115, -0.1, 0.248],
        [0.51, 0.19, -0.114, 0.315],
        [0.66, 0.31, -0.12, 0.344],
        [0.8, 0.44, -0.12, 0.33],
        [0.92, 0.61, -0.1, 0.288],
      ]);
      sweep(tail, sand, [
        [0.917, 0.606, -0.1, 0.289],
        [0.977, 0.705, -0.09, 0.244],
        [1.023, 0.84, -0.08, 0.177],
        [1.05, 0.964, -0.07, 0.094],
        [1.1, 1.06, -0.06, 0.026],
        [1.11, 1.078, -0.06, 0],
      ]);
    } else egg(tail, sand, 0, 0, 0, 0.15, 0.15, 0.15);
    egg(body, navy, 0, 0.778, 0, 0.453, 0.227, 0.357);
    egg(body, kit, 0, 1.186, 0, 0.484, 0.524, 0.394);
    column(body, navy, 0, 0.938, 0, 0.467, 0.461, 0.104, 48).scale.z = 0.83;
    cube(body, gold, 0, 0.94, 0.386, 0.14, 0.094, 0.038);
    const print = paint(256, 160, (c, w) => {
      c.fillStyle = 'white';
      c.font = '1000 italic 135px Arial';
      c.textAlign = 'center';
      c.fillText(String(num), w / 2, 134);
    });
    for (const dir of [-1, 1]) {
      const decal = shape(
        body,
        square,
        new THREE.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false }),
        0,
        1.229,
        0.401 * dir,
        0.547,
        0.342,
      );
      decal.castShadow = false;
      decal.rotation.y = dir === 1 ? 0 : pi;
      const ear = group(head, dir * 0.502, 0.325, -0.045);
      ear.rotation.z = -dir * 0.31;
      if (!def) {
        sweep(ear, ginger, [
          [0, -0.11, 0, 0.304, 0.183],
          [0, 0.142, 0, 0.296, 0.187],
          [0, 0.329, 0, 0.238, 0.156],
          [0, 0.57, 0, 0.127, 0.112],
          [0, 0.668, 0, 0.068, 0.066],
          [0, 0.697, 0, 0.025, 0.028],
          [0, 0.701, 0, 0],
        ]);
        sweep(ear, '#ed7661', [
          [0, 0.175, 0.17, 0.185, 0.035],
          [0, 0.318, 0.153, 0.158, 0.031],
          [0, 0.552, 0.1, 0.041, 0.021],
          [0, 0.572, 0.09, 0],
        ]);
        egg(ear, '#ffc088', 0, 0.234, 0.191, 0.121, 0.1, 0.027);
      } else {
        egg(ear, ginger, 0, 0.16, 0, 0.24, 0.261, 0.18);
        egg(ear, '#df9069', 0, 0.16, 0.128, 0.156, 0.16, 0.071);
      }
      const hip = group(body, 0.22 * dir, 0.728, 0);
      legs.push(hip);
      hip.rotation.z = dir * 0.18;
      egg(hip, navy, 0, -0.016, 0, 0.232, 0.18, 0.27);
      egg(hip, ginger, 0, -0.191, 0, 0.14, 0.197, 0.151);
      column(hip, white, 0, -0.343, 0, 0.148, 0.143, 0.197);
      column(hip, kit, 0, -0.302, 0, 0.15, 0.149, 0.037);
      const shoe = group(hip, 0, -0.53, 0.049);
      shoe.rotation.z = -dir * 0.18;
      shoe.rotation.y = dir * 0.23;
      egg(shoe, navy, 0, -0.134, 0.041, 0.22, 0.093, 0.322);
      egg(shoe, white, 0, -0.072, 0.041, 0.23, 0.103, 0.335);
      egg(shoe, kit, 0, 0.023, 0.046, 0.224, 0.163, 0.314);
      egg(shoe, sand, 0, -0.01, 0.214, 0.199, 0.11, 0.153);
      for (const y of [0.1, 0.15]) egg(shoe, white, 0, y, 0.276 - y, 0.102, 0.019, 0.025);
      egg(shoe, gold, dir * 0.21, 0.036, 0.025, 0.019, 0.034, 0.086).rotation.x = 0.46;
      const arm = group(body, dir * 0.394, 1.404, 0.006);
      arms.push(arm);
      arm.rotation.order = 'ZXY';
      arm.rotation.z = dir * 0.49;
      egg(arm, kit, 0, -0.07, 0, 0.187, 0.227, 0.191);
      column(arm, white, 0, -0.194, 0, 0.179, 0.158, 0.059);
      egg(arm, ginger, 0, -0.302, 0, 0.134, 0.207, 0.141);
      egg(arm, sand, 0, -0.499, 0, 0.151, 0.166, 0.163);
      egg(arm, sand, -dir * 0.115, -0.456, 0.068, 0.08, 0.089, 0.083);
      const flag = group(body, dir * 0.465, 0.98, 0.013);
      flags.push(flag);
      flag.rotation.y = dir * 0.39;
      // A wide cloth tab is visible even when the hand is over the belt.
      const ribbon = new THREE.MeshStandardMaterial({
        color: '#ffbf03',
        emissive: '#723e00',
        side: THREE.DoubleSide,
      });
      const fabric = new THREE.PlaneGeometry(0.197, 0.56, 1, 9);
      const pos = fabric.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const f = (0.28 - pos.getY(i)) / 0.56;
        pos.setXYZ(
          i,
          dir * (0.023 + 0.166 * Math.sin(f * pi * 0.74)),
          -f * 0.575,
          pos.getX(i) + 0.058 * Math.sin(f * 5),
        );
      }
      fabric.computeVertexNormals();
      shape(flag, fabric, ribbon, 0, 0, 0);
    }
    egg(head, coats[Number(def)], 0, -0.004, 0, 0.864, 0.722, 0.697);
    // The curved cream muzzle wraps around both cheeks.

    egg(head, sand, 0, -0.154, 0.59, 0.337, 0.232, 0.172);
    for (const dir of [-1, 1]) {
      const eye = group(head, 0.337 * dir, 0.057, 0.624);
      eye.rotation.y = dir * 0.345;
      eyes.push(eye);
      egg(eye, roundDark, 0, 0, 0, 0.095, 0.15, 0.052);
      egg(eye, '#744332', 0, -0.081, 0.034, 0.058, 0.042, 0.008);
      egg(eye, shine, -0.026, 0.059, 0.042, 0.031, 0.034, 0.013);
      egg(eye, shine, 0.037, -0.047, 0.046, 0.013, 0.014, 0.01);
      egg(head, '#ff9971', dir * 0.528, -0.13, 0.545, 0.097, 0.05, 0.019).rotation.y = dir * 0.59;
      egg(head, ink, dir * 0.354, 0.302, 0.563, 0.074, 0.025, 0.016).rotation.z = dir * 0.17;
      if (!def) {
        egg(head, ginger, 0.074 * dir, 0.675, -0.029, 0.082, 0.148, 0.067).rotation.z = -0.74;
        egg(head, ginger, dir * 0.703, -0.091, 0.076, 0.208, 0.082, 0.139).rotation.z = dir * 0.415;
      }
    }
    egg(head, roundDark, 0, -0.064, 0.754, 0.108, 0.069, 0.065);
    egg(head, '#fff0d7', -0.031, -0.039, 0.81, 0.021, 0.008, 0.006);
    egg(head, ink, 0, -0.216, 0.741, 0.108, 0.088, 0.019);
    egg(head, '#ff7761', 0, -0.257, 0.752, 0.065, 0.035, 0.012);
    for (const dir of [-1, 1]) {
      egg(head, sand, dir * 0.077, -0.139, 0.729, 0.117, 0.061, 0.047);
      line(head, ink, 0.011, [0, -0.158, 0.78], [0.079 * dir, -0.194, 0.758], [0.149 * dir, -0.171, 0.741]);
    }
    const blob = shade(root, 0, 0.004, 1.94, 1.22);
    for (const d of [-1, 1]) shade(root, 0.319 * d, 0.076, 0.723, 0.869);
    const hand = hero ? football(body) : null;
    if (hero) {
      hand.position.set(-0.477, 1.23, 0.452);
      hand.rotation.z = -0.677;
      hand.rotation.x = -0.08;
      arms[0].position.x = -0.69;
      arms[0].rotation.x = -1.092;
      arms[0].rotation.z = 0.42;
      egg(body, sand, -0.604, 1.065, 0.653, 0.176, 0.144, 0.143).rotation.z = 0.24;
    }
    let wave = 0;
    return {
      root,
      body,
      head,
      tail,
      arms,
      legs,
      flags,
      blob,
      greet() {
        wave = 2.4;
      },
      pose(time, step, amount, win = false, reach = false) {
        const t = lowMotion.matches ? 0 : time,
          breath = Math.sin(t * 2.82);
        const kick = lowMotion.matches ? 0 : amount * Math.sin(step);
        head.rotation.z = (hero ? 0.088 : 0.026) + 0.023 * breath;
        head.rotation.y = hero ? -0.015 + 0.086 * Math.sin(t * 1.36) : 0;
        const blink = !lowMotion.matches && Math.cos(t * 1.59) > 0.995 ? 0.085 : 1;
        for (const eye of eyes) eye.scale.y = blink;
        body.position.y =
          0.018 * breath + 0.083 * Math.abs(kick) + (win ? Math.max(0, Math.sin(t * 5)) * 0.259 : 0);
        tail.rotation.z = 0.18 * Math.sin(t * 2.93) - 0.075;
        if (hero) {
          hand.rotation.x=-.1+.16*Math.sin(t*2.7);
          hand.rotation.z=-.68+.09*Math.cos(t*2.7);
          hand.position.y=1.23+.023*breath;
          if(Math.sin(t*.85)>.94) wave=Math.max(wave,.46);
          arms[1].rotation.z = wave > 0 ? 1.62 + 0.23 * Math.sin(10 * t) : 0.506 + 0.044 * breath;
          arms[1].rotation.x = -0.22;
          wave = Math.max(0, wave - 0.02);
          legs[0].rotation.x = -0.203;
          head.position.y = 2.14 + 0.018 * breath;
        } else
          for (const i of [0, 1]) {
            legs[i].rotation.x = kick * (i === 0 ? 1 : -1);
            arms[i].rotation.x = reach ? -1.47 : -0.21 - legs[i].rotation.x * 0.87;
            arms[i].rotation.z = (i === 0 ? -1 : 1) * (win ? 2.3 : reach ? 0.161 : 0.426);
          }
      },
    };
  }
  const sky = paint(3072, 1536, (c, w, h) => {
    function ramp(y, end, ...cs) {
      const g = c.createLinearGradient(0, y, 0, end);
      cs.forEach((v, i) => g.addColorStop(i / (cs.length - 1), v));
      return g;
    }
    function oval(x, y, a, b, col) {
      c.beginPath();
      c.ellipse(x, y, a, b, 0, 0, pi * 2);
      c.fillStyle = col;
      c.fill();
    }
    c.fillStyle = ramp(0, 900, '#3ba9ed', '#86dcf3', '#ffedc2');
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = i * 421 - 142,
        y = 375 + rand() * 385;
      const tint = ramp(y - 115, y + 124, '#fffcdf', '#fff5d8', '#ffdfb2', '#ffe9cd');
      for (let j = 0; j < 10; j++) {
        let r = 32 + 116 * Math.sin((pi * j) / 10) * rand();
        oval(x + 51 * j, y - r * 0.43, r * 1.2, r, tint);
      }
      oval(x + 195, y + 20, 328, 35, tint);
    }
    for (let i = 0; i < 23; i++) {
      let x = rand() * w,
        y = 780 - rand() * 78;
      oval(x, 852, 60 + rand() * 157, 870 - y, ramp(y - 60, 870, '#8acde3', '#b4f4e4'));
    }
    const glow=c.createRadialGradient(1650,648,55,1650,648,540);
    glow.addColorStop(0,'#fffce2');glow.addColorStop(.42,'#ffebae94');glow.addColorStop(1,'#fff2b600');
    c.fillStyle=glow;c.fillRect(0,0,w,h);
    oval(1650,648,80,80,'#fffde6');
    c.fillStyle = ramp(800, 1095, '#85d0a2', '#88c871', '#a4dd73');
    c.fillRect(0, 800, w, h);
    for (let i = 0; i < 8; i++) {
      const x = 1400 + rand() * 1420,
        y = 80 + rand() * 340,
        r = 11 + rand() * 24;
      c.strokeStyle = white;
      c.lineWidth = r * 0.19;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x - r, y - r * 0.29);
      c.quadraticCurveTo(x - r * 0.36, y - r * 0.37, x, y);
      c.quadraticCurveTo(x + r * 0.32, y - r * 0.63, x + r, y - r * 0.6);
      c.stroke();
    }
  });
  world.background = sky;
  const park = group(world),
    lawn = group(world), pro=mascot(false,true);
  const grass = paint(1024, 1024, (c, w) => {
    c.fillStyle = '#56af54';
    c.fillRect(0, 0, w, w);
    for (let i = 0; i < 23000; i++) {
      const x = rand() * w,
        y = rand() * w;
      c.fillStyle = i % 2 ? '#408d331f' : '#d9ff8437';
      c.fillRect(x, y, rand() * 7, rand() * 4);
    }
    for (let i = 0; i < 320; i++) {
      const x = rand() * w,
        y = rand() * w;
      c.fillStyle = i % 2 ? '#fbffac47' : '#41932439';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 8, y - 10);
      c.lineTo(x + 1, y - 5);
      c.lineTo(x + 9, y - 8);
      c.lineTo(x + 5, y - 1);
      c.fill();
    }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(6, 9);
  const turf = new THREE.MeshLambertMaterial({ map: grass });
  const floor = shape(world, square, turf, 0, 0, -27, 76, 96);
  floor.rotation.x = -pi / 2;
  floor.castShadow = false;
  function flower(x, z, scale, color) {
    const g = group(park, x, 0, z);
    g.scale.setScalar(scale);
    for (let i = 0; i < 3; i++) {
      const a = group(g);
      a.rotation.y = (2 * pi * i) / 3;
      pebble(a, '#4daf42', 0.063, 0.044, 0, 0.137, 0.038, 0.043).rotation.z = 0.44;
    }
    for (let i = 0; i < 5; i++) {
      const f = group(g, 0, 0.183, 0);
      f.rotation.z = (2 * pi * i) / 5;
      pebble(f, color, 0, 0.059, 0, 0.045, 0.078, 0.052);
    }
    pebble(g, gold, 0, 0.183, 0.036, 0.057, 0.057, 0.061);
    shade(g, 0, 0, 0.43, 0.26);
  }
  function tree(x, z, scale) {
    const g = group(park, x, 0, z);
    g.scale.setScalar(scale);
    column(g, '#a8674a', 0, 0.7, 0, 0.11, 0.16, 1.4);
    for (let i = 0; i < 3; i++)
      egg(
        g,
        ['#49b972', '#68c94e', '#9fdb43'][i],
        0,
        1.15 + i * 0.451,
        0,
        0.81 - i * 0.176,
        0.676,
        0.7 - i * 0.142,
      );
    shade(g, 0, 0, 2.65, 1.49);
  }
  for (const [x, z, s] of [
    [-14, -8, 1.66],
    [-12, -9, 1.3],
    [6.7, -9, 1.24],
    [7.8, -9, 1.84],
    [-7.1, -12, 0.76],
  ])
    tree(x, z, s);
  // A little red-roofed school and its clock tower above the track.
  function school(x, z, scale) {
    const hall = group(park, x, 0, z);
    hall.scale.setScalar(scale);
    cube(hall, '#ffd59a', 0, 1.28, 0, 9.4, 2.56, 1.95);
    for (const side of [-1, 1])
      cube(hall, '#e36740', 0, 2.92, side * 0.65, 9.85, 0.19, 1.54).rotation.x = side * 0.43;
    for (let row = 0; row < 2; row++) {
      cube(hall, white, 0, 1.15 + row * 1.23, 1.012, 9.7, 0.115, 0.23);
      for (let j = -5; j <= 5; j++)
        if (j) {
          cube(hall, white, j * 0.848, 0.65 + row * 1.17, 1.009, 0.675, 0.809, 0.094);
          cube(hall, '#648fa3', j * 0.848, 0.65 + row * 1.17, 1.066, 0.53, 0.68, 0.08);
          cube(hall, '#ffefc7', j * 0.848, 0.65 + row * 1.17, 1.116, 0.051, 0.68, 0.016);
        }
    }
    cube(hall, '#fff2cf', 0, 2.05, 1, 1.75, 4.1, 1.14);
    cube(hall, '#b65035', 0, 4.05, 1, 2.01, 0.16, 1.65);
    column(hall, '#d44a32', 0, 4.54, 1, 0.02, 1.37, 1, 4).rotation.y = pi * 0.25;
    egg(hall, gold, 0, 5.16, 1, 0.13, 0.18, 0.13);
    for (const [r, c, h] of [
      [0.61, '#234767', 1.6],
      [0.518, white, 1.668],
    ])
      column(hall, c, 0, 3.19, h, r, r, 0.078).rotation.x = pi / 2;
    line(hall, '#214266', 0.044, [0, 3.54, 1.73], [0, 3.18, 1.73], [0.26, 3.05, 1.73]);
  }
  school(5.27, -15.9, 1);
  school(-10.8, -17, 0.83);
  for (const [x, z, s] of [
    [-5.8, -11, 1.32],
    [-4.25, -12, 1.05],
    [1.57, -14, 0.75],
    [9.65, -9, 2],
    [11, -9, 1.51],
  ])
    tree(x, z, s);
  for (let i = 0; i < 55; i++) {
    const x = rand() * 22 - 14;
    if (x > -3.4 && x < 1.95) continue;
    pebble(
      park,
      ['#52bb65', '#9ad53d', '#67c340'][i % 3],
      x,
      0.265,
      -7.15 - rand(),
      0.677,
      0.269 + rand() * 0.35,
      0.645,
    );
  }
  for (let i = 0; i < 24; i++) {
    let x = i * 0.93 - 13;
    cube(park, white, x, 0.33, -5.99, 0.146, 0.68, 0.153);
    pebble(park, white, x, 0.67, -5.99, 0.074, 0.077, 0.079);
  }
  for (let h of [0.233, 0.495]) cube(park, white, -2, h, -6.04, 22, 0.102, 0.086);
  const flagpoles = [];
  for (const x of [-11, -8.14, -5.28, 2.99, 5.8]) {
    const mast = group(park, x, 0, -4.56);
    column(mast, white, 0, 0.827, 0, 0.032, 0.049, 1.71);
    egg(mast, gold, 0, 1.71, 0, 0.066, 0.066, 0.066);
    const pennant = group(mast, 0, 1.493, 0);
    const pennantGeometry = new THREE.BufferGeometry();
    pennantGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0.2, 0, 0, -0.2, 0, 0.73, 0, 0.09], 3),
    );
    pennantGeometry.computeVertexNormals();
    shape(
      pennant,
      pennantGeometry,
      new THREE.MeshLambertMaterial({ color: x > 0 ? coral : '#ffab02', side: THREE.DoubleSide }),
      0,
      0,
      0,
    );
    flagpoles.push(pennant);
  }
  for (const [x, z, s] of [
    [-2.16, 0.91, 0.85],
    [-1.982, 0.867, 0.61],
    [1.695, 1.32, 0.93],
    [1.93, 1.193, 0.72],
    [-4.52, 1.342, 1.13],
    [-4.21, 1.133, 0.65],
    [2.12, 0.7, 0.65],
    [-1.87, -0.49, 0.544],
    [1.36, -0.856, 0.651],
  ])
    flower(x, z, s, white);
  for (let i = 0; i < 87; i++) {
    const x = rand() * 14 - 9,
      z = rand() * 5 - 4;
    if (Math.abs(x) < 1.4) continue;
    if (i % 4 === 0) flower(x, z, 0.44 + rand() * 0.21, i % 3 ? white : '#ffac1e');
    else
      for (let j = -1; j <= 1; j++)
        pebble(
          park,
          i % 2 ? '#c6e443' : '#5abb39',
          x + 0.042 * j,
          0.063,
          z,
          0.031,
          0.068 + rand() * 0.071,
          0.036,
        ).rotation.z = -0.45 * j;
  }
  for (const z of [-2.13, 1.99]) cube(park, white, 0, 0.004, z, 32, 0.006, 0.085).rotation.y = 0.188;
  for (let x = -10; x <= 5; x++)
    cube(park, white, x, 0.004, -1.79 - x * 0.188, 0.048, 0.005, 0.21).rotation.y = 0.188;
  const waves = new THREE.MeshLambertMaterial({
    color: '#b2ed53',
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  for (let i = -4; i < 22; i++) {
    const z = -i * 4.572;
    if (i % 2 === 0) cube(lawn, waves, 0, 0.001, z - 2.286, 48, 0.002, 4.572);
    cube(lawn, white, 0, 0.005, z, 27.43, 0.004, 0.07).userData.span = true;
  }
  for (const x of [-13.72, 13.72])
    cube(lawn, white, x, 0.01, -27, 0.15, 0.015, 73).userData.sideline = Math.sign(x);
  const endMat = new THREE.MeshBasicMaterial({ color: '#ffdb29' });
  for (let i = 1; i < 12; i++) {
    const z = -i * 4.572;
    const font = paint(128, 80, (ctx, w, h) => {
      ctx.fillStyle = '#faffefa6';
      ctx.font = 'bold 69px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(Math.min(i, 12 - i) * 5, 64, 65);
    });
    const paintMat = new THREE.MeshBasicMaterial({ map: font, transparent: true, depthWrite: false });
    for (const side of [-1, 1]) {
      const m = shape(lawn, square, paintMat, 10.14 * side, 0.027, z + 0.72, 1.85, 1.16);
      m.rotation.x = -pi / 2;
      m.castShadow = false;
      m.userData.yard = side;
      for (let j = 0; j < 5; j++) cube(lawn, white, side * 5.66, 0.016, z + j * 0.9144, 0.225, 0.006, 0.044);
    }
  }
  for (const z of [0, -54.864]) {
    cube(lawn, endMat, 0, 0.015, z, 27.45, 0.018, 0.245).userData.span = true;
    for (const x of [-13, 13]) column(lawn, coral, x, 0.4, z, 0.122, 0.122, 0.8).userData.pylon = Math.sign(x);
  }
  const marks = group(lawn);
  for (const m of [...lawn.children]) if (m !== marks) marks.add(m);
  const stripe = cube(lawn, new THREE.MeshBasicMaterial({ color: '#fff8ce' }), 0, 0.041, 0, 27.4, 0.006, 0.135);
  stripe.castShadow = false;
  const goalArt = paint(2048, 512, (c, w, h) => {
    c.fillStyle = '#168a94';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#37a699';
    for (let i = -512; i < w; i += 146) {
      c.beginPath();
      c.moveTo(i, h);
      c.lineTo(i + 76, h);
      c.lineTo(i + 450, 0);
      c.lineTo(i + 374, 0);
      c.fill();
    }
    c.font = 'italic 1000 156px Arial';
    c.textAlign = 'center';
    c.fillStyle = '#cffacc';
    c.fillText('Y U N G U', 1024, 388);
    for (const x of [272, 1776]) {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? 39 : 88;
        c.lineTo(x + radius * Math.sin((i * pi) / 5), 328 - radius * Math.cos((i * pi) / 5));
      }
      c.fill();
    }
    c.strokeStyle = '#d3ffbb';
    c.lineWidth = 9;
    c.strokeRect(4, 4, w - 8, h - 8);
  });
  const zone = shape(marks, square, new THREE.MeshBasicMaterial({ map: goalArt }), 0, 0.009, -59.436, 27.43, 9.144);
  zone.rotation.x = -pi / 2;
  zone.castShadow = false;
  const shadows = () => {
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { near: 0.2, far: 40, left: -5, right: 5, top: 5, bottom: -5 });
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.normalBias = 0.012;
    sun.shadow.bias = -0.00045;
    world.add(sun.target);
  };
  shadows();
  const aim = new V();
  function lens(x, y, z, dist, angle, azimuth, centerX, centerY, fov = 32) {
    const w = innerWidth,
      h = innerHeight;
    cam.fov = fov;
    cam.setViewOffset(w, h, w * (0.5 - centerX), h * (0.5 - centerY), w, h);
    aim.set(x, y, z);
    cam.position.setFromSphericalCoords(dist, pi / 2 - angle, azimuth).add(aim);
    cam.lookAt(aim);
    cam.updateMatrixWorld();
    sun.position.set(-5, 9, 5).add(aim);
    sun.target.position.copy(aim);
  }
  function render() {
    const mode = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    try {
      renderer.render(world, cam);
    } finally {
      renderer.toneMapping = mode;
    }
  }
  // The warm-up and the match use the same kit, light, and school grounds.
  const teammates = [1, 2, 6].map((n) => {
    const m = mascot(false, false, n);
    park.add(m.root);
    m.root.scale.setScalar(0.63);
    m.root.traverse((p) => {
      if (p.geometry === sphere) p.geometry = simple;
    });
    return m;
  });
  function title(now, leaving = 0) {
    const t = lowMotion.matches ? 1.2 : now * 0.001;
    const a = innerWidth / innerHeight,
      portrait = a <= 0.98;
    const turn = leaving * leaving * (3 - 2 * leaving);
    park.visible = pro.root.visible = true;
    park.position.z = 0;
    for (const m of teammates) m.root.visible = true;
    lawn.visible = false;
    cam.near = 0.12;
    const distance = portrait ? Math.max(13.63, 5.3 / a) : Math.max(8.12, 9 / a);
    floor.position.z = 41.5;
    const cover = Math.min(1, a * 0.56);
    world.fog.density = 0.012;
    sky.repeat.set(cover, 0.81);
    sky.offset.set((1 - cover) * 0.63, 0.044);
    lens(
      0,
      1.48,
      -turn * 2,
      distance + turn * 4,
      0.098 + turn * 0.38,
      0,
      0.5 + (portrait ? -0.025 : 0.209) * (1 - turn),
      (portrait ? 0.509 : 0.544) + turn * 0.135,
    );
    pro.root.rotation.y = -0.245 + 0.021 * Math.sin(1.7 * t) + turn * 3.38;
    pro.pose(t, 0, 0);
    for (const [j, m] of teammates.entries()) {
      // Keep the title's lettering and the rising hand clear of sideline players.
      m.root.visible = j !== 2 && (portrait ? a > 0.62 : a > 1.18 && j === 0);
      const x = portrait ? [-2.9, 2.9, -5.65][j] : -2.56;
      m.root.position.set(x + 0.145 * Math.sin(t + j * 2), 0, -4.04 + j * 0.31);
      m.root.rotation.y = (j === 1 ? -0.64 : 0.7) + 0.3 * Math.sin(0.86 * t + j);
      m.pose(t + j, t * 5 + j, 0.12);
      m.arms[j % 2].rotation.z = (j % 2 ? 1 : -1) * (1.73 + 0.36 * Math.cos(4 * t + j));
    }
    for (const f of flagpoles) f.rotation.y = 0.29 + 0.23 * Math.cos(t * 3.7 + f.parent.position.x);
    render();
  }
  // All camera/marker coordinates derive from a single physics snapshot, including replays.
  // Hold up the pulled flag at the end of the guarded pass.
  const captured = group(lawn);
  const pennant = new THREE.MeshBasicMaterial({ color: '#ffe323', side: THREE.DoubleSide });
  const capturedCloth = new THREE.PlaneGeometry(0.198, 0.683, 1, 12);
  const clothPos = capturedCloth.attributes.position;
  for (let i = 0; i < clothPos.count; i++) {
    const f = 0.34 - clothPos.getY(i);
    clothPos.setX(i, clothPos.getX(i) + 0.105 * Math.sin(f * 6.7));
  }
  shape(captured, capturedCloth, pennant, 0, -0.33, 0);
  const squad = new Map(),
    ball = football(lawn),
    ring = (r, c) => {
      const o = shape(
        lawn,
        new THREE.RingGeometry(r * 0.87, r, 64),
        new THREE.MeshBasicMaterial({ color: c }),
        0,
        0.043,
        0,
      );
      o.rotation.x = -pi / 2;
      o.castShadow = false;
      return o;
    };
  const focusRing = ring(0.747, '#ffda25'),
    trim = ring(0.817, white),
    target = ring(0.733, white),
    landing = ring(0.478, '#ffbc00');
  const dots = Array.from({ length: 15 }, () => pebble(lawn, shine, 0, 0, 0, 0.069, 0.069, 0.069));
  const end = group(lawn);
  for (let j = -3; j <= 3; j++)
    for (let side of [-1, 1]) {
      cube(end, white, j * 3 + 0.18 * side, 0.026, -55.55, 0.465, 0.018, 0.105).rotation.y = -0.558 * side;
    }
  let previous = null;
  const project = (x, y, z) => {
    const pt = new V(x, y, z).project(cam);
    return { x: (1 + pt.x) * innerWidth * 0.5, y: (1 - pt.y) * innerHeight * 0.5 };
  };
  function pitch(now, s, opt) {
    const { self, focus, stage, lesson, def, mark, win, wide } = opt;
    const aspect = innerWidth / innerHeight,
      b = s.b,
      unit = opt.width / 2,
      t = now * 0.001;
    const get = (id) => s.e.find((p) => p[0] === id);
    const me = get(self),
      other = get(focus) || me,
      holder = opt.intercept ? get(opt.intercept) : b[0] === 0 ? s.e[b[1]] : null;
    const off = opt.off;
    const xy = (p) => [p[1] - unit, -p[2]];
    const [x, z] = xy(me),
      [u, v] = xy(other);
    const skyward = stage === 'scored' || stage === 'complete';
    const a = aspect < 0.91;
    cam.near=.1;
    focusRing.scale.setScalar(1);trim.scale.setScalar(1);
    pro.root.visible=false;
    stripe.visible=zone.visible=false;
    marks.scale.z=1;marks.position.z=0;
    park.visible = !!opt.example;
    park.position.z = opt.example ? -57 : 0;

    lawn.visible = true;
    floor.position.z = -27;
    sky.repeat.set(Math.min(1, aspect * 0.59), 1);
    sky.offset.set((1 - sky.repeat.x) * 0.61, 0);
    world.fog.density = 0.0024;

    marks.children.forEach((m) => {
      const info = m.userData;
      if (info.sideline) m.position.x = info.sideline * unit;
      if (info.pylon) m.position.x = info.pylon * (unit - 0.62);
      if (info.yard) m.position.x = info.yard * (unit - 3.16);
      if (info.span) m.scale.x = unit * 2;
    });
    const base = def ? pi : 0;
    const compact = aspect < 1.17;
    if (opt.example) {
      floor.position.z = -15.8;
      sky.repeat.y = 0.61;
      sky.offset.y = 0.187;
      for (const f of flagpoles) f.rotation.y = 0.29 + 0.23 * Math.cos(t * 3.7 + f.parent.position.x);
    }
    let cfg;
    // Height of view at the action, pitch and heading in radians.
    if (opt.example) {
      const fieldWidth = compact ? aspect : aspect * 0.62;
      const height = Math.max(compact ? 13.55 : 10.75, 8.6 / fieldWidth);
      cfg = [0.24, 0.56, -47.54, height, compact ? 0.606 : 0.479, -0.02];
      if (opt.example === 'result' || opt.example === 'run') {
        const caught = opt.example === 'result';
        cfg = [u, 1.01, v - (caught ? 0 : 1.62), Math.max(caught ? 6.9 : 9.2, 4.78 / fieldWidth), 0.414, -0.15];
      }
    } else if (lesson) {
      if (skyward) cfg = [x, 0.95, z, Math.max(4.77, 2.71 / aspect), 0.167, base - 0.223];
      else if (stage === 'pull')
        cfg = [(x + u) / 2, 1, (z + v) / 2, Math.max(4.47, 3.35 / aspect), 0.35, -pi * 0.481];
      else if (def) cfg = [x, 0.87, (z + v) / 2, Math.max(6.46, Math.abs(z - v) * 1.06 + 3.67), 0.531, pi + 0.063];
      else if (stage === 'run') cfg = [x, 0.43, z - 2.37, 9.36, 0.538, -0.139];
      else if (['receive', 'catch'].includes(stage))
        cfg = [x, 1.07, z + 1.036, Math.max(5.2, 3.92 / aspect), 0.49, -0.76];
      else cfg = [a ? 1.69 : 1.587, 0.61, -45.39, Math.max(10.28, 6.72 / aspect), 0.485, -0.045];
    } else {
      const points = wide ? s.e.filter((p) => off.includes(p[0])) : [me, other];
      if (b[0] === 1) points.push(['', b[2], b[3]]);
      const xx = points.map((p) => p[1]),
        zz = points.map((p) => -p[2]);
      const dx = Math.max(...xx) - Math.min(...xx),
        dz = Math.max(...zz) - Math.min(...zz);
      const h = Math.max((dx + 3.8) / (0.89 * aspect), dz * 1.26 + 5.1, stage === 'pull' ? 5.01 : a ? 9.58 : 8.48);
      cfg = [
        (Math.max(...xx) + Math.min(...xx)) / 2 - unit,
        0.56,
        (Math.max(...zz) + Math.min(...zz)) / 2,
        h,
        wide ? 0.964 : 0.69,
        base,
      ];
      if (wide && a) {
        // Put both sidelines within thumb reach without shrinking the entire pitch.
        cfg[3] = Math.max(dx * 1.48 + 5, (dz + 4.2) / (0.83 * aspect));
        cfg[4] = 0.91;
        cfg[5] = pi * 0.5;
      }
      if (def && (b[0] === 1 || ['done', 'pull'].includes(stage)) && Math.hypot(u - x, v - z) < 2.6) {
        const angle = Math.atan2(v - z, x - u);
        const yaw = Math.cos(angle - base) > 0 ? angle : angle + pi;
        if (b[0] === 1) {
          cfg[5] = base + (a ? 0.34 : 0.995);
          cfg[3] = Math.max(cfg[3], a ? 12.8 : 8.6);
          cfg[1] = 1.16;
        } else {
          cfg = [(x + u) / 2, 1.05, (z + v) / 2, Math.max(4.49, 3.56 / aspect), 0.391, yaw];
        }
      }
    }
    if (opt.review) {
      cfg[3] *= 1.18;
      if (def && Math.hypot(u - x, v - z) < 2.8) cfg[5] = base + (a ? 0.33 : 0.8);
    }
    if (a && innerHeight < 700 && stage !== 'throw' && !skyward) {
      cfg[3] *= 1.094;
    }
    if (
      previous &&
      previous.mode === lesson &&
      now - previous.time < 350 &&
      !lowMotion.matches &&
      previous.aspect === aspect &&
      !opt.cut
    ) {
      const alpha = 1 - Math.exp(-Math.min(100, now - previous.time) / 136);
      cfg = cfg.map((v, i) => {
        const d = v - previous.cfg[i];
        return previous.cfg[i] + (i === 5 ? Math.atan2(Math.sin(d), Math.cos(d)) : d) * alpha;
      });
    }
    previous = { cfg, aspect, time: now, mode: lesson };
    lens(
      cfg[0],
      cfg[1],
      cfg[2],
      cfg[3] * 1.48,
      cfg[4],
      cfg[5],
      opt.example && !compact ? 0.674 : 0.5,
      opt.review
        ? innerHeight < 560
          ? 0.347
          : 0.394
        : opt.example
          ? compact
            ? 0.466
            : 0.459
          : a && innerHeight < 700
            ? 0.417
            : a
              ? 0.461
              : 0.437,
      37.34,
    );
    for (const av of squad.values()) av.root.visible = false;
    const points = {};
    let flag;
    captured.visible = false;
    for (const p of s.e) {
      const id = p[0],
        red = !off.includes(id),
        num = opt.number(id);
      const key = (red ? 'r' : 'b') + num;
      if (!squad.has(key)) {
        const av = mascot(red, false, num);
        squad.set(key, av);
        lawn.add(av.root);
        av.root.traverse((m) => {
          if (m.geometry === sphere) m.geometry = simple;
        });
      }
      const av = squad.get(key);
      const [xx, zz] = xy(p);
      av.root.visible = true;
      av.root.position.set(xx, p[9], zz);
      let scale = opt.example ? 0.709 : lesson ? 0.612 : wide ? 0.753 : 0.525;
      if (opt.example && id === 'CB1') scale = 0.618;
      if (lesson && id === 'CB1') scale = 0.574;
      const angle = lesson ? (red ? 0 : pi) : pi + p[5];
      av.root.visible = !skyward || id === self;
      av.root.rotation.y = skyward && id === self ? base : lesson && id === 'C' && stage !== 'run' ? -0.17 : angle;
      if (opt.example) {
        av.root.rotation.y = id === 'QB' ? pi : id === 'C' ? -0.155 : id === 'WR1' ? 0.27 : -0.73;
        if (opt.example === 'run' && id === focus) av.root.rotation.y = pi;
        if (opt.example === 'result' && red) av.root.rotation.y = -0.08;
        if (opt.example === 'result' || opt.example === 'run')
          av.root.visible = id === focus || (focus === 'WR1' && red);
      }
      if (stage === 'pull' && (id === self || id === focus))
        av.root.rotation.y = Math.atan2(x - u, z - v) + (id === self ? pi : 0);
      if (lesson && stage === 'run' && id === 'QB') av.root.visible = false;
      if (lesson && (stage === 'receive' || stage === 'catch') && id !== 'C' && id !== 'QB')
        av.root.visible = false;
      if (lesson && id === 'QB' && stage === 'pull') av.root.rotation.y = pi;
      for (const f of av.flags) {
        f.rotation.x=0;
        f.visible = !(opt.example === 'result' && id === 'WR1' && f.position.x > 0);
        const featured = stage === 'pull' && id === focus;
        f.scale.setScalar(featured ? 1.47 : 1);
        f.rotation.y = Math.sign(f.position.x) * (featured ? 0.77 : 0.39);
        f.position.z = featured ? 0.169 : 0.013;
      }

      av.root.scale.setScalar(scale);
      av.pose(
        t + p[1] * 0.53,
        s.t * 13,
        Math.min(1, Math.hypot(p[3], p[4]) * 0.22),
        win && id === self,
        !!(p[7] & 2050) || (lesson && id === 'C' && stage === 'receive'),
      );
      if (opt.example === 'result' && focus === 'WR1' && red) {
        av.arms[1].rotation.z = 1.97;
        av.arms[1].rotation.x = -0.23;
        captured.visible = true;
        captured.position.copy(av.arms[1].localToWorld(new V(0.066, -0.504, 0.105)));
        captured.rotation.y = 0;captured.rotation.z = 0.32 + (lowMotion.matches ? 0 : 0.11 * Math.sin(t * 5));
      }
      if (stage === 'pull' && id === focus) {
        for (let k = 0; k < 2; k++) av.arms[k].rotation.z = k ? 1.063 : -1.063;
      }
      if (p === holder) {
        av.arms[0].rotation.x = -0.88;
        av.arms[0].rotation.z = -0.94;
      }
      points[id] = {
        top: project(xx, scale * 3.27 + p[9], zz),
        body: project(xx, scale * 1.54 + p[9], zz),
        foot: project(xx, 0.02, zz),
      };
      if (stage === 'pull' && id === focus) {
        const nearest = av.flags
          .map((o) => o.localToWorld(new V(Math.sign(o.position.x) * 0.18, -0.33, 0)))
          .sort((l, r) => l.distanceTo(cam.position) - r.distanceTo(cam.position))[0];

        flag = project(...nearest.toArray());
      }
      if (p === holder) {
        ball.position
          .set(-0.862 * scale, 1.344 * scale, 0.25 * scale)
          .applyAxisAngle(new V(0, 1, 0), av.root.rotation.y)
          .add(av.root.position);
      }
    }
    focusRing.position.set(x, 0.052, z);
    trim.position.set(x, 0.047, z);
    target.visible = !!mark && me !== other;
    target.position.set(u, 0.039, v);
    landing.visible = b[0] === 1;
    landing.position.set(b[8] - unit, 0.039, -b[9]);
    if (!holder) ball.position.set(b[2] - unit, Math.max(0.185, b[4]), -b[3]);
    ball.rotation.set(holder ? 0 : s.t * 17, 0.12, -0.457);
    ball.scale.setScalar(holder ? 0.787 : 0.91);
    ball.visible = stage !== 'complete' && stage !== 'pull';
    const dest = opt.destination;
    const start = b[0] === 1 ? ball.position : new V(x, 0.084, z);
    const finish =
      b[0] === 1 ? new V(b[8] - unit, 1.055, -b[9]) : dest ? new V(dest.x - unit, 0.084, -dest.y) : null;
    dots.forEach((dot, i) => {
      dot.visible = false;
      if (stage === 'pull' || (!dest && b[0] !== 1)) return;
      const k = (i + 1) / 16;
      dot.position.lerpVectors(start, finish, k);
      if (b[0] === 1) dot.position.y += Math.sin(k * pi) * Math.max(0, b[10] - b[11]) * 0.66;
      dot.visible = i % 2 === 0 || start.distanceTo(finish) > 6;
    });
    render();
    return {
      points,
      ball: project(...ball.position.toArray()),
      goal: project(x, 0.14, -54.864),
      flag,
      mark: dest && project(dest.x - unit, 0.14, -dest.y),
    };
  }
  // Same field coordinates for feet, touch targets, yard lines and route edits.
  // Stretch only the view downfield on a phone. Physics stays in metres.
  const yard=.9144, half=15*yard, goalZ=-60*yard;
  let follow=null;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const smooth=v=>v*v*(3-2*v);
  function match(now, s, opt) {
    const {
      los,
      off,
      number,
      self = 'QB',
      focus = 'QB',
      grab,
      win,
      carrier,
      intercept,
      finish = 0,
      edit,
      close = false,
    } = opt;
    const a = innerWidth / innerHeight;
    const small = innerHeight < 500;
    const depth = clamp((edit ? 1.09 : 1.22) / a, 1, 2.62);
    const zz = (y) => goalZ + (-y - goalZ) * depth;
    const t = lowMotion.matches ? 0 : now * 0.001;
    cam.near = 1.3;
    pro.root.visible = false;
    lawn.visible = stripe.visible = zone.visible = park.visible = true;
    park.position.z = goalZ - 10 * depth - 3;
    for (const m of teammates) m.root.visible = false;
    for (const f of flagpoles) f.rotation.y = 0.35 + 0.2 * Math.cos(t * 3.5 + f.parent.position.x);
    floor.position.z = -37;
    marks.scale.z = depth;
    marks.position.z = goalZ * (1 - depth);
    for (const m of marks.children) {
      const i = m.userData;
      if (i.span) m.scale.x = half * 2;
      if (i.sideline) m.position.x = i.sideline * half;
      if (i.pylon) m.position.x = i.pylon * (half - 0.62);
      if (i.yard) m.position.x = i.yard * (half - 3.16);
    }
    stripe.position.z = zz(los * yard);
    stripe.scale.z = 0.126 * depth;
    focusRing.visible = trim.visible = true;
    for (const m of dots) m.visible = false;
    target.visible = landing.visible = captured.visible = false;
    world.fog.density = 0.002;
    sky.repeat.set(Math.min(1, a * 0.55), 0.81);
    sky.offset.set(0.26, 0.044);
    const b = s.b;
    const byId = (id) => s.e.find((p) => p[0] === id);
    const qb = byId('QB'),
      me = byId(self) || qb;
    const holder = intercept ? byId(intercept) : carrier ? byId(carrier) : b[0] === 0 ? s.e[b[1]] : null;
    const action = byId(focus) || holder || me;
    const pitchAngle = edit ? 1.32 : a < 0.97 ? 1.02 : 0.856;
    const hh = Math.max(
      (edit ? 33 : 32.6) / a,
      ((zz(qb[2]) - goalZ + (edit ? 5 : 2) * depth) * Math.sin(pitchAngle)) / (small ? 0.54 : 0.596),
      20.6,
    );
    const cy = small ? 0.41 : innerHeight < 665 && a < 1 ? 0.388 : 0.443;
    // Turn, rise behind the team and keep the end zone at the top of the screen.
    let framing = [0, 0.47, (zz(qb[2]) + goalZ) / 2, hh, pitchAngle, 0, cy];
    if (opt.full) {
      const ballY = holder ? holder[2] : b[3];
      const drop = holder === qb && !s.ir;
      const center = drop ? Math.max(qb[2] + 6.1, los * yard + 2.3)
        : ballY + (s.ir ? -3 : 3.2);
      const span = Math.max(35.4 / a, (small ? 32 : 27.6) * depth);
      framing = [0, .55, zz(center), span, a<1 ? 1.11 : .91, 0, small ? .39 : .435];
      floor.position.z = zz(center);
    }
    if (opt.intro < 1) {
      let k = smooth(opt.intro);
      framing = [
        0,
        1 - k * 0.53,
        zz(qb[2]) * (1 - k) + framing[2] * k,
        6 + (hh - 6) * k,
        0.315 + (pitchAngle - 0.315) * k,
        0,
        0.59 - (0.59 - cy) * k,
      ];
    }
    let az = 0;
    if (close) {
      const air = b[0] === 1;
      const x = air ? (action[1] + b[2]) * 0.5 : action[1],
        y = air ? (action[2] + b[3]) * 0.5 : action[2];
      const f = finish > 0;
      const wide = air ? Math.abs(b[2] - action[1]) + 6.9 : f ? 6 : 8;
      const distance = air ? Math.abs(zz(b[3]) - zz(action[2])) * 0.87 + 9 : f ? 7.2 : 10.4;
      framing = [
        x - half,
        air ? 1.17 : 0.91,
        zz(y) - (f ? 0 : 1.12),
        Math.max(wide / a, distance),
        air ? 0.744 : f ? 0.36 : 0.563,
        0,
        cy,
      ];
    }
    // Keep the raised flag and the football on opposite sides of the pair.
    let pullSide = 1;
    if (finish && grab && byId(grab) && holder) {
      const rival = byId(grab),
        dx = rival[1] - holder[1],
        dz = zz(rival[2]) - zz(holder[2]);
      az = Math.atan2(-dz, dx);
      if (az > pi / 2) az -= pi;
      if (az < -pi / 2) az += pi;
      az = clamp(az, -1.25, 1.25);
      pullSide = dx * Math.cos(az) - dz * Math.sin(az) < 0 ? -1 : 1;
      framing = [
        (rival[1] + holder[1]) * 0.5 - half,
        1,
        (zz(rival[2]) + zz(holder[2])) * 0.5,
        Math.max(7, (Math.hypot(dx, dz) + 3.36) / a),
        0.34,
        az,
        cy,
      ];
    }
    if (follow && !opt.cut && !lowMotion.matches && now - follow.time < 320 && follow.a === a) {
      const alpha = 1 - Math.exp(-(now - follow.time) / (close ? 151 : 196));
      framing = framing.map((v, i) => follow.values[i] + (v - follow.values[i]) * alpha);
    }
    follow = { values: framing, a, time: now };
    lens(...framing.slice(0, 3), framing[3] * 1.63, framing[4], framing[5], 0.5, framing[6], 34);
    const points = {};
    for (const av of squad.values()) av.root.visible = false;
    const scale = close ? 0.73 : edit ? 0.535 : clamp(0.68 / Math.pow(a, 0.48), 0.585, 1.09) * (opt.full ? 1.16 : 1);
    const winTeam = win && finish > 0;
    const gather = lowMotion.matches ? 1 : smooth(clamp((finish - 0.36) / 1.22, 0, 1));
    for (const [n, p] of s.e.entries()) {
      const id = p[0],
        red = !off.includes(id),
        num = number(id),
        key = (red ? 'r' : 'b') + num;
      if (!squad.has(key)) {
        const av = mascot(red, false, num);
        av.root.traverse((m) => {
          if (m.geometry === sphere) m.geometry = simple;
        });
        lawn.add(av.root);
        squad.set(key, av);
      }
      const av = squad.get(key);
      const isStar = p === action,
        cheers = winTeam && (opt.scoringRed ? red : !red);
      const size = scale * (id === 'C' ? 1.065 : id === 'WR1' ? 0.96 : 1);
      let x = p[1] - half,
        z = zz(p[2]);
      if (cheers && !isStar) {
        const j = (opt.scoringRed ? s.e.map(p=>p[0]).filter(id=>!off.includes(id)) : off).filter((v) => v !== focus).indexOf(id);
        const dx = (j % 2 ? 1 : -1) * (1.38 + Math.floor(j / 2) * 1.13);
        x += (action[1] - half + dx - x) * gather;
        z += (zz(action[2]) - 1.15 - (j % 3) * 0.48 - z) * gather;
      }
      av.root.visible = !(cheers === false && winTeam && gather > 0.36);
      if (
        close &&
        finish > 0 &&
        p !== action &&
        id !== grab &&
        !cheers &&
        z > zz(action[2]) &&
        Math.abs(x - action[1] + half) < 1.22
      )
        av.root.visible = false;
      av.root.position.set(x, p[9], z);
      av.root.scale.setScalar(size);
      av.root.rotation.y = pi + p[5];
      if (opt.picking && !red && id !== 'QB') av.root.rotation.y = clamp(-x * 0.044, -0.55, 0.55);
      if (cheers || (finish > 0 && (id === grab || p === holder)))
        av.root.rotation.y = az + (isStar ? -0.12 : clamp((action[1] - half - x) * 0.16, -0.65, 0.65));
      const running = Math.min(1, Math.hypot(p[3], p[4]) * 0.215);
      av.pose(
        t + n * 1.29,
        s.t * 14 + n * 0.51,
        finish ? (cheers && gather < 1 ? 0.72 : 0) : running,
        cheers,
        !!(p[7] & 2050),
      );
      av.head.rotation.y = opt.picking && !red ? 0.15 * Math.sin(t * 1.76 + n) : 0;
      if (opt.picking && !red && id !== 'QB') {
        const arm = av.arms[num % 2];
        arm.rotation.z = (num % 2 ? 1 : -1) * (1.94 + 0.19 * Math.cos(t * 4 + num));
        arm.rotation.x = -0.21;
      }
      if (id === 'QB' && p[7] & 8) {
        av.arms[0].rotation.x = -1.6;
        av.arms[0].rotation.z = -0.27;
      }
      if (p === holder) {
        const hand = finish && grab && pullSide < 0 ? 1 : 0;
        const side = hand ? 1 : -1;
        av.arms[hand].rotation.x = -0.88;
        av.arms[hand].rotation.z = side * 0.94;
        ball.position
          .set(side * 0.855 * size, 1.31 * size, 0.32 * size)
          .applyAxisAngle(new V(0, 1, 0), av.root.rotation.y)
          .add(av.root.position);
        if (finish && grab) {
          av.arms[1 - hand].rotation.z = -side * 0.56;
          av.arms[1 - hand].rotation.x = -0.22;
        }
      }
      for (const f of av.flags) {
        const side = Math.sign(f.position.x);
        f.visible = !(finish && p === holder && grab && side === pullSide);
        f.rotation.y = side * 0.73;
        f.rotation.x = (finish ? 0 : running) * (0.9 + 0.16 * Math.sin(s.t * 20));
        f.position.z = 0.015;
        f.scale.setScalar(1.27);
      }
      if (finish && id === grab) {
        const arm = av.arms[pullSide < 0 ? 0 : 1];
        arm.rotation.z = pullSide * 2.05;
        arm.rotation.x = -0.43;
        captured.visible = true;
        captured.position.copy(arm.localToWorld(new V(pullSide * 0.085, -0.53, 0.17)));
        captured.rotation.y = az;
        captured.rotation.z = pullSide * (0.62 + 0.18 * Math.sin(t * 6));
      }
      points[id] = {
        body: project(x, 1.42 * size + p[9], z),
        top: project(x, 3.18 * size + p[9], z),
        foot: project(x, 0.04, z),
      };
    }
    const anchor = close ? action : me;
    for (const r of [focusRing, trim]) {
      r.position.x = anchor[1] - half;
      r.position.z = zz(anchor[2]);
      r.scale.setScalar(scale * 1.58);
    }
    if (!holder) ball.position.set(b[2] - half, Math.max(0.25, b[4]), zz(b[3]));
    ball.visible = true;
    ball.rotation.set(holder ? 0 : s.t * 16, 0.11, -0.487);
    ball.scale.setScalar(holder ? scale * 1.3 : 1.3);
    render();
    const ground = (x, y) => project(x * yard - half, 0.08, zz(y * yard));
    function unproject(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera({ x: (x * 2) / innerWidth - 1, y: 1 - (y * 2) / innerHeight }, cam);
      const hit = ray.ray.intersectPlane(new THREE.Plane(new V(0, 1, 0), -0.08), new V());
      if (!hit) return null;
      return [(hit.x + half) / yard, 60 - (hit.z - goalZ) / (depth * yard)];
    }
    return { points, ground, unproject, ball: project(...ball.position.toArray()), goal: ground(15, 60) };
  }
  return { pitch, title, match, greet: () => pro.greet() };
}
