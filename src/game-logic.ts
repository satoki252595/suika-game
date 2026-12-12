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
/** Chain window: merges within this time extend the combo streak. */
export const COMBO_WINDOW_MS = 1500;
/** Faster tempo: drops every ~260ms. */
export const DROPCoolDOWN_MS = 260;
export const OVERFLOW_GRACE_MS = 1500;
/** Tighter danger countdown (2.0s of settled overflow). */
export const OVERFLOW_LIMIT_MS = 2000;
/** Gravity multiplier: snappier falls (~+25%). */
export const GRAVITY_Y = 1.25;
/** Combo at which fever effects (aura, shake, bonus) kick in. */
export const FEVER_COMBO = 3;

/** FEVER TIME! base duration (12s), extendable while it runs. */
export const FEVER_DURATION_MS = 12_000;
/** Each chain during fever adds this much time… */
export const FEVER_EXTEND_PER_CHAIN_MS = 1_000;
/** …but the total never exceeds +4s (16s cap). */
export const FEVER_MAX_EXTEND_MS = 4_000;
/** Hard cap on fever end time measured from fever start. */
export const FEVER_MAX_TOTAL_MS = FEVER_DURATION_MS + FEVER_MAX_EXTEND_MS;
/** Score multiplier while FEVER TIME! is active. */
export const FEVER_SCORE_MULT = 1.5;
/** Fever gauge capacity (percent). */
export const FEVER_GAUGE_MAX = 100;
/** Chains at which fever auto-triggers even below full gauge. */
export const FEVER_CHAIN_TRIGGER = 3;
/** Last seconds where the gauge blinks (last sprint). */
export const FEVER_LAST_BLINK_MS = 3_000;
/** Crossfade duration between the two BGM tracks. */
export const BGM_CROSSFADE_MS = 550;

/** Drop table: only stages 0..4 appear. Weights sum to 100. */
export const SPAWN_WEIGHTS: readonly number[] = [24, 22, 20, 18, 16];

/** Radius (world units) of each stage (~+12% presence vs the old board). */
export const RADII: readonly number[] = [
  18, 22, 28, 34, 39, 45, 53, 60, 71, 83, 99,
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

export function mergePoints(newStage: number, combo: number, fever = false): number {
  const base = BASE_POINTS[Math.max(0, Math.min(newStage, MAX_STAGE))] ?? 10;
  const chained = base * Math.max(1, combo);
  // Fever bonus: from 3 chains on, every extra chain pays an extra base.
  const chainFever = combo >= FEVER_COMBO ? base * (combo - FEVER_COMBO + 1) : 0;
  const subtotal = chained + chainFever;
  // FEVER TIME! multiplier (1.5x) stacks on top of the chain bonus.
  return fever ? Math.round(subtotal * FEVER_SCORE_MULT) : subtotal;
}

/** True once the combo reaches fever level. */
export function isFever(combo: number): boolean {
  return combo >= FEVER_COMBO;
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

/** Escalating celebration label for the current chain count. */
export function comboLabel(combo: number): string {
  if (combo >= 5) return `${combo} CHAIN! FEVER!!`;
  if (combo === 4) return '4 CHAIN! EXCELLENT!';
  if (combo === 3) return '3 CHAIN! GREAT!';
  if (combo === 2) return '2 CHAIN!';
  return '';
}

/** Hit-stop freeze (ms) for a merge that creates `newStage`; 0 = none. */
export function hitStopMs(newStage: number): number {
  if (newStage >= 10) return 75;
  if (newStage === 9) return 60;
  if (newStage >= 7) return 40;
  if (newStage >= 5) return 25;
  return 0;
}

export interface RankInfo {
  title: string;
  stars: number;
}

/** Cute result rank title + 1..5 star count for a best stage. */
export function rankFor(maxStage: number): RankInfo {
  const stage = Math.max(0, Math.min(MAX_STAGE, maxStage));
  const titles: readonly string[] = [
    'さくらんぼ初心者 🍒',
    'いちご摘み 🍓',
    'ぶどう採り 🍇',
    'デコポン名人 🍊',
    'かき熟人 🌰',
    'りんご名人 🍎',
    'なし職人 🍐',
    'もぎたて名手 🍑',
    'パイン名人 🍍',
    'メロン名人 🍈',
    'スイカマスター 🍉',
  ];
  const stars = Math.max(1, Math.min(5, 1 + Math.floor(stage / 2)));
  return { title: titles[stage] ?? titles[0], stars };
}

/** Celebration banner text for a high-tier birth ('' = none). */
export function birthBanner(newStage: number): string {
  if (newStage >= 10) return 'スイカ誕生！！';
  if (newStage === 9) return 'メロン進化！';
  if (newStage === 8) return 'パイン誕生！';
  return '';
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

/** Fever score multiplier for a merge (1.5x during FEVER TIME!). */
export function feverMultiplier(feverActive: boolean): number {
  return feverActive ? FEVER_SCORE_MULT : 1;
}

/**
 * Fever gauge gain for one merge: tier-based 10..20 plus a chain
 * boost (2+ chains add up to +6). Range 10..26, always positive.
 */
export function feverGaugeGain(newStage: number, combo: number): number {
  const tier = Math.max(0, Math.min(MAX_STAGE, newStage));
  const base = 10 + tier;
  const chainBoost = combo >= 2 ? Math.min(6, (combo - 1) * 3) : 0;
  return base + chainBoost;
}

export interface FeverState {
  /** Current gauge percent 0..100 (drained while fever runs). */
  gauge: number;
  /** True while FEVER TIME! is running. */
  active: boolean;
  /** Timestamp when the current fever started (0 = never). */
  startedAt: number;
  /** Timestamp when the current fever ends (0 = inactive). */
  endsAt: number;
  /** Score earned during the current fever (for FEVER FINISH!). */
  score: number;
}

/** Fresh fever state for a (re)start. */
export function resetFever(): FeverState {
  return { gauge: 0, active: false, startedAt: 0, endsAt: 0, score: 0 };
}

/** Clamped gauge after adding `gain` (pure). */
export function addFeverGauge(gauge: number, gain: number): number {
  return Math.max(0, Math.min(FEVER_GAUGE_MAX, gauge + gain));
}

/** True when fever should start: gauge full or a 3+ chain. */
export function shouldStartFever(gauge: number, combo: number): boolean {
  return gauge >= FEVER_GAUGE_MAX || combo >= FEVER_CHAIN_TRIGGER;
}

/** Remaining fever time in ms at `now` (0 when inactive/expired). */
export function feverRemainMs(state: FeverState, now: number): number {
  if (!state.active) return 0;
  return Math.max(0, state.endsAt - now);
}

/**
 * Extended fever end after a chain merge during fever: +1s per
 * chain, capped at startedAt + 16s (pure).
 */
export function extendFeverEndsAt(
  state: FeverState,
  now: number,
): number {
  const cap = state.startedAt + FEVER_MAX_TOTAL_MS;
  return Math.min(cap, Math.max(state.endsAt, now) + FEVER_EXTEND_PER_CHAIN_MS);
}

/** True in the final blink window (last 3 seconds). */
export function isFeverBlinking(state: FeverState, now: number): boolean {
  const remain = feverRemainMs(state, now);
  return state.active && remain > 0 && remain <= FEVER_LAST_BLINK_MS;
}

/** True when the fruit is still inside its post-drop grace period. */
export function isGraceFresh(ageMs: number): boolean {
  return ageMs < OVERFLOW_GRACE_MS;
}

/** Game over only after settled overflow accumulates the full limit. */
export function shouldGameOver(overflowMs: number): boolean {
  return overflowMs >= OVERFLOW_LIMIT_MS;
}
