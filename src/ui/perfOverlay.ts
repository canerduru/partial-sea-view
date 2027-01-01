import type { RenderStats } from '../render/renderer';

export interface PerfOverlay {
  update(frameMs: number, stats: RenderStats): void;
  dispose(): void;
}

/**
 * Lightweight performance overlay enabled only with ?perf query parameter.
 */
export function createPerfOverlay(hudRoot: HTMLElement): PerfOverlay {
  const el = document.createElement('div');
  el.className = 'perf-overlay';
  el.textContent = 'perf: initializing...';
  hudRoot.appendChild(el);

  let sampleTimeMs = 0;
  let sampleFrames = 0;
  let lastTextUpdate = 0;

  function update(frameMs: number, stats: RenderStats): void {
    sampleTimeMs += frameMs;
    sampleFrames += 1;
    lastTextUpdate += frameMs;

    if (lastTextUpdate >= 200 || sampleFrames === 1) {
      const avgMs = sampleTimeMs / Math.max(1, sampleFrames);
      const fps = avgMs > 0 ? 1000 / avgMs : 0;
      const engine = stats.usingRapier ? 'rapier' : 'fallback';
      el.textContent =
        `FPS: ${fps.toFixed(0)} (${avgMs.toFixed(1)} ms)\n` +
        `Tris: ${stats.triangles.toLocaleString()}\n` +
        `Draws: ${stats.drawCalls}\n` +
        `Debris: ${stats.activeDebris}/${stats.debrisPoolSize} (${engine})\n` +
        `Quality: ${stats.qualityLevel} | DPR: ${stats.pixelRatio.toFixed(2)}\n` +
        `View: ${stats.width}x${stats.height}`;
      sampleTimeMs = 0;
      sampleFrames = 0;
      lastTextUpdate = 0;
    }
  }

  function dispose(): void {
    el.remove();
  }

  return { update, dispose };
}
