import { ProjectData } from '../types/studio';

const DB_NAME = 'lumenmap_offline_store_v1';
const DB_VERSION = 1;
const MEDIA_STORE = 'media';
const AUTOSAVE_STORE = 'autosaves';
const MAX_AUTOSAVES = 3;
export const IDB_MEDIA_PREFIX = 'idb:';

export type StoredMediaKind = 'image' | 'video' | 'depth' | 'background';

export interface StoredMediaMeta {
  id: string;
  kind: StoredMediaKind;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StoredMediaRecord extends StoredMediaMeta {
  blob: Blob;
}

export interface AutosaveSnapshot {
  id: string;
  savedAt: string;
  projectName: string;
  shapeCount: number;
  data: ProjectData;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(AUTOSAVE_STORE)) {
          db.createObjectStore(AUTOSAVE_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function makeIdbMediaRef(id: string): string {
  return `${IDB_MEDIA_PREFIX}${id}`;
}

export function isIdbMediaRef(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith(IDB_MEDIA_PREFIX);
}

export function extractIdbMediaId(ref: string): string {
  return ref.slice(IDB_MEDIA_PREFIX.length);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const isBase64 = header.includes(';base64');
    if (isBase64) {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  } catch {
    return null;
  }
}

export async function putMediaBlob(
  kind: StoredMediaKind,
  blob: Blob,
  customId?: string,
): Promise<string | null> {
  const db = await openDatabase();
  if (!db) return null;
  const id =
    customId ||
    `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredMediaRecord = {
    id,
    kind,
    mimeType: blob.type || 'application/octet-stream',
    sizeBytes: blob.size,
    blob,
    createdAt: new Date().toISOString(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE, 'readwrite');
      tx.objectStore(MEDIA_STORE).put(record);
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getMediaBlob(id: string): Promise<Blob | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).get(id);
      req.onsuccess = () => {
        const res = req.result as StoredMediaRecord | undefined;
        resolve(res?.blob ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listMediaMeta(): Promise<StoredMediaMeta[]> {
  const db = await openDatabase();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as StoredMediaRecord[] | undefined) ?? [];
        resolve(
          items.map(({ id, kind, mimeType, sizeBytes, createdAt }) => ({
            id,
            kind,
            mimeType,
            sizeBytes,
            createdAt,
          })),
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getMediaStorageStats(): Promise<{ count: number; totalBytes: number }> {
  const items = await listMediaMeta();
  let totalBytes = 0;
  for (const item of items) totalBytes += item.sizeBytes || 0;
  return { count: items.length, totalBytes };
}

export async function cleanupOrphanMedia(
  referencedIds: Set<string>,
): Promise<{ removedCount: number; freedBytes: number }> {
  const db = await openDatabase();
  if (!db) return { removedCount: 0, freedBytes: 0 };
  const all = await listMediaMeta();
  const orphans = all.filter((item) => !referencedIds.has(item.id));
  if (orphans.length === 0) return { removedCount: 0, freedBytes: 0 };

  let freedBytes = 0;
  for (const orphan of orphans) freedBytes += orphan.sizeBytes || 0;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE);
      for (const orphan of orphans) store.delete(orphan.id);
      tx.oncomplete = () => resolve({ removedCount: orphans.length, freedBytes });
      tx.onerror = () => resolve({ removedCount: 0, freedBytes: 0 });
    } catch {
      resolve({ removedCount: 0, freedBytes: 0 });
    }
  });
}

export function collectProjectMediaIds(projects: ProjectData[]): Set<string> {
  const ids = new Set<string>();
  const scanString = (val?: string | null) => {
    if (val && isIdbMediaRef(val)) ids.add(extractIdbMediaId(val));
  };
  for (const proj of projects) {
    scanString(proj.background?.photoDataUrl);
    scanString(proj.background?.frozenFrameDataUrl);
    for (const shape of proj.shapes ?? []) {
      scanString(shape.mediaDataUrl);
      scanString(shape.depthMapDataUrl);
      scanString(shape.videoDataUrl);
      scanString(shape.sketchDataUrl);
    }
    for (const scene of proj.scenes ?? []) {
      for (const shape of scene.shapes ?? []) {
        scanString(shape.mediaDataUrl);
        scanString(shape.depthMapDataUrl);
        scanString(shape.videoDataUrl);
        scanString(shape.sketchDataUrl);
      }
    }
  }
  return ids;
}

const blobUrlToIdbRef = new Map<string, string>();
const idbRefToBlobUrl = new Map<string, string>();

export function getIdbRefForBlobUrl(blobUrl?: string): string | undefined {
  if (!blobUrl) return undefined;
  return blobUrlToIdbRef.get(blobUrl);
}

/**
 * Persists a freshly imported Blob/File (e.g. from <input type="file">) into IndexedDB
 * right away and records bidirectional mappings so both HDMI Presentation WebViews
 * and wireless chunk transfers can reference a stable `idb:<key>`.
 */
export async function registerMediaFileInIdb(
  blobUrl: string,
  kind: StoredMediaKind,
  blob: Blob,
): Promise<string | null> {
  const existing = blobUrlToIdbRef.get(blobUrl);
  if (existing) return existing;
  const id = await putMediaBlob(kind, blob);
  if (!id) return null;
  const ref = makeIdbMediaRef(id);
  blobUrlToIdbRef.set(blobUrl, ref);
  idbRefToBlobUrl.set(ref, blobUrl);
  return ref;
}

/**
 * Caches an incoming remote media Blob (received via wireless chunked sync)
 * under its canonical `idb:<id>` key in IndexedDB and returns a local `blob:` URL.
 */
export async function cacheIncomingMediaBlob(
  refOrId: string,
  kind: StoredMediaKind,
  blob: Blob,
): Promise<{ ref: string; blobUrl: string }> {
  const id = isIdbMediaRef(refOrId) ? extractIdbMediaId(refOrId) : refOrId;
  const ref = makeIdbMediaRef(id);
  const existingUrl = idbRefToBlobUrl.get(ref);
  if (existingUrl) {
    return { ref, blobUrl: existingUrl };
  }
  await putMediaBlob(kind, blob, id);
  const blobUrl = URL.createObjectURL(blob);
  blobUrlToIdbRef.set(blobUrl, ref);
  idbRefToBlobUrl.set(ref, blobUrl);
  return { ref, blobUrl };
}

/**
 * Resolves an `idb:` reference or mapped `blob:`/`data:` media string back to a Blob
 * for wireless chunked transfer to remote projector browsers.
 */
export async function resolveMediaBlobForTransfer(
  val?: string,
): Promise<{ ref: string; blob: Blob; mimeType: string } | null> {
  if (!val) return null;
  const mappedRef = isIdbMediaRef(val) ? val : blobUrlToIdbRef.get(val);
  if (mappedRef) {
    const blob = await getMediaBlob(extractIdbMediaId(mappedRef));
    if (blob) {
      return { ref: mappedRef, blob, mimeType: blob.type || 'application/octet-stream' };
    }
  }
  if (val.startsWith('blob:')) {
    try {
      const resp = await fetch(val);
      if (resp.ok) {
        const blob = await resp.blob();
        const kind: StoredMediaKind = blob.type.startsWith('video/') ? 'video' : 'image';
        const ref = await registerMediaFileInIdb(val, kind, blob);
        if (ref) {
          return { ref, blob, mimeType: blob.type || 'application/octet-stream' };
        }
      }
    } catch {
      // ignore unreachable blob
    }
  }
  if (val.startsWith('data:')) {
    const blob = dataUrlToBlob(val);
    if (blob) {
      const kind: StoredMediaKind = blob.type.startsWith('video/') ? 'video' : 'image';
      const id = await putMediaBlob(kind, blob);
      if (id) {
        return { ref: makeIdbMediaRef(id), blob, mimeType: blob.type || 'application/octet-stream' };
      }
    }
  }
  return null;
}

/**
 * Synchronous conversion of any known `blob:` URLs on a project into their `idb:` keys
 * before sending a sync packet across separate WebViews or WebSocket rooms.
 */
export function convertBlobUrlsToIdbRefsForSync(project: ProjectData): ProjectData {
  const toSyncStr = (val?: string): string | undefined => {
    if (!val) return val;
    return blobUrlToIdbRef.get(val) ?? val;
  };
  const mapShape = (sh: ProjectData['shapes'][number]) => ({
    ...sh,
    mediaDataUrl: toSyncStr(sh.mediaDataUrl),
    depthMapDataUrl: toSyncStr(sh.depthMapDataUrl),
    videoDataUrl: toSyncStr(sh.videoDataUrl),
    sketchDataUrl: toSyncStr(sh.sketchDataUrl),
  });
  return {
    ...project,
    background: {
      ...project.background,
      photoDataUrl: toSyncStr(project.background?.photoDataUrl),
      frozenFrameDataUrl: toSyncStr(project.background?.frozenFrameDataUrl),
    },
    shapes: (project.shapes ?? []).map(mapShape),
    scenes: (project.scenes ?? []).map((sc) => ({
      ...sc,
      shapes: (sc.shapes ?? []).map(mapShape),
    })),
  };
}

/**
 * Offloads large inline data: URLs (>256 KB) into IndexedDB and converts any
 * hydrated blob: URLs back into their persistent `idb:` reference keys so
 * project JSON stays tiny inside localStorage and survives app restarts.
 */
export async function offloadProjectMediaToIdb(project: ProjectData): Promise<ProjectData> {
  const MIN_INLINE_BYTES = 256 * 1024;
  let changed = false;

  const maybeOffload = async (
    value: string | undefined,
    kind: StoredMediaKind,
  ): Promise<string | undefined> => {
    if (!value) return value;
    const mappedRef = blobUrlToIdbRef.get(value);
    if (mappedRef) {
      changed = true;
      return mappedRef;
    }
    if (!value.startsWith('data:') || value.length < MIN_INLINE_BYTES) return value;
    const blob = dataUrlToBlob(value);
    if (!blob) return value;
    const id = await putMediaBlob(kind, blob);
    if (!id) return value;
    changed = true;
    return makeIdbMediaRef(id);
  };

  const nextBackground = {
    ...project.background,
    photoDataUrl: await maybeOffload(project.background?.photoDataUrl, 'background'),
    frozenFrameDataUrl: await maybeOffload(project.background?.frozenFrameDataUrl, 'background'),
  };

  const offloadShape = async (shape: ProjectData['shapes'][number]) => {
    const mediaDataUrl = await maybeOffload(shape.mediaDataUrl, 'image');
    const depthMapDataUrl = await maybeOffload(shape.depthMapDataUrl, 'depth');
    const videoDataUrl = await maybeOffload(shape.videoDataUrl, 'video');
    const sketchDataUrl = await maybeOffload(shape.sketchDataUrl, 'image');
    if (
      mediaDataUrl === shape.mediaDataUrl &&
      depthMapDataUrl === shape.depthMapDataUrl &&
      videoDataUrl === shape.videoDataUrl &&
      sketchDataUrl === shape.sketchDataUrl
    ) {
      return shape;
    }
    return { ...shape, mediaDataUrl, depthMapDataUrl, videoDataUrl, sketchDataUrl };
  };

  const nextShapes = await Promise.all((project.shapes ?? []).map(offloadShape));
  const nextScenes = project.scenes
    ? await Promise.all(
        project.scenes.map(async (scene) => ({
          ...scene,
          shapes: await Promise.all((scene.shapes ?? []).map(offloadShape)),
        })),
      )
    : project.scenes;

  if (!changed) return project;
  return {
    ...project,
    background: nextBackground,
    shapes: nextShapes,
    scenes: nextScenes,
  };
}

/**
 * Hydrates any `idb:` references on a project into temporary browser object URLs
 * for instant WebGL/image/video playback. Returns the hydrated project and whether any ref changed.
 */
export async function hydrateProjectMediaRefs(
  project: ProjectData,
): Promise<{ project: ProjectData; changed: boolean }> {
  let changed = false;
  const cache = new Map<string, string>();

  const resolveRef = async (val: string | undefined): Promise<string | undefined> => {
    if (!val || !isIdbMediaRef(val)) return val;
    const knownUrl = idbRefToBlobUrl.get(val);
    if (knownUrl) {
      changed = true;
      return knownUrl;
    }
    const cached = cache.get(val);
    if (cached) {
      changed = true;
      return cached;
    }
    const blob = await getMediaBlob(extractIdbMediaId(val));
    if (!blob) return val;
    const url = URL.createObjectURL(blob);
    blobUrlToIdbRef.set(url, val);
    idbRefToBlobUrl.set(val, url);
    cache.set(val, url);
    changed = true;
    return url;
  };

  const nextBackground = {
    ...project.background,
    photoDataUrl: await resolveRef(project.background?.photoDataUrl),
    frozenFrameDataUrl: await resolveRef(project.background?.frozenFrameDataUrl),
  };

  const hydrateShape = async (shape: ProjectData['shapes'][number]) => ({
    ...shape,
    mediaDataUrl: await resolveRef(shape.mediaDataUrl),
    depthMapDataUrl: await resolveRef(shape.depthMapDataUrl),
    videoDataUrl: await resolveRef(shape.videoDataUrl),
    sketchDataUrl: await resolveRef(shape.sketchDataUrl),
  });

  const nextShapes = await Promise.all((project.shapes ?? []).map(hydrateShape));
  const nextScenes = project.scenes
    ? await Promise.all(
        project.scenes.map(async (scene) => ({
          ...scene,
          shapes: await Promise.all((scene.shapes ?? []).map(hydrateShape)),
        })),
      )
    : project.scenes;

  return {
    project: changed
      ? {
          ...project,
          background: nextBackground,
          shapes: nextShapes,
          scenes: nextScenes,
        }
      : project,
    changed,
  };
}

export async function saveAutosaveSnapshot(data: ProjectData): Promise<AutosaveSnapshot | null> {
  const db = await openDatabase();
  if (!db) return null;
  const savedAt = new Date().toISOString();
  const snapshot: AutosaveSnapshot = {
    id: `auto_${Date.now()}`,
    savedAt,
    projectName: data.name || 'Untitled Project',
    shapeCount: data.shapes?.length ?? 0,
    data,
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTOSAVE_STORE, 'readwrite');
      const store = tx.objectStore(AUTOSAVE_STORE);
      store.put(snapshot);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const list = ((getAllReq.result as AutosaveSnapshot[] | undefined) ?? []).sort(
          (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
        );
        for (const old of list.slice(MAX_AUTOSAVES)) {
          store.delete(old.id);
        }
      };
      tx.oncomplete = () => resolve(snapshot);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listAutosaveSnapshots(): Promise<AutosaveSnapshot[]> {
  const db = await openDatabase();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTOSAVE_STORE, 'readonly');
      const req = tx.objectStore(AUTOSAVE_STORE).getAll();
      req.onsuccess = () => {
        const list = ((req.result as AutosaveSnapshot[] | undefined) ?? []).sort(
          (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
        );
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getLatestAutosaveSnapshot(): Promise<AutosaveSnapshot | null> {
  const list = await listAutosaveSnapshots();
  return list[0] ?? null;
}
