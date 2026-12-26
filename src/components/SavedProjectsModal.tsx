import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProjectData } from '../types/studio';
import { RecentProjectEntry } from './HomeScreen';
import { QuickLayoutMiniPreview } from './QuickLayoutManagerModal';

type SortOption = 'newest' | 'oldest' | 'name' | 'shapes';

interface SavedProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: RecentProjectEntry[];
  onOpenProject: (entry: RecentProjectEntry) => void;
  onCreateProject: () => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (entry: RecentProjectEntry) => void;
  onDeleteProject: (id: string) => void;
  onExportArchive: () => void;
  onImportArchive: (entries: RecentProjectEntry[]) => void;
}

function formatUpdatedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getSafeFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'lumenmap-project';
}

export const SavedProjectsModal: React.FC<SavedProjectsModalProps> = ({
  isOpen,
  onClose,
  projects,
  onOpenProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onExportArchive,
  onImportArchive,
}) => {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEditingId(null);
      setConfirmDeleteId(null);
      setImportError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (editingId) setEditingId(null);
        else if (confirmDeleteId) setConfirmDeleteId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, editingId, confirmDeleteId, onClose]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? projects.filter((p) => p.name.toLowerCase().includes(q))
      : [...projects];

    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'shapes') return b.shapeCount - a.shapeCount;
      const tA = new Date(a.updatedAt).getTime() || 0;
      const tB = new Date(b.updatedAt).getTime() || 0;
      return sortBy === 'oldest' ? tA - tB : tB - tA;
    });
    return list;
  }, [projects, search, sortBy]);

  const handleExportSingle = (entry: RecentProjectEntry) => {
    try {
      const payload = JSON.stringify(entry.data, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${getSafeFilename(entry.name)}.lumenmap.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setImportError('Could not export this project file.');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm touch-manipulation"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
          onClose();
        }
        (e.currentTarget as HTMLDivElement).dataset.bd = '0';
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Saved Projects"
    >
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result));
              let validEntries: RecentProjectEntry[] = [];

              if (Array.isArray(parsed)) {
                validEntries = (parsed as RecentProjectEntry[]).filter(
                  (entry) =>
                    entry &&
                    typeof entry.id === 'string' &&
                    typeof entry.name === 'string' &&
                    entry.data &&
                    Array.isArray(entry.data.shapes),
                );
              } else if (parsed && typeof parsed === 'object') {
                if (Array.isArray((parsed as { projects?: RecentProjectEntry[] }).projects)) {
                  validEntries = (parsed as { projects: RecentProjectEntry[] }).projects.filter(
                    (entry) =>
                      entry &&
                      typeof entry.id === 'string' &&
                      typeof entry.name === 'string' &&
                      entry.data &&
                      Array.isArray(entry.data.shapes),
                  );
                } else if (Array.isArray((parsed as ProjectData).shapes)) {
                  const p = parsed as ProjectData;
                  validEntries = [
                    {
                      id: `imp_${Date.now()}`,
                      name: p.name || 'Imported Project',
                      updatedAt: p.updatedAt || new Date().toISOString(),
                      shapeCount: p.shapes.length,
                      data: p,
                    },
                  ];
                }
              }

              if (validEntries.length === 0) {
                setImportError('Invalid project JSON file. Please pick a valid LumenMap project or backup.');
                return;
              }
              setImportError(null);
              onImportArchive(validEntries);
            } catch {
              setImportError('Could not read that JSON file. It may be corrupted or incomplete.');
            }
          };
          reader.readAsText(file);
          e.target.value = '';
        }}
      />

      <div
        className="flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px))] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#242136] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6855D6] text-white">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-white">Saved Projects</h2>
              <p className="text-xs text-[#948FB0] tabular-nums">
                {projects.length === 0
                  ? 'No saved projects yet'
                  : `${projects.length} saved project${projects.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved projects"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#948FB0] transition-colors hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Inline error notice */}
        {importError && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/15 px-5 py-2.5 text-xs text-rose-200">
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              aria-label="Dismiss error"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rose-200 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Toolbar when saved projects exist */}
        {projects.length > 0 && (
          <div className="space-y-2.5 border-b border-white/[0.06] px-5 py-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#948FB0]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved projects..."
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#161424] pl-9 pr-8 text-xs text-white placeholder:text-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#948FB0] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort saved projects"
                className="h-10 rounded-xl border border-white/10 bg-[#161424] px-2.5 text-xs font-medium text-[#F1EFFA] focus:border-[#8B7CF6] focus:outline-none"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="name">Name (A–Z)</option>
                <option value="shapes">Most Shapes</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-[11px] font-medium text-[#F1EFFA] hover:border-white/25"
                >
                  <Upload className="h-3.5 w-3.5 text-[#8B7CF6]" />
                  Import JSON
                </button>
                <button
                  type="button"
                  onClick={onExportArchive}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-2.5 text-[11px] font-medium text-[#F1EFFA] hover:border-white/25"
                >
                  <Download className="h-3.5 w-3.5 text-[#34D399]" />
                  Backup All
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateProject();
                }}
                style={{ margin: 'calc(var(--lumen-new-project-margin, 12px) * 0.5)' }}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#6855D6] px-3 text-[11px] font-semibold text-white hover:bg-[#5B48C4]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Project
              </button>
            </div>
          </div>
        )}

        {/* Saved Projects List or Empty State */}
        <div className="flex-1 overflow-y-auto p-5">
          {projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#161424] px-6 py-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#242136] text-[#948FB0]">
                <FolderPlus className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-base font-bold text-white">No saved projects yet</h3>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-[#948FB0]">
                Create a new project to start mapping, or import an existing LumenMap JSON file.
              </p>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreateProject();
                  }}
                  style={{ margin: 'var(--lumen-new-project-margin, 12px)' }}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#6855D6] px-6 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#5B48C4]"
                >
                  <Plus className="h-4 w-4" />
                  Create New Project
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 bg-[#242136] px-5 text-sm font-semibold text-[#F1EFFA] transition-colors hover:border-white/30 hover:bg-[#2e2a44]"
                >
                  <Upload className="h-4 w-4" />
                  Import JSON
                </button>
              </div>
            </div>
          ) : filteredAndSorted.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#161424] px-6 py-8 text-center">
              <p className="text-sm font-medium text-white">No matching projects</p>
              <p className="mt-1 text-xs text-[#948FB0]">
                No saved project matches &ldquo;{search}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border border-white/15 bg-[#242136] px-4 text-xs font-semibold text-white hover:bg-[#2e2a44]"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAndSorted.map((entry) => {
                const sceneCount = entry.data.scenes?.length || 1;
                const isEditing = editingId === entry.id;
                const isConfirmingDelete = confirmDeleteId === entry.id;

                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#161424] p-3.5 transition-colors hover:border-white/20"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                autoFocus
                                maxLength={60}
                                value={draftName}
                                onChange={(e) => {
                                  setDraftName(e.target.value);
                                  if (importError) setImportError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const trimmed = draftName.trim();
                                    if (!trimmed) {
                                      setImportError('Enter a project name');
                                      return;
                                    }
                                    onRenameProject(entry.id, trimmed);
                                    setEditingId(null);
                                  }
                                }}
                                aria-label="Project name"
                                className="h-9 min-w-0 flex-1 rounded-xl border border-[#8B7CF6] bg-[#242136] px-3 text-sm text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const trimmed = draftName.trim();
                                  if (!trimmed) {
                                    setImportError('Enter a project name');
                                    return;
                                  }
                                  onRenameProject(entry.id, trimmed);
                                  setEditingId(null);
                                }}
                                aria-label="Save name"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#34D399] text-[#161424] hover:opacity-90"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setImportError(null);
                                }}
                                aria-label="Cancel rename"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#242136] text-[#948FB0] hover:text-white"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenProject(entry);
                              onClose();
                            }}
                            className="flex w-full items-center gap-3 text-left group"
                          >
                            <div className="h-12 w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0f0d1a]">
                              <QuickLayoutMiniPreview
                                shapes={entry.data.shapes}
                                className="h-full w-full"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-bold text-white transition-colors group-hover:text-[#34D399]">
                                {entry.name}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#948FB0] tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Layers className="h-3 w-3" />
                                  {entry.shapeCount} shape{entry.shapeCount === 1 ? '' : 's'} · {sceneCount} scene{sceneCount === 1 ? '' : 's'}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {formatUpdatedDate(entry.updatedAt)}
                                </span>
                              </div>
                            </div>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Action row */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                      {isConfirmingDelete ? (
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-medium text-rose-300">
                            Delete &ldquo;{entry.name}&rdquo;?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-8 rounded-lg border border-white/15 bg-[#242136] px-3 text-xs font-medium text-[#F1EFFA] hover:bg-[#2e2a44]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(entry.id);
                                setConfirmDeleteId(null);
                              }}
                              className="h-8 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenProject(entry);
                              onClose();
                            }}
                            className="inline-flex h-9 items-center justify-center rounded-xl bg-[#6855D6] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5B48C4]"
                          >
                            Open
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setEditingId(entry.id);
                                setDraftName(entry.name);
                              }}
                              title="Rename project"
                              aria-label={`Rename ${entry.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#948FB0] transition-colors hover:bg-white/5 hover:text-white"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateProject(entry)}
                              title="Duplicate project"
                              aria-label={`Duplicate ${entry.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#948FB0] transition-colors hover:bg-white/5 hover:text-white"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportSingle(entry)}
                              title="Export project JSON"
                              aria-label={`Export ${entry.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#948FB0] transition-colors hover:bg-white/5 hover:text-[#34D399]"
                            >
                              <Download className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(entry.id);
                              }}
                              title="Delete project"
                              aria-label={`Delete ${entry.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#948FB0] transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
