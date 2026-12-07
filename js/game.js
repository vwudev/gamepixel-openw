/**
 * =========================================================================
 * PIXEL WORLD — P06 PATCH (INTEGRATED WITH ./assets/processed & ./assets/sheets)
 * 1. Asset Loader for ./assets/processed/*.png & ./assets/sheets/*.webp
 * 2. Map Expansion (100x100 Minicraft Zones) & Procedural Water Shader
 * 3. Fishing System (Craftable Rod, 4-State FSM, 3 Tiers / 9 Fish)
 * 4. Modern Pixel HUD, OffscreenCanvas Minimap & Live Quest Tracker
 * 5. Full P04/P05 Baseline Compatibility (Save/Load, Crafting, NPC, Shrine)
 * =========================================================================
 */

/* -------------------------------------------------------------------------
 * MODULE 0: PROJECT ASSET LOADER (./assets/processed & ./assets/sheets)
 * ------------------------------------------------------------------------- */
class ProjectAssetStore {
  constructor() {
    this.images = {};
    this.loaded = {};
    this.manifest = {
      // Processed PNG sprites from gamepixel-openw-main/assets/processed/
      bridge: './assets/processed/bridge.png',
      bush_berry: './assets/processed/bush_berry.png',
      chest: './assets/processed/chest.png',
      crystal_ore: './assets/processed/crystal_ore.png',
      deer_still: './assets/processed/deer_still.png',
      fence: './assets/processed/fence.png',
      flame_still: './assets/processed/flame_still.png',
      house_starter: './assets/processed/house_starter.png',
      item_berries: './assets/processed/item_berries.png',
      item_log: './assets/processed/item_log.png',
      npc_moss_still: './assets/processed/npc_moss_still.png',
      player_still: './assets/processed/player_still.png',
      portrait_moss: './assets/processed/portrait_moss.png',
      rock_boulder: './assets/processed/rock_boulder.png',
      rock_cluster: './assets/processed/rock_cluster.png',
      shrine: './assets/processed/shrine.png',
      tile_block: './assets/processed/tile_block.png',
      tile_grass: './assets/processed/tile_grass.png',
      tree_ancient: './assets/processed/tree_ancient.png',
      tree_oak: './assets/processed/tree_oak.png',
      tree_stump: './assets/processed/tree_stump.png',
      vfx_spark: './assets/processed/vfx_spark.png',

      // Animated WebP sheets from gamepixel-openw-main/assets/sheets/
      campfire_sheet: './assets/sheets/campfire.webp',
      fireflies_sheet: './assets/sheets/fireflies.webp',
      moss_idle_sheet: './assets/sheets/moss_idle.webp',
      player_idle_sheet: './assets/sheets/player_idle.webp',
      player_walk_sheet: './assets/sheets/player_walk.webp',
      player_walk_down_sheet: './assets/sheets/player_walk_down.webp',
      player_walk_up_sheet: './assets/sheets/player_walk_up.webp'
    };
  }

  preloadAll() {
    for (const [key, src] of Object.entries(this.manifest)) {
      const img = new Image();
      img.onload = () => {
        this.loaded[key] = true;
      };
      img.onerror = () => {
        this.loaded[key] = false;
      };
      img.src = src;
      this.images[key] = img;
    }
  }

  get(key) {
    return this.loaded[key] ? this.images[key] : null;
  }
}

const assets = new ProjectAssetStore();

/* -------------------------------------------------------------------------
 * MODULE 1: GAME CONSTANTS, ITEM CATALOG & LOOT TABLES
 * ------------------------------------------------------------------------- */
const MAP_SIZE = 100;
const TILE_SIZE = 32;
const SAVE_KEY = 'pixel_world_save_v1'; // Preserved P04 localStorage key

const TILE = {
  GRASS: 0,
  PATH: 1,
  WATER: 2,
  BRIDGE: 3,
  SAND: 4,
  FOREST_FLOOR: 5,
  SHRINE_STONE: 6,
  HOUSE_WALL: 7,
  HOUSE_ROOF: 8,
  FENCE: 9
};

const ITEMS = {
  // P04 Core Tools & Resources (mapped to real item icons where available)
  axe: { id: 'axe', name: 'Iron Hatchet', icon: '🪓', rarity: 'common', type: 'tool', desc: 'Chops oak & ancient trees.' },
  pickaxe: { id: 'pickaxe', name: 'Miner Pickaxe', icon: '⛏️', rarity: 'common', type: 'tool', desc: 'Mines boulders & crystal ore.' },
  fishing_rod: { id: 'fishing_rod', name: 'Angler Rod', icon: '🎣', rarity: 'rare', type: 'tool', desc: 'Cast into rivers or lakes to catch fish.' },
  log: { id: 'log', name: 'Oak Log', icon: '🪵', img: './assets/processed/item_log.png', rarity: 'common', type: 'mat', desc: 'Sturdy timber from forest trees.' },
  stone: { id: 'stone', name: 'Stone Chunk', icon: '🪨', rarity: 'common', type: 'mat', desc: 'Quarried stone for tools and paths.' },
  crystal: { id: 'crystal', name: 'Aether Crystal', icon: '💎', rarity: 'rare', type: 'mat', desc: 'Glowing mineral from northern veins.' },
  berries: { id: 'berries', name: 'Wild Berries', icon: '🍒', img: './assets/processed/item_berries.png', rarity: 'common', type: 'food', heal: 15, desc: 'Restores 15 HP.' },
  berry_tonic: { id: 'berry_tonic', name: 'Berry Tonic', icon: '🧪', rarity: 'rare', type: 'food', heal: 45, desc: 'Restores 45 HP.' },

  // P06 Fishing Loot Table (3 Tiers, 9 Fish)
  // Tier 1: Common (60% total -> 20, 18, 12, 10)
  fish_minnow: { id: 'fish_minnow', name: 'Silver Minnow', icon: '🐟', rarity: 'common', tier: 'Common', weight: 20, heal: 10, desc: 'Common river minnow. Restores 10 HP.' },
  fish_carp: { id: 'fish_carp', name: 'River Carp', icon: '🐡', rarity: 'common', tier: 'Common', weight: 18, heal: 15, desc: 'Plump freshwater carp. Restores 15 HP.' },
  fish_perch: { id: 'fish_perch', name: 'Striped Perch', icon: '🐠', rarity: 'common', tier: 'Common', weight: 12, heal: 18, desc: 'Nimble lake perch. Restores 18 HP.' },
  fish_catfish: { id: 'fish_catfish', name: 'Mud Catfish', icon: '🐋', rarity: 'common', tier: 'Common', weight: 10, heal: 22, desc: 'Bottom-dwelling whisker fish. Restores 22 HP.' },

  // Tier 2: Rare (30% total -> 13, 10, 7)
  fish_trout: { id: 'fish_trout', name: 'Brook Trout', icon: '🦈', rarity: 'rare', tier: 'Rare', weight: 13, heal: 30, desc: 'Speckled mountain trout. Restores 30 HP.' },
  fish_eel: { id: 'fish_eel', name: 'Azure Eel', icon: '🐍', rarity: 'rare', tier: 'Rare', weight: 10, heal: 35, desc: 'Slippery electric-blue eel. Restores 35 HP.' },
  fish_koi: { id: 'fish_koi', name: 'Sunburst Koi', icon: '🎏', rarity: 'rare', tier: 'Rare', weight: 7, heal: 40, desc: 'Ornamental golden-red koi. Restores 40 HP.' },

  // Tier 3: Legendary (10% total -> 7, 3)
  fish_crystal: { id: 'fish_crystal', name: 'Crystalfin', icon: '💠', rarity: 'legendary', tier: 'Legendary', weight: 7, heal: 65, desc: 'Translucent fish infused with Aether. Restores 65 HP.' },
  fish_spirit: { id: 'fish_spirit', name: 'World Spirit Salmon', icon: '🐉', rarity: 'legendary', tier: 'Legendary', weight: 3, heal: 100, desc: 'Mythic guardian of the waters. Full HP restore!' }
};

const FISH_POOL = [
  ITEMS.fish_minnow, ITEMS.fish_carp, ITEMS.fish_perch, ITEMS.fish_catfish,
  ITEMS.fish_trout, ITEMS.fish_eel, ITEMS.fish_koi,
  ITEMS.fish_crystal, ITEMS.fish_spirit
];

const RECIPES = [
  {
    id: 'craft_fishing_rod',
    output: 'fishing_rod',
    count: 1,
    unique: true,
    cost: { log: 3, stone: 1 },
    desc: 'Essential tool for shoreline fishing.'
  },
  {
    id: 'craft_berry_tonic',
    output: 'berry_tonic',
    count: 1,
    unique: false,
    cost: { berries: 3, crystal: 1 },
    desc: 'Potent herbal elixir (+45 HP).'
  },
  {
    id: 'craft_axe_repair',
    output: 'axe',
    count: 1,
    unique: true,
    cost: { log: 2, stone: 2 },
    desc: 'Forge a sturdy iron hatchet.'
  },
  {
    id: 'craft_pickaxe_repair',
    output: 'pickaxe',
    count: 1,
    unique: true,
    cost: { log: 2, stone: 3 },
    desc: 'Forge a heavy mining pickaxe.'
  }
];

/* -------------------------------------------------------------------------
 * MODULE 2: PROCEDURAL RETRO WEB AUDIO SYNTHESIZER (OFFLINE SAFE)
 * ------------------------------------------------------------------------- */
class SoundEngine {
  constructor() {
    this.ctx = null;
  }
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }
  tone(freq, type, duration, vol = 0.12, slideTo = null) {
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, this.ctx.currentTime + duration);
      }
      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  }
  chop() { this.tone(160, 'square', 0.11, 0.14, 70); }
  mine() { this.tone(520, 'triangle', 0.14, 0.16, 180); }
  gather() { this.tone(440, 'sine', 0.12, 0.12, 660); }
  cast() { this.tone(280, 'sine', 0.25, 0.12, 580); }
  bite() {
    this.tone(780, 'square', 0.09, 0.18);
    setTimeout(() => this.tone(1040, 'square', 0.14, 0.2), 90);
  }
  catchSuccess(rarity) {
    if (rarity === 'legendary') {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 'triangle', 0.22, 0.18), i * 85));
    } else if (rarity === 'rare') {
      [440, 554, 659].forEach((f, i) => setTimeout(() => this.tone(f, 'triangle', 0.18, 0.15), i * 80));
    } else {
      this.tone(440, 'sine', 0.14, 0.14, 587);
    }
  }
  fail() { this.tone(220, 'sawtooth', 0.25, 0.12, 110); }
  questComplete() {
    [587, 740, 880, 1174].forEach((f, i) => setTimeout(() => this.tone(f, 'sine', 0.25, 0.16), i * 95));
  }
}
const sfx = new SoundEngine();

/* -------------------------------------------------------------------------
 * MODULE 3: 100x100 WORLD GENERATOR (MINICRAFT ZONES, RIVER/LAKE, LANDMARKS)
 * ------------------------------------------------------------------------- */
class WorldMap {
  constructor() {
    this.width = MAP_SIZE;
    this.height = MAP_SIZE;
    this.tiles = new Uint8Array(this.width * this.height);
    this.waterDepth = new Uint8Array(this.width * this.height); // 0=land, 1=shallow/foam, 2=deep
    this.nodes = [];
    this.deer = [];
    this.npcs = [];
    this.houses = [];
    this.campfire = { tx: 50, ty: 49, x: 50 * TILE_SIZE + 16, y: 49 * TILE_SIZE + 16 };
    this.shrine = { tx: 50, ty: 16, x: 50 * TILE_SIZE + 16, y: 16 * TILE_SIZE + 16 };
    this.worldTree = { tx: 50, ty: 10, x: 50 * TILE_SIZE + 16, y: 10 * TILE_SIZE + 16 };
    this.minimapCanvas = null;
    this.generate();
  }

  idx(tx, ty) {
    return ty * this.width + tx;
  }

  inBounds(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  getTile(tx, ty) {
    if (!this.inBounds(tx, ty)) return TILE.WATER;
    return this.tiles[this.idx(tx, ty)];
  }

  setTile(tx, ty, val) {
    if (this.inBounds(tx, ty)) {
      this.tiles[this.idx(tx, ty)] = val;
    }
  }

  hash(x, y) {
    let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  generate() {
    this.tiles.fill(TILE.GRASS);

    // 1. Border ocean/water rim (2 tiles)
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (x < 2 || y < 2 || x >= this.width - 2 || y >= this.height - 2) {
          this.setTile(x, y, TILE.WATER);
        }
      }
    }

    // 2. Minicraft-style Zone Grounding: Northern Sacred Woods (y: 4..26)
    for (let y = 4; y < 26; y++) {
      for (let x = 18; x < 82; x++) {
        if (this.hash(x, y) > 0.25) this.setTile(x, y, TILE.FOREST_FLOOR);
      }
    }

    // 3. Carve Fixed River-to-Lake System (East & West Lakes + Winding River)
    // Western Lake (centered around x: 20, y: 54)
    for (let y = 42; y <= 66; y++) {
      for (let x = 9; x <= 31; x++) {
        const dx = (x - 20) / 10.5;
        const dy = (y - 54) / 10.5;
        const wobble = Math.sin(x * 0.4) * 0.12 + Math.cos(y * 0.4) * 0.12;
        if (dx * dx + dy * dy + wobble <= 1.0) {
          this.setTile(x, y, TILE.WATER);
        }
      }
    }

    // Eastern Lake (centered around x: 80, y: 52)
    for (let y = 39; y <= 65; y++) {
      for (let x = 68; x <= 92; x++) {
        const dx = (x - 80) / 11.2;
        const dy = (y - 52) / 11.2;
        const wobble = Math.cos(x * 0.35) * 0.12 + Math.sin(y * 0.35) * 0.12;
        if (dx * dx + dy * dy + wobble <= 1.0) {
          this.setTile(x, y, TILE.WATER);
        }
      }
    }

    // Connecting East-West River (flowing south of Central Village around y: 63..66)
    for (let x = 22; x <= 78; x++) {
      const riverY = Math.round(64 + Math.sin(x * 0.14) * 2.2);
      for (let dy = -1; dy <= 2; dy++) {
        this.setTile(x, riverY + dy, TILE.WATER);
      }
    }

    // Northern Brook feeding into Eastern Lake
    for (let y = 22; y <= 46; y++) {
      const brookX = Math.round(74 + Math.sin(y * 0.22) * 2.0);
      for (let dx = -1; dx <= 1; dx++) {
        this.setTile(brookX + dx, y, TILE.WATER);
      }
    }

    // Sandy shorelines around lakes
    for (let y = 3; y < this.height - 3; y++) {
      for (let x = 3; x < this.width - 3; x++) {
        if (this.getTile(x, y) === TILE.GRASS && this.hasAdjacentWater(x, y)) {
          if (this.hash(x, y) > 0.35) this.setTile(x, y, TILE.SAND);
        }
      }
    }

    // 4. Expanded Central Village (x: 38..62, y: 40..58)
    for (let y = 44; y <= 54; y++) {
      for (let x = 42; x <= 58; x++) {
        this.setTile(x, y, TILE.PATH);
      }
    }
    // North Road to World Tree & Shrine
    for (let y = 14; y <= 44; y++) {
      this.setTile(49, y, TILE.PATH);
      this.setTile(50, y, TILE.PATH);
      this.setTile(51, y, TILE.PATH);
    }
    // South Road across River to Southern Meadows (with Wooden Bridge)
    for (let y = 54; y <= 86; y++) {
      for (let x = 49; x <= 51; x++) {
        if (this.getTile(x, y) === TILE.WATER) {
          this.setTile(x, y, TILE.BRIDGE);
        } else {
          this.setTile(x, y, TILE.PATH);
        }
      }
    }
    // East-West Village Roads + Wooden Bridges over Lakes/Brook
    for (let x = 28; x <= 76; x++) {
      for (let y = 48; y <= 50; y++) {
        if (this.getTile(x, y) === TILE.WATER) {
          this.setTile(x, y, TILE.BRIDGE);
        } else {
          this.setTile(x, y, TILE.PATH);
        }
      }
    }

    // Build 4 Village Houses (Rendered using ./assets/processed/house_starter.png)
    this.houses = [];
    this.buildHouse(41, 40, 5, 4, 'Starter Cabin');
    this.buildHouse(54, 40, 5, 4, 'Craft Hall');
    this.buildHouse(41, 53, 5, 4, 'Elder Cottage');
    this.buildHouse(55, 53, 5, 4, "Angler's Lodge");

    // 5. Grand World Tree & Ancient Shrine Courtyard in the North
    for (let y = 8; y <= 19; y++) {
      for (let x = 44; x <= 56; x++) {
        const dx = x - 50;
        const dy = y - 13;
        if (dx * dx + dy * dy <= 36) {
          this.setTile(x, y, TILE.SHRINE_STONE);
        }
      }
    }

    // 6. Auto-Detect Water Depth (Shallow Foam vs Deep Water)
    this.computeWaterDepth();

    // 7. Populate Entities & Redistribute P04 Resources Cleanly
    this.populateWorldEntities();

    // 8. Build Cached OffscreenCanvas Minimap
    this.buildMinimapCache();
  }

  buildHouse(startX, startY, w, h, label) {
    for (let y = startY; y < startY + h; y++) {
      for (let x = startX; x < startX + w; x++) {
        if (y < startY + 2) {
          this.setTile(x, y, TILE.HOUSE_ROOF);
        } else {
          this.setTile(x, y, TILE.HOUSE_WALL);
        }
      }
    }
    const doorX = startX + Math.floor(w / 2);
    this.setTile(doorX, startY + h - 1, TILE.PATH);
    this.setTile(doorX, startY + h, TILE.PATH);
    this.houses.push({
      tx: startX,
      ty: startY,
      w,
      h,
      label,
      cx: (startX + w / 2) * TILE_SIZE,
      bottomY: (startY + h) * TILE_SIZE
    });
  }

  hasAdjacentWater(tx, ty) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (this.getTile(tx + dx, ty + dy) === TILE.WATER) return true;
      }
    }
    return false;
  }

  computeWaterDepth() {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.tiles[i] !== TILE.WATER) {
          this.waterDepth[i] = 0;
          continue;
        }
        let nearShore = false;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nt = this.getTile(x + dx, y + dy);
            if (nt !== TILE.WATER && nt !== TILE.BRIDGE) {
              nearShore = true;
              break;
            }
          }
          if (nearShore) break;
        }
        this.waterDepth[i] = nearShore ? 1 : 2;
      }
    }
  }

  isWalkable(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    const t = this.getTile(tx, ty);
    if (t === TILE.WATER || t === TILE.HOUSE_WALL || t === TILE.HOUSE_ROOF || t === TILE.FENCE) {
      return false;
    }
    for (let n of this.nodes) {
      if (!n.depleted && n.tx === tx && n.ty === ty) return false;
    }
    if (Math.abs(tx - this.worldTree.tx) <= 1 && Math.abs(ty - this.worldTree.ty) <= 1) {
      return false;
    }
    return true;
  }

  populateWorldEntities() {
    this.nodes = [];
    this.npcs = [
      {
        id: 'elder_moss',
        name: 'Elder Moss',
        tx: 47,
        ty: 48,
        x: 47 * TILE_SIZE + 16,
        y: 48 * TILE_SIZE + 16,
        role: 'Village Sage'
      },
      {
        id: 'angler_finn',
        name: 'Angler Finn',
        tx: 65,
        ty: 50,
        x: 65 * TILE_SIZE + 16,
        y: 50 * TILE_SIZE + 16,
        role: 'Master Fisherman'
      }
    ];

    // Clean Zone-based P04 Resource Distribution
    for (let y = 5; y < this.height - 5; y++) {
      for (let x = 5; x < this.width - 5; x++) {
        const t = this.getTile(x, y);
        if (t !== TILE.GRASS && t !== TILE.FOREST_FLOOR) continue;

        if (x >= 38 && x <= 62 && y >= 38 && y <= 59) continue;
        if (x >= 42 && x <= 58 && y >= 6 && y <= 20) continue;

        const r = this.hash(x * 1.7, y * 2.3);

        if (y < 32) {
          if (r < 0.045) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'crystal_ore', tx: x, ty: y, hp: 4, maxHp: 4, depleted: false, respawn: 0 });
          } else if (r < 0.14) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'tree_ancient', tx: x, ty: y, hp: 4, maxHp: 4, depleted: false, respawn: 0 });
          } else if (r < 0.19) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'bush_berry', tx: x, ty: y, hp: 1, maxHp: 1, depleted: false, respawn: 0 });
          }
        } else if (y <= 68) {
          if (r < 0.06) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'tree_oak', tx: x, ty: y, hp: 3, maxHp: 3, depleted: false, respawn: 0 });
          } else if (r < 0.095) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'rock_boulder', tx: x, ty: y, hp: 3, maxHp: 3, depleted: false, respawn: 0 });
          } else if (r < 0.125) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'bush_berry', tx: x, ty: y, hp: 1, maxHp: 1, depleted: false, respawn: 0 });
          }
        } else {
          if (r < 0.05) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'rock_boulder', tx: x, ty: y, hp: 3, maxHp: 3, depleted: false, respawn: 0 });
          } else if (r < 0.09) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'bush_berry', tx: x, ty: y, hp: 1, maxHp: 1, depleted: false, respawn: 0 });
          } else if (r < 0.13) {
            this.nodes.push({ id: `node_${x}_${y}`, type: 'tree_oak', tx: x, ty: y, hp: 3, maxHp: 3, depleted: false, respawn: 0 });
          }
        }
      }
    }

    const deerSpawns = [
      { x: 34, y: 28 }, { x: 64, y: 26 }, { x: 35, y: 74 }, { x: 66, y: 76 }, { x: 25, y: 36 }
    ];
    this.deer = deerSpawns.map((s, idx) => ({
      id: `deer_${idx}`,
      x: s.x * TILE_SIZE + 16,
      y: s.y * TILE_SIZE + 16,
      vx: 0,
      vy: 0,
      timer: 1 + idx * 0.7,
      dir: 1
    }));
  }

  buildMinimapCache() {
    const off = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(this.width, this.height)
      : document.createElement('canvas');
    off.width = this.width;
    off.height = this.height;
    const mctx = off.getContext('2d');

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const t = this.getTile(x, y);
        const depth = this.waterDepth[this.idx(x, y)];
        if (t === TILE.WATER) {
          mctx.fillStyle = depth === 1 ? '#5ec8e5' : '#247ba0';
        } else if (t === TILE.BRIDGE) {
          mctx.fillStyle = '#b45309';
        } else if (t === TILE.PATH) {
          mctx.fillStyle = '#94a3b8';
        } else if (t === TILE.SAND) {
          mctx.fillStyle = '#eab308';
        } else if (t === TILE.FOREST_FLOOR) {
          mctx.fillStyle = '#1e4620';
        } else if (t === TILE.SHRINE_STONE) {
          mctx.fillStyle = '#cbd5e1';
        } else if (t === TILE.HOUSE_ROOF || t === TILE.HOUSE_WALL) {
          mctx.fillStyle = '#dc2626';
        } else {
          mctx.fillStyle = '#2d6a4f';
        }
        mctx.fillRect(x, y, 1, 1);
      }
    }
    this.minimapCanvas = off;
  }

  getZoneName(tx, ty) {
    if (ty < 22 && tx >= 40 && tx <= 60) return 'World Tree & Shrine';
    if (ty < 28) return 'Northern Whisperwood';
    if (tx >= 38 && tx <= 62 && ty >= 38 && ty <= 59) return 'Central Village';
    if (tx < 34 && ty >= 40 && ty <= 68) return 'Western Mirror Lake';
    if (tx > 66 && ty >= 38 && ty <= 68) return 'Eastern Sunburst Lake';
    if (ty > 68) return 'Southern Stone Meadows';
    return 'Emerald Frontier';
  }
}

/* -------------------------------------------------------------------------
 * MODULE 4: QUEST SYSTEM (P04 CORE + NEW P06 FISHING & SHRINE OFFERINGS)
 * ------------------------------------------------------------------------- */
const QUEST_DEFINITIONS = [
  {
    id: 'q_p04_basics',
    title: "Elder Moss's Welcome",
    giver: 'Elder Moss',
    desc: 'Gather basic timber and stone from the outskirts to prepare your tools.',
    objectives: [
      { type: 'have_item', item: 'log', target: 3, label: 'Oak Logs' },
      { type: 'have_item', item: 'stone', target: 2, label: 'Stone Chunks' }
    ],
    rewards: { berries: 4, crystal: 1 },
    rewardText: '4x Wild Berries, 1x Aether Crystal'
  },
  {
    id: 'q_p06_angler_start',
    title: 'First Cast at the River',
    giver: 'Angler Finn',
    desc: 'Craft an Angler Rod [C] and catch 3 fish from the East/West Lakes or River.',
    objectives: [
      { type: 'have_item', item: 'fishing_rod', target: 1, label: 'Craft Angler Rod' },
      { type: 'stat', stat: 'fishCaught', target: 3, label: 'Fish Caught' }
    ],
    rewards: { berry_tonic: 2, crystal: 1 },
    rewardText: '2x Berry Tonic, 1x Aether Crystal'
  },
  {
    id: 'q_p06_rare_catch',
    title: 'Rare Scales of the Deep',
    giver: 'Angler Finn',
    desc: 'Prove your patience by landing 2 Rare or Legendary fish.',
    objectives: [
      { type: 'stat', stat: 'rareFishCaught', target: 2, label: 'Rare+ Fish Caught' }
    ],
    rewards: { berry_tonic: 3, crystal: 2 },
    rewardText: '3x Berry Tonic, 2x Aether Crystal'
  },
  {
    id: 'q_p06_shrine_offering',
    title: 'Offering to the World Tree',
    giver: 'Ancient Shrine',
    desc: 'Present 2 Aether Crystals and 2 Rare/Legendary Fish at the Northern Shrine.',
    objectives: [
      { type: 'have_item', item: 'crystal', target: 2, label: 'Aether Crystals' },
      { type: 'have_rare_fish', target: 2, label: 'Rare/Legendary Fish in Bag' }
    ],
    consumeOnTurnIn: true,
    rewards: { fish_spirit: 1, berry_tonic: 3 },
    rewardText: 'World Spirit Salmon & Blessing of the Tree'
  }
];

/* -------------------------------------------------------------------------
 * MODULE 5: FISHING SYSTEM (4-STATE FSM + WEIGHTED 3-TIER LOOT)
 * ------------------------------------------------------------------------- */
class FishingSystem {
  constructor(game) {
    this.game = game;
    this.state = 'IDLE'; // IDLE | CAST | WAIT | BITE
    this.timer = 0;
    this.waitDuration = 0;
    this.catchWindow = 1.8; // 1.8s input window for PC & Mobile
    this.bobber = { x: 0, y: 0 };
    this.castStart = { x: 0, y: 0 };
    this.castProgress = 0;
    this.ripplePhase = 0;
  }

  isActive() {
    return this.state !== 'IDLE';
  }

  canStartFishing() {
    const p = this.game.player;
    if (p.equipped !== 'fishing_rod') return false;
    return this.getFacingWaterTile() !== null;
  }

  getFacingWaterTile() {
    const p = this.game.player;
    const ptx = Math.floor(p.x / TILE_SIZE);
    const pty = Math.floor(p.y / TILE_SIZE);
    const dirOffsets = {
      DOWN: [0, 1],
      UP: [0, -1],
      LEFT: [-1, 0],
      RIGHT: [1, 0]
    };
    const [dx, dy] = dirOffsets[p.facing] || [0, 1];

    for (let dist = 1; dist <= 2; dist++) {
      const tx = ptx + dx * dist;
      const ty = pty + dy * dist;
      if (this.game.world.getTile(tx, ty) === TILE.WATER) {
        return { tx, ty, x: tx * TILE_SIZE + 16, y: ty * TILE_SIZE + 16 };
      }
    }
    return null;
  }

  startCast() {
    const waterTarget = this.getFacingWaterTile();
    if (!waterTarget) {
      this.game.toast('Face the shoreline water with your Angler Rod!');
      return false;
    }
    this.state = 'CAST';
    this.castProgress = 0;
    this.castStart = { x: this.game.player.x, y: this.game.player.y - 12 };
    this.bobber = { x: waterTarget.x, y: waterTarget.y };
    this.waitDuration = 2.0 + Math.random() * 3.0; // 2-5 seconds
    this.timer = 0;
    sfx.cast();
    return true;
  }

  cancel(reason = null) {
    this.state = 'IDLE';
    this.timer = 0;
    this.castProgress = 0;
    this.updateMobileButton(false);
    if (reason) this.game.toast(reason);
  }

  onActionInput() {
    if (this.state === 'CAST' || this.state === 'WAIT') {
      this.cancel('Reeled in too early!');
      sfx.fail();
      return;
    }
    if (this.state === 'BITE') {
      this.resolveCatch();
    }
  }

  update(dt) {
    if (this.state === 'IDLE') return;
    this.ripplePhase += dt * 4;

    if (this.state === 'CAST') {
      this.castProgress += dt * 2.8;
      if (this.castProgress >= 1) {
        this.castProgress = 1;
        this.state = 'WAIT';
        this.timer = 0;
      }
    } else if (this.state === 'WAIT') {
      this.timer += dt;
      if (this.timer >= this.waitDuration) {
        this.state = 'BITE';
        this.timer = 0;
        sfx.bite();
        this.updateMobileButton(true);
      }
    } else if (this.state === 'BITE') {
      this.timer += dt;
      if (this.timer >= this.catchWindow) {
        this.updateMobileButton(false);
        this.cancel('The fish got away! (1.8s window)');
        sfx.fail();
      }
    }
  }

  updateMobileButton(isBite) {
    const btn = document.getElementById('btnTouchAction');
    if (!btn) return;
    if (isBite) {
      btn.classList.add('bite-alert');
      btn.textContent = 'PULL!';
    } else {
      btn.classList.remove('bite-alert');
      btn.textContent = 'ACT';
    }
  }

  rollLoot() {
    const totalWeight = FISH_POOL.reduce((acc, f) => acc + f.weight, 0); // 100
    let roll = Math.random() * totalWeight;
    for (const fish of FISH_POOL) {
      roll -= fish.weight;
      if (roll <= 0) return fish;
    }
    return ITEMS.fish_minnow;
  }

  resolveCatch() {
    this.updateMobileButton(false);
    const caught = this.rollLoot();
    this.game.addItem(caught.id, 1);
    this.game.stats.fishCaught = (this.game.stats.fishCaught || 0) + 1;
    if (caught.rarity === 'rare' || caught.rarity === 'legendary') {
      this.game.stats.rareFishCaught = (this.game.stats.rareFishCaught || 0) + 1;
    }
    sfx.catchSuccess(caught.rarity);
    this.game.spawnFloatingText(
      this.bobber.x,
      this.bobber.y - 16,
      `+${caught.name}!`,
      caught.rarity === 'legendary' ? '#fbbf24' : caught.rarity === 'rare' ? '#38bdf8' : '#f8fafc'
    );
    this.game.toast(`Caught [${caught.tier}] ${caught.icon} ${caught.name}!`);
    this.state = 'IDLE';
    this.game.refreshUI();
  }

  render(ctx, camX, camY) {
    if (this.state === 'IDLE') return;

    const p = this.game.player;
    const rodTipX = p.x + (p.facing === 'LEFT' ? -14 : p.facing === 'RIGHT' ? 14 : 6) - camX;
    const rodTipY = p.y - 18 - camY;

    const t = this.castProgress;
    const targetX = this.bobber.x - camX;
    const targetY = this.bobber.y - camY;
    const ctrlX = (rodTipX + targetX) * 0.5;
    const ctrlY = Math.min(rodTipY, targetY) - 42;

    const curX = (1 - t) * (1 - t) * rodTipX + 2 * (1 - t) * t * ctrlX + t * t * targetX;
    const curY = (1 - t) * (1 - t) * rodTipY + 2 * (1 - t) * t * ctrlY + t * t * targetY;

    if (this.state === 'WAIT' || this.state === 'BITE') {
      const maxR = this.state === 'BITE' ? 22 : 12;
      const r1 = ((this.ripplePhase % 1) * maxR);
      ctx.save();
      ctx.strokeStyle = this.state === 'BITE' ? 'rgba(251, 191, 36, 0.9)' : 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = this.state === 'BITE' ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(curX, curY + 2, r1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rodTipX, rodTipY);
    const sagY = this.state === 'BITE' ? 0 : Math.sin(this.ripplePhase * 0.8) * 4 + 8;
    ctx.quadraticCurveTo((rodTipX + curX) * 0.5, Math.max(rodTipY, curY) + sagY, curX, curY);
    ctx.stroke();

    const bobOffset = this.state === 'BITE' ? Math.sin(this.ripplePhase * 8) * 4 : Math.sin(this.ripplePhase) * 1.5;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(curX, curY + bobOffset, 4.5, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curX, curY + bobOffset, 4.5, 0, Math.PI);
    ctx.fill();

    if (this.state === 'BITE') {
      const alertY = p.y - 46 - camY + Math.sin(this.ripplePhase * 10) * 3;
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('!', p.x - camX, alertY);
      ctx.fillText('!', p.x - camX, alertY);

      const pct = Math.max(0, 1 - this.timer / this.catchWindow);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(p.x - 22 - camX, alertY + 6, 44, 6);
      ctx.fillStyle = pct > 0.35 ? '#10b981' : '#f43f5e';
      ctx.fillRect(p.x - 21 - camX, alertY + 7, 42 * pct, 4);
    }
    ctx.restore();
  }
}

/* -------------------------------------------------------------------------
 * MODULE 6: MAIN GAME CONTROLLER (SPRITE RENDERING, INPUT, SAVE/LOAD, UI)
 * ------------------------------------------------------------------------- */
class PixelWorldGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');
    assets.preloadAll();

    this.world = new WorldMap();
    this.fishing = new FishingSystem(this);

    this.player = {
      x: 50 * TILE_SIZE + 16,
      y: 51 * TILE_SIZE + 16,
      speed: 148,
      hp: 100,
      maxHp: 100,
      facing: 'DOWN',
      walkTime: 0,
      actionAnim: 0,
      equipped: 'axe'
    };

    this.inventory = {
      axe: 1,
      pickaxe: 1,
      berries: 2
    };
    this.hotbarSlots = ['axe', 'pickaxe', 'fishing_rod', 'berries', 'berry_tonic', null, null, null];
    this.selectedSlot = 0;

    this.quests = {
      activeId: 'q_p04_basics',
      completed: []
    };
    this.stats = {
      fishCaught: 0,
      rareFishCaught: 0,
      shrineBlessed: false
    };

    this.floatingTexts = [];
    this.keys = {};
    this.joyVec = { x: 0, y: 0 };
    this.time = 0;
    this.lastFrame = performance.now();

    this.bindEvents();
    this.loadFromStorage(true);
    this.resize();
    this.refreshUI();
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.ctx.imageSmoothingEnabled = false;
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys[code] = true;

      if (code >= 'Digit1' && code <= 'Digit8') {
        const idx = parseInt(code.replace('Digit', ''), 10) - 1;
        this.selectHotbarSlot(idx);
      }

      if (code === 'KeyE' || code === 'Space') {
        e.preventDefault();
        this.handlePrimaryAction();
      } else if (code === 'KeyF') {
        this.consumeSelectedFood();
      } else if (code === 'KeyC') {
        this.toggleModal('modalCraft');
      } else if (code === 'KeyQ') {
        this.toggleModal('modalQuests');
      } else if (code === 'Escape') {
        this.closeAllModals();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    document.getElementById('btnCraft').onclick = () => this.toggleModal('modalCraft');
    document.getElementById('btnQuests').onclick = () => this.toggleModal('modalQuests');
    document.getElementById('questTracker').onclick = () => this.toggleModal('modalQuests');
    document.getElementById('btnSave').onclick = () => {
      document.getElementById('saveJsonArea').value = this.serializeSave();
      this.toggleModal('modalSave');
    };

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.onclick = () => this.closeModal(btn.getAttribute('data-close'));
    });

    document.getElementById('btnQuickSave').onclick = () => {
      this.saveToStorage();
      document.getElementById('saveJsonArea').value = this.serializeSave();
      this.toast('Game saved to browser storage!');
    };
    document.getElementById('btnQuickLoad').onclick = () => {
      if (this.loadFromStorage(false)) {
        this.toast('Loaded saved game!');
        this.closeModal('modalSave');
      } else {
        this.toast('No saved game found in browser.');
      }
    };
    document.getElementById('btnExportJson').onclick = () => {
      const json = this.serializeSave();
      document.getElementById('saveJsonArea').value = json;
      navigator.clipboard?.writeText(json).catch(() => {});
      this.toast('Save JSON exported & copied!');
    };
    document.getElementById('btnImportJson').onclick = () => {
      const raw = document.getElementById('saveJsonArea').value.trim();
      if (this.importSaveJson(raw)) {
        this.toast('Save JSON imported successfully!');
        this.closeModal('modalSave');
      } else {
        this.toast('Invalid Save JSON format.');
      }
    };

    this.bindMobileControls();
  }

  bindMobileControls() {
    const zone = document.getElementById('joystickZone');
    const knob = document.getElementById('joystickKnob');
    let activeTouchId = null;

    const updateStick = (clientX, clientY) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = 36;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyVec.x = dx / maxR;
      this.joyVec.y = dy / maxR;
    };

    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      activeTouchId = t.identifier;
      updateStick(t.clientX, t.clientY);
    }, { passive: false });

    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === activeTouchId) updateStick(t.clientX, t.clientY);
      }
    }, { passive: false });

    const resetStick = () => {
      activeTouchId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    };
    zone.addEventListener('touchend', resetStick);
    zone.addEventListener('touchcancel', resetStick);

    document.getElementById('btnTouchAction').onclick = () => this.handlePrimaryAction();
    document.getElementById('btnTouchUse').onclick = () => this.consumeSelectedFood();
  }

  selectHotbarSlot(idx) {
    this.selectedSlot = idx;
    const itemId = this.hotbarSlots[idx];
    if (itemId && this.inventory[itemId] > 0) {
      this.player.equipped = itemId;
    }
    this.refreshHotbar();
  }

  addItem(itemId, qty = 1) {
    this.inventory[itemId] = (this.inventory[itemId] || 0) + qty;
    if (!this.hotbarSlots.includes(itemId)) {
      const emptyIdx = this.hotbarSlots.findIndex((s) => s === null);
      if (emptyIdx !== -1) {
        this.hotbarSlots[emptyIdx] = itemId;
      }
    }
    if (itemId === 'fishing_rod' && !this.player.equipped) {
      this.player.equipped = 'fishing_rod';
    }
    this.refreshUI();
  }

  removeItem(itemId, qty = 1) {
    if (!this.inventory[itemId]) return false;
    this.inventory[itemId] -= qty;
    if (this.inventory[itemId] <= 0) {
      delete this.inventory[itemId];
      const slotIdx = this.hotbarSlots.indexOf(itemId);
      if (slotIdx !== -1 && !['axe', 'pickaxe', 'fishing_rod'].includes(itemId)) {
        this.hotbarSlots[slotIdx] = null;
      }
    }
    this.refreshUI();
    return true;
  }

  consumeSelectedFood() {
    const itemId = this.hotbarSlots[this.selectedSlot];
    const def = ITEMS[itemId];
    if (!def || !def.heal || !this.inventory[itemId]) {
      this.toast('Select a fish, berry, or tonic in hotbar to eat!');
      return;
    }
    if (this.player.hp >= this.player.maxHp) {
      this.toast('HP is already full!');
      return;
    }
    this.removeItem(itemId, 1);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + def.heal);
    sfx.gather();
    this.spawnFloatingText(this.player.x, this.player.y - 24, `+${def.heal} HP`, '#10b981');
    this.refreshUI();
  }

  handlePrimaryAction() {
    if (this.fishing.isActive()) {
      this.fishing.onActionInput();
      return;
    }

    for (const npc of this.world.npcs) {
      if (Math.hypot(this.player.x - npc.x, this.player.y - npc.y) < 52) {
        this.openNpcDialogue(npc);
        return;
      }
    }

    if (Math.hypot(this.player.x - this.world.shrine.x, this.player.y - this.world.shrine.y) < 60) {
      this.openShrineModal();
      return;
    }

    const equippedId = this.hotbarSlots[this.selectedSlot] || this.player.equipped;
    this.player.equipped = equippedId;
    if (equippedId === 'fishing_rod') {
      if (this.fishing.startCast()) return;
    }

    const targetNode = this.getFacingResourceNode();
    if (targetNode) {
      this.harvestNode(targetNode, equippedId);
      return;
    }

    if (ITEMS[equippedId]?.heal) {
      this.consumeSelectedFood();
    }
  }

  getFacingResourceNode() {
    const dirOffsets = { DOWN: [0, 1], UP: [0, -1], LEFT: [-1, 0], RIGHT: [1, 0] };
    const [dx, dy] = dirOffsets[this.player.facing] || [0, 1];
    const checkX = this.player.x + dx * 26;
    const checkY = this.player.y + dy * 26;
    const tx = Math.floor(checkX / TILE_SIZE);
    const ty = Math.floor(checkY / TILE_SIZE);

    for (const node of this.world.nodes) {
      if (!node.depleted && node.tx === tx && node.ty === ty) {
        return node;
      }
    }
    return null;
  }

  harvestNode(node, toolId) {
    this.player.actionAnim = 0.25;

    if (node.type === 'bush_berry') {
      node.depleted = true;
      node.respawn = 25;
      this.addItem('berries', 2);
      sfx.gather();
      this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, '+2 Berries', '#fb7185');
      return;
    }

    if (node.type === 'tree_oak' || node.type === 'tree_ancient') {
      if (toolId !== 'axe') {
        this.toast('Equip Iron Hatchet [1] to chop trees!');
        return;
      }
      node.hp--;
      sfx.chop();
      if (node.hp <= 0) {
        node.depleted = true;
        node.respawn = 35;
        const yieldQty = node.type === 'tree_ancient' ? 3 : 2;
        this.addItem('log', yieldQty);
        this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, `+${yieldQty} Oak Log`, '#f59e0b');
      } else {
        this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, 'Chop!', '#e2e8f0');
      }
      return;
    }

    if (node.type === 'rock_boulder' || node.type === 'crystal_ore') {
      if (toolId !== 'pickaxe') {
        this.toast('Equip Miner Pickaxe [2] to mine stone!');
        return;
      }
      node.hp--;
      sfx.mine();
      if (node.hp <= 0) {
        node.depleted = true;
        node.respawn = 40;
        if (node.type === 'crystal_ore') {
          this.addItem('crystal', 1);
          this.addItem('stone', 1);
          this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, '+1 Aether Crystal', '#38bdf8');
        } else {
          this.addItem('stone', 2);
          this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, '+2 Stone', '#cbd5e1');
        }
      } else {
        this.spawnFloatingText(node.tx * TILE_SIZE + 16, node.ty * TILE_SIZE, 'Clink!', '#38bdf8');
      }
    }
  }

  /* -----------------------------------------------------------------------
   * QUEST EVALUATION & NPC / SHRINE INTERACTIONS
   * ----------------------------------------------------------------------- */
  getActiveQuest() {
    return QUEST_DEFINITIONS.find((q) => q.id === this.quests.activeId) || null;
  }

  getRareFishCountInBag() {
    let sum = 0;
    for (const [id, qty] of Object.entries(this.inventory)) {
      const item = ITEMS[id];
      if (item && item.tier && (item.rarity === 'rare' || item.rarity === 'legendary')) {
        sum += qty;
      }
    }
    return sum;
  }

  evaluateObjective(obj) {
    let current = 0;
    if (obj.type === 'have_item') {
      current = this.inventory[obj.item] || 0;
    } else if (obj.type === 'stat') {
      current = this.stats[obj.stat] || 0;
    } else if (obj.type === 'have_rare_fish') {
      current = this.getRareFishCountInBag();
    }
    return {
      current: Math.min(current, obj.target),
      raw: current,
      target: obj.target,
      done: current >= obj.target
    };
  }

  isQuestReadyToTurnIn(quest) {
    if (!quest) return false;
    return quest.objectives.every((o) => this.evaluateObjective(o).done);
  }

  completeQuest(quest) {
    if (!this.isQuestReadyToTurnIn(quest)) return;

    if (quest.consumeOnTurnIn) {
      this.removeItem('crystal', 2);
      let neededRare = 2;
      for (const [id, qty] of Object.entries({ ...this.inventory })) {
        const item = ITEMS[id];
        if (item && item.tier && (item.rarity === 'rare' || item.rarity === 'legendary') && neededRare > 0) {
          const take = Math.min(qty, neededRare);
          this.removeItem(id, take);
          neededRare -= take;
        }
      }
      this.stats.shrineBlessed = true;
    }

    for (const [rId, rQty] of Object.entries(quest.rewards)) {
      this.addItem(rId, rQty);
    }

    if (!this.quests.completed.includes(quest.id)) {
      this.quests.completed.push(quest.id);
    }

    const nextQuest = QUEST_DEFINITIONS.find((q) => !this.quests.completed.includes(q.id));
    this.quests.activeId = nextQuest ? nextQuest.id : null;

    sfx.questComplete();
    this.toast(`Quest Completed: ${quest.title}!`);
    this.saveToStorage();
    this.refreshUI();
  }

  openNpcDialogue(npc) {
    const titleEl = document.getElementById('interactTitle');
    const bodyEl = document.getElementById('interactBody');

    if (npc.id === 'elder_moss') {
      titleEl.innerHTML = `<img src="./assets/processed/portrait_moss.png" onerror="this.style.display='none'" /> ${npc.name} — ${npc.role}`;
    } else {
      titleEl.textContent = `${npc.name} — ${npc.role}`;
    }

    const activeQ = this.getActiveQuest();
    let html = '';

    if (npc.id === 'elder_moss') {
      html += `<p style="color:#cbd5e1;line-height:1.5;margin:0;">"Welcome to our expanded valley, traveler! Beyond our central village lie two crystal-clear lakes to the East and West, and the grand World Tree to the North. Speak with Angler Finn by the Eastern Bridge to master fishing."</p>`;
    } else {
      html += `<p style="color:#cbd5e1;line-height:1.5;margin:0;">"Ahoy! Craft an <b>Angler Rod</b> (3 Oak Logs + 1 Stone) in your Craft menu [C], then stand at any shoreline and cast your line. Watch for the <b>!</b> alert and reel in within 1.8 seconds!"</p>`;
    }

    if (activeQ && activeQ.giver === npc.name) {
      const ready = this.isQuestReadyToTurnIn(activeQ);
      html += `
        <div class="list-item rarity-rare">
          <div class="item-info">
            <h4>📜 ${activeQ.title}</h4>
            <p>${activeQ.desc}</p>
            <p style="color:#fbbf24;margin-top:4px;">Reward: ${activeQ.rewardText}</p>
          </div>
          <button class="action-btn gold" id="btnTurnInNpc" ${ready ? '' : 'disabled'}>
            ${ready ? 'Complete Quest' : 'In Progress'}
          </button>
        </div>
      `;
    }

    bodyEl.innerHTML = html;
    this.openModal('modalInteract');

    const turnBtn = document.getElementById('btnTurnInNpc');
    if (turnBtn) {
      turnBtn.onclick = () => {
        this.completeQuest(activeQ);
        this.closeModal('modalInteract');
      };
    }
  }

  openShrineModal() {
    const titleEl = document.getElementById('interactTitle');
    const bodyEl = document.getElementById('interactBody');
    titleEl.textContent = 'Ancient Shrine of the World Tree';

    const shrineQuest = QUEST_DEFINITIONS.find((q) => q.id === 'q_p06_shrine_offering');
    const isCompleted = this.quests.completed.includes('q_p06_shrine_offering');
    const ready = !isCompleted && this.isQuestReadyToTurnIn(shrineQuest);

    let html = `
      <p style="color:#cbd5e1;line-height:1.5;margin:0;">
        Towering roots of the World Tree embrace this sacred altar. Waters shimmer with ancient energy.
      </p>
    `;

    if (!isCompleted) {
      html += `
        <div class="list-item rarity-legendary">
          <div class="item-info">
            <h4>✨ Sacred Offering Ritual</h4>
            <p>Offer 2x Aether Crystals and 2x Rare/Legendary Fish to awaken the World Spirit.</p>
          </div>
          <button class="action-btn gold" id="btnShrineOffer" ${ready ? '' : 'disabled'}>
            ${ready ? 'Make Offering' : 'Need 2 Crystals & 2 Rare Fish'}
          </button>
        </div>
      `;
    } else {
      html += `
        <div class="list-item rarity-legendary">
          <div class="item-info">
            <h4>🌟 World Tree Blessed</h4>
            <p>The Shrine radiates warmth, restoring your vitality to full.</p>
          </div>
          <button class="action-btn" id="btnShrineHeal">Restore Full HP</button>
        </div>
      `;
    }

    bodyEl.innerHTML = html;
    this.openModal('modalInteract');

    const offerBtn = document.getElementById('btnShrineOffer');
    if (offerBtn) {
      offerBtn.onclick = () => {
        this.quests.activeId = 'q_p06_shrine_offering';
        this.completeQuest(shrineQuest);
        this.closeModal('modalInteract');
      };
    }
    const healBtn = document.getElementById('btnShrineHeal');
    if (healBtn) {
      healBtn.onclick = () => {
        this.player.hp = this.player.maxHp;
        sfx.questComplete();
        this.toast('Vitality fully restored by the World Tree!');
        this.refreshUI();
        this.closeModal('modalInteract');
      };
    }
  }

  /* -----------------------------------------------------------------------
   * BACKWARD-COMPATIBLE SAVE / LOAD (P04 + P05 + P06)
   * ----------------------------------------------------------------------- */
  serializeSave() {
    const payload = {
      version: 'P06',
      timestamp: Date.now(),
      player: {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        facing: this.player.facing,
        equipped: this.player.equipped
      },
      inventory: this.inventory,
      hotbarSlots: this.hotbarSlots,
      quests: this.quests,
      stats: this.stats
    };
    return JSON.stringify(payload, null, 2);
  }

  saveToStorage() {
    try {
      localStorage.setItem(SAVE_KEY, this.serializeSave());
    } catch (e) {}
  }

  loadFromStorage(silent = false) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      return this.importSaveJson(raw, silent);
    } catch (e) {
      return false;
    }
  }

  importSaveJson(raw, silent = false) {
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return false;

      if (data.player) {
        const px = Number(data.player.x);
        const py = Number(data.player.y);
        if (px > 64 && px < (MAP_SIZE - 2) * TILE_SIZE && py > 64 && py < (MAP_SIZE - 2) * TILE_SIZE) {
          this.player.x = px;
          this.player.y = py;
        }
        if (typeof data.player.hp === 'number') this.player.hp = data.player.hp;
        if (typeof data.player.maxHp === 'number') this.player.maxHp = data.player.maxHp;
        if (data.player.facing) this.player.facing = data.player.facing;
        if (data.player.equipped) this.player.equipped = data.player.equipped;
      }

      if (data.inventory && typeof data.inventory === 'object') {
        this.inventory = { ...data.inventory };
      }
      if (Array.isArray(data.hotbarSlots) && data.hotbarSlots.length === 8) {
        this.hotbarSlots = [...data.hotbarSlots];
      }
      if (data.quests) {
        this.quests.activeId = data.quests.activeId || 'q_p04_basics';
        this.quests.completed = Array.isArray(data.quests.completed) ? data.quests.completed : [];
      }
      if (data.stats) {
        this.stats = { ...this.stats, ...data.stats };
      }

      this.refreshUI();
      return true;
    } catch (e) {
      return false;
    }
  }

  /* -----------------------------------------------------------------------
   * UI & HUD RENDERING (RARITY BORDERS, QUEST TRACKER, MINIMAP)
   * ----------------------------------------------------------------------- */
  refreshUI() {
    const hpPct = Math.max(0, Math.min(100, (this.player.hp / this.player.maxHp) * 100));
    document.getElementById('hpBar').style.width = `${hpPct}%`;
    document.getElementById('hpText').textContent = `HP ${this.player.hp}/${this.player.maxHp}`;

    const ptx = Math.floor(this.player.x / TILE_SIZE);
    const pty = Math.floor(this.player.y / TILE_SIZE);
    document.getElementById('coordText').textContent = `X:${ptx} Y:${pty}`;
    document.getElementById('zoneLabel').textContent = this.world.getZoneName(ptx, pty);

    const activeQ = this.getActiveQuest();
    const qtTitle = document.getElementById('qtTitle');
    const qtObjBox = document.getElementById('qtObjectives');
    if (activeQ) {
      qtTitle.textContent = activeQ.title;
      qtObjBox.innerHTML = activeQ.objectives.map((obj) => {
        const res = this.evaluateObjective(obj);
        return `
          <div class="qt-obj">
            <span>${obj.label}</span>
            <span class="qt-count ${res.done ? 'done' : ''}">${res.current}/${res.target}</span>
          </div>
        `;
      }).join('');
    } else {
      qtTitle.textContent = 'All Quests Completed!';
      qtObjBox.innerHTML = `<div class="qt-obj"><span>Explore & catch legendary fish!</span><span class="qt-count done">★</span></div>`;
    }

    this.refreshHotbar();
  }

  renderItemIconHtml(item) {
    if (!item) return '';
    if (item.img) {
      return `<img src="${item.img}" alt="${item.name}" onerror="this.outerHTML='${item.icon}'" />`;
    }
    return item.icon;
  }

  refreshHotbar() {
    const bar = document.getElementById('hotbar');
    bar.innerHTML = this.hotbarSlots.map((itemId, idx) => {
      const item = itemId ? ITEMS[itemId] : null;
      const count = itemId ? (this.inventory[itemId] || 0) : 0;
      const hasItem = item && count > 0;
      const rarityClass = hasItem ? `rarity-${item.rarity}` : '';
      const activeClass = idx === this.selectedSlot ? 'active' : '';
      return `
        <div class="slot ${rarityClass} ${activeClass}" data-slot="${idx}" title="${hasItem ? item.name : 'Empty Slot'}">
          <span class="slot-key">${idx + 1}</span>
          <span class="slot-icon">${hasItem ? this.renderItemIconHtml(item) : ''}</span>
          <span class="slot-count">${hasItem && item.type !== 'tool' ? count : ''}</span>
        </div>
      `;
    }).join('');

    bar.querySelectorAll('.slot').forEach((el) => {
      el.onclick = () => this.selectHotbarSlot(parseInt(el.getAttribute('data-slot'), 10));
    });
  }

  renderCraftModal() {
    const body = document.getElementById('craftModalBody');
    let html = `<div style="font-size:12px;color:#94a3b8;font-weight:700;text-transform:uppercase;">Crafting Recipes</div>`;

    for (const rec of RECIPES) {
      const outItem = ITEMS[rec.output];
      const alreadyOwned = rec.unique && (this.inventory[rec.output] || 0) > 0;
      const canAfford = Object.entries(rec.cost).every(([k, v]) => (this.inventory[k] || 0) >= v);
      const costStr = Object.entries(rec.cost).map(([k, v]) => `${v}x ${ITEMS[k].name}`).join(', ');

      html += `
        <div class="list-item rarity-${outItem.rarity}">
          <div class="item-info">
            <h4>${outItem.icon} ${outItem.name}</h4>
            <p>${rec.desc} <br/><b>Cost:</b> ${costStr}</p>
          </div>
          <button class="action-btn" data-recipe="${rec.id}" ${(!canAfford || alreadyOwned) ? 'disabled' : ''}>
            ${alreadyOwned ? 'Crafted' : 'Craft'}
          </button>
        </div>
      `;
    }

    html += `<div style="font-size:12px;color:#94a3b8;font-weight:700;text-transform:uppercase;margin-top:8px;">Backpack & Fish Collection</div>`;
    const ownedIds = Object.keys(this.inventory).filter((id) => this.inventory[id] > 0);
    if (ownedIds.length === 0) {
      html += `<p style="color:#64748b;font-size:13px;">Your backpack is empty.</p>`;
    } else {
      for (const id of ownedIds) {
        const it = ITEMS[id];
        if (!it) continue;
        html += `
          <div class="list-item rarity-${it.rarity}">
            <div class="item-info">
              <h4>${it.icon} ${it.name} <span style="color:#38bdf8;font-size:12px;">x${this.inventory[id]}</span></h4>
              <p>${it.desc}</p>
            </div>
            ${it.heal ? `<button class="action-btn gold" data-eat="${id}">Eat (+${it.heal} HP)</button>` : ''}
          </div>
        `;
      }
    }

    body.innerHTML = html;

    body.querySelectorAll('[data-recipe]').forEach((btn) => {
      btn.onclick = () => {
        const rec = RECIPES.find((r) => r.id === btn.getAttribute('data-recipe'));
        if (!rec) return;
        for (const [k, v] of Object.entries(rec.cost)) this.removeItem(k, v);
        this.addItem(rec.output, rec.count);
        sfx.questComplete();
        this.toast(`Crafted ${ITEMS[rec.output].name}!`);
        this.renderCraftModal();
      };
    });

    body.querySelectorAll('[data-eat]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-eat');
        const it = ITEMS[id];
        if (this.player.hp >= this.player.maxHp) {
          this.toast('HP is already full!');
          return;
        }
        this.removeItem(id, 1);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + it.heal);
        sfx.gather();
        this.renderCraftModal();
      };
    });
  }

  renderQuestModal() {
    const body = document.getElementById('questModalBody');
    body.innerHTML = QUEST_DEFINITIONS.map((q) => {
      const isDone = this.quests.completed.includes(q.id);
      const isCurrent = this.quests.activeId === q.id;
      const objHtml = q.objectives.map((o) => {
        const ev = this.evaluateObjective(o);
        return `<span style="margin-right:10px;color:${ev.done || isDone ? '#10b981' : '#cbd5e1'};">• ${o.label}: ${isDone ? o.target : ev.current}/${o.target}</span>`;
      }).join('');

      return `
        <div class="list-item ${isCurrent ? 'rarity-rare' : isDone ? 'rarity-common' : 'rarity-legendary'}">
          <div class="item-info">
            <h4>${isDone ? '✅' : isCurrent ? '📍' : '🔒'} ${q.title} <span style="font-size:11px;color:#94a3b8;">(${q.giver})</span></h4>
            <p>${q.desc}</p>
            <div style="font-size:12px;margin-top:6px;">${objHtml}</div>
            <p style="color:#fbbf24;margin-top:4px;">Reward: ${q.rewardText}</p>
          </div>
          ${!isDone && !isCurrent ? `<button class="action-btn" data-track="${q.id}">Track</button>` : ''}
        </div>
      `;
    }).join('');

    body.querySelectorAll('[data-track]').forEach((btn) => {
      btn.onclick = () => {
        this.quests.activeId = btn.getAttribute('data-track');
        this.refreshUI();
        this.renderQuestModal();
      };
    });
  }

  toggleModal(id) {
    const el = document.getElementById(id);
    const willOpen = !el.classList.contains('open');
    this.closeAllModals();
    if (willOpen) this.openModal(id);
  }

  openModal(id) {
    if (id === 'modalCraft') this.renderCraftModal();
    if (id === 'modalQuests') this.renderQuestModal();
    document.getElementById(id).classList.add('open');
  }

  closeModal(id) {
    document.getElementById(id).classList.remove('open');
  }

  closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.remove('open'));
  }

  toast(msg) {
    const feed = document.getElementById('toastFeed');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    feed.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  spawnFloatingText(x, y, text, color = '#fff') {
    this.floatingTexts.push({ x, y, text, color, life: 1.1 });
  }

  /* -----------------------------------------------------------------------
   * GAME UPDATE LOOP
   * ----------------------------------------------------------------------- */
  update(dt) {
    this.time += dt;
    this.fishing.update(dt);

    for (const n of this.world.nodes) {
      if (n.depleted) {
        n.respawn -= dt;
        if (n.respawn <= 0) {
          n.depleted = false;
          n.hp = n.maxHp;
        }
      }
    }

    for (const d of this.world.deer) {
      d.timer -= dt;
      if (d.timer <= 0) {
        d.timer = 1.5 + Math.random() * 2.5;
        if (Math.random() < 0.45) {
          d.vx = 0;
          d.vy = 0;
        } else {
          const ang = Math.random() * Math.PI * 2;
          d.vx = Math.cos(ang) * 34;
          d.vy = Math.sin(ang) * 34;
          d.dir = d.vx < 0 ? -1 : 1;
        }
      }
      const nx = d.x + d.vx * dt;
      const ny = d.y + d.vy * dt;
      if (this.world.isWalkable(Math.floor(nx / TILE_SIZE), Math.floor(ny / TILE_SIZE))) {
        d.x = nx;
        d.y = ny;
      } else {
        d.vx = -d.vx;
        d.vy = -d.vy;
      }
    }

    let mx = this.joyVec.x;
    let my = this.joyVec.y;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) my -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) my += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;

    const len = Math.hypot(mx, my);
    if (len > 0.05) {
      if (this.fishing.isActive()) {
        this.fishing.cancel();
      }
      mx /= Math.max(1, len);
      my /= Math.max(1, len);

      if (Math.abs(my) >= Math.abs(mx)) {
        this.player.facing = my < 0 ? 'UP' : 'DOWN';
      } else {
        this.player.facing = mx < 0 ? 'LEFT' : 'RIGHT';
      }

      const stepX = mx * this.player.speed * dt;
      const stepY = my * this.player.speed * dt;

      if (this.canMoveTo(this.player.x + stepX, this.player.y)) {
        this.player.x += stepX;
      }
      if (this.canMoveTo(this.player.x, this.player.y + stepY)) {
        this.player.y += stepY;
      }
      this.player.walkTime += dt * 9;
    } else {
      this.player.walkTime = 0;
    }

    if (this.player.actionAnim > 0) {
      this.player.actionAnim = Math.max(0, this.player.actionAnim - dt);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 26 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    this.updateContextPrompt();
    this.refreshUI();
  }

  canMoveTo(px, py) {
    const pad = 9;
    const corners = [
      [px - pad, py - 4],
      [px + pad, py - 4],
      [px - pad, py + 10],
      [px + pad, py + 10]
    ];
    return corners.every(([cx, cy]) => this.world.isWalkable(Math.floor(cx / TILE_SIZE), Math.floor(cy / TILE_SIZE)));
  }

  updateContextPrompt() {
    const el = document.getElementById('contextPrompt');
    if (this.fishing.state === 'BITE') {
      el.textContent = '🐟 FISH ON! Press [E] / [Space] or [PULL!] NOW!';
      el.classList.add('visible');
      return;
    }
    if (this.fishing.isActive()) {
      el.textContent = 'Waiting for a bite... (Move to cancel)';
      el.classList.add('visible');
      return;
    }
    for (const npc of this.world.npcs) {
      if (Math.hypot(this.player.x - npc.x, this.player.y - npc.y) < 52) {
        el.textContent = `Press [E] to speak with ${npc.name}`;
        el.classList.add('visible');
        return;
      }
    }
    if (Math.hypot(this.player.x - this.world.shrine.x, this.player.y - this.world.shrine.y) < 60) {
      el.textContent = 'Press [E] to commune with the Ancient Shrine';
      el.classList.add('visible');
      return;
    }
    if (this.fishing.canStartFishing()) {
      el.textContent = '🎣 Shoreline detected! Press [E] / [Space] to Cast Rod';
      el.classList.add('visible');
      return;
    }
    const node = this.getFacingResourceNode();
    if (node) {
      const labels = {
        tree_oak: 'Chop Oak Tree [E]',
        tree_ancient: 'Chop Ancient Tree [E]',
        rock_boulder: 'Mine Boulder [E]',
        crystal_ore: 'Mine Aether Crystal [E]',
        bush_berry: 'Harvest Berries [E]'
      };
      el.textContent = labels[node.type] || 'Interact [E]';
      el.classList.add('visible');
      return;
    }
    el.classList.remove('visible');
  }

  /* -----------------------------------------------------------------------
   * CANVAS 2D RENDERER (REAL PROJECT SPRITES + PROCEDURAL WATER SHADER)
   * ----------------------------------------------------------------------- */
  render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    const camX = Math.max(0, Math.min(MAP_SIZE * TILE_SIZE - w, Math.round(this.player.x - w / 2)));
    const camY = Math.max(0, Math.min(MAP_SIZE * TILE_SIZE - h, Math.round(this.player.y - h / 2)));

    ctx.fillStyle = '#14261c';
    ctx.fillRect(0, 0, w, h);

    const startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
    const endCol = Math.min(MAP_SIZE - 1, Math.ceil((camX + w) / TILE_SIZE));
    const startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
    const endRow = Math.min(MAP_SIZE - 1, Math.ceil((camY + h) / TILE_SIZE));

    // 1. Render Terrain & Procedural Animated Water Shader
    for (let ty = startRow; ty <= endRow; ty++) {
      for (let tx = startCol; tx <= endCol; tx++) {
        const sx = tx * TILE_SIZE - camX;
        const sy = ty * TILE_SIZE - camY;
        const t = this.world.getTile(tx, ty);

        if (t === TILE.WATER) {
          this.renderWaterTile(ctx, tx, ty, sx, sy);
        } else {
          this.renderLandTile(ctx, t, tx, ty, sx, sy);
        }
      }
    }

    // 2. Render Depth-Sorted World Objects using ./assets/processed/ sprites
    const renderables = [];

    // Village Houses (./assets/processed/house_starter.png)
    for (const house of this.world.houses) {
      renderables.push({
        y: house.bottomY,
        draw: () => this.renderHouse(ctx, house, camX, camY)
      });
    }

    // Central Village Campfire (./assets/processed/flame_still.png)
    renderables.push({
      y: this.world.campfire.y + 8,
      draw: () => this.renderCampfire(ctx, this.world.campfire.x - camX, this.world.campfire.y - camY)
    });

    // Resource Nodes (tree_oak.png, tree_ancient.png, rock_boulder.png, crystal_ore.png, bush_berry.png)
    for (const n of this.world.nodes) {
      if (n.tx < startCol - 2 || n.tx > endCol + 2 || n.ty < startRow - 2 || n.ty > endRow + 2) continue;
      renderables.push({
        y: n.ty * TILE_SIZE + 28,
        draw: () => this.renderResourceNode(ctx, n, n.tx * TILE_SIZE - camX, n.ty * TILE_SIZE - camY)
      });
    }

    // NPCs (npc_moss_still.png for Elder Moss)
    for (const npc of this.world.npcs) {
      renderables.push({
        y: npc.y,
        draw: () => this.renderNpc(ctx, npc, npc.x - camX, npc.y - camY)
      });
    }

    // Ambient Deer (deer_still.png)
    for (const d of this.world.deer) {
      renderables.push({
        y: d.y,
        draw: () => this.renderDeer(ctx, d.x - camX, d.y - camY, d.dir)
      });
    }

    // Grand Northern Shrine (shrine.png) & Scaled World Tree (tree_ancient.png)
    renderables.push({
      y: this.world.shrine.y + 12,
      draw: () => this.renderShrine(ctx, this.world.shrine.x - camX, this.world.shrine.y - camY)
    });
    renderables.push({
      y: this.world.worldTree.y + 24,
      draw: () => this.renderWorldTree(ctx, this.world.worldTree.x - camX, this.world.worldTree.y - camY)
    });

    // Player (player_still.png)
    renderables.push({
      y: this.player.y,
      draw: () => this.renderPlayer(ctx, this.player.x - camX, this.player.y - camY)
    });

    renderables.sort((a, b) => a.y - b.y);
    for (const item of renderables) item.draw();

    // 3. Render Fishing Bezier Line, Bobber & BITE Alert
    this.fishing.render(ctx, camX, camY);

    // 4. Floating Feedback Text
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090d16';
      ctx.fillText(ft.text, ft.x - camX + 1, ft.y - camY + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x - camX, ft.y - camY);
      ctx.restore();
    }

    // 5. Render Real-Time Minimap Overlay
    this.renderMinimap();
  }

  renderWaterTile(ctx, tx, ty, sx, sy) {
    const depth = this.world.waterDepth[this.world.idx(tx, ty)];
    ctx.fillStyle = depth === 1 ? '#5ec8e5' : '#247ba0';
    ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);

    if (depth === 1) {
      const foamPulse = Math.sin(this.time * 3.2 + tx * 0.7 + ty * 0.5) * 1.5;
      ctx.fillStyle = 'rgba(240, 249, 255, 0.55)';
      if (this.world.getTile(tx, ty - 1) !== TILE.WATER) ctx.fillRect(sx, sy, TILE_SIZE, 3 + foamPulse);
      if (this.world.getTile(tx, ty + 1) !== TILE.WATER) ctx.fillRect(sx, sy + TILE_SIZE - 3 - foamPulse, TILE_SIZE, 3 + foamPulse);
      if (this.world.getTile(tx - 1, ty) !== TILE.WATER) ctx.fillRect(sx, sy, 3 + foamPulse, TILE_SIZE);
      if (this.world.getTile(tx + 1, ty) !== TILE.WATER) ctx.fillRect(sx + TILE_SIZE - 3 - foamPulse, sy, 3 + foamPulse, TILE_SIZE);
    }

    const waveShift = Math.floor(Math.sin(this.time * 2.4 + tx * 0.9 + ty * 0.6) * 4);
    ctx.fillStyle = depth === 1 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(94, 200, 229, 0.35)';
    if ((tx + ty) % 2 === 0) {
      ctx.fillRect(sx + 8 + waveShift, sy + 12, 10, 2);
    } else {
      ctx.fillRect(sx + 10 - waveShift, sy + 22, 8, 2);
    }
  }

  renderLandTile(ctx, t, tx, ty, sx, sy) {
    const grassImg = assets.get('tile_grass');
    const blockImg = assets.get('tile_block');
    const bridgeImg = assets.get('bridge');

    if (t === TILE.GRASS) {
      if (grassImg) {
        ctx.drawImage(grassImg, sx, sy, TILE_SIZE, TILE_SIZE);
      } else {
        ctx.fillStyle = '#38764b';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      }
    } else if (t === TILE.FOREST_FLOOR) {
      if (grassImg) {
        ctx.drawImage(grassImg, sx, sy, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(15, 45, 25, 0.32)';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      } else {
        ctx.fillStyle = '#275738';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      }
    } else if (t === TILE.PATH) {
      if (blockImg) {
        ctx.drawImage(blockImg, sx, sy, TILE_SIZE, TILE_SIZE);
      } else {
        ctx.fillStyle = '#9ca3af';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      }
    } else if (t === TILE.SAND) {
      ctx.fillStyle = '#e9c46a';
      ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
    } else if (t === TILE.BRIDGE) {
      ctx.fillStyle = '#5ec8e5';
      ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      if (bridgeImg) {
        ctx.drawImage(bridgeImg, sx, sy, TILE_SIZE, TILE_SIZE);
      } else {
        ctx.fillStyle = '#92400e';
        ctx.fillRect(sx, sy + 2, TILE_SIZE, TILE_SIZE - 4);
      }
    } else if (t === TILE.SHRINE_STONE) {
      if (blockImg) {
        ctx.drawImage(blockImg, sx, sy, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = 'rgba(224, 242, 254, 0.25)';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      }
    } else if (t === TILE.HOUSE_ROOF || t === TILE.HOUSE_WALL) {
      if (grassImg) ctx.drawImage(grassImg, sx, sy, TILE_SIZE, TILE_SIZE);
      else {
        ctx.fillStyle = '#38764b';
        ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  renderHouse(ctx, house, camX, camY) {
    const img = assets.get('house_starter');
    const drawW = house.w * TILE_SIZE + 16;
    const drawH = house.h * TILE_SIZE + 28;
    const dx = house.cx - drawW / 2 - camX;
    const dy = house.bottomY - drawH - camY;

    if (img) {
      ctx.drawImage(img, dx, dy, drawW, drawH);
    } else {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(dx + 8, dy + 40, drawW - 16, drawH - 40);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(dx + 4, dy + 16, drawW - 8, 32);
    }
  }

  renderCampfire(ctx, sx, sy) {
    const flameImg = assets.get('flame_still');
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(sx - 10, sy - 2, 20, 6);
    if (flameImg) {
      const flicker = 1 + Math.sin(this.time * 12) * 0.06;
      ctx.drawImage(flameImg, sx - 14 * flicker, sy - 26 * flicker, 28 * flicker, 28 * flicker);
    } else {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(sx, sy - 8, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderResourceNode(ctx, n, sx, sy) {
    if (n.depleted) {
      const stump = assets.get('tree_stump');
      if (stump && (n.type === 'tree_oak' || n.type === 'tree_ancient')) {
        ctx.drawImage(stump, sx, sy + 2, 32, 30);
      } else {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(sx + 10, sy + 18, 12, 8);
      }
      return;
    }

    const sprite = assets.get(n.type);
    if (sprite) {
      if (n.type === 'tree_oak' || n.type === 'tree_ancient') {
        const w = n.type === 'tree_ancient' ? 76 : 64;
        const h = n.type === 'tree_ancient' ? 92 : 78;
        ctx.drawImage(sprite, sx + 16 - w / 2, sy + 30 - h, w, h);
      } else {
        ctx.drawImage(sprite, sx - 4, sy - 4, 40, 40);
      }
      return;
    }

    // Fallback geometric draw if image has not loaded yet
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(sx + 16, sy + 14, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  renderWorldTree(ctx, sx, sy) {
    const img = assets.get('tree_ancient');
    if (img) {
      // Grand scaled-up World Tree in the North (3.5x scale)
      const w = 180;
      const h = 220;
      ctx.drawImage(img, sx - w / 2, sy + 24 - h, w, h);
    } else {
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(sx, sy - 44, 56, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderShrine(ctx, sx, sy) {
    const img = assets.get('shrine');
    if (img) {
      const w = 84;
      const h = 96;
      ctx.drawImage(img, sx - w / 2, sy + 16 - h, w, h);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(sx - 16, sy - 10, 32, 24);
    }

    // Floating Sacred Aura Orb
    const floatY = Math.sin(this.time * 3) * 3;
    ctx.fillStyle = this.stats.shrineBlessed ? '#fbbf24' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(sx, sy - 54 + floatY, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  renderDeer(ctx, sx, sy, dir) {
    const img = assets.get('deer_still');
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(dir, 1);
    if (img) {
      ctx.drawImage(img, -20, -28, 40, 36);
    } else {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-10, -10, 20, 10);
    }
    ctx.restore();
  }

  renderNpc(ctx, npc, sx, sy) {
    const mossImg = npc.id === 'elder_moss' ? assets.get('npc_moss_still') : null;
    if (mossImg) {
      ctx.drawImage(mossImg, sx - 22, sy - 38, 44, 48);
    } else {
      // Angler Finn or fallback
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 10, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(sx - 8, sy - 10, 16, 16);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(sx - 7, sy - 23, 14, 13);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(sx - 9, sy - 26, 18, 5);
    }

    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#090d16';
    ctx.fillText(npc.name, sx + 1, sy - 38);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(npc.name, sx, sy - 39);
  }

  renderPlayer(ctx, sx, sy) {
    const playerImg = assets.get('player_still');
    const bob = Math.abs(Math.sin(this.player.walkTime)) * 3;

    ctx.save();
    ctx.translate(sx, sy);

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (playerImg) {
      ctx.save();
      if (this.player.facing === 'LEFT') ctx.scale(-1, 1);
      ctx.drawImage(playerImg, -22, -38 - bob, 44, 48);
      ctx.restore();
    } else {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-8, -10 - bob, 16, 16);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-7, -23 - bob, 14, 13);
    }

    // Equipped tool overlay
    const eq = this.hotbarSlots[this.selectedSlot] || this.player.equipped;
    const swing = this.player.actionAnim > 0 ? Math.sin(this.player.actionAnim * 25) * 0.9 : 0;
    ctx.save();
    ctx.translate(this.player.facing === 'LEFT' ? -12 : 12, -8 - bob);
    ctx.rotate(swing);
    if (eq === 'fishing_rod') {
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(this.player.facing === 'LEFT' ? -14 : 14, -16);
      ctx.stroke();
    } else if (eq === 'axe' || eq === 'pickaxe') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-2, -10, 4, 12);
    }
    ctx.restore();

    ctx.restore();
  }

  renderMinimap() {
    const mmCanvas = document.getElementById('minimapCanvas');
    const mctx = mmCanvas.getContext('2d');
    mctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);

    if (this.world.minimapCanvas) {
      mctx.drawImage(this.world.minimapCanvas, 0, 0);
    }

    // World Tree & Shrine Marker
    mctx.fillStyle = '#fbbf24';
    mctx.fillRect(this.world.worldTree.tx - 2, this.world.worldTree.ty - 2, 5, 5);

    // NPC Markers
    for (const npc of this.world.npcs) {
      mctx.fillStyle = '#10b981';
      mctx.fillRect(npc.tx - 1, npc.ty - 1, 3, 3);
    }

    // Real-Time Player Marker
    const ptx = Math.floor(this.player.x / TILE_SIZE);
    const pty = Math.floor(this.player.y / TILE_SIZE);
    mctx.fillStyle = '#ffffff';
    mctx.fillRect(ptx - 2, pty - 2, 4, 4);
    mctx.fillStyle = '#f43f5e';
    mctx.fillRect(ptx - 1, pty - 1, 2, 2);
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.update(dt);
    this.render();
    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.game = new PixelWorldGame();
});