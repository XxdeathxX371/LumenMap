/**
 * Safe, zero-eval Milkdrop (.milk) preset parser, storage helper,
 * sandboxed per_frame math expression evaluator, and real-time 2D
 * feedback trail renderer.
 */

export interface MilkdropPresetParams {
  decay: number;
  zoom: number;
  rot: number;
  warp: number;
  dx: number;
  dy: number;
  cx: number;
  cy: number;
  sx: number;
  sy: number;
  wave_r: number;
  wave_g: number;
  wave_b: number;
  wave_a: number;
  wave_scale: number;
  wave_mystery: number;
  wave_mode: number;
  wave_x: number;
  wave_y: number;
  bWaveDots: boolean;
  bWaveThick: boolean;
  bMaximizeWaveColor: boolean;
  ob_size: number;
  ob_r: number;
  ob_g: number;
  ob_b: number;
  ob_a: number;
  ib_size: number;
  ib_r: number;
  ib_g: number;
  ib_b: number;
  ib_a: number;
  bg_r: number;
  bg_g: number;
  bg_b: number;
}

export interface MilkdropPreset {
  id: string;
  name: string;
  author?: string;
  isBuiltin?: boolean;
  params: MilkdropPresetParams;
  perFrameEquations: string[];
  rawSnippet?: string;
}

const STORAGE_KEY = 'lumenmap_milkdrop_presets_v1';
const ACTIVE_KEY = 'lumenmap_milkdrop_active_id_v1';
const MAX_FILE_BYTES = 512 * 1024;
const MAX_EQUATIONS = 48;
const MAX_EXPR_LENGTH = 260;
const MAX_EVAL_NODES = 128;

export const MILKDROP_CHANGE_EVENT = 'lumenmap:milkdropPresetChanged';

export const DEFAULT_MILKDROP_PARAMS: MilkdropPresetParams = {
  decay: 0.96,
  zoom: 1.02,
  rot: 0.012,
  warp: 0.18,
  dx: 0,
  dy: 0,
  cx: 0.5,
  cy: 0.5,
  sx: 1,
  sy: 1,
  wave_r: 0.3,
  wave_g: 0.95,
  wave_b: 0.85,
  wave_a: 0.92,
  wave_scale: 1.05,
  wave_mystery: -0.25,
  wave_mode: 0,
  wave_x: 0.5,
  wave_y: 0.5,
  bWaveDots: false,
  bWaveThick: true,
  bMaximizeWaveColor: true,
  ob_size: 0.012,
  ob_r: 0.45,
  ob_g: 0.28,
  ob_b: 0.95,
  ob_a: 0.24,
  ib_size: 0.008,
  ib_r: 0.15,
  ib_g: 0.85,
  ib_b: 0.95,
  ib_a: 0.18,
  bg_r: 0.03,
  bg_g: 0.02,
  bg_b: 0.08,
};

export const BUILTIN_MILKDROP_PRESETS: MilkdropPreset[] = [
  {
    id: 'builtin_nebula',
    name: 'Geiss Nebula',
    author: 'Built-in',
    isBuiltin: true,
    params: {
      ...DEFAULT_MILKDROP_PARAMS,
      decay: 0.965,
      zoom: 1.024,
      rot: 0.015,
      warp: 0.22,
      wave_r: 0.2,
      wave_g: 0.95,
      wave_b: 0.85,
      wave_mode: 0,
      wave_scale: 1.15,
      ob_r: 0.55,
      ob_g: 0.3,
      ob_b: 1.0,
      ob_a: 0.28,
    },
    perFrameEquations: [
      'wave_r = 0.5 + 0.5*sin(time*1.3 + bass)',
      'wave_g = 0.55 + 0.45*sin(time*1.7 + mid*2)',
      'wave_b = 0.75 + 0.25*cos(time*1.1 + treb*2)',
      'zoom = 1.015 + 0.035*bass_att',
      'rot = 0.012*sin(time*0.42) + 0.018*(bass - treb)',
    ],
  },
  {
    id: 'builtin_tunnel',
    name: 'Neon Feedback Tunnel',
    author: 'Built-in',
    isBuiltin: true,
    params: {
      ...DEFAULT_MILKDROP_PARAMS,
      decay: 0.95,
      zoom: 1.045,
      rot: -0.02,
      warp: 0.14,
      wave_r: 1.0,
      wave_g: 0.25,
      wave_b: 0.72,
      wave_mode: 2,
      wave_scale: 1.25,
      ob_size: 0.016,
      ob_r: 0.12,
      ob_g: 0.85,
      ob_b: 0.98,
      ob_a: 0.35,
    },
    perFrameEquations: [
      'zoom = 1.028 + 0.04*bass_att',
      'rot = 0.025*sin(time*0.55) + 0.01*mid',
      'wave_r = 0.65 + 0.35*sin(time*2.1)',
      'wave_g = 0.35 + 0.55*cos(time*1.4 + bass)',
      'wave_b = 0.8 + 0.2*sin(time*0.9 + treb)',
    ],
  },
  {
    id: 'builtin_plasma',
    name: 'Rovastar Spiral',
    author: 'Built-in',
    isBuiltin: true,
    params: {
      ...DEFAULT_MILKDROP_PARAMS,
      decay: 0.972,
      zoom: 0.992,
      rot: 0.028,
      warp: 0.28,
      wave_r: 1.0,
      wave_g: 0.78,
      wave_b: 0.22,
      wave_mode: 6,
      wave_scale: 1.0,
      bWaveDots: false,
      bWaveThick: true,
      ib_r: 0.95,
      ib_g: 0.4,
      ib_b: 0.2,
      ib_a: 0.22,
    },
    perFrameEquations: [
      'zoom = 0.99 + 0.03*sin(time*0.6) + 0.025*bass_att',
      'rot = 0.022 + 0.018*cos(time*0.35)',
      'wave_x = 0.5 + 0.12*sin(time*0.9)',
      'wave_y = 0.5 + 0.12*cos(time*0.75)',
      'wave_r = 0.75 + 0.25*sin(time*1.2)',
      'wave_g = 0.45 + 0.45*sin(time*1.8 + 1.5)',
      'wave_b = 0.35 + 0.55*cos(time*1.5 + treb)',
    ],
  },
];

function clampNum(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function parseBool(raw: string): boolean {
  const n = Number(raw);
  if (Number.isFinite(n)) return n !== 0;
  return raw.toLowerCase() === 'true';
}

export function parseMilkdropPresetText(text: string, fileName = 'Imported.milk'): MilkdropPreset {
  if (text.length > MAX_FILE_BYTES) {
    throw new Error('Preset file is too large (max 512 KB).');
  }
  const params: MilkdropPresetParams = { ...DEFAULT_MILKDROP_PARAMS };
  const equations: Array<{ idx: number; expr: string }> = [];

  const numMap: Record<string, { key: keyof MilkdropPresetParams; min: number; max: number }> = {
    fdecay: { key: 'decay', min: 0.5, max: 0.995 },
    decay: { key: 'decay', min: 0.5, max: 0.995 },
    zoom: { key: 'zoom', min: 0.85, max: 1.18 },
    rot: { key: 'rot', min: -0.25, max: 0.25 },
    warp: { key: 'warp', min: 0, max: 1.2 },
    dx: { key: 'dx', min: -0.1, max: 0.1 },
    dy: { key: 'dy', min: -0.1, max: 0.1 },
    cx: { key: 'cx', min: 0, max: 1 },
    cy: { key: 'cy', min: 0, max: 1 },
    sx: { key: 'sx', min: 0.7, max: 1.3 },
    sy: { key: 'sy', min: 0.7, max: 1.3 },
    fwavealpha: { key: 'wave_a', min: 0, max: 1 },
    wave_a: { key: 'wave_a', min: 0, max: 1 },
    wave_r: { key: 'wave_r', min: 0, max: 1 },
    wave_g: { key: 'wave_g', min: 0, max: 1 },
    wave_b: { key: 'wave_b', min: 0, max: 1 },
    fwavescale: { key: 'wave_scale', min: 0.2, max: 3 },
    wave_scale: { key: 'wave_scale', min: 0.2, max: 3 },
    wavemystery: { key: 'wave_mystery', min: -1, max: 1 },
    wave_mystery: { key: 'wave_mystery', min: -1, max: 1 },
    nwavemode: { key: 'wave_mode', min: 0, max: 7 },
    wave_mode: { key: 'wave_mode', min: 0, max: 7 },
    wave_x: { key: 'wave_x', min: 0, max: 1 },
    wave_y: { key: 'wave_y', min: 0, max: 1 },
    ob_size: { key: 'ob_size', min: 0, max: 0.15 },
    ob_r: { key: 'ob_r', min: 0, max: 1 },
    ob_g: { key: 'ob_g', min: 0, max: 1 },
    ob_b: { key: 'ob_b', min: 0, max: 1 },
    ob_a: { key: 'ob_a', min: 0, max: 1 },
    ib_size: { key: 'ib_size', min: 0, max: 0.15 },
    ib_r: { key: 'ib_r', min: 0, max: 1 },
    ib_g: { key: 'ib_g', min: 0, max: 1 },
    ib_b: { key: 'ib_b', min: 0, max: 1 },
    ib_a: { key: 'ib_a', min: 0, max: 1 },
  };

  let matchedAnyKey = false;
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith(';') || line.startsWith('[')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim().toLowerCase();
    const val = line.slice(eqIdx + 1).trim();

    if (key in numMap) {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) {
        const spec = numMap[key];
        (params as unknown as Record<string, number | boolean>)[spec.key] = clampNum(
          parsed,
          spec.min,
          spec.max,
          (DEFAULT_MILKDROP_PARAMS as unknown as Record<string, number>)[spec.key] ?? 0,
        );
        matchedAnyKey = true;
      }
      continue;
    }

    if (key === 'bwavedots') {
      params.bWaveDots = parseBool(val);
      matchedAnyKey = true;
    } else if (key === 'bwavethick') {
      params.bWaveThick = parseBool(val);
      matchedAnyKey = true;
    } else if (key === 'bmaximizewavecolor') {
      params.bMaximizeWaveColor = parseBool(val);
      matchedAnyKey = true;
    } else if (key.startsWith('per_frame_')) {
      const idxStr = key.slice('per_frame_'.length);
      const idx = Number.parseInt(idxStr, 10);
      if (Number.isFinite(idx) && val && !val.startsWith('`') && val.length <= MAX_EXPR_LENGTH) {
        const cleaned = val.split('//')[0].replace(/;+\s*$/, '').trim();
        if (cleaned) {
          equations.push({ idx, expr: cleaned });
          matchedAnyKey = true;
        }
      }
    }
  }

  if (!matchedAnyKey && !/MILKDROP|preset00/i.test(text)) {
    throw new Error('This file does not look like a Milkdrop (.milk) preset.');
  }

  equations.sort((a, b) => a.idx - b.idx);
  const cleanName = fileName.replace(/\.(milk|txt)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 48) || 'Imported Preset';

  return {
    id: `milk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    author: 'Imported .milk',
    isBuiltin: false,
    params,
    perFrameEquations: equations.slice(0, MAX_EQUATIONS).map((e) => e.expr),
  };
}

// ---------- Persistence ----------

export function loadImportedMilkdropPresets(): MilkdropPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is MilkdropPreset =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && p.params && Array.isArray(p.perFrameEquations)),
    );
  } catch {
    return [];
  }
}

let cachedActivePreset: MilkdropPreset | null = null;
let cachedAllPresets: MilkdropPreset[] | null = null;

export function getAllMilkdropPresets(): MilkdropPreset[] {
  if (cachedAllPresets) return cachedAllPresets;
  cachedAllPresets = [...BUILTIN_MILKDROP_PRESETS, ...loadImportedMilkdropPresets()];
  return cachedAllPresets;
}

export function saveImportedMilkdropPreset(preset: MilkdropPreset): MilkdropPreset[] {
  const existing = loadImportedMilkdropPresets().filter((p) => p.id !== preset.id);
  const next = [preset, ...existing].slice(0, 40);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  cachedAllPresets = null;
  cachedActivePreset = null;
  setActiveMilkdropPresetId(preset.id);
  return next;
}

export function deleteImportedMilkdropPreset(id: string): MilkdropPreset[] {
  const next = loadImportedMilkdropPresets().filter((p) => p.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  cachedAllPresets = null;
  cachedActivePreset = null;
  if (getActiveMilkdropPresetId() === id) {
    setActiveMilkdropPresetId(BUILTIN_MILKDROP_PRESETS[0].id);
  }
  return next;
}

export function getActiveMilkdropPresetId(): string {
  if (typeof window === 'undefined') return BUILTIN_MILKDROP_PRESETS[0].id;
  try {
    const id = window.localStorage.getItem(ACTIVE_KEY);
    if (id && getAllMilkdropPresets().some((p) => p.id === id)) return id;
  } catch {
    // ignore
  }
  return BUILTIN_MILKDROP_PRESETS[0].id;
}

export function getActiveMilkdropPreset(): MilkdropPreset {
  if (cachedActivePreset) return cachedActivePreset;
  const id = getActiveMilkdropPresetId();
  cachedActivePreset = getAllMilkdropPresets().find((p) => p.id === id) ?? BUILTIN_MILKDROP_PRESETS[0];
  return cachedActivePreset;
}

export function setActiveMilkdropPresetId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_KEY, id);
    cachedActivePreset = getAllMilkdropPresets().find((p) => p.id === id) ?? BUILTIN_MILKDROP_PRESETS[0];
    window.dispatchEvent(new CustomEvent(MILKDROP_CHANGE_EVENT, { detail: id }));
  } catch {
    // ignore
  }
}

// ---------- Sandboxed recursive-descent expression evaluator (no eval / no Function) ----------

const BLOCKED_IDS = new Set(['__proto__', 'constructor', 'prototype', 'window', 'document', 'globalThis', 'eval', 'Function']);

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'paren'; value: '(' | ')' }
  | { kind: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length && tokens.length < 160) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < expr.length && expr[i + 1] >= '0' && expr[i + 1] <= '9')) {
      let end = i + 1;
      while (end < expr.length && /[0-9.]/.test(expr[end])) end++;
      const num = Number(expr.slice(i, end));
      tokens.push({ kind: 'num', value: Number.isFinite(num) ? num : 0 });
      i = end;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[a-zA-Z0-9_]/.test(expr[end])) end++;
      const id = expr.slice(i, end).toLowerCase();
      if (BLOCKED_IDS.has(id)) return [];
      tokens.push({ kind: 'id', value: id });
      i = end;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ kind: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    return [];
  }
  return tokens;
}

function callSafeMath(name: string, args: number[]): number {
  const a = args[0] ?? 0;
  const b = args[1] ?? 0;
  const c = args[2] ?? 0;
  switch (name) {
    case 'sin': return Math.sin(a);
    case 'cos': return Math.cos(a);
    case 'tan': return Math.tan(a);
    case 'asin': return Math.asin(clampNum(a, -1, 1, 0));
    case 'acos': return Math.acos(clampNum(a, -1, 1, 0));
    case 'atan': return Math.atan(a);
    case 'atan2': return Math.atan2(a, b);
    case 'abs': return Math.abs(a);
    case 'sqrt': return Math.sqrt(Math.max(0, a));
    case 'sqr': return a * a;
    case 'pow': return clampNum(Math.pow(a, clampNum(b, -8, 8, 1)), -1e4, 1e4, 0);
    case 'min': return Math.min(a, b);
    case 'max': return Math.max(a, b);
    case 'log': return Math.log(Math.max(1e-5, a));
    case 'log10': return Math.log10(Math.max(1e-5, a));
    case 'exp': return Math.exp(clampNum(a, -12, 12, 0));
    case 'floor':
    case 'int': return Math.floor(a);
    case 'ceil': return Math.ceil(a);
    case 'sign': return a > 0 ? 1 : a < 0 ? -1 : 0;
    case 'if': return a !== 0 ? b : c;
    case 'equal': return Math.abs(a - b) < 1e-5 ? 1 : 0;
    case 'above': return a > b ? 1 : 0;
    case 'below': return a < b ? 1 : 0;
    case 'bnot': return a === 0 ? 1 : 0;
    case 'band': return a !== 0 && b !== 0 ? 1 : 0;
    case 'bor': return a !== 0 || b !== 0 ? 1 : 0;
    case 'sigmoid': return 1 / (1 + Math.exp(-clampNum(a * (b || 1), -12, 12, 0)));
    case 'rand': return Math.random() * (a || 1);
    default: return 0;
  }
}

function evalExpression(expr: string, vars: Record<string, number>): number | null {
  const tokens = tokenize(expr);
  if (tokens.length === 0) return null;
  let pos = 0;
  let nodes = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      if (++nodes > MAX_EVAL_NODES) return 0;
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[*/%]$/)) {
      if (++nodes > MAX_EVAL_NODES) return 0;
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = Math.abs(right) < 1e-6 ? 0 : left / right;
      else left = Math.abs(right) < 1e-6 ? 0 : left % right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '^') {
      if (++nodes > MAX_EVAL_NODES) return 0;
      consume();
      const exp = parsePower();
      return clampNum(Math.pow(base, clampNum(exp, -8, 8, 1)), -1e4, 1e4, 0);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (++nodes > MAX_EVAL_NODES) return 0;
    const tok = peek();
    if (tok?.kind === 'op' && tok.value === '-') {
      consume();
      return -parseUnary();
    }
    if (tok?.kind === 'op' && tok.value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (++nodes > MAX_EVAL_NODES) return 0;
    const tok = peek();
    if (!tok) return 0;
    if (tok.kind === 'num') {
      consume();
      return tok.value;
    }
    if (tok.kind === 'paren' && tok.value === '(') {
      consume();
      const val = parseExpr();
      if (peek()?.kind === 'paren' && (peek() as { value: string }).value === ')') consume();
      return val;
    }
    if (tok.kind === 'id') {
      consume();
      if (peek()?.kind === 'paren' && (peek() as { value: string }).value === '(') {
        consume();
        const args: number[] = [];
        while (peek() && !(peek()?.kind === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseExpr());
          if (peek()?.kind === 'comma') consume();
          else break;
        }
        if (peek()?.kind === 'paren' && (peek() as { value: string }).value === ')') consume();
        return callSafeMath(tok.value, args);
      }
      return Object.prototype.hasOwnProperty.call(vars, tok.value) ? vars[tok.value] : 0;
    }
    return 0;
  };

  const result = parseExpr();
  return Number.isFinite(result) ? result : null;
}

// ---------- Real-time 2D Feedback Canvas Renderer ----------

export interface MilkdropRenderInput {
  timeSec: number;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  isActive: boolean;
  idleFlat: boolean;
  waveform?: Uint8Array;
  colorHex: string;
  secondaryHex: string;
  preset: MilkdropPreset;
}

export class MilkdropCanvasEngine {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private buffer: HTMLCanvasElement;
  private bufCtx: CanvasRenderingContext2D | null;
  private frame = 0;
  private bassAtt = 0;
  private midAtt = 0;
  private trebAtt = 0;
  private qVars: number[] = [0, 0, 0, 0, 0, 0, 0, 0];

  constructor(width = 320, height = 240) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');

    this.buffer = document.createElement('canvas');
    this.buffer.width = width;
    this.buffer.height = height;
    this.bufCtx = this.buffer.getContext('2d');

    if (this.ctx) {
      this.ctx.fillStyle = '#070512';
      this.ctx.fillRect(0, 0, width, height);
    }
  }

  render(input: MilkdropRenderInput): void {
    const ctx = this.ctx;
    const bCtx = this.bufCtx;
    if (!ctx || !bCtx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const p = input.preset.params;
    this.frame++;

    const rawBass = input.isActive ? input.bass : input.idleFlat ? 0.04 : 0.45 + 0.35 * Math.sin(input.timeSec * 2.4);
    const rawMid = input.isActive ? input.mid : input.idleFlat ? 0.04 : 0.35 + 0.25 * Math.sin(input.timeSec * 3.1 + 1.0);
    const rawTreb = input.isActive ? input.treble : input.idleFlat ? 0.03 : 0.3 + 0.2 * Math.cos(input.timeSec * 4.0);

    this.bassAtt = this.bassAtt * 0.8 + rawBass * 0.2;
    this.midAtt = this.midAtt * 0.8 + rawMid * 0.2;
    this.trebAtt = this.trebAtt * 0.8 + rawTreb * 0.2;

    const vars: Record<string, number> = {
      time: input.timeSec,
      frame: this.frame,
      fps: 30,
      bass: rawBass,
      mid: rawMid,
      treb: rawTreb,
      bass_att: this.bassAtt,
      mid_att: this.midAtt,
      treb_att: this.trebAtt,
      zoom: p.zoom,
      rot: p.rot,
      warp: p.warp,
      dx: p.dx,
      dy: p.dy,
      cx: p.cx,
      cy: p.cy,
      sx: p.sx,
      sy: p.sy,
      decay: p.decay,
      wave_r: p.wave_r,
      wave_g: p.wave_g,
      wave_b: p.wave_b,
      wave_a: p.wave_a,
      wave_x: p.wave_x,
      wave_y: p.wave_y,
      wave_scale: p.wave_scale,
      wave_mystery: p.wave_mystery,
    };
    for (let i = 0; i < 8; i++) vars[`q${i + 1}`] = this.qVars[i];

    // Run safe per_frame equations
    for (const eq of input.preset.perFrameEquations) {
      const m = eq.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (!m) continue;
      const lhs = m[1].toLowerCase();
      if (BLOCKED_IDS.has(lhs)) continue;
      const val = evalExpression(m[2], vars);
      if (val !== null) {
        vars[lhs] = val;
      }
    }
    for (let i = 0; i < 8; i++) this.qVars[i] = vars[`q${i + 1}`] ?? 0;

    const zoom = clampNum(vars.zoom, 0.88, 1.16, p.zoom);
    const rot = clampNum(vars.rot, -0.2, 0.2, p.rot);
    const decay = clampNum(vars.decay, 0.72, 0.985, p.decay);
    const dx = clampNum(vars.dx, -0.06, 0.06, 0);
    const dy = clampNum(vars.dy, -0.06, 0.06, 0);
    const cx = clampNum(vars.cx, 0.1, 0.9, 0.5);
    const cy = clampNum(vars.cy, 0.1, 0.9, 0.5);

    // 1. Copy previous frame to buffer
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.clearRect(0, 0, w, h);
    bCtx.drawImage(this.canvas, 0, 0);

    // 2. Dark decay fade + warped feedback draw
    ctx.globalCompositeOperation = 'source-over';
    const fadeAlpha = Math.max(0.025, 1 - decay);
    ctx.fillStyle = `rgba(${Math.round(p.bg_r * 255)}, ${Math.round(p.bg_g * 255)}, ${Math.round(p.bg_b * 255)}, ${fadeAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = Math.min(0.98, decay);
    ctx.translate(cx * w + dx * w, cy * h + dy * h);
    ctx.rotate(rot);
    ctx.scale(zoom * clampNum(vars.sx, 0.85, 1.15, 1), zoom * clampNum(vars.sy, 0.85, 1.15, 1));
    ctx.drawImage(this.buffer, -cx * w, -cy * h);
    ctx.restore();

    // 3. Optional outer / inner border glow
    if (p.ob_a > 0.02 && p.ob_size > 0.001) {
      const thick = Math.max(1, p.ob_size * Math.min(w, h));
      ctx.strokeStyle = `rgba(${Math.round(p.ob_r * 255)}, ${Math.round(p.ob_g * 255)}, ${Math.round(p.ob_b * 255)}, ${clampNum(p.ob_a * (0.65 + this.bassAtt * 0.6), 0, 0.9, 0.2)})`;
      ctx.lineWidth = thick;
      ctx.strokeRect(thick * 0.5, thick * 0.5, w - thick, h - thick);
    }

    // 4. Draw reactive Milkdrop waveform
    const wr = Math.round(clampNum(vars.wave_r, 0, 1, p.wave_r) * 255);
    const wg = Math.round(clampNum(vars.wave_g, 0, 1, p.wave_g) * 255);
    const wb = Math.round(clampNum(vars.wave_b, 0, 1, p.wave_b) * 255);
    const wa = clampNum(vars.wave_a, 0.1, 1, p.wave_a);
    const wScale = clampNum(vars.wave_scale, 0.35, 2.2, p.wave_scale);
    const wx = clampNum(vars.wave_x, 0.1, 0.9, 0.5) * w;
    const wy = clampNum(vars.wave_y, 0.1, 0.9, 0.5) * h;

    const wf = input.waveform;
    const samples = 64;
    ctx.save();
    ctx.strokeStyle = `rgba(${wr}, ${wg}, ${wb}, ${wa.toFixed(2)})`;
    ctx.fillStyle = `rgba(${wr}, ${wg}, ${wb}, ${wa.toFixed(2)})`;
    ctx.lineWidth = p.bWaveThick ? 2.4 + this.bassAtt * 1.6 : 1.4;
    ctx.shadowColor = `rgba(${wr}, ${wg}, ${wb}, 0.85)`;
    ctx.shadowBlur = 8 + this.bassAtt * 10;

    ctx.beginPath();
    const isLoop = p.wave_mode === 0 || p.wave_mode === 2 || p.wave_mode === 6;
    for (let i = 0; i <= samples; i++) {
      const idx = i % samples;
      const frac = i / samples;
      let sampleVal: number;
      if (input.isActive && wf && wf.length > 0) {
        const bin = Math.min(wf.length - 1, Math.floor((idx / samples) * wf.length));
        sampleVal = (wf[bin] - 128) / 128;
      } else if (input.idleFlat) {
        sampleVal = 0;
      } else {
        sampleVal =
          Math.sin(frac * Math.PI * 6 + input.timeSec * 3.8) * 0.24 +
          Math.cos(frac * Math.PI * 10 - input.timeSec * 5.1) * 0.12;
      }

      let px = 0;
      let py = 0;
      if (isLoop) {
        const ang = frac * Math.PI * 2 + input.timeSec * (p.wave_mode === 6 ? 1.1 : 0.35);
        const baseR = Math.min(w, h) * (p.wave_mode === 2 ? 0.22 : 0.26);
        const r = baseR + sampleVal * baseR * 0.85 * wScale + this.bassAtt * 18;
        px = wx + Math.cos(ang) * r;
        py = wy + Math.sin(ang) * r;
      } else {
        px = frac * w;
        py = wy + sampleVal * (h * 0.32) * wScale;
      }

      if (p.bWaveDots) {
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      } else if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    if (!p.bWaveDots) {
      if (isLoop) ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }
}
