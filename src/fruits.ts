// Hand-drawn fruit rendering on Canvas 2D (no images, no emoji).
// Every stage carries signature details (crown leaves, net pattern,
// stripes, dimple, blossom end...) so all eleven read at a glance,
// while the physics body stays a smooth circle.

export type FaceMode =
  | 'normal'
  | 'blink'
  | 'happy'
  | 'worried'
  | 'falling'
  | 'squash'
  | 'panic';

interface Palette {
  light: string;
  mid: string;
  dark: string;
  deep: string;
}

// Brighter, juicier pastel-candy palette.
const PALETTES: readonly Palette[] = [
  { light: '#ffb0b8', mid: '#f2576e', dark: '#c93a52', deep: '#9e2742' }, // cherry
  { light: '#ffc4b2', mid: '#ff7a6e', dark: '#d94f45', deep: '#a83a33' }, // strawberry
  { light: '#d9b6f7', mid: '#a678dd', dark: '#7d54b8', deep: '#5b3a85' }, // grape
  { light: '#ffd48a', mid: '#ffa53a', dark: '#d47f1b', deep: '#a05e10' }, // dekopon
  { light: '#ffc19a', mid: '#ff8a4a', dark: '#cf6425', deep: '#9c4a18' }, // persimmon
  { light: '#ffa8a8', mid: '#f04949', dark: '#c23232', deep: '#932424' }, // apple
  { light: '#f7fcda', mid: '#dbe87e', dark: '#aebf4e', deep: '#7f8f33' }, // pear
  { light: '#ffd2c2', mid: '#ff9a8a', dark: '#e0705e', deep: '#b04e42' }, // peach
  { light: '#ffe794', mid: '#ffd23e', dark: '#dfb11f', deep: '#a9850f' }, // pineapple
  { light: '#e4f7cc', mid: '#b7e691', dark: '#8fc763', deep: '#64944a' }, // melon
  { light: '#93e39e', mid: '#47b65a', dark: '#2f8a41', deep: '#1f652f' }, // watermelon
];

function bodyGradient(
  ctx: CanvasRenderingContext2D,
  r: number,
  pal: Palette,
): CanvasGradient {
  const g = ctx.createRadialGradient(
    -r * 0.35, -r * 0.4, r * 0.15,
    0, 0, r * 1.05,
  );
  g.addColorStop(0, pal.light);
  g.addColorStop(0.55, pal.mid);
  g.addColorStop(1, pal.dark);
  return g;
}

function gloss(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.42, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.28, -r * 0.28, r * 0.13, r * 0.07, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function leaf(ctx: CanvasRenderingContext2D, r: number, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.45);
  ctx.fillStyle = '#5fa84e';
  ctx.beginPath();
  ctx.ellipse(r * 0.32, 0, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4a8a3d';
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.6, 0);
  ctx.stroke();
  ctx.restore();
}

function stem(ctx: CanvasRenderingContext2D, r: number, sway = 0.15): void {
  ctx.save();
  ctx.strokeStyle = '#7a5a33';
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92);
  ctx.quadraticCurveTo(r * sway, -r * 1.12, r * sway * 1.6, -r * 1.18);
  ctx.stroke();
  ctx.restore();
}

function cheeks(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  // Bright pastel pink, high opacity so dark fruits (watermelon) stay cute.
  ctx.fillStyle = 'rgba(255,145,175,0.85)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 0.52, r * 0.22, r * 0.13, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEyes(
  ctx: CanvasRenderingContext2D,
  ex: number,
  eyeR: number,
  ey: number,
  open = 1,
): void {
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * ex, ey);
    ctx.scale(1, open);
    ctx.beginPath();
    ctx.arc(0, 0, eyeR, 0, Math.PI * 2);
    ctx.fill();
    // Two catchlights: one large sparkle, one tiny dot.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeR * 0.38, -eyeR * 0.38, eyeR * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-eyeR * 0.32, eyeR * 0.34, eyeR * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3a2a22';
  }
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  r: number,
  mode: FaceMode,
  stage = 0,
): void {
  const ey = -r * 0.12;
  const ex = r * 0.32;
  const eyeR = Math.max(1.8, r * 0.095);
  ctx.save();
  ctx.lineWidth = Math.max(1.4, r * 0.055);
  ctx.strokeStyle = '#3a2a22';
  ctx.fillStyle = '#3a2a22';
  ctx.lineCap = 'round';
  cheeks(ctx, r);
  if (mode === 'blink') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * ex - eyeR * 1.3, ey);
      ctx.lineTo(s * ex + eyeR * 1.3, ey);
      ctx.stroke();
    }
    mouthFor(ctx, r, 'smile');
  } else if (mode === 'happy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey + eyeR * 0.4, eyeR * 1.1, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    // Big open grin (▽).
    ctx.beginPath();
    ctx.arc(0, r * 0.26, r * 0.26, 0, Math.PI);
    ctx.fillStyle = '#7a3b2e';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, r * 0.36, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8f8f';
    ctx.fill();
  } else if (mode === 'falling') {
    // Wide excited eyes looking down the drop + little "o" mouth.
    drawEyes(ctx, ex, eyeR * 1.15, ey, 1.1);
    ctx.beginPath();
    ctx.arc(0, r * 0.34, r * 0.13, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'squash') {
    // Puni! > < eyes + flat wobbly mouth.
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * ex - eyeR * 1.2, ey - eyeR);
      ctx.lineTo(s * ex + eyeR * 1.2, ey);
      ctx.lineTo(s * ex - eyeR * 1.2, ey + eyeR);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.38);
    ctx.lineTo(r * 0.18, r * 0.38);
    ctx.stroke();
  } else if (mode === 'panic') {
    // Cold sweat + shaking >﹏< face.
    ctx.beginPath();
    ctx.moveTo(-ex - eyeR, ey - eyeR * 2.3);
    ctx.lineTo(-ex + eyeR * 0.6, ey - eyeR * 1.0);
    ctx.moveTo(ex + eyeR, ey - eyeR * 2.3);
    ctx.lineTo(ex - eyeR * 0.6, ey - eyeR * 1.0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.44);
    ctx.quadraticCurveTo(-r * 0.1, r * 0.36, 0, r * 0.44);
    ctx.quadraticCurveTo(r * 0.1, r * 0.52, r * 0.2, r * 0.44);
    ctx.stroke();
    ctx.fillStyle = '#8fd0ff';
    ctx.beginPath();
    ctx.ellipse(r * 0.74, -r * 0.34, r * 0.09, r * 0.13, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'worried') {
    ctx.beginPath();
    ctx.moveTo(-ex - eyeR, ey - eyeR * 2.3);
    ctx.lineTo(-ex + eyeR * 0.6, ey - eyeR * 1.0);
    ctx.moveTo(ex + eyeR, ey - eyeR * 2.3);
    ctx.lineTo(ex - eyeR * 0.6, ey - eyeR * 1.0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.44);
    ctx.quadraticCurveTo(-r * 0.1, r * 0.36, 0, r * 0.44);
    ctx.quadraticCurveTo(r * 0.1, r * 0.52, r * 0.2, r * 0.44);
    ctx.stroke();
    ctx.fillStyle = '#8fd0ff';
    ctx.beginPath();
    ctx.ellipse(r * 0.74, -r * 0.34, r * 0.09, r * 0.13, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawEyes(ctx, ex, eyeR, ey, 1);
    // Mouth variety by stage: ω / ◡ / small smile.
    const variant = ((stage % 3) + 3) % 3;
    if (variant === 0) mouthFor(ctx, r, 'omega');
    else if (variant === 1) mouthFor(ctx, r, 'smile');
    else mouthFor(ctx, r, 'small');
  }
  ctx.restore();
}

function mouthFor(
  ctx: CanvasRenderingContext2D,
  r: number,
  kind: 'omega' | 'smile' | 'small',
): void {
  const y = r * 0.3;
  if (kind === 'omega') {
    ctx.beginPath();
    ctx.arc(-r * 0.09, y, r * 0.1, 0.2 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.09, y, r * 0.1, 0.1 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  } else if (kind === 'smile') {
    ctx.beginPath();
    ctx.arc(0, r * 0.26, r * 0.19, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, r * 0.32, r * 0.12, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
}

function sparkles(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.fillStyle = '#ffd94d';
  ctx.strokeStyle = '#e8a91c';
  ctx.lineWidth = Math.max(1, r * 0.03);
  const pts: Array<[number, number, number]> = [
    [-0.85, -0.75, 0.14],
    [0.85, -0.6, 0.11],
    [0.7, 0.55, 0.12],
    [-0.8, 0.6, 0.1],
  ];
  for (const [fx, fy, s] of pts) {
    const x = fx * r;
    const y = fy * r;
    const w = s * r;
    ctx.beginPath();
    ctx.moveTo(x, y - w);
    ctx.quadraticCurveTo(x, y, x + w, y);
    ctx.quadraticCurveTo(x, y, x, y + w);
    ctx.quadraticCurveTo(x, y, x - w, y);
    ctx.quadraticCurveTo(x, y, x, y - w);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw one fruit centered on the current origin with radius r.
 * squashX/squashY implement the merge pop animation (1 = rest).
 */
export function drawFruit(
  ctx: CanvasRenderingContext2D,
  stage: number,
  r: number,
  faceMode: FaceMode = 'normal',
  squashX = 1,
  squashY = 1,
): void {
  const pal = PALETTES[stage] ?? PALETTES[0];
  ctx.save();
  ctx.scale(squashX, squashY);

  // Crown decorations behind the body.
  if (stage === 8) {
    ctx.fillStyle = '#3f9e4d';
    for (let i = -2; i <= 2; i++) {
      ctx.save();
      ctx.translate(i * r * 0.24, -r * 0.9);
      ctx.rotate(i * 0.24);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 0.11, -r * 0.52);
      ctx.lineTo(0, -r * 0.66);
      ctx.lineTo(r * 0.11, -r * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Body.
  ctx.fillStyle = bodyGradient(ctx, r, pal);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.deep;
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();

  // Stage-specific pattern.
  if (stage === 1) {
    // Strawberry: golden achenes + green crown of five leaves.
    ctx.fillStyle = '#ffe3a0';
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.6;
      const py = Math.sin(a) * r * 0.6 - r * 0.08;
      ctx.beginPath();
      ctx.ellipse(px, py, r * 0.05, r * 0.075, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#59b04a';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.translate(Math.cos(a) * r * 0.34, -r * 0.82 + Math.sin(a) * r * 0.1);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.12, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (stage === 2) {
    // Grape: plump shine dots + curling tendril.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const [fx, fy, s] of [
      [-0.4, -0.15, 0.09],
      [0.2, -0.35, 0.11],
      [0.5, 0.25, 0.09],
      [-0.15, 0.4, 0.08],
    ] as const) {
      ctx.beginPath();
      ctx.arc(fx * r, fy * r, s * r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5fa84e';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(r * 0.1, -r * 0.95);
    ctx.quadraticCurveTo(r * 0.4, -r * 1.05, r * 0.5, -r * 0.9);
    ctx.stroke();
  } else if (stage === 5) {
    // Apple: top dimple shading.
    ctx.strokeStyle = 'rgba(90,20,20,0.35)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.88, r * 0.3, r * 0.1, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (stage === 6) {
    // Pear: fine speckles.
    ctx.fillStyle = 'rgba(150,130,60,0.55)';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        Math.cos(a) * r * 0.65,
        Math.sin(a) * r * 0.65,
        Math.max(1, r * 0.025),
        0, Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (stage === 7) {
    // Peach: blush + crease.
    const blush = ctx.createRadialGradient(
      -r * 0.4, -r * 0.2, r * 0.1,
      -r * 0.4, -r * 0.2, r * 1.1,
    );
    blush.addColorStop(0, 'rgba(255,170,170,0.55)');
    blush.addColorStop(1, 'rgba(255,170,170,0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168,70,58,0.6)';
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.quadraticCurveTo(r * 0.1, 0, 0, r * 0.92);
    ctx.stroke();
  } else if (stage === 8) {
    // Pineapple: diamond crosshatch.
    ctx.strokeStyle = 'rgba(154,114,9,0.65)';
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.97, 0, Math.PI * 2);
    ctx.clip();
    for (let k = -4; k <= 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * r * 0.28 - r, -r);
      ctx.lineTo(k * r * 0.28 + r, r);
      ctx.moveTo(k * r * 0.28 + r, -r);
      ctx.lineTo(k * r * 0.28 - r, r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = pal.deep;
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.stroke();
  } else if (stage === 9) {
    // Melon: cream net pattern.
    ctx.strokeStyle = 'rgba(245,242,220,0.75)';
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.15, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = pal.deep;
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.stroke();
  } else if (stage === 10) {
    // Watermelon: wavy dark stripes.
    ctx.fillStyle = '#1f6b2e';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      const x = i * r * 0.34;
      ctx.moveTo(x - r * 0.09, -r);
      ctx.bezierCurveTo(x + r * 0.05, -r * 0.4, x - r * 0.05, r * 0.4, x, r);
      ctx.lineTo(x + r * 0.12, r);
      ctx.bezierCurveTo(x + r * 0.14, r * 0.4, x + r * 0.1, -r * 0.4, x + r * 0.05, -r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = pal.deep;
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.stroke();
  }

  // Top: stem / leaf / calyx.
  if (stage === 0) {
    stem(ctx, r, -0.3);
    leaf(ctx, r, r * 0.2, -r * 1.14);
  } else if (stage === 5) {
    ctx.strokeStyle = '#6b4630';
    ctx.lineWidth = Math.max(1.5, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.lineTo(r * 0.05, -r * 1.1);
    ctx.stroke();
    leaf(ctx, r, r * 0.28, -r * 1.05);
  } else if (stage === 1 || stage === 6 || stage === 10) {
    stem(ctx, r);
    leaf(ctx, r, r * 0.2, -r * 1.02);
  } else if (stage === 9) {
    // T-shaped stem.
    ctx.strokeStyle = '#6b4630';
    ctx.lineWidth = Math.max(1.5, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.92);
    ctx.lineTo(0, -r * 1.12);
    ctx.moveTo(-r * 0.12, -r * 1.12);
    ctx.lineTo(r * 0.12, -r * 1.12);
    ctx.stroke();
  } else if (stage === 2) {
    ctx.fillStyle = '#4a8a3d';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.9, r * 0.3, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 4) {
    // Persimmon: large four-lobed calyx.
    ctx.fillStyle = '#3f7d34';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.ellipse(
        Math.cos(a) * r * 0.36,
        -r * 0.88 + Math.sin(a) * r * 0.08,
        r * 0.3, r * 0.14, a, 0, Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, -r * 0.9, r * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = '#2f6330';
    ctx.fill();
  } else if (stage === 3) {
    ctx.fillStyle = PALETTES[3].mid;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.92, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTES[3].deep;
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.stroke();
    leaf(ctx, r, r * 0.28, -r * 1.02);
  } else if (stage === 7) {
    leaf(ctx, r, r * 0.28, -r * 0.95);
  }

  gloss(ctx, r);
  drawFace(ctx, r, faceMode, stage);
  if (faceMode === 'happy') sparkles(ctx, r);
  ctx.restore();
}

export interface MascotState {
  /** Blink while true. */
  blink: boolean;
  /** Squash `> ◡ <` moment right after a drop. */
  squeezed: boolean;
  /** 0..1 breathing phase (slow drift). */
  breath: number;
  /** -1..1 horizontal gaze (looks toward the drop lane). */
  gazeX: number;
  /** Excited while a fruit is falling. */
  excited: boolean;
  /** FEVER TIME! transformation: crown + star eyes + dance. */
  fever?: boolean;
  /** Dance phase 0..1 (fever only; drives the bounce). */
  dance?: number;
}

/**
 * Fluffy cloud-fairy dropper mascot. Drawn centered on origin, sized
 * relative to fruit radius `r`. Pure canvas, no images.
 */
export function drawCloudMascot(
  ctx: CanvasRenderingContext2D,
  r: number,
  s: MascotState,
): void {
  const w = r * 1.7;
  const h = r * 0.72;
  const fever = s.fever === true;
  const dance = fever ? (s.dance ?? 0) : 0;
  // Fever dance: bouncy puyo-puyo sway (two hops per cycle).
  const bob = fever
    ? -Math.abs(Math.sin(dance * Math.PI * 4)) * r * 0.22 + Math.sin(s.breath * Math.PI * 2) * r * 0.03
    : Math.sin(s.breath * Math.PI * 2) * r * 0.06;
  ctx.save();
  ctx.translate(0, bob);
  ctx.rotate(fever ? Math.sin(dance * Math.PI * 2) * 0.16 : 0);
  // Soft drop shadow.
  ctx.save();
  ctx.fillStyle = 'rgba(124,79,40,0.12)';
  ctx.beginPath();
  ctx.ellipse(0, h * 0.85, w * 0.85, h * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Fluffy cloud body: four overlapping puffs, white with warm outline.
  const puff = (x: number, y: number, rx: number, ry: number) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#f0dcb0';
  ctx.lineWidth = Math.max(1.5, r * 0.045);
  ctx.lineJoin = 'round';
  // Slight squash when squeezed.
  const sq = s.squeezed ? 0.78 : 1;
  ctx.save();
  ctx.scale(1 + (1 - sq) * 0.5, sq);
  puff(-w * 0.55, h * 0.1, w * 0.42, h * 0.55);
  puff(w * 0.55, h * 0.1, w * 0.42, h * 0.55);
  puff(0, h * 0.18, w * 0.78, h * 0.62);
  puff(-w * 0.28, -h * 0.18, w * 0.4, h * 0.55);
  puff(w * 0.28, -h * 0.18, w * 0.4, h * 0.55);
  puff(0, -h * 0.3, w * 0.42, h * 0.5);
  ctx.restore();

  // Rosy cheeks.
  ctx.fillStyle = 'rgba(255,145,175,0.85)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * w * 0.5, h * 0.18, w * 0.14, h * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Face: big round eyes with two catchlights, gaze follows the lane.
  const ey = -h * 0.02;
  const ex = w * 0.26;
  const eyeR = Math.max(2, r * 0.09) * (s.excited ? 1.15 : 1);
  ctx.lineWidth = Math.max(1.4, r * 0.05);
  ctx.strokeStyle = '#3a2a22';
  ctx.fillStyle = '#3a2a22';
  if (fever && !s.squeezed) {
    // Star-sparkle eyes while fever dances.
    for (const side of [-1, 1]) {
      const gx = side * ex + s.gazeX * eyeR * 0.5;
      ctx.fillStyle = '#e8a400';
      ctx.save();
      ctx.translate(gx, ey);
      ctx.scale(1, 1);
      ctx.beginPath();
      ctx.moveTo(0, -eyeR * 1.5);
      ctx.quadraticCurveTo(0, 0, eyeR * 1.5, 0);
      ctx.quadraticCurveTo(0, 0, 0, eyeR * 1.5);
      ctx.quadraticCurveTo(0, 0, -eyeR * 1.5, 0);
      ctx.quadraticCurveTo(0, 0, 0, -eyeR * 1.5);
      ctx.fill();
      ctx.fillStyle = '#fff6d6';
      ctx.beginPath();
      ctx.arc(eyeR * 0.35, -eyeR * 0.45, eyeR * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#3a2a22';
    }
    // Open happy mouth.
    ctx.beginPath();
    ctx.arc(0, h * 0.22, w * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8fa3';
    ctx.beginPath();
    ctx.arc(0, h * 0.24, w * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.squeezed) {
    // `> ◡ <` squeezed grin.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * ex - eyeR * 1.3, ey - eyeR);
      ctx.lineTo(side * ex + eyeR * 1.3, ey);
      ctx.lineTo(side * ex - eyeR * 1.3, ey + eyeR);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, h * 0.2, w * 0.1, 0, Math.PI);
    ctx.stroke();
  } else if (s.blink) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * ex - eyeR * 1.2, ey);
      ctx.lineTo(side * ex + eyeR * 1.2, ey);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, h * 0.16, w * 0.1, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else {
    for (const side of [-1, 1]) {
      const gx = side * ex + s.gazeX * eyeR * 0.5;
      ctx.beginPath();
      ctx.arc(gx, ey + (s.excited ? eyeR * 0.25 : 0), eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(gx + eyeR * 0.4, ey + (s.excited ? eyeR * 0.25 : 0) - eyeR * 0.4, eyeR * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx - eyeR * 0.3, ey + (s.excited ? eyeR * 0.25 : 0) + eyeR * 0.35, eyeR * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2a22';
    }
    if (s.excited) {
      ctx.beginPath();
      ctx.arc(0, h * 0.26, w * 0.08, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, h * 0.14, w * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }

  // Tiny mitts reaching down to cradle the fruit top (drawn last so
  // they overlap the held fruit: a guardian-from-above pose).
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#f0dcb0';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * w * 0.5, h * 0.72, w * 0.16, h * 0.22, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (fever) {
    // Golden mini crown + orbiting sparkles.
    const crownY = -h * 0.62;
    ctx.save();
    ctx.translate(0, crownY);
    ctx.rotate(Math.sin(dance * Math.PI * 2) * 0.12);
    const cw = w * 0.42;
    const chh = h * 0.42;
    const grad = ctx.createLinearGradient(0, -chh, 0, chh);
    grad.addColorStop(0, '#ffe9a8');
    grad.addColorStop(0.55, '#f5b301');
    grad.addColorStop(1, '#d48806');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#a86a00';
    ctx.lineWidth = Math.max(1.2, r * 0.04);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-cw, chh);
    ctx.lineTo(-cw, -chh * 0.4);
    ctx.lineTo(-cw * 0.45, chh * 0.1);
    ctx.lineTo(0, -chh);
    ctx.lineTo(cw * 0.45, chh * 0.1);
    ctx.lineTo(cw, -chh * 0.4);
    ctx.lineTo(cw, chh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crown jewels.
    ctx.fillStyle = '#ff5e8a';
    ctx.beginPath();
    ctx.arc(0, chh * 0.35, Math.max(1.5, r * 0.06), 0, Math.PI * 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#5ec8ff';
      ctx.beginPath();
      ctx.arc(side * cw * 0.55, chh * 0.35, Math.max(1.2, r * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Orbiting sparkle stars.
    ctx.fillStyle = '#ffd94d';
    for (let i = 0; i < 5; i++) {
      const a = dance * Math.PI * 2 + (i / 5) * Math.PI * 2;
      const ox = Math.cos(a) * w * 0.95;
      const oy = crownY + Math.sin(a) * h * 0.9;
      const tw = 1 + Math.sin(dance * Math.PI * 8 + i) * 0.4;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(tw, tw);
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.quadraticCurveTo(0, 0, 5, 0);
      ctx.quadraticCurveTo(0, 0, 0, 5);
      ctx.quadraticCurveTo(0, 0, -5, 0);
      ctx.quadraticCurveTo(0, 0, 0, -5);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

/** Draw a fruit into a full canvas element (previews / chart). */
export function renderFruitPreview(
  canvas: HTMLCanvasElement,
  stage: number,
  face: FaceMode = 'normal',
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = canvas.clientWidth || 48;
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  const r = (size / 2) * 0.8;
  drawFruit(ctx, stage, r, face);
  ctx.restore();
}
