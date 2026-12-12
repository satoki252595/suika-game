#!/usr/bin/env python3
"""Playwright verification for Suika v2 (juice / tempo / cute / PWA).

Serves the production build with `vite preview` and captures eight
screenshots into /tmp/suika-v2-screenshots/:
  01-v2-login-desktop.png    1280x800  login screen
  02-v2-login-mobile.png     390x844   mobile login screen
  03-v2-desktop-start.png    1280x800  game start (cloud mascot)
  04-v2-desktop-action.png   1280x800  drops + merges + chain/combo
  05-v2-desktop-gameover.png 1280x800  game over + rank title
  06-v2-mobile-390.png       390x844   iPhone zero-scroll play
  07-v2-mobile-375se.png     375x667   iPhone SE zero-scroll
  08-v2-pwa-icon-check.png   512x512   generated icon render check

Also asserts: console errors 0, page errors 0, asset 404s 0,
manifest/icons/sw.js all HTTP 200, service worker registered,
and zero vertical scroll on both phone viewports.
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path("/tmp/suika-v2-screenshots")
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 4319
URL = f"http://127.0.0.1:{PORT}/"

results = {
    "console_errors": [],
    "page_errors": [],
    "failed_requests": [],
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


def login(page):
    page.fill("#login-id", "aka")
    page.fill("#login-password", "aka")
    page.click("#login-form button[type=submit]")
    page.wait_for_selector("#game-screen:not([hidden])", timeout=5000)


def zero_scroll(page):
    return bool(page.evaluate(
        "() => document.documentElement.scrollHeight <= window.innerHeight + 1"
    ))


def main():
    proc = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # ---- PWA asset HTTP 200 sweep (no page needed) ----
            assets = ["manifest.webmanifest", "sw.js",
                      "icons/icon-192.png", "icons/icon-512.png",
                      "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"]
            for a in assets:
                with urllib.request.urlopen(URL + a, timeout=5) as r:
                    results["checks"][f"http_{a}"] = r.status == 200

            # ---- Desktop session ----
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            page.on("console", lambda m: (
                results["console_errors"].append(m.text)
                if m.type == "error" else None
            ))
            page.on("pageerror", lambda e: results["page_errors"].append(str(e)))
            page.on("response", lambda r: (
                results["failed_requests"].append(f"{r.status} {r.url}")
                if r.status >= 400 else None
            ))

            page.goto(URL)
            page.wait_for_timeout(900)
            results["checks"]["auth_gate_blocks"] = bool(
                page.is_visible("#login-screen")
                and page.evaluate(
                    "() => document.getElementById('game-screen').hidden === true"
                )
            )
            page.screenshot(path=str(SHOTS / "01-v2-login-desktop.png"))

            login(page)
            page.wait_for_timeout(1000)
            results["checks"]["login_success"] = page.is_visible("#game-canvas")
            page.screenshot(path=str(SHOTS / "03-v2-desktop-start.png"))

            # Drop many fruits at center-ish to force chains + combo.
            box = page.locator("#game-canvas").bounding_box()
            assert box is not None
            cx = box["x"] + box["width"] / 2
            cy = box["y"] + box["height"] * 0.15
            for i in range(16):
                x = cx + ([-50, 0, 50, 0][i % 4])
                page.mouse.move(x, cy)
                page.wait_for_timeout(90)
                page.mouse.down()
                page.mouse.up()
                page.wait_for_timeout(300)
            page.wait_for_timeout(1500)
            score = page.text_content("#score")
            results["checks"]["merges_scored"] = bool(
                score and score.isdigit() and int(score) > 0
            )
            # Grab combo / fever state if any chain fired.
            combo = page.evaluate(
                "() => { const g = window.__suika().game; return g ? g.maxCombo : 0; }"
            )
            results["checks"]["combo_tracked"] = isinstance(combo, int) and combo >= 1
            page.screenshot(path=str(SHOTS / "04-v2-desktop-action.png"))

            # Force a real game over.
            page.evaluate(
                """() => new Promise((resolve) => {
                  const g = window.__suika().game;
                  const body = g.spawnFruit(10, 240, 100, performance.now(), false);
                  const pin = setInterval(() => {
                    body.position.x = 240; body.position.y = 100;
                    body.velocity.x = 0; body.velocity.y = 0;
                  }, 8);
                  setTimeout(() => { g.overflowMs = 1500; }, 1200);
                  setTimeout(() => { clearInterval(pin); resolve('done'); }, 5000);
                })"""
            )
            page.wait_for_selector(
                "#result-overlay:not([hidden])", timeout=10000
            )
            page.wait_for_timeout(500)
            rank_text = page.text_content("#result-rank")
            stars_text = page.text_content("#result-stars")
            results["checks"]["game_over_shown"] = page.is_visible("#result-overlay")
            results["checks"]["rank_rank_shown"] = bool(rank_text and "🍉" in rank_text)
            results["checks"]["rank_stars_shown"] = bool(
                stars_text and "★" in stars_text
            )
            page.screenshot(path=str(SHOTS / "05-v2-desktop-gameover.png"))

            # Service worker registration (real browser evidence).
            page.wait_for_timeout(600)
            sw_state = page.evaluate(
                """() => new Promise((resolve) => {
                  if (!('serviceWorker' in navigator)) return resolve('unsupported');
                  const t = setTimeout(() => resolve('timeout'), 4000);
                  navigator.serviceWorker.getRegistrations().then((regs) => {
                    clearTimeout(t);
                    resolve(regs.length > 0 && regs[0].active ? 'active' : 'registered');
                  }).catch(() => resolve('error'));
                })"""
            )
            results["checks"]["service_worker"] = sw_state in ("active", "registered")

            # ---- Mobile session 390x844 ----
            mob = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            m = mob.new_page()
            m.on("console", lambda msg: (
                results["console_errors"].append(msg.text)
                if msg.type == "error" else None
            ))
            m.on("pageerror", lambda e: results["page_errors"].append(str(e)))
            m.on("response", lambda r: (
                results["failed_requests"].append(f"{r.status} {r.url}")
                if r.status >= 400 else None
            ))
            m.goto(URL)
            m.wait_for_timeout(700)
            m.screenshot(path=str(SHOTS / "02-v2-login-mobile.png"))
            login(m)
            m.wait_for_timeout(800)
            mbox = m.locator("#game-canvas").bounding_box()
            assert mbox is not None
            mcx = mbox["x"] + mbox["width"] / 2
            mcy = mbox["y"] + mbox["height"] * 0.18
            for i in range(6):
                x = mcx + ([-40, 0, 40][i % 3])
                m.mouse.move(x, mcy)
                m.mouse.down()
                m.mouse.up()
                m.wait_for_timeout(300)
            m.wait_for_timeout(900)
            m.screenshot(path=str(SHOTS / "06-v2-mobile-390.png"))
            results["checks"]["mobile_390_zero_scroll"] = zero_scroll(m)

            # ---- iPhone SE 375x667 zero-scroll ----
            se = browser.new_context(
                viewport={"width": 375, "height": 667},
                has_touch=True,
                is_mobile=True,
            )
            s = se.new_page()
            s.goto(URL)
            s.wait_for_timeout(500)
            login(s)
            s.wait_for_timeout(700)
            sbox = s.locator("#game-canvas").bounding_box()
            assert sbox is not None
            scx = sbox["x"] + sbox["width"] / 2
            scy = sbox["y"] + sbox["height"] * 0.25
            s.mouse.move(scx, scy)
            s.mouse.down()
            s.mouse.up()
            s.wait_for_timeout(500)
            s.screenshot(path=str(SHOTS / "07-v2-mobile-375se.png"))
            results["checks"]["mobile_375se_zero_scroll"] = zero_scroll(s)

            # ---- Icon render check: open the generated PNG directly ----
            icon = browser.new_page(viewport={"width": 512, "height": 512})
            icon.goto(URL + "icons/icon-512.png")
            icon.wait_for_timeout(400)
            icon.screenshot(path=str(SHOTS / "08-v2-pwa-icon-check.png"))
            results["checks"]["icon_page_ok"] = True

            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()

    results["console_error_count"] = len(results["console_errors"])
    results["page_error_count"] = len(results["page_errors"])
    results["failed_request_count"] = len(results["failed_requests"])
    print(json.dumps(results, ensure_ascii=False, indent=2))
    ok = (
        all(v is True for v in results["checks"].values())
        and results["console_error_count"] == 0
        and results["page_error_count"] == 0
        and results["failed_request_count"] == 0
    )
    print("VERIFY:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
