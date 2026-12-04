/**
 * Arcade HUD colour tokens (UI_SPEC.md). The same values are mirrored as CSS
 * custom properties in style.css; the canvas renderer reads them from here.
 */
export const TOKENS = {
  bg: '#0B0D17',
  surface: '#141829',
  border: '#2A3157',
  text: '#EEF1FF',
  textMuted: '#A4ABCC',
  cyan: '#22D3EE',
  pink: '#F472B6',
  yellow: '#FACC15',
  cellEmpty: '#141A33',
  cellWall: '#3A4170',
  cellWallShade: '#262C52',
  cellExplored: '#123A4A',
  barEmpty: '#1D2340',
  // Cell types the spec does not name; chosen to sit in the same dark family.
  cellIce: '#1A2A52',
  cellMud: '#4A3A24',
  cellMudDot: '#2E2414',
  cellHole: '#05060C',
  cellCliff: '#5B1E33',
  cellCliffHatch: '#8A2D4C',
  treasure: '#FB923C',
  /** Sequential ramp for heatmaps (V, Q, g): explored teal → cyan. */
  heatLow: '#123A4A',
  heatHigh: '#22D3EE',
  /** Shading ramp for Dijkstra / A* explored cells (stays dark so path and frontier pop). */
  exploreLow: '#123A4A',
  exploreHigh: '#1E6A80',
} as const;

export const PIXEL_FONT = "'Press Start 2P', monospace";
export const BODY_FONT = "'Space Grotesk', system-ui, sans-serif";

export type Tokens = typeof TOKENS;
