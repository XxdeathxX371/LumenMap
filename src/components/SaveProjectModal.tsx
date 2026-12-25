import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Layers,
  Pencil,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { ProjectData } from '../types/studio';

interface SaveProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectData;
  isSavedInRecents: boolean;
  onSave: (name: string) => void;
  onSaveAs: (name: string) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onExportJson: (name: string) => void;
  onOpenSavedProjects: () => void;
}

export const SaveProjectModal: React.FC<SaveProjectModalProps> = ({
  isOpen,
  onClose,
  project,
  isSavedInRecents,
  onSave,
  onSaveAs,
  onRename,
  onDelete,
  onExportJson,
  onOpenSavedProjects,
}) => {
  const [nameInput, setNameInput] = useState(project.name || '');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setConfirmDelete(false);
      return;
    }
    setNameInput(project.name || 'Untitled Project');
    setError(null);
    setConfirmDelete(false);
  }, [isOpen, project.id, project.name]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (confirmDelete) setConfirmDelete(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, confirmDelete, onClose]);

  if (!isOpen) return null;

  const sceneCount = project.scenes?.length || 1;
  const shapeCount = project.shapes?.length || 0;
  const getValidName = (): string | null => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Please enter a project name.');
      return null;
    }
    setError(null);
    return trimmed;
  };

  const handleSave = () => {
    const valid = getValidName();
    if (!valid) return;
    onSave(valid);
    onClose();
  };

  const handleSaveAs = () => {
    const valid = getValidName();
    if (!valid) return;
    onSaveAs(valid);
    onClose();
  };

  const handleRename = () => {
    const valid = getValidName();
    if (!valid) return;
    onRename(valid);
    onClose();
  };

  const handleDeleteConfirmed = () => {
    onDelete();
    setConfirmDelete(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-project-title"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm touch-manipulation"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLDivElement).dataset.bd = e.target === e.currentTarget ? '1' : '0';
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && (e.currentTarget as HTMLDivElement).dataset.bd === '1') {
          onClose();
        }
        (e.currentTarget as HTMLDivElement).dataset.bd = '0';
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#242136] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6855D6] text-white">
              <Save className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="save-project-title" className="truncate text-base font-bold text-white">
                Save Project
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#9E99B8] tabular-nums">
                <Layers className="h-3 w-3 shrink-0" />
                <span>
                  {shapeCount} shape{shapeCount === 1 ? '' : 's'} · {sceneCount} scene{sceneCount === 1 ? '' : 's'}
                </span>
                <span className="text-white/20">·</span>
                <span className={isSavedInRecents ? 'text-[#34D399]' : 'text-[#c4b5fd]'}>
                  {isSavedInRecents ? 'Saved' : 'New'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#9E99B8] touch-manipulation transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          <div className="space-y-1.5">
            <label htmlFor="save-project-name" className="block text-xs font-medium text-[#d5d0eb]">
              Project Name
            </label>
            <input
              id="save-project-name"
              type="text"
              autoFocus
              maxLength={60}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
              placeholder="Enter project name..."
              className="h-11 w-full rounded-xl border border-white/12 bg-[#161424] px-3.5 text-sm text-white placeholder:text-[#948FB0] focus:border-[#8B7CF6] focus:outline-none"
            />
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </div>

          {confirmDelete ? (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-3">
              <p className="text-xs font-medium text-rose-200">
                Delete &ldquo;{project.name}&rdquo; from your saved projects? You can still undo right after.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-9 rounded-xl border border-white/15 bg-[#242136] px-3.5 text-xs font-semibold text-white hover:bg-[#2e2a44]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteConfirmed}
                  className="h-9 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Primary actions: Save & Save As */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleSave}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#34D399] px-4 text-sm font-semibold text-[#161424] transition-opacity hover:opacity-90"
                >
                  <Check className="h-4 w-4 stroke-[2.5]" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={handleSaveAs}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#6855D6] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5B48C4]"
                >
                  <Copy className="h-4 w-4" />
                  Save As
                </button>
              </div>

              {/* Rename & Delete */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleRename}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#1e1b2e] px-3 text-xs font-semibold text-[#F1EFFA] transition-colors hover:border-[#8B7CF6]/60 hover:bg-[#28243d]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#c4b5fd]" />
                  Rename
                </button>
                <button
                  type="button"
                  disabled={!isSavedInRecents}
                  onClick={() => setConfirmDelete(true)}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Saved
                </button>
              </div>
            </div>
          )}

          {/* Secondary utility row */}
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5">
            <button
              type="button"
              onClick={() => {
                const name = nameInput.trim() || project.name || 'lumenmap-scene';
                onExportJson(name);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-[#d5d0eb] transition-colors hover:border-[#34D399]/50 hover:text-[#34D399]"
            >
              <Download className="h-3.5 w-3.5" />
              Export .json
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSavedProjects();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161424] px-3 text-xs font-medium text-[#d5d0eb] transition-colors hover:border-[#8B7CF6]/60 hover:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#8B7CF6]" />
              All Saved Projects
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
