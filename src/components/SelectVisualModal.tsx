import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Brush,
  Camera,
  Check,
  Copy,
  Download,
  Film,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AudioReactiveSettings,
  EffectPreset,
  EffectSettings,
  VISUAL_CATALOG,
  VISUAL_CATEGORIES,
  VisualCategory,
} from '../types/studio';
import {
  getSmartRecipeGradient,
  getSmartRecipeIconId,
  SMART_REACTIVE_RECIPES,
  SmartReactiveRecipe,
} from '../data/livePresets';
import { SmartReactiveManagerModal, SmartRecipeIcon } from './SmartReactiveManagerModal';
import {
  downloadRemoteMediaFile,
  OnlineProjectorMediaItem,
  PROJECTOR_LOOP_PACKS,
  PROJECTOR_PACK_CATEGORIES,
  ProjectorLoopPackItem,
  ProjectorPackCategory,
  renderPackItemToGifBlob,
  searchOnlineProjectorMediaSources,
} from '../utils/projectorPacks';
import {
  createVisualFolder,
  deleteSavedVisuals,
  deleteVisualFolder,
  duplicateSavedVisual,
  listSavedVisuals,
  listVisualFolders,
  moveSavedVisualsToFolder,
  renameSavedVisual,
  renameVisualFolder,
  SavedVisualFolder,
  SavedVisualKind,
  SavedVisualRecord,
  saveVisualToLibrary,
} from '../utils/visualLibraryStorage';
import { FrameSnapEditor } from './FrameSnapEditor';
import { PatternGeneratorModal } from './PatternGeneratorModal';

const PackLoopPreview: React.FC<{ item: ProjectorLoopPackItem }> = ({ item }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let lastDraw = 0;
    const start = performance.now();

    const loop = (now: number) => {
      if (now - lastDraw >= 45) {
        lastDraw = now;
        const elapsed = Math.max(0, now - start);
        const t = (elapsed % 2400) / 2400;
        item.drawFrame(ctx, canvas.width, canvas.height, t);
      }
      raf = requestAnimationFrame(loop);
    };
    item.drawFrame(ctx, canvas.width, canvas.height, 0);
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [item]);

  return (
    <canvas
      ref={canvasRef}
      width={200}
      height={112}
      className="aspect-[16/9] w-full bg-black block"
    />
  );
};

interface SelectVisualModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePreset?: EffectPreset;
  recentVisuals: EffectPreset[];
  targetShapeName?: string | null;
  onApplyPreset: (preset: EffectPreset, color?: string, secondaryColor?: string) => void;
  onApplySmartRecipe?: (recipe: SmartReactiveRecipe) => void;
  currentEffect?: EffectSettings | null;
  currentAudioSettings?: AudioReactiveSettings | null;
  customSmartRecipes?: SmartReactiveRecipe[];
  hiddenBuiltInRecipes?: string[];
  pinnedSmartRecipes?: string[];
  onSaveCustomSmartRecipes?: (next: SmartReactiveRecipe[]) => void;
  onSaveHiddenBuiltInRecipes?: (next: string[]) => void;
  onSavePinnedSmartRecipes?: (next: string[]) => void;
  onNotify?: (msg: string) => void;
  onApplySolidColor: (color: string) => void;
  onImportImage: (dataUrl: string, fileName: string, file?: File) => void;
  onImportVideo: (objectUrl: string, fileName: string, file?: File) => void;
  onApplySketch: (dataUrl: string) => void;
  onOpenSketchAnimation?: () => void;
  onToggleLiveVideoInput: (overrideFacing?: 'environment' | 'user') => void;
  liveVideoActive: boolean;
  cameraFacingMode?: 'environment' | 'user';
  onChangeCameraFacingMode?: (mode: 'environment' | 'user') => void;
  audioActive?: boolean;
  onStartMic?: () => void;
  onStartAudioFile?: (file: File) => void;
  onOpenReactive?: () => void;
}

export const SelectVisualModal: React.FC<SelectVisualModalProps> = ({
  isOpen,
  onClose,
  activePreset,
  recentVisuals,
  targetShapeName,
  onApplyPreset,
  onApplySmartRecipe,
  currentEffect,
  currentAudioSettings,
  customSmartRecipes = [],
  hiddenBuiltInRecipes = [],
  pinnedSmartRecipes = [],
  onSaveCustomSmartRecipes,
  onSaveHiddenBuiltInRecipes,
  onSavePinnedSmartRecipes,
  onNotify,
  onApplySolidColor,
  onImportImage,
  onImportVideo,
  onApplySketch,
  onOpenSketchAnimation,
  onToggleLiveVideoInput,
  liveVideoActive,
  cameraFacingMode = 'environment',
  onChangeCameraFacingMode,
  audioActive = false,
  onStartMic,
  onStartAudioFile,
  onOpenReactive,
}) => {
  const [activeTab, setActiveTab] = useState<'visuals' | 'packs' | 'online'>('visuals');
  const [category, setCategory] = useState<VisualCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [reactiveMgr, setReactiveMgr] = useState<{
    open: boolean;
    mode: 'manage' | 'create';
    editId: string | null;
  }>({ open: false, mode: 'manage', editId: null });
  const [packCategory, setPackCategory] = useState<ProjectorPackCategory>('All Packs');
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [favoriteShaders, setFavoriteShaders] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lumenmap_favorite_shaders');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleFavoriteShader = useCallback((preset: string) => {
    setFavoriteShaders((prev) => {
      const next = prev.includes(preset) ? prev.filter((p) => p !== preset) : [preset, ...prev];
      try {
        localStorage.setItem('lumenmap_favorite_shaders', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineItems, setOnlineItems] = useState<OnlineProjectorMediaItem[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [busyOnlineId, setBusyOnlineId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [urlDownloading, setUrlDownloading] = useState(false);
  const [patternGenOpen, setPatternGenOpen] = useState(false);
  const [onlineFilterKind, setOnlineFilterKind] = useState<'all' | 'gif' | 'video' | 'image' | 'favorites'>('all');
  const [onlineDarkOnly, setOnlineDarkOnly] = useState(false);
  const [recentOnlineSearches, setRecentOnlineSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lumenmap_recent_online_searches');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 8) : [];
    } catch {
      return [];
    }
  });
  const [favoriteOnlineItems, setFavoriteOnlineItems] = useState<OnlineProjectorMediaItem[]>(() => {
    try {
      const raw = localStorage.getItem('lumenmap_favorite_online_media');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [batchMode, setBatchMode] = useState(false);
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [batchSaving, setBatchSaving] = useState(false);

  const toggleFavoriteOnlineItem = useCallback((item: OnlineProjectorMediaItem) => {
    setFavoriteOnlineItems((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      const next = exists ? prev.filter((p) => p.id !== item.id) : [item, ...prev].slice(0, 60);
      try {
        localStorage.setItem('lumenmap_favorite_online_media', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const recordRecentOnlineSearch = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setRecentOnlineSearches((prev) => {
      const next = [clean, ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem('lumenmap_recent_online_searches', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  interface SourceItem {
    id: string;
    name: string;
    url: string;
    isCustom: boolean;
    isFavorite?: boolean;
  }

  const DEFAULT_SOURCES: SourceItem[] = [
    { id: 'wallhaven', name: 'Wallhaven (HD Wallpapers)', url: 'https://wallhaven.cc', isCustom: false },
    { id: 'archive', name: 'Internet Archive VJ Loops', url: 'https://archive.org', isCustom: false },
    { id: 'wikimedia', name: 'Wikimedia Commons GIFs', url: 'https://commons.wikimedia.org', isCustom: false },
    { id: 'openverse', name: 'Openverse (Free CC Media)', url: 'https://openverse.org', isCustom: false },
    { id: 'nasa', name: 'NASA Space Visuals', url: 'https://images.nasa.gov', isCustom: false },
  ];

  const migrateSavedSources = (list: SourceItem[]): SourceItem[] =>
    list.map((s) => {
      if (!s.isCustom && s.id === 'unsplash' && /^https?:\/\/(www\.)?unsplash\.com\/?$/i.test(s.url)) {
        return { id: 'openverse', name: 'Openverse (Free CC Media)', url: 'https://openverse.org', isCustom: false, isFavorite: s.isFavorite };
      }
      if (!s.isCustom && s.id === 'pexels' && /^https?:\/\/(www\.)?pexels\.com\/?$/i.test(s.url)) {
        return { id: 'nasa', name: 'NASA Space Visuals', url: 'https://images.nasa.gov', isCustom: false, isFavorite: s.isFavorite };
      }
      return s;
    });

  const [sources, setSources] = useState<SourceItem[]>(() => {
    try {
      const saved = localStorage.getItem('lumenmap_custom_sources_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return migrateSavedSources(parsed);
      }
    } catch {}
    return DEFAULT_SOURCES;
  });

  const [activeSourceId, setActiveSourceId] = useState<string>(() => {
    try {
      let savedActive = localStorage.getItem('lumenmap_active_source_id_v1');
      if (savedActive === 'unsplash') savedActive = 'openverse';
      if (savedActive === 'pexels') savedActive = 'nasa';
      const savedSourcesRaw = localStorage.getItem('lumenmap_custom_sources_v1');
      const currentSources: SourceItem[] = savedSourcesRaw
        ? migrateSavedSources(JSON.parse(savedSourcesRaw))
        : DEFAULT_SOURCES;
      if (savedActive && Array.isArray(currentSources) && currentSources.some((s) => s.id === savedActive)) {
        return savedActive;
      }
      if (Array.isArray(currentSources) && currentSources.length > 0) {
        const fav = currentSources.find((s) => s.isFavorite);
        return fav?.id ?? currentSources[0].id;
      }
    } catch {}
    return 'wallhaven';
  });
  const [showSourceManager, setShowSourceManager] = useState(false);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editNameInput, setEditNameInput] = useState('');
  const [editUrlInput, setEditUrlInput] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('lumenmap_custom_sources_v1', JSON.stringify(sources));
    } catch {}
  }, [sources]);

  useEffect(() => {
    try {
      if (activeSourceId) {
        localStorage.setItem('lumenmap_active_source_id_v1', activeSourceId);
      } else {
        localStorage.removeItem('lumenmap_active_source_id_v1');
      }
    } catch {}
  }, [activeSourceId]);

  interface OnlineSearchCategory {
    id: string;
    label: string;
    query: string;
  }

  const DEFAULT_ONLINE_CATEGORIES: OnlineSearchCategory[] = [
    { id: 'cat_illusion', label: 'Illusion', query: 'illusion' },
    { id: 'cat_tunnel', label: 'Tunnel', query: 'tunnel' },
    { id: 'cat_neon', label: 'Neon', query: 'neon' },
    { id: 'cat_laser', label: 'Laser', query: 'laser' },
    { id: 'cat_space', label: 'Space', query: 'space' },
    { id: 'cat_abstract', label: 'Abstract', query: 'abstract' },
    { id: 'cat_geometry', label: 'Geometry', query: 'geometry' },
  ];

  const [onlineCategories, setOnlineCategories] = useState<OnlineSearchCategory[]>(() => {
    try {
      const raw = localStorage.getItem('lumenmap_online_search_categories_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (c): c is OnlineSearchCategory =>
              Boolean(c) &&
              typeof c.id === 'string' &&
              typeof c.label === 'string' &&
              typeof c.query === 'string' &&
              c.label.trim().length > 0 &&
              c.query.trim().length > 0,
          );
        }
      }
    } catch {}
    return DEFAULT_ONLINE_CATEGORIES;
  });
  const [activeOnlineCatId, setActiveOnlineCatId] = useState<string | null>(null);
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatQuery, setNewCatQuery] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatLabel, setEditCatLabel] = useState('');
  const [editCatQuery, setEditCatQuery] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(
        'lumenmap_online_search_categories_v1',
        JSON.stringify(onlineCategories),
      );
    } catch {}
  }, [onlineCategories]);

  const [autoFolderByCategory, setAutoFolderByCategory] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lumenmap_auto_folder_by_cat_v1') !== '0';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('lumenmap_auto_folder_by_cat_v1', autoFolderByCategory ? '1' : '0');
    } catch {}
  }, [autoFolderByCategory]);

  const [solidPickerOpen, setSolidPickerOpen] = useState(false);
  const [solidColor, setSolidColor] = useState('#8B7CF6');
  const [sketchOpen, setSketchOpen] = useState(false);
  const [sketchHasStrokes, setSketchHasStrokes] = useState(false);
  const [confirmDiscardSketch, setConfirmDiscardSketch] = useState(false);
  const [brushColor, setBrushColor] = useState('#34D399');
  const [brushSize, setBrushSize] = useState(10);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const [sheetHeightVh, setSheetHeightVh] = useState(78);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<{
    status: 'idle' | 'loading' | 'success' | 'warning' | 'error';
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  }>({ status: 'idle', message: '' });

  // Saved Visuals & Folders library state
  const [savedFolders, setSavedFolders] = useState<SavedVisualFolder[]>([]);
  const [savedVisuals, setSavedVisuals] = useState<SavedVisualRecord[]>([]);
  const [savedPreviewUrls, setSavedPreviewUrls] = useState<Record<string, string>>({});
  const [activeFolderFilter, setActiveFolderFilter] = useState<'all' | 'unfiled' | string>('all');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedVisualIds, setSelectedVisualIds] = useState<string[]>([]);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>('unfiled');
  const [renamingVisualId, setRenamingVisualId] = useState<string | null>(null);
  const [renameVisualInput, setRenameVisualInput] = useState('');
  const [movingVisualId, setMovingVisualId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'visual'; ids: string[]; label: string }
    | { kind: 'folder'; folderId: string; label: string }
    | null
  >(null);
  const [snapEditorTarget, setSnapEditorTarget] = useState<{
    title: string;
    kind: 'gif' | 'video';
    blob: Blob;
    fileName: string;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const libraryImportInputRef = useRef<HTMLInputElement | null>(null);
  const sketchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const previewObjectUrlsRef = useRef<Set<string>>(new Set());
  const savedLibraryUrlsRef = useRef<Map<string, string>>(new Map());

  const [lastImportedMedia, setLastImportedMedia] = useState<{
    kind: 'image' | 'video';
    url: string;
    name: string;
  } | null>(null);

  const reloadSavedLibrary = useCallback(async () => {
    const [folders, items] = await Promise.all([listVisualFolders(), listSavedVisuals()]);
    setSavedFolders(folders);
    setSavedVisuals(items);
    const nextIds = new Set(items.map((it) => it.id));
    for (const [id, url] of savedLibraryUrlsRef.current.entries()) {
      if (!nextIds.has(id)) {
        try {
          URL.revokeObjectURL(url);
        } catch {}
        savedLibraryUrlsRef.current.delete(id);
      }
    }
    const urlMap: Record<string, string> = {};
    for (const item of items) {
      let url = savedLibraryUrlsRef.current.get(item.id);
      if (!url) {
        url = URL.createObjectURL(item.blob);
        savedLibraryUrlsRef.current.set(item.id, url);
      }
      urlMap[item.id] = url;
    }
    setSavedPreviewUrls(urlMap);
  }, []);

  useEffect(() => {
    if (isOpen) {
      void reloadSavedLibrary();
    }
  }, [isOpen, reloadSavedLibrary]);

  useEffect(() => {
    const owned = previewObjectUrlsRef.current;
    const savedMap = savedLibraryUrlsRef.current;
    return () => {
      owned.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      owned.clear();
      savedMap.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      savedMap.clear();
    };
  }, []);

  const isSupportedImageFile = (file: File) => {
    if (file.type && file.type.startsWith('image/')) return true;
    if (/\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)) return true;
    // Some Android Photos content URIs provide blank MIME type and extensionless names
    return !file.type && !file.name.includes('.');
  };

  const isSupportedVideoFile = (file: File) => {
    if (file.type && file.type.startsWith('video/')) return true;
    if (/\.(mp4|webm|mov|m4v|mkv|ogv|3gp)$/i.test(file.name)) return true;
    return !file.type && !file.name.includes('.');
  };

  const attemptClose = () => {
    if (sketchOpen && sketchHasStrokes) {
      setConfirmDiscardSketch(true);
      return;
    }
    setConfirmDiscardSketch(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sketchOpen && sketchHasStrokes) {
          setConfirmDiscardSketch(true);
        } else {
          setConfirmDiscardSketch(false);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, sketchOpen, sketchHasStrokes, onClose]);

  const activeSource = sources.find((s) => s.id === activeSourceId) ?? sources[0] ?? null;

  const runOnlineSearch = async (queryText: string, sourceIdToUse: string, signal?: AbortSignal) => {
    const targetSource = sources.find((s) => s.id === sourceIdToUse) ?? sources[0];
    if (!targetSource) {
      setOnlineItems([]);
      setOnlineError('No downloader source selected. Add or restore a source above.');
      return;
    }
    setOnlineLoading(true);
    setOnlineError(null);
    if (queryText.trim()) recordRecentOnlineSearch(queryText);
    try {
      const { items: results, message } = await searchOnlineProjectorMediaSources(
        queryText,
        targetSource.id,
        targetSource.url,
        signal,
      );
      if (signal?.aborted) return;
      setOnlineItems(results);
      if (results.length === 0) {
        setOnlineError(
          message || `No media found on ${targetSource.name} for that search. Try another keyword.`,
        );
      }
    } catch (err) {
      if (signal?.aborted) return;
      setOnlineError(
        err instanceof Error
          ? err.message
          : `Could not reach ${targetSource.name}. Check your internet connection or paste a direct URL above.`,
      );
    } finally {
      if (!signal?.aborted) setOnlineLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || activeTab !== 'online') return;
    const ac = new AbortController();
    void runOnlineSearch(onlineQuery, activeSourceId, ac.signal);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, activeSourceId]);

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
  };

  const formatLibraryBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const handleUseSavedVisual = (item: SavedVisualRecord) => {
    const mime =
      item.mimeType ||
      (item.kind === 'video' ? 'video/mp4' : item.kind === 'gif' ? 'image/gif' : 'image/png');
    const file = new File([item.blob], item.fileName, { type: mime });
    const freshObjectUrl = URL.createObjectURL(item.blob);
    setMediaNotice({ status: 'idle', message: '' });
    if (item.kind === 'video') {
      onImportVideo(freshObjectUrl, item.fileName, file);
    } else {
      onImportImage(freshObjectUrl, item.fileName, file);
    }
    onClose();
  };

  const handleExportSavedVisuals = async (itemsToExport: SavedVisualRecord[], archiveName?: string) => {
    if (itemsToExport.length === 0) return;
    if (itemsToExport.length === 1) {
      const only = itemsToExport[0];
      triggerBlobDownload(only.blob, only.fileName);
      setMediaNotice({ status: 'success', message: `Exported "${only.name}".` });
      return;
    }
    try {
      setMediaNotice({ status: 'loading', message: `Packaging ${itemsToExport.length} visuals...` });
      const zip = new JSZip();
      const usedNames = new Set<string>();
      for (const item of itemsToExport) {
        let name = item.fileName || `${item.name}.png`;
        if (usedNames.has(name)) {
          const dotIdx = name.lastIndexOf('.');
          const stem = dotIdx > 0 ? name.slice(0, dotIdx) : name;
          const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
          let counter = 2;
          while (usedNames.has(`${stem}_${counter}${ext}`)) counter++;
          name = `${stem}_${counter}${ext}`;
        }
        usedNames.add(name);
        zip.file(name, item.blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const safeZip = `${(archiveName || 'lumenmap_visuals').replace(/[^a-zA-Z0-9_-]+/g, '_')}.zip`;
      triggerBlobDownload(zipBlob, safeZip);
      setMediaNotice({
        status: 'success',
        message: `Exported ${itemsToExport.length} visuals as ${safeZip}.`,
      });
    } catch {
      setMediaNotice({ status: 'error', message: 'Could not export visuals.' });
    }
  };

  const handleUsePackLoop = (item: ProjectorLoopPackItem, saveToLibraryOnly: boolean) => {
    if (busyPackId) return;
    setBusyPackId(item.id);
    window.setTimeout(async () => {
      try {
        const blob = renderPackItemToGifBlob(item, 320, 180, 24, 5);
        const fileName = `${item.id.replace(/^pack_/, '')}_loop.gif`;
        if (saveToLibraryOnly) {
          const targetFolderId =
            activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled' ? activeFolderFilter : null;
          await saveVisualToLibrary({
            name: item.name,
            kind: 'gif',
            fileName,
            blob,
            folderId: targetFolderId,
            sourceLabel: item.pack,
          });
          await reloadSavedLibrary();
          setMediaNotice({
            status: 'success',
            message: `Saved "${item.name}" to Visuals.`,
            actionLabel: 'Open Visuals',
            onAction: () => {
              setActiveTab('visuals');
              setMediaNotice({ status: 'idle', message: '' });
            },
          });
        } else {
          const file = new File([blob], fileName, { type: 'image/gif' });
          const objectUrl = URL.createObjectURL(blob);
          onImportImage(objectUrl, fileName, file);
          onClose();
        }
      } catch {
        setMediaNotice({
          status: 'error',
          message: `Could not generate GIF for ${item.name}.`,
        });
      } finally {
        setBusyPackId(null);
      }
    }, 10);
  };

  const handleDownloadOnlineItem = async (item: OnlineProjectorMediaItem, saveToLibraryOnly: boolean) => {
    if (busyOnlineId) return;
    setBusyOnlineId(item.id);
    setMediaNotice({
      status: 'loading',
      message: `${saveToLibraryOnly ? 'Saving' : 'Loading'} "${item.title}"${saveToLibraryOnly ? ' to Visuals' : ''}...`,
    });
    try {
      const { blob, kind, fileName } = await downloadRemoteMediaFile(item.downloadUrl);
      const finalName = item.fileName || fileName;
      if (saveToLibraryOnly) {
        let targetFolderId: string | null =
          activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled' ? activeFolderFilter : null;
        let savedFolderName: string | null = null;
        if (autoFolderByCategory && activeOnlineCatId) {
          const activeCat = onlineCategories.find((c) => c.id === activeOnlineCatId);
          if (activeCat) {
            const existing = savedFolders.find(
              (f) => f.name.trim().toLowerCase() === activeCat.label.trim().toLowerCase(),
            );
            if (existing) {
              targetFolderId = existing.id;
              savedFolderName = existing.name;
            } else {
              const created = await createVisualFolder(activeCat.label.trim());
              if (created) {
                targetFolderId = created.id;
                savedFolderName = created.name;
              }
            }
          }
        }
        await saveVisualToLibrary({
          name: item.title,
          kind,
          fileName: finalName,
          blob,
          folderId: targetFolderId,
          sourceLabel: savedFolderName ? `${item.sourceLabel} · ${savedFolderName}` : item.sourceLabel,
        });
        await reloadSavedLibrary();
        setMediaNotice({
          status: 'success',
          message: savedFolderName
            ? `Saved "${item.title}" to Visuals / ${savedFolderName}.`
            : `Saved "${item.title}" to Visuals.`,
          actionLabel: 'Open Visuals',
          onAction: () => {
            setActiveTab('visuals');
            if (targetFolderId) setActiveFolderFilter(targetFolderId);
            setMediaNotice({ status: 'idle', message: '' });
          },
        });
      } else {
        const mime =
          blob.type || (kind === 'video' ? 'video/mp4' : kind === 'gif' ? 'image/gif' : 'image/png');
        const file = new File([blob], finalName, { type: mime });
        const objectUrl = URL.createObjectURL(blob);
        setMediaNotice({ status: 'idle', message: '' });
        if (kind === 'video') {
          onImportVideo(objectUrl, finalName, file);
        } else {
          onImportImage(objectUrl, finalName, file);
        }
        onClose();
      }
    } catch (err) {
      setMediaNotice({
        status: 'error',
        message: err instanceof Error ? err.message : 'Download failed. Check your connection.',
      });
    } finally {
      setBusyOnlineId(null);
    }
  };

  const handleOpenSnapFromOnlineItem = async (item: OnlineProjectorMediaItem) => {
    if (busyOnlineId) return;
    setBusyOnlineId(item.id);
    setMediaNotice({
      status: 'loading',
      message: `Loading "${item.title}" to pick a frame...`,
    });
    try {
      const { blob, kind, fileName } = await downloadRemoteMediaFile(item.downloadUrl);
      if (kind === 'image') {
        const file = new File([blob], item.fileName || fileName, { type: blob.type || 'image/png' });
        const objectUrl = URL.createObjectURL(blob);
        setMediaNotice({ status: 'idle', message: '' });
        onImportImage(objectUrl, file.name, file);
        onClose();
        return;
      }
      setMediaNotice({ status: 'idle', message: '' });
      setSnapEditorTarget({
        title: item.title,
        kind: kind === 'video' ? 'video' : 'gif',
        blob,
        fileName: item.fileName || fileName,
      });
    } catch (err) {
      setMediaNotice({
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not open frame editor for that item.',
      });
    } finally {
      setBusyOnlineId(null);
    }
  };

  const handleDownloadCustomUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed || urlDownloading) return;
    setUrlDownloading(true);
    setMediaNotice({ status: 'loading', message: 'Downloading media from link...' });
    try {
      const { blob, kind, fileName } = await downloadRemoteMediaFile(trimmed);
      const mime =
        blob.type || (kind === 'video' ? 'video/mp4' : kind === 'gif' ? 'image/gif' : 'image/png');
      const file = new File([blob], fileName, { type: mime });
      const objectUrl = URL.createObjectURL(blob);
      setMediaNotice({ status: 'idle', message: '' });
      setUrlInput('');
      if (kind === 'video') {
        onImportVideo(objectUrl, fileName, file);
      } else {
        onImportImage(objectUrl, fileName, file);
      }
      onClose();
    } catch (err) {
      setMediaNotice({
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not download from that link.',
      });
    } finally {
      setUrlDownloading(false);
    }
  };

  const fileInputs = (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!isSupportedImageFile(file)) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is not a supported image. Choose a PNG, JPEG, WebP, or GIF file.`,
            });
            return;
          }
          const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
          if (file.size > MAX_IMAGE_BYTES) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB (limit: 25 MB). Choose a smaller image.`,
            });
            return;
          }
          try {
            const objectUrl = URL.createObjectURL(file);
            setLastImportedMedia({ kind: 'image', url: objectUrl, name: file.name });
            setMediaNotice({ status: 'idle', message: '' });
            onImportImage(objectUrl, file.name, file);
            onClose();
          } catch {
            setMediaNotice({
              status: 'error',
              message: `Could not load "${file.name}". Try a PNG, JPEG, or WebP image.`,
            });
          }
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!isSupportedVideoFile(file)) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is not a supported video. Choose an MP4, WebM, or MOV file.`,
            });
            return;
          }
          const MAX_VIDEO_BYTES = 150 * 1024 * 1024;
          if (file.size > MAX_VIDEO_BYTES) {
            setMediaNotice({
              status: 'error',
              message: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB (limit: 150 MB). Trim or compress the video first.`,
            });
            return;
          }
          try {
            const objectUrl = URL.createObjectURL(file);
            setLastImportedMedia({ kind: 'video', url: objectUrl, name: file.name });
            setMediaNotice({ status: 'idle', message: '' });
            onImportVideo(objectUrl, file.name, file);
            onClose();
          } catch {
            setMediaNotice({
              status: 'error',
              message: `Could not load "${file.name}". Use H.264 MP4 or WebM for best compatibility.`,
            });
          }
        }}
      />
      <input
        ref={libraryImportInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length === 0) return;
          const targetFolderId =
            activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled' ? activeFolderFilter : null;
          let importedCount = 0;
          for (const file of files) {
            const isVid = isSupportedVideoFile(file) && !isSupportedImageFile(file);
            const isImg = isSupportedImageFile(file);
            if (!isVid && !isImg) continue;
            const kind: SavedVisualKind = isVid
              ? 'video'
              : file.type === 'image/gif' || /\.gif$/i.test(file.name)
                ? 'gif'
                : 'image';
            const displayName = file.name.replace(/\.[^.]+$/, '') || 'Imported Visual';
            await saveVisualToLibrary({
              name: displayName,
              kind,
              fileName: file.name,
              blob: file,
              folderId: targetFolderId,
              sourceLabel: 'Imported',
            });
            importedCount++;
          }
          if (importedCount > 0) {
            await reloadSavedLibrary();
            setMediaNotice({
              status: 'success',
              message: `Imported ${importedCount} visual${importedCount === 1 ? '' : 's'} into Saved Visuals.`,
            });
          } else {
            setMediaNotice({
              status: 'error',
              message: 'No supported image, GIF, or video files selected.',
            });
          }
        }}
      />
    </>
  );

  if (!isOpen) return fileInputs;

  const snapHeight = (val: number) => {
    const stops = [46, 78, 96];
    let best = Math.round(Math.max(32, Math.min(96, val)));
    for (const s of stops) {
      if (Math.abs(val - s) <= 5) {
        best = s;
        break;
      }
    }
    return best;
  };

  const startSheetResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startVh = sheetHeightVh;
    let latestVh = startVh;
    setIsDraggingSheet(true);

    const onMove = (ev: PointerEvent) => {
      const deltaVh = ((startY - ev.clientY) / Math.max(window.innerHeight, 400)) * 100;
      const rawVh = startVh + deltaVh;
      latestVh = rawVh;
      setSheetHeightVh(Math.round(Math.max(20, Math.min(96, rawVh))));
    };
    const onUp = () => {
      setIsDraggingSheet(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestVh < 26) {
        if (sketchOpen && sketchHasStrokes) {
          setSheetHeightVh(78);
          setConfirmDiscardSketch(true);
        } else {
          setSheetHeightVh(78);
          onClose();
        }
      } else {
        setSheetHeightVh(snapHeight(latestVh));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.min(96, v + 8));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSheetHeightVh((v) => Math.max(32, v - 8));
    }
  };

  const categoryFiltered =
    category === 'All'
      ? VISUAL_CATALOG
      : category === 'Draw'
        ? VISUAL_CATALOG.filter((v) => v.categories.includes('Shape Aware') || v.categories.includes('Neon'))
        : VISUAL_CATALOG.filter((v) => v.categories.includes(category));

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredVisuals = (
    trimmedQuery
      ? categoryFiltered.filter(
          (v) =>
            v.name.toLowerCase().includes(trimmedQuery) ||
            v.categories.some((c) => c.toLowerCase().includes(trimmedQuery)),
        )
      : categoryFiltered
  )
    .slice()
    .sort((a, b) => {
      const af = favoriteShaders.includes(a.preset) ? 1 : 0;
      const bf = favoriteShaders.includes(b.preset) ? 1 : 0;
      return bf - af;
    });

  const recentItems = recentVisuals
    .map((key) => VISUAL_CATALOG.find((item) => item.preset === key))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sketchCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSketchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    setSketchHasStrokes(true);
    const pt = getCanvasPoint(e);
    lastPosRef.current = pt;
    const ctx = sketchCanvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = brushColor;
      ctx.shadowColor = brushColor;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const handleSketchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sketchCanvasRef.current?.getContext('2d');
    const last = lastPosRef.current;
    if (!ctx || !last) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = brushColor;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPosRef.current = pt;
  };

  const handleSketchUp = () => {
    drawingRef.current = false;
    lastPosRef.current = null;
  };

  const clearSketch = () => {
    const canvas = sketchCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSketchHasStrokes(false);
    setConfirmDiscardSketch(false);
  };

  const saveSketch = () => {
    const canvas = sketchCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    onApplySketch(url);
    setSketchHasStrokes(false);
    setConfirmDiscardSketch(false);
    setSketchOpen(false);
    onClose();
  };

  const SWATCH_LABELS: Record<string, string> = {
    '#34D399': 'Emerald',
    '#8B7CF6': 'Violet',
    '#22D3EE': 'Cyan',
    '#EC4899': 'Pink',
    '#F59E0B': 'Amber',
    '#FFFFFF': 'White',
  };

  return (
    <>
      {fileInputs}
      <div
        className="fixed inset-0 z-[70] flex flex-col justify-end bg-black/45 touch-manipulation"
        role="dialog"
        aria-modal="true"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
            attemptClose();
          }
          (e.currentTarget as HTMLDivElement).dataset.bd = '0';
        }}
      >

      <div
        style={{
          height: `${sheetHeightVh}vh`,
          maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - 12px)',
        }}
        onClick={(e) => e.stopPropagation()}
        className={`flex w-full flex-col rounded-t-3xl border-t border-white/15 bg-[#161424] pb-[env(safe-area-inset-bottom)] text-[#F1EFFA] shadow-2xl ${
          isDraggingSheet ? '' : 'transition-[height] duration-150 ease-out'
        }`}
      >
        {/* Top swipe-up / swipe-down drag handle (pointer + keyboard accessible) */}
        <div
          tabIndex={0}
          onPointerDown={startSheetResize}
          onKeyDown={handleResizeKeyDown}
          role="separator"
          aria-orientation="horizontal"
          aria-valuemin={32}
          aria-valuemax={96}
          aria-valuenow={sheetHeightVh}
          aria-label="Drag up or down to resize Select visual panel"
          className="flex shrink-0 cursor-ns-resize touch-none justify-center pt-2.5 pb-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B7CF6]"
        >
          <div className="h-1.5 w-11 rounded-full bg-white/30 transition-colors hover:bg-[#8B7CF6]" />
        </div>

        {/* Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white">Select visual</h2>
            {targetShapeName && (
              <p className="truncate text-xs text-[#9E99B8]">Applying to: {targetShapeName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={attemptClose}
            aria-label="Close Select visual"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#F1EFFA] hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Segmented Source Tabs */}
        <div className="shrink-0 border-b border-white/[0.06] px-4 py-2 sm:px-6">
          <div className="mx-auto grid max-w-2xl grid-cols-3 gap-1.5 rounded-xl bg-[#0f0d17] p-1">
            {(
              [
                { id: 'visuals', label: 'Visuals', icon: Palette },
                { id: 'packs', label: 'Loop Packs', icon: Layers },
                { id: 'online', label: 'Online GIFs', icon: Globe },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#6855D6] text-white shadow-sm'
                      : 'text-[#9E99B8] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unsaved Sketch Discard Guard */}
        {confirmDiscardSketch && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
            <span>Discard your unsaved neon sketch?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardSketch(false)}
                className="rounded-lg border border-white/20 bg-[#242136] px-3 py-1.5 font-semibold text-white hover:bg-white/10"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardSketch(false);
                  setSketchHasStrokes(false);
                  setSketchOpen(false);
                  onClose();
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {mediaNotice.status !== 'idle' && (
          <div className="shrink-0 px-4 pt-2 sm:px-6">
            <div
              className={`mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                mediaNotice.status === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : mediaNotice.status === 'success'
                    ? 'border-[#34D399]/40 bg-[#34D399]/10 text-[#d4fceb]'
                    : mediaNotice.status === 'warning'
                      ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                      : 'border-[#8B7CF6]/40 bg-[#242136] text-[#F1EFFA]'
              }`}
            >
              {mediaNotice.status === 'loading' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="flex-1 min-w-[140px]">{mediaNotice.message}</span>
              {mediaNotice.actionLabel && mediaNotice.onAction && (
                <button
                  type="button"
                  onClick={mediaNotice.onAction}
                  className="rounded-lg bg-[#34D399]/25 px-2.5 py-1 text-[11px] font-semibold text-[#34D399] hover:bg-[#34D399]/35"
                >
                  {mediaNotice.actionLabel}
                </button>
              )}
              {mediaNotice.status !== 'loading' && (
                <button
                  type="button"
                  onClick={() => setMediaNotice({ status: 'idle', message: '' })}
                  aria-label="Dismiss message"
                  className="rounded-md p-1 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="mx-auto max-w-2xl space-y-5 pb-8">
          {lastImportedMedia && (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#242136] p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-white">Loaded: {lastImportedMedia.name}</span>
                <button
                  type="button"
                  onClick={() => setLastImportedMedia(null)}
                  aria-label="Hide media preview"
                  className="rounded-md p-1 text-[#9E99B8] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {lastImportedMedia.kind === 'video' ? (
                <video
                  src={lastImportedMedia.url}
                  controls
                  playsInline
                  muted
                  preload="metadata"
                  className="max-h-40 w-full rounded-xl bg-black object-contain"
                />
              ) : (
                <img
                  src={lastImportedMedia.url}
                  alt={lastImportedMedia.name}
                  className="max-h-40 w-full rounded-xl bg-black object-contain"
                />
              )}
            </div>
          )}
          {activeTab === 'packs' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">Offline Projector Loop Packs</h3>
                  <p className="text-xs text-[#9E99B8]">
                    True-black (#000000) projection GIFs that work offline and save straight to your device.
                  </p>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {PROJECTOR_PACK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPackCategory(cat)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      packCategory === cat
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {PROJECTOR_LOOP_PACKS.filter(
                  (p) => packCategory === 'All Packs' || p.pack === packCategory,
                ).map((item) => {
                  const isBusy = busyPackId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#242136] flex flex-col"
                    >
                      <PackLoopPreview item={item} />
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{item.name}</div>
                          <div className="truncate text-[11px] text-[#9E99B8]">
                            {item.pack} · {item.subtitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(busyPackId)}
                            onClick={() => handleUsePackLoop(item, false)}
                            className="flex min-h-[34px] flex-1 items-center justify-center rounded-lg bg-[#6855D6] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                          >
                            {isBusy ? 'Building…' : 'Use GIF'}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyPackId)}
                            onClick={() => handleUsePackLoop(item, true)}
                            aria-label={`Save ${item.name} GIF to Visuals`}
                            title="Save GIF to Visuals library"
                            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#34D399]/70 hover:text-[#34D399] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'online' && (
            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Online Media &amp; Loop Downloader</h3>
                <p className="text-xs text-[#9E99B8]">
                  Browse your selected source or paste a direct GIF, image, or video link. Saved items stay cached offline.
                </p>
              </div>

              {/* Downloader Sources Manager */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-white">Choose &amp; Manage Downloader Sources</h4>
                    <p className="truncate text-[10px] text-[#9E99B8]">
                      Active source:{' '}
                      <span className="text-[#34D399] font-medium">
                        {activeSource?.name || 'None'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSourceManager((v) => !v)}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-white hover:border-[#8B7CF6]"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#8B7CF6]" />
                    <span>{showSourceManager ? 'Hide Sources' : 'Manage Sources'}</span>
                  </button>
                </div>

                {/* Quick Favorite Source Pills */}
                {sources.some((s) => s.isFavorite) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-300">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      Favorites:
                    </span>
                    {sources
                      .filter((s) => s.isFavorite)
                      .map((fav) => {
                        const isSel = activeSourceId === fav.id;
                        return (
                          <button
                            key={fav.id}
                            type="button"
                            onClick={() => setActiveSourceId(fav.id)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              isSel
                                ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#34D399]'
                                : 'border-white/10 bg-[#161424] text-[#E5E2F5] hover:border-[#8B7CF6]'
                            }`}
                          >
                            {fav.name}
                          </button>
                        );
                      })}
                  </div>
                )}

                {showSourceManager && (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    {/* Sources List */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#9E99B8]">
                          Available Sources (Favorites pinned first):
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSources((prev) => {
                              const byId = new Map(prev.map((s) => [s.id, s]));
                              const merged = DEFAULT_SOURCES.map((d) => byId.get(d.id) ?? d);
                              const customOnly = prev.filter((s) => !DEFAULT_SOURCES.some((d) => d.id === s.id));
                              return [...merged, ...customOnly];
                            });
                          }}
                          className="text-[11px] font-medium text-[#8B7CF6] hover:underline"
                        >
                          Restore defaults
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {[...sources]
                          .sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)))
                          .map((src) => {
                            const isSelected = activeSourceId === src.id;
                            const isEditing = editingSourceId === src.id;
                            return (
                              <div
                                key={src.id}
                                className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                                  isSelected ? 'border-[#34D399]/60 bg-[#34D399]/10' : 'border-white/10 bg-[#161424]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  {isEditing ? (
                                    <div className="space-y-1.5">
                                      <input
                                        type="text"
                                        value={editNameInput}
                                        onChange={(e) => setEditNameInput(e.target.value)}
                                        aria-label="Edit source name"
                                        className="h-8 w-full rounded-lg border border-[#8B7CF6] bg-[#242136] px-2.5 text-xs text-white focus:outline-none"
                                      />
                                      <input
                                        type="url"
                                        value={editUrlInput}
                                        onChange={(e) => setEditUrlInput(e.target.value)}
                                        aria-label="Edit source URL"
                                        className="h-8 w-full rounded-lg border border-[#8B7CF6] bg-[#242136] px-2.5 text-xs text-white focus:outline-none"
                                      />
                                      <div className="flex gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!editNameInput.trim()) return;
                                            const rawEditUrl = editUrlInput.trim();
                                            const normalizedEditUrl = rawEditUrl
                                              ? /^https?:\/\//i.test(rawEditUrl)
                                                ? rawEditUrl
                                                : `https://${rawEditUrl}`
                                              : src.url;
                                            setSources((prev) =>
                                              prev.map((s) =>
                                                s.id === src.id
                                                  ? {
                                                      ...s,
                                                      name: editNameInput.trim(),
                                                      url: normalizedEditUrl,
                                                    }
                                                  : s,
                                              ),
                                            );
                                            setEditingSourceId(null);
                                          }}
                                          className="rounded-md bg-[#6855D6] px-2.5 py-1 text-[11px] font-semibold text-white"
                                        >
                                          Save
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingSourceId(null)}
                                          className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-[#9E99B8]"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-semibold text-white truncate">{src.name}</span>
                                        {isSelected && (
                                          <span className="rounded-full bg-[#34D399]/20 px-2 py-0.5 text-[9px] font-bold text-[#34D399]">
                                            Active
                                          </span>
                                        )}
                                      </div>
                                      <a
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] text-[#8B7CF6] hover:underline truncate block"
                                      >
                                        {src.url}
                                      </a>
                                    </>
                                  )}
                                </div>

                                {!isEditing && (
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSources((prev) =>
                                          prev.map((s) =>
                                            s.id === src.id ? { ...s, isFavorite: !s.isFavorite } : s,
                                          ),
                                        );
                                      }}
                                      aria-label={src.isFavorite ? `Unfavorite ${src.name}` : `Favorite ${src.name}`}
                                      title={src.isFavorite ? 'Remove favorite' : 'Make favorite'}
                                      className="rounded-lg p-1.5 hover:bg-white/10"
                                    >
                                      <Star
                                        className={`h-3.5 w-3.5 ${
                                          src.isFavorite
                                            ? 'fill-amber-400 text-amber-400'
                                            : 'text-[#9E99B8] hover:text-amber-300'
                                        }`}
                                      />
                                    </button>
                                    {!isSelected && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveSourceId(src.id);
                                          setShowSourceManager(false);
                                          setMediaNotice({ status: 'idle', message: '' });
                                        }}
                                        className="rounded-lg bg-[#6855D6]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#8B7CF6] hover:bg-[#6855D6]/40"
                                      >
                                        Use
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSourceId(src.id);
                                        setEditNameInput(src.name);
                                        setEditUrlInput(src.url);
                                      }}
                                      aria-label={`Rename ${src.name}`}
                                      title="Rename source"
                                      className="rounded-lg p-1.5 text-[#9E99B8] hover:bg-white/10 hover:text-white"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const removedIndex = sources.findIndex((s) => s.id === src.id);
                                        const removedSource = sources[removedIndex];
                                        const wasActive = activeSourceId === src.id;
                                        const remaining = sources.filter((s) => s.id !== src.id);
                                        setSources(remaining);
                                        if (wasActive) {
                                          const nextFav = remaining.find((s) => s.isFavorite);
                                          setActiveSourceId(nextFav?.id ?? remaining[0]?.id ?? '');
                                        }
                                        if (removedSource) {
                                          setMediaNotice({
                                            status: 'warning',
                                            message: `Removed source "${removedSource.name}".`,
                                            actionLabel: 'Undo',
                                            onAction: () => {
                                              setSources((prev) => {
                                                if (prev.some((s) => s.id === removedSource.id)) return prev;
                                                const next = [...prev];
                                                next.splice(Math.min(Math.max(0, removedIndex), next.length), 0, removedSource);
                                                return next;
                                              });
                                              if (wasActive) setActiveSourceId(removedSource.id);
                                              setMediaNotice({ status: 'idle', message: '' });
                                            },
                                          });
                                        }
                                      }}
                                      aria-label={`Delete ${src.name}`}
                                      title="Delete source"
                                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/20"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        {sources.length === 0 && (
                          <p className="rounded-xl border border-white/10 bg-[#161424] p-3 text-center text-[11px] text-[#9E99B8]">
                            No sources saved. Add a custom website below or click Restore defaults.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Add Custom Source Form */}
                    <div className="space-y-2 rounded-xl border border-white/10 bg-[#161424] p-3">
                      <span className="text-[11px] font-semibold text-white">Add Custom Source Website</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={newSourceName}
                          onChange={(e) => setNewSourceName(e.target.value)}
                          placeholder="Source Name (e.g. My Fav VJ Site)"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#242136] px-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                        />
                        <input
                          type="url"
                          value={newSourceUrl}
                          onChange={(e) => setNewSourceUrl(e.target.value)}
                          placeholder="Website URL (https://...)"
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#242136] px-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSourceName.trim() || !newSourceUrl.trim()) return;
                          const rawU = newSourceUrl.trim();
                          const normalizedUrl = /^https?:\/\//i.test(rawU) ? rawU : `https://${rawU}`;
                          const newId = `custom_${Date.now()}`;
                          const newItem: SourceItem = {
                            id: newId,
                            name: newSourceName.trim(),
                            url: normalizedUrl,
                            isCustom: true,
                            isFavorite: false,
                          };
                          setSources((prev) => [...prev, newItem]);
                          setActiveSourceId(newId);
                          setShowSourceManager(false);
                          setNewSourceName('');
                          setNewSourceUrl('');
                          setMediaNotice({ status: 'idle', message: '' });
                        }}
                        disabled={!newSourceName.trim() || !newSourceUrl.trim()}
                        className="flex h-9 w-full items-center justify-center rounded-lg bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                      >
                        Add &amp; Choose Source
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Direct URL Downloader */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDownloadCustomUrl();
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Paste direct .gif / .mp4 / image URL..."
                    aria-label="Paste direct GIF or image URL"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!urlInput.trim() || urlDownloading}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#6855D6] px-3.5 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                >
                  {urlDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Load</span>
                </button>
              </form>

              {/* Search Active Source */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = onlineQuery.trim().toLowerCase();
                  const match = onlineCategories.find(
                    (c) => c.query.trim().toLowerCase() === trimmed,
                  );
                  setActiveOnlineCatId(match?.id ?? null);
                  void runOnlineSearch(onlineQuery, activeSourceId);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
                  <input
                    type="text"
                    value={onlineQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOnlineQuery(val);
                      const trimmed = val.trim().toLowerCase();
                      const match = onlineCategories.find(
                        (c) => c.query.trim().toLowerCase() === trimmed,
                      );
                      setActiveOnlineCatId(match?.id ?? null);
                    }}
                    placeholder={`Search ${activeSource?.name || 'online media'}...`}
                    aria-label="Search active media source"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-3 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={onlineLoading}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#242136] px-3.5 text-xs font-semibold text-white hover:border-[#8B7CF6]/70 disabled:opacity-50"
                >
                  Search
                </button>
              </form>

              {/* Saved Search Categories */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#d5d0eb]">
                    <Tag className="h-3.5 w-3.5 text-[#8B7CF6]" />
                    <span>Categories</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onlineQuery.trim() &&
                      !onlineCategories.some(
                        (c) =>
                          c.query.trim().toLowerCase() === onlineQuery.trim().toLowerCase() ||
                          c.label.trim().toLowerCase() === onlineQuery.trim().toLowerCase(),
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            const q = onlineQuery.trim();
                            const newItem: OnlineSearchCategory = {
                              id: `cat_${Date.now()}`,
                              label: q.charAt(0).toUpperCase() + q.slice(1),
                              query: q,
                            };
                            setOnlineCategories((prev) => [...prev, newItem]);
                            setActiveOnlineCatId(newItem.id);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#34D399]/40 bg-[#34D399]/10 px-2 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/20"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Save “{onlineQuery.trim().slice(0, 14)}”</span>
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowCatManager((v) => !v);
                        setEditingCatId(null);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-[#242136] px-2.5 text-[11px] font-medium text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                    >
                      <Pencil className="h-3 w-3 text-[#8B7CF6]" />
                      <span>{showCatManager ? 'Done' : 'Manage'}</span>
                    </button>
                  </div>
                </div>

                {/* One-tap category chips */}
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOnlineCatId(null);
                      setOnlineQuery('');
                      void runOnlineSearch('', activeSourceId);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      activeOnlineCatId === null && !onlineQuery.trim()
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                    }`}
                  >
                    All
                  </button>
                  {onlineCategories.map((cat) => {
                    const active = activeOnlineCatId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        title={`Search "${cat.query}"`}
                        onClick={() => {
                          setActiveOnlineCatId(cat.id);
                          setOnlineQuery(cat.query);
                          void runOnlineSearch(cat.query, activeSourceId);
                        }}
                        className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#6855D6] text-white'
                            : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-[#8B7CF6]/70'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* Category Manager Panel */}
                {showCatManager && (
                  <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-white">
                        Manage Search Categories
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineCategories((prev) => {
                            const existingIds = new Set(prev.map((c) => c.id));
                            const missing = DEFAULT_ONLINE_CATEGORIES.filter(
                              (d) => !existingIds.has(d.id),
                            );
                            return [...missing, ...prev];
                          });
                        }}
                        className="text-[11px] font-medium text-[#8B7CF6] hover:underline"
                      >
                        Restore defaults
                      </button>
                    </div>

                    <label className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#161424] px-2.5 py-2 text-[11px] text-[#d5d0eb] cursor-pointer">
                      <span>Auto-save downloads into matching folder</span>
                      <input
                        type="checkbox"
                        checked={autoFolderByCategory}
                        onChange={(e) => setAutoFolderByCategory(e.target.checked)}
                        className="h-4 w-4 rounded accent-[#8B7CF6]"
                      />
                    </label>

                    {/* Add Category Form */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const label = newCatLabel.trim();
                        const query = (newCatQuery.trim() || label).trim();
                        if (!label || !query) return;
                        const created: OnlineSearchCategory = {
                          id: `cat_${Date.now()}`,
                          label,
                          query,
                        };
                        setOnlineCategories((prev) => [...prev, created]);
                        setNewCatLabel('');
                        setNewCatQuery('');
                      }}
                      className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]"
                    >
                      <input
                        type="text"
                        value={newCatLabel}
                        onChange={(e) => setNewCatLabel(e.target.value)}
                        placeholder="Category name (e.g. Illusion)"
                        aria-label="New category name"
                        className="h-9 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newCatQuery}
                        onChange={(e) => setNewCatQuery(e.target.value)}
                        placeholder="Search keyword (optional)"
                        aria-label="New category search keyword"
                        className="h-9 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newCatLabel.trim()}
                        className="flex h-9 items-center justify-center gap-1 rounded-lg bg-[#6855D6] px-3 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </form>

                    {/* Existing Categories List */}
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {onlineCategories.map((cat) => {
                        const isEditing = editingCatId === cat.id;
                        return (
                          <div
                            key={cat.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161424] px-2.5 py-2 text-xs"
                          >
                            {isEditing ? (
                              <div className="flex-1 space-y-1.5">
                                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                  <input
                                    type="text"
                                    value={editCatLabel}
                                    onChange={(e) => setEditCatLabel(e.target.value)}
                                    placeholder="Category name"
                                    aria-label="Edit category name"
                                    className="h-8 rounded-lg border border-[#8B7CF6] bg-[#242136] px-2 text-xs text-white focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    value={editCatQuery}
                                    onChange={(e) => setEditCatQuery(e.target.value)}
                                    placeholder="Search keyword"
                                    aria-label="Edit category search keyword"
                                    className="h-8 rounded-lg border border-[#8B7CF6] bg-[#242136] px-2 text-xs text-white focus:outline-none"
                                  />
                                </div>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const label = editCatLabel.trim();
                                      const query = (editCatQuery.trim() || label).trim();
                                      if (!label || !query) return;
                                      setOnlineCategories((prev) =>
                                        prev.map((c) =>
                                          c.id === cat.id ? { ...c, label, query } : c,
                                        ),
                                      );
                                      if (activeOnlineCatId === cat.id) {
                                        setOnlineQuery(query);
                                        void runOnlineSearch(query, activeSourceId);
                                      }
                                      setEditingCatId(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#6855D6] px-2.5 py-1 text-[11px] font-semibold text-white"
                                  >
                                    <Check className="h-3 w-3" />
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCatId(null)}
                                    className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-[#9E99B8]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveOnlineCatId(cat.id);
                                    setOnlineQuery(cat.query);
                                    void runOnlineSearch(cat.query, activeSourceId);
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="truncate font-semibold text-white">{cat.label}</div>
                                  <div className="truncate text-[10px] text-[#9E99B8]">
                                    Searches: “{cat.query}”
                                  </div>
                                </button>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCatId(cat.id);
                                      setEditCatLabel(cat.label);
                                      setEditCatQuery(cat.query);
                                    }}
                                    aria-label={`Edit ${cat.label}`}
                                    title="Edit category"
                                    className="rounded-lg p-1.5 text-[#9E99B8] hover:bg-white/10 hover:text-white"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const removedIndex = onlineCategories.findIndex(
                                        (c) => c.id === cat.id,
                                      );
                                      const wasActive = activeOnlineCatId === cat.id;
                                      setOnlineCategories((prev) =>
                                        prev.filter((c) => c.id !== cat.id),
                                      );
                                      if (wasActive) setActiveOnlineCatId(null);
                                      setMediaNotice({
                                        status: 'warning',
                                        message: `Deleted category "${cat.label}".`,
                                        actionLabel: 'Undo',
                                        onAction: () => {
                                          setOnlineCategories((prev) => {
                                            if (prev.some((c) => c.id === cat.id)) return prev;
                                            const next = [...prev];
                                            next.splice(
                                              Math.min(Math.max(0, removedIndex), next.length),
                                              0,
                                              cat,
                                            );
                                            return next;
                                          });
                                          if (wasActive) setActiveOnlineCatId(cat.id);
                                          setMediaNotice({ status: 'idle', message: '' });
                                        },
                                      });
                                    }}
                                    aria-label={`Delete ${cat.label}`}
                                    title="Delete category"
                                    className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/20"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                      {onlineCategories.length === 0 && (
                        <p className="rounded-xl border border-white/10 bg-[#161424] p-3 text-center text-[11px] text-[#9E99B8]">
                          No categories saved. Add one above or click Restore defaults.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {onlineLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#242136] py-10 text-xs text-[#9E99B8]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#8B7CF6]" />
                  <span>Searching {activeSource?.name || 'source'}...</span>
                </div>
              ) : onlineError ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-5 text-center space-y-2.5">
                  <p className="text-xs text-[#d5d0eb]">{onlineError}</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void runOnlineSearch(onlineQuery, activeSourceId)}
                      className="inline-flex h-9 items-center justify-center rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                    >
                      Retry Search
                    </button>
                    {activeSource?.url && (
                      <a
                        href={activeSource.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center justify-center rounded-xl border border-white/15 bg-[#161424] px-4 text-xs font-semibold text-white hover:border-[#8B7CF6]"
                      >
                        Open {activeSource.name}
                      </a>
                    )}
                  </div>
                </div>
              ) : (() => {
                const sourceList =
                  onlineFilterKind === 'favorites' ? favoriteOnlineItems : onlineItems;
                const darkKeywords = /(dark|black|night|space|neon|laser|cyber|nebula|galaxy|smoke|abstract|tunnel|glow|vj|loop|stage)/i;
                const visibleOnlineItems = sourceList.filter((item) => {
                  if (onlineFilterKind !== 'all' && onlineFilterKind !== 'favorites' && item.kind !== onlineFilterKind) {
                    return false;
                  }
                  if (onlineDarkOnly && !darkKeywords.test(`${item.title} ${item.sourceLabel}`)) {
                    return false;
                  }
                  return true;
                });

                const handleBatchSave = async () => {
                  if (batchSelectedIds.length === 0 || batchSaving) return;
                  setBatchSaving(true);
                  const targets = visibleOnlineItems.filter((it) => batchSelectedIds.includes(it.id));
                  let okCount = 0;
                  for (const target of targets) {
                    try {
                      await handleDownloadOnlineItem(target, true);
                      okCount += 1;
                    } catch {
                      // continue remaining items
                    }
                  }
                  setBatchSaving(false);
                  setBatchSelectedIds([]);
                  setBatchMode(false);
                  if (okCount > 0) {
                    onNotify?.(`Saved ${okCount} item${okCount === 1 ? '' : 's'}`);
                  }
                };

                return (
                  <div className="space-y-3">
                    {/* Recent Searches */}
                    {recentOnlineSearches.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <span className="shrink-0 text-[10px] font-medium text-[#948FB0]">Recent:</span>
                        {recentOnlineSearches.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => {
                              setOnlineFilterKind('all');
                              setOnlineQuery(q);
                              void runOnlineSearch(q, activeSourceId);
                            }}
                            className="shrink-0 rounded-md border border-white/10 bg-[#161424] px-2 py-0.5 text-[10px] text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Filter & Batch Save Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'gif', label: 'GIF' },
                            { id: 'video', label: 'MP4' },
                            { id: 'image', label: 'Img' },
                            { id: 'favorites', label: `Fav (${favoriteOnlineItems.length})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setOnlineFilterKind(f.id)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                              onlineFilterKind === f.id
                                ? 'bg-[#6855D6] text-white'
                                : 'border border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setOnlineDarkOnly((v) => !v)}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                            onlineDarkOnly
                              ? 'bg-[#34D399]/20 text-[#34D399] border border-[#34D399]/50'
                              : 'border border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          Dark
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {batchMode && batchSelectedIds.length > 0 && (
                          <button
                            type="button"
                            disabled={batchSaving}
                            onClick={() => void handleBatchSave()}
                            className="rounded-lg bg-[#34D399] px-2.5 py-1 text-[10px] font-bold text-[#0b1f18] hover:opacity-90 disabled:opacity-50"
                          >
                            {batchSaving ? 'Saving…' : `Save (${batchSelectedIds.length})`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setBatchMode((v) => !v);
                            setBatchSelectedIds([]);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                            batchMode
                              ? 'border-[#8B7CF6] bg-[#8B7CF6]/20 text-white'
                              : 'border-white/10 bg-[#161424] text-[#9E99B8] hover:text-white'
                          }`}
                        >
                          {batchMode ? 'Done' : 'Batch'}
                        </button>
                      </div>
                    </div>

                    {visibleOnlineItems.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 bg-[#161424] px-4 py-8 text-center text-xs text-[#9E99B8]">
                        {onlineFilterKind === 'favorites'
                          ? 'No favorited online media yet. Tap the star icon on any result.'
                          : 'No items match your active filters.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {visibleOnlineItems.map((item) => {
                          const isBusy = busyOnlineId === item.id;
                          const isFav = favoriteOnlineItems.some((f) => f.id === item.id);
                          const isBatchChecked = batchSelectedIds.includes(item.id);
                          const sizeKb = item.sizeBytes
                            ? item.sizeBytes > 1024 * 1024
                              ? `${(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                              : `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB`
                            : item.kind.toUpperCase();
                          const useLabel =
                            item.kind === 'gif'
                              ? 'Use GIF'
                              : item.kind === 'video'
                                ? 'Use Video'
                                : 'Use Image';
                          const cardThumbUrl = item.posterUrl || item.previewUrl;
                          const thumbIsVideo =
                            item.kind === 'video' && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(cardThumbUrl);
                          return (
                            <div
                              key={item.id}
                              onClick={
                                batchMode
                                  ? () =>
                                      setBatchSelectedIds((prev) =>
                                        prev.includes(item.id)
                                          ? prev.filter((id) => id !== item.id)
                                          : [...prev, item.id],
                                      )
                                  : undefined
                              }
                              className={`overflow-hidden rounded-2xl border bg-[#242136] flex flex-col transition-colors ${
                                batchMode ? 'cursor-pointer' : ''
                              } ${
                                isBatchChecked ? 'border-[#34D399]' : 'border-white/[0.08]'
                              }`}
                            >
                              <div className="relative aspect-[16/10] w-full bg-black overflow-hidden">
                                {thumbIsVideo ? (
                                  <video
                                    src={cardThumbUrl}
                                    muted
                                    loop
                                    autoPlay
                                    playsInline
                                    preload="metadata"
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <img
                                    src={cardThumbUrl}
                                    alt={item.title}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFavoriteOnlineItem(item);
                                  }}
                                  aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
                                  className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-sm transition-colors ${
                                    isFav
                                      ? 'bg-amber-400/30 text-amber-300'
                                      : 'bg-black/55 text-white/70 hover:text-amber-200'
                                  }`}
                                >
                                  <Star className={`h-3 w-3 ${isFav ? 'fill-amber-300' : ''}`} />
                                </button>
                                {batchMode && (
                                  <span
                                    className={`absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md border ${
                                      isBatchChecked
                                        ? 'border-[#34D399] bg-[#34D399] text-[#0b1f18]'
                                        : 'border-white/40 bg-black/60'
                                    }`}
                                  >
                                    {isBatchChecked && <Check className="h-3 w-3" />}
                                  </span>
                                )}
                                {(item.kind === 'video' || item.kind === 'gif') && (
                                  <span className="pointer-events-none absolute top-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                                    {item.kind === 'video' ? 'MP4' : 'GIF'}
                                  </span>
                                )}
                              </div>
                              <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-white">
                                    {item.title}
                                  </div>
                                  <div className="truncate text-[11px] text-[#9E99B8]">
                                    {item.sourceLabel} · {sizeKb}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={Boolean(busyOnlineId) || batchMode}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDownloadOnlineItem(item, false);
                                    }}
                                    className="flex min-h-[34px] flex-1 items-center justify-center rounded-lg bg-[#6855D6] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                                  >
                                    {isBusy ? 'Saving…' : useLabel}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(busyOnlineId) || batchMode}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDownloadOnlineItem(item, true);
                                    }}
                                    aria-label={`Save ${item.title} to Visuals`}
                                    title="Save to Visuals library"
                                    className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#34D399]/70 hover:text-[#34D399] disabled:opacity-50"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                {(item.kind === 'gif' || item.kind === 'video') && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busyOnlineId) || batchMode}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleOpenSnapFromOnlineItem(item);
                                    }}
                                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2 text-[11px] font-medium text-[#d5d0eb] hover:border-[#8B7CF6]/70 hover:text-white disabled:opacity-50"
                                  >
                              <Camera className="h-3.5 w-3.5 text-[#8B7CF6]" />
                              <span>Use as Image</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}

          {activeTab === 'visuals' && (
          <>
          {/* Top Source Cards (all FREE — zero Pro crowns!) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setSolidPickerOpen((v) => !v);
                setSketchOpen(false);
              }}
              className={`flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border p-4 text-center transition-colors ${
                solidPickerOpen
                  ? 'border-[#8B7CF6] bg-[#242136]'
                  : 'border-white/[0.08] bg-[#242136] hover:border-[#8B7CF6]/60'
              }`}
            >
              <Palette className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Solid Color</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenSketchAnimation) {
                  setSolidPickerOpen(false);
                  onClose();
                  onOpenSketchAnimation();
                } else {
                  setSketchOpen(true);
                  setSolidPickerOpen(false);
                }
              }}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <Brush className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Sketch animation</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSolidPickerOpen(false);
                setPatternGenOpen(true);
              }}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#34D399]/60"
            >
              <Sparkles className="h-5 w-5 text-[#34D399]" />
              <span className="text-sm font-medium text-white">Pattern maker</span>
            </button>

            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <Film className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Import video</span>
            </button>

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="flex min-h-[100px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#242136] p-4 text-center transition-colors hover:border-[#8B7CF6]/60"
            >
              <ImageIcon className="h-5 w-5 text-[#8B7CF6]" />
              <span className="text-sm font-medium text-white">Import image</span>
            </button>

            <div
              className={`flex min-h-[100px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-colors ${
                liveVideoActive
                  ? 'border-[#34D399] bg-[#34D399]/10'
                  : 'border-[#34D399]/35 bg-[#242136] hover:border-[#34D399]/80'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onToggleLiveVideoInput(cameraFacingMode);
                  onClose();
                }}
                className="flex w-full flex-col items-center justify-center gap-1.5"
              >
                <Camera className="h-5 w-5 text-[#34D399]" />
                <span className="text-sm font-medium text-white">
                  {liveVideoActive ? 'Stop Live Input' : 'Live Video Input'}
                </span>
              </button>
              {onChangeCameraFacingMode && (
                <div className="flex rounded-lg border border-white/10 bg-[#161424] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeCameraFacingMode('environment');
                    }}
                    className={`rounded px-2.5 py-0.5 transition-colors ${
                      cameraFacingMode === 'environment'
                        ? 'bg-[#34D399] text-[#11101b]'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    Rear
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeCameraFacingMode('user');
                    }}
                    className={`rounded px-2.5 py-0.5 transition-colors ${
                      cameraFacingMode === 'user'
                        ? 'bg-[#34D399] text-[#11101b]'
                        : 'text-[#9E99B8] hover:text-white'
                    }`}
                  >
                    Front
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Inline Solid Color Picker */}
          {solidPickerOpen && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#8B7CF6]/50 bg-[#242136] p-4">
              <input
                type="color"
                value={solidColor}
                onChange={(e) => setSolidColor(e.target.value)}
                className="h-10 w-14 cursor-pointer rounded-lg border border-white/10 bg-transparent"
              />
              <div className="flex flex-wrap gap-2">
                {['#8B7CF6', '#34D399', '#22D3EE', '#EC4899', '#F59E0B', '#FFFFFF'].map((sw) => (
                  <button
                    key={sw}
                    type="button"
                    onClick={() => setSolidColor(sw)}
                    className={`h-7 w-7 rounded-full border-2 ${
                      solidColor === sw ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: sw }}
                    aria-label={`Select color ${sw}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplySolidColor(solidColor);
                  onClose();
                }}
                className="ml-auto rounded-xl bg-[#6855D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B48C4]"
              >
                Apply Color
              </button>
            </div>
          )}

          {/* Built-in Sketch Animation Drawing Pad */}
          {sketchOpen && (
            <div className="space-y-3 rounded-2xl border border-[#34D399]/40 bg-[#242136] p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Draw neon sketch</span>
                <button
                  type="button"
                  onClick={() => {
                    if (sketchHasStrokes) {
                      setConfirmDiscardSketch(true);
                    } else {
                      setSketchOpen(false);
                    }
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-[#9E99B8] hover:bg-white/5 hover:text-white"
                >
                  Cancel
                </button>
              </div>
              <canvas
                ref={sketchCanvasRef}
                width={640}
                height={360}
                onPointerDown={handleSketchDown}
                onPointerMove={handleSketchMove}
                onPointerUp={handleSketchUp}
                onPointerLeave={handleSketchUp}
                className="aspect-video w-full touch-none rounded-xl border border-white/10 bg-black cursor-crosshair"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {['#34D399', '#8B7CF6', '#22D3EE', '#EC4899', '#F59E0B', '#FFFFFF'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBrushColor(c)}
                      aria-label={`Brush color ${SWATCH_LABELS[c] || c}`}
                      aria-pressed={brushColor === c}
                      className={`h-8 w-8 rounded-full border-2 ${
                        brushColor === c ? 'border-white ring-2 ring-[#8B7CF6]/60' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="flex items-center gap-2 text-[11px] text-[#d5d0eb]">
                    <span>Size</span>
                    <input
                      type="range"
                      min={4}
                      max={28}
                      value={brushSize}
                      aria-label="Sketch brush size"
                      onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                      className="studio-slider w-20"
                    />
                    <span className="w-9 font-mono tabular-nums text-white">{brushSize}px</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearSketch}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-3 py-1.5 text-xs text-[#F1EFFA] hover:border-white/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={saveSketch}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[#6855D6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Apply Sketch
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Saved Visuals & Folders Library */}
          {(() => {
            const folderCounts = new Map<string, number>();
            let unfiledCount = 0;
            for (const item of savedVisuals) {
              if (!item.folderId) {
                unfiledCount++;
              } else {
                folderCounts.set(item.folderId, (folderCounts.get(item.folderId) ?? 0) + 1);
              }
            }
            const visibleSavedVisuals = savedVisuals.filter((item) => {
              if (activeFolderFilter === 'all') return true;
              if (activeFolderFilter === 'unfiled') return !item.folderId;
              return item.folderId === activeFolderFilter;
            });
            const activeFolderObj =
              activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled'
                ? savedFolders.find((f) => f.id === activeFolderFilter) ?? null
                : null;
            const selectedInView = visibleSavedVisuals.filter((v) => selectedVisualIds.includes(v.id));

            return (
              <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#242136] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Folder className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                    <h3 className="text-sm font-semibold text-white">Saved Visuals</h3>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#d5d0eb] tabular-nums">
                      {savedVisuals.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder((v) => !v);
                        setNewFolderName('');
                      }}
                      className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-[11px] font-medium text-white hover:border-[#8B7CF6]"
                    >
                      <FolderPlus className="h-3.5 w-3.5 text-[#8B7CF6]" />
                      <span>New Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => libraryImportInputRef.current?.click()}
                      className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-[11px] font-medium text-white hover:border-[#8B7CF6]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#34D399]" />
                      <span>Import</span>
                    </button>
                    {visibleSavedVisuals.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void handleExportSavedVisuals(
                              selectMode && selectedInView.length > 0 ? selectedInView : visibleSavedVisuals,
                              activeFolderObj ? activeFolderObj.name : 'lumenmap_visuals',
                            )
                          }
                          className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-[11px] font-medium text-white hover:border-[#8B7CF6]"
                        >
                          <Download className="h-3.5 w-3.5 text-[#22D3EE]" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode((v) => !v);
                            setSelectedVisualIds([]);
                          }}
                          className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                            selectMode
                              ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
                              : 'border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-[#8B7CF6]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>{selectMode ? 'Done' : 'Select'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* New Folder Form */}
                {creatingFolder && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newFolderName.trim()) return;
                      const created = await createVisualFolder(newFolderName.trim());
                      if (created) {
                        await reloadSavedLibrary();
                        setActiveFolderFilter(created.id);
                        setMoveTargetFolderId(created.id);
                        setCreatingFolder(false);
                        setNewFolderName('');
                      }
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-[#8B7CF6]/40 bg-[#161424] p-2.5"
                  >
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name (e.g. Illusion)..."
                      aria-label="New folder name"
                      autoFocus
                      className="h-8 min-w-[150px] flex-1 rounded-lg border border-white/15 bg-[#242136] px-2.5 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!newFolderName.trim()}
                      className="h-8 rounded-lg bg-[#6855D6] px-3 text-xs font-semibold text-white hover:bg-[#5B48C4] disabled:opacity-50"
                    >
                      Create
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingFolder(false)}
                      className="h-8 rounded-lg bg-white/10 px-2.5 text-xs text-[#9E99B8] hover:text-white"
                    >
                      Cancel
                    </button>
                  </form>
                )}

                {/* Folder Filter Strip */}
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFolderFilter('all');
                      setRenamingFolderId(null);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors ${
                      activeFolderFilter === 'all'
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-white/25'
                    }`}
                  >
                    All ({savedVisuals.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFolderFilter('unfiled');
                      setRenamingFolderId(null);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors ${
                      activeFolderFilter === 'unfiled'
                        ? 'bg-[#6855D6] text-white'
                        : 'border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-white/25'
                    }`}
                  >
                    Unfiled ({unfiledCount})
                  </button>
                  {savedFolders.map((folder) => {
                    const isAct = activeFolderFilter === folder.id;
                    const count = folderCounts.get(folder.id) ?? 0;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => {
                          setActiveFolderFilter(folder.id);
                          setRenamingFolderId(null);
                        }}
                        className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors ${
                          isAct
                            ? 'bg-[#6855D6] text-white'
                            : 'border border-white/10 bg-[#161424] text-[#d5d0eb] hover:border-white/25'
                        }`}
                      >
                        <Folder className="h-3 w-3" />
                        <span>{folder.name}</span>
                        <span className="opacity-75">({count})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Folder Controls (Rename / Delete Folder) */}
                {activeFolderObj && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs">
                    {renamingFolderId === activeFolderObj.id ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!renameFolderInput.trim()) return;
                          await renameVisualFolder(activeFolderObj.id, renameFolderInput.trim());
                          await reloadSavedLibrary();
                          setRenamingFolderId(null);
                        }}
                        className="flex flex-1 flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={renameFolderInput}
                          onChange={(e) => setRenameFolderInput(e.target.value)}
                          aria-label="Rename folder"
                          autoFocus
                          className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#8B7CF6] bg-[#242136] px-2.5 text-xs text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-8 rounded-lg bg-[#6855D6] px-3 text-[11px] font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingFolderId(null)}
                          className="h-8 rounded-lg bg-white/10 px-2.5 text-[11px] text-[#9E99B8]"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 text-[#d5d0eb]">
                          <Folder className="h-3.5 w-3.5 text-[#8B7CF6]" />
                          <span>
                            Folder: <strong className="text-white">{activeFolderObj.name}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolderId(activeFolderObj.id);
                              setRenameFolderInput(activeFolderObj.name);
                            }}
                            className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-[#242136] px-2 text-[11px] text-white hover:border-[#8B7CF6]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'folder',
                                folderId: activeFolderObj.id,
                                label: activeFolderObj.name,
                              })
                            }
                            className="flex h-7 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 text-[11px] text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Multi-select Bulk Actions (Move selected to Folder / Export / Delete) */}
                {selectMode && (
                  <div className="space-y-2 rounded-xl border border-[#34D399]/35 bg-[#161424] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#34D399]">
                        {selectedVisualIds.length} selected
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedVisualIds(visibleSavedVisuals.map((v) => v.id))}
                          className="rounded-md bg-white/10 px-2 py-1 text-[11px] text-white hover:bg-white/20"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedVisualIds([])}
                          className="rounded-md bg-white/10 px-2 py-1 text-[11px] text-[#9E99B8] hover:text-white"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {selectedVisualIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
                        <select
                          value={moveTargetFolderId}
                          onChange={(e) => setMoveTargetFolderId(e.target.value)}
                          aria-label="Destination folder"
                          className="h-8 rounded-lg border border-white/15 bg-[#242136] px-2 text-[11px] text-white focus:border-[#8B7CF6] focus:outline-none"
                        >
                          <option value="unfiled">Unfiled</option>
                          {savedFolders.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            const dest = moveTargetFolderId === 'unfiled' ? null : moveTargetFolderId;
                            await moveSavedVisualsToFolder(selectedVisualIds, dest);
                            await reloadSavedLibrary();
                            const destName =
                              dest === null
                                ? 'Unfiled'
                                : savedFolders.find((f) => f.id === dest)?.name || 'folder';
                            setMediaNotice({
                              status: 'success',
                              message: `Moved ${selectedVisualIds.length} visual${selectedVisualIds.length === 1 ? '' : 's'} to ${destName}.`,
                            });
                            setSelectedVisualIds([]);
                            setSelectMode(false);
                          }}
                          className="flex h-8 items-center gap-1 rounded-lg bg-[#6855D6] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4]"
                        >
                          <FolderInput className="h-3.5 w-3.5" />
                          <span>Move</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleExportSavedVisuals(
                              savedVisuals.filter((v) => selectedVisualIds.includes(v.id)),
                              'selected_visuals',
                            )
                          }
                          className="flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-[#242136] px-2.5 text-[11px] font-medium text-white hover:border-[#22D3EE]"
                        >
                          <Download className="h-3.5 w-3.5 text-[#22D3EE]" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'visual',
                              ids: [...selectedVisualIds],
                              label: `${selectedVisualIds.length} selected visual${selectedVisualIds.length === 1 ? '' : 's'}`,
                            })
                          }
                          className="flex h-8 items-center gap-1 rounded-lg bg-rose-600/80 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Delete Confirmation Prompt */}
                {confirmDelete && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-2.5 text-xs text-rose-100">
                    <span>
                      {confirmDelete.kind === 'folder'
                        ? `Delete folder "${confirmDelete.label}"? Visuals inside will stay in Unfiled.`
                        : `Delete "${confirmDelete.label}"? This cannot be undone.`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(null)}
                        className="rounded-lg border border-white/20 bg-[#242136] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirmDelete.kind === 'folder') {
                            await deleteVisualFolder(confirmDelete.folderId);
                            if (activeFolderFilter === confirmDelete.folderId) {
                              setActiveFolderFilter('all');
                            }
                          } else {
                            await deleteSavedVisuals(confirmDelete.ids);
                            setSelectedVisualIds((prev) =>
                              prev.filter((id) => !confirmDelete.ids.includes(id)),
                            );
                          }
                          await reloadSavedLibrary();
                          setConfirmDelete(null);
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                )}

                {/* Saved Visuals Grid */}
                {visibleSavedVisuals.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-[#161424] p-4 text-center text-xs text-[#9E99B8]">
                    {savedVisuals.length === 0
                      ? 'No saved visuals yet. Download items from Online GIFs / Loop Packs or tap Import above.'
                      : 'No visuals in this folder yet. Use Select -> Move to organize items here.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {visibleSavedVisuals.map((item) => {
                      const previewUrl = savedPreviewUrls[item.id];
                      const isChecked = selectedVisualIds.includes(item.id);
                      const isRenaming = renamingVisualId === item.id;
                      const isMoving = movingVisualId === item.id;
                      const folderName = item.folderId
                        ? savedFolders.find((f) => f.id === item.folderId)?.name
                        : undefined;

                      return (
                        <div
                          key={item.id}
                          className={`overflow-hidden rounded-xl border bg-[#161424] flex flex-col transition-colors ${
                            isChecked ? 'border-[#34D399]' : 'border-white/10'
                          }`}
                        >
                          <div
                            onClick={() => {
                              if (selectMode) {
                                setSelectedVisualIds((prev) =>
                                  prev.includes(item.id)
                                    ? prev.filter((id) => id !== item.id)
                                    : [...prev, item.id],
                                );
                              }
                            }}
                            className={`relative aspect-[16/10] w-full bg-black overflow-hidden ${
                              selectMode ? 'cursor-pointer' : ''
                            }`}
                          >
                            {previewUrl &&
                              (item.kind === 'video' ? (
                                <video
                                  src={previewUrl}
                                  muted
                                  loop
                                  playsInline
                                  preload="metadata"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <img
                                  src={previewUrl}
                                  alt={item.name}
                                  className="h-full w-full object-cover"
                                />
                              ))}
                            {selectMode && (
                              <div
                                className={`absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md border ${
                                  isChecked
                                    ? 'border-[#34D399] bg-[#34D399] text-black'
                                    : 'border-white/50 bg-black/60 text-transparent'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5 stroke-[3]" />
                              </div>
                            )}
                            {folderName && activeFolderFilter === 'all' && (
                              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-medium text-[#d5d0eb]">
                                {folderName}
                              </span>
                            )}
                          </div>

                          <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                            {isRenaming ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (!renameVisualInput.trim()) return;
                                  await renameSavedVisual(item.id, renameVisualInput.trim());
                                  await reloadSavedLibrary();
                                  setRenamingVisualId(null);
                                }}
                                className="space-y-1.5"
                              >
                                <input
                                  type="text"
                                  value={renameVisualInput}
                                  onChange={(e) => setRenameVisualInput(e.target.value)}
                                  aria-label="Rename visual"
                                  autoFocus
                                  className="h-7 w-full rounded-md border border-[#8B7CF6] bg-[#242136] px-2 text-[11px] text-white focus:outline-none"
                                />
                                <div className="flex gap-1">
                                  <button
                                    type="submit"
                                    className="flex-1 rounded bg-[#6855D6] py-1 text-[10px] font-semibold text-white"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingVisualId(null)}
                                    className="rounded bg-white/10 px-2 py-1 text-[10px] text-[#9E99B8]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : isMoving ? (
                              <div className="space-y-1.5">
                                <span className="block text-[10px] font-medium text-[#9E99B8]">
                                  Move to folder:
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await moveSavedVisualsToFolder([item.id], null);
                                      await reloadSavedLibrary();
                                      setMovingVisualId(null);
                                    }}
                                    className="rounded bg-[#242136] px-2 py-1 text-[10px] text-white hover:bg-[#6855D6]"
                                  >
                                    Unfiled
                                  </button>
                                  {savedFolders.map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={async () => {
                                        await moveSavedVisualsToFolder([item.id], f.id);
                                        await reloadSavedLibrary();
                                        setMovingVisualId(null);
                                      }}
                                      className="rounded bg-[#242136] px-2 py-1 text-[10px] text-white hover:bg-[#6855D6]"
                                    >
                                      {f.name}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => setMovingVisualId(null)}
                                    className="rounded bg-white/10 px-2 py-1 text-[10px] text-[#9E99B8]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-white">
                                    {item.name}
                                  </div>
                                  <div className="truncate text-[10px] text-[#9E99B8]">
                                    {item.kind.toUpperCase()} · {formatLibraryBytes(item.sizeBytes)}
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleUseSavedVisual(item)}
                                    className="flex h-7 w-full items-center justify-center rounded-lg bg-[#6855D6] text-[11px] font-semibold text-white hover:bg-[#5B48C4]"
                                  >
                                    Use Visual
                                  </button>
                                  <div className="grid grid-cols-5 gap-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await duplicateSavedVisual(item.id);
                                        await reloadSavedLibrary();
                                      }}
                                      aria-label={`Duplicate ${item.name}`}
                                      title="Duplicate"
                                      className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                                    >
                                      <Copy className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingVisualId(item.id);
                                        setRenameVisualInput(item.name);
                                        setMovingVisualId(null);
                                      }}
                                      aria-label={`Rename ${item.name}`}
                                      title="Rename"
                                      className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMovingVisualId(item.id);
                                        setRenamingVisualId(null);
                                      }}
                                      aria-label={`Move ${item.name} to folder`}
                                      title="Move to folder"
                                      className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-[#8B7CF6] hover:text-white"
                                    >
                                      <FolderInput className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleExportSavedVisuals([item])}
                                      aria-label={`Export ${item.name}`}
                                      title="Export to device"
                                      className="flex h-7 items-center justify-center rounded-md border border-white/10 bg-[#242136] text-[#d5d0eb] hover:border-[#22D3EE] hover:text-[#22D3EE]"
                                    >
                                      <Download className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDelete({
                                          kind: 'visual',
                                          ids: [item.id],
                                          label: item.name,
                                        })
                                      }
                                      aria-label={`Delete ${item.name}`}
                                      title="Delete"
                                      className="flex h-7 items-center justify-center rounded-md border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Smart Audio-Reactive Recipes */}
          {onApplySmartRecipe && (() => {
            const visibleBuiltIns = SMART_REACTIVE_RECIPES
              .filter((r) => !hiddenBuiltInRecipes.includes(r.id))
              .map((r) => ({ ...r, isBuiltIn: true }));
            const combined = [...customSmartRecipes, ...visibleBuiltIns].sort((a, b) => {
              const ap = pinnedSmartRecipes.includes(a.id) ? 0 : 1;
              const bp = pinnedSmartRecipes.includes(b.id) ? 0 : 1;
              return ap - bp;
            });
            const canManage = Boolean(
              onSaveCustomSmartRecipes && onSaveHiddenBuiltInRecipes && onSavePinnedSmartRecipes,
            );
            return (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Smart Reactive</h3>
                  {canManage ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReactiveMgr({ open: true, mode: 'create', editId: null })}
                        className="flex items-center gap-1 rounded-lg border border-[#34D399]/40 bg-[#34D399]/12 px-2 py-1 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/20"
                      >
                        <Plus className="h-3 w-3" />
                        New
                      </button>
                      <button
                        type="button"
                        onClick={() => setReactiveMgr({ open: true, mode: 'manage', editId: null })}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#242136] px-2 py-1 text-[11px] font-medium text-[#d5d0eb] hover:border-white/25 hover:text-white"
                      >
                        <Settings2 className="h-3 w-3" />
                        Manage
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#948FB0]">One-tap audio presets</span>
                  )}
                </div>
                {combined.length === 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      canManage && setReactiveMgr({ open: true, mode: 'manage', editId: null })
                    }
                    className="w-full rounded-xl border border-dashed border-white/15 bg-[#1e1b2e]/60 py-3.5 text-xs text-[#948FB0] hover:border-[#34D399]/50 hover:text-white"
                  >
                    No recipes — tap to create or restore defaults
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {combined.map((recipe) => {
                      const isPinned = pinnedSmartRecipes.includes(recipe.id);
                      return (
                        <div
                          key={recipe.id}
                          style={{ background: getSmartRecipeGradient(recipe) }}
                          className="group relative overflow-hidden rounded-xl border border-white/10 transition-all hover:border-[#34D399]/80 active:scale-[0.98]"
                        >
                          <div className="absolute inset-0 bg-black/48 transition-opacity group-hover:bg-black/32" />
                          <button
                            type="button"
                            onClick={() => {
                              onApplySmartRecipe(recipe);
                              onClose();
                            }}
                            className="relative z-10 flex w-full flex-col gap-0.5 p-2.5 pr-8 text-left"
                          >
                            <div className="flex items-center gap-1.5 text-white">
                              <SmartRecipeIcon
                                id={getSmartRecipeIconId(recipe)}
                                className="h-3.5 w-3.5 shrink-0 text-white/95"
                              />
                              <span className="truncate text-xs font-semibold leading-tight">
                                {recipe.name}
                              </span>
                            </div>
                            <span className="truncate pl-5 text-[10px] text-white/75">
                              {recipe.tag}
                            </span>
                          </button>
                          {isPinned && (
                            <Star
                              aria-hidden="true"
                              className="pointer-events-none absolute right-2 top-2 z-10 h-3 w-3 fill-amber-400 text-amber-400"
                            />
                          )}
                          {canManage && (
                            <button
                              type="button"
                              aria-label={`Edit ${recipe.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setReactiveMgr({ open: true, mode: 'manage', editId: recipe.id });
                              }}
                              className="absolute bottom-1.5 right-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-md bg-black/40 text-white/80 hover:bg-black/65 hover:text-white"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Recent Strip */}
          {recentItems.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Recent</h3>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {recentItems.slice(0, 4).map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    onClick={() => {
                      onApplyPreset(item.preset, item.defaultColor, item.defaultSecondary);
                      onClose();
                    }}
                    className="group relative aspect-[16/10] overflow-hidden rounded-xl border border-white/10 text-left transition-colors hover:border-[#34D399]"
                  >
                    <div
                      className="h-full w-full"
                      style={{ background: item.gradient }}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1.5 text-[11px] font-medium text-white truncate">
                      {item.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Search + Single-Row Category Chips + All Free Visuals */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Visuals</h3>
              <span className="text-[11px] text-[#948FB0] tabular-nums">
                {filteredVisuals.length} item{filteredVisuals.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search visuals (e.g. tunnel, neon, grid)..."
                aria-label="Search visuals"
                className="h-10 w-full rounded-xl border border-white/10 bg-[#242136] pl-9 pr-9 text-xs text-white placeholder-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#948FB0] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {VISUAL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                    category === cat
                      ? 'bg-[#6855D6] text-white'
                      : 'border border-white/[0.08] bg-[#242136] text-[#F1EFFA] hover:border-white/25'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {(category === 'Audio Reactive' || category === 'All') && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#34D399]/30 bg-[#1a222a] px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-white">
                    {audioActive
                      ? 'Sound Sync Active — visualizers react live'
                      : 'Audio Reactive Visualizers (Spectrum · Waveform · Radial)'}
                  </div>
                  <div className="text-[11px] text-[#9E99B8]">
                    {audioActive
                      ? 'Apply Sound Spectrum, Sound Waveform, or Radial Spectrum to any shape.'
                      : 'Turn on Microphone or pick a song to sync bars and waves live to music.'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onStartAudioFile && (
                    <>
                      <input
                        ref={audioFileInputRef}
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) onStartAudioFile(file);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => audioFileInputRef.current?.click()}
                        className="rounded-lg border border-[#22D3EE]/50 bg-[#22D3EE]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#22D3EE] hover:bg-[#22D3EE]/25"
                      >
                        Pick Song
                      </button>
                    </>
                  )}
                  {onStartMic && !audioActive && (
                    <button
                      type="button"
                      onClick={() => onStartMic()}
                      className="rounded-lg bg-[#6855D6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#5B48C4]"
                    >
                      Enable Mic
                    </button>
                  )}
                  {onOpenReactive && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenReactive();
                      }}
                      className="rounded-lg border border-[#34D399]/50 bg-[#34D399]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#34D399] hover:bg-[#34D399]/25"
                    >
                      {audioActive ? 'Audio Controls' : 'Sound Settings'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {filteredVisuals.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#242136] p-6 text-center space-y-2.5">
                <p className="text-xs text-[#9E99B8]">
                  No visuals match <span className="font-semibold text-white">"{searchQuery.trim()}"</span>
                  {category !== 'All' ? ` in ${category}` : ''}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategory('All');
                  }}
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white hover:bg-[#5B48C4]"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3">
                {filteredVisuals.map((item) => {
                  const isSelected = activePreset === item.preset;
                  const isFav = favoriteShaders.includes(item.preset);
                  return (
                    <div
                      key={item.preset}
                      className={`group relative overflow-hidden rounded-2xl border text-left transition-colors ${
                        isSelected
                          ? 'border-[#34D399] bg-[#242136]'
                          : 'border-white/[0.08] bg-[#242136] hover:border-[#8B7CF6]/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(item.preset, item.defaultColor, item.defaultSecondary);
                          onClose();
                        }}
                        className="block w-full text-left"
                      >
                        <div
                          className="aspect-[16/10] w-full"
                          style={{ background: item.gradient }}
                        />
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {item.name}
                          </span>
                          {isSelected && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]" />
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteShader(item.preset);
                        }}
                        aria-label={isFav ? `Unfavorite ${item.name}` : `Favorite ${item.name}`}
                        title={isFav ? 'Remove favorite' : 'Favorite shader'}
                        className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm transition-colors ${
                          isFav
                            ? 'bg-amber-400/25 text-amber-300'
                            : 'bg-black/45 text-white/60 hover:bg-black/65 hover:text-amber-200'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </>
          )}
          </div>
        </div>
      </div>
    </div>
    {snapEditorTarget && (
      <FrameSnapEditor
        title={snapEditorTarget.title}
        kind={snapEditorTarget.kind}
        blob={snapEditorTarget.blob}
        fileName={snapEditorTarget.fileName}
        onCancel={() => setSnapEditorTarget(null)}
        onSaveSnappedToLibrary={async (file, snapTitle, snapBlob) => {
          const targetFolderId =
            activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled' ? activeFolderFilter : null;
          await saveVisualToLibrary({
            name: snapTitle,
            kind: 'image',
            fileName: file.name,
            blob: snapBlob,
            folderId: targetFolderId,
            sourceLabel: 'Snapped Frame',
          });
          await reloadSavedLibrary();
        }}
        onUseSnappedImage={(objectUrl, fileName, file) => {
          setSnapEditorTarget(null);
          setMediaNotice({ status: 'idle', message: '' });
          onImportImage(objectUrl, fileName, file);
          onClose();
        }}
      />
    )}

    {onApplySmartRecipe &&
      onSaveCustomSmartRecipes &&
      onSaveHiddenBuiltInRecipes &&
      onSavePinnedSmartRecipes && (
        <SmartReactiveManagerModal
          isOpen={reactiveMgr.open}
          initialMode={reactiveMgr.mode}
          initialEditId={reactiveMgr.editId}
          onClose={() => setReactiveMgr((prev) => ({ ...prev, open: false }))}
          currentEffect={currentEffect}
          currentAudioSettings={currentAudioSettings}
          customRecipes={customSmartRecipes}
          hiddenBuiltInIds={hiddenBuiltInRecipes}
          pinnedIds={pinnedSmartRecipes}
          onSaveCustomRecipes={onSaveCustomSmartRecipes}
          onSaveHiddenBuiltInIds={onSaveHiddenBuiltInRecipes}
          onSavePinnedIds={onSavePinnedSmartRecipes}
          onApplyRecipe={onApplySmartRecipe}
          onNotify={onNotify}
        />
      )}

    <PatternGeneratorModal
      isOpen={patternGenOpen}
      onClose={() => setPatternGenOpen(false)}
      onApplyImage={(dataUrl, name, file) => {
        onImportImage(dataUrl, name, file);
        onNotify?.('Pattern applied');
        onClose();
      }}
      onSaveToLibrary={async (blob, name) => {
        const targetFolderId =
          activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled' ? activeFolderFilter : null;
        await saveVisualToLibrary({
          name,
          kind: 'image',
          fileName: `${name.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}.png`,
          blob,
          folderId: targetFolderId,
          sourceLabel: 'Pattern Maker',
        });
        await reloadSavedLibrary();
        onNotify?.('Pattern saved');
      }}
    />
    </>
  );
};
