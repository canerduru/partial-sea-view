/**
 * Pure session metrics tracker for M3 analytics events.
 * Keeps milestone deduplication and real 1-second FPS buckets cleanly testable.
 */

export const VIEW_MILESTONES = [10, 25, 50, 75, 100] as const;

export interface SessionEndPayload {
  play_seconds: number;
  max_view: number;
  hits: number;
  avg_fps: number;
  low_fps: number;
}

export interface SessionTracker {
  markReady(nowMs: number): void;
  recordFirstHit(nowMs: number): { ms_since_ready: number } | null;
  recordView(
    percent: number,
    playSeconds: number
  ): Array<{ percent: number; play_seconds: number }>;
  recordHit(): void;
  recordFrameMs(frameMs: number): void;
  buildSessionEnd(playSeconds: number): SessionEndPayload | null;
  reopenSession(): void;
  resetRun(): void;
}

export function createSessionTracker(): SessionTracker {
  let readyTimeMs: number | null = null;
  let firstHitSent = false;
  let sessionEndSent = false;
  let maxView = 0;
  let hits = 0;
  const reached = new Set<number>();

  let bucketTimeMs = 0;
  let bucketFrames = 0;
  const fpsBuckets: number[] = [];

  function markReady(nowMs: number): void {
    if (readyTimeMs === null) {
      readyTimeMs = nowMs;
    }
  }

  function recordFirstHit(nowMs: number): { ms_since_ready: number } | null {
    if (firstHitSent) {
      return null;
    }
    firstHitSent = true;
    const ms = readyTimeMs === null ? 0 : Math.max(0, Math.round(nowMs - readyTimeMs));
    return { ms_since_ready: ms };
  }

  function recordView(
    percent: number,
    playSeconds: number
  ): Array<{ percent: number; play_seconds: number }> {
    const clamped = Math.max(0, Math.min(100, percent));
    if (clamped > maxView) {
      maxView = clamped;
    }

    const crossed: Array<{ percent: number; play_seconds: number }> = [];
    for (const milestone of VIEW_MILESTONES) {
      if (clamped >= milestone && !reached.has(milestone)) {
        reached.add(milestone);
        crossed.push({
          percent: milestone,
          play_seconds: Math.max(0, Math.round(playSeconds)),
        });
      }
    }
    return crossed;
  }

  function recordHit(): void {
    hits += 1;
  }

  function recordFrameMs(frameMs: number): void {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 2000) {
      return;
    }
    bucketTimeMs += frameMs;
    bucketFrames += 1;
    if (bucketTimeMs >= 1000) {
      const fps = (bucketFrames * 1000) / bucketTimeMs;
      fpsBuckets.push(fps);
      if (fpsBuckets.length > 600) {
        fpsBuckets.shift();
      }
      bucketTimeMs = 0;
      bucketFrames = 0;
    }
  }

  function buildSessionEnd(playSeconds: number): SessionEndPayload | null {
    if (sessionEndSent) {
      return null;
    }
    sessionEndSent = true;

    let avgFps = 0;
    let lowFps = 0;
    if (fpsBuckets.length > 0) {
      const sum = fpsBuckets.reduce((acc, v) => acc + v, 0);
      avgFps = Math.round(sum / fpsBuckets.length);
      lowFps = Math.round(Math.min(...fpsBuckets));
    } else if (bucketTimeMs > 0 && bucketFrames > 0) {
      const fallback = Math.round((bucketFrames * 1000) / bucketTimeMs);
      avgFps = fallback;
      lowFps = fallback;
    }

    return {
      play_seconds: Math.max(0, Math.round(playSeconds)),
      max_view: Math.round(maxView),
      hits,
      avg_fps: avgFps,
      low_fps: lowFps,
    };
  }

  function reopenSession(): void {
    sessionEndSent = false;
  }

  function resetRun(): void {
    reached.clear();
  }

  return {
    markReady,
    recordFirstHit,
    recordView,
    recordHit,
    recordFrameMs,
    buildSessionEnd,
    reopenSession,
    resetRun,
  };
}
