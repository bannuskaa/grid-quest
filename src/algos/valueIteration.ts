import type { Action, GridEnv } from '../env/GridEnv';
import type { VIStep } from './types';

export interface VIOptions {
  gamma?: number;
  theta?: number;
  maxSweeps?: number;
  /** Override the env's slip for planning. */
  slip?: number;
}

/** One Bellman backup: Q(s,a) = Σ p · (r + γ · V(s') · [not terminal]). */
export function qValue(
  env: GridEnv,
  V: Float64Array,
  s: number,
  a: Action,
  gamma: number,
  slip?: number,
): number {
  let q = 0;
  for (const t of env.transitions(s, a, slip))
    q += t.p * (t.reward + (t.done ? 0 : gamma * V[t.next]));
  return q;
}

export function greedyPolicy(
  env: GridEnv,
  V: Float64Array,
  gamma: number,
  slip?: number,
): Int8Array {
  const policy = new Int8Array(env.nStates).fill(-1);
  for (let s = 0; s < env.nStates; s++) {
    if (env.isWall(s) || env.isTerminal(s) || env.cells[s] === 'cliff') continue;
    let best = -Infinity;
    for (let a = 0 as Action; a < 4; a++) {
      const q = qValue(env, V, s, a as Action, gamma, slip);
      if (q > best + 1e-12) {
        best = q;
        policy[s] = a;
      }
    }
  }
  return policy;
}

/**
 * Synchronous value iteration: one full sweep per yield.
 * Stops when the largest change Δ < theta or after maxSweeps sweeps.
 */
export function* valueIteration(env: GridEnv, opts: VIOptions = {}): Generator<VIStep> {
  const gamma = opts.gamma ?? 0.9;
  const theta = opts.theta ?? 1e-4;
  const maxSweeps = opts.maxSweeps ?? 500;
  const slip = opts.slip;
  let V = new Float64Array(env.nStates);

  for (let sweep = 1; sweep <= maxSweeps; sweep++) {
    const next = new Float64Array(env.nStates);
    let delta = 0;
    for (let s = 0; s < env.nStates; s++) {
      if (env.isWall(s) || env.isTerminal(s) || env.cells[s] === 'cliff') continue;
      let best = -Infinity;
      for (let a = 0; a < 4; a++)
        best = Math.max(best, qValue(env, V, s, a as Action, gamma, slip));
      next[s] = best;
      delta = Math.max(delta, Math.abs(best - V[s]));
    }
    V = next;
    const done = delta < theta || sweep === maxSweeps;
    yield { kind: 'vi', sweep, delta, V, policy: greedyPolicy(env, V, gamma, slip), done };
    if (done) return;
  }
}
