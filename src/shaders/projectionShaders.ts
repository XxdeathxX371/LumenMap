import * as THREE from 'three';
import { CornerPins, EffectPreset, ProjectorOrientation } from '../types/studio';

export const EFFECT_PRESET_INDEX: Record<EffectPreset, number> = {
  solid_glow: 0,
  rainbow_pulse: 1,
  spotlight_sweep: 2,
  wireframe_trace: 3,
  geometric_shimmer: 4,
  solid_color: 5,
  tunnel_vortex: 6,
  liquid_blobs: 7,
  synthwave_grid: 8,
  pixel_matrix: 9,
  contour_waves: 10,
  shape_aware_neon: 11,
  audio_spectrum: 12,
  audio_waveform: 13,
  audio_radial: 14,
  audio_plasma: 15,
  audio_ribbons: 16,
  audio_particles: 17,
  audio_vu_meter: 18,
  milkdrop: 19,
};

/**
 * Vertex shader shared across mapped shapes.
 * Supports:
 *  - Per-shape 4-corner pin warping (bilinear warp across local XY plane)
 *  - Optional depth-map / procedural height displacement along +Z
 */
export const PROJECTION_EFFECT_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uDepthStrength;
  uniform float uUseDepthMap;
  uniform sampler2D uDepthTex;
  uniform vec2 uPinTL;
  uniform vec2 uPinTR;
  uniform vec2 uPinBR;
  uniform vec2 uPinBL;
  uniform float uWarpEnabled;
  uniform float uMeshWarpEnabled;
  uniform vec2 uMeshPts[9]; // 3x3 row-major: 0..2 top, 3..5 mid, 6..8 bottom
  uniform float uBendAmount; // -1.0 .. 1.0 smooth curved arch bend
  // True cubic Bezier per-edge Coons patch control offsets (8 vec2s: top c1,c2; right c1,c2; bot c1,c2; left c1,c2)
  uniform float uEdgeCurvesEnabled;
  uniform vec2 uEC[8];

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vElevation;

  vec2 quadInterp(vec2 p0, vec2 p1, vec2 p2, float t) {
    float w0 = (1.0 - t) * (1.0 - 2.0 * t);
    float w1 = 4.0 * t * (1.0 - t);
    float w2 = t * (2.0 * t - 1.0);
    return p0 * w0 + p1 * w1 + p2 * w2;
  }

  vec2 cubicBezier(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float t) {
    float it = 1.0 - t;
    return it * it * it * p0 + 3.0 * it * it * t * p1 + 3.0 * it * t * t * p2 + t * t * t * p3;
  }

  void main() {
    vUv = uv;
    vec3 pos = position;

    float elev = 0.0;
    if (uDepthStrength > 0.0001) {
      float texDepth = texture2D(uDepthTex, uv).r;
      float procDepth =
        sin(uv.x * 12.566 + uTime * 0.8) * cos(uv.y * 9.424 - uTime * 0.6) * 0.35 +
        sin(length(uv - 0.5) * 18.0 - uTime * 1.4) * 0.25 + 0.5;
      elev = mix(procDepth, texDepth, uUseDepthMap);
      pos.z += elev * uDepthStrength;
    }
    vElevation = elev;

    if (uMeshWarpEnabled > 0.5) {
      float vy = 1.0 - uv.y;
      vec2 rowTop = quadInterp(uMeshPts[0], uMeshPts[1], uMeshPts[2], uv.x);
      vec2 rowMid = quadInterp(uMeshPts[3], uMeshPts[4], uMeshPts[5], uv.x);
      vec2 rowBot = quadInterp(uMeshPts[6], uMeshPts[7], uMeshPts[8], uv.x);
      pos.xy += quadInterp(rowTop, rowMid, rowBot, vy);
    } else if (uEdgeCurvesEnabled > 0.5) {
      // Exact cubic Bezier Coons patch matching the draggable Bezier handles pixel-for-pixel!
      vec2 Ptl = vec2(-0.5, 0.5) + uPinTL;
      vec2 Ptr = vec2(0.5, 0.5) + uPinTR;
      vec2 Pbr = vec2(0.5, -0.5) + uPinBR;
      vec2 Pbl = vec2(-0.5, -0.5) + uPinBL;

      // Edge cubic control points (uEC stores offsets relative to linear 1/3 and 2/3 points)
      vec2 topC1 = mix(Ptl, Ptr, 1.0/3.0) + uEC[0];
      vec2 topC2 = mix(Ptl, Ptr, 2.0/3.0) + uEC[1];
      vec2 rightC1 = mix(Ptr, Pbr, 1.0/3.0) + uEC[2];
      vec2 rightC2 = mix(Ptr, Pbr, 2.0/3.0) + uEC[3];
      vec2 botC1 = mix(Pbl, Pbr, 1.0/3.0) + uEC[4];
      vec2 botC2 = mix(Pbl, Pbr, 2.0/3.0) + uEC[5];
      vec2 leftC1 = mix(Ptl, Pbl, 1.0/3.0) + uEC[6];
      vec2 leftC2 = mix(Ptl, Pbl, 2.0/3.0) + uEC[7];

      float u = uv.x;
      float v = uv.y;
      vec2 cTop = cubicBezier(Ptl, topC1, topC2, Ptr, u);
      vec2 cBot = cubicBezier(Pbl, botC1, botC2, Pbr, u);
      // Left and right edges are parameterized bottom->top (v=0..1)
      vec2 cLeft = cubicBezier(Pbl, leftC2, leftC1, Ptl, v);
      vec2 cRight = cubicBezier(Pbr, rightC2, rightC1, Ptr, v);

      vec2 Lc = mix(cBot, cTop, v);
      vec2 Ld = mix(cLeft, cRight, u);
      vec2 B = mix(mix(Pbl, Pbr, u), mix(Ptl, Ptr, u), v);
      pos.xy = Lc + Ld - B;
    } else if (uWarpEnabled > 0.5) {
      vec2 wTop = mix(uPinTL, uPinTR, uv.x);
      vec2 wBot = mix(uPinBL, uPinBR, uv.x);
      vec2 offset = mix(wBot, wTop, uv.y);
      pos.xy += offset;
    }

    // Smooth arch / bend curve slider stacked smoothly on top
    if (abs(uBendAmount) > 0.001) {
      float arch = 4.0 * uv.x * (1.0 - uv.x);
      float sideBulge = 4.0 * uv.y * (1.0 - uv.y);
      pos.y += arch * uBendAmount * 0.28;
      pos.x += (uv.x - 0.5) * sideBulge * uBendAmount * 0.16;
    }

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

/**
 * Fragment shader implementing all 12 animated projection-mapping presets,
 * Shape-Aware neon silhouette tracing, Mask / Cutout blackout mode,
 * and alpha PNG / video / live camera texture support.
 */
export const PROJECTION_EFFECT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform int uPreset;
  uniform vec3 uColor;
  uniform vec3 uSecondaryColor;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform float uExposure;
  uniform float uIsCircle;
  uniform float uIsMask;
  uniform float uShowBorder;
  uniform float uUseMediaTex;
  uniform sampler2D uMediaTex;
  uniform float uIsWireBox;
  uniform float uIsDepthMesh;
  uniform float uSelected;
  uniform vec4 uEdgeFeather; // top, right, bottom, left
  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uHueShift; // radians
  uniform float uGamma;
  uniform float uBlackout;
  uniform float uOpacity;
  uniform float uMaskInvert;
  uniform float uMaskFeather;
  uniform vec4 uChromaKey; // rgb + enabled flag (w > 0.5)
  uniform vec2 uChromaParams; // tolerance, softness
  uniform vec4 uChromaExtra; // x: mode (0=chroma, 1=luma), y: despill (0..1), z: invert (0|1), w: reserved
  uniform vec4 uTintColor; // rgb + opacity (w)
  uniform float uCornerRadius; // 0..0.5 rounded corners for quad shapes
  uniform float uFlipH;
  uniform float uFlipV;
  uniform float uMapChecker; // 1.0 during Fit-mode mapping preview for crisp perspective alignment
  // Media fit & framing uniforms (Fill=0, Cover=1, Contain=2)
  uniform float uMediaFitMode;
  uniform float uMediaAspect;
  uniform float uShapeAspect;
  uniform float uMediaZoom;
  uniform vec2 uMediaPan;
  // Play-mode Adjust + Pre-Crop & Post-Crop Effects Stack uniforms
  uniform float uAdjDensity;
  uniform float uAdjWarp;
  uniform float uAdjRainbow;
  uniform float uPreFxTile;
  uniform float uPreFxSlide;
  uniform float uPreFxKaleido;
  uniform float uPreFxRotate;
  uniform float uPreFxZoom;
  uniform float uPreFxBlur;
  uniform float uPostFxTile;
  uniform float uPostFxSlide;
  uniform float uPostFxKaleido;
  uniform float uPostFxRotate;
  uniform float uPostFxZoom;
  uniform float uPostFxBlur;
  uniform float uFxBw;
  uniform float uFxInvert;
  uniform float uFxColorCycle;
  uniform float uFxColorAmt;
  uniform vec4 uCropRect;      // minX, minY, maxX, maxY (default 0,0,1,1)
  uniform float uAudioBass;
  uniform float uAudioEnergy;
  uniform float uAudioActive;
  uniform float uAudioIdleFlat;
  uniform sampler2D uAudioTex; // 64x2 RGBA: row 0 (y=0.25) = spectrum, row 1 (y=0.75) = waveform

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vElevation;

  vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }

  vec3 applyHueShift(vec3 col, float angle) {
    float cosA = cos(angle);
    float sinA = sin(angle);
    vec3 k = vec3(0.57735);
    return col * cosA + cross(k, col) * sinA + k * dot(k, col) * (1.0 - cosA);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    float t = uTime * uSpeed;
    vec2 uv = vec2(uFlipH > 0.5 ? 1.0 - vUv.x : vUv.x, uFlipV > 0.5 ? 1.0 - vUv.y : vUv.y);
    vec2 shapeUv = uv;
    float alpha = 1.0;

    // Mask / Cutout shape punches pure black (#000000) with optional feather & invert
    if (uIsMask > 0.5) {
      float distFromEdge = 0.0;
      if (uIsCircle > 0.5) {
        float md = length(uv - vec2(0.5)) * 2.0;
        distFromEdge = (1.0 - md) * 0.5;
        if (uMaskInvert < 0.5 && md > 1.0) discard;
        if (uMaskInvert > 0.5 && md <= 1.0) discard;
      } else {
        vec2 mdEdge = min(uv, 1.0 - uv);
        distFromEdge = min(mdEdge.x, mdEdge.y);
      }
      float mf = uMaskFeather > 0.002 ? smoothstep(0.0, uMaskFeather, distFromEdge) : 1.0;
      if (uSelected > 0.5) {
        float rim = 1.0 - smoothstep(0.0, 0.03, distFromEdge);
        gl_FragColor = vec4(vec3(0.95, 0.25, 0.42) * rim, max(mf, rim));
      } else {
        gl_FragColor = vec4(0.0, 0.0, 0.0, uMaskInvert > 0.5 ? 1.0 - mf : mf);
      }
      return;
    }

    // Soft circular SDF mask for circle shapes
    float circleEdgeDist = 1.0;
    if (uIsCircle > 0.5) {
      float d = length(uv - vec2(0.5)) * 2.0;
      if (d > 1.0) discard;
      circleEdgeDist = (1.0 - d) * 0.5;
      alpha *= smoothstep(1.0, 0.94, d);
    } else if (uCornerRadius > 0.002) {
      // Smooth rounded rectangle SDF mask (computed on unflipped vUv)
      vec2 p = abs(vUv - vec2(0.5)) - (vec2(0.5) - vec2(uCornerRadius));
      float rDist = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - uCornerRadius;
      if (rDist > 0.0) discard;
      alpha *= smoothstep(0.0, -0.015, rDist);
    }

    // Crisp lavender/slate calibration checkerboard while actively mapping in Fit mode
    if (uMapChecker > 0.5) {
      vec2 cell = floor(vUv * 6.0);
      float chk = mod(cell.x + cell.y, 2.0);
      vec3 cLight = vec3(0.60, 0.56, 0.96);
      vec3 cDark = vec3(0.32, 0.30, 0.54);
      vec3 chkCol = mix(cDark, cLight, chk);
      vec2 de = min(vUv, 1.0 - vUv);
      float border = 1.0 - smoothstep(0.0, 0.018, min(de.x, de.y));
      chkCol = mix(chkCol, vec3(1.0, 1.0, 1.0), border * (uSelected > 0.5 ? 0.9 : 0.0));
      if (uUseMediaTex > 0.5) {
        vec4 mt = texture2D(uMediaTex, uv);
        if (mt.a < 0.04) discard;
        chkCol = mix(chkCol * 0.35, mt.rgb, mt.a * 0.82);
      }
      gl_FragColor = vec4(chkCol, alpha * (uSelected > 0.5 ? 0.95 : 0.78));
      return;
    }

    // Helper: apply spatial FX transform block
    // 1. Pre-Crop FX (runs inside the source frame before cropping)
    if (uPreFxZoom > 0.005) {
      float zPre = mix(1.0, 0.28, uPreFxZoom);
      uv = (uv - 0.5) * zPre + 0.5;
    }
    if (abs(uPreFxRotate) > 0.005) {
      float angPre = uTime * uPreFxRotate * 1.4;
      float caP = cos(angPre);
      float saP = sin(angPre);
      vec2 rcP = uv - 0.5;
      uv = vec2(rcP.x * caP - rcP.y * saP, rcP.x * saP + rcP.y * caP) + 0.5;
    }
    if (uPreFxKaleido > 0.01) {
      vec2 kpP = uv - 0.5;
      float krP = length(kpP);
      float kSegsP = floor(mix(3.0, 12.0, uPreFxKaleido));
      float kaP = atan(kpP.y, kpP.x);
      float secP = 6.2831853 / kSegsP;
      kaP = abs(mod(kaP, secP) - secP * 0.5);
      uv = vec2(cos(kaP), sin(kaP)) * krP + 0.5;
    }
    if (abs(uPreFxSlide) > 0.005) {
      uv = fract(uv + vec2(uTime * uPreFxSlide * 0.45, uTime * uPreFxSlide * 0.12));
    }
    if (uPreFxTile > 0.01) {
      float tilePre = floor(mix(1.0, 6.0, uPreFxTile));
      uv = fract(uv * max(1.0, tilePre));
    }
    if (uPreFxBlur > 0.01) {
      float bPre = max(uPreFxBlur * 0.025, 0.001);
      uv = floor(uv / bPre) * bPre;
    }

    // 2. Apply Fit / Crop rectangle
    uv = mix(uCropRect.xy, uCropRect.zw, uv);

    // 3. Post-Crop FX (runs across the full mapped frame after cropping)
    if (uPostFxZoom > 0.005) {
      float zPost = mix(1.0, 0.28, uPostFxZoom);
      uv = (uv - 0.5) * zPost + 0.5;
    }
    if (abs(uPostFxRotate) > 0.005) {
      float angPost = uTime * uPostFxRotate * 1.4;
      float caQ = cos(angPost);
      float saQ = sin(angPost);
      vec2 rcQ = uv - 0.5;
      uv = vec2(rcQ.x * caQ - rcQ.y * saQ, rcQ.x * saQ + rcQ.y * caQ) + 0.5;
    }
    if (uPostFxKaleido > 0.01) {
      vec2 kpQ = uv - 0.5;
      float krQ = length(kpQ);
      float kSegsQ = floor(mix(3.0, 12.0, uPostFxKaleido));
      float kaQ = atan(kpQ.y, kpQ.x);
      float secQ = 6.2831853 / kSegsQ;
      kaQ = abs(mod(kaQ, secQ) - secQ * 0.5);
      uv = vec2(cos(kaQ), sin(kaQ)) * krQ + 0.5;
    }
    if (abs(uPostFxSlide) > 0.005) {
      uv = fract(uv + vec2(uTime * uPostFxSlide * 0.45, uTime * uPostFxSlide * 0.12));
    }
    if (uPostFxTile > 0.01) {
      float tilePost = floor(mix(1.0, 6.0, uPostFxTile));
      uv = fract(uv * max(1.0, tilePost));
    }
    if (uPostFxBlur > 0.01) {
      float bPost = max(uPostFxBlur * 0.025, 0.001);
      uv = floor(uv / bPost) * bPost;
    }

    if (uAdjWarp > 0.01) {
      uv.x += sin(uv.y * 9.0 + t * 1.1) * uAdjWarp * 0.10;
      uv.y += cos(uv.x * 9.0 - t * 0.9) * uAdjWarp * 0.10;
    }
    // Scale pattern density ONLY for procedural visuals so uploaded images fill 100% edge-to-edge with zero margin!
    if (uUseMediaTex < 0.5 && abs(uAdjDensity - 1.0) > 0.01) {
      uv = (uv - 0.5) * uAdjDensity + 0.5;
    }

    vec4 media = vec4(1.0);
    if (uUseMediaTex > 0.5) {
      vec2 mUv = uv;
      // Apply Cover (1) or Contain (2) aspect fitting + Media Zoom / Pan
      float mRatio = max(uMediaAspect, 0.05) / max(uShapeAspect, 0.05);
      if (uMediaFitMode > 0.5 && uMediaFitMode < 1.5) {
        // Cover: fills 100% of shape with zero margins, preserves aspect
        vec2 cScale = mRatio > 1.0 ? vec2(1.0 / mRatio, 1.0) : vec2(1.0, mRatio);
        mUv = (mUv - 0.5) * cScale + 0.5;
      } else if (uMediaFitMode >= 1.5) {
        // Contain: shows entire image inside shape preserving aspect
        vec2 tScale = mRatio > 1.0 ? vec2(1.0, mRatio) : vec2(1.0 / mRatio, 1.0);
        mUv = (mUv - 0.5) * tScale + 0.5;
      }
      if (abs(uMediaZoom - 1.0) > 0.005 || length(uMediaPan) > 0.001) {
        mUv = (mUv - 0.5) / max(uMediaZoom, 0.1) + 0.5 - uMediaPan;
      }
      if (mUv.x < 0.0 || mUv.x > 1.0 || mUv.y < 0.0 || mUv.y > 1.0) {
        media = vec4(0.0);
      } else {
        media = texture2D(uMediaTex, mUv);
      }
      if (media.a < 0.04) discard;
      alpha *= media.a;
    }

    vec2 dShapeEdge = min(shapeUv, 1.0 - shapeUv);
    float rectEdgeDist = min(dShapeEdge.x, dShapeEdge.y);
    if (uIsCircle < 0.5 && uCornerRadius > 0.002) {
      vec2 rp = abs(vUv - vec2(0.5)) - (vec2(0.5) - vec2(uCornerRadius));
      float rDist = length(max(rp, 0.0)) + min(max(rp.x, rp.y), 0.0) - uCornerRadius;
      rectEdgeDist = -rDist;
    }
    float shapeEdgeDist = uIsCircle > 0.5 ? circleEdgeDist : rectEdgeDist;

    vec3 outColor = uColor;

    if (uPreset == 0) {
      // Solid Glow
      float border = 1.0 - smoothstep(0.0, 0.14, shapeEdgeDist);
      float breathe = 0.8 + 0.2 * sin(t * 2.0);
      outColor = mix(uColor * 0.42, uColor * 1.45, border) * breathe;
      if (uUseMediaTex > 0.5) {
        outColor = media.rgb * mix(vec3(1.0), uColor, 0.25) * breathe;
      }
    } else if (uPreset == 1) {
      // Rainbow / Neon Gradient Pulse
      float hue = fract(uv.x * 0.6 + uv.y * 0.35 - t * 0.22);
      float pulse = 0.7 + 0.3 * sin(t * 2.8 + uv.y * 6.0);
      vec3 neon = hsv2rgb(vec3(hue, 0.85, 1.0));
      float rim = 1.0 - smoothstep(0.0, 0.09, shapeEdgeDist);
      outColor = neon * (0.42 + 1.0 * rim) * pulse;
      if (uUseMediaTex > 0.5) outColor *= media.rgb;
    } else if (uPreset == 2) {
      // Moving Spotlight Sweep
      float beamPos = fract(t * 0.24) * 1.6 - 0.3;
      float beam = smoothstep(0.24, 0.0, abs((uv.x * 0.85 + uv.y * 0.15) - beamPos));
      float rim = 1.0 - smoothstep(0.0, 0.05, shapeEdgeDist);
      outColor = mix(uSecondaryColor * 0.22, uColor * 1.65, beam) + uColor * rim * 0.6;
      if (uUseMediaTex > 0.5) {
        outColor = media.rgb * (0.55 + beam * 1.35) + uSecondaryColor * beam * 0.22;
      }
    } else if (uPreset == 3) {
      // Wireframe Edge Trace
      float lineW = uIsWireBox > 0.5 ? 0.16 : 0.045;
      float frame = 1.0 - smoothstep(0.0, lineW, shapeEdgeDist);
      float perim = 0.0;
      if (shapeUv.y > 0.5 && dShapeEdge.y <= dShapeEdge.x) perim = shapeUv.x * 0.25;
      else if (shapeUv.x > 0.5 && dShapeEdge.x < dShapeEdge.y) perim = 0.25 + (1.0 - shapeUv.y) * 0.25;
      else if (shapeUv.y <= 0.5 && dShapeEdge.y <= dShapeEdge.x) perim = 0.5 + (1.0 - shapeUv.x) * 0.25;
      else perim = 0.75 + shapeUv.y * 0.25;
      float chase = smoothstep(0.22, 0.0, abs(fract(perim - t * 0.28) - 0.5));
      float chase2 = smoothstep(0.18, 0.0, abs(fract(perim - t * 0.28 + 0.5) - 0.5));
      float grid = (1.0 - smoothstep(0.0, 0.025, abs(fract(uv.x * 6.0) - 0.5))) +
                   (1.0 - smoothstep(0.0, 0.025, abs(fract(uv.y * 6.0) - 0.5)));
      vec3 inner = uSecondaryColor * grid * 0.14;
      vec3 traceCol = mix(uColor * 0.55, mix(uColor, uSecondaryColor, 0.35) * 1.9, max(chase, chase2));
      outColor = inner + traceCol * frame;
      if (uUseMediaTex > 0.5) {
        outColor = media.rgb * (0.65 + chase * 1.1) + uColor * (1.0 - media.a) * 0.2;
      }
      alpha *= max(0.08, max(frame, grid * 0.18));
    } else if (uPreset == 4) {
      // Geometric Shimmer
      vec2 gridUv = uv * vec2(7.0, 5.0);
      vec2 cell = floor(gridUv);
      vec2 f = fract(gridUv);
      float tri = step(f.x, f.y);
      float id = hash21(cell + tri * 0.37);
      float shimmer = 0.45 + 0.55 * sin(t * 2.4 + id * 6.28318);
      float diagLine = 1.0 - smoothstep(0.0, 0.045, abs(f.x - f.y));
      float boxLine = 1.0 - smoothstep(0.0, 0.045, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      vec3 facetCol = mix(uColor * 0.28, uSecondaryColor * 1.05, shimmer * id);
      outColor = facetCol + uColor * max(diagLine, boxLine) * 0.55;
      if (uUseMediaTex > 0.5) outColor = mix(outColor, media.rgb * (0.7 + 0.5 * shimmer), 0.72);
    } else if (uPreset == 5) {
      // Solid Color (clean architectural wash or pure imported video/image)
      outColor = uUseMediaTex > 0.5 ? media.rgb : uColor;
    } else if (uPreset == 6) {
      // Tunnel Vortex
      vec2 p = (uv - 0.5) * 2.0;
      float r = max(length(p), 0.05);
      float a = atan(p.y, p.x);
      float depth = 1.0 / r + t * 1.6;
      float rings = 0.5 + 0.5 * sin(depth * 5.0);
      float spokes = 0.5 + 0.5 * sin(a * 8.0 + t * 0.9);
      float grid = smoothstep(0.75, 0.98, max(rings, spokes * 0.85));
      vec3 col = mix(uSecondaryColor * 0.25, uColor * 1.5, grid);
      col *= smoothstep(0.03, 0.35, r);
      outColor = uUseMediaTex > 0.5 ? media.rgb * (0.5 + col) : col;
    } else if (uPreset == 7) {
      // Liquid Blobs
      vec2 p = uv * 2.0 - 1.0;
      vec2 c1 = vec2(sin(t * 0.8), cos(t * 0.6)) * 0.45;
      vec2 c2 = vec2(cos(t * 0.7), sin(t * 0.95)) * 0.42;
      vec2 c3 = vec2(sin(t * 1.1 + 2.0), sin(t * 0.55 + 1.0)) * 0.5;
      float field = 0.14 / (length(p - c1) + 0.12) +
                    0.14 / (length(p - c2) + 0.12) +
                    0.12 / (length(p - c3) + 0.12);
      float blob = smoothstep(0.95, 1.35, field);
      float rim = smoothstep(0.8, 1.1, field) * (1.0 - smoothstep(1.15, 1.45, field));
      vec3 col = mix(uSecondaryColor * 0.18, uColor * 1.25, blob) + vec3(1.0) * rim * 0.55;
      outColor = uUseMediaTex > 0.5 ? media.rgb * (0.4 + blob) + col * 0.35 : col;
    } else if (uPreset == 8) {
      // Synthwave Grid
      float horizon = 0.52;
      if (uv.y < horizon) {
        float y = max(horizon - uv.y, 0.015);
        float z = 0.25 / y + t * 1.1;
        float x = (uv.x - 0.5) / y;
        float gx = 1.0 - smoothstep(0.0, 0.06, abs(fract(x * 0.6) - 0.5));
        float gz = 1.0 - smoothstep(0.0, 0.07, abs(fract(z * 1.4) - 0.5));
        float lines = max(gx, gz);
        outColor = mix(vec3(0.06, 0.02, 0.12), uSecondaryColor * 1.5, lines) + uColor * smoothstep(0.18, 0.0, y) * 0.6;
      } else {
        float sunD = length((uv - vec2(0.5, horizon + 0.16)) * vec2(1.0, 1.15));
        float sun = 1.0 - smoothstep(0.18, 0.21, sunD);
        float stripes = smoothstep(0.35, 0.65, fract(uv.y * 24.0 - t * 0.3));
        vec3 sky = mix(uColor * 0.65, vec3(0.08, 0.03, 0.18), smoothstep(horizon, 1.0, uv.y));
        outColor = mix(sky, mix(uColor, vec3(1.0, 0.85, 0.35), (uv.y - horizon) * 2.5) * stripes, sun);
      }
      if (uUseMediaTex > 0.5) outColor = mix(outColor, media.rgb, 0.55);
    } else if (uPreset == 9) {
      // Pixel Matrix
      vec2 cells = floor(uv * vec2(14.0, 10.0));
      vec2 pf = fract(uv * vec2(14.0, 10.0));
      float id = hash21(cells);
      float pulse = step(0.35, fract(id + sin(t * 1.8 + id * 9.0) * 0.5));
      float gap = step(0.14, pf.x) * step(pf.x, 0.86) * step(0.14, pf.y) * step(pf.y, 0.86);
      vec3 pix = mix(uSecondaryColor * 0.35, uColor * 1.45, id);
      outColor = pix * pulse * gap + uColor * 0.06;
      if (uUseMediaTex > 0.5) outColor = mix(outColor, media.rgb * (0.65 + pulse * 0.65), 0.65);
    } else if (uPreset == 10) {
      // Contour Waves
      vec2 p = uv * 4.0;
      float n = sin(p.x + t * 0.7) * cos(p.y - t * 0.5) +
                sin(length(uv - 0.5) * 14.0 - t * 1.3) * 0.65;
      float line = 1.0 - smoothstep(0.0, 0.12, abs(fract(n * 2.2) - 0.5));
      outColor = mix(uSecondaryColor * 0.15, uColor * 1.5, line);
      if (uUseMediaTex > 0.5) outColor = media.rgb * (0.45 + line * 1.05);
    } else if (uPreset == 12) {
      // Live Sound Spectrum (32 Poweramp-style LED bars with mirror reflection & peak glow)
      float numBars = 32.0;
      float barCoord = uv.x * numBars;
      float barId = floor(barCoord);
      float barLocalX = fract(barCoord);
      float binU = (barId + 0.5) / numBars;
      // Symmetric musical layout: mirror low-to-high from center outward
      float symU = abs(binU * 2.0 - 1.0);
      float sampleSpec = texture2D(uAudioTex, vec2(clamp(symU, 0.01, 0.99), 0.25)).r;
      float samplePeak = texture2D(uAudioTex, vec2(clamp(symU, 0.01, 0.99), 0.25)).g;
      // Animated preview wave when idle (unless Flat When Silent is enabled)
      float previewSpec =
        0.16 +
        0.52 * pow(max(0.0, 1.0 - symU * 0.65), 1.2) *
          (0.45 + 0.35 * sin(t * 4.2 + barId * 0.55) + 0.2 * sin(t * 7.5 - barId * 0.9));
      float idleSpec = mix(previewSpec, 0.025, uAudioIdleFlat);
      float amp = mix(idleSpec, clamp(sampleSpec * 1.18 + 0.04, 0.03, 1.0), uAudioActive);
      float peakCap = mix(idleSpec + mix(0.07, 0.0, uAudioIdleFlat), clamp(samplePeak * 1.18 + 0.06, 0.04, 1.0), uAudioActive);

      float barGap = step(0.14, barLocalX) * step(barLocalX, 0.86);
      float distY = abs(uv.y - 0.5) * 2.0; // mirror from center axis
      float inBar = step(distY, amp);
      float ledSeg = step(0.18, fract(distY * 14.0));
      float peakLine = 1.0 - smoothstep(0.0, 0.048, abs(distY - peakCap));
      float halo = exp(-max(0.0, distY - amp) * 8.0) * 0.35;

      vec3 barGrad = mix(uSecondaryColor, uColor, clamp(distY / max(amp, 0.12), 0.0, 1.0));
      barGrad = mix(barGrad, vec3(1.0, 1.0, 1.0), smoothstep(0.75, 1.0, distY) * 0.55);
      float centerBeam = (1.0 - smoothstep(0.0, 0.025, distY)) * (0.45 + uAudioBass * 0.7);
      vec3 bgGrad = mix(vec3(0.02, 0.015, 0.05), uSecondaryColor * 0.14, 1.0 - distY);

      vec3 specCol =
        bgGrad +
        barGrad * inBar * barGap * (0.78 + 0.35 * ledSeg) * (1.0 + uAudioBass * 0.45) +
        mix(uColor, vec3(1.0), 0.8) * peakLine * barGap * 1.35 +
        uColor * halo * barGap +
        mix(uColor, uSecondaryColor, 0.5) * centerBeam;

      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.45 + specCol * 1.05 : specCol;
    } else if (uPreset == 13) {
      // Live Sound Waveform (Poweramp-style dual glowing oscilloscope wave)
      float sampleWave = texture2D(uAudioTex, vec2(clamp(uv.x, 0.01, 0.99), 0.75)).r - 0.5;
      float sampleSpec = texture2D(uAudioTex, vec2(clamp(abs(uv.x * 2.0 - 1.0), 0.01, 0.99), 0.25)).r;
      float previewWave =
        sin(uv.x * 16.0 - t * 5.2) * 0.18 * (0.65 + 0.35 * sin(t * 2.3 + uv.x * 6.0)) +
        sin(uv.x * 31.0 + t * 8.1) * 0.08;
      float idleWave1 = mix(previewWave, 0.0, uAudioIdleFlat);
      float idleWave2 = mix(sin(uv.x * 12.0 + t * 4.0) * 0.14, 0.0, uAudioIdleFlat);
      float wv = mix(idleWave1, sampleWave * 1.65, uAudioActive);
      float wv2 = mix(
        idleWave2,
        (texture2D(uAudioTex, vec2(clamp(1.0 - uv.x, 0.01, 0.99), 0.75)).r - 0.5) * 1.35,
        uAudioActive
      );

      float yCenter = uv.y - 0.5;
      float d1 = abs(yCenter - wv);
      float d2 = abs(yCenter + wv2 * 0.8);
      float env = mix(mix(0.28, 0.04, uAudioIdleFlat), 0.15 + sampleSpec * 0.65, uAudioActive);

      float core1 = 1.0 - smoothstep(0.0, 0.022, d1);
      float glow1 = exp(-d1 * 12.0);
      float core2 = 1.0 - smoothstep(0.0, 0.018, d2);
      float glow2 = exp(-d2 * 14.0);
      float fillBand = step(abs(yCenter), abs(wv)) * 0.22;
      float gridLine = (1.0 - smoothstep(0.0, 0.008, abs(yCenter))) * 0.35;

      vec3 colWave =
        mix(vec3(0.02, 0.015, 0.06), uSecondaryColor * 0.18, exp(-abs(yCenter) * 4.0)) +
        mix(uColor, uSecondaryColor, uv.x) * (fillBand + env * 0.12) +
        uColor * (glow1 * 0.95 + core1 * 1.45) +
        uSecondaryColor * (glow2 * 0.75 + core2 * 1.15) +
        vec3(1.0) * (core1 * 0.55 + core2 * 0.35) +
        uColor * gridLine;

      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.5 + colWave * 0.95 : colWave;
    } else if (uPreset == 14) {
      // Live Radial Spectrum (circular Poweramp bass ring + 48 radiating bars)
      vec2 p = (uv - 0.5) * 2.0;
      float r = length(p);
      float ang = atan(p.y, p.x); // -PI .. PI
      float normAng = abs(ang) / 3.14159265; // symmetric left/right 0..1
      float barsN = 48.0;
      float aCoord = normAng * (barsN * 0.5);
      float barId = floor(aCoord);
      float aFrac = fract(aCoord);
      float binU = clamp((barId + 0.5) / (barsN * 0.5), 0.01, 0.99);

      float sampleSpec = texture2D(uAudioTex, vec2(binU, 0.25)).r;
      float previewSpec =
        0.14 +
        0.44 * (0.5 + 0.5 * sin(t * 4.5 + barId * 0.65)) *
          (0.65 + 0.35 * cos(t * 3.1 - barId * 0.4));
      float idleRad = mix(previewSpec, 0.02, uAudioIdleFlat);
      float amp = mix(idleRad, clamp(sampleSpec * 1.15, 0.02, 1.0), uAudioActive);

      float bassBoost = mix(mix(0.05 * sin(t * 4.0), 0.0, uAudioIdleFlat), uAudioBass * 0.12, uAudioActive);
      float innerR = 0.34 + bassBoost;
      float outerR = innerR + 0.04 + amp * 0.52;
      float barGap = step(0.18, aFrac) * step(aFrac, 0.82);

      float inRadialBar = step(innerR, r) * step(r, outerR) * barGap;
      float innerRing = 1.0 - smoothstep(0.0, 0.032, abs(r - innerR));
      float innerGlow = exp(-abs(r - innerR) * 14.0) * 0.65;
      float coreFill = (1.0 - smoothstep(innerR * 0.3, innerR, r)) * (0.16 + bassBoost * 2.5);
      float tipGlow = (1.0 - smoothstep(0.0, 0.035, abs(r - outerR))) * barGap;

      vec3 ringCol = mix(uColor, uSecondaryColor, normAng);
      vec3 barCol = mix(uSecondaryColor, uColor, clamp((r - innerR) / max(outerR - innerR, 0.08), 0.0, 1.0));

      vec3 radCol =
        mix(vec3(0.015, 0.01, 0.04), uSecondaryColor * 0.12, 1.0 - clamp(r, 0.0, 1.0)) +
        uColor * coreFill +
        ringCol * (innerRing * 1.55 + innerGlow) +
        barCol * inRadialBar * (0.95 + uAudioBass * 0.55) +
        vec3(1.0) * tipGlow * 0.9;

      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.45 + radCol : radCol;
    } else if (uPreset == 15) {
      // Plasma Waves (smooth multi-layer harmonic ribbons reacting to bass/mid/treble)
      float low = texture2D(uAudioTex, vec2(0.08, 0.25)).r;
      float mid = texture2D(uAudioTex, vec2(0.38, 0.25)).r;
      float hi = texture2D(uAudioTex, vec2(0.78, 0.25)).r;
      float idleGain = mix(0.65, 0.04, uAudioIdleFlat);
      float gLow = mix(idleGain, 0.25 + low * 1.25, uAudioActive);
      float gMid = mix(idleGain * 0.85, 0.2 + mid * 1.15, uAudioActive);
      float gHi = mix(idleGain * 0.7, 0.15 + hi * 1.1, uAudioActive);
      float waveY = 0.0;
      float px = uv.x * 6.283185;
      float y0 = uv.y - 0.5;
      float w1 = sin(px * 1.5 - t * 2.1) * 0.22 * gLow;
      float w2 = sin(px * 3.0 + t * 2.9 + cos(px + t)) * 0.15 * gMid;
      float w3 = sin(px * 5.0 - t * 4.2) * 0.09 * gHi;
      waveY = w1 + w2;
      float b1 = exp(-abs(y0 - w1) * 9.0);
      float b2 = exp(-abs(y0 - w2) * 11.0);
      float b3 = exp(-abs(y0 - (waveY + w3) * 0.65) * 14.0);
      vec3 bg = mix(vec3(0.015, 0.01, 0.04), uColor * 0.12, 1.0 - abs(y0) * 1.8);
      vec3 col =
        bg +
        uColor * b1 * (0.9 + uAudioBass * 0.45) +
        uSecondaryColor * b2 * (0.85 + gMid * 0.45) +
        mix(uColor, vec3(1.0), 0.55) * b3 * 0.9;
      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.42 + col : col;
    } else if (uPreset == 16) {
      // Neon Ribbons (stacked glowing stereo oscilloscope ribbon trails)
      float sampleWave = texture2D(uAudioTex, vec2(clamp(uv.x, 0.01, 0.99), 0.75)).r - 0.5;
      float previewBase = sin(uv.x * 12.0 - t * 3.6) * 0.14 + sin(uv.x * 23.0 + t * 5.4) * 0.06;
      float baseAmp = mix(mix(previewBase, 0.0, uAudioIdleFlat), sampleWave * 1.55, uAudioActive);
      vec3 ribCol = vec3(0.015, 0.01, 0.035);
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float phase = fi * 0.55;
        float offset = (fi - 1.5) * 0.11;
        float trailWave = mix(
          mix(sin(uv.x * (10.0 + fi * 2.5) - t * (3.2 + fi * 0.4) + phase) * 0.14, 0.0, uAudioIdleFlat),
          (texture2D(uAudioTex, vec2(clamp(uv.x + fi * 0.03, 0.01, 0.99), 0.75)).r - 0.5) * (1.5 - fi * 0.22),
          uAudioActive
        );
        float d = abs((uv.y - 0.5) - (trailWave + offset * (0.5 + uAudioBass * 0.8 + baseAmp * 0.2)));
        float core = 1.0 - smoothstep(0.0, 0.018, d);
        float glow = exp(-d * 18.0) * 0.55;
        vec3 c = mix(uColor, uSecondaryColor, fi / 3.0);
        ribCol += c * (core * 1.25 + glow) + vec3(1.0) * core * 0.3;
      }
      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.45 + ribCol : ribCol;
    } else if (uPreset == 17) {
      // Bass Particles (dynamic radial starfield burst synced to kick hits)
      vec2 p = (uv - 0.5) * 2.0;
      float idlePulse = mix(0.45 + 0.2 * sin(t * 2.8), 0.08, uAudioIdleFlat);
      float burst = mix(idlePulse, clamp(0.28 + uAudioBass * 0.95 + uAudioEnergy * 0.55, 0.08, 1.5), uAudioActive);
      vec3 pCol = mix(vec3(0.015, 0.01, 0.035), uSecondaryColor * 0.15, max(0.0, 1.0 - length(p)));
      for (int i = 0; i < 16; i++) {
        float fi = float(i);
        float ang = fi * 2.39996 + t * (0.28 + mod(fi, 3.0) * 0.12);
        float spd = fract(t * (0.28 + mod(fi, 5.0) * 0.07) + fi * 0.173);
        float rad = spd * (0.55 + burst * 0.55);
        vec2 dotPos = vec2(cos(ang), sin(ang)) * rad;
        float d = length(p - dotPos);
        float sz = (0.022 + 0.035 * burst) * (1.0 - spd * 0.55);
        float spark = smoothstep(sz * 1.8, 0.0, d);
        float trail = exp(-d * 14.0) * (1.0 - spd * 0.4) * 0.4;
        vec3 c = mix(uColor, uSecondaryColor, fract(fi * 0.27));
        pCol += c * (spark * 1.4 + trail) + vec3(1.0) * spark * 0.55;
      }
      float centerGlow = exp(-length(p) * 3.8) * (0.25 + burst * 0.65);
      pCol += uColor * centerGlow;
      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.45 + pCol : pCol;
    } else if (uPreset == 18) {
      // Mirrored VU Meters (crisp stereo LED bars expanding left & right from center)
      float rows = 10.0;
      float rowId = floor(uv.y * rows);
      float rowFrac = fract(uv.y * rows);
      float rowGap = step(0.18, rowFrac) * step(rowFrac, 0.82);
      float binU = clamp(abs((rowId + 0.5) / rows * 2.0 - 1.0), 0.02, 0.96);
      float sampleSpec = texture2D(uAudioTex, vec2(binU, 0.25)).r;
      float samplePeak = texture2D(uAudioTex, vec2(binU, 0.25)).g;
      float idleBar = mix(
        0.18 + 0.48 * (0.5 + 0.5 * sin(t * 3.8 + rowId * 0.7)),
        0.04,
        uAudioIdleFlat
      );
      float level = mix(idleBar, clamp(sampleSpec * 1.15 + 0.05, 0.04, 1.0), uAudioActive);
      float peak = mix(idleBar + mix(0.08, 0.0, uAudioIdleFlat), clamp(samplePeak * 1.15 + 0.07, 0.06, 1.0), uAudioActive);
      float dx = abs(uv.x - 0.5) * 2.0;
      float segMask = step(0.14, fract(dx * 16.0));
      float inMeter = step(dx, level) * rowGap * segMask;
      float peakSeg = (1.0 - smoothstep(0.0, 0.05, abs(dx - peak))) * rowGap;
      vec3 meterCol = mix(uColor, vec3(0.98, 0.75, 0.14), smoothstep(0.42, 0.72, dx));
      meterCol = mix(meterCol, uSecondaryColor, smoothstep(0.68, 0.96, dx));
      vec3 vuBg = vec3(0.02, 0.015, 0.045);
      vec3 vuCol =
        vuBg +
        meterCol * inMeter * (0.95 + uAudioBass * 0.4) +
        vec3(1.0) * peakSeg * 1.15 +
        uColor * (1.0 - smoothstep(0.0, 0.02, dx)) * 0.45;
      outColor = uUseMediaTex > 0.5 ? media.rgb * 0.42 + vuCol : vuCol;
    } else if (uPreset == 19) {
      // Milkdrop (.milk) feedback preset canvas texture (with smooth shader fallback)
      if (uUseMediaTex > 0.5) {
        outColor = media.rgb;
      } else {
        vec2 mp = (uv - 0.5) * 2.0;
        float mr = length(mp);
        float ma = atan(mp.y, mp.x);
        float sw = sin(mr * 10.0 - t * 2.4 + sin(ma * 3.0 + t)) * 0.5 + 0.5;
        outColor = mix(uSecondaryColor, uColor, sw) * (0.4 + 0.7 * (1.0 - clamp(mr * 0.65, 0.0, 1.0)));
      }
    } else {
      // Shape Aware Neon (double glowing silhouette trace + traveling energy pulse)
      float outerRim = 1.0 - smoothstep(0.0, 0.032, shapeEdgeDist);
      float innerRim = 1.0 - smoothstep(0.0, 0.022, abs(shapeEdgeDist - 0.09));
      float wave = 0.5 + 0.5 * sin(shapeEdgeDist * 28.0 - t * 3.8);
      float scan = smoothstep(0.18, 0.0, abs(fract((uv.x + uv.y) * 0.5 - t * 0.25) - 0.5));
      vec3 neonEdge = mix(uColor, uSecondaryColor, 0.35 + 0.35 * sin(t + uv.x * 4.0));
      outColor = neonEdge * (outerRim * 1.85 + innerRim * 0.95) +
                 mix(uSecondaryColor, uColor, wave) * (0.14 + scan * 0.28);
      if (uUseMediaTex > 0.5) {
        outColor = media.rgb * (0.75 + scan * 0.6) + neonEdge * outerRim * 0.85;
      }
    }

    if (uIsDepthMesh > 0.5) {
      float ridge = smoothstep(0.55, 0.95, vElevation);
      outColor += uColor * ridge * 0.35;
    }

    // Audio-reactive beat modulation on imported video / photo layers
    if (uUseMediaTex > 0.5 && (uAudioBass > 0.001 || uAudioEnergy > 0.001)) {
      float beatPulse = 1.0 + uAudioBass * 0.24;
      float edgeGlow = (1.0 - smoothstep(0.0, 0.14, shapeEdgeDist)) * uAudioEnergy * 0.35;
      outColor = outColor * beatPulse + mix(uColor, uSecondaryColor, 0.5) * edgeGlow;
    }

    // Apply per-shape color grading & wall calibration
    vec3 graded = outColor * uIntensity * uExposure * uBrightness;
    graded = (graded - 0.5) * uContrast + 0.5;
    float luma = dot(max(graded, vec3(0.0)), vec3(0.299, 0.587, 0.114));
    graded = mix(vec3(luma), graded, uSaturation);
    if (abs(uHueShift) > 0.001) {
      graded = applyHueShift(graded, uHueShift);
    }
    graded = pow(max(graded, vec3(0.0)), vec3(1.0 / max(uGamma, 0.25)));

    // Per-edge feathering (top, right, bottom, left) in true shape space
    float feather = 1.0;
    if (uEdgeFeather.x > 0.001) feather *= smoothstep(0.0, uEdgeFeather.x, 1.0 - shapeUv.y);
    if (uEdgeFeather.y > 0.001) feather *= smoothstep(0.0, uEdgeFeather.y, 1.0 - shapeUv.x);
    if (uEdgeFeather.z > 0.001) feather *= smoothstep(0.0, uEdgeFeather.z, shapeUv.y);
    if (uEdgeFeather.w > 0.001) feather *= smoothstep(0.0, uEdgeFeather.w, shapeUv.x);

    // Apply Rainbow prism spread & Play-mode color FX (Color Cycle, B&W, Invert)
    if (uAdjRainbow > 0.01) {
      float rbShift = sin(uv.x * 5.0 + uv.y * 4.0 + uTime * 0.8) * uAdjRainbow * 2.2;
      graded = applyHueShift(graded, rbShift);
    }
    if (uFxColorAmt > 0.01 && abs(uFxColorCycle) > 0.005) {
      graded = mix(graded, applyHueShift(graded, uTime * uFxColorCycle * 3.14), uFxColorAmt);
    }
    if (uFxBw > 0.01) {
      float bwLum = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(graded, vec3(bwLum), uFxBw);
    }
    if (uFxInvert > 0.01) {
      graded = mix(graded, clamp(vec3(1.0) - graded, 0.0, 1.0), uFxInvert);
    }

    // Color-tint overlay
    if (uTintColor.a > 0.005) {
      vec3 tinted = mix(graded, graded * uTintColor.rgb * 1.35 + uTintColor.rgb * 0.25, uTintColor.a);
      graded = tinted;
    }

    // Live visual background removal (Luma key for black/white, Chroma key + despill for colors)
    float chromaAlpha = 1.0;
    if (uChromaKey.a > 0.5) {
      vec3 keySample = clamp(graded, 0.0, 1.0);
      float tol = clamp(uChromaParams.x, 0.0, 0.98);
      float soft = max(0.01, uChromaParams.y);
      float despill = clamp(uChromaExtra.y, 0.0, 1.0);
      if (uChromaExtra.x > 0.5) {
        // Luma key: blend luminance with max RGB so bright neon bars/lines stay solid on black BG
        float sampleLum = dot(keySample, vec3(0.299, 0.587, 0.114));
        float samplePeak = max(max(keySample.r, keySample.g), keySample.b);
        float metric = mix(sampleLum, samplePeak, 0.35);
        float keyLum = dot(uChromaKey.rgb, vec3(0.299, 0.587, 0.114));
        if (keyLum < 0.5) {
          chromaAlpha = smoothstep(tol, tol + soft, metric);
          if (despill > 0.001 && chromaAlpha > 0.001 && chromaAlpha < 0.999) {
            float lift = mix(1.0, 1.0 / max(0.22, chromaAlpha), despill * 0.65);
            graded = clamp(graded * lift, 0.0, 2.0);
          }
        } else {
          chromaAlpha = 1.0 - smoothstep(1.0 - tol - soft, 1.0 - tol, metric);
          if (despill > 0.001 && chromaAlpha > 0.001 && chromaAlpha < 0.999) {
            vec3 cleaned = max(vec3(0.0), keySample - uChromaKey.rgb * (1.0 - chromaAlpha) * despill * 0.7);
            graded = mix(graded, cleaned, despill);
          }
        }
      } else {
        float keyDist = distance(keySample, uChromaKey.rgb);
        chromaAlpha = smoothstep(tol, tol + soft, keyDist);
        if (despill > 0.001) {
          // Spill suppression for green, blue, or red dominant key screens
          vec3 k = uChromaKey.rgb;
          if (k.g > k.r + 0.15 && k.g > k.b + 0.15) {
            float maxRB = max(graded.r, graded.b);
            if (graded.g > maxRB) graded.g = mix(graded.g, maxRB, despill * 0.85);
          } else if (k.b > k.r + 0.15 && k.b > k.g + 0.15) {
            float maxRG = max(graded.r, graded.g);
            if (graded.b > maxRG) graded.b = mix(graded.b, maxRG, despill * 0.85);
          } else if (k.r > k.g + 0.15 && k.r > k.b + 0.15) {
            float maxGB = max(graded.g, graded.b);
            if (graded.r > maxGB) graded.r = mix(graded.r, maxGB, despill * 0.85);
          } else if (dot(k, vec3(0.299, 0.587, 0.114)) < 0.2 && chromaAlpha > 0.001 && chromaAlpha < 0.999) {
            float lift = mix(1.0, 1.0 / max(0.25, chromaAlpha), despill * 0.55);
            graded = clamp(graded * lift, 0.0, 2.0);
          }
        }
      }
      if (uChromaExtra.z > 0.5) {
        chromaAlpha = 1.0 - chromaAlpha;
      }
    }

    // Crisp glowing selection outline in editor (applied after keying so green-screen doesn't eat the border)
    float selRingAlpha = 0.0;
    if (uSelected > 0.5) {
      float selRing = 1.0 - smoothstep(0.0, 0.015, shapeEdgeDist);
      selRingAlpha = selRing * 0.95;
      graded = mix(graded, vec3(0.20, 0.83, 0.60), selRingAlpha);
    }

    float effectiveAlpha = max(chromaAlpha, selRingAlpha);
    float finalOpacity = clamp(alpha * feather * effectiveAlpha * uOpacity, 0.0, 1.0);
    graded *= (1.0 - uBlackout) * feather * effectiveAlpha * uOpacity;
    gl_FragColor = vec4(graded, finalOpacity);
  }
`;

export const KEYSTONE_WARP_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const KEYSTONE_WARP_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform mat3 uHomographyInv;
  uniform float uEdgeSoftness;
  uniform vec4 uEdgeFeather; // top, right, bottom, left
  uniform vec3 uWallTint; // white-balance compensation for colored/warm walls
  uniform float uBlackout;
  uniform float uWhiteout;
  uniform float uShowGrid;
  uniform int uTestPattern; // 0=none, 1=grid, 2=crosshair, 3=color_bars, 4=checkerboard, 5=focus_rings
  uniform float uOverscan; // 0..0.15
  uniform float uExposure;
  uniform float uEnabled;
  uniform float uOrientation; // 0, 90, 180, 270 degrees
  uniform vec2 uResolution;

  varying vec2 vUv;

  vec2 rotateUv(vec2 uv, float deg) {
    if (deg > 45.0 && deg < 135.0) return vec2(1.0 - uv.y, uv.x);
    if (deg >= 135.0 && deg < 225.0) return vec2(1.0 - uv.x, 1.0 - uv.y);
    if (deg >= 225.0 && deg < 315.0) return vec2(uv.y, 1.0 - uv.x);
    return uv;
  }

  void main() {
    if (uBlackout > 0.5) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec2 outUv = vec2(vUv.x, 1.0 - vUv.y);
    vec2 sampleUv = outUv;

    if (uEnabled > 0.5) {
      vec3 mapped = uHomographyInv * vec3(outUv.x, outUv.y, 1.0);
      if (mapped.z <= 0.00001) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }
      sampleUv = mapped.xy / mapped.z;
    }

    // Overscan / Safe Area margin scaling
    if (uOverscan > 0.001) {
      float scale = 1.0 / max(1.0 - uOverscan * 2.0, 0.5);
      sampleUv = (sampleUv - 0.5) * scale + 0.5;
    }

    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec2 orientedUv = rotateUv(sampleUv, uOrientation);
    vec2 texUv = vec2(orientedUv.x, 1.0 - orientedUv.y);
    vec4 color = texture2D(tDiffuse, texUv);

    float fade = 1.0;
    if (uEdgeSoftness > 0.001) {
      float fx = smoothstep(0.0, uEdgeSoftness, sampleUv.x) * smoothstep(0.0, uEdgeSoftness, 1.0 - sampleUv.x);
      float fy = smoothstep(0.0, uEdgeSoftness, sampleUv.y) * smoothstep(0.0, uEdgeSoftness, 1.0 - sampleUv.y);
      fade *= fx * fy;
    }
    if (uEdgeFeather.x > 0.001) fade *= smoothstep(0.0, uEdgeFeather.x, sampleUv.y);
    if (uEdgeFeather.y > 0.001) fade *= smoothstep(0.0, uEdgeFeather.y, 1.0 - sampleUv.x);
    if (uEdgeFeather.z > 0.001) fade *= smoothstep(0.0, uEdgeFeather.z, 1.0 - sampleUv.y);
    if (uEdgeFeather.w > 0.001) fade *= smoothstep(0.0, uEdgeFeather.w, sampleUv.x);

    vec3 finalRgb = color.rgb * uWallTint * uExposure * fade;

    int pat = uTestPattern;
    if (pat == 0 && uShowGrid > 0.5) pat = 1;

    if (pat == 1) {
      // Alignment Grid + Circle + Border
      vec2 grid = sampleUv * vec2(12.0, 8.0);
      vec2 gf = abs(fract(grid - 0.5) - 0.5) / fwidth(grid);
      float line = 1.0 - min(min(gf.x, gf.y), 1.0);
      float edgeDist = min(min(sampleUv.x, 1.0 - sampleUv.x), min(sampleUv.y, 1.0 - sampleUv.y));
      float border = 1.0 - smoothstep(0.0, 0.008, edgeDist);
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 centered = (sampleUv - 0.5) * vec2(aspect, 1.0);
      float ring = 1.0 - smoothstep(0.0, 0.008, abs(length(centered) - 0.25));
      float crossHair = (1.0 - smoothstep(0.0, 0.004, abs(centered.x))) +
                        (1.0 - smoothstep(0.0, 0.004, abs(centered.y)));
      finalRgb = mix(finalRgb, vec3(0.20, 0.83, 0.60), line * 0.55);
      finalRgb = mix(finalRgb, vec3(1.0, 1.0, 1.0), clamp(border + ring * 0.8 + crossHair * 0.35, 0.0, 1.0));
    } else if (pat == 2) {
      // Precision Crosshair
      vec2 c = abs(sampleUv - 0.5);
      float hLine = 1.0 - smoothstep(0.0, 0.003, c.y);
      float vLine = 1.0 - smoothstep(0.0, 0.003, c.x);
      float diag = 1.0 - smoothstep(0.0, 0.004, abs(sampleUv.x - sampleUv.y));
      float diag2 = 1.0 - smoothstep(0.0, 0.004, abs(sampleUv.x - (1.0 - sampleUv.y)));
      finalRgb = vec3(0.05);
      finalRgb = mix(finalRgb, vec3(0.20, 0.83, 0.60), clamp(diag + diag2, 0.0, 1.0) * 0.45);
      finalRgb = mix(finalRgb, vec3(1.0), clamp(hLine + vLine, 0.0, 1.0));
    } else if (pat == 3) {
      // SMPTE-inspired Color Bars
      float x = sampleUv.x;
      if (sampleUv.y < 0.78) {
        if (x < 0.143) finalRgb = vec3(0.85);
        else if (x < 0.286) finalRgb = vec3(0.95, 0.92, 0.15);
        else if (x < 0.429) finalRgb = vec3(0.15, 0.92, 0.95);
        else if (x < 0.571) finalRgb = vec3(0.20, 0.88, 0.35);
        else if (x < 0.714) finalRgb = vec3(0.92, 0.22, 0.88);
        else if (x < 0.857) finalRgb = vec3(0.95, 0.18, 0.20);
        else finalRgb = vec3(0.18, 0.30, 0.95);
      } else {
        float g = floor(x * 8.0) / 7.0;
        finalRgb = vec3(g);
      }
    } else if (pat == 4) {
      // Calibration Checkerboard
      vec2 cb = floor(sampleUv * vec2(12.0, 8.0));
      float ch = mod(cb.x + cb.y, 2.0);
      finalRgb = mix(vec3(0.05), vec3(0.92), ch);
    } else if (pat == 5) {
      // Concentric Focus Rings
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 centered = (sampleUv - 0.5) * vec2(aspect, 1.0);
      float r = length(centered);
      float rings = 1.0 - smoothstep(0.0, 0.015, abs(fract(r * 7.0) - 0.5));
      float dotCenter = 1.0 - smoothstep(0.0, 0.02, r);
      finalRgb = vec3(0.04) + vec3(0.95) * clamp(rings + dotCenter, 0.0, 1.0);
    }

    if (uWhiteout > 0.5) {
      finalRgb = vec3(1.0);
    }

    gl_FragColor = vec4(finalRgb, 1.0);
  }
`;

export function orientationToFloat(deg: ProjectorOrientation): number {
  return deg;
}

let lastValidHomography = new THREE.Matrix3().identity();

export function computeInverseHomography(corners: CornerPins): THREE.Matrix3 {
  const dst = [corners?.tl, corners?.tr, corners?.br, corners?.bl];
  if (
    dst.some(
      (pt) => !pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y),
    )
  ) {
    return lastValidHomography.clone();
  }
  // Ensure corner winding stays valid / non-collinear before solving
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = dst[i];
    const b = dst[(i + 1) % 4];
    const c = dst[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return lastValidHomography.clone();
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return lastValidHomography.clone();
  }

  const src = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];

  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = dst[i].x;
    const y = dst[i].y;
    const u = src[i].x;
    const v = src[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (!Number.isFinite(A[pivot][col]) || Math.abs(A[pivot][col]) < 1e-10) {
      return lastValidHomography.clone();
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col];
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  if (b.some((v) => !Number.isFinite(v))) {
    return lastValidHomography.clone();
  }

  const m = new THREE.Matrix3();
  m.set(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1.0);
  lastValidHomography = m.clone();
  return m;
}
