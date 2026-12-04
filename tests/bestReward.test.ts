import { describe, expect, it } from 'vitest';
import { bestReward } from '../src/algos/bestReward';
import { GridEnv } from '../src/env/GridEnv';
import { grid, loadLevel } from './helpers';

describe('best achievable reward (Play result card)', () => {
  it('level 8: the best reward comes from the far treasure, not the nearby one', () => {
    const level = loadLevel(8);
    const env = new GridEnv(level);
    const best = bestReward(env);
    const near = env.cells.indexOf('treasure'); // +5, 10 steps from the start
    const far = env.cells.indexOf('goal'); // +50, 12 steps from the start

    expect(best.expected).toBe(false);
    expect(best.cell).toBe(far);
    // 11 step rewards of −1, then +50 for arriving at the goal.
    expect(best.value).toBe(50 - 11);
    // The nearby treasure is closer but worth far less: 9 × −1 + 5.
    expect(best.options.find((o) => o.cell === near)?.value).toBe(5 - 9);
  });

  it('level 7: the exact best is the 13-step walk along the cliff edge', () => {
    const best = bestReward(new GridEnv(loadLevel(7)));
    expect(best.expected).toBe(false);
    expect(best.value).toBe(-13);
  });

  it('counts mud and ignores holes when a better terminal exists', () => {
    // Straight through the mud: 3 × (−5) then +10 = −5; around through row 1: 5 × −1 + 10 = 5.
    const env = new GridEnv(
      grid(['S~~~G', '.....', '.H...'], {
        costs: { mud: 5 },
        rewards: { step: -1, goal: 10, hole: -20 },
      }),
    );
    const best = bestReward(env);
    expect(best.value).toBe(5);
    // The hole is two steps away: 2 × −1 then −20.
    expect(best.options.find((o) => o.cell === 11)?.value).toBe(-22);
  });

  it('level 6 (slip): uses value iteration with γ = 1, below the no-slip best', () => {
    const level = loadLevel(6);
    const slippery = bestReward(new GridEnv(level));
    const noSlip = bestReward(new GridEnv(level, { slip: 0 }));
    expect(slippery.expected).toBe(true);
    expect(Number.isFinite(slippery.value)).toBe(true);
    expect(slippery.value).toBeLessThan(noSlip.value);
  });
});
