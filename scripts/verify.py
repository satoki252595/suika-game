#!/usr/bin/env python3
"""Playwright verification for the Suika game (Stage 2).

Serves the production build with `vite preview` and captures six
screenshots into /tmp/suika-verify-screenshots/:
  01-login-desktop.png          1280x800  login screen
  02-login-mobile.png           390x844   mobile login screen
  03-game-desktop-start.png     1280x800  game start
  04-game-desktop-play.png      1280x800  drops + merges + live best
  05-game-desktop-gameover.png  1280x800  real game-over result screen
  06-game-mobile-play.png       390x844   mobile in-game
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path("/tmp/suika-verify-screenshots")
SHOTS.mkdir(parents=True, exist_ok=True)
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


def login(page):
    page.fill("#login-id", "aka")
    page.fill("#login-password", "aka")
    page.click("#login-form button[type=submit]")
    page.wait_for_selector("#game-screen:not([hidden])", timeout=5000)


def main():
    proc = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # ---- Desktop session ----
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            page.on("console", lambda m: (
                results["console_errors"].append(m.text)
                if m.type == "error" else None
            ))
            page.on("pageerror", lambda e: results["page_errors"].append(str(e)))

            page.goto(URL)
            page.wait_for_timeout(800)
            results["checks"]["auth_gate_blocks"] = bool(
                page.is_visible("#login-screen")
                and page.evaluate(
                    "() => document.getElementById('game-screen').hidden === true"
                )
            )
            page.keyboard.press(" ")
            page.wait_for_timeout(250)
            results["checks"]["auth_gate_no_drop"] = bool(page.evaluate(
                "() => document.getElementById('game-screen').hidden === true"
            ))
            page.screenshot(path=str(SHOTS / "01-login-desktop.png"))

            # Wrong password shows a Japanese error.
            page.fill("#login-id", "aka")
            page.fill("#login-password", "wrong")
            page.click("#login-form button[type=submit]")
            page.wait_for_timeout(500)
            err_text = page.text_content("#login-error")
            results["checks"]["wrong_password_error"] = bool(
                err_text and "正しくありません" in err_text
            )

            # Password visibility toggle.
            toggle_ok = page.evaluate(
                "() => { const pw = document.getElementById('login-password');"
                " document.getElementById('pw-toggle').click();"
                " const shown = pw.type === 'text';"
                " document.getElementById('pw-toggle').click();"
                " return shown && pw.type === 'password'; }"
            )
            results["checks"]["password_toggle"] = bool(toggle_ok)

            login(page)
            page.wait_for_timeout(900)
            results["checks"]["login_success"] = page.is_visible("#game-canvas")
            page.screenshot(path=str(SHOTS / "03-game-desktop-start.png"))

            # Drop several fruits to trigger merges.
            box = page.locator("#game-canvas").bounding_box()
            assert box is not None
            cx = box["x"] + box["width"] / 2
            cy = box["y"] + box["height"] * 0.15
            for i in range(12):
                x = cx + (70 if i % 2 == 0 else -70)
                page.mouse.move(x, cy)
                page.wait_for_timeout(110)
                page.mouse.down()
                page.mouse.up()
                page.wait_for_timeout(510)
            page.wait_for_timeout(1200)
            score = page.text_content("#score")
            live_best = page.text_content("#best")
            gold = page.evaluate(
                "() => document.getElementById('best-card')"
                ".classList.contains('new-record')"
            )
            stored_best = page.evaluate(
                "() => Number(localStorage.getItem('suika.best') || 0)"
            )
            results["checks"]["merges_scored"] = bool(
                score and score.isdigit() and int(score) > 0
            )
            results["checks"]["live_best_updated"] = bool(
                live_best and stored_best > 0 and gold is True
            )
            page.screenshot(path=str(SHOTS / "04-game-desktop-play.png"))

            # Restart button resets the run.
            page.click("#restart-btn")
            page.wait_for_timeout(400)
            results["checks"]["restart_resets"] = bool(
                page.text_content("#score") == "0"
            )

            # Force a real game over: pin a watermelon above the line.
            # The pin interval is tight and velocity is zeroed so the
            # body reads as settled for the overflow counter.
            page.evaluate(
                """() => new Promise((resolve) => {
                  const g = window.__suika().game;
                  const body = g.spawnFruit(10, 240, 100, performance.now(), false);
                  const pin = setInterval(() => {
                    body.position.x = 240; body.position.y = 100;
                    body.velocity.x = 0; body.velocity.y = 0;
                  }, 8);
                  setTimeout(() => { g.overflowMs = 2000; }, 1600);
                  setTimeout(() => { clearInterval(pin); resolve('done'); }, 6000);
                })"""
            )
            page.wait_for_selector(
                "#result-overlay:not([hidden])", timeout=10000
            )
            page.wait_for_timeout(400)
            results["checks"]["game_over_shown"] = page.is_visible("#result-overlay")
            page.screenshot(path=str(SHOTS / "05-game-desktop-gameover.png"))

            # Retry from the result screen.
            page.click("#retry-btn")
            page.wait_for_timeout(400)
            results["checks"]["retry_works"] = bool(page.evaluate(
                "() => document.getElementById('result-overlay').hidden === true"
            ))

            # Logout returns to the login screen and clears the session.
            page.click("#logout-btn")
            page.wait_for_timeout(500)
            results["checks"]["logout_clears_session"] = bool(
                page.is_visible("#login-screen")
                and page.evaluate(
                    "() => sessionStorage.getItem('suika.auth.session') === null"
                )
            )

            # ---- Mobile session ----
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
            m.goto(URL)
            m.wait_for_timeout(600)
            m.screenshot(path=str(SHOTS / "02-login-mobile.png"))
            login(m)
            m.wait_for_timeout(800)
            mbox = m.locator("#game-canvas").bounding_box()
            assert mbox is not None
            mcx = mbox["x"] + mbox["width"] / 2
            mcy = mbox["y"] + mbox["height"] * 0.18
            for i in range(5):
                x = mcx + (50 if i % 2 == 0 else -50)
                m.mouse.move(x, mcy)
                m.mouse.down()
                m.mouse.up()
                m.wait_for_timeout(520)
            m.wait_for_timeout(900)
            m.screenshot(path=str(SHOTS / "06-game-mobile-play.png"))
            results["checks"]["mobile_in_game"] = m.is_visible("#game-canvas")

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
