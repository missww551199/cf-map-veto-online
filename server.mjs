/* =========================================================
   CF MAP VETO · online room server
   Zero dependencies. Node >= 18.
   - Server-authoritative game state
   - Per-seat secret tokens
   - Server-Sent Events for live updates
   - Rooms live in memory and expire when abandoned
   ========================================================= */

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  MAP_IDS,
  PHASES,
  RPS_MOVES,
  TEAM_IDS,
  actorForPhase,
  countPhaseActions,
  mapsFromHistory,
  otherTeam,
  resolveRps,
} from './game-rules.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 8 * 1024;
const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_TTL_MS = 6 * 60 * 60 * 1000;
const HEARTBEAT_MS = 15 * 1000;
const MAX_ROOMS = 10000;
const CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** @type {Map<string, any>} */
const rooms = new Map();
/** @type {Map<string, {red: Set<any>, blue: Set<any>}>} */
const clients = new Map();

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* =========================================================
   Generic helpers
   ========================================================= */

function now() {
  return Date.now();
}

function createCode() {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function createToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function safeTokenEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function cleanCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function roomClients(code) {
  let entry = clients.get(code);
  if (!entry) {
    entry = { red: new Set(), blue: new Set() };
    clients.set(code, entry);
  }
  return entry;
}

function isConnected(code, seat) {
  return Boolean(clients.get(code)?.[seat]?.size);
}

function findSeatByToken(room, token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return null;
  for (const seat of TEAM_IDS) {
    const player = room.players[seat];
    if (player && safeTokenEqual(player.token, token)) return seat;
  }
  return null;
}

function newRps(stage) {
  return {
    stage,
    round: 1,
    picks: { red: null, blue: null },
    revealed: false,
    winnerId: null,
    agreed: { red: false, blue: false },
  };
}

function startMatch(room) {
  room.phase = 'rps1';
  room.firstWinnerId = null;
  room.secondWinnerId = null;
  room.history = [];
  room.rps = newRps(1);
  room.rematchVotes = { red: false, blue: false };
}

function createRoom() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = createCode();
    if (rooms.has(code)) continue;

    const room = {
      code,
      createdAt: now(),
      updatedAt: now(),
      startedAt: null,
      revision: 0,
      players: {
        red: { token: createToken(), joinedAt: now() },
        blue: null,
      },
      phase: 'lobby',
      firstWinnerId: null,
      secondWinnerId: null,
      history: [],
      rps: null,
      rematchVotes: { red: false, blue: false },
    };

    rooms.set(code, room);
    return room;
  }
  throw new ApiError(503, 'ROOM_CAPACITY', '暂时无法创建新房间，请稍后再试');
}

function assertJoinable(room) {
  if (!room.players.blue) return true;
  return false;
}

/* =========================================================
   Public state (privacy-aware per viewer)
   ========================================================= */

function publicState(room, seat) {
  const opponent = otherTeam(seat);
  let rps = null;

  if (room.rps) {
    const current = room.rps;
    const revealed = Boolean(current.revealed);
    rps = {
      stage: current.stage,
      round: current.round,
      revealed,
      yourPick: revealed ? current.picks[seat] : current.picks[seat] || null,
      opponentPicked: Boolean(current.picks[opponent]),
      picks: revealed
        ? { red: current.picks.red, blue: current.picks.blue }
        : null,
      winnerId: revealed ? current.winnerId : null,
      agreement: {
        you: Boolean(current.agreed[seat]),
        opponent: Boolean(current.agreed[opponent]),
      },
    };
  }

  return {
    serverTime: now(),
    code: room.code,
    revision: room.revision,
    phase: room.phase,
    you: seat,
    players: {
      red: {
        joined: Boolean(room.players.red),
        connected: isConnected(room.code, 'red'),
      },
      blue: {
        joined: Boolean(room.players.blue),
        connected: isConnected(room.code, 'blue'),
      },
    },
    firstWinnerId: room.firstWinnerId,
    secondWinnerId: room.secondWinnerId,
    history: room.history,
    maps: mapsFromHistory(room.history),
    rps,
    rematchVotes: { ...room.rematchVotes },
  };
}

function markChanged(room) {
  room.updatedAt = now();
  room.revision += 1;
  broadcast(room);
}

/* =========================================================
   SSE broadcasting
   ========================================================= */

function sseWrite(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // The close handler removes broken connections.
  }
}

function broadcast(room) {
  const entry = clients.get(room.code);
  if (!entry) return;

  for (const seat of TEAM_IDS) {
    const set = entry[seat];
    if (!set || set.size === 0) continue;
    const state = publicState(room, seat);
    for (const res of set) sseWrite(res, 'state', state);
  }
}

function attachSse(room, seat, req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  res.write('retry: 1800\n\n');

  const entry = roomClients(room.code);
  const wasConnected = entry[seat].size > 0;
  entry[seat].add(res);

  // Send the current state immediately, then announce presence if it changed.
  sseWrite(res, 'state', publicState(room, seat));
  if (!wasConnected) markChanged(room);

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    const currentSet = clients.get(room.code)?.[seat];
    if (!currentSet) return;
    currentSet.delete(res);
    if (currentSet.size === 0 && rooms.has(room.code)) {
      markChanged(room);
    }
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

/* =========================================================
   RPS actions
   ========================================================= */

function handleRpsPick(room, seat, choice) {
  if (room.phase !== 'rps1' && room.phase !== 'rps2') {
    throw new ApiError(409, 'NOT_RPS_PHASE', '当前阶段不在猜拳');
  }
  const current = room.rps;
  if (!current || current.revealed) {
    throw new ApiError(409, 'RPS_ALREADY_REVEALED', '本轮猜拳已经揭晓');
  }
  if (!RPS_MOVES.includes(choice)) {
    throw new ApiError(400, 'INVALID_CHOICE', '请选择石头、剪刀或布');
  }
  if (current.picks[seat]) {
    throw new ApiError(409, 'ALREADY_CHOSEN', '你已锁定本轮出拳，不能更改');
  }

  current.picks[seat] = choice;

  if (current.picks.red && current.picks.blue) {
    current.revealed = true;
    current.winnerId = resolveRps(current.picks.red, current.picks.blue);
  }

  markChanged(room);
}

function handleRpsAgree(room, seat) {
  if (room.phase !== 'rps1' && room.phase !== 'rps2') {
    throw new ApiError(409, 'NOT_RPS_PHASE', '当前阶段不在猜拳');
  }
  const current = room.rps;
  if (!current || !current.revealed) {
    throw new ApiError(409, 'RPS_NOT_REVEALED', '猜拳结果尚未揭晓');
  }

  // Agreement is idempotent: a repeated request just waits for the opponent.
  current.agreed[seat] = true;

  if (current.agreed.red && current.agreed.blue) {
    if (current.winnerId === null) {
      // Tie: same stage, fresh private picks for the next round.
      room.rps = {
        stage: current.stage,
        round: current.round + 1,
        picks: { red: null, blue: null },
        revealed: false,
        winnerId: null,
        agreed: { red: false, blue: false },
      };
    } else if (current.stage === 1) {
      room.firstWinnerId = current.winnerId;
      room.phase = 'ban1a';
      room.rps = null;
    } else {
      room.secondWinnerId = current.winnerId;
      room.phase = 'ban2';
      room.rps = null;
    }
  }

  markChanged(room);
}

/* =========================================================
   Map actions
   ========================================================= */

function advanceAfterAction(room, def) {
  if (room.phase === 'ban2') {
    const remaining = mapsFromHistory(room.history).find((map) => map.status === 'pool');
    if (!remaining) {
      throw new ApiError(409, 'NO_REMAINING_MAP', '没有剩余地图可成为图三');
    }
    room.history.push({
      phase: 'ban2',
      actor: null,
      mapId: remaining.id,
      action: 'remain',
      at: now(),
    });
    room.phase = 'done';
    return;
  }
  room.phase = def.next;
  if (room.phase === 'rps2') {
    room.rps = newRps(2);
  }
}

function handleMapChoose(room, seat, mapId) {
  const def = PHASES[room.phase];
  if (!def || (def.kind !== 'ban' && def.kind !== 'pick')) {
    throw new ApiError(409, 'NOT_MAP_PHASE', '当前阶段不能禁图或选图');
  }

  const actor = actorForPhase(room.phase, room);
  if (actor !== seat) {
    throw new ApiError(403, 'NOT_YOUR_TURN', '当前不是你的行动回合');
  }

  if (typeof mapId !== 'string' || !MAP_IDS.includes(mapId)) {
    throw new ApiError(400, 'INVALID_MAP', '地图不存在');
  }

  const maps = mapsFromHistory(room.history);
  const map = maps.find((item) => item.id === mapId);
  if (!map || map.status !== 'pool') {
    throw new ApiError(409, 'MAP_UNAVAILABLE', '这张地图已被禁用或选择，请选择其他地图');
  }

  const done = countPhaseActions(room.history, room.phase);
  if (done >= def.need) {
    throw new ApiError(409, 'PHASE_COMPLETE', '本轮行动次数已用完');
  }

  room.history.push({
    phase: room.phase,
    actor: seat,
    mapId,
    action: def.kind,
    at: now(),
  });

  if (done + 1 >= def.need) {
    advanceAfterAction(room, def);
  }

  markChanged(room);
}

function handleRematchVote(room, seat) {
  if (room.phase !== 'done') {
    throw new ApiError(409, 'MATCH_NOT_FINISHED', '对局结束后才能发起再来一局');
  }

  room.rematchVotes[seat] = !room.rematchVotes[seat];
  if (room.rematchVotes.red && room.rematchVotes.blue) {
    startMatch(room);
  }
  markChanged(room);
}

/* =========================================================
   HTTP helpers
   ========================================================= */

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...securityHeaders(),
    ...extraHeaders,
  });
  res.end(body);
}

function sendApiError(res, error) {
  if (error instanceof ApiError) {
    sendJson(res, error.status, {
      error: { code: error.code, message: error.message },
    });
    return;
  }
  console.error('[api] unexpected error:', error);
  sendJson(res, 500, {
    error: { code: 'INTERNAL_ERROR', message: '服务器暂时出了点问题，请稍后再试' },
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        fail(new ApiError(413, 'BODY_TOO_LARGE', '请求内容过大'));
        chunks.length = 0;
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!isPlainObject(parsed)) {
          reject(new ApiError(400, 'INVALID_JSON', '请求格式不正确'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new ApiError(400, 'INVALID_JSON', '请求格式不正确'));
      }
    });

    req.on('error', () => fail(new ApiError(400, 'REQUEST_ABORTED', '请求已中断')));
    req.on('aborted', () => fail(new ApiError(400, 'REQUEST_ABORTED', '请求已中断')));
  });
}

function requireRoom(codeValue) {
  const code = cleanCode(codeValue);
  if (!CODE_PATTERN.test(code)) {
    throw new ApiError(404, 'ROOM_NOT_FOUND', '房间不存在，请检查房间码');
  }
  const room = rooms.get(code);
  if (!room) {
    throw new ApiError(404, 'ROOM_NOT_FOUND', '房间不存在或已过期，请让好友重新创建');
  }
  return room;
}

function requireSeat(room, token) {
  const seat = findSeatByToken(room, token);
  if (!seat) {
    throw new ApiError(401, 'INVALID_SEAT', '玩家身份已失效，请重新加入房间');
  }
  return seat;
}

function memberState(room, seat) {
  return {
    seat,
    state: publicState(room, seat),
  };
}

/* =========================================================
   API routing
   ========================================================= */

async function handleCreateRoom(req, res) {
  if (rooms.size >= MAX_ROOMS) {
    throw new ApiError(503, 'SERVER_BUSY', '当前房间数量已达上限，请稍后再试');
  }
  const room = createRoom();
  const seat = 'red';
  sendJson(res, 201, {
    code: room.code,
    token: room.players.red.token,
    ...memberState(room, seat),
  });
}

async function handleJoinRoom(req, res, rawCode) {
  const room = requireRoom(rawCode);
  const body = await readJson(req);
  const token = typeof body.token === 'string' ? body.token : '';
  const existingSeat = token ? findSeatByToken(room, token) : null;

  if (existingSeat) {
    sendJson(res, 200, {
      code: room.code,
      token,
      ...memberState(room, existingSeat),
    });
    return;
  }

  if (!assertJoinable(room)) {
    throw new ApiError(409, 'ROOM_FULL', '这个房间已经坐满两位玩家了');
  }

  const blueToken = createToken();
  room.players.blue = { token: blueToken, joinedAt: now() };
  room.startedAt = now();
  startMatch(room);

  // A new member claims the second seat, so room presence changed.
  markChanged(room);

  sendJson(res, 200, {
    code: room.code,
    token: blueToken,
    ...memberState(room, 'blue'),
  });
}

function handleGetState(req, res, url, rawCode) {
  const room = requireRoom(rawCode);
  const seat = requireSeat(room, url.searchParams.get('token') || '');
  sendJson(res, 200, {
    code: room.code,
    ...memberState(room, seat),
  });
}

function handleEvents(req, res, url, rawCode) {
  const room = requireRoom(rawCode);
  const seat = requireSeat(room, url.searchParams.get('token') || '');
  attachSse(room, seat, req, res);
}

async function handleAction(req, res, rawCode) {
  const room = requireRoom(rawCode);
  const body = await readJson(req);
  const seat = requireSeat(room, body.token);
  const type = body.type;

  switch (type) {
    case 'rps-pick':
      handleRpsPick(room, seat, body.choice);
      break;
    case 'rps-agree':
      handleRpsAgree(room, seat);
      break;
    case 'map-choose':
      handleMapChoose(room, seat, body.mapId);
      break;
    case 'rematch':
      handleRematchVote(room, seat);
      break;
    default:
      throw new ApiError(400, 'UNKNOWN_ACTION', '未知操作');
  }

  sendJson(res, 200, {
    code: room.code,
    ...memberState(room, seat),
  });
}

async function handleApi(req, res, url) {
  const method = req.method || 'GET';
  const pathname = url.pathname;

  if (method === 'POST' && pathname === '/api/rooms') {
    await handleCreateRoom(req, res);
    return;
  }

  const parts = pathname.split('/').filter(Boolean);
  // /api/rooms/:code/:action
  if (parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms') {
    const rawCode = decodeURIComponent(parts[2]);
    const action = parts[3];

    if (action === 'join' && method === 'POST') {
      await handleJoinRoom(req, res, rawCode);
      return;
    }
    if (action === 'state' && method === 'GET') {
      handleGetState(req, res, url, rawCode);
      return;
    }
    if (action === 'events' && method === 'GET') {
      handleEvents(req, res, url, rawCode);
      return;
    }
    if (action === 'action' && method === 'POST') {
      await handleAction(req, res, rawCode);
      return;
    }
  }

  throw new ApiError(404, 'NOT_FOUND', '接口不存在');
}

/* =========================================================
   Static files
   ========================================================= */

const staticFiles = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-cache' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-cache' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8', cache: 'no-cache' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8', cache: 'no-cache' }],
  ['/maps.js', { file: 'maps.js', type: 'text/javascript; charset=utf-8', cache: 'no-cache' }],
  ['/game-rules.mjs', { file: 'game-rules.mjs', type: 'text/javascript; charset=utf-8', cache: 'no-cache' }],
  ['/assets/favicon.svg', { file: 'assets/favicon.svg', type: 'image/svg+xml', cache: 'public, max-age=86400' }],
]);

// Authentic map images extracted from 地图图片.docx (one file per map id).
for (const mapId of MAP_IDS) {
  staticFiles.set(`/assets/maps/${mapId}.png`, {
    file: `assets/maps/${mapId}.png`,
    type: 'image/png',
    cache: 'public, max-age=86400',
  });
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, {
      error: { code: 'METHOD_NOT_ALLOWED', message: '不支持的请求方式' },
    }, { Allow: 'GET, HEAD' });
    return;
  }

  let pathname = url.pathname;
  let descriptor = staticFiles.get(pathname);

  if (pathname === '/favicon.ico') {
    descriptor = staticFiles.get('/assets/favicon.svg');
  }

  if (!descriptor) {
    const notFound = Buffer.from(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面不存在</title><body style="margin:0;background:#090b0e;color:#f2efe9;font-family:system-ui;display:grid;place-items:center;min-height:100vh"><div style="text-align:center"><h1 style="font-size:72px;margin:0;color:#ff7226">404</h1><p>这里没有你要找的页面。</p><a href="/" style="color:#ff9a5e">返回首页</a></div></body></html>',
      'utf8',
    );
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': notFound.length,
      'Cache-Control': 'no-store',
      ...securityHeaders(),
    });
    res.end(req.method === 'HEAD' ? undefined : notFound);
    return;
  }

  const filePath = path.join(ROOT, descriptor.file);
  const content = await readFile(filePath);
  const headers = {
    'Content-Type': descriptor.type,
    'Content-Length': content.length,
    'Cache-Control': descriptor.cache,
    ...securityHeaders(),
  };

  if (pathname === '/index.html' || pathname === '/') {
    headers['Content-Security-Policy'] =
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  }

  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : content);
}

/* =========================================================
   Main server
   ========================================================= */

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    sendJson(res, 400, {
      error: { code: 'BAD_REQUEST', message: '请求地址不正确' },
    });
    return;
  }

  if (url.pathname === '/healthz') {
    sendJson(res, 200, {
      ok: true,
      rooms: rooms.size,
      uptimeSeconds: Math.round(process.uptime()),
    });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, url);
    } catch (error) {
      if (res.headersSent) {
        if (!res.writableEnded) res.end();
        return;
      }
      sendApiError(res, error);
    }
    return;
  }

  try {
    await serveStatic(req, res, url);
  } catch (error) {
    console.error('[static] error:', error);
    if (!res.headersSent) {
      sendJson(res, 500, {
        error: { code: 'STATIC_ERROR', message: '页面资源读取失败' },
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

/* =========================================================
   Heartbeat + room cleanup
   ========================================================= */

const heartbeat = setInterval(() => {
  for (const entry of clients.values()) {
    for (const seat of TEAM_IDS) {
      for (const res of entry[seat]) {
        if (res.writableEnded || res.destroyed) continue;
        try {
          res.write(': ping\n\n');
        } catch {
          // close handlers clean up broken clients
        }
      }
    }
  }
}, HEARTBEAT_MS);
heartbeat.unref();

const cleanupTimer = setInterval(() => {
  const cutoff = now() - ROOM_IDLE_TTL_MS;
  for (const [code, room] of rooms) {
    if (room.updatedAt < cutoff) {
      const entry = clients.get(code);
      if (entry && (entry.red.size > 0 || entry.blue.size > 0)) continue;
      rooms.delete(code);
      clients.delete(code);
    }
  }
}, 30 * 60 * 1000);
cleanupTimer.unref();

function shutdown(signal) {
  console.log(`[server] ${signal} received, closing...`);
  for (const entry of clients.values()) {
    for (const seat of TEAM_IDS) {
      for (const res of entry[seat]) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[server] port ${PORT} is already in use`);
  } else {
    console.error('[server] error:', error);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[server] CF MAP VETO online listening on http://${HOST}:${PORT}`);
  console.log('[server] runtime: zero-dependency Node HTTP + SSE; rooms are in memory');
});
