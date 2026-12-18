#!/usr/bin/env python3
"""用本机 Chrome + Playwright 给任意 URL 截图（支持多步骤 JS 脚本，用于视觉验收）。

用法: uv run --with playwright python shot.py <url> <out.png> [--wait 4000] [--size 1440x900]
       [--js "js..."] [--js "js2..."] [--js-wait 1200] [...] [--clip x,y,w,h]
"""
import argparse
import json
import sys

from playwright.sync_api import sync_playwright

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("out")
    ap.add_argument("--wait", type=int, default=4000)
    ap.add_argument("--size", default="1440x900")
    ap.add_argument("--js", action="append", default=[])
    ap.add_argument("--js-wait", type=int, default=1400)
    ap.add_argument("--clip", default="")
    ap.add_argument("--console", action="store_true")
    args = ap.parse_args()
    w, h = [int(v) for v in args.size.split("x")]
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True, args=[
            "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
            "--hide-scrollbars", "--mute-audio",
        ])
        page = browser.new_page(viewport={"width": w, "height": h})
        logs = []
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}"))
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
        page.goto(args.url, wait_until="load")
        page.wait_for_timeout(args.wait)
        for js in args.js:
            try:
                result = page.evaluate(js)
                if result is not None:
                    print("js ->", json.dumps(result, ensure_ascii=False)[:600])
            except Exception as exc:  # noqa: BLE001
                print("js error:", exc)
            page.wait_for_timeout(args.js_wait)
        kwargs = {}
        if args.clip:
            x, y, cw, ch = [int(v) for v in args.clip.split(",")]
            kwargs["clip"] = {"x": x, "y": y, "width": cw, "height": ch}
        page.screenshot(path=args.out, **kwargs)
        if args.console:
            for line in logs[-30:]:
                print(line)
        browser.close()


if __name__ == "__main__":
    main()
