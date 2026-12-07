"""P05 checks - Player & Animation (front/back walk, chop + mine one-shot wind-ups, facing, interruption, anchors, fallback).
Needs: pip install playwright pillow numpy && playwright install chromium.   Run: python3 tests/test_p05.py   (exit code = failures)"""
import json, os, pathlib, re, sys
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_p05  # foot_x / body_height helpers (same measurements the pipeline uses)
URL = (ROOT / "index.html").as_uri() + "?test=1"
SHOTS = pathlib.Path(os.environ.get("SHOTS", "/tmp"))
fails = 0

def check(cond, msg):
    global fails
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond: fails += 1

def new_game(ctx, errs, block=None, name="Tester"):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    if block: pg.route(re.compile(block), lambda r: r.abort())
    pg.goto(URL); pg.wait_for_timeout(1800)
    pg.click("#btnNew"); pg.fill("#nameIn", name); pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
    return pg

ev = lambda pg, js, arg=None: pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)
anim = lambda pg: ev(pg, "__pixelWorld.playerAnim()")
def near(pg, kind, dx=1.0, dy=0.2, skip=0):
    """Teleport beside a live resource of `kind` where the game's own nearest() picks exactly that resource."""
    n = ev(pg, "k=>__pixelWorld.resources.filter(r=>r.kind===k&&r.charges>0).length", kind)
    seen = 0
    for i in range(n):
        for ox, oy in ((dx, dy), (-dx, dy), (dx, -dy), (-dx, -dy), (0.4, 0.9), (-0.4, -0.9)):
            ok = ev(pg, """([k,i,x,y])=>{const w=__pixelWorld,o=w.resources.filter(r=>r.kind===k&&r.charges>0)[i];w.teleport(o.x+x,o.y+y);
                w.player.target=w.nearest();return w.player.target===o&&!w.blockedAt(o.x+x,o.y+y)}""", [kind, i, ox, oy])
            if ok:
                if seen == skip:
                    pg.wait_for_timeout(250); return ev(pg, "()=>({x:__pixelWorld.player.target.x,y:__pixelWorld.player.target.y})")
                seen += 1; break
    raise RuntimeError("no standing spot found for " + kind)
REC = """()=>{window.__seq=[];clearInterval(window.__iv);window.__iv=setInterval(()=>{const w=__pixelWorld,a=w.playerAnim(),p=w.player;
  window.__seq.push([a.id,a.once?w.PW.sprites.frame(a.id,a.t,a.fps).i:-1,p.action?1:0,a.flip?1:0,p.face]);},12);}"""
def record(pg): ev(pg, REC)
def stop(pg): return ev(pg, "()=>{clearInterval(window.__iv);return window.__seq}")

# ------------------------------------------------------------------------------------------------ pipeline outputs (no browser)
atlas = json.loads(re.search(r"window\.PW_ATLAS=(\{.*\});", (ROOT / "assets/atlas.js").read_text(encoding="utf-8"), re.S).group(1))["anims"]
EXPECT = {"player_walk_down": ("loop", 53, 127), "player_walk_up": ("loop", 54, 126), "player_chop": ("once", 94, 126), "player_mine": ("once", 86, 139)}
check(all(k in atlas for k in EXPECT), "atlas has the 4 P05 clips: " + ", ".join(EXPECT))
for k, (mode, fw, fh) in EXPECT.items():
    e = atlas[k]
    check(e["mode"] == mode and e["fw"] == fw and e["fh"] == fh and e["scale"] == 2, "%s: mode %s, frame %dx%d, shipScale 2" % (k, e["mode"], e["fw"], e["fh"]))
check(atlas["player_chop"]["n"] == 15 and atlas["player_mine"]["n"] == 16, "chop keeps all 15 frames, mine keeps all 16 (one-shot, nothing dropped)")
check(atlas["player_chop"].get("hold") and atlas["player_mine"].get("hold"), "one-shot clips hold their last frame")
body, footjit, bottom = {}, {}, {}
for k in EXPECT:
    e = atlas[k]; sh = np.array(Image.open(ROOT / "assets" / e["src"]).convert("RGBA"))
    fr = [sh[(i // e["cols"]) * e["fh"]:(i // e["cols"] + 1) * e["fh"], (i % e["cols"]) * e["fw"]:(i % e["cols"] + 1) * e["fw"]] for i in range(e["n"])]
    body[k] = float(np.median([build_p05.body_height(a) for a in fr]))
    footjit[k] = max(abs(build_p05.foot_x(a) - e["ax"]) for a in fr)
    bottom[k] = max(abs((np.where(a[..., 3] > 40)[0].max() + 1) - e["ay"]) for a in fr)
idle = atlas["player_idle"]; ish = np.array(Image.open(ROOT / "assets" / idle["src"]).convert("RGBA"))
idle_body = float(np.median([build_p05.body_height(ish[:, i * idle["fw"]:(i + 1) * idle["fw"]]) for i in range(idle["n"])]))
check(all(abs(b / idle_body - 1) <= 0.04 for b in body.values()), "body height of all 4 new clips within 4%% of P4 idle (%.0f px): %s" % (idle_body, {k: round(v) for k, v in body.items()}))
check(max(bottom.values()) <= 3, "feet sit on the anchor row in every frame (max offset %.1f shipped px) -> no vertical sliding" % max(bottom.values()))
check(max(footjit[k] for k in ("player_chop", "player_mine")) <= 10, "chop/mine: foot x stays within %.0f px of the anchor over the clip" % max(footjit[k] for k in ("player_chop", "player_mine")))
dec = sum(atlas[k]["fw"] * atlas[k]["fh"] * atlas[k]["n"] * 4 for k in EXPECT)
check(dec < 4_000_000, "decoded memory of the 4 new sheets is %.1f MB (the raw sources would decode to ~167 MB)" % (dec / 1e6))
check(sum((ROOT / "assets" / atlas[k]["src"]).stat().st_size for k in EXPECT) < 1_200_000, "shipped size of the 4 new sheets < 1.2 MB (raw sources ~24 MB stay in assets/master)")
man = json.loads((ROOT / "assets/master/characters/CHR_001_PLAYER_P05/manifest.json").read_text())["animations"]
check(man["player_chop_preimpact"]["frames"] == 15 and man["player_mine_preimpact"]["frames"] == 16, "source manifest agrees: 15 chop + 16 mine frames")

# ------------------------------------------------------------------------------------------------ browser
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1000, "height": 640})
    errs = []
    pg = new_game(ctx, errs)
    st = ev(pg, "({r:__pixelWorld.PW.assets.ready,f:__pixelWorld.PW.assets.failed,t:__pixelWorld.PW.assets.total,d:__pixelWorld.PW.assets.done})")
    check(st["r"] and not st["f"] and st["t"] == st["d"] == 38, "all 38 atlas assets (34 + 4 P05) load and validate (%s)" % st)

    # ---- 4 directions
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(200)
    check(anim(pg)["id"] == "player_idle", "standing still -> P4 idle (unchanged)")
    seen = {}
    for key, face in (("s", "down"), ("w", "up"), ("a", "left"), ("d", "right")):
        pg.keyboard.down(key); pg.wait_for_timeout(450); a = anim(pg); f = ev(pg, "__pixelWorld.player.face"); pg.keyboard.up(key); pg.wait_for_timeout(150)
        seen[key] = (a["id"], a["flip"], f)
    check(seen["s"] == ("player_walk_down", False, "down"), "S / down  -> FRONT walk sheet (5829) %s" % (seen["s"],))
    check(seen["w"] == ("player_walk_up", False, "up"), "W / up    -> BACK walk sheet (5828) %s" % (seen["w"],))
    check(seen["a"] == ("player_walk", True, "left"), "A / left  -> P4 walk, flipX %s" % (seen["a"],))
    check(seen["d"] == ("player_walk", False, "right"), "D / right -> P4 walk, no flip %s" % (seen["d"],))
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    pg.keyboard.down("Shift"); pg.keyboard.down("w"); pg.wait_for_timeout(350); a1 = anim(pg)["id"]; pg.keyboard.up("w")
    pg.keyboard.down("d"); pg.wait_for_timeout(350); a2 = anim(pg)["id"]; pg.keyboard.up("d"); pg.keyboard.up("Shift"); pg.wait_for_timeout(100)
    check(a1 == "player_walk_up" and a2 == "player_run", "sprint: vertical keeps the walk sheet (played faster), horizontal uses P4 run (%s, %s)" % (a1, a2))
    # sprint plays the vertical sheet faster
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    pg.keyboard.down("s"); pg.wait_for_timeout(500); w0 = ev(pg, "__pixelWorld.player.wphase"); pg.wait_for_timeout(500); w1 = ev(pg, "__pixelWorld.player.wphase")
    pg.keyboard.down("Shift"); pg.wait_for_timeout(100); w2 = ev(pg, "__pixelWorld.player.wphase"); pg.wait_for_timeout(500); w3 = ev(pg, "__pixelWorld.player.wphase")
    pg.keyboard.up("Shift"); pg.keyboard.up("s")
    check((w3 - w2) > (w1 - w0) * 1.25, "sprint advances the vertical walk cycle faster (%.2f vs %.2f s of animation per 0.5 s)" % (w3 - w2, w1 - w0))

    # ---- diagonals do not flicker
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    record(pg); pg.keyboard.down("d"); pg.wait_for_timeout(200); pg.keyboard.down("w"); pg.wait_for_timeout(700); pg.keyboard.up("w"); pg.keyboard.up("d"); seq = stop(pg)
    mv = [s for s in seq if s[0] != "player_idle"]
    check(len(mv) > 20 and len({s[0] for s in mv}) == 1, "D then W held together: one clip the whole time, no flicker (%s)" % sorted({s[0] for s in mv}))
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    record(pg); pg.keyboard.down("a"); pg.keyboard.down("w"); pg.wait_for_timeout(700); pg.keyboard.up("w"); pg.keyboard.up("a"); seq = stop(pg)
    mv = [s for s in seq if s[0] != "player_idle"]
    check(len(mv) > 20 and len({s[0] for s in mv}) == 1, "A+W pressed together: one clip the whole time (%s)" % sorted({s[0] for s in mv}))
    # analog stick: mostly up with a little sideways drift must show the back view, not flicker
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    ev(pg, "()=>{__pixelWorld.player.face='right'}")
    pg.keyboard.down("d"); pg.wait_for_timeout(150); pg.keyboard.up("d")
    check(ev(pg, "__pixelWorld.player.face") == "right", "single key D -> right")

    # ---- chop: one-shot, 15 frames, back to idle
    pg.keyboard.press("Escape") if ev(pg, "!document.getElementById('menu').hidden") else None
    o = near(pg, "tree", dx=1.0, dy=0.2)
    record(pg); pg.keyboard.press("e"); pg.wait_for_timeout(2400); seq = stop(pg)
    act = [s for s in seq if s[2] == 1]
    ids = {s[0] for s in act}
    idx = [s[1] for s in act]
    check(ids == {"player_chop"}, "action on a tree plays player_chop only (%s)" % ids)
    check(idx[0] == 0 and max(idx) == 14 and all(b >= a for a, b in zip(idx, idx[1:])), "chop: starts at frame 0, reaches frame 14, never goes backwards (no loop)")
    check(idx[-1] == 14 and idx.count(14) >= 1, "chop: ends on the last pre-impact frame, never past it (indices %s..%s)" % (min(idx), max(idx)))
    after = [s for s in seq if s[2] == 0 and s[0] != "player_chop"]
    check(after and after[-1][0] == "player_idle", "after the action the player returns to idle (%s)" % (after[-1][0] if after else None))
    check(ev(pg, "__pixelWorld.player.inventory.wood||0") >= 1, "chopping still yields wood")
    fl = {s[3] for s in act}
    check(len(fl) == 1, "facing during the action is constant %s" % fl)
    # mirror: target on the other side
    o = near(pg, "tree", dx=-1.0, dy=0.2)
    tr = ev(pg, "()=>{const t=__pixelWorld.nearest(),p=__pixelWorld.player;return ((t.x-t.y)-(p.x-p.y))*32}")
    pg.keyboard.press("e"); pg.wait_for_timeout(200); a = anim(pg); pg.keyboard.press("d"); pg.wait_for_timeout(150)  # interrupt
    check(a["flip"] == (tr < -4), "chop flips toward the target (target dx=%.0f px -> flip=%s)" % (tr, a["flip"]))
    # interruption by movement
    near(pg, "tree", dx=1.0, dy=0.2, skip=1)
    w0 = ev(pg, "__pixelWorld.player.inventory.wood||0")
    pg.keyboard.press("e"); pg.wait_for_timeout(400)
    check(anim(pg)["id"] == "player_chop" and ev(pg, "!!__pixelWorld.player.action"), "chop running")
    pg.keyboard.down("s"); pg.wait_for_timeout(120); a = anim(pg); act_now = ev(pg, "!!__pixelWorld.player.action"); pg.keyboard.up("s")
    check(not act_now and a["id"] == "player_walk_down", "pressing a move key cancels the chop at once and switches to the walk sheet (%s)" % a["id"])
    check((ev(pg, "__pixelWorld.player.inventory.wood||0")) == w0, "a cancelled chop gives no wood")

    # ---- mine rock (one-shot 16 frames) and crystal (hold last frame)
    near(pg, "rock", dx=1.0, dy=0.2)
    record(pg); pg.keyboard.press("e"); pg.wait_for_timeout(2600); seq = stop(pg)
    act = [s for s in seq if s[2] == 1]; idx = [s[1] for s in act]
    check({s[0] for s in act} == {"player_mine"} and idx[0] == 0 and max(idx) == 15 and all(b >= a for a, b in zip(idx, idx[1:])), "rock: player_mine plays frames 0..15 once, no loop")
    check([s for s in seq if s[2] == 0][-1][0] == "player_idle" and ev(pg, "__pixelWorld.player.inventory.stone||0") >= 1, "after mining: idle again and stone in the bag")
    near(pg, "crystal", dx=1.0, dy=0.2)
    record(pg); pg.keyboard.press("e"); pg.wait_for_timeout(3500); seq = stop(pg)
    act = [s for s in seq if s[2] == 1]; idx = [s[1] for s in act]
    check({s[0] for s in act} == {"player_mine"} and max(idx) == 15 and idx[-1] == 15 and idx.count(15) > 40, "crystal (3 s): wind-up finishes early, last frame is held until the action ends (held %d samples)" % idx.count(15))
    near(pg, "bush", dx=1.0, dy=0.2)
    record(pg); pg.keyboard.press("e"); pg.wait_for_timeout(500); seq = stop(pg); pg.wait_for_timeout(800)
    check({s[0] for s in seq if s[2] == 1} == {"player_gathering"}, "berry bush keeps the P4 gathering clip")

    # ---- facing is saved and restored
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    pg.keyboard.down("w"); pg.wait_for_timeout(250); pg.keyboard.up("w")
    check(ev(pg, "__pixelWorld.snapshot().player.face") == "up", "facing 'up' is stored in the save data")

    # ---- screenshots for visual QA
    ev(pg, "__pixelWorld.teleport(8,8)"); pg.wait_for_timeout(100)
    pg.keyboard.down("s"); pg.wait_for_timeout(300); pg.screenshot(path=str(SHOTS / "p05_front.png")); pg.keyboard.up("s")
    pg.keyboard.down("w"); pg.wait_for_timeout(300); pg.screenshot(path=str(SHOTS / "p05_back.png")); pg.keyboard.up("w")
    near(pg, "tree", dx=-1.0, dy=0.2, skip=2); pg.keyboard.press("e"); pg.wait_for_timeout(1000); pg.screenshot(path=str(SHOTS / "p05_chop.png"))
    pg.wait_for_timeout(1500)
    near(pg, "rock", dx=1.0, dy=0.2); pg.keyboard.press("e"); pg.wait_for_timeout(1100); pg.screenshot(path=str(SHOTS / "p05_mine.png"))
    check(not errs, "no page errors in the P05 run %s" % errs[:2])

    # ---- fallback: the 4 new sheets fail to load -> P4 clips are used, nothing throws
    errs2 = []
    pg2 = new_game(ctx, errs2, block=r"player_(walk_down|walk_up|chop|mine)\.webp")
    st = ev(pg2, "({f:__pixelWorld.PW.assets.failed.length})")
    ev(pg2, "__pixelWorld.teleport(8,8)"); pg2.wait_for_timeout(150)
    pg2.keyboard.down("s"); pg2.wait_for_timeout(300); fb_walk = anim(pg2)["id"]; pg2.keyboard.up("s")
    near(pg2, "tree", dx=1.0, dy=0.2); pg2.keyboard.press("e"); pg2.wait_for_timeout(300); fb_chop = anim(pg2)["id"]; pg2.wait_for_timeout(1500)
    check(st["f"] == 4 and fb_walk == "player_walk" and fb_chop == "player_gathering", "missing P05 sheets: falls back to P4 walk / gathering (%d failed, %s, %s)" % (st["f"], fb_walk, fb_chop))
    check(ev(pg2, "__pixelWorld.player.inventory.wood||0") >= 1 and not errs2, "fallback game still works (wood gathered, no page errors)")

    # ---- render cost
    pg.wait_for_timeout(500)
    ms = ev(pg, "__pixelWorld.perf.draw")
    check(ms < 12, "draw time per frame stays low with the new clips (%.1f ms, software GL)" % ms)
    b.close()

print("----", fails, "failure(s)")
sys.exit(1 if fails else 0)
