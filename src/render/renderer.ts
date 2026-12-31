/**
 * WebGL2 renderer for Partial Sea View (M1: full grey blockout scene).
 * Loads ./assets/blockout.glb, mounts ANCHOR_* empties, draws breakable wall
 * and Rapier debris pool. Reads sim state only; never mutates it.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CAMERA_PARALLAX,
  DEBRIS_POOL,
  GULET_DRIFT,
  PIXEL_RATIO_CAP,
} from '../sim/balance';
import type { SimEvent, SimRenderSnapshot, SimState } from '../sim/sim';
import type { WallState } from '../sim/wall';
import { createDebrisPool, type DebrisController } from './debris';
import { createWallMesh, type WallMeshController } from './wallMesh';

export interface RenderStats {
  triangles: number;
  drawCalls: number;
  activeDebris: number;
  debrisPoolSize: number;
  usingRapier: boolean;
  pixelRatio: number;
  width: number;
  height: number;
}

export interface AimTarget {
  col: number;
  row: number;
  worldPoint: THREE.Vector3;
}

export interface GameRenderer {
  resize(width: number, height: number): void;
  raycastWall(ndcX: number, ndcY: number): AimTarget | null;
  setAimMarker(target: AimTarget | null): void;
  applySimEvents(wall: WallState, events: SimEvent[]): void;
  syncWall(wall: WallState): void;
  resetDebris(): void;
  stepPhysics(dt: number): void;
  updateParallax(ndcX: number, ndcY: number, dt: number): void;
  render(
    prev: SimRenderSnapshot,
    curr: SimRenderSnapshot,
    alpha: number
  ): RenderStats;
  projectWallCellToScreen(col: number, row: number): { x: number; y: number };
  dispose(): void;
}

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  isMobile: boolean;
  initialWall: WallState;
  seed: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function requireObject(root: THREE.Object3D, name: string): THREE.Object3D {
  const obj = root.getObjectByName(name);
  if (!obj) {
    throw new Error(`Missing required GLB object/anchor: ${name}`);
  }
  return obj;
}

function getWorldPosition(obj: THREE.Object3D): THREE.Vector3 {
  const out = new THREE.Vector3();
  obj.getWorldPosition(out);
  return out;
}

export async function createSceneRenderer(
  options: RendererOptions
): Promise<GameRenderer> {
  const { canvas, isMobile, initialWall, seed } = options;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const pixelRatioCap = isMobile
    ? PIXEL_RATIO_CAP.mobile
    : PIXEL_RATIO_CAP.desktop;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));

  const scene = new THREE.Scene();
  // Neutral grey sky + light aerial perspective for M1 grey approval.
  scene.background = new THREE.Color('#cfd5db');
  scene.fog = new THREE.FogExp2(0xcfd5db, 0.00055);

  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.loadAsync('./assets/blockout.glb');
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);

  // Extract single-source-of-truth anchors from blockout.glb.
  const anchorCam = requireObject(root, 'ANCHOR_camera');
  const anchorTarget = requireObject(root, 'ANCHOR_camera_target');
  const anchorWallOrigin = requireObject(root, 'ANCHOR_wall_origin');
  const anchorWallExtent = requireObject(root, 'ANCHOR_wall_extent');
  const anchorHammer = requireObject(root, 'ANCHOR_hammer');
  const anchorDebrisFloor = requireObject(root, 'ANCHOR_debris_floor');
  const anchorGulet01 = requireObject(root, 'ANCHOR_gulet_path_01');
  const anchorGulet02 = requireObject(root, 'ANCHOR_gulet_path_02');

  const baseCamPos = getWorldPosition(anchorCam);
  const baseCamTarget = getWorldPosition(anchorTarget);
  const wallOrigin = getWorldPosition(anchorWallOrigin);
  const wallExtent = getWorldPosition(anchorWallExtent);
  const debrisFloorPos = getWorldPosition(anchorDebrisFloor);
  const guletStart = getWorldPosition(anchorGulet01);
  const guletEnd = getWorldPosition(anchorGulet02);

  // Slight grey value differentiation strictly in greyscale so silhouettes read clearly.
  const GREY_SHADE_BY_NAME: Record<string, string> = {
    HOTEL_facade: '#bdbdbd',
    HOTEL_balconies: '#a4a4a4',
    BALCONY_wall: '#d2d2d2',
    BALCONY_shutter: '#747474',
    BALCONY_plant: '#666666',
    BEACH_sand: '#cacaca',
    BEACH_props: '#aeaeae',
    SEA_plane: '#5f6770',
    ISLANDS_mesh: '#8d949b',
    GULET_hull: '#dcdcdc',
    BOATS_distant: '#e2e2e2',
    HAMMER_model: '#828282',
  };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const shade = GREY_SHADE_BY_NAME[node.name] ?? '#9e9e9e';
    const mat = new THREE.MeshStandardMaterial({
      color: shade,
      roughness: node.name === 'SEA_plane' ? 0.52 : 0.88,
      metalness: node.name === 'HAMMER_model' ? 0.2 : 0.0,
      side:
        node.name === 'GULET_hull' ||
        node.name === 'BOATS_distant' ||
        node.name === 'SEA_plane'
          ? THREE.DoubleSide
          : THREE.FrontSide,
    });
    node.material = mat;
    const isFarTerrain =
      node.name === 'SEA_plane' ||
      node.name === 'ISLANDS_mesh' ||
      node.name === 'BOATS_distant';
    node.castShadow = !isFarTerrain;
    node.receiveShadow = node.name !== 'BOATS_distant';
  });

  // Camera configured from ANCHOR_camera -> ANCHOR_camera_target.
  const camera = new THREE.PerspectiveCamera(
    CAMERA_PARALLAX.baseFov,
    1,
    0.15,
    4000
  );
  camera.position.copy(baseCamPos);
  camera.lookAt(baseCamTarget);
  scene.add(camera);

  // Mount hammer to camera rig using ANCHOR_hammer converted into camera-local space.
  camera.updateMatrixWorld(true);
  const hammerModel = requireObject(root, 'HAMMER_model');
  const hammerRig = new THREE.Group();
  hammerRig.name = 'RIG_hammer';
  const hammerWorldPos = getWorldPosition(anchorHammer);
  hammerRig.position.copy(camera.worldToLocal(hammerWorldPos));
  // Frame the Y-up hammer handle upward-left from the bottom-right corner.
  hammerRig.rotation.set(0.18, -0.45, 0.56);
  const hammerRestPos = hammerRig.position.clone();
  const hammerRestQuat = hammerRig.quaternion.clone();
  hammerModel.removeFromParent();
  hammerModel.position.set(0, 0, 0);
  hammerModel.rotation.set(0, 0, 0);
  hammerModel.scale.set(1, 1, 1);
  hammerRig.add(hammerModel);
  camera.add(hammerRig);

  const guletObj = requireObject(root, 'GULET_hull');

  // Lighting aligned with reference/shaders/godot_lighting_settings.gd
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(-28, 22, 22);
  sun.castShadow = true;
  const shadowSize = isMobile ? 512 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 110;
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight(0xf2f4f7, 0x62676d, 0.85);
  scene.add(hemi);

  // Breakable wall InstancedMesh controller.
  const wallBounds = {
    origin: new THREE.Vector3(
      Math.min(wallOrigin.x, wallExtent.x),
      Math.min(wallOrigin.y, wallExtent.y),
      Math.min(wallOrigin.z, wallExtent.z)
    ),
    extent: new THREE.Vector3(
      Math.max(wallOrigin.x, wallExtent.x),
      Math.max(wallOrigin.y, wallExtent.y),
      Math.max(wallOrigin.z, wallExtent.z)
    ),
  };
  const wallMesh: WallMeshController = createWallMesh(wallBounds, initialWall);
  scene.add(wallMesh.group);

  // Rapier falling debris pool.
  const debris: DebrisController = await createDebrisPool(
    isMobile,
    debrisFloorPos,
    seed + 99
  );
  scene.add(debris.group);

  // Minimal subtle aim marker ring on the wall plane.
  const aimGeo = new THREE.RingGeometry(0.14, 0.2, 20);
  const aimMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const aimMarker = new THREE.Mesh(aimGeo, aimMat);
  aimMarker.visible = false;
  scene.add(aimMarker);

  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const currentParallax = new THREE.Vector2(0, 0);
  const targetParallax = new THREE.Vector2(0, 0);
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
    const aspect = width / height;
    camera.aspect = aspect;

    // Dynamically widen FOV on portrait viewports so the full 12.8 m wall fits.
    if (aspect < CAMERA_PARALLAX.minLandscapeAspect) {
      const t = Math.min(
        1,
        (CAMERA_PARALLAX.minLandscapeAspect - aspect) /
          (CAMERA_PARALLAX.minLandscapeAspect - 0.45)
      );
      camera.fov = lerp(
        CAMERA_PARALLAX.baseFov,
        CAMERA_PARALLAX.maxPortraitFov,
        t
      );
    } else {
      camera.fov = CAMERA_PARALLAX.baseFov;
    }
    camera.updateProjectionMatrix();
  }

  function raycastWall(ndcX: number, ndcY: number): AimTarget | null {
    ndcVec.set(ndcX, ndcY);
    raycaster.setFromCamera(ndcVec, camera);
    const hit = wallMesh.raycastWall(raycaster);
    if (!hit) {
      return null;
    }
    return {
      col: hit.col,
      row: hit.row,
      worldPoint: hit.worldPoint,
    };
  }

  function setAimMarker(target: AimTarget | null): void {
    if (!target) {
      aimMarker.visible = false;
      return;
    }
    const center = wallMesh.getCellWorldCenter(target.col, target.row);
    aimMarker.position.set(center.x, center.y, wallBounds.extent.z + 0.31);
    aimMarker.visible = true;
  }

  function applySimEvents(wall: WallState, events: SimEvent[]): void {
    if (events.length === 0) {
      return;
    }
    wallMesh.applyEvents(wall, events);

    for (const ev of events) {
      if (ev.type === 'cell_broken') {
        const cellPos = wallMesh.getCellWorldCenter(ev.col, ev.row);
        const impactPos = wallMesh.getCellWorldCenter(ev.impactCol, ev.impactRow);
        const count =
          ev.cause === 'hit'
            ? DEBRIS_POOL.chunksPerDirectHit
            : DEBRIS_POOL.chunksPerCollapse;
        for (let i = 0; i < count; i += 1) {
          debris.spawnChunk(cellPos, impactPos, ev.material, ev.cause);
        }
      }
    }
  }

  function syncWall(wall: WallState): void {
    wallMesh.syncAll(wall);
  }

  function resetDebris(): void {
    debris.clear();
  }

  function stepPhysics(dt: number): void {
    debris.stepPhysics(dt);
  }

  function updateParallax(ndcX: number, ndcY: number, dt: number): void {
    targetParallax.set(
      Math.max(-1, Math.min(1, ndcX)),
      Math.max(-1, Math.min(1, ndcY))
    );
    const blend = 1 - Math.exp(-CAMERA_PARALLAX.smoothing * dt);
    currentParallax.lerp(targetParallax, blend);

    camera.position.set(
      baseCamPos.x + currentParallax.x * CAMERA_PARALLAX.maxOffsetX,
      baseCamPos.y + currentParallax.y * CAMERA_PARALLAX.maxOffsetY,
      baseCamPos.z
    );
    camera.lookAt(baseCamTarget);
  }

  const swingEuler = new THREE.Euler();
  const swingQuat = new THREE.Quaternion();
  const guletPos = new THREE.Vector3();

  function render(
    prev: SimRenderSnapshot,
    curr: SimRenderSnapshot,
    alpha: number
  ): RenderStats {
    const t = Math.max(0, Math.min(1, alpha));
    const swingProgress = lerp(prev.swingProgress, curr.swingProgress, t);

    // Animate hammer swing: crisp wind-up -> strike -> return.
    if (swingProgress > 0.001) {
      const p = 1 - swingProgress; // 0 at hit start -> 1 at rest
      let pitch = 0;
      let yaw = 0;
      let pushZ = 0;
      if (p < 0.25) {
        const u = p / 0.25;
        pitch = 0.42 * u;
        yaw = -0.18 * u;
        pushZ = 0.14 * u;
      } else if (p < 0.52) {
        const u = (p - 0.25) / 0.27;
        pitch = lerp(0.42, -0.78, u * u);
        yaw = lerp(-0.18, 0.26, u);
        pushZ = lerp(0.14, -0.34, u);
      } else {
        const u = (p - 0.52) / 0.48;
        const ease = 1 - (1 - u) * (1 - u);
        pitch = lerp(-0.78, 0, ease);
        yaw = lerp(0.26, 0, ease);
        pushZ = lerp(-0.34, 0, ease);
      }
      swingEuler.set(pitch, yaw, 0);
      swingQuat.setFromEuler(swingEuler);
      hammerRig.quaternion.copy(hammerRestQuat).multiply(swingQuat);
      hammerRig.position.set(
        hammerRestPos.x,
        hammerRestPos.y - pitch * 0.08,
        hammerRestPos.z + pushZ
      );
    } else {
      // Subtle breathing idle sway.
      const elapsed = lerp(prev.elapsedSeconds, curr.elapsedSeconds, t);
      hammerRig.position.set(
        hammerRestPos.x,
        hammerRestPos.y + Math.sin(elapsed * 2.1) * 0.012,
        hammerRestPos.z
      );
      hammerRig.quaternion.copy(hammerRestQuat);
    }

    // Drift gulet smoothly between ANCHOR_gulet_path_01 and ANCHOR_gulet_path_02.
    const guletPhase = lerp(prev.guletPhase, curr.guletPhase, t);
    const driftT = 0.5 + 0.5 * Math.sin(guletPhase * Math.PI * 2);
    const elapsed = lerp(prev.elapsedSeconds, curr.elapsedSeconds, t);
    guletPos.lerpVectors(guletStart, guletEnd, driftT);
    guletPos.y += Math.sin(elapsed * GULET_DRIFT.bobSpeed) * GULET_DRIFT.bobAmplitude;
    guletObj.position.copy(guletPos);

    debris.renderInterpolated(t);

    renderer.render(scene, camera);

    return {
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      activeDebris: debris.getActiveCount(),
      debrisPoolSize: debris.poolSize,
      usingRapier: debris.usingRapier,
      pixelRatio: renderer.getPixelRatio(),
      width,
      height,
    };
  }

  function projectWallCellToScreen(
    col: number,
    row: number
  ): { x: number; y: number } {
    camera.updateMatrixWorld(true);
    const world = wallMesh.getCellWorldCenter(col, row);
    world.z = wallBounds.extent.z;
    world.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (world.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-world.y * 0.5 + 0.5) * rect.height,
    };
  }

  function dispose(): void {
    canvas.removeEventListener('webglcontextlost', onContextLost);
    wallMesh.dispose();
    debris.dispose();
    aimGeo.dispose();
    aimMat.dispose();
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        if (Array.isArray(node.material)) {
          for (const m of node.material) m.dispose();
        } else {
          node.material.dispose();
        }
      }
    });
    renderer.dispose();
  }

  return {
    resize,
    raycastWall,
    setAimMarker,
    applySimEvents,
    syncWall,
    resetDebris,
    stepPhysics,
    updateParallax,
    render,
    projectWallCellToScreen,
    dispose,
  };
}
