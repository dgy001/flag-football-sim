// Zero-dependency LAN HTTP + RFC 6455 WebSocket server for 7v7 Flag Football Simulator v4.0 LAN
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gzip = require('util').promisify(require('zlib').gzip);
const os = require('os');
const { spawn, execFileSync } = require('child_process');
const Engine = require('./engine.js');

let PORT = Number(process.env.PORT) || 8080;
const DIR = __dirname;
const LOCAL_ONLY = process.argv.includes('--local');
const LISTEN_HOST = LOCAL_ONLY ? '127.0.0.1' : '0.0.0.0';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// ===================== CROSS-BSSID PUBLIC TUNNEL MANAGER =====================
const tunnel = { status: 'idle', publicUrl: null, provider: null, error: null, proc: null, timer: null };

function hasCmd(bin) {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    execFileSync(cmd, [bin], { stdio: 'ignore' });
    return true;
  } catch (_) {
    return false;
  }
}

function isLoopbackReq(req) {
  const ip = String(req?.socket?.remoteAddress || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function tunnelPublicInfo() {
  return {
    publicUrl: tunnel.publicUrl,
    tunnelStatus: tunnel.status,
    tunnelProvider: tunnel.provider,
    tunnelError: tunnel.error
  };
}

function stopPublicTunnel() {
  if (tunnel.timer) { clearTimeout(tunnel.timer); tunnel.timer = null; }
  if (tunnel.proc) {
    try { tunnel.proc.kill('SIGTERM'); } catch (_) {}
    tunnel.proc = null;
  }
  tunnel.status = 'idle';
  tunnel.publicUrl = null;
  tunnel.provider = null;
  tunnel.error = null;
}

function launchTunnelAttempt(candidates, idx = 0) {
  if (idx >= candidates.length) {
    tunnel.status = 'error';
    tunnel.provider = null;
    tunnel.proc = null;
    tunnel.error = '隧道建立失败：校园网可能拦截了外网 SSH (22端口) 或 cloudflared，可安装 cloudflared / Tailscale 或用手机热点联机';
    return;
  }
  const cand = candidates[idx];
  tunnel.provider = cand.name;
  tunnel.error = null;
  let settled = false;
  let child;
  try {
    child = spawn(cand.bin, cand.args, { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    launchTunnelAttempt(candidates, idx + 1);
    return;
  }
  tunnel.proc = child;

  const finishTimeout = () => {
    if (settled || tunnel.proc !== child) return;
    settled = true;
    try { child.kill('SIGTERM'); } catch (_) {}
    tunnel.proc = null;
    launchTunnelAttempt(candidates, idx + 1);
  };
  tunnel.timer = setTimeout(finishTimeout, 7000);

  const onChunk = buf => {
    if (tunnel.proc !== child) return;
    const txt = buf.toString('utf8');
    const m = txt.match(cand.re);
    if (m && !settled) {
      settled = true;
      if (tunnel.timer) { clearTimeout(tunnel.timer); tunnel.timer = null; }
      tunnel.publicUrl = m[0];
      tunnel.status = 'ready';
      tunnel.error = null;
      console.log(`   [跨BSSID/外网公网链接 (${cand.name})] 同学们可任意网络打开: ${tunnel.publicUrl}`);
    }
  };
  child.stdout?.on('data', onChunk);
  child.stderr?.on('data', onChunk);
  child.on('error', () => {
    if (tunnel.proc !== child) return;
    if (tunnel.timer) { clearTimeout(tunnel.timer); tunnel.timer = null; }
    if (!settled) {
      settled = true;
      tunnel.proc = null;
      launchTunnelAttempt(candidates, idx + 1);
    }
  });
  child.on('exit', () => {
    if (tunnel.proc !== child) return;
    if (tunnel.timer) { clearTimeout(tunnel.timer); tunnel.timer = null; }
    tunnel.proc = null;
    if (!settled) {
      settled = true;
      launchTunnelAttempt(candidates, idx + 1);
    } else if (tunnel.status === 'ready') {
      tunnel.status = 'error';
      tunnel.publicUrl = null;
      tunnel.error = '公网隧道已断开，请重新点击开启';
    }
  });
}

function startPublicTunnel() {
  if (tunnel.status === 'ready' || tunnel.status === 'starting') return tunnelPublicInfo();
  stopPublicTunnel();
  const candidates = [];
  if (hasCmd('cloudflared')) {
    candidates.push({
      name: 'cloudflared',
      bin: 'cloudflared',
      args: ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--no-autoupdate'],
      re: /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i
    });
  }
  if (hasCmd('ssh')) {
    candidates.push({
      name: 'localhost.run',
      bin: 'ssh',
      args: [
        '-T',
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=/dev/null',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ConnectTimeout=7',
        '-o', 'ExitOnForwardFailure=yes',
        '-R', `80:127.0.0.1:${PORT}`,
        'nokey@localhost.run'
      ],
      re: /https:\/\/[a-z0-9-]+\.lhr\.life/i
    });
    candidates.push({
      name: 'pinggy.io (443)',
      bin: 'ssh',
      args: [
        '-T', '-p', '443',
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=/dev/null',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ConnectTimeout=7',
        '-R', `0:127.0.0.1:${PORT}`,
        'a.pinggy.io'
      ],
      re: /https:\/\/[a-z0-9-]+\.(?:free\.pinggy\.net|pinggy-free\.link|a\.free\.pinggy\.link)/i
    });
    candidates.push({
      name: 'serveo.net',
      bin: 'ssh',
      args: [
        '-T',
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=/dev/null',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ConnectTimeout=7',
        '-o', 'ExitOnForwardFailure=yes',
        '-R', `80:127.0.0.1:${PORT}`,
        'serveo.net'
      ],
      re: /https:\/\/[a-z0-9-]+\.serveousercontent\.com/i
    });
  }
  if (!candidates.length) {
    tunnel.status = 'error';
    tunnel.error = '本机未检测到 ssh 或 cloudflared，无法自动开启公网隧道';
    return tunnelPublicInfo();
  }
  tunnel.status = 'starting';
  tunnel.publicUrl = null;
  tunnel.error = null;
  launchTunnelAttempt(candidates, 0);
  return tunnelPublicInfo();
}

process.on('exit', stopPublicTunnel);
process.on('SIGINT', () => { stopPublicTunnel(); process.exit(0); });
process.on('SIGTERM', () => { stopPublicTunnel(); process.exit(0); });

function getLanIps() {
  if (LOCAL_ONLY) return [];
  const ips = [];
  const nets = os.networkInterfaces();
  const skipIface = /^(utun|tun|tap|wg|tailscale|bridge|awdl|llw|lo)/i;
  for (const name of Object.keys(nets)) {
    if (skipIface.test(name)) continue;
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

// ===================== RFC 6455 WEBSOCKET =====================
function wsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let hdr;
  if (len < 126) {
    hdr = Buffer.allocUnsafe(2);
    hdr[0] = 0x80 | opcode;
    hdr[1] = len;
  } else if (len <= 65535) {
    hdr = Buffer.allocUnsafe(4);
    hdr[0] = 0x80 | opcode;
    hdr[1] = 126;
    hdr.writeUInt16BE(len, 2);
  } else {
    hdr = Buffer.allocUnsafe(10);
    hdr[0] = 0x80 | opcode;
    hdr[1] = 127;
    hdr.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([hdr, payloadBuf]);
}

function wsSendRaw(socket, opcode, payloadBuf) {
  if (socket && !socket.destroyed && socket.writable) socket.write(wsFrame(opcode, payloadBuf));
}

function wsSend(client, obj) {
  if (!client || !client.socket || client.socket.destroyed) return;
  wsSendRaw(client.socket, 0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
}

function attachWs(socket, onMessage, onClose) {
  let buf = Buffer.alloc(0);
  let fragChunks = [];
  let fragOp = 0;

  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0], b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;

      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        const bigLen = buf.readBigUInt64BE(2);
        if (bigLen > 16n * 1024n * 1024n) { socket.destroy(); return; }
        len = Number(bigLen);
        off = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (buf.length < off + maskLen + len) return;

      let payload = Buffer.from(buf.subarray(off + maskLen, off + maskLen + len));
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(off + maskLen + len);

      if (opcode === 0x8) {
        try { wsSendRaw(socket, 0x8, Buffer.alloc(0)); } catch (_) {}
        socket.end();
        return;
      }
      if (opcode === 0x9) {
        wsSendRaw(socket, 0xA, payload);
        continue;
      }
      if (opcode === 0xA) continue;

      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          if (opcode === 0x1) onMessage(payload.toString('utf8'));
        } else {
          fragOp = opcode;
          fragChunks = [payload];
        }
      } else if (opcode === 0x0 && fragOp) {
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks);
          const op = fragOp;
          fragOp = 0;
          fragChunks = [];
          if (op === 0x1) onMessage(full.toString('utf8'));
        }
      }
    }
  });

  socket.on('end', () => socket.end());
  socket.on('close', onClose);
  socket.on('error', () => { try { socket.destroy(); } catch (_) {} });
}

// ===================== ROOM & MATCH STATE MACHINE =====================
const rooms = new Map();

function defaultRules() {
  return {
    w: 30, ez: 12, press: true, geo: true,
    qbS: 21.6, acc: 0.84, spr: 0.75, eye: 0.18,
    rosterPreset: 'dec6',
    offStats: { s: 6.68, c: 0.62, r: 0.28 },
    defStats: { s: 9.5, c: 0.98, r: 0.08, f: 1.0 }
  };
}

function createRoom(code) {
  return {
    code,
    seats: { A: null, B: null },
    names: { A: '蓝队教练(主机)', B: '红队教练(挑战者)' },
    spectators: new Set(),
    clients: new Set(),
    mode: 'match', // 'match' | 'drill'
    playClock: 45, // 0, 30, 45, 60
    rules: defaultRules(),
    phase: 'LOBBY', // 'LOBBY' | 'PLANNING' | 'PLAYING' | 'RESULT' | 'XP_CHOICE'
    score: { A: 0, B: 0 },
    offTeam: 'A',
    los: 5,
    down: 1,
    gotMid: false,
    isXP: false,
    xpPts: 0,
    driveNum: 1,
    snapId: 0,
    clockEnd: 0,
    pendingOff: null,
    pendingDef: null,
    readyNext: { A: false, B: false },
    currentSnap: null,
    lastResult: null,
    history: []
  };
}

function getRoom(code) {
  const clean = String(code || 'LAN1').trim().toUpperCase().slice(0, 12) || 'LAN1';
  if (!rooms.has(clean)) rooms.set(clean, createRoom(clean));
  return rooms.get(clean);
}

function defTeamOf(room) {
  return room.offTeam === 'A' ? 'B' : 'A';
}

function publicState(room) {
  return {
    type: 'STATE',
    room: room.code,
    mode: room.mode,
    playClock: room.playClock,
    rules: room.rules,
    phase: room.phase,
    score: room.score,
    names: room.names,
    seatsOccupied: { A: !!room.seats.A, B: !!room.seats.B },
    spectatorCount: room.spectators.size,
    offTeam: room.offTeam,
    defTeam: defTeamOf(room),
    los: room.los,
    down: room.down,
    gotMid: room.gotMid,
    isXP: room.isXP,
    xpPts: room.xpPts,
    driveNum: room.driveNum,
    snapId: room.snapId,
    clockEnd: room.clockEnd,
    offLocked: !!room.pendingOff,
    defLocked: !!room.pendingDef,
    readyNext: room.readyNext,
    lastResult: room.lastResult,
    history: room.history
  };
}

function broadcast(room, msg) {
  for (const c of room.clients) wsSend(c, msg);
}

function broadcastState(room) {
  broadcast(room, publicState(room));
}

function startPlanningPhase(room) {
  room.phase = 'PLANNING';
  room.pendingOff = null;
  room.pendingDef = null;
  room.readyNext = { A: false, B: false };
  room.clockEnd = room.playClock > 0 ? Date.now() + room.playClock * 1000 : 0;
}

function resetMatch(room, toLobby = false) {
  room.score = { A: 0, B: 0 };
  room.offTeam = 'A';
  room.los = room.mode === 'drill' ? 20 : 5;
  room.down = 1;
  room.gotMid = false;
  room.isXP = false;
  room.xpPts = 0;
  room.driveNum = 1;
  room.snapId = 0;
  room.pendingOff = null;
  room.pendingDef = null;
  room.readyNext = { A: false, B: false };
  room.currentSnap = null;
  room.lastResult = null;
  room.history = [];
  if (toLobby) {
    room.phase = 'LOBBY';
    room.clockEnd = 0;
  } else {
    startPlanningPhase(room);
  }
}

function removeClientFromRoom(client) {
  const room = client.room;
  if (!room) return;
  room.clients.delete(client);
  room.spectators.delete(client);
  if (room.seats.A === client) room.seats.A = null;
  if (room.seats.B === client) room.seats.B = null;
  client.room = null;
  client.seat = null;
  broadcastState(room);
}

function tryRevealSnap(room) {
  if (!room.pendingOff || !room.pendingDef || room.phase !== 'PLANNING') return;
  const seed = crypto.randomInt(1, 2147483647);
  room.snapId += 1;
  room.phase = 'PLAYING';
  room.clockEnd = 0;
  const snap = {
    snapId: room.snapId,
    offTeam: room.offTeam,
    defTeam: defTeamOf(room),
    los: room.los,
    down: room.down,
    gotMid: room.gotMid,
    isXP: room.isXP,
    xpPts: room.xpPts,
    driveNum: room.driveNum,
    seed,
    rules: JSON.parse(JSON.stringify(room.rules)),
    offPlan: room.pendingOff,
    defPlan: room.pendingDef,
    result: null
  };
  room.currentSnap = snap;
  room.pendingOff = null;
  room.pendingDef = null;
  broadcast(room, { type: 'REVEAL_SNAP', snap });
  broadcastState(room);
}

function applySnapOutcome(room, msg) {
  if (room.phase !== 'PLAYING' || !room.currentSnap) return;
  if (msg.snapId !== room.currentSnap.snapId) return;

  const out = String(msg.out || 'INC');
  const yds = Number.isFinite(Number(msg.yds)) ? Number(msg.yds) : 0;
  const cYds = msg.cYds !== null && msg.cYds !== undefined && Number.isFinite(Number(msg.cYds)) ? Number(msg.cYds) : null;
  const txt = String(msg.txt || out);

  const offT = room.offTeam;
  const defT = defTeamOf(room);
  const res = { out, yds: +yds.toFixed(1), cYds: cYds !== null ? +cYds.toFixed(1) : null, txt, summary: txt };

  room.currentSnap.result = res;
  room.history.push(room.currentSnap);
  if (room.history.length > 80) room.history.shift();
  room.lastResult = res;

  if (room.mode === 'drill') {
    room.phase = 'RESULT';
    room.readyNext = { A: false, B: false };
    broadcast(room, { type: 'SNAP_RESULT', snapId: room.currentSnap.snapId, result: res });
    broadcastState(room);
    return;
  }

  // Full 7v7 match rules
  const flipPossession = () => {
    room.offTeam = defT;
    room.los = 5;
    room.down = 1;
    room.gotMid = false;
    room.isXP = false;
    room.xpPts = 0;
    room.driveNum += 1;
  };

  if (room.isXP) {
    if (out === 'TD') {
      room.score[offT] += room.xpPts;
      res.summary = `${room.names[offT]} 附加分成功！+${room.xpPts} 分`;
    } else {
      res.summary = `${room.names[offT]} 附加分未进 (${txt})`;
    }
    flipPossession();
    room.phase = 'RESULT';
  } else if (out === 'TD') {
    room.score[offT] += 6;
    res.summary = `🔥 ${room.names[offT]} 达阵 TD！+6 分（请选择 1 分或 2 分附加分）`;
    room.phase = 'XP_CHOICE';
  } else if (out === 'INT') {
    res.summary = `💥 抄截 INT！攻防转换 (${txt})`;
    flipPossession();
    room.phase = 'RESULT';
  } else if (out === 'INC') {
    room.down += 1;
    if (room.down > 4) {
      res.summary = `未传成 · 四档耗尽攻防转换！(${txt})`;
      flipPossession();
    } else {
      res.summary = `未接住 (${txt}) · 进入第 ${room.down} 档`;
    }
    room.phase = 'RESULT';
  } else {
    // FLAG, OOB, SACK, TO
    const newLos = Math.round(room.los + yds);
    if (newLos >= 60) {
      room.score[offT] += 6;
      res.summary = `🔥 ${room.names[offT]} 冲入端区达阵 TD！+6 分（请选择附加分）`;
      room.phase = 'XP_CHOICE';
    } else if (newLos <= 0) {
      room.score[defT] += 2;
      res.summary = `🛡️ 安全分 Safety！${room.names[defT]} +2 分并拿回球权`;
      flipPossession();
      room.phase = 'RESULT';
    } else if (!room.gotMid && newLos >= 30) {
      room.gotMid = true;
      room.down = 1;
      room.los = newLos;
      res.summary = `✅ 突破 30 码中线！刷新 1st Down @ ${newLos} 码 (${txt})`;
      room.phase = 'RESULT';
    } else {
      room.los = Math.max(1, newLos);
      room.down += 1;
      if (room.down > 4) {
        res.summary = `四档未推进到位，攻防转换！(${txt})`;
        flipPossession();
      } else {
        res.summary = `${txt} · 推进至 ${room.los} 码线 (第 ${room.down} 档)`;
      }
      room.phase = 'RESULT';
    }
  }

  room.readyNext = { A: false, B: false };
  broadcast(room, { type: 'SNAP_RESULT', snapId: room.currentSnap.snapId, result: res });
  broadcastState(room);
}

function handleMessage(client, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch (_) { return; }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'JOIN') {
    removeClientFromRoom(client);
    const room = getRoom(msg.room);
    client.room = room;
    client.name = String(msg.name || '').trim().slice(0, 16) || '';
    room.clients.add(client);
    if (!room.seats.A) {
      room.seats.A = client;
      client.seat = 'A';
      if (client.name) room.names.A = client.name;
    } else if (!room.seats.B) {
      room.seats.B = client;
      client.seat = 'B';
      if (client.name) room.names.B = client.name;
    } else {
      room.spectators.add(client);
      client.seat = 'spec';
    }
    wsSend(client, { type: 'WELCOME', seat: client.seat, state: publicState(room) });
    broadcastState(room);
    return;
  }

  const room = client.room;
  if (!room) return;

  if (msg.type === 'CLAIM_SEAT') {
    const target = msg.seat;
    const nm = String(msg.name || '').trim().slice(0, 16);
    if (target === 'spec') {
      if (room.seats.A === client) room.seats.A = null;
      if (room.seats.B === client) room.seats.B = null;
      room.spectators.add(client);
      client.seat = 'spec';
    } else if (target === 'A' || target === 'B') {
      if (room.seats[target] && room.seats[target] !== client) {
        wsSend(client, { type: 'ERROR', text: `座位 ${target} 已被占用` });
        return;
      }
      if (room.seats.A === client) room.seats.A = null;
      if (room.seats.B === client) room.seats.B = null;
      room.spectators.delete(client);
      room.seats[target] = client;
      client.seat = target;
      if (nm) room.names[target] = nm;
    }
    wsSend(client, { type: 'SEAT_SET', seat: client.seat });
    broadcastState(room);
    return;
  }

  if (msg.type === 'UPDATE_CONFIG') {
    if (client.seat !== 'A' && client.seat !== 'B') return;
    if (msg.mode === 'match' || msg.mode === 'drill') {
      room.mode = msg.mode;
      if (room.phase === 'LOBBY') room.los = room.mode === 'drill' ? 20 : 5;
    }
    if (msg.playClock !== undefined && [0, 30, 45, 60].includes(Number(msg.playClock))) {
      room.playClock = Number(msg.playClock);
      if (room.phase === 'PLANNING') {
        room.clockEnd = room.playClock > 0 ? Date.now() + room.playClock * 1000 : 0;
      }
    }
    if (room.mode === "match") room.speed = 1;
    if (Number.isFinite(msg.los) && room.mode === 'drill' && room.phase !== 'PLAYING') {
      room.los = Math.max(5, Math.min(54, Math.round(Number(msg.los))));
    }
    if (msg.rules && typeof msg.rules === 'object') {
      Object.assign(room.rules, msg.rules);
    }
    if (msg.names && typeof msg.names === 'object') {
      if (msg.names.A) room.names.A = String(msg.names.A).slice(0, 16);
      if (msg.names.B) room.names.B = String(msg.names.B).slice(0, 16);
    }
    broadcastState(room);
    return;
  }

  if (msg.type === 'START_MATCH') {
    if (client.seat !== 'A' && client.seat !== 'B') return;
    resetMatch(room, false);
    broadcastState(room);
    return;
  }

  if (msg.type === 'RESET_MATCH') {
    if (client.seat !== 'A' && client.seat !== 'B') return;
    resetMatch(room, !!msg.toLobby);
    broadcastState(room);
    return;
  }

  if (msg.type === 'SWAP_SIDES') {
    if (client.seat !== 'A' && client.seat !== 'B') return;
    if (room.phase === 'PLAYING') return;
    room.offTeam = defTeamOf(room);
    room.pendingOff = null;
    room.pendingDef = null;
    if (room.phase === 'PLANNING') startPlanningPhase(room);
    broadcastState(room);
    return;
  }

  if (msg.type === 'LOCK_PLAN') {
    if (room.phase !== 'PLANNING') return;
    const expectedSide = client.seat === room.offTeam ? 'off' : (client.seat === defTeamOf(room) ? 'def' : null);
    if (!expectedSide || msg.side !== expectedSide || !msg.plan) return;
    if (expectedSide === 'off') room.pendingOff = msg.plan;
    else room.pendingDef = msg.plan;

    broadcast(room, { type: 'LOCK_STATUS', offLocked: !!room.pendingOff, defLocked: !!room.pendingDef });
    tryRevealSnap(room);
    return;
  }

  if (msg.type === 'UNLOCK_PLAN') {
    if (room.phase !== 'PLANNING') return;
    const expectedSide = client.seat === room.offTeam ? 'off' : (client.seat === defTeamOf(room) ? 'def' : null);
    if (!expectedSide || msg.side !== expectedSide) return;
    if (expectedSide === 'off') room.pendingOff = null;
    else room.pendingDef = null;
    broadcast(room, { type: 'LOCK_STATUS', offLocked: !!room.pendingOff, defLocked: !!room.pendingDef });
    return;
  }

  if (msg.type === 'SNAP_DONE') {
    applySnapOutcome(room, msg);
    return;
  }

  if (msg.type === 'CHOOSE_XP') {
    if (room.phase !== 'XP_CHOICE') return;
    if (client.seat !== room.offTeam) return;
    const pts = Number(msg.pts) === 2 ? 2 : 1;
    room.isXP = true;
    room.xpPts = pts;
    room.los = pts === 2 ? 50 : 55;
    room.down = 1;
    room.gotMid = true;
    startPlanningPhase(room);
    broadcastState(room);
    return;
  }

  if (msg.type === 'READY_NEXT') {
    if (room.phase !== 'RESULT') return;
    if (client.seat !== 'A' && client.seat !== 'B') return;
    room.readyNext[client.seat] = true;
    const needA = !!room.seats.A, needB = !!room.seats.B;
    const allReady = (!needA || room.readyNext.A) && (!needB || room.readyNext.B);
    if (allReady) startPlanningPhase(room);
    broadcastState(room);
    return;
  }

  if (msg.type === 'FORCE_NEXT') {
    if (client.seat !== 'A' && client.seat !== 'B') return;
    if (room.phase === 'RESULT') {
      startPlanningPhase(room);
      broadcastState(room);
    }
  }
}

// ===================== 3D FIRST-PERSON REAL-TIME SERVER (/ws3d) =====================
const fpsRooms = new Map();

function freshDrillStats(drill) {
  const meta = Engine.DRILL_MODES?.[drill] || { reps: 0 };
  return { rep: 0, total: meta.reps || 0, wins: 0, comps: 0, ints: 0, sacks: 0, releaseSum: 0, releaseCnt: 0, scoreSum: 0 };
}

function createFpsRoom(code) {
  return {
    code,
    clients: new Map(), // client.id -> client
    hostId: null,
    huddleOpen: true,
    speed: 1, possession: 'A',
    assistTier: 1,
    blindDef: false,
    drill: 'scrimmage',
    drillStats: freshDrillStats('scrimmage'),
    mode: 'drill', // 'drill' | 'match'
    rulesMode: 'yfl', // 'yfl' | 'ifaf'
    play: 'y_cross',
    def: 'user_custom',
    rosterPreset: 'classmate',
    arGuides: true,
    los: 20,
    w: 30,
    ez: (73 / Engine.YM - Engine.FLEN) / 2, // Fit a 60-yard field and both end zones to the measured campus turf.
    customOff: null,
    customDef: null,
    customRules: null,
    score: { off: 0, def: 0 },
    down: 1,
    gotMid: false,
    isXP: false,
    xpPts: 0,
    pendingXP: false,
    phase: 'PRE_SNAP', // 'PRE_SNAP' | 'LIVE' | 'POST_PLAY'
    snapNum: 0,
    sim: null,
    inputs: {}, // slot -> input object
    lastAck: {}, // slot -> last processed input seq number
    loopTimer: null,
    replayFrames: [],
    lastReplay: null,
    lastResult: null,
    lastGrades: null,
    lastPreSnapBroadcast: 0
  };
}

function getFpsRoom(code) {
  const clean = String(code || 'FIELD1').trim().toUpperCase().slice(0, 12) || 'FIELD1';
  if (!fpsRooms.has(clean)) fpsRooms.set(clean, createFpsRoom(clean));
  return fpsRooms.get(clean);
}

function getRoomLayouts(room) {
  const offLayout = Engine.buildOffLayout({ play: room.play, customOff: room.customOff }, room.w, room.los, room.ez);
  const defLayout = Engine.buildDefLayout({ def: room.def, customDef: room.customDef }, room.w, room.los, room.ez, offLayout.tgt, offLayout.offs);
  return { offLayout, defLayout };
}

function getValidSlots(room) {
  const { offLayout, defLayout } = getRoomLayouts(room);
  return {
    off: offLayout.offs.map(o => o.id),
    def: defLayout.map(d => d.id)
  };
}

function getHumanSlotMap(room, excludeClientId = null) {
  const map = {};
  for (const c of room.clients.values()) {
    if (excludeClientId && c.id === excludeClientId) continue;
    if (c.slot && c.slot !== 'SPEC') map[c.slot] = c.name || '同学';
  }
  return map;
}

const SLOT_FAMILIES = [
  ['QB'],
  ['WR1', 'WR2', 'WR3', 'WR4', 'RB', 'C'],
  ['RUSH', 'RSH1', 'RSH2'],
  ['FS', 'SS', 'BRK1', 'BRK2'],
  ['CB1', 'CON1', 'CB2', 'CON2', 'CB3', 'NB', 'NB1', 'NB2'],
  ['ROB', 'LB1', 'LB2']
];

function resolveSlotForFormation(desired, valid, occ) {
  const allValid = new Set([...valid.off, ...valid.def]);
  if (desired === 'SPEC') return 'SPEC';
  if (desired && allValid.has(desired) && !occ[desired]) return desired;

  if (desired) {
    const fam = SLOT_FAMILIES.find(f => f.includes(desired));
    if (fam) {
      const sameFam = fam.find(s => allValid.has(s) && !occ[s]);
      if (sameFam) return sameFam;
    }
    const isOffFam = ['QB', 'WR1', 'WR2', 'WR3', 'WR4', 'RB', 'C'].includes(desired);
    const pool = isOffFam ? valid.off : valid.def;
    const sameSide = pool.find(s => !occ[s]);
    if (sameSide) return sameSide;
  }

  const preferred = ['QB', 'WR1', 'FS', 'WR2', 'RUSH', 'C', 'RB', 'CON1', 'ROB', 'WR3', 'WR4', 'CON2', 'CB1', 'CB2'];
  const allOrder = [...new Set([...preferred, ...valid.off, ...valid.def])];
  return allOrder.find(s => allValid.has(s) && !occ[s]) || 'SPEC';
}

function fpsPublicState(room) {
  const { offLayout, defLayout } = getRoomLayouts(room);
  const slots = {
    off: offLayout.offs.map(o => o.id),
    def: defLayout.map(d => d.id)
  };
  const preset = Engine.ROSTER_PRESETS[room.rosterPreset] || Engine.ROSTER_PRESETS.dec6;
  const hostClient = room.hostId ? room.clients.get(room.hostId) : null;
  return {
    type: 'FPS_STATE',
    room: room.code,
    hostId: room.hostId,
    hostName: hostClient?.name || null,
    huddleOpen: room.huddleOpen,
    speed: room.speed, possession: room.possession,
    assistTier: room.assistTier,
    blindDef: room.blindDef,
    drill: room.drill,
    drillStats: room.drillStats,
    mode: room.mode,
    rulesMode: room.rulesMode,
    play: room.play,
    def: room.def,
    rosterPreset: room.rosterPreset,
    arGuides: room.arGuides,
    los: room.los,
    w: room.w,
    ez: room.ez,
    qbS: room.sim ? room.sim.qbS : (room.customRules?.qbS ?? preset.qbS),
    customOffName: room.customOff ? (room.customOff.name || '2D定制进攻') : null,
    customDefName: room.customDef ? (room.customDef.name || '2D定制防线') : null,
    offLayout,
    defLayout,
    score: room.score,
    down: room.down,
    gotMid: room.gotMid,
    isXP: room.isXP,
    xpPts: room.xpPts,
    pendingXP: room.pendingXP,
    phase: room.phase,
    snapNum: room.snapNum,
    replayId: room.lastReplay?.id,
    slots,
    occupants: getHumanSlotMap(room),
    clientCount: room.clients.size,
    lastResult: room.lastResult,
    lastGrades: room.lastGrades
  };
}

function fpsBroadcast(room, msg, { disposable = false, clients = room.clients.values() } = {}) {
  let frame;
  for (const { socket } of clients) {
    if (socket.destroyed || !socket.writable || (disposable && socket.writableLength > 16 * 1024)) continue;
    frame ??= wsFrame(1, Buffer.from(JSON.stringify(msg)));
    socket.write(frame);
  }
}

function stopFpsLoop(room) {
  if (room.loopTimer) { clearTimeout(room.loopTimer); room.loopTimer = null; }
}

function initFpsPreSnap(room) {
  stopFpsLoop(room);
  let forceTargetSlot = null;
  if (room.drill === 'qb_read') {
    const defs = ['user_custom', 'cover2', 'cover3_match', 'double_blitz', 'bracket'];
    room.def = defs[(Math.random() * defs.length) | 0];
    room.customDef = null;
    room.blindDef = true;
    room.mode = 'drill';
  } else if (room.drill === 'look_off') {
    room.def = 'user_custom';
    room.customDef = null;
    room.mode = 'drill';
  } else if (room.drill === 'def_pursuit') {
    const plays = ['spot_bunch', 'y_cross', 'sail_trips', 'center_leak_drag', 'quick_out_smash', 'mesh', 'pa_slant'];
    room.play = plays[(Math.random() * plays.length) | 0];
    room.customOff = null;
    room.mode = 'drill';
  }

  const valid = getValidSlots(room);
  const allValid = new Set([...valid.off, ...valid.def]);
  for (const c of room.clients.values()) {
    const pref = c.preferredSlot;
    if (pref && pref !== 'SPEC' && allValid.has(pref) && c.slot !== pref) {
      const occ = getHumanSlotMap(room, c.id);
      if (!occ[pref]) {
        c.slot = pref;
        wsSend(c, { type: 'FPS_SLOT_SET', slot: c.slot, explicit: false });
        continue;
      }
    }
    if (c.slot !== 'SPEC' && !allValid.has(c.slot)) {
      const occ = getHumanSlotMap(room, c.id);
      c.slot = resolveSlotForFormation(pref || c.slot, valid, occ);
      wsSend(c, { type: 'FPS_SLOT_SET', slot: c.slot, explicit: false });
    }
  }
  const humanSlots = Object.keys(getHumanSlotMap(room));
  if (room.drill === 'wr_academy') {
    forceTargetSlot = humanSlots.find(id => valid.off.includes(id) && id !== 'QB') || null;
  }
  room.phase = 'PRE_SNAP';
  room.inputs = {};
  room.lastAck = {};
  room.replayFrames = [];
  const rulesCfg = room.customRules || {};
  room.simConfig = {
    play: room.play,
    def: room.def,
    los: room.los,
    w: room.w,
    ez: room.ez,
    customOff: room.customOff,
    customDef: room.customDef,
    useCustomAp: !!room.customOff,
    dual: !forceTargetSlot && !!room.customOff?.dual && room.customOff.type==='pass',
    sec: room.customOff?.sec,
    secT: room.customOff?.secT,
    secAp: room.customOff?.secAp,
    forceTargetSlot,
    ...(room.drill === 'wr_academy' ? {type: 'pass'} : {}),
    gotMid: room.gotMid,
    rulesMode: room.rulesMode,
    enforceNoRun: room.mode === 'match',
    liveIntReturn: room.mode === 'match',
    readCoverage: !room.customOff && (room.mode === 'match' || room.drill === 'def_pursuit'),
    ...rulesCfg,
    rosterPreset: room.rosterPreset,
    humanSlots,
    startLive: false
  };
  room.sim = Engine.createSim(room.simConfig);
  const snap = Engine.getSnapshot(room.sim);
  room.replayFrames.push(snap);
  fpsBroadcast(room, { type: 'FPS_STATE', ...fpsPublicState(room) });
  fpsBroadcast(room, { type: 'FPS_SNAP', snap, preSnap: true });
}

function applyCustomStage(room, payload = {}) {
  if (typeof payload.huddleOpen === 'boolean') room.huddleOpen = payload.huddleOpen;
  if (payload.w !== undefined) {
    const w = Number(payload.w);
    if (Number.isFinite(w)) room.w = Math.max(20, Math.min(44, Math.round(w)));
  }
  if (payload.ez !== undefined) {
    const ez = Number(payload.ez);
    if (Number.isFinite(ez)) room.ez = Math.max(8, Math.min(18, Math.round(ez)));
  }
  if (payload.los !== undefined) {
    const los = Number(payload.los);
    if (Number.isFinite(los)) room.los = Math.max(5, Math.min(54, Math.round(los)));
  }
  if (payload.mode === 'drill' || payload.mode === 'match') {
    room.mode = payload.mode;
    room.drill = 'scrimmage';
    room.blindDef = false;
    if (room.mode === 'match') room.speed = 1;
  }
  if (payload.rosterPreset && Engine.ROSTER_PRESETS[payload.rosterPreset]) room.rosterPreset = payload.rosterPreset;

  if (payload.rules === null) room.customRules = null;
  if (payload.rules && typeof payload.rules === 'object') {
    const r = payload.rules;
    const clean = {};
    if (Number.isFinite(Number(r.qbS))) clean.qbS = Math.max(13.5, Math.min(26, Number(r.qbS)));
    if (Number.isFinite(Number(r.acc))) clean.acc = Math.max(0.35, Math.min(0.98, Number(r.acc)));
    if (Number.isFinite(Number(r.spr))) clean.spr = Math.max(0, Math.min(2.5, Number(r.spr)));
    if (Number.isFinite(Number(r.eye))) clean.eye = Math.max(0, Math.min(0.6, Number(r.eye)));
    if (typeof r.press === 'boolean') clean.press = r.press;
    if (typeof r.geo === 'boolean') clean.geo = r.geo;
    room.customRules = Object.keys(clean).length ? clean : null;
  }

  if (payload.offPlan && Array.isArray(payload.offPlan.players)) {
    room.customOff = payload.offPlan;
    if (payload.offPlan.play && Engine.PLAY_NAMES[payload.offPlan.play]) room.play = payload.offPlan.play;
  } else if (payload.offPlan === null) {
    room.customOff = null;
  }

  if (payload.defPlan && Array.isArray(payload.defPlan.players)) {
    room.customDef = payload.defPlan;
    if (payload.defPlan.def && Engine.DEF_NAMES[payload.defPlan.def]) room.def = payload.defPlan.def;
  } else if (payload.defPlan === null) {
    room.customDef = null;
  }

  initFpsPreSnap(room);
}

function swapSides(room) {
  const valid = getValidSlots(room);
  let oi = 0, di = 0;
  for (const c of room.clients.values()) {
    if (valid.off.includes(c.slot)) c.slot = valid.def[di++];
    else if (valid.def.includes(c.slot)) c.slot = valid.off[oi++];
    else continue;
    // Keep the new side on the following pre-snap formation reconciliation.
    c.preferredSlot = c.slot;
    wsSend(c, { type: 'FPS_SLOT_SET', slot: c.slot, explicit: false });
  }
}

function finishFpsSnap(room) {
  stopFpsLoop(room);
  const s = room.sim;
  const res = { out: s.out, yds: +s.yds.toFixed(1), cYds: s.cYds !== null ? +s.cYds.toFixed(1) : null, txt: s.txt, summary: s.txt };
  const grades = Engine.computeGrades(s);
  res.caughtBy = s.caughtBy || null;
  res.target = s.passTarget || null;
  res.duration = +s.t.toFixed(2);
  res.failure = s.failType;
  res.snap = room.snapNum;
  res.start = room.start;

  if (room.mode === 'match') {
    const resetDrive = () => {
      const tmp = room.score.off;
      room.score.off = room.score.def;
      room.score.def = tmp;
      room.possession = room.possession === 'A' ? 'B' : 'A';
      swapSides(room);
      room.los = 5; room.down = 1; room.gotMid = false; room.isXP = false; room.xpPts = 0;
    };

    if (s.out === 'PEN_DEF') {
      const adv = s.penYds || 5;
      const newLos = Math.min(59, Math.round(room.los + adv));
      if (!room.gotMid && newLos >= 30) {
        room.gotMid = true; room.down = 1; room.los = newLos;
        res.summary = `🚩 防守犯规 +${adv}码过中线！刷新 1st Down @ ${newLos}码 (${s.txt})`;
      } else {
        room.los = newLos;
        res.summary = `🚩 防守犯规 +${adv}码不减档 · 保持第 ${room.down} 档 @ ${room.los}码 (${s.txt})`;
      }
    } else if (s.out === 'PEN_OFF') {
      const pen = s.penYds || -5;
      room.los = Math.max(1, Math.round(room.los + pen));
      if (s.penLossDown) room.down += 1;
      if (room.down > 4) {
        res.summary = `🚩 进攻犯规罚没四档，攻防转换！(${s.txt})`;
        resetDrive();
      } else {
        res.summary = `🚩 进攻犯规退至 ${room.los} 码线 (第 ${room.down} 档 · ${s.txt})`;
      }
    } else if (room.isXP) {
      if (s.out === 'TD') { room.score.off += room.xpPts; res.summary = `🔥 附加分成功！+${room.xpPts} 分`; }
      else { res.summary = `附加分未进 (${s.txt})`; }
      resetDrive();
      room.pendingXP = false;
    } else if (s.out === 'TD') {
      room.score.off += 6;
      room.pendingXP = true;
      res.summary = `🔥 达阵 TD！+6 分（请选择 1 分或 2 分附加分）`;
    } else if (s.out === 'PICK6') {
      room.score.def += 6;
      res.summary = `🔥 防守抄截回攻达阵 PICK-SIX！防守方 +6 分`;
      resetDrive();
    } else if (s.out === 'INT') {
      res.summary = `💥 抄截 INT！攻防转换 (${s.txt})`;
      resetDrive();
    } else if (s.out === 'INC') {
      room.down += 1;
      if (room.down > 4) { res.summary = `未传成 · 四档耗尽攻防转换！`; resetDrive(); }
      else res.summary = `未接住 (${s.txt}) · 下一档第 ${room.down} 档`;
    } else {
      const newLos = Math.round(room.los + s.yds);
      if (newLos >= 60) {
        room.score.off += 6; room.pendingXP = true;
        res.summary = `🔥 冲入端区达阵 TD！+6 分`;
      } else if (newLos <= 0) {
        room.score.def += 2;
        res.summary = `🛡️ 安全分 Safety！防守方 +2 分并拿回球权`;
        resetDrive();
      } else if (!room.gotMid && newLos >= 30) {
        room.gotMid = true; room.down = 1; room.los = newLos;
        res.summary = `✅ 突破 30 码中线！刷新 1st Down @ ${newLos} 码 (${s.txt})`;
      } else {
        room.los = Math.max(1, newLos); room.down += 1;
        if (room.down > 4) { res.summary = `四档未推进到位，攻防转换！(${s.txt})`; resetDrive(); }
        else res.summary = `${s.txt} · 推进至 ${room.los} 码线 (第 ${room.down} 档)`;
      }
    }
  }

  if (room.drill !== 'scrimmage') {
    const ds = room.drillStats;
    if (ds.total > 0 && ds.rep >= ds.total) Object.assign(ds, freshDrillStats(room.drill));
    ds.rep += 1;
    const isComp = s.cYds !== null && s.throwTime !== null;
    if (isComp) ds.comps += 1;
    if (s.out === 'INT') ds.ints += 1;
    if (s.out === 'SACK') ds.sacks += 1;
    if (s.throwTime !== null) { ds.releaseSum += s.throwTime; ds.releaseCnt += 1; }
    const won = res.passed = Engine.drillPassed(room.drill, s);
    if (won) ds.wins += 1;
    const pScores = Object.values(grades.players || {}).map(p => p.score || 75);
    if (pScores.length) ds.scoreSum += pScores.reduce((a, b) => a + b, 0) / pScores.length;
  }

  room.phase = 'POST_PLAY';
  room.lastResult = res;
  room.lastGrades = grades;
  res.canCompare = !!room.decision?.inputs.length && s.throwTime !== null;
  room.lastReplay = { id: crypto.randomUUID(), frames: room.replayFrames, decision: res.canCompare ? room.decision : null };
  room.decision = null;
  const end = { type: 'FPS_PLAY_END', result: res, grades, state: fpsPublicState(room) };
  const current = [], legacy = [];
  for (const c of room.clients.values()) (c.fetchReplay ? current : legacy).push(c);
  fpsBroadcast(room, end, { clients: current });
  fpsBroadcast(room, { ...end, replayFrames: room.replayFrames }, { clients: legacy });
}

// Browsers in the lobby reserve a position but let the AI play it until entry.
function activeSlots(room) {
  return new Set([...room.clients.values()].filter(c => c.onField && c.slot !== 'SPEC').map(c => c.slot));
}

function startFpsLive(room) {
  if (room.phase !== 'PRE_SNAP' || !room.sim) return;
  room.huddleOpen = false;
  room.phase = 'LIVE';
  room.snapNum += 1;
  room.sim.phase = 'LIVE';
  const {offLayout, defLayout, slots} = fpsPublicState(room);
  room.start = {
    los: room.los, w: room.w, ez: room.ez, offLayout, defLayout, slots, play: room.play, def: room.def,
    drill: room.drill, mode: room.mode, down: room.down, possession: room.possession, speed: room.speed
  };
  room.sim.humanSet = activeSlots(room);
  // Reproduce solo QB decisions with the same seed and the exact input on every
  // engine tick. Never put names, tokens, or other teammates' inputs into a trial.
  room.decision = room.sim.humanSet.size === 1 && room.sim.humanSet.has('QB') && room.sim.type === 'pass'
    ? { config: { ...room.simConfig, seed: room.sim.seed }, inputs: [] } : null;
  room.replayFrames[0] = Engine.getSnapshot(room.sim);
  if (room.drill === 'wr_academy') {
    const target = room.sim.ents.find(e => e.io && e.id !== 'QB' && room.sim.humanSet.has(e.id));
    if (target) room.sim.tgI = target.i;
  }
  fpsBroadcast(room, fpsPublicState(room));

  scheduleFpsLoop(room);
}

function scheduleFpsLoop(room) {
  if (room.loopTimer || room.phase !== 'LIVE' || !room.sim || !room.clients.size) return;
  const tickMs = Engine.DT * 1000 / room.speed;
  let nextTickAt = Date.now() + tickMs;

  const stepTick = () => {
    if (!room.sim || room.phase !== 'LIVE') { stopFpsLoop(room); return; }
    if (room.decision && room.sim.throwTime === null) {
      const qb = room.inputs.QB;
      if (room.sim.b.car !== room.sim.qbI || qb?.handoffAct || qb?.lateralAct) room.decision = null;
      else room.decision.inputs.push(qb ? {
        fwd: qb.fwd, right: qb.right, yaw: qb.yaw, lookYaw: qb.lookYaw, pitch: qb.pitch,
        sprint: qb.sprint, crouch: qb.crouch, cut: qb.cut, fakeAct: qb.fakeAct,
        juke: qb.juke, jumpAct: qb.jumpAct, spinAct: qb.spinAct, diveAct: qb.diveAct
      } : null);
    }
    Engine.stepSim(room.sim, room.inputs);
    for (const k of Object.keys(room.inputs)) {
      const inp = room.inputs[k];
      if (!inp) continue;
      if (typeof inp.seq === 'number') room.lastAck[k] = inp.seq;
      inp.cut = false; inp.juke = false; inp.spinAct = false; inp.diveAct = false; inp.lungeAct = false;
      inp.catchAct = false; inp.swatAct = false; inp.intAct = false; inp.pullAct = false;
      inp.jumpAct = false; inp.fakeAct = false; inp.handoffAct = false;
      inp.jabAct = false; inp.lateralAct = false;
      inp.throwRel = null; inp.quickTgt = null; inp.throwTarget = null; inp.throwPoint = null;
    }
    const snap = Engine.getSnapshot(room.sim);
    const prior = room.replayFrames[room.replayFrames.length - 1];
    room.replayFrames.push(snap);
    const possessionChanged = snap.b[0] !== prior.b[0] || snap.b[1] !== prior.b[1];
    if (room.sim.done || possessionChanged || (room.replayFrames.length - 1) % 2 === 0) {
      fpsBroadcast(room, { type: 'FPS_SNAP', snap, ack: room.lastAck }, { disposable: !room.sim.done && !possessionChanged });
    }
    if (room.sim.done) { finishFpsSnap(room); return; }
    nextTickAt += tickMs;
    const now = Date.now();
    if (nextTickAt < now - tickMs * 2) nextTickAt = now + tickMs;
    room.loopTimer = setTimeout(stepTick, Math.max(1, nextTickAt - now));
  };

  room.loopTimer = setTimeout(stepTick, tickMs);
}

function refreshFpsControls(room, releasedSlot) {
  if (!room.sim) return;
  const slots = activeSlots(room);
  room.sim.humanSet = slots;
  if (room.phase === 'LIVE' && (!slots.has('QB') || slots.size > 1)) room.decision = null;
  if (releasedSlot && !slots.has(releasedSlot)) {
    delete room.inputs[releasedSlot];
    delete room.lastAck[releasedSlot];
  }
}

function removeFpsClient(client) {
  const room = client.fpsRoom;
  if (!room) return;
  room.clients.delete(client.id);
  client.fpsRoom = null;
  if (room.hostId === client.id) {
    const nextHost = room.clients.values().next().value;
    room.hostId = nextHost ? nextHost.id : null;
  }
  refreshFpsControls(room, client.slot);
  if (room.clients.size === 0) {
    stopFpsLoop(room);
    room.cleanup = setTimeout(() => {
      if (!room.clients.size) fpsRooms.delete(room.code);
    }, 30 * 60 * 1000);
    room.cleanup.unref();
  }
  else fpsBroadcast(room, fpsPublicState(room));
}

function handleFpsMessage(client, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch (_) { return; }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'JOIN') {
    removeFpsClient(client);
    const room = getFpsRoom(msg.room);
    clearTimeout(room.cleanup);
    client.fpsRoom = room;
    client.name = String(msg.name || '').trim().slice(0, 14) || ('同学' + (room.clients.size + 1));
    const tok = String(msg.clientToken || '').trim().slice(0, 48);
    client.token = tok;
    client.fetchReplay = msg.fetchReplay === true;
    client.onField = msg.onField !== false;
    if (tok) {
      for (const old of [...room.clients.values()]) {
        if (old.token === tok && old.id !== client.id) {
          removeFpsClient(old);
          const reason = Buffer.alloc(2);
          reason.writeUInt16BE(4001);
          old.socket.end(wsFrame(8, reason)); // The displaced tab should not reconnect over its replacement.
        }
      }
    }
    const occ = getHumanSlotMap(room);
    const valid = getValidSlots(room);
    const pref = msg.preferredSlot ? String(msg.preferredSlot).trim() : '';
    client.preferredSlot = pref;
    client.slot = resolveSlotForFormation(pref, valid, occ);
    room.clients.set(client.id, client);
    if (!room.hostId || !room.clients.has(room.hostId)) room.hostId = client.id;
    if (!room.sim) initFpsPreSnap(room);
    else refreshFpsControls(room);

    wsSend(client, {
      type: 'FPS_WELCOME',
      clientId: client.id,
      slot: client.slot,
      state: fpsPublicState(room),
      snap: room.sim ? Engine.getSnapshot(room.sim) : null
    });
    fpsBroadcast(room, fpsPublicState(room));
    scheduleFpsLoop(room);
    return;
  }

  const room = client.fpsRoom;
  if (!room) return;

  if (msg.type === 'PRESENCE') {
    client.onField = !!msg.onField;
    refreshFpsControls(room, client.slot);
    return;
  }
  if (msg.type === 'CLAIM_SLOT') {
    const previousSlot = client.slot;
    const slot = String(msg.slot || 'SPEC');
    if (msg.name) client.name = String(msg.name).trim().slice(0, 14) || client.name;
    if (slot === 'SPEC') {
      client.slot = 'SPEC';
      client.preferredSlot = 'SPEC';
    } else {
      const valid = getValidSlots(room);
      if (!valid.off.includes(slot) && !valid.def.includes(slot)) return;
      const occ = getHumanSlotMap(room);
      if (occ[slot] && client.slot !== slot) {
        wsSend(client, { type: 'FPS_ERROR', text: `位置 ${slot} 已被 ${occ[slot]} 占用` });
        return;
      }
      client.slot = slot;
      client.preferredSlot = slot;
    }
    refreshFpsControls(room, previousSlot);
    wsSend(client, { type: 'FPS_SLOT_SET', slot: client.slot, explicit: true });
    fpsBroadcast(room, fpsPublicState(room));
    return;
  }

  if (msg.type === 'CLAIM_HOST') {
    room.hostId = client.id;
    fpsBroadcast(room, fpsPublicState(room));
    return;
  }

  if (msg.type === 'ENTER_3D') {
    client.onField = true;
    refreshFpsControls(room);
    if (room.phase === 'LIVE') return;
    room.huddleOpen = false;
    fpsBroadcast(room, fpsPublicState(room));
    return;
  }

  if (msg.type === 'OPEN_HUDDLE') {
    if (room.phase === 'LIVE' || room.pendingXP) return;
    room.huddleOpen = true;
    if (room.phase === 'PRE_SNAP') fpsBroadcast(room, fpsPublicState(room));
    else initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'RESET_DRILL') {
    if (room.phase === 'LIVE') return;
    room.drillStats = freshDrillStats(room.drill);
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'CONFIG') {
    if (room.phase === 'LIVE' || room.pendingXP) return;
    if ([0.5, 0.75, 1].includes(msg.speed)) room.speed = msg.speed;
    if (msg.play && Engine.PLAY_NAMES[msg.play]) { room.play = msg.play; room.customOff = null; }
    if (msg.def && Engine.DEF_NAMES[msg.def]) { room.def = msg.def; room.customDef = null; }
    if (msg.rosterPreset && Engine.ROSTER_PRESETS[msg.rosterPreset]) room.rosterPreset = msg.rosterPreset;
    if (typeof msg.arGuides === 'boolean') room.arGuides = msg.arGuides;
    if (msg.assistTier === 1 || msg.assistTier === 2 || msg.assistTier === 3) {
      room.assistTier = msg.assistTier;
      room.arGuides = (msg.assistTier !== 3);
    }
    if (typeof msg.blindDef === 'boolean') room.blindDef = msg.blindDef;
    if (msg.drill && Engine.DRILL_MODES[msg.drill]) {
      room.drill = msg.drill;
      room.drillStats = freshDrillStats(msg.drill);
      if (msg.drill !== 'qb_read') room.blindDef = false;
      if (msg.drill !== 'scrimmage') room.mode = 'drill';
    }
    if (msg.mode === 'drill' || msg.mode === 'match') {
      if (msg.mode === 'match') {
        room.drill = 'scrimmage';
        room.blindDef = false;
        room.speed = 1;
      }
      if (room.mode !== msg.mode) {
        room.score = { off: 0, def: 0 };
        room.possession = 'A';
      }
      room.mode = msg.mode;
      room.los = room.mode === 'drill' ? 20 : 5;
      room.down = 1; room.gotMid = false; room.isXP = false; room.pendingXP = false;
    }
    if (msg.rulesMode === 'yfl' || msg.rulesMode === 'ifaf') {
      room.rulesMode = msg.rulesMode;
    }
    if (room.mode === "match") room.speed = 1;
    if (Number.isFinite(msg.los) && room.mode === 'drill') {
      room.los = Math.max(5, Math.min(54, Math.round(Number(msg.los))));
    }
    if (typeof msg.huddleOpen === 'boolean') room.huddleOpen = msg.huddleOpen;
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'SET_CUSTOM_PLAY') {
    if (room.phase === 'LIVE' || room.pendingXP) return;
    applyCustomStage(room, msg.keepHuddle ? { ...msg, huddleOpen: room.huddleOpen } : msg);
    return;
  }

  if (msg.type === 'START_SNAP' || msg.type === 'NEXT_SNAP') {
    if (room.phase === 'LIVE' || (msg.type === 'NEXT_SNAP' && room.phase !== 'POST_PLAY')) return;
    if (room.pendingXP) {
      const pts = Number(msg.xpPts) === 2 ? 2 : 1;
      room.isXP = true; room.xpPts = pts; room.los = pts === 2 ? 50 : 55;
      room.down = 1; room.gotMid = true; room.pendingXP = false;
    }
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'CHOOSE_XP') {
    if (room.phase !== 'POST_PLAY' || !room.pendingXP) return;
    const pts = Number(msg.pts) === 2 ? 2 : 1;
    room.isXP = true; room.xpPts = pts; room.los = pts === 2 ? 50 : 55;
    room.down = 1; room.gotMid = true; room.pendingXP = false;
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'SWAP_TEAMS') {
    if (room.phase === 'LIVE') return;
    swapSides(room);
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'RESET_MATCH') {
    if (room.phase === 'LIVE') return;
    room.possession = 'A';
    room.score = { off: 0, def: 0 };
    room.down = 1; room.gotMid = false; room.isXP = false; room.xpPts = 0; room.pendingXP = false;
    room.los = room.mode === 'drill' ? 20 : 5;
    room.lastResult = null; room.lastGrades = null; room.lastReplay = null;
    initFpsPreSnap(room);
    return;
  }

  if (msg.type === 'HIKE') {
    client.onField = true;
    if (room.phase === 'PRE_SNAP') startFpsLive(room);
    return;
  }

  if (msg.type === 'INPUT') {
    if (!client.slot || client.slot === 'SPEC') return;
    const prev = room.inputs[client.slot] || {};
    const nxt = {
      seq: Number.isFinite(Number(msg.seq)) ? Number(msg.seq) : (prev.seq || 0),
      fwd: Number(msg.fwd) || 0,
      right: Number(msg.right) || 0,
      yaw: typeof msg.yaw === 'number' ? msg.yaw : (prev.yaw ?? 0),
      lookYaw: typeof msg.lookYaw === 'number' ? msg.lookYaw : (typeof msg.yaw === 'number' ? msg.yaw : (prev.lookYaw ?? prev.yaw ?? 0)),
      pitch: typeof msg.pitch === 'number' ? msg.pitch : (prev.pitch ?? 0),
      sprint: !!msg.sprint,
      crouch: !!msg.crouch,
      cut: prev.cut || !!msg.cut,
      juke: prev.juke || !!msg.juke,
      spinAct: prev.spinAct || !!msg.spinAct,
      diveAct: prev.diveAct || !!msg.diveAct,
      lungeAct: prev.lungeAct || !!msg.lungeAct,
      catchAct: prev.catchAct || !!msg.catchAct,
      swatAct: prev.swatAct || !!msg.swatAct,
      intAct: prev.intAct || !!msg.intAct,
      pullAct: prev.pullAct || !!msg.pullAct,
      jumpAct: prev.jumpAct || !!msg.jumpAct,
      fakeAct: prev.fakeAct || !!msg.fakeAct,
      handoffAct: prev.handoffAct || !!msg.handoffAct,
      jabAct: prev.jabAct || !!msg.jabAct,
      lateralAct: prev.lateralAct || !!msg.lateralAct,
      throwRel: msg.throwRel || prev.throwRel || null,
      throwTarget: msg.throwTarget || prev.throwTarget || null,
      throwPoint: msg.throwPoint || prev.throwPoint || null,
      quickTgt: msg.quickTgt || prev.quickTgt || null,
      quickLoft: msg.quickTgt ? !!msg.quickLoft : !!prev.quickLoft
    };
    room.inputs[client.slot] = nxt;
    // Throttle PRE_SNAP head-look rebroadcasts so clients see QB/WR turns smoothly without WS flooding
    if (room.phase === 'PRE_SNAP' && room.sim) {
      const ent = room.sim.ents.find(e => e.id === client.slot);
      if (ent) {
        const dyaw = Math.abs(ent.yaw - nxt.yaw) + Math.abs((ent.lookYaw ?? ent.yaw) - nxt.lookYaw);
        ent.yaw = nxt.yaw; ent.lookYaw = nxt.lookYaw; ent.pitch = nxt.pitch;
        const now = Date.now();
        if (dyaw > 0.03 && now - room.lastPreSnapBroadcast >= 66) {
          room.lastPreSnapBroadcast = now;
          fpsBroadcast(room, { type: 'FPS_SNAP', snap: Engine.getSnapshot(room.sim), preSnap: true });
        }
      }
    }
  }
}

// ===================== HTTP SERVER =====================
const compressedAssets = new Map();
function acceptsGzip(req) {
  return (req.headers['accept-encoding'] || '').split(',').some(token => {
    const [name, weight = 'q=1'] = token.trim().toLowerCase().split(/\s*;\s*/);
    return name === 'gzip' && Number(weight.slice(2)) > 0;
  });
}
const server = http.createServer((req, res) => {
  const fullUrl = new URL(req.url || '/', 'http://localhost');
  const urlPath = fullUrl.pathname;
  if (urlPath === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ips: getLanIps(), port: PORT, localOnly: LOCAL_ONLY, campusModel: 'yungu', ...tunnelPublicInfo(), isLocalHost: isLoopbackReq(req) }));
    return;
  }
  if (urlPath === '/api/tunnel/start' && req.method === 'POST') {
    if (!isLoopbackReq(req)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: '仅房主本机允许开启公网隧道' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, ...startPublicTunnel() }));
    return;
  }
  if (urlPath === '/api/tunnel/stop' && req.method === 'POST') {
    if (!isLoopbackReq(req)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: '仅房主本机允许关闭公网隧道' }));
      return;
    }
    stopPublicTunnel();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, ...tunnelPublicInfo() }));
    return;
  }
  if (urlPath === '/api/3d/replay' && req.method === 'GET') {
    const replay = fpsRooms.get(fullUrl.searchParams.get('room'))?.lastReplay;
    if (!replay || replay.id !== fullUrl.searchParams.get('id')) {
      res.writeHead(404).end();
      return;
    }
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=3600', Vary: 'Accept-Encoding' };
    if (fullUrl.searchParams.get('trial') === '1') {
      res.writeHead(200, headers).end(JSON.stringify(replay.decision));
      return;
    }
    if (!acceptsGzip(req)) {
      res.writeHead(200, headers).end(JSON.stringify(replay.frames));
      return;
    }
    // Browsers requesting the same film share the compression work and result.
    replay.compressed ??= gzip(JSON.stringify(replay.frames));
    replay.compressed.then(data => res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }).end(data),
      () => { replay.compressed = null; res.writeHead(500).end(); });
    return;
  }
  if (urlPath === '/api/3d/room' && req.method === 'GET') {
    const r = getFpsRoom(fullUrl.searchParams.get('room') || 'FIELD1');
    const { offLayout, defLayout } = getRoomLayouts(r);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      room: r.code, phase: r.phase, clientCount: r.clients.size, occupants: getHumanSlotMap(r),
      los: r.los, w: r.w, ez: r.ez, mode: r.mode, down: r.down, gotMid: r.gotMid,
      score: r.score, play: r.play, def: r.def, rosterPreset: r.rosterPreset,
      customOff: r.customOff, customDef: r.customDef, customRules: r.customRules,
      customOffName: r.customOff ? (r.customOff.name || '2D定制进攻') : null,
      customDefName: r.customDef ? (r.customDef.name || '2D定制防线') : null,
      slots: { off: offLayout.offs.map(o => o.id), def: defLayout.map(d => d.id) },
      offLayout, defLayout
    }));
    return;
  }
  if (urlPath === '/api/3d/stage' && req.method === 'POST') {
    let body = '';
    let tooBig = false;
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 262144) { tooBig = true; req.destroy(); }
    });
    req.on('end', () => {
      if (tooBig) return;
      try {
        const payload = JSON.parse(body || '{}');
        const r = getFpsRoom(payload.room || 'FIELD1');
        if (r.phase === 'LIVE' || r.pendingXP) {
          res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: '当前回合正在进行中，无法覆盖布阵' }));
          return;
        }
        if (typeof payload.huddleOpen !== 'boolean') payload.huddleOpen = false;
        applyCustomStage(r, payload);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, room: r.code, los: r.los }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }
  const fileMap = {
    '/': { file: 'arena.html', type: 'text/html; charset=utf-8' },
    '/3d': { file: 'arena.html', type: 'text/html; charset=utf-8' },
    '/3d.html': { file: 'arena.html', type: 'text/html; charset=utf-8' },
    '/arena.html': { file: 'arena.html', type: 'text/html; charset=utf-8' },
    '/lab': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/2d': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/dd_v3.1.html': { file: 'dd_v3.1.html', type: 'text/html; charset=utf-8' },
    '/engine.js': { file: 'engine.js', type: 'application/javascript; charset=utf-8' },
    '/js/models.js': { file: 'js/models.js', type: 'application/javascript; charset=utf-8' },
    '/js/huddle2d.js': { file: 'js/huddle2d.js', type: 'application/javascript; charset=utf-8' },
    '/arena.css': { file: 'arena.css', type: 'text/css; charset=utf-8' },
    '/js/analysis.js': { file: 'js/analysis.js', type: 'application/javascript; charset=utf-8' },
    '/js/scan-worker.js': { file: 'js/scan-worker.js', type: 'application/javascript; charset=utf-8' },
    '/js/field-ui.js': { file: 'js/field-ui.js', type: 'application/javascript; charset=utf-8' },
    '/js/twelve.js': { file: 'js/twelve.js', type: 'application/javascript; charset=utf-8' },
    '/js/arena.js': { file: 'js/arena.js', type: 'application/javascript; charset=utf-8' },
    '/vendor/GLTFLoader.js': {file:'vendor/GLTFLoader.js',type:'application/javascript; charset=utf-8'},
    '/assets/CREDITS.txt': { file: 'assets/CREDITS.txt', type: 'text/plain; charset=utf-8' },
    '/assets/campus.glb': { file: 'assets/campus.glb', type: 'model/gltf-binary' },
    '/assets/face.webp': { file: 'assets/face.webp', type: 'image/webp' },
    '/assets/football-grain.webp': { file: 'assets/football-grain.webp', type: 'image/webp' },
    '/assets/football.webp': { file: 'assets/football.webp', type: 'image/webp' },
    '/assets/glove.json': { file: 'assets/glove.json', type: 'application/json' },
    '/assets/head.json': { file: 'assets/head.json', type: 'application/json' },
    '/assets/sky.webp': { file: 'assets/sky.webp', type: 'image/webp' },
    '/assets/turf-normal.webp': { file: 'assets/turf-normal.webp', type: 'image/webp' },
    '/assets/turf.webp': { file: 'assets/turf.webp', type: 'image/webp' },
    '/vendor/three.module.min.js': { file: 'vendor/three.module.min.js', type: 'application/javascript; charset=utf-8' }
  };
  const entry = fileMap[urlPath];
  if (!entry) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const fpath = path.join(DIR, entry.file);
  fs.stat(fpath, async (err, stat) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Failed to read ' + entry.file);
      return;
    }
    const etag = 'W/"' + stat.size + '-' + stat.mtimeMs + '"';
    const headers = { 'Content-Type': entry.type, 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return;
    }
    if (stat.size >= 32768 && /\.(js|json|html|glb)$/.test(entry.file) && acceptsGzip(req)) {
      let cached = compressedAssets.get(fpath);
      if (cached?.etag !== etag) {
        const data = fs.promises.readFile(fpath).then(raw => gzip(raw, { level: 3 }));
        cached = { etag, data };
        compressedAssets.set(fpath, cached);
      }
      try {
        const data = await cached.data;
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': data.length });
        res.end(req.method === 'HEAD' ? undefined : data);
        return;
      } catch {
        if (compressedAssets.get(fpath) === cached) compressedAssets.delete(fpath);
      }
    }
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(fpath);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
});

server.on('upgrade', (req, socket) => {
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  const key = req.headers['sec-websocket-key'];
  if (upgrade !== 'websocket' || !key) {
    socket.destroy();
    return;
  }
  socket.setNoDelay(true);
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/ws3d') {
    const client = { id: crypto.randomUUID(), socket, fpsRoom: null, slot: 'SPEC', preferredSlot: '', token: '', name: '' };
    attachWs(socket, raw => handleFpsMessage(client, raw), () => removeFpsClient(client));
  } else {
    const client = { id: crypto.randomUUID(), socket, room: null, seat: null, name: '' };
    attachWs(socket, raw => handleMessage(client, raw), () => removeClientFromRoom(client));
  }
});

// An operator can move an interrupted match to a new listener at its line of scrimmage.
if (process.env.FLAG_MATCH_SAVE) {
  const save = JSON.parse(fs.readFileSync(process.env.FLAG_MATCH_SAVE, 'utf8'));
  const room = getFpsRoom(save.room);
  const fields = ['assistTier', 'blindDef', 'drill', 'drillStats', 'mode', 'rulesMode', 'play', 'def',
    'rosterPreset', 'arGuides', 'los', 'w', 'ez', 'score', 'down', 'gotMid', 'isXP', 'xpPts',
    'pendingXP', 'snapNum', 'lastResult', 'lastGrades', 'customOff', 'customDef', 'customRules'];
  for (const key of fields) if (Object.hasOwn(save, key)) room[key] = save[key];
  initFpsPreSnap(room);
}

server.on('error', err => {
  if (err.code === 'EADDRINUSE' && !process.env.PORT && PORT < 8090) {
    PORT++;
    server.listen(PORT, LISTEN_HOST);
    return;
  }
  throw err;
});
server.listen(PORT, LISTEN_HOST, () => {
  const ips = getLanIps();
  if (process.argv.includes('--open') && process.platform==='darwin') {
    const browser=spawn('open', ['http://localhost:'+PORT+'/'],{stdio:'ignore',detached:true});
    browser.on('error',()=>console.log('请手动打开终端显示的地址'));
    browser.unref();
  }
  if(LOCAL_ONLY) {
    console.log('云谷腰旗 · 仅本机训练   http://localhost:'+PORT+'/');
    console.log('按 Ctrl+C 停止服务。联机请使用 start_lan.command。');
    return;
  }
  console.log('\n🏈 7v7 腰旗橄榄球 3D 第一人称训练馆已启动 (支持离线局域网 + 跨BSSID公网隧道)');
  console.log(`   [3D 第一人称训练与对战主入口] 本机: http://localhost:${PORT}`);
  for (const ip of ips) console.log(`   [3D 第一人称训练与对战主入口] 同网段同学: http://${ip}:${PORT}`);
  console.log(`   [2D 蒙特卡洛数据分析实验室]   本机: http://localhost:${PORT}/lab`);
  for (const ip of ips) console.log(`   [2D 蒙特卡洛数据分析实验室]   同网段同学: http://${ip}:${PORT}/lab`);
  if (!ips.length) console.log('   未检测到局域网 IP，可使用跨BSSID公网隧道模式');
  if (process.argv.includes('--public') || process.env.PUBLIC_TUNNEL === '1') {
    console.log('   正在自动建立跨BSSID/外网公网 HTTPS+WSS 隧道...');
    startPublicTunnel();
  } else {
    console.log('   💡 跨路由器/不同BSSID同学可点击界面内 "🌐 开启跨BSSID/外网联机链接" 或运行 node server.js --public');
  }
  console.log('   按 Ctrl+C 停止服务器\n');
});
