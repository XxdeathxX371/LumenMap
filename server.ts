import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dgram from 'dgram';
import dns from 'dns/promises';
import net from 'net';
import { WebSocketServer, WebSocket } from 'ws';

type ClientRole = 'controller' | 'receiver';

interface RoomClient {
  id: string;
  role: ClientRole;
  name: string;
  connectedAt: string;
  ws: WebSocket;
  isAlive: boolean;
}

interface RoomState {
  controllers: Map<string, RoomClient>;
  receivers: Map<string, RoomClient>;
  latestState: unknown | null;
}

const PORT = Number(process.env.PORT || 3000);
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,32}$/;
const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;
const HEARTBEAT_INTERVAL_MS = 10_000;

function sanitizeName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\r\n\t]/g, ' ').trim().slice(0, 64);
  return trimmed.length > 0 ? trimmed : fallback;
}

const MAX_DISCOVERED_DEVICES = 32;
const DISCOVER_TIMEOUT_MS = 3_500;
const MAX_DNS_JUMPS = 16;

function getLocalLanAddresses(): string[] {
  const lan: string[] = [];
  const linkLocal: string[] = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        if (info.address.startsWith('169.254.')) {
          linkLocal.push(info.address);
        } else {
          lan.push(info.address);
        }
      }
    }
  }
  return Array.from(new Set([...lan, ...linkLocal]));
}

interface DiscoveredDevice {
  id: string;
  name: string;
  address?: string;
  port?: number;
  source: 'lan_ssdp' | 'lan_mdns';
  protocolLabel: string;
  reachableHint?: string;
}

function sanitizeControlText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

function encodeDnsName(name: string): Buffer {
  const parts = name.split('.').filter(Boolean);
  const chunks: Buffer[] = [];
  for (const part of parts) {
    const label = Buffer.from(part, 'ascii');
    chunks.push(Buffer.from([label.length]), label);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function buildMdnsQuery(services: string[]): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0); // transaction id
  header.writeUInt16BE(0, 2); // standard query flags
  header.writeUInt16BE(services.length, 4); // QDCOUNT
  const questions = services.map((svc) => {
    const qname = encodeDnsName(svc);
    const meta = Buffer.alloc(4);
    meta.writeUInt16BE(12, 0); // PTR
    meta.writeUInt16BE(1, 2); // IN
    return Buffer.concat([qname, meta]);
  });
  return Buffer.concat([header, ...questions]);
}

function readDnsName(buf: Buffer, startOffset: number): { name: string; nextOffset: number } | null {
  const labels: string[] = [];
  let offset = startOffset;
  let nextOffset = startOffset;
  let jumped = false;
  let jumps = 0;

  while (offset < buf.length && jumps < MAX_DNS_JUMPS) {
    const len = buf[offset];
    if (len === 0) {
      if (!jumped) nextOffset = offset + 1;
      return { name: labels.join('.'), nextOffset };
    }
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.length) return null;
      const ptr = ((len & 0x3f) << 8) | buf[offset + 1];
      if (!jumped) nextOffset = offset + 2;
      offset = ptr;
      jumped = true;
      jumps += 1;
      continue;
    }
    if ((len & 0xc0) !== 0) return null;
    if (offset + 1 + len > buf.length) return null;
    labels.push(buf.subarray(offset + 1, offset + 1 + len).toString('utf8'));
    offset += 1 + len;
    if (!jumped) nextOffset = offset;
  }
  return null;
}

function parseMdnsResponse(buf: Buffer, remoteAddress: string): DiscoveredDevice[] {
  if (buf.length < 12) return [];
  const qdCount = buf.readUInt16BE(4);
  const anCount = buf.readUInt16BE(6);
  const nsCount = buf.readUInt16BE(8);
  const arCount = buf.readUInt16BE(10);
  const totalRecords = Math.min(anCount + nsCount + arCount, 48);

  let offset = 12;
  for (let i = 0; i < Math.min(qdCount, 16); i += 1) {
    const q = readDnsName(buf, offset);
    if (!q || q.nextOffset + 4 > buf.length) return [];
    offset = q.nextOffset + 4;
  }

  const found: DiscoveredDevice[] = [];
  let friendlyName: string | null = null;
  let matchedService: string | null = null;
  let matchedPort: number | undefined;

  for (let i = 0; i < totalRecords; i += 1) {
    const rrName = readDnsName(buf, offset);
    if (!rrName || rrName.nextOffset + 10 > buf.length) break;
    const type = buf.readUInt16BE(rrName.nextOffset);
    const rdLength = buf.readUInt16BE(rrName.nextOffset + 8);
    const rdataStart = rrName.nextOffset + 10;
    if (rdataStart + rdLength > buf.length) break;

    const lowerName = rrName.name.toLowerCase();
    if (lowerName.includes('_googlecast._tcp')) matchedService = 'Google Cast';
    else if (lowerName.includes('_airplay._tcp')) matchedService = 'AirPlay';
    else if (lowerName.includes('_display._tcp')) matchedService = 'Wireless Display';

    if (type === 12) {
      // PTR
      const ptr = readDnsName(buf, rdataStart);
      if (ptr?.name) {
        const short = ptr.name.split('._')[0];
        if (!friendlyName && short) friendlyName = short;
      }
    } else if (type === 33 && rdLength >= 6) {
      // SRV
      matchedPort = buf.readUInt16BE(rdataStart + 4);
    } else if (type === 16) {
      // TXT — extract fn= (Cast friendly name) or md= (model) without fetching anything
      let p = rdataStart;
      const end = rdataStart + rdLength;
      while (p < end) {
        const txtLen = buf[p];
        if (txtLen === 0 || p + 1 + txtLen > end) break;
        const entry = buf.subarray(p + 1, p + 1 + txtLen).toString('utf8');
        if (entry.startsWith('fn=')) {
          friendlyName = entry.slice(3);
        } else if (!friendlyName && entry.startsWith('md=')) {
          friendlyName = entry.slice(3);
        }
        p += 1 + txtLen;
      }
    }

    offset = rdataStart + rdLength;
  }

  if (matchedService) {
    found.push({
      id: `mdns_${remoteAddress}_${matchedService.toLowerCase().replace(/\s+/g, '_')}`,
      name: sanitizeControlText(friendlyName, `${matchedService} Device`),
      address: remoteAddress,
      port: matchedPort,
      source: 'lan_mdns',
      protocolLabel: `mDNS · ${matchedService}`,
      reachableHint: matchedPort ? `${remoteAddress}:${matchedPort}` : remoteAddress,
    });
  }
  return found;
}

function parseSsdpResponse(text: string, remoteAddress: string): DiscoveredDevice | null {
  if (!/^HTTP\/1\.[01]\s+200\b/i.test(text.trimStart())) return null;
  const headers = new Map<string, string>();
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(':');
    if (colon <= 0) continue;
    const key = lines[i].slice(0, colon).trim().toLowerCase();
    const value = lines[i].slice(colon + 1).trim();
    if (value) headers.set(key, value);
  }

  const st = headers.get('st') || '';
  const serverHdr = headers.get('server') || '';
  const usn = headers.get('usn') || '';
  const combined = `${st} ${serverHdr} ${usn}`.toLowerCase();

  // Focus strictly on display / projector / casting / media renderer devices
  const isCastOrDisplay =
    combined.includes('dial-multiscreen') ||
    combined.includes('mediarenderer') ||
    combined.includes('chromecast') ||
    combined.includes('projector') ||
    combined.includes('smarttv') ||
    combined.includes('webos') ||
    combined.includes('tizen') ||
    combined.includes('roku') ||
    combined.includes('bravia') ||
    combined.includes('epson') ||
    combined.includes('benq') ||
    combined.includes('optoma') ||
    combined.includes('samsung') ||
    combined.includes('lg');

  if (!isCastOrDisplay) return null;

  // Parse port from LOCATION header text ONLY — never fetch or connect to it
  let port: number | undefined;
  const loc = headers.get('location');
  if (loc) {
    try {
      const parsed = new URL(loc);
      if (parsed.port) {
        const n = Number(parsed.port);
        if (Number.isInteger(n) && n > 0 && n <= 65535) port = n;
      }
    } catch {
      // ignore malformed LOCATION
    }
  }

  const protocolLabel = combined.includes('dial-multiscreen')
    ? 'SSDP · DIAL / Cast'
    : combined.includes('mediarenderer')
      ? 'SSDP · MediaRenderer'
      : 'SSDP · Display';

  const rawName = serverHdr
    ? serverHdr.split(/\s+/)[0].replace(/\//g, ' ')
    : `${protocolLabel.replace('SSDP · ', '')} (${remoteAddress})`;

  return {
    id: `ssdp_${remoteAddress}_${port ?? 0}`,
    name: sanitizeControlText(rawName, `Display (${remoteAddress})`),
    address: remoteAddress,
    port,
    source: 'lan_ssdp',
    protocolLabel,
    reachableHint: port ? `${remoteAddress}:${port}` : remoteAddress,
  };
}

let activeScanPromise: Promise<{
  devices: DiscoveredDevice[];
  localNetworkReachable: boolean;
  message: string;
}> | null = null;

function runLanDiscovery(): Promise<{
  devices: DiscoveredDevice[];
  localNetworkReachable: boolean;
  message: string;
}> {
  if (activeScanPromise) return activeScanPromise;

  const promise = new Promise<{
    devices: DiscoveredDevice[];
    localNetworkReachable: boolean;
    message: string;
  }>((resolve) => {
    const addrs = getLocalLanAddresses();
    const hasRoutableLan = addrs.some((ip) => !ip.startsWith('169.254.'));

    if (!hasRoutableLan) {
      resolve({
        devices: [],
        localNetworkReachable: false,
        message:
          'This server is not on a local Wi-Fi network. Run LumenMap locally on your PC/laptop (same Wi-Fi as your projector) to scan via SSDP/mDNS, or use Browser Cast / Android APK Scan.',
      });
      return;
    }

    const foundMap = new Map<string, DiscoveredDevice>();
    let closed = false;
    const ssdpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const mdnsSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    const finish = (errMessage?: string) => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      try { ssdpSocket.close(); } catch { /* ignore */ }
      try { mdnsSocket.close(); } catch { /* ignore */ }
      const devices = Array.from(foundMap.values()).slice(0, MAX_DISCOVERED_DEVICES);
      resolve({
        devices,
        localNetworkReachable: !errMessage,
        message:
          errMessage ||
          (devices.length > 0
            ? `Found ${devices.length} real device${devices.length === 1 ? '' : 's'} on your local network.`
            : 'No SSDP/DIAL or mDNS display devices responded on your Wi-Fi within 3.5 seconds.'),
      });
    };

    const timer = setTimeout(() => finish(), DISCOVER_TIMEOUT_MS);

    const addDevice = (d: DiscoveredDevice) => {
      if (foundMap.size >= MAX_DISCOVERED_DEVICES) return;
      const key = `${d.address ?? d.id}_${d.source}`;
      if (!foundMap.has(key)) foundMap.set(key, d);
    };

    ssdpSocket.on('error', () => {
      // Non-fatal: still wait for mDNS socket
    });
    mdnsSocket.on('error', () => {
      // Non-fatal: still wait for SSDP socket
    });

    ssdpSocket.on('message', (msg, rinfo) => {
      if (msg.length > 8192) return;
      const parsed = parseSsdpResponse(msg.toString('utf8'), rinfo.address);
      if (parsed) addDevice(parsed);
    });

    mdnsSocket.on('message', (msg, rinfo) => {
      if (msg.length > 8192) return;
      const list = parseMdnsResponse(msg, rinfo.address);
      list.forEach(addDevice);
    });

    const ssdpTargets = [
      'urn:dial-multiscreen-org:service:dial:1',
      'urn:schemas-upnp-org:device:MediaRenderer:1',
      'ssdp:all',
    ];

    ssdpSocket.bind(0, () => {
      if (closed) return;
      for (const st of ssdpTargets) {
        const probe = Buffer.from(
          [
            'M-SEARCH * HTTP/1.1',
            'HOST: 239.255.255.250:1900',
            'MAN: "ssdp:discover"',
            'MX: 2',
            `ST: ${st}`,
            '',
            '',
          ].join('\r\n'),
          'ascii',
        );
        try {
          ssdpSocket.send(probe, 1900, '239.255.255.250');
        } catch {
          // ignore send errors on restricted interfaces
        }
      }
    });

    mdnsSocket.bind(0, () => {
      if (closed) return;
      const query = buildMdnsQuery([
        '_googlecast._tcp.local',
        '_airplay._tcp.local',
        '_display._tcp.local',
      ]);
      try {
        mdnsSocket.send(query, 5353, '224.0.0.251');
      } catch {
        // ignore send errors on restricted interfaces
      }
    });
  }).finally(() => {
    activeScanPromise = null;
  });

  activeScanPromise = promise;
  return promise;
}

function safeSend(ws: WebSocket, data: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(data));
  } catch {
    // Socket closed mid-write
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const rooms = new Map<string, RoomState>();

  const getOrCreateRoom = (roomId: string): RoomState => {
    let room = rooms.get(roomId);
    if (!room) {
      room = {
        controllers: new Map(),
        receivers: new Map(),
        latestState: null,
      };
      rooms.set(roomId, room);
    }
    return room;
  };

  const broadcastRoomStatus = (roomId: string) => {
    const room = rooms.get(roomId);
    if (!room) return;
    const receivers = Array.from(room.receivers.values()).map((r) => ({
      id: r.id,
      name: r.name,
      connectedAt: r.connectedAt,
    }));
    const msg = {
      type: 'ROOM_STATUS',
      roomId,
      controllerCount: room.controllers.size,
      receiverCount: room.receivers.size,
      receivers,
    };
    room.controllers.forEach((c) => safeSend(c.ws, msg));
    room.receivers.forEach((r) => safeSend(r.ws, msg));
  };

  const removeClientFromRoom = (roomId: string, client: RoomClient) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (client.role === 'controller') {
      room.controllers.delete(client.id);
    } else {
      room.receivers.delete(client.id);
    }
    if (room.controllers.size === 0 && room.receivers.size === 0) {
      rooms.delete(roomId);
    } else {
      broadcastRoomStatus(roomId);
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeRooms: rooms.size,
    });
  });

  app.get('/api/network-info', (_req, res) => {
    res.json({
      port: PORT,
      lanAddresses: getLocalLanAddresses(),
    });
  });

  app.post('/api/discover', async (_req, res) => {
    try {
      const result = await runLanDiscovery();
      res.json(result);
    } catch {
      res.status(500).json({
        devices: [],
        localNetworkReachable: false,
        message: 'Local network discovery failed.',
      });
    }
  });

  const isDisallowedIp = (ip: string): boolean => {
    if (!net.isIP(ip)) return true;
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
    if (!net.isIPv4(v4)) return false;
    const [a, b] = v4.split('.').map((n) => parseInt(n, 10));
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  };

  app.get('/api/media-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid media URL' });
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return res.status(400).json({ error: 'Only http(s) URLs are allowed' });
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) {
      return res.status(403).json({ error: 'Local addresses are blocked' });
    }
    try {
      const records = await dns.lookup(host, { all: true });
      if (records.length === 0 || records.some((r) => isDisallowedIp(r.address))) {
        return res.status(403).json({ error: 'Private network addresses are blocked' });
      }
    } catch {
      return res.status(400).json({ error: 'Could not resolve host' });
    }

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12_000);
    try {
      const upstream = await fetch(parsed.toString(), {
        signal: ac.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'LumenMapStudio/1.0' },
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
      }
      const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!ctype.startsWith('image/') && !ctype.startsWith('video/')) {
        return res.status(415).json({ error: 'URL did not return an image, GIF, or video' });
      }
      const len = Number(upstream.headers.get('content-length') || '0');
      const MAX_BYTES = 25 * 1024 * 1024;
      if (len > MAX_BYTES) {
        return res.status(413).json({ error: 'File exceeds 25 MB limit' });
      }
      const arr = Buffer.from(await upstream.arrayBuffer());
      if (arr.byteLength > MAX_BYTES) {
        return res.status(413).json({ error: 'File exceeds 25 MB limit' });
      }
      res.setHeader('Content-Type', ctype);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(arr);
    } catch {
      return res.status(502).json({ error: 'Failed to download media' });
    } finally {
      clearTimeout(timer);
    }
  });

  const wss = new WebSocketServer({
    server,
    path: '/ws/projector',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws, req) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url || '/ws/projector', `http://localhost:${PORT}`);
    } catch {
      ws.close(1008, 'Invalid connection URL');
      return;
    }

    const roomId = parsedUrl.searchParams.get('room') || '';
    const roleParam = parsedUrl.searchParams.get('role') || '';
    if (!ROOM_ID_RE.test(roomId)) {
      ws.close(1008, 'Invalid room ID');
      return;
    }
    if (roleParam !== 'controller' && roleParam !== 'receiver') {
      ws.close(1008, 'Invalid role');
      return;
    }

    const clientName = sanitizeName(
      parsedUrl.searchParams.get('name'),
      roleParam === 'controller' ? 'Studio Controller' : 'Projector Display',
    );

    const client: RoomClient = {
      id: crypto.randomUUID(),
      role: roleParam,
      name: clientName,
      connectedAt: new Date().toISOString(),
      ws,
      isAlive: true,
    };

    const room = getOrCreateRoom(roomId);
    if (client.role === 'controller') {
      room.controllers.set(client.id, client);
    } else {
      room.receivers.set(client.id, client);
    }

    safeSend(ws, {
      type: 'WELCOME',
      clientId: client.id,
      roomId,
      role: client.role,
    });

    if (client.role === 'receiver' && room.latestState !== null) {
      safeSend(ws, {
        type: 'STATE_UPDATE',
        payload: room.latestState,
      });
    }

    broadcastRoomStatus(roomId);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: {
        type?: string;
        payload?: unknown;
        name?: unknown;
        mediaRef?: unknown;
        mimeType?: unknown;
        totalChunks?: unknown;
        chunkIndex?: unknown;
        data?: unknown;
      };
      try {
        msg = JSON.parse(raw.toString()) as typeof msg;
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
        broadcastRoomStatus(roomId);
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
        room.receivers.forEach((r) => {
          safeSend(r.ws, { type: 'STATE_UPDATE', payload: msg.payload });
        });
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

    ws.on('close', () => {
      removeClientFromRoom(roomId, client);
    });

    ws.on('error', () => {
      removeClientFromRoom(roomId, client);
    });
  });

  const heartbeatTimer = setInterval(() => {
    rooms.forEach((room, roomId) => {
      const checkClient = (client: RoomClient) => {
        if (!client.isAlive) {
          try {
            client.ws.terminate();
          } catch {
            // ignore
          }
          removeClientFromRoom(roomId, client);
          return;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          removeClientFromRoom(roomId, client);
        }
      };
      Array.from(room.controllers.values()).forEach(checkClient);
      Array.from(room.receivers.values()).forEach(checkClient);
    });
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LumenMap Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LumenMap Studio server:', err);
  process.exit(1);
});
