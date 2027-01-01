/**
 * Shared vertex-color geometry batching helper used by siteProps and workersMesh.
 */

import * as THREE from 'three';

export interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: string;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

export function mergeColoredParts(
  parts: ColoredPart[],
  greyMode = false
): THREE.BufferGeometry {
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
