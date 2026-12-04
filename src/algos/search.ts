import type { Action, GridEnv } from '../env/GridEnv';
import type { SearchResult, SearchStep } from './types';

export const DEFAULT_ORDER: Action[] = [0, 1, 2, 3];

/** Neighbours a planner may enter: not walls, holes or cliffs. */
export function neighbours(env: GridEnv, s: number, order: Action[]): number[] {
  const out: number[] = [];
  for (const a of order) {
    const n = env.move(s, a);
    if (n !== s && !env.isDeadly(n)) out.push(n);
  }
  return out;
}

export function isGoal(env: GridEnv, s: number): boolean {
  return env.cells[s] === 'goal';
}

export function reconstruct(parent: Int32Array, goal: number): number[] {
  const path = [goal];
  let s = goal;
  while (parent[s] !== -1) {
    s = parent[s];
    path.push(s);
  }
  return path.reverse();
}

/** Cost of a path = sum of entering costs after the first cell. */
export function pathCost(env: GridEnv, path: number[]): number {
  let c = 0;
  for (let i = 1; i < path.length; i++) c += env.cost(path[i]);
  return c;
}

/** Drain a search generator and return its final result. */
export function solve(gen: Generator<SearchStep>): SearchResult {
  let last: SearchStep | undefined;
  for (const step of gen) last = step;
  if (!last) return { path: null, cost: Infinity, expanded: 0 };
  return {
    path: last.path ?? null,
    cost: last.path ? (last.cost ?? Infinity) : Infinity,
    expanded: last.stats.expanded,
  };
}
