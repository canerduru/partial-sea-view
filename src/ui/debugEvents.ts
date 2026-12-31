/**
 * Compact scrollable live event inspector shown only when ?debug=events is active.
 */

import type { AnalyticsAdapter, AnalyticsEventRecord } from '../analytics/types';

export interface DebugEventsOverlay {
  refreshStatus(): void;
  dispose(): void;
}

export function createDebugEventsOverlay(
  hudRoot: HTMLElement,
  analytics: AnalyticsAdapter
): DebugEventsOverlay {
  const panel = document.createElement('div');
  panel.className = 'debug-events-panel';

  const header = document.createElement('div');
  header.className = 'debug-events-header';

  const list = document.createElement('div');
  list.className = 'debug-events-list';

  panel.append(header, list);
  hudRoot.appendChild(panel);

  function refreshStatus(): void {
    const mode = analytics.isNetworkEnabled() ? 'live' : 'local_only';
    const internal = analytics.isInternal() ? ' internal' : '';
    header.textContent = `events | consent: ${analytics.getConsent()} | ${mode}${internal}`;
  }

  function appendRecord(rec: AnalyticsEventRecord): void {
    const row = document.createElement('div');
    row.className = 'debug-event-row';
    const title = document.createElement('strong');
    title.textContent = `#${rec.id} ${rec.name} [${rec.delivery}]`;
    const props = document.createElement('span');
    props.textContent = JSON.stringify(rec.props);
    row.append(title, props);
    list.prepend(row);
    while (list.children.length > 25) {
      list.lastChild?.remove();
    }
    refreshStatus();
  }

  refreshStatus();
  for (const existing of analytics.getDebugHistory()) {
    appendRecord(existing);
  }
  const unsubscribe = analytics.subscribeDebug(appendRecord);

  function dispose(): void {
    unsubscribe();
    panel.remove();
  }

  return { refreshStatus, dispose };
}
