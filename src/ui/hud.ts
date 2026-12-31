/**
 * Complete M2 HUD:
 * - Opening one-liner (fades after first hit; no menu before play)
 * - Top-left Sea View % + FOR SALE listing card + Scrap counter
 * - Top-right compact settings (Mute, Reduce Shake, EN/TR) + Rıza's Hardware toggle
 * - Collapsible shop drawer (3 tools + 2 passives max)
 * - Floating callout toasts
 * - 100% evening ending choice + result card + full-game interest button
 * Plain HTML/CSS above canvas; touch targets >= 44 px.
 */

import {
  canBuyUpgrade,
  computeHouseListing,
  getUpgradeCost,
  isUpgradeOwned,
  type EconomyState,
  type ToolId,
  type UpgradeId,
} from '../sim/economy';
import type { ConsentState } from '../analytics/types';
import type { WorkersState } from '../sim/workers';
import type { Translations } from './i18n';

export interface HudCallbacks {
  onBuyUpgrade: (id: UpgradeId) => void;
  onEquipTool: (tool: ToolId) => void;
  onToggleMute: () => void;
  onToggleShake: () => void;
  onToggleLang: () => void;
  onConsentChoice: (choice: 'granted' | 'denied') => void;
  onToggleStatsConsent: () => void;
  onChooseEnding: (choice: 'sell' | 'keep') => void;
  onRecordInterest: () => void;
  onReset: () => void;
}

export interface HudController {
  setLoading(loading: boolean): void;
  setClipMode(enabled: boolean): void;
  setLocale(text: Translations): void;
  toggleShop(): void;
  update(
    seaViewPercent: number,
    totalHits: number,
    economy: EconomyState,
    muted: boolean,
    reduceShake: boolean,
    consent: ConsentState,
    showConsentPrompt: boolean,
    isPortal: boolean,
    workers?: WorkersState
  ): void;
  showToast(message: string, tone?: 'normal' | 'gold' | 'pop'): void;
  dispose(): void;
}

function formatPrice(price: number): string {
  return `$${price.toLocaleString('en-US')}`;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function createHud(
  hudRoot: HTMLElement,
  initialText: Translations,
  callbacks: HudCallbacks
): HudController {
  let text = initialText;
  let shopOpen = false;
  let lastDisplayPct = -1;
  let lastPrice = -1;
  let lastScrap = -1;
  let lastShopKey = '';
  let lastQuickKey = '';
  let lastEndingPhase = '';

  const root = document.createElement('div');
  root.className = 'hud-root';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'loading-pill';
  root.appendChild(loadingEl);

  // Opening line (non-blocking).
  const openingEl = document.createElement('div');
  openingEl.className = 'opening-line';
  root.appendChild(openingEl);

  // Top-left cluster: Sea view %, FOR SALE card, Scrap.
  const leftStack = document.createElement('div');
  leftStack.className = 'hud-left-stack';

  const viewPanel = document.createElement('div');
  viewPanel.className = 'sea-view-panel';
  const labelRow = document.createElement('div');
  labelRow.className = 'sea-view-label-row';
  const viewLabel = document.createElement('span');
  const viewValue = document.createElement('strong');
  viewValue.className = 'sea-view-value';
  viewValue.textContent = '0%';
  labelRow.append(viewLabel, viewValue);
  const barTrack = document.createElement('div');
  barTrack.className = 'sea-view-track';
  const barFill = document.createElement('div');
  barFill.className = 'sea-view-fill';
  barTrack.appendChild(barFill);
  viewPanel.append(labelRow, barTrack);

  const saleCard = document.createElement('div');
  saleCard.className = 'for-sale-card';
  const saleBadge = document.createElement('span');
  saleBadge.className = 'for-sale-badge';
  const saleTier = document.createElement('span');
  saleTier.className = 'for-sale-tier';
  const salePrice = document.createElement('strong');
  salePrice.className = 'for-sale-price';
  saleCard.append(saleBadge, saleTier, salePrice);

  const scrapChip = document.createElement('div');
  scrapChip.className = 'scrap-chip';
  const scrapLabel = document.createElement('span');
  const scrapValue = document.createElement('strong');
  scrapValue.className = 'scrap-value';
  scrapChip.append(scrapLabel, scrapValue);

  const workerChip = document.createElement('div');
  workerChip.className = 'worker-chip hidden';
  const workerDayLabel = document.createElement('strong');
  workerDayLabel.className = 'worker-day-label';
  const workerSubLabel = document.createElement('span');
  workerSubLabel.className = 'worker-sub-label';
  workerChip.append(workerDayLabel, workerSubLabel);

  leftStack.append(viewPanel, saleCard, scrapChip, workerChip);
  root.appendChild(leftStack);

  // Top-right controls: Mute, Reduce Shake, EN/TR, Shop toggle.
  const topRight = document.createElement('div');
  topRight.className = 'hud-top-right';

  const controlsRow = document.createElement('div');
  controlsRow.className = 'hud-controls-row';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'icon-btn';
  muteBtn.addEventListener('click', callbacks.onToggleMute);

  const shakeBtn = document.createElement('button');
  shakeBtn.type = 'button';
  shakeBtn.className = 'icon-btn';
  shakeBtn.addEventListener('click', callbacks.onToggleShake);

  const langBtn = document.createElement('button');
  langBtn.type = 'button';
  langBtn.className = 'icon-btn';
  langBtn.addEventListener('click', callbacks.onToggleLang);

  const statsBtn = document.createElement('button');
  statsBtn.type = 'button';
  statsBtn.className = 'icon-btn';
  statsBtn.dataset.action = 'toggle-stats';
  statsBtn.addEventListener('click', callbacks.onToggleStatsConsent);

  const privacySettingsLink = document.createElement('a');
  privacySettingsLink.className = 'icon-link';
  privacySettingsLink.href = './privacy.html';
  privacySettingsLink.target = '_blank';
  privacySettingsLink.rel = 'noopener noreferrer';

  controlsRow.append(muteBtn, shakeBtn, langBtn, statsBtn, privacySettingsLink);

  // Non-blocking consent choice bar (shown until choice or first hit on standalone web).
  const consentBar = document.createElement('div');
  consentBar.className = 'consent-bar hidden';
  const consentLabel = document.createElement('span');
  consentLabel.className = 'consent-label';
  const consentActions = document.createElement('div');
  consentActions.className = 'consent-actions';
  const consentYesBtn = document.createElement('button');
  consentYesBtn.type = 'button';
  consentYesBtn.className = 'consent-btn';
  consentYesBtn.dataset.consent = 'yes';
  consentYesBtn.addEventListener('click', () => callbacks.onConsentChoice('granted'));
  const consentNoBtn = document.createElement('button');
  consentNoBtn.type = 'button';
  consentNoBtn.className = 'consent-btn';
  consentNoBtn.dataset.consent = 'no';
  consentNoBtn.addEventListener('click', () => callbacks.onConsentChoice('denied'));
  const consentPrivacyLink = document.createElement('a');
  consentPrivacyLink.className = 'consent-privacy-link';
  consentPrivacyLink.href = './privacy.html';
  consentPrivacyLink.target = '_blank';
  consentPrivacyLink.rel = 'noopener noreferrer';
  consentActions.append(consentYesBtn, consentNoBtn, consentPrivacyLink);
  consentBar.append(consentLabel, consentActions);
  root.appendChild(consentBar);

  const shopToggleBtn = document.createElement('button');
  shopToggleBtn.type = 'button';
  shopToggleBtn.className = 'shop-toggle-btn';
  const shopToggleLabel = document.createElement('span');
  const shopDot = document.createElement('span');
  shopDot.className = 'shop-badge-dot hidden';
  shopToggleBtn.append(shopToggleLabel, shopDot);
  shopToggleBtn.addEventListener('click', () => {
    shopOpen = !shopOpen;
    shopDrawer.classList.toggle('hidden', !shopOpen);
  });

  topRight.append(controlsRow, shopToggleBtn);
  root.appendChild(topRight);

  // Collapsible Rıza's Hardware shop drawer.
  const shopDrawer = document.createElement('div');
  shopDrawer.className = 'shop-drawer hidden';
  const shopHeader = document.createElement('div');
  shopHeader.className = 'shop-header';
  const shopTitleEl = document.createElement('strong');
  const shopCloseBtn = document.createElement('button');
  shopCloseBtn.type = 'button';
  shopCloseBtn.className = 'shop-close-btn';
  shopCloseBtn.addEventListener('click', () => {
    shopOpen = false;
    shopDrawer.classList.add('hidden');
  });
  shopHeader.append(shopTitleEl, shopCloseBtn);

  const shopBody = document.createElement('div');
  shopBody.className = 'shop-body';
  shopDrawer.append(shopHeader, shopBody);
  root.appendChild(shopDrawer);

  // First-hit hint pill.
  const hintEl = document.createElement('div');
  hintEl.className = 'tap-hint';
  root.appendChild(hintEl);

  // Toast callout stack.
  const toastStack = document.createElement('div');
  toastStack.className = 'toast-stack';
  root.appendChild(toastStack);

  // Effortless 1-click quick-buy / quick-equip bar (keys 1-5).
  const quickShopBar = document.createElement('div');
  quickShopBar.className = 'quick-shop-bar';
  root.appendChild(quickShopBar);

  // Ending overlay (choice -> result + full game interest).
  const endingCard = document.createElement('div');
  endingCard.className = 'ending-card hidden';
  root.appendChild(endingCard);

  hudRoot.appendChild(root);

  function applyStaticText(): void {
    loadingEl.textContent = text.loading;
    openingEl.textContent = text.openingLine;
    viewLabel.textContent = text.seaViewLabel;
    saleBadge.textContent = text.forSaleBadge;
    scrapLabel.textContent = text.scrapLabel;
    hintEl.textContent = text.tapHint;
    shopToggleLabel.textContent = text.shopButton;
    shopTitleEl.textContent = text.shopTitle;
    shopCloseBtn.textContent = text.shopClose;
    langBtn.textContent = text.langToggle;
    consentLabel.textContent = text.consentPrompt;
    consentYesBtn.textContent = text.consentYes;
    consentNoBtn.textContent = text.consentNo;
    consentPrivacyLink.textContent = text.privacyLink;
    privacySettingsLink.textContent = text.privacyLink;
    lastShopKey = '';
    lastQuickKey = '';
    lastEndingPhase = '';
    lastDisplayPct = -1;
    lastPrice = -1;
    lastScrap = -1;
  }

  function renderQuickBar(economy: EconomyState): void {
    const key = JSON.stringify({
      scrap: economy.scrap,
      active: economy.activeTool,
      tools: economy.ownedTools,
      passives: economy.ownedPassives,
      lang: text.title,
    });
    if (key === lastQuickKey) return;
    lastQuickKey = key;
    quickShopBar.innerHTML = '';

    type QuickSlot = {
      keyNum: string;
      id: ToolId | UpgradeId;
      isTool: boolean;
      label: string;
    };

    const slots: QuickSlot[] = [
      { keyNum: '1', id: 'hammer', isTool: true, label: text.toolNames.hammer },
      { keyNum: '2', id: 'sledgehammer', isTool: true, label: text.toolNames.sledgehammer },
      { keyNum: '3', id: 'jackhammer', isTool: true, label: text.toolNames.jackhammer },
      { keyNum: '4', id: 'heavy_head', isTool: false, label: text.upgradeNames.heavy_head },
      { keyNum: '5', id: 'salvage_bonus', isTool: false, label: text.upgradeNames.salvage_bonus },
    ];

    for (const slot of slots) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-slot-btn';
      btn.dataset.quickId = slot.id;

      const keyBadge = document.createElement('span');
      keyBadge.className = 'quick-key';
      keyBadge.textContent = slot.keyNum;

      const nameEl = document.createElement('span');
      nameEl.className = 'quick-name';
      nameEl.textContent = slot.label;

      const statusEl = document.createElement('span');
      statusEl.className = 'quick-status';

      const progressEl = document.createElement('span');
      progressEl.className = 'quick-progress';

      if (slot.id === 'hammer') {
        const equipped = economy.activeTool === 'hammer';
        btn.classList.add(equipped ? 'is-equipped' : 'is-owned');
        statusEl.textContent = equipped ? '●' : text.equipLabel;
        btn.addEventListener('click', () => callbacks.onEquipTool('hammer'));
      } else {
        const uid = slot.id as UpgradeId;
        const owned = isUpgradeOwned(economy, uid);
        if (owned) {
          if (slot.isTool) {
            const toolId = uid as ToolId;
            const equipped = economy.activeTool === toolId;
            btn.classList.add(equipped ? 'is-equipped' : 'is-owned');
            statusEl.textContent = equipped ? '●' : text.equipLabel;
            btn.addEventListener('click', () => callbacks.onEquipTool(toolId));
          } else {
            btn.classList.add('is-owned');
            btn.disabled = true;
            statusEl.textContent = '✓';
          }
        } else {
          const cost = getUpgradeCost(uid);
          const affordable = canBuyUpgrade(economy, uid);
          const pct = Math.min(100, (economy.scrap / Math.max(1, cost)) * 100);
          progressEl.style.width = `${pct.toFixed(0)}%`;
          statusEl.textContent = `${cost}`;
          btn.disabled = !affordable;
          if (affordable) {
            btn.classList.add('is-affordable');
          }
          btn.addEventListener('click', () => callbacks.onBuyUpgrade(uid));
        }
      }

      btn.append(keyBadge, nameEl, statusEl, progressEl);
      quickShopBar.appendChild(btn);
    }
  }

  function renderShop(economy: EconomyState): void {
    const shopKey = JSON.stringify({
      scrap: economy.scrap,
      active: economy.activeTool,
      tools: economy.ownedTools,
      passives: economy.ownedPassives,
      title: text.shopTitle,
    });
    if (shopKey === lastShopKey) {
      return;
    }
    lastShopKey = shopKey;
    shopBody.innerHTML = '';

    const toolsTitle = document.createElement('div');
    toolsTitle.className = 'shop-section-title';
    toolsTitle.textContent = text.toolsHeading;
    shopBody.appendChild(toolsTitle);

    const toolList: ToolId[] = ['hammer', 'sledgehammer', 'jackhammer'];
    for (const toolId of toolList) {
      const row = document.createElement('div');
      row.className = 'shop-item';
      const info = document.createElement('div');
      info.className = 'shop-item-info';
      const name = document.createElement('div');
      name.className = 'shop-item-name';
      name.textContent = text.toolNames[toolId];
      const desc = document.createElement('div');
      desc.className = 'shop-item-desc';
      desc.textContent = text.toolDesc[toolId];
      info.append(name, desc);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'shop-action-btn';

      const owned = economy.ownedTools.includes(toolId);
      if (owned) {
        if (economy.activeTool === toolId) {
          actionBtn.textContent = text.equippedLabel;
          actionBtn.disabled = true;
          actionBtn.classList.add('is-equipped');
        } else {
          actionBtn.textContent = text.equipLabel;
          actionBtn.addEventListener('click', () => callbacks.onEquipTool(toolId));
        }
      } else {
        const uid = toolId as UpgradeId;
        const cost = getUpgradeCost(uid);
        actionBtn.textContent = `${text.buyLabel} ${cost}`;
        actionBtn.dataset.upgradeId = uid;
        const affordable = canBuyUpgrade(economy, uid);
        actionBtn.disabled = !affordable;
        if (affordable) {
          actionBtn.classList.add('is-affordable');
        }
        actionBtn.addEventListener('click', () => callbacks.onBuyUpgrade(uid));
      }

      row.append(info, actionBtn);
      shopBody.appendChild(row);
    }

    const passiveTitle = document.createElement('div');
    passiveTitle.className = 'shop-section-title';
    passiveTitle.textContent = text.passivesHeading;
    shopBody.appendChild(passiveTitle);

    const passiveIds: UpgradeId[] = ['heavy_head', 'salvage_bonus'];
    for (const pid of passiveIds) {
      const row = document.createElement('div');
      row.className = 'shop-item';
      const info = document.createElement('div');
      info.className = 'shop-item-info';
      const name = document.createElement('div');
      name.className = 'shop-item-name';
      name.textContent = text.upgradeNames[pid];
      const desc = document.createElement('div');
      desc.className = 'shop-item-desc';
      desc.textContent = text.upgradeDesc[pid];
      info.append(name, desc);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'shop-action-btn';

      if (isUpgradeOwned(economy, pid)) {
        actionBtn.textContent = text.ownedLabel;
        actionBtn.disabled = true;
        actionBtn.classList.add('is-equipped');
      } else {
        const cost = getUpgradeCost(pid);
        actionBtn.textContent = `${text.buyLabel} ${cost}`;
        actionBtn.dataset.upgradeId = pid;
        const affordable = canBuyUpgrade(economy, pid);
        actionBtn.disabled = !affordable;
        if (affordable) {
          actionBtn.classList.add('is-affordable');
        }
        actionBtn.addEventListener('click', () => callbacks.onBuyUpgrade(pid));
      }

      row.append(info, actionBtn);
      shopBody.appendChild(row);
    }
  }

  function renderEnding(economy: EconomyState): void {
    const key = `${economy.endingPhase}:${economy.fullGameInterest}:${text.sellButton}`;
    if (key === lastEndingPhase) {
      return;
    }
    lastEndingPhase = key;

    if (economy.endingPhase === 'playing') {
      endingCard.classList.add('hidden');
      endingCard.innerHTML = '';
      return;
    }

    shopOpen = false;
    shopDrawer.classList.add('hidden');
    endingCard.classList.remove('hidden');
    endingCard.innerHTML = '';

    const finalListing = computeHouseListing(100);
    const timeStr = formatTime(economy.completionSeconds ?? 0);

    if (economy.endingPhase === 'choosing') {
      const title = document.createElement('div');
      title.className = 'ending-title';
      title.textContent = text.endingChoiceTitle;

      const sub = document.createElement('div');
      sub.className = 'ending-body';
      sub.textContent = text.endingChoiceSub(formatPrice(finalListing.price));

      const btnRow = document.createElement('div');
      btnRow.className = 'ending-btn-row';

      const sellBtn = document.createElement('button');
      sellBtn.type = 'button';
      sellBtn.className = 'hud-button secondary';
      sellBtn.dataset.ending = 'sell';
      sellBtn.textContent = text.sellButton;
      sellBtn.addEventListener('click', () => callbacks.onChooseEnding('sell'));

      const keepBtn = document.createElement('button');
      keepBtn.type = 'button';
      keepBtn.className = 'hud-button primary';
      keepBtn.dataset.ending = 'keep';
      keepBtn.textContent = text.keepButton;
      keepBtn.addEventListener('click', () => callbacks.onChooseEnding('keep'));

      btnRow.append(sellBtn, keepBtn);
      endingCard.append(title, sub, btnRow);
      return;
    }

    const title = document.createElement('div');
    title.className = 'ending-title';
    title.textContent =
      economy.endingPhase === 'sold' ? text.soldTitle : text.keptTitle;

    const body = document.createElement('div');
    body.className = 'ending-body';
    body.textContent =
      economy.endingPhase === 'sold'
        ? text.soldBody(formatPrice(finalListing.price), timeStr)
        : text.keptBody(timeStr);

    const prompt = document.createElement('div');
    prompt.className = 'ending-prompt';
    prompt.textContent = text.fullGamePrompt;

    const btnRow = document.createElement('div');
    btnRow.className = 'ending-btn-row';

    const interestBtn = document.createElement('button');
    interestBtn.type = 'button';
    interestBtn.className = 'hud-button primary';
    interestBtn.dataset.action = 'interest';
    interestBtn.disabled = economy.fullGameInterest;
    interestBtn.textContent = economy.fullGameInterest
      ? text.interestSaved
      : text.interestButton;
    interestBtn.addEventListener('click', callbacks.onRecordInterest);

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'hud-button secondary';
    replayBtn.dataset.action = 'replay';
    replayBtn.textContent = text.playAgain;
    replayBtn.addEventListener('click', callbacks.onReset);

    btnRow.append(interestBtn, replayBtn);
    endingCard.append(title, body, prompt, btnRow);
  }

  function setLoading(loading: boolean): void {
    loadingEl.classList.toggle('hidden', !loading);
    leftStack.classList.toggle('hidden', loading);
    topRight.classList.toggle('hidden', loading);
    quickShopBar.classList.toggle('hidden', loading);
    openingEl.classList.toggle('hidden', loading);
    hintEl.classList.toggle('hidden', loading);
  }

  function toggleShop(): void {
    shopOpen = !shopOpen;
    shopDrawer.classList.toggle('hidden', !shopOpen);
  }

  function setLocale(next: Translations): void {
    text = next;
    applyStaticText();
  }

  function update(
    seaViewPercent: number,
    totalHits: number,
    economy: EconomyState,
    muted: boolean,
    reduceShake: boolean,
    consent: ConsentState,
    showConsentPrompt: boolean,
    isPortal: boolean,
    workers?: WorkersState
  ): void {
    const clamped = Math.max(0, Math.min(100, seaViewPercent));
    let displayPct: number;
    if (clamped <= 0) displayPct = 0;
    else if (clamped < 1) displayPct = 1;
    else if (clamped >= 100) displayPct = 100;
    else displayPct = Math.min(99, Math.floor(clamped));

    if (displayPct !== lastDisplayPct) {
      lastDisplayPct = displayPct;
      viewValue.textContent = `${displayPct}%`;
      barFill.style.width = `${clamped.toFixed(1)}%`;
    }

    const listing = computeHouseListing(clamped);
    saleTier.textContent = text.tiers[listing.tier];
    if (listing.price !== lastPrice) {
      lastPrice = listing.price;
      salePrice.textContent = formatPrice(listing.price);
      salePrice.classList.remove('pop');
      void salePrice.offsetWidth;
      salePrice.classList.add('pop');
    }

    if (economy.scrap !== lastScrap) {
      lastScrap = economy.scrap;
      scrapValue.textContent = `${economy.scrap}`;
    }

    const showIntro = totalHits === 0 && economy.endingPhase === 'playing';
    openingEl.classList.toggle('hidden', !showIntro);
    hintEl.classList.toggle('hidden', !showIntro);

    muteBtn.textContent = muted ? text.muteOn : text.muteOff;
    shakeBtn.textContent = reduceShake ? text.shakeOn : text.shakeOff;
    statsBtn.textContent = consent === 'granted' ? text.statsOn : text.statsOff;
    statsBtn.classList.toggle('hidden', isPortal);
    consentBar.classList.toggle('hidden', !showConsentPrompt);
    const affordableCount = (
      ['heavy_head', 'salvage_bonus', 'sledgehammer', 'jackhammer'] as UpgradeId[]
    ).filter((id) => canBuyUpgrade(economy, id)).length;
    shopDot.textContent = affordableCount > 0 ? `${affordableCount}` : '';
    shopDot.classList.toggle(
      'hidden',
      economy.endingPhase !== 'playing' || affordableCount === 0
    );
    shopToggleBtn.classList.toggle(
      'has-affordable',
      economy.endingPhase === 'playing' && affordableCount > 0
    );
    shopToggleBtn.classList.toggle('hidden', economy.endingPhase !== 'playing');
    quickShopBar.classList.toggle(
      'hidden',
      loadingEl.classList.contains('hidden') === false ||
        economy.endingPhase !== 'playing'
    );

    renderShop(economy);
    renderQuickBar(economy);
    renderEnding(economy);

    if (workers && workers.enabled && economy.endingPhase === 'playing') {
      workerChip.classList.remove('hidden');
      const baseDay =
        workers.phase === 'night_patch'
          ? text.nightLabel(workers.dayNumber)
          : text.dayLabel(workers.dayNumber);
      workerDayLabel.textContent =
        workers.workers.length > 0
          ? `${baseDay} · ${text.workerCountLabel(workers.workers.length)}`
          : baseDay;
      const conf = Math.ceil(workers.confiscatedSeconds);
      if (conf > 0) {
        workerSubLabel.textContent = text.confiscatedLabel(conf);
        workerChip.classList.add('is-danger');
      } else {
        workerSubLabel.textContent =
          workers.strikesThisDay > 0 ? `${workers.strikesThisDay}/3` : '';
        workerChip.classList.remove('is-danger');
      }
    } else {
      workerChip.classList.add('hidden');
    }
  }

  function showToast(
    message: string,
    tone: 'normal' | 'gold' | 'pop' = 'normal'
  ): void {
    const el = document.createElement('div');
    el.className = `toast-item tone-${tone}`;
    el.textContent = message;
    toastStack.appendChild(el);
    while (toastStack.children.length > 4) {
      toastStack.firstChild?.remove();
    }
    window.setTimeout(() => {
      el.remove();
    }, 1700);
  }

  function dispose(): void {
    muteBtn.removeEventListener('click', callbacks.onToggleMute);
    shakeBtn.removeEventListener('click', callbacks.onToggleShake);
    langBtn.removeEventListener('click', callbacks.onToggleLang);
    statsBtn.removeEventListener('click', callbacks.onToggleStatsConsent);
    root.remove();
  }

  applyStaticText();

  function setClipMode(enabled: boolean): void {
    root.classList.toggle('is-clip-mode', enabled);
  }

  return {
    setLoading,
    setClipMode,
    setLocale,
    toggleShop,
    update,
    showToast,
    dispose,
  };
}
