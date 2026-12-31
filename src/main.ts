import './style.css';
import { createNoopAnalytics } from './analytics/noop';
import { createAudioController } from './audio';
import { createInputController } from './input';
import { createStandalonePlatform } from './platform/standalone';
import { createSceneRenderer, type RenderStats } from './render/renderer';
import { DEFAULT_SEED, FIXED_DT, MAX_FRAME_DT } from './sim/balance';
import {
  createSim,
  resetSim,
  snapshotSimForRender,
  stepSim,
} from './sim/sim';
import { createHud } from './ui/hud';
import { getTranslations } from './ui/i18n';
import { createPerfOverlay } from './ui/perfOverlay';

interface DebugStateSummary {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  seaViewPercent: number;
  brokenCells: number;
  totalCells: number;
  totalHits: number;
  totalCollapsedCells: number;
  swingPhase: string;
  cols: number;
  rows: number;
}

interface DebugHandle {
  isReady(): boolean;
  getState(): DebugStateSummary;
  getStats(): RenderStats | null;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
}

declare global {
  interface Window {
    __PSV_DEBUG__?: DebugHandle;
  }
}

function parseSeed(): number {
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null) {
    return DEFAULT_SEED;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : DEFAULT_SEED;
}

async function start(): Promise<void> {
  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud');
  if (!(canvas instanceof HTMLCanvasElement) || !(hudRoot instanceof HTMLElement)) {
    throw new Error('Missing #game-canvas or #hud element.');
  }

  const params = new URLSearchParams(window.location.search);
  const platform = createStandalonePlatform();
  const analytics = createNoopAnalytics();
  const audio = createAudioController();
  const input = createInputController(canvas);
  const sim = createSim(parseSeed());
  const text = getTranslations(platform.getLanguage());
  const perfOverlay = params.has('perf') ? createPerfOverlay(hudRoot) : null;

  let ready = false;
  let lastStats: RenderStats | null = null;
  let renderer: Awaited<ReturnType<typeof createSceneRenderer>> | null = null;

  let prevSnapshot = snapshotSimForRender(sim.state);
  let latchedTrigger = false;
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;

  const hud = createHud(hudRoot, text, () => {
    resetSim(sim);
    prevSnapshot = snapshotSimForRender(sim.state);
    latchedTrigger = false;
    accumulator = 0;
    renderer?.syncWall(sim.state.wall);
    renderer?.resetDebris();
    hud.update(sim.state.wall.seaViewPercent, sim.state.totalHits);
  });
  hud.setLoading(true);

  window.__PSV_DEBUG__ = {
    isReady: () => ready,
    getState: () => ({
      seed: sim.state.seed,
      tick: sim.state.tick,
      elapsedSeconds: sim.state.elapsedSeconds,
      seaViewPercent: sim.state.wall.seaViewPercent,
      brokenCells: sim.state.wall.brokenCells,
      totalCells: sim.state.wall.totalCells,
      totalHits: sim.state.totalHits,
      totalCollapsedCells: sim.state.totalCollapsedCells,
      swingPhase: sim.state.swingPhase,
      cols: sim.state.wall.cols,
      rows: sim.state.wall.rows,
    }),
    getStats: () => (lastStats ? { ...lastStats } : null),
    getWallScreenPoint: (col: number, row: number) =>
      renderer ? renderer.projectWallCellToScreen(col, row) : null,
    getAliveCells: () =>
      sim.state.wall.cells
        .filter((c) => c.stage !== 'gone')
        .map((c) => ({ col: c.col, row: c.row })),
  };

  renderer = await createSceneRenderer({
    canvas,
    isMobile: platform.isMobile(),
    initialWall: sim.state.wall,
    seed: sim.state.seed,
  });

  const handleResize = (): void => {
    renderer?.resize(window.innerWidth, window.innerHeight);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  ready = true;
  hud.setLoading(false);
  hud.update(sim.state.wall.seaViewPercent, sim.state.totalHits);

  analytics.track('m1_boot', {
    platform: platform.id,
    muted: audio.isMuted(),
    rapier: true,
  });

  lastTime = performance.now();
  accumulator = 0;
  prevSnapshot = snapshotSimForRender(sim.state);

  const frame = (now: number): void => {
    if (!renderer) {
      return;
    }

    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const clampedDt = Math.min(rawDt, MAX_FRAME_DT);

    const frameInput = input.consumeFrameInput();
    if (frameInput.triggerHit) {
      latchedTrigger = true;
    }

    renderer.updateParallax(
      frameInput.pointerInside ? frameInput.ndcX : 0,
      frameInput.pointerInside ? frameInput.ndcY : 0,
      clampedDt
    );

    const aimTarget = frameInput.pointerInside
      ? renderer.raycastWall(frameInput.ndcX, frameInput.ndcY, sim.state.wall)
      : null;
    renderer.setAimMarker(aimTarget);

    accumulator += clampedDt;
    while (accumulator >= FIXED_DT) {
      prevSnapshot = snapshotSimForRender(sim.state);
      const events = stepSim(sim, {
        aimCol: aimTarget ? aimTarget.col : null,
        aimRow: aimTarget ? aimTarget.row : null,
        triggerHit: latchedTrigger,
        holding: frameInput.holding,
      });
      latchedTrigger = false;

      if (events.length > 0) {
        renderer.applySimEvents(sim.state.wall, events);
      }
      renderer.stepPhysics(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    const alpha = accumulator / FIXED_DT;
    lastStats = renderer.render(
      prevSnapshot,
      snapshotSimForRender(sim.state),
      alpha
    );

    hud.update(sim.state.wall.seaViewPercent, sim.state.totalHits);
    perfOverlay?.update(rawDt * 1000, lastStats);

    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    input.dispose();
    hud.dispose();
    perfOverlay?.dispose();
    renderer?.dispose();
    analytics.flush();
  });
}

void start();
