export interface LevelProgress {
  played: boolean;
  watched: boolean;
  challenge: boolean;
  /** Fewest steps the player needed to reach the goal. */
  bestSteps: number | null;
}

export interface Progress {
  levels: Record<number, LevelProgress>;
}

const KEY = 'grid-quest-progress-v1';

export function emptyLevel(): LevelProgress {
  return { played: false, watched: false, challenge: false, bestSteps: null };
}

/** In-memory copy; the game always works from this, storage is only a backup. */
let progress: Progress = { levels: {} };

/** Load progress. Blocked or corrupt storage just means a fresh start. */
export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Progress;
      if (parsed && typeof parsed.levels === 'object') progress = parsed;
    }
  } catch {
    /* storage unavailable: keep in-memory progress */
  }
  return progress;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* storage unavailable: progress lasts for this session only */
  }
}

export function levelProgress(id: number): LevelProgress {
  return { ...emptyLevel(), ...(progress.levels[id] ?? {}) };
}

export function updateLevel(id: number, patch: Partial<LevelProgress>): LevelProgress {
  const next = { ...levelProgress(id), ...patch };
  progress.levels[id] = next;
  save();
  return next;
}

/** Level 1 is always open; each later level opens when the previous challenge is done. */
export function isUnlocked(id: number): boolean {
  return id === 1 || levelProgress(id - 1).challenge;
}

export function resetProgress(): void {
  progress = { levels: {} };
  save();
}
