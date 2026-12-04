import { readFileSync } from 'node:fs';
import { parseLevel, LEVEL_FILES, type Level } from '../src/env/levels';

export function grid(map: string[], extra: Record<string, unknown> = {}): Level {
  return parseLevel({
    id: 0,
    name: 'test',
    width: map[0].length,
    height: map.length,
    map,
    algorithms: [],
    params: [],
    hint: '',
    challenge: { metric: 'watchAny', text: '', hint: '' },
    ...extra,
  });
}

export function loadLevel(i: number): Level {
  return parseLevel(JSON.parse(readFileSync(`public/levels/${LEVEL_FILES[i - 1]}`, 'utf8')));
}
