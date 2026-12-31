import './style.css';
import { createNoopAnalytics } from './analytics/noop';
import { createAudioController } from './audio';
import { createInputController } from './input';
import { createStandalonePlatform } from './platform/standalone';
import { createSceneRenderer, type RenderStats } from './render/renderer';
import { DEFAULT_SEED, FIXED_DT, MAX_FRAME_DT } from './sim/balance';
import {
  computeHouseListing,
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
}

interface DebugHandle {
  isReady(): boolean;
  getState(): DebugStateSummary;
  getStats(): RenderStats | null;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  getToolTipScreenPoint(): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
  /**
   * Test-only helper: advances idle/cooldown/swing ticks without altering damage
   * or economy rules, so Playwright can complete a full 0->100% run quickly.
   */
  advanceCooldownForTest(maxTicks?: number): void;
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
  const input = createInputController(canvas);
  const sim = createSim(parseSeed());

  let locale: Locale =
    platform.storageGet('psv_locale') === 'tr'
      ? 'tr'
      : platform.storageGet('psv_locale') === 'en'
        ? 'en'
        : platform.getLanguage();
  let text = getTranslations(locale);
  let reduceShake = platform.storageGet('psv_reduce_shake') === '1';

  const audio = createAudioController({
    initialMuted: platform.storageGet('psv_muted') === '1',
    onMuteChange: (m) => platform.storageSet('psv_muted', m ? '1' : '0'),
  });

  const perfOverlay = params.has('perf') ? createPerfOverlay(hudRoot) : null;

  let ready = false;
  let lastStats: RenderStats | null = null;
  let lastListingPrice = computeHouseListing(0).price;
  let prevSnapshot = snapshotSimForRender(sim.state);
  let latchedTrigger = false;
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let renderer: Awaited<ReturnType<typeof createSceneRenderer>> | null = null;

  function processEvents(events: SimEvent[]): void {
    if (events.length === 0) {
      return;
    }
    renderer?.applySimEvents(sim.state.wall, events);

    for (const ev of events) {
      if (ev.type === 'impact') {
        audio.playImpact(ev.toolId, ev.material, ev.isWeakSpot);
      } else if (ev.type === 'weak_spot_hit') {
        hud.showToast(text.weakSpotToast, 'gold');
      } else if (ev.type === 'chunk_collapsed') {
        audio.playCollapse(ev.count);
        const bonusEv = events.find((e) => e.type === 'scrap_gained');
        const bonus =
          bonusEv && bonusEv.type === 'scrap_gained' ? bonusEv.collapseBonus : 0;
        if (ev.count >= 3) {
          hud.showToast(text.collapseToast(ev.count, bonus), 'pop');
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
        renderer?.setActiveTool(sim.state.economy.activeTool);
      } else if (ev.type === 'tool_equipped') {
        renderer?.setActiveTool(ev.toolId);
      } else if (ev.type === 'ending_reached') {
        renderer?.setEveningMode(true);
        audio.playEndingChord();
      } else if (ev.type === 'ending_chosen') {
        analytics.track('ending_chosen', { choice: ev.choice });
      } else if (ev.type === 'full_game_interest_recorded') {
        analytics.track('full_game_interest');
      }
    }

    const listing = computeHouseListing(sim.state.wall.seaViewPercent);
    if (listing.price > lastListingPrice) {
      lastListingPrice = listing.price;
      audio.playPriceTick();
    }
  }

  const hud = createHud(hudRoot, text, {
    onBuyUpgrade: (id: UpgradeId) => {
      audio.unlock();
      processEvents(purchaseUpgrade(sim, id));
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onEquipTool: (tool: ToolId) => {
      audio.unlock();
      processEvents(selectTool(sim, tool));
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onToggleMute: () => {
      audio.setMuted(!audio.isMuted());
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onToggleShake: () => {
      reduceShake = !reduceShake;
      platform.storageSet('psv_reduce_shake', reduceShake ? '1' : '0');
      renderer?.setReduceShake(reduceShake);
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onToggleLang: () => {
      locale = locale === 'en' ? 'tr' : 'en';
      platform.storageSet('psv_locale', locale);
      text = getTranslations(locale);
      hud.setLocale(text);
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onChooseEnding: (choice) => {
      audio.unlock();
      processEvents(chooseEnding(sim, choice));
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onRecordInterest: () => {
      audio.unlock();
      processEvents(recordFullGameInterest(sim));
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
    onReset: () => {
      resetSim(sim);
      prevSnapshot = snapshotSimForRender(sim.state);
      latchedTrigger = false;
      accumulator = 0;
      lastListingPrice = computeHouseListing(0).price;
      renderer?.resetVisuals(sim.state.wall);
      hud.update(
        sim.state.wall.seaViewPercent,
        sim.state.totalHits,
        sim.state.economy,
        audio.isMuted(),
        reduceShake
      );
    },
  });
  hud.setLoading(true);

  window.__PSV_DEBUG__ = {
    isReady: () => ready,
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
      };
    },
    getStats: () => (lastStats ? { ...lastStats } : null),
    getWallScreenPoint: (col: number, row: number) =>
      renderer ? renderer.projectWallCellToScreen(col, row) : null,
    getToolTipScreenPoint: () =>
      renderer ? renderer.getToolTipScreenPoint() : null,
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
        const aim = renderer.raycastWall(fi.ndcX, fi.ndcY, sim.state.wall);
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
          sim.state.impactFreezeTicks <= 0
        ) {
          break;
        }
        const events = stepSim(sim);
        processEvents(events);
        renderer?.stepPhysics(FIXED_DT);
      }
      prevSnapshot = snapshotSimForRender(sim.state);
    },
  };

  renderer = await createSceneRenderer({
    canvas,
    isMobile: platform.isMobile(),
    initialWall: sim.state.wall,
    seed: sim.state.seed,
  });
  renderer.setReduceShake(reduceShake);

  const handleResize = (): void => {
    renderer?.resize(window.innerWidth, window.innerHeight);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  ready = true;
  hud.setLoading(false);
  hud.update(
    sim.state.wall.seaViewPercent,
    sim.state.totalHits,
    sim.state.economy,
    audio.isMuted(),
    reduceShake
  );

  analytics.track('m2_boot', {
    platform: platform.id,
    muted: audio.isMuted(),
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
      audio.unlock();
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
    const isHoverWeak =
      aimTarget !== null &&
      sim.state.wall.weakSpotIndex ===
        aimTarget.row * sim.state.wall.cols + aimTarget.col;
    renderer.setAimMarker(aimTarget, isHoverWeak);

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

    hud.update(
      sim.state.wall.seaViewPercent,
      sim.state.totalHits,
      sim.state.economy,
      audio.isMuted(),
      reduceShake
    );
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
    audio.dispose();
    renderer?.dispose();
    analytics.flush();
  });
}

void start();
