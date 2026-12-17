// Interactive 2D Huddle Tactical Whiteboard & All-22 Coaching Film Canvas

const rCol = r => ({ blitz: '#ea580c', robber: '#9333ea', match: '#db2777', contain: '#0d9488', custom: '#e11d48' }[r] || '#dc2626');

function setupCanvasGeom(cv, w, ez, los, range = null) {
  const ctx = cv.getContext('2d');
  const wr = cv.parentElement;
  const mw = Math.max(170, (wr ? wr.clientWidth : 480) - 8);
  const mh = Math.max(170, (wr ? wr.clientHeight : 540) - 8);
  const minY = Math.max(-ez, Math.min(los-8,range?.low ?? los-8));
  const maxY = Math.min(60+ez, Math.max(los+13,range?.high ?? los+23));
  const vis = maxY - minY;
  const pp = Math.min((mw - 48) / w, (mh - 28) / vis);
  const cw = Math.round(w * pp + 48);
  const ch = Math.round(vis * pp + 28);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
    cv.style.width = cw + 'px';
    cv.style.height = ch + 'px';
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, V: { minY, maxY, pp, ox: 24, oy: 14, cw, ch, w, ez } };
}

function drawTurf(ctx, V, los) {
  const y2p = (x, y) => ({ x: V.ox + x * V.pp, y: V.oy + (V.maxY - y) * V.pp });
  ctx.clearRect(0, 0, V.cw, V.ch);
  ctx.fillStyle = '#0e3850';
  ctx.fillRect(0, 0, V.cw, V.ch);

  const fL = y2p(0, V.maxY).x;
  const fR = y2p(V.w, V.maxY).x;
  const fW = fR - fL;
  for (let y = -V.ez; y < 60 + V.ez; y += 5) {
    const yt = Math.min(V.maxY, y + 5), yb = Math.max(V.minY, y);
    if (yt <= yb) continue;
    const pt = y2p(0, yt), pb = y2p(0, yb);
    ctx.fillStyle = (y < 0) ? '#1e3a8a' : (y >= 60 ? '#185369' : ((Math.floor(y / 5) % 2 === 0) ? '#188062' : '#12785b'));
    ctx.fillRect(fL, pt.y, fW, pb.y - pt.y);
  }

  for (let y = 0; y <= 60; y += 5) {
    if (y < V.minY || y > V.maxY) continue;
    const p = y2p(0, y);
    ctx.beginPath(); ctx.moveTo(fL, p.y); ctx.lineTo(fR, p.y);
    ctx.strokeStyle = (y === 0 || y === 60) ? '#fff' : (y === 30 ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.28)');
    ctx.lineWidth = (y === 0 || y === 60) ? 2.2 : (y === 30 ? 1.8 : 1);
    ctx.stroke();
    ctx.fillStyle = y === 30 ? '#fef08a' : 'rgba(255,255,255,0.65)';
    ctx.font = 'bold 9.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(y === 30 ? '中30' : String(y), fL - 4, p.y + 3);
  }

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  const topY = y2p(0, Math.min(V.maxY, 60 + V.ez)).y;
  const botY = y2p(0, Math.max(V.minY, -V.ez)).y;
  ctx.strokeRect(fL, topY, fW, botY - topY);

  // LOS & Blitz
  const pl = y2p(0, los);
  ctx.beginPath(); ctx.moveTo(fL, pl.y); ctx.lineTo(fR, pl.y);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.2; ctx.stroke();

  const by = los + 7;
  if (by <= 60 && by <= V.maxY) {
    const pb = y2p(0, by);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(fL, pb.y); ctx.lineTo(fR, pb.y);
    ctx.strokeStyle = 'rgba(249,115,22,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
  return { y2p, fL, fR, fW };
}

function drawPolyline(ctx, y2p, pts, col, dash = false, width = 2.2, alpha = 1) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (dash) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const p0 = y2p(pts[0].x, pts[0].y);
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < pts.length; i++) {
    const pi = y2p(pts[i].x, pts[i].y);
    ctx.lineTo(pi.x, pi.y);
  }
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);

  const a = y2p(pts[pts.length - 2].x, pts[pts.length - 2].y);
  const b = y2p(pts[pts.length - 1].x, pts[pts.length - 1].y);
  const ag = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - 7.5 * Math.cos(ag - 0.42), b.y - 7.5 * Math.sin(ag - 0.42));
  ctx.lineTo(b.x - 7.5 * Math.cos(ag + 0.42), b.y - 7.5 * Math.sin(ag + 0.42));
  ctx.closePath();
  ctx.fill();

  for (let i = 1; i < pts.length; i++) {
    const pi = y2p(pts[i].x, pts[i].y);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pi.x, pi.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ===================== INTERACTIVE 2D HUDDLE BOARD =====================
export class HuddleBoard {
  constructor(canvas, callbacks = {}) {
    this.cv = canvas;
    this.cb = callbacks;
    this.w = 30;
    this.ez = 12;
    this.los = 20;
    this.play = 'y_cross';
    this.def = 'user_custom';
    this.type = 'pass';
    this.tgt = 'C';
    this.tt = 1.1;
    this.ap = 2.6;
    this.viewSide = 'off';
    this.mode = 'drag'; // 'drag' | 'route'
    this.selectedId = 'C';
    this.canEdit = true;
    this.hideDef = false;
    this.offPlayers = [];
    this.defPlayers = [];
    this.V = null;
    this.drag = null;
    this.bindEvents();
  }

  cx(x) { return Math.max(1, Math.min(this.w - 1, x)); }
  cy(y) { return Math.max(-this.ez + 1, Math.min(60 + this.ez - 1, y)); }
  p2y(px, py) {
    if (!this.V) return { x: 15, y: 20 };
    return { x: (px - this.V.ox) / this.V.pp, y: this.V.maxY - (py - this.V.oy) / this.V.pp };
  }

  hydrateFromState(st) {
    if (!st || !st.offLayout || !st.defLayout || this.drag) return;
    this.w = st.w || 30;
    this.ez = st.ez || 12;
    this.los = st.los ?? 20;
    this.play = st.play || 'y_cross';
    this.def = st.def || 'user_custom';
    this.hideDef = !!st.blindDef;
    this.type = st.offLayout.type || 'pass';
    this.tgt = st.offLayout.tgt || 'C';
    this.tt = st.offLayout.tt || 1.2;
    this.ap = st.offLayout.ap || 2.6;

    this.offPlayers = st.offLayout.offs.map(o => ({
      id: o.id, side: 'off', x: o.x, y: o.y,
      rt: (o.rt || []).map(pt => ({ x: pt.x, y: pt.y })),
      s: o.s, c: o.c, r: o.r
    }));
    this.defPlayers = st.defLayout.map(d => ({
      id: d.id, side: 'def', x: d.x, y: d.y,
      role: d.role || 'man', mt: d.mt || 'WR1', lev: d.lev || 'neutral',
      zx: d.zx ?? d.x, zy: d.zy ?? d.y, zr: d.zr ?? 8,
      rt: (d.rt || []).map(pt => ({ x: pt.x, y: pt.y })),
      s: d.s, c: d.c, r: d.r, f: d.f
    }));
    if (!this.getSelected()) this.selectedId = this.tgt || 'WR1';
    this.render();
    if (this.cb.onSelect) this.cb.onSelect(this.getSelected());
  }

  getSelected() {
    return this.offPlayers.find(p => p.id === this.selectedId)
      || (!this.hideDef ? this.defPlayers.find(p => p.id === this.selectedId) : null)
      || null;
  }

  setTool(mode) {
    this.mode = mode === 'route' ? 'route' : 'drag';
    if (this.mode === 'route' && this.selectedId === 'QB') {
      this.selectedId = this.tgt || 'WR1';
      if (this.cb.onSelect) this.cb.onSelect(this.getSelected());
    }
    this.render();
  }

  undoPoint() {
    if (!this.canEdit) return;
    const p = this.getSelected();
    if (p && p.rt.length) {
      p.rt.pop();
      this.render();
      this.emitCommit();
    }
  }

  clearRoute() {
    if (!this.canEdit) return;
    const p = this.getSelected();
    if (p && p.id !== 'QB') {
      p.rt = [];
      this.render();
      this.emitCommit();
    }
  }

  updateSelectedDef(patch) {
    if (!this.canEdit) return;
    const p = this.defPlayers.find(d => d.id === this.selectedId);
    if (!p) return;
    Object.assign(p, patch);
    this.render();
    this.emitCommit();
  }

  emitCommit() {
    if (this.cb.onCommit) this.cb.onCommit(this.getPayload());
  }

  getPayload() {
    return {
      los: this.los,
      w: this.w,
      ez: this.ez,
      offPlan: {
        name: '2D战术板',
        play: this.play,
        baseLos: this.los,
        baseW: this.w,
        type: this.type,
        tgt: this.tgt,
        tt: this.tt,
        ap: this.ap,
        players: this.offPlayers.map(o => {
          const item = { id: o.id, x: +o.x.toFixed(2), y: +o.y.toFixed(2), rt: o.rt.map(q => [+q.x.toFixed(2), +q.y.toFixed(2)]) };
          if (typeof o.s === 'number') { item.s = o.s; item.c = o.c; item.r = o.r; }
          return item;
        })
      },
      defPlan: {
        name: '2D防线',
        def: this.def,
        baseLos: this.los,
        baseW: this.w,
        players: this.defPlayers.map(d => {
          const item = {
            id: d.id, x: +d.x.toFixed(2), y: +d.y.toFixed(2),
            role: d.role, mt: d.mt, lev: d.lev,
            zx: +d.zx.toFixed(2), zy: +d.zy.toFixed(2), zr: +d.zr.toFixed(2),
            rt: d.rt.map(q => [+q.x.toFixed(2), +q.y.toFixed(2)])
          };
          if (typeof d.s === 'number') { item.s = d.s; item.c = d.c; item.r = d.r; item.f = d.f; }
          return item;
        })
      }
    };
  }

  bindEvents() {
    const gM = e => {
      const r = this.cv.getBoundingClientRect();
      return { px: e.clientX - r.left, py: e.clientY - r.top };
    };
    this.cv.addEventListener('pointerdown', e => {
      if(e.button!==0||!e.isPrimary)return;
      this.cv.setPointerCapture(e.pointerId);
      if (!this.V) return;
      const { px, py } = gM(e);
      const yd = this.p2y(px, py);
      const y2p = (x, y) => ({ x: this.V.ox + x * this.V.pp, y: this.V.oy + (this.V.maxY - y) * this.V.pp });

      if (this.canEdit && this.mode === 'drag' && this.viewSide === 'def' && !this.hideDef) {
        for (const p of this.defPlayers) {
          if (!['zone', 'match', 'robber', 'contain'].includes(p.role)) continue;
          const z = y2p(p.zx, p.zy);
          if (Math.hypot(px - z.x, py - z.y) <= 12) {
            this.selectedId = p.id;
            this.drag = { k: 'z', p };
            if (this.cb.onSelect) this.cb.onSelect(p);
            this.render();
            return;
          }
        }
      }

      const pool = this.hideDef ? this.offPlayers : [...this.offPlayers, ...this.defPlayers];
      let hit = null, bd = 17;
      for (const p of pool) {
        const q = y2p(p.x, p.y);
        const d = Math.hypot(px - q.x, py - q.y);
        if (d < bd) { bd = d; hit = p; }
      }
      if (hit) {
        this.selectedId = hit.id;
        if (this.canEdit && this.mode === 'drag') this.drag = { k: 'p', p: hit };
        if (this.cb.onSelect) this.cb.onSelect(hit);
        this.render();
        return;
      }

      if (this.canEdit && this.mode === 'route') {
        const s = this.getSelected();
        if (s && s.id !== 'QB') {
          if (s.side === 'def') s.role = 'custom';
          s.rt.push({ x: this.cx(yd.x), y: this.cy(yd.y) });
          this.render();
          this.emitCommit();
          if (this.cb.onSelect) this.cb.onSelect(s);
        }
      }
    });

    this.cv.addEventListener('pointermove', e => {
      if(!e.isPrimary)return;
      if (!this.drag || !this.V) return;
      const r = this.cv.getBoundingClientRect();
      const yd = this.p2y(e.clientX - r.left, e.clientY - r.top);
      this.drag.moved=true;
      const p = this.drag.p;
      if (this.drag.k === 'p') {
        p.x = this.cx(yd.x);
        p.y = p.side === 'off'
          ? Math.max(-this.ez + 1, Math.min(this.los - 0.25, yd.y))
          : Math.max(this.los + 0.5, Math.min(60 + this.ez - 1, yd.y));
      } else {
        p.zx = this.cx(yd.x);
        p.zy = this.cy(yd.y);
      }
      this.render();
    });

    this.cv.addEventListener('lostpointercapture', () => {
      if (!this.drag) return;
      const moved=this.drag.moved;
      this.drag = null;
      if(moved)this.emitCommit();
    });
  }

  render() {
    const high = Math.max(this.los+16,...[...this.offPlayers,...this.defPlayers].map(p=>
      Math.max(p.y,p.zy??p.y,...p.rt.map(pt=>pt.y))))+3;
    const { ctx, V } = setupCanvasGeom(this.cv, this.w, this.ez, this.los, this.full?{high:60+this.ez}:{high});
    this.V = V;
    const { y2p, fL, fW } = drawTurf(ctx, V, this.los);

    // Defense Zones & Routes
    if (!this.hideDef && this.viewSide === 'def') {
      for (const d of this.defPlayers) {
        if (['zone', 'match', 'robber', 'contain'].includes(d.role)) {
          const zc = y2p(d.zx, d.zy), zr = d.zr * V.pp, col = rCol(d.role);
          ctx.save();
          ctx.fillStyle = d.id === this.selectedId ? 'rgba(250,204,21,0.16)' : 'rgba(239,68,68,0.09)';
          ctx.strokeStyle = d.id === this.selectedId ? '#facc15' : col;
          ctx.globalAlpha = 0.85;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.arc(zc.x, zc.y, zr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(zc.x, zc.y, 7, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('Z', zc.x, zc.y + 3);
          ctx.restore();
        } else if (d.role === 'man') {
          const t = this.offPlayers.find(o => o.id === d.mt);
          if (t) {
            const a = y2p(d.x, d.y), b = y2p(t.x, t.y);
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = d.id === this.selectedId ? '#facc15' : 'rgba(248,113,113,0.45)';
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            ctx.restore();
          }
        } else if (d.role === 'custom' && d.rt.length) {
          drawPolyline(ctx, y2p, [{ x: d.x, y: d.y }, ...d.rt], '#fb7185', true, 2.0, 0.9);
        }
      }
    }

    // Offense Routes
    for (const o of this.offPlayers) {
      if (!o.rt.length || (this.viewSide==='def' && !this.hideDef && o.id!==this.tgt && this.selectedId!==o.id)) continue;
      const col = o.id === this.tgt ? '#facc15' : (o.id === this.selectedId ? '#7dd3fc' : 'rgba(147,197,253,0.85)');
      drawPolyline(ctx, y2p, [{ x: o.x, y: o.y }, ...o.rt], col, false, o.id === this.tgt ? 3.0 : 2.1, o.id===this.selectedId ? 1 : this.mode==='route' ? .25 : o.id===this.tgt ? 1 : .68);
    }

    // Players
    const all = this.hideDef ? this.offPlayers : [...this.offPlayers, ...this.defPlayers];
    const r = Math.max(8, Math.min(16, V.pp * 1.06));
    for (const p of all) {
      const pos = y2p(p.x, p.y);
      const isOff = p.side === 'off';
      const isSel = p.id === this.selectedId;
      const isTgt = isOff && p.id === this.tgt;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isOff ? '#1162ea' : '#e64444';
      ctx.fill();
      ctx.lineWidth = (isSel || isTgt) ? 2.8 : 1.5;
      ctx.strokeStyle = isSel ? '#fde047' : (isTgt ? '#facc15' : '#ffffff');
      ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold '+Math.min(11,Math.max(7,r*.76))+'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.id, pos.x, pos.y + 0.5);
      if (this.viewSide==='def' && !isOff && p.role === 'man') {
        ctx.fillStyle = '#fde047'; ctx.font = 'bold '+Math.min(11,Math.max(7,r*.76))+'px sans-serif';
        ctx.fillText('→' + p.mt, pos.x, pos.y - r - 6);
      }
    }

    if (this.hideDef) {
      ctx.save();
      ctx.fillStyle = 'rgba(7,11,20,0.84)';
      ctx.fillRect(fL + 10, V.oy + 8, fW - 20, 26);
      ctx.strokeStyle = 'rgba(250,204,21,0.65)';
      ctx.strokeRect(fL + 10, V.oy + 8, fW - 20, 26);
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 11.5px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔒 防守隐藏 — 上场后 3D 第一人称现场读防', fL + fW / 2, V.oy + 24);
      ctx.restore();
    }
  }
}

// ===================== ALL-22 TOP-DOWN COACHING FILM CANVAS =====================
export class FilmCanvas {
  constructor(canvas) {
    this.cv = canvas;
    this.state = null;
    this.frames = [];
    this.grades = null;
    this.idx = 0;
  }

  load(state, frames, grades) {
    this.state = state;
    this.frames = frames || [];
    this.grades = grades || null;
    // Keep a fixed scale throughout the clip, including a long interception return.
    let low = state.los - 8, high = state.los + 16;
    for(const f of this.frames) {
      low = Math.min(low, f.b[3]/.9144 - 3);
      high = Math.max(high, f.b[3]/.9144 + 4);
    }
    const first = this.frames[0];
    if(first)for(const e of first.e)high=Math.max(high,e[2]/.9144+2);
    this.range={low,high};
    this.idx = Math.max(0, this.frames.length - 1);
    this.renderFrame(this.idx);
  }

  renderFrame(idx) {
    if (!this.state || !this.frames.length) return;
    this.idx = Math.max(0, Math.min(this.frames.length - 1, idx));
    const st = this.state;
    const snap = this.frames[this.idx];
    const YM = 0.9144, MY = 1 / YM;
    const { ctx, V } = setupCanvasGeom(this.cv, st.w || 30, st.ez || 12, st.los ?? 20, this.range);
    const { y2p } = drawTurf(ctx, V, st.los ?? 20);

    // 1. Ideal dashed routes from offLayout
    for (const o of (st.offLayout?.offs || [])) {
      if (!o.rt || !o.rt.length) continue;
      drawPolyline(ctx, y2p, [{ x: o.x, y: o.y }, ...o.rt], 'rgba(147,197,253,0.45)', true, 1.5, 0.7);
    }

    // 2. Actual trails run up to this frame
    const numEnt = snap.e.length;
    for (let i = 0; i < numEnt; i++) {
      const id = snap.e[i][0];
      const io = st.slots.off.includes(id);
      ctx.beginPath();
      let started = false;
      for (let f = 0; f <= this.idx; f += 2) {
        const ent = this.frames[f].e[i];
        if (!ent) continue;
        const pt = y2p(ent[1] * MY, ent[2] * MY);
        if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = io ? 'rgba(96,165,250,0.8)' : 'rgba(248,113,113,0.55)';
      ctx.lineWidth = io ? 2.0 : 1.4;
      ctx.stroke();
    }

    // 3. QB Live 3D Gaze Cone (while holding ball)
    const b = snap.b;
    const qbEnt = snap.e.find(e => e[0] === 'QB');
    if (qbEnt && b[0] === 0 && b[1] === 0) {
      const qp = y2p(qbEnt[1] * MY, qbEnt[2] * MY);
      const yaw = qbEnt[11] ?? qbEnt[5];
      // Engine coords: forward = (-sin(yaw), cos(yaw)); canvas y flips vertical axis
      const angCanvas = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
      const coneLen = 18 * MY * V.pp;
      ctx.save();
      ctx.fillStyle = 'rgba(250,204,21,0.18)';
      ctx.strokeStyle = 'rgba(250,204,21,0.45)';
      ctx.beginPath();
      ctx.moveTo(qp.x, qp.y);
      ctx.arc(qp.x, qp.y, coneLen, angCanvas - 0.36, angCanvas + 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Best Missed Open Window Marker
    const bmw = this.grades?.bestMissedWindow;
    if (bmw && Math.abs(snap.t - bmw.t) <= 0.45) {
      const mp = y2p(bmw.x * MY, bmw.y * MY);
      ctx.save();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(7,11,20,0.88)';
      ctx.fillRect(mp.x - 42, mp.y - 34, 84, 15);
      ctx.fillStyle = '#4ade80'; ctx.font = 'bold 9.5px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`💡空位 ${bmw.sep}m`, mp.x, mp.y - 23);
      ctx.restore();
    }

    // 5. Players
    const r = Math.max(8, Math.min(15, V.pp * 1.02));
    for (let i = 0; i < numEnt; i++) {
      const [id, px, py, , , , , , ] = snap.e[i];
      const io = st.slots.off.includes(id);
      const pos = y2p(px * MY, py * MY);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = io ? '#2563eb' : '#dc2626';
      ctx.fill();
      ctx.lineWidth = (b[0] === 0 && b[1] === i) ? 2.6 : 1.3;
      ctx.strokeStyle = (b[0] === 0 && b[1] === i) ? '#facc15' : '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold '+Math.min(11,Math.max(7,r*.76))+'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(id, pos.x, pos.y + 0.5);
    }

    // 6. Ball & Landing Rings
    if (b[0] === 1) {
      const lp = y2p(b[8] * MY, b[9] * MY);
      ctx.save();
      ctx.strokeStyle = 'rgba(34,197,94,0.8)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(lp.x, lp.y, 1.15 * MY * V.pp, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(250,204,21,0.55)'; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(lp.x, lp.y, 1.75 * MY * V.pp, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (b[0] !== 2) {
      const bp = y2p(b[2] * MY, b[3] * MY);
      const zOff = b[4] * 3.0;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(bp.x, bp.y + 3, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.translate(bp.x, bp.y - zOff);
      ctx.fillStyle = '#92400e'; ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 5.5, 3.5, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
}

// The same coach follows controls in the 3D arena and the 2D lab.
// A lesson advances on a real interaction or a result from the simulator.
export const units = [
  [
    '先上场',
    [
      ['first', '打好第一球', '传球、接球、拔旗', 'ball'],
      ['roles', '选谁上场', '换位置，认清两队', 'team'],
      ['coach', '看一球示范', '看电脑怎么打，再看慢镜头', 'eye'],
      ['match', '比赛怎么得分', '过中线、达阵、选附加分', 'cup'],
      ['settings', '调到顺手', '速度、辅助、视角与音效', 'settings'],

      ['friends', '和队友一起玩', '进房、邀请、选择空位', 'team'],
      ['display', '调整画面', '画质、阴影、手套与纯净模式', 'eye'],
    ],
  ],
  [
    '练动作',
    [
      ['footwork', '手动跑位', '移动、冲刺、转头与降低重心', 'path'],
      ['aim', '自己瞄准传球', '辅助瞄准、自由出手和力度', 'ball'],
      ['quick', '快速传球', '在 1.5 秒内找到空位', 'ball'],
      ['look', '眼神假动作', '先骗过防守，再传出去', 'eye'],
      ['catch', '跑线接球', '按住跑位，松手接球', 'path'],
      ['pull', '追防拔旗', '看标记、追人、拔旗', 'flag'],
      ['pass', '假传与高吊', '先做假动作，再越过防线', 'ball'],
      ['run', '交递跑球', '靠近跑卫，把球交到他手里', 'path'],
      ['moves', '摆脱防守', '晃动、急切、转身和跳接', 'path'],
      ['block', '防守来球', '抄截、拍球和飞扑拔旗', 'flag'],
    ],
  ],
  [
    '画战术',
    [
      ['routes', '画第一条跑线', '拖动、画拐点、撤点', 'path'],
      ['coverage', '安排防守', '选阵型，设置盯人与防区', 'flag'],
      ['book', '做一本战术本', '保存、换阵、载入、上场', 'book'],
      ['rules', '改变比赛条件', '规则、开球线、隐藏防守', 'settings'],
      ['lineup', '换人和换边', '认领位置、攻防互换、观战', 'team'],
    ],
  ],
  [
    '看回放',
    [
      ['film', '找出关键一秒', '暂停、时间轴、慢放', 'eye'],
      ['compare', '换人试传', '改变出手时间和目标，比较两球', 'ball'],
      ['pov', '换双眼睛看球', '从防守人的位置重看', 'eye'],
      ['history', '找回上一球', '训练记录和历史回放', 'book'],
    ],
  ],
  [
    '实验室',
    [
      ['preview', '在平面球场试战术', '选攻防、画线、慢放、返回', 'path'],
      ['scan', '传给谁最合适', '全员扫描、热力图和试传', 'chart'],
      ['compareBook', '选最合适的战术', '比较多套进攻，再应用方案', 'book'],
      ['roi', '先练什么最划算', '比较进攻和防守训练收益', 'chart'],
      ['physics', '调整传球和场地', '目标、二读、时机、弧线与场宽', 'ball'],
      ['roster', '调整球员能力', '速度、反应、盯人与防区', 'team'],
      ['duel', '盲选教练战', '入座、锁定战术、复盘战报', 'cup'],
    ],
  ],
];
export const unitMap = new Map(
  units.flatMap(([group, rows], i) =>
    rows.map(([id, title, desc, icon]) => [id, { id, title, desc, icon, group, index: i }]),
  ),
);
export const unitKey = 'yfl_coached_v1';
export function progress() {
  try {
    return JSON.parse(localStorage.getItem(unitKey)) || {};
  } catch {
    return {};
  }
}
export function passed(id) {
  try {
    localStorage.setItem(unitKey, JSON.stringify({ ...progress(), [id]: true }));
  } catch {}
}
const art = {
  ball: 'M3 20C2 10 9 2 21 3C22 15 14 22 3 20ZM8 16l8-8m-6 1 5 5M3 15l6 6M15 3l6 6',
  team: 'M5 20H2v-2q0-5 7-5t7 5v2H5ZM6 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M17 4q5 3 0 6m1 4q4 1 4 6h-3',
  path: 'M3 18a3 3 0 1 0 6 0 3 3 0 0 0-6 0M9 18h7a4 4 0 0 0 0-8h-5a3 3 0 0 1 0-6h9m-3-2 3 2-3 3',
  flag: 'M5 22V3m0 1q4-3 8 0t7-1v11q-4 3-8 0t-7 1',
  eye: 'M2 12Q12-4 22 12 12 28 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  cup: 'M6 3h12v5c0 10-12 10-12 0ZM6 5H2q0 7 5 7M18 5h4q0 7-5 7m-5 4v5m-4 0h8',
  chart: 'M4 20v-6h3v6zm7 0V8h3v12zm7 0V3h3v17z',
  book: 'M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1ZM12 5v16',
  settings: 'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h3m4 0h9M10 4v4h4V4ZM14 10v4h4v-4ZM7 16v4h4v-4Z',
};
export function mountAcademy({ room, openFirst, lab = false, sound = () => {} }) {
  const q = (id) => document.getElementById(id);
  const icon = (id) =>
    '<svg width="24" height="24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    art[id] +
    '"/></svg>';
  const node = (tag, cls, html = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html;
    return e;
  };
  const page = new URL(location.href);
  const requested = unitMap.get(page.searchParams.get('course'));
  const selected = requested && lab === (requested.index === 4) ? requested : null;
  const sandbox = !!selected;
  const styles = node('style', '', ACADEMY_CSS);
  document.head.append(styles);
  function destination(course, section) {
    const u = new URL('/', location.href);
    u.searchParams.set('room', room());
    if (course) {
      if (unitMap.get(course).index === 4) u.pathname = '/lab';
      u.searchParams.set('course', course);
    } else if (section != null) u.searchParams.set('learn', 'group' + section);
    return u;
  }
  function navigate(course, section) {
    const url = destination(course, section);
    if (selected) location.replace(url);
    else location.assign(url);
  }

  // The original page stays connected and preserves its film, seat and scroll.
  // A fresh browsing context contains all temporary settings and simulations.
  const embedded = typeof window.frameElement?.returnToRoom === 'function';
  let pane;
  function launch(id) {
    hub.close();
    if (!selected && !lab && id === 'first' && openFirst()) return;
    if (selected) return navigate(id);
    pane = node('dialog', 'ac-portal');
    const frame = node('iframe', 'ac-frame');
    frame.title = unitMap.get(id).title;
    frame.src = destination(id);
    const loading = node(
      'div',
      'ac-loading',
      '<span>正在准备练习场…</span><button type="button">返回</button>',
    );
    loading.lastChild.onclick = () => closePortal(true);
    frame.returnToRoom = closePortal;
    frame.showExercise = () => {
      loading.remove();
      frame.focus();
    };
    pane.append(frame, loading);
    document.body.append(pane);
    document.body.classList.add('ac-away');
    pane.oncancel = (e) => {
      e.preventDefault();
      closePortal(true);
    };
    pane.showModal();
    function closePortal(back) {
      pane.close();
      pane.remove();
      pane = null;
      document.body.classList.remove('ac-away');
      if (back) open(unitMap.get(id).index);
    }
  }
  const hub = node(
    'dialog',
    'academy',
    `
   <div class="ac-head"><div><h2>跟着练</h2><span id="acStat"></span></div>
   <button type="button" aria-label="关闭课程" id="acClose">×</button></div>
   <div class="ac-tabs"></div><div class="ac-grid"></div>
   <div class="ac-bottom"><span></span><button id="acBack">返回</button></div>`,
  );
  hub.id = 'academy';
  hub.setAttribute('aria-label', '跟着练');
  document.body.append(hub);
  const grid = hub.querySelector('.ac-grid'),
    tabs = hub.querySelector('.ac-tabs');
  function section(i) {
    const completed = progress();
    const rows = units[i][1];
    const next = rows.find(([id])=>!completed[id]);
    q('acStat').textContent = next
      ? '本组已完成 ' + rows.filter(([id])=>completed[id]).length + ' / ' + rows.length
      : '本组已全部完成！';
    [...tabs.children].forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    grid.replaceChildren();
    // Keep a short route through the current group, with every lesson one tap away.
    const ordered = next ? [next,...rows.filter(row=>row!==next)] : rows;
    for (const [id, title, desc, key] of ordered) {
      const done = !!completed[id];
      const b = node(
        'button',
        'ac-unit',
        icon(key) + '<span>' + title + '<small>' + desc + '</small></span><b>' + (done ? '✓' : '›') + '</b>',
      );
      b.dataset.unit = id;
      b.type = 'button';
      b.classList.toggle('finished', done);
      if(!grid.childElementCount){
        b.classList.add('ac-next');
        b.querySelector('b').textContent = next ? '开始　›' : '重玩　›';
        if(q('foxFace')) b.firstElementChild.outerHTML='<svg class="ac-fox" viewBox="60 0 520 405" aria-hidden="true" fill="none"><use href="#foxFace"/></svg>';
      }
      b.onclick = () => launch(id);
      grid.append(b);
    }
    if (ordered.length > 3) {
      const extra = [...grid.children].slice(3);
      const toggle = node('button','ac-expand','');
      const expand = (show) => {
        for (const button of extra) button.hidden = !show;
        toggle.setAttribute('aria-expanded',String(show));
        toggle.textContent = show ? '收起　⌃' : '展开其余 '+extra.length+' 项　⌄';
      };
      expand(false);
      toggle.onclick=()=>{
        const open=toggle.getAttribute('aria-expanded')!=='true';
        expand(open);
        if(open)extra[0].focus({preventScroll:true});
        grid.scrollTop=0;
      };
      grid.append(toggle);
    }
    hub.querySelector('.ac-bottom span').textContent = '随时退出，原来的球场会保留。';
    grid.scrollTop = 0;
  }
  units.forEach(([label], i) => {
    const btn = node('button', '', label);
    btn.type = 'button';
    btn.onclick = () => {
      sound(580, 0.08);
      section(i);
    };
    tabs.append(btn);
  });
  function open(group = 0) {
    if (embedded && selected) return menu();
    if (document.pointerLockElement) document.exitPointerLock();
    section(Math.min(units.length - 1, Math.max(0, Number(group) || 0)));
    if (!hub.open) hub.showModal();
    grid.querySelector('.ac-next')?.focus({preventScroll:true});
  }
  q('acClose').onclick = () => hub.close();
  q('acBack').onclick = () => {
    if (selected) navigate();
    else hub.close();
  };
  if (lab) q('acBack').textContent = '回实验室';
  function menu() {
    if (embedded) window.frameElement.returnToRoom(true);
    else if (selected) navigate(null, selected.index);
    else open(lab ? 4 : 0);
  }
  // Keep the bubble in the same top layer as its target, even inside a native dialog.
  const card = node(
    'aside',
    'ac-coach',
    `
   <div class="ac-count"><b></b><span></span><button data-ac="exit" type="button">退出</button></div>
   <div class="ac-msg" role="status" aria-live="polite"><strong></strong><p></p></div>
   <div class="ac-actions"><button data-ac="again" type="button">再试一次</button><button data-ac="do" type="button"></button></div>`,
  );
  card.id = 'coachCard';
  const ring = node('div', 'ac-ring'),
    ghost = node('div', 'ac-ghost');
  const title = card.querySelector('strong'),
    body = card.querySelector('p'),
    task = card.querySelector('[data-ac="do"]'),
    restart = card.querySelector('[data-ac="again"]');
  let lesson = null,
    step = null,
    index = 0,
    anchor,
    oldNode,
    stamp,
    done = false,
    frameId = 0,
    idleUntil = 0,
    feedbackUntil = 0;
  const currentPage = () => [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  const visible = (el) =>
    el && el.isConnected && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  function stop() {
    cancelAnimationFrame(frameId);
    card.remove();
    ring.remove();
    ghost.remove();
    step = lesson = anchor = oldNode = null;
    stamp = '';
    done = false;
    document.body.classList.remove('ac-following');
  }
  function quit() {
    const leave = lesson?.leave;
    stop();
    if (leave) leave();
    else if (embedded) window.frameElement.returnToRoom(false);
    else if (selected) navigate();
  }
  card.querySelector('[data-ac="exit"]').onclick = quit;
  restart.onclick = () => location.reload();
  function message(t, d) {
    if (title.textContent !== t) title.textContent = t;
    if (body.textContent !== d) body.textContent = d;
  }
  function showAction(label, fn) {
    task.hidden = !label;
    task.textContent = label || '';
    task.onclick = fn || null;
    restart.hidden = !done || !sandbox;
    task.parentElement.hidden = task.hidden && restart.hidden;
  }
  function finish() {
    if (!lesson || done) return;
    done = true;
    step = null;
    passed(lesson.id);
    ring.hidden = ghost.hidden = true;
    card.dataset.complete = 'yes';
    card.querySelector('.ac-count b').textContent = '✓  已完成';
    card.querySelector('.ac-count span').textContent = lesson.name;
    message(
      lesson.win || '学会了！',
      typeof lesson.tip === 'function' ? lesson.tip() : lesson.tip || '在球场上也可以这样操作。',
    );
    showAction(lesson.endText || (selected ? '选下一项' : '知道了'), lesson.end || (selected ? menu : quit));
    sound(660, 0.1);
    setTimeout(() => sound(880, 0.16), 90);
    if (document.pointerLockElement) document.exitPointerLock();
    if (selected && document.activeElement?.tagName !== 'INPUT') task.focus({ preventScroll: true });
  }
  function next() {
    if (!lesson || done) return;
    index++;
    if (index >= lesson.steps.length) {
      finish();
      return;
    }
    step = lesson.steps[index];
    card.dataset.step = step.key || index + 1;
    oldNode = anchor = null;
    stamp = '';
    feedbackUntil = 0;
    card.querySelector('.ac-count span').textContent = index + 1 + ' / ' + lesson.steps.length;
    message(step.title, step.text || '');
    showAction(step.label, step.action ? () => step.action({ next, feedback }) : next);
    step.enter?.();
    if (index > 0) sound(610, 0.08);
    idleUntil = performance.now() + 4100;
  }
  function feedback(t, d, delay = 2200) {
    if (!lesson || done) return;
    message(t, d);
    feedbackUntil = performance.now() + delay;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      card.animate([{ translate: '0' }, { translate: '-4px' }, { translate: '5px' }, { translate: '0' }], {
        duration: 200,
      });
  }
  function start(spec) {
    stop();
    lesson = spec;
    done = false;
    index = -1;
    card.dataset.unit = spec.id;
    card.dataset.complete = 'no';
    card.querySelector('.ac-count b').textContent = spec.name || unitMap.get(spec.id)?.title;
    card.querySelector('[data-ac="exit"]').textContent = selected ? '退出' : '跳过';
    document.body.classList.add('ac-following');
    next();
    tick();
    if (embedded) window.frameElement.showExercise();
  }
  const resolve = (t) =>
    typeof t === 'function' ? t() : typeof t === 'string' ? document.querySelector(t) : t;
  const rect = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  function showMark(el, r, gap) {
    el.hidden = !r;
    if (r)
      Object.assign(el.style, {
        left: Math.round(r.x - gap) + 'px',
        top: Math.round(r.y - gap) + 'px',
        width: Math.round(r.w + gap * 2) + 'px',
        height: Math.round(r.h + gap * 2) + 'px',
      });
  }
  function dock(r, extra) {
    const w = innerWidth,
      h = innerHeight,
      bw = card.offsetWidth,
      bh = card.offsetHeight,
      margin = w < 500 ? 9 : 17;
    const mid = (w - bw) / 2,
      low = h - bh - margin,
      right = w - bw - margin;
    const choices = [
      [mid, margin],
      [mid, low],
      [margin, low],
      [right, low],
      [margin, margin],
      [right, margin],
      [right, (h - bh) / 2],
      [margin, (h - bh) / 2],
    ];
    if (r) {
      choices.push(
        [r.x + (r.w - bw) / 2, r.y + r.h + 20],
        [r.x + (r.w - bw) / 2, r.y - bh - 20],
        [r.x + r.w + 22, r.y + (r.h - bh) / 2],
        [r.x - bw - 22, r.y + (r.h - bh) / 2],
      );
    }
    const avoid = [
      r,
      extra,
      ...(step?.avoid || [])
        .map(resolve)
        .filter(visible)
        .map((el) => rect(el.getBoundingClientRect())),
    ].filter(Boolean);
    let best = Infinity,
      at;
    for (const [i, p] of choices.entries()) {
      const x = Math.max(margin, Math.min(right, p[0])),
        y = Math.max(margin, Math.min(low, p[1]));
      const d = avoid.reduce(
        (a, j) =>
          a +
          Math.max(0, Math.min(x + bw, j.x + j.w + 14) - Math.max(x, j.x - 14)) *
            Math.max(0, Math.min(y + bh, j.y + j.h + 14) - Math.max(y, j.y - 14)),
        0,
      );
      const near = r ? Math.hypot(x + bw / 2 - r.x - r.w / 2, y + bh / 2 - r.y - r.h / 2) : 0;
      const cost = d * 45 + near * 0.3 + i * 0.2 + (step?.dock != null && step.dock !== i ? 700 : 0);
      if (cost < best) {
        best = cost;
        at = [x, y];
      }
    }
    if (done && sandbox) at = [mid, (h - bh) / 2];
    if (document.body.classList.contains('skill-practice') && !done && h < 490 && w > 600)
      at = [margin, margin];
    card.style.left = Math.round(at[0]) + 'px';
    card.style.top = Math.max(4, Math.round(at[1])) + 'px';
  }
  let lastUpdate = 0;
  function tick(now = performance.now()) {
    if (!lesson) return;
    frameId = requestAnimationFrame(tick);
    if (now - lastUpdate < 45) return;
    lastUpdate = now;
    if (lesson.valid && !lesson.valid()) {
      stop();
      return;
    }
    if (!done && step.until?.()) {
      next();
      return;
    }
    const host = currentPage();
    if (card.parentNode !== host) host.append(ring, ghost, card);
    if (!done && now > feedbackUntil) {
      const hint = step.hint || (anchor?.matches?.('input[type=range]') ? '拖动圆点，改变数值后松手。' : null);
      const info =
        step.info?.() || (now > idleUntil && hint ? [step.title, hint] : [step.title, step.text || '']);
      message(...info);
    }
    anchor = resolve(step?.target);
    if (anchor && anchor !== oldNode && visible(anchor)) {
      oldNode = anchor;
      if (!step.noScroll) anchor.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      if (anchor.type === 'range' && anchor.tabIndex === 0) anchor.focus({ preventScroll: true });
    }
    const main = step?.point?.() || (visible(anchor) ? rect(anchor.getBoundingClientRect()) : null);
    const secondary = step?.ghost?.();
    const signature = JSON.stringify([
      main,
      secondary,
      innerWidth,
      innerHeight,
      card.offsetWidth,
      card.offsetHeight,
      index,
      done,
      host.id,
    ]);
    if (signature !== stamp) {
      stamp = signature;
      showMark(ring, main, step?.point ? 1 : 5);
      ring.classList.toggle('pinpoint', !!step?.point);
      showMark(ghost, secondary, 1);
      dock(main, secondary);
    }
  }
  // Observe before an app rerender replaces a button. Test resulting state on
  // the following frame. A cancelled prompt or a missed drag never earns credit.
  function handle(e) {
    if (!lesson || !step || done || card.contains(e.target)) return;
    if (e.type === 'pointerup' && e.target.matches('input[type=range]') && step.event === 'change') {
      const here = step;
      setTimeout(() => {
        if (here === step) feedback(step.title, '左右拖动滑块，换个数值后再松开。');
      }, 400);
    }
    const s = step;
    const hit = s.hit
      ? typeof s.hit === 'function'
        ? s.hit(e)
        : e.target.closest(s.hit)
      : resolve(s.target)?.contains(e.target);
    if (s.event ? s.event !== e.type : e.type !== 'click') return;
    if (!hit || s.until) return;
    requestAnimationFrame(() => {
      if (s !== step) return;
      if (s.check && !s.check(e)) {
        feedback(s.wrong || '再试一次', s.hint || s.text);
        return;
      }
      next();
    });
  }
  // The practice copy accepts the current move, including keyboard activation.
  // Keep scroll gutters usable. Never let an accidental tap change the next task.
  function allowed(el) {
    if (card.contains(el)) return true;
    if (!step) return false;
    const t = resolve(step.target);
    return (
      t?.contains(el) ||
      (t?.labels && [...t.labels].some((l) => l.contains(el))) ||
      (step.allow && el.closest(step.allow))
    );
  }
  if (sandbox) {
    document.body.classList.add('ac-practice');
    for (const name of ['pointerdown', 'click', 'mousedown', 'submit', 'contextmenu'])
      document.addEventListener(
        name,
        (e) => {
          if (!lesson || allowed(e.target) || (name === 'submit' && e.target.contains(resolve(step?.target))))
            return;
          if (name === 'pointerdown' && !e.target.closest('button,a,canvas,input,select,summary')) return;
          if (name === 'click' && step && !step.busy)
            feedback('看黄框，试试这里', step.hint || step.text || step.title, 1400);
          e.preventDefault();
          e.stopImmediatePropagation();
        },
        true,
      );
    document.addEventListener('cancel', (e) => e.preventDefault(), true);
    window.addEventListener(
      'keydown',
      (e) => {
        if (!lesson || e.code === 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
        if (!card.contains(e.target) && step?.keyDown?.(e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (e.code === 'Tab') {
          const stops = [resolve(step?.target), ...card.querySelectorAll('button')].filter(
            (el) => visible(el) && el.tabIndex >= 0,
          );
          const cur = stops.indexOf(document.activeElement);
          stops[(cur + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus({ preventScroll: true });
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (allowed(e.target) && e.target.matches('input,select,button,summary')) {
          e.stopImmediatePropagation();
          return;
        }
        if (['Enter', 'Space'].includes(e.code) && !e.repeat) {
          const target = resolve(step?.target);
          if (!task.hidden) task.click();
          else if (target?.matches('button,summary')) target.click();
          else target?.focus();
          e.preventDefault();
        }
        e.stopImmediatePropagation();
      },
      true,
    );
  }
  for (const e of ['click', 'input', 'change', 'pointerup']) document.addEventListener(e, handle, true);
  document.addEventListener(
    'keydown',
    (e) => {
      if (!lesson) return;
      if (e.code === 'Escape' && !document.pointerLockElement) {
        e.preventDefault();
        e.stopImmediatePropagation();
        quit();
      } else if ((e.code === 'Enter' || e.code === 'Space') && card.contains(e.target)) e.stopPropagation();
    },
    true,
  );
  return {
    open,
    start,
    stop,
    menu,
    launch,
    feedback,
    finish,
    next,
    get active() {
      return !!lesson;
    },
    get step() {
      return step;
    },
    get complete() {
      return done;
    },
  };
}

const ACADEMY_CSS = `
dialog.ac-portal[open],.ac-portal iframe.ac-frame{display:block;position:fixed;inset:0;margin:0;padding:0;width:100%;height:100%;max-height:none;max-width:none;box-sizing:border-box;border:0;border-radius:0;background:#0a2b53;overflow:hidden}
.ac-practice [data-group],.ac-practice [data-learn]{display:none!important}
.ac-practice #coachCard[data-complete=yes]{box-shadow:0 4px 0 #0c2e58,0 0 0 200vmax #001f4990}

.academy,.ac-coach,.ac-ghost,.ac-ring,.ac-invite{--ac:#0c2e58;--yellow:#ffdc40;font-family:'PingFang SC','Microsoft YaHei',sans-serif;line-height:1.42;letter-spacing:0;color:var(--ac);text-align:left;box-sizing:border-box}
.ac-loading{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;gap:20px;background:#0a2b53;color:#fff;font-weight:800}
.ac-loading button{padding:9px 17px;border-radius:22px;background:#ffde38;color:#092856;font-weight:800;cursor:pointer;border:0}
#academy{position:fixed;inset:0;margin:auto;background:#fffef8;width:min(700px,94vw);height:max-content;max-height:93dvh;padding:clamp(14px,2vw,26px);border:3px solid var(--ac);border-radius:26px;box-shadow:0 6px 0 var(--ac),0 20px 45px #00183555;overflow:hidden}
#academy[open]{display:flex;flex-direction:column;gap:14px}
#academy::backdrop{background:#021d4885;backdrop-filter:blur(6px)}
#academy .ac-head,#academy .ac-tabs,#academy .ac-bottom,#academy .ac-unit,#coachCard .ac-count,#coachCard .ac-actions{display:flex;align-items:center;gap:9px}
#academy .ac-head,#academy .ac-bottom{justify-content:space-between}
#academy h2{font:950 clamp(23px,3.2vw,32px)/1.25 'PingFang SC',sans-serif;color:var(--ac);margin:0}
#academy .ac-head span,#academy .ac-bottom span{font-size:13px;color:#426381;font-weight:600}
#academy button,#coachCard button,.ac-invite{cursor:pointer;border:0;min-width:0;height:auto;min-height:0;background:#e7f1fc;color:var(--ac);border-radius:20px;box-shadow:none;font-size:14px;font-family:inherit;font-weight:800;line-height:1.35;padding:9px 13px;white-space:nowrap;touch-action:manipulation;transition:transform .14s}
#academy #acClose{font-size:24px;line-height:1;width:40px;padding:7px}
#academy .ac-tabs{background:#e7f1fc;border-radius:24px;gap:1px;padding:4px}
#academy .ac-tabs button{padding:9px 3px;flex:1}
#academy .ac-tabs button[aria-pressed=true],#coachCard [data-ac=do]{background:var(--yellow);box-shadow:0 2px 0 var(--ac)}
#academy .ac-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;min-height:0;overflow-y:auto;padding:3px;scrollbar-width:thin;overscroll-behavior:contain}
#academy .ac-unit{border:2px solid #cfe1f3;background:#f1f7ff;border-radius:17px;white-space:normal;text-align:left;padding:14px 12px;box-shadow:0 2px 0 #c5d9ef}
#academy .ac-unit[hidden]{display:none}
#academy .ac-next,#academy .ac-expand{grid-column:1/-1}
#academy .ac-unit.ac-next{background:#ffdf46;border:2px solid var(--ac);box-shadow:0 3px var(--ac);margin-bottom:5px;min-height:110px;padding:12px 22px;gap:17px}
#academy .ac-next span{font-size:22px;font-weight:900}
#academy .ac-next small{font-size:14px;color:#30476b}
#academy .ac-next b{font-size:16px;white-space:nowrap;color:#102b55}
#academy .ac-next:focus-visible{outline-offset:-6px}
#academy .ac-unit svg.ac-fox{display:block;width:92px;height:auto;filter:drop-shadow(0 3px 0 #fff)}
#academy .ac-expand{background:transparent;color:#145893}
#academy .ac-unit svg{flex:none;color:#0d65bc}
#academy .ac-unit span{flex:1;font-size:16px;letter-spacing:0}
#academy .ac-unit small{display:block;font-size:12px;color:#486682;font-weight:600;margin-top:4px}
#academy .ac-unit b{font-size:22px}
#academy .finished b{font-size:16px;color:#07765d}
#academy button:hover,#coachCard button:hover,#academy .ac-unit:focus-visible,.ac-invite:hover{background:#ffea87;border-color:var(--ac);color:var(--ac)}
#academy button:active,#coachCard button:active{transform:translateY(2px)}
#academy button:focus-visible,#coachCard button:focus-visible,.ac-invite:focus-visible{outline:solid 3px #0776df;outline-offset:1px}
#coachCard{z-index:2147483100;display:block;position:fixed;width:min(316px,calc(100vw - 20px));max-height:calc(100dvh - 16px);overflow:auto;padding:10px 15px 14px;background:#fffef8;color:var(--ac);box-shadow:0 4px 0 var(--ac),0 7px 23px #06162f4a;border-radius:20px;border:3px solid var(--ac);margin:0;pointer-events:auto}
#coachCard .ac-count{font-size:12px;color:#195a9c;font-weight:800;margin-bottom:5px}
#coachCard .ac-count b{color:#17548d;font-size:12px}
#coachCard .ac-count span{background:#eaf4ff;color:#235982;padding:1px 7px;border-radius:99px;font-size:12px}
#coachCard .ac-count button{background:transparent;margin-left:auto;padding:5px 3px 5px 8px;color:#4d6581;font-size:13px}
#coachCard strong{font-size:19px;line-height:1.24;color:#102e54;display:block;letter-spacing:0}
#coachCard p{font-size:14px;font-weight:600;color:#355775;margin:6px 0 0;line-height:1.5;white-space:normal}
#coachCard p:empty,#coachCard [hidden],.ac-ring[hidden],.ac-ghost[hidden]{display:none!important}
#coachCard .ac-actions{margin-top:12px}
#coachCard .ac-actions button{flex:1}
#coachCard[data-complete=yes]{width:min(346px,94vw);padding:16px 19px 21px}
#coachCard[data-complete=yes] .ac-count b{color:#007659}
.ac-ring,.ac-ghost{display:block;position:fixed;z-index:2147483099;pointer-events:none;border:3px solid #ffdc40;border-radius:17px;box-shadow:inset 0 0 0 1px #0a254f88,0 0 0 2px #0a254f99,0 0 0 6px #ffdc4044;animation:ac-pulse 1.35s alternate infinite}
.ac-ring.pinpoint,.ac-ghost{border-radius:50%}
.ac-ghost{border-style:dashed;background:#ffe45a40}
.ac-ghost:after{content:'+';position:absolute;inset:0;display:grid;place-items:center;font-weight:900;font-size:22px;color:#fff}
@keyframes ac-pulse{to{box-shadow:0 0 0 2px #0a254fa6,0 0 0 10px #ffdc400a}}
@media(prefers-reduced-motion:reduce){.ac-ring,.ac-ghost{animation:none}}
@media(max-width:590px),(max-height:520px){
 #academy .ac-unit.ac-next{min-height:70px;padding:12px 9px;gap:9px}
 #academy .ac-unit svg.ac-fox{width:54px}
 #academy .ac-unit.ac-next span{font-size:17px}
 #academy .ac-unit.ac-next b,#academy .ac-unit.ac-next small{font-size:12px}
}
@media(max-width:590px){
 #academy .ac-grid{grid-template-columns:1fr;gap:8px}
 #academy .ac-unit{padding:10px 12px}
 #academy .ac-tabs button{font-size:clamp(11px,3.1vw,14px)}
 #academy .ac-bottom span{font-size:11px}
 #academy .ac-tabs{margin-inline:-6px}
 #academy[open]{gap:9px}
}
@media(max-height:520px),(max-width:500px){
 #coachCard{padding:6px 11px 10px;border:2px solid var(--ac);border-radius:16px;width:min(277px,94vw)}
 #coachCard strong{font-size:16px}
 #coachCard .ac-count{margin:0}
 #coachCard p{font-size:12.5px;margin-top:3px}
 #coachCard .ac-actions{margin-top:6px}
 #coachCard .ac-actions button{font-size:13px;padding:7px 9px}
}
@media(max-height:520px) and (orientation:landscape){
 #academy[open]{padding:9px 14px;gap:6px}
 #academy h2{font-size:19px;display:inline;margin-right:14px}
 #academy .ac-tabs button{padding-block:5px}
 #academy .ac-unit{padding:8px}
 #academy .ac-unit span{font-size:14px}
 #academy .ac-bottom span,#academy .ac-unit small{font-size:11px}
 #academy .ac-bottom button{padding:5px 12px}
}
`;

// Short decision windows run the real engine at its native time step. Between
// windows there is no clock. Freeze before the ball reaches the player's hands.
export function skillScenario(E, id) {
  let s, frames;
  const entity = (key) => s.ents.find((p) => p.id === key);
  const back = { yaw: Math.PI, lookYaw: Math.PI };
  const forward = { yaw: 0, fwd: 1, sprint: true };
  function reset(type = 'pass', los = 20) {
    const run = type === 'run',
      block = type === 'block',
      rush = type === 'rush',
      lob = type === 'lob';
    const team = [{ id: 'QB', x: 15, y: los - 5 }];
    const def = [];
    if (run) team.push({ id: 'RB', x: 17.2, y: los - 5.8 });
    else if (rush) team.push({ id: 'WR1', x: 3, y: los - 1 });
    else {
      team.push({ id: 'C', x: 15, y: los - 0.3 });
      if (!block) team.push({ id: 'WR1', x: 19, y: los - 0.5 });
    }
    if (rush) def.push({ id: 'RUSH', role: 'blitz', x: 15, y: los + 7, f: 1 });
    else if (block) def.push({ id: 'CB1', x: 15.85, y: los + 0.7 });
    else if (lob) def.push({ id: 'CB1', x: 15.85, y: los + 1 });
    else def.push({ id: 'CB1', x: 20.32, y: los + 0.6 });
    s = E.createSim({
      los,
      seed: 1,
      startLive: true,
      jit: false,
      rosterPreset: 'balanced',
      customOff: { players: team, tgt: team[1].id },
      customDef: { players: def },
      humanSlots: [...team, ...def].map((p) => p.id),
    });
    frames = [E.getSnapshot(s)];
  }
  function run(count, input, stop = () => false) {
    for (let i = 0; i < count && !s.done; i++) {
      E.stepSim(s, {
        QB: { yaw: 0 },
        C: back,
        CB1:
          id === 'block' && entity('CB1') && s.step >= 45
            ? { ...back, right: 0.18, jumpAct: s.step === 66 }
            : back,
        RUSH: back,
        ...input(i),
      });
      frames.push(E.getSnapshot(s));
      if (stop()) break;
    }
  }
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  const caught = () => s.b.st === 0 && s.b.car === entity('C').i;
  const flight = (loft = false, defending = false) => {
    const p = entity(defending ? 'CB1' : 'C');
    run(
      110,
      (i) => ({ QB: { yaw: 0, quickTgt: i === 0 ? 'C' : null, quickLoft: loft } }),
      () => s.b.st === 1 && distance(s.b, p) < (defending ? 3 : 2.65) && s.b.el > 0.1,
    );
    return s.b.st === 1;
  };
  function doMove(key, input = {}) {
    frames = [];
    let ok = false;
    switch (key) {
      case 'side':
      case 'dash':
      case 'duck':
      case 'glance': {
        const move = { side: { right: 1 }, dash: forward, duck: { crouch: true }, glance: { lookYaw: 1.38 } }[
          key
        ];
        const runner = entity('C');
        run(38, () => ({ C: { yaw: 0, ...move } }));
        ok =
          key === 'side'
            ? runner.vx > 0
            : key === 'dash'
              ? runner.stam < 1
              : key === 'duck'
                ? runner.crouch
                : runner.lookYaw > 1;
        break;
      }
      case 'target':
        run(10, () => ({ QB: { yaw: 0 } }));
        ok = true;
        break;
      case 'assistThrow':
        run(
          55,
          (i) => ({
            QB: { yaw: 0, throwTarget: i ? null : { id: 'C', loft: 0 } },
            C: { ...back, catchAct: i === 6 },
          }),
          caught,
        );
        ok = caught();
        break;
      case 'freeMode':
        reset();
        ok = true;
        break;
      case 'freeThrow':
        run(110, (i) => ({
          QB: { yaw: 0, throwRel: i ? null : { yaw: 0, pitch: 0.075, charge: input.charge || 0.7 } },
          C: { ...back, catchAct: i === 4 },
        }));
        ok = s.throwTime !== null;
        break;
      case 'snap':
        run(38, (i) => ({ WR1: forward, CB1: { ...back, fwd: -1 }, C: back }));
        ok = !s.done;
        break;
      case 'look':
        run(36, () => ({ QB: { yaw: -0.65, lookYaw: -0.91 } }));
        ok = s.lookIdx === entity('WR1').i;
        break;
      case 'fake':
        run(48, (i) => ({ QB: { yaw: -0.45, fakeAct: !i }, C: forward }));
        ok = entity('QB').fakeCd > 0;
        run(32, () => ({}));
        break;
      case 'throw':
      case 'lob':
        flight(key === 'lob');
        run(65, (i) => ({ C: { ...back, catchAct: !i } }), caught);
        ok =
          caught() &&
          (id !== 'quick' || E.drillPassed('qb_read', s)) &&
          (id !== 'look' || E.drillPassed('look_off', s));
        break;
      case 'route':
        run(44, () => ({ C: forward }));
        ok = flight();
        break;
      case 'catch':
      case 'jump':
      case 'dive':
        run(
          24,
          (i) => ({
            C: {
              ...back,
              right: key === 'dive' ? 1 : 0,
              lookYaw: key === 'dive' ? 3.8 : Math.PI,
              catchAct: !i,
              jumpAct: key === 'jump' && !i,
              diveAct: key === 'dive' && !i,
            },
          }),
          caught,
        );
        ok = caught();
        break;
      case 'sprint':
        run(
          86,
          () => ({ C: forward }),
          () => entity('C').y / E.YM - s.los >= 6,
        );
        ok = caught() && E.drillPassed('wr_academy', s);
        break;
      case 'jab':
        run(18, (i) => ({ C: { ...forward, jabAct: !i, right: -0.3 } }));
        ok = entity('C').jabCd > 0;
        break;
      case 'cut':
        run(22, (i) => ({ C: { ...forward, cut: !i, right: 0.75 } }));
        ok = entity('C').cutCd > 0;
        break;
      case 'jumpPass':
      case 'divePass':
        reset();
        ok = flight();
        break;
      case 'juke':
      case 'spin':
        run(28, (i) => ({
          C: { ...forward, right: key === 'juke' ? 0.45 : -0.4, [key === 'juke' ? 'juke' : 'spinAct']: !i },
        }));
        ok = entity('C')[key === 'juke' ? 'jukeCd' : 'spinCd'] > 0;
        break;
      case 'chase':
      case 'close':
        run(
          135,
          () => ({ RUSH: { ...forward, yaw: Math.PI } }),
          () => distance(entity('QB'), entity('RUSH')) <= (key === 'chase' ? 1.38 : 1.8),
        );
        ok = !s.done;
        break;
      case 'pull':
      case 'lunge':
        run(1, () => ({ RUSH: { ...back, [key === 'pull' ? 'pullAct' : 'lungeAct']: true } }));
        ok = entity('RUSH').pullSuccess;
        break;
      case 'reRush':
        reset('rush');
        return doMove('close');
      case 'handoff':
        run(21, (i) => ({ QB: { yaw: 0, handoffAct: !i }, RB: forward }));
        ok = s.handoffCount === 1;
        break;
      case 'return':
        run(14, (i) => ({ RB: { yaw: 0, handoffAct: !i } }));
        ok = s.handoffCount === 2;
        break;
      case 'lateral':
        reset('run');
        run(26, (i) => ({ QB: { yaw: -1.7, lateralAct: !i }, RB: { yaw: 1.1, catchAct: !i } }));
        ok = s.ballTransferred && s.b.isLateral && s.b.car === entity('RB').i;
        break;
      case 'interceptPass':
      case 'swatPass':
        reset('block');
        run(36, () => ({ C: forward }));
        run(30, () => ({}));
        ok = flight(false, true);
        break;
      case 'int':
      case 'swat':
        run(18, (i) => ({ CB1: { ...back, [key === 'int' ? 'intAct' : 'swatAct']: !i } }));
        ok = key === 'int' ? s.out === 'INT' || s.intRet : entity('CB1').pbuCount > 0 || s.b.tipped;
        break;
      case 'mid':
      case 'goal':
        reset('pass', key === 'mid' ? 27 : 54);
        run(52, () => ({ C: forward }));
        flight();
        run(24, (i) => ({ C: { ...back, catchAct: !i } }), caught);
        run(
          100,
          () => ({ C: forward }),
          () => key === 'mid' && entity('C').y > 30 * E.YM,
        );
        ok = key === 'mid' ? caught() && entity('C').y > 30 * E.YM : s.out === 'TD';
        break;
    }
    return { ok: !!ok, frames, sim: s };
  }
  reset(
    { run: 'run', pull: 'rush', pass: 'lob', block: 'block' }[id] || 'pass',
    id === 'match' ? 27 : id === 'catch' ? 54 : 20,
  );
  return {
    doMove,
    get sim() {
      return s;
    },
    get initial() {
      return frames[0];
    },
  };
}
