import { ACTIONS, type Action, type GridEnv } from '../env/GridEnv';
import { MinHeap } from './heap';
import { valueIteration } from './valueIteration';

export interface BestReward {
  /** The best total (undiscounted) reward a player can collect from the start. */
  value: number;
  /** True on slippery levels: `value` is the optimal expected reward, V(start). */
  expected: boolean;
  /** Deterministic levels: the terminal cell the best route ends on (−1 on slippery levels). */
  cell: number;
  /** Deterministic levels: the best reward for ending on each reachable terminal cell. */
  options: { cell: number; value: number }[];
}

/**
 * The best total reward achievable on a level, to compare a hand-played run against.
 *
 * Without slip it is exact: for every terminal cell, its reward plus the step rewards of the
 * cheapest route to it (Dijkstra over non-terminal cells, never stepping onto a cliff), and the
 * best of those. With slip it is value iteration's V(start) with γ = 1, so it is on the same
 * undiscounted scale as the player's total.
 *
 * Assumes step rewards are ≤ 0 (true for every level); otherwise there is no finite best.
 */
export function bestReward(env: GridEnv, start = env.start): BestReward {
  if (env.slip > 0) {
    let V: Float64Array | null = null;
    for (const step of valueIteration(env, { gamma: 1, theta: 1e-6, maxSweeps: 5000 })) V = step.V;
    return { value: V ? V[start] : NaN, expected: true, cell: -1, options: [] };
  }

  // Cheapest route cost (−sum of step rewards) to every non-terminal cell.
  const dist = new Float64Array(env.nStates).fill(Infinity);
  const open = new MinHeap<{ cell: number; d: number }>((a, b) => a.d < b.d);
  dist[start] = 0;
  open.push({ cell: start, d: 0 });
  const terminals = new Map<number, number>();

  while (open.size > 0) {
    const { cell: s, d } = open.pop()!;
    if (d > dist[s]) continue;
    for (let a = 0; a < ACTIONS.length; a++) {
      const n = env.move(s, a as Action);
      if (n === s || env.cells[n] === 'cliff') continue;
      if (env.isTerminal(n)) {
        const v = env.reward(n) - d;
        if (v > (terminals.get(n) ?? -Infinity)) terminals.set(n, v);
        continue;
      }
      const nd = d - env.reward(n);
      if (nd < dist[n]) {
        dist[n] = nd;
        open.push({ cell: n, d: nd });
      }
    }
  }

  const options = [...terminals].map(([cell, value]) => ({ cell, value }));
  const best = options.reduce<{ cell: number; value: number } | null>(
    (b, o) => (b === null || o.value > b.value ? o : b),
    null,
  );
  return {
    value: best ? best.value : NaN,
    expected: false,
    cell: best ? best.cell : -1,
    options,
  };
}
