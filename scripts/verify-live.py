#!/usr/bin/env python3
"""Production verification for Suika v2 on GitHub Pages.

Checks the live URL end to end and saves screenshots to
/tmp/suika-v2-screenshots/:
  live-desktop-start.png   1280x800  mascot face + garland
  live-desktop-action.png  1280x800  merges + juice
  live-mobile-390.png      390x844   zero scroll + clamped puni
  live-icon-512.png        512x512   refreshed pink-cheek icon
"""

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "https://satoki252595.github.io/suika-game/"
SHOTS = Path("/tmp/suika-v2-screenshots")
SHOTS.mkdir(parents=True, exist_ok=True)

results = {"console_errors": [], "page_errors": [], "failed_requests": [], "checks": {}}


def login(page):
    page.fill("#login-id", "aka")
    page.fill("#login-password", "aka")
    page.click("#login-form button[type=submit]")
    page.wait_for_selector("#game-screen:not([hidden])", timeout=8000)


def zero_scroll(page):
    return bool(page.evaluate(
        "() => document.documentElement.scrollHeight <= window.innerHeight + 1"
    ))


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        page.on("console", lambda m: (
            results["console_errors"].append(m.text) if m.type == "error" else None
        ))
        page.on("pageerror", lambda e: results["page_errors"].append(str(e)))
        page.on("response", lambda r: (
            results["failed_requests"].append(f"{r.status} {r.url}")
            if r.status >= 400 else None
        ))
        resp = page.goto(URL)
        page.wait_for_timeout(1200)
        results["checks"]["http_200"] = (resp.status == 200)

        # Auth gate: locked before login, wrong password rejected.
        results["checks"]["auth_gate_blocks"] = bool(
            page.is_visible("#login-screen")
            and page.evaluate(
                "() => document.getElementById('game-screen').hidden === true"
            )
        )
        page.fill("#login-id", "aka")
        page.fill("#login-password", "wrong")
        page.click("#login-form button[type=submit]")
        page.wait_for_timeout(500)
        results["checks"]["wrong_password_rejected"] = bool(page.evaluate(
            "() => document.getElementById('game-screen').hidden === true"
        ))
        login(page)
        page.wait_for_timeout(1000)
        page.screenshot(path=str(SHOTS / "live-desktop-start.png"))

        # PWA: manifest fetch + SW active.
        manifest_ok = page.evaluate(
            """() => fetch('./manifest.webmanifest').then((r) => r.json())
                 .then((m) => m.name === 'スイカゲーム' && m.scope === './')
                 .catch(() => false)"""
        )
        results["checks"]["manifest_ok"] = bool(manifest_ok)
        icons_ok = page.evaluate(
            """() => Promise.all(
                  ['./icons/icon-192.png', './icons/icon-512.png',
                   './icons/icon-maskable-512.png', './icons/apple-touch-icon.png']
                  .map((u) => fetch(u).then((r) => r.ok).catch(() => false))
                ).then((rs) => rs.every(Boolean))"""
        )
        results["checks"]["icons_ok"] = bool(icons_ok)
        sw_state = page.evaluate(
            """() => new Promise((resolve) => {
                  if (!('serviceWorker' in navigator)) return resolve('unsupported');
                  const t = setTimeout(() => resolve('timeout'), 6000);
                  navigator.serviceWorker.getRegistrations().then((regs) => {
                    clearTimeout(t);
                    resolve(regs.length > 0 && regs[0].active ? 'active' : 'registered');
                  }).catch(() => resolve('error'));
                })"""
        )
        results["checks"]["service_worker"] = sw_state in ("active", "registered")

        # Drops + merges + score.
        box = page.locator("#game-canvas").bounding_box()
        assert box is not None
        cx = box["x"] + box["width"] / 2
        cy = box["y"] + box["height"] * 0.15
        for i in range(14):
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
        page.screenshot(path=str(SHOTS / "live-desktop-action.png"))

        # Logout returns to the gate.
        page.click("#logout-btn")
        page.wait_for_timeout(500)
        results["checks"]["logout_returns"] = bool(
            page.is_visible("#login-screen")
            and page.evaluate(
                "() => sessionStorage.getItem('suika.auth.session') === null"
            )
        )

        # Mobile 390 zero scroll.
        mob = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
        )
        m = mob.new_page()
        m.on("console", lambda msg: (
            results["console_errors"].append(msg.text) if msg.type == "error" else None
        ))
        m.on("pageerror", lambda e: results["page_errors"].append(str(e)))
        m.on("response", lambda r: (
            results["failed_requests"].append(f"{r.status} {r.url}")
            if r.status >= 400 else None
        ))
        m.goto(URL)
        m.wait_for_timeout(700)
        login(m)
        m.wait_for_timeout(700)
        mbox = m.locator("#game-canvas").bounding_box()
        assert mbox is not None
        mcx = mbox["x"] + mbox["width"] / 2
        mcy = mbox["y"] + mbox["height"] * 0.18
        for i in range(5):
            m.mouse.move(mcx + ([-40, 0, 40][i % 3]), mcy)
            m.mouse.down()
            m.mouse.up()
            m.wait_for_timeout(300)
        m.wait_for_timeout(900)
        m.screenshot(path=str(SHOTS / "live-mobile-390.png"))
        results["checks"]["mobile_390_zero_scroll"] = zero_scroll(m)

        # iPhone SE zero scroll.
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
        results["checks"]["mobile_375se_zero_scroll"] = zero_scroll(s)

        # Live icon screenshot.
        icon = browser.new_page(viewport={"width": 512, "height": 512})
        icon.goto(URL + "icons/icon-512.png")
        icon.wait_for_timeout(400)
        icon.screenshot(path=str(SHOTS / "live-icon-512.png"))

        browser.close()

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
