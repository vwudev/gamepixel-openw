"""Browser checks for the static P2 build. Needs: pip install playwright && playwright install chromium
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
    pg.screenshot(path=str(SHOTS / "p2_title.png"))
    pg.click("#btnNew"); check(pg.is_visible("#nameIn"), "New Game opens character creation")
    pg.click("#swatches button:nth-child(2)")
    check(pg.inner_text("#shirtName") == "Green", "shirt colour can be chosen")
    pg.fill("#nameIn", "Lan <b>x</b>Anh")
    pg.screenshot(path=str(SHOTS / "p2_create.png"))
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
    pg.screenshot(path=str(SHOTS / "p2_menu.png"))

    # --- export file
    with pg.expect_download() as dl:
        pg.click("#btnSaveFile")
    d = dl.value
    save_path = "/tmp/pw_export.json"; d.save_as(save_path)
    check(d.suggested_filename.startswith("pixelworld-lan") and d.suggested_filename.endswith(".json"), "download file name: %s" % d.suggested_filename)
    obj = json.loads(pathlib.Path(save_path).read_text())
    check(obj["format"] == "pixel-world-save" and obj["data"]["version"] == 2, "file has format + version 2")
    check(obj["data"]["inventory"] == {"berries": 1}, "file contains the inventory")
    check(obj["checksum"] == pg.evaluate("s=>__pixelWorld.checksum(s)", json.dumps(obj["data"], separators=(",", ":"))), "checksum matches the data")
    check(len(obj["data"]["world"]["resources"]) == 20, "file stores state of all 20 resources")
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
    mp.screenshot(path=str(SHOTS / "p2_mobile.png"))
    check(mp.is_visible("#controls") and mp.is_visible("#menuBtn"), "touch controls + menu button visible on mobile")
    pg.screenshot(path=str(SHOTS / "p2_title2.png"))
    b.close()

print("---- %d failure(s)" % fails)
sys.exit(fails)
