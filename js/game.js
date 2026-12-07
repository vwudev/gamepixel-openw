(() => {
'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d');
ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
const PW=window.PW,SP=PW.sprites,AS=PW.assets;
const $=id=>document.getElementById(id);

const C={
  outline:'#1a1c2c',grassLight:'#5fa84a',grass:'#468c3c',grassDark:'#2f6b35',
  dirt:'#a8774a',dirtDark:'#7a5232',stone:'#9aa0a8',stoneDark:'#686e7a',
  wood:'#8a5a34',woodDark:'#5c3a22',leaf:'#6bb552',leafDark:'#34763a',
  skin:'#e8b98a',cloth:'#3b6fc4',clothDark:'#27478a',cream:'#f4f1de',
  waterShallow:'#5ec8e5',waterDeep:'#247ba0'
};

// =========================================================================
// 1. MAP EXPANSION (100x100 ISOMETRIC ZONES, RIVER-TO-LAKE, WOODEN BRIDGES)
// =========================================================================
const TILE_W=64,TILE_H=32,MAP=100,SEED=1337;
const SPAWN={x:50,y:51};

function isLakeOrRiver(x,y){
  if(x<2||y<2||x>=MAP-2||y>=MAP-2)return true;
  // Western Lake centered at (22, 54)
  const dxW=(x-22)/10.5,dyW=(y-54)/10.5;
  if(dxW*dxW+dyW*dyW+Math.sin(x*.35)*.1<=1.0)return true;
  // Eastern Lake centered at (78, 52)
  const dxE=(x-78)/11.0,dyE=(y-52)/11.0;
  if(dxE*dxE+dyE*dyE+Math.cos(y*.35)*.1<=1.0)return true;
  // Connecting Winding River across south of village (y ~ 64)
  if(x>=26&&x<=74){
    const ry=64+Math.sin(x*0.16)*2.0;
    if(Math.abs(y-ry)<=1.35)return true;
  }
  // Northern Brook feeding Eastern Lake
  if(y>=22&&y<=45){
    const bx=73+Math.sin(y*0.24)*1.8;
    if(Math.abs(x-bx)<=1.15)return true;
  }
  return false;
}

const BRIDGES=[
  {x:50,y:64.2,hw:1.1,hh:2.4,dir:'ns'}, // South Village Bridge over River
  {x:33.5,y:50,hw:2.4,hh:1.1,dir:'ew'}, // West Lake Bridge
  {x:66.5,y:50,hw:2.4,hh:1.1,dir:'ew'}, // East Lake Bridge
  {x:73,y:34,hw:2.2,hh:1.1,dir:'ew'}    // Northern Brook Bridge
];

function onBridge(x,y){
  for(const b of BRIDGES){
    if(Math.abs(x-b.x)<=b.hw&&Math.abs(y-b.y)<=b.hh)return b;
  }
  return null;
}

const inWater=(x,y)=>isLakeOrRiver(x,y)&&!onBridge(x,y);
const reservedAt=(x,y)=>isLakeOrRiver(x,y)||!!onBridge(x,y)||
  (x>=38&&x<=62&&y>=38&&y<=60)|| // Central Village
  (x>=41&&x<=59&&y>=6&&y<=22);   // Northern World Tree & Shrine

const AU=window.PW&&window.PW.audio||{sfx(){},unlock(){},water(){},configure(){},stats:{sfx:{}}};
let rawDt=0,W=640,H=360,dpr=1,last=0,elapsed=0,fps=0,frames=0,fpsTime=0;
let dprCap=2;
function resize(){
  const d=Math.min(devicePixelRatio||1,2,dprCap);
  canvas.width=Math.floor(innerWidth*d);
  canvas.height=Math.floor(innerHeight*d);
  canvas.style.width=innerWidth+'px';
  canvas.style.height=innerHeight+'px';
  ctx.setTransform(d,0,0,d,0,0);
  W=innerWidth;H=innerHeight;dpr=d;
}
addEventListener('resize',resize);resize();

const iso=(x,y)=>({x:(x-y)*32,y:(x+y)*16});
const hash=(x,y)=>{let n=(x*374761393+y*668265263+SEED*1442695041)|0;n=(n^(n>>>13))*1274126177;return (n^(n>>>16))>>>0;};
function randGen(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}

// =========================================================================
// 2. ITEMS & P06 FISHING LOOT TABLE (3 TIERS, 9 FISH)
// =========================================================================
const FISH_TABLE=[
  {id:'fish_minnow',name:'Silver Minnow',rarity:'common',tier:'Common',weight:20,heal:10,icon:'🐟'},
  {id:'fish_carp',name:'River Carp',rarity:'common',tier:'Common',weight:18,heal:15,icon:'🐡'},
  {id:'fish_perch',name:'Striped Perch',rarity:'common',tier:'Common',weight:12,heal:18,icon:'🐠'},
  {id:'fish_catfish',name:'Mud Catfish',rarity:'common',tier:'Common',weight:10,heal:22,icon:'🐋'},
  {id:'fish_trout',name:'Brook Trout',rarity:'rare',tier:'Rare',weight:13,heal:30,icon:'🦈'},
  {id:'fish_eel',name:'Azure Eel',rarity:'rare',tier:'Rare',weight:10,heal:35,icon:'🐍'},
  {id:'fish_koi',name:'Sunburst Koi',rarity:'rare',tier:'Rare',weight:7,heal:40,icon:'🎏'},
  {id:'fish_crystal',name:'Crystalfin',rarity:'legendary',tier:'Legendary',weight:7,heal:65,icon:'💠'},
  {id:'fish_spirit',name:'Spirit Salmon',rarity:'legendary',tier:'Legendary',weight:3,heal:100,icon:'🐉'}
];

const ITEM_META={
  wood:{name:'Oak Wood',rarity:'common',still:'item_log',icon:'🪵'},
  stone:{name:'Stone',rarity:'common',still:'rock_boulder',icon:'🪨'},
  berries:{name:'Wild Berries',rarity:'common',still:'item_berries',icon:'🍒',heal:15},
  crystal:{name:'Aether Crystal',rarity:'rare',still:'crystal_ore',icon:'💎'},
  fishing_rod:{name:'Fishing Rod',rarity:'rare',icon:'🎣',tool:true}
};
for(const f of FISH_TABLE)ITEM_META[f.id]=f;
const ITEM_IDS=Object.keys(ITEM_META);

let world=[],tileGrid=[],waterDepth=[],resources=[],decor=[];
let npc={x:48,y:49,name:'Elder Moss',lines:[
  'Welcome to the expanded Starter Valley, traveler.',
  'Chop trees, mine rocks and pick berries. Craft a Fishing Rod at the campfire to fish in our East and West lakes!',
  'To the North stands the grand World Tree and Ancient Shrine. Offer rare crystals and fish there to awaken its blessing.'
]};
let anglerNpc={x:63.5,y:49.5,name:'Angler Finn',lines:[
  'Ahoy! Craft a Fishing Rod at the village campfire (3 wood + 2 stone), then face any river or lake shoreline!',
  'Watch for the ! alert and ripple, then press [E] / [Space] / [ACT] within 1.8 seconds to land your catch.'
]};

let structs=[],deer=[],fx=[],flies=[],waterTiles=[],minimapCache=null;
const clearOf=(x,y,r)=>{
  if(reservedAt(x,y))return false;
  for(const o of resources)if(Math.hypot(o.x-x,o.y-y)<r)return false;
  for(const s of structs)if(Math.hypot(s.x-x,s.y-y)<(s.clear||2)+r-2)return false;
  return Math.hypot(x-SPAWN.x,y-SPAWN.y)>=3&&Math.hypot(x-npc.x,y-npc.y)>=3;
};
function grid(n,r){const c=[];for(let i=0;i<n;i++)for(let j=0;j<n;j++)c.push([i-(n-1)/2,j-(n-1)/2,r]);return c;}

function placeScenery(rng){
  structs=[];deer=[];fx=[];flies=[];
  const add=s=>{structs.push(s);decor=decor.filter(d=>Math.hypot(d.x-s.x,d.y-s.y)>(s.clear||2));return s;};

  // Expanded Central Village (4 Houses, Fences, Campfire)
  add({kind:'house',x:43,y:43,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:56,y:43,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:43,y:55,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:56,y:55,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});

  for(let k=0;k<4;k++){
    add({kind:'fence',x:46+k,y:42,still:'fence',clear:.6,col:[[0,0,10]]});
    add({kind:'fence',x:46+k,y:57,still:'fence',clear:.6,col:[[0,0,10]]});
  }

  add({kind:'campfire',x:50,y:48.5,clear:1.2,col:[[0,0,10]],prompt:'Craft at campfire',reach:48,onUse:openCraft});
  flies.push({x:51,y:47.5});

  // Grand Scaled-Up World Tree & Ancient Shrine in the North
  add({kind:'world_tree',x:50,y:11.5,still:'tree_ancient',scale:2.35,shadow:135,clear:4.5,col:grid(3,24)});
  add({kind:'shrine',x:50,y:17,still:'shrine',scale:1.45,shadow:62,clear:3.0,col:[[0,0,26]],prompt:'Examine shrine',promptFn:shrinePrompt,onUse:shrineUse,reach:54,idx:0,
    lines:[
      'The crystal hums beneath the towering World Tree. Ancient roots coil around the stone altar.',
      'Faint emerald sparks drift upward, resonating with the waters of the East and West lakes.',
      'Bring crystals from the southern bank and rare fish from the lakes to awaken the Shrine.'
    ]
  });
  flies.push({x:50,y:16},{x:48,y:13},{x:52,y:13});

  // Flanking Ancient Trees
  add({kind:'ancient',x:43,y:14,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:57,y:14,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:18,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:82,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});

  // Decorative Rock Clusters
  for(let i=0,n=0;i<300&&n<16;i++){
    const x=5+rng()*(MAP-10),y=5+rng()*(MAP-10);
    if(clearOf(x,y,2.5)&&decor.every(d=>Math.hypot(d.x-x,d.y-y)>1.6)){
      add({kind:'rocks',x,y,still:'rock_cluster',shadow:36,clear:2,col:[[0,0,15]],flip:rng()<.5});
      n++;
    }
  }

  // Wildlife Deer across zones
  const deerHomes=[[38,34],[62,34],[36,72],[64,72],[24,26],[76,26]];
  deerHomes.forEach(([hx,hy],n)=>{
    deer.push({x:hx,y:hy,hx,hy,state:'idle',timer:1+rng()*3,tx:hx,ty:hy,flip:false,id:n,rng:randGen(SEED+77+n)});
  });

  const b=resources.find(r=>r.kind==='bush');
  if(b)flies.push({x:b.x,y:b.y});
}

function buildWorld(){
  world=[];resources=[];decor=[];
  tileGrid=new Array(MAP*MAP);
  waterDepth=new Uint8Array(MAP*MAP);

  for(let y=0;y<MAP;y++){
    for(let x=0;x<MAP;x++){
      const h=hash(x,y);
      let type=h%17===0?'stone':(h%2?'grass':'grass2');
      if(y<26&&x>16&&x<84&&h%3!==0)type='forest';

      const inPlaza=x>=46&&x<=54&&y>=46&&y<=54;
      const onNorthRoad=Math.abs(x-50)<=1&&y>=17&&y<=46;
      const onSouthRoad=Math.abs(x-50)<=1&&y>=54&&y<=86;
      const onEastWestRoad=Math.abs(y-50)<=1&&x>=29&&x<=74;
      const onShrineCourt=Math.hypot(x-50,y-15)<=6.2;

      if(inPlaza||onNorthRoad||onSouthRoad||onEastWestRoad||onShrineCourt)type='dirt';
      if(isLakeOrRiver(x,y))type='water';

      const t={x,y,type};
      world.push(t);
      tileGrid[y*MAP+x]=t;
    }
  }

  for(let y=0;y<MAP;y++){
    for(let x=0;x<MAP;x++){
      if(tileGrid[y*MAP+x].type!=='water'){waterDepth[y*MAP+x]=0;continue;}
      let nearLand=false;
      for(let dy=-1;dy<=1;dy++){
        for(let dx=-1;dx<=1;dx++){
          const nx=x+dx,ny=y+dy;
          if(nx>=0&&ny>=0&&nx<MAP&&ny<MAP&&tileGrid[ny*MAP+nx].type!=='water'){
            nearLand=true;break;
          }
        }
        if(nearLand)break;
      }
      waterDepth[y*MAP+x]=nearLand?1:2;
    }
  }

  const rng=randGen(SEED),used=new Set([`${SPAWN.x},${SPAWN.y}`,`${npc.x},${npc.y}`]);
  function freeInZone(xMin,xMax,yMin,yMax){
    for(let i=0;i<350;i++){
      const x=xMin+Math.floor(rng()*(xMax-xMin));
      const y=yMin+Math.floor(rng()*(yMax-yMin));
      const k=x+','+y;
      if(used.has(k)||reservedAt(x,y))continue;
      if(Math.hypot(x-SPAWN.x,y-SPAWN.y)<3.5||Math.hypot(x-npc.x,y-npc.y)<3)continue;
      used.add(k);
      return{x,y};
    }
    return null;
  }

  for(let i=0;i<28;i++){const p=freeInZone(6,MAP-6,8,MAP-6);if(p)resources.push({...p,kind:'tree',charges:3,max:3,respawn:0,action:1.5,collider:8});}
  for(let i=0;i<20;i++){const p=freeInZone(6,MAP-6,10,MAP-6);if(p)resources.push({...p,kind:'rock',charges:3,max:3,respawn:0,action:2,collider:8});}
  for(let i=0;i<20;i++){const p=freeInZone(8,MAP-8,12,MAP-8);if(p)resources.push({...p,kind:'bush',charges:2,max:2,respawn:0,action:1,collider:0});}
  for(let i=0;i<36;i++){const p=freeInZone(5,MAP-5,6,MAP-5);if(p)decor.push({...p,kind:'tree'});}

  const crystalSpots=[
    [44,70],[56,70],[48,76],[53,78],[38,74],[62,74],
    [40,22],[60,22],[34,18],[66,18]
  ];
  for(const [tx,ty] of crystalSpots){
    if(!reservedAt(tx,ty)&&!used.has(tx+','+ty)){
      used.add(tx+','+ty);
      resources.push({x:tx,y:ty,kind:'crystal',charges:3,max:3,respawn:0,action:3,collider:8});
      decor=decor.filter(d=>Math.hypot(d.x-tx,d.y-ty)>2.2);
    }
  }

  waterTiles=world.filter(t=>t.type==='water');
  world.sort((a,b)=>(a.x+a.y)-(b.x+b.y));
  placeScenery(rng);
  buildMinimapCache();
}

function buildMinimapCache(){
  const off=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(MAP,MAP):document.createElement('canvas');
  off.width=MAP;off.height=MAP;
  const mc=off.getContext('2d');
  for(let y=0;y<MAP;y++){
    for(let x=0;x<MAP;x++){
      const t=tileGrid[y*MAP+x];
      if(onBridge(x,y))mc.fillStyle='#b45309';
      else if(t.type==='water')mc.fillStyle=waterDepth[y*MAP+x]===1?C.waterShallow:C.waterDeep;
      else if(t.type==='dirt')mc.fillStyle='#94a3b8';
      else if(t.type==='forest')mc.fillStyle='#1e4620';
      else mc.fillStyle='#2f6b35';
      mc.fillRect(x,y,1,1);
    }
  }
  mc.fillStyle='#e11d48';
  for(const s of structs)if(s.kind==='house')mc.fillRect(Math.round(s.x)-1,Math.round(s.y)-1,3,3);
  minimapCache=off;
}

buildWorld();

const perf={draw:0,low:0,drops:0};
const player={
  x:SPAWN.x,y:SPAWN.y,px:0,py:0,face:'down',walk:0,
  inventory:{},hotbar:['fishing_rod','berries',null,null,null,null,null,null],slot:0,
  target:null,action:null,dialogue:false,tonic:0
};
const cam={x:0,y:0,init:false};

function updateCamera(dt){
  const t=iso(player.x,player.y);
  if(!cam.init||Math.hypot(t.x-cam.x,t.y-cam.y)>500){
    cam.x=t.x;cam.y=t.y;cam.init=true;
  }else{
    const k=1-Math.exp(-dt*9);
    cam.x+=(t.x-cam.x)*k;
    cam.y+=(t.y-cam.y)*k;
  }
}

function screenPos(x,y){const p=iso(x,y);return{x:W/2+p.x-cam.x,y:H/2+p.y-cam.y+12};}
function poly(points,fill,stroke=C.outline,c=ctx){
  c.beginPath();c.moveTo(points[0][0],points[0][1]);
  for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);
  c.closePath();c.fillStyle=fill;c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}
}

function tile(t,c=ctx,x,y){
  if(x===undefined){const p=screenPos(t.x,t.y);x=Math.round(p.x);y=Math.round(p.y);}
  const edge=t.x===MAP-1||t.y===MAP-1;
  const ok=edge?SP.still(c,'tile_block',x,y):SP.still(c,'tile_grass',x,y,{flip:(hash(t.x,t.y)&1)===1});
  if(!ok){
    poly([[x,y-16],[x+32,y],[x,y+16],[x-32,y]],t.type==='dirt'?C.dirt:t.type==='forest'?C.grassDark:C.grass,C.outline,c);
    return;
  }
  if(t.type==='dirt'){
    c.save();c.globalAlpha=.72;
    poly([[x,y-15],[x+30,y],[x,y+15],[x-30,y]],C.dirt,null,c);
    c.restore();
    c.fillStyle=C.dirtDark;c.fillRect(x-1,y+8,3,2);
  }else if(t.type==='forest'){
    c.save();c.globalAlpha=.28;
    poly([[x,y-15],[x+30,y],[x,y+15],[x-30,y]],'#14331c',null,c);
    c.restore();
  }
}

// =========================================================================
// 3. PROCEDURAL WATER SHADER (AUTO SHORELINE FOAM #5ec8e5 vs DEEP #247ba0)
// =========================================================================
let ground=null,waterFr=null;
function buildGround(){
  const s0=dpr,ox=-MAP*32-50,oy=-40,w=MAP*64+100,h=MAP*32+130;
  const cv=document.createElement('canvas');
  cv.width=Math.ceil(w*s0);cv.height=Math.ceil(h*s0);
  const c=cv.getContext('2d');
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.scale(s0,s0);c.translate(-ox,-oy);
  for(const t of world){
    const p=iso(t.x,t.y);
    if(t.type==='water'){if(t.x===MAP-1)SP.still(c,'tile_block',p.x,p.y);continue;}
    tile(t,c,p.x,p.y);
  }
  ground={cv,ox,oy,w,h,s:s0,dpr};
}

function drawGround(){
  const g=ground,dx=Math.round(W/2-cam.x)+g.ox,dy=Math.round(H/2-cam.y+12)+g.oy;
  const x0=Math.max(0,-dx),y0=Math.max(0,-dy),x1=Math.min(g.w,W-dx),y1=Math.min(g.h,H-dy);
  if(x1>x0&&y1>y0)ctx.drawImage(g.cv,Math.round(x0*g.s),Math.round(y0*g.s),Math.round((x1-x0)*g.s),Math.round((y1-y0)*g.s),dx+x0,dy+y0,x1-x0,y1-y0);
}

function buildWater(){
  waterFr={shallow:[],deep:[],dpr};
  const N=8;
  for(const [kind,baseCol,waveCol,foam] of [
    ['shallow',C.waterShallow,'rgba(255,255,255,0.52)',true],
    ['deep',C.waterDeep,'rgba(94,200,229,0.38)',false]
  ]){
    for(let f=0;f<N;f++){
      const cv=document.createElement('canvas');
      cv.width=Math.ceil(68*dpr);cv.height=Math.ceil(36*dpr);
      const c=cv.getContext('2d');
      c.scale(dpr,dpr);c.translate(34,18);
      c.beginPath();c.moveTo(0,-17);c.lineTo(33,0);c.lineTo(0,17);c.lineTo(-33,0);c.closePath();
      c.fillStyle=baseCol;c.fill();
      if(foam){
        c.strokeStyle='rgba(240,249,255,0.65)';
        c.lineWidth=1.5;
        c.stroke();
      }
      c.save();c.clip();
      c.fillStyle=waveCol;
      const shift=Math.round(Math.sin((f/N)*Math.PI*2)*4);
      c.fillRect(-14+shift,-4,10,2);
      c.fillRect(4-shift,4,9,2);
      if(foam)c.fillRect(-6-shift,0,12,2);
      c.restore();
      waterFr[kind].push(cv);
    }
  }
}

function drawWater(){
  if(!waterFr||waterFr.dpr!==dpr)buildWater();
  const fi=Math.floor(elapsed*3.2);
  for(const t of waterTiles){
    const p=screenPos(t.x,t.y);
    if(p.x<-40||p.x>W+40||p.y<-30||p.y>H+30)continue;
    const isShallow=waterDepth[t.y*MAP+t.x]===1;
    const bank=isShallow?waterFr.shallow:waterFr.deep;
    ctx.drawImage(bank[(fi+t.x*2+t.y)&7],Math.round(p.x)-34,Math.round(p.y)-18,68,36);
  }
}

function drawBridges(){
  for(const b of BRIDGES){
    const p=screenPos(b.x,b.y);
    if(p.x<-180||p.x>W+180||p.y<-120||p.y>H+120)continue;
    if(b.dir==='ns'&&SP.still(ctx,'bridge',p.x,p.y))continue;
    const q=[[b.x-b.hw,b.y-b.hh],[b.x+b.hw,b.y-b.hh],[b.x+b.hw,b.y+b.hh],[b.x-b.hw,b.y+b.hh]].map(([x,y])=>{
      const a=screenPos(x,y);return[a.x,a.y];
    });
    poly(q,C.wood,C.outline);
    const m1=screenPos(b.x-b.hw*.5,b.y-b.hh*.5),m2=screenPos(b.x+b.hw*.5,b.y+b.hh*.5);
    ctx.strokeStyle=C.woodDark;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(m1.x,m1.y);ctx.lineTo(m2.x,m2.y);ctx.stroke();
  }
}

// =========================================================================
// 4. ENTITY & SPRITE RENDERING (P5 ATLAS PRESERVED)
// =========================================================================
function pixel(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h);}
function spriteTree(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),base=Math.round(p.y);if(depleted){pixel(cx-5,base-10,5,8,C.wood);pixel(cx,base-10,5,8,C.woodDark);pixel(cx-5,base-12,10,2,C.dirt);return;}
  pixel(cx-3,base-28,3,26,C.wood);pixel(cx,base-28,3,26,C.woodDark);
  for(let yy=-18;yy<=18;yy+=4)for(let xx=-18;xx<=18;xx+=4)if(xx*xx+yy*yy<340){const n=hash(x*9+xx,y*9+yy)%9;pixel(cx+xx,base-48+yy,4,4,n===0?C.leaf:n<3?C.grass:C.leafDark);}
}
function spriteRock(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);if(depleted){pixel(cx-8,b-5,7,4,C.stoneDark);pixel(cx+2,b-4,6,3,C.stone);}else{pixel(cx-11,b-9,22,9,C.stoneDark);pixel(cx-7,b-13,14,8,C.stone);pixel(cx-6,b-12,7,3,C.cream);}}
function spriteBush(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);pixel(cx-11,b-9,22,8,C.leafDark);pixel(cx-6,b-13,13,8,C.leaf);if(!depleted){pixel(cx-5,b-12,2,2,C.cloth);pixel(cx+3,b-9,2,2,C.cloth);pixel(cx,b-15,2,2,C.cloth);}}
function spriteCrystal(x,y,d){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);pixel(cx-11,b-9,22,9,C.stoneDark);pixel(cx-7,b-13,14,8,C.stone);if(!d){pixel(cx-3,b-18,3,8,'#58d6d0');pixel(cx+2,b-16,3,6,'#f0a050');}}
function character(x,y,face,walk,main=C.cloth,dark=C.clothDark){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y),bob=walk?Math.floor(elapsed*10)%2:0;pixel(cx-4,b-13-bob,3,12,dark);pixel(cx+1,b-13+bob,3,12,dark);pixel(cx-5,b-2,4,2,C.woodDark);pixel(cx+1,b-2,4,2,C.woodDark);pixel(cx-5,b-27-bob,10,13+bob,main);pixel(cx+3,b-27-bob,2,12,dark);pixel(cx-4,b-36-bob,8,9,face==='up'?C.woodDark:C.skin);if(face!=='up'){pixel(cx-4,b-36-bob,8,3,C.woodDark);pixel(cx-2,b-31-bob,1,1,C.outline);pixel(cx+1,b-31-bob,1,1,C.outline);}pixel(cx-7,b-26,2,8,dark);pixel(cx+5,b-26,2,8,dark);}

const ph=(x,y,len)=>(hash(x*7+3,y*13+5)%1000)/1000*len;
function drawTree(x,y,depleted,flip){const p=screenPos(x,y);
  if(depleted){SP.shadow(ctx,p.x,p.y,18);if(!SP.still(ctx,'tree_stump',p.x,p.y))spriteTree(x,y,true);return;}
  SP.shadow(ctx,p.x,p.y,36);
  if(!SP.anim(ctx,'tree_sway',elapsed,p.x,p.y,{phase:ph(x,y,5),flip}))if(!SP.still(ctx,'tree_oak',p.x,p.y,{flip}))spriteTree(x,y,false);
}
function drawRock(o){const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?10:22);
  if(!SP.still(ctx,'rock_boulder',p.x,p.y,d?{scale:.45,variant:'dim'}:{flip:(hash(o.x,o.y)&1)===1}))spriteRock(o.x,o.y,d);
}
function drawBush(o){const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?18:24);
  if(d){if(!SP.still(ctx,'bush_berry',p.x,p.y,{scale:.85,alpha:.8,variant:'grey'}))spriteBush(o.x,o.y,true);return;}
  if(!SP.anim(ctx,'bush_sway',elapsed,p.x,p.y,{phase:ph(o.x,o.y,4)}))if(!SP.still(ctx,'bush_berry',p.x,p.y))spriteBush(o.x,o.y,false);
}
function drawCrystal(o){const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?12:26);
  if(!d)SP.glow(ctx,p.x,p.y-22,44,.13+.05*Math.sin(elapsed*3+o.x),'rgba(110,235,225,1)');
  if(!SP.still(ctx,'crystal_ore',p.x,p.y,d?{scale:.6,variant:'grey'}:{flip:(hash(o.x,o.y)&1)===1}))spriteCrystal(o.x,o.y,d);
}

const ONCE_FPS_MIN=10,ONCE_FPS_MAX=24,SPRINT_ANIM_RATE=1.5,ACTION_ANIM={tree:'player_chop',rock:'player_mine',crystal:'player_mine'};
function playerAnim(){
  const a=player.action,vert=player.face==='up'||player.face==='down',o={flip:player.face==='left'};let id;
  if(player.dialogue)id='player_greeting';
  else if(a){
    id=a.anim&&AS.anim(a.anim)?a.anim:'player_gathering';
    if(id===a.anim){
      o.once=true;o.t=a.time;
      o.fps=Math.max(ONCE_FPS_MIN,Math.min(ONCE_FPS_MAX,AS.anim(id).e.n/Math.max(.05,a.total)));
      o.flip=a.flip;
    }
  }else if(player.walk>0){
    const vid=player.face==='up'?'player_walk_up':'player_walk_down';
    if(vert&&AS.anim(vid)){id=vid;o.vert=true;o.flip=false;}
    else id=player.sprint?'player_run':'player_walk';
  }else id='player_idle';
  o.id=id;return o;
}

function drawPlayer(){
  const p=screenPos(player.x,player.y),pa=playerAnim(),id=pa.id;
  SP.shadow(ctx,p.x,p.y,15);
  if(id!==player.animId){player.animId=id;player.animT0=elapsed;}
  const t=pa.once?pa.t:pa.vert?(player.wphase||0):elapsed-player.animT0;
  if(!SP.anim(ctx,id,t,p.x,p.y,{flip:pa.flip,fps:pa.once?pa.fps:undefined})){
    const sh=SHIRTS[game.profile.shirt]||SHIRTS[0];
    character(player.x,player.y,player.face,player.walk>0,sh.main,sh.dark);
  }
}

function drawNpc(){
  const p=screenPos(npc.x,npc.y);
  SP.shadow(ctx,p.x,p.y,15);
  if(!SP.anim(ctx,'moss_idle',elapsed,p.x,p.y))character(npc.x,npc.y,'down',false,C.wood,C.woodDark);

  const ap=screenPos(anglerNpc.x,anglerNpc.y);
  if(ap.x>-80&&ap.x<W+80&&ap.y>-80&&ap.y<H+80){
    SP.shadow(ctx,ap.x,ap.y,15);
    character(anglerNpc.x,anglerNpc.y,'down',false,'#0284c7','#0369a1');
    ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';
    ctx.fillStyle=C.outline;ctx.fillText('Angler Finn',Math.round(ap.x)+1,Math.round(ap.y)-43);
    ctx.fillStyle='#7dd3fc';ctx.fillText('Angler Finn',Math.round(ap.x),Math.round(ap.y)-44);
    ctx.textAlign='left';
  }
}

function drawDeer(d){const p=screenPos(d.x,d.y);SP.shadow(ctx,p.x,p.y,16);const id=d.state==='walk'?'deer_walk':'deer_idle';SP.anim(ctx,id,elapsed,p.x,p.y,{phase:d.id*1.7,flip:d.flip});}
function drawStruct(s){
  const p=screenPos(s.x,s.y);
  if(s.kind==='campfire'){SP.shadow(ctx,p.x,p.y,18);SP.still(ctx,'item_log',p.x-9,p.y+1,{});SP.still(ctx,'item_log',p.x+9,p.y+2,{flip:true});SP.anim(ctx,'campfire',elapsed,p.x,p.y-3);return;}
  if(s.shadow)SP.shadow(ctx,p.x,p.y+2,s.shadow,.22);
  SP.still(ctx,s.still,p.x,p.y,{flip:s.flip,scale:s.scale||1});
}

// =========================================================================
// 5. P06 FISHING SYSTEM (CAST Bezier -> WAIT 2-5s -> BITE ! -> CATCH 1.8s)
// =========================================================================
const fishing={
  state:'IDLE',
  timer:0,
  waitDur:0,
  catchWindow:1.8,
  castProg:0,
  target:{x:0,y:0}
};

function getFacingWaterTile(){
  const dirMap={down:[1,1],up:[-1,-1],left:[-1,1],right:[1,-1]};
  const [dx,dy]=dirMap[player.face]||[1,1];
  for(let d=1.2;d<=2.6;d+=0.7){
    const tx=Math.round(player.x+dx*d*0.7);
    const ty=Math.round(player.y+dy*d*0.7);
    if(tx>=0&&ty>=0&&tx<MAP&&ty<MAP&&inWater(tx,ty)){
      return{x:tx,y:ty};
    }
  }
  return null;
}

function canStartFishing(){
  return game.progress.tools.rod&&getFacingWaterTile()!==null;
}

function startFishing(){
  const wt=getFacingWaterTile();
  if(!wt){
    toast('Face the river or lake shoreline with your Fishing Rod!',2400,true);
    AU.sfx('error');
    return false;
  }
  fishing.state='CAST';
  fishing.castProg=0;
  fishing.timer=0;
  fishing.waitDur=2.0+Math.random()*3.0;
  fishing.target=wt;
  AU.sfx('step');
  return true;
}

function cancelFishing(msg){
  fishing.state='IDLE';
  fishing.timer=0;
  fishing.castProg=0;
  $('act').classList.remove('bite');
  $('act').textContent='ACT';
  if(msg){toast(msg,2200,true);AU.sfx('error');}
}

function rollFish(){
  const total=FISH_TABLE.reduce((a,b)=>a+b.weight,0);
  let r=Math.random()*total;
  for(const f of FISH_TABLE){
    r-=f.weight;
    if(r<=0)return f;
  }
  return FISH_TABLE[0];
}

function handleFishingInput(){
  if(fishing.state==='CAST'||fishing.state==='WAIT'){
    cancelFishing('Pulled in too early!');
    return;
  }
  if(fishing.state==='BITE'){
    const fish=rollFish();
    player.inventory[fish.id]=(player.inventory[fish.id]||0)+1;
    if(!player.hotbar.includes(fish.id)){
      const empty=player.hotbar.indexOf(null);
      if(empty!==-1)player.hotbar[empty]=fish.id;
    }
    game.stats.fishCaught=(game.stats.fishCaught||0)+1;
    if(fish.rarity==='rare'||fish.rarity==='legendary'){
      game.stats.rareFishCaught=(game.stats.rareFishCaught||0)+1;
    }
    fx.push({x:fishing.target.x,y:fishing.target.y,t:0,big:fish.rarity!=='common'});
    AU.sfx(fish.rarity==='legendary'?'quest':'pickup');
    toast(`Caught [${fish.tier}] ${fish.icon} ${fish.name}!`,2800);
    game.changed=true;
    cancelFishing(null);
    refreshBag();
    autosave();
  }
}

function updateFishing(dt){
  if(fishing.state==='IDLE')return;
  if(fishing.state==='CAST'){
    fishing.castProg+=dt*2.8;
    if(fishing.castProg>=1){
      fishing.castProg=1;
      fishing.state='WAIT';
      fishing.timer=0;
    }
  }else if(fishing.state==='WAIT'){
    fishing.timer+=dt;
    if(fishing.timer>=fishing.waitDur){
      fishing.state='BITE';
      fishing.timer=0;
      AU.sfx('shrine');
      $('act').classList.add('bite');
      $('act').textContent='PULL!';
    }
  }else if(fishing.state==='BITE'){
    fishing.timer+=dt;
    if(fishing.timer>=fishing.catchWindow){
      cancelFishing('The fish escaped! (1.8s window)');
    }
  }
}

function drawFishing(){
  if(fishing.state==='IDLE')return;
  const pp=screenPos(player.x,player.y);
  const bp=screenPos(fishing.target.x,fishing.target.y);
  const startX=pp.x+(player.face==='left'?-12:12);
  const startY=pp.y-28;

  const t=fishing.castProg;
  const ctrlX=(startX+bp.x)*0.5;
  const ctrlY=Math.min(startY,bp.y)-46;
  const curX=(1-t)*(1-t)*startX+2*(1-t)*t*ctrlX+t*t*bp.x;
  const curY=(1-t)*(1-t)*startY+2*(1-t)*t*ctrlY+t*t*bp.y;

  if(fishing.state==='WAIT'||fishing.state==='BITE'){
    const maxR=fishing.state==='BITE'?24:14;
    const r=((elapsed*2.5)%1)*maxR;
    ctx.save();
    ctx.strokeStyle=fishing.state==='BITE'?'rgba(251,191,36,0.95)':'rgba(240,249,255,0.7)';
    ctx.lineWidth=fishing.state==='BITE'?2.2:1.4;
    ctx.beginPath();
    ctx.ellipse(curX,curY,r,r*0.5,0,0,Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle='rgba(244,241,222,0.85)';
  ctx.lineWidth=1.4;
  ctx.beginPath();
  ctx.moveTo(startX,startY);
  const sag=fishing.state==='BITE'?0:Math.sin(elapsed*4)*3+6;
  ctx.quadraticCurveTo((startX+curX)*0.5,Math.max(startY,curY)+sag,curX,curY);
  ctx.stroke();

  const bobY=curY+(fishing.state==='BITE'?Math.sin(elapsed*28)*3.5:Math.sin(elapsed*4)*1.5);
  ctx.fillStyle='#ef4444';
  ctx.beginPath();ctx.arc(curX,bobY,4,Math.PI,0);ctx.fill();
  ctx.fillStyle='#ffffff';
  ctx.beginPath();ctx.arc(curX,bobY,4,0,Math.PI);ctx.fill();

  if(fishing.state==='BITE'){
    const ay=pp.y-58+Math.sin(elapsed*25)*3;
    ctx.font='bold 22px ui-monospace,monospace';
    ctx.textAlign='center';
    ctx.lineWidth=4;ctx.strokeStyle=C.outline;
    ctx.strokeText('!',pp.x,ay);
    ctx.fillStyle='#fbbf24';
    ctx.fillText('!',pp.x,ay);

    const pct=Math.max(0,1-fishing.timer/fishing.catchWindow);
    ctx.fillStyle='#0f172a';ctx.fillRect(pp.x-22,ay+5,44,6);
    ctx.fillStyle=pct>0.35?'#22c55e':'#ef4444';ctx.fillRect(pp.x-21,ay+6,42*pct,4);
    ctx.textAlign='left';
  }
  ctx.restore();
}

// =========================================================================
// 6. MAIN RENDER & MINIMAP
// =========================================================================
function updateDeer(dt){
  for(const d of deer){
    d.timer-=dt;
    if(d.state==='idle'){
      if(d.timer<=0){
        const r=d.rng,a=r()*6.283,m=1+r()*3.0;
        d.tx=Math.max(4,Math.min(MAP-4,d.hx+Math.cos(a)*m));
        d.ty=Math.max(4,Math.min(MAP-4,d.hy+Math.sin(a)*m));
        d.state='walk';d.timer=8;
      }
    }else{
      const dx=d.tx-d.x,dy=d.ty-d.y,l=Math.hypot(dx,dy);
      if(l<.1||d.timer<=0){d.state='idle';d.timer=2+d.rng()*4;continue;}
      const sp=0.9*dt,nx=d.x+dx/l*sp,ny=d.y+dy/l*sp;
      if(blockedAt(nx,ny)||distIso({x:nx,y:ny},player)<22){d.state='idle';d.timer=1.5+d.rng()*2;continue;}
      d.x=nx;d.y=ny;const sx=(dx-dy);if(Math.abs(sx)>.05)d.flip=sx<0;
    }
  }
}

let vig=null,vigKey='';
function vignette(){
  const k=W+'x'+H;
  if(vigKey!==k){
    vigKey=k;
    const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.38,W/2,H/2,Math.hypot(W,H)*.56);
    g.addColorStop(0,'rgba(8,14,20,0)');g.addColorStop(1,'rgba(8,14,20,.45)');
    vig=g;
  }
  ctx.fillStyle=vig;ctx.fillRect(0,0,W,H);
}

const onScreen=(x,y)=>{const p=screenPos(x,y);return p.x>-260&&p.x<W+260&&p.y>-90&&p.y<H+380;};

function drawMinimap(){
  const mm=$('minimap');
  if(!mm||!minimapCache)return;
  const mc=mm.getContext('2d');
  mc.clearRect(0,0,MAP,MAP);
  mc.drawImage(minimapCache,0,0);

  mc.fillStyle='#fbbf24';
  mc.fillRect(48,11,5,5);

  mc.fillStyle='#22c55e';
  mc.fillRect(Math.round(npc.x)-1,Math.round(npc.y)-1,3,3);
  mc.fillStyle='#38bdf8';
  mc.fillRect(Math.round(anglerNpc.x)-1,Math.round(anglerNpc.y)-1,3,3);

  const px=Math.round(player.x),py=Math.round(player.y);
  mc.fillStyle='#ffffff';
  mc.fillRect(px-2,py-2,5,5);
  mc.fillStyle='#ef4444';
  mc.fillRect(px-1,py-1,3,3);
}

function getZoneLabel(x,y){
  if(y<23&&x>=40&&x<=60)return 'World Tree & Shrine';
  if(y<27)return 'Northern Sacred Woods';
  if(x>=38&&x<=62&&y>=38&&y<=60)return 'Central Village';
  if(x<34&&y>=42&&y<=66)return 'Western Mirror Lake';
  if(x>66&&y>=39&&y<=65)return 'Eastern Sunburst Lake';
  if(y>66)return 'Southern Crystal Bank';
  return 'Emerald Frontier';
}

function draw(){
  ctx.clearRect(0,0,W,H);ctx.fillStyle='#18232b';ctx.fillRect(0,0,W,H);
  if(AS.ready&&(!ground||ground.dpr!==dpr))buildGround();
  if(ground)drawGround();
  else for(const t of world){if(t.type==='water')continue;const p=screenPos(t.x,t.y);if(p.x>-60&&p.x<W+60&&p.y>-50&&p.y<H+60)tile(t);}

  drawWater();
  drawBridges();

  const objs=[];
  for(const o of decor)if(onScreen(o.x,o.y))objs.push([o.x+o.y,()=>drawTree(o.x,o.y,false,(hash(o.y,o.x)&1)===1)]);
  for(const o of resources)if(onScreen(o.x,o.y))objs.push([o.x+o.y,o.kind==='tree'?()=>drawTree(o.x,o.y,o.charges===0,(hash(o.y,o.x)&1)===1):o.kind==='rock'?()=>drawRock(o):o.kind==='crystal'?()=>drawCrystal(o):()=>drawBush(o)]);
  for(const s of structs)if(onScreen(s.x,s.y))objs.push([s.x+s.y+(s.bias||0),()=>drawStruct(s)]);
  for(const d of deer)if(onScreen(d.x,d.y))objs.push([d.x+d.y,()=>drawDeer(d)]);
  objs.push([npc.x+npc.y,drawNpc]);
  objs.push([player.x+player.y,drawPlayer]);
  objs.sort((a,b)=>a[0]-b[0]);
  for(const o of objs)o[1]();

  drawFishing();

  for(const s of structs)if(s.kind==='campfire'){const p=screenPos(s.x,s.y);SP.glow(ctx,p.x,p.y-12,95,.22+.05*Math.sin(elapsed*9));}
  flies.forEach((f,i)=>{const p=screenPos(f.x,f.y);SP.anim(ctx,'fireflies',elapsed,p.x,p.y-26,{phase:i*.37,alpha:.9});});
  for(const f of fx){const p=screenPos(f.x,f.y),k=f.t/.6;SP.still(ctx,'vfx_spark',p.x,p.y-22,{scale:(f.big?.9:.45)+.8*k,alpha:1-k});}
  vignette();

  if(game.started){
    const pp=screenPos(player.x,player.y);
    ctx.font='bold 10px ui-monospace,monospace';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle=C.outline;
    ctx.strokeText(game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);
    ctx.fillStyle=C.cream;
    ctx.fillText(game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);
    ctx.textAlign='left';
  }
  drawMinimap();
}

// =========================================================================
// 7. INPUT, HOTBAR, QUESTS & CAMPFIRE CRAFTING
// =========================================================================
const keys=new Set();let touchVec={x:0,y:0};
addEventListener('keydown',e=>{
  const k=e.key.toLowerCase(),tag=e.target&&e.target.tagName;
  if(k==='escape'){
    if(!e.repeat){
      if(craftOpen)closeCraft();
      else if(bagOpen)toggleBag();
      else if(questOpen)toggleQuestModal();
      else toggleMenu();
    }
    return;
  }
  if(tag==='INPUT'||tag==='TEXTAREA'||paused())return;
  if(['arrowup','arrowdown','arrowleft','arrowright',' ','tab'].includes(k))e.preventDefault();
  keys.add(k);
  if(!e.repeat){
    if(k>='1'&&k<='8'){selectSlot(parseInt(k,10)-1);}
    if(k==='e'||k===' ')interact();
    if(k==='i'||k==='tab')toggleBag();
    if(k==='q')toggleQuestModal();
  }
});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));

function moveInput(){
  let x=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
  let y=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);
  if(!x&&!y){x=touchVec.x;y=touchVec.y;}
  let l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}
  return{x,y};
}

function distIso(a,b){const p=iso(a.x-b.x,a.y-b.y);return Math.hypot(p.x,p.y);}
function nearest(){
  let list=[...resources.filter(r=>r.charges>0),npc,anglerNpc,...structs.filter(s=>s.prompt)];
  let best=null,d=Infinity;
  for(const o of list){
    const dd=distIso(player,o);
    if(dd<(o.reach||36)&&dd<d){best=o;d=dd;}
  }
  return best;
}

function promptText(){
  if(fishing.state==='BITE')return 'FISH ON! Pull now!';
  if(fishing.state!=='IDLE')return 'Fishing… (move to cancel)';
  const t=player.target;
  if(!t){
    if(canStartFishing())return 'Cast Fishing Rod';
    return '';
  }
  if(t.promptFn)return t.promptFn();
  if(t.prompt)return t.prompt;
  if(t===npc||t===anglerNpc)return 'Talk to '+t.name;
  return t.kind==='tree'?'Chop tree':t.kind==='rock'?'Mine rock':t.kind==='crystal'?'Mine crystal':'Pick berries';
}

const ITEM_OF={tree:'wood',rock:'stone',bush:'berries',crystal:'crystal'};
const VERB={tree:'Chopping tree…',rock:'Mining rock…',bush:'Picking berries…',crystal:'Mining crystal…'};
const SFX_OF={tree:'chop',rock:'mine',bush:'rustle',crystal:'mine'};
const toolMult=k=>k==='tree'?(game.progress.tools.axe?.6:1):(k==='rock'||k==='crystal')?(game.progress.tools.pick?.6:1):1;

function interact(){
  AU.unlock();
  if(paused())return;
  if(player.dialogue){advanceDialogue();return;}
  if(fishing.state!=='IDLE'){handleFishingInput();return;}
  if(player.action)return;

  const t=player.target||nearest();
  if(t){
    if(t===npc){elderTalk();return;}
    if(t===anglerNpc){anglerTalk();return;}
    if(t.onUse){t.onUse(t);return;}
    if(t.lines){toast(t.lines[t.idx%t.lines.length],3500);t.idx++;fx.push({x:t.x,y:t.y-1.2,t:0});return;}
    if(t.charges<=0)return;
    const anim=ACTION_ANIM[t.kind]&&AS.anim(ACTION_ANIM[t.kind])?ACTION_ANIM[t.kind]:null;
    let flip=player.face==='left';
    if(anim){
      const dx=((t.x-t.y)-(player.x-player.y))*32;
      if(dx<-4)flip=true;else if(dx>4)flip=false;
      player.face=flip?'left':'right';
    }
    player.action={target:t,time:0,total:t.action*toolMult(t.kind),label:VERB[t.kind]||'Working…',tick:-1,anim,flip};
    return;
  }

  if(canStartFishing()){
    startFishing();
  }
}

function completeAction(a){
  const t=a.target;if(t.charges<=0)return;
  t.charges--;
  const item=ITEM_OF[t.kind],qty=game.progress.blessed&&Math.random()<.25?2:1;
  player.inventory[item]=(player.inventory[item]||0)+qty;
  if(!player.hotbar.includes(item)){
    const empty=player.hotbar.indexOf(null);
    if(empty!==-1)player.hotbar[empty]=item;
  }
  toast('+'+qty+' '+item+(qty>1?' (blessed)':''));
  if(t.charges===0)t.respawn=RESPAWN[t.kind];
  game.stats.gathered[item]=(game.stats.gathered[item]||0)+qty;
  fx.push({x:t.x,y:t.y,t:0});AU.sfx('pickup');game.changed=true;refreshBag();autosave();
}

function update(dt){
  elapsed+=dt;
  if(!paused()){
    game.stats.playSeconds+=dt;
    simulate(dt);
    updateDeer(dt);
    updateFishing(dt);
    for(const f of fx)f.t+=dt;
    fx=fx.filter(f=>f.t<.6);
  }else{
    $('prompt').style.display='none';
    $('progressWrap').style.display='none';
  }
  updateCamera(dt);
  const t0=performance.now();draw();perf.draw+=(performance.now()-t0-perf.draw)*.1;
  frames++;fpsTime+=rawDt;
  if(fpsTime>=.5){
    fps=Math.round(frames/fpsTime);frames=0;fpsTime=0;
    if(!document.hidden&&!paused()&&fps<38&&dpr>1){if(++perf.low>=6){dprCap=Math.max(1,dpr-.5);perf.low=0;perf.drops++;resize();}}else perf.low=0;
    const zn=getZoneLabel(player.x,player.y);
    $('zoneName').textContent=zn;
    $('debug').innerHTML=`PIXEL WORLD P06 · ${zn.toUpperCase()}<br>Pos (${Math.round(player.x)},${Math.round(player.y)}) · ${fps} FPS · ${AS.status()}`;
  }
}

function simulate(dt){
  for(const r of resources){if(r.charges===0&&r.respawn>0){r.respawn-=dt;if(r.respawn<=0){r.charges=r.max;r.respawn=0;}}}
  if(player.tonic>0){const b=Math.ceil(player.tonic);player.tonic=Math.max(0,player.tonic-dt);if(Math.ceil(player.tonic)!==b)updateQuestHud();if(player.tonic===0)toast('The tonic wears off.');}
  const nearWater=inWater(Math.round(player.x),Math.round(player.y+2))||inWater(Math.round(player.x),Math.round(player.y-2));
  AU.water(nearWater?0.75:0.1);

  if(!player.dialogue){
    const v=moveInput();
    if((Math.abs(v.x)+Math.abs(v.y))>0.05){
      if(player.action)player.action=null;
      if(fishing.state!=='IDLE')cancelFishing(null);
    }
    if(player.action){
      player.action.time+=dt;
      const k=Math.floor(player.action.time/.5);
      if(k!==player.action.tick){player.action.tick=k;AU.sfx(SFX_OF[player.action.target.kind]);}
      if(player.action.time>=player.action.total){const a=player.action;player.action=null;completeAction(a);}
    }else if(Math.abs(v.x)+Math.abs(v.y)>0.02){
      player.sprint=!!keys.has('shift');
      const speed=105*(player.sprint?1.6:1)*(player.tonic>0?1.3:1),sx=v.x*speed*dt,sy=v.y*.5*speed*dt;
      let nx=player.x+(sx/32+sy/16)/2,ny=player.y+(sy/16-sx/32)/2;
      nx=Math.max(2.5,Math.min(MAP-3.5,nx));ny=Math.max(2.5,Math.min(MAP-3.5,ny));
      if(blockedAt(nx,ny)){
        if(!blockedAt(nx,player.y))ny=player.y;
        else if(!blockedAt(player.x,ny))nx=player.x;
        else{nx=player.x;ny=player.y;}
      }
      player.x=nx;player.y=ny;player.walk+=dt;
      if((player.stepT=(player.stepT||0)-dt)<=0){AU.sfx('step');player.stepT=player.sprint?.2:.32;}
      player.wphase=(player.wphase||0)+dt*(player.sprint?SPRINT_ANIM_RATE:1);
      const ax=Math.abs(v.x),ay=Math.abs(v.y),fh=ax>.05?(v.x<0?'left':'right'):null,fv=ay>.05?(v.y<0?'up':'down'):null;
      if(fv&&fh){if(player.face===fh&&ax>=ay*.6){}else if(player.face===fv&&ay>=ax*.6){}else player.face=ay>=ax?fv:fh;}
      else if(fv)player.face=fv;else if(fh)player.face=fh;
    }else{
      player.walk=0;player.wphase=0;player.sprint=false;
    }
  }
  player.target=nearest();
  const a=player.action,pt=promptText();
  $('prompt').style.display=(a||pt)&&!player.dialogue?'block':'none';
  $('prompt').textContent=a?a.label:((isCoarse?'':'[E] ')+pt);
  $('progressWrap').style.display=a?'block':'none';
  $('progress').style.width=a?Math.min(100,a.time/a.total*100)+'%':'0%';
}

// =========================================================================
// 8. HOTBAR, BAG & QUEST SYSTEM (P04 + P06 FISHING & SHRINE OFFERING)
// =========================================================================
let bagOpen=false,questOpen=false;
function toggleBag(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');bagOpen=!bagOpen;questOpen=false;$('questModal').hidden=true;
  $('inventory').style.display=bagOpen?'block':'none';refreshBag();
}
function toggleQuestModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');questOpen=!questOpen;bagOpen=false;$('inventory').style.display='none';
  $('questModal').hidden=!questOpen;if(questOpen)renderQuestModal();
}
function selectSlot(i){
  player.slot=i;
  renderHotbar();
}

function eatItem(id){
  const m=ITEM_META[id];
  if(!m||!m.heal||!player.inventory[id])return;
  player.inventory[id]--;
  if(player.inventory[id]<=0)delete player.inventory[id];
  player.tonic=Math.max(player.tonic,m.heal);
  AU.sfx('tonic');
  toast(`Ate ${m.name}! Speed boost for ${m.heal}s`);
  game.changed=true;
  refreshBag();
}

function renderHotbar(){
  const hb=$('hotbar');
  if(!hb)return;
  if(game.progress.tools.rod&&!player.hotbar.includes('fishing_rod')){
    player.hotbar[0]='fishing_rod';
  }
  hb.innerHTML=player.hotbar.map((id,idx)=>{
    const m=id?ITEM_META[id]:null;
    const cnt=id?(id==='fishing_rod'?(game.progress.tools.rod?1:0):(player.inventory[id]||0)):0;
    const active=m&&cnt>0;
    const rCls=active?`r-${m.rarity}`:'';
    const sCls=idx===player.slot?'sel':'';
    let inner='';
    if(active){
      const u=m.still&&AS.still(m.still)?AS.url(m.still):'';
      inner=u?`<img src="${u}" alt="">`:`<span class="hemoji">${m.icon||'📦'}</span>`;
    }
    return `<div class="hslot ${rCls} ${sCls}" data-slot="${idx}" title="${active?m.name:'Empty'}">
      <span class="hk">${idx+1}</span>
      ${inner}
      <span class="hc">${active&&!m.tool?cnt:''}</span>
    </div>`;
  }).join('');
}
$('hotbar').addEventListener('click',e=>{
  const s=e.target.closest('[data-slot]');
  if(s){
    const idx=parseInt(s.dataset.slot,10);
    selectSlot(idx);
    const id=player.hotbar[idx];
    if(id&&ITEM_META[id]?.heal&&player.inventory[id]>0)eatItem(id);
  }
});

function refreshBag(){
  const entries=Object.entries(player.inventory).filter(([,v])=>v>0);
  $('items').innerHTML=entries.length?entries.map(([k,v])=>{
    const m=ITEM_META[k]||{name:k,rarity:'common',icon:'📦'};
    const u=m.still&&AS.still(m.still)?AS.url(m.still):'';
    return `<div class="item r-${m.rarity}">
      ${u?`<img src="${u}" alt="">`:`<span class="iem">${m.icon}</span>`}
      <span>${m.name}</span>
      <b>×${v}</b>
      ${m.heal?`<button type="button" data-eat="${k}">Eat</button>`:''}
    </div>`;
  }).join(''):'<p class="note">(Bag is empty)</p>';

  const tl=[
    game.progress.tools.axe&&'Stone Axe',
    game.progress.tools.pick&&'Stone Pickaxe',
    game.progress.tools.rod&&'Fishing Rod',
    game.progress.blessed&&'Shrine Blessing'
  ].filter(Boolean);
  if(tl.length)$('items').insertAdjacentHTML('beforeend',`<div class="item" style="color:#9fd88a"><span>Tools &amp; Blessings: ${tl.join(' · ')}</span></div>`);

  renderHotbar();
  updateQuestHud();
  if($('craft')&&!$('craft').hidden)renderCraft();
}
$('items').addEventListener('click',e=>{
  const b=e.target.closest('[data-eat]');
  if(b)eatItem(b.dataset.eat);
});

let toastTimer;
function toast(s,ms=1800,err=false){
  const e=$('toast');e.textContent=s;e.style.borderColor=err?'#e8806a':'#686e7a';
  e.style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.style.opacity=0,ms);
}

let dialogueIndex=0,dlg={lines:[],end:null};
function openDialogue(speaker,lines,end){
  player.dialogue=true;dialogueIndex=0;dlg={lines,end};$('speaker').textContent=speaker;
  const pu=speaker===npc.name&&AS.still('portrait_moss');
  $('portrait').hidden=!pu;if(pu)$('portrait').src=AS.url('portrait_moss');
  $('line').textContent=lines[0];$('dialogue').style.display='block';AU.sfx('ui');
}
function advanceDialogue(){
  dialogueIndex++;AU.sfx('ui');
  if(dialogueIndex>=dlg.lines.length){
    player.dialogue=false;$('dialogue').style.display='none';
    const e=dlg.end;dlg={lines:[],end:null};if(e)e();
  }else $('line').textContent=dlg.lines[dialogueIndex];
}

const Q_NEED={wood:3,berries:2},SHRINE_NEED=2;
const newProgress=()=>({quest:0,tools:{axe:false,pick:false,rod:false},blessed:false,crafted:0});
const have=k=>player.inventory[k]||0;
function countRareFish(){
  let c=0;
  for(const f of FISH_TABLE){
    if(f.rarity==='rare'||f.rarity==='legendary')c+=have(f.id);
  }
  return c;
}

function getQuestStages(){
  return[
    {id:0,title:'Elder Moss\'s Welcome',objs:[{label:'Talk to Elder Moss in Central Village',cur:game.progress.quest>0?1:0,max:1}]},
    {id:1,title:'Gather Forest Supplies',objs:[
      {label:'Oak Wood',cur:Math.min(have('wood'),Q_NEED.wood),max:Q_NEED.wood},
      {label:'Wild Berries',cur:Math.min(have('berries'),Q_NEED.berries),max:Q_NEED.berries}
    ]},
    {id:2,title:'Awaken the Northern Shrine',objs:[
      {label:'Offer Aether Crystals at Shrine',cur:Math.min(have('crystal'),SHRINE_NEED),max:SHRINE_NEED}
    ]},
    {id:3,title:'Report to Elder Moss',objs:[{label:'Speak with Elder Moss',cur:game.progress.quest>3?1:0,max:1}]},
    {id:4,title:'Angler of the Twin Lakes',objs:[
      {label:'Craft Fishing Rod at Campfire',cur:game.progress.tools.rod?1:0,max:1},
      {label:'Catch Fish from River/Lakes',cur:Math.min(game.stats.fishCaught||0,3),max:3}
    ]},
    {id:5,title:'World Tree Sacred Offering',objs:[
      {label:'Rare/Legendary Fish in Bag',cur:Math.min(countRareFish(),2),max:2},
      {label:'Aether Crystals in Bag',cur:Math.min(have('crystal'),2),max:2}
    ]}
  ];
}

function updateQuestHud(){
  const e=$('quest');if(!e)return;
  if(!game.started){e.hidden=true;return;}
  const stages=getQuestStages();
  const cur=stages.find(s=>s.id===game.progress.quest);
  const buff=player.tonic>0?`<div class="q-obj"><span>Speed Buff</span><span class="q-cnt done">${Math.ceil(player.tonic)}s</span></div>`:'';
  if(!cur){
    e.hidden=false;
    e.innerHTML=`<div class="q-head"><span>ALL QUESTS COMPLETE</span><span>[Q]</span></div><div class="q-obj"><span>Explore &amp; Fish the 100×100 Realm</span><span class="q-cnt done">★</span></div>${buff}`;
    return;
  }
  e.hidden=false;
  e.innerHTML=`<div class="q-head"><span>QUEST: ${cur.title.toUpperCase()}</span><span>[Q]</span></div>`+
    cur.objs.map(o=>`<div class="q-obj"><span>${o.label}</span><span class="q-cnt ${o.cur>=o.max?'done':''}">${o.cur}/${o.max}</span></div>`).join('')+buff;
}

function renderQuestModal(){
  const list=$('questList');
  const stages=getQuestStages();
  list.innerHTML=stages.map(s=>{
    const done=game.progress.quest>s.id;
    const active=game.progress.quest===s.id;
    return `<div class="item ${active?'r-rare':done?'':'r-legendary'}" style="flex-direction:column;align-items:flex-start">
      <div style="font-weight:bold;color:${done?'#6bb552':active?'#38bdf8':'#f4f1de'}">${done?'✅':active?'📍':'🔒'} ${s.title}</div>
      ${s.objs.map(o=>`<div style="font-size:11px;color:#cbd5e1;margin-top:3px">• ${o.label}: <b>${done?o.max:o.cur}/${o.max}</b></div>`).join('')}
    </div>`;
  }).join('');
}

function setQuest(n){game.progress.quest=n;game.changed=true;updateQuestHud();autosave();}
function takeItems(cost){for(const [k,v] of Object.entries(cost)){player.inventory[k]-=v;if(player.inventory[k]<=0)delete player.inventory[k];}}
const hasItems=cost=>Object.entries(cost).every(([k,v])=>have(k)>=v);

function elderTalk(){
  const q=game.progress.quest,n=npc.name;
  if(q===0)return openDialogue(n,npc.lines,()=>{setQuest(1);toast('New quest: Gather Forest Supplies',3000);AU.sfx('quest');});
  if(q===1){
    if(hasItems(Q_NEED))return openDialogue(n,[
      'Fine wood and sweet berries - thank you!',
      'The campfire now responds to your craft. Forge tools or a Fishing Rod there.',
      'Head North to the grand World Tree and offer two Aether Crystals at the Ancient Shrine.'
    ],()=>{
      if(!hasItems(Q_NEED))return;
      takeItems(Q_NEED);setQuest(2);refreshBag();
      toast('Campfire crafting unlocked!',3500);AU.sfx('quest');
    });
    return openDialogue(n,[`I still need ${Math.max(0,Q_NEED.wood-have('wood'))} wood and ${Math.max(0,Q_NEED.berries-have('berries'))} berries.`,'Chop oak trees and pick bushes around the village.']);
  }
  if(q===2)return openDialogue(n,['Aether Crystals grow across the southern river bridge and near the northern ridge.','Offer two crystals at the Ancient Shrine beneath the World Tree.']);
  if(q===3)return openDialogue(n,[
    'You felt it too? The Shrine woke up and granted you its gathering blessing!',
    'Speak with Angler Finn by the Eastern Lake bridge to master fishing next.'
  ],()=>{setQuest(4);toast('New quest: Angler of the Twin Lakes',3000);AU.sfx('quest');});
  if(q===4&&(game.stats.fishCaught||0)>=3){
    return openDialogue(n,[
      'Impressive catch! The lakes are teeming with rare and legendary fish.',
      'Present 2 Rare/Legendary fish and 2 Aether Crystals at the Northern Shrine to complete the World Tree ritual!'
    ],()=>{setQuest(5);toast('New quest: World Tree Sacred Offering',3000);AU.sfx('quest');});
  }
  return openDialogue(n,['The World Tree stands tall in the North, and the lakes shimmer with life. Safe travels!']);
}

function anglerTalk(){
  if(game.progress.quest===4&&(game.stats.fishCaught||0)>=3){
    return openDialogue(anglerNpc.name,[
      'Three fine catches already! You are a natural angler.',
      'Elder Moss mentioned the Ancient Shrine in the North seeks rare fish and crystals for its final offering.'
    ],()=>{setQuest(5);toast('New quest: World Tree Sacred Offering',3000);AU.sfx('quest');});
  }
  return openDialogue(anglerNpc.name,anglerNpc.lines);
}

function shrinePrompt(){
  const q=game.progress.quest;
  if(q===2)return 'Offer 2 crystals';
  if(q===5)return 'Make World Tree Offering';
  return 'Pray at shrine';
}

function shrineUse(sh){
  const q=game.progress.quest;
  if(q===2){
    if(have('crystal')>=SHRINE_NEED){
      takeItems({crystal:SHRINE_NEED});game.progress.blessed=true;setQuest(3);refreshBag();
      fx.push({x:sh.x,y:sh.y-1.2,t:0,big:true});AU.sfx('shrine');
      toast('Shrine awakened! Blessing: 25% chance for double resources.',4500);
    }else{
      toast(`The Shrine requires ${SHRINE_NEED} Aether Crystals (you have ${have('crystal')}).`,3500,true);AU.sfx('error');
    }
    return;
  }
  if(q===5){
    if(have('crystal')>=2&&countRareFish()>=2){
      takeItems({crystal:2});
      let rem=2;
      for(const f of FISH_TABLE){
        if((f.rarity==='rare'||f.rarity==='legendary')&&have(f.id)>0&&rem>0){
          const take=Math.min(have(f.id),rem);
          takeItems({[f.id]:take});rem-=take;
        }
      }
      player.inventory['fish_spirit']=(player.inventory['fish_spirit']||0)+1;
      setQuest(6);refreshBag();
      fx.push({x:sh.x,y:sh.y-1.2,t:0,big:true});AU.sfx('quest');
      toast('World Tree Blessing bestowed! Received Legendary Spirit Salmon!',4800);
    }else{
      toast('Bring 2 Aether Crystals and 2 Rare/Legendary Fish for the offering.',3600,true);AU.sfx('error');
    }
    return;
  }
  if(q>=3){
    fx.push({x:sh.x,y:sh.y-1.2,t:0});AU.sfx('shrine');
    toast('Warm golden light radiates from the World Tree.',3000);return;
  }
  toast(sh.lines[sh.idx%sh.lines.length],3500);sh.idx++;fx.push({x:sh.x,y:sh.y-1.2,t:0});AU.sfx('shrine');
}

const RECIPES=[
  {id:'rod',name:'Fishing Rod',desc:'Cast into rivers & lakes to catch 9 species of fish',cost:{wood:3,stone:2},once:true},
  {id:'axe',name:'Stone Axe',desc:'Chop trees 40% faster',cost:{wood:4,stone:2},once:true},
  {id:'pick',name:'Stone Pickaxe',desc:'Mine rocks and crystals 40% faster',cost:{wood:3,stone:4},once:true},
  {id:'tonic',name:'Berry Tonic',desc:'+30% move speed for 60 s',cost:{berries:3},once:false}
];
let craftOpen=false;
const owned=r=>r.once&&game.progress.tools[r.id];
const canCraft=r=>!owned(r)&&hasItems(r.cost);

function openCraft(){
  if(game.progress.quest<2){
    toast('Elder Moss knows how to use this campfire. Talk to him first.',3500,true);AU.sfx('error');return;
  }
  craftOpen=true;keys.clear();touchVec={x:0,y:0};player.walk=0;$('craft').hidden=false;renderCraft();AU.sfx('ui');
}
function closeCraft(){craftOpen=false;$('craft').hidden=true;AU.sfx('ui');}
function renderCraft(){
  $('recipes').innerHTML=RECIPES.map(r=>{
    const cost=Object.entries(r.cost).map(([k,v])=>`<span style="color:${have(k)>=v?'#9fd88a':'#e8806a'}">${k} ${Math.min(have(k),v)}/${v}</span>`).join(' · ');
    return `<div class="recipe"><div><b>${r.name}</b><div class="note">${r.desc}</div><div class="note">${cost}</div></div><button type="button" data-craft="${r.id}" ${canCraft(r)?'':'disabled'}>${owned(r)?'Crafted':'Craft'}</button></div>`;
  }).join('');
}
function craft(id){
  const r=RECIPES.find(x=>x.id===id);if(!r)return false;
  if(!canCraft(r)){toast(owned(r)?'You already have that.':'Not enough materials.',2000,true);AU.sfx('error');return false;}
  takeItems(r.cost);
  if(r.once)game.progress.tools[r.id]=true;
  else{player.tonic=60;AU.sfx('tonic');}
  game.progress.crafted++;game.changed=true;toast('Crafted: '+r.name,2500);if(r.once)AU.sfx('craft');
  refreshBag();renderCraft();autosave();return true;
}
$('recipes').addEventListener('click',e=>{const b=e.target.closest('[data-craft]');if(b)craft(b.dataset.craft);});
$('craftClose').addEventListener('click',closeCraft);
$('bagBtnTop').addEventListener('click',toggleBag);
$('bagCloseBtn').addEventListener('click',toggleBag);
$('questBtn').addEventListener('click',toggleQuestModal);
$('questCloseBtn').addEventListener('click',toggleQuestModal);
$('quest').addEventListener('click',toggleQuestModal);

const isCoarse=matchMedia('(pointer:coarse)').matches;
const stick=$('stick'),knob=$('knob');let stickPointer=null;
function setStick(e){
  const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=36,l=Math.hypot(dx,dy),s=l>max?max/l:1;
  touchVec={x:dx*s/max,y:dy*s/max};knob.style.left=`calc(50% + ${dx*s}px)`;knob.style.top=`calc(50% + ${dy*s}px)`;
}
stick.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);setStick(e);});
stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)setStick(e);});
function releaseStick(e){if(e.pointerId===stickPointer){stickPointer=null;touchVec={x:0,y:0};knob.style.left='50%';knob.style.top='50%';}}
stick.addEventListener('pointerup',releaseStick);stick.addEventListener('pointercancel',releaseStick);
$('act').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
$('bag').addEventListener('pointerdown',e=>{e.preventDefault();toggleBag();});
let lastTap=0;canvas.addEventListener('pointerdown',e=>{if(!isCoarse)return;const now=Date.now();if(now-lastTap<280)interact();lastTap=now;});

// =========================================================================
// 9. SAVE / LOAD SYSTEM (BACKWARD COMPATIBLE WITH P04/P05 CHECKSUM SAVES)
// =========================================================================
const SAVE_FORMAT='pixel-world-save',SAVE_VERSION=4,MIN_VERSION=2,AUTOSAVE_KEY='pixelworld.autosave',SETTINGS_KEY='pixelworld.settings';
const RESPAWN={tree:30,rock:40,bush:20,crystal:60};
const SHIRTS=[{name:'Blue',main:C.cloth,dark:C.clothDark},{name:'Green',main:C.grass,dark:C.grassDark},{name:'Gray',main:C.stone,dark:C.stoneDark},{name:'Sand',main:C.dirt,dark:C.dirtDark}];
const FACES=['up','down','left','right'];
const NAME_MAX=16,MAX_STACK=999999,MAX_OFFLINE=7*86400,MAX_FILE_BYTES=1e6;
const newStats=()=>({playSeconds:0,gathered:{wood:0,stone:0,berries:0,crystal:0},fishCaught:0,rareFishCaught:0});
const game={started:false,profile:{name:'Traveler',shirt:0},stats:newStats(),progress:newProgress(),fileSavedAt:0,changed:false,storageOk:true,settings:{autosave:true,music:true,sfx:true,volume:.6}};
let menuOpen=false;
function paused(){return !game.started||menuOpen||craftOpen||bagOpen||questOpen;}

function blockedAt(x,y){
  if(inWater(x,y))return true;
  for(const o of resources)if(o.kind!=='bush'&&o.charges>0&&distIso({x,y},o)<13)return true;
  for(const o of decor)if(distIso({x,y},o)<13)return true;
  for(const s of structs)for(const c of s.col)if(distIso({x,y},{x:s.x+c[0],y:s.y+c[1]})<c[2])return true;
  return distIso({x,y},npc)<13||distIso({x,y},anglerNpc)<13;
}

function checksum(str){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');}
const clampNum=(v,min,max,def)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):def;
const clampInt=(v,min,max,def)=>Math.floor(clampNum(v,min,max,def));
const round2=v=>Math.round(v*100)/100;
function cleanName(v){return String(v==null?'':v).replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,NAME_MAX)||'Traveler';}

function snapshot(){
  const inv={};for(const id of ITEM_IDS)if(player.inventory[id]>0)inv[id]=player.inventory[id];
  return{
    game:'pixel-world',version:SAVE_VERSION,savedAt:Date.now(),
    profile:{name:game.profile.name,shirt:game.profile.shirt},
    player:{x:round2(player.x),y:round2(player.y),face:player.face},
    inventory:inv,
    stats:{
      playSeconds:Math.floor(game.stats.playSeconds),
      gathered:{...game.stats.gathered},
      fishCaught:game.stats.fishCaught||0,
      rareFishCaught:game.stats.rareFishCaught||0
    },
    progress:{
      quest:game.progress.quest,
      tools:{...game.progress.tools},
      blessed:game.progress.blessed,
      crafted:game.progress.crafted
    },
    world:{seed:SEED,mapSize:MAP,resources:resources.map(r=>({kind:r.kind,charges:r.charges,respawn:round2(Math.max(0,r.respawn))}))}
  };
}
function pack(data){return JSON.stringify({format:SAVE_FORMAT,checksum:checksum(JSON.stringify(data)),data},null,1);}

const fail=error=>({ok:false,error});
function parseSave(text){
  let o;try{o=JSON.parse(text);}catch(e){return fail('Not a valid save file (could not read it as JSON).');}
  if(!o||o.format!==SAVE_FORMAT||typeof o.data!=='object'||o.data===null)return fail('This is not a Pixel World save file.');
  const d=o.data;
  if(d.game!=='pixel-world'||!Number.isInteger(d.version))return fail('This is not a Pixel World save file.');
  if(d.version>SAVE_VERSION)return fail('This save was made by a newer version of the game.');
  if(d.version<MIN_VERSION)return fail('This save is from an old version that is no longer supported.');
  if(o.checksum!==checksum(JSON.stringify(d)))return fail('Save file is damaged or was edited (checksum mismatch).');
  return{ok:true,data:sanitize(d)};
}

function sanitize(d){
  const pr=d.profile||{},p=d.player||{},st=d.stats||{},g=st.gathered||{},w=d.world||{},pg=d.progress||{},tl=pg.tools||{};
  const inventory={};
  for(const id of ITEM_IDS){
    const n=clampInt(d.inventory&&d.inventory[id],0,MAX_STACK,0);
    if(n>0)inventory[id]=n;
  }
  const gathered={};for(const id of ['wood','stone','berries','crystal'])gathered[id]=clampInt(g[id],0,1e9,0);
  let res=null;
  if(w.seed===SEED&&w.mapSize===MAP&&Array.isArray(w.resources)&&w.resources.length<=resources.length){
    res=[];
    for(let i=0;i<w.resources.length;i++){
      const s=w.resources[i],b=resources[i];
      if(!s||s.kind!==b.kind){res=null;break;}
      const charges=clampInt(s.charges,0,b.max,b.max);
      let respawn=clampNum(s.respawn,0,RESPAWN[b.kind],0);
      if(charges===0&&respawn<=0)respawn=RESPAWN[b.kind];
      res.push({charges,respawn:charges===0?respawn:0});
    }
  }
  const isLegacyMap=!w.mapSize||w.mapSize<50;
  const px=isLegacyMap?SPAWN.x:clampNum(p.x,2.5,MAP-3.5,SPAWN.x);
  const py=isLegacyMap?SPAWN.y:clampNum(p.y,2.5,MAP-3.5,SPAWN.y);

  return{
    savedAt:clampNum(d.savedAt,0,Date.now(),Date.now()),
    profile:{name:cleanName(pr.name),shirt:Number.isInteger(pr.shirt)&&pr.shirt>=0&&pr.shirt<SHIRTS.length?pr.shirt:0},
    player:{x:px,y:py,face:FACES.includes(p.face)?p.face:'down'},
    inventory,
    stats:{
      playSeconds:clampInt(st.playSeconds,0,1e9,0),
      gathered,
      fishCaught:clampInt(st.fishCaught,0,1e9,0),
      rareFishCaught:clampInt(st.rareFishCaught,0,1e9,0)
    },
    resources:res,
    progress:{
      quest:clampInt(pg.quest,0,6,0),
      tools:{axe:tl.axe===true,pick:tl.pick===true,rod:tl.rod===true},
      blessed:pg.blessed===true,
      crafted:clampInt(pg.crafted,0,1e6,0)
    }
  };
}

function applySave(c){
  buildWorld();cam.init=false;
  game.profile={...c.profile};
  game.stats={playSeconds:c.stats.playSeconds,gathered:{...c.stats.gathered},fishCaught:c.stats.fishCaught,rareFishCaught:c.stats.rareFishCaught};
  game.progress={quest:c.progress.quest,tools:{...c.progress.tools},blessed:c.progress.blessed,crafted:c.progress.crafted};
  player.tonic=0;
  for(const k of Object.keys(player.inventory))delete player.inventory[k];
  Object.assign(player.inventory,c.inventory);
  if(c.resources)c.resources.forEach((s,i)=>{resources[i].charges=s.charges;resources[i].respawn=s.respawn;});
  const away=Math.min(MAX_OFFLINE,Math.max(0,(Date.now()-c.savedAt)/1000));let regrown=0;
  for(const r of resources)if(r.charges===0){r.respawn-=away;if(r.respawn<=0){r.charges=r.max;r.respawn=0;regrown++;}}
  let x=c.player.x,y=c.player.y;if(blockedAt(x,y)){x=SPAWN.x;y=SPAWN.y;}
  player.x=x;player.y=y;player.face=c.player.face;player.walk=0;player.action=null;player.dialogue=false;player.target=null;
  $('dialogue').style.display='none';closeCraft0();game.changed=false;game.started=true;refreshBag();
  return{away,regrown};
}

function startNew(name,shirt){
  buildWorld();cam.init=false;game.profile={name:cleanName(name),shirt};game.stats=newStats();game.progress=newProgress();player.tonic=0;
  for(const k of Object.keys(player.inventory))delete player.inventory[k];
  player.hotbar=['fishing_rod','berries',null,null,null,null,null,null];
  Object.assign(player,{x:SPAWN.x,y:SPAWN.y,face:'down',walk:0,action:null,dialogue:false,target:null});
  $('dialogue').style.display='none';closeCraft0();game.fileSavedAt=0;game.changed=false;game.started=true;refreshBag();autosave();
}

function readSettings(){try{const s=JSON.parse(localStorage.getItem(SETTINGS_KEY));if(s){if(typeof s.autosave==='boolean')game.settings.autosave=s.autosave;if(typeof s.music==='boolean')game.settings.music=s.music;if(typeof s.sfx==='boolean')game.settings.sfx=s.sfx;if(typeof s.volume==='number'&&isFinite(s.volume))game.settings.volume=Math.min(1,Math.max(0,s.volume));}}catch(e){}AU.configure(game.settings);}
function writeSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(game.settings));}catch(e){}}
function autosave(){if(!game.started||!game.settings.autosave)return;try{localStorage.setItem(AUTOSAVE_KEY,pack(snapshot()));game.storageOk=true;}catch(e){game.storageOk=false;}}
function loadAutosave(){try{const t=localStorage.getItem(AUTOSAVE_KEY);if(!t)return null;const r=parseSave(t);return r.ok?r.data:null;}catch(e){return null;}}

function fileName(){const d=new Date(),p=n=>String(n).padStart(2,'0');
  const slug=game.profile.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'player';
  return `pixelworld-${slug}-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}
function downloadSave(){
  const url=URL.createObjectURL(new Blob([pack(snapshot())],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=fileName();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  game.fileSavedAt=Date.now();game.changed=false;autosave();toast('Save file downloaded');refreshMenu();
}
async function importFile(file){
  if(!file)return;
  if(file.size>MAX_FILE_BYTES){toast('That file is too large to be a save file.',4000,true);return;}
  let text;try{text=await file.text();}catch(e){toast('Could not read that file.',4000,true);return;}
  const r=parseSave(text);
  if(!r.ok){toast(r.error,4500,true);return;}
  if(game.started&&game.changed&&!confirm('Loading this file replaces your current progress. Continue?'))return;
  const info=applySave(r.data);closeMenu();$('title').hidden=true;autosave();
  toast(`Loaded ${game.profile.name}`+(info.regrown>0?` · ${info.regrown} resource${info.regrown>1?'s':''} regrew`:''),3500);
}

function fmtDur(s){s=Math.floor(s);if(s<60)return s+'s';if(s<3600)return Math.floor(s/60)+'m';return Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m';}
function ago(ms){return ms?fmtDur((Date.now()-ms)/1000)+' ago':'never';}
function saveStatus(){return `Autosave ${game.settings.autosave?(game.storageOk?'ON':'BLOCKED'):'OFF'} · File: ${ago(game.fileSavedAt)}`;}
function refreshMenu(){$('musicChk').checked=game.settings.music;$('sfxChk').checked=game.settings.sfx;$('volRange').value=Math.round(game.settings.volume*100);$('menuInfo').textContent=`${game.profile.name} · played ${fmtDur(game.stats.playSeconds)}`;$('menuStatus').textContent=saveStatus();$('autosaveChk').checked=game.settings.autosave;}
function closeCraft0(){craftOpen=false;$('craft').hidden=true;}
function openMenu(){if(!game.started||menuOpen||craftOpen)return;AU.sfx('ui');menuOpen=true;keys.clear();touchVec={x:0,y:0};player.walk=0;$('menu').hidden=false;refreshMenu();}
function closeMenu(){if(menuOpen)AU.sfx('ui');menuOpen=false;$('menu').hidden=true;}
function toggleMenu(){menuOpen?closeMenu():openMenu();}
function showTitleMain(){const a=loadAutosave();$('titleMain').hidden=false;$('titleCreate').hidden=true;$('btnContinue').hidden=!a;$('continueInfo').hidden=!a;
  if(a)$('continueInfo').textContent=`${a.profile.name} · played ${fmtDur(a.stats.playSeconds)} · saved ${ago(a.savedAt)}`;
}
function showTitle(){closeMenu();$('title').hidden=false;showTitleMain();}
let pickShirt=0;
function renderSwatches(){const box=$('swatches');box.innerHTML='';SHIRTS.forEach((s,i)=>{const b=document.createElement('button');b.type='button';b.className='sw'+(i===pickShirt?' sel':'');b.style.background=s.main;b.title=s.name;b.setAttribute('aria-label',s.name);b.addEventListener('click',()=>{pickShirt=i;renderSwatches();});box.appendChild(b);});$('shirtName').textContent=SHIRTS[pickShirt].name;}
function beginCreate(){if(loadAutosave()&&!confirm('Starting a new game overwrites the autosave in this browser. Continue?'))return;
  $('titleMain').hidden=true;$('titleCreate').hidden=false;pickShirt=0;renderSwatches();$('nameIn').value='';$('nameIn').focus();
}
function finishCreate(){startNew($('nameIn').value,pickShirt);$('title').hidden=true;toast(`Welcome to Pixel World P06, ${game.profile.name}`);}

$('btnContinue').addEventListener('click',()=>{const a=loadAutosave();if(!a){showTitleMain();return;}applySave(a);$('title').hidden=true;toast(`Welcome back, ${game.profile.name}`);});
$('btnNew').addEventListener('click',beginCreate);
$('btnImport').addEventListener('click',()=>$('fileIn').click());
$('btnStart').addEventListener('click',finishCreate);
$('btnBack').addEventListener('click',showTitleMain);
$('nameIn').addEventListener('keydown',e=>{if(e.key==='Enter')finishCreate();});
$('menuBtn').addEventListener('click',toggleMenu);
$('btnSaveFile').addEventListener('click',downloadSave);
$('btnLoadFile').addEventListener('click',()=>$('fileIn').click());
$('btnClose').addEventListener('click',closeMenu);
$('btnTitle').addEventListener('click',()=>{autosave();showTitle();});
const audioChanged=()=>{writeSettings();AU.configure(game.settings);};
$('musicChk').addEventListener('change',e=>{game.settings.music=e.target.checked;audioChanged();});
$('sfxChk').addEventListener('change',e=>{game.settings.sfx=e.target.checked;audioChanged();if(e.target.checked)AU.sfx('ui');});
$('volRange').addEventListener('input',e=>{game.settings.volume=e.target.value/100;audioChanged();});
$('volRange').addEventListener('change',()=>AU.sfx('ui'));
addEventListener('pointerdown',()=>AU.unlock(),{capture:true});addEventListener('keydown',()=>AU.unlock(),{capture:true});
$('autosaveChk').addEventListener('change',e=>{game.settings.autosave=e.target.checked;writeSettings();if(e.target.checked)autosave();refreshMenu();});
$('fileIn').addEventListener('change',e=>{importFile(e.target.files[0]);e.target.value='';});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();importFile(e.dataTransfer&&e.dataTransfer.files[0]);});
document.addEventListener('click',e=>{if(e.target.tagName==='BUTTON')e.target.blur();});
setInterval(autosave,15000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave();});
addEventListener('pagehide',autosave);
readSettings();showTitleMain();renderHotbar();

if(new URLSearchParams(location.search).has('test')){
  window.__pixelWorld={
    playerAnim,ACTION_ANIM,nearest,game,player,checksum,pack,snapshot,parseSave,autosave,SEED,MAP,
    get resources(){return resources;},teleport(x,y){player.x=x;player.y=y;},blockedAt,PW,cam,
    get structs(){return structs;},get deer(){return deer;},get fx(){return fx;},inWater,
    craft,RECIPES,setQuest,elderTalk,shrineUse,refreshBag,perf,AU,fishing,FISH_TABLE,
    get ground(){return ground;},get dpr(){return dpr;},get craftOpen(){return craftOpen;},get waterTiles(){return waterTiles;}
  };
}

function loop(t){rawDt=Math.min((t-last)/1000||0,1);const dt=Math.min(rawDt,0.05);last=t;update(dt);requestAnimationFrame(loop);}
AS.start();
requestAnimationFrame(loop);
})();