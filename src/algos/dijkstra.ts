import type { GridEnv } from '../env/GridEnv';
import { MinHeap } from './heap';
import { DEFAULT_ORDER, isGoal, neighbours, pathCost, reconstruct, solve } from './search';
import type { SearchOptions, SearchResult, SearchStep } from './types';

/** Dijkstra's algorithm on a binary heap with lazy deletion. Yields once per expansion. */
export function* dijkstra(env: GridEnv, opts: SearchOptions = {}): Generator<SearchStep> {
  const order = opts.order ?? DEFAULT_ORDER;
  const start = opts.start ?? env.start;
  const n = env.nStates;
  const visited = new Uint8Array(n);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const stats = { expanded: 0, maxFrontier: 1 };
  let seq = 0;
  const open = new MinHeap<{ cell: number; g: number; seq: number }>((a, b) =>
    a.g !== b.g ? a.g < b.g : a.seq < b.seq,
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
  open.push({ cell: start, g: 0, seq: seq++ });

  while (open.size > 0) {
    const { cell: s } = open.pop()!;
    if (visited[s]) continue;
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
        open.push({ cell: nb, g: ng, seq: seq++ });
      }
    }
    stats.maxFrontier = Math.max(stats.maxFrontier, open.size);
    yield { kind: 'search', current: s, frontier: frontier(), visited, g, stats, done: false };
  }
  yield { kind: 'search', current: -1, frontier: [], visited, g, stats, path: null, done: true };
}

/** The optimal path (reference for "optimal yes/no" and the player's result card). */
export function optimal(env: GridEnv, start?: number): SearchResult {
  return solve(dijkstra(env, { start }));
}
