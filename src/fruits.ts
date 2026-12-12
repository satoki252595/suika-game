// Hand-drawn fruit rendering on Canvas 2D (no images, no emoji).
// Every stage is drawn from gradients, gloss, stems, leaves, patterns,
// and faces so the whole set reads as one paper-craft illustration set.

export type FaceMode = 'normal' | 'blink' | 'happy' | 'worried';

interface Palette {
  light: string;
  mid: string;
  dark: string;
  deep: string;
}

const PALETTES: readonly Palette[] = [
  { light: '#ff9d9d', mid: '#e8394b', dark: '#b51f33', deep: '#8a1526' }, // cherry
  { light: '#ffb3a0', mid: '#f2554d', dark: '#c22f37', deep: '#8f1f26' }, // strawberry
  { light: '#c79bf2', mid: '#8b4fc4', dark: '#6435a0', deep: '#48246f' }, // grape
  { light: '#ffc46b', mid: '#f5941f', dark: '#c46a0e', deep: '#8f4c0a' }, // dekopon
  { light: '#ffab7a', mid: '#e8641b', dark: '#b84a0f', deep: '#84340b' }, // persimmon
  { light: '#ff8f8f', mid: '#e02b2b', dark: '#ab1b1b', deep: '#7c1212' }, // apple
  { light: '#f2f7b2', mid: '#cfe06b', dark: '#9db33f', deep: '#718229' }, // pear
  { light: '#ffc0b8', mid: '#f4846f', dark: '#d95f4e', deep: '#b04738' }, // peach
  { light: '#ffe27a', mid: '#f7c223', dark: '#cf9a0c', deep: '#9a7209' }, // pineapple
  { light: '#d8f2c0', mid: '#a8dc82', dark: '#7eb655', deep: '#5a8a3c' }, // melon
  { light: '#7bd88a', mid: '#2f9e44', dark: '#227a33', deep: '#185723' }, // watermelon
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
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.42, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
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

function drawFace(ctx: CanvasRenderingContext2D, r: number, mode: FaceMode): void {
  const ey = -r * 0.12;
  const ex = r * 0.3;
  const eyeR = Math.max(1.4, r * 0.07);
  ctx.save();
  ctx.lineWidth = Math.max(1.2, r * 0.05);
  ctx.strokeStyle = '#3a2a22';
  ctx.fillStyle = '#3a2a22';
  ctx.lineCap = 'round';
  if (mode === 'blink') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * ex - eyeR * 1.2, ey);
      ctx.lineTo(s * ex + eyeR * 1.2, ey);
      ctx.stroke();
    }
  } else if (mode === 'happy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey + eyeR * 0.4, eyeR * 1.05, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.28, r * 0.22, 0, Math.PI);
    ctx.fillStyle = '#7a3b2e';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8f8f';
    ctx.fill();
  } else if (mode === 'worried') {
    ctx.beginPath();
    ctx.moveTo(-ex - eyeR, ey - eyeR * 2.2);
    ctx.lineTo(-ex + eyeR * 0.6, ey - eyeR * 1.0);
    ctx.moveTo(ex + eyeR, ey - eyeR * 2.2);
    ctx.lineTo(ex - eyeR * 0.6, ey - eyeR * 1.0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.42);
    ctx.quadraticCurveTo(-r * 0.09, r * 0.34, 0, r * 0.42);
    ctx.quadraticCurveTo(r * 0.09, r * 0.5, r * 0.18, r * 0.42);
    ctx.stroke();
    ctx.fillStyle = '#8fd0ff';
    ctx.beginPath();
    ctx.ellipse(r * 0.72, -r * 0.32, r * 0.08, r * 0.12, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s * ex + eyeR * 0.3, ey - eyeR * 0.3, eyeR * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2a22';
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.26, r * 0.17, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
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
      ctx.translate(i * r * 0.22, -r * 0.95);
      ctx.rotate(i * 0.22);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 0.1, -r * 0.5);
      ctx.lineTo(0, -r * 0.62);
      ctx.lineTo(r * 0.1, -r * 0.5);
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
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.stroke();

  // Stage-specific pattern.
  if (stage === 1) {
    ctx.fillStyle = '#ffe3a0';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.62;
      const py = Math.sin(a) * r * 0.62 - r * 0.1;
      ctx.beginPath();
      ctx.ellipse(px, py, r * 0.045, r * 0.07, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#59b04a';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.88, r * 0.42, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 7) {
    ctx.strokeStyle = 'rgba(168,70,58,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.quadraticCurveTo(r * 0.08, 0, 0, r * 0.92);
    ctx.stroke();
  } else if (stage === 8) {
    ctx.strokeStyle = 'rgba(154,114,9,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.035);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.4) * r * 0.97, Math.sin(a - 0.4) * r * 0.97);
      ctx.lineTo(Math.cos(a + 0.4) * r * 0.97, Math.sin(a + 0.4) * r * 0.97);
      ctx.stroke();
    }
  } else if (stage === 9) {
    ctx.strokeStyle = 'rgba(90,138,60,0.5)';
    ctx.lineWidth = Math.max(1, r * 0.035);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.16, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (stage === 10) {
    ctx.fillStyle = '#1f6b2e';
    for (let i = -2; i <= 2; i++) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      const x = i * r * 0.34;
      ctx.moveTo(x - r * 0.08, -r);
      ctx.quadraticCurveTo(x - r * 0.04, 0, x - r * 0.08, r);
      ctx.quadraticCurveTo(x + r * 0.06, 0, x + r * 0.08, -r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Top: stem / leaf / calyx.
  if (stage === 0) {
    stem(ctx, r, -0.3);
    leaf(ctx, r, r * 0.18, -r * 1.12);
  } else if (stage === 1 || stage === 5 || stage === 6 || stage === 9 || stage === 10) {
    stem(ctx, r);
    leaf(ctx, r, r * 0.2, -r * 1.02);
  } else if (stage === 2 || stage === 4) {
    ctx.fillStyle = '#4a8a3d';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.9, r * 0.3, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (stage === 3) {
    ctx.fillStyle = PALETTES[3].mid;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.92, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTES[3].deep;
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.stroke();
    leaf(ctx, r, r * 0.25, -r * 1.0);
  } else if (stage === 7) {
    leaf(ctx, r, r * 0.28, -r * 0.95);
  }

  gloss(ctx, r);
  drawFace(ctx, r, faceMode);
  if (faceMode === 'happy') sparkles(ctx, r);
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
