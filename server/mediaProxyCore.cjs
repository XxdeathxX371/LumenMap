'use strict';

const dns = require('node:dns/promises');
const net = require('node:net');

const BLOCKED_RE = /\b(nsfw|nude|nudity|porn|xxx|stripper|strippers|erotic|sexy)\b/i;
const CHROME_MEDIA_RE =
  /favicon|logo|avatar|icon|sprite|default[-_]share|og[-_]image|placeholder|blank\.(?:gif|png|webp)|\/static\/images\//i;
const MAX_MEDIA_BYTES = 80 * 1024 * 1024;
const MAX_REDIRECT_HOPS = 4;

/**
 * Returns true if the IP address is invalid, loopback, private, link-local,
 * CGNAT, multicast, reserved, or IPv4-mapped to a disallowed range.
 */
function isDisallowedIp(ip) {
  if (typeof ip !== 'string' || !net.isIP(ip)) return true;
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('ff')
  ) {
    return true;
  }
  const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  if (!net.isIPv4(v4)) return false;
  const parts = v4.split('.').map((n) => parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * Validates that a hostname is syntactically non-local and that every DNS A/AAAA
 * record resolves strictly to a publicly routable IP address.
 */
async function ensurePublicHost(hostname) {
  const lower = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return false;
  }
  if (net.isIP(lower)) {
    return !isDisallowedIp(lower);
  }
  try {
    const records = await dns.lookup(lower, { all: true });
    return records.length > 0 && !records.some((r) => isDisallowedIp(r.address));
  } catch {
    return false;
  }
}

/**
 * Fetches an external http(s) URL while following redirects manually and
 * re-validating every redirect target against private/loopback/metadata IPs.
 */
async function safeFetchWithRedirects(rawUrl, options = {}, maxHops = MAX_REDIRECT_HOPS) {
  let currentUrl = String(rawUrl || '').trim();
  for (let hop = 0; hop <= maxHops; hop++) {
    let parsed;
    try {
      parsed = new URL(currentUrl);
    } catch {
      const err = new Error('Invalid URL');
      err.code = 'INVALID_URL';
      throw err;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      const err = new Error('Only http(s) URLs are allowed');
      err.code = 'INVALID_SCHEME';
      throw err;
    }
    if (!(await ensurePublicHost(parsed.hostname))) {
      const err = new Error('Private or local network addresses are blocked');
      err.code = 'BLOCKED_HOST';
      throw err;
    }

    const headers = Object.assign({}, options.headers || {});
    if (options.sendOriginReferer) {
      headers.Referer = `${parsed.origin}/`;
    }

    const res = await fetch(parsed.toString(), {
      method: options.method || 'GET',
      signal: options.signal,
      redirect: 'manual',
      headers,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      // Drain redirect body so socket is released cleanly
      try {
        await res.body?.cancel?.();
      } catch {
        // ignore
      }
      if (!location) {
        return { response: res, finalUrl: parsed.toString() };
      }
      if (hop === maxHops) {
        const err = new Error('Too many redirects');
        err.code = 'TOO_MANY_REDIRECTS';
        throw err;
      }
      currentUrl = new URL(location, parsed.toString()).toString();
      continue;
    }

    return { response: res, finalUrl: parsed.toString() };
  }
  const err = new Error('Too many redirects');
  err.code = 'TOO_MANY_REDIRECTS';
  throw err;
}

function resolveSafeUrl(rawHref, base) {
  try {
    const resolved = new URL(String(rawHref || '').trim(), base);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Shared handler core for GET /api/media-proxy?url=...
 */
async function executeMediaProxy(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { status: 400, json: { error: 'Invalid media URL' } };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { status: 400, json: { error: 'Only http(s) URLs are allowed' } };
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local')) {
    return { status: 403, json: { error: 'Local addresses are blocked' } };
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 12_000);
  try {
    const { response: upstream } = await safeFetchWithRedirects(trimmed, {
      signal: ac.signal,
      sendOriginReferer: true,
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (!upstream.ok) {
      return { status: upstream.status, json: { error: `Upstream HTTP ${upstream.status}` } };
    }
    const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!ctype.startsWith('image/') && !ctype.startsWith('video/')) {
      return { status: 415, json: { error: 'URL did not return an image, GIF, or video' } };
    }
    const len = Number(upstream.headers.get('content-length') || '0');
    if (len > MAX_MEDIA_BYTES) {
      return { status: 413, json: { error: 'File exceeds 80 MB limit' } };
    }
    const arr = Buffer.from(await upstream.arrayBuffer());
    if (arr.byteLength > MAX_MEDIA_BYTES) {
      return { status: 413, json: { error: 'File exceeds 80 MB limit' } };
    }
    return {
      status: 200,
      headers: {
        'Content-Type': ctype,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
      body: arr,
    };
  } catch (err) {
    if (err && (err.code === 'BLOCKED_HOST' || err.code === 'INVALID_SCHEME')) {
      return {
        status: err.code === 'BLOCKED_HOST' ? 403 : 400,
        json: { error: err.message },
      };
    }
    if (err && err.code === 'TOO_MANY_REDIRECTS') {
      return { status: 502, json: { error: 'Too many redirects while fetching media' } };
    }
    return { status: 502, json: { error: 'Failed to download media' } };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared handler core for GET /api/online-search?source=...&q=...&url=...
 */
async function executeOnlineSearch(params) {
  const sourceId = String(params.source || 'wallhaven').trim().toLowerCase();
  const rawQ = String(params.q || '').trim();
  const rawUrl = String(params.url || '').trim();

  let parsedSourceUrl = null;
  if (rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') parsedSourceUrl = u;
    } catch {
      // ignore invalid custom URL
    }
  }

  const hostLower = parsedSourceUrl ? parsedSourceUrl.hostname.toLowerCase() : '';
  const provider =
    sourceId === 'wallhaven' || hostLower === 'wallhaven.cc' || hostLower.endsWith('.wallhaven.cc')
      ? 'wallhaven'
      : sourceId === 'openverse' || hostLower === 'openverse.org' || hostLower.endsWith('.openverse.org')
        ? 'openverse'
        : sourceId === 'nasa' || hostLower === 'images.nasa.gov' || hostLower === 'images-api.nasa.gov'
          ? 'nasa'
          : sourceId === 'wikimedia' || hostLower === 'commons.wikimedia.org' || hostLower.endsWith('.wikimedia.org')
            ? 'wikimedia'
            : sourceId === 'archive' || hostLower === 'archive.org' || hostLower.endsWith('.archive.org')
              ? 'archive'
              : sourceId === 'unsplash' || hostLower.includes('unsplash.com')
                ? 'unsplash'
                : sourceId === 'pexels' || hostLower.includes('pexels.com')
                  ? 'pexels'
                  : 'custom';

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 14_000);

  try {
    if (provider === 'wallhaven') {
      const q = rawQ || 'neon abstract tunnel';
      const upstream = await fetch(
        `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&sorting=relevance&purity=100`,
        { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0' } },
      );
      if (!upstream.ok) return { status: upstream.status, json: { error: `Wallhaven search failed (${upstream.status})` } };
      const json = await upstream.json();
      const items = (json.data || [])
        .filter((item) => item.id && item.path)
        .slice(0, 18)
        .map((item) => {
          const ext = (item.path.split('.').pop() || 'jpg').toLowerCase();
          return {
            id: `wh_${item.id}`,
            title: `Wallhaven ${item.resolution || item.id}`,
            sourceLabel: 'Wallhaven',
            kind: ext === 'gif' ? 'gif' : 'image',
            previewUrl: (item.thumbs && (item.thumbs.large || item.thumbs.original)) || item.path,
            downloadUrl: item.path,
            fileName: `wallhaven_${item.id}.${ext}`,
            sizeBytes: item.file_size,
          };
        });
      return { status: 200, json: { items } };
    }

    if (provider === 'openverse') {
      const q = rawQ || 'neon abstract laser';
      const upstream = await fetch(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=18`,
        { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0 (https://lumenmap.app)' } },
      );
      if (!upstream.ok) return { status: upstream.status, json: { error: `Openverse search failed (${upstream.status})` } };
      const json = await upstream.json();
      const items = (json.results || [])
        .filter((r) => r.id && r.url && !BLOCKED_RE.test(r.title || ''))
        .slice(0, 18)
        .map((r) => {
          const isGif = r.filetype === 'gif' || /\.gif(\?|$)/i.test(r.url);
          const ext = (r.filetype || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          return {
            id: `ov_${r.id}`,
            title: (r.title || `Openverse ${r.id}`).slice(0, 54),
            sourceLabel: r.provider ? `Openverse · ${r.provider}` : 'Openverse',
            kind: isGif ? 'gif' : 'image',
            previewUrl: isGif ? r.url : r.thumbnail || r.url,
            downloadUrl: r.url,
            fileName: `openverse_${r.id.slice(0, 12)}.${ext}`,
          };
        });
      return { status: 200, json: { items } };
    }

    if (provider === 'nasa') {
      const q = rawQ || 'nebula galaxy';
      const upstream = await fetch(
        `https://images-api.nasa.gov/search?q=${encodeURIComponent(q)}&media_type=image`,
        { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0' } },
      );
      if (!upstream.ok) return { status: upstream.status, json: { error: `NASA search failed (${upstream.status})` } };
      const json = await upstream.json();
      const items = ((json.collection && json.collection.items) || [])
        .map((entry) => {
          const meta = entry.data && entry.data[0];
          const link = (entry.links && (entry.links.find((l) => l.href) || entry.links[0])) || null;
          if (!meta || !meta.nasa_id || !link || !link.href) return null;
          return {
            id: `nasa_${meta.nasa_id}`,
            title: (meta.title || meta.nasa_id).slice(0, 54),
            sourceLabel: 'NASA Visuals',
            kind: 'image',
            previewUrl: link.href,
            downloadUrl: link.href.replace(/~thumb\./i, '~orig.').replace(/~medium\./i, '~large.'),
            fileName: `nasa_${meta.nasa_id.replace(/[^a-zA-Z0-9_-]+/g, '_')}.jpg`,
          };
        })
        .filter(Boolean)
        .slice(0, 18);
      return { status: 200, json: { items } };
    }

    if (provider === 'wikimedia') {
      const q = rawQ || 'fractal animation gif';
      let items = [];
      try {
        const upstream = await fetch(
          `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=18&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=480&format=json&origin=*`,
          { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0 (https://lumenmap.app)' } },
        );
        if (upstream.ok) {
          const json = await upstream.json();
          if (!json.error) {
            const pages = Object.values((json.query && json.query.pages) || {});
            items = pages
              .map((p) => {
                const info = p.imageinfo && p.imageinfo[0];
                if (!info || !info.url || !p.pageid) return null;
                if (info.mime && !info.mime.startsWith('image/')) return null;
                const title = (p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').slice(0, 54);
                if (BLOCKED_RE.test(title)) return null;
                const isGif = info.mime === 'image/gif' || /\.gif(\?|$)/i.test(info.url);
                const extMatch = info.url.match(/\.([a-z0-9]{2,5})(?:$|\?)/i);
                const ext = extMatch ? extMatch[1].toLowerCase() : isGif ? 'gif' : 'jpg';
                return {
                  id: `wm_${p.pageid}`,
                  title: title || `Wikimedia ${p.pageid}`,
                  sourceLabel: 'Wikimedia Commons',
                  kind: isGif ? 'gif' : 'image',
                  previewUrl: isGif ? info.url : info.thumburl || info.url,
                  downloadUrl: info.url,
                  fileName: `wikimedia_${p.pageid}.${ext}`,
                  sizeBytes: info.size,
                };
              })
              .filter(Boolean)
              .slice(0, 18);
          }
        }
      } catch {
        // fallback below
      }
      if (items.length === 0) {
        const ovRes = await fetch(
          `https://api.openverse.org/v1/images/?source=wikimedia&extension=gif&q=${encodeURIComponent(rawQ || 'fractal')}&page_size=18`,
          { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0 (https://lumenmap.app)' } },
        );
        if (ovRes.ok) {
          const ovJson = await ovRes.json();
          let ovList = ovJson.results || [];
          if (ovList.length === 0) {
            const ovAnyRes = await fetch(
              `https://api.openverse.org/v1/images/?source=wikimedia&q=${encodeURIComponent(rawQ || 'fractal')}&page_size=18`,
              { signal: ac.signal, headers: { 'User-Agent': 'LumenMapStudio/1.0 (https://lumenmap.app)' } },
            );
            if (ovAnyRes.ok) ovList = (await ovAnyRes.json()).results || [];
          }
          items = ovList
            .filter((r) => r.id && r.url && !BLOCKED_RE.test(r.title || ''))
            .slice(0, 18)
            .map((r) => {
              const isGif = r.filetype === 'gif' || /\.gif(\?|$)/i.test(r.url);
              const ext = (r.filetype || (isGif ? 'gif' : 'jpg')).toLowerCase();
              return {
                id: `wm_ov_${r.id}`,
                title: (r.title || `Wikimedia ${r.id}`).slice(0, 54),
                sourceLabel: 'Wikimedia Commons',
                kind: isGif ? 'gif' : 'image',
                previewUrl: isGif ? r.url : r.thumbnail || r.url,
                downloadUrl: r.url,
                fileName: `wikimedia_${r.id.slice(0, 12)}.${ext}`,
              };
            });
        }
      }
      return { status: 200, json: { items } };
    }

    if (provider === 'archive') {
      const safeUserQuery = rawQ.replace(/[()":\\]/g, ' ').trim();
      const terms = safeUserQuery ? safeUserQuery.split(/\s+/).filter(Boolean).slice(0, 4) : [];
      const qClause =
        terms.length > 0
          ? `title:(${terms.join(' AND ')})`
          : 'title:(vj OR laser OR fractal OR kaleidoscope OR mandala)';
      const fullQuery = `${qClause} AND mediatype:(movies OR image) AND format:("Animated GIF")`;
      const upstream = await fetch(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQuery)}&fl[]=identifier,title,downloads&sort[]=downloads+desc&rows=12&output=json`,
        { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0' } },
      );
      if (!upstream.ok) return { status: upstream.status, json: { error: `Internet Archive search failed (${upstream.status})` } };
      const json = await upstream.json();
      const docs = ((json.response && json.response.docs) || [])
        .filter((d) => d.identifier && !BLOCKED_RE.test(`${d.title || ''} ${d.identifier}`))
        .slice(0, 6);
      const items = [];
      await Promise.all(
        docs.map(async (doc) => {
          try {
            const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, {
              signal: ac.signal,
              headers: { 'User-Agent': 'Mozilla/5.0' },
            });
            if (!metaRes.ok) return;
            const metaJson = await metaRes.json();
            const gifFiles = (metaJson.result || [])
              .filter((f) => f.name && /\.gif$/i.test(f.name) && !f.name.includes('__ia_thumb') && !BLOCKED_RE.test(f.name))
              .slice(0, 3);
            for (const gf of gifFiles) {
              const encodedPath = gf.name.split('/').map(encodeURIComponent).join('/');
              const rawFileUrl = `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodedPath}`;
              const sizeBytes = gf.size ? parseInt(gf.size, 10) : undefined;
              if (sizeBytes && sizeBytes > 24 * 1024 * 1024) continue;
              const cleanName = gf.name.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || doc.title || doc.identifier;
              items.push({
                id: `${doc.identifier}:${gf.name}`,
                title: cleanName.slice(0, 60),
                sourceLabel: 'Internet Archive',
                kind: 'gif',
                previewUrl: rawFileUrl,
                downloadUrl: rawFileUrl,
                fileName: `${cleanName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'projection_loop'}.gif`,
                sizeBytes,
              });
            }
          } catch {
            // ignore unreachable collection metadata
          }
        }),
      );
      return { status: 200, json: { items: items.slice(0, 18) } };
    }

    if (provider === 'unsplash' || provider === 'pexels') {
      return {
        status: 200,
        json: {
          items: [],
          message: `${provider === 'unsplash' ? 'Unsplash' : 'Pexels'} blocks automated search without login. Switch to Openverse, Wallhaven, or NASA Visuals, or open ${provider}.com and paste a direct image URL above.`,
        },
      };
    }

    if (!parsedSourceUrl) {
      return {
        status: 200,
        json: { items: [], message: 'This source requires opening the website directly and pasting a media URL above.' },
      };
    }
    if (!(await ensurePublicHost(hostLower))) {
      return { status: 403, json: { error: 'Private or invalid source address is blocked' } };
    }

    const fetchSafeHtml = async (targetUrl) => {
      try {
        const { response: r, finalUrl } = await safeFetchWithRedirects(targetUrl, {
          signal: ac.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; LumenMapStudio/1.0)',
            Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          },
        });
        if (!r.ok) return null;
        const raw = await r.text();
        const bodyIdx = raw.search(/<body\b/i);
        const bodyHtml = (bodyIdx >= 0 ? raw.slice(bodyIdx) : raw).slice(0, 700_000);
        return { html: bodyHtml, finalUrl };
      } catch {
        return null;
      }
    };

    const pickBestVideoUrl = (candidates) => {
      const clean = Array.from(new Set(candidates)).filter((u) => !CHROME_MEDIA_RE.test(u) && !BLOCKED_RE.test(u));
      if (clean.length === 0) return null;
      const fullDownload = clean.find((u) => /\/files\/.*\.(?:mp4|webm)/i.test(u) && !/-preview\./i.test(u));
      if (fullDownload) return fullDownload;
      const nonPreview = clean.find((u) => !/-preview\.(?:mp4|webm)/i.test(u));
      return nonPreview || clean[0];
    };

    const candidatePages = [];
    if (rawQ && !parsedSourceUrl.search) {
      const sUrl = new URL(parsedSourceUrl.toString());
      sUrl.searchParams.set('s', rawQ);
      candidatePages.push(sUrl.toString());
      const qUrl = new URL(parsedSourceUrl.toString());
      qUrl.searchParams.set('q', rawQ);
      candidatePages.push(qUrl.toString());
    }
    candidatePages.push(parsedSourceUrl.toString());

    let loadedPage = null;
    let fallbackPage = null;
    for (const pageCandidate of candidatePages) {
      const fetched = await fetchSafeHtml(pageCandidate);
      if (!fetched) continue;
      if (!fallbackPage) fallbackPage = fetched;
      const hasMediaCards =
        /<(?:video|source)\b/i.test(fetched.html) ||
        /<img\b[^>]*(?:src|data-src)=["'][^"']+["']/i.test(fetched.html);
      if (hasMediaCards) {
        loadedPage = fetched;
        break;
      }
    }
    if (!loadedPage) loadedPage = fallbackPage;

    if (!loadedPage) {
      return {
        status: 200,
        json: {
          items: [],
          message: `Open ${parsedSourceUrl.hostname} in your browser, copy a direct image/GIF/video link, and paste it above.`,
        },
      };
    }

    const { html, finalUrl } = loadedPage;
    const baseOrigin = new URL(finalUrl).origin;
    const cardRe = /<a\b[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]{1,4800}?)<\/a>/gi;
    const cards = [];
    const seenCardKeys = new Set();
    let cardMatch;
    while ((cardMatch = cardRe.exec(html)) !== null && cards.length < 18) {
      const href = cardMatch[1];
      const inner = cardMatch[2];
      const resolvedHref = resolveSafeUrl(href, finalUrl);
      if (!resolvedHref) continue;

      const vidAttrMatch = inner.match(
        /<(?:video|source)\b[^>]*\b(?:data-src|src)=["']([^"']+\.(?:mp4|webm|m4v)(?:\?[^"']*)?)["']/i,
      );
      const imgAttrMatch = inner.match(
        /<img\b[^>]*\b(?:src|data-src|data-lazy-src)=["']([^"']+)["']/i,
      );
      const rawVid = vidAttrMatch ? resolveSafeUrl(vidAttrMatch[1], finalUrl) : null;
      const rawImg = imgAttrMatch ? resolveSafeUrl(imgAttrMatch[1], finalUrl) : null;

      if (!rawVid && (!rawImg || CHROME_MEDIA_RE.test(rawImg))) continue;

      const hMatch = inner.match(/<h[1-4]\b[^>]*>([^<]{2,100})<\/h[1-4]>/i);
      const altMatch = inner.match(/\balt=["']([^"']{2,100})["']/i);
      const ariaMatch = cardMatch[0].match(/\b(?:aria-label|title)=["']([^"']{2,100})["']/i);
      const rawTitle = (hMatch?.[1] || ariaMatch?.[1] || altMatch?.[1] || '').trim();
      const title = rawTitle
        .replace(/\s*(?:animated wallpaper preview|live wallpaper.*|— animated wallpaper)$/i, '')
        .trim();
      if (BLOCKED_RE.test(`${title} ${resolvedHref} ${rawImg || ''} ${rawVid || ''}`)) continue;

      const isDirectMediaHref = /\.(?:mp4|webm|gif|jpe?g|png|webp)(\?|$)/i.test(resolvedHref);
      const isSameOriginDetail =
        !isDirectMediaHref &&
        resolvedHref.startsWith(baseOrigin) &&
        resolvedHref !== finalUrl &&
        !/\/(?:tag|category|page|login|register|about|privacy|terms|contact)\b/i.test(resolvedHref);

      const key = `${resolvedHref}|${rawImg || ''}|${rawVid || ''}`;
      if (seenCardKeys.has(key)) continue;
      seenCardKeys.add(key);

      cards.push({
        title,
        thumbUrl: rawImg && !CHROME_MEDIA_RE.test(rawImg) ? rawImg : undefined,
        videoUrl: rawVid && !CHROME_MEDIA_RE.test(rawVid) ? rawVid : undefined,
        detailUrl: isSameOriginDetail ? resolvedHref : undefined,
      });
    }

    const cardsNeedingVideo = cards
      .filter((c) => c.detailUrl && (!c.videoUrl || /-preview\.(?:mp4|webm)/i.test(c.videoUrl)))
      .slice(0, 10);

    if (cardsNeedingVideo.length > 0) {
      await Promise.all(
        cardsNeedingVideo.map(async (card) => {
          const detail = await fetchSafeHtml(card.detailUrl);
          if (!detail) return;
          const vids = [];
          const tagVidRe =
            /<(?:video|source)\b[^>]*\b(?:src|data-src)=["']([^"']+\.(?:mp4|webm|m4v)(?:\?[^"']*)?)["']/gi;
          let vm;
          while ((vm = tagVidRe.exec(detail.html)) !== null) {
            const abs = resolveSafeUrl(vm[1], detail.finalUrl);
            if (abs) vids.push(abs);
          }
          const rawVidRe = /https?:\/\/[^\s"'<>()]+?\.(?:mp4|webm)(?:\?[^\s"'<>()]*)?/gi;
          while ((vm = rawVidRe.exec(detail.html)) !== null) {
            vids.push(vm[0]);
          }
          const best = pickBestVideoUrl(vids);
          if (best) card.videoUrl = best;
        }),
      );
    }

    const resultItems = [];
    const seenDownloadUrls = new Set();
    for (let i = 0; i < cards.length && resultItems.length < 18; i++) {
      const card = cards[i];
      const targetUrl = card.videoUrl || card.thumbUrl;
      if (!targetUrl || seenDownloadUrls.has(targetUrl)) continue;
      seenDownloadUrls.add(targetUrl);

      const isVideo = /\.(mp4|webm|m4v)(\?|$)/i.test(targetUrl);
      const isGif = /\.gif(\?|$)/i.test(targetUrl);
      const leaf = decodeURIComponent(targetUrl.split('/').pop().split('?')[0] || `media_${i + 1}`);
      const cleanTitle =
        card.title ||
        leaf.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
        `Media ${resultItems.length + 1}`;
      const ext = isVideo ? 'mp4' : isGif ? 'gif' : leaf.split('.').pop() || 'png';
      const safeFileLeaf =
        cleanTitle
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48) || `media_${i + 1}`;

      resultItems.push({
        id: `custom_${resultItems.length}_${safeFileLeaf}`,
        title: cleanTitle.slice(0, 56),
        sourceLabel: parsedSourceUrl.hostname,
        kind: isVideo ? 'video' : isGif ? 'gif' : 'image',
        previewUrl: card.thumbUrl || targetUrl,
        posterUrl: card.thumbUrl,
        downloadUrl: targetUrl,
        fileName: /\.(mp4|webm|gif|png|jpe?g|webp)$/i.test(leaf)
          ? leaf.slice(0, 64)
          : `${safeFileLeaf}.${ext}`,
      });
    }

    if (resultItems.length === 0) {
      const videosAndGifs = [];
      const images = [];
      const seenFlat = new Set();
      const vidTagRe =
        /<(?:video|source)\b[^>]*\b(?:src|data-src|data-lazy-src)=["']([^"']+\.(?:mp4|webm|m4v)(?:\?[^"']*)?)["']/gi;
      let m;
      while ((m = vidTagRe.exec(html)) !== null) {
        const abs = resolveSafeUrl(m[1], finalUrl);
        if (abs && !CHROME_MEDIA_RE.test(abs) && !BLOCKED_RE.test(abs) && !seenFlat.has(abs)) {
          seenFlat.add(abs);
          videosAndGifs.push(abs);
        }
      }
      const mediaRe = /https?:\/\/[^\s"'<>()]+?\.(?:mp4|webm|gif|jpe?g|png|webp)(?:\?[^\s"'<>()]*)?/gi;
      while ((m = mediaRe.exec(html)) !== null && videosAndGifs.length + images.length < 36) {
        const candidate = m[0];
        if (CHROME_MEDIA_RE.test(candidate) || BLOCKED_RE.test(candidate) || seenFlat.has(candidate)) continue;
        seenFlat.add(candidate);
        if (/\.(mp4|webm|gif)(\?|$)/i.test(candidate)) {
          videosAndGifs.push(candidate);
        } else {
          images.push(candidate);
        }
      }
      const combined = [...videosAndGifs, ...images].slice(0, 18);
      combined.forEach((mediaUrl, idx) => {
        const isVideo = /\.(mp4|webm)(\?|$)/i.test(mediaUrl);
        const isGif = /\.gif(\?|$)/i.test(mediaUrl);
        const leaf = decodeURIComponent(mediaUrl.split('/').pop().split('?')[0] || `media_${idx + 1}`);
        resultItems.push({
          id: `custom_flat_${idx}_${leaf}`,
          title: leaf.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 50) || `Media ${idx + 1}`,
          sourceLabel: parsedSourceUrl.hostname,
          kind: isVideo ? 'video' : isGif ? 'gif' : 'image',
          previewUrl: mediaUrl,
          downloadUrl: mediaUrl,
          fileName: leaf.slice(0, 64),
        });
      });
    }

    return {
      status: 200,
      json: {
        items: resultItems,
        message:
          resultItems.length === 0
            ? `Open ${parsedSourceUrl.hostname} directly to browse, then paste a direct media URL above.`
            : undefined,
      },
    };
  } catch {
    return { status: 502, json: { error: 'Search request failed. Check your internet connection.' } };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  isDisallowedIp,
  ensurePublicHost,
  safeFetchWithRedirects,
  executeMediaProxy,
  executeOnlineSearch,
};
