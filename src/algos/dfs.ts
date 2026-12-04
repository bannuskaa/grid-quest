import type { GridEnv } from '../env/GridEnv';
import { DEFAULT_ORDER, isGoal, neighbours, pathCost, reconstruct } from './search';
import type { SearchOptions, SearchStep } from './types';

/**
 * Depth-first search with a LIFO stack. A cell is marked visited when it is popped,
 * so the path follows the tree DFS actually walked. Yields once per expansion.
 */
export function* dfs(env: GridEnv, opts: SearchOptions = {}): Generator<SearchStep> {
  const order = opts.order ?? DEFAULT_ORDER;
  const start = opts.start ?? env.start;
  const n = env.nStates;
  const visited = new Uint8Array(n);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const stack: [cell: number, from: number][] = [[start, -1]];
  const stats = { expanded: 0, maxFrontier: 1 };
  const frontier = () => stack.filter(([c]) => !visited[c]).map(([c]) => c);

  while (stack.length > 0) {
    const [s, from] = stack.pop()!;
    if (visited[s]) continue;
    visited[s] = 1;
    parent[s] = from;
    g[s] = from === -1 ? 0 : g[from] + 1;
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
    // Push in reverse so the first neighbour in `order` is explored first.
    const nbs = neighbours(env, s, order);
    for (let i = nbs.length - 1; i >= 0; i--) {
      if (!visited[nbs[i]]) stack.push([nbs[i], s]);
    }
    stats.maxFrontier = Math.max(stats.maxFrontier, stack.length);
    yield { kind: 'search', current: s, frontier: frontier(), visited, g, stats, done: false };
  }
  yield { kind: 'search', current: -1, frontier: [], visited, g, stats, path: null, done: true };
}
