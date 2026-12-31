import { describe, expect, it } from 'vitest';
import { formatBotTable, runBotSuite } from './bots';

describe('balance bots (50 seeds each)', () => {
  it('completes without stuck states across greedy, random, and slow bots', () => {
    const greedy = runBotSuite('greedy', 50);
    const random = runBotSuite('random', 50);
    const slow = runBotSuite('slow', 50);

    console.log('\n' + formatBotTable([greedy, random, slow]) + '\n');

    expect(greedy.stuckCount).toBe(0);
    expect(random.stuckCount).toBe(0);
    expect(slow.stuckCount).toBe(0);
    expect(greedy.unusedUpgrades).toEqual([]);
    expect(greedy.median100).toBeGreaterThanOrEqual(110);
    expect(greedy.median100).toBeLessThanOrEqual(300);
    expect(random.median100).toBeGreaterThanOrEqual(180);
    expect(random.median100).toBeLessThanOrEqual(330);
  }, 30_000);

  it('A/B compares default greedy vs ?workers=1 greedy across 50 seeds with 0 stuck states', () => {
    const control = runBotSuite('greedy', 50, { workersEnabled: false });
    const withWorkers = runBotSuite('greedy', 50, { workersEnabled: true });

    console.log(
      '\nA/B (?workers=1) comparison:\n' +
        formatBotTable([
          { ...control, archetype: 'greedy' },
          { ...withWorkers, archetype: 'greedy' },
        ]) +
        '\n'
    );

    expect(control.stuckCount).toBe(0);
    expect(withWorkers.stuckCount).toBe(0);
  }, 30_000);
});
