// Suika game engine: Matter.js physics, merging, expressions, effects.
// Physics advances on a fixed 60 Hz accumulator so 60/120/144 Hz
// displays produce identical behavior. Rendering is HiDPI aware.
// Juice: hit-stop freezes physics only (particles keep flying).

import Matter from 'matter-js';
import {
  RADII,
  DROPCoolDOWN_MS,
  OVERFLOW_LIMIT_MS,
  WATERMELON_PAIR_BONUS,
  GRAVITY_Y,
  COMBO_WINDOW_MS,
  FEVER_DURATION_MS,
  addFeverGauge,
  canMerge,
  comboLabel,
  birthBanner,
  extendFeverEndsAt,
  feverGaugeGain,
  feverRemainMs,
  hitStopMs,
  isFever,
  isFeverBlinking,
  isGraceFresh,
  mergePoints,
  nextCombo,
  nextStage,
  pickSpawnStage,
  resetStats,
  resetFever,
  shouldGameOver,
  shouldStartFever,
  type FeverState,
} from './game-logic';
import { drawCloudMascot, drawFruit, type FaceMode } from './fruits';
import type { SoundEngine } from './sound';

export const WORLD_W = 480;
export const WORLD_H = 720;
export const DANGER_Y = 150;
// Dropped a touch lower to make room for the cloud mascot hovering
// above the held fruit (garland -> mascot -> fruit composition).
const SPAWN_Y = 96;
const WALL = 24;
const STEP_MS = 1000 / 60;
const MAX_FRAME_MS = 100;
const SUNBURST_MS = 1300;

interface FruitData {
  stage: number;
  id: number;
  bornAt: number;
  happyUntil: number;
  nextBlinkAt: number;
  blinkUntil: number;
  squashAt: number; // timestamp of last squash event, 0 = none
  dead: boolean;
  removed: boolean;
}

type ParticleKind = 'dot' | 'juice' | 'star' | 'heart' | 'confetti';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: ParticleKind;
  angle: number;
  va: number;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Sunburst {
  x: number;
  y: number;
  bornAt: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface GameCallbacks {
  onScore(score: number): void;
  onMaxStage(stage: number): void;
  onDrop(): void;
  onCelebration(text: string): void;
  onGameOver(result: {
    score: number;
    maxStage: number;
    maxCombo: number;
  }): void;
  /** FEVER TIME! fired (gauge full or 3+ chain). */
  onFeverStart(): void;
  /** FEVER TIME! ended; carries the fever-window score total. */
  onFeverEnd(feverScore: number): void;
}

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private cb: GameCallbacks;
  private engine: Matter.Engine;
  private fruits: Matter.Body[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private sunbursts: Sunburst[] = [];
  private texts: FloatText[] = [];
  private pending: Array<[Matter.Body, Matter.Body]> = [];
  private nextId = 1;
  private raf = 0;
  private acc = 0;
  private lastFrame = 0;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private hitStopUntil = 0;
  private shakeUntil = 0;
  private shakeMag = 0;
  private lastLandSoundAt = 0;
  private lastGaze = WORLD_W / 2;

  running = false;
  gameOver = false;
  score = 0;
  maxCombo = 0;
  maxStage = 0;
  currentStage = 0;
  nextStage = 0;
  dropX = WORLD_W / 2;
  lastDropAt = -Infinity;
  overflowMs = 0;
  /** FEVER TIME! state (gauge + active window + window score). */
  fever: FeverState = resetFever();
  /** Festival background blend 0..1 (lerped toward FEVER TIME!). */
  feverBlend = 0;
  private ambient: Array<{ x: number; y: number; vy: number; kind: 'dot' | 'star' | 'heart'; phase: number }> = [];
  private lastTickAt = -Infinity;
  private mascotBounceAt = -Infinity;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    cb: GameCallbacks,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.sound = sound;
    this.cb = cb;
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: GRAVITY_Y, scale: 0.001 },
    });
    this.engine.positionIterations = 8;
    this.engine.velocityIterations = 6;
    Matter.Events.on(this.engine, 'collisionStart', (e) => this.onCollisions(e));
    this.reset();
    this.resize();
  }

  private buzz(pattern: number | number[]): void {
    if (this.sound.muted) return;
    try {
      if ('vibrate' in navigator) {
        navigator.vibrate(pattern as number | number[]);
      }
    } catch {
      /* vibration unavailable */
    }
  }

  private onCollisions(e: Matter.IEventCollision<Matter.Engine>): void {
    for (const pair of e.pairs) {
      const a = pair.bodyA;
      const b = pair.bodyB;
      if (a.label === 'fruit' && b.label === 'fruit') {
        this.pending.push([a, b]);
      }
      // Landing squash + soft thump for fast impacts (throttled).
      for (const [fruit, other] of [
        [a, b],
        [b, a],
      ] as Array<[Matter.Body, Matter.Body]>) {
        if (fruit.label !== 'fruit') continue;
        if (other.label !== 'wall' && other.label !== 'fruit') continue;
        const d = fruit.plugin.fruit as FruitData | undefined;
        if (!d || d.dead || d.removed) continue;
        const impact = fruit.speed;
        if (impact > 2.2 && d.squashAt === 0) {
          const now = performance.now();
          d.squashAt = now;
          const since = now - this.lastLandSoundAt;
          if (since > 140 && !this.gameOver) {
            this.lastLandSoundAt = now;
            this.sound.land();
            this.buzz([12]);
          }
          this.puff(fruit.position.x, d.stage >= 0 ? fruit.position.y + RADII[d.stage] * 0.7 : fruit.position.y);
        }
      }
    }
  }

  private puff(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.15 + Math.random() * 0.7);
      const sp = 0.6 + Math.random() * 1.2;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y,
        vx: Math.cos(a) * sp,
        vy: -Math.abs(Math.sin(a)) * sp * 0.5,
        life: 0,
        maxLife: 22 + Math.random() * 14,
        color: 'rgba(250,240,210,0.9)',
        size: 3 + Math.random() * 4,
        kind: 'dot',
        angle: Math.random() * Math.PI * 2,
        va: 0,
      });
    }
  }

  reset(): void {
    Matter.Composite.clear(this.engine.world, false, false);
    this.fruits = [];
    this.pending = [];
    this.particles = [];
    this.rings = [];
    this.sunbursts = [];
    this.texts = [];
    const fresh = resetStats();
    this.score = fresh.score;
    this.maxCombo = fresh.maxCombo;
    this.maxStage = fresh.maxStage;
    this.overflowMs = fresh.overflowMs;
    this.gameOver = fresh.gameOver;
    this.currentCombo = 0;
    this.lastMergeAt = null;
    this.fever = resetFever();
    this.feverBlend = 0;
    this.ambient = [];
    this.acc = 0;
    this.hitStopUntil = 0;
    this.shakeUntil = 0;
    this.currentStage = pickSpawnStage();
    this.nextStage = pickSpawnStage();
    // Static container walls.
    const opts: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      label: 'wall',
    };
    Matter.Composite.add(this.engine.world, [
      Matter.Bodies.rectangle(WALL / 2, WORLD_H / 2, WALL, WORLD_H * 2, opts),
      Matter.Bodies.rectangle(
        WORLD_W - WALL / 2, WORLD_H / 2, WALL, WORLD_H * 2, opts,
      ),
      Matter.Bodies.rectangle(
        WORLD_W / 2, WORLD_H + WALL / 2, WORLD_W + WALL * 2, WALL, opts,
      ),
    ]);
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H);
    this.ox = (rect.width - WORLD_W * this.scale) / 2;
    this.oy = (rect.height - WORLD_H * this.scale) / 2;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Convert a client X coordinate into world coordinates. */
  toWorldX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    return (clientX - rect.left - this.ox) / this.scale;
  }

  setPointerX(worldX: number): void {
    const r = RADII[this.currentStage];
    this.dropX = Math.max(
      WALL + r,
      Math.min(WORLD_W - WALL - r, worldX),
    );
  }

  canDrop(now: number): boolean {
    return (
      this.running &&
      !this.gameOver &&
      now - this.lastDropAt >= DROPCoolDOWN_MS
    );
  }

  /** True while any fruit is falling fast (mascot excited state). */
  private anyFalling(): boolean {
    for (const f of this.fruits) {
      if (f.velocity.y > 3.5) return true;
    }
    return false;
  }

  drop(now: number): boolean {
    if (!this.canDrop(now)) return false;
    this.lastDropAt = now;
    this.mascotBounceAt = now;
    const stage = this.currentStage;
    this.currentStage = this.nextStage;
    this.nextStage = pickSpawnStage();
    this.spawnFruit(stage, this.dropX, SPAWN_Y, now, false);
    this.buzz([15]);
    this.cb.onDrop();
    return true;
  }

  private spawnFruit(
    stage: number,
    x: number,
    y: number,
    now: number,
    squash: boolean,
  ): Matter.Body {
    const r = RADII[stage];
    const body = Matter.Bodies.circle(x, y, r, {
      label: 'fruit',
      friction: 0.3,
      frictionStatic: 0.4,
      restitution: 0.12,
      density: 0.001 + stage * 0.0004,
    });
    const data: FruitData = {
      stage,
      id: this.nextId++,
      bornAt: now,
      happyUntil: 0,
      nextBlinkAt: now + 1500 + Math.random() * 3500,
      blinkUntil: 0,
      squashAt: squash ? now : 0,
      dead: false,
      removed: false,
    };
    body.plugin.fruit = data;
    Matter.Composite.add(this.engine.world, body);
    this.fruits.push(body);
    if (stage > this.maxStage) {
      this.maxStage = stage;
      this.cb.onMaxStage(stage);
    }
    return body;
  }

  private resolveMerges(now: number): void {
    if (this.pending.length === 0) return;
    const queue = this.pending;
    this.pending = [];
    for (const [a, b] of queue) {
      const da = a.plugin.fruit as FruitData | undefined;
      const db = b.plugin.fruit as FruitData | undefined;
      if (!da || !db) continue;
      if (!canMerge(da, db)) continue;
      da.dead = true;
      db.dead = true;
      const stage = da.stage;
      const mx = (a.position.x + b.position.x) / 2;
      const my = (a.position.y + b.position.y) / 2;
      Matter.Composite.remove(this.engine.world, a);
      Matter.Composite.remove(this.engine.world, b);
      this.fruits = this.fruits.filter((f) => f !== a && f !== b);
      da.removed = true;
      db.removed = true;

      if (stage >= 10) {
        // Double watermelon: both vanish in a celebration (1.5x in fever).
        const feverLive = this.isFeverTimeActive(now);
        const bonus = feverLive ? Math.round(WATERMELON_PAIR_BONUS * 1.5) : WATERMELON_PAIR_BONUS;
        this.score += bonus;
        if (feverLive) this.fever.score += bonus;
        this.cb.onScore(this.score);
        this.burst(mx, my, 70, true, stage + 1);
        this.ring(mx, my, 99 * 0.4, 99 * 1.6, '#ffd94d');
        this.addText(mx, my, `+${bonus}`, 30, 1, '#8a4b16');
        this.hitStopUntil = Math.max(this.hitStopUntil, now + hitStopMs(10));
        this.sound.watermelon();
        this.buzz([40, 40, 40, 40, 80]);
        this.popNeighbors(mx, my, 0.6);
      } else {
        const ns = nextStage(stage);
        const combo = nextCombo(this.currentCombo, now, this.lastMergeAt);
        this.currentCombo = combo;
        this.maxCombo = Math.max(this.maxCombo, combo);
        this.lastMergeAt = now;
        // FEVER TIME! window: 1.5x score + window total for FEVER FINISH!.
        const feverLive = this.isFeverTimeActive(now);
        const pts = mergePoints(ns, combo, feverLive);
        this.score += pts;
        if (feverLive) this.fever.score += pts;
        this.cb.onScore(this.score);
        // Fever gauge: candy tiers build the meter; full gauge or a
        // 3+ chain fires FEVER TIME!. Chains during fever extend it.
        if (!feverLive) {
          this.fever.gauge = addFeverGauge(this.fever.gauge, feverGaugeGain(ns, combo));
          if (shouldStartFever(this.fever.gauge, combo)) this.startFever(now);
        } else if (combo >= 2) {
          this.fever.endsAt = extendFeverEndsAt(this.fever, now);
        }
        const body = this.spawnFruit(ns, mx, my, now, true);
        const d = (a.position.x - b.position.x) || 1;
        Matter.Body.setVelocity(body, { x: Math.sign(d) * 0.6, y: 0.4 });
        (body.plugin.fruit as FruitData).happyUntil = now + 1600;
        this.burst(mx, my, Math.round((12 + ns * 3) * (feverLive ? 1.6 : 1)), ns >= 8 || combo >= 3 || feverLive, ns);
        // Fever shockwave: double rainbow ring.
        if (feverLive) {
          this.ring(mx, my, RADII[ns] * 0.35, RADII[ns] * 1.5, '#ff8fa3');
          this.ring(mx, my, RADII[ns] * 0.5, RADII[ns] * 1.9, '#ffd94d');
        } else {
          this.ring(mx, my, RADII[ns] * 0.4, RADII[ns] * 1.7, this.fruitColor(ns));
        }
        // Hit-stop for big evolutions; physics freezes, visuals keep flying.
        const hs = hitStopMs(ns);
        if (hs > 0) {
          this.hitStopUntil = Math.max(this.hitStopUntil, now + hs);
        }
        // Fever shake gets stronger with the chain count.
        if (combo >= 3) {
          this.shakeMag = Math.min(3 + combo, 8);
          this.shakeUntil = now + 260 + combo * 30;
          this.buzz([22, 35, 22, 35, 50]);
        } else {
          this.buzz([18 + ns * 3]);
        }
        // Combo popup: bigger, rainbow-bouncing with the chain count.
        // Long chain labels are capped so they fit the board width.
        // During FEVER TIME! the popup turns gold with a FEVER tag.
        const label = comboLabel(combo);
        if (feverLive) {
          const cap = Math.min(19 + ns + Math.min(combo, 5) * 3, 28);
          this.addText(mx, my - 26, label || `FEVER +${pts}`, cap, Math.max(combo, 2), '#b87700');
        } else if (label) {
          const cap = Math.min(17 + ns + Math.min(combo, 5) * 3, 26);
          this.addText(mx, my - 26, label, cap, combo, this.comboColor(combo));
        } else {
          this.addText(mx, my, `+${pts}`, 16 + ns, 1, '#8a4b16');
        }
        if (combo > 1) {
          this.addText(mx, my + 18, `${pts} pts`, 14, combo, '#b8860b');
        }
        // Sunburst halo + side confetti for pineapple / melon / watermelon.
        if (ns >= 8) {
          this.sunbursts.push({ x: mx, y: my, bornAt: now });
        }
        if (ns >= 8 || combo >= 3) {
          this.confettiStorm(ns >= 8 ? 46 : 22);
          const banner = birthBanner(ns);
          if (banner) this.cb.onCelebration(banner);
        }
        this.popNeighbors(mx, my, 0.12 + ns * 0.012);
        this.sound.merge(ns, combo);
      }
    }
  }

  private fruitColor(stage: number): string {
    const table = [
      '#f2576e', '#ff7a6e', '#a678dd', '#ffa53a', '#ff8a4a',
      '#f04949', '#dbe87e', '#ff9a8a', '#ffd23e', '#b7e691', '#47b65a',
    ];
    return table[Math.max(0, Math.min(10, stage))] ?? '#ffd94d';
  }

  private comboColor(combo: number): string {
    if (combo >= 5) return '#e0318f';
    if (combo === 4) return '#7b2d8e';
    if (combo === 3) return '#c4622d';
    return '#8a4b16';
  }

  private currentCombo = 0;
  private lastMergeAt: number | null = null;

  /** Fever is active while a chain streak of 3+ is still warm. */
  isFeverActive(now: number): boolean {
    return (
      isFever(this.currentCombo) &&
      this.lastMergeAt !== null &&
      now - this.lastMergeAt <= COMBO_WINDOW_MS
    );
  }

  /** Timed FEVER TIME! window (12s base, extendable to 16s). */
  isFeverTimeActive(now: number): boolean {
    return this.fever.active && now < this.fever.endsAt;
  }

  /** Gauge percent for the UI (drains with the remaining time). */
  feverGaugePct(now: number): number {
    if (this.fever.active) {
      const remain = feverRemainMs(this.fever, now);
      return Math.min(100, Math.max(0, (remain / FEVER_DURATION_MS) * 100));
    }
    return this.fever.gauge;
  }

  /** True in the final 3s blink window. */
  isFeverBlinkingNow(now: number): boolean {
    return isFeverBlinking(this.fever, now);
  }

  /** Danger-line pinch (drives the fever BGM track). */
  isPinchActive(): boolean {
    return this.overflowMs > 0 && !this.gameOver;
  }

  private startFever(now: number): void {
    if (this.fever.active) return;
    this.fever.active = true;
    this.fever.startedAt = now;
    this.fever.endsAt = now + FEVER_DURATION_MS;
    this.fever.score = 0;
    this.fever.gauge = 100;
    this.spawnAmbient();
    this.confettiStorm(70);
    this.sound.feverStart();
    this.cb.onFeverStart();
  }

  private endFever(): void {
    if (!this.fever.active) return;
    const total = this.fever.score;
    this.fever = resetFever();
    this.sound.feverFinish();
    this.cb.onFeverEnd(total);
  }

  private spawnAmbient(): void {
    if (this.ambient.length > 0) return;
    const kinds: Array<'dot' | 'star' | 'heart'> = ['dot', 'star', 'heart'];
    for (let i = 0; i < 30; i++) {
      this.ambient.push({
        x: WALL + Math.random() * (WORLD_W - WALL * 2),
        y: Math.random() * WORLD_H,
        vy: 0.3 + Math.random() * 0.7,
        kind: kinds[i % 3],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /**
   * Test hook (Playwright verification only, no UI): fire FEVER TIME!
   * immediately. Normal play triggers fever through gauge/chain rules.
   */
  debugStartFever(now: number = performance.now()): void {
    this.startFever(now);
  }

  private popNeighbors(x: number, y: number, strength: number): void {
    for (const f of this.fruits) {
      const dx = f.position.x - x;
      const dy = f.position.y - y;
      const dist = Math.hypot(dx, dy);
      const lim = RADII[(f.plugin.fruit as FruitData).stage] * 2.2 + 60;
      if (dist > 0.01 && dist < lim) {
        const v = f.velocity;
        Matter.Body.setVelocity(f, {
          x: v.x + (dx / dist) * strength * 4,
          y: v.y + (dy / dist) * strength * 2 - strength * 1.2,
        });
      }
    }
  }

  /** Layered merge burst: juice drops + star/heart sparkles + confetti. */
  private burst(x: number, y: number, n: number, confetti: boolean, stage: number): void {
    const colors = ['#ffd94d', '#ff8fa3', '#7bd88a', '#8fd0ff', '#c79bf2'];
    const juice = this.fruitColor(Math.max(0, Math.min(10, stage)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = confetti ? 2 + Math.random() * 6 : 1 + Math.random() * 2.5;
      const roll = Math.random();
      let kind: ParticleKind = 'dot';
      let color = colors[(Math.random() * colors.length) | 0];
      if (roll < 0.28) {
        kind = 'juice';
        color = juice;
      } else if (roll < 0.48) {
        kind = 'star';
        color = '#ffd94d';
      } else if (roll < 0.6 && (confetti || stage >= 5)) {
        kind = 'heart';
        color = '#ff8fa3';
      } else if (confetti) {
        kind = 'confetti';
      }
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2,
        life: 0,
        maxLife: confetti ? 90 + Math.random() * 60 : 30 + Math.random() * 20,
        color,
        size: confetti ? 4 + Math.random() * 6 : 3 + Math.random() * 3,
        kind,
        angle: Math.random() * Math.PI * 2,
        va: (Math.random() - 0.5) * 0.3,
      });
    }
  }

  /** Side confetti cannons for big births and fever chains. */
  private confettiStorm(n: number): void {
    const colors = ['#ffd94d', '#ff8fa3', '#7bd88a', '#8fd0ff', '#c79bf2', '#fff3c4'];
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      this.particles.push({
        x: left ? 8 : WORLD_W - 8,
        y: 40 + Math.random() * 120,
        vx: (left ? 1 : -1) * (1.5 + Math.random() * 3.5),
        vy: 1 + Math.random() * 2,
        life: 0,
        maxLife: 80 + Math.random() * 70,
        color: colors[(Math.random() * colors.length) | 0],
        size: 4 + Math.random() * 6,
        kind: 'confetti',
        angle: Math.random() * Math.PI * 2,
        va: (Math.random() - 0.5) * 0.35,
      });
    }
  }

  private ring(x: number, y: number, r0: number, r1: number, color: string): void {
    this.rings.push({ x, y, r0, r1, life: 0, maxLife: 30, color });
    if (this.rings.length > 12) this.rings.shift();
  }

  private addText(x: number, y: number, text: string, size: number, combo: number, color: string): void {
    const scale = 1 + Math.min(combo - 1, 4) * 0.15;
    this.texts.push({
      x,
      y,
      text,
      life: 0,
      maxLife: 55,
      size: Math.round(size * scale),
      color,
    });
  }

  private updateDanger(dt: number, now: number): void {
    if (this.gameOver) return;
    let over = false;
    for (const f of this.fruits) {
      const d = f.plugin.fruit as FruitData;
      const r = RADII[d.stage];
      const age = now - d.bornAt;
      if (isGraceFresh(age)) continue;
      const settled = f.speed < 0.6;
      const aboveLine = f.position.y - r < DANGER_Y;
      if (settled && aboveLine) {
        over = true;
        break;
      }
    }
    if (over) {
      this.overflowMs += dt;
      if (now - this.lastTickAt >= 400) {
        this.lastTickAt = now;
        this.sound.tick();
      }
      if (shouldGameOver(this.overflowMs)) {
        this.gameOver = true;
        this.sound.gameOver();
        this.cb.onGameOver({
          score: this.score,
          maxStage: this.maxStage,
          maxCombo: this.maxCombo,
        });
      }
    } else {
      this.overflowMs = 0;
    }
  }

  /** Advance one fixed step. */
  private step(dtMs: number, now: number): void {
    Matter.Engine.update(this.engine, dtMs);
    this.resolveMerges(now);
    this.updateDanger(dtMs, now);
    // FEVER TIME! expiry -> FEVER FINISH banner + BGM back to normal.
    if (this.fever.active && now >= this.fever.endsAt) this.endFever();
    // Festival blend eases toward the fever window.
    const target = this.isFeverTimeActive(now) ? 1 : 0;
    this.feverBlend += (target - this.feverBlend) * 0.045;
    if (Math.abs(target - this.feverBlend) < 0.005) this.feverBlend = target;
    // Ambient festival grains drift upward and wrap.
    for (const a of this.ambient) {
      a.y -= a.vy;
      a.phase += 0.02;
      if (a.y < -8) {
        a.y = WORLD_H + 8;
        a.x = WALL + Math.random() * (WORLD_W - WALL * 2);
      }
    }
  }

  /** Particles, rings and texts keep moving even during hit-stop. */
  private stepFx(): void {
    for (const p of this.particles) {
      p.life += 1;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.kind === 'confetti' ? 0.12 : 0.08;
      p.vx *= 0.99;
      p.angle += p.va;
    }
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
    for (const r of this.rings) r.life += 1;
    this.rings = this.rings.filter((r) => r.life < r.maxLife);
    for (const t of this.texts) {
      t.life += 1;
      t.y -= 0.9;
    }
    this.texts = this.texts.filter((t) => t.life < t.maxLife);
    this.sunbursts = this.sunbursts.filter((s) => performance.now() - s.bornAt < SUNBURST_MS);
  }

  /** One animation frame: accumulate physics, then draw. */
  frame(now: number): void {
    if (!this.running) return;
    const dt = Math.min(now - this.lastFrame, MAX_FRAME_MS);
    this.lastFrame = now;
    const frozen = now < this.hitStopUntil;
    if (!this.gameOver) {
      if (frozen) {
        // Hit-stop: drop accumulated time so physics does not burst after.
        this.acc = 0;
      } else {
        this.acc += dt;
        while (this.acc >= STEP_MS) {
          this.step(STEP_MS, now);
          this.acc -= STEP_MS;
          if (this.gameOver) {
            this.acc = 0;
            break;
          }
        }
      }
    }
    this.stepFx();
    this.render(now);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private faceFor(d: FruitData, body: Matter.Body, now: number): FaceMode {
    if (now < d.happyUntil) return 'happy';
    if (this.overflowMs > 0 && body.position.y - RADII[d.stage] < DANGER_Y + 30) {
      return 'panic';
    }
    if (d.squashAt > 0 && now - d.squashAt < 300) return 'squash';
    if (body.velocity.y > 3.5) return 'falling';
    if (body.position.y < DANGER_Y + 50 && this.overflowMs === 0) return 'worried';
    if (now >= d.nextBlinkAt) d.nextBlinkAt = now + 2000 + Math.random() * 3500;
    if (now >= d.nextBlinkAt - 130 && Math.random() < 0.1) {
      d.blinkUntil = now + 130;
    }
    if (now < d.blinkUntil) return 'blink';
    return 'normal';
  }

  private squashFor(d: FruitData, now: number): [number, number] {
    if (!d.squashAt) return [1, 1];
    const t = (now - d.squashAt) / 220;
    if (t > 1) {
      d.squashAt = 0;
      return [1, 1];
    }
    // Clamped to a natural puni range (0.84..1.20), snappy decay.
    const s = Math.sin(t * Math.PI);
    return [1 + 0.2 * s, 1 - 0.16 * s];
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private drawBackground(ctx: CanvasRenderingContext2D, now: number): void {
    // Warm cream base.
    const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bg.addColorStop(0, '#fdf3d8');
    bg.addColorStop(1, '#f7e3b0');
    ctx.fillStyle = bg;
    ctx.fillRect(WALL, 0, WORLD_W - WALL * 2, WORLD_H);
    // Festival overlay: pastel rainbow / honey gold (blends in fever).
    if (this.feverBlend > 0.01) {
      const pastel = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
      pastel.addColorStop(0, 'rgba(255,207,230,0.85)');
      pastel.addColorStop(0.3, 'rgba(255,233,168,0.85)');
      pastel.addColorStop(0.55, 'rgba(201,240,255,0.85)');
      pastel.addColorStop(0.8, 'rgba(220,255,214,0.85)');
      pastel.addColorStop(1, 'rgba(255,221,190,0.85)');
      ctx.save();
      ctx.globalAlpha = this.feverBlend * 0.6;
      ctx.fillStyle = pastel;
      ctx.fillRect(WALL, 0, WORLD_W - WALL * 2, WORLD_H);
      // Floating sparkle dots that twinkle with the tempo.
      ctx.fillStyle = '#fff6d6';
      for (let i = 0; i < 40; i++) {
        const sx = WALL + ((i * 97) % (WORLD_W - WALL * 2));
        const sy = (i * 173 + now / 60) % WORLD_H;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(now / 700 + i));
        ctx.globalAlpha = this.feverBlend * 0.55 * tw;
        ctx.beginPath();
        ctx.arc(sx, sy, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Soft polka dots.
    ctx.save();
    ctx.fillStyle = 'rgba(232,213,168,0.35)';
    for (let y = 30; y < WORLD_H; y += 56) {
      for (let x = WALL + 28; x < WORLD_W - WALL - 10; x += 56) {
        const off = (Math.floor(y / 56) % 2) * 28;
        ctx.beginPath();
        ctx.arc(x + off, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Faint gingham check.
    ctx.fillStyle = 'rgba(255,150,150,0.05)';
    for (let x = WALL; x < WORLD_W - WALL; x += 48) {
      ctx.fillRect(x, 0, 24, WORLD_H);
    }
    ctx.restore();
    // Garland across the top (tasteful, small triangles + leaves).
    // In fever it twinkles and sways gently to the tempo.
    ctx.save();
    const garlandY = 10;
    const cols = ['#ff9aa8', '#ffd94d', '#8fd0ff', '#9ae6a0', '#ffc46b'];
    const festT = this.feverBlend > 0.5 ? Math.abs(Math.sin(now / 340)) : 0;
    for (let i = 0; i < 11; i++) {
      const gx = WALL + 18 + i * ((WORLD_W - WALL * 2 - 36) / 10);
      ctx.save();
      ctx.translate(gx, garlandY);
      if (this.feverBlend > 0.5) {
        ctx.rotate(Math.sin(now / 420 + i * 0.7) * 0.28);
        ctx.globalAlpha = 0.65 + 0.35 * festT;
      }
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(124,79,40,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WALL + 10, garlandY);
    ctx.lineTo(WORLD_W - WALL - 10, garlandY);
    ctx.stroke();
    ctx.restore();
  }

  private drawBox(ctx: CanvasRenderingContext2D, fever: boolean, now: number): void {
    // Wooden container with rounded, candy-parlor feel.
    ctx.save();
    if (fever) {
      const glow = 10 + Math.sin(now / 160) * 3;
      ctx.shadowColor = `hsla(${(now / 40) % 360}, 90%, 65%, 0.85)`;
      ctx.shadowBlur = glow + 8;
    }
    const wood = ctx.createLinearGradient(0, 0, WALL, 0);
    wood.addColorStop(0, '#9a6834');
    wood.addColorStop(0.5, '#b88347');
    wood.addColorStop(1, '#8a5a2e');
    ctx.fillStyle = wood;
    this.roundRect(ctx, 0, 0, WALL, WORLD_H, 10);
    ctx.fill();
    this.roundRect(ctx, WORLD_W - WALL, 0, WALL, WORLD_H, 10);
    ctx.fill();
    const floor = ctx.createLinearGradient(0, WORLD_H - WALL, 0, WORLD_H);
    floor.addColorStop(0, '#b88347');
    floor.addColorStop(1, '#8a5a2e');
    ctx.fillStyle = floor;
    ctx.fillRect(0, WORLD_H - WALL, WORLD_W, WALL);
    ctx.restore();
    // Wood grain lines.
    ctx.strokeStyle = 'rgba(90,56,24,0.35)';
    ctx.lineWidth = 2;
    for (let y = 40; y < WORLD_H; y += 56) {
      ctx.beginPath();
      ctx.moveTo(4, y);
      ctx.lineTo(WALL - 4, y + 8);
      ctx.moveTo(WORLD_W - WALL + 4, y);
      ctx.lineTo(WORLD_W - 4, y + 8);
      ctx.stroke();
    }
    // Glass sheen.
    const sheen = ctx.createLinearGradient(WALL, 0, WALL + 120, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(WALL, 0, 120, WORLD_H);
    // Brass rivets.
    const rivets: Array<[number, number]> = [
      [WALL / 2, 34],
      [WORLD_W - WALL / 2, 34],
      [WALL / 2, WORLD_H - 34],
      [WORLD_W - WALL / 2, WORLD_H - 34],
    ];
    for (const [rx, ry] of rivets) {
      const rg = ctx.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 7);
      rg.addColorStop(0, '#ffe9a8');
      rg.addColorStop(0.6, '#d9a03c');
      rg.addColorStop(1, '#8a6a2e');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,56,24,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private drawSunburst(ctx: CanvasRenderingContext2D, s: Sunburst, now: number): void {
    const age = now - s.bornAt;
    const fade = 1 - age / SUNBURST_MS;
    if (fade <= 0) return;
    const rot = now / 600;
    ctx.save();
    ctx.globalAlpha = fade * 0.5;
    ctx.translate(s.x, s.y);
    ctx.rotate(rot);
    ctx.fillStyle = '#ffe27a';
    for (let i = 0; i < 12; i++) {
      ctx.save();
      ctx.rotate((i / 12) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(16, -170);
      ctx.lineTo(-16, -170);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    if (p.kind === 'confetti') {
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else if (p.kind === 'star') {
      const w = p.size * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -w);
      ctx.quadraticCurveTo(0, 0, w, 0);
      ctx.quadraticCurveTo(0, 0, 0, w);
      ctx.quadraticCurveTo(0, 0, -w, 0);
      ctx.quadraticCurveTo(0, 0, 0, -w);
      ctx.fill();
    } else if (p.kind === 'heart') {
      const w = p.size * 0.75;
      ctx.beginPath();
      ctx.moveTo(0, w * 0.8);
      ctx.bezierCurveTo(-w * 1.2, 0, -w * 0.6, -w, 0, -w * 0.35);
      ctx.bezierCurveTo(w * 0.6, -w, w * 1.2, 0, 0, w * 0.8);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private landingTargetY(): number {
    const r = RADII[this.currentStage];
    let top = WORLD_H - WALL;
    for (const f of this.fruits) {
      const fr = RADII[(f.plugin.fruit as FruitData).stage];
      if (Math.abs(f.position.x - this.dropX) < (fr + r) * 0.75) {
        top = Math.min(top, f.position.y - fr);
      }
    }
    return top - r;
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);

    // Micro shake while fever chains fire.
    if (now < this.shakeUntil) {
      const m = this.shakeMag * (1 - (now - (this.shakeUntil - 260)) / 500);
      ctx.translate(
        (Math.random() - 0.5) * Math.max(0, m),
        (Math.random() - 0.5) * Math.max(0, m),
      );
    }

    const fever = this.isFeverActive(now) || this.isFeverTimeActive(now);
    const feverTime = this.isFeverTimeActive(now);
    this.drawBackground(ctx, now);
    this.drawBox(ctx, fever, now);
    // Ambient festival particles (light grains / mini stars / hearts).
    if (this.feverBlend > 0.02) {
      for (const a of this.ambient) {
        const ax = a.x + Math.sin(a.phase) * 14;
        ctx.save();
        ctx.globalAlpha = this.feverBlend * 0.75;
        ctx.fillStyle = a.kind === 'heart' ? '#ff8fa3' : '#ffd94d';
        if (a.kind === 'dot') {
          ctx.beginPath();
          ctx.arc(ax, a.y, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const w = 6;
          ctx.translate(ax, a.y);
          if (a.kind === 'star') {
            ctx.beginPath();
            ctx.moveTo(0, -w);
            ctx.quadraticCurveTo(0, 0, w, 0);
            ctx.quadraticCurveTo(0, 0, 0, w);
            ctx.quadraticCurveTo(0, 0, -w, 0);
            ctx.quadraticCurveTo(0, 0, 0, -w);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(0, w * 0.8);
            ctx.bezierCurveTo(-w * 1.2, 0, -w * 0.6, -w, 0, -w * 0.35);
            ctx.bezierCurveTo(w * 0.6, -w, w * 1.2, 0, 0, w * 0.8);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // Sunburst halos behind big births.
    for (const s of this.sunbursts) this.drawSunburst(ctx, s, now);

    // Danger line: coral-red dashed, red pulse above while counting down.
    const danger = this.overflowMs > 0;
    const blinkOn = danger && Math.floor(now / 250) % 2 === 0;
    if (danger) {
      const pulse = 0.1 + 0.08 * Math.sin(now / 140);
      ctx.fillStyle = `rgba(229,57,53,${pulse})`;
      ctx.fillRect(WALL, 0, WORLD_W - WALL * 2, DANGER_Y);
    }
    ctx.save();
    ctx.strokeStyle = '#ff6b5e';
    ctx.lineWidth = danger ? 4 : 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(WALL, DANGER_Y);
    ctx.lineTo(WORLD_W - WALL, DANGER_Y);
    ctx.stroke();
    ctx.restore();
    if (danger) {
      const frac = Math.min(1, this.overflowMs / OVERFLOW_LIMIT_MS);
      const remainSec = Math.max(0, (OVERFLOW_LIMIT_MS - this.overflowMs) / 1000);
      const count = Math.max(1, Math.ceil(remainSec));
      // Heartbeat pulse: number swells twice per second.
      const beat = 1 + 0.12 * Math.abs(Math.sin(now / 160));
      ctx.save();
      ctx.translate(WORLD_W / 2, DANGER_Y - 46);
      ctx.scale(beat, beat);
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = blinkOn ? '#7a1010' : '#e03131';
      ctx.strokeText(String(count), 0, 0);
      ctx.fillStyle = blinkOn ? '#ffd0d0' : '#ffffff';
      ctx.fillText(String(count), 0, 0);
      // Countdown progress ring around the number.
      ctx.strokeStyle = '#e03131';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -16, 34, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = 'rgba(229,57,53,0.18)';
      ctx.fillRect(WALL, DANGER_Y - 26, WORLD_W - WALL * 2, 7);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(WALL, DANGER_Y - 26, (WORLD_W - WALL * 2) * frac, 7);
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(201,107,80,0.75)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('デンジャーライン', WALL + 6, DANGER_Y - 8);
      ctx.restore();
    }

    // Drop guide line + landing target ring.
    if (!this.gameOver) {
      const r = RADII[this.currentStage];
      ctx.save();
      ctx.strokeStyle = 'rgba(124,79,40,0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(this.dropX, SPAWN_Y + r + 8);
      ctx.lineTo(this.dropX, WORLD_H - WALL);
      ctx.stroke();
      ctx.restore();
      const ty = this.landingTargetY();
      const pulse = 1 + Math.sin(now / 200) * 0.15;
      ctx.save();
      ctx.strokeStyle = 'rgba(232,169,28,0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(this.dropX, ty, r * pulse, r * 0.45 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Speed lines behind fast-falling fruits.
    for (const f of this.fruits) {
      if (f.velocity.y > 4) {
        const d = f.plugin.fruit as FruitData;
        const r = RADII[d.stage];
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2.5;
        for (const off of [-0.5, 0, 0.5]) {
          ctx.beginPath();
          ctx.moveTo(f.position.x + off * r, f.position.y - r - 4);
          ctx.lineTo(f.position.x + off * r, f.position.y - r - 18 - f.velocity.y * 3);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Fruits.
    for (const f of this.fruits) {
      const d = f.plugin.fruit as FruitData;
      const r = RADII[d.stage];
      ctx.save();
      let x = f.position.x;
      let y = f.position.y;
      // Tremble while in danger.
      if (this.overflowMs > 0 && y - r < DANGER_Y + 30) {
        x += (Math.random() - 0.5) * 3;
        y += (Math.random() - 0.5) * 3;
      }
      ctx.translate(x, y);
      ctx.rotate(f.angle);
      const [sx, sy] = this.squashFor(d, now);
      drawFruit(ctx, d.stage, r, this.faceFor(d, f, now), sx, sy);
      ctx.restore();
    }

    // Shockwave rings.
    for (const ring of this.rings) {
      const t = ring.life / ring.maxLife;
      const r = ring.r0 + (ring.r1 - ring.r0) * (1 - (1 - t) * (1 - t));
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 4 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2 * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, r * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles.
    for (const p of this.particles) this.drawParticle(ctx, p);

    // Floating score / combo text with pop scale, fitted to the board.
    for (const t of this.texts) {
      const alpha = Math.max(0, 1 - t.life / t.maxLife);
      const pop = 1 + Math.max(0, 1 - t.life / 9) * 0.55;
      const family = `"Zen Maru Gothic", "Hiragino Maru Gothic ProN", sans-serif`;
      let size = t.size;
      ctx.font = `bold ${size}px ${family}`;
      const w = ctx.measureText(t.text).width * pop;
      const maxW = WORLD_W - WALL * 2 - 16;
      if (w > maxW) {
        size = Math.max(12, Math.floor(size * (maxW / w)));
        ctx.font = `bold ${size}px ${family}`;
      }
      // Keep the popup inside the board even for narrow merges.
      const half = (ctx.measureText(t.text).width * pop) / 2;
      const tx = Math.max(
        WALL + half + 4,
        Math.min(WORLD_W - WALL - half - 4, t.x),
      );
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(tx, t.y);
      ctx.scale(pop, pop);
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }

    // Held fruit first, then the cloud mascot hovering above it with
    // its little mitts cradling the fruit top (drawn on top).
    if (!this.gameOver) {
      const r = RADII[this.currentStage];
      const cloudY = SPAWN_Y - r * 0.95;
      const sinceDrop = now - this.mascotBounceAt;
      const squeezed = sinceDrop >= 0 && sinceDrop < 300;
      const blink = Math.floor((now / 2400) % 3) === 0 && now % 2400 > 2280;
      const gazeRaw = (this.dropX - this.lastGaze) / 60;
      this.lastGaze = this.dropX;
      const gazeX = Math.max(-1, Math.min(1, gazeRaw));
      ctx.save();
      ctx.translate(this.dropX, SPAWN_Y);
      ctx.globalAlpha = 0.95;
      drawFruit(ctx, this.currentStage, r);
      ctx.restore();
      ctx.save();
      ctx.translate(this.dropX, cloudY);
      drawCloudMascot(ctx, r, {
        blink,
        squeezed,
        breath: (now % 2400) / 2400,
        gazeX,
        excited: this.anyFalling(),
        fever: feverTime,
        dance: (now % 1000) / 1000,
      });
      ctx.restore();
    }

    ctx.restore();
  }
}
