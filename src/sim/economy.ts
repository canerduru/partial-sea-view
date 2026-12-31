/**
 * Pure TypeScript economy, upgrades (3 tools + 2 passives max),
 * FOR SALE house listing valuation, and ending state.
 */

import {
  CELL_SCRAP,
  COLLAPSE_BONUS,
  FOR_SALE_TIERS,
  PASSIVES,
  TOOLS,
  WEAK_SPOT,
} from './balance';
import type { WallEvent } from './wall';

export type ToolId = 'hammer' | 'sledgehammer' | 'jackhammer';
export type PassiveId = 'heavy_head' | 'salvage_bonus';
export type UpgradeId = 'sledgehammer' | 'jackhammer' | 'heavy_head' | 'salvage_bonus';

export type ListingTierId =
  | 'no_sea_view'
  | 'partial_sea_view'
  | 'sea_view'
  | 'full_sea_view';

export type EndingPhase = 'playing' | 'choosing' | 'sold' | 'kept';

export interface HouseListing {
  tier: ListingTierId;
  price: number;
}

export interface EffectiveToolStats {
  id: ToolId;
  damage: number;
  splashRadius: number;
  splashDamage: number;
  cooldownSeconds: number;
  windupSeconds: number;
  followThroughSeconds: number;
  freezeFrames: number;
  cameraKick: number;
  weakSpotMult: number;
  aimForgiveRadiusCells: number;
}

export interface EconomyState {
  scrap: number;
  totalScrapEarned: number;
  totalScrapSpent: number;
  activeTool: ToolId;
  ownedTools: ToolId[];
  ownedPassives: PassiveId[];
  endingPhase: EndingPhase;
  completionSeconds: number | null;
  fullGameInterest: boolean;
}

export interface ScrapGainBreakdown {
  totalGain: number;
  baseScrap: number;
  collapseBonus: number;
  weakSpotBonus: number;
  surpriseBonus: number;
}

export function createEconomyState(): EconomyState {
  return {
    scrap: 0,
    totalScrapEarned: 0,
    totalScrapSpent: 0,
    activeTool: 'hammer',
    ownedTools: ['hammer'],
    ownedPassives: [],
    endingPhase: 'playing',
    completionSeconds: null,
    fullGameInterest: false,
  };
}

export function getUpgradeCost(id: UpgradeId): number {
  if (id === 'sledgehammer' || id === 'jackhammer') {
    return TOOLS[id].cost;
  }
  return PASSIVES[id].cost;
}

export function isToolId(id: UpgradeId): id is 'sledgehammer' | 'jackhammer' {
  return id === 'sledgehammer' || id === 'jackhammer';
}

export function isUpgradeOwned(economy: EconomyState, id: UpgradeId): boolean {
  if (isToolId(id)) {
    return economy.ownedTools.includes(id);
  }
  return economy.ownedPassives.includes(id);
}

export function canBuyUpgrade(economy: EconomyState, id: UpgradeId): boolean {
  if (isUpgradeOwned(economy, id)) {
    return false;
  }
  return economy.scrap >= getUpgradeCost(id);
}

export function hasAnyAffordableUpgrade(economy: EconomyState): boolean {
  const allIds: UpgradeId[] = [
    'heavy_head',
    'salvage_bonus',
    'sledgehammer',
    'jackhammer',
  ];
  return allIds.some((id) => canBuyUpgrade(economy, id));
}

export function buyUpgrade(
  economy: EconomyState,
  id: UpgradeId
): { ok: boolean; cost: number } {
  const cost = getUpgradeCost(id);
  if (!canBuyUpgrade(economy, id)) {
    return { ok: false, cost };
  }
  economy.scrap -= cost;
  economy.totalScrapSpent += cost;
  if (isToolId(id)) {
    economy.ownedTools.push(id);
    economy.activeTool = id;
  } else {
    economy.ownedPassives.push(id);
  }
  return { ok: true, cost };
}

export function equipTool(economy: EconomyState, tool: ToolId): boolean {
  if (!economy.ownedTools.includes(tool)) {
    return false;
  }
  economy.activeTool = tool;
  return true;
}

export function getEffectiveToolStats(economy: EconomyState): EffectiveToolStats {
  const tool = TOOLS[economy.activeTool];
  const hasHeavyHead = economy.ownedPassives.includes('heavy_head');
  const hasSalvageBonus = economy.ownedPassives.includes('salvage_bonus');
  const dmgMult = hasHeavyHead ? PASSIVES.heavy_head.damageMultiplier : 1;

  return {
    id: tool.id,
    damage: tool.damage * dmgMult,
    splashRadius: tool.splashRadius,
    splashDamage: tool.splashDamage * dmgMult,
    cooldownSeconds: tool.cooldownSeconds,
    windupSeconds: tool.windupSeconds,
    followThroughSeconds: tool.followThroughSeconds,
    freezeFrames: tool.freezeFrames,
    cameraKick: tool.cameraKick,
    weakSpotMult: hasSalvageBonus
      ? PASSIVES.salvage_bonus.weakSpotDamageMult
      : WEAK_SPOT.baseDamageMult,
    aimForgiveRadiusCells: tool.aimForgiveRadiusCells,
  };
}

export function computeHouseListing(seaViewPercent: number): HouseListing {
  const pct = Math.max(0, Math.min(100, seaViewPercent));
  for (const tier of FOR_SALE_TIERS) {
    if (pct <= tier.maxPct || tier.id === 'full_sea_view') {
      const span = Math.max(1e-6, tier.maxPct - tier.minPct);
      const t = Math.max(0, Math.min(1, (pct - tier.minPct) / span));
      const raw = tier.minPrice + (tier.maxPrice - tier.minPrice) * t;
      return {
        tier: tier.id,
        price: Math.round(raw / 500) * 500,
      };
    }
  }
  return { tier: 'no_sea_view', price: FOR_SALE_TIERS[0].minPrice };
}

export function computeScrapForEvents(
  economy: EconomyState,
  events: WallEvent[]
): ScrapGainBreakdown {
  const hasSalvage = economy.ownedPassives.includes('salvage_bonus');
  const scrapMult = hasSalvage ? PASSIVES.salvage_bonus.scrapMultiplier : 1;
  const collapseRate = hasSalvage
    ? PASSIVES.salvage_bonus.collapseBonusRate
    : COLLAPSE_BONUS.baseScrapRate;

  let baseRaw = 0;
  let collapseRaw = 0;
  let weakSpotRaw = 0;
  let surpriseRaw = 0;

  for (const ev of events) {
    if (ev.type === 'cell_broken') {
      baseRaw += CELL_SCRAP[ev.material];
    } else if (ev.type === 'chunk_collapsed') {
      if (ev.count >= COLLAPSE_BONUS.minChunkSize) {
        let chunkVal = 0;
        for (const mat of ev.materials) {
          chunkVal += CELL_SCRAP[mat];
        }
        collapseRaw += chunkVal * collapseRate;
      }
    } else if (ev.type === 'weak_spot_hit') {
      weakSpotRaw += WEAK_SPOT.bonusScrap;
    } else if (ev.type === 'surprise_triggered') {
      surpriseRaw += ev.bonusScrap;
    }
  }

  const baseScrap = Math.round(baseRaw * scrapMult);
  const collapseBonus = Math.round(collapseRaw * scrapMult);
  const weakSpotBonus = Math.round(weakSpotRaw * scrapMult);
  const surpriseBonus = Math.round(surpriseRaw * scrapMult);

  return {
    totalGain: baseScrap + collapseBonus + weakSpotBonus + surpriseBonus,
    baseScrap,
    collapseBonus,
    weakSpotBonus,
    surpriseBonus,
  };
}
