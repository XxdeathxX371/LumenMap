import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Cable,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Download,
  FolderOpen,
  Settings,
  Trash2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { LUMENMAP_ICON_URL, ProjectData } from '../types/studio';
import { ConnectModalView } from './ConnectProjectorModal';

interface RecentProjectEntry {
  id: string;
  name: string;
  updatedAt: string;
  shapeCount: number;
  data: ProjectData;
}

interface HomeScreenProps {
  projectorConnected: boolean;
  wiredConnected: boolean;
  wirelessConnected: boolean;
  connectedSummary?: string | null;
  onDisconnectProjector?: () => void;
  recentProjects: RecentProjectEntry[];
  onNewProject: () => void;
  onOpenRecentProject: (entry: RecentProjectEntry) => void;
  onDeleteRecentProject: (id: string) => void;
  onImportProjectJson: () => void;
  onOpenConnectProjector: (initialView?: ConnectModalView) => void;
  onOpenGodotBlueprint: () => void;
  onExportGodotZip: () => void;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onResumeProject?: () => void;
}

export type { RecentProjectEntry };

export const HomeScreen: React.FC<HomeScreenProps> = ({
  projectorConnected,
  wiredConnected,
  wirelessConnected,
  connectedSummary,
  onDisconnectProjector,
  recentProjects,
  onNewProject,
  onOpenRecentProject,
  onDeleteRecentProject,
  onImportProjectJson,
  onOpenConnectProjector,
  onOpenGodotBlueprint,
  onExportGodotZip,
  onOpenSettings,
  onOpenLibrary,
  onResumeProject,
}) => {
  const [projectorCardOpen, setProjectorCardOpen] = useState(projectorConnected);
  const [quickStartOpen, setQuickStartOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);

  useEffect(() => {
    if (!quickStartOpen && !docsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickStartOpen(false);
        setDocsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quickStartOpen, docsOpen]);

  const isWiredConnected = wiredConnected;
  const isWirelessConnected = wirelessConnected;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#161424] text-[#F1EFFA]">
      {/* Top Header: Official LumenMap icon + name on left, circular Settings gear on right */}
      <header className="pt-safe flex min-h-16 shrink-0 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <img
            src={LUMENMAP_ICON_URL}
            alt="LumenMap icon"
            className="h-10 w-10 shrink-0 rounded-xl object-cover border border-white/10 shadow-md"
          />
          <span className="text-xl font-bold tracking-tight text-white">LumenMap</span>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="General Settings"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#242136] text-[#F1EFFA] transition-colors hover:border-[#8B7CF6]/70 hover:text-white"
        >
          <Settings className="h-4 w-4" />
        </button>
      </header>

      {/* Scrollable Centered Home Content */}
      <main className="flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-5 pb-24">
          {/* PROJECTOR Section (Matching Lazy Lighting dropdown card) */}
          <section className="space-y-2">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Projector
            </h2>

            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#242136] transition-colors">
              {/* Card Header with Status Circle and Expand Toggle */}
              <button
                type="button"
                onClick={() => setProjectorCardOpen(!projectorCardOpen)}
                className="flex w-full items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-white/[0.02]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  {/* Status Indicator Circle:
                      CRITICAL REQUIREMENT:
                      When NOT connected: NOT GREEN (neutral dark gray border and unlit dot).
                      ONLY when connected: GREEN (#34D399) with ring. */}
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      projectorConnected ? 'border-[#34D399]/60' : 'border-[#948FB0]/70'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full transition-colors ${
                        projectorConnected
                          ? 'bg-[#34D399] ring-2 ring-[#34D399]/40'
                          : 'bg-[#948FB0]'
                      }`}
                      aria-hidden="true"
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      Connect Your Projector
                    </div>
                    <div
                      className={`mt-0.5 text-xs transition-colors ${
                        projectorConnected ? 'text-[#34D399] font-medium' : 'text-[#9E99B8]'
                      }`}
                    >
                      {projectorConnected
                        ? `Connected · ${connectedSummary || 'Live receiver'}`
                        : 'Not Connected'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <ChevronDown
                    className={`h-5 w-5 text-[#9E99B8] transition-transform ${
                      projectorCardOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {/* Expandable Options: Wired, Wireless, and "I don't have a projector" */}
              {projectorCardOpen && (
                <div className="space-y-3 px-4 pb-4 pt-1 border-t border-white/[0.06]">
                  {/* 1) Wired Option - UNLIT dark card when not connected; lights up only when connected */}
                  <button
                    type="button"
                    onClick={() => onOpenConnectProjector('wired')}
                    className={`flex w-full items-center gap-3.5 rounded-2xl p-4 text-left transition-all active:scale-[0.99] ${
                      isWiredConnected
                        ? 'border border-[#34D399]/60 bg-[#34D399]/15 text-white shadow-[0_0_12px_rgba(52,211,153,0.15)]'
                        : 'border border-white/[0.08] bg-[#1e1b2e] hover:bg-[#25223c] hover:border-white/20 text-[#F1EFFA]'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        isWiredConnected
                          ? 'bg-[#34D399] text-[#161424]'
                          : 'bg-white/5 border border-white/5 text-[#9E99B8]'
                      }`}
                    >
                      <Cable className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Wired</span>
                        {isWiredConnected && (
                          <span className="rounded-full bg-[#34D399]/20 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
                            Connected
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#948FB0]">Best quality, stable and lag-free</div>
                    </div>
                    <ChevronRight
                      className={`h-5 w-5 shrink-0 ${isWiredConnected ? 'text-[#34D399]' : 'text-[#948FB0]'}`}
                    />
                  </button>

                  {/* 2) Wireless Option - UNLIT dark card when not connected; lights up only when connected */}
                  <button
                    type="button"
                    onClick={() => onOpenConnectProjector('wireless')}
                    className={`flex w-full items-center gap-3.5 rounded-2xl p-4 text-left transition-all active:scale-[0.99] ${
                      isWirelessConnected
                        ? 'border border-[#34D399]/60 bg-[#34D399]/15 text-white shadow-[0_0_12px_rgba(52,211,153,0.15)]'
                        : 'border border-white/[0.08] bg-[#1e1b2e] hover:bg-[#25223c] hover:border-white/20 text-[#F1EFFA]'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        isWirelessConnected
                          ? 'bg-[#34D399] text-[#161424]'
                          : 'bg-white/5 border border-white/5 text-[#9E99B8]'
                      }`}
                    >
                      <Wifi className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Wireless</span>
                        {isWirelessConnected && (
                          <span className="rounded-full bg-[#34D399]/20 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
                            Connected
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#948FB0]">Scan, Cast, QR link, or relay</div>
                    </div>
                    <ChevronRight
                      className={`h-5 w-5 shrink-0 ${isWirelessConnected ? 'text-[#34D399]' : 'text-[#948FB0]'}`}
                    />
                  </button>

                  {/* Disconnect button if already connected */}
                  {projectorConnected && onDisconnectProjector && (
                    <button
                      type="button"
                      onClick={onDisconnectProjector}
                      className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20"
                    >
                      Disconnect Current Projector
                    </button>
                  )}

                  {/* 3) I don't have a projector text link */}
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenConnectProjector('no_projector')}
                      className="text-xs font-medium text-[#9E99B8] transition-colors hover:text-white hover:underline"
                    >
                      I don't have a projector
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* GET STARTED Section */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
              Get Started
            </h2>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setQuickStartOpen(true)}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-4 text-left transition-colors hover:border-[#34D399]/60"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <Zap className="h-4 w-4 shrink-0 text-white" />
                  <span className="text-sm font-semibold text-white">Quick Start Guide</span>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#9E99B8]" />
              </button>

              <button
                type="button"
                onClick={() => setDocsOpen(true)}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-4 text-left transition-colors hover:border-[#8B7CF6]/60"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <BookOpen className="h-4 w-4 shrink-0 text-white" />
                  <span className="text-sm font-semibold text-white">Full Documentation</span>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#9E99B8]" />
              </button>

              <button
                type="button"
                onClick={onOpenLibrary}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-4 text-left transition-colors hover:border-white/25"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <FolderOpen className="h-4 w-4 shrink-0 text-[#8B7CF6]" />
                  <span className="text-sm font-semibold text-white">Project Library & Templates</span>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#9E99B8]" />
              </button>
            </div>
          </section>

          {/* RECENT PROJECTS Section */}
          {recentProjects.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#9E99B8]">
                  Recent Projects
                </h2>
                <button
                  type="button"
                  onClick={onImportProjectJson}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#34D399] hover:underline"
                >
                  <FolderOpen className="h-3 w-3" />
                  Open JSON
                </button>
              </div>

              <div className="space-y-2">
                {recentProjects.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#242136] px-4 py-3 transition-colors hover:border-white/20"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenRecentProject(entry)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Clock className="h-4 w-4 shrink-0 text-[#9E99B8]" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-white">
                          {entry.name}
                        </div>
                        <div className="text-[11px] text-[#9E99B8] tabular-nums">
                          {entry.shapeCount} shapes · {new Date(entry.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecentProject(entry.id)}
                      aria-label={`Remove ${entry.name}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Bottom Pinned Primary Actions: Clear accessible contrast & customizable margins */}
      <footer
        className="shrink-0"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
        }}
      >
        <div className="mx-auto flex w-full max-w-xl items-center">
          {onResumeProject && (
            <button
              type="button"
              onClick={onResumeProject}
              style={{ margin: 'var(--lumen-open-project-margin, 12px)' }}
              className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-full bg-[#6855D6] px-5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#5B48C4]"
            >
              Open Project
            </button>
          )}
          <button
            type="button"
            onClick={onNewProject}
            style={{ margin: 'var(--lumen-new-project-margin, 12px)' }}
            className={`flex h-12 min-w-0 items-center justify-center rounded-full border px-5 text-sm font-semibold transition-colors ${
              onResumeProject
                ? 'flex-1 border-white/15 bg-[#242136] text-[#F1EFFA] hover:border-white/30 hover:bg-[#2e2a44]'
                : 'flex-1 border-transparent bg-[#6855D6] text-white hover:bg-[#5B48C4]'
            }`}
          >
            New Project
          </button>
        </div>
      </footer>

      {/* Quick Start Guide Modal */}
      {quickStartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setQuickStartOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#34D399]/35 bg-[#242136] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Quick Start Guide</h3>
              <button
                type="button"
                onClick={() => setQuickStartOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {[
                {
                  step: '1',
                  title: 'Connect your projector',
                  desc: 'Tap Wired (HDMI) or Wireless to connect to your projector or Android TV.',
                },
                {
                  step: '2',
                  title: 'Create project & map shapes',
                  desc: 'Tap New Project, tap +, and place Squares, Circles, Text, Cubes, PNGs, or Depth Surfaces.',
                },
                {
                  step: '3',
                  title: 'Hit Play & pick visuals',
                  desc: 'Tap the purple Play button to open your Scenes and apply shaders, videos, images, live video input, or sketches.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#161424] p-3.5"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#34D399]/15 font-mono text-xs font-semibold text-[#34D399]">
                    {item.step}
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-white">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#9E99B8]">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setQuickStartOpen(false);
                onNewProject();
              }}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-full bg-[#6855D6] text-xs font-semibold text-white hover:bg-[#5B48C4]"
            >
              Start a New Project
            </button>
          </div>
        </div>
      )}

      {/* Offline Full Documentation Modal */}
      {docsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setDocsOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#242136] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <h3 className="text-base font-semibold text-white">Offline Documentation</h3>
              <button
                type="button"
                onClick={() => setDocsOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9E99B8] hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-5 text-xs leading-relaxed text-[#9E99B8]">
              <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3.5">
                <h4 className="font-semibold text-white">Shapes, PNG & Depth Detection</h4>
                <p className="mt-1">
                  Spawn Squares, Circles, 3D Text, Outlines, Cubes, Hollow Boxes, Transparent PNGs, and Depth Map surfaces offline with no watermarks.
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3.5">
                <h4 className="font-semibold text-white">Scenes, Visuals & Live Video Input</h4>
                <p className="mt-1">
                  Switch between multiple Scenes (`Scene 1`, `Scene 2`…) in Play mode. Assign 12 animated shaders (including Shape Aware Neon), Solid Color, Sketch Animation, Video Loops, Images, or Live Video Input directly inside mapped shapes.
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#161424] p-3.5">
                <h4 className="font-semibold text-white">Mask Mode, Orientation & Corner Snapping</h4>
                <p className="mt-1">
                  Toggle Mask Mode to punch pure #000000 cutouts around windows or pillars, rotate output 0°/90°/180°/270° in General Settings, and enable Snap Corners for tight alignment.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDocsOpen(false);
                    onOpenGodotBlueprint();
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/40 bg-[#161424] px-3 py-2.5 text-xs font-medium text-[#34D399] hover:bg-[#34D399]/10"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Browse Godot 4 Files
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocsOpen(false);
                    onExportGodotZip();
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#34D399] px-3 py-2.5 text-xs font-semibold text-[#161424] hover:bg-[#2cc48d]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Godot .zip
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
