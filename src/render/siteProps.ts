/**
 * Realistic unfinished construction site props resting on the outer slab edges.
 * Batched into <= 3 draw calls total so mobile stays well below the 80 draw cap:
 *   1. Static vertex-colored props (brick pallet, cement bags, safety cones,
 *      A-frame sign, wheelbarrow, ladder, mixer frame, tripod lamps, rebar)
 *   2. Rotating concrete mixer drum
 *   3. Breezing red-and-white hazard caution tape along the low front slab lip
 * Placed strictly at the outer slab ends (x <= -2.3 or x >= 5.3) or low on the
 * ledge so they never block clicking the central breakable wall.
 */

import * as THREE from 'three';

export interface SitePropsController {
  group: THREE.Group;
  update(elapsed: number, isNight: boolean, workersActive: boolean): void;
  dispose(): void;
}

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: string;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

function mergeColoredParts(parts: ColoredPart[], greyMode: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const tempColor = new THREE.Color();
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const vec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    part.geo.dispose();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }

    euler.set(...(part.rot ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    vec.set(...(part.pos ?? [0, 0, 0]));
    scaleVec.set(...(part.scale ?? [1, 1, 1]));
    mat.compose(vec, quat, scaleVec);
    g.applyMatrix4(mat);

    const posAttr = g.attributes.position as THREE.BufferAttribute;
    const normAttr = g.attributes.normal as THREE.BufferAttribute;
    tempColor.set(greyMode ? '#9a9a9a' : part.color);

    for (let i = 0; i < posAttr.count; i += 1) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      colors.push(tempColor.r, tempColor.g, tempColor.b);
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return merged;
}

function addSafetyCone(parts: ColoredPart[], x: number, y: number, z: number): void {
  parts.push(
    { geo: new THREE.BoxGeometry(0.28, 0.036, 0.28), color: '#2b2d30', pos: [x, y + 0.018, z] },
    { geo: new THREE.CylinderGeometry(0.038, 0.115, 0.44, 10), color: '#df6828', pos: [x, y + 0.256, z] },
    { geo: new THREE.CylinderGeometry(0.068, 0.082, 0.075, 10), color: '#ece6d9', pos: [x, y + 0.295, z] },
    { geo: new THREE.CylinderGeometry(0.052, 0.062, 0.052, 10), color: '#ece6d9', pos: [x, y + 0.39, z] }
  );
}

function addTripodLamp(parts: ColoredPart[], x: number, y: number, z: number, yaw: number): void {
  // Compact tripod stand + mast + twin halogen work lamp heads.
  for (let i = 0; i < 3; i += 1) {
    const a = yaw + (i * Math.PI * 2) / 3;
    parts.push({
      geo: new THREE.CylinderGeometry(0.014, 0.014, 0.62, 6),
      color: '#d97706',
      pos: [x + Math.cos(a) * 0.18, y + 0.28, z + Math.sin(a) * 0.18],
      rot: [Math.sin(a) * 0.56, 0, -Math.cos(a) * 0.56],
    });
  }
  parts.push(
    { geo: new THREE.CylinderGeometry(0.018, 0.022, 1.55, 6), color: '#f59e0b', pos: [x, y + 1.05, z] },
    { geo: new THREE.BoxGeometry(0.46, 0.032, 0.032), color: '#1e293b', pos: [x, y + 1.82, z], rot: [0, yaw, 0] },
    { geo: new THREE.BoxGeometry(0.16, 0.12, 0.08), color: '#f59e0b', pos: [x - 0.14 * Math.cos(yaw), y + 1.9, z + 0.14 * Math.sin(yaw)], rot: [0.22, yaw, 0] },
    { geo: new THREE.BoxGeometry(0.16, 0.12, 0.08), color: '#f59e0b', pos: [x + 0.14 * Math.cos(yaw), y + 1.9, z - 0.14 * Math.sin(yaw)], rot: [0.22, yaw, 0] },
    { geo: new THREE.BoxGeometry(0.13, 0.09, 0.015), color: '#fef3c7', pos: [x - 0.14 * Math.cos(yaw), y + 1.89, z + 0.14 * Math.sin(yaw) - 0.04], rot: [0.22, yaw, 0] },
    { geo: new THREE.BoxGeometry(0.13, 0.09, 0.015), color: '#fef3c7', pos: [x + 0.14 * Math.cos(yaw), y + 1.89, z - 0.14 * Math.sin(yaw) - 0.04], rot: [0.22, yaw, 0] }
  );
}

function buildStaticPropsGeo(
  slabY: number,
  frontZ: number,
  greyMode: boolean
): THREE.BufferGeometry {
  const parts: ColoredPart[] = [];

  // 1. Euro-pallet + stacked hollow terracotta bricks (right slab edge: x = 6.95)
  const px = 6.95;
  const pz = frontZ + 0.56;
  parts.push(
    { geo: new THREE.BoxGeometry(1.12, 0.032, 0.72), color: '#9c7244', pos: [px, slabY + 0.11, pz] },
    { geo: new THREE.BoxGeometry(0.12, 0.095, 0.72), color: '#7c5733', pos: [px - 0.48, slabY + 0.048, pz] },
    { geo: new THREE.BoxGeometry(0.12, 0.095, 0.72), color: '#7c5733', pos: [px, slabY + 0.048, pz] },
    { geo: new THREE.BoxGeometry(0.12, 0.095, 0.72), color: '#7c5733', pos: [px + 0.48, slabY + 0.048, pz] }
  );
  const brickColors = ['#ad4e32', '#9e452a', '#b65b3c'];
  for (let row = 0; row < 4; row += 1) {
    for (let i = 0; i < 4; i += 1) {
      const bx = px - 0.36 + i * 0.24;
      const by = slabY + 0.2 + row * 0.145;
      parts.push({
        geo: new THREE.BoxGeometry(0.21, 0.135, 0.52),
        color: brickColors[(row + i) % brickColors.length]!,
        pos: [bx, by, pz],
      });
    }
  }

  // 2. Stack of 4 Portland cement bags (left slab edge: x = -3.85)
  const cx = -3.85;
  const cz = frontZ + 0.58;
  for (let b = 0; b < 4; b += 1) {
    const yaw = (b % 2 === 0 ? 1 : -1) * 0.08;
    const by = slabY + 0.075 + b * 0.135;
    parts.push(
      { geo: new THREE.BoxGeometry(0.58, 0.13, 0.36), color: b % 2 === 0 ? '#a8a29e' : '#9ca3af', pos: [cx, by, cz], rot: [0, yaw, 0] },
      { geo: new THREE.BoxGeometry(0.26, 0.136, 0.366), color: b < 2 ? '#b91c1c' : '#2563eb', pos: [cx, by, cz], rot: [0, yaw, 0] }
    );
  }

  // 3. Four reflective safety cones along outer slab lip
  addSafetyCone(parts, -4.3, slabY, frontZ + 0.96);
  addSafetyCone(parts, -2.85, slabY, frontZ + 0.96);
  addSafetyCone(parts, 5.95, slabY, frontZ + 0.96);
  addSafetyCone(parts, 7.55, slabY, frontZ + 0.96);

  // 4. Yellow folding A-frame caution sign (left-inner edge: x = -2.35)
  const sx = -2.35;
  const sz = frontZ + 0.88;
  parts.push(
    { geo: new THREE.BoxGeometry(0.32, 0.58, 0.025), color: '#d6aa30', pos: [sx, slabY + 0.28, sz + 0.09], rot: [-0.22, 0.25, 0] },
    { geo: new THREE.BoxGeometry(0.32, 0.58, 0.025), color: '#c49728', pos: [sx, slabY + 0.28, sz - 0.09], rot: [0.22, 0.25, 0] },
    { geo: new THREE.CylinderGeometry(0.08, 0.08, 0.03, 3), color: '#24292e', pos: [sx, slabY + 0.36, sz + 0.082], rot: [Math.PI * 0.5 - 0.22, 0.25, 0] }
  );

  // 5. Steel wheelbarrow filled with grey mortar & bricks (right edge: x = 5.45)
  const wx = 5.45;
  const wz = frontZ + 0.72;
  const wyaw = -0.35;
  parts.push(
    // Wheel
    { geo: new THREE.CylinderGeometry(0.18, 0.18, 0.075, 12), color: '#2b2d30', pos: [wx - 0.36, slabY + 0.18, wz], rot: [Math.PI * 0.5, wyaw, 0] },
    // Steel tray + wet mortar heap
    { geo: new THREE.BoxGeometry(0.72, 0.28, 0.50), color: '#cf9e2e', pos: [wx, slabY + 0.40, wz], rot: [0, wyaw, -0.08] },
    { geo: new THREE.SphereGeometry(0.24, 8, 6), color: '#949087', pos: [wx, slabY + 0.52, wz], scale: [1.3, 0.45, 0.9] },
    // Wooden handles & legs
    { geo: new THREE.CylinderGeometry(0.018, 0.018, 0.95, 6), color: '#78502c', pos: [wx + 0.36, slabY + 0.38, wz + 0.16], rot: [0, wyaw, Math.PI * 0.42] },
    { geo: new THREE.CylinderGeometry(0.018, 0.018, 0.95, 6), color: '#78502c', pos: [wx + 0.36, slabY + 0.38, wz - 0.16], rot: [0, wyaw, Math.PI * 0.42] },
    { geo: new THREE.BoxGeometry(0.04, 0.32, 0.04), color: '#475569', pos: [wx + 0.25, slabY + 0.16, wz + 0.16] },
    { geo: new THREE.BoxGeometry(0.04, 0.32, 0.04), color: '#475569', pos: [wx + 0.25, slabY + 0.16, wz - 0.16] }
  );

  // 6. Leaning aluminum extension ladder positioned on the intact left concrete pier (x = -5.12)
  const lx = -5.12;
  const lz = frontZ + 0.42;
  parts.push(
    { geo: new THREE.BoxGeometry(0.042, 3.25, 0.06), color: '#cbd5e1', pos: [lx - 0.22, slabY + 1.56, lz], rot: [-0.22, 0, 0] },
    { geo: new THREE.BoxGeometry(0.042, 3.25, 0.06), color: '#cbd5e1', pos: [lx + 0.22, slabY + 1.56, lz], rot: [-0.22, 0, 0] }
  );
  for (let r = 0; r < 9; r += 1) {
    const ry = slabY + 0.28 + r * 0.34;
    const rz = lz + 0.30 - r * 0.075;
    parts.push({
      geo: new THREE.BoxGeometry(0.44, 0.026, 0.032),
      color: '#94a3b8',
      pos: [lx, ry, rz],
      rot: [-0.22, 0, 0],
    });
  }

  // 7. Concrete mixer steel A-frame, rubber wheels, and motor box (x = -3.15)
  const mx = -3.15;
  const mz = frontZ + 0.68;
  parts.push(
    { geo: new THREE.BoxGeometry(0.92, 0.055, 0.64), color: '#334155', pos: [mx, slabY + 0.22, mz] },
    { geo: new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), color: '#111827', pos: [mx - 0.36, slabY + 0.18, mz + 0.32], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), color: '#111827', pos: [mx - 0.36, slabY + 0.18, mz - 0.32], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.BoxGeometry(0.055, 0.68, 0.055), color: '#475569', pos: [mx + 0.22, slabY + 0.56, mz - 0.22] },
    { geo: new THREE.BoxGeometry(0.055, 0.68, 0.055), color: '#475569', pos: [mx + 0.22, slabY + 0.56, mz + 0.22] },
    { geo: new THREE.BoxGeometry(0.56, 0.05, 0.50), color: '#334155', pos: [mx + 0.0, slabY + 0.66, mz], rot: [0, 0, 0.55] },
    { geo: new THREE.BoxGeometry(0.28, 0.34, 0.32), color: '#d46a2c', pos: [mx + 0.36, slabY + 0.52, mz] }
  );

  // 8. Twin-head halogen tripod work floodlight (right slab edge: x = 7.45)
  addTripodLamp(parts, 7.45, slabY, frontZ + 0.72, -0.5);

  // 9. Protruding rusted steel rebar rods at far slab corners
  for (let i = 0; i < 4; i += 1) {
    parts.push({
      geo: new THREE.CylinderGeometry(0.011, 0.011, 0.52, 5),
      color: '#6b3a24',
      pos: [-4.68 + i * 0.14, slabY + 0.22 + (i % 2) * 0.06, frontZ + 0.08],
      rot: [0.22, 0.12, -0.18],
    });
    parts.push({
      geo: new THREE.CylinderGeometry(0.011, 0.011, 0.5, 5),
      color: '#6b3a24',
      pos: [7.62 + i * 0.11, slabY + 0.2 + (i % 2) * 0.05, frontZ + 0.08],
      rot: [0.18, -0.14, 0.15],
    });
  }

  // 10. Two slender rebar posts supporting the low front caution tape
  parts.push(
    { geo: new THREE.CylinderGeometry(0.016, 0.018, 0.72, 6), color: '#5c3c28', pos: [-4.3, slabY + 0.36, frontZ + 1.04] },
    { geo: new THREE.CylinderGeometry(0.016, 0.018, 0.72, 6), color: '#5c3c28', pos: [-2.85, slabY + 0.36, frontZ + 1.04] },
    { geo: new THREE.CylinderGeometry(0.016, 0.018, 0.72, 6), color: '#5c3c28', pos: [5.95, slabY + 0.36, frontZ + 1.04] },
    { geo: new THREE.CylinderGeometry(0.016, 0.018, 0.72, 6), color: '#5c3c28', pos: [7.55, slabY + 0.36, frontZ + 1.04] }
  );

  return mergeColoredParts(parts, greyMode);
}

function buildMixerDrumGeo(greyMode: boolean): THREE.BufferGeometry {
  return mergeColoredParts(
    [
      { geo: new THREE.CylinderGeometry(0.32, 0.28, 0.42, 12), color: '#d69e2e', pos: [0, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.22, 0.32, 0.28, 12), color: '#d46a2c', pos: [0, 0.34, 0] },
      { geo: new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10), color: '#1f2937', pos: [0, 0.47, 0] },
      // External mixing flange ribs
      { geo: new THREE.BoxGeometry(0.68, 0.05, 0.05), color: '#cbd5e1', pos: [0, -0.02, 0] },
      { geo: new THREE.BoxGeometry(0.05, 0.05, 0.68), color: '#cbd5e1', pos: [0, -0.02, 0] },
    ],
    greyMode
  );
}

function buildCautionTapeGeo(
  slabY: number,
  frontZ: number,
  greyMode: boolean
): THREE.BufferGeometry {
  const parts: ColoredPart[] = [];
  const spans: Array<[number, number]> = [
    [-4.3, -2.85],
    [5.95, 7.55],
  ];
  for (const [x0, x1] of spans) {
    const segs = 10;
    const step = (x1 - x0) / segs;
    for (let i = 0; i < segs; i += 1) {
      const cx = x0 + (i + 0.5) * step;
      const u = (i + 0.5) / segs;
      const sag = Math.sin(u * Math.PI) * 0.075;
      parts.push({
        geo: new THREE.BoxGeometry(step * 1.02, 0.052, 0.012),
        color: i % 2 === 0 ? '#be3632' : '#ece6d9',
        pos: [cx, slabY + 0.60 - sag, frontZ + 1.04],
      });
    }
  }
  return mergeColoredParts(parts, greyMode);
}

export function createSiteProps(
  wallOrigin: THREE.Vector3,
  wallExtent: THREE.Vector3,
  isMobile: boolean,
  greyMode: boolean
): SitePropsController {
  const group = new THREE.Group();
  group.name = 'SITE_props';

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.14,
  });

  const slabY = wallOrigin.y;
  const frontZ = wallExtent.z;

  const staticGeo = buildStaticPropsGeo(slabY, frontZ, greyMode);
  const staticMesh = new THREE.Mesh(staticGeo, sharedMat);
  staticMesh.castShadow = !isMobile;
  staticMesh.receiveShadow = true;
  group.add(staticMesh);

  const drumGeo = buildMixerDrumGeo(greyMode);
  const drumPivot = new THREE.Group();
  drumPivot.position.set(-3.1, slabY + 0.72, frontZ + 0.68);
  drumPivot.rotation.set(0.14, 0.12, 0.58);
  const drumMesh = new THREE.Mesh(drumGeo, sharedMat);
  drumMesh.castShadow = !isMobile;
  drumPivot.add(drumMesh);
  group.add(drumPivot);

  const tapeGeo = buildCautionTapeGeo(slabY, frontZ, greyMode);
  const tapeMesh = new THREE.Mesh(tapeGeo, sharedMat);
  tapeMesh.castShadow = false;
  group.add(tapeMesh);

  function update(elapsed: number, isNight: boolean, workersActive: boolean): void {
    const drumSpeed = workersActive ? 1.85 : isNight ? 0.35 : 0.72;
    drumPivot.children[0]!.rotation.y = elapsed * drumSpeed;
    // Gentle breeze sway on outer caution tapes.
    tapeMesh.position.z = Math.sin(elapsed * 2.4) * 0.018;
    tapeMesh.position.y = Math.sin(elapsed * 3.1) * 0.008;
  }

  function dispose(): void {
    staticGeo.dispose();
    drumGeo.dispose();
    tapeGeo.dispose();
    sharedMat.dispose();
  }

  return { group, update, dispose };
}
