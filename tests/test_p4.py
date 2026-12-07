"""P4 browser checks (crystal ore, river + bridge, save v3 compatibility, quest + crafting, audio, render path).
Needs: pip install playwright && playwright install chromium.   Run: python3 tests/test_p4.py   (exit code = failures)"""
import json, os, pathlib, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").as_uri() + "?test=1"
SHOTS = pathlib.Path(os.environ.get("SHOTS", "/tmp"))
fails = 0

def check(cond, msg):
    global fails
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond: fails += 1

def new_game(ctx, errs, url=URL, name="Tester"):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.goto(url); pg.wait_for_timeout(1800)
    pg.click("#btnNew"); pg.fill("#nameIn", name); pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
    return pg

def ev(pg, js, arg=None): return pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)
def toast(pg): return pg.inner_text("#toast")
def near(pg, kind, dx=1.0, dy=0.2, pick="resources"):
    o = ev(pg, "([k,w])=>{const o=__pixelWorld[w].find(r=>r.kind===k);return {x:o.x,y:o.y}}", [kind, pick])
    ev(pg, "([x,y])=>__pixelWorld.teleport(x,y)", [o["x"] + dx, o["y"] + dy]); pg.wait_for_timeout(250)
    return o
def pack(pg, data, path):
    pathlib.Path(path).write_text(ev(pg, "d=>__pixelWorld.pack(d)", data)); return path
def load(pg, path):
    pg.set_input_files("#fileIn", path); pg.wait_for_timeout(350)
inv = lambda pg: ev(pg, "({...__pixelWorld.player.inventory})")
prog = lambda pg: ev(pg, "JSON.parse(JSON.stringify(__pixelWorld.game.progress))")

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1000, "height": 640}, accept_downloads=True)
    errs = []
    pg = new_game(ctx, errs)

    # ---------- map: river, bridge, crystal ore
    res = ev(pg, "__pixelWorld.resources.map(r=>r.kind)")
    check(len(res) == 23 and res[:20].count("tree") == 8 and res[:8] == ["tree"] * 8 and res[8:14] == ["rock"] * 6 and res[14:20] == ["bush"] * 6 and res[20:] == ["crystal"] * 3,
          "resources: P3 order kept (8 trees, 6 rocks, 6 bushes) + 3 crystal ore appended")
    check(ev(pg, "__pixelWorld.waterTiles.length") == 48, "river is 2 x 24 water tiles")
    check(ev(pg, "__pixelWorld.blockedAt(5,18.5)") and ev(pg, "__pixelWorld.blockedAt(20,19)"), "water blocks movement")
    check(not ev(pg, "__pixelWorld.blockedAt(12,18.5)") and not ev(pg, "__pixelWorld.blockedAt(12.5,17.6)"), "bridge corridor is walkable")
    check(ev(pg, """()=>{const w=__pixelWorld,bad=[];for(const o of [...w.resources,...w.structs,...w.deer,...w.game.__none||[]])
        if(w.inWater(o.x,o.y)||(o.kind!=='crystal'&&Math.abs(o.y-18.5)<1.9&&Math.abs(o.x-12)>=1.8))bad.push(o.kind);return bad.length===0}"""), "no resource, structure or deer is placed in or beside the river")
    ev(pg, "__pixelWorld.teleport(12,16.4)"); pg.wait_for_timeout(150)
    pg.keyboard.down("a"); pg.keyboard.down("s"); pg.wait_for_timeout(2300); pg.keyboard.up("a"); pg.keyboard.up("s")
    pos = ev(pg, "[__pixelWorld.player.x,__pixelWorld.player.y]")
    check(pos[1] > 20.3 and abs(pos[0] - 12) < 0.8, "player walks across the bridge to the far bank (%.1f, %.1f)" % tuple(pos))
    ev(pg, "__pixelWorld.teleport(15,16.4)"); pg.wait_for_timeout(150)
    pg.keyboard.down("a"); pg.keyboard.down("s"); pg.wait_for_timeout(1500); pg.keyboard.up("a"); pg.keyboard.up("s")
    check(ev(pg, "__pixelWorld.player.y") < 17.6, "player cannot wade through the river away from the bridge (y=%.1f)" % ev(pg, "__pixelWorld.player.y"))
    ev(pg, "__pixelWorld.teleport(12,19.5)"); pg.wait_for_timeout(250)
    pg.screenshot(path=str(SHOTS / "p4_bridge.png"))

    # ---------- crystal ore: gather, bag, stats, respawn
    near(pg, "crystal")
    check("crystal" in ev(pg, "__pixelWorld.player.target&&__pixelWorld.player.target.kind||''"), "crystal ore is targetable")
    check("Mine crystal" in ev(pg, "document.getElementById('prompt').textContent"), "prompt says 'Mine crystal'")
    pg.keyboard.press("e"); pg.wait_for_timeout(300)
    check(ev(pg, "__pixelWorld.player.action&&Math.abs(__pixelWorld.player.action.total-3)<0.01"), "crystal takes 3 s to mine")
    ev(pg, "__pixelWorld.player.action.total=0.3"); pg.wait_for_timeout(700)
    check(inv(pg).get("crystal") == 1, "mining crystal yields 1 crystal")
    check(ev(pg, "__pixelWorld.game.stats.gathered.crystal") == 1, "stats count crystals gathered")
    pg.keyboard.press("i"); pg.wait_for_timeout(150)
    check("Crystal" in pg.inner_text("#items") and pg.is_visible("#items img"), "bag lists crystal with an icon")
    pg.keyboard.press("i")
    ev(pg, "(()=>{const r=__pixelWorld.resources.find(r=>r.kind==='crystal');r.charges=0;r.respawn=0.4})()"); pg.wait_for_timeout(900)
    check(ev(pg, "__pixelWorld.resources.find(r=>r.kind==='crystal').charges") == 3, "depleted crystal regrows")

    # ---------- save v3 + compatibility
    st = ev(pg, "__pixelWorld.snapshot()")
    st["player"].update(x=12.0, y=12.0)
    v2 = json.loads(json.dumps(st)); v2["version"] = 2; v2.pop("progress")
    v2["world"]["resources"] = v2["world"]["resources"][:20]; v2["world"]["resources"][0].update(charges=0, respawn=25)
    v2["stats"]["gathered"].pop("crystal", None); v2["inventory"] = {"wood": 5}; v2["savedAt"] = int(time.time() * 1000)
    load(pg, pack(pg, v2, "/tmp/pw_v2.json"))
    check(inv(pg) == {"wood": 5} and "Loaded" in toast(pg), "a P2/P3 (version 2) save still loads (%s)" % toast(pg)[:30])
    check(ev(pg, "__pixelWorld.resources[0].charges") == 0 and ev(pg, "__pixelWorld.resources[20].charges") == 3, "v2 save: first 20 nodes restored, crystal ore starts fresh")
    check(prog(pg) == {"quest": 0, "tools": {"axe": False, "pick": False}, "blessed": False, "crafted": 0}, "v2 save: progress defaults")
    check(ev(pg, "__pixelWorld.game.stats.gathered.crystal") == 0, "v2 save: crystal stat defaults to 0")
    v3 = json.loads(json.dumps(st)); v3["progress"] = {"quest": 2, "tools": {"axe": True, "pick": False}, "blessed": True, "crafted": 3}; v3["inventory"] = {"crystal": 4, "wood": 1}
    load(pg, pack(pg, v3, "/tmp/pw_v3.json"))
    check(prog(pg) == v3["progress"] and inv(pg) == {"crystal": 4, "wood": 1}, "v3 save round-trips progress + crystals")
    out = ev(pg, "__pixelWorld.snapshot()")
    check(out["version"] == 3 and out["progress"] == v3["progress"], "snapshot writes version 3 with progress")
    evil = json.loads(json.dumps(v3)); evil["progress"] = {"quest": 99, "tools": {"axe": "yes", "pick": 1}, "blessed": "true", "crafted": -5}
    load(pg, pack(pg, evil, "/tmp/pw_evil.json"))
    check(prog(pg) == {"quest": 4, "tools": {"axe": False, "pick": False}, "blessed": False, "crafted": 0}, "hostile progress values are clamped / ignored")
    toolong = json.loads(json.dumps(st)); toolong["world"]["resources"] = toolong["world"]["resources"] + [{"kind": "tree", "charges": 3, "respawn": 0}] * 5
    before = prog(pg); load(pg, pack(pg, toolong, "/tmp/pw_long.json"))
    check(ev(pg, "__pixelWorld.resources.length") == 23 and ev(pg, "__pixelWorld.resources.every(r=>r.charges===r.max)"), "node list longer than the map is ignored (fresh world)")
    off = json.loads(json.dumps(st)); off["savedAt"] = int(time.time() * 1000) - 40_000; off["world"]["resources"][21].update(charges=0, respawn=60)
    load(pg, pack(pg, off, "/tmp/pw_off.json"))
    r = ev(pg, "[__pixelWorld.resources[21].charges,__pixelWorld.resources[21].respawn]")
    check(r[0] == 0 and 15 < r[1] < 25, "crystal respawn advances by offline time (%.0fs left)" % r[1])
    pg.close()

    # ---------- quest + crafting + shrine (the full loop through the real UI)
    pg = new_game(ctx, errs)
    ev(pg, "__pixelWorld.teleport(13,13)"); pg.wait_for_timeout(250)
    pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check(pg.is_visible("#dialogue") and pg.is_visible("#portrait"), "Elder Moss dialogue opens with portrait")
    for _ in range(3): pg.keyboard.press("e")
    pg.wait_for_timeout(250)
    check(prog(pg)["quest"] == 1 and "Bring Elder Moss 3 wood" in pg.inner_text("#quest"), "intro advances quest to 1 and shows the objective")
    pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check("still need 3 wood and 2 berries" in pg.inner_text("#line"), "Elder reminds what is missing (%s)" % pg.inner_text("#line")[:34])
    for _ in range(2): pg.keyboard.press("e")
    ev(pg, "Object.assign(__pixelWorld.player.inventory,{wood:9,berries:2,stone:5})"); pg.wait_for_timeout(100)
    pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check("Fine wood" in pg.inner_text("#line"), "with materials the Elder accepts them")
    for _ in range(3): pg.keyboard.press("e")
    pg.wait_for_timeout(300)
    check(prog(pg)["quest"] == 2 and inv(pg) == {"wood": 6, "stone": 5}, "turn-in consumes 3 wood + 2 berries, quest -> 2 (%s)" % inv(pg))
    check("shrine" in pg.inner_text("#quest").lower(), "quest HUD now points at the shrine")
    # campfire crafting
    cf = near(pg, "campfire", 1.0, 0.2, "structs")
    check("Craft at campfire" in pg.inner_text("#prompt"), "campfire offers crafting")
    pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check(pg.is_visible("#craft") and ev(pg, "__pixelWorld.craftOpen"), "craft panel opens and pauses the game")
    check(pg.is_enabled("[data-craft=axe]") and pg.is_enabled("[data-craft=pick]") and pg.is_disabled("[data-craft=tonic]"), "recipe buttons follow the materials (no berries -> tonic disabled)")
    pg.screenshot(path=str(SHOTS / "p4_craft.png"))
    pg.click("[data-craft=axe]"); pg.wait_for_timeout(200)
    check(prog(pg)["tools"]["axe"] and inv(pg) == {"wood": 2, "stone": 3}, "crafting the axe consumes 4 wood + 2 stone (%s)" % inv(pg))
    check(pg.is_disabled("[data-craft=axe]") and "Crafted" in pg.inner_text("[data-craft=axe]"), "owned tools show as Crafted")
    check(pg.is_disabled("[data-craft=pick]") and ev(pg, "__pixelWorld.craft('pick')") is False and not prog(pg)["tools"]["pick"] and inv(pg) == {"wood": 2, "stone": 3}, "recipe without materials is disabled and craft() refuses")
    ev(pg, "Object.assign(__pixelWorld.player.inventory,{wood:6,stone:6,berries:3});__pixelWorld.refreshBag()")  # the panel cannot change while open in real play
    pg.click("[data-craft=pick]"); pg.wait_for_timeout(150)
    check(prog(pg)["tools"]["pick"] and prog(pg)["crafted"] == 2, "pickaxe crafted, crafted counter = 2")
    x0 = ev(pg, "__pixelWorld.player.x"); pg.keyboard.down("d"); pg.wait_for_timeout(300); pg.keyboard.up("d")
    check(ev(pg, "__pixelWorld.player.x") == x0, "player does not move while the craft panel is open")
    pg.keyboard.press("Escape"); check(pg.is_hidden("#craft") and not ev(pg, "__pixelWorld.craftOpen"), "Esc closes the craft panel (not the menu)")
    check(pg.is_hidden("#menu"), "...and the menu stays closed")
    # tools speed up gathering
    tr = near(pg, "tree")
    pg.keyboard.press("e"); pg.wait_for_timeout(150)
    check(abs(ev(pg, "__pixelWorld.player.action.total") - 1.5 * 0.6) < 0.01, "axe: chopping takes 0.9 s instead of 1.5 s")
    ev(pg, "__pixelWorld.player.action=null")
    near(pg, "crystal"); pg.keyboard.press("e"); pg.wait_for_timeout(150)
    check(abs(ev(pg, "__pixelWorld.player.action.total") - 1.8) < 0.01, "pickaxe: crystal takes 1.8 s instead of 3 s")
    ev(pg, "__pixelWorld.player.action=null")
    # tonic
    ev(pg, "__pixelWorld.teleport(12,12)"); pg.wait_for_timeout(200)
    def run_dx():
        x0, y0 = ev(pg, "[__pixelWorld.player.x,__pixelWorld.player.y]"); pg.keyboard.down("d"); pg.wait_for_timeout(500); pg.keyboard.up("d")
        x1, y1 = ev(pg, "[__pixelWorld.player.x,__pixelWorld.player.y]"); return ((x1 - x0) - (y1 - y0)) * 32
    base = run_dx()
    cf = near(pg, "campfire", 1.0, 0.2, "structs"); pg.keyboard.press("e"); pg.wait_for_timeout(200)
    pg.click("[data-craft=tonic]"); pg.wait_for_timeout(200); pg.keyboard.press("Escape")
    check(inv(pg).get("berries", 0) == 0 and ev(pg, "__pixelWorld.player.tonic") > 55, "tonic consumes 3 berries and starts a 60 s buff")
    check("Tonic:" in pg.inner_text("#quest"), "HUD shows the tonic timer")
    ev(pg, "__pixelWorld.teleport(12,12)"); pg.wait_for_timeout(200)
    fast = run_dx()
    check(fast > base * 1.15, "tonic makes the player faster (%.0f vs %.0f px)" % (fast, base))
    # shrine
    ev(pg, "Object.assign(__pixelWorld.player.inventory,{crystal:1})")
    sh = ev(pg, "(()=>{const s=__pixelWorld.structs.find(s=>s.kind==='shrine');return {x:s.x,y:s.y}})()")
    ev(pg, "([x,y])=>__pixelWorld.teleport(x,y)", [sh["x"] - 1.2, sh["y"] - 1.2]); pg.wait_for_timeout(250)
    check("Offer crystals" in pg.inner_text("#prompt"), "shrine prompt changes at quest stage 2")
    pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check("waiting for 2 crystals" in toast(pg) and inv(pg).get("crystal") == 1 and prog(pg)["quest"] == 2, "shrine refuses with too few crystals (%s)" % toast(pg)[:40])
    ev(pg, "__pixelWorld.player.inventory.crystal=3"); pg.keyboard.press("e"); pg.wait_for_timeout(250)
    check(prog(pg)["quest"] == 3 and prog(pg)["blessed"] and inv(pg).get("crystal") == 1, "offering consumes 2 crystals, grants the blessing, quest -> 3")
    ev(pg, "__pixelWorld.teleport(13,13)"); pg.wait_for_timeout(250); pg.keyboard.press("e"); pg.wait_for_timeout(200)
    check("shrine woke up" in pg.inner_text("#line"), "Elder reacts to the finished offering")
    for _ in range(3): pg.keyboard.press("e")
    pg.wait_for_timeout(250)
    check(prog(pg)["quest"] == 4 and "Quest:" not in pg.inner_text("#quest"), "quest completes at stage 4 and the objective disappears")
    # blessing = chance of double yield
    ev(pg, "Math.random=()=>0.1"); near(pg, "bush")
    n0 = inv(pg).get("berries", 0); pg.keyboard.press("e"); pg.wait_for_timeout(200); ev(pg, "__pixelWorld.player.action.total=0.1"); pg.wait_for_timeout(500)
    check(inv(pg).get("berries", 0) - n0 == 2 and "blessed" in toast(pg), "blessing can double a harvest (%s)" % toast(pg))
    # progress is saved + restored
    saved = ev(pg, "__pixelWorld.snapshot()"); path = pack(pg, saved, "/tmp/pw_loop.json")
    pg.reload(); pg.wait_for_timeout(1500); load(pg, path)
    check(prog(pg)["quest"] == 4 and prog(pg)["tools"] == {"axe": True, "pick": True} and prog(pg)["blessed"], "quest, tools and blessing survive save + reload")
    pg.screenshot(path=str(SHOTS / "p4_play.png"))
    pg.close()

    # ---------- audio
    pg = new_game(ctx, errs)
    a = ev(pg, "({ready:__pixelWorld.AU.ready,state:__pixelWorld.AU.ctx&&__pixelWorld.AU.ctx.state})")
    check(a["ready"] and a["state"] == "running", "audio unlocks on the first click (%s)" % a)
    near(pg, "tree"); ev(pg, "(()=>{const t=__pixelWorld.resources.find(r=>r.kind==='tree');})()")
    ev(pg, "__pixelWorld.game.progress.tools.axe=true"); pg.keyboard.press("e"); pg.wait_for_timeout(1500)
    s = ev(pg, "({...__pixelWorld.AU.stats.sfx})")
    check(s.get("chop", 0) >= 1 and s.get("pickup", 0) >= 1, "chopping plays chop + pickup sounds (%s)" % s)
    pg.keyboard.down("d"); pg.wait_for_timeout(900); pg.keyboard.up("d")
    check(ev(pg, "__pixelWorld.AU.stats.sfx.step||0") >= 2, "footsteps play while walking")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
    pg.uncheck("#sfxChk"); n = ev(pg, "Object.values(__pixelWorld.AU.stats.sfx).reduce((a,b)=>a+b,0)"); m0 = ev(pg, "__pixelWorld.AU.stats.muted")
    ev(pg, "__pixelWorld.AU.sfx('craft')"); pg.wait_for_timeout(100)
    check(ev(pg, "Object.values(__pixelWorld.AU.stats.sfx).reduce((a,b)=>a+b,0)") == n and ev(pg, "__pixelWorld.AU.stats.muted") > m0, "sound effects switch can mute SFX")
    pg.uncheck("#musicChk"); pg.fill("#volRange", "35")
    pg.evaluate("document.getElementById('volRange').dispatchEvent(new Event('input',{bubbles:true}))")
    st = ev(pg, "JSON.parse(localStorage.getItem('pixelworld.settings'))")
    check(st["music"] is False and st["sfx"] is False and abs(st["volume"] - .35) < .01 and st["autosave"] is True, "audio settings are stored (%s)" % st)
    pg.reload(); pg.wait_for_timeout(1500); pg.click("#btnContinue"); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check(not pg.is_checked("#musicChk") and not pg.is_checked("#sfxChk") and pg.input_value("#volRange") == "35", "audio settings persist after reload")
    pg.close()
    # old settings files (only autosave) still load
    pg = ctx.new_page(); pg.on("dialog", lambda d: d.accept()); pg.add_init_script("localStorage.setItem('pixelworld.settings','{\"autosave\":false}')"); pg.goto(URL); pg.wait_for_timeout(800)
    pg.click("#btnNew"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200); pg.keyboard.press("Escape")
    check(pg.is_checked("#musicChk") and pg.is_checked("#sfxChk") and not pg.is_checked("#autosaveChk"), "P2/P3 settings file (autosave only) keeps audio defaults")
    pg.close()

    # ---------- render path
    pg = ctx.new_page(); pg.add_init_script("""window.__calls=0;window.__filter=0;const d=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(){window.__calls++;return d.apply(this,arguments)};
      const f=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'filter');
      Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{set(v){if(v!=='none')window.__filter++;f.set.call(this,v)},get(){return f.get.call(this)}});""")
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.goto(URL); pg.wait_for_timeout(1800); pg.click("#btnNew"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    ev(pg, "__pixelWorld.teleport(12,12)"); pg.wait_for_timeout(500)
    check(ev(pg, "!!__pixelWorld.ground"), "ground is baked into an offscreen cache")
    c0 = ev(pg, "window.__calls"); f0 = ev(pg, "__pixelWorld.perf.draw"); pg.wait_for_timeout(1000); c1 = ev(pg, "window.__calls")
    fps = ev(pg, "document.getElementById('debug').textContent.match(/(\\d+) FPS/)[1]|0")
    per = (c1 - c0) / max(1, fps)
    print("      drawImage calls per frame: %.0f (fps %s, draw %.2f ms)" % (per, fps, ev(pg, "__pixelWorld.perf.draw")))
    check(per < 110, "drawImage calls per frame stay low (%.0f)" % per)
    # depleted resources use cached tinted copies, never ctx.filter
    ev(pg, "(()=>{for(const r of __pixelWorld.resources){r.charges=0;r.respawn=999}})()")
    ev(pg, "__pixelWorld.teleport(12,20.8)"); pg.wait_for_timeout(600)
    check(ev(pg, "window.__filter") == 0, "no ctx.filter use (works on older Safari)")
    pg.close()
    # adaptive resolution: slow device at 2x drops the render scale
    hd = b.new_context(viewport={"width": 1000, "height": 640}, device_scale_factor=2)
    pg = hd.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.goto(URL); pg.wait_for_timeout(1800); pg.click("#btnNew"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    check(ev(pg, "__pixelWorld.dpr") == 2, "high-DPI device renders at 2x")
    cdp = hd.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 14})
    for _ in range(40):
        pg.wait_for_timeout(500)
        if ev(pg, "__pixelWorld.perf.drops") >= 1: break
    d = ev(pg, "({dpr:__pixelWorld.dpr,cap:__pixelWorld.dprCap,drops:__pixelWorld.perf.drops})")
    check(d["drops"] >= 1 and d["dpr"] < 2, "slow device: render scale drops automatically (%s)" % d)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1}); pg.wait_for_timeout(600)
    check(ev(pg, "!!__pixelWorld.ground") and ev(pg, "__pixelWorld.ground.dpr") == ev(pg, "__pixelWorld.dpr"), "ground cache is rebuilt for the new scale")
    hd.close()

    # ---------- phone layout
    ph = b.new_context(viewport={"width": 390, "height": 760}, has_touch=True, is_mobile=True)
    mp = new_game(ph, errs); ev(mp, "__pixelWorld.setQuest(1)"); mp.wait_for_timeout(300)
    r = mp.eval_on_selector("#quest", "e=>{const q=e.getBoundingClientRect(),d=document.getElementById('debug').getBoundingClientRect();return [q.left,q.right,q.top,d.bottom]}")
    check(r[0] >= 0 and r[1] <= 390 and r[2] >= r[3] - 1, "quest line fits a phone and sits below the debug panel")
    mp.evaluate("__pixelWorld.setQuest(2)"); near(mp, "campfire", 1.0, .2, "structs"); mp.evaluate("document.getElementById('act').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))"); mp.wait_for_timeout(250)
    box = mp.eval_on_selector("#craft", "e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom]}")
    check(box[0] >= 0 and box[1] <= 390 and box[3] <= 760, "craft panel fits a phone and opens from the ACT button")
    mp.screenshot(path=str(SHOTS / "p4_mobile.png"))
    check(not errs, "no console / page errors in the whole P4 run %s" % errs[:2])
    b.close()

print("---- %d failure(s)" % fails)
sys.exit(fails)
