"""Checks the packaged build (dist/): minified bundle runs, service worker precaches everything, game works offline.
Run:  python3 tools/build_dist.py && python3 tests/test_dist.py"""
import functools, http.server, json, pathlib, re, subprocess, sys, threading, os
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
fails = 0
def check(cond, msg):
    global fails
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond: fails += 1

subprocess.run([sys.executable, str(ROOT / "tools" / "build_dist.py")], check=True, capture_output=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(DIST)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/" % srv.server_address[1]

files = [p for p in DIST.rglob("*") if p.is_file()]
size = sum(p.stat().st_size for p in files)
check(not (DIST / "assets" / "master").exists() and not (DIST / "assets" / "animations").exists(), "dist leaves out source art (master/, animations/)")
check(size < 8e6, "dist is small enough to host anywhere (%.2f MB, %d files)" % (size / 1e6, len(files)))
bundle = next(DIST.glob("app.*.js")); html = (DIST / "index.html").read_text()
check(bundle.stat().st_size < 120_000 and "\n  " not in bundle.read_text()[:2000], "bundle is minified (%d KB)" % (bundle.stat().st_size // 1000))
check(html.count("<script src=") == 1 and "manifest.webmanifest" in html and "sw.js" in html, "index.html loads one bundle + manifest + service worker")
check(not re.search(r'src="(js|assets)/', html), "index.html has no leftover dev script tags")

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1000, "height": 640})
    errs = []; pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.goto(BASE + "?test=1"); pg.wait_for_timeout(2500)
    a = pg.evaluate("({f:__pixelWorld.PW.assets.failed,t:__pixelWorld.PW.assets.total,r:__pixelWorld.PW.assets.ready})")
    check(a["r"] and not a["f"] and a["t"] == 34, "minified bundle loads all 34 assets (%s)" % a)
    pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.wait_for_timeout(1500)
    sw = pg.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)")
    check(sw, "service worker is active")
    cached = pg.evaluate("caches.keys().then(async ks=>{const c=await caches.open(ks[0]);return {n:ks.length,files:(await c.keys()).length}})")
    check(cached["n"] == 1 and cached["files"] >= len(files), "one cache holding every file (%s of %d)" % (cached["files"], len(files)))
    pg.click("#btnNew"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    pg.evaluate("__pixelWorld.teleport(12,12)"); pg.keyboard.down("d"); pg.wait_for_timeout(400); pg.keyboard.up("d")
    check(pg.evaluate("__pixelWorld.player.x") > 12.2 and pg.evaluate("__pixelWorld.resources.length") == 23, "game runs from the minified bundle")
    # offline: new page in the same context, network cut
    ctx.set_offline(True)
    off = ctx.new_page(); oerr = []; off.on("pageerror", lambda e: oerr.append(str(e)))
    off.goto(BASE + "?test=1"); off.wait_for_timeout(2500)
    a = off.evaluate("({f:__pixelWorld.PW.assets.failed.length,r:__pixelWorld.PW.assets.ready,d:__pixelWorld.PW.assets.done})")
    check(a["r"] and a["f"] == 0 and a["d"] == 34, "OFFLINE reload: every asset comes from the cache (%s)" % a)
    off.click("#btnContinue"); off.wait_for_timeout(300)
    check(off.evaluate("__pixelWorld.game.started") and not oerr, "OFFLINE: Continue restores the autosave, no errors")
    ctx.set_offline(False)
    check(not errs, "no console errors online %s" % errs[:2])
    b.close()
srv.shutdown()
print("---- %d failure(s)" % fails)
sys.exit(fails)
