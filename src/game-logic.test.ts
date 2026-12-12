import { describe, it, expect } from 'vitest';
import {
  FRUIT_NAMES,
  FRUIT_COUNT,
  SPAWN_WEIGHTS,
  WATERMELON_PAIR_BONUS,
  canMerge,
  isGraceFresh,
  isNewRecord,
  mergePoints,
  nextCombo,
  nextInputType,
  nextStage,
  pickSpawnStage,
  resetStats,
  shouldGameOver,
  OVERFLOW_GRACE_MS,
  OVERFLOW_LIMIT_MS,
} from './game-logic';
import type { FruitRef } from './game-logic';

const ref = (stage: number, over: Partial<FruitRef> = {}): FruitRef => ({
  stage,
  removed: false,
  dead: false,
  ...over,
});

describe('evolution', () => {
  it('has 11 named stages', () => {
    expect(FRUIT_COUNT).toBe(11);
    expect(FRUIT_NAMES).toHaveLength(11);
    expect(FRUIT_NAMES[0]).toBe('さくらんぼ');
    expect(FRUIT_NAMES[10]).toBe('スイカ');
  });

  it('advances one stage per merge and caps at watermelon', () => {
    expect(nextStage(0)).toBe(1);
    expect(nextStage(5)).toBe(6);
    expect(nextStage(9)).toBe(10);
    expect(nextStage(10)).toBe(10);
  });
});

describe('score and combo', () => {
  it('scales points with combo', () => {
    const single = mergePoints(3, 1);
    const double = mergePoints(3, 2);
    expect(double).toBe(single * 2);
    expect(mergePoints(1, 1)).toBeLessThan(mergePoints(5, 1));
  });

  it('extends the combo inside the window and resets outside it', () => {
    expect(nextCombo(0, 1000, null)).toBe(1);
    expect(nextCombo(1, 1500, 1000)).toBe(2);
    expect(nextCombo(3, 1600, 1000)).toBe(4);
    expect(nextCombo(3, 5000, 1000)).toBe(1);
  });

  it('defines the watermelon pair bonus', () => {
    expect(WATERMELON_PAIR_BONUS).toBeGreaterThan(0);
  });
});

describe('spawn weights', () => {
  it('only produces stages 0..4', () => {
    for (let i = 0; i < 200; i++) {
      const s = pickSpawnStage();
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(4);
    }
  });

  it('covers every spawn stage with a seeded sweep', () => {
    const seen = new Set<number>();
    for (let k = 0; k < 100; k++) {
      seen.add(pickSpawnStage(() => k / 100));
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('weights sum to a positive total', () => {
    const total = SPAWN_WEIGHTS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
  });
});

describe('double-merge prevention', () => {
  it('merges only equal stages', () => {
    expect(canMerge(ref(2), ref(2))).toBe(true);
    expect(canMerge(ref(2), ref(3))).toBe(false);
  });

  it('never merges removed bodies', () => {
    expect(canMerge(ref(1, { removed: true }), ref(1))).toBe(false);
    expect(canMerge(ref(1), ref(1, { removed: true }))).toBe(false);
  });

  it('consumes a body once: the second pair with the same body fails', () => {
    const a = ref(4);
    const b = ref(4);
    const c = ref(4);
    expect(canMerge(a, b)).toBe(true);
    a.dead = true;
    b.dead = true;
    expect(canMerge(a, c)).toBe(false);
    expect(canMerge(b, c)).toBe(false);
  });

  it('still allows a watermelon pair', () => {
    expect(canMerge(ref(10), ref(10))).toBe(true);
  });
});

describe('game over grace and countdown', () => {
  it('treats the grace period as fresh only below the limit', () => {
    expect(isGraceFresh(0)).toBe(true);
    expect(isGraceFresh(OVERFLOW_GRACE_MS - 1)).toBe(true);
    expect(isGraceFresh(OVERFLOW_GRACE_MS)).toBe(false);
  });

  it('does not game over before the overflow limit', () => {
    expect(shouldGameOver(0)).toBe(false);
    expect(shouldGameOver(OVERFLOW_LIMIT_MS - 1)).toBe(false);
  });

  it('games over at and beyond the overflow limit', () => {
    expect(shouldGameOver(OVERFLOW_LIMIT_MS)).toBe(true);
    expect(shouldGameOver(OVERFLOW_LIMIT_MS + 500)).toBe(true);
  });
});

describe('live best score', () => {
  it('flags a new record only when the score strictly passes', () => {
    expect(isNewRecord(100, 50)).toBe(true);
    expect(isNewRecord(100, 100)).toBe(false);
    expect(isNewRecord(40, 50)).toBe(false);
  });

  it('never flags zero as a record', () => {
    expect(isNewRecord(0, 0)).toBe(false);
  });
});

describe('restart stats', () => {
  it('resets every run stat to a clean slate', () => {
    expect(resetStats()).toEqual({
      score: 0,
      maxCombo: 0,
      maxStage: 0,
      overflowMs: 0,
      gameOver: false,
    });
  });

  it('returns a fresh object each call', () => {
    const a = resetStats();
    const b = resetStats();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});

describe('password visibility toggle', () => {
  it('flips between password and text', () => {
    expect(nextInputType('password')).toBe('text');
    expect(nextInputType('text')).toBe('password');
  });

  it('round-trips back to the original type', () => {
    expect(nextInputType(nextInputType('password'))).toBe('password');
    expect(nextInputType(nextInputType('text'))).toBe('text');
  });
});
