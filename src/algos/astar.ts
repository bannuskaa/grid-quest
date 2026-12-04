import type { GridEnv } from '../env/GridEnv';
import { MinHeap } from './heap';
import { DEFAULT_ORDER, isGoal, neighbours, pathCost, reconstruct } from './search';
import type { AStarOptions, Heuristic, SearchStep } from './types';

/** Heuristic distance from every cell to its nearest goal. */
export function heuristicTable(env: GridEnv, kind: Heuristic): Float64Array {
  const h = new Float64Array(env.nStates);
  if (kind === 'none') return h;
  const goals: number[] = [];
  env.cells.forEach((t, i) => t === 'goal' && goals.push(i));
  for (let s = 0; s < env.nStates; s++) {
    let best = Infinity;
    for (const goal of goals) {
      const dr = Math.abs(env.row(s) - env.row(goal));
      const dc = Math.abs(env.col(s) - env.col(goal));
      const d = kind === 'manhattan' ? dr + dc : Math.hypot(dr, dc);
      best = Math.min(best, d);
    }
    h[s] = best;
  }
  return h;
}

interface Entry {
  cell: number;
  f: number;
  h: number;
  seq: number;
}

/**
 * Weighted A*: f = g + w·h, ties broken on lower h, then on insertion order.
 * With heuristic 'none' (h = 0) this is exactly Dijkstra. Yields once per expansion.
 */
export function* astar(env: GridEnv, opts: AStarOptions = {}): Generator<SearchStep> {
  const order = opts.order ?? DEFAULT_ORDER;
  const start = opts.start ?? env.start;
  const w = opts.weight ?? 1;
  const h = heuristicTable(env, opts.heuristic ?? 'manhattan');
  const n = env.nStates;
  const visited = new Uint8Array(n); // closed set
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const stats = { expanded: 0, maxFrontier: 1 };
  let seq = 0;
  const open = new MinHeap<Entry>((a, b) =>
    a.f !== b.f ? a.f < b.f : a.h !== b.h ? a.h < b.h : a.seq < b.seq,
  );
  const frontier = () => [
    ...new Set(
      open
        .toArray()
        .filter((e) => !visited[e.cell])
        .map((e) => e.cell),
    ),
  ];

  g[start] = 0;
  open.push({ cell: start, f: w * h[start], h: h[start], seq: seq++ });

  while (open.size > 0) {
    const { cell: s } = open.pop()!;
    if (visited[s]) continue; // stale entry (lazy deletion)
    visited[s] = 1;
    stats.expanded++;
    if (isGoal(env, s)) {
      const path = reconstruct(parent, s);
      yield {
        kind: 'search',
        current: s,
        frontier: frontier(),
        visited,
        g,
        h,
        w,
        stats,
        path,
        cost: pathCost(env, path),
        done: true,
      };
      return;
    }
    for (const nb of neighbours(env, s, order)) {
      if (visited[nb]) continue;
      const ng = g[s] + env.cost(nb);
      if (ng < g[nb]) {
        g[nb] = ng;
        parent[nb] = s;
        open.push({ cell: nb, f: ng + w * h[nb], h: h[nb], seq: seq++ });
      }
    }
    stats.maxFrontier = Math.max(stats.maxFrontier, open.size);
    yield {
      kind: 'search',
      current: s,
      frontier: frontier(),
      visited,
      g,
      h,
      w,
      stats,
      done: false,
    };
  }
  yield {
    kind: 'search',
    current: -1,
    frontier: [],
    visited,
    g,
    h,
    w,
    stats,
    path: null,
    done: true,
  };
}
