import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVEL_FILES, LevelError, parseLevel } from '../src/env/levels';
import { grid } from './helpers';

describe('level loader', () => {
  it('loads every file in public/levels/ without errors', () => {
    const files = readdirSync('public/levels')
      .filter((f) => f.endsWith('.json'))
      .sort();
    expect(files).toEqual([...LEVEL_FILES].sort());
    files.forEach((f, i) => {
      const level = parseLevel(JSON.parse(readFileSync(`public/levels/${f}`, 'utf8')));
      expect(level.id).toBe(i + 1);
      expect(level.cells).toHaveLength(level.width * level.height);
    });
  });

  it('parses map strings into a cell array with the start removed', () => {
    const l = grid(['S#~', 'H.G']);
    expect(l.cells).toEqual(['floor', 'wall', 'mud', 'hole', 'floor', 'goal']);
    expect(l.start).toBe(0);
  });

  it('rejects maps that are not rectangular', () => {
    expect(() => grid(['S..', '..G', '.'])).toThrow(LevelError);
  });

  it('requires exactly one S', () => {
    expect(() => grid(['S.S', '..G'])).toThrow(/exactly one S/);
    expect(() => grid(['...', '..G'])).toThrow(/exactly one S/);
  });

  it('requires at least one G', () => {
    expect(() => grid(['S..', '...'])).toThrow(/at least one G/);
  });

  it('requires the goal to be reachable', () => {
    expect(() => grid(['S#.', '##G'])).toThrow(/reachable/);
  });

  it('rejects unknown characters', () => {
    expect(() => grid(['S?G'])).toThrow(/unknown map character/);
  });
});
