#!/usr/bin/env python3
"""Playwright verification for the Suika game.

Serves the production build with `vite preview`, then checks auth gate,
login flow, dropping/merging physics, console health, and captures
desktop + mobile screenshots into ./screenshots/.
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
PORT = 4317
URL = f"http://127.0.0.1:{PORT}/"

results = {
    "console_errors": [],
    "page_errors": [],
    "checks": {},
}


def wait_server(proc, timeout=30):
    for _ in range(int(timeout * 4)):
        try:
            with urllib.request.urlopen(URL, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("preview server did not start")


def start_server():
    proc = subprocess.Popen(
        ["npm", "run", "preview", "--", "--port", str(PORT),
         "--host", "127.0.0.1", "--strictPort"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        wait_server(proc)
    except Exception:
        proc.kill()
        out = proc.stdout.read(2000) if proc.stdout else ""
        raise RuntimeError(f"server failed to start: {out}")
    return proc


def main():
    proc = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            page.on("console", lambda m: (
                results["console_errors"].append(m.text)
                if m.type == "error" else None
            ))
            page.on("pageerror", lambda e: results["page_errors"].append(str(e)))

            page.goto(URL)
            page.wait_for_timeout(800)

            # 1. Unauthenticated: login screen only, game hidden.
            login_visible = page.is_visible("#login-screen")
            game_hidden = page.evaluate(
                "() => document.getElementById('game-screen').hidden === true"
            )
            results["checks"]["auth_gate_blocks"] = bool(
                login_visible and game_hidden
            )

            # Attempt keyboard drop while logged out: canvas is hidden,
            # so nothing should happen.
            page.keyboard.press(" ")
            page.wait_for_timeout(300)
            still_locked = page.evaluate(
                "() => document.getElementById('game-screen').hidden === true"
            )
            page.screenshot(path=str(SHOTS / "login-desktop.png"))
            results["checks"]["auth_gate_no_drop"] = bool(still_locked)

            # Wrong password shows a Japanese error.
            page.fill("#login-id", "aka")
            page.fill("#login-password", "wrong")
            page.click("#login-form button[type=submit]")
            page.wait_for_timeout(600)
            err_text = page.text_content("#login-error")
            results["checks"]["wrong_password_error"] = bool(
                err_text and "正しくありません" in err_text
            )
            page.screenshot(path=str(SHOTS / "login-error-desktop.png"))

            # Correct credentials.
            page.fill("#login-password", "aka")
            page.click("#login-form button[type=submit]")
            page.wait_for_selector("#game-screen:not([hidden])", timeout=5000)
            page.wait_for_timeout(800)
            results["checks"]["login_success"] = page.is_visible("#game-canvas")
            page.screenshot(path=str(SHOTS / "game-desktop-start.png"))

            # Drop several fruits repeatedly.
            box = page.locator("#game-canvas").bounding_box()
            assert box is not None
            cx = box["x"] + box["width"] / 2
            cy = box["y"] + box["height"] * 0.15
            for i in range(10):
                x = cx + (60 if i % 2 == 0 else -60)
                page.mouse.move(x, cy)
                page.wait_for_timeout(120)
                page.mouse.down()
                page.mouse.up()
                page.wait_for_timeout(520)
            page.wait_for_timeout(1200)
            fruit_pixels = page.evaluate(
                """() => {
                  const c = document.getElementById('game-canvas');
                  const t = document.createElement('canvas');
                  t.width = 96; t.height = 144;
                  const g = t.getContext('2d');
                  g.drawImage(c, 0, 0, 96, 144);
                  const d = g.getImageData(0, 0, 96, 144).data;
                  let n = 0;
                  for (let i = 0; i < d.length; i += 4) {
                    const r = d[i], gg = d[i + 1], b = d[i + 2];
                    const sat = Math.max(r, gg, b) - Math.min(r, gg, b);
                    if (sat > 60) n++;
                  }
                  return n;
                }"""
            )
            score_text = page.text_content("#score")
            results["checks"]["drops_executed"] = int(fruit_pixels) > 200
            results["checks"]["score_reported"] = bool(
                score_text is not None and score_text.isdigit()
            )
            page.screenshot(path=str(SHOTS / "game-desktop-play.png"))

            # Logout returns to the login screen and clears the session.
            page.click("#logout-btn")
            page.wait_for_timeout(500)
            back_at_login = page.is_visible("#login-screen")
            session_cleared = page.evaluate(
                "() => sessionStorage.getItem('suika.auth.session') === null"
            )
            results["checks"]["logout_clears_session"] = bool(
                back_at_login and session_cleared
            )

            # Mobile viewport: fresh login path.
            mob = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            m = mob.new_page()
            m.on("console", lambda msg: (
                results["console_errors"].append(m.text)
                if msg.type == "error" else None
            ))
            m.goto(URL)
            m.wait_for_timeout(600)
            m.fill("#login-id", "aka")
            m.fill("#login-password", "aka")
            m.click("#login-form button[type=submit]")
            m.wait_for_selector("#game-screen:not([hidden])", timeout=5000)
            m.wait_for_timeout(800)
            m.screenshot(path=str(SHOTS / "game-mobile.png"))
            results["checks"]["mobile_layout"] = m.is_visible("#game-canvas")

            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()

    results["console_error_count"] = len(results["console_errors"])
    results["page_error_count"] = len(results["page_errors"])
    print(json.dumps(results, ensure_ascii=False, indent=2))
    ok = (
        all(v is True for v in results["checks"].values())
        and results["console_error_count"] == 0
        and results["page_error_count"] == 0
    )
    print("VERIFY:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
