"""Browser checks for the P3 build. Needs: pip install playwright && playwright install chromium
Run: python3 tests/test_p2.py   (exit code = number of failed checks)"""
import json, os, sys, time, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").as_uri() + "?test=1"
SHOTS = pathlib.Path(os.environ.get("SHOTS", "/tmp"))
fails = 0

def check(cond, msg):
    global fails
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond: fails += 1

def make_file(pg, data, tamper=None, path="/tmp/pw_test_save.json"):
    """Build a save file with a VALID checksum (or tamper afterwards)."""
    text = pg.evaluate("d => __pixelWorld.pack(d)", data)
    obj = json.loads(text)
    if tamper: tamper(obj)
    pathlib.Path(path).write_text(json.dumps(obj))
    return path

def toast(pg): return pg.inner_text("#toast")
def state(pg): return pg.evaluate("""() => ({x:__pixelWorld.player.x,y:__pixelWorld.player.y,inv:{...__pixelWorld.player.inventory},
  name:__pixelWorld.game.profile.name,shirt:__pixelWorld.game.profile.shirt,started:__pixelWorld.game.started})""")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 900, "height": 560}, accept_downloads=True)
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(URL); pg.wait_for_timeout(400)

    # --- title / character creation
    check(pg.is_visible("#title"), "title screen shows on load")
    check(pg.is_hidden("#btnContinue"), "no Continue button without an autosave")
    pg.screenshot(path=str(SHOTS / "p3_title.png"))
    pg.click("#btnNew"); check(pg.is_visible("#nameIn"), "New Game opens character creation")
    pg.click("#swatches button:nth-child(2)")
    check(pg.inner_text("#shirtName") == "Green", "shirt colour can be chosen")
    pg.fill("#nameIn", "Lan <b>x</b>Anh")
    pg.screenshot(path=str(SHOTS / "p3_create.png"))
    pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
    s = state(pg)
    check(s["started"] and pg.is_hidden("#title"), "Enter starts the game")
    check(s["name"] == "Lan bxAnh"[:16] or "<" not in s["name"], "name is stripped of < > characters (%r)" % s["name"])
    check(s["shirt"] == 1, "chosen shirt is stored")

    # --- movement is screen-space (right = right on screen)
    pg.evaluate("__pixelWorld.teleport(12,12)")
    def screen_delta(key):
        x0, y0 = pg.evaluate("[__pixelWorld.player.x,__pixelWorld.player.y]")
        pg.keyboard.down(key); pg.wait_for_timeout(500); pg.keyboard.up(key)
        x1, y1 = pg.evaluate("[__pixelWorld.player.x,__pixelWorld.player.y]")
        dx, dy = x1 - x0, y1 - y0
        return (dx - dy) * 32, (dx + dy) * 16
    sx, sy = screen_delta("d")
    check(sx > 20 and abs(sy) < 0.2 * abs(sx), "D moves straight right on screen (dx=%.1f dy=%.1f)" % (sx, sy))
    sx, sy = screen_delta("s")
    check(sy > 10 and abs(sx) < 0.2 * abs(sy), "S moves straight down on screen (dx=%.1f dy=%.1f)" % (sx, sy))

    # --- gathering updates inventory + stats and marks progress as unsaved
    bush = pg.evaluate("(()=>{const r=__pixelWorld.resources.findIndex(r=>r.kind==='bush');return r})()")
    bx, by = pg.evaluate("i=>[__pixelWorld.resources[i].x,__pixelWorld.resources[i].y]", bush)
    pg.evaluate("([x,y])=>__pixelWorld.teleport(x-0.5,y)", [bx, by]); pg.wait_for_timeout(150)
    pg.keyboard.press("e"); pg.wait_for_timeout(1400)
    check(state(pg)["inv"].get("berries") == 1, "gathering a bush gives 1 berries")
    check(pg.evaluate("__pixelWorld.game.changed"), "gathering marks progress as not yet saved to a file")
    pg.wait_for_timeout(700)  # the HUD text refreshes twice a second
    check("unsaved progress" in pg.inner_text("#debug"), "HUD shows 'unsaved progress'")

    # --- menu pauses the game and Esc toggles it
    pg.keyboard.press("Escape"); check(pg.is_visible("#menu"), "Esc opens the menu")
    px = pg.evaluate("__pixelWorld.player.x")
    pg.keyboard.down("d"); pg.wait_for_timeout(300); pg.keyboard.up("d")
    check(abs(pg.evaluate("__pixelWorld.player.x") - px) < 1e-9, "game is paused while the menu is open")
    pg.screenshot(path=str(SHOTS / "p3_menu.png"))

    # --- export file
    with pg.expect_download() as dl:
        pg.click("#btnSaveFile")
    d = dl.value
    save_path = "/tmp/pw_export.json"; d.save_as(save_path)
    check(d.suggested_filename.startswith("pixelworld-lan") and d.suggested_filename.endswith(".json"), "download file name: %s" % d.suggested_filename)
    obj = json.loads(pathlib.Path(save_path).read_text())
    check(obj["format"] == "pixel-world-save" and obj["data"]["version"] == 3, "file has format + version 3 (P4 save format)")
    check(obj["data"]["inventory"] == {"berries": 1}, "file contains the inventory")
    check(obj["checksum"] == pg.evaluate("s=>__pixelWorld.checksum(s)", json.dumps(obj["data"], separators=(",", ":"))), "checksum matches the data")
    check(len(obj["data"]["world"]["resources"]) == 23, "file stores state of all 23 resources (20 P3 + 3 crystal)")
    check(not pg.evaluate("__pixelWorld.game.changed"), "saving to a file clears 'unsaved progress'")
    pg.keyboard.press("Escape"); check(pg.is_hidden("#menu"), "Esc closes the menu")

    # --- import: roundtrip restores state
    pg.evaluate("__pixelWorld.teleport(5,5)")
    pg.evaluate("__pixelWorld.player.inventory.wood=7")
    pg.keyboard.press("Escape"); pg.set_input_files("#fileIn", save_path); pg.wait_for_timeout(300)
    s = state(pg)
    check(s["inv"] == {"berries": 1}, "import restores inventory (%s)" % s["inv"])
    check(abs(s["x"] - obj["data"]["player"]["x"]) < 0.01, "import restores position")
    check(pg.is_hidden("#menu"), "menu closes after importing")

    # --- tamper / invalid files are rejected and leave the game untouched
    def bad(name, tamper=None, raw=None, expect="", data=None):
        path = "/tmp/pw_bad.json"
        if raw is not None: pathlib.Path(path).write_text(raw)
        else: make_file(pg, data or json.loads(pathlib.Path(save_path).read_text())["data"], tamper, path)
        before = state(pg)
        pg.set_input_files("#fileIn", path); pg.wait_for_timeout(250)
        check(state(pg) == before and expect.lower() in toast(pg).lower(), "%s rejected (%s)" % (name, toast(pg)[:60]))
    bad("edited inventory", lambda o: o["data"]["inventory"].update(wood=999), expect="checksum")
    bad("garbage text", raw="hello world", expect="valid save")
    bad("wrong format", raw=json.dumps({"hello": 1}), expect="not a pixel world")
    good = json.loads(pathlib.Path(save_path).read_text())["data"]
    bad("newer version", data={**good, "version": 99}, expect="newer version")
    bad("old version", data={**good, "version": 1}, expect="old version")

    # --- sanitising hostile-but-valid-checksum data
    evil = {**good, "inventory": {"wood": -5, "stone": "9", "berries": 2.9, "hack": 99999},
            "player": {"x": 9999, "y": "nope", "face": "<script>"}, "profile": {"name": "  A\u0000B" + "z" * 40, "shirt": 77},
            "stats": {"playSeconds": -3, "gathered": {"wood": 1e30}},
            "world": {"seed": good["world"]["seed"], "resources": [{"kind": "tree", "charges": 99, "respawn": -1}] + good["world"]["resources"][1:]}}
    path = make_file(pg, evil, path="/tmp/pw_evil.json")
    pg.set_input_files("#fileIn", path); pg.wait_for_timeout(300)
    s = state(pg)
    check(s["inv"] == {"berries": 2}, "inventory is whitelisted and clamped (%s)" % s["inv"])
    check(0.7 <= s["x"] <= 22.3 and 0.7 <= s["y"] <= 22.3, "position clamped into the map (%.1f, %.1f)" % (s["x"], s["y"]))
    check(s["name"].startswith("AB") and len(s["name"]) == 16 and s["shirt"] == 0, "name cleaned/truncated, bad shirt -> default (%r)" % s["name"])
    check(pg.evaluate("__pixelWorld.player.face") == "down", "invalid facing -> default")
    check(pg.evaluate("__pixelWorld.resources[0].charges") <= pg.evaluate("__pixelWorld.resources[0].max"), "resource charges clamped to max")
    check(not errors, "no JS errors so far %s" % errors)

    # --- offline regrowth (resources 0-7 are trees: 30s, 8-13 are rocks: 40s)
    depleted = json.loads(pathlib.Path(save_path).read_text())["data"]
    depleted["savedAt"] = int(time.time() * 1000) - 20_000
    for i, left in ((0, 15), (8, 40)):
        depleted["world"]["resources"][i]["charges"] = 0; depleted["world"]["resources"][i]["respawn"] = left
    path = make_file(pg, depleted, path="/tmp/pw_off.json")
    pg.set_input_files("#fileIn", path); pg.wait_for_timeout(300)
    r0 = pg.evaluate("[__pixelWorld.resources[0].charges,__pixelWorld.resources[0].respawn]")
    r8 = pg.evaluate("[__pixelWorld.resources[8].kind,__pixelWorld.resources[8].charges,__pixelWorld.resources[8].respawn]")
    check(r0[0] > 0 and r0[1] == 0, "tree with 15s left regrew after 20s away")
    check(r8[0] == "rock" and r8[1] == 0 and 18 < r8[2] < 22, "rock with 40s left only advanced by elapsed time (%.0fs left)" % r8[2])
    check("1 resource regrew" in toast(pg), "welcome message mentions regrowth (%s)" % toast(pg))
    # a save date in the future must not grant free regrowth
    fut = json.loads(json.dumps(depleted)); fut["savedAt"] = int(time.time() * 1000) + 10**9
    path = make_file(pg, fut, path="/tmp/pw_fut.json"); pg.set_input_files("#fileIn", path); pg.wait_for_timeout(300)
    check(pg.evaluate("__pixelWorld.resources[8].charges") == 0, "future-dated save grants no offline regrowth")

    # --- NPC is solid; keyboard defaults are only blocked while playing
    check(pg.evaluate("__pixelWorld.blockedAt(14,14)") and not pg.evaluate("__pixelWorld.blockedAt(12,12)"), "NPC position is solid, spawn is free")
    tab = "()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',cancelable:true,bubbles:true}))"
    check(pg.evaluate(tab) is False, "Tab default is blocked while playing (bag shortcut)")
    pg.keyboard.press("Escape")
    check(pg.evaluate(tab) is True, "Tab works normally while the menu is open (keyboard access)")
    pg.keyboard.press("Escape")

    # --- autosave + Continue after reload
    pg.evaluate("__pixelWorld.player.inventory.stone=4"); pg.evaluate("__pixelWorld.autosave()")
    pg.reload(); pg.wait_for_timeout(400)
    check(pg.is_visible("#btnContinue") and "played" in pg.inner_text("#continueInfo"), "Continue appears after reload: %s" % pg.inner_text("#continueInfo"))
    pg.click("#btnContinue"); pg.wait_for_timeout(300)
    check(state(pg)["inv"].get("stone") == 4 and pg.is_hidden("#title"), "Continue restores the autosave")

    # --- autosave toggle persists and stops writing
    pg.keyboard.press("Escape"); pg.uncheck("#autosaveChk")
    pg.evaluate("localStorage.removeItem('pixelworld.autosave')"); pg.evaluate("__pixelWorld.autosave()")
    check(pg.evaluate("localStorage.getItem('pixelworld.autosave')") is None, "autosave OFF writes nothing")
    pg.reload(); pg.wait_for_timeout(300)
    check(pg.is_hidden("#btnContinue"), "no Continue when autosave was off and storage empty")

    # --- corrupted autosave is ignored, not fatal
    pg.evaluate("localStorage.setItem('pixelworld.autosave','{broken')"); pg.reload(); pg.wait_for_timeout(300)
    check(pg.is_hidden("#btnContinue") and pg.is_visible("#btnNew"), "corrupted autosave is ignored")

    # --- load from title screen, then quit to title from the menu
    pg.set_input_files("#fileIn", save_path); pg.wait_for_timeout(300)
    check(pg.is_hidden("#title") and state(pg)["started"], "a save file can be loaded straight from the title screen")
    pg.keyboard.press("Escape"); pg.click("#btnTitle"); check(pg.is_visible("#title"), "Save & quit returns to title")

    # --- layout on a phone-size viewport
    ph = b.new_context(viewport={"width": 390, "height": 760}, has_touch=True, is_mobile=True)
    mp = ph.new_page(); mp.goto(URL); mp.wait_for_timeout(300)
    box = mp.eval_on_selector("#title .panel", "e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.bottom]}")
    check(box[0] >= 0 and box[1] <= 390 and box[2] <= 760, "title panel fits a 390px-wide phone")
    mp.click("#btnNew"); mp.fill("#nameIn", "Mobile"); mp.click("#btnStart"); mp.wait_for_timeout(300)
    mp.screenshot(path=str(SHOTS / "p3_mobile.png"))
    check(mp.is_visible("#controls") and mp.is_visible("#menuBtn"), "touch controls + menu button visible on mobile")
    pg.screenshot(path=str(SHOTS / "p3_title2.png"))

    # ================= P3: assets, animation, scenery =================
    pg2 = ctx.new_page(); errs2 = []
    pg2.on("pageerror", lambda e: errs2.append(str(e))); pg2.on("console", lambda m: errs2.append(m.text) if m.type == "error" else None)
    pg2.goto(URL); pg2.wait_for_timeout(2500)
    ast = pg2.evaluate("({f:__pixelWorld.PW.assets.failed,t:__pixelWorld.PW.assets.total,d:__pixelWorld.PW.assets.done,r:__pixelWorld.PW.assets.ready})")
    check(ast["r"] and not ast["f"] and ast["d"] == ast["t"] > 30, "P3: all %d atlas assets load and validate (failed=%s)" % (ast["t"], ast["f"]))
    pg2.click("#btnNew"); pg2.keyboard.press("Enter"); pg2.wait_for_timeout(500)
    kinds = pg2.evaluate("__pixelWorld.structs.map(s=>s.kind)")
    check(all(k in kinds for k in ("house", "shrine", "campfire", "fence", "ancient")), "P3: house, fence pen, campfire, shrine, ancient tree placed")
    check(pg2.evaluate("__pixelWorld.resources.length") == 23, "P3: 20 P3 resource nodes kept + 3 crystal ore (P2/P3 saves stay compatible)")
    anim = lambda: pg2.evaluate("__pixelWorld.player.animId")
    pg2.evaluate("__pixelWorld.teleport(12,12)"); pg2.wait_for_timeout(300)
    check(anim() == "player_idle", "P3: idle animation when standing (%s)" % anim())
    pg2.keyboard.down("d"); pg2.wait_for_timeout(300); a1 = anim()
    pg2.keyboard.down("Shift"); pg2.wait_for_timeout(300); a2 = anim()
    pg2.keyboard.up("Shift"); pg2.keyboard.up("d")
    check(a1 == "player_walk" and a2 == "player_run", "P3: walk animation, Shift sprint uses run animation (%s,%s)" % (a1, a2))
    # gathering anim while chopping
    r = pg2.evaluate("(()=>{const t=__pixelWorld.resources.find(r=>r.kind==='tree');return {x:t.x,y:t.y}})()")
    pg2.evaluate("__pixelWorld.teleport(%f,%f)" % (r["x"] + 1.0, r["y"] + 0.2)); pg2.wait_for_timeout(200)
    pg2.keyboard.press("e"); pg2.wait_for_timeout(300)
    check(anim() == "player_chop", "P5: chop animation while chopping a tree (was player_gathering in P3/P4) (%s)" % anim())
    pg2.wait_for_timeout(2200)
    check(pg2.evaluate("__pixelWorld.player.inventory.wood||0") >= 1, "P3: chopping still yields wood")
    # house is solid, independent of art
    h = pg2.evaluate("(()=>{const s=__pixelWorld.structs.find(s=>s.kind==='house');return {x:s.x,y:s.y}})()")
    check(pg2.evaluate("__pixelWorld.blockedAt(%f,%f)" % (h["x"], h["y"])), "P3: house footprint blocks movement")
    # shrine interaction gives a real response
    sh = pg2.evaluate("(()=>{const s=__pixelWorld.structs.find(s=>s.kind==='shrine');return {x:s.x,y:s.y}})()")
    pg2.evaluate("__pixelWorld.teleport(%f,%f)" % (sh["x"] - 1.2, sh["y"] - 1.2)); pg2.wait_for_timeout(300)
    pg2.keyboard.press("e"); pg2.wait_for_timeout(200)
    check("crystal" in toast(pg2) or "shrine" in toast(pg2).lower() or len(toast(pg2)) > 10, "P3: shrine can be examined (%r)" % toast(pg2)[:40])
    # elder dialogue: portrait + greeting animation
    pg2.evaluate("__pixelWorld.teleport(13,13)"); pg2.wait_for_timeout(300); pg2.keyboard.press("e"); pg2.wait_for_timeout(300)
    check(pg2.is_visible("#portrait") and anim() == "player_greeting", "P3: dialogue shows portrait and greeting animation (%s)" % anim())
    pg2.keyboard.press("e"); pg2.keyboard.press("e"); pg2.keyboard.press("e"); pg2.wait_for_timeout(200)
    # deer wander
    d0 = pg2.evaluate("__pixelWorld.deer.map(d=>[d.x,d.y])"); pg2.wait_for_timeout(9000)
    d1 = pg2.evaluate("__pixelWorld.deer.map(d=>[d.x,d.y])")
    check(len(d0) == 2 and any(abs(a[0]-b[0])+abs(a[1]-b[1]) > .2 for a, b in zip(d0, d1)), "P3: deer wander (%s -> %s)" % (d0, d1))
    pg2.screenshot(path=str(SHOTS / "p3_play.png"))
    check(not errs2, "P3: no runtime errors in console (%s)" % errs2[:2])
    pg2.close()

    # --- graceful fallback when every asset request fails
    pg3 = ctx.new_page(); errs3 = []
    pg3.on("pageerror", lambda e: errs3.append(str(e)))
    pg3.route("**/assets/**", lambda route: route.abort() if route.request.url.endswith((".png", ".webp")) else route.continue_())
    pg3.goto(URL); pg3.wait_for_timeout(1500)
    pg3.click("#btnNew"); pg3.keyboard.press("Enter"); pg3.wait_for_timeout(500)
    pg3.keyboard.down("d"); pg3.wait_for_timeout(400); pg3.keyboard.up("d")
    nf = pg3.evaluate("__pixelWorld.PW.assets.failed.length")
    check(nf > 30 and not errs3 and pg3.evaluate("__pixelWorld.player.x") > 12, "P3: game stays playable with all assets missing (%d failed, procedural fallback)" % nf)
    pg3.screenshot(path=str(SHOTS / "p3_fallback.png"))
    pg3.close()
    b.close()

print("---- %d failure(s)" % fails)
sys.exit(fails)
