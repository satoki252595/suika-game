// Hand-drawn fruit rendering on Canvas 2D (no images, no emoji).
// Every stage carries signature details (crown leaves, net pattern,
// stripes, dimple, blossom end...) so all eleven read at a glance,
// while the physics body stays a smooth circle.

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
  ctx.fillStyle = 'rgba(255,130,130,0.5)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 0.52, r * 0.22, r * 0.13, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFace(ctx: CanvasRenderingContext2D, r: number, mode: FaceMode): void {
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
  } else if (mode === 'happy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey + eyeR * 0.4, eyeR * 1.1, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.3, r * 0.24, 0, Math.PI);
    ctx.fillStyle = '#7a3b2e';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, r * 0.37, r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8f8f';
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
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s * ex + eyeR * 0.35, ey - eyeR * 0.35, eyeR * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s * ex - eyeR * 0.3, ey + eyeR * 0.3, eyeR * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2a22';
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.28, r * 0.19, 0.15 * Math.PI, 0.85 * Math.PI);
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
