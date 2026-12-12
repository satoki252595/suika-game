#!/usr/bin/env python3
"""Generate the cute watermelon PWA icons (PNG) with headless Chromium.

Screenshots a canvas element at each required size into public/icons/.
Run: python3 scripts/generate-icons.py
"""

from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

TEMPLATE = """<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:#fdf3d8}</style>
<canvas id="c" width="{size}" height="{size}" style="width:{size}px;height:{size}px;display:block"></canvas>
<script>
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const S = {size}, pad = {pad};
const cx = S / 2, cy = S / 2;
const bg = ctx.createRadialGradient(cx, cy - S*0.1, 0, cx, cy, S*0.7);
bg.addColorStop(0, '#fff9e6');
bg.addColorStop(1, '#f5dfa8');
ctx.fillStyle = bg;
ctx.fillRect(0, 0, S, S);
ctx.fillStyle = '#ffffff';
ctx.strokeStyle = '#f0dcb0';
ctx.lineWidth = S * 0.012;
for (const [ox, oy, rx, ry] of [[-0.42,0.05,0.3,0.2],[0.42,0.05,0.3,0.2],[0,0.12,0.55,0.28],[-0.18,-0.1,0.3,0.2],[0.18,-0.1,0.3,0.2],[0,-0.18,0.3,0.18]]) {
  ctx.beginPath();
  ctx.ellipse(cx + ox*S*0.5, cy + oy*S*0.5, rx*S*0.5, ry*S*0.5, 0, 0, Math.PI*2);
  ctx.fill(); ctx.stroke();
}
const R = (S / 2 - pad) * 0.82;
const g = ctx.createRadialGradient(cx - R*0.35, cy - R*0.42, R*0.15, cx, cy, R*1.05);
g.addColorStop(0, '#93e39e');
g.addColorStop(0.55, '#47b65a');
g.addColorStop(1, '#2f8a41');
ctx.fillStyle = g;
ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI*2); ctx.fill();
ctx.save();
ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI*2); ctx.clip();
ctx.fillStyle = '#1f6b2e';
for (let i = -2; i <= 2; i++) {
  ctx.beginPath();
  const x = cx + i * R * 0.34;
  ctx.moveTo(x - R*0.09, cy - R);
  ctx.bezierCurveTo(x + R*0.05, cy - R*0.4, x - R*0.05, cy + R*0.4, x, cy + R);
  ctx.lineTo(x + R*0.12, cy + R);
  ctx.bezierCurveTo(x + R*0.14, cy + R*0.4, x + R*0.1, cy - R*0.4, x + R*0.05, cy - R);
  ctx.closePath(); ctx.fill();
}
ctx.restore();
ctx.strokeStyle = '#1f652f';
ctx.lineWidth = S * 0.014;
ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI*2); ctx.stroke();
ctx.strokeStyle = '#7a5a33';
ctx.lineWidth = S * 0.02;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(cx, cy - R*0.95);
ctx.quadraticCurveTo(cx + R*0.15, cy - R*1.15, cx + R*0.24, cy - R*1.22);
ctx.stroke();
ctx.fillStyle = '#5fa84e';
ctx.save();
ctx.translate(cx + R*0.28, cy - R*1.1);
ctx.rotate(-0.45);
ctx.beginPath(); ctx.ellipse(R*0.2, 0, R*0.22, R*0.1, 0, 0, Math.PI*2); ctx.fill();
ctx.restore();
ctx.fillStyle = 'rgba(255,255,255,0.55)';
ctx.beginPath(); ctx.ellipse(cx - R*0.35, cy - R*0.42, R*0.2, R*0.11, -0.6, 0, Math.PI*2); ctx.fill();
ctx.fillStyle = 'rgba(255,130,130,0.55)';
for (const s of [-1, 1]) {
  ctx.beginPath();
  ctx.ellipse(cx + s*R*0.52, cy + R*0.28, R*0.12, R*0.085, 0, 0, Math.PI*2);
  ctx.fill();
}
ctx.fillStyle = '#3a2a22';
const eyeR = R * 0.1, ex = R * 0.32, ey = cy - R * 0.1;
for (const s of [-1, 1]) {
  ctx.beginPath(); ctx.arc(cx + s*ex, ey, eyeR, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx + s*ex + eyeR*0.38, ey - eyeR*0.38, eyeR*0.42, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + s*ex - eyeR*0.32, ey + eyeR*0.34, eyeR*0.2, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#3a2a22';
}
ctx.beginPath(); ctx.arc(cx, cy + R*0.28, R*0.24, 0, Math.PI);
ctx.fillStyle = '#7a3b2e'; ctx.fill();
ctx.beginPath(); ctx.ellipse(cx, cy + R*0.35, R*0.14, R*0.08, 0, 0, Math.PI*2);
ctx.fillStyle = '#ff8f8f'; ctx.fill();
</script>"""

TARGETS = [
    ("icon-192.png", 192, 10),
    ("icon-512.png", 512, 24),
    ("icon-maskable-512.png", 512, 72),
    ("apple-touch-icon.png", 180, 9),
]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fname, size, pad in TARGETS:
            page = browser.new_page(viewport={"width": size, "height": size})
            html = TEMPLATE.replace("{size}", str(size)).replace("{pad}", str(pad))
            page.set_content(html)
            page.wait_for_timeout(150)
            page.locator("#c").screenshot(path=str(OUT / fname))
            page.close()
            print("wrote", fname)
        browser.close()


if __name__ == "__main__":
    main()
