/**
 * WebGL2 renderer for Partial Sea View (M0: grey box on a blue sea).
 * Reads simulation state only; never mutates it.
 */

import * as THREE from 'three';
import { M0_SCENE, PIXEL_RATIO_CAP } from '../sim/balance';
import type { SimState } from '../sim/sim';

export interface RenderStats {
  triangles: number;
  drawCalls: number;
  pixelRatio: number;
  width: number;
  height: number;
}

export interface GameRenderer {
  resize(width: number, height: number): void;
  render(prev: SimState, curr: SimState, alpha: number): RenderStats;
  dispose(): void;
}

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  isMobile: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createRenderer(options: RendererOptions): GameRenderer {
  const { canvas, isMobile } = options;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const pixelRatioCap = isMobile
    ? PIXEL_RATIO_CAP.mobile
    : PIXEL_RATIO_CAP.desktop;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fc4e8');
  scene.fog = new THREE.FogExp2(0xa9c0cc, 0.0025);

  const camera = new THREE.PerspectiveCamera(
    M0_SCENE.cameraFov,
    1,
    M0_SCENE.cameraNear,
    M0_SCENE.cameraFar
  );
  camera.position.set(
    M0_SCENE.cameraPos[0],
    M0_SCENE.cameraPos[1],
    M0_SCENE.cameraPos[2]
  );
  camera.lookAt(
    M0_SCENE.cameraTarget[0],
    M0_SCENE.cameraTarget[1],
    M0_SCENE.cameraTarget[2]
  );

  // Lighting aligned with reference/shaders/godot_lighting_settings.gd
  const sun = new THREE.DirectionalLight(0xffe6c2, 2.2);
  sun.position.set(-20, 15.5, 15.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight(0xb9d8f0, 0x3b6e8c, 0.9);
  scene.add(hemi);

  // Blue Aegean sea plane
  const seaGeo = new THREE.PlaneGeometry(1600, 1600, 1, 1);
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x0f7ab0,
    roughness: 0.35,
    metalness: 0.05,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.y = M0_SCENE.seaLevel;
  seaMesh.receiveShadow = true;
  scene.add(seaMesh);

  // Grey blockout box
  const [bw, bh, bd] = M0_SCENE.boxSize;
  const boxGeo = new THREE.BoxGeometry(bw, bh, bd);
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x9a9a9a,
    roughness: 0.85,
    metalness: 0.0,
  });
  const boxMesh = new THREE.Mesh(boxGeo, boxMat);
  boxMesh.castShadow = true;
  boxMesh.receiveShadow = true;
  scene.add(boxMesh);

  let width = 1;
  let height = 1;

  const onContextLost = (event: Event): void => {
    event.preventDefault();
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);

  function resize(nextWidth: number, nextHeight: number): void {
    width = Math.max(1, Math.floor(nextWidth));
    height = Math.max(1, Math.floor(nextHeight));
    const currentDpr = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render(prev: SimState, curr: SimState, alpha: number): RenderStats {
    const t = Math.max(0, Math.min(1, alpha));
    boxMesh.position.y = lerp(prev.boxY, curr.boxY, t);
    boxMesh.rotation.y = lerp(prev.boxRotY, curr.boxRotY, t);

    renderer.render(scene, camera);

    return {
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      pixelRatio: renderer.getPixelRatio(),
      width,
      height,
    };
  }

  function dispose(): void {
    canvas.removeEventListener('webglcontextlost', onContextLost, false);
    seaGeo.dispose();
    seaMat.dispose();
    boxGeo.dispose();
    boxMat.dispose();
    renderer.dispose();
  }

  return { resize, render, dispose };
}
