import { describe, expect, it } from 'vitest';
import { CSV_COLUMNS, getLog, logRun, toCSV } from '../src/log';

describe('run log', () => {
  it('writes one CSV row per run with a header, escaping commas and quotes', () => {
    logRun({
      level: 1,
      mode: 'play',
      algorithm: 'human',
      parameters: '',
      seed: 5,
      steps: 14,
      cost: 14,
      return: -4,
      timeMs: 22000,
      work: '',
      outcome: 'goal',
    });
    logRun({
      level: 4,
      mode: 'tune',
      algorithm: 'astar',
      parameters: 'heuristic=manhattan, weight="1.0"',
      seed: '',
      steps: 12,
      cost: 12,
      return: '',
      timeMs: 0.42,
      work: 21,
      outcome: 'goal',
    });
    const lines = toCSV(getLog()).trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
    expect(lines[2]).toContain('"heuristic=manhattan, weight=""1.0"""');
    expect(lines[2]).toContain(',0.420,');
  });
});
