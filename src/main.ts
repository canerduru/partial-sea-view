import './style.css';
import { createNoopAnalytics } from './analytics/noop';
import { createAudioController } from './audio';
import { createInputController } from './input';
import { createStandalonePlatform } from './platform/standalone';
import { createRenderer, type RenderStats } from './render/renderer';
import { DEFAULT_SEED, FIXED_DT, MAX_FRAME_DT } from './sim/balance';
import { cloneSimState, createSim, stepSim, type SimState } from './sim/sim';
import { createPerfOverlay } from './ui/perfOverlay';

interface DebugHandle {
  getState(): SimState;
  getStats(): RenderStats | null;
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

function start(): void {
  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud');
  if (!(canvas instanceof HTMLCanvasElement) || !(hudRoot instanceof HTMLElement)) {
    throw new Error('Missing #game-canvas or #hud element.');
  }

  const params = new URLSearchParams(window.location.search);
  const platform = createStandalonePlatform();
  const analytics = createNoopAnalytics();
  const audio = createAudioController();
  const input = createInputController();
  const sim = createSim(parseSeed());
  const renderer = createRenderer({ canvas, isMobile: platform.isMobile() });
  const perfOverlay = params.has('perf') ? createPerfOverlay(hudRoot) : null;

  let prevState = cloneSimState(sim.state);
  let lastStats: RenderStats | null = null;
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;

  // Exposed as read-only inspection hook for automated tests.
  window.__PSV_DEBUG__ = {
    getState: () => cloneSimState(sim.state),
    getStats: () => (lastStats ? { ...lastStats } : null),
  };

  const handleResize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  analytics.track('m0_boot', { platform: platform.id, muted: audio.isMuted() });

  const frame = (now: number): void => {
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const clampedDt = Math.min(rawDt, MAX_FRAME_DT);

    accumulator += clampedDt;
    while (accumulator >= FIXED_DT) {
      prevState = cloneSimState(sim.state);
      stepSim(sim);
      accumulator -= FIXED_DT;
    }

    const alpha = accumulator / FIXED_DT;
    lastStats = renderer.render(prevState, sim.state, alpha);
    perfOverlay?.update(rawDt * 1000, lastStats);

    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    input.dispose();
    perfOverlay?.dispose();
    renderer.dispose();
    analytics.flush();
  });
}

start();
