#!/usr/bin/env python3
"""批量截取 lab 页面里的角色姿势：uv run --with playwright python gallery.py <role> <out_prefix> "idle:0.6,walk:0.25,thrust:0.45" [--view front] [--url http://localhost:5183/lab.html]"""
import sys
from PIL import Image
from playwright.sync_api import sync_playwright

role, prefix, spec = sys.argv[1], sys.argv[2], sys.argv[3]
view = "front"
cam = None
url = "http://localhost:5183/lab.html"
args = sys.argv[4:]
for i, a in enumerate(args):
    if a == "--view": view = args[i + 1]
    if a == "--url": url = args[i + 1]
    if a == "--cam": cam = args[i + 1]
poses = [p.split(":") for p in spec.split(",") if p]
shots = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless=True, args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width':900,'height':620})
    logs = []
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
    pg.goto(f"{url}?role={role}&view={view}")
    pg.wait_for_timeout(5000)
    if cam:
        cx, cy, cz = [float(v) for v in cam.split(',')]
        pg.evaluate("([x,y,z]) => window.__lab.cam(x,y,z)", [cx, cy, cz])
    for motion, t in poses:
        pg.evaluate("([m, t]) => { window.__lab.setMotion(m, Number(t)); }", [motion, t])
        pg.wait_for_timeout(350)
        name_part = prefix.rsplit("/", 1)[-1]
        path = f"/tmp/v2shots/{name_part}_{motion}.png"
        pg.screenshot(path=path, clip={'x': 150, 'y': 0, 'width': 600, 'height': 590})
        shots.append((motion, path))
    b.close()
cols = min(len(shots), 5)
rows = (len(shots) + cols - 1) // cols
W, H = 360, 354
sheet = Image.new('RGB', (cols * W, rows * H), (24, 30, 34))
for i, (name, path) in enumerate(shots):
    im = Image.open(path).convert('RGB').resize((W, H), Image.LANCZOS)
    sheet.paste(im, ((i % cols) * W, (i // cols) * H))
out = prefix + "_sheet.jpg"
sheet.save(out, quality=86)
print("saved", out, shots, logs[:3])
