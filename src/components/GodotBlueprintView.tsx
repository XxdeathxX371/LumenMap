import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderTree,
  Layers,
  Sparkles,
} from 'lucide-react';
import { GODOT_PROJECT_FILES } from '../data/godotFiles';
import { GodotFileEntry, ProjectData } from '../types/studio';

interface GodotBlueprintViewProps {
  project: ProjectData;
  onExportZip: () => void;
  exporting: boolean;
}

const SCENE_TREE_MAIN = [
  { name: 'Main (Control)', note: 'MainController.gd', depth: 0, accent: true },
  { name: 'TopBar (PanelContainer)', note: 'Menu · LumenMap · Save · Output', depth: 1 },
  { name: 'SecondaryToolsBar (PanelContainer)', note: 'Hidden by default (Undo · Redo · Guide BG)', depth: 1 },
  { name: 'StageOverlayRoot (Control)', note: '', depth: 1 },
  { name: 'EditorCameraBackground (TextureRect)', note: 'Editor-only Camera/Photo', depth: 2, accent: true },
  { name: 'ProjectorSubViewport (SubViewport)', note: 'Pure #000000 feed', depth: 2 },
  { name: 'ProjectorCamera (Camera3D)', note: 'ProjectorController.gd', depth: 3, accent: true },
  { name: 'ShapeRoot (Node3D)', note: 'ShapeManager.gd', depth: 3, accent: true },
  { name: 'KeystonePinLayer (Control)', note: 'Hidden until Warp toggled', depth: 2 },
  { name: 'QuickStartOverlay (PanelContainer)', note: 'Dismissible 3-step guide', depth: 2 },
  { name: 'BottomBar (PanelContainer)', note: '+ Add Shape · Move / Warp · Inspector', depth: 2, accent: true },
  { name: 'InspectorPanel (PanelContainer)', note: 'Collapsed on Android', depth: 2 },
  { name: 'ConnectProjectorModal (PanelContainer)', note: 'HDMI · USB-C · Miracast', depth: 1, accent: true },
];

const SCENE_TREE_OUTPUT = [
  { name: 'ProjectorOutputWindow (Window)', note: 'Borderless fullscreen on Monitor 2', depth: 0, accent: true },
  { name: 'BlackBackdrop (ColorRect)', note: 'Pure #000000', depth: 1 },
  { name: 'WarpedFeed (TextureRect)', note: 'keystone_homography.gdshader', depth: 1, accent: true },
];

const CATEGORY_LABEL: Record<GodotFileEntry['category'], string> = {
  config: 'Config',
  scene: 'Scenes (.tscn)',
  script: 'GDScript (.gd)',
  shader: 'Shaders (.gdshader)',
  docs: 'Setup Guide',
};

export const GodotBlueprintView: React.FC<GodotBlueprintViewProps> = ({
  project,
  onExportZip,
  exporting,
}) => {
  const [selectedPath, setSelectedPath] = useState<string>('scripts/MainController.gd');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GodotFileEntry['category']>('all');
  const [copied, setCopied] = useState(false);

  const liveJsonEntry: GodotFileEntry = useMemo(
    () => ({
      path: 'user_scene.json',
      category: 'config',
      language: 'json',
      title: 'Live Synced Scene (user_scene.json)',
      summary: 'Your current mapped shapes, effects, projector pose, and 4-corner keystone coordinates ready to load in Godot.',
      content: JSON.stringify(
        {
          version: project.version,
          name: project.name,
          updated_at: project.updatedAt,
          shapes: project.shapes.map((s) => ({
            id: s.id,
            name: s.name,
            type: s.type,
            visible: s.visible,
            locked: s.locked,
            layer_order: s.layerOrder,
            position: [s.position.x, s.position.y, s.position.z],
            rotation: [s.rotation.x, s.rotation.y, s.rotation.z],
            scale: [s.scale.x, s.scale.y, s.scale.z],
            blend_mode: s.blendMode,
            preset: s.effect.preset,
            color: s.effect.color,
            secondary_color: s.effect.secondaryColor,
            speed: s.effect.speed,
            intensity: s.effect.intensity,
            depth_strength: s.depthStrength ?? 0.45,
            corner_warp: {
              tl: [s.cornerWarp.tl.x, s.cornerWarp.tl.y],
              tr: [s.cornerWarp.tr.x, s.cornerWarp.tr.y],
              br: [s.cornerWarp.br.x, s.cornerWarp.br.y],
              bl: [s.cornerWarp.bl.x, s.cornerWarp.bl.y],
            },
          })),
          projector: {
            fov: project.projector.fov,
            position: [project.projector.position.x, project.projector.position.y, project.projector.position.z],
            rotation: [project.projector.rotation.x, project.projector.rotation.y, project.projector.rotation.z],
            lens_shift: [project.projector.lensShift.x, project.projector.lensShift.y],
            exposure: project.projector.exposure,
            aspect_ratio: project.projector.aspectRatio,
          },
          keystone: {
            enabled: project.keystone.enabled,
            edge_softness: project.keystone.edgeSoftness,
            show_test_grid: project.keystone.showTestGrid,
            corners: [
              [project.keystone.corners.tl.x, project.keystone.corners.tl.y],
              [project.keystone.corners.tr.x, project.keystone.corners.tr.y],
              [project.keystone.corners.br.x, project.keystone.corners.br.y],
              [project.keystone.corners.bl.x, project.keystone.corners.bl.y],
            ],
          },
        },
        null,
        2,
      ),
    }),
    [project],
  );

  const allFiles = useMemo(() => [...GODOT_PROJECT_FILES, liveJsonEntry], [liveJsonEntry]);
  const visibleFiles = allFiles.filter(
    (f) => categoryFilter === 'all' || f.category === categoryFilter,
  );
  const activeFile = allFiles.find((f) => f.path === selectedPath) ?? allFiles[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored if blocked in iframe
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#161424] lg:flex-row">
      {/* Left Sidebar: Scene Trees + File Browser */}
      <div className="flex w-full shrink-0 flex-col border-b border-white/[0.08] bg-[#1a172a] lg:w-[330px] lg:border-b-0 lg:border-r">
        {/* Export Header Card */}
        <div className="border-b border-white/[0.08] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Godot 4.7 Project Bundle</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9E99B8]">
                Offline-ready project with both scenes, 7 GDScripts, 3 GLSL shaders, Android camera guide, and your live mapped scene.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onExportZip}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#34D399] px-4 py-2.5 text-xs font-semibold text-[#161424] transition-colors hover:bg-[#2cc48d] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Packing ZIP...' : 'Download Godot 4.7 Project (.zip)'}
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-white/[0.08] p-2">
          {(['all', 'scene', 'script', 'shader', 'config', 'docs'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#242136] text-[#34D399] border border-[#34D399]/40'
                  : 'text-[#9E99B8] border border-transparent hover:text-white'
              }`}
            >
              {cat === 'all' ? 'All' : CATEGORY_LABEL[cat]}
            </button>
          ))}
        </div>

        {/* File List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {visibleFiles.map((file) => {
            const isSel = file.path === activeFile.path;
            const Icon =
              file.category === 'shader'
                ? Sparkles
                : file.category === 'scene'
                  ? FolderTree
                  : file.category === 'docs'
                    ? FileText
                    : file.category === 'script'
                      ? FileCode2
                      : Code2;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  isSel
                    ? 'border-[#34D399]/55 bg-[#242136]'
                    : 'border-transparent hover:bg-white/[0.04]'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    isSel ? 'text-[#34D399]' : 'text-[#9E99B8]'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[11px] font-medium text-white">
                    {file.path}
                  </div>
                  <div className="truncate text-[10px] text-[#9E99B8]">{file.title}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Code & Scene Tree Pane */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top File Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#242136] px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-[#34D399]">
                {activeFile.path}
              </span>
              <span className="text-[11px] text-[#9E99B8]">·</span>
              <span className="text-xs text-[#F1EFFA]">{activeFile.title}</span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#9E99B8]">{activeFile.summary}</p>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#161424] px-3 py-1.5 text-xs font-medium text-[#F1EFFA] transition-colors hover:border-[#34D399]/50 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34D399]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy File
              </>
            )}
          </button>
        </div>

        {/* Scene Tree Visual Strip when viewing .tscn files */}
        {activeFile.category === 'scene' && (
          <div className="border-b border-white/[0.08] bg-[#161424] px-4 py-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-white">
              <Layers className="h-3.5 w-3.5 text-[#34D399]" />
              Node Hierarchy Preview
            </div>
            <div className="grid gap-1 font-mono text-[11px] max-h-44 overflow-y-auto pr-2">
              {(activeFile.path.includes('ProjectorOutput') ? SCENE_TREE_OUTPUT : SCENE_TREE_MAIN).map(
                (node, idx) => (
                  <div
                    key={idx}
                    style={{ paddingLeft: `${node.depth * 18}px` }}
                    className="flex items-center justify-between gap-2 rounded px-2 py-0.5 hover:bg-white/[0.04]"
                  >
                    <span className={node.accent ? 'text-[#34D399]' : 'text-[#F1EFFA]'}>
                      {node.depth > 0 ? '└ ' : ''}
                      {node.name}
                    </span>
                    {node.note && (
                      <span className="truncate text-[10px] text-[#9E99B8]">{node.note}</span>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {/* Code Viewer */}
        <div className="flex-1 overflow-auto bg-[#12101e] p-4">
          <pre className="font-mono text-[12px] leading-relaxed text-[#e8e4f7]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
