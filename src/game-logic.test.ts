import { describe, it, expect } from 'vitest';
import {
  FRUIT_NAMES,
  FRUIT_COUNT,
  SPAWN_WEIGHTS,
  WATERMELON_PAIR_BONUS,
  COMBO_WINDOW_MS,
  DROPCoolDOWN_MS,
  OVERFLOW_LIMIT_MS,
  FEVER_COMBO,
  GRAVITY_Y,
  canMerge,
  comboLabel,
  birthBanner,
  hitStopMs,
  isFever,
  isGraceFresh,
  isNewRecord,
  mergePoints,
  nextCombo,
  nextInputType,
  nextStage,
  pickSpawnStage,
  rankFor,
  resetStats,
  shouldGameOver,
  OVERFLOW_GRACE_MS,
  FEVER_DURATION_MS,
  FEVER_MAX_TOTAL_MS,
  FEVER_SCORE_MULT,
  addFeverGauge,
  extendFeverEndsAt,
  feverGaugeGain,
  feverMultiplier,
  feverRemainMs,
  isFeverBlinking,
  resetFever,
  shouldStartFever,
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

  it('pays a fever bonus from 3 chains on', () => {
    const base = mergePoints(5, 1);
    // combo 3 = base*3 + base*1; combo 5 = base*5 + base*3.
    expect(mergePoints(5, 3)).toBe(base * 3 + base);
    expect(mergePoints(5, 5)).toBe(base * 5 + base * 3);
    expect(mergePoints(5, 4)).toBeGreaterThan(mergePoints(5, 3));
  });

  it('escalates the combo celebration label', () => {
    expect(comboLabel(1)).toBe('');
    expect(comboLabel(2)).toContain('2 CHAIN');
    expect(comboLabel(3)).toContain('GREAT');
    expect(comboLabel(4)).toContain('EXCELLENT');
    expect(comboLabel(5)).toContain('FEVER');
    expect(comboLabel(9)).toContain('FEVER');
  });

  it('flags fever from the threshold chain on', () => {
    expect(isFever(1)).toBe(false);
    expect(isFever(FEVER_COMBO - 1)).toBe(false);
    expect(isFever(FEVER_COMBO)).toBe(true);
    expect(isFever(6)).toBe(true);
  });

  it('extends the combo inside the window and resets outside it', () => {
    expect(nextCombo(0, 1000, null)).toBe(1);
    expect(nextCombo(1, 1500, 1000)).toBe(2);
    expect(nextCombo(3, 1600, 1000)).toBe(4);
    expect(nextCombo(3, 5000, 1000)).toBe(1);
  });

  it('uses a 1.5s chain window', () => {
    expect(COMBO_WINDOW_MS).toBe(1500);
    expect(nextCombo(2, 1000 + 1500, 1000)).toBe(3);
    expect(nextCombo(2, 1000 + 1501, 1000)).toBe(1);
  });

  it('defines the watermelon pair bonus', () => {
    expect(WATERMELON_PAIR_BONUS).toBeGreaterThan(0);
  });
});

describe('tempo tuning', () => {
  it('drops on a fast ~260ms cooldown', () => {
    expect(DROPCoolDOWN_MS).toBe(260);
  });

  it('counts down danger in 2.0s', () => {
    expect(OVERFLOW_LIMIT_MS).toBe(2000);
    expect(shouldGameOver(OVERFLOW_LIMIT_MS - 1)).toBe(false);
    expect(shouldGameOver(OVERFLOW_LIMIT_MS)).toBe(true);
  });

  it('pulls gravity down harder than the old 1.0', () => {
    expect(GRAVITY_Y).toBeGreaterThan(1.15);
    expect(GRAVITY_Y).toBeLessThanOrEqual(1.3);
  });
});

describe('hit-stop', () => {
  it('freezes only for apple and above', () => {
    expect(hitStopMs(0)).toBe(0);
    expect(hitStopMs(4)).toBe(0);
    expect(hitStopMs(5)).toBe(25);
    expect(hitStopMs(6)).toBe(25);
    expect(hitStopMs(9)).toBe(60);
    expect(hitStopMs(10)).toBe(75);
  });
});

describe('result ranks', () => {
  it('titles the top ranks like a fruit master', () => {
    expect(rankFor(10).title).toContain('スイカ');
    expect(rankFor(9).title).toContain('メロン');
    expect(rankFor(8).title).toContain('パイン');
    expect(rankFor(7).title).toContain('もぎたて');
  });

  it('awards 1 to 5 stars by stage', () => {
    expect(rankFor(0).stars).toBe(1);
    expect(rankFor(10).stars).toBe(5);
    expect(rankFor(5).stars).toBeGreaterThan(rankFor(1).stars);
  });

  it('clamps out-of-range stages', () => {
    expect(rankFor(-1).title).toBe(rankFor(0).title);
    expect(rankFor(99).title).toBe(rankFor(10).title);
  });

  it('announces only the big births', () => {
    expect(birthBanner(10)).toBe('スイカ誕生！！');
    expect(birthBanner(9)).toContain('メロン');
    expect(birthBanner(8)).toContain('パイン');
    expect(birthBanner(7)).toBe('');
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

  it('keeps every stage reachable (chain-friendly balance)', () => {
    for (const w of SPAWN_WEIGHTS) {
      expect(w).toBeGreaterThan(0);
    }
    expect(SPAWN_WEIGHTS[0]).toBeLessThan(40);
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

describe('fever gauge and FEVER TIME!', () => {
  it('gains 10..26 percent by tier with a chain boost', () => {
    expect(feverGaugeGain(0, 1)).toBe(10);
    expect(feverGaugeGain(10, 5)).toBe(26);
    expect(feverGaugeGain(3, 2)).toBeGreaterThan(feverGaugeGain(3, 1));
    expect(feverGaugeGain(5, 1)).toBeGreaterThan(feverGaugeGain(2, 1));
    for (let s = 0; s <= 10; s++) {
      for (let c = 1; c <= 6; c++) {
        const g = feverGaugeGain(s, c);
        expect(g).toBeGreaterThanOrEqual(10);
        expect(g).toBeLessThanOrEqual(26);
      }
    }
  });

  it('clamps the gauge to 0..100', () => {
    expect(addFeverGauge(90, 26)).toBe(100);
    expect(addFeverGauge(0, 10)).toBe(10);
    expect(addFeverGauge(50, -100)).toBe(0);
  });

  it('starts fever on a full gauge or a 3+ chain', () => {
    expect(shouldStartFever(100, 1)).toBe(true);
    expect(shouldStartFever(0, 3)).toBe(true);
    expect(shouldStartFever(99, 2)).toBe(false);
    expect(shouldStartFever(0, 1)).toBe(false);
  });

  it('multiplies fever score by 1.5x on top of chain bonus', () => {
    expect(FEVER_SCORE_MULT).toBe(1.5);
    expect(feverMultiplier(true)).toBe(1.5);
    expect(feverMultiplier(false)).toBe(1);
    expect(mergePoints(5, 1, true)).toBe(Math.round(mergePoints(5, 1) * 1.5));
    expect(mergePoints(5, 3, true)).toBe(Math.round(mergePoints(5, 3) * 1.5));
    expect(mergePoints(5, 3, true)).toBeGreaterThan(mergePoints(5, 3));
  });

  it('extends chains by 1s but caps the window at 16s', () => {
    const s = { ...resetFever(), active: true, startedAt: 0, endsAt: FEVER_DURATION_MS };
    const once = extendFeverEndsAt(s, 5000);
    expect(once).toBe(FEVER_DURATION_MS + 1000);
    const late = { ...s, endsAt: FEVER_MAX_TOTAL_MS - 100 };
    expect(extendFeverEndsAt(late, 15000)).toBe(FEVER_MAX_TOTAL_MS);
    const capped = { ...s, endsAt: FEVER_MAX_TOTAL_MS };
    expect(extendFeverEndsAt(capped, 15500)).toBe(FEVER_MAX_TOTAL_MS);
  });

  it('reports remaining time and the final blink window', () => {
    const s = { ...resetFever(), active: true, startedAt: 1000, endsAt: 1000 + FEVER_DURATION_MS };
    expect(feverRemainMs(s, 2000)).toBe(FEVER_DURATION_MS - 1000);
    expect(feverRemainMs(resetFever(), 2000)).toBe(0);
    expect(isFeverBlinking(s, s.endsAt - 2000)).toBe(true);
    expect(isFeverBlinking(s, s.endsAt - 4000)).toBe(false);
    expect(isFeverBlinking(resetFever(), 0)).toBe(false);
  });

  it('resets to an inactive zero state', () => {
    expect(resetFever()).toEqual({ gauge: 0, active: false, startedAt: 0, endsAt: 0, score: 0 });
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
