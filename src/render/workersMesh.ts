/**
 * Sculpted articulated 5-role construction worker rigs for M7 (?workers=1).
 * Uses rounded CapsuleGeometry / SphereGeometry / CylinderGeometry limbs and
 * shares ONE vertex-colored MeshStandardMaterial across all 5 workers so rich
 * silhouettes, hi-vis vests, tool belts, fall-arrest harness, hard hats, role
 * props, boots, and multi-floor steel scaffolds stay well within budgets.
 * Zero injury, zero blood.
 */

import * as THREE from 'three';
import { WORKERS } from '../sim/balance';
import type { WorkerRole, WorkersState } from '../sim/workers';
import { mergeColoredParts, type ColoredPart } from './mergeColoredParts';

export interface WorkersMeshController {
  group: THREE.Group;
  sync(
    workers: WorkersState,
    wallOrigin: THREE.Vector3,
    cellWidth: number,
    cellHeight: number,
    planeFrontZ: number,
    hidden: boolean
  ): void;
  getWorkerWorldCenter(workerId: number): THREE.Vector3 | null;
  dispose(): void;
}

interface RoleStyle {
  shirtColor: string;
  vestColor: string;
  stripeColor: string;
  beltColor: string;
  pantColor: string;
  kneeColor: string;
  hatColor: string;
  hatRimColor: string;
  skinColor: string;
  hairColor: string;
  beard: 'mustache' | 'beard' | 'stubble';
  hasHarness: boolean;
  hasRadio: boolean;
  hasSunglasses: boolean;
  hasHeadlamp: boolean;
  hasOveralls: boolean;
  hasTapeHolster: boolean;
  gloveColor: string;
  bootColor: string;
}

const ROLE_STYLES: Record<WorkerRole, RoleStyle> = {
  mason: {
    shirtColor: '#8d99a6',
    vestColor: '#ea580c',
    stripeColor: '#facc15',
    beltColor: '#453020',
    pantColor: '#2c3c52',
    kneeColor: '#475569',
    hatColor: '#f5c518',
    hatRimColor: '#eab308',
    skinColor: '#d7a17a',
    hairColor: '#3f2e24',
    beard: 'mustache',
    hasHarness: false,
    hasRadio: false,
    hasSunglasses: false,
    hasHeadlamp: false,
    hasOveralls: false,
    hasTapeHolster: false,
    gloveColor: '#b58a45',
    bootColor: '#4d3524',
  },
  foreman: {
    shirtColor: '#9ec5e6',
    vestColor: '#d9f01a',
    stripeColor: '#e2e8f0',
    beltColor: '#7a6244',
    pantColor: '#6f624e',
    kneeColor: '#5c5140',
    hatColor: '#f1f5f9',
    hatRimColor: '#cbd5e1',
    skinColor: '#d19a74',
    hairColor: '#4a3a30',
    beard: 'beard',
    hasHarness: false,
    hasRadio: true,
    hasSunglasses: true,
    hasHeadlamp: false,
    hasOveralls: false,
    hasTapeHolster: false,
    gloveColor: '#9a7b4f',
    bootColor: '#3f2c1f',
  },
  carrier: {
    shirtColor: '#9ca3af',
    vestColor: '#2d5a88',
    stripeColor: '#d4a024',
    beltColor: '#4a3423',
    pantColor: '#2b537c',
    kneeColor: '#3c6896',
    hatColor: '#f97316',
    hatRimColor: '#ea580c',
    skinColor: '#c98e68',
    hairColor: '#2e221b',
    beard: 'mustache',
    hasHarness: false,
    hasRadio: false,
    hasSunglasses: false,
    hasHeadlamp: false,
    hasOveralls: true,
    hasTapeHolster: false,
    gloveColor: '#a87d3d',
    bootColor: '#463022',
  },
  scaffold_mason: {
    shirtColor: '#838f9d',
    vestColor: '#ea580c',
    stripeColor: '#facc15',
    beltColor: '#232830',
    pantColor: '#2b384c',
    kneeColor: '#445266',
    hatColor: '#f5c518',
    hatRimColor: '#eab308',
    skinColor: '#d8a682',
    hairColor: '#4c382c',
    beard: 'stubble',
    hasHarness: true,
    hasRadio: false,
    hasSunglasses: false,
    hasHeadlamp: true,
    hasOveralls: false,
    hasTapeHolster: false,
    gloveColor: '#b58a45',
    bootColor: '#3e2a1e',
  },
  inspector: {
    shirtColor: '#cfd8e3',
    vestColor: '#3f546d',
    stripeColor: '#e2e8f0',
    beltColor: '#3b2b1f',
    pantColor: '#3b424c',
    kneeColor: '#4f5966',
    hatColor: '#2563eb',
    hatRimColor: '#1d4ed8',
    skinColor: '#d9a985',
    hairColor: '#564336',
    beard: 'stubble',
    hasHarness: false,
    hasRadio: false,
    hasSunglasses: false,
    hasHeadlamp: false,
    hasOveralls: false,
    hasTapeHolster: true,
    gloveColor: '#8b7355',
    bootColor: '#34251b',
  },
};

function buildTorsoGeo(role: WorkerRole): THREE.BufferGeometry {
  const s = ROLE_STYLES[role];
  const parts: ColoredPart[] = [
    // Tapered athletic torso core (capsule for rounded shoulders/waist)
    {
      geo: new THREE.CapsuleGeometry(0.165, 0.24, 6, 12),
      color: s.shirtColor,
      pos: [0, 0.29, 0],
      scale: [1.3, 1.0, 0.78],
    },
    // Pelvis / hips bridge
    {
      geo: new THREE.BoxGeometry(0.39, 0.14, 0.23),
      color: s.pantColor,
      pos: [0, 0.05, 0],
    },
    // Shirt collar & V-neck notch
    {
      geo: new THREE.CylinderGeometry(0.088, 0.118, 0.085, 10),
      color: s.shirtColor,
      pos: [0, 0.56, 0],
    },
    // Leather tool belt + brass buckle + side pouch
    {
      geo: new THREE.BoxGeometry(0.43, 0.068, 0.275),
      color: s.beltColor,
      pos: [0, 0.04, 0],
    },
    {
      geo: new THREE.BoxGeometry(0.075, 0.056, 0.032),
      color: '#d4a644',
      pos: [0, 0.04, 0.14],
    },
    {
      geo: new THREE.BoxGeometry(0.105, 0.135, 0.082),
      color: '#5b3f2b',
      pos: [0.215, -0.01, 0.03],
    },
  ];

  if (s.hasOveralls) {
    // Rugged denim bib overalls + straps + brass clasps + chest utility pocket
    parts.push(
      { geo: new THREE.BoxGeometry(0.40, 0.34, 0.26), color: s.vestColor, pos: [0, 0.24, 0] },
      { geo: new THREE.BoxGeometry(0.28, 0.16, 0.04), color: s.vestColor, pos: [0, 0.38, 0.128] },
      { geo: new THREE.BoxGeometry(0.15, 0.095, 0.025), color: '#24496e', pos: [0, 0.365, 0.152] },
      { geo: new THREE.BoxGeometry(0.055, 0.38, 0.262), color: s.vestColor, pos: [-0.12, 0.36, 0] },
      { geo: new THREE.BoxGeometry(0.055, 0.38, 0.262), color: s.vestColor, pos: [0.12, 0.36, 0] },
      { geo: new THREE.SphereGeometry(0.018, 6, 6), color: s.stripeColor, pos: [-0.12, 0.43, 0.142] },
      { geo: new THREE.SphereGeometry(0.018, 6, 6), color: s.stripeColor, pos: [0.12, 0.43, 0.142] }
    );
  } else {
    // Hi-vis safety vest + zipper seam + chest pockets + reflective H-bands
    parts.push(
      { geo: new THREE.BoxGeometry(0.44, 0.43, 0.275), color: s.vestColor, pos: [0, 0.29, 0] },
      { geo: new THREE.BoxGeometry(0.02, 0.42, 0.282), color: '#334155', pos: [0, 0.29, 0.005] },
      { geo: new THREE.BoxGeometry(0.11, 0.08, 0.024), color: s.vestColor, pos: [-0.12, 0.39, 0.145] },
      { geo: new THREE.BoxGeometry(0.11, 0.08, 0.024), color: s.vestColor, pos: [0.12, 0.39, 0.145] },
      { geo: new THREE.BoxGeometry(0.452, 0.044, 0.286), color: s.stripeColor, pos: [0, 0.17, 0] },
      { geo: new THREE.BoxGeometry(0.452, 0.044, 0.286), color: s.stripeColor, pos: [0, 0.32, 0] },
      { geo: new THREE.BoxGeometry(0.048, 0.34, 0.288), color: s.stripeColor, pos: [-0.14, 0.36, 0] },
      { geo: new THREE.BoxGeometry(0.048, 0.34, 0.288), color: s.stripeColor, pos: [0.14, 0.36, 0] }
    );
  }

  if (s.hasHarness) {
    // Black & yellow fall-arrest safety harness straps + back D-ring
    parts.push(
      { geo: new THREE.BoxGeometry(0.038, 0.48, 0.296), color: '#1e293b', pos: [-0.10, 0.30, 0], rot: [0, 0, -0.14] },
      { geo: new THREE.BoxGeometry(0.038, 0.48, 0.296), color: '#1e293b', pos: [0.10, 0.30, 0], rot: [0, 0, 0.14] },
      { geo: new THREE.BoxGeometry(0.28, 0.038, 0.298), color: '#1e293b', pos: [0, 0.37, 0] },
      { geo: new THREE.TorusGeometry(0.038, 0.01, 6, 12), color: '#cbd5e1', pos: [0, 0.38, -0.155] }
    );
  }

  if (s.hasRadio) {
    // Foreman shoulder walkie-talkie + thin whip antenna
    parts.push(
      { geo: new THREE.BoxGeometry(0.055, 0.10, 0.038), color: '#1e293b', pos: [-0.16, 0.44, 0.15] },
      { geo: new THREE.CylinderGeometry(0.005, 0.006, 0.13, 5), color: '#0f172a', pos: [-0.175, 0.54, 0.15] }
    );
  }

  if (s.hasTapeHolster) {
    // Bright yellow measuring tape clipped on left hip
    parts.push(
      { geo: new THREE.CylinderGeometry(0.044, 0.044, 0.036, 10), color: '#eab308', pos: [-0.23, 0.03, 0.03], rot: [0, 0, Math.PI * 0.5] }
    );
  }

  return mergeColoredParts(parts);
}

function buildHeadGeo(role: WorkerRole): THREE.BufferGeometry {
  const s = ROLE_STYLES[role];
  const parts: ColoredPart[] = [
    // Neck
    { geo: new THREE.CylinderGeometry(0.06, 0.072, 0.1, 10), color: s.skinColor, pos: [0, 0.03, 0] },
    // Sculpted cranium + tapered jaw/chin
    {
      geo: new THREE.SphereGeometry(0.136, 14, 12),
      color: s.skinColor,
      pos: [0, 0.185, 0],
      scale: [0.92, 1.05, 0.98],
    },
    {
      geo: new THREE.SphereGeometry(0.095, 10, 8),
      color: s.beard === 'beard' ? s.hairColor : s.skinColor,
      pos: [0, 0.125, 0.025],
      scale: [0.95, 0.85, 0.96],
    },
    // Nose + ears
    { geo: new THREE.BoxGeometry(0.034, 0.048, 0.052), color: s.skinColor, pos: [0, 0.17, 0.13] },
    { geo: new THREE.SphereGeometry(0.026, 6, 6), color: s.skinColor, pos: [-0.124, 0.175, -0.005], scale: [0.55, 1.15, 0.8] },
    { geo: new THREE.SphereGeometry(0.026, 6, 6), color: s.skinColor, pos: [0.124, 0.175, -0.005], scale: [0.55, 1.15, 0.8] },
    // Back hair / nape tuft
    { geo: new THREE.BoxGeometry(0.17, 0.065, 0.06), color: s.hairColor, pos: [0, 0.175, -0.105] },
    // Eyes / brows or safety sunglasses
    ...(s.hasSunglasses
      ? [
          { geo: new THREE.BoxGeometry(0.074, 0.034, 0.024), color: '#111827', pos: [-0.046, 0.195, 0.124] } as ColoredPart,
          { geo: new THREE.BoxGeometry(0.074, 0.034, 0.024), color: '#111827', pos: [0.046, 0.195, 0.124] } as ColoredPart,
          { geo: new THREE.BoxGeometry(0.024, 0.012, 0.018), color: '#334155', pos: [0, 0.2, 0.128] } as ColoredPart,
        ]
      : [
          { geo: new THREE.SphereGeometry(0.014, 6, 6), color: '#1f2937', pos: [-0.044, 0.192, 0.122] } as ColoredPart,
          { geo: new THREE.SphereGeometry(0.014, 6, 6), color: '#1f2937', pos: [0.044, 0.192, 0.122] } as ColoredPart,
          { geo: new THREE.BoxGeometry(0.046, 0.014, 0.016), color: s.hairColor, pos: [-0.044, 0.214, 0.122] } as ColoredPart,
          { geo: new THREE.BoxGeometry(0.046, 0.014, 0.016), color: s.hairColor, pos: [0.044, 0.214, 0.122] } as ColoredPart,
        ]),
    // Facial hair
    ...(s.beard === 'mustache'
      ? [{ geo: new THREE.BoxGeometry(0.088, 0.024, 0.026), color: s.hairColor, pos: [0, 0.132, 0.124] } as ColoredPart]
      : s.beard === 'beard'
        ? [
            { geo: new THREE.BoxGeometry(0.092, 0.026, 0.028), color: s.hairColor, pos: [0, 0.132, 0.124] } as ColoredPart,
            { geo: new THREE.BoxGeometry(0.115, 0.055, 0.085), color: s.hairColor, pos: [0, 0.095, 0.075] } as ColoredPart,
          ]
        : [{ geo: new THREE.BoxGeometry(0.08, 0.018, 0.018), color: '#6b5344', pos: [0, 0.126, 0.118] } as ColoredPart]),
    // Safety hard hat dome + central reinforcement ridge + rolled brim + curved visor + rear strap
    {
      geo: new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      color: s.hatColor,
      pos: [0, 0.232, 0],
      scale: [0.98, 0.96, 1.05],
    },
    { geo: new THREE.BoxGeometry(0.036, 0.034, 0.245), color: s.hatRimColor, pos: [0, 0.368, -0.005] },
    { geo: new THREE.CylinderGeometry(0.175, 0.184, 0.022, 16), color: s.hatRimColor, pos: [0, 0.228, 0.008] },
    { geo: new THREE.BoxGeometry(0.172, 0.018, 0.098), color: s.hatColor, pos: [0, 0.222, 0.164], rot: [0.14, 0, 0] },
    { geo: new THREE.BoxGeometry(0.162, 0.028, 0.038), color: '#1e293b', pos: [0, 0.198, -0.138] },
  ];

  if (s.hasHeadlamp) {
    parts.push(
      { geo: new THREE.CylinderGeometry(0.166, 0.166, 0.026, 14), color: '#1f2937', pos: [0, 0.258, 0.005] },
      { geo: new THREE.BoxGeometry(0.072, 0.044, 0.038), color: '#334155', pos: [0, 0.262, 0.168] },
      { geo: new THREE.CylinderGeometry(0.018, 0.018, 0.012, 8), color: '#fef9c3', pos: [0, 0.262, 0.188], rot: [Math.PI * 0.5, 0, 0] }
    );
  }

  return mergeColoredParts(parts);
}

function buildLegGeo(role: WorkerRole): THREE.BufferGeometry {
  const s = ROLE_STYLES[role];
  // Pivot sits at hip (y = 0); extends cleanly down to boot sole (y = -0.84).
  return mergeColoredParts([
    // Rounded hip/thigh capsule
    { geo: new THREE.CapsuleGeometry(0.08, 0.25, 5, 10), color: s.pantColor, pos: [0, -0.2, 0] },
    // Lower shin capsule
    { geo: new THREE.CapsuleGeometry(0.068, 0.24, 5, 10), color: s.pantColor, pos: [0, -0.52, 0] },
    // Reinforced work knee patch
    { geo: new THREE.BoxGeometry(0.118, 0.11, 0.026), color: s.kneeColor, pos: [0, -0.39, 0.072] },
    // Boot cuff + lace-up leather upper + rounded toe + chunky tread sole
    { geo: new THREE.CylinderGeometry(0.074, 0.078, 0.12, 10), color: s.bootColor, pos: [0, -0.74, 0.006] },
    { geo: new THREE.BoxGeometry(0.146, 0.074, 0.13), color: s.bootColor, pos: [0, -0.77, 0.105] },
    { geo: new THREE.SphereGeometry(0.072, 8, 6), color: s.bootColor, pos: [0, -0.775, 0.155], scale: [1.0, 0.55, 0.85] },
    { geo: new THREE.BoxGeometry(0.156, 0.034, 0.285), color: '#1b1613', pos: [0, -0.823, 0.058] },
  ]);
}

function buildLeftArmGeo(role: WorkerRole): THREE.BufferGeometry {
  const s = ROLE_STYLES[role];
  const base: ColoredPart[] = [
    // Rounded shoulder + rolled sleeve
    { geo: new THREE.SphereGeometry(0.074, 8, 7), color: s.shirtColor, pos: [0, -0.02, 0] },
    { geo: new THREE.CapsuleGeometry(0.06, 0.15, 4, 8), color: s.shirtColor, pos: [0, -0.11, 0.01] },
    // Bent bare forearm
    { geo: new THREE.CapsuleGeometry(0.048, 0.19, 4, 8), color: s.skinColor, pos: [0, -0.32, 0.055], rot: [-0.34, 0, 0] },
    // Leather work glove
    { geo: new THREE.SphereGeometry(0.056, 8, 7), color: s.gloveColor, pos: [0, -0.455, 0.105], scale: [0.85, 1.0, 1.08] },
  ];

  if (role === 'foreman') {
    // Wooden clipboard with crisp architectural blueprint sheet
    base.push(
      { geo: new THREE.BoxGeometry(0.24, 0.30, 0.018), color: '#8f6036', pos: [0.05, -0.40, 0.24], rot: [-0.72, 0.15, 0] },
      { geo: new THREE.BoxGeometry(0.20, 0.25, 0.02), color: '#f1f5f9', pos: [0.05, -0.398, 0.244], rot: [-0.72, 0.15, 0] },
      { geo: new THREE.BoxGeometry(0.14, 0.11, 0.022), color: '#60a5fa', pos: [0.05, -0.37, 0.252], rot: [-0.72, 0.15, 0] },
      { geo: new THREE.BoxGeometry(0.08, 0.026, 0.028), color: '#64748b', pos: [0.05, -0.295, 0.165], rot: [-0.72, 0.15, 0] }
    );
  } else if (role === 'carrier') {
    // Stack of 3 terracotta hollow bricks tucked against hip/arm
    base.push(
      { geo: new THREE.BoxGeometry(0.22, 0.10, 0.16), color: '#b84b2c', pos: [0.04, -0.38, 0.17] },
      { geo: new THREE.BoxGeometry(0.22, 0.10, 0.16), color: '#a84226', pos: [0.04, -0.275, 0.17] },
      { geo: new THREE.BoxGeometry(0.22, 0.10, 0.16), color: '#c45635', pos: [0.04, -0.17, 0.17] }
    );
  } else if (role === 'inspector') {
    // Bright yellow aluminum spirit level (su terazisi)
    base.push(
      { geo: new THREE.BoxGeometry(0.04, 0.62, 0.062), color: '#facc15', pos: [0.0, -0.40, 0.16], rot: [0.22, 0, 0] },
      { geo: new THREE.BoxGeometry(0.044, 0.045, 0.042), color: '#22c55e', pos: [0.0, -0.38, 0.165], rot: [0.22, 0, 0] },
      { geo: new THREE.BoxGeometry(0.042, 0.036, 0.065), color: '#1e293b', pos: [0.0, -0.10, 0.095], rot: [0.22, 0, 0] },
      { geo: new THREE.BoxGeometry(0.042, 0.036, 0.065), color: '#1e293b', pos: [0.0, -0.70, 0.225], rot: [0.22, 0, 0] }
    );
  } else {
    // Galvanized steel mortar bucket with wet grey mortar & bail handle
    base.push(
      { geo: new THREE.CylinderGeometry(0.142, 0.108, 0.265, 12), color: '#64748b', pos: [0, -0.66, 0.10] },
      { geo: new THREE.CylinderGeometry(0.128, 0.128, 0.024, 12), color: '#9ca3af', pos: [0, -0.54, 0.10] },
      { geo: new THREE.CylinderGeometry(0.148, 0.148, 0.022, 12), color: '#334155', pos: [0, -0.525, 0.10] },
      { geo: new THREE.TorusGeometry(0.138, 0.008, 5, 14, Math.PI), color: '#cbd5e1', pos: [0, -0.52, 0.10], rot: [0, Math.PI * 0.5, 0] }
    );
  }

  return mergeColoredParts(base);
}

function buildRightArmGeo(role: WorkerRole): THREE.BufferGeometry {
  const s = ROLE_STYLES[role];
  const parts: ColoredPart[] = [
    // Rounded shoulder + rolled sleeve
    { geo: new THREE.SphereGeometry(0.074, 8, 7), color: s.shirtColor, pos: [0, -0.02, 0] },
    { geo: new THREE.CapsuleGeometry(0.06, 0.15, 4, 8), color: s.shirtColor, pos: [0, -0.11, 0.01] },
    // Bent bare forearm
    { geo: new THREE.CapsuleGeometry(0.048, 0.19, 4, 8), color: s.skinColor, pos: [0, -0.32, 0.06], rot: [-0.36, 0, 0] },
    // Leather work glove
    { geo: new THREE.SphereGeometry(0.056, 8, 7), color: s.gloveColor, pos: [0, -0.455, 0.115], scale: [0.85, 1.0, 1.08] },
  ];

  if (role === 'carrier') {
    // Small bricklayer hammer
    parts.push(
      { geo: new THREE.CylinderGeometry(0.018, 0.02, 0.28, 7), color: '#8c5a2b', pos: [0, -0.42, 0.22], rot: [Math.PI * 0.48, 0, 0] },
      { geo: new THREE.BoxGeometry(0.046, 0.048, 0.16), color: '#64748b', pos: [0, -0.405, 0.34] }
    );
  } else {
    // Wooden-handled steel mason's trowel (mala)
    parts.push(
      { geo: new THREE.CylinderGeometry(0.019, 0.022, 0.14, 8), color: '#8c5a2b', pos: [0, -0.445, 0.205], rot: [Math.PI * 0.5, 0, 0] },
      { geo: new THREE.BoxGeometry(0.016, 0.046, 0.06), color: '#94a3b8', pos: [0, -0.432, 0.295] },
      { geo: new THREE.BoxGeometry(0.11, 0.012, 0.19), color: '#cbd5e1', pos: [0, -0.415, 0.395], rot: [-0.08, 0, 0] }
    );
  }

  return mergeColoredParts(parts);
}

function buildScaffoldGeo(): THREE.BufferGeometry {
  // Deck top sits at y = 0; sturdy legs reach down to y = -3.8 so elevated
  // floor-1 workers stand solidly on the lower concrete slab (y = 3.05).
  const h = 4.6;
  const parts: ColoredPart[] = [
    // Wooden deck planks + kickboards
    { geo: new THREE.BoxGeometry(1.75, 0.08, 0.72), color: '#9c7248', pos: [0, -0.04, 0] },
    { geo: new THREE.BoxGeometry(1.75, 0.12, 0.04), color: '#825b37', pos: [0, 0.06, 0.34] },
    { geo: new THREE.BoxGeometry(1.75, 0.12, 0.04), color: '#825b37', pos: [0, 0.06, -0.34] },
    // Four vertical galvanized steel standards
    { geo: new THREE.CylinderGeometry(0.032, 0.032, h, 6), color: '#94a3b8', pos: [-0.82, -h * 0.5 + 0.85, -0.32] },
    { geo: new THREE.CylinderGeometry(0.032, 0.032, h, 6), color: '#94a3b8', pos: [0.82, -h * 0.5 + 0.85, -0.32] },
    { geo: new THREE.CylinderGeometry(0.032, 0.032, h, 6), color: '#94a3b8', pos: [-0.82, -h * 0.5 + 0.85, 0.32] },
    { geo: new THREE.CylinderGeometry(0.032, 0.032, h, 6), color: '#94a3b8', pos: [0.82, -h * 0.5 + 0.85, 0.32] },
    // Guardrail + midrail
    { geo: new THREE.BoxGeometry(1.7, 0.036, 0.036), color: '#cbd5e1', pos: [0, 0.86, 0.32] },
    { geo: new THREE.BoxGeometry(1.7, 0.036, 0.036), color: '#cbd5e1', pos: [0, 0.44, 0.32] },
    // Side ladder rungs on left side
    { geo: new THREE.BoxGeometry(0.03, 0.03, 0.64), color: '#cbd5e1', pos: [-0.82, -0.5, 0] },
    { geo: new THREE.BoxGeometry(0.03, 0.03, 0.64), color: '#cbd5e1', pos: [-0.82, -1.0, 0] },
    { geo: new THREE.BoxGeometry(0.03, 0.03, 0.64), color: '#cbd5e1', pos: [-0.82, -1.5, 0] },
    { geo: new THREE.BoxGeometry(0.03, 0.03, 0.64), color: '#cbd5e1', pos: [-0.82, -2.0, 0] },
    // Diagonal X-brace
    { geo: new THREE.BoxGeometry(2.1, 0.026, 0.026), color: '#64748b', pos: [0, -0.85, 0.32], rot: [0, 0, 0.62] },
    { geo: new THREE.BoxGeometry(2.1, 0.026, 0.026), color: '#64748b', pos: [0, -0.85, 0.32], rot: [0, 0, -0.62] },
    { geo: new THREE.BoxGeometry(2.1, 0.026, 0.026), color: '#64748b', pos: [0, -2.15, 0.32], rot: [0, 0, 0.62] },
    { geo: new THREE.BoxGeometry(2.1, 0.026, 0.026), color: '#64748b', pos: [0, -2.15, 0.32], rot: [0, 0, -0.62] },
  ];
  return mergeColoredParts(parts);
}

interface RoleGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  leftArm: THREE.BufferGeometry;
  rightArm: THREE.BufferGeometry;
  mobileBody?: THREE.BufferGeometry;
}

interface WorkerRig {
  role: WorkerRole;
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Mesh | null;
  leftLeg: THREE.Mesh | null;
  rightLeg: THREE.Mesh | null;
  leftArm: THREE.Mesh | null;
  rightArm: THREE.Mesh | null;
}

function mergeGeosWithOffsets(
  items: Array<{ geo: THREE.BufferGeometry; pos: [number, number, number] }>
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const mat = new THREE.Matrix4();

  for (const { geo, pos } of items) {
    const g = geo.clone();
    mat.makeTranslation(pos[0], pos[1], pos[2]);
    g.applyMatrix4(mat);
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const c = g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 1) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

export function createWorkersMesh(isMobile = false): WorkersMeshController {
  const group = new THREE.Group();
  group.name = 'WORKERS_group';

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
  });

  const roleGeos = new Map<WorkerRole, RoleGeometries>();
  const scaffoldGeo = buildScaffoldGeo();
  const scaffoldMesh = new THREE.InstancedMesh(
    scaffoldGeo,
    sharedMat,
    WORKERS.maxActiveWorkers
  );
  scaffoldMesh.name = 'WORKERS_scaffolds';
  scaffoldMesh.castShadow = !isMobile;
  scaffoldMesh.receiveShadow = true;
  scaffoldMesh.frustumCulled = false;
  scaffoldMesh.count = 0;
  group.add(scaffoldMesh);

  const cast = !isMobile;
  const rigs = new Map<number, WorkerRig>();
  const tempMat = new THREE.Matrix4();

  function getRoleGeos(role: WorkerRole): RoleGeometries {
    let cached = roleGeos.get(role);
    if (!cached) {
      const torso = buildTorsoGeo(role);
      const head = buildHeadGeo(role);
      const leg = buildLegGeo(role);
      const leftArm = buildLeftArmGeo(role);
      const rightArm = buildRightArmGeo(role);
      cached = {
        torso,
        head,
        leg,
        leftArm,
        rightArm,
        mobileBody: isMobile
          ? mergeGeosWithOffsets([
              { geo: torso, pos: [0, 0.84, 0] },
              { geo: head, pos: [0, 1.4, 0] },
              { geo: leg, pos: [-0.11, 0.84, 0] },
              { geo: leg, pos: [0.11, 0.84, 0] },
              { geo: leftArm, pos: [-0.275, 1.33, 0] },
              { geo: rightArm, pos: [0.275, 1.33, 0] },
            ])
          : undefined,
      };
      roleGeos.set(role, cached);
    }
    return cached;
  }

  function getOrCreateRig(id: number, role: WorkerRole): WorkerRig {
    const existing = rigs.get(id);
    if (existing && existing.role === role) return existing;
    if (existing) {
      existing.root.removeFromParent();
      rigs.delete(id);
    }

    const geos = getRoleGeos(role);
    const root = new THREE.Group();
    root.name = `WORKER_${id}_${role}`;

    const body = new THREE.Group();
    root.add(body);

    let rig: WorkerRig;
    if (isMobile && geos.mobileBody) {
      const mergedMesh = new THREE.Mesh(geos.mobileBody, sharedMat);
      mergedMesh.castShadow = false;
      body.add(mergedMesh);
      rig = {
        role,
        root,
        body,
        head: null,
        leftLeg: null,
        rightLeg: null,
        leftArm: null,
        rightArm: null,
      };
    } else {
      const torso = new THREE.Mesh(geos.torso, sharedMat);
      torso.position.y = 0.84;
      torso.castShadow = cast;
      body.add(torso);

      const head = new THREE.Mesh(geos.head, sharedMat);
      head.position.set(0, 1.4, 0);
      head.castShadow = cast;
      body.add(head);

      const leftLeg = new THREE.Mesh(geos.leg, sharedMat);
      leftLeg.position.set(-0.11, 0.84, 0);
      leftLeg.castShadow = cast;
      body.add(leftLeg);

      const rightLeg = new THREE.Mesh(geos.leg, sharedMat);
      rightLeg.position.set(0.11, 0.84, 0);
      rightLeg.castShadow = cast;
      body.add(rightLeg);

      const leftArm = new THREE.Mesh(geos.leftArm, sharedMat);
      leftArm.position.set(-0.275, 1.33, 0);
      leftArm.castShadow = cast;
      body.add(leftArm);

      const rightArm = new THREE.Mesh(geos.rightArm, sharedMat);
      rightArm.position.set(0.275, 1.33, 0);
      rightArm.castShadow = cast;
      body.add(rightArm);

      rig = {
        role,
        root,
        body,
        head,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
      };
    }

    group.add(root);
    rigs.set(id, rig);
    return rig;
  }

  function sync(
    workers: WorkersState,
    wallOrigin: THREE.Vector3,
    cellWidth: number,
    cellHeight: number,
    planeFrontZ: number,
    hidden: boolean
  ): void {
    const visible = workers.enabled && !hidden;
    group.visible = visible;
    if (!visible) return;

    const seen = new Set<number>();
    let scaffoldCount = 0;

    for (const w of workers.workers) {
      seen.add(w.id);
      const rig = getOrCreateRig(w.id, w.role);
      rig.root.visible = true;

      const x = wallOrigin.x + (w.col + 0.5) * cellWidth;
      const elevationRows = Math.max(0, w.row - WORKERS.patrolRow);
      const footY = wallOrigin.y + elevationRows * cellHeight;
      const isWalking = w.activity === 'walk' && w.tonkTimer <= 0;
      const walkBob = isWalking ? Math.abs(Math.sin(w.bobPhase)) * 0.055 : 0;

      // Keep floor-1 scaffold slightly forward/offset cleanly from slab lip.
      const depthOffset = w.floor === 1 ? 0.68 : 0.62;
      const worldZ = planeFrontZ + depthOffset;
      rig.root.position.set(x, footY, worldZ);
      rig.body.position.y = walkBob;
      rig.body.rotation.y = w.facingAngle;
      rig.body.rotation.z = isWalking ? Math.sin(w.bobPhase) * 0.032 : 0;

      // Batch elevated steel scaffolds into ONE InstancedMesh.
      if (elevationRows >= 0.45 && scaffoldCount < WORKERS.maxActiveWorkers) {
        tempMat.makeTranslation(x, footY, worldZ);
        scaffoldMesh.setMatrixAt(scaffoldCount, tempMat);
        scaffoldCount += 1;
      }

      if (!rig.head || !rig.leftLeg || !rig.rightLeg || !rig.leftArm || !rig.rightArm) {
        // Mobile merged single-mesh rig: animate recoil/tilt cleanly on body.
        if (w.tonkTimer > 0) {
          const tNorm = w.tonkTimer / WORKERS.tonkDurationSeconds;
          rig.body.rotation.x = Math.sin(w.tonkTimer * 34) * 0.16 * tNorm;
        } else if (w.activity === 'patch') {
          rig.body.rotation.x = -0.06 + Math.sin(w.trowelPhase) * 0.05;
        } else {
          rig.body.rotation.x = 0;
        }
        continue;
      }

      if (w.tonkTimer > 0) {
        // Comic springy helmet-tonk recoil (no injury, no blood).
        const tNorm = w.tonkTimer / WORKERS.tonkDurationSeconds;
        const wobble = Math.sin(w.tonkTimer * 34) * 0.32 * tNorm;
        rig.head.rotation.set(wobble, 0, wobble * 0.85);
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = -0.85 * tNorm;
        rig.rightArm.rotation.x = -1.05 * tNorm;
      } else if (w.activity === 'patch') {
        // Energetic mason trowel slap toward the wall!
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = -0.25;
        rig.rightArm.rotation.x = -1.18 + Math.sin(w.trowelPhase) * 0.45;
        rig.head.rotation.set(-0.22 + Math.sin(w.trowelPhase * 0.5) * 0.09, 0, 0);
      } else if (w.activity === 'inspect') {
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        if (w.role === 'foreman') {
          rig.leftArm.rotation.x = -0.45;
          rig.rightArm.rotation.x = -0.95 + Math.sin(w.trowelPhase * 0.9) * 0.16;
          rig.head.rotation.set(-0.32, Math.sin(w.trowelPhase * 0.45) * 0.28, 0);
        } else if (w.role === 'inspector') {
          rig.leftArm.rotation.x = -0.85 + Math.sin(w.trowelPhase * 0.5) * 0.08;
          rig.rightArm.rotation.x = -0.35;
          rig.head.rotation.set(-0.3, Math.sin(w.trowelPhase * 0.4) * 0.32, 0);
        } else {
          rig.leftArm.rotation.x = -0.1;
          rig.rightArm.rotation.x = -0.44 + Math.sin(w.trowelPhase) * 0.14;
          rig.head.rotation.set(-0.36, Math.sin(w.trowelPhase * 0.45) * 0.34, 0);
        }
      } else {
        // Natural striding gait with arm counter-swing.
        const stride = Math.sin(w.bobPhase) * 0.52;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x =
          w.role === 'carrier' || w.role === 'foreman' ? -0.18 : -stride * 0.28;
        rig.rightArm.rotation.x = -0.42 - stride * 0.3;
        rig.head.rotation.set(0, 0, 0);
      }
    }

    scaffoldMesh.count = scaffoldCount;
    scaffoldMesh.instanceMatrix.needsUpdate = true;

    for (const [id, rig] of rigs.entries()) {
      if (!seen.has(id)) {
        rig.root.visible = false;
      }
    }
  }

  function getWorkerWorldCenter(workerId: number): THREE.Vector3 | null {
    const rig = rigs.get(workerId);
    if (!rig || !group.visible || !rig.root.visible) return null;
    return new THREE.Vector3(
      rig.root.position.x,
      rig.root.position.y + 1.05,
      rig.root.position.z
    );
  }

  function dispose(): void {
    for (const geos of roleGeos.values()) {
      geos.torso.dispose();
      geos.head.dispose();
      geos.leg.dispose();
      geos.leftArm.dispose();
      geos.rightArm.dispose();
      geos.mobileBody?.dispose();
    }
    roleGeos.clear();
    scaffoldGeo.dispose();
    sharedMat.dispose();
  }

  return { group, sync, getWorkerWorldCenter, dispose };
}