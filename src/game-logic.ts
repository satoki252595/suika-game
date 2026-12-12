// Pure game rules extracted for unit testing (no Matter.js dependency).

export const FRUIT_COUNT = 11;
export const MAX_STAGE = FRUIT_COUNT - 1; // 10 = watermelon

/** Visual name of each stage, index = stage. */
export const FRUIT_NAMES: readonly string[] = [
  'さくらんぼ',
  'いちご',
  'ぶどう',
  'デコポン',
  'かき',
  'りんご',
  'なし',
  'もも',
  'パイナップル',
  'メロン',
  'スイカ',
];

/** Base score awarded when a merge creates this stage. */
export const BASE_POINTS: readonly number[] = [
  10, 20, 30, 40, 50, 70, 90, 120, 160, 210, 280,
];

export const WATERMELON_PAIR_BONUS = 1000;
export const COMBO_WINDOW_MS = 1200;
export const DROPCoolDOWN_MS = 450;
export const OVERFLOW_GRACE_MS = 1500;
export const OVERFLOW_LIMIT_MS = 2500;

/** Drop table: only stages 0..4 appear. Weights sum to 100. */
export const SPAWN_WEIGHTS: readonly number[] = [22, 22, 20, 18, 18];

/** Radius (world units) of each stage. */
export const RADII: readonly number[] = [
  16, 20, 25, 30, 35, 40, 47, 54, 63, 74, 88,
];

export function nextStage(stage: number): number {
  return Math.min(stage + 1, MAX_STAGE);
}

/** True when the score just beat the stored best (and is non-zero). */
export function isNewRecord(score: number, best: number): boolean {
  return score > best && score > 0;
}

export interface RunStats {
  score: number;
  maxCombo: number;
  maxStage: number;
  overflowMs: number;
  gameOver: boolean;
}

/** Fresh stats for a (re)start. Used by the engine reset path. */
export function resetStats(): RunStats {
  return {
    score: 0,
    maxCombo: 0,
    maxStage: 0,
    overflowMs: 0,
    gameOver: false,
  };
}

/** Toggle a password input type between password and text. */
export function nextInputType(current: string): string {
  return current === 'password' ? 'text' : 'password';
}

export function mergePoints(newStage: number, combo: number): number {
  const base = BASE_POINTS[Math.max(0, Math.min(newStage, MAX_STAGE))] ?? 10;
  return base * Math.max(1, combo);
}

/**
 * Combo counter: each merge within the window extends the streak,
 * otherwise it restarts at 1.
 */
export function nextCombo(
  prevCombo: number,
  now: number,
  lastMergeAt: number | null,
): number {
  if (lastMergeAt !== null && now - lastMergeAt <= COMBO_WINDOW_MS) {
    return prevCombo + 1;
  }
  return 1;
}

/** Pick a spawn stage in 0..4 using weights. rand() must return [0,1). */
export function pickSpawnStage(rand: () => number = Math.random): number {
  let total = 0;
  for (const w of SPAWN_WEIGHTS) total += w;
  let r = rand() * total;
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) {
    r -= SPAWN_WEIGHTS[i];
    if (r < 0) return i;
  }
  return SPAWN_WEIGHTS.length - 1;
}

export interface FruitRef {
  stage: number;
  removed: boolean;
  /** Bodies already consumed by a merge this step. */
  dead: boolean;
}

/**
 * A pair merges only when stages match, both are alive, and neither was
 * already consumed. This is the double-merge guard: callers must flip
 * `dead`/`removed` after the first successful merge of a body.
 */
export function canMerge(a: FruitRef, b: FruitRef): boolean {
  return (
    a.stage === b.stage &&
    !a.removed &&
    !b.removed &&
    !a.dead &&
    !b.dead
  );
}

/** True when the fruit is still inside its post-drop grace period. */
export function isGraceFresh(ageMs: number): boolean {
  return ageMs < OVERFLOW_GRACE_MS;
}

/** Game over only after settled overflow accumulates the full limit. */
export function shouldGameOver(overflowMs: number): boolean {
  return overflowMs >= OVERFLOW_LIMIT_MS;
}
