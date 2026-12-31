/**
 * Minimal M1 HUD: Sea View % counter + bar, first-hit hint, and 100% reset card.
 * Plain HTML/CSS above the canvas; touch targets >= 44 px.
 */

import type { Translations } from './i18n';

export interface HudController {
  update(seaViewPercent: number, totalHits: number): void;
  setLoading(loading: boolean): void;
  dispose(): void;
}

export function createHud(
  hudRoot: HTMLElement,
  text: Translations,
  onReset: () => void
): HudController {
  const container = document.createElement('div');
  container.className = 'hud-root';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'loading-pill';
  loadingEl.textContent = text.loading;
  container.appendChild(loadingEl);

  const viewPanel = document.createElement('div');
  viewPanel.className = 'sea-view-panel';

  const labelRow = document.createElement('div');
  labelRow.className = 'sea-view-label-row';

  const labelEl = document.createElement('span');
  labelEl.textContent = text.seaViewLabel;

  const valueEl = document.createElement('strong');
  valueEl.className = 'sea-view-value';
  valueEl.textContent = '0%';

  labelRow.appendChild(labelEl);
  labelRow.appendChild(valueEl);

  const barTrack = document.createElement('div');
  barTrack.className = 'sea-view-track';
  const barFill = document.createElement('div');
  barFill.className = 'sea-view-fill';
  barTrack.appendChild(barFill);

  viewPanel.appendChild(labelRow);
  viewPanel.appendChild(barTrack);
  container.appendChild(viewPanel);

  const hintEl = document.createElement('div');
  hintEl.className = 'tap-hint';
  hintEl.textContent = text.tapHint;
  container.appendChild(hintEl);

  const completeCard = document.createElement('div');
  completeCard.className = 'complete-card hidden';

  const completeTitle = document.createElement('div');
  completeTitle.className = 'complete-title';
  completeTitle.textContent = text.completeTitle;

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'hud-button';
  resetBtn.textContent = text.resetButton;
  resetBtn.addEventListener('click', onReset);

  completeCard.appendChild(completeTitle);
  completeCard.appendChild(resetBtn);
  container.appendChild(completeCard);

  hudRoot.appendChild(container);

  let lastDisplayPct = -1;
  let lastHintVisible = true;
  let lastCompleteVisible = false;

  function setLoading(loading: boolean): void {
    loadingEl.classList.toggle('hidden', !loading);
    viewPanel.classList.toggle('hidden', loading);
    hintEl.classList.toggle('hidden', loading || !lastHintVisible);
  }

  function update(seaViewPercent: number, totalHits: number): void {
    const clamped = Math.max(0, Math.min(100, seaViewPercent));
    let displayPct: number;
    if (clamped <= 0) {
      displayPct = 0;
    } else if (clamped < 1) {
      displayPct = 1;
    } else if (clamped >= 100) {
      displayPct = 100;
    } else {
      displayPct = Math.min(99, Math.floor(clamped));
    }

    if (displayPct !== lastDisplayPct) {
      lastDisplayPct = displayPct;
      valueEl.textContent = `${displayPct}%`;
      barFill.style.width = `${clamped.toFixed(1)}%`;
    }

    const showHint = totalHits === 0 && clamped < 100;
    if (showHint !== lastHintVisible) {
      lastHintVisible = showHint;
      hintEl.classList.toggle('hidden', !showHint);
    }

    const showComplete = clamped >= 100;
    if (showComplete !== lastCompleteVisible) {
      lastCompleteVisible = showComplete;
      completeCard.classList.toggle('hidden', !showComplete);
    }
  }

  function dispose(): void {
    resetBtn.removeEventListener('click', onReset);
    container.remove();
  }

  return { update, setLoading, dispose };
}
