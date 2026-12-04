import type { Action, GridEnv } from '../env/GridEnv';

export interface Rollout {
  path: number[];
  /** Cell type that ended the rollout, 'loop' if it revisited a state, 'timeout' otherwise. */
  outcome: string;
}

/**
 * Follow a policy from the start using the intended (no-slip) moves, as the
 * "plan" the agent would execute. Stops at a terminal, on a loop, or after nStates moves.
 */
export function rollout(env: GridEnv, act: (s: number) => Action | -1, start = env.start): Rollout {
  const path = [start];
  const seen = new Set([start]);
  let s = start;
  for (let i = 0; i < env.nStates; i++) {
    const a = act(s);
    if (a === -1) return { path, outcome: 'stuck' };
    const n = env.move(s, a);
    if (env.cells[n] === 'cliff') return { path: [...path, n], outcome: 'cliff' };
    if (n === s || seen.has(n)) return { path, outcome: 'loop' };
    path.push(n);
    seen.add(n);
    if (env.isTerminal(n)) return { path, outcome: env.cells[n] };
    s = n;
  }
  return { path, outcome: 'timeout' };
}

/** Is any cell on the path next to (4-neighbour) a hole? */
export function touchesHoleEdge(env: GridEnv, path: number[]): boolean {
  return path.some((s) =>
    ([0, 1, 2, 3] as Action[]).some((a) => env.cells[env.move(s, a)] === 'hole'),
  );
}
