/**
 * Sun-bleached Aegean Estate & Hardware HUD (Faz 2):
 * - Unified top-left FOR SALE listing plaque with embedded Aegean Sea View bar & Scrap tag
 * - Top-center non-blocking opening line & touch/desktop hint
 * - Top-right decluttered to 2 buttons (Mute + Settings popover)
 * - Bottom-docked non-blocking consent bar (never covers center wall)
 * - Zero-DOM-churn Rıza's Hardware quick-shop bar (5 persistent slots + integrated drawer toggle)
 * - Postcard-styled ending card, dry-humor tier quips, full ARIA & Escape support
 */

import type { ConsentState } from '../analytics/types';
import {
  canBuyUpgrade,
  computeHouseListing,
  getUpgradeCost,
  isUpgradeOwned,
  type EconomyState,
  type ListingTierId,
  type ToolId,
  type UpgradeId,
} from '../sim/economy';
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
  closeOverlays(): void;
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
  showFloatingScrap(
    screenX: number,
    screenY: number,
    amount: number,
    isBonus?: boolean
  ): void;
  dispose(): void;
}

interface QuickSlotSpec {
  keyNum: string;
  id: ToolId | UpgradeId;
  isTool: boolean;
}

const QUICK_SLOTS: readonly QuickSlotSpec[] = [
  { keyNum: '1', id: 'hammer', isTool: true },
  { keyNum: '2', id: 'sledgehammer', isTool: true },
  { keyNum: '3', id: 'jackhammer', isTool: true },
  { keyNum: '4', id: 'heavy_head', isTool: false },
  { keyNum: '5', id: 'salvage_bonus', isTool: false },
];

const UPGRADE_IDS: readonly UpgradeId[] = [
  'heavy_head',
  'salvage_bonus',
  'sledgehammer',
  'jackhammer',
];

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
  callbacks: HudCallbacks,
  isTouch = false,
  isNativeIos = false
): HudController {
  let text = initialText;
  let shopOpen = false;
  let settingsOpen = false;
  let privacyOpen = false;
  let isLoading = true;
  let latestEconomy: EconomyState | null = null;
  let localeRev = 0;

  let lastDisplayPct = -1;
  let lastPrice = -1;
  let lastTier: ListingTierId | null = null;
  let lastScrap = -1;
  let lastShowIntro: boolean | null = null;
  let lastMuted: boolean | null = null;
  let lastReduceShake: boolean | null = null;
  let lastConsent: ConsentState | null = null;
  let lastShowConsent: boolean | null = null;
  let lastIsPortal: boolean | null = null;
  let lastEndingPhase = '';
  let lastBadgeMode = '';
  let lastEndingKey = '';
  let lastAffordableCount = -1;
  let lastQuickKey = '';
  let lastShopKey = '';
  let lastWorkerKey = '';
  const toastTimers = new Set<number>();

  const root = document.createElement('div');
  root.className = 'hud-root';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'loading-pill';
  loadingEl.setAttribute('role', 'status');
  loadingEl.setAttribute('aria-live', 'polite');
  root.appendChild(loadingEl);

  // Top-center intro stack (non-blocking, hides after first hit).
  const introStack = document.createElement('div');
  introStack.className = 'intro-stack';
  const openingEl = document.createElement('div');
  openingEl.className = 'opening-line';
  openingEl.setAttribute('role', 'status');
  openingEl.setAttribute('aria-live', 'polite');
  const hintEl = document.createElement('div');
  hintEl.className = 'tap-hint';
  introStack.append(openingEl, hintEl);
  root.appendChild(introStack);

  // Top-left unified Aegean Estate Plaque + Scrap tag + Worker chip.
  const leftStack = document.createElement('div');
  leftStack.className = 'hud-left-stack';

  const saleCard = document.createElement('div');
  saleCard.className = 'for-sale-card';

  const saleHeader = document.createElement('div');
  saleHeader.className = 'for-sale-header';
  const saleBadge = document.createElement('span');
  saleBadge.className = 'for-sale-badge';
  const saleTier = document.createElement('span');
  saleTier.className = 'for-sale-tier';
  saleHeader.append(saleBadge, saleTier);

  const salePrice = document.createElement('strong');
  salePrice.className = 'for-sale-price';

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
  barTrack.setAttribute('role', 'progressbar');
  barTrack.setAttribute('aria-valuemin', '0');
  barTrack.setAttribute('aria-valuemax', '100');
  barTrack.setAttribute('aria-valuenow', '0');
  const barFill = document.createElement('div');
  barFill.className = 'sea-view-fill';
  barTrack.appendChild(barFill);
  viewPanel.append(labelRow, barTrack);

  saleCard.append(saleHeader, salePrice, viewPanel);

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

  leftStack.append(saleCard, scrapChip, workerChip);
  root.appendChild(leftStack);

  // Top-right decluttered controls: Mute + Settings gear popover.
  const topRight = document.createElement('div');
  topRight.className = 'hud-top-right';

  const controlsRow = document.createElement('div');
  controlsRow.className = 'hud-controls-row';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'icon-btn';
  muteBtn.dataset.action = 'toggle-mute';
  muteBtn.addEventListener('click', callbacks.onToggleMute);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'icon-btn settings-btn';
  settingsBtn.dataset.action = 'toggle-settings';
  settingsBtn.setAttribute('aria-haspopup', 'true');
  settingsBtn.setAttribute('aria-expanded', 'false');
  settingsBtn.textContent = '⚙';

  controlsRow.append(muteBtn, settingsBtn);

  const settingsPopover = document.createElement('div');
  settingsPopover.className = 'settings-popover hidden';
  settingsPopover.setAttribute('role', 'dialog');

  const shakeBtn = document.createElement('button');
  shakeBtn.type = 'button';
  shakeBtn.className = 'popover-btn';
  shakeBtn.addEventListener('click', callbacks.onToggleShake);

  const langBtn = document.createElement('button');
  langBtn.type = 'button';
  langBtn.className = 'popover-btn';
  langBtn.addEventListener('click', callbacks.onToggleLang);

  const statsBtn = document.createElement('button');
  statsBtn.type = 'button';
  statsBtn.className = 'popover-btn';
  statsBtn.dataset.action = 'toggle-stats';
  statsBtn.addEventListener('click', callbacks.onToggleStatsConsent);

  const privacySettingsLink = document.createElement('a');
  privacySettingsLink.className = 'popover-link';
  privacySettingsLink.href = './privacy.html';
  privacySettingsLink.target = '_blank';
  privacySettingsLink.rel = 'noopener noreferrer';
  if (isNativeIos) {
    privacySettingsLink.addEventListener('click', (event) => {
      event.preventDefault();
      setSettingsOpen(false);
      setPrivacyOpen(true);
    });
  }

  settingsPopover.append(shakeBtn, langBtn, statsBtn, privacySettingsLink);
  topRight.append(controlsRow, settingsPopover);
  root.appendChild(topRight);

  function setPrivacyOpen(open: boolean): void {
    privacyOpen = open;
    privacyModal.classList.toggle('hidden', !open);
    if (open) {
      if (shopOpen) {
        shopOpen = false;
        shopDrawer.classList.add('hidden');
        shopToggleBtn.setAttribute('aria-expanded', 'false');
      }
      if (settingsOpen) {
        settingsOpen = false;
        settingsPopover.classList.add('hidden');
        settingsBtn.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function setSettingsOpen(open: boolean): void {
    settingsOpen = open;
    settingsPopover.classList.toggle('hidden', !open);
    settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      if (shopOpen) setShopOpen(false);
      if (privacyOpen) setPrivacyOpen(false);
    }
  }

  function setShopOpen(open: boolean): void {
    shopOpen = open;
    shopDrawer.classList.toggle('hidden', !open);
    shopToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      if (settingsOpen) setSettingsOpen(false);
      if (privacyOpen) setPrivacyOpen(false);
    }
  }

  settingsBtn.addEventListener('click', () => {
    setSettingsOpen(!settingsOpen);
  });

  const onDocClick = (event: MouseEvent): void => {
    if (!settingsOpen) return;
    const target = event.target as Node | null;
    if (target && !topRight.contains(target)) {
      setSettingsOpen(false);
    }
  };
  document.addEventListener('click', onDocClick);

  // Non-blocking consent bar docked cleanly above bottom bar (never covers center wall).
  const consentBar = document.createElement('div');
  consentBar.className = 'consent-bar hidden';
  consentBar.setAttribute('role', 'region');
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

  // Persistent Rıza's Hardware shop drawer (rows created ONCE, never rebuilt).
  const shopDrawer = document.createElement('div');
  shopDrawer.className = 'shop-drawer hidden';
  shopDrawer.setAttribute('role', 'dialog');
  const shopHeader = document.createElement('div');
  shopHeader.className = 'shop-header';
  const shopTitleEl = document.createElement('strong');
  const shopCloseBtn = document.createElement('button');
  shopCloseBtn.type = 'button';
  shopCloseBtn.className = 'shop-close-btn';
  shopCloseBtn.addEventListener('click', () => setShopOpen(false));
  shopHeader.append(shopTitleEl, shopCloseBtn);

  const shopBody = document.createElement('div');
  shopBody.className = 'shop-body';

  interface ShopRowRefs {
    id: ToolId | UpgradeId;
    isTool: boolean;
    nameEl: HTMLDivElement;
    descEl: HTMLDivElement;
    actionBtn: HTMLButtonElement;
  }

  const toolsHeadingEl = document.createElement('div');
  toolsHeadingEl.className = 'shop-section-title';
  shopBody.appendChild(toolsHeadingEl);

  const shopRows: ShopRowRefs[] = [];
  function createShopRow(id: ToolId | UpgradeId, isTool: boolean): ShopRowRefs {
    const row = document.createElement('div');
    row.className = 'shop-item';
    const info = document.createElement('div');
    info.className = 'shop-item-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'shop-item-name';
    const descEl = document.createElement('div');
    descEl.className = 'shop-item-desc';
    info.append(nameEl, descEl);

    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'shop-action-btn';
    actionBtn.addEventListener('click', () => {
      if (!latestEconomy) return;
      if (id === 'hammer') {
        callbacks.onEquipTool('hammer');
        return;
      }
      const uid = id as UpgradeId;
      if (isUpgradeOwned(latestEconomy, uid)) {
        if (isTool) {
          callbacks.onEquipTool(uid as ToolId);
        }
      } else if (canBuyUpgrade(latestEconomy, uid)) {
        callbacks.onBuyUpgrade(uid);
      }
    });

    row.append(info, actionBtn);
    shopBody.appendChild(row);
    const refs: ShopRowRefs = { id, isTool, nameEl, descEl, actionBtn };
    shopRows.push(refs);
    return refs;
  }

  createShopRow('hammer', true);
  createShopRow('sledgehammer', true);
  createShopRow('jackhammer', true);

  const passivesHeadingEl = document.createElement('div');
  passivesHeadingEl.className = 'shop-section-title';
  shopBody.appendChild(passivesHeadingEl);

  createShopRow('heavy_head', false);
  createShopRow('salvage_bonus', false);

  shopDrawer.append(shopHeader, shopBody);
  root.appendChild(shopDrawer);

  // Toast callout stack.
  const toastStack = document.createElement('div');
  toastStack.className = 'toast-stack';
  toastStack.setAttribute('aria-live', 'polite');
  root.appendChild(toastStack);

  // Persistent bottom Rıza's Hardware quick-shop bar (5 slots + drawer toggle).
  const quickShopBar = document.createElement('div');
  quickShopBar.className = 'quick-shop-bar';

  interface QuickSlotRefs {
    spec: QuickSlotSpec;
    btn: HTMLButtonElement;
    nameFull: HTMLSpanElement;
    nameShort: HTMLSpanElement;
    statusEl: HTMLSpanElement;
    progressEl: HTMLSpanElement;
  }

  const quickSlots: QuickSlotRefs[] = QUICK_SLOTS.map((spec) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quick-slot-btn';
    btn.dataset.quickId = spec.id;

    const keyBadge = document.createElement('span');
    keyBadge.className = 'quick-key';
    keyBadge.textContent = spec.keyNum;

    const nameFull = document.createElement('span');
    nameFull.className = 'quick-name';

    const nameShort = document.createElement('span');
    nameShort.className = 'quick-name-short';

    const statusEl = document.createElement('span');
    statusEl.className = 'quick-status';

    const progressEl = document.createElement('span');
    progressEl.className = 'quick-progress';

    btn.addEventListener('click', () => {
      if (!latestEconomy) return;
      if (spec.id === 'hammer') {
        callbacks.onEquipTool('hammer');
        return;
      }
      const uid = spec.id as UpgradeId;
      if (isUpgradeOwned(latestEconomy, uid)) {
        if (spec.isTool) {
          callbacks.onEquipTool(uid as ToolId);
        }
      } else if (canBuyUpgrade(latestEconomy, uid)) {
        callbacks.onBuyUpgrade(uid);
      }
    });

    btn.append(keyBadge, nameFull, nameShort, statusEl, progressEl);
    quickShopBar.appendChild(btn);
    return { spec, btn, nameFull, nameShort, statusEl, progressEl };
  });

  const shopToggleBtn = document.createElement('button');
  shopToggleBtn.type = 'button';
  shopToggleBtn.className = 'shop-toggle-btn';
  shopToggleBtn.setAttribute('aria-haspopup', 'dialog');
  shopToggleBtn.setAttribute('aria-expanded', 'false');
  const shopToggleIcon = document.createElement('span');
  shopToggleIcon.className = 'shop-toggle-icon';
  shopToggleIcon.textContent = '🧰';
  const shopToggleLabel = document.createElement('span');
  shopToggleLabel.className = 'shop-toggle-label';
  const shopDot = document.createElement('span');
  shopDot.className = 'shop-badge-dot hidden';
  shopToggleBtn.append(shopToggleIcon, shopToggleLabel, shopDot);
  shopToggleBtn.addEventListener('click', () => setShopOpen(!shopOpen));
  quickShopBar.appendChild(shopToggleBtn);

  root.appendChild(quickShopBar);

  // Floating +N scrap popups layer (zero layout shift).
  const floatingScrapLayer = document.createElement('div');
  floatingScrapLayer.className = 'floating-scrap-layer';
  root.appendChild(floatingScrapLayer);

  // In-app Privacy modal for native iOS WKWebView (avoids trapped target="_blank" navigation).
  const privacyModal = document.createElement('div');
  privacyModal.className = 'privacy-modal hidden';
  privacyModal.setAttribute('role', 'dialog');
  privacyModal.setAttribute('aria-modal', 'true');
  const privacyTitleEl = document.createElement('div');
  privacyTitleEl.className = 'privacy-modal-title';
  const privacyBodyEl = document.createElement('div');
  privacyBodyEl.className = 'privacy-modal-body';
  const privacyCloseBtn = document.createElement('button');
  privacyCloseBtn.type = 'button';
  privacyCloseBtn.className = 'hud-button primary';
  privacyCloseBtn.addEventListener('click', () => setPrivacyOpen(false));
  privacyModal.append(privacyTitleEl, privacyBodyEl, privacyCloseBtn);
  root.appendChild(privacyModal);

  // Postcard-styled ending card.
  const endingCard = document.createElement('div');
  endingCard.className = 'ending-card hidden';
  endingCard.setAttribute('role', 'dialog');
  root.appendChild(endingCard);

  hudRoot.appendChild(root);

  function applyStaticText(): void {
    localeRev += 1;
    loadingEl.textContent = text.loading;
    openingEl.textContent = text.openingLine;
    viewLabel.textContent = text.seaViewLabel;
    saleBadge.textContent = text.forSaleBadge;
    scrapLabel.textContent = text.scrapLabel;
    hintEl.textContent = isTouch ? text.tapHintTouch : text.tapHint;
    settingsBtn.setAttribute('aria-label', text.settingsLabel);
    settingsBtn.title = text.settingsLabel;
    settingsPopover.setAttribute('aria-label', text.settingsLabel);
    shopToggleLabel.textContent = text.shopShortLabel;
    shopToggleBtn.setAttribute('aria-label', text.shopButton);
    shopToggleBtn.title = text.shopButton;
    shopDrawer.setAttribute('aria-label', text.shopTitle);
    shopTitleEl.textContent = text.shopTitle;
    shopCloseBtn.textContent = text.shopClose;
    toolsHeadingEl.textContent = text.toolsHeading;
    passivesHeadingEl.textContent = text.passivesHeading;
    langBtn.textContent = text.langToggle;
    consentBar.setAttribute('aria-label', text.consentPrompt);
    consentLabel.textContent = text.consentPrompt;
    consentYesBtn.textContent = text.consentYes;
    consentNoBtn.textContent = text.consentNo;
    consentPrivacyLink.textContent = text.privacyLink;
    privacySettingsLink.textContent = text.privacyLink;
    privacyModal.setAttribute('aria-label', text.privacyTitle);
    privacyTitleEl.textContent = text.privacyTitle;
    privacyBodyEl.textContent = text.privacyBody;
    privacyCloseBtn.textContent = text.shopClose;
    endingCard.setAttribute('aria-label', text.endingChoiceTitle);

    for (const q of quickSlots) {
      if (q.spec.isTool) {
        const tid = q.spec.id as ToolId;
        q.nameFull.textContent = text.toolNames[tid];
        q.nameShort.textContent = text.shortToolNames[tid];
      } else {
        const uid = q.spec.id as UpgradeId;
        q.nameFull.textContent = text.upgradeNames[uid];
        q.nameShort.textContent = text.shortUpgradeNames[uid];
      }
    }

    for (const r of shopRows) {
      if (r.isTool) {
        const tid = r.id as ToolId;
        r.nameEl.textContent = text.toolNames[tid];
        r.descEl.textContent = text.toolDesc[tid];
      } else {
        const uid = r.id as UpgradeId;
        r.nameEl.textContent = text.upgradeNames[uid];
        r.descEl.textContent = text.upgradeDesc[uid];
      }
    }

    // Force dirty-checked labels to refresh cleanly on locale toggle.
    lastQuickKey = '';
    lastShopKey = '';
    lastEndingKey = '';
    lastBadgeMode = '';
    lastWorkerKey = '';
    lastTier = null;
    lastMuted = null;
    lastReduceShake = null;
    lastConsent = null;
    lastDisplayPct = -1;
    lastPrice = -1;
    lastScrap = -1;
  }

  function updateQuickBar(economy: EconomyState): void {
    const key = `${localeRev}|${economy.scrap}|${economy.activeTool}|${economy.ownedTools.join(',')}|${economy.ownedPassives.join(',')}`;
    if (key === lastQuickKey) return;
    lastQuickKey = key;

    for (const { spec, btn, statusEl, progressEl } of quickSlots) {
      btn.classList.remove('is-equipped', 'is-owned', 'is-affordable');

      if (spec.id === 'hammer') {
        const equipped = economy.activeTool === 'hammer';
        btn.classList.add(equipped ? 'is-equipped' : 'is-owned');
        btn.disabled = false;
        btn.setAttribute('aria-pressed', equipped ? 'true' : 'false');
        statusEl.textContent = equipped ? '●' : text.equipLabel;
        progressEl.style.width = '0%';
        continue;
      }

      const uid = spec.id as UpgradeId;
      const owned = isUpgradeOwned(economy, uid);
      if (owned) {
        progressEl.style.width = '0%';
        if (spec.isTool) {
          const equipped = economy.activeTool === (uid as ToolId);
          btn.classList.add(equipped ? 'is-equipped' : 'is-owned');
          btn.disabled = false;
          btn.setAttribute('aria-pressed', equipped ? 'true' : 'false');
          statusEl.textContent = equipped ? '●' : text.equipLabel;
        } else {
          btn.classList.add('is-owned');
          btn.disabled = true;
          btn.setAttribute('aria-pressed', 'true');
          statusEl.textContent = '✓';
        }
      } else {
        const cost = getUpgradeCost(uid);
        const affordable = canBuyUpgrade(economy, uid);
        const pct = Math.min(100, (economy.scrap / Math.max(1, cost)) * 100);
        progressEl.style.width = `${pct.toFixed(0)}%`;
        statusEl.textContent = `${cost}`;
        btn.disabled = !affordable;
        btn.setAttribute('aria-pressed', 'false');
        if (affordable) {
          btn.classList.add('is-affordable');
        }
      }
    }
  }

  function updateShopRows(economy: EconomyState): void {
    const key = `${localeRev}|${economy.scrap}|${economy.activeTool}|${economy.ownedTools.join(',')}|${economy.ownedPassives.join(',')}`;
    if (key === lastShopKey) return;
    lastShopKey = key;

    for (const r of shopRows) {
      const btn = r.actionBtn;
      btn.classList.remove('is-equipped', 'is-affordable');

      if (r.id === 'hammer') {
        const equipped = economy.activeTool === 'hammer';
        if (equipped) {
          btn.textContent = text.equippedLabel;
          btn.disabled = true;
          btn.classList.add('is-equipped');
        } else {
          btn.textContent = text.equipLabel;
          btn.disabled = false;
        }
        continue;
      }

      const uid = r.id as UpgradeId;
      if (isUpgradeOwned(economy, uid)) {
        delete btn.dataset.upgradeId;
        if (r.isTool) {
          const equipped = economy.activeTool === (uid as ToolId);
          if (equipped) {
            btn.textContent = text.equippedLabel;
            btn.disabled = true;
            btn.classList.add('is-equipped');
          } else {
            btn.textContent = text.equipLabel;
            btn.disabled = false;
          }
        } else {
          btn.textContent = text.ownedLabel;
          btn.disabled = true;
          btn.classList.add('is-equipped');
        }
      } else {
        const cost = getUpgradeCost(uid);
        const affordable = canBuyUpgrade(economy, uid);
        btn.textContent = `${text.buyLabel} ${cost}`;
        btn.dataset.upgradeId = uid;
        btn.disabled = !affordable;
        if (affordable) {
          btn.classList.add('is-affordable');
        }
      }
    }
  }

  function renderEnding(economy: EconomyState): void {
    const key = `${localeRev}|${economy.endingPhase}|${economy.fullGameInterest}`;
    if (key === lastEndingKey) {
      return;
    }
    lastEndingKey = key;

    if (economy.endingPhase === 'playing') {
      endingCard.classList.add('hidden');
      endingCard.replaceChildren();
      return;
    }

    setShopOpen(false);
    setSettingsOpen(false);
    endingCard.classList.remove('hidden');

    const finalListing = computeHouseListing(100);
    const priceStr = formatPrice(finalListing.price);
    const timeStr = formatTime(economy.completionSeconds ?? 0);

    const stamp = document.createElement('div');
    stamp.className = 'ending-stamp';
    stamp.textContent =
      economy.endingPhase === 'choosing'
        ? `${text.forSaleBadge} · ${priceStr}`
        : `${priceStr} · ${timeStr}`;

    if (economy.endingPhase === 'choosing') {
      const title = document.createElement('div');
      title.className = 'ending-title';
      title.textContent = text.endingChoiceTitle;

      const sub = document.createElement('div');
      sub.className = 'ending-body';
      sub.textContent = text.endingChoiceSub(priceStr);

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
      endingCard.replaceChildren(stamp, title, sub, btnRow);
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
        ? text.soldBody(priceStr, timeStr)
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
    endingCard.replaceChildren(stamp, title, body, prompt, btnRow);
  }

  function setLoading(loading: boolean): void {
    isLoading = loading;
    loadingEl.classList.toggle('hidden', !loading);
    leftStack.classList.toggle('hidden', loading);
    topRight.classList.toggle('hidden', loading);
    quickShopBar.classList.toggle('hidden', loading);
    introStack.classList.toggle('hidden', loading);
  }

  function toggleShop(): void {
    setShopOpen(!shopOpen);
  }

  function closeOverlays(): void {
    setShopOpen(false);
    setSettingsOpen(false);
    setPrivacyOpen(false);
  }

  function setLocale(next: Translations): void {
    text = next;
    applyStaticText();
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
    const timer = window.setTimeout(() => {
      toastTimers.delete(timer);
      el.remove();
    }, 1700);
    toastTimers.add(timer);
  }

  function showFloatingScrap(
    screenX: number,
    screenY: number,
    amount: number,
    isBonus = false
  ): void {
    if (amount <= 0 || root.classList.contains('is-clip-mode')) {
      return;
    }
    const el = document.createElement('span');
    el.className = isBonus ? 'floating-scrap is-bonus' : 'floating-scrap';
    el.textContent = `+${amount}`;
    el.style.left = `${Math.round(screenX)}px`;
    el.style.top = `${Math.round(screenY)}px`;
    floatingScrapLayer.appendChild(el);
    while (floatingScrapLayer.children.length > 8) {
      floatingScrapLayer.firstChild?.remove();
    }
    const timer = window.setTimeout(() => {
      toastTimers.delete(timer);
      el.remove();
    }, 650);
    toastTimers.add(timer);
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
    latestEconomy = economy;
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
      barTrack.setAttribute('aria-valuenow', String(displayPct));
    }

    const listing = computeHouseListing(clamped);
    if (listing.tier !== lastTier) {
      const prevTier = lastTier;
      lastTier = listing.tier;
      saleTier.textContent = text.tiers[listing.tier];
      if (prevTier !== null && totalHits > 0 && economy.endingPhase === 'playing') {
        saleCard.classList.remove('tier-bump');
        void saleCard.offsetWidth;
        saleCard.classList.add('tier-bump');
        const quip = text.tierQuips[listing.tier];
        if (quip) {
          showToast(quip, 'gold');
        }
      }
    }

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

    const showIntro = !isLoading && totalHits === 0 && economy.endingPhase === 'playing';
    if (showIntro !== lastShowIntro) {
      lastShowIntro = showIntro;
      introStack.classList.toggle('hidden', !showIntro);
    }

    if (muted !== lastMuted) {
      lastMuted = muted;
      muteBtn.textContent = muted ? text.muteOn : text.muteOff;
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }

    if (reduceShake !== lastReduceShake) {
      lastReduceShake = reduceShake;
      shakeBtn.textContent = reduceShake ? text.shakeOn : text.shakeOff;
      shakeBtn.setAttribute('aria-pressed', reduceShake ? 'true' : 'false');
    }

    if (consent !== lastConsent) {
      lastConsent = consent;
      statsBtn.textContent = consent === 'granted' ? text.statsOn : text.statsOff;
      statsBtn.setAttribute('aria-pressed', consent === 'granted' ? 'true' : 'false');
    }

    if (isPortal !== lastIsPortal) {
      lastIsPortal = isPortal;
      statsBtn.classList.toggle('hidden', isPortal);
    }

    if (showConsentPrompt !== lastShowConsent) {
      lastShowConsent = showConsentPrompt;
      consentBar.classList.toggle('hidden', !showConsentPrompt);
    }

    let affordableCount = 0;
    for (const id of UPGRADE_IDS) {
      if (canBuyUpgrade(economy, id)) affordableCount += 1;
    }
    const isPlaying = economy.endingPhase === 'playing';
    if (
      affordableCount !== lastAffordableCount ||
      economy.endingPhase !== lastEndingPhase
    ) {
      lastAffordableCount = affordableCount;
      lastEndingPhase = economy.endingPhase;
      shopDot.textContent = affordableCount > 0 ? `${affordableCount}` : '';
      shopDot.classList.toggle('hidden', !isPlaying || affordableCount === 0);
      shopToggleBtn.classList.toggle(
        'has-affordable',
        isPlaying && affordableCount > 0
      );
      quickShopBar.classList.toggle('hidden', isLoading || !isPlaying);
    }

    const badgeMode =
      economy.endingPhase === 'sold'
        ? 'sold'
        : economy.endingPhase === 'kept'
          ? 'kept'
          : 'sale';
    if (badgeMode !== lastBadgeMode) {
      const prevBadgeMode = lastBadgeMode;
      lastBadgeMode = badgeMode;
      saleCard.classList.remove('is-sold', 'is-kept');
      if (badgeMode === 'sold') {
        saleBadge.textContent = text.soldBadge;
        saleCard.classList.add('is-sold');
      } else if (badgeMode === 'kept') {
        saleBadge.textContent = text.keptBadge;
        saleCard.classList.add('is-kept');
      } else {
        saleBadge.textContent = text.forSaleBadge;
      }
      if (prevBadgeMode === 'sale' && badgeMode !== 'sale') {
        saleCard.classList.remove('tier-bump');
        void saleCard.offsetWidth;
        saleCard.classList.add('tier-bump');
      }
    }

    updateShopRows(economy);
    updateQuickBar(economy);
    renderEnding(economy);

    const workersActive = Boolean(workers && workers.enabled && isPlaying);
    const conf = workersActive ? Math.ceil(workers!.confiscatedSeconds) : 0;
    const workerKey = workersActive
      ? `${localeRev}|1|${workers!.phase}|${workers!.dayNumber}|${workers!.workers.length}|${conf}|${workers!.strikesThisDay}`
      : '0';
    if (workerKey !== lastWorkerKey) {
      lastWorkerKey = workerKey;
      if (workersActive && workers) {
        workerChip.classList.remove('hidden');
        const baseDay =
          workers.phase === 'night_patch'
            ? text.nightLabel(workers.dayNumber)
            : text.dayLabel(workers.dayNumber);
        workerDayLabel.textContent =
          workers.workers.length > 0
            ? `${baseDay} · ${text.workerCountLabel(workers.workers.length)}`
            : baseDay;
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
  }

  function dispose(): void {
    document.removeEventListener('click', onDocClick);
    for (const timer of toastTimers) {
      window.clearTimeout(timer);
    }
    toastTimers.clear();
    root.remove();
  }

  function setClipMode(enabled: boolean): void {
    root.classList.toggle('is-clip-mode', enabled);
  }

  applyStaticText();

  return {
    setLoading,
    setClipMode,
    setLocale,
    toggleShop,
    closeOverlays,
    update,
    showToast,
    showFloatingScrap,
    dispose,
  };
}
