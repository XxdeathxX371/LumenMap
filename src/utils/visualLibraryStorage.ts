export type SavedVisualKind = 'image' | 'gif' | 'video';

export interface SavedVisualFolder {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedVisualMeta {
  id: string;
  name: string;
  kind: SavedVisualKind;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  folderId: string | null;
  sourceLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedVisualRecord extends SavedVisualMeta {
  blob: Blob;
}

const DB_NAME = 'lumenmap_saved_visuals_v1';
const DB_VERSION = 1;
const FOLDERS_STORE = 'folders';
const ITEMS_STORE = 'items';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openVisualLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FOLDERS_STORE)) {
          db.createObjectStore(FOLDERS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(ITEMS_STORE)) {
          db.createObjectStore(ITEMS_STORE, { keyPath: 'id' });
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

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function listVisualFolders(): Promise<SavedVisualFolder[]> {
  const db = await openVisualLibraryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FOLDERS_STORE, 'readonly');
      const req = tx.objectStore(FOLDERS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedVisualFolder[] | undefined) ?? [];
        resolve(rows.sort((a, b) => a.name.localeCompare(b.name)));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function createVisualFolder(name: string): Promise<SavedVisualFolder | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const db = await openVisualLibraryDb();
  if (!db) return null;
  const now = new Date().toISOString();
  const folder: SavedVisualFolder = {
    id: makeId('fld'),
    name: trimmed.slice(0, 60),
    createdAt: now,
    updatedAt: now,
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FOLDERS_STORE, 'readwrite');
      tx.objectStore(FOLDERS_STORE).put(folder);
      tx.oncomplete = () => resolve(folder);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function renameVisualFolder(folderId: string, newName: string): Promise<boolean> {
  const trimmed = newName.trim();
  if (!trimmed) return false;
  const db = await openVisualLibraryDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FOLDERS_STORE, 'readwrite');
      const store = tx.objectStore(FOLDERS_STORE);
      const getReq = store.get(folderId);
      getReq.onsuccess = () => {
        const existing = getReq.result as SavedVisualFolder | undefined;
        if (!existing) return;
        store.put({
          ...existing,
          name: trimmed.slice(0, 60),
          updatedAt: new Date().toISOString(),
        });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteVisualFolder(folderId: string): Promise<boolean> {
  const db = await openVisualLibraryDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([FOLDERS_STORE, ITEMS_STORE], 'readwrite');
      tx.objectStore(FOLDERS_STORE).delete(folderId);
      const itemStore = tx.objectStore(ITEMS_STORE);
      const getAllReq = itemStore.getAll();
      getAllReq.onsuccess = () => {
        const allItems = (getAllReq.result as SavedVisualRecord[] | undefined) ?? [];
        const now = new Date().toISOString();
        for (const item of allItems) {
          if (item.folderId === folderId) {
            itemStore.put({ ...item, folderId: null, updatedAt: now });
          }
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function listSavedVisuals(): Promise<SavedVisualRecord[]> {
  const db = await openVisualLibraryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readonly');
      const req = tx.objectStore(ITEMS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedVisualRecord[] | undefined) ?? [];
        resolve(
          rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveVisualToLibrary(input: {
  name: string;
  kind: SavedVisualKind;
  fileName: string;
  blob: Blob;
  folderId?: string | null;
  sourceLabel?: string;
}): Promise<SavedVisualRecord | null> {
  const db = await openVisualLibraryDb();
  if (!db) return null;
  const now = new Date().toISOString();
  const cleanTitle = input.name.trim() || input.fileName.replace(/\.[^.]+$/, '') || 'Saved Visual';
  const record: SavedVisualRecord = {
    id: makeId('vis'),
    name: cleanTitle.slice(0, 80),
    kind: input.kind,
    mimeType:
      input.blob.type ||
      (input.kind === 'video' ? 'video/mp4' : input.kind === 'gif' ? 'image/gif' : 'image/png'),
    fileName: input.fileName.slice(0, 100),
    sizeBytes: input.blob.size,
    folderId: input.folderId ?? null,
    sourceLabel: input.sourceLabel,
    createdAt: now,
    updatedAt: now,
    blob: input.blob,
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readwrite');
      tx.objectStore(ITEMS_STORE).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function renameSavedVisual(id: string, newName: string): Promise<boolean> {
  const trimmed = newName.trim();
  if (!trimmed) return false;
  const db = await openVisualLibraryDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readwrite');
      const store = tx.objectStore(ITEMS_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const existing = req.result as SavedVisualRecord | undefined;
        if (!existing) return;
        const extMatch = existing.fileName.match(/\.([a-z0-9]{2,5})$/i);
        const ext = extMatch ? `.${extMatch[1]}` : '';
        const sanitizedFile =
          trimmed.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'visual';
        store.put({
          ...existing,
          name: trimmed.slice(0, 80),
          fileName: ext && !sanitizedFile.toLowerCase().endsWith(ext.toLowerCase()) ? `${sanitizedFile}${ext}` : sanitizedFile,
          updatedAt: new Date().toISOString(),
        });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function duplicateSavedVisual(id: string): Promise<SavedVisualRecord | null> {
  const db = await openVisualLibraryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readwrite');
      const store = tx.objectStore(ITEMS_STORE);
      const req = store.get(id);
      let created: SavedVisualRecord | null = null;
      req.onsuccess = () => {
        const existing = req.result as SavedVisualRecord | undefined;
        if (!existing) return;
        const now = new Date().toISOString();
        const extMatch = existing.fileName.match(/(\.[a-z0-9]{2,5})$/i);
        const ext = extMatch ? extMatch[1] : '';
        const baseFile = ext ? existing.fileName.slice(0, -ext.length) : existing.fileName;
        created = {
          ...existing,
          id: makeId('vis'),
          name: `${existing.name} (Copy)`.slice(0, 80),
          fileName: `${baseFile}_copy${ext}`,
          createdAt: now,
          updatedAt: now,
        };
        store.put(created);
      };
      tx.oncomplete = () => resolve(created);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function moveSavedVisualsToFolder(
  ids: string[],
  folderId: string | null,
): Promise<boolean> {
  if (ids.length === 0) return true;
  const db = await openVisualLibraryDb();
  if (!db) return false;
  const idSet = new Set(ids);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readwrite');
      const store = tx.objectStore(ITEMS_STORE);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const allItems = (getAllReq.result as SavedVisualRecord[] | undefined) ?? [];
        const now = new Date().toISOString();
        for (const item of allItems) {
          if (idSet.has(item.id)) {
            store.put({ ...item, folderId, updatedAt: now });
          }
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteSavedVisuals(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const db = await openVisualLibraryDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ITEMS_STORE, 'readwrite');
      const store = tx.objectStore(ITEMS_STORE);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
