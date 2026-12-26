import React, { useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Eye,
  History,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { MappedShape, ProjectData } from '../types/studio';
import { QuickLayoutMiniPreview } from './QuickLayoutManagerModal';

export interface SceneSnapshotEntry {
  id: string;
  name: string;
  createdAt: string;
  bgColor: string;
  shapes: MappedShape[];
}

interface SceneToolsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  snapshots: SceneSnapshotEntry[];
  compareSnapshotId: string | null;
  onSaveSnapshot: (name: string) => void;
  onRestoreSnapshot: (entry: SceneSnapshotEntry) => void;
  onDeleteSnapshot: (id: string) => void;
  onToggleCompareSnapshot: (id: string | null) => void;
  pastStates: ProjectData[];
  futureStates: ProjectData[];
  currentShapeCount: number;
  onJumpToPast: (index: number) => void;
  onJumpToFuture: (index: number) => void;
}

export const SceneToolsDrawer: React.FC<SceneToolsDrawerProps> = ({
  isOpen,
  onClose,
  snapshots,
  compareSnapshotId,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onToggleCompareSnapshot,
  pastStates,
  futureStates,
  currentShapeCount,
  onJumpToPast,
  onJumpToFuture,
}) => {
  const [tab, setTab] = useState<'snapshots' | 'history'>('snapshots');
  const [draftName, setDraftName] = useState('');

  if (!isOpen) return null;

  const handleSave = () => {
    const label = draftName.trim() || `Snapshot ${snapshots.length + 1}`;
    onSaveSnapshot(label);
    setDraftName('');
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Snapshots and History"
    >
      <div
        className="lumen-spring-pop flex max-h-[min(84dvh,calc(100dvh-env(safe-area-inset-top)-24px))] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#242136] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#6855D6]/25 text-[#c4b5fd]">
              {tab === 'snapshots' ? (
                <Camera className="h-4 w-4" />
              ) : (
                <History className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Snapshots & History</h2>
              <p className="text-[11px] text-[#9E99B8]">
                {tab === 'snapshots'
                  ? 'Save versions & compare live on stage'
                  : 'Tap any recent step to jump right back'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9E99B8] hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('snapshots')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
              tab === 'snapshots'
                ? 'bg-[#6855D6] text-white'
                : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            Snapshots ({snapshots.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
              tab === 'history'
                ? 'bg-[#6855D6] text-white'
                : 'bg-[#161424] text-[#9E99B8] hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History ({pastStates.length + futureStates.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5">
          {tab === 'snapshots' ? (
            <div className="space-y-4">
              {/* Save Snapshot Bar */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave();
                  }}
                  placeholder={`Snapshot ${snapshots.length + 1} name...`}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#161424] px-3 py-2 text-xs text-white placeholder:text-[#9E99B8]/60 outline-none focus:border-[#8B7CF6]"
                />
                <button
                  type="button"
                  onClick={handleSave}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#34D399] px-3.5 py-2 text-xs font-semibold text-[#0b1f18] hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>

              {compareSnapshotId && (
                <div className="flex items-center justify-between rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-2 text-xs text-[#a7f3d0]">
                  <span>Previewing snapshot on stage (A/B compare)</span>
                  <button
                    type="button"
                    onClick={() => onToggleCompareSnapshot(null)}
                    className="rounded-lg bg-[#34D399]/20 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#34D399]/35"
                  >
                    Exit A/B
                  </button>
                </div>
              )}

              {snapshots.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-[#161424] px-4 py-8 text-center text-xs text-[#9E99B8]">
                  No snapshots saved yet. Capture the current scene to compare versions safely.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {snapshots.map((entry) => {
                    const isComparing = compareSnapshotId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        className={`overflow-hidden rounded-2xl border bg-[#161424] transition-colors ${
                          isComparing ? 'border-[#34D399]' : 'border-white/[0.08]'
                        }`}
                      >
                        <div className="relative h-24 w-full bg-[#0d0b17]">
                          <QuickLayoutMiniPreview
                            shapes={entry.shapes}
                            className="h-full w-full"
                          />
                          {isComparing && (
                            <span className="absolute left-2 top-2 rounded-md bg-[#34D399] px-1.5 py-0.5 text-[9px] font-bold text-[#0b1f18]">
                              Comparing
                            </span>
                          )}
                        </div>
                        <div className="space-y-2 p-2.5">
                          <div>
                            <div className="truncate text-xs font-semibold text-white">
                              {entry.name}
                            </div>
                            <div className="text-[10px] text-[#9E99B8] tabular-nums">
                              {entry.shapes.length} shapes ·{' '}
                              {new Date(entry.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onToggleCompareSnapshot(isComparing ? null : entry.id)
                              }
                              title="A/B compare on stage"
                              className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[10px] font-semibold transition-colors ${
                                isComparing
                                  ? 'bg-[#34D399]/20 text-[#34D399]'
                                  : 'bg-[#242136] text-[#F1EFFA] hover:bg-white/10'
                              }`}
                            >
                              <Eye className="h-3 w-3" />
                              {isComparing ? 'Active' : 'Compare'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRestoreSnapshot(entry)}
                              title="Restore snapshot"
                              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#6855D6] py-1.5 text-[10px] font-semibold text-white hover:bg-[#5B48C4]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSnapshot(entry.id)}
                              aria-label={`Delete ${entry.name}`}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#242136] text-[#9E99B8] hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Future (Redo) states */}
              {futureStates.length > 0 &&
                [...futureStates].reverse().map((state, revIdx) => {
                  const realIdx = futureStates.length - 1 - revIdx;
                  return (
                    <button
                      key={`fut_${realIdx}`}
                      type="button"
                      onClick={() => onJumpToFuture(realIdx)}
                      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#161424]/70 px-3 py-2 text-left text-xs text-[#9E99B8] hover:border-[#8B7CF6]/50 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 opacity-60" />
                        Redo +{realIdx + 1}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums">
                        {state.shapes.length} shapes
                      </span>
                    </button>
                  );
                })}

              {/* Current State */}
              <div className="flex items-center justify-between rounded-xl border border-[#34D399]/60 bg-[#34D399]/10 px-3 py-2.5 text-xs font-semibold text-white">
                <span className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-[#34D399]" />
                  Current State
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#a7f3d0]">
                  {currentShapeCount} shapes
                </span>
              </div>

              {/* Past (Undo) states — most recent first */}
              {pastStates.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#9E99B8]">
                  No undo steps yet. Changes you make will appear here.
                </p>
              ) : (
                [...pastStates].reverse().map((state, revIdx) => {
                  const realIdx = pastStates.length - 1 - revIdx;
                  const stepsBack = revIdx + 1;
                  return (
                    <button
                      key={`past_${realIdx}`}
                      type="button"
                      onClick={() => onJumpToPast(realIdx)}
                      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#161424] px-3 py-2 text-left text-xs text-[#F1EFFA] hover:border-[#8B7CF6]/60"
                    >
                      <span className="flex items-center gap-2">
                        <RotateCcw className="h-3.5 w-3.5 text-[#8B7CF6]" />
                        Step -{stepsBack}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[#9E99B8]">
                        {state.shapes.length} shapes
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
