// Suika game engine: Matter.js physics, merging, expressions, effects.
// Physics advances on a fixed 60 Hz accumulator so 60/120/144 Hz
// displays produce identical behavior. Rendering is HiDPI aware.

import Matter from 'matter-js';
import {
  RADII,
  DROPCoolDOWN_MS,
  OVERFLOW_LIMIT_MS,
  WATERMELON_PAIR_BONUS,
  canMerge,
  isGraceFresh,
  mergePoints,
  nextCombo,
  nextStage,
  pickSpawnStage,
  resetStats,
  shouldGameOver,
} from './game-logic';
import { drawFruit, type FaceMode } from './fruits';
import type { SoundEngine } from './sound';

export const WORLD_W = 480;
export const WORLD_H = 720;
export const DANGER_Y = 150;
const SPAWN_Y = 72;
const WALL = 24;
const STEP_MS = 1000 / 60;
const MAX_FRAME_MS = 100;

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

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  confetti: boolean;
  angle: number;
  va: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
}

export interface GameCallbacks {
  onScore(score: number): void;
  onMaxStage(stage: number): void;
  onDrop(): void;
  onGameOver(result: {
    score: number;
    maxStage: number;
    maxCombo: number;
  }): void;
}

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private cb: GameCallbacks;
  private engine: Matter.Engine;
  private fruits: Matter.Body[] = [];
  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private pending: Array<[Matter.Body, Matter.Body]> = [];
  private nextId = 1;
  private raf = 0;
  private acc = 0;
  private lastFrame = 0;
  private scale = 1;
  private ox = 0;
  private oy = 0;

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
      gravity: { x: 0, y: 1, scale: 0.001 },
    });
    this.engine.positionIterations = 8;
    this.engine.velocityIterations = 6;
    Matter.Events.on(this.engine, 'collisionStart', (e) => {
      for (const pair of e.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        if (a.label === 'fruit' && b.label === 'fruit') {
          this.pending.push([a, b]);
        }
      }
    });
    this.reset();
    this.resize();
  }

  reset(): void {
    Matter.Composite.clear(this.engine.world, false, false);
    this.fruits = [];
    this.pending = [];
    this.particles = [];
    this.texts = [];
    const fresh = resetStats();
    this.score = fresh.score;
    this.maxCombo = fresh.maxCombo;
    this.maxStage = fresh.maxStage;
    this.overflowMs = fresh.overflowMs;
    this.gameOver = fresh.gameOver;
    this.currentCombo = 0;
    this.lastMergeAt = null;
    this.acc = 0;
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

  drop(now: number): boolean {
    if (!this.canDrop(now)) return false;
    this.lastDropAt = now;
    this.mascotBounceAt = now;
    const stage = this.currentStage;
    this.currentStage = this.nextStage;
    this.nextStage = pickSpawnStage();
    this.spawnFruit(stage, this.dropX, SPAWN_Y, now, false);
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
      friction: 0.4,
      frictionStatic: 0.6,
      restitution: 0.08,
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
        // Double watermelon: both vanish in a celebration.
        const bonus = WATERMELON_PAIR_BONUS + Math.max(0, this.maxCombo) * 0;
        this.score += bonus;
        this.cb.onScore(this.score);
        this.burst(mx, my, 70, true);
        this.addText(mx, my, `+${bonus}`, 30);
        this.sound.watermelon();
        // Gentle pop so the pile settles.
        this.popNeighbors(mx, my, 0.6);
      } else {
        const ns = nextStage(stage);
        const combo = nextCombo(this.maxCombo > 0 ? this.currentCombo : 0, now, this.lastMergeAt);
        this.currentCombo = combo;
        this.maxCombo = Math.max(this.maxCombo, combo);
        this.lastMergeAt = now;
        const pts = mergePoints(ns, combo);
        this.score += pts;
        this.cb.onScore(this.score);
        const body = this.spawnFruit(ns, mx, my, now, true);
        const d = (a.position.x - b.position.x) || 1;
        Matter.Body.setVelocity(body, { x: Math.sign(d) * 0.6, y: 0.4 });
        (body.plugin.fruit as FruitData).happyUntil = now + 1600;
        this.burst(mx, my, 10 + ns * 2, false);
        this.addText(mx, my, combo > 1 ? `${pts} x${combo}` : `+${pts}`, 16 + ns);
        this.popNeighbors(mx, my, 0.12 + ns * 0.012);
        this.sound.merge(ns, combo);
      }
    }
  }

  private currentCombo = 0;
  private lastMergeAt: number | null = null;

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

  private burst(x: number, y: number, n: number, confetti: boolean): void {
    const colors = ['#ffd94d', '#ff8fa3', '#7bd88a', '#8fd0ff', '#c79bf2'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = confetti ? 2 + Math.random() * 6 : 1 + Math.random() * 2.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2,
        life: 0,
        maxLife: confetti ? 90 + Math.random() * 60 : 30 + Math.random() * 20,
        color: colors[(Math.random() * colors.length) | 0],
        size: confetti ? 4 + Math.random() * 6 : 3 + Math.random() * 3,
        confetti,
        angle: Math.random() * Math.PI * 2,
        va: (Math.random() - 0.5) * 0.3,
      });
    }
  }

  private addText(x: number, y: number, text: string, size: number): void {
    this.texts.push({ x, y, text, life: 0, maxLife: 55 });
    (this as unknown as { lastTextSize: number }).lastTextSize = size;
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
      if (now - this.lastTickAt >= 500) {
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

  /** Advance one fixed step. Returns true while the game continues. */
  private step(dtMs: number, now: number): void {
    Matter.Engine.update(this.engine, dtMs);
    this.resolveMerges(now);
    this.updateDanger(dtMs, now);
    for (const p of this.particles) {
      p.life += 1;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.confetti ? 0.12 : 0.08;
      p.angle += p.va;
    }
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
    for (const t of this.texts) {
      t.life += 1;
      t.y -= 0.9;
    }
    this.texts = this.texts.filter((t) => t.life < t.maxLife);
  }

  /** One animation frame: accumulate physics, then draw. */
  frame(now: number): void {
    if (!this.running) return;
    const dt = Math.min(now - this.lastFrame, MAX_FRAME_MS);
    this.lastFrame = now;
    if (!this.gameOver) {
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

  private faceFor(d: FruitData, y: number, now: number): FaceMode {
    if (now < d.happyUntil) return 'happy';
    if (this.overflowMs > 0 || y < DANGER_Y + 50) return 'worried';
    if (now >= d.nextBlinkAt) d.nextBlinkAt = now + 2000 + Math.random() * 3500;
    if (now >= d.nextBlinkAt - 130 && Math.random() < 0.1) {
      d.blinkUntil = now + 130;
    }
    if (now < d.blinkUntil) return 'blink';
    return 'normal';
  }

  private squashFor(d: FruitData, now: number): [number, number] {
    if (!d.squashAt) return [1, 1];
    const t = (now - d.squashAt) / 260;
    if (t > 1) {
      d.squashAt = 0;
      return [1, 1];
    }
    const s = Math.sin(t * Math.PI);
    return [1 + 0.28 * s, 1 - 0.22 * s];
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);

    // Background: warm cream wall.
    const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bg.addColorStop(0, '#fdf3d8');
    bg.addColorStop(1, '#f5dfa8');
    ctx.fillStyle = bg;
    ctx.fillRect(WALL, 0, WORLD_W - WALL * 2, WORLD_H);

    // Wooden container.
    const wood = ctx.createLinearGradient(0, 0, WALL, 0);
    wood.addColorStop(0, '#8a5a2e');
    wood.addColorStop(0.5, '#a9713a');
    wood.addColorStop(1, '#7c4f28');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, WALL, WORLD_H);
    ctx.fillRect(WORLD_W - WALL, 0, WALL, WORLD_H);
    const floor = ctx.createLinearGradient(0, WORLD_H - WALL, 0, WORLD_H);
    floor.addColorStop(0, '#a9713a');
    floor.addColorStop(1, '#7c4f28');
    ctx.fillStyle = floor;
    ctx.fillRect(0, WORLD_H - WALL, WORLD_W, WALL);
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

    // Brass rivets at the four corners.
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
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = 'bold 52px sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = blinkOn ? '#7a1010' : '#e03131';
      ctx.strokeText(String(count), WORLD_W / 2, DANGER_Y - 46);
      ctx.fillStyle = blinkOn ? '#ffd0d0' : '#ffffff';
      ctx.fillText(String(count), WORLD_W / 2, DANGER_Y - 46);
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

    // Drop guide line.
    if (!this.gameOver) {
      ctx.save();
      ctx.strokeStyle = 'rgba(124,79,40,0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(this.dropX, SPAWN_Y + RADII[this.currentStage] + 8);
      ctx.lineTo(this.dropX, WORLD_H - WALL);
      ctx.stroke();
      ctx.restore();
    }

    // Fruits.
    for (const f of this.fruits) {
      const d = f.plugin.fruit as FruitData;
      const r = RADII[d.stage];
      ctx.save();
      ctx.translate(f.position.x, f.position.y);
      ctx.rotate(f.angle);
      const [sx, sy] = this.squashFor(d, now);
      drawFruit(ctx, d.stage, r, this.faceFor(d, f.position.y, now), sx, sy);
      ctx.restore();
    }

    // Particles.
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      if (p.confetti) {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score text.
    for (const t of this.texts) {
      const alpha = 1 - t.life / t.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = '#8a4b16';
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Pending drop preview held by the mochi cloud mascot.
    if (!this.gameOver) {
      const r = RADII[this.currentStage];
      const cloudY = SPAWN_Y + r * 0.62;
      const sinceDrop = now - this.mascotBounceAt;
      let squash = [1, 1] as [number, number];
      if (sinceDrop >= 0 && sinceDrop < 320) {
        const s = Math.sin((sinceDrop / 320) * Math.PI);
        squash = [1 + 0.22 * s, 1 - 0.28 * s];
      }
      ctx.save();
      ctx.translate(this.dropX, cloudY);
      ctx.scale(squash[0], squash[1]);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#e8d5a8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.35, r * 0.42, 0, 0, Math.PI * 2);
      ctx.ellipse(-r * 0.85, -r * 0.1, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.85, -r * 0.1, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
      ctx.ellipse(0, -r * 0.34, r * 0.62, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tiny cheerful face.
      ctx.fillStyle = '#3a2a22';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * r * 0.34, -r * 0.05, Math.max(1.5, r * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, r * 0.06, r * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = '#3a2a22';
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(this.dropX, SPAWN_Y);
      ctx.globalAlpha = 0.95;
      drawFruit(ctx, this.currentStage, r);
      ctx.restore();
    }

    ctx.restore();
  }
}
