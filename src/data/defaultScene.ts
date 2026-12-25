import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_EDGE_FEATHER,
  DEFAULT_MESH_WARP,
  DEFAULT_STUDIO_SETTINGS,
  MappedShape,
  ProjectData,
  ShapeType,
} from '../types/studio';

export const SAMPLE_WALL_IMAGE_URL =
  '/src/assets/images/projection_wall_reference_1798030033102.jpg';

export const DEFAULT_CORNER_WARP = {
  tl: { x: 0, y: 0 },
  tr: { x: 0, y: 0 },
  br: { x: 0, y: 0 },
  bl: { x: 0, y: 0 },
};

export const DEFAULT_OUTLINE_POINTS = [
  { x: -0.9, y: -0.6 },
  { x: 0.0, y: -1.0 },
  { x: 0.9, y: -0.6 },
  { x: 1.05, y: 0.35 },
  { x: 0.45, y: 0.9 },
  { x: -0.45, y: 0.9 },
  { x: -1.05, y: 0.35 },
];

export function createShape(type: ShapeType, index: number): MappedShape {
  const id = `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const offsetX = ((index % 3) - 1) * 0.65;
  const offsetY = Math.floor(index / 3) * 0.15;

  const base: MappedShape = {
    id,
    name: `${
      type === 'depth_map'
        ? 'Depth Surface'
        : type === 'png'
          ? 'PNG Layer'
          : type === 'box'
            ? 'Hollow Box'
            : type.charAt(0).toUpperCase() + type.slice(1)
    } ${index + 1}`,
    type,
    visible: true,
    locked: false,
    isMask: false,
    layerOrder: index,
    position: { x: offsetX, y: offsetY, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    blendMode: 'additive',
    visualSource: 'shader',
    effect: {
      preset: 'shape_aware_neon',
      color: '#34D399',
      secondaryColor: '#8B7CF6',
      speed: 1.0,
      intensity: 1.25,
    },
    cornerWarp: {
      tl: { x: 0, y: 0 },
      tr: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
      bl: { x: 0, y: 0 },
    },
    meshWarpEnabled: false,
    meshWarp: DEFAULT_MESH_WARP(),
    edgeFeather: { ...DEFAULT_EDGE_FEATHER },
    colorGrade: { ...DEFAULT_COLOR_GRADE },
  };

  switch (type) {
    case 'square':
      return { ...base, scale: { x: 1.8, y: 1.8, z: 1 } };
    case 'circle':
      return {
        ...base,
        scale: { x: 1.6, y: 1.6, z: 1 },
        effect: { ...base.effect, preset: 'tunnel_vortex', color: '#22D3EE', secondaryColor: '#A855F7' },
      };
    case 'text':
      return {
        ...base,
        text: 'LUMENMAP',
        fontSize: 88,
        scale: { x: 3.0, y: 0.75, z: 1 },
        effect: { ...base.effect, preset: 'spotlight_sweep', color: '#F1EFFA' },
      };
    case 'outline':
      return {
        ...base,
        outlinePoints: DEFAULT_OUTLINE_POINTS.map((p) => ({ ...p })),
        effect: { ...base.effect, preset: 'wireframe_trace', color: '#34D399' },
      };
    case 'cube':
      return {
        ...base,
        scale: { x: 1.25, y: 1.25, z: 1.25 },
        rotation: { x: 14, y: 26, z: 0 },
        effect: { ...base.effect, preset: 'geometric_shimmer', color: '#7C3AED' },
      };
    case 'box':
      return {
        ...base,
        scale: { x: 1.6, y: 1.6, z: 1.2 },
        rotation: { x: 10, y: -22, z: 0 },
        effect: { ...base.effect, preset: 'wireframe_trace', color: '#34D399' },
      };
    case 'png':
      return {
        ...base,
        scale: { x: 2.0, y: 2.0, z: 1 },
        blendMode: 'normal',
        visualSource: 'image',
        effect: { ...base.effect, preset: 'solid_glow', color: '#FFFFFF', intensity: 1.0 },
      };
    case 'depth_map':
      return {
        ...base,
        scale: { x: 2.6, y: 2.2, z: 1 },
        depthStrength: 0.55,
        effect: { ...base.effect, preset: 'contour_waves', color: '#38BDF8', secondaryColor: '#A855F7' },
      };
  }
}

export function createInitialProject(): ProjectData {
  return {
    version: '2.0.0',
    name: 'Untitled Project',
    updatedAt: new Date().toISOString(),
    mappingStyle: 'corner_pin',
    recentVisuals: ['shape_aware_neon', 'tunnel_vortex', 'synthwave_grid'],
    settings: { ...DEFAULT_STUDIO_SETTINGS },
    activeSceneId: 'scene_1',
    scenes: [{ id: 'scene_1', name: 'Scene 1', shapes: [] }],
    projector: {
      fov: 45,
      position: { x: 0, y: 0.15, z: 9.2 },
      rotation: { x: 0, y: 0, z: 0 },
      lensShift: { x: 0, y: 0 },
      exposure: 1.05,
      aspectRatio: 16 / 9,
    },
    keystone: {
      enabled: true,
      corners: {
        tl: { x: 0.0, y: 0.0 },
        tr: { x: 1.0, y: 0.0 },
        br: { x: 1.0, y: 1.0 },
        bl: { x: 0.0, y: 1.0 },
      },
      edgeSoftness: 0.0,
      edgeFeather: { ...DEFAULT_EDGE_FEATHER },
      wallTint: '#FFFFFF',
      showTestGrid: false,
    },
    background: {
      source: 'none',
      editorOnlyVisible: false,
      opacity: 0.9,
      isCameraFrozen: false,
    },
    shapes: [],
  };
}

export interface StarterTemplateMeta {
  id: 'blank' | 'window_frame' | 'bedroom_wall' | 'archway' | 'stage_backdrop' | 'holiday_glow';
  name: string;
  description: string;
  gradient: string;
}

export const STARTER_TEMPLATES: StarterTemplateMeta[] = [
  {
    id: 'blank',
    name: 'Blank Stage',
    description: 'Empty pure #000000 canvas ready for custom mapping.',
    gradient: 'linear-gradient(135deg, #161424 0%, #242136 100%)',
  },
  {
    id: 'window_frame',
    name: 'Window Frame',
    description: 'Twin vertical panes with a blackout divider mask.',
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #8B7CF6 100%)',
  },
  {
    id: 'bedroom_wall',
    name: 'Bedroom Wall',
    description: 'Wide ambient wash with glowing headboard halo.',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #ec4899 100%)',
  },
  {
    id: 'archway',
    name: 'Archway',
    description: 'Custom polygon arch outline with neon contour pulse.',
    gradient: 'linear-gradient(135deg, #34D399 0%, #22D3EE 100%)',
  },
  {
    id: 'stage_backdrop',
    name: 'Stage Backdrop',
    description: 'DJ booth center panel flanked by twin totem bars.',
    gradient: 'linear-gradient(135deg, #F43F5E 0%, #8B7CF6 100%)',
  },
  {
    id: 'holiday_glow',
    name: 'Holiday Glow',
    description: 'Warm festive frame, floating halo, and welcome banner.',
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 100%)',
  },
];

export function createProjectFromTemplate(templateId: StarterTemplateMeta['id']): ProjectData {
  const base = createInitialProject();
  const makeBlank = (name: string, shapes: MappedShape[]): ProjectData => ({
    ...base,
    name,
    updatedAt: new Date().toISOString(),
    shapes,
    scenes: [{ id: 'scene_1', name: 'Scene 1', shapes: shapes.map((s) => ({ ...s })) }],
    activeSceneId: 'scene_1',
  });

  switch (templateId) {
    case 'blank':
      return makeBlank(`Project ${new Date().toLocaleDateString()}`, []);
    case 'window_frame': {
      const left = { ...createShape('square', 0), name: 'Left Pane', position: { x: -1.6, y: 0, z: 0 }, scale: { x: 2.2, y: 3.4, z: 1 } };
      const right = { ...createShape('square', 1), name: 'Right Pane', position: { x: 1.6, y: 0, z: 0 }, scale: { x: 2.2, y: 3.4, z: 1 }, effect: { ...left.effect, preset: 'shape_aware_neon' as const, color: '#8B7CF6', secondaryColor: '#38BDF8' } };
      const mullion = { ...createShape('square', 2), name: 'Center Divider Mask', isMask: true, position: { x: 0, y: 0, z: 0.1 }, scale: { x: 0.35, y: 3.6, z: 1 } };
      return makeBlank('Window Frame', [left, right, mullion]);
    }
    case 'bedroom_wall': {
      const wash = { ...createShape('square', 0), name: 'Ambient Wall Wash', position: { x: 0, y: 0, z: -0.2 }, scale: { x: 6.4, y: 3.8, z: 1 }, effect: { preset: 'liquid_blobs' as const, color: '#8B7CF6', secondaryColor: '#EC4899', speed: 0.45, intensity: 0.9 } };
      const halo = { ...createShape('circle', 1), name: 'Headboard Halo', position: { x: 0, y: -0.35, z: 0 }, scale: { x: 2.6, y: 2.6, z: 1 }, effect: { preset: 'solid_glow' as const, color: '#F59E0B', secondaryColor: '#8B7CF6', speed: 0.5, intensity: 0.85 } };
      return makeBlank('Bedroom Wall', [wash, halo]);
    }
    case 'archway': {
      const arch = {
        ...createShape('outline', 0),
        name: 'Arch Outline',
        scale: { x: 2.2, y: 2.8, z: 1 },
        outlinePoints: [
          { x: -1, y: -1 },
          { x: 1, y: -1 },
          { x: 1, y: 0.25 },
          { x: 0.72, y: 0.78 },
          { x: 0, y: 1.05 },
          { x: -0.72, y: 0.78 },
          { x: -1, y: 0.25 },
        ],
        effect: { preset: 'contour_waves' as const, color: '#34D399', secondaryColor: '#22D3EE', speed: 0.85, intensity: 1.35 },
      };
      return makeBlank('Archway Map', [arch]);
    }
    case 'stage_backdrop': {
      const center = { ...createShape('square', 0), name: 'Main Stage Panel', position: { x: 0, y: 0.35, z: 0 }, scale: { x: 3.8, y: 2.4, z: 1 }, effect: { preset: 'synthwave_grid' as const, color: '#F43F5E', secondaryColor: '#38BDF8', speed: 1.15, intensity: 1.35 } };
      const lBar = { ...createShape('square', 1), name: 'Left Totem', position: { x: -3.2, y: 0, z: 0.1 }, scale: { x: 1.0, y: 3.6, z: 1 }, effect: { preset: 'pixel_matrix' as const, color: '#22D3EE', secondaryColor: '#8B7CF6', speed: 1.4, intensity: 1.3 } };
      const rBar = { ...createShape('square', 2), name: 'Right Totem', position: { x: 3.2, y: 0, z: 0.1 }, scale: { x: 1.0, y: 3.6, z: 1 }, effect: { preset: 'pixel_matrix' as const, color: '#22D3EE', secondaryColor: '#8B7CF6', speed: 1.4, intensity: 1.3 } };
      const title = { ...createShape('text', 3), name: 'Stage Banner', text: 'LIVE SHOW', position: { x: 0, y: -1.65, z: 0.2 }, scale: { x: 3.4, y: 0.7, z: 1 } };
      return makeBlank('Stage Backdrop', [center, lBar, rBar, title]);
    }
    case 'holiday_glow': {
      const frame = { ...createShape('box', 0), name: 'Festive Frame', position: { x: 0, y: 0, z: 0 }, scale: { x: 3.8, y: 2.5, z: 0.8 }, effect: { preset: 'rainbow_pulse' as const, color: '#F59E0B', secondaryColor: '#EC4899', speed: 0.75, intensity: 1.25 } };
      const halo = { ...createShape('circle', 1), name: 'Center Glow', position: { x: 0, y: 0.2, z: 0.1 }, scale: { x: 2.1, y: 2.1, z: 1 }, effect: { preset: 'solid_glow' as const, color: '#F59E0B', secondaryColor: '#EF4444', speed: 0.65, intensity: 1.2 } };
      const text = { ...createShape('text', 2), name: 'Holiday Banner', text: 'CELEBRATE', position: { x: 0, y: -1.45, z: 0.2 }, scale: { x: 3.6, y: 0.8, z: 1 }, effect: { preset: 'spotlight_sweep' as const, color: '#FDE68A', secondaryColor: '#F43F5E', speed: 1.0, intensity: 1.35 } };
      return makeBlank('Holiday Glow', [frame, halo, text]);
    }
  }
}

