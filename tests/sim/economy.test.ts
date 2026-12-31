import { describe, expect, it } from 'vitest';
import {
  buyUpgrade,
  computeHouseListing,
  createEconomyState,
  equipTool,
  getEffectiveToolStats,
} from '../../src/sim/economy';

describe('economy (M2)', () => {
  it('scales FOR SALE house price across all 4 view tiers', () => {
    const t0 = computeHouseListing(0);
    const t1 = computeHouseListing(30);
    const t2 = computeHouseListing(70);
    const t3 = computeHouseListing(100);

    expect(t0.tier).toBe('no_sea_view');
    expect(t1.tier).toBe('partial_sea_view');
    expect(t2.tier).toBe('sea_view');
    expect(t3.tier).toBe('full_sea_view');
    expect(t0.price).toBeLessThan(t1.price);
    expect(t1.price).toBeLessThan(t2.price);
    expect(t2.price).toBeLessThan(t3.price);
  });

  it('buys all 4 shop upgrades (3 tools + 2 passives total) and applies multipliers', () => {
    const eco = createEconomyState();
    eco.scrap = 5000;

    expect(buyUpgrade(eco, 'heavy_head').ok).toBe(true);
    expect(buyUpgrade(eco, 'salvage_bonus').ok).toBe(true);
    expect(buyUpgrade(eco, 'sledgehammer').ok).toBe(true);
    expect(eco.activeTool).toBe('sledgehammer');
    expect(buyUpgrade(eco, 'jackhammer').ok).toBe(true);
    expect(eco.activeTool).toBe('jackhammer');
    expect(eco.ownedTools).toHaveLength(3);
    expect(eco.ownedPassives).toHaveLength(2);

    // Duplicate purchase denied.
    expect(buyUpgrade(eco, 'heavy_head').ok).toBe(false);

    const jackStats = getEffectiveToolStats(eco);
    expect(equipTool(eco, 'hammer')).toBe(true);
    const hammerStats = getEffectiveToolStats(eco);
    expect(jackStats.cooldownSeconds).toBeLessThan(hammerStats.cooldownSeconds);
    expect(hammerStats.weakSpotMult).toBeGreaterThan(1.45);
  });
});
