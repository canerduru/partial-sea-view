/**
 * WebGL2 renderer for Partial Sea View (M2: grey blockout + feel, cracks,
 * dust/chips, 3 tool silhouettes, weak spot ring, evening transition + tea).
 * Reads sim state only; never mutates it.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CAMERA_PARALLAX,
  DEBRIS_POOL,
  GULET_DRIFT,
  PIXEL_RATIO_CAP,
} from '../sim/balance';
import type { ToolId } from '../sim/economy';
import type { SimEvent, SimRenderSnapshot } from '../sim/sim';
import { findHittableCell, type WallEvent, type WallState } from '../sim/wall';
import { findWorkerAtCell, type WorkersState } from '../sim/workers';
import { createCrackDecals } from './cracks';
import { createCoastalLife } from './coastalLife';
import { createDebrisPool, type DebrisController } from './debris';
import { createParticleSystem } from './particles';
import { createSeaMaterial } from './shaders/sea';
import { createSkyDome } from './shaders/sky';
import { createDressedMaterial, GLB_MATERIAL_SPECS } from './shaders/surface';
import { createSiteProps } from './siteProps';
import { createWallMesh, type WallMeshController } from './wallMesh';
import { createWorkersMesh } from './workersMesh';

export type QualityTier = 'high' | 'medium' | 'low';

export interface RenderStats {
  triangles: number;
  drawCalls: number;
  activeDebris: number;
  debrisPoolSize: number;
  usingRapier: boolean;
  qualityLevel: QualityTier;
  pixelRatio: number;
  width: number;
  height: number;
}

export interface AimTarget {
  col: number;
  row: number;
  worldPoint: THREE.Vector3;
  workerId: number | null;
}

export interface GameRenderer {
  resize(width: number, height: number): void;
  raycastWall(
    ndcX: number,
    ndcY: number,
    wall: WallState,
    workers?: WorkersState
  ): AimTarget | null;
  setAimMarker(
    target: AimTarget | null,
    isWeakSpot?: boolean,
    isWorkerDanger?: boolean
  ): void;
  setWeakSpot(wall: WallState): void;
  setActiveTool(toolId: ToolId): void;
  setReduceShake(enabled: boolean): void;
  setEveningMode(enabled: boolean): void;
  setTeaGlassVisible(visible: boolean): void;
  addLookPan(deltaWorldX: number, deltaWorldY: number): void;
  setQualityLevel(level: QualityTier): void;
  setGuletPhaseForCapture(phase: number | null): void;
  applySimEvents(wall: WallState, events: SimEvent[]): void;
  syncWall(wall: WallState): void;
  resetVisuals(wall: WallState): void;
  stepPhysics(dt: number): void;
  updateParallax(ndcX: number, ndcY: number, dt: number): void;
  render(
    prev: SimRenderSnapshot,
    curr: SimRenderSnapshot,
    alpha: number
  ): RenderStats;
  projectWallCellToScreen(col: number, row: number): { x: number; y: number };
  projectWorkerToScreen(workerId: number): { x: number; y: number } | null;
  getToolTipScreenPoint(): { x: number; y: number } | null;
  getLastImpactToolTipScreenPoint(): { x: number; y: number } | null;
  dispose(): void;
}

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  isMobile: boolean;
  initialWall: WallState;
  seed: number;
  greyMode?: boolean;
  workersEnabled?: boolean;
  onContextLost?: () => void;
  onContextRestored?: () => void;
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

function createSledgehammerMesh(dressed: boolean, isMobile: boolean): THREE.Group {
  const group = new THREE.Group();
  const handleMat = dressed
    ? createDressedMaterial('sledge_wood', '#a9773f', 'wood', 0.55, 0.0, isMobile)
    : new THREE.MeshStandardMaterial({ color: 0x6f6f6f, roughness: 0.85 });
  const headMat = dressed
    ? createDressedMaterial('sledge_steel', '#7d858c', 'steel', 0.36, 0.85, isMobile)
    : new THREE.MeshStandardMaterial({ color: 0x52565a, roughness: 0.5, metalness: 0.35 });
  const gloveMat = dressed
    ? createDressedMaterial('sledge_glove', '#b58a45', 'leather', 0.78, 0.0, isMobile)
    : handleMat;
  const cuffMat = dressed
    ? createDressedMaterial('sledge_cuff', '#2b3238', 'leather', 0.82, 0.0, isMobile)
    : handleMat;

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.028, 1.05, 10),
    handleMat
  );
  shaft.position.set(0, 0.25, 0);
  shaft.castShadow = true;
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.074, 0.074, 0.34, 8),
    headMat
  );
  head.rotation.z = Math.PI * 0.5;
  head.position.set(0, 0.72, 0);
  head.castShadow = true;
  group.add(head);

  const hand = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.072, 1),
    gloveMat
  );
  hand.scale.set(1.1, 0.9, 1.25);
  hand.position.set(0.02, -0.04, 0.02);
  group.add(hand);

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.062, 0.14, 10),
    cuffMat
  );
  cuff.position.set(0.08, -0.18, 0.07);
  cuff.rotation.set(0.35, 0, -0.35);
  group.add(cuff);

  return group;
}

function createJackhammerMesh(dressed: boolean, isMobile: boolean): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = dressed
    ? createDressedMaterial('jack_body', '#d19a38', 'metal', 0.42, 0.35, isMobile)
    : new THREE.MeshStandardMaterial({ color: 0x5a5f64, roughness: 0.45, metalness: 0.4 });
  const steelMat = dressed
    ? createDressedMaterial('jack_steel', '#858d94', 'steel', 0.32, 0.88, isMobile)
    : bodyMat;
  const gripMat = dressed
    ? createDressedMaterial('jack_grip', '#2b3036', 'leather', 0.82, 0.0, isMobile)
    : new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.8 });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.062, 0.58, 12),
    bodyMat
  );
  body.position.set(0, 0.34, 0);
  body.castShadow = true;
  group.add(body);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10),
    gripMat
  );
  collar.position.set(0, 0.0, 0);
  group.add(collar);

  const chisel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.008, 0.36, 8),
    steelMat
  );
  chisel.rotation.x = Math.PI * 0.5;
  chisel.position.set(0, 0.56, -0.2);
  chisel.castShadow = true;
  group.add(chisel);

  const handles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.38, 10),
    gripMat
  );
  handles.rotation.z = Math.PI * 0.5;
  handles.position.set(0, 0.62, 0.04);
  group.add(handles);

  return group;
}

function createTeaGlassMesh(dressed: boolean): THREE.Group {
  const group = new THREE.Group();
  const saucerMat = new THREE.MeshStandardMaterial({
    color: dressed ? 0xf5f2eb : 0xd8dce0,
    roughness: dressed ? 0.22 : 0.35,
  });
  const teaMat = new THREE.MeshStandardMaterial({
    color: dressed ? 0x8a1c0c : 0x8f4024,
    roughness: dressed ? 0.14 : 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: dressed ? 0.82 : 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fa,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: dressed ? 0.42 : 0.65,
  });

  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.072, 0.018, 22),
    saucerMat
  );
  group.add(saucer);

  if (dressed) {
    const crimsonRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.098, 0.003, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xb8262c, roughness: 0.25 })
    );
    crimsonRim.rotation.x = Math.PI * 0.5;
    crimsonRim.position.y = 0.009;
    group.add(crimsonRim);

    const spoonMat = new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: 0.18,
      metalness: 0.92,
    });
    const spoon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0035, 0.0025, 0.11, 6),
      spoonMat
    );
    spoon.rotation.z = Math.PI * 0.5;
    spoon.rotation.y = 0.38;
    spoon.position.set(0.06, 0.014, 0.042);
    group.add(spoon);
  }

  // Classic thin-waisted Turkish tulip glass (ince belli).
  const teaLower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.046, 0.078, 18),
    teaMat
  );
  teaLower.position.y = 0.048;
  group.add(teaLower);

  const glassUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.032, 0.056, 18),
    rimMat
  );
  glassUpper.position.y = 0.114;
  group.add(glassUpper);

  return group;
}

function resolveNamedAncestor(
  node: THREE.Object3D,
  knownNames: ReadonlySet<string>
): string {
  let curr: THREE.Object3D | null = node;
  while (curr) {
    if (knownNames.has(curr.name)) {
      return curr.name;
    }
    curr = curr.parent;
  }
  return node.name;
}

const KNOWN_SCENE_OBJECTS = new Set<string>([
  'HOTEL_facade',
  'HOTEL_balconies',
  'BALCONY_wall',
  'BALCONY_shutter',
  'BALCONY_plant',
  'BEACH_sand',
  'BEACH_props',
  'SEA_plane',
  'ISLANDS_mesh',
  'GULET_hull',
  'BOATS_distant',
  'HAMMER_model',
  'SLEDGE_model',
  'JACK_model',
]);

export async function createSceneRenderer(
  options: RendererOptions
): Promise<GameRenderer> {
  const {
    canvas,
    isMobile,
    initialWall,
    seed,
    greyMode = false,
    workersEnabled = false,
  } = options;
  const dressed = !greyMode;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = dressed ? 1.02 : 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let qualityLevel: QualityTier = isMobile ? 'medium' : 'high';
  let pixelRatioCap = getCapForQuality(qualityLevel);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));

  function getCapForQuality(level: QualityTier): number {
    if (level === 'high') {
      return isMobile ? PIXEL_RATIO_CAP.mobile : PIXEL_RATIO_CAP.desktop;
    }
    if (level === 'medium') {
      return isMobile ? 1.0 : 1.25;
    }
    return isMobile ? 0.85 : 1.0;
  }

  const daySky = new THREE.Color(dressed ? '#a9c0cc' : '#cfd5db');
  const eveningSky = new THREE.Color(dressed ? '#e2986b' : '#c79f84');
  const daySunColor = new THREE.Color(dressed ? '#ffecd1' : '#ffffff');
  const eveningSunColor = new THREE.Color(dressed ? '#ff9f5a' : '#ffb574');
  const dayHemiSky = new THREE.Color(dressed ? '#c7dff2' : '#f2f4f7');
  const eveningHemiSky = new THREE.Color(dressed ? '#e6a882' : '#e3b896');
  const dayHemiGround = new THREE.Color(dressed ? '#8c7b64' : '#62676d');
  const eveningHemiGround = new THREE.Color(dressed ? '#6e5244' : '#62676d');

  const scene = new THREE.Scene();
  scene.background = daySky.clone();
  const fog = new THREE.FogExp2(daySky.getHex(), dressed ? 0.00052 : 0.00055);
  scene.fog = fog;

  const skyDome = dressed ? createSkyDome(isMobile) : null;
  if (skyDome) {
    scene.add(skyDome.mesh);
  }
  const seaShader = dressed ? createSeaMaterial(isMobile) : null;
  const materialCache = new Map<string, THREE.Material>();

  const gltfLoader = new GLTFLoader();
  const gltfPath = dressed ? './assets/scene.glb' : './assets/blockout.glb';
  const gltf = await gltfLoader.loadAsync(gltfPath);
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);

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

  const foregroundOccluders: THREE.Object3D[] = [];
  for (const name of ['BALCONY_wall', 'BALCONY_shutter', 'BALCONY_plant']) {
    const obj = root.getObjectByName(name);
    if (obj) {
      foregroundOccluders.push(obj);
    }
  }

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const logicalName = resolveNamedAncestor(node, KNOWN_SCENE_OBJECTS);
    const isFarTerrain =
      logicalName === 'SEA_plane' ||
      logicalName === 'ISLANDS_mesh' ||
      logicalName === 'BOATS_distant';

    if (dressed) {
      const origMat = Array.isArray(node.material)
        ? node.material[0]
        : node.material;
      const matName = origMat?.name || '';

      if (logicalName === 'SEA_plane' && seaShader) {
        node.material = seaShader.material;
      } else {
        const hasVCol = Boolean(node.geometry.attributes.color);
        const isTool =
          logicalName === 'HAMMER_model' ||
          logicalName === 'SLEDGE_model' ||
          logicalName === 'JACK_model';
        const cacheKey = `${matName}:${hasVCol ? 'vc' : 'nc'}:${isTool ? 'os' : 'ws'}`;
        let cached = materialCache.get(cacheKey);
        if (!cached) {
          const spec = GLB_MATERIAL_SPECS[matName];
          const baseColor = hasVCol
            ? new THREE.Color(0xffffff)
            : origMat instanceof THREE.MeshStandardMaterial
              ? origMat.color.clone()
              : new THREE.Color(spec?.defaultHex ?? '#b8b2a8');
          if (spec) {
            cached = createDressedMaterial(
              matName,
              baseColor,
              spec.kind,
              spec.rough,
              spec.metal,
              isMobile,
              Boolean(
                spec.doubleSide ||
                  logicalName === 'BOATS_distant' ||
                  logicalName === 'GULET_hull'
              ),
              hasVCol,
              isTool
            );
          } else {
            cached = new THREE.MeshStandardMaterial({
              name: matName || logicalName,
              color: baseColor,
              roughness: 0.85,
              metalness: 0.0,
              vertexColors: hasVCol,
            });
          }
          materialCache.set(cacheKey, cached);
        }
        node.material = cached;
      }

      const isGlass = matName === 'glass';
      node.castShadow = !isFarTerrain && !isGlass;
      node.receiveShadow =
        logicalName !== 'BOATS_distant' && logicalName !== 'SEA_plane';
      if (origMat && origMat !== node.material) {
        origMat.dispose();
      }
    } else {
      const shade = GREY_SHADE_BY_NAME[logicalName] ?? '#9e9e9e';
      const mat = new THREE.MeshStandardMaterial({
        color: shade,
        roughness: logicalName === 'SEA_plane' ? 0.52 : 0.88,
        metalness: logicalName === 'HAMMER_model' ? 0.2 : 0.0,
        side:
          logicalName === 'GULET_hull' ||
          logicalName === 'BOATS_distant' ||
          logicalName === 'SEA_plane'
            ? THREE.DoubleSide
            : THREE.FrontSide,
      });
      node.material = mat;
      node.castShadow = !isFarTerrain;
      node.receiveShadow = logicalName !== 'BOATS_distant';
    }
  });

  const camera = new THREE.PerspectiveCamera(
    CAMERA_PARALLAX.baseFov,
    1,
    0.15,
    4000
  );
  camera.position.copy(baseCamPos);
  camera.lookAt(baseCamTarget);
  scene.add(camera);

  // Camera-local tool mount containing all 3 tool silhouettes.
  camera.updateMatrixWorld(true);
  const hammerModel = requireObject(root, 'HAMMER_model');
  const hammerRig = new THREE.Group();
  hammerRig.name = 'RIG_hammer';
  const hammerWorldPos = getWorldPosition(anchorHammer);
  hammerRig.position.copy(camera.worldToLocal(hammerWorldPos));
  hammerRig.rotation.set(0.18, -0.45, 0.56);
  const hammerRestPos = hammerRig.position.clone();
  const hammerRestQuat = hammerRig.quaternion.clone();

  hammerModel.removeFromParent();
  hammerModel.position.set(0, 0, 0);
  hammerModel.rotation.set(0, 0, 0);
  hammerModel.scale.set(1, 1, 1);

  const glbSledge = dressed ? root.getObjectByName('SLEDGE_model') : null;
  const sledgeIsProcedural = !glbSledge;
  const sledgeModel: THREE.Object3D =
    glbSledge ?? createSledgehammerMesh(dressed, isMobile);
  sledgeModel.removeFromParent();
  sledgeModel.position.set(0, 0, 0);
  sledgeModel.rotation.set(0, 0, 0);
  sledgeModel.scale.set(1, 1, 1);
  sledgeModel.visible = false;

  const glbJack = dressed ? root.getObjectByName('JACK_model') : null;
  const jackIsProcedural = !glbJack;
  const jackModel: THREE.Object3D =
    glbJack ?? createJackhammerMesh(dressed, isMobile);
  jackModel.removeFromParent();
  jackModel.position.set(0, 0, 0);
  jackModel.rotation.set(0, 0, 0);
  jackModel.scale.set(1, 1, 1);
  jackModel.visible = false;

  hammerRig.add(hammerModel);
  hammerRig.add(sledgeModel);
  hammerRig.add(jackModel);
  camera.add(hammerRig);

  // Evening Turkish tea glass perched on the balcony foreground corner (hidden until 100%).
  const teaGlass = createTeaGlassMesh(dressed);
  teaGlass.scale.setScalar(0.68);
  teaGlass.position.set(0.58, -0.4, -1.38);
  teaGlass.rotation.set(0.08, -0.25, 0);
  teaGlass.visible = false;
  camera.add(teaGlass);

  const guletObj = requireObject(root, 'GULET_hull');

  const sun = new THREE.DirectionalLight(daySunColor.getHex(), dressed ? 2.25 : 2.0);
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
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = dressed ? 0.03 : 0.0;
  scene.add(sun);

  const bounce = new THREE.DirectionalLight(0xe8c9a0, dressed ? 0.32 : 0.0);
  bounce.position.set(12, -10, 18);
  if (dressed) {
    scene.add(bounce);
  }

  const hemi = new THREE.HemisphereLight(
    dayHemiSky.getHex(),
    dayHemiGround.getHex(),
    dressed ? 0.72 : 0.85
  );
  scene.add(hemi);

  // Pooled non-shadow impact flash light for crisp hit juice (zero extra draw calls).
  const impactLight = new THREE.PointLight(0xfff1cc, 0, 4.4, 2);
  scene.add(impactLight);
  let impactFlashIntensity = 0;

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
  const wallMesh: WallMeshController = createWallMesh(wallBounds, initialWall, {
    dressed,
    isMobile,
  });
  scene.add(wallMesh.group);

  const cracks = createCrackDecals(isMobile);
  scene.add(cracks.mesh);

  const particles = createParticleSystem(isMobile, dressed);
  scene.add(particles.group);

  const siteProps = createSiteProps(
    wallBounds.origin,
    wallBounds.extent,
    isMobile,
    greyMode
  );
  scene.add(siteProps.group);

  const coastalLife = createCoastalLife(greyMode);
  scene.add(coastalLife.group);

  const debris: DebrisController = await createDebrisPool(
    isMobile,
    debrisFloorPos,
    seed + 99,
    dressed
  );
  scene.add(debris.group);

  const workersMesh = workersEnabled ? createWorkersMesh(isMobile) : null;
  const nightWorkLight = workersEnabled
    ? new THREE.PointLight(0xffd699, 0, 18, 1.4)
    : null;
  if (nightWorkLight) {
    nightWorkLight.position.set(1.6, 5.8, 3.2);
    scene.add(nightWorkLight);
  }
  if (workersMesh) {
    scene.add(workersMesh.group);
  }

  // Subtle aim ring on hovered masonry cell.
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

  // Weak-spot indicator ring (pulsing amber-white target).
  const weakGeo = new THREE.RingGeometry(0.11, 0.175, 16);
  const weakMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    transparent: true,
    opacity: 0.88,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const weakMarker = new THREE.Mesh(weakGeo, weakMat);
  weakMarker.visible = false;
  scene.add(weakMarker);

  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const currentParallax = new THREE.Vector2(0, 0);
  const targetParallax = new THREE.Vector2(0, 0);

  const TOOL_TIP_OFFSETS: Record<ToolId, THREE.Vector3> = {
    hammer: new THREE.Vector3(0, 0.57, 0),
    sledgehammer: new THREE.Vector3(0, 0.72, 0),
    jackhammer: new THREE.Vector3(0, 0.56, -0.34),
  };

  let width = 1;
  let height = 1;
  let currentToolId: ToolId = 'hammer';
  let reduceShake = false;
  let eveningMode = false;
  let eveningBlend = 0;
  let guletEveningOffset = 0;
  let guletCaptureOverride: number | null = null;
  let lastGuletSimPhase = 0;
  let visualStrikeFrames = 0;
  let lastStrikeCol = 0;
  let lastStrikeRow = 0;
  let lastStrikeTool: ToolId = 'hammer';
  let lastImpactTip: { x: number; y: number } | null = null;
  let shakeMag = 0;
  let shakeVelX = 0;
  let shakeVelY = 0;
  let targetLookPanX = 0;
  let currentLookPanX = 0;
  let targetLookPanY = 0;
  let currentLookPanY = 0;
  let lastRenderElapsed = 0;

  const onContextLost = (event: Event): void => {
    event.preventDefault();
    options.onContextLost?.();
  };
  const onContextRestored = (): void => {
    options.onContextRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  function setActiveTool(toolId: ToolId): void {
    currentToolId = toolId;
    hammerModel.visible = toolId === 'hammer' && !eveningMode;
    sledgeModel.visible = toolId === 'sledgehammer' && !eveningMode;
    jackModel.visible = toolId === 'jackhammer' && !eveningMode;
  }

  function setReduceShake(enabled: boolean): void {
    reduceShake = enabled;
    if (enabled) {
      shakeMag = 0;
      shakeVelX = 0;
      shakeVelY = 0;
    }
  }

  function setEveningMode(enabled: boolean): void {
    eveningMode = enabled;
    teaGlass.visible = enabled;
    if (enabled) {
      hammerRig.visible = false;
      aimMarker.visible = false;
      weakMarker.visible = false;
      visualStrikeFrames = 0;
      targetLookPanX = 0;
      targetLookPanY = 0;
      // Gently center the gulet in the golden evening view if it was tucked behind a wing.
      if (lastGuletSimPhase < 0.25 || lastGuletSimPhase > 0.65) {
        guletEveningOffset = (0.45 - lastGuletSimPhase + 1) % 1;
      }
    } else {
      hammerRig.visible = true;
      eveningBlend = 0;
      guletEveningOffset = 0;
      (scene.background as THREE.Color).copy(daySky);
      fog.color.copy(daySky);
      sun.color.copy(daySunColor);
      sun.position.set(-28, 22, 22);
      hemi.color.copy(dayHemiSky);
      hemi.groundColor.copy(dayHemiGround);
    }
  }

  function setQualityLevel(level: QualityTier): void {
    if (level === qualityLevel) return;
    qualityLevel = level;
    pixelRatioCap = getCapForQuality(level);
    sun.castShadow = level !== 'low';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
    renderer.setSize(width, height, false);
  }

  function setTeaGlassVisible(visible: boolean): void {
    teaGlass.visible = visible && eveningMode;
  }

  function addLookPan(deltaWorldX: number, deltaWorldY: number): void {
    targetLookPanX = Math.max(
      CAMERA_PARALLAX.touchLookMinX,
      Math.min(CAMERA_PARALLAX.touchLookMaxX, targetLookPanX + deltaWorldX)
    );
    targetLookPanY = Math.max(
      CAMERA_PARALLAX.touchLookMinY,
      Math.min(CAMERA_PARALLAX.touchLookMaxY, targetLookPanY + deltaWorldY)
    );
  }

  function setGuletPhaseForCapture(phase: number | null): void {
    guletCaptureOverride =
      phase === null ? null : Math.max(0, Math.min(1, phase));
  }

  function setWeakSpot(wall: WallState): void {
    if (eveningMode || wall.weakSpotIndex === null) {
      weakMarker.visible = false;
      return;
    }
    const cell = wall.cells[wall.weakSpotIndex];
    if (!cell || cell.stage === 'gone') {
      weakMarker.visible = false;
      return;
    }
    const center = wallMesh.getCellWorldCenter(cell.col, cell.row);
    weakMarker.position.set(center.x, center.y, wallBounds.extent.z + 0.32);
    weakMarker.visible = true;
  }

  function resize(nextWidth: number, nextHeight: number): void {
    width = Math.max(1, Math.floor(nextWidth));
    height = Math.max(1, Math.floor(nextHeight));
    const currentDpr = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;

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
    } else if (aspect > 1.9) {
      const t = Math.min(1, (aspect - 1.9) / 0.9);
      camera.fov = lerp(
        CAMERA_PARALLAX.baseFov,
        CAMERA_PARALLAX.minUltrawideFov,
        t
      );
    } else {
      camera.fov = CAMERA_PARALLAX.baseFov;
    }
    camera.updateProjectionMatrix();
  }

  function raycastWall(
    ndcX: number,
    ndcY: number,
    wall: WallState,
    workers?: WorkersState
  ): AimTarget | null {
    if (eveningMode) {
      return null;
    }
    if (workers?.enabled && workers.phase === 'night_patch') {
      return null;
    }
    ndcVec.set(ndcX, ndcY);
    raycaster.setFromCamera(ndcVec, camera);

    // Check active daytime workers at their true 3D front Z plane first so
    // perspective parallax never shifts clicks off a worker's hard hat or torso.
    if (workers?.enabled && workers.phase === 'day' && workers.workers.length > 0) {
      const occluderHits =
        foregroundOccluders.length > 0
          ? raycaster.intersectObjects(foregroundOccluders, true)
          : [];
      const nearestOcc = occluderHits.length > 0 ? occluderHits[0]!.distance : Infinity;
      const wHitPt = new THREE.Vector3();
      const wPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

      for (const w of workers.workers) {
        const depthOffset = w.floor === 1 ? 0.68 : 0.62;
        const wz = wallBounds.extent.z + depthOffset;
        wPlane.constant = -wz;
        if (!raycaster.ray.intersectPlane(wPlane, wHitPt)) continue;
        const dist = camera.position.distanceTo(wHitPt);
        if (dist >= nearestOcc - 0.05) continue;

        const wx = wallBounds.origin.x + (w.col + 0.5) * wallMesh.cellWidth;
        const footY =
          wallBounds.origin.y + Math.max(0, w.row - 1.6) * wallMesh.cellHeight;
        if (
          Math.abs(wHitPt.x - wx) <= 0.44 &&
          wHitPt.y >= footY - 0.05 &&
          wHitPt.y <= footY + 1.88
        ) {
          const col = Math.min(
            wall.cols - 1,
            Math.max(0, Math.floor((wHitPt.x - wallBounds.origin.x) / wallMesh.cellWidth))
          );
          const row = Math.min(
            wall.rows - 1,
            Math.max(0, Math.floor((wHitPt.y - wallBounds.origin.y) / wallMesh.cellHeight))
          );
          return {
            col,
            row,
            worldPoint: wHitPt.clone(),
            workerId: w.id,
          };
        }
      }
    }

    const hit = wallMesh.raycastWall(raycaster);
    if (!hit) {
      return null;
    }

    const wallDist = camera.position.distanceTo(hit.worldPoint);
    if (foregroundOccluders.length > 0) {
      const occluderHits = raycaster.intersectObjects(foregroundOccluders, true);
      if (occluderHits.length > 0 && occluderHits[0]!.distance < wallDist - 0.05) {
        return null;
      }
    }

    const workerHit = workers ? findWorkerAtCell(workers, hit.col, hit.row) : null;
    if (workerHit) {
      return {
        col: hit.col,
        row: hit.row,
        worldPoint: hit.worldPoint,
        workerId: workerHit.id,
      };
    }

    const hittable = findHittableCell(wall, hit.col, hit.row);
    if (!hittable) {
      return null;
    }

    return {
      col: hittable.col,
      row: hittable.row,
      worldPoint: hit.worldPoint,
      workerId: null,
    };
  }

  function setAimMarker(
    target: AimTarget | null,
    isWeakSpot = false,
    isWorkerDanger = false
  ): void {
    if (!target || eveningMode) {
      aimMarker.visible = false;
      return;
    }
    const center = wallMesh.getCellWorldCenter(target.col, target.row);
    aimMarker.position.set(
      center.x,
      center.y,
      wallBounds.extent.z + (isWorkerDanger ? 0.85 : 0.31)
    );
    if (isWorkerDanger) {
      aimMat.color.setHex(0xef4444);
      aimMat.opacity = 0.95;
      aimMarker.scale.set(1.55, 1.55, 1);
    } else {
      aimMat.color.setHex(isWeakSpot ? 0xffd27d : 0xffffff);
      aimMat.opacity = 0.72;
      aimMarker.scale.set(1, 1, 1);
    }
    aimMarker.visible = true;
  }

  function triggerCameraKick(intensity: number): void {
    if (reduceShake) {
      return;
    }
    shakeMag = Math.min(0.28, shakeMag + intensity);
    shakeVelX = (Math.random() * 2 - 1) * intensity * 1.1;
    shakeVelY = -intensity * (0.7 + Math.random() * 0.5);
  }

  function applySimEvents(wall: WallState, events: SimEvent[]): void {
    if (events.length === 0) {
      return;
    }

    const wallEvents: WallEvent[] = [];
    for (const ev of events) {
      if (ev.type === 'impact') {
        const hitPos = wallMesh.getCellWorldCenter(ev.col, ev.row);
        impactLight.position.set(
          hitPos.x,
          hitPos.y,
          wallBounds.extent.z + 0.65
        );
        impactFlashIntensity =
          ev.isWeakSpot || ev.toolId === 'sledgehammer' ? 4.2 : 2.3;
        particles.spawnImpact(
          hitPos,
          ev.toolId === 'sledgehammer' ? 1.5 : ev.isWeakSpot ? 1.3 : 1.0
        );
        triggerCameraKick(ev.cameraKick);
        visualStrikeFrames = 2;
        lastStrikeCol = ev.col;
        lastStrikeRow = ev.row;
        lastStrikeTool = ev.toolId;
      } else if (ev.type === 'chunk_collapsed') {
        triggerCameraKick(Math.min(0.16, 0.04 + ev.count * 0.008));
        if (ev.count >= 3) {
          impactFlashIntensity = Math.max(impactFlashIntensity, 3.6);
        }
        if (ev.cells.length > 0) {
          const midCell = wall.cells[ev.cells[Math.floor(ev.cells.length / 2)]!];
          if (midCell) {
            particles.spawnCollapse(
              wallMesh.getCellWorldCenter(midCell.col, midCell.row),
              Math.min(1.6, 0.8 + ev.count * 0.04)
            );
          }
        }
        wallEvents.push(ev);
      } else if (ev.type === 'surprise_triggered') {
        const pos = wallMesh.getCellWorldCenter(ev.col, ev.row);
        particles.spawnCollapse(pos, 1.5);
        triggerCameraKick(0.14);
        wallEvents.push(ev);
      } else if (ev.type === 'cell_damaged' || ev.type === 'cell_broken') {
        wallEvents.push(ev);
      } else if (ev.type === 'weak_spot_hit') {
        wallEvents.push(ev);
      } else if (ev.type === 'brick_patched') {
        const pos = wallMesh.getCellWorldCenter(ev.col, ev.row);
        particles.spawnImpact(pos, 0.42);
      } else if (ev.type === 'tool_equipped') {
        setActiveTool(ev.toolId);
      }
    }

    if (wallEvents.length > 0) {
      wallMesh.applyEvents(wall, wallEvents);
      cracks.sync(
        wall,
        wallMesh.getCellWorldCenter,
        wallMesh.cellWidth,
        wallMesh.cellHeight
      );
      setWeakSpot(wall);

      for (const ev of wallEvents) {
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
  }

  function syncWall(wall: WallState): void {
    wallMesh.syncAll(wall);
    cracks.sync(
      wall,
      wallMesh.getCellWorldCenter,
      wallMesh.cellWidth,
      wallMesh.cellHeight
    );
    setWeakSpot(wall);
  }

  function resetVisuals(wall: WallState): void {
    debris.clear();
    particles.clear();
    cracks.clear();
    setEveningMode(false);
    setActiveTool('hammer');
    syncWall(wall);
    visualStrikeFrames = 0;
    lastImpactTip = null;
    shakeMag = 0;
    shakeVelX = 0;
    shakeVelY = 0;
    impactFlashIntensity = 0;
    impactLight.intensity = 0;
    targetLookPanX = 0;
    currentLookPanX = 0;
    targetLookPanY = 0;
    currentLookPanY = 0;
  }

  function stepPhysics(dt: number): void {
    debris.stepPhysics(dt);
    particles.step(dt);
    if (impactFlashIntensity > 0) {
      impactFlashIntensity *= Math.exp(-26 * dt);
      if (impactFlashIntensity < 0.02) {
        impactFlashIntensity = 0;
      }
      impactLight.intensity = impactFlashIntensity;
    }
    if (shakeMag > 0.0005) {
      const decay = Math.exp(-18 * dt);
      shakeMag *= decay;
      shakeVelX *= decay;
      shakeVelY *= decay;
    } else {
      shakeMag = 0;
      shakeVelX = 0;
      shakeVelY = 0;
    }

    if (eveningMode && eveningBlend < 1) {
      eveningBlend = Math.min(1, eveningBlend + dt / 2.2);
      const bg = scene.background as THREE.Color;
      bg.lerpColors(daySky, eveningSky, eveningBlend);
      fog.color.copy(bg);
      sun.color.lerpColors(daySunColor, eveningSunColor, eveningBlend);
      sun.position.set(
        lerp(-28, -36, eveningBlend),
        lerp(22, 9.5, eveningBlend),
        lerp(22, 16, eveningBlend)
      );
      hemi.color.lerpColors(dayHemiSky, eveningHemiSky, eveningBlend);
      hemi.groundColor.lerpColors(dayHemiGround, eveningHemiGround, eveningBlend);
      bounce.intensity = dressed ? lerp(0.32, 0.5, eveningBlend) : 0;
    }
  }

  function updateParallax(ndcX: number, ndcY: number, dt: number): void {
    targetParallax.set(
      Math.max(-1, Math.min(1, ndcX)),
      Math.max(-1, Math.min(1, ndcY))
    );
    const blend = 1 - Math.exp(-CAMERA_PARALLAX.smoothing * dt);
    currentParallax.lerp(targetParallax, blend);

    const sx = reduceShake ? 0 : shakeVelX + (Math.random() * 2 - 1) * shakeMag * 0.35;
    const sy = reduceShake ? 0 : shakeVelY + (Math.random() * 2 - 1) * shakeMag * 0.35;

    currentLookPanX = lerp(currentLookPanX, targetLookPanX, blend);
    currentLookPanY = lerp(currentLookPanY, targetLookPanY, blend);

    const portraitFactor =
      width < height
        ? Math.min(1, (1 - width / Math.max(1, height)) / 0.55)
        : 0;

    camera.position.set(
      baseCamPos.x + currentParallax.x * CAMERA_PARALLAX.maxOffsetX + sx,
      baseCamPos.y + currentParallax.y * CAMERA_PARALLAX.maxOffsetY + sy,
      baseCamPos.z
    );
    camera.lookAt(
      baseCamTarget.x + currentLookPanX + sx * 0.6,
      baseCamTarget.y +
        portraitFactor * CAMERA_PARALLAX.portraitBaseLookY +
        currentLookPanY +
        sy * 0.6,
      baseCamTarget.z
    );
  }

  const swingEuler = new THREE.Euler();
  const strikeHeadCam = new THREE.Vector3();
  const strikeRigPos = new THREE.Vector3();
  const strikeQuat = new THREE.Quaternion();
  const windupHeadCam = new THREE.Vector3();
  const windupRigPos = new THREE.Vector3();
  const windupQuat = new THREE.Quaternion();
  const rotatedTip = new THREE.Vector3();
  const targetWorldTmp = new THREE.Vector3();
  const targetCamTmp = new THREE.Vector3();
  const guletPos = new THREE.Vector3();

  function computeToolStrikePose(
    col: number,
    row: number,
    toolId: ToolId
  ): void {
    camera.updateMatrixWorld(true);
    const cellCenter = wallMesh.getCellWorldCenter(col, row);
    targetWorldTmp.set(cellCenter.x, cellCenter.y, wallBounds.extent.z);
    targetCamTmp.copy(targetWorldTmp);
    camera.worldToLocal(targetCamTmp);

    const isHeavy = toolId === 'sledgehammer';
    const isJack = toolId === 'jackhammer';
    const zReach = isHeavy ? -1.86 : -1.78;
    const scale = zReach / Math.min(-0.5, targetCamTmp.z);
    strikeHeadCam.set(targetCamTmp.x * scale, targetCamTmp.y * scale, zReach);

    const yaw = THREE.MathUtils.clamp(-strikeHeadCam.x * 0.42, -0.52, 0.45);
    const roll = THREE.MathUtils.clamp(-strikeHeadCam.x * 0.38 + 0.22, -0.45, 0.72);
    const pitch = isJack ? -0.18 : isHeavy ? -0.92 : -0.78;
    swingEuler.set(pitch, yaw, roll);
    strikeQuat.setFromEuler(swingEuler);

    const tipOffset = TOOL_TIP_OFFSETS[toolId];
    rotatedTip.copy(tipOffset).applyQuaternion(strikeQuat);
    strikeRigPos.copy(strikeHeadCam).sub(rotatedTip);

    // Poised wind-up pulls head up-back from the exact strike line.
    swingEuler.set(
      pitch + (isHeavy ? 1.38 : 1.12),
      yaw - 0.16,
      roll + 0.12
    );
    windupQuat.setFromEuler(swingEuler);
    windupHeadCam.set(
      strikeHeadCam.x + 0.16,
      strikeHeadCam.y + 0.24,
      strikeHeadCam.z + 0.3
    );
    rotatedTip.copy(tipOffset).applyQuaternion(windupQuat);
    windupRigPos.copy(windupHeadCam).sub(rotatedTip);
  }

  function render(
    prev: SimRenderSnapshot,
    curr: SimRenderSnapshot,
    alpha: number
  ): RenderStats {
    const t = Math.max(0, Math.min(1, alpha));
    const elapsed = lerp(prev.elapsedSeconds, curr.elapsedSeconds, t);

    // Subtle pulsing weak-spot indicator.
    if (weakMarker.visible) {
      const pulse = 0.88 + Math.sin(elapsed * 5.2) * 0.16;
      weakMarker.scale.set(pulse, pulse, 1);
      weakMat.opacity = 0.6 + Math.sin(elapsed * 5.2) * 0.28;
    }

    // Ray-projected tool strike: tool head/tip hits the exact clicked brick.
    const activeTool = curr.swingTool;

    if ((curr.impactFreezeTicks > 0 || visualStrikeFrames > 0) && !eveningMode) {
      const strikeCol =
        curr.impactFreezeTicks > 0 ? curr.swingTargetCol : lastStrikeCol;
      const strikeRow =
        curr.impactFreezeTicks > 0 ? curr.swingTargetRow : lastStrikeRow;
      const strikeTool =
        curr.impactFreezeTicks > 0 ? activeTool : lastStrikeTool;
      const strikeIsJack = strikeTool === 'jackhammer';
      computeToolStrikePose(strikeCol, strikeRow, strikeTool);
      const jitter = strikeIsJack ? 0.03 : 0.014;
      hammerRig.quaternion.copy(strikeQuat);
      hammerRig.position.set(
        strikeRigPos.x + (Math.random() * 2 - 1) * jitter,
        strikeRigPos.y + (Math.random() * 2 - 1) * jitter,
        strikeRigPos.z
      );
      lastImpactTip = getToolTipScreenPoint();
    } else if (curr.swingPhase === 'windup') {
      computeToolStrikePose(
        curr.swingTargetCol,
        curr.swingTargetRow,
        activeTool
      );
      const u =
        prev.swingPhase === 'windup'
          ? lerp(prev.swingTimer, curr.swingTimer, t)
          : curr.swingTimer;
      if (u < 0.72) {
        const w = u / 0.72;
        const easeOut = 1 - (1 - w) * (1 - w);
        hammerRig.position.lerpVectors(hammerRestPos, windupRigPos, easeOut);
        hammerRig.quaternion.slerpQuaternions(
          hammerRestQuat,
          windupQuat,
          easeOut
        );
      } else {
        const w = (u - 0.72) / 0.28;
        const easeIn = w * w;
        hammerRig.position.lerpVectors(windupRigPos, strikeRigPos, easeIn);
        hammerRig.quaternion.slerpQuaternions(
          windupQuat,
          strikeQuat,
          easeIn
        );
      }
    } else if (curr.swingPhase === 'recover') {
      computeToolStrikePose(
        curr.swingTargetCol,
        curr.swingTargetRow,
        activeTool
      );
      const u =
        prev.swingPhase === 'recover'
          ? lerp(prev.swingTimer, curr.swingTimer, t)
          : curr.swingTimer;
      const easeOut = 1 - (1 - u) * (1 - u);
      hammerRig.position.lerpVectors(strikeRigPos, hammerRestPos, easeOut);
      hammerRig.quaternion.slerpQuaternions(
        strikeQuat,
        hammerRestQuat,
        easeOut
      );
    } else {
      const idleVib =
        currentToolId === 'jackhammer' && !eveningMode ? 0.0025 : 0;
      hammerRig.position.set(
        hammerRestPos.x + (Math.random() * 2 - 1) * idleVib,
        hammerRestPos.y + Math.sin(elapsed * 2.1) * 0.012,
        hammerRestPos.z
      );
      hammerRig.quaternion.copy(hammerRestQuat);
    }

    // One-way bow-first gulet sail.
    const wrapped = curr.guletPhase < prev.guletPhase;
    const rawGuletPhase = wrapped
      ? curr.guletPhase
      : lerp(prev.guletPhase, curr.guletPhase, t);
    lastGuletSimPhase = rawGuletPhase;
    const guletPhase =
      guletCaptureOverride !== null
        ? guletCaptureOverride
        : (rawGuletPhase + guletEveningOffset) % 1;
    guletPos.lerpVectors(guletStart, guletEnd, guletPhase);
    guletPos.y += Math.sin(elapsed * GULET_DRIFT.bobSpeed) * GULET_DRIFT.bobAmplitude;
    guletObj.position.copy(guletPos);

    // Hide tool rig while confiscated or during night patch transition.
    const toolHidden =
      eveningMode ||
      (curr.workers.enabled &&
        (curr.workers.confiscatedSeconds > 0 ||
          curr.workers.phase === 'night_patch'));
    hammerRig.visible = !toolHidden;

    if (workersMesh) {
      workersMesh.sync(
        curr.workers,
        wallBounds.origin,
        wallMesh.cellWidth,
        wallMesh.cellHeight,
        wallBounds.extent.z,
        eveningMode
      );
    }

    // Brief dusk/night dim during ?workers=1 night patching (never interferes with 100% sunset).
    const renderDt = Math.max(0, Math.min(0.1, elapsed - lastRenderElapsed));
    lastRenderElapsed = elapsed;
    const lightBlend = renderDt > 0 ? 1 - Math.exp(-12 * renderDt) : 0.25;

    if (!eveningMode && curr.workers.enabled) {
      const isNight = curr.workers.phase === 'night_patch';
      const nightFactor = isNight ? 0.85 : 0;
      const targetSun = isNight ? 0.55 : dressed ? 2.25 : 2.0;
      const targetHemi = isNight ? 0.32 : dressed ? 0.72 : 0.85;
      sun.intensity = lerp(sun.intensity, targetSun, lightBlend);
      hemi.intensity = lerp(hemi.intensity, targetHemi, lightBlend);
      if (nightWorkLight) {
        const targetLamp = isNight ? 6.0 : 0.0;
        nightWorkLight.intensity = lerp(nightWorkLight.intensity, targetLamp, lightBlend);
        const w0 = curr.workers.workers[0];
        if (isNight && w0) {
          nightWorkLight.position.set(
            wallBounds.origin.x + (w0.col + 0.5) * wallMesh.cellWidth,
            wallBounds.origin.y + Math.max(2.6, (w0.row + 1.8) * wallMesh.cellHeight),
            wallBounds.extent.z + 2.8
          );
        }
      }
      if (skyDome) {
        skyDome.update(camera.position, elapsed, nightFactor);
      }
      if (seaShader) {
        seaShader.update(elapsed, nightFactor, fog.color);
      }
    } else {
      if (skyDome) {
        skyDome.update(camera.position, elapsed, eveningBlend);
      }
      if (seaShader) {
        seaShader.update(elapsed, eveningBlend, fog.color);
      }
    }

    const isNightPatch =
      !eveningMode &&
      curr.workers.enabled &&
      curr.workers.phase === 'night_patch';
    siteProps.update(
      elapsed,
      isNightPatch,
      curr.workers.enabled && curr.workers.workers.length > 0
    );
    coastalLife.update(elapsed);

    debris.renderInterpolated(t);
    particles.render();

    renderer.render(scene, camera);
    if (visualStrikeFrames > 0) {
      visualStrikeFrames -= 1;
    }

    return {
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      activeDebris: debris.getActiveCount(),
      debrisPoolSize: debris.poolSize,
      usingRapier: debris.usingRapier,
      qualityLevel,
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

  function getToolTipScreenPoint(): { x: number; y: number } | null {
    if (eveningMode || !hammerRig.visible) {
      return null;
    }
    camera.updateMatrixWorld(true);
    hammerRig.updateMatrixWorld(true);
    const worldTip = TOOL_TIP_OFFSETS[currentToolId].clone();
    worldTip.applyMatrix4(hammerRig.matrixWorld);
    worldTip.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (worldTip.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-worldTip.y * 0.5 + 0.5) * rect.height,
    };
  }

  function projectWorkerToScreen(workerId: number): { x: number; y: number } | null {
    if (!workersMesh) return null;
    const world = workersMesh.getWorkerWorldCenter(workerId);
    if (!world) return null;
    camera.updateMatrixWorld(true);
    world.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (world.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-world.y * 0.5 + 0.5) * rect.height,
    };
  }

  function disposeObjectResources(obj: THREE.Object3D): void {
    obj.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        if (Array.isArray(node.material)) {
          for (const m of node.material) m.dispose();
        } else {
          node.material.dispose();
        }
      }
    });
  }

  function dispose(): void {
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    wallMesh.dispose();
    cracks.dispose();
    particles.dispose();
    siteProps.dispose();
    coastalLife.dispose();
    debris.dispose();
    workersMesh?.dispose();
    skyDome?.dispose();
    seaShader?.dispose();
    disposeObjectResources(teaGlass);
    if (sledgeIsProcedural) {
      disposeObjectResources(sledgeModel);
    } else {
      sledgeModel.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
    }
    if (jackIsProcedural) {
      disposeObjectResources(jackModel);
    } else {
      jackModel.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
    }
    for (const mat of materialCache.values()) {
      mat.dispose();
    }
    materialCache.clear();
    aimGeo.dispose();
    aimMat.dispose();
    weakGeo.dispose();
    weakMat.dispose();
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        if (!dressed) {
          if (Array.isArray(node.material)) {
            for (const m of node.material) m.dispose();
          } else {
            node.material.dispose();
          }
        }
      }
    });
    renderer.dispose();
  }

  setWeakSpot(initialWall);

  return {
    resize,
    raycastWall,
    setAimMarker,
    setWeakSpot,
    setActiveTool,
    setReduceShake,
    setEveningMode,
    setTeaGlassVisible,
    addLookPan,
    setQualityLevel,
    setGuletPhaseForCapture,
    applySimEvents,
    syncWall,
    resetVisuals,
    stepPhysics,
    updateParallax,
    render,
    projectWallCellToScreen,
    projectWorkerToScreen,
    getToolTipScreenPoint,
    getLastImpactToolTipScreenPoint: () =>
      lastImpactTip ? { x: lastImpactTip.x, y: lastImpactTip.y } : null,
    dispose,
  };
}
