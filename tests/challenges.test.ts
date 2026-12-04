import { describe, expect, it } from 'vitest';
import { qlearning } from '../src/algos/qlearning';
import { evaluateChallenge, type RunSummary } from '../src/challenges';
import { defaultParams, makeEnv, type Params } from '../src/params';
import { loadLevel } from './helpers';

function qRun(id: number, p: Params): RunSummary {
  let last;
  for (const s of qlearning(makeEnv(loadLevel(id), p), p)) last = s;
  return { algo: 'q-learning', params: p, returns: last!.returns, Q: last!.Q };
}

// Every level's challenge fails with the default settings and passes once tuned.
describe('tune challenges', () => {
  it('1: passes after watching any run', () => {
    const l = loadLevel(1);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, p, { algo: 'bfs', params: p }).passed).toBe(true);
  });

  it('2: the default start fails, a start in the upper middle passes', () => {
    const l = loadLevel(2);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, { ...p, start: 2 * 12 + 6 }).passed).toBe(true);
  });

  it('3: mud 5 fails, mud 7 passes', () => {
    const l = loadLevel(3);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, { ...p, mudCost: 7 }).passed).toBe(true);
  });

  it('4: no heuristic fails, Manhattan passes', () => {
    const l = loadLevel(4);
    const p = defaultParams(l);
    expect(p.heuristic).toBe('none');
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, { ...p, heuristic: 'manhattan' }).passed).toBe(true);
  });

  it('5: w = 1 stays optimal, w = 3 does not', () => {
    const l = loadLevel(5);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, { ...p, weight: 3 }).passed).toBe(true);
  });

  it('6: the default γ hugs the holes, a high γ takes the safe route', () => {
    const l = loadLevel(6);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p).passed).toBe(false);
    expect(evaluateChallenge(l, { ...p, gamma: 0.95 }).passed).toBe(true);
  });

  it('7: constant ε fails, decaying ε passes', () => {
    const l = loadLevel(7);
    const p = defaultParams(l);
    expect(evaluateChallenge(l, p, qRun(7, p)).passed).toBe(false);
    const tuned = { ...p, decay: true };
    expect(evaluateChallenge(l, tuned, qRun(7, tuned)).passed).toBe(true);
  });

  it('8: ε = 0 gets stuck on the small reward, exploring finds the big one', () => {
    const l = loadLevel(8);
    const p = defaultParams(l);
    expect(p.epsilon).toBe(0);
    expect(evaluateChallenge(l, p, qRun(8, p)).passed).toBe(false);
    const tuned = { ...p, epsilon: 0.5, episodes: 500 };
    expect(evaluateChallenge(l, tuned, qRun(8, tuned)).passed).toBe(true);
  });
});
