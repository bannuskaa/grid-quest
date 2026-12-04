import { describe, expect, it } from 'vitest';
import { GridEnv } from '../src/env/GridEnv';
import { grid } from './helpers';

const UP = 0;
const RIGHT = 1;
const DOWN = 2;
const LEFT = 3;

describe('GridEnv', () => {
  it('walls and edges block moves', () => {
    const env = new GridEnv(grid(['S#.', '..G']));
    expect(env.move(0, RIGHT)).toBe(0); // wall
    expect(env.move(0, UP)).toBe(0); // top edge
    expect(env.move(0, LEFT)).toBe(0); // left edge
    expect(env.move(0, DOWN)).toBe(3);
  });

  it('moves deterministically at slip 0', () => {
    const env = new GridEnv(grid(['S..', '..G']), { slip: 0, seed: 42 });
    for (let i = 0; i < 100; i++) {
      env.reset();
      expect(env.step(RIGHT)).toMatchObject({ state: 1, reward: -1, done: false, slipped: false });
      expect(env.step(RIGHT).state).toBe(2);
      expect(env.step(DOWN)).toMatchObject({ state: 5, reward: 10, done: true });
    }
  });

  it('slides sideways about 20% of the time at slip 0.2 over 10,000 moves', () => {
    const env = new GridEnv(grid(['.....', '.....', '..S..', '.....', '....G']), {
      slip: 0.2,
      seed: 7,
    });
    let slides = 0;
    let sideways = 0;
    for (let i = 0; i < 10_000; i++) {
      env.reset();
      const r = env.step(UP);
      if (r.slipped) {
        slides++;
        if (r.actual === LEFT || r.actual === RIGHT) sideways++;
      }
    }
    expect(slides / 10_000).toBeGreaterThan(0.18);
    expect(slides / 10_000).toBeLessThan(0.22);
    expect(sideways).toBe(slides);
  });

  it('uses level costs and rewards', () => {
    const env = new GridEnv(grid(['S~H', '..G'], { costs: { mud: 5 }, rewards: { hole: -10 } }));
    expect(env.reward(1)).toBe(-5);
    expect(env.reward(2)).toBe(-10);
    expect(env.isTerminal(2)).toBe(true);
    expect(new GridEnv(env.level, { costs: { mud: 12 } }).reward(1)).toBe(-12);
  });

  it('transitions() lists every outcome with probabilities summing to 1', () => {
    const env = new GridEnv(grid(['...', '.S.', '..G']), { slip: 0.2 });
    const t = env.transitions(4, UP);
    expect(t.map((x) => x.next).sort()).toEqual([1, 3, 5]);
    expect(t.find((x) => x.next === 1)!.p).toBeCloseTo(0.8);
    expect(t.reduce((s, x) => s + x.p, 0)).toBeCloseTo(1);
    // In the top-left corner, "up" and "slide left" both mean staying put.
    const corner = env.transitions(0, UP);
    expect(corner.find((x) => x.next === 0)!.p).toBeCloseTo(0.9);
  });

  it('a cliff costs its reward and sends the agent back to the start', () => {
    const env = new GridEnv(grid(['...', 'SCG'], { rewards: { cliff: -100 } }));
    env.reset();
    expect(env.step(RIGHT)).toMatchObject({ state: 3, reward: -100, done: false });
  });
});
