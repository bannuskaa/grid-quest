import type { GridEnv } from '../env/GridEnv';
import { DEFAULT_ORDER, isGoal, neighbours, pathCost, reconstruct } from './search';
import type { SearchOptions, SearchStep } from './types';

/** Breadth-first search with a FIFO queue. Yields once per expansion. */
export function* bfs(env: GridEnv, opts: SearchOptions = {}): Generator<SearchStep> {
  const order = opts.order ?? DEFAULT_ORDER;
  const start = opts.start ?? env.start;
  const n = env.nStates;
  const visited = new Uint8Array(n);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const queue: number[] = [start];
  let head = 0;
  const stats = { expanded: 0, maxFrontier: 1 };
  g[start] = 0;
  visited[start] = 1;

  while (head < queue.length) {
    const s = queue[head++];
    stats.expanded++;
    if (isGoal(env, s)) {
      const path = reconstruct(parent, s);
      yield {
        kind: 'search',
        current: s,
        frontier: queue.slice(head),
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
      visited[nb] = 1;
      parent[nb] = s;
      g[nb] = g[s] + 1;
      queue.push(nb);
    }
    stats.maxFrontier = Math.max(stats.maxFrontier, queue.length - head);
    yield {
      kind: 'search',
      current: s,
      frontier: queue.slice(head),
      visited,
      g,
      stats,
      done: false,
    };
  }
  yield { kind: 'search', current: -1, frontier: [], visited, g, stats, path: null, done: true };
}
