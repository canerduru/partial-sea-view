/**
 * Procedural PBR surface shader materials ported from reference/shaders/surf.gdshader
 * and reference/shaders/sail.gdshader via MeshStandardMaterial.onBeforeCompile.
 * Preserves Three.js shadows, fog, ACES tone mapping, and InstancedMesh vertex colors.
 */

import * as THREE from 'three';

export type SurfaceKind =
  | 'plaster'
  | 'concrete'
  | 'brick'
  | 'wood'
  | 'metal'
  | 'steel'
  | 'cloth'
  | 'land'
  | 'sand'
  | 'hull'
  | 'leather'
  | 'sail'
  | 'foliage'
  | 'glass';

const KIND_ID: Record<Exclude<SurfaceKind, 'glass'>, number> = {
  plaster: 0,
  concrete: 1,
  brick: 2,
  wood: 3,
  metal: 4,
  cloth: 5,
  land: 6,
  sand: 7,
  hull: 8,
  leather: 9,
  steel: 10,
  sail: 11,
  foliage: 12,
};

export interface SurfaceSpec {
  kind: SurfaceKind;
  rough: number;
  metal: number;
  doubleSide?: boolean;
  defaultHex?: string;
}

// Material specs keyed by Blender GLB material name (mirrors godot_lighting_settings.gd).
export const GLB_MATERIAL_SPECS: Record<string, SurfaceSpec> = {
  // Compact vertex-color batched groups exported by dress_scene.py:
  m_plaster: { kind: 'plaster', rough: 0.9, metal: 0.0, doubleSide: false, defaultHex: '#ffffff' },
  m_concrete: { kind: 'concrete', rough: 0.93, metal: 0.0, doubleSide: false, defaultHex: '#ffffff' },
  m_metal: { kind: 'metal', rough: 0.5, metal: 0.06, doubleSide: false, defaultHex: '#ffffff' },
  m_cloth: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#ffffff' },
  m_wood: { kind: 'wood', rough: 0.54, metal: 0.0, doubleSide: false, defaultHex: '#ffffff' },
  m_foliage: { kind: 'foliage', rough: 0.68, metal: 0.0, doubleSide: true, defaultHex: '#ffffff' },
  m_sand: { kind: 'sand', rough: 0.92, metal: 0.0, doubleSide: false, defaultHex: '#ffffff' },
  m_leather: { kind: 'leather', rough: 0.78, metal: 0.0, doubleSide: false, defaultHex: '#ffffff' },
  // Legacy / dedicated materials:
  wall: { kind: 'plaster', rough: 0.9, metal: 0.0, defaultHex: '#d6cab4' },
  inner1: { kind: 'plaster', rough: 0.92, metal: 0.0, defaultHex: '#a9c4bd' },
  inner2: { kind: 'plaster', rough: 0.92, metal: 0.0, defaultHex: '#dcb79c' },
  inner3: { kind: 'plaster', rough: 0.92, metal: 0.0, defaultHex: '#d9cfae' },
  white: { kind: 'metal', rough: 0.6, metal: 0.0, defaultHex: '#eceae4' },
  slab: { kind: 'concrete', rough: 0.92, metal: 0.0, defaultHex: '#b9b0a1' },
  core: { kind: 'concrete', rough: 0.94, metal: 0.0, defaultHex: '#8f8a82' },
  mortar: { kind: 'concrete', rough: 0.94, metal: 0.0, defaultHex: '#a79f94' },
  tile: { kind: 'metal', rough: 0.52, metal: 0.0, defaultHex: '#a8674a' },
  brick: { kind: 'brick', rough: 0.94, metal: 0.0, defaultHex: '#94583f' },
  wood: { kind: 'wood', rough: 0.52, metal: 0.0, defaultHex: '#a9773f' },
  deck: { kind: 'wood', rough: 0.54, metal: 0.0, defaultHex: '#b98a52' },
  hull: { kind: 'hull', rough: 0.28, metal: 0.0, doubleSide: true, defaultHex: '#74401f' },
  rail: { kind: 'metal', rough: 0.44, metal: 0.12, defaultHex: '#ece9e2' },
  frame: { kind: 'metal', rough: 0.42, metal: 0.08, defaultHex: '#e9e6de' },
  ac: { kind: 'metal', rough: 0.5, metal: 0.05, defaultHex: '#dcdad3' },
  acg: { kind: 'metal', rough: 0.62, metal: 0.25, defaultHex: '#4a5055' },
  glass: { kind: 'glass', rough: 0.08, metal: 0.35, defaultHex: '#143240' },
  rebar: { kind: 'metal', rough: 0.8, metal: 0.55, defaultHex: '#5e3221' },
  dark: { kind: 'metal', rough: 0.62, metal: 0.0, defaultHex: '#1c2328' },
  steel: { kind: 'steel', rough: 0.38, metal: 0.86, defaultHex: '#8d9499' },
  glove: { kind: 'leather', rough: 0.78, metal: 0.0, defaultHex: '#b58a45' },
  glove2: { kind: 'leather', rough: 0.82, metal: 0.0, defaultHex: '#2b3238' },
  sleeve: { kind: 'cloth', rough: 0.92, metal: 0.0, defaultHex: '#7e8d9c' },
  blue: { kind: 'metal', rough: 0.44, metal: 0.0, defaultHex: '#28527f' },
  terra: { kind: 'concrete', rough: 0.88, metal: 0.0, defaultHex: '#a9583a' },
  bract: { kind: 'foliage', rough: 0.72, metal: 0.0, doubleSide: true, defaultHex: '#c81d6c' },
  leaf: { kind: 'foliage', rough: 0.6, metal: 0.0, doubleSide: true, defaultHex: '#3d6b2e' },
  cyp: { kind: 'foliage', rough: 0.82, metal: 0.0, doubleSide: true, defaultHex: '#2b4a2b' },
  sand: { kind: 'sand', rough: 0.92, metal: 0.0, defaultHex: '#dcc79a' },
  grass: { kind: 'sand', rough: 0.92, metal: 0.0, defaultHex: '#7a8a4a' },
  isl: { kind: 'land', rough: 0.98, metal: 0.0, defaultHex: '#6f7a5c' },
  beige: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#d8c7a3' },
  c0: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#d9cdb2' },
  c1: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#a9574a' },
  c2: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#5f8697' },
  t0: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#3a6ea8' },
  t1: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#c9a13e' },
  t2: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#7fae9b' },
  t3: { kind: 'cloth', rough: 0.95, metal: 0.0, doubleSide: true, defaultHex: '#c25a74' },
  seat: { kind: 'cloth', rough: 0.95, metal: 0.0, defaultHex: '#7d2f4c' },
  red: { kind: 'cloth', rough: 0.88, metal: 0.0, doubleSide: true, defaultHex: '#b8262c' },
  rope: { kind: 'wood', rough: 0.92, metal: 0.0, defaultHex: '#cbbf9f' },
  sail: { kind: 'sail', rough: 0.9, metal: 0.0, doubleSide: true, defaultHex: '#f3efe4' },
};

const SURFACE_GLSL_HELPERS = /* glsl */ `
float psvH(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float psvN(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(psvH(i), psvH(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(psvH(i + vec3(0.0, 1.0, 0.0)), psvH(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(psvH(i + vec3(0.0, 0.0, 1.0)), psvH(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(psvH(i + vec3(0.0, 1.0, 1.0)), psvH(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float psvFbm(vec3 p) {
  return psvN(p) * 0.56
    + psvN(p * 2.07 + 3.1) * 0.29
    + psvN(p * 4.2 + 7.3) * 0.15;
}

float psvFbm2(vec3 p) {
  return psvN(p) * 0.65 + psvN(p * 2.3 + 4.1) * 0.35;
}

float psvH2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5);
}

float psvN2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(psvH2(i), psvH2(i + vec2(1.0, 0.0)), f.x),
    mix(psvH2(i + vec2(0.0, 1.0)), psvH2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`;

export function createDressedMaterial(
  name: string,
  baseColor: THREE.ColorRepresentation,
  kind: SurfaceKind,
  rough: number,
  metal: number,
  isMobile: boolean,
  doubleSide = false,
  vertexColors = false,
  objectSpace = false
): THREE.MeshStandardMaterial {
  if (kind === 'glass') {
    const mat = new THREE.MeshStandardMaterial({
      name,
      color: 0x163444,
      roughness: 0.08,
      metalness: 0.38,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    });
    return mat;
  }

  const kindId = KIND_ID[kind];
  const needsUv = kind === 'hull' || kind === 'sail';

  const mat = new THREE.MeshStandardMaterial({
    name,
    color: baseColor,
    roughness: rough,
    metalness: metal,
    vertexColors,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  mat.customProgramCacheKey = () =>
    `psv-surf-${kindId}-${isMobile ? 'm' : 'd'}-${objectSpace ? 'o' : 'w'}`;

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPsvWorldPos;
varying vec3 vPsvWorldNormal;
${needsUv ? 'varying vec2 vPsvUv;' : ''}`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 psvWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  psvWp = instanceMatrix * psvWp;
#endif
psvWp = modelMatrix * psvWp;
vPsvWorldPos = ${objectSpace ? 'transformed' : 'psvWp.xyz'};

vec3 psvWn = objectNormal;
#ifdef USE_INSTANCING
  psvWn = mat3(instanceMatrix) * psvWn;
#endif
vPsvWorldNormal = normalize(mat3(modelMatrix) * psvWn);
${needsUv ? 'vPsvUv = uv;' : ''}`
      );

    const fragBody = buildSurfaceFragment(kindId, isMobile);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPsvWorldPos;
varying vec3 vPsvWorldNormal;
${needsUv ? 'varying vec2 vPsvUv;' : ''}
${SURFACE_GLSL_HELPERS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float psvDist = length(vViewPosition);
float psvLod = clamp(1.0 - psvDist / 50.0, 0.0, 1.0);
float psvBumpH = 0.0;
float psvBumpAmp = 0.0;
float psvRoughOverride = -1.0;
${fragBody}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (psvRoughOverride >= 0.0) {
  roughnessFactor = clamp(psvRoughOverride, 0.04, 1.0);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (psvBumpAmp > 0.0) {
  vec3 psvDx = dFdx(-vViewPosition);
  vec3 psvDy = dFdy(-vViewPosition);
  vec3 psvR1 = cross(psvDy, normal);
  vec3 psvR2 = cross(normal, psvDx);
  float psvDet = dot(psvDx, psvR1);
  if (abs(psvDet) > 1e-8) {
    float psvK = ${(kindId === 6 ? '1.0' : 'psvLod * psvLod')};
    vec3 psvG = sign(psvDet) * (dFdx(psvBumpH) * psvR1 + dFdy(psvBumpH) * psvR2);
    normal = normalize(abs(psvDet) * normal - psvG * psvBumpAmp * psvK);
  }
}`
      );
  };

  return mat;
}

function buildSurfaceFragment(kindId: number, isMobile: boolean): string {
  switch (kindId) {
    case 0: // plaster (plus hollow terracotta brick ribs + mortar courses on exposed brick)
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        vec3 wn = normalize(vPsvWorldNormal);
        float isTerracotta = smoothstep(0.06, 0.22, diffuseColor.r - diffuseColor.b * 1.48);
        float big = ${isMobile ? 'psvFbm2(wp * 0.52)' : 'psvFbm(wp * 0.52)'};
        if (isTerracotta < 0.99) {
          float mid = psvN(wp * 2.8);
          float fy = fract(wp.y / 3.05) * 3.05;
          float side = 1.0 - abs(wn.y);
          float drip = smoothstep(0.54, 0.80, psvN(vec3(wp.x * 5.2, wp.y * 0.36, wp.z * 5.2)))
            * smoothstep(0.65, 2.75, fy) * side;
          float foot = smoothstep(0.52, 0.0, fy + 0.22 * (mid - 0.5)) * side;

          vec3 plasterCol = diffuseColor.rgb * (0.90 + 0.22 * big);
          plasterCol = mix(plasterCol, plasterCol * vec3(0.94, 0.89, 0.82), smoothstep(0.42, 0.72, mid) * 0.45);
          // Organic peeking terracotta undertones under weathered lime plaster.
          float peek = smoothstep(0.66, 0.84, big + 0.14 * (mid - 0.5));
          plasterCol = mix(plasterCol, vec3(0.62, 0.26, 0.14), peek * 0.26);
          float crack = smoothstep(0.955, 0.992, 1.0 - abs(psvN(wp * 3.4) - 0.5) * 2.0)
            * smoothstep(0.52, 0.78, big);
          plasterCol = mix(plasterCol, plasterCol * 0.72, crack * 0.45);
          plasterCol = mix(plasterCol, vec3(0.055, 0.048, 0.038), drip * 0.30 + foot * 0.20);
          diffuseColor.rgb = mix(plasterCol, diffuseColor.rgb, isTerracotta);
          psvBumpH = mid * 1.0 + big * 0.35 - crack * 0.65;
          psvBumpAmp = 0.007;
          psvRoughOverride = 0.92;
        }
        if (isTerracotta > 0.01) {
          float rowId = floor(wp.y / 0.16);
          float stagger = mod(rowId, 2.0) * 0.14;
          vec3 id = floor(vec3((wp.x + stagger) / 0.28, rowId, wp.z / 0.28));
          float bv = psvH(id);
          float mortarY = abs(fract(wp.y / 0.16) - 0.5) * 2.0;
          float mortarX = abs(fract((wp.x + stagger) / 0.28) - 0.5) * 2.0;
          float mortar = smoothstep(0.84, 0.96, max(mortarY, mortarX));
          float ribs = abs(fract(wp.y / 0.034) - 0.5) * 2.0;
          vec3 brickCol = diffuseColor.rgb * (0.76 + 0.42 * bv);
          brickCol = mix(brickCol, vec3(0.24, 0.17, 0.12), smoothstep(0.55, 0.78, big) * 0.38);
          brickCol *= 1.0 - 0.30 * smoothstep(0.58, 0.84, ribs) * psvLod;
          brickCol = mix(brickCol, vec3(0.56, 0.52, 0.46), mortar * 0.62 * psvLod);
          float brickH = smoothstep(0.55, 0.8, ribs) * -0.5 - mortar * 0.45 + psvN(wp * 42.0) * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, brickCol, isTerracotta);
          psvBumpH = mix(psvBumpH, brickH, isTerracotta);
          psvBumpAmp = mix(psvBumpAmp, 0.012, isTerracotta);
          psvRoughOverride = mix(psvRoughOverride, 0.95, isTerracotta);
        }
      `;
    case 1: // concrete
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        vec3 wn = normalize(vPsvWorldNormal);
        float big = ${isMobile ? 'psvFbm2(wp * 0.9)' : 'psvFbm(wp * 0.9)'};
        float side = 1.0 - abs(wn.y);
        float drip = smoothstep(0.54, 0.78, psvN(vec3(wp.x * 6.0, wp.y * 1.2, wp.z * 6.0))) * side;
        float pore = smoothstep(0.73, 0.82, psvN(wp * 32.0));
        diffuseColor.rgb *= 0.78 + 0.40 * big;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.038, 0.032, 0.025), drip * 0.34 + pore * 0.22);
        psvBumpH = big * 1.4 - pore * 0.75;
        psvBumpAmp = 0.012;
        psvRoughOverride = 0.94;
      `;
    case 2: // brick
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        vec3 id = floor(wp / vec3(0.3, 0.2, 0.3));
        float v = psvH(id);
        diffuseColor.rgb *= 0.68 + 0.52 * v;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.12, 0.08), smoothstep(0.55, 0.76, psvFbm(wp * 6.0)) * 0.45);
        float ribs = abs(fract(wp.y / 0.034) - 0.5) * 2.0;
        diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.6, 0.85, ribs) * psvLod;
        psvBumpH = smoothstep(0.55, 0.8, ribs) * -0.55 + psvN(wp * 55.0) * 0.45;
        psvBumpAmp = 0.009;
        psvRoughOverride = 0.94;
      `;
    case 3: // wood
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float g = psvN(vec3(wp.x * 36.0, wp.y * 4.0, wp.z * 36.0));
        diffuseColor.rgb *= 0.70 + 0.52 * g;
        psvBumpH = g;
        psvBumpAmp = 0.004;
        psvRoughOverride = 0.52;
      `;
    case 5: // cloth
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float f = psvFbm(wp * vec3(9.0, 3.0, 9.0));
        diffuseColor.rgb *= 0.88 + 0.22 * f;
        psvBumpH = f;
        psvBumpAmp = 0.010;
        psvRoughOverride = 0.94;
      `;
    case 6: // land (Aegean scrub + limestone cliffs + coastal sand)
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        vec3 wn = normalize(vPsvWorldNormal);
        float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
        float g = psvFbm(wp * 0.022);
        float g2 = psvFbm(wp * 0.12);
        vec3 scrub = mix(vec3(0.055, 0.082, 0.032), vec3(0.145, 0.14, 0.068), g2);
        vec3 rock = mix(vec3(0.28, 0.25, 0.20), vec3(0.42, 0.37, 0.30), g);
        vec3 landCol = mix(scrub, rock, smoothstep(0.28, 0.62, slope + 0.35 * (g - 0.5) + 0.25 * (g2 - 0.5)));
        diffuseColor.rgb = mix(vec3(0.38, 0.33, 0.25), landCol, smoothstep(0.5, 5.5, wp.y + 4.0 * (g2 - 0.5)));
        psvBumpH = g2 * 6.0 + psvN(wp * 0.5) * 1.4;
        psvBumpAmp = 0.45;
        psvRoughOverride = 0.98;
      `;
    case 7: // sand & coastal grass
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float h = psvFbm(wp * 2.8) * 1.8 + psvN(wp * 26.0) * 0.35;
        diffuseColor.rgb *= 0.84 + 0.30 * psvFbm(wp * 1.2);
        // Darken wet shoreline sand near y = -0.60..-0.18.
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.56, 0.50, 0.44), diffuseColor.rgb, smoothstep(-0.58, -0.16, wp.y));
        psvBumpH = h;
        psvBumpAmp = 0.024;
        psvRoughOverride = 0.93;
      `;
    case 8: // hull (planked wood + white waterline + dark antifouling)
      return /* glsl */ `
        float pl = abs(fract(vPsvUv.y * 13.0) - 0.5) * 2.0;
        diffuseColor.rgb *= 0.74 + 0.52 * psvN(vec3(vPsvUv.x * 70.0, floor(vPsvUv.y * 13.0) * 5.0, 1.0));
        diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.88, 1.0, pl);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.65, 0.58), smoothstep(0.895, 0.905, vPsvUv.y));
        diffuseColor.rgb = mix(vec3(0.02, 0.065, 0.09), diffuseColor.rgb, smoothstep(0.10, 0.115, vPsvUv.y));
        psvRoughOverride = 0.26;
      `;
    case 9: // leather (gloved hand)
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float g = psvFbm(wp * 28.0);
        diffuseColor.rgb *= 0.76 + 0.42 * g;
        psvBumpH = psvFbm(wp * 65.0) * 0.7;
        psvBumpAmp = 0.0018;
        psvRoughOverride = 0.76;
      `;
    case 10: // brushed & weathered steel (hammer head)
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float sc = smoothstep(0.55, 0.7, psvN(wp * vec3(60.0, 240.0, 60.0)));
        float g = psvFbm(wp * 22.0);
        diffuseColor.rgb *= 0.64 + 0.58 * g;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.055, 0.025), smoothstep(0.58, 0.70, psvFbm(wp * 13.0 + 4.0)) * 0.42);
        psvBumpH = g + sc * 0.15;
        psvBumpAmp = 0.0022;
        psvRoughOverride = 0.30 + 0.28 * g + 0.08 * sc;
      `;
    case 11: // sail (panel seams, reef bands, subtle cloth wrinkles)
      return /* glsl */ `
        float p = fract(vPsvUv.y * 11.0 + vPsvUv.x * 1.3);
        float seam = smoothstep(0.035, 0.0, min(p, 1.0 - p));
        float edge = smoothstep(0.03, 0.0, min(vPsvUv.x, 1.0 - vPsvUv.x));
        float reef = 0.0;
        for (int i = 1; i < 4; i++) {
          reef += smoothstep(0.005, 0.0, abs(vPsvUv.y - float(i) * 0.12)) * 0.55;
        }
        float wr = psvN2(vec2(vPsvUv.x * 3.0 + vPsvUv.y * 9.0, vPsvUv.y * 2.0)) * 0.6
          + psvN2(vec2(vPsvUv.x * 9.0 - vPsvUv.y * 18.0, vPsvUv.y * 5.0)) * 0.4;
        diffuseColor.rgb *= 0.88 + 0.18 * wr;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.74, clamp(seam * 0.65 + edge * 0.35 + reef, 0.0, 1.0));
        psvBumpH = wr * 0.65;
        psvBumpAmp = 0.014;
        psvRoughOverride = 0.90;
      `;
    case 12: // foliage (leaves, bougainvillea, cypress)
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float f = psvFbm(wp * 8.0);
        diffuseColor.rgb *= 0.80 + 0.40 * f;
      `;
    default: // metal / painted trim & sun-baked terracotta coping tiles
      return /* glsl */ `
        vec3 wp = vPsvWorldPos;
        float isTerraTile = smoothstep(0.08, 0.22, diffuseColor.r - diffuseColor.b * 1.4);
        if (isTerraTile > 0.01) {
          vec2 tileUv = wp.xz / 0.34;
          vec2 tileId = floor(tileUv);
          float tv = psvH2(tileId);
          vec2 tf = abs(fract(tileUv) - 0.5) * 2.0;
          float grout = smoothstep(0.88, 0.96, max(tf.x, tf.y));
          float speck = psvN(wp * 18.0);
          vec3 tileCol = diffuseColor.rgb * (0.86 + 0.24 * tv + 0.08 * (speck - 0.5));
          tileCol = mix(tileCol, vec3(0.76, 0.72, 0.65), grout * 0.72);
          diffuseColor.rgb = mix(diffuseColor.rgb, tileCol, isTerraTile);
          psvBumpH = (speck * 0.35 - grout * 0.85) * isTerraTile;
          psvBumpAmp = 0.004 * isTerraTile;
          psvRoughOverride = mix(-1.0, 0.78, isTerraTile);
        } else {
          diffuseColor.rgb *= 0.94 + 0.10 * psvFbm(wp * 2.2);
        }
      `;
  }
}
