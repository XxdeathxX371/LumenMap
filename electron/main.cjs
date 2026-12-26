const { app, BrowserWindow, screen, ipcMain, powerSaveBlocker, session, desktopCapturer, shell } = require('electron');
const http = require('node:http');
const dgram = require('node:dgram');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const packagedMediaProxy = path.join(__dirname, 'server', 'mediaProxyCore.cjs');
const mediaProxyPath = fs.existsSync(packagedMediaProxy)
  ? packagedMediaProxy
  : path.join(__dirname, '..', 'server', 'mediaProxyCore.cjs');
const { executeMediaProxy, executeOnlineSearch } = require(mediaProxyPath);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const MAX_DISCOVERED_DEVICES = 32;
const DISCOVER_TIMEOUT_MS = 3500;
const MAX_DNS_JUMPS = 16;

let httpServer = null;
let serverUrl = '';
let serverPort = 0;
let mainWindow = null;
let projectorWindow = null;
let projectorDisplayId = null;
let projectorReady = false;
let lastStateJson = null;
let currentDisplayInfo = { connected: false, displays: [] };
let powerSaveId = null;
let manuallyDismissed = false;
let activeScan = null;

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(JSON.stringify(data));
}

function getLocalLanAddresses() {
  const lan = [];
  const linkLocal = [];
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

function sanitizeControlText(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

function encodeDnsName(name) {
  const parts = name.split('.').filter(Boolean);
  const chunks = [];
  for (const part of parts) {
    const label = Buffer.from(part, 'ascii');
    chunks.push(Buffer.from([label.length]), label);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function buildMdnsQuery(services) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(0, 2);
  header.writeUInt16BE(services.length, 4);
  const questions = services.map((svc) => {
    const qname = encodeDnsName(svc);
    const meta = Buffer.alloc(4);
    meta.writeUInt16BE(12, 0);
    meta.writeUInt16BE(1, 2);
    return Buffer.concat([qname, meta]);
  });
  return Buffer.concat([header, ...questions]);
}

function readDnsName(buf, startOffset) {
  const labels = [];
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

function parseMdnsResponse(buf, remoteAddress) {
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

  const found = [];
  let friendlyName = null;
  let matchedService = null;
  let matchedPort;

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
      const ptr = readDnsName(buf, rdataStart);
      if (ptr && ptr.name) {
        const short = ptr.name.split('._')[0];
        if (!friendlyName && short) friendlyName = short;
      }
    } else if (type === 33 && rdLength >= 6) {
      matchedPort = buf.readUInt16BE(rdataStart + 4);
    } else if (type === 16) {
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

function parseSsdpResponse(text, remoteAddress) {
  if (!/^HTTP\/1\.[01]\s+200\b/i.test(text.trimStart())) return null;
  const headers = new Map();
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

  let port;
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

function stopLanScan() {
  if (!activeScan) return;
  const s = activeScan;
  activeScan = null;
  s.cancel();
}

function runLanDiscovery(emitIncremental = false) {
  stopLanScan();

  const addrs = getLocalLanAddresses();
  const hasRoutableLan = addrs.some((ip) => !ip.startsWith('169.254.'));

  if (!hasRoutableLan) {
    const result = {
      devices: [],
      localNetworkReachable: false,
      message: 'No active local Wi-Fi or Ethernet network detected. Connect to the same network as your projector and scan again.',
    };
    if (emitIncremental && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('lumenmap:nativeScanState', {
        status: 'unavailable',
        localNetworkReachable: false,
        message: result.message,
      });
    }
    return Promise.resolve(result);
  }

  if (emitIncremental && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lumenmap:nativeScanState', {
      status: 'scanning',
      localNetworkReachable: true,
      message: 'Scanning local network via SSDP/DIAL and mDNS…',
    });
  }

  return new Promise((resolve) => {
    const foundMap = new Map();
    let closed = false;
    const ssdpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const mdnsSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    const finish = (errMessage, cancelled = false) => {
      if (closed) return;
      closed = true;
      if (activeScan && activeScan.cancel === cancelFn) activeScan = null;
      clearTimeout(timer);
      try { ssdpSocket.close(); } catch { /* ignore */ }
      try { mdnsSocket.close(); } catch { /* ignore */ }
      const devices = Array.from(foundMap.values()).slice(0, MAX_DISCOVERED_DEVICES);
      const message = cancelled
        ? 'Scan stopped.'
        : errMessage ||
          (devices.length > 0
            ? `Found ${devices.length} nearby display${devices.length === 1 ? '' : 's'} on your network.`
            : 'No projectors found. Ensure your projector and PC share the same Wi-Fi network and Windows Firewall allows local UDP discovery.');
      if (emitIncremental && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('lumenmap:nativeScanState', {
          status: errMessage ? 'error' : 'done',
          localNetworkReachable: !errMessage,
          message,
        });
      }
      resolve({
        devices,
        localNetworkReachable: !errMessage,
        message,
      });
    };

    const cancelFn = () => finish(undefined, true);
    const timer = setTimeout(() => finish(), DISCOVER_TIMEOUT_MS);
    activeScan = { cancel: cancelFn };

    const addDevice = (d) => {
      if (foundMap.size >= MAX_DISCOVERED_DEVICES) return;
      const key = `${d.address ?? d.id}_${d.source}`;
      if (!foundMap.has(key)) {
        foundMap.set(key, d);
        if (emitIncremental && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(
            'lumenmap:nativeScanResults',
            Array.from(foundMap.values()),
          );
        }
      }
    };

    ssdpSocket.on('error', () => {
      // Non-fatal: still listen on mDNS socket
    });
    mdnsSocket.on('error', () => {
      // Non-fatal: still listen on SSDP socket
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
          // ignore restricted interface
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
        // ignore restricted interface
      }
    });
  });
}

function enumerateDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, idx) => {
    const scaleFactor = d.scaleFactor || 1;
    return {
      id: `electron_disp_${d.id}`,
      displayId: d.id,
      label: d.label || (d.id === primary.id ? 'Primary Display' : `External Display ${idx}`),
      left: Math.round(d.bounds.x),
      top: Math.round(d.bounds.y),
      width: Math.round(d.size.width * scaleFactor),
      height: Math.round(d.size.height * scaleFactor),
      isPrimary: d.id === primary.id,
      refreshRate: typeof d.displayFrequency === 'number' && d.displayFrequency > 0 ? Math.round(d.displayFrequency) : undefined,
      scaleFactor,
      isNative: true,
    };
  });
}

async function handleMediaProxy(reqUrl, res) {
  const result = await executeMediaProxy(reqUrl.searchParams.get('url') || '');
  if (result.body) {
    res.writeHead(result.status, result.headers || { 'Content-Type': 'application/octet-stream' });
    res.end(result.body);
    return;
  }
  sendJson(res, result.status, result.json || { error: 'Proxy request failed' });
}

async function handleOnlineSearch(reqUrl, res) {
  const result = await executeOnlineSearch({
    source: reqUrl.searchParams.get('source') || undefined,
    q: reqUrl.searchParams.get('q') || undefined,
    url: reqUrl.searchParams.get('url') || undefined,
  });
  sendJson(res, result.status, result.json || { items: [] });
}

function resolveDistDir() {
  const packagedDist = path.join(__dirname, 'dist');
  if (fs.existsSync(path.join(packagedDist, 'index.html'))) {
    return path.resolve(packagedDist);
  }
  return path.resolve(__dirname, '..', 'dist');
}

function confineWindowNavigation(win, allowedOrigin) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      try {
        if (new URL(url).origin !== allowedOrigin) {
          void shell.openExternal(url);
        }
      } catch {
        // ignore invalid URL
      }
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.origin !== allowedOrigin) {
        event.preventDefault();
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          void shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const distDir = resolveDistDir();
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname === '/api/health') {
          sendJson(res, 200, { ok: true, runtime: 'electron-desktop' });
          return;
        }
        if (reqUrl.pathname === '/api/network-info') {
          sendJson(res, 200, {
            port: serverPort,
            lanAddresses: getLocalLanAddresses(),
            loopbackOnly: true,
          });
          return;
        }
        if (reqUrl.pathname === '/api/discover' && req.method === 'POST') {
          const result = await runLanDiscovery(false);
          sendJson(res, 200, result);
          return;
        }
        if (reqUrl.pathname === '/api/media-proxy') {
          await handleMediaProxy(reqUrl, res);
          return;
        }
        if (reqUrl.pathname === '/api/online-search') {
          await handleOnlineSearch(reqUrl, res);
          return;
        }
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === '/' || relPath === '') relPath = '/index.html';
        const candidate = path.resolve(distDir, '.' + relPath);
        if (candidate !== distDir && !candidate.startsWith(distDir + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        let targetFile = candidate;
        if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
          targetFile = path.join(distDir, 'index.html');
        }
        if (!fs.existsSync(targetFile)) {
          res.writeHead(404);
          res.end('Build not found. Run npm run build first.');
          return;
        }
        const ext = path.extname(targetFile).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(targetFile).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local desktop server'));
        return;
      }
      httpServer = server;
      serverPort = addr.port;
      serverUrl = `http://127.0.0.1:${addr.port}`;
      resolve(serverUrl);
    });
  });
}

function notifyController(info) {
  currentDisplayInfo = {
    ...info,
    displays: enumerateDisplays(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lumenmap:externalDisplayChanged', currentDisplayInfo);
  }
}

function closeProjectorWindow() {
  projectorReady = false;
  projectorDisplayId = null;
  if (projectorWindow && !projectorWindow.isDestroyed()) {
    try {
      projectorWindow.close();
    } catch {
      // ignore
    }
  }
  projectorWindow = null;
}

function openProjectorWindowOnDisplay(display) {
  if (!serverUrl || !display) return false;
  closeProjectorWindow();
  manuallyDismissed = false;
  projectorDisplayId = display.id;
  projectorReady = false;

  const bounds = display.bounds;
  const scaleFactor = display.scaleFactor || 1;
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    fullscreen: true,
    autoHideMenuBar: true,
    skipTaskbar: true,
    backgroundColor: '#000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  confineWindowNavigation(win, serverUrl);

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.setBounds(bounds);
      win.setFullScreen(true);
      win.showInactive();
    }
  });

  win.webContents.on('did-finish-load', () => {
    projectorReady = true;
    if (lastStateJson && !win.isDestroyed()) {
      win.webContents.send('lumenmap:nativeState', lastStateJson);
    }
  });

  win.on('closed', () => {
    if (projectorWindow === win) {
      projectorWindow = null;
      projectorReady = false;
      projectorDisplayId = null;
      notifyController({ connected: false });
    }
  });

  projectorWindow = win;
  void win.loadURL(`${serverUrl}/?projector=1&native=1`);

  notifyController({
    connected: true,
    displayId: display.id,
    name: display.label || 'HDMI Projector',
    width: Math.round(display.size.width * scaleFactor),
    height: Math.round(display.size.height * scaleFactor),
  });
  return true;
}

function syncExternalDisplay() {
  if (!serverUrl) return;
  const primary = screen.getPrimaryDisplay();
  const allDisplays = screen.getAllDisplays();
  const external =
    allDisplays.find((d) => d.id === projectorDisplayId) ||
    allDisplays.find((d) => d.id !== primary.id);

  if (!external) {
    manuallyDismissed = false;
    closeProjectorWindow();
    notifyController({ connected: false });
    return;
  }

  if (manuallyDismissed) {
    notifyController({ connected: false });
    return;
  }

  if (!projectorWindow || projectorWindow.isDestroyed() || projectorDisplayId !== external.id) {
    openProjectorWindowOnDisplay(external);
    return;
  }

  const scaleFactor = external.scaleFactor || 1;
  notifyController({
    connected: true,
    displayId: external.id,
    name: external.label || 'HDMI Projector',
    width: Math.round(external.size.width * scaleFactor),
    height: Math.round(external.size.height * scaleFactor),
  });
}

function createMainWindow() {
  const packagedIcon = path.join(__dirname, 'assets', 'icon.png');
  const iconCandidate = fs.existsSync(packagedIcon)
    ? packagedIcon
    : path.join(__dirname, '..', 'assets', 'icon.png');
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'LumenMap Studio',
    backgroundColor: '#161424',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  confineWindowNavigation(win, serverUrl);

  win.webContents.on('did-finish-load', () => {
    syncExternalDisplay();
  });

  win.on('closed', () => {
    mainWindow = null;
    closeProjectorWindow();
    stopLanScan();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  mainWindow = win;
  void win.loadURL(serverUrl);
}

ipcMain.on('lumenmap:get-external-display-info', (event) => {
  event.returnValue = JSON.stringify({
    ...currentDisplayInfo,
    displays: enumerateDisplays(),
  });
});

ipcMain.on('lumenmap:get-all-displays', (event) => {
  event.returnValue = JSON.stringify(enumerateDisplays());
});

ipcMain.on('lumenmap:open-projector-on-display', (event, displayId) => {
  const target = screen.getAllDisplays().find((d) => d.id === displayId);
  event.returnValue = target ? openProjectorWindowOnDisplay(target) : false;
});

ipcMain.on('lumenmap:send-projector-state', (_event, stateJson) => {
  lastStateJson = stateJson;
  if (projectorWindow && !projectorWindow.isDestroyed() && projectorReady) {
    projectorWindow.webContents.send('lumenmap:nativeState', stateJson);
  }
});

ipcMain.on('lumenmap:send-audio-frame', (_event, audioJson) => {
  if (projectorWindow && !projectorWindow.isDestroyed() && projectorReady) {
    projectorWindow.webContents.send('lumenmap:nativeAudioFrame', audioJson);
  }
});

ipcMain.on('lumenmap:dismiss-projector', () => {
  manuallyDismissed = true;
  closeProjectorWindow();
  notifyController({ connected: false });
});

ipcMain.on('lumenmap:start-wireless-scan', () => {
  void runLanDiscovery(true);
});

ipcMain.on('lumenmap:stop-wireless-scan', () => {
  stopLanScan();
});

ipcMain.on('lumenmap:open-wireless-settings', () => {
  if (process.platform === 'win32') {
    shell.openExternal('ms-settings:connecteddevices').catch(() => {
      void shell.openExternal('ms-settings:display');
    });
  } else if (process.platform === 'darwin') {
    void shell.openExternal('x-apple.systempreferences:com.apple.preference.displays');
  }
});

ipcMain.on('lumenmap:set-keep-screen-on', (_event, enabled) => {
  if (enabled) {
    if (powerSaveId === null) {
      powerSaveId = powerSaveBlocker.start('prevent-display-sleep');
    }
  } else if (powerSaveId !== null) {
    if (powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveBlocker.stop(powerSaveId);
    }
    powerSaveId = null;
  }
});

app.whenReady().then(async () => {
  try {
    session.defaultSession.setDisplayMediaRequestHandler(
      async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ['screen'] });
          if (sources.length === 0) {
            callback({});
            return;
          }
          if (process.platform === 'win32') {
            callback({ video: sources[0], audio: 'loopback' });
          } else {
            callback({ video: sources[0] });
          }
        } catch {
          callback({});
        }
      },
      { useSystemPicker: false },
    );
  } catch {
    // Older Electron or restricted display capture
  }

  await startStaticServer();
  createMainWindow();

  screen.on('display-added', () => {
    manuallyDismissed = false;
    syncExternalDisplay();
  });
  screen.on('display-removed', () => {
    syncExternalDisplay();
  });
  screen.on('display-metrics-changed', () => {
    syncExternalDisplay();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  closeProjectorWindow();
  stopLanScan();
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      // ignore
    }
    httpServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
