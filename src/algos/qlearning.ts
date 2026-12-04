import type { Action, GridEnv } from '../env/GridEnv';
import { mulberry32 } from '../env/rng';
import type { QStep } from './types';

export interface QOptions {
  alpha?: number;
  epsilon?: number;
  /** Multiply ε by DECAY_RATE after every episode. */
  decay?: boolean;
  gamma?: number;
  episodes?: number;
  seed?: number;
}

export const DECAY_RATE = 0.99;

export function epsilonAt(episode: number, epsilon: number, decay: boolean): number {
  return decay ? epsilon * Math.pow(DECAY_RATE, episode) : epsilon;
}

/** argmax over the four actions of state s; ties broken by the given RNG (or first max if none). */
export function argmax(Q: Float32Array, s: number, rng?: () => number): Action {
  let best = -Infinity;
  let ties: number[] = [];
  for (let a = 0; a < 4; a++) {
    const q = Q[s * 4 + a];
    if (q > best) {
      best = q;
      ties = [a];
    } else if (q === best) ties.push(a);
  }
  if (!rng || ties.length === 1) return ties[0] as Action;
  return ties[Math.floor(rng() * ties.length)] as Action;
}

/**
 * Tabular Q-learning with ε-greedy exploration. Yields after every environment step;
 * `episodeEnd` marks the last step of each episode so the runner can advance by episode.
 */
export function* qlearning(env: GridEnv, opts: QOptions = {}): Generator<QStep> {
  const alpha = opts.alpha ?? 0.5;
  const epsilon0 = opts.epsilon ?? 0.1;
  const decay = opts.decay ?? false;
  const gamma = opts.gamma ?? 0.99;
  const episodes = opts.episodes ?? 500;
  const seed = opts.seed ?? 1;
  const rng = mulberry32(seed);
  env.reseed(seed ^ 0x9e3779b9);
  const Q = new Float32Array(env.nStates * 4);
  const returns: number[] = [];

  for (let ep = 0; ep < episodes; ep++) {
    const eps = epsilonAt(ep, epsilon0, decay);
    let s = env.reset();
    const trail = [s];
    let G = 0;
    for (let t = 0; t < env.maxSteps; t++) {
      const a: Action = rng() < eps ? (Math.floor(rng() * 4) as Action) : argmax(Q, s, rng);
      const { state: s2, reward, done } = env.step(a);
      let maxNext = 0;
      if (!done) {
        maxNext = -Infinity;
        for (let b = 0; b < 4; b++) maxNext = Math.max(maxNext, Q[s2 * 4 + b]);
      }
      const i = s * 4 + a;
      Q[i] += alpha * (reward + gamma * maxNext - Q[i]);
      G += reward;
      trail.push(s2);
      const timeout = t === env.maxSteps - 1;
      const episodeEnd = done || timeout;
      if (episodeEnd) returns.push(G);
      yield {
        kind: 'q',
        episode: ep,
        t,
        state: s2,
        action: a,
        reward,
        episodeEnd,
        done: episodeEnd && ep === episodes - 1,
        trail,
        Q,
        returns,
        epsilon: eps,
        outcome: episodeEnd ? (done ? env.cells[s2] : 'timeout') : undefined,
      };
      s = s2;
      if (episodeEnd) break;
    }
  }
}

/** Mean of the last n values (or all of them if fewer). */
export function meanLast(values: number[], n: number): number {
  const tail = values.slice(-n);
  return tail.length ? tail.reduce((a, b) => a + b, 0) / tail.length : NaN;
}

/** Rolling mean over a window, same length as the input. */
export function rollingMean(values: number[], window: number): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    out.push(sum / Math.min(i + 1, window));
  }
  return out;
}

/**
 * Episodes to convergence: first episode after which the 20-episode rolling mean
 * stays within 5% (min 1) of its final value.
 */
export function episodesToConvergence(returns: number[]): number {
  if (returns.length === 0) return 0;
  const roll = rollingMean(returns, 20);
  const final = roll[roll.length - 1];
  const tol = Math.max(1, Math.abs(final) * 0.05);
  let k = roll.length;
  for (let i = roll.length - 1; i >= 0; i--) {
    if (Math.abs(roll[i] - final) > tol) break;
    k = i;
  }
  return k + 1;
}
