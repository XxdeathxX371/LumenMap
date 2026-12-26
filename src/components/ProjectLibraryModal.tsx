import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProjectData } from '../types/studio';
import { RecentProjectEntry } from './HomeScreen';
import {
  createProjectFromTemplate,
  STARTER_TEMPLATES,
  StarterTemplateMeta,
} from '../data/defaultScene';
import { QuickLayoutMiniPreview } from './QuickLayoutManagerModal';

interface ProjectLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: RecentProjectEntry[];
  onOpenProject: (entry: RecentProjectEntry) => void;
  onCreateFromTemplate: (templateId: StarterTemplateMeta['id']) => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (entry: RecentProjectEntry) => void;
  onDeleteProject: (id: string) => void;
  onExportArchive: () => void;
  onImportArchive: (entries: RecentProjectEntry[]) => void;
}

export const ProjectLibraryModal: React.FC<ProjectLibraryModalProps> = ({
  isOpen,
  onClose,
  projects,
  onOpenProject,
  onCreateFromTemplate,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onExportArchive,
  onImportArchive,
}) => {
  const [tab, setTab] = useState<'library' | 'templates'>('library');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const archiveInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.name.toLowerCase().includes(q));
  }, [projects, search]);

  const templatePreviewShapes = useMemo(() => {
    const map: Record<string, ProjectData['shapes']> = {};
    for (const tpl of STARTER_TEMPLATES) {
      map[tpl.id] = createProjectFromTemplate(tpl.id).shapes;
    }
    return map;
  }, []);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <input
        ref={archiveInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const text = String(reader.result);
              const parsed = JSON.parse(text);
              let validEntries: RecentProjectEntry[] = [];

              if (Array.isArray(parsed)) {
                validEntries = (parsed as RecentProjectEntry[]).filter(
                  (entry) =>
                    entry &&
                    typeof entry.id === 'string' &&
                    typeof entry.name === 'string' &&
                    entry.data &&
                    Array.isArray(entry.data.shapes)
                );
              } else if (parsed && typeof parsed === 'object') {
                if (Array.isArray((parsed as { projects?: RecentProjectEntry[] }).projects)) {
                  validEntries = ((parsed as { projects: RecentProjectEntry[] }).projects).filter(
                    (entry) =>
                      entry &&
                      typeof entry.id === 'string' &&
                      typeof entry.name === 'string' &&
                      entry.data &&
                      Array.isArray(entry.data.shapes)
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
                setImportError('Invalid or corrupted .lumenmap backup file. Please select a valid project archive.');
                return;
              }

              setImportError(null);
              onImportArchive(validEntries);
            } catch {
              setImportError('Failed to parse backup JSON file. The file may be truncated or corrupted.');
            }
          };
          reader.readAsText(file);
          e.target.value = '';
        }}
      />

      <div
        className="flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#242136] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Project Library & Templates</h2>
            <p className="mt-0.5 text-xs text-[#9E99B8]">
              Organize shows, duplicate layouts, back up locally, or launch a starter template.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {importError && (
          <div className="flex items-center justify-between bg-rose-500/20 border-b border-rose-500/30 px-5 py-2.5 text-xs text-rose-200">
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="text-rose-300 hover:text-white ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Tabs & Backup / Restore horizontally swipable action bar */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-white/[0.08] px-4 py-2.5 overscroll-x-contain sm:px-5">
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                tab === 'library' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
              }`}
            >
              Saved Projects ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('templates')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                tab === 'templates' ? 'bg-[#8B7CF6] text-white' : 'bg-[#161424] text-[#9E99B8] hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Starter Templates
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onExportArchive}
              title="Export all saved projects as backup JSON"
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] font-medium text-[#F1EFFA] hover:border-white/25"
            >
              <Download className="h-3 w-3 text-[#34D399]" />
              Backup
            </button>
            <button
              type="button"
              onClick={() => archiveInputRef.current?.click()}
              title="Import backup JSON archive"
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#161424] px-2.5 py-1.5 text-[11px] font-medium text-[#F1EFFA] hover:border-white/25"
            >
              <Upload className="h-3 w-3 text-[#8B7CF6]" />
              Restore
            </button>
          </div>
        </div>

        {/* Body with Horizontally Swipeable Carousels */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'library' ? (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E99B8]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved projects..."
                  className="w-full rounded-xl border border-white/10 bg-[#161424] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#9E99B8]/70 focus:border-[#8B7CF6] focus:outline-none"
                />
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-[#161424] px-4 py-8 text-center">
                  <FolderPlus className="mx-auto h-6 w-6 text-[#9E99B8]" />
                  <p className="mt-2 text-xs text-[#9E99B8]">
                    {search ? 'No projects match your search.' : 'No saved projects yet. Create one from Starter Templates.'}
                  </p>
                </div>
              ) : (
                <div className="flex gap-3 overflow-x-auto snap-x touch-pan-x pb-3 pt-1">
                  {filtered.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex w-64 shrink-0 snap-start flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#161424] p-3.5 shadow-lg"
                    >
                      <div className="min-w-0">
                        {editingId === entry.id ? (
                          <div className="flex items-center gap-1">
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
                                } else if (e.key === 'Escape') {
                                  setEditingId(null);
                                  setImportError(null);
                                }
                              }}
                              aria-label="Project name"
                              className="w-full rounded-lg border border-[#8B7CF6] bg-[#242136] px-2 py-1 text-xs text-white focus:outline-none"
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
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#34D399] text-[#161424]"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setImportError(null);
                              }}
                              aria-label="Cancel rename"
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#242136] text-[#9E99B8] hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenProject(entry);
                              onClose();
                            }}
                            className="block w-full text-left"
                          >
                            <div className="mb-2.5 overflow-hidden rounded-xl border border-white/[0.06] bg-[#0f0d1a]">
                              <QuickLayoutMiniPreview
                                shapes={entry.data.shapes}
                                className="h-24 w-full"
                              />
                            </div>
                            <div className="truncate text-sm font-semibold text-white hover:text-[#34D399]">
                              {entry.name}
                            </div>
                            <div className="mt-1 text-[11px] text-[#9E99B8] tabular-nums">
                              {entry.shapeCount} shapes · {new Date(entry.updatedAt).toLocaleDateString()}
                            </div>
                          </button>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenProject(entry);
                            onClose();
                          }}
                          className="rounded-lg bg-[#8B7CF6]/20 px-2.5 py-1 text-[11px] font-semibold text-[#8B7CF6] hover:bg-[#8B7CF6]/30"
                        >
                          Open Show
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(entry.id);
                              setDraftName(entry.name);
                            }}
                            title="Rename"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(entry)}
                            title="Duplicate"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(entry.id)}
                            title="Delete"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto snap-x touch-pan-x pb-3 pt-1">
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onCreateFromTemplate(tpl.id);
                    onClose();
                  }}
                  className="group flex w-60 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#161424] text-left shadow-lg transition-colors hover:border-[#8B7CF6]/70"
                >
                  <div
                    className="relative h-24 w-full overflow-hidden"
                    style={{ background: tpl.gradient }}
                  >
                    <QuickLayoutMiniPreview
                      shapes={templatePreviewShapes[tpl.id] ?? []}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div>
                      <div className="text-sm font-semibold text-white group-hover:text-[#34D399]">
                        {tpl.name}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#9E99B8]">
                        {tpl.description}
                      </p>
                    </div>
                    <span className="mt-3 text-[11px] font-semibold text-[#8B7CF6]">
                      Launch Template →
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
