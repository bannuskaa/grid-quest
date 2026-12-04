import { describe, expect, it } from 'vitest';
import { astar } from '../src/algos/astar';
import { bfs } from '../src/algos/bfs';
import { dfs } from '../src/algos/dfs';
import { dijkstra } from '../src/algos/dijkstra';
import { solve } from '../src/algos/search';
import { GridEnv } from '../src/env/GridEnv';
import { grid } from './helpers';

// Hand-made 5×5 grids with known answers.
const OPEN = ['S....', '.....', '.....', '.....', '....G']; // 8 steps
const WALLED = ['S.#..', '.##..', '.....', '.###.', '....G']; // 8 steps
// Mud costs 5: straight across = 5+5+5+1 = 16; around through row 1 = 6.
const MUD = ['S~~~G', '.....', '.....', '.....', '.....'];

const all = (env: GridEnv) => ({
  bfs: solve(bfs(env)),
  dijkstra: solve(dijkstra(env)),
  astar: solve(astar(env, { heuristic: 'manhattan', weight: 1 })),
});

describe('search algorithms', () => {
  it('find the optimal cost on an open 5×5 grid', () => {
    const r = all(new GridEnv(grid(OPEN)));
    for (const res of Object.values(r)) expect(res.cost).toBe(8);
  });

  it('find the optimal cost around walls', () => {
    const r = all(new GridEnv(grid(WALLED)));
    for (const res of Object.values(r)) {
      expect(res.cost).toBe(8);
      expect(res.path![0]).toBe(0);
      expect(res.path!.at(-1)).toBe(24);
    }
  });

  it('Dijkstra and A* route around mud; BFS goes straight through it', () => {
    const r = all(new GridEnv(grid(MUD, { costs: { mud: 5 } })));
    expect(r.dijkstra.cost).toBe(6);
    expect(r.astar.cost).toBe(6);
    expect(r.bfs.cost).toBe(16);
    expect(r.bfs.path).toHaveLength(5);
  });

  it('return "no path" when the goal is unreachable', () => {
    const level = grid(['S.#..', '.....', '..#.G']);
    // Close the gap in column 2 after validation, so nothing can reach the goal.
    const env = new GridEnv({
      ...level,
      cells: level.cells.map((c, i) => (i % 5 === 2 ? 'wall' : c)),
    });
    for (const gen of [bfs(env), dfs(env), dijkstra(env), astar(env)]) {
      const r = solve(gen);
      expect(r.path).toBeNull();
      expect(r.cost).toBe(Infinity);
    }
  });

  it('never route through holes', () => {
    const env = new GridEnv(grid(['S.H.G', '.....']));
    const r = solve(dijkstra(env));
    expect(r.path!.includes(2)).toBe(false);
    expect(r.cost).toBe(6);
  });

  it('DFS returns a valid connected path from start to goal', () => {
    const env = new GridEnv(grid(OPEN));
    const d = solve(dfs(env));
    expect(d.path![0]).toBe(0);
    expect(d.path!.at(-1)).toBe(24);
    for (let i = 1; i < d.path!.length; i++) {
      const a = d.path![i - 1];
      const b = d.path![i];
      expect(Math.abs(env.row(a) - env.row(b)) + Math.abs(env.col(a) - env.col(b))).toBe(1);
    }
    expect(d.cost).toBeGreaterThanOrEqual(8);
  });

  it('yield exactly one step per expansion', () => {
    const env = new GridEnv(grid(OPEN));
    for (const gen of [bfs(env), dfs(env), dijkstra(env), astar(env)]) {
      let count = 0;
      let last;
      for (const step of gen) {
        count++;
        expect(step.stats.expanded).toBe(count);
        last = step;
      }
      expect(last!.done).toBe(true);
    }
  });

  it('A* with no heuristic expands like Dijkstra; Manhattan expands fewer', () => {
    const env = new GridEnv(grid(OPEN));
    const none = solve(astar(env, { heuristic: 'none' }));
    const dij = solve(dijkstra(env));
    const man = solve(astar(env, { heuristic: 'manhattan' }));
    expect(none.expanded).toBe(dij.expanded);
    expect(man.expanded).toBeLessThan(dij.expanded);
    expect(man.cost).toBe(dij.cost);
  });
});
