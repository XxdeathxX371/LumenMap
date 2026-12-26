/**
 * Minimal LumenMap Room-Code WebSocket Relay
 *
 * Pairs studio controller ("controller") and projector output ("receiver")
 * clients by roomCode (?room=XXXX&role=controller|receiver).
 *
 * Run locally on your LAN PC/laptop:
 *   node server/relay.js
 *   (or: PORT=8080 node server/relay.js)
 *
 * Then connect LumenMap using:
 *   ws://<your-pc-lan-ip>:8080/ws/projector
 *
 * For remote/mobile HTTPS testing over a tunnel (e.g. Cloudflare Tunnel / ngrok):
 *   wss://<your-tunnel-host>/ws/projector
 */

import http from 'http';
import crypto from 'crypto';
import os from 'os';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.RELAY_PORT || process.env.PORT || 8080);
const WS_PATH = '/ws/projector';
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{6,32}$/;
const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;
const HEARTBEAT_MS = 10_000;
const ROOM_PIN = (process.env.LUMENMAP_ROOM_PIN || '').trim();
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_WS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);

function isOriginAllowed(origin) {
  if (ALLOWED_ORIGINS.size === 0) return true;
  if (!origin) return false;
  return ALLOWED_ORIGINS.has(String(origin).trim().toLowerCase());
}

function isRoomPinValid(supplied) {
  if (!ROOM_PIN) return true;
  if (typeof supplied !== 'string' || !supplied) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(ROOM_PIN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** @type {Map<string, { controllers: Map<string, any>, receivers: Map<string, any>, latestState: any }>} */
const rooms = new Map();

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        ips.push(info.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

function sanitizeName(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\r\n\t]/g, ' ').trim().slice(0, 64);
  return cleaned || fallback;
}

function safeSend(ws, data) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(data));
  } catch {
    // Socket closed mid-write
  }
}

function getOrCreateRoom(roomCode) {
  let room = rooms.get(roomCode);
  if (!room) {
    room = {
      controllers: new Map(),
      receivers: new Map(),
      latestState: null,
    };
    rooms.set(roomCode, room);
  }
  return room;
}

function broadcastRoomStatus(roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const receivers = Array.from(room.receivers.values()).map((r) => ({
    id: r.id,
    name: r.name,
    connectedAt: r.connectedAt,
  }));
  const status = {
    type: 'ROOM_STATUS',
    roomId: roomCode,
    controllerCount: room.controllers.size,
    receiverCount: room.receivers.size,
    receivers,
  };
  room.controllers.forEach((c) => safeSend(c.ws, status));
  room.receivers.forEach((r) => safeSend(r.ws, status));
}

function removeClient(roomCode, client) {
  const room = rooms.get(roomCode);
  if (!room) return;
  if (client.role === 'controller') {
    room.controllers.delete(client.id);
  } else {
    room.receivers.delete(client.id);
  }
  if (room.controllers.size === 0 && room.receivers.size === 0) {
    rooms.delete(roomCode);
  } else {
    broadcastRoomStatus(roomCode);
  }
}

const server = http.createServer((req, res) => {
  const reqOrigin = req.headers.origin;
  if (reqOrigin && ALLOWED_ORIGINS.size > 0 && isOriginAllowed(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.url === '/health' || req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, activeRooms: rooms.size, port: PORT }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      service: 'LumenMap Room-Code Relay',
      wsPath: WS_PATH,
      activeRooms: rooms.size,
      usage: `ws://<host>:${PORT}${WS_PATH}?room=<ROOM_CODE>&role=controller|receiver`,
    }),
  );
});

const wss = new WebSocketServer({
  server,
  path: WS_PATH,
  maxPayload: MAX_PAYLOAD_BYTES,
});

wss.on('connection', (ws, req) => {
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || WS_PATH, `http://localhost:${PORT}`);
  } catch {
    ws.close(1008, 'Invalid URL');
    return;
  }

  if (!isOriginAllowed(req.headers.origin)) {
    ws.close(1008, 'Origin not allowed');
    return;
  }

  const roomCode = parsedUrl.searchParams.get('room') || '';
  const roleParam = parsedUrl.searchParams.get('role') || '';
  const pinParam = parsedUrl.searchParams.get('pin');

  if (!ROOM_ID_RE.test(roomCode)) {
    ws.close(1008, 'Invalid room code (6-32 chars: letters, numbers, _, -)');
    return;
  }
  if (!isRoomPinValid(pinParam)) {
    ws.close(1008, 'Invalid room PIN');
    return;
  }
  if (roleParam !== 'controller' && roleParam !== 'receiver') {
    ws.close(1008, 'Invalid role (must be controller or receiver)');
    return;
  }

  const client = {
    id: crypto.randomUUID(),
    role: roleParam,
    name: sanitizeName(
      parsedUrl.searchParams.get('name'),
      roleParam === 'controller' ? 'Studio Controller' : 'Projector Display',
    ),
    connectedAt: new Date().toISOString(),
    ws,
    isAlive: true,
  };

  const room = getOrCreateRoom(roomCode);
  if (client.role === 'controller') {
    room.controllers.set(client.id, client);
  } else {
    room.receivers.set(client.id, client);
  }

  safeSend(ws, {
    type: 'WELCOME',
    clientId: client.id,
    roomId: roomCode,
    role: client.role,
  });

  if (client.role === 'receiver' && room.latestState !== null) {
    safeSend(ws, { type: 'STATE_UPDATE', payload: room.latestState });
  }

  broadcastRoomStatus(roomCode);

  ws.on('pong', () => {
    client.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    client.isAlive = true;

    if (msg.type === 'PING') {
      safeSend(ws, { type: 'PONG', ts: Date.now() });
      return;
    }

    if (msg.type === 'PROJECTOR_HELLO' && client.role === 'receiver') {
      client.name = sanitizeName(msg.name, client.name);
      broadcastRoomStatus(roomCode);
      if (room.latestState !== null) {
        safeSend(ws, { type: 'STATE_UPDATE', payload: room.latestState });
      }
      return;
    }

    if (msg.type === 'REQUEST_SYNC' && client.role === 'receiver') {
      if (room.latestState !== null) {
        safeSend(ws, { type: 'STATE_UPDATE', payload: room.latestState });
      } else {
        room.controllers.forEach((c) => safeSend(c.ws, { type: 'SYNC_REQUESTED' }));
      }
      return;
    }

    if (msg.type === 'MEDIA_REQUEST' && client.role === 'receiver' && typeof msg.mediaRef === 'string') {
      room.controllers.forEach((c) =>
        safeSend(c.ws, { type: 'MEDIA_REQUEST', mediaRef: msg.mediaRef }),
      );
      return;
    }

    if (msg.type === 'STATE_UPDATE' && client.role === 'controller' && msg.payload) {
      room.latestState = msg.payload;
      room.receivers.forEach((r) =>
        safeSend(r.ws, { type: 'STATE_UPDATE', payload: msg.payload }),
      );
      return;
    }

    if (
      (msg.type === 'AUDIO_FRAME' ||
        msg.type === 'VIDEO_SYNC_CLOCK' ||
        msg.type === 'MEDIA_CHUNK' ||
        msg.type === 'MEDIA_COMPLETE') &&
      client.role === 'controller'
    ) {
      room.receivers.forEach((r) => safeSend(r.ws, msg));
      return;
    }

    if (msg.type === 'DISCONNECT_RECEIVERS' && client.role === 'controller') {
      room.receivers.forEach((r) => {
        safeSend(r.ws, { type: 'DISCONNECTED_BY_CONTROLLER' });
        try {
          r.ws.close(1000, 'Disconnected by controller');
        } catch {
          // ignore
        }
      });
    }
  });

  ws.on('close', () => removeClient(roomCode, client));
  ws.on('error', () => removeClient(roomCode, client));
});

const heartbeat = setInterval(() => {
  rooms.forEach((room, roomCode) => {
    const check = (client) => {
      if (!client.isAlive) {
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        removeClient(roomCode, client);
        return;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        removeClient(roomCode, client);
      }
    };
    Array.from(room.controllers.values()).forEach(check);
    Array.from(room.receivers.values()).forEach(check);
  });
}, HEARTBEAT_MS);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  const lanIps = getLanIps();
  console.log(`LumenMap relay listening on http://0.0.0.0:${PORT}`);
  console.log(`  Local WS: ws://localhost:${PORT}${WS_PATH}`);
  lanIps.forEach((ip) => {
    console.log(`  LAN WS:   ws://${ip}:${PORT}${WS_PATH}`);
  });
});
