import { describe, expect, it } from 'vitest';
import { rollout } from '../src/algos/policy';
import { argmax, episodesToConvergence, qlearning, rollingMean } from '../src/algos/qlearning';
import { valueIteration } from '../src/algos/valueIteration';
import { GridEnv } from '../src/env/GridEnv';
import { grid, loadLevel } from './helpers';

describe('value iteration', () => {
  it('matches hand-computed values on a 1×5 corridor to 1e-6', () => {
    // step −1, goal +10, γ = 0.9: V(3) = 10, V(2) = −1 + 0.9·10 = 8, V(1) = 6.2, V(0) = 4.58
    const env = new GridEnv(grid(['S...G'], { rewards: { step: -1, goal: 10 } }));
    let last;
    for (const s of valueIteration(env, { gamma: 0.9 })) last = s;
    const V = last!.V;
    expect(V[0]).toBeCloseTo(4.58, 6);
    expect(V[1]).toBeCloseTo(6.2, 6);
    expect(V[2]).toBeCloseTo(8, 6);
    expect(V[3]).toBeCloseTo(10, 6);
    expect(V[4]).toBe(0);
    expect([...last!.policy.slice(0, 4)]).toEqual([1, 1, 1, 1]);
  });

  it('yields one sweep per step and stops when Δ < 1e-4', () => {
    const steps = [...valueIteration(new GridEnv(loadLevel(6)), { gamma: 0.9 })];
    steps.forEach((s, i) => expect(s.sweep).toBe(i + 1));
    expect(steps.at(-1)!.delta).toBeLessThan(1e-4);
    expect(steps.at(-2)!.delta).toBeGreaterThanOrEqual(1e-4);
  });

  it('stops after maxSweeps', () => {
    const env = new GridEnv(loadLevel(6));
    expect([...valueIteration(env, { gamma: 0.99, maxSweeps: 5 })]).toHaveLength(5);
  });
});

describe('Q-learning', () => {
  it('on level 7 with a fixed seed, the greedy policy reaches the goal after 500 episodes', () => {
    const env = new GridEnv(loadLevel(7));
    let last;
    for (const s of qlearning(env, {
      episodes: 500,
      seed: 1,
      alpha: 0.5,
      epsilon: 0.1,
      gamma: 0.99,
    })) {
      last = s;
    }
    expect(last!.returns).toHaveLength(500);
    expect(last!.Q).toBeInstanceOf(Float32Array);
    expect(last!.Q.length).toBe(env.nStates * 4);
    expect(rollout(env, (s) => argmax(last!.Q, s)).outcome).toBe('goal');
  });

  it('is reproducible for the same seed and differs for another', () => {
    const run = (seed: number) => {
      let last;
      for (const s of qlearning(new GridEnv(loadLevel(7)), { episodes: 50, seed })) last = s;
      return last!.returns;
    };
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });

  it('marks episode ends so the runner can advance one episode at a time', () => {
    let ends = 0;
    for (const s of qlearning(new GridEnv(loadLevel(7)), { episodes: 20 }))
      if (s.episodeEnd) ends++;
    expect(ends).toBe(20);
  });

  it('rollingMean and episodesToConvergence behave on simple input', () => {
    expect(rollingMean([1, 2, 3, 4], 2)).toEqual([1, 1.5, 2.5, 3.5]);
    const returns = [...Array(30).fill(-100), ...Array(100).fill(-13)];
    expect(episodesToConvergence(returns)).toBeGreaterThan(30);
    expect(episodesToConvergence(returns)).toBeLessThan(60);
  });
});
