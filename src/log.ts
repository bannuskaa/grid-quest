/** One finished run, human or algorithm. */
export interface RunLogEntry {
  timestamp: string;
  level: number;
  mode: 'play' | 'watch' | 'tune';
  algorithm: string;
  parameters: string;
  seed: number | '';
  steps: number | '';
  cost: number | '';
  return: number | '';
  timeMs: number;
  /** Search: nodes expanded. RL: episodes trained. */
  work: number | '';
  outcome: string;
}

export const CSV_COLUMNS: (keyof RunLogEntry)[] = [
  'timestamp',
  'level',
  'mode',
  'algorithm',
  'parameters',
  'seed',
  'steps',
  'cost',
  'return',
  'timeMs',
  'work',
  'outcome',
];

const entries: RunLogEntry[] = [];

export function logRun(entry: Omit<RunLogEntry, 'timestamp'>): RunLogEntry {
  const full = { timestamp: new Date().toISOString(), ...entry };
  entries.push(full);
  return full;
}

export function getLog(): readonly RunLogEntry[] {
  return entries;
}

function cell(v: unknown): string {
  const s =
    typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows: readonly RunLogEntry[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => cell(r[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Trigger a browser download of the run log as CSV. */
export function downloadCSV(filename = 'grid-quest-runs.csv'): void {
  const blob = new Blob([toCSV(entries)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
