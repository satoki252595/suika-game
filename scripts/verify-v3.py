#!/usr/bin/env python3
"""Playwright verification for Suika v3 (fever + 2-track BGM).

Serves the production build with `vite preview` and captures:
  01-v3-desktop-normal.png   1280x800  normal play (fever gauge, BGM/SE buttons)
  02-v3-desktop-fever.png    1280x800  FEVER TIME! (ribbon, crown, festival)
  03-v3-mobile-390-fever.png 390x844   mobile fever (zero scroll)
  04-v3-mobile-375se.png     375x667   iPhone SE (zero scroll)

Checks: HTTP 200, console errors 0, page errors 0, same-origin
failed requests 0, service worker active, aka/aka login + logout,
fever gauge / BGM state transitions, zero scroll on mobile.
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path("/tmp/suika-v3-screenshots")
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
        " && document.body.scrollHeight <= window.innerHeight + 1"
    ))


def start_fever(page):
    page.evaluate("() => window.__suika().game.debugStartFever()")
    # Let the festival blend ease in and confetti fly.
    page.wait_for_timeout(1500)


def wire(page):
    page.on("console", lambda msg: (
        results["console_errors"].append(msg.text)
        if msg.type == "error" else None
    ))
    page.on("pageerror", lambda e: results["page_errors"].append(str(e)))
    page.on("response", lambda r: (
        results["failed_requests"].append(f"{r.status} {r.url}")
        if r.status >= 400 and r.url.startswith(URL) else None
    ))


def main():
    proc = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # ---- Desktop session 1280x800 ----
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            wire(page)
            page.goto(URL)
            page.wait_for_timeout(700)
            results["checks"]["auth_gate_blocks"] = bool(
                page.is_visible("#login-screen")
                and page.evaluate(
                    "() => document.getElementById('game-screen').hidden === true"
                )
            )

            login(page)
            page.wait_for_timeout(900)

            # Normal play UI: fever gauge + split BGM/SE buttons.
            results["checks"]["bgm_se_buttons"] = bool(
                page.is_visible("#bgm-btn") and page.is_visible("#se-btn")
                and page.text_content("#bgm-btn") == "BGM ON"
                and page.text_content("#se-btn") == "SE ON"
            )
            # Drop a few fruits (natural gauge accumulation).
            box = page.locator("#game-canvas").bounding_box()
            assert box is not None
            cx = box["x"] + box["width"] / 2
            cy = box["y"] + box["height"] * 0.15
            for i in range(6):
                x = cx + (60 if i % 2 == 0 else -60)
                page.mouse.move(x, cy)
                page.wait_for_timeout(110)
                page.mouse.down()
                page.mouse.up()
                page.wait_for_timeout(500)
            page.wait_for_timeout(700)
            # Gauge track is visible; fill renders (width may be 0% with
            # no merges yet, so check its height, not its visibility).
            results["checks"]["fever_gauge_visible"] = bool(
                page.is_visible("#fever-gauge")
                and page.evaluate(
                    "() => document.getElementById('fever-fill')"
                    ".getBoundingClientRect().height > 0"
                )
            )
            bgm_state = page.evaluate("() => window.__suika().bgm.state")
            results["checks"]["bgm_normal_state"] = bgm_state == "normal"
            page.screenshot(path=str(SHOTS / "01-v3-desktop-normal.png"))

            # FEVER TIME! via the debug hook (no cheat UI).
            start_fever(page)
            fever_state = page.evaluate(
                "() => { const g = window.__suika().game;"
                " return { live: g.isFeverTimeActive(performance.now()),"
                " pct: g.feverGaugePct(performance.now()) }; }"
            )
            results["checks"]["fever_active"] = bool(
                fever_state["live"] is True and fever_state["pct"] > 60
            )
            results["checks"]["fever_banner_visible"] = bool(
                page.is_visible("#fever-banner")
            )
            results["checks"]["body_fever_class"] = bool(page.evaluate(
                "() => document.body.classList.contains('fever-active')"
            ))
            # Drop one more fruit while fever runs (confetti + particles).
            page.mouse.move(cx, cy)
            page.mouse.down()
            page.mouse.up()
            page.wait_for_timeout(700)
            bgm_fever = page.evaluate("() => window.__suika().bgm.state")
            results["checks"]["bgm_fever_state"] = bgm_fever == "fever"
            page.screenshot(path=str(SHOTS / "02-v3-desktop-fever.png"))

            # Pinch -> fever BGM (after fever ends).
            page.wait_for_timeout(11000)
            still_live = page.evaluate(
                "() => window.__suika().game.isFeverTimeActive(performance.now())"
            )
            results["checks"]["fever_expires"] = still_live is False
            fin = page.text_content("#fever-finish-banner")
            results["checks"]["fever_finish_banner"] = bool(
                fin and "FEVER FINISH!" in fin
            )
            back_normal = page.evaluate("() => window.__suika().bgm.state")
            results["checks"]["bgm_back_to_normal"] = back_normal == "normal"

            # BGM mute toggle persists.
            page.click("#bgm-btn")
            page.wait_for_timeout(300)
            results["checks"]["bgm_mute_toggle"] = bool(
                page.text_content("#bgm-btn") == "BGM OFF"
                and page.evaluate("() => localStorage.getItem('suika.bgm.muted')") == "1"
            )
            page.click("#bgm-btn")
            page.wait_for_timeout(300)
            # SE mute toggles independently.
            page.click("#se-btn")
            page.wait_for_timeout(300)
            results["checks"]["se_mute_independent"] = bool(
                page.text_content("#se-btn") == "SE OFF"
                and page.evaluate("() => localStorage.getItem('suika.se.muted')") == "1"
                and page.evaluate("() => localStorage.getItem('suika.bgm.muted')") == "0"
            )
            page.click("#se-btn")
            page.wait_for_timeout(200)

            # Restart + logout are normal.
            page.click("#restart-btn")
            page.wait_for_timeout(400)
            results["checks"]["restart_resets"] = bool(
                page.text_content("#score") == "0"
            )
            page.click("#logout-btn")
            page.wait_for_timeout(500)
            results["checks"]["logout_clears_session"] = bool(
                page.is_visible("#login-screen")
                and page.evaluate(
                    "() => sessionStorage.getItem('suika.auth.session') === null"
                )
            )
            results["checks"]["bgm_stopped_after_logout"] = bool(
                page.evaluate("() => window.__suika().bgm.state") == "stopped"
            )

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

            # ---- Mobile 390x844 (fever) ----
            mob = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            m = mob.new_page()
            wire(m)
            m.goto(URL)
            m.wait_for_timeout(700)
            login(m)
            m.wait_for_timeout(800)
            results["checks"]["mobile_hud_gauge"] = bool(
                m.is_visible("#m-fever-gauge") and m.is_visible("#m-bgm-btn")
            )
            start_fever(m)
            m.wait_for_timeout(600)
            results["checks"]["mobile_fever_banner"] = bool(
                m.is_visible("#fever-banner")
            )
            results["checks"]["mobile_390_zero_scroll"] = zero_scroll(m)
            m.screenshot(path=str(SHOTS / "03-v3-mobile-390-fever.png"))

            # ---- iPhone SE 375x667 (zero scroll) ----
            se = browser.new_context(
                viewport={"width": 375, "height": 667},
                has_touch=True,
                is_mobile=True,
            )
            s = se.new_page()
            wire(s)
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
            results["checks"]["mobile_375se_zero_scroll"] = zero_scroll(s)
            results["checks"]["hud_fits_se"] = bool(s.evaluate(
                "() => { const el = document.querySelector('.mobile-hud');"
                " return el.getBoundingClientRect().height < 180; }"
            ))
            s.screenshot(path=str(SHOTS / "04-v3-mobile-375se.png"))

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
