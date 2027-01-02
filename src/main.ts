import './style.css';
import { createNoopAnalytics } from './analytics/noop';
import { createPostHogAnalytics } from './analytics/posthog';
import { createSessionTracker } from './analytics/sessionTracker';
import type { AnalyticsEventRecord, ConsentState } from './analytics/types';
import { createAudioController } from './audio';
import { createClipDirector } from './clip/clipDirector';
import { createInputController } from './input';
import { createPlatform } from './platform';
import { createSceneRenderer, type RenderStats } from './render/renderer';
import { DEFAULT_SEED, FIXED_DT, MAX_FRAME_DT } from './sim/balance';
import {
  canBuyUpgrade,
  computeHouseListing,
  isUpgradeOwned,
  type EndingPhase,
  type ListingTierId,
  type PassiveId,
  type ToolId,
  type UpgradeId,
} from './sim/economy';
import {
  chooseEnding,
  createSim,
  purchaseUpgrade,
  recordFullGameInterest,
  resetSim,
  selectTool,
  snapshotSimForRender,
  stepSim,
  type SimEvent,
} from './sim/sim';
import { createDebugEventsOverlay } from './ui/debugEvents';
import { createHud } from './ui/hud';
import { getTranslations, type Locale } from './ui/i18n';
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
  scrap: number;
  totalScrapEarned: number;
  activeTool: ToolId;
  ownedTools: ToolId[];
  ownedPassives: PassiveId[];
  housePrice: number;
  listingTier: ListingTierId;
  endingPhase: EndingPhase;
  weakSpotIndex: number | null;
  fullGameInterest: boolean;
  cols: number;
  rows: number;
  workersEnabled: boolean;
  dayNumber: number;
  dayPhase: 'day' | 'night_patch';
  strikesThisDay: number;
  confiscatedSeconds: number;
  lastNightPatchedCount: number;
  patchBrickCount: number;
  activeWorkerIds: number[];
}

interface DebugAnalyticsSummary {
  consent: ConsentState;
  isInternal: boolean;
  networkEnabled: boolean;
  eventCount: number;
  events: readonly AnalyticsEventRecord[];
}

interface DebugHandle {
  isReady(): boolean;
  isClipDone(): boolean;
  getState(): DebugStateSummary;
  getStats(): RenderStats | null;
  getAnalyticsState(): DebugAnalyticsSummary;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  getWorkerScreenPoint(workerId?: number): { x: number; y: number } | null;
  getToolTipScreenPoint(): { x: number; y: number } | null;
  getLastImpactToolTipScreenPoint(): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
  /**
   * Test-only helper: consumes a pending real pointerdown if queued and
   * advances idle/swing/cooldown ticks without altering damage or economy rules.
   */
  advanceCooldownForTest(maxTicks?: number): void;
  /**
   * Test-only helper for ?clip=1: steps the deterministic clip director forward.
   */
  stepClipForTest(ticks: number): void;
  setGuletPhaseForCapture(phase: number | null): void;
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
  const bootStartMs = performance.now();
  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud');
  if (!(canvas instanceof HTMLCanvasElement) || !(hudRoot instanceof HTMLElement)) {
    throw new Error('Missing #game-canvas or #hud element.');
  }

  const params = new URLSearchParams(window.location.search);
  const clipMode = params.get('clip') === '1';
  const workersEnabled = params.get('workers') === '1' && !clipMode;
  const clipDirector = clipMode ? createClipDirector() : null;
  const platform = createPlatform();
  await platform.init();
  if (platform.id === 'ios') {
    document.documentElement.classList.add('is-native-ios');
  }
  const isPortal = platform.id !== 'web';
  const input = createInputController(canvas, {
    onPanDelta: (dx, dy) => renderer?.addLookPan(-dx * 5.6, -dy * 3.6),
  });
  const sim = createSim(parseSeed(), { workersEnabled });

  let locale: Locale =
    platform.storageGet('psv_locale') === 'tr'
      ? 'tr'
      : platform.storageGet('psv_locale') === 'en'
        ? 'en'
        : platform.getLanguage();
  let text = getTranslations(locale);
  const storedShake = platform.storageGet('psv_reduce_shake');
  let reduceShake =
    storedShake !== null
      ? storedShake === '1'
      : typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const inputType = platform.isMobile() ? 'touch' : 'mouse';
  const analytics = clipMode
    ? createNoopAnalytics()
    : createPostHogAnalytics({
        platform,
        seed: sim.state.seed,
        language: locale,
        buildVersion: import.meta.env.VITE_BUILD_VERSION || '0.8.0',
        inputType,
        posthogKey: import.meta.env.VITE_POSTHOG_KEY,
        posthogHost: import.meta.env.VITE_POSTHOG_HOST,
        isDev: import.meta.env.DEV,
      });
  const tracker = createSessionTracker();

  const initialMuted =
    platform.isAudioMuted() || platform.storageGet('psv_muted') === '1';
  const audio = createAudioController({
    initialMuted,
    onMuteChange: (m) => platform.storageSet('psv_muted', m ? '1' : '0'),
  });
  const unlockAudioGesture = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockAudioGesture, { capture: true, passive: true });
  window.addEventListener('touchend', unlockAudioGesture, { capture: true, passive: true });
  window.addEventListener('click', unlockAudioGesture, { capture: true, passive: true });
  const unsubscribeMute = platform.onMuteChange((portalMuted) => {
    audio.setMuted(portalMuted);
    syncHud();
  });

  const perfOverlay = params.has('perf') ? createPerfOverlay(hudRoot) : null;
  const debugEventsOverlay =
    params.get('debug') === 'events'
      ? createDebugEventsOverlay(hudRoot, analytics)
      : null;

  let ready = false;
  let lastStats: RenderStats | null = null;
  let lastListingPrice = computeHouseListing(0).price;
  let prevSnapshot = snapshotSimForRender(sim.state);
  let latchedTrigger = false;
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let clientErrorCount = 0;
  let renderer: Awaited<ReturnType<typeof createSceneRenderer>> | null = null;

  function syncHud(): void {
    hud.update(
      sim.state.wall.seaViewPercent,
      sim.state.totalHits,
      sim.state.economy,
      audio.isMuted(),
      reduceShake,
      analytics.getConsent(),
      !loadingState && analytics.requiresConsentPrompt(),
      isPortal,
      sim.state.workers
    );
    debugEventsOverlay?.refreshStatus();
  }

  let loadingState = true;

  function processEvents(events: SimEvent[]): void {
    if (events.length === 0) {
      return;
    }
    renderer?.applySimEvents(sim.state.wall, events);

    for (const ev of events) {
      if (ev.type === 'impact') {
        if (!clipMode) {
          platform.gameplayStart();
        }
        // Starting to hit the wall before choosing treats consent as No (cookieless).
        if (!clipMode && analytics.getConsent() === 'unset') {
          analytics.setConsent('denied');
        }
        tracker.recordHit();
        const firstHitProps = tracker.recordFirstHit(performance.now());
        if (firstHitProps && !clipMode) {
          analytics.track('first_hit', firstHitProps);
        }
        audio.playImpact(ev.toolId, ev.material, ev.isWeakSpot);
        platform.haptic?.(
          ev.isWeakSpot || ev.toolId === 'sledgehammer' ? 'medium' : 'light'
        );
      } else if (ev.type === 'weak_spot_hit') {
        hud.showToast(text.weakSpotToast, 'gold');
      } else if (ev.type === 'chunk_collapsed') {
        audio.playCollapse(ev.count);
        const bonusEv = events.find((e) => e.type === 'scrap_gained');
        const bonus =
          bonusEv && bonusEv.type === 'scrap_gained' ? bonusEv.collapseBonus : 0;
        if (ev.count >= 3) {
          platform.haptic?.('heavy');
          hud.showToast(text.collapseToast(ev.count, bonus), 'pop');
        }
      } else if (ev.type === 'scrap_gained') {
        if (!clipMode && ev.amount > 0 && renderer) {
          const pt = renderer.projectWallCellToScreen(ev.col, ev.row);
          const isBonus =
            ev.collapseBonus > 0 ||
            ev.weakSpotBonus > 0 ||
            ev.surpriseBonus > 0;
          hud.showFloatingScrap(pt.x, pt.y, ev.amount, isBonus);
        }
      } else if (ev.type === 'surprise_triggered') {
        audio.playSurprise(ev.kind);
        hud.showToast(
          ev.kind === 'styrofoam'
            ? text.styrofoamToast
            : text.copperPipeToast(ev.bonusScrap),
          'gold'
        );
      } else if (ev.type === 'upgrade_bought') {
        audio.playShopBuy();
        platform.haptic?.('success');
        renderer?.setActiveTool(sim.state.economy.activeTool);
        if (!clipMode) {
          analytics.track('upgrade_bought', {
            id: ev.id,
            play_seconds: Math.round(sim.state.elapsedSeconds),
          });
        }
      } else if (ev.type === 'tool_equipped') {
        renderer?.setActiveTool(ev.toolId);
      } else if (ev.type === 'ending_reached') {
        platform.gameplayStop();
        platform.haptic?.('success');
        renderer?.setEveningMode(true);
        audio.playEndingChord();
      } else if (ev.type === 'ending_chosen') {
        if (ev.choice === 'sell') {
          platform.haptic?.('success');
          renderer?.setTeaGlassVisible(false);
          audio.playSoldChime();
        } else {
          renderer?.setTeaGlassVisible(true);
        }
        if (!clipMode) {
          analytics.track('ending_chosen', {
            choice: ev.choice,
            play_seconds: Math.round(
              sim.state.economy.completionSeconds ?? sim.state.elapsedSeconds
            ),
          });
        }
      } else if (ev.type === 'full_game_interest_recorded') {
        if (!clipMode) {
          analytics.track('full_game_interest');
        }
      } else if (ev.type === 'worker_arrived') {
        hud.showToast(text.workerArrivedToast, 'pop');
      } else if (ev.type === 'worker_hit') {
        audio.playHelmetTonk();
        platform.haptic?.('heavy');
        hud.showToast(text.workerStrikeToast(ev.strike, ev.scrapLost), 'gold');
      } else if (ev.type === 'night_started') {
        hud.showToast(text.nightPatchToast(ev.patchedCount), 'pop');
      } else if (ev.type === 'brick_patched') {
        audio.playBrickLay();
        renderer?.syncWall(sim.state.wall);
      } else if (ev.type === 'day_started') {
        renderer?.syncWall(sim.state.wall);
      }
    }

    const crossed = tracker.recordView(
      sim.state.wall.seaViewPercent,
      sim.state.elapsedSeconds
    );
    for (const m of crossed) {
      analytics.track('view_reached', m);
    }

    const listing = computeHouseListing(sim.state.wall.seaViewPercent);
    if (listing.price > lastListingPrice) {
      lastListingPrice = listing.price;
      audio.playPriceTick();
    }
    audio.setSeaViewPercent(sim.state.wall.seaViewPercent);
  }

  const hud = createHud(hudRoot, text, {
    onBuyUpgrade: (id: UpgradeId) => {
      audio.unlock();
      processEvents(purchaseUpgrade(sim, id));
      syncHud();
    },
    onEquipTool: (tool: ToolId) => {
      audio.unlock();
      processEvents(selectTool(sim, tool));
      syncHud();
    },
    onToggleMute: () => {
      audio.setMuted(!audio.isMuted());
      syncHud();
    },
    onToggleShake: () => {
      reduceShake = !reduceShake;
      platform.storageSet('psv_reduce_shake', reduceShake ? '1' : '0');
      renderer?.setReduceShake(reduceShake);
      syncHud();
    },
    onToggleLang: () => {
      locale = locale === 'en' ? 'tr' : 'en';
      platform.storageSet('psv_locale', locale);
      analytics.setLanguage(locale);
      text = getTranslations(locale);
      hud.setLocale(text);
      syncHud();
    },
    onConsentChoice: (choice) => {
      analytics.setConsent(choice);
      syncHud();
    },
    onToggleStatsConsent: () => {
      const next = analytics.getConsent() === 'granted' ? 'denied' : 'granted';
      analytics.setConsent(next);
      syncHud();
    },
    onChooseEnding: (choice) => {
      audio.unlock();
      processEvents(chooseEnding(sim, choice));
      syncHud();
    },
    onRecordInterest: () => {
      audio.unlock();
      processEvents(recordFullGameInterest(sim));
      syncHud();
    },
    onReset: () => {
      resetSim(sim);
      tracker.resetRun();
      prevSnapshot = snapshotSimForRender(sim.state);
      latchedTrigger = false;
      accumulator = 0;
      lastListingPrice = computeHouseListing(0).price;
      audio.setSeaViewPercent(0);
      renderer?.resetVisuals(sim.state.wall);
      syncHud();
    },
  }, platform.isMobile(), platform.id === 'ios');
  hud.setClipMode(clipMode);
  hud.setLoading(true);

  window.__PSV_DEBUG__ = {
    isReady: () => ready,
    isClipDone: () => (clipDirector ? clipDirector.isDone() : false),
    getState: () => {
      const listing = computeHouseListing(sim.state.wall.seaViewPercent);
      return {
        seed: sim.state.seed,
        tick: sim.state.tick,
        elapsedSeconds: sim.state.elapsedSeconds,
        seaViewPercent: sim.state.wall.seaViewPercent,
        brokenCells: sim.state.wall.brokenCells,
        totalCells: sim.state.wall.totalCells,
        totalHits: sim.state.totalHits,
        totalCollapsedCells: sim.state.totalCollapsedCells,
        swingPhase: sim.state.swingPhase,
        scrap: sim.state.economy.scrap,
        totalScrapEarned: sim.state.economy.totalScrapEarned,
        activeTool: sim.state.economy.activeTool,
        ownedTools: [...sim.state.economy.ownedTools],
        ownedPassives: [...sim.state.economy.ownedPassives],
        housePrice: listing.price,
        listingTier: listing.tier,
        endingPhase: sim.state.economy.endingPhase,
        weakSpotIndex: sim.state.wall.weakSpotIndex,
        fullGameInterest: sim.state.economy.fullGameInterest,
        cols: sim.state.wall.cols,
        rows: sim.state.wall.rows,
        workersEnabled: sim.state.workers.enabled,
        dayNumber: sim.state.workers.dayNumber,
        dayPhase: sim.state.workers.phase,
        strikesThisDay: sim.state.workers.strikesThisDay,
        confiscatedSeconds: sim.state.workers.confiscatedSeconds,
        lastNightPatchedCount: sim.state.workers.lastNightPatchedCount,
        patchBrickCount: sim.state.wall.cells.filter(
          (c) => c.stage !== 'gone' && c.material === 'patch_brick'
        ).length,
        activeWorkerIds: sim.state.workers.workers.map((w) => w.id),
      };
    },
    getStats: () => (lastStats ? { ...lastStats } : null),
    getAnalyticsState: () => ({
      consent: analytics.getConsent(),
      isInternal: analytics.isInternal(),
      networkEnabled: analytics.isNetworkEnabled(),
      eventCount: analytics.getDebugHistory().length,
      events: analytics.getDebugHistory(),
    }),
    getWallScreenPoint: (col: number, row: number) =>
      renderer ? renderer.projectWallCellToScreen(col, row) : null,
    getWorkerScreenPoint: (workerId = 1) =>
      renderer ? renderer.projectWorkerToScreen(workerId) : null,
    getToolTipScreenPoint: () =>
      renderer ? renderer.getToolTipScreenPoint() : null,
    getLastImpactToolTipScreenPoint: () =>
      renderer ? renderer.getLastImpactToolTipScreenPoint() : null,
    getAliveCells: () =>
      sim.state.wall.cells
        .filter((c) => c.stage !== 'gone')
        .map((c) => ({ col: c.col, row: c.row })),
    advanceCooldownForTest: (maxTicks = 80) => {
      const fi = input.consumeFrameInput();
      if (fi.triggerHit) {
        audio.unlock();
        latchedTrigger = true;
      }
      if (latchedTrigger && renderer && fi.pointerInside) {
        const aim = renderer.raycastWall(
          fi.ndcX,
          fi.ndcY,
          sim.state.wall,
          sim.state.workers
        );
        const startEvents = stepSim(sim, {
          aimCol: aim ? aim.col : null,
          aimRow: aim ? aim.row : null,
          triggerHit: true,
          holding: false,
        });
        latchedTrigger = false;
        processEvents(startEvents);
        renderer.stepPhysics(FIXED_DT);
      }
      for (let i = 0; i < maxTicks; i += 1) {
        if (
          sim.state.swingPhase === 'idle' &&
          sim.state.hitCooldown <= 0 &&
          sim.state.impactFreezeTicks <= 0 &&
          sim.state.workers.confiscatedSeconds <= 0 &&
          sim.state.workers.phase === 'day'
        ) {
          break;
        }
        const events = stepSim(sim);
        processEvents(events);
        renderer?.stepPhysics(FIXED_DT);
      }
      prevSnapshot = snapshotSimForRender(sim.state);
    },
    stepClipForTest: (ticks: number) => {
      if (!clipDirector) return;
      const count = Math.max(0, Math.floor(ticks));
      for (let i = 0; i < count; i += 1) {
        const events = clipDirector.step(sim);
        if (events.length > 0) {
          processEvents(events);
        }
        renderer?.stepPhysics(FIXED_DT);
      }
      prevSnapshot = snapshotSimForRender(sim.state);
      syncHud();
    },
    setGuletPhaseForCapture: (phase: number | null) => {
      renderer?.setGuletPhaseForCapture(phase);
    },
  };

  let contextLostBanner: HTMLDivElement | null = null;

  function showContextLostBanner(container: HTMLElement): void {
    if (contextLostBanner) return;
    const banner = document.createElement('div');
    banner.className = 'ending-card';
    banner.setAttribute('role', 'alert');
    const title = document.createElement('div');
    title.className = 'ending-title';
    title.textContent =
      locale === 'tr' ? 'Grafik bağlamı kayboldu' : 'Graphics context lost';
    const body = document.createElement('div');
    body.className = 'ending-body';
    body.textContent =
      locale === 'tr'
        ? 'Tarayıcı WebGL bağlamını sıfırladı. Geri yükleniyor veya sayfayı yenileyebilirsin.'
        : 'The browser reset the WebGL context. Restoring, or reload to continue.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-button primary';
    btn.textContent = locale === 'tr' ? 'Yeniden Dene' : 'Reload';
    btn.addEventListener('click', () => window.location.reload());
    banner.append(title, body, btn);
    container.appendChild(banner);
    contextLostBanner = banner;
  }

  function clearContextLostBanner(): void {
    if (contextLostBanner) {
      contextLostBanner.remove();
      contextLostBanner = null;
    }
  }

  renderer = await createSceneRenderer({
    canvas,
    isMobile: platform.isMobile(),
    initialWall: sim.state.wall,
    seed: sim.state.seed,
    greyMode: params.get('grey') === '1',
    workersEnabled,
    onContextLost: () => {
      showContextLostBanner(hudRoot);
    },
    onContextRestored: () => {
      clearContextLostBanner();
      handleResize();
      renderer?.syncWall(sim.state.wall);
    },
  });
  renderer.setReduceShake(reduceShake);

  const handleResize = (): void => {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    renderer?.resize(vw, vh);
  };
  const handleOrientationChange = (): void => {
    window.setTimeout(handleResize, 120);
  };
  handleResize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleOrientationChange);
  window.visualViewport?.addEventListener('resize', handleResize);

  ready = true;
  loadingState = false;
  hud.setLoading(false);
  syncHud();

  // Load PostHog strictly AFTER the first hit is already possible.
  const readyMs = performance.now();
  tracker.markReady(readyMs);
  analytics.initLazy();
  analytics.track('game_ready', {
    load_ms: Math.round(readyMs - bootStartMs),
    quality_level: platform.isMobile() ? 'medium' : 'high',
    input_type: platform.isMobile() ? 'touch' : 'mouse',
  });

  const handleError = (event: ErrorEvent): void => {
    if (clientErrorCount >= 3) return;
    clientErrorCount += 1;
    analytics.track('client_error', {
      type: 'error',
      message: (event.message || 'unknown').slice(0, 120),
    });
  };

  const handleRejection = (event: PromiseRejectionEvent): void => {
    if (clientErrorCount >= 3) return;
    clientErrorCount += 1;
    const msg =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason ?? 'rejection');
    analytics.track('client_error', {
      type: 'unhandledrejection',
      message: msg.slice(0, 120),
    });
  };

  const sendSessionEnd = (): void => {
    const payload = tracker.buildSessionEnd(sim.state.elapsedSeconds);
    if (payload) {
      analytics.flushSessionEnd({ ...payload });
    }
  };

  const handleVisibility = (): void => {
    if (document.hidden) {
      platform.gameplayStop();
      sendSessionEnd();
    } else {
      tracker.reopenSession();
      if (!clipMode && sim.state.totalHits > 0 && sim.state.economy.endingPhase === 'playing') {
        platform.gameplayStart();
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    if (event.key === 'Escape') {
      hud.closeOverlays();
      return;
    }
    if (
      clipMode ||
      sim.state.economy.endingPhase !== 'playing' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'b') {
      hud.toggleShop();
      return;
    }
    if (key === '1') {
      audio.unlock();
      processEvents(selectTool(sim, 'hammer'));
      syncHud();
      return;
    }
    const map: Record<string, { id: UpgradeId; isTool: boolean }> = {
      '2': { id: 'sledgehammer', isTool: true },
      '3': { id: 'jackhammer', isTool: true },
      '4': { id: 'heavy_head', isTool: false },
      '5': { id: 'salvage_bonus', isTool: false },
    };
    const slot = map[key];
    if (!slot) return;
    audio.unlock();
    if (isUpgradeOwned(sim.state.economy, slot.id)) {
      if (slot.isTool) {
        processEvents(selectTool(sim, slot.id as ToolId));
        syncHud();
      }
    } else if (canBuyUpgrade(sim.state.economy, slot.id)) {
      processEvents(purchaseUpgrade(sim, slot.id));
      syncHud();
    }
  };

  window.addEventListener('error', handleError);
  window.addEventListener('unhandledrejection', handleRejection);
  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('pagehide', sendSessionEnd);

  lastTime = performance.now();
  accumulator = 0;
  prevSnapshot = snapshotSimForRender(sim.state);

  const isAutomated =
    typeof navigator !== 'undefined' && navigator.webdriver === true;
  const qualityOrder: ReadonlyArray<'low' | 'medium' | 'high'> = [
    'low',
    'medium',
    'high',
  ];
  let qualityIdx = platform.isMobile() ? 1 : 2;
  let qualWindowMs = 0;
  let qualWindowFrames = 0;
  let slowStreak = 0;
  let fastStreak = 0;

  const frame = (now: number): void => {
    if (!renderer) {
      return;
    }

    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const clampedDt = Math.min(rawDt, MAX_FRAME_DT);
    const frameMs = rawDt * 1000;
    tracker.recordFrameMs(frameMs);

    if (!isAutomated && frameMs > 0 && frameMs < 500) {
      qualWindowMs += frameMs;
      qualWindowFrames += 1;
      if (qualWindowMs >= 2000) {
        const avgMs = qualWindowMs / Math.max(1, qualWindowFrames);
        const slowLimit = platform.isMobile() ? 44 : 28;
        const fastLimit = platform.isMobile() ? 26 : 15;
        if (avgMs > slowLimit) {
          slowStreak += 1;
          fastStreak = 0;
          if (slowStreak >= 2 && qualityIdx > 0) {
            qualityIdx -= 1;
            renderer.setQualityLevel(qualityOrder[qualityIdx]!);
            slowStreak = 0;
          }
        } else if (avgMs < fastLimit) {
          fastStreak += 1;
          slowStreak = 0;
          if (fastStreak >= 4 && qualityIdx < qualityOrder.length - 1) {
            qualityIdx += 1;
            renderer.setQualityLevel(qualityOrder[qualityIdx]!);
            fastStreak = 0;
          }
        } else {
          slowStreak = 0;
          fastStreak = 0;
        }
        qualWindowMs = 0;
        qualWindowFrames = 0;
      }
    }

    const frameInput = input.consumeFrameInput();
    if (frameInput.triggerHit) {
      audio.unlock();
      latchedTrigger = true;
    }

    renderer.updateParallax(
      frameInput.pointerInside ? frameInput.ndcX : 0,
      frameInput.pointerInside ? frameInput.ndcY : 0,
      clampedDt
    );

    const aimTarget = frameInput.pointerInside
      ? renderer.raycastWall(
          frameInput.ndcX,
          frameInput.ndcY,
          sim.state.wall,
          sim.state.workers
        )
      : null;
    const isHoverWeak =
      aimTarget !== null &&
      aimTarget.workerId === null &&
      sim.state.wall.weakSpotIndex ===
        aimTarget.row * sim.state.wall.cols + aimTarget.col;
    renderer.setAimMarker(
      aimTarget,
      isHoverWeak,
      aimTarget !== null && aimTarget.workerId !== null
    );

    accumulator += clampedDt;
    while (accumulator >= FIXED_DT) {
      prevSnapshot = snapshotSimForRender(sim.state);
      const events = clipDirector
        ? clipDirector.step(sim)
        : stepSim(sim, {
            aimCol: aimTarget ? aimTarget.col : null,
            aimRow: aimTarget ? aimTarget.row : null,
            triggerHit: latchedTrigger,
            holding: frameInput.holding,
          });
      latchedTrigger = false;

      if (events.length > 0) {
        processEvents(events);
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

    syncHud();
    perfOverlay?.update(rawDt * 1000, lastStats);

    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    platform.gameplayStop();
    sendSessionEnd();
    unsubscribeMute();
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('pointerdown', unlockAudioGesture, { capture: true });
    window.removeEventListener('touchstart', unlockAudioGesture, { capture: true });
    window.removeEventListener('touchend', unlockAudioGesture, { capture: true });
    window.removeEventListener('click', unlockAudioGesture, { capture: true });
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('orientationchange', handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', handleResize);
    window.removeEventListener('error', handleError);
    window.removeEventListener('unhandledrejection', handleRejection);
    window.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('pagehide', sendSessionEnd);
    input.dispose();
    hud.dispose();
    perfOverlay?.dispose();
    debugEventsOverlay?.dispose();
    audio.dispose();
    clearContextLostBanner();
    renderer?.dispose();
    analytics.dispose();
  });
}

function showFatalOverlay(
  container: HTMLElement,
  message: string,
  retryLabel: string
): void {
  const existing = container.querySelector('.ending-card[data-fatal="1"]');
  if (existing) return;
  const loading = container.querySelector('.loading-pill');
  loading?.classList.add('hidden');

  const card = document.createElement('div');
  card.className = 'ending-card';
  card.dataset.fatal = '1';
  card.setAttribute('role', 'alert');
  card.style.pointerEvents = 'auto';

  const body = document.createElement('div');
  body.className = 'ending-body';
  body.textContent = message;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hud-button primary';
  btn.textContent = retryLabel;
  btn.addEventListener('click', () => window.location.reload());

  card.append(body, btn);
  container.appendChild(card);
}

start().catch((err) => {
  const isTr =
    typeof navigator !== 'undefined' &&
    navigator.language.toLowerCase().startsWith('tr');
  const root = document.getElementById('hud') ?? document.body;
  showFatalOverlay(
    root,
    isTr
      ? '3D sahne yüklenemedi (WebGL veya ağ hatası). Lütfen sayfayı yenile.'
      : 'Could not load the 3D scene (WebGL or network error). Please reload.',
    isTr ? 'Yeniden Dene' : 'Reload'
  );
  console.error('Boot failed:', err);
});
