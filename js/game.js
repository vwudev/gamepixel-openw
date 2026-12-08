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
  skin:'#e8b98a',cloth:'#3b6fc4',clothDark:'#27478a',cream:'#f4f1de'
};

// 1. MAP EXPANSION (100x100 ISOMETRIC ZONES, RIVER-TO-LAKE, BANK-TO-BANK BRIDGES)
const TILE_W=64,TILE_H=32,MAP=100,SEED=1337;
const SPAWN={x:50,y:51};

function isLakeOrRiver(x,y){
  const dxW=(x-21)/8.8,dyW=(y-50)/9.2;
  if(dxW*dxW+dyW*dyW<=1.0)return true;
  const dxE=(x-79)/8.8,dyE=(y-50)/9.2;
  if(dxE*dxE+dyE*dyE<=1.0)return true;
  if(x>=24&&x<=76){
    const ry=66+Math.sin((x-50)*0.11)*1.8;
    if(Math.abs(y-ry)<=1.35)return true;
  }
  if(y>=22&&y<=43){
    const bx=74+Math.sin((y-33)*0.22)*1.5;
    if(Math.abs(x-bx)<=1.15)return true;
  }
  return false;
}

const BRIDGES=[
  {x:50.0,y:66.0,hw:1.75,hh:3.1,dir:'ns'},
  {x:30.2,y:50.0,hw:3.4,hh:1.65,dir:'ew'},
  {x:69.8,y:50.0,hw:3.4,hh:1.65,dir:'ew'},
  {x:74.0,y:33.0,hw:3.0,hh:1.65,dir:'ew'}
];

function onBridge(x,y){
  for(const b of BRIDGES){
    if(Math.abs(x-b.x)<=b.hw&&Math.abs(y-b.y)<=b.hh)return b;
  }
  return null;
}

function nearBridgeApproach(x,y){
  for(const b of BRIDGES){
    if(Math.abs(x-b.x)<=b.hw+2.4&&Math.abs(y-b.y)<=b.hh+2.4)return true;
  }
  return false;
}

const inWater=(x,y)=>isLakeOrRiver(x,y)&&!onBridge(x,y);
const reservedAt=(x,y)=>isLakeOrRiver(x,y)||!!onBridge(x,y)||nearBridgeApproach(x,y)||
  (x>=38&&x<=62&&y>=38&&y<=60)||
  (x>=40&&x<=60&&y>=6&&y<=22)||
  (Math.abs(x-50)<=3&&y>=17&&y<=86)||
  (Math.abs(y-50)<=3&&x>=24&&x<=76);

const AU=window.PW&&window.PW.audio||{sfx(){},unlock(){},water(){},configure(){},stats:{sfx:{}}};
let rawDt=0,W=640,H=360,dpr=1,last=0,elapsed=0,fps=0,frames=0,fpsTime=0,dprCap=2;
function resize(){
  const d=Math.min(devicePixelRatio||1,2,dprCap);
  canvas.width=Math.max(1,Math.floor(innerWidth*d));
  canvas.height=Math.max(1,Math.floor(innerHeight*d));
  canvas.style.width=innerWidth+'px';
  canvas.style.height=innerHeight+'px';
  ctx.setTransform(d,0,0,d,0,0);
  W=Math.max(1,innerWidth);
  H=Math.max(1,innerHeight);
  dpr=d;
}
addEventListener('resize',resize);resize();

const iso=(x,y)=>({x:(x-y)*32,y:(x+y)*16});
const hash=(x,y)=>{let n=(x*374761393+y*668265263+SEED*1442695041)|0;n=(n^(n>>>13))*1274126177;return(n^(n>>>16))>>>0;};
function randGen(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}

let world=[],tileGrid=[],waterDepth=new Uint8Array(MAP*MAP),resources=[],decor=[];
let npc={x:52,y:50,name:'Elder Moss',lines:[
  'Welcome to the expanded Pixel World, traveler!',
  'Chop trees, mine stones, pick berries, or craft a Fishing Rod at the campfire to fish in the East and West lakes.',
  'Watch out for glowing Rift Gates! Step up and press E to enter procedural 50x50 dungeons.'
]};
let anglerNpc={x:33.5,y:48.5,name:'Angler Finn',lines:[
  'Ahoy! The West and East lakes teem with 9 species of fish.',
  'Craft a Fishing Rod at the village campfire (2 Wood + 1 Stone), face the shoreline, and press E or Space to cast!',
  'Watch for the [!] alert and rippling water, then reel in within 1.8 seconds!'
]};

let structs=[],deer=[],fx=[],flies=[],waterTiles=[],minimapCache=null;
let colGrid=null,resGrid=null;
const CHUNK_SIZE=20,CHUNKS_PER_SIDE=Math.ceil(MAP/CHUNK_SIZE);
const groundChunks=new Map();

const clearOf=(x,y,r)=>{
  if(reservedAt(x,y))return false;
  for(const o of resources)if(Math.hypot(o.x-x,o.y-y)<r)return false;
  for(const s of structs)if(Math.hypot(s.x-x,s.y-y)<(s.clear||2)+r-2)return false;
  return Math.hypot(x-SPAWN.x,y-SPAWN.y)>=3.5&&Math.hypot(x-npc.x,y-npc.y)>=3.5&&Math.hypot(x-anglerNpc.x,y-anglerNpc.y)>=3.0;
};
function grid(n,r){const c=[];for(let i=0;i<n;i++)for(let j=0;j<n;j++)c.push([i-(n-1)/2,j-(n-1)/2,r]);return c;}

function rebuildSpatialGrids(){
  colGrid=Array.from({length:MAP*MAP},()=>[]);
  resGrid=Array.from({length:MAP*MAP},()=>[]);
  const addStatic=(gx,gy,cx,cy,rad)=>{
    const x0=Math.max(0,Math.floor(gx-1)),x1=Math.min(MAP-1,Math.ceil(gx+1));
    const y0=Math.max(0,Math.floor(gy-1)),y1=Math.min(MAP-1,Math.ceil(gy+1));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)colGrid[y*MAP+x].push({x:cx,y:cy,r:rad});
  };
  for(const o of decor)addStatic(o.x,o.y,o.x,o.y,13);
  for(const s of structs)for(const c of s.col)addStatic(s.x+c[0],s.y+c[1],s.x+c[0],s.y+c[1],c[2]);
  for(const r of resources){
    const x0=Math.max(0,Math.floor(r.x-1)),x1=Math.min(MAP-1,Math.ceil(r.x+1));
    const y0=Math.max(0,Math.floor(r.y-1)),y1=Math.min(MAP-1,Math.ceil(r.y+1));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)resGrid[y*MAP+x].push(r);
  }
}

function buildMinimapCache(){
  const cv=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(MAP,MAP):document.createElement('canvas');
  cv.width=MAP;cv.height=MAP;
  const c=cv.getContext('2d');
  for(let y=0;y<MAP;y++){
    for(let x=0;x<MAP;x++){
      const idx=y*MAP+x,t=tileGrid[idx];
      if(!t)continue;
      if(t.type==='water')c.fillStyle=waterDepth[idx]===1?'#5ec8e5':'#247ba0';
      else if(t.type==='dirt')c.fillStyle='#a8774a';
      else if(t.type==='stone')c.fillStyle='#78828e';
      else c.fillStyle=(x+y)%2===0?'#4c9441':'#428439';
      c.fillRect(x,y,1,1);
    }
  }
  c.fillStyle='#c47d3b';
  for(const b of BRIDGES)c.fillRect(Math.floor(b.x-b.hw),Math.floor(b.y-b.hh),Math.ceil(b.hw*2),Math.ceil(b.hh*2));
  c.fillStyle='#e2e8f0';
  for(const s of structs)if(s.kind==='house')c.fillRect(Math.round(s.x)-1,Math.round(s.y)-1,3,3);
  c.fillStyle='#1f4d26';
  for(const o of resources)if(o.kind==='tree')c.fillRect(Math.round(o.x),Math.round(o.y),1,1);
  minimapCache=cv;
}

function placeScenery(rng){
  structs=[];deer=[];fx=[];flies=[];
  const add=s=>{structs.push(s);decor=decor.filter(d=>Math.hypot(d.x-s.x,d.y-s.y)>(s.clear||2));return s;};

  add({kind:'house',x:42,y:42,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:58,y:42,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:42,y:57,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  add({kind:'house',x:58,y:57,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});

  for(let k=0;k<4;k++){
    add({kind:'fence',x:45.5+k,y:41,still:'fence',clear:.6,col:[[0,0,10]]});
    add({kind:'fence',x:45.5+k,y:58,still:'fence',clear:.6,col:[[0,0,10]]});
  }

  add({kind:'campfire',x:50,y:48.5,clear:1.2,col:[[0,0,10]],prompt:'Craft at campfire',reach:48,onUse:openCraft});
  flies.push({x:51,y:47.5});

  add({kind:'world_tree',x:50,y:11.5,still:'tree_ancient',scale:2.35,shadow:135,clear:4.5,col:grid(3,24)});
  add({kind:'shrine',x:50,y:17,still:'shrine',scale:1.45,shadow:62,clear:3.0,col:[[0,0,26]],prompt:'Examine shrine',promptFn:shrinePrompt,onUse:shrineUse,reach:54,idx:0,
    lines:[
      'The crystal hums beneath the towering World Tree. Ancient roots coil around the stone altar.',
      'Faint emerald sparks drift upward, resonating with the waters of the East and West lakes.',
      'Bring crystals from the southern bank and rare fish from the lakes to awaken the Shrine.'
    ]
  });
  flies.push({x:50,y:16},{x:48,y:13},{x:52,y:13});

  add({kind:'ancient',x:42,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:58,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:16,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:84,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});

  for(let i=0,n=0;i<260&&n<14;i++){
    const x=6+rng()*(MAP-12),y=6+rng()*(MAP-12);
    if(clearOf(x,y,3.2)&&decor.every(d=>Math.hypot(d.x-x,d.y-y)>2.5)){
      add({kind:'rocks',x,y,still:'rock_cluster',shadow:36,clear:2.5,col:[[0,0,15]],flip:rng()<.5});
      n++;
    }
  }

  const deerHomes=[[36,32],[64,32],[34,74],[66,74],[22,26],[78,26]];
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
  groundChunks.clear();

  for(let y=0;y<MAP;y++){
    for(let x=0;x<MAP;x++){
      const h=hash(x,y);
      let type=h%19===0?'stone':(h%2?'grass':'grass2');

      const inPlaza=x>=45&&x<=55&&y>=45&&y<=55;
      const onNorthRoad=Math.abs(x-50)<=1&&y>=17&&y<=45;
      const onSouthRoad=Math.abs(x-50)<=1&&y>=55&&y<=86;
      const onEastWestRoad=Math.abs(y-50)<=1&&x>=26&&x<=74;
      const onBrookRoad=Math.abs(y-33)<=1&&x>=69&&x<=79;
      const onShrineCourt=Math.hypot(x-50,y-15)<=6.2;

      if(inPlaza||onNorthRoad||onSouthRoad||onEastWestRoad||onBrookRoad||onShrineCourt||onBridge(x,y))type='dirt';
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

  const rng=randGen(SEED),placed=[];
  const farFromAll=(x,y,minD)=>{
    if(reservedAt(x,y))return false;
    if(Math.hypot(x-SPAWN.x,y-SPAWN.y)<4||Math.hypot(x-npc.x,y-npc.y)<3.5||Math.hypot(x-anglerNpc.x,y-anglerNpc.y)<3.0)return false;
    for(const p of placed)if(Math.hypot(p.x-x,p.y-y)<minD)return false;
    return true;
  };
  function freeInZone(xMin,xMax,yMin,yMax,minD=3.6){
    for(let i=0;i<400;i++){
      const x=xMin+Math.floor(rng()*(xMax-xMin));
      const y=yMin+Math.floor(rng()*(yMax-yMin));
      if(!farFromAll(x,y,minD))continue;
      const pt={x,y};placed.push(pt);return pt;
    }
    return null;
  }

  for(let i=0;i<16;i++){const p=freeInZone(8,38,10,36,4.0);if(p)resources.push({...p,kind:'tree',charges:3,max:3,respawn:0,action:1.5,collider:8});}
  for(let i=0;i<16;i++){const p=freeInZone(62,92,10,38,4.0);if(p)resources.push({...p,kind:'tree',charges:3,max:3,respawn:0,action:1.5,collider:8});}
  for(let i=0;i<12;i++){const p=freeInZone(10,40,71,90,3.8);if(p)resources.push({...p,kind:'rock',charges:3,max:3,respawn:0,action:2,collider:8});}
  for(let i=0;i<12;i++){const p=freeInZone(60,90,71,90,3.8);if(p)resources.push({...p,kind:'rock',charges:3,max:3,respawn:0,action:2,collider:8});}
  for(let i=0;i<22;i++){const p=freeInZone(12,88,14,84,3.8);if(p)resources.push({...p,kind:'bush',charges:2,max:2,respawn:0,action:1,collider:0});}
  for(let i=0;i<28;i++){const p=freeInZone(5,95,6,94,4.4);if(p)decor.push({...p,kind:'tree'});}

  const crystalSpots=[
    [43,72],[57,72],[47,77],[53,79],[37,75],[63,75],
    [39,22],[61,22],[33,18],[67,18]
  ];
  for(const [tx,ty] of crystalSpots){
    if(!reservedAt(tx,ty)){
      resources.push({x:tx,y:ty,kind:'crystal',charges:3,max:3,respawn:0,action:3,collider:8});
      decor=decor.filter(d=>Math.hypot(d.x-tx,d.y-ty)>3.0);
    }
  }

  waterTiles=world.filter(t=>t.type==='water');
  world.sort((a,b)=>(a.x+a.y)-(b.x+b.y));
  placeScenery(rng);
  rebuildSpatialGrids();
  buildMinimapCache();
}
buildWorld();

// 2. PLAYER, CAMERA & PROJECTION
const perf={draw:0,low:0,drops:0};
const player={
  x:SPAWN.x,y:SPAWN.y,px:0,py:0,face:'down',walk:0,
  hp:100,maxHp:100,invuln:0,
  inventory:{},hotbar:['fishing_rod','berries',null,null,null,null,null,null],slot:0,
  target:null,action:null,dialogue:false,tonic:0,sprint:false,wphase:0,animId:'player_idle',animT0:0
};
const cam={x:0,y:0,init:false};

function updateCamera(dt){
  const t=iso(player.x,player.y);
  if(!cam.init||Math.hypot(t.x-cam.x,t.y-cam.y)>700){cam.x=t.x;cam.y=t.y;cam.init=true;}
  else{const k=1-Math.exp(-dt*9);cam.x+=(t.x-cam.x)*k;cam.y+=(t.y-cam.y)*k;}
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
    poly([[x,y-16],[x+32,y],[x,y+16],[x-32,y]],t.type==='dirt'?C.dirt:C.grass,C.outline,c);
    c.fillStyle=t.type==='dirt'?C.dirtDark:C.grassLight;
    c.fillRect(x-16,y-4,3,2);
    return;
  }
  if(t.type==='dirt'){
    c.save();c.globalAlpha=.72;
    poly([[x,y-15],[x+30,y],[x,y+15],[x-30,y]],C.dirt,null,c);
    c.restore();
    c.fillStyle=C.dirtDark;c.fillRect(x-1,y+8,3,2);
  }
}

// 3. CHUNKED GROUND CACHE (20x20 CHUNKS) & PROCEDURAL WATER SHADER
let waterFr=null;

function getOrBuildChunk(cx,cy){
  const key=cx+','+cy;
  let ch=groundChunks.get(key);
  if(ch&&ch.dpr===dpr)return ch;

  const x0=cx*CHUNK_SIZE,y0=cy*CHUNK_SIZE;
  const x1=Math.min(MAP,x0+CHUNK_SIZE),y1=Math.min(MAP,y0+CHUNK_SIZE);
  const cIso=iso((x0+x1)*0.5,(y0+y1)*0.5);
  const w=CHUNK_SIZE*64+140,h=CHUNK_SIZE*32+140;
  const ox=cIso.x-w*0.5,oy=cIso.y-h*0.5;

  const cv=document.createElement('canvas');
  cv.width=Math.ceil(w*dpr);cv.height=Math.ceil(h*dpr);
  const c=cv.getContext('2d');
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.scale(dpr,dpr);c.translate(-ox,-oy);

  const tiles=[];
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)tiles.push(tileGrid[y*MAP+x]);
  tiles.sort((a,b)=>(a.x+a.y)-(b.x+b.y));

  for(const t of tiles){
    const p=iso(t.x,t.y);
    if(t.type==='water'){if(t.x===MAP-1)SP.still(c,'tile_block',p.x,p.y);continue;}
    tile(t,c,p.x,p.y);
  }
  ch={cv,ox,oy,w,h,dpr};
  groundChunks.set(key,ch);
  return ch;
}

function drawGround(){
  const baseDx=Math.round(W/2-cam.x),baseDy=Math.round(H/2-cam.y+12);
  for(let cy=0;cy<CHUNKS_PER_SIDE;cy++){
    for(let cx=0;cx<CHUNKS_PER_SIDE;cx++){
      const cIso=iso((cx+0.5)*CHUNK_SIZE,(cy+0.5)*CHUNK_SIZE);
      const sx=baseDx+cIso.x,sy=baseDy+cIso.y;
      if(sx<-780||sx>W+780||sy<-450||sy>H+450)continue;
      const ch=getOrBuildChunk(cx,cy);
      ctx.drawImage(ch.cv,Math.round(baseDx+ch.ox),Math.round(baseDy+ch.oy),ch.w,ch.h);
    }
  }
}

function getVisibleBounds(pad=3){
  const corners=[[0,0],[W,0],[0,H],[W,H]];
  let minX=MAP,maxX=0,minY=MAP,maxY=0;
  for(const [sx,sy] of corners){
    const dx=sx-W*0.5+cam.x,dy=sy-H*0.5+cam.y-12;
    const gx=(dx/32+dy/16)*0.5,gy=(dy/16-dx/32)*0.5;
    if(gx<minX)minX=gx;if(gx>maxX)maxX=gx;
    if(gy<minY)minY=gy;if(gy>maxY)maxY=gy;
  }
  return{
    x0:Math.max(0,Math.floor(minX-pad)),
    x1:Math.min(MAP-1,Math.ceil(maxX+pad)),
    y0:Math.max(0,Math.floor(minY-pad)),
    y1:Math.min(MAP-1,Math.ceil(maxY+pad))
  };
}

function buildWater(){
  waterFr={shallow:[],deep:[],dpr};
  const N=8;
  for(const mode of ['shallow','deep']){
    for(let f=0;f<N;f++){
      const cv=document.createElement('canvas');
      cv.width=Math.ceil(68*dpr);cv.height=Math.ceil(36*dpr);
      const c=cv.getContext('2d');
      c.scale(dpr,dpr);c.translate(34,18);
      c.beginPath();c.moveTo(0,-17);c.lineTo(33,0);c.lineTo(0,17);c.lineTo(-33,0);c.closePath();
      const g=c.createLinearGradient(0,-17,0,17);
      if(mode==='shallow'){
        g.addColorStop(0,'#5ec8e5');g.addColorStop(1,'#3ea8cc');
      }else{
        g.addColorStop(0,'#2b8bb3');g.addColorStop(1,'#247ba0');
      }
      c.fillStyle=g;c.fill();
      if(mode==='shallow'){
        c.strokeStyle='rgba(235,250,255,0.52)';c.lineWidth=1.5;c.stroke();
      }
      c.save();c.clip();
      c.strokeStyle=mode==='shallow'?'rgba(255,255,255,.45)':'rgba(210,242,255,.28)';
      c.lineWidth=1.2;
      for(let k=0;k<3;k++){
        const yy=-9+k*9+Math.sin((f/N+k*.33)*6.283)*2.5;
        c.beginPath();c.moveTo(-22,yy);c.quadraticCurveTo(-8,yy-3,0,yy);c.quadraticCurveTo(8,yy+3,22,yy);c.stroke();
      }
      c.restore();
      waterFr[mode].push(cv);
    }
  }
}

function drawWater(){
  if(!waterFr||waterFr.dpr!==dpr)buildWater();
  const fi=Math.floor(elapsed*3.2);
  const b=getVisibleBounds(2);
  for(let y=b.y0;y<=b.y1;y++){
    for(let x=b.x0;x<=b.x1;x++){
      const idx=y*MAP+x;
      if(waterDepth[idx]===0)continue;
      const p=screenPos(x,y);
      const bank=waterDepth[idx]===1?waterFr.shallow:waterFr.deep;
      ctx.drawImage(bank[(fi+x*2+y)&7],Math.round(p.x)-34,Math.round(p.y)-18,68,36);
    }
  }
}

function drawBridges(){
  for(const b of BRIDGES){
    const p=screenPos(b.x,b.y);
    if(p.x<-220||p.x>W+220||p.y<-140||p.y>H+140)continue;
    if(b.dir==='ns'&&SP.still(ctx,'bridge',p.x,p.y,{scale:1.25}))continue;
    const q=[[b.x-b.hw,b.y-b.hh],[b.x+b.hw,b.y-b.hh],[b.x+b.hw,b.y+b.hh],[b.x-b.hw,b.y+b.hh]].map(([x,y])=>{
      const a=screenPos(x,y);return[a.x,a.y];
    });
    poly(q,C.wood,C.outline);
    const steps=5;
    ctx.strokeStyle=C.woodDark;ctx.lineWidth=1.5;
    for(let i=1;i<steps;i++){
      const t=-1+(2*i)/steps;
      const p1=b.dir==='ns'?screenPos(b.x-b.hw*.85,b.y+b.hh*t):screenPos(b.x+b.hw*t,b.y-b.hh*.85);
      const p2=b.dir==='ns'?screenPos(b.x+b.hw*.85,b.y+b.hh*t):screenPos(b.x+b.hw*t,b.y+b.hh*.85);
      ctx.beginPath();ctx.moveTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.stroke();
    }
  }
}

// 4. SPRITES & ENTITY RENDERERS (P3/P4/P5 PRESERVED)
function pixel(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h);}
function spriteTree(x,y,depleted=false){
  const p=screenPos(x,y),cx=Math.round(p.x),base=Math.round(p.y);
  if(depleted){pixel(cx-5,base-10,5,8,C.wood);pixel(cx,base-10,5,8,C.woodDark);pixel(cx-5,base-12,10,2,C.dirt);return;}
  pixel(cx-3,base-28,3,26,C.wood);pixel(cx,base-28,3,26,C.woodDark);
  for(let yy=-18;yy<=18;yy+=4)for(let xx=-18;xx<=18;xx+=4)if(xx*xx+yy*yy<340){const n=hash(x*9+xx,y*9+yy)%9;pixel(cx+xx,base-48+yy,4,4,n===0?C.leaf:n<3?C.grass:C.leafDark);}
  pixel(cx-19,base-48,4,4,C.outline);pixel(cx+16,base-48,4,4,C.outline);
}
function spriteRock(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);if(depleted){pixel(cx-8,b-5,7,4,C.stoneDark);pixel(cx+2,b-4,6,3,C.stone);}else{pixel(cx-11,b-9,22,9,C.stoneDark);pixel(cx-7,b-13,14,8,C.stone);pixel(cx-6,b-12,7,3,C.cream);}}
function spriteBush(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);pixel(cx-11,b-9,22,8,C.leafDark);pixel(cx-6,b-13,13,8,C.leaf);if(!depleted){pixel(cx-5,b-12,2,2,C.cloth);pixel(cx+3,b-9,2,2,C.cloth);pixel(cx,b-15,2,2,C.cloth);}}
function spriteCrystal(x,y,d){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);pixel(cx-11,b-9,22,9,C.stoneDark);pixel(cx-7,b-13,14,8,C.stone);if(!d){pixel(cx-3,b-18,3,8,'#58d6d0');pixel(cx+2,b-16,3,6,'#f0a050');}}
function character(x,y,face,walk,main=C.cloth,dark=C.clothDark){
  const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y),bob=walk?Math.floor(elapsed*10)%2:0;
  pixel(cx-4,b-13-bob,3,12,dark);pixel(cx+1,b-13+bob,3,12,dark);pixel(cx-5,b-2,4,2,C.woodDark);pixel(cx+1,b-2,4,2,C.woodDark);
  pixel(cx-5,b-27-bob,10,13+bob,main);pixel(cx+3,b-27-bob,2,12,dark);pixel(cx-4,b-36-bob,8,9,face==='up'?C.woodDark:C.skin);
  if(face!=='up'){pixel(cx-4,b-36-bob,8,3,C.woodDark);pixel(cx-2,b-31-bob,1,1,C.outline);pixel(cx+1,b-31-bob,1,1,C.outline);}
  pixel(cx-7,b-26,2,8,dark);pixel(cx+5,b-26,2,8,dark);
}
const ph=(x,y,len)=>(hash(x*7+3,y*13+5)%1000)/1000*len;
function drawTree(x,y,depleted,flip){
  const p=screenPos(x,y);
  if(depleted){SP.shadow(ctx,p.x,p.y,18);if(!SP.still(ctx,'tree_stump',p.x,p.y))spriteTree(x,y,true);return;}
  SP.shadow(ctx,p.x,p.y,36);
  if(!SP.anim(ctx,'tree_sway',elapsed,p.x,p.y,{phase:ph(x,y,5),flip}))if(!SP.still(ctx,'tree_oak',p.x,p.y,{flip}))spriteTree(x,y,false);
}
function drawRock(o){
  const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?10:22);
  if(!SP.still(ctx,'rock_boulder',p.x,p.y,d?{scale:.45,variant:'dim'}:{flip:(hash(o.x,o.y)&1)===1}))spriteRock(o.x,o.y,d);
}
function drawBush(o){
  const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?18:24);
  if(d){if(!SP.still(ctx,'bush_berry',p.x,p.y,{scale:.85,alpha:.8,variant:'grey'}))spriteBush(o.x,o.y,true);return;}
  if(!SP.anim(ctx,'bush_sway',elapsed,p.x,p.y,{phase:ph(o.x,o.y,4)}))if(!SP.still(ctx,'bush_berry',p.x,p.y))spriteBush(o.x,o.y,false);
}
function drawCrystal(o){
  const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?12:26);
  if(!d)SP.glow(ctx,p.x,p.y-22,44,.13+.05*Math.sin(elapsed*3+o.x),'rgba(110,235,225,1)');
  if(!SP.still(ctx,'crystal_ore',p.x,p.y,d?{scale:.6,variant:'grey'}:{flip:(hash(o.x,o.y)&1)===1}))spriteCrystal(o.x,o.y,d);
}

const ONCE_FPS_MIN=10,ONCE_FPS_MAX=24,SPRINT_ANIM_RATE=1.5,ACTION_ANIM={tree:'player_chop',rock:'player_mine',crystal:'player_mine'};
function playerAnim(){
  const a=player.action,vert=player.face==='up'||player.face==='down',o={flip:player.face==='left'};let id;
  if(player.dialogue)id='player_greeting';
  else if(fishing.state!=='IDLE'&&AS.anim('player_fish_idle')){
    // P8.1: fishing animations (single sheet assets/fishing/chr001_fishing.png)
    const st=fishing.state;
    o.flip=screenPos(fishing.bobber.x,fishing.bobber.y).x<screenPos(player.x,player.y).x;
    if(st==='CAST'){id='player_fish_cast';o.once=true;o.t=Math.max(0,CAST_TIME-fishing.timer);}
    else if(st==='WAIT')id='player_fish_wait';
    else if(st==='BITE'||st==='CATCH')id='player_fish_reel';
    else id='player_fish_idle';
    const fishAnim=AS.anim(id);
    if(!fishAnim){id='player_idle';o.once=false;}
    else if(st==='CAST')o.fps=fishAnim.e.n/CAST_TIME;
  }
  else if(a){
    id=a.anim&&AS.anim(a.anim)?a.anim:'player_gathering';
    if(id===a.anim){
      o.once=true;o.t=a.time;o.fps=Math.max(ONCE_FPS_MIN,Math.min(ONCE_FPS_MAX,AS.anim(id).e.n/Math.max(.05,a.total)));o.flip=a.flip;
    }
  }else if(player.walk>0){
    const vid=player.face==='up'?'player_walk_up':'player_walk_down';
    if(vert&&AS.anim(vid)){id=vid;o.vert=true;o.flip=false;}else id=player.sprint?'player_run':'player_walk';
  }else id='player_idle';
  o.id=id;return o;
}
function drawPlayer(){
  const p=screenPos(player.x,player.y),pa=playerAnim(),id=pa.id;SP.shadow(ctx,p.x,p.y,15);
  if(id!==player.animId){player.animId=id;player.animT0=elapsed;}
  const t=pa.once?pa.t:pa.vert?(player.wphase||0):elapsed-player.animT0;
  if(!SP.anim(ctx,id,t,p.x,p.y,{flip:pa.flip,fps:pa.once?pa.fps:undefined})){
    const sh=SHIRTS[game.profile.shirt]||SHIRTS[0];
    character(player.x,player.y,player.face,player.walk>0,sh.main,sh.dark);
  }
}
function drawNpc(){
  const p=screenPos(npc.x,npc.y);SP.shadow(ctx,p.x,p.y,15);
  if(!SP.anim(ctx,'moss_idle',elapsed,p.x,p.y))character(npc.x,npc.y,'down',false,C.wood,C.woodDark);
  ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;
  ctx.strokeText(npc.name,Math.round(p.x),Math.round(p.y)-66);ctx.fillStyle='#a7f3d0';ctx.fillText(npc.name,Math.round(p.x),Math.round(p.y)-66);ctx.textAlign='left';
}
function drawAngler(){
  const p=screenPos(anglerNpc.x,anglerNpc.y);SP.shadow(ctx,p.x,p.y,15);
  character(anglerNpc.x,anglerNpc.y,'down',false,'#2563eb','#1e3a8a');
  ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;
  ctx.strokeText(anglerNpc.name,Math.round(p.x),Math.round(p.y)-46);ctx.fillStyle='#7dd3fc';ctx.fillText(anglerNpc.name,Math.round(p.x),Math.round(p.y)-46);ctx.textAlign='left';
}
function drawDeer(d){
  const p=screenPos(d.x,d.y);SP.shadow(ctx,p.x,p.y,16);
  const id=d.state==='walk'?'deer_walk':'deer_idle';
  SP.anim(ctx,id,elapsed,p.x,p.y,{phase:d.id*1.7,flip:d.flip});
}
function drawStruct(s){
  const p=screenPos(s.x,s.y);
  if(s.kind==='campfire'){
    SP.shadow(ctx,p.x,p.y,18);
    SP.still(ctx,'item_log',p.x-9,p.y+1,{});
    SP.still(ctx,'item_log',p.x+9,p.y+2,{flip:true});
    SP.anim(ctx,'campfire',elapsed,p.x,p.y-3);
    return;
  }
  if(s.shadow)SP.shadow(ctx,p.x,p.y+2,s.shadow,.22);
  SP.still(ctx,s.still,p.x,p.y,{flip:s.flip,scale:s.scale||1});
}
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
      if(l<.12||d.timer<=0){d.state='idle';d.timer=2+d.rng()*4;continue;}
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
    g.addColorStop(0,'rgba(8,14,20,0)');g.addColorStop(1,'rgba(8,14,20,.42)');
    vig=g;
  }
  ctx.fillStyle=vig;ctx.fillRect(0,0,W,H);
}
const onScreen=(x,y)=>{const p=screenPos(x,y);return p.x>-260&&p.x<W+260&&p.y>-90&&p.y<H+380;};

// 5. FISHING SYSTEM (3 TIERS, 9 FISH, 4 STATES: CAST -> WAIT -> BITE -> CATCH)
const FISH_TABLE=[
  {id:'fish_minnow',name:'Silver Minnow',tier:'Common',rarity:'common',weight:20,icon:'🐟'},
  {id:'fish_carp',name:'River Carp',tier:'Common',rarity:'common',weight:18,icon:'🐠'},
  {id:'fish_perch',name:'Golden Perch',tier:'Common',rarity:'common',weight:12,icon:'🐡'},
  {id:'fish_catfish',name:'Mud Catfish',tier:'Common',rarity:'common',weight:10,icon:'🐋'},
  {id:'fish_trout',name:'Brook Trout',tier:'Rare',rarity:'rare',weight:13,icon:'🦈'},
  {id:'fish_eel',name:'Electric Eel',tier:'Rare',rarity:'rare',weight:10,icon:'🐍'},
  {id:'fish_koi',name:'Sunburst Koi',tier:'Rare',rarity:'rare',weight:7,icon:'🎏'},
  {id:'fish_crystal',name:'Crystal Pike',tier:'Legendary',rarity:'legendary',weight:7,icon:'💎'},
  {id:'fish_spirit',name:'Spirit Leviathan',tier:'Legendary',rarity:'legendary',weight:3,icon:'🐉'}
];

function rollFish(){
  let r=Math.random()*100;
  for(const f of FISH_TABLE){
    r-=f.weight;
    if(r<=0)return f;
  }
  return FISH_TABLE[0];
}

const CAST_TIME=1.2;
const fishing={state:'IDLE',timer:0,bobber:{x:0,y:0},ripple:0,window:0,progress:0,target:0.5,difficulty:1,fishShadow:0,misses:0};

function facingWaterSpot(){
  const dirs={
    up:[{dx:0,dy:-1.6},{dx:-1.1,dy:-1.6},{dx:1.1,dy:-1.6},{dx:0,dy:-2.3}],
    down:[{dx:0,dy:1.6},{dx:-1.1,dy:1.6},{dx:1.1,dy:1.6},{dx:0,dy:2.3}],
    left:[{dx:-1.6,dy:0},{dx:-1.6,dy:-1.0},{dx:-1.6,dy:1.0},{dx:-2.3,dy:0}],
    right:[{dx:1.6,dy:0},{dx:1.6,dy:-1.0},{dx:1.6,dy:1.0},{dx:2.3,dy:0}]
  };
  const list=dirs[player.face]||dirs.down;
  for(const o of list){
    const wx=player.x+o.dx,wy=player.y+o.dy;
    if(inWater(wx,wy))return{x:wx,y:wy};
  }
  return null;
}

function hasRod(){
  return (player.inventory.fishing_rod||0)>0||player.hotbar.includes('fishing_rod');
}

function castFishing(){
  const spot=facingWaterSpot();
  if(!spot)return false;
  if(!hasRod()){
    toast('Craft a Fishing Rod at the campfire first (2 Wood + 1 Stone)!',3200,true);
    AU.sfx('error');
    return true;
  }
  fishing.state='CAST';
  fishing.timer=CAST_TIME;
  fishing.bobber={x:spot.x,y:spot.y};
  fishing.ripple=0;fishing.progress=0;fishing.window=0;fishing.misses=0;
  // Fish silhouettes move beneath the surface while the line is waiting.
  fishing.fishShadow=0.35+Math.random()*0.55;
  player.walk=0;
  AU.sfx('rustle');
  toast('Casting fishing line…',1400);
  return true;
}

function reelFishing(){
  if(fishing.state==='BITE'){
    // A short timing challenge replaces the old single reflex check.
    if(fishing.progress<0.5){
      fishing.progress=0.5;
      fishing.target=Math.max(0.08,Math.min(0.92,fishing.target+(Math.random()-.5)*.34));
      fishing.timer=1.8;
      toast('Good pull! Keep the line steady — tap PULL again!',1500);
      return;
    }
    const caught=rollFish();
    fishing.state='CATCH';
    fishing.timer=0.55;
    player.inventory[caught.id]=(player.inventory[caught.id]||0)+1;
    addToHotbarIfSpace(caught.id);
    game.stats.fishCaught=(game.stats.fishCaught||0)+1;
    if(caught.rarity==='rare'||caught.rarity==='legendary'){
      game.stats.rareFishCaught=(game.stats.rareFishCaught||0)+1;
    }
    fx.push({x:fishing.bobber.x,y:fishing.bobber.y,t:0,big:caught.rarity!=='common'});
    AU.sfx(caught.rarity==='legendary'?'shrine':'pickup');
    toast(`Caught [${caught.tier}] ${caught.icon} ${caught.name}!`,3200);
    game.changed=true;
    refreshBag();
    autosave();
  }else if(fishing.state==='WAIT'||fishing.state==='CAST'){
    cancelFishing('Reeled in too early!');
  }
}

function cancelFishing(msg){
  fishing.state='IDLE';
  fishing.timer=0;fishing.progress=0;fishing.window=0;fishing.fishShadow=0;
  const actBtn=$('act');
  if(actBtn){actBtn.classList.remove('bite');actBtn.textContent='ACT';}
  if(msg){toast(msg,1800,true);AU.sfx('error');}
}

function updateFishing(dt){
  const actBtn=$('act');
  if(fishing.state==='IDLE'){
    if(actBtn&&actBtn.classList.contains('bite')){actBtn.classList.remove('bite');actBtn.textContent='ACT';}
    return;
  }
  fishing.timer-=dt;
  fishing.ripple+=dt*3.5;

  if(fishing.state==='CAST'&&fishing.timer<=0){
    fishing.state='WAIT';
    fishing.timer=3.5+Math.random()*5.5;
    fishing.fishShadow=0.55+Math.random()*0.4;
  }else if(fishing.state==='WAIT'&&fishing.timer<=0){
    fishing.state='BITE';
    fishing.timer=2.8;fishing.window=2.8;fishing.progress=0;fishing.target=0.35+Math.random()*.3;
    AU.sfx('quest');
    if(actBtn){actBtn.classList.add('bite');actBtn.textContent='PULL!';}
    toast('Cá cắn câu! Nhấn PULL 2 lần để ghì dây!',2200);
  }else if(fishing.state==='BITE'&&fishing.timer<=0){
    cancelFishing('The fish got away!');
  }else if(fishing.state==='CATCH'&&fishing.timer<=0){
    fishing.state='IDLE';
    if(actBtn){actBtn.classList.remove('bite');actBtn.textContent='ACT';}
  }
}

// Fishing sheets are 96x144 cells with the same (48,140) foot anchor as
// player_idle. Find the rod's outer pixel edge per frame instead of using the
// obsolete 180x168 / 1.7x coordinates from the pre-normalized fishing atlas.
const fishingTipCache=new WeakMap();
function fishingRodTip(animId,frameIndex){
  const a=AS.anim(animId);if(!a)return null;
  const e=a.e,im=a.im;
  let frames=fishingTipCache.get(im);
  if(!frames){
    const cv=document.createElement('canvas');cv.width=im.naturalWidth;cv.height=im.naturalHeight;
    const c=cv.getContext('2d',{willReadFrequently:true});c.drawImage(im,0,0);
    const pixels=c.getImageData(0,0,cv.width,cv.height).data;
    frames=new Array(e.n);
    for(let i=0;i<e.n;i++){
      const ox=(i%e.cols)*e.fw,oy=((i/e.cols)|0)+(e.row0||0);
      const y0=oy*e.fh+Math.floor(e.fh*.38),y1=oy*e.fh+Math.floor(e.fh*.94);
      let minX=e.fw,maxX=-1,minY=0,maxY=0;
      for(let y=y0;y<y1;y++)for(let x=0;x<e.fw;x++){
        const p=(y*cv.width+ox+x)*4;
        if(pixels[p+3]<96)continue;
        if(x<minX){minX=x;minY=y-oy*e.fh;}
        if(x>maxX){maxX=x;maxY=y-oy*e.fh;}
      }
      // The fishing rod is the part extending furthest sideways from the
      // centered body; the opposite edge can be a shoulder/arm on some poses.
      frames[i]=(e.ax-minX>maxX-e.ax)?{x:minX,y:minY}:{x:maxX,y:maxY};
    }
    fishingTipCache.set(im,frames);
  }
  return frames[frameIndex%frames.length]||null;
}
function drawFishing(){
  if(fishing.state==='IDLE')return;
  const pp=screenPos(player.x,player.y);
  const bp=screenPos(fishing.bobber.x,fishing.bobber.y);
  const animId=(fishing.state==='CAST')?'player_fish_cast':
    (fishing.state==='WAIT')?'player_fish_wait':'player_fish_reel';
  const pa=playerAnim();
  const frameTime=pa.once?pa.t:Math.max(0,elapsed-(player.animT0||elapsed));
  const animAsset=AS.anim(animId);
  const frame=animAsset&&SP.frame(animId,frameTime,pa.once?pa.fps:undefined);
  const tip=frame&&fishingRodTip(animId,frame.i);
  const flip=bp.x<pp.x;
  const scale=animAsset?1/(animAsset.e.scale||1):0;
  if(tip&&animAsset){
    const tipX=pp.x+(flip?animAsset.e.ax-tip.x:tip.x-animAsset.e.ax)*scale;
    const tipY=pp.y+(tip.y-animAsset.e.ay)*scale;
    const tension=fishing.state==='BITE'||fishing.state==='CATCH';
    const sag=tension?Math.sin(elapsed*20)*1.2:Math.min(18,Math.max(3,(bp.y-tipY)*.08))+Math.sin(elapsed*4)*1.5;
    ctx.save();
    ctx.lineCap='round';
    ctx.strokeStyle='rgba(9,28,42,.55)';ctx.lineWidth=2.6;
    ctx.beginPath();ctx.moveTo(tipX,tipY);
    ctx.quadraticCurveTo((tipX+bp.x)*.5,Math.max(tipY,bp.y)+sag,bp.x,bp.y);ctx.stroke();
    ctx.strokeStyle='rgba(244,248,255,.92)';ctx.lineWidth=1.05;
    ctx.beginPath();ctx.moveTo(tipX,tipY);
    ctx.quadraticCurveTo((tipX+bp.x)*.5,Math.max(tipY,bp.y)+sag,bp.x,bp.y);ctx.stroke();
    ctx.restore();
  }
  // Subtle underwater fish shadow, kept below the bobber and ripple.
  ctx.save();
  ctx.globalAlpha=fishing.state==='BITE'?.30:.18;
  const shadow=ctx.createRadialGradient(bp.x,bp.y+13,1,bp.x,bp.y+13,15);
  shadow.addColorStop(0,'rgba(5,20,34,.75)');
  shadow.addColorStop(1,'rgba(5,20,34,0)');
  ctx.fillStyle=shadow;ctx.beginPath();ctx.ellipse(bp.x,bp.y+13,15,6,0,0,Math.PI*2);ctx.fill();
  ctx.restore();

  const r1=((fishing.ripple%1)*16)+4;
  ctx.strokeStyle=fishing.state==='BITE'?'rgba(254,240,138,0.85)':'rgba(224,242,254,0.55)';
  ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(bp.x,bp.y,r1,r1*.5,0,0,Math.PI*2);ctx.stroke();

  const bobY=bp.y+(fishing.state==='BITE'?Math.sin(elapsed*28)*3:Math.sin(elapsed*4)*1.5);
  ctx.fillStyle='#ef4444';ctx.beginPath();ctx.arc(bp.x,bobY-2,3.5,Math.PI,0);ctx.fill();
  ctx.fillStyle='#f8fafc';ctx.beginPath();ctx.arc(bp.x,bobY-2,3.5,0,Math.PI);ctx.fill();

  if(fishing.state==='BITE'){
    const ay=Math.round(pp.y)-64;
    ctx.fillStyle='#f59e0b';ctx.strokeStyle='#121621';ctx.lineWidth=3;
    ctx.font='bold 18px ui-monospace,monospace';ctx.textAlign='center';
    ctx.strokeText('!',Math.round(pp.x),ay);ctx.fillText('!',Math.round(pp.x),ay);
    ctx.textAlign='left';
  }
}

// 6. MINIMAP & MAIN DRAW LOOP
let minimapTimer=0;
function drawMinimap(force=false){
  if(!force&&minimapTimer>0)return;
  minimapTimer=0.08;
  const mm=$('minimap');
  if(!mm||!minimapCache)return;
  const mc=mm.getContext('2d');
  mc.clearRect(0,0,MAP,MAP);
  mc.drawImage(minimapCache,0,0);

  mc.fillStyle='#fbbf24';mc.fillRect(48,11,5,5);
  mc.fillStyle='#22c55e';mc.fillRect(Math.round(npc.x)-1,Math.round(npc.y)-1,3,3);
  mc.fillStyle='#38bdf8';mc.fillRect(Math.round(anglerNpc.x)-1,Math.round(anglerNpc.y)-1,3,3);

  if(PW.dungeon&&PW.dungeon.GateManager)PW.dungeon.GateManager.drawMinimap(mc);
  if(PW.bots)PW.bots.drawMinimap(mc);

  const px=Math.round(player.x),py=Math.round(player.y);
  mc.fillStyle='#ffffff';mc.fillRect(px-2,py-2,5,5);
  mc.fillStyle='#ef4444';mc.fillRect(px-1,py-1,3,3);
}

function getZoneLabel(x,y){
  if(y<23&&x>=36&&x<=64)return'World Tree & Shrine';
  if(x>=38&&x<=62&&y>=38&&y<=60)return'Central Village';
  if(x<34&&y>=38&&y<=62)return'Western Mirror Lake';
  if(x>66&&y>=38&&y<=62)return'Eastern Sunburst Lake';
  if(y>64)return'Southern Crystal Bank';
  return'Whispering Woods';
}

const renderQueue=[];
function draw(){
  try{
    if(PW.dungeon&&PW.dungeon.active){
      if(typeof PW.dungeon.render==='function')PW.dungeon.render(ctx,player,elapsed);
      else if(PW.dungeon.DungeonManager)PW.dungeon.DungeonManager.render(ctx,player,elapsed);
      if(minimapTimer<=0){
        minimapTimer=0.08;
        const mm=$('minimap');
        if(mm&&PW.dungeon.DungeonManager)PW.dungeon.DungeonManager.drawMinimap(mm.getContext('2d'),mm.width,mm.height,player);
      }
      return;
    }
    ctx.clearRect(0,0,W,H);ctx.fillStyle='#18232b';ctx.fillRect(0,0,W,H);
    if(AS.ready)drawGround();
    else{
      const b=getVisibleBounds(2);
      for(let y=b.y0;y<=b.y1;y++){
        for(let x=b.x0;x<=b.x1;x++){
          const t=tileGrid[y*MAP+x];
          if(!t||t.type==='water')continue;
          const p=screenPos(t.x,t.y);
          tile(t,ctx,Math.round(p.x),Math.round(p.y));
        }
      }
    }

    drawWater();
    drawBridges();

    renderQueue.length=0;
    for(let i=0;i<decor.length;i++){const o=decor[i];if(onScreen(o.x,o.y))renderQueue.push({d:o.x+o.y,t:0,o});}
    for(let i=0;i<resources.length;i++){const o=resources[i];if(onScreen(o.x,o.y))renderQueue.push({d:o.x+o.y,t:1,o});}
    for(let i=0;i<structs.length;i++){const s=structs[i];if(onScreen(s.x,s.y))renderQueue.push({d:s.x+s.y+(s.bias||0),t:2,o:s});}
    for(let i=0;i<deer.length;i++){const d=deer[i];if(onScreen(d.x,d.y))renderQueue.push({d:d.x+d.y,t:3,o:d});}
    if(PW.bots){
      const bots=PW.bots.bots;
      for(let i=0;i<bots.length;i++){const b=bots[i];if(onScreen(b.x,b.y))renderQueue.push({d:b.x+b.y,t:6,o:b});}
    }
    if(PW.dungeon&&PW.dungeon.GateManager){
      const gates=PW.dungeon.GateManager.gates;
      for(let i=0;i<gates.length;i++){const g=gates[i];if(onScreen(g.x,g.y))renderQueue.push({d:g.x+g.y,t:8,o:g});}
    }
    renderQueue.push({d:npc.x+npc.y,t:4,o:npc});
    renderQueue.push({d:anglerNpc.x+anglerNpc.y,t:7,o:anglerNpc});
    renderQueue.push({d:player.x+player.y,t:5,o:player});
    renderQueue.sort((a,b)=>a.d-b.d);

    for(let i=0;i<renderQueue.length;i++){
      const item=renderQueue[i],o=item.o;
      switch(item.t){
        case 0:drawTree(o.x,o.y,false,(hash(o.y,o.x)&1)===1);break;
        case 1:
          if(o.kind==='tree')drawTree(o.x,o.y,o.charges===0,(hash(o.y,o.x)&1)===1);
          else if(o.kind==='rock')drawRock(o);
          else if(o.kind==='crystal')drawCrystal(o);
          else drawBush(o);
          break;
        case 2:drawStruct(o);break;
        case 3:drawDeer(o);break;
        case 4:drawNpc();break;
        case 5:drawPlayer();break;
        case 6:PW.bots.drawBot(ctx,o);break;
        case 7:drawAngler();break;
        case 8:PW.dungeon.GateManager.drawGate(ctx,o,elapsed);break;
      }
    }

    drawFishing();

    for(const s of structs)if(s.kind==='campfire'&&onScreen(s.x,s.y)){const p=screenPos(s.x,s.y);SP.glow(ctx,p.x,p.y-12,95,.22+.05*Math.sin(elapsed*9));}
    flies.forEach((f,i)=>{if(onScreen(f.x,f.y)){const p=screenPos(f.x,f.y);SP.anim(ctx,'fireflies',elapsed,p.x,p.y-26,{phase:i*.37,alpha:.9});}});
    for(const f of fx){const p=screenPos(f.x,f.y),k=f.t/.6;SP.still(ctx,'vfx_spark',p.x,p.y-22,{scale:(f.big?.9:.45)+.8*k,alpha:1-k});}
    vignette();
    if(PW.dungeon&&PW.dungeon.GateManager)PW.dungeon.GateManager.drawRadarIndicator(ctx,player);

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
  }catch(err){
    if(PW.dungeon&&PW.dungeon.ErrorGuard)PW.dungeon.ErrorGuard.record('draw',err);
  }
}

// 7. INPUT, HOTBAR, QUESTS & CAMPFIRE CRAFTING
const keys=new Set();let touchVec={x:0,y:0};
addEventListener('keydown',e=>{
  const k=e.key.toLowerCase(),tag=e.target&&e.target.tagName;
  if(k==='escape'){
    if(!e.repeat){
      if(craftOpen)closeCraft();
      else if(bagOpen)toggleBag();
      else if(questOpen)toggleQuestModal();
      else if(botsOpen)toggleBotsModal();
      else toggleMenu();
    }
    return;
  }
  if(tag==='INPUT'||tag==='TEXTAREA'||paused())return;
  if(['arrowup','arrowdown','arrowleft','arrowright',' ','tab'].includes(k))e.preventDefault();
  keys.add(k);
  if(!e.repeat){
    if(k>='1'&&k<='8')selectSlot(parseInt(k,10)-1);
    if(k==='e'||k===' ')interact();
    if(k==='i'||k==='tab')toggleBag();
    if(k==='q')toggleQuestModal();
    if(k==='b')toggleBotsModal();
    if(k==='f')useSelectedHotbar();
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
  const list=[npc,anglerNpc,...structs.filter(s=>s.prompt)];
  const gx=Math.floor(player.x),gy=Math.floor(player.y);
  if(gx>=0&&gy>=0&&gx<MAP&&gy<MAP){
    const nearby=resGrid[gy*MAP+gx];
    for(let i=0;i<nearby.length;i++)if(nearby[i].charges>0)list.push(nearby[i]);
  }
  let best=null,d=Infinity;
  for(const o of list){
    const dd=distIso(player,o);
    if(dd<(o.reach||38)&&dd<d){best=o;d=dd;}
  }
  return best;
}

function promptText(){
  if(PW.dungeon&&PW.dungeon.active)return PW.dungeon.DungeonManager.getPrompt(player);
  if(fishing.state==='BITE')return'PULL! [E / Space]';
  if(fishing.state==='WAIT'||fishing.state==='CAST')return'Waiting for bite…';
  if(PW.dungeon&&PW.dungeon.GateManager){
    const g=PW.dungeon.GateManager.findNearestGate(player.x,player.y,46);
    if(g)return`Enter [${g.difficulty}] Gate`;
  }
  const t=player.target;
  if(t){
    if(t.promptFn)return t.promptFn();
    if(t.prompt)return t.prompt;
    return(t===npc||t===anglerNpc)?'Talk':t.kind==='tree'?'Chop tree':t.kind==='rock'?'Mine rock':t.kind==='crystal'?'Mine crystal':'Pick berries';
  }
  if(facingWaterSpot())return hasRod()?'Cast Fishing Rod':'Shoreline (Craft Rod at Campfire)';
  return'';
}

const ITEM_OF={tree:'wood',rock:'stone',bush:'berries',crystal:'crystal'};
const VERB={tree:'Chopping tree…',rock:'Mining rock…',bush:'Picking berries…',crystal:'Mining crystal…'};
const SFX_OF={tree:'chop',rock:'mine',bush:'rustle',crystal:'mine'};
const toolMult=k=>k==='tree'?(game.progress.tools.axe?.6:1):(k==='rock'||k==='crystal')?(game.progress.tools.pick?.6:1):1;

function interact(){
  AU.unlock();
  if(paused())return;
  if(player.dialogue){advanceDialogue();return;}
  if(PW.dungeon&&PW.dungeon.active){
    PW.dungeon.DungeonManager.interact(player);
    return;
  }
  if(fishing.state!=='IDLE'){reelFishing();return;}
  if(player.action)return;

  if(PW.dungeon&&PW.dungeon.GateManager){
    const g=PW.dungeon.GateManager.findNearestGate(player.x,player.y,46);
    if(g){PW.dungeon.DungeonManager.enterGate(g);return;}
  }

  const t=player.target||nearest();
  if(!t){
    if(castFishing())return;
    return;
  }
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
}

function completeAction(a){
  const t=a.target;if(t.charges<=0)return;
  t.charges--;
  const item=ITEM_OF[t.kind],qty=game.progress.blessed&&Math.random()<.25?2:1;
  player.inventory[item]=(player.inventory[item]||0)+qty;
  addToHotbarIfSpace(item);
  toast('+'+qty+' '+item+(qty>1?' (blessed)':''));
  if(t.charges===0)t.respawn=RESPAWN[t.kind];
  game.stats.gathered[item]=(game.stats.gathered[item]||0)+qty;
  fx.push({x:t.x,y:t.y,t:0});
  AU.sfx('pickup');game.changed=true;refreshBag();autosave();
}

const domCache={promptShow:false,promptText:'',progShow:false,zone:''};
function update(dt){
  elapsed+=dt;
  if(minimapTimer>0)minimapTimer-=dt;
  if(player.invuln>0)player.invuln=Math.max(0,player.invuln-dt);
  try{
    if(!paused()){
      game.stats.playSeconds+=dt;
      simulate(dt);
      if(PW.dungeon&&PW.dungeon.active)PW.dungeon.DungeonManager.update(dt,player);
      else updateDeer(dt);
      if(PW.bots)PW.bots.update(dt);
      updateFishing(dt);
      for(const f of fx)f.t+=dt;
      fx=fx.filter(f=>f.t<.6);
    }else{
      if(domCache.promptShow){$('prompt').style.display='none';domCache.promptShow=false;}
      if(domCache.progShow){$('progressWrap').style.display='none';domCache.progShow=false;}
    }
  }catch(err){
    if(PW.dungeon&&PW.dungeon.ErrorGuard)PW.dungeon.ErrorGuard.record('update',err);
  }
  updateCamera(dt);
  const t0=performance.now();draw();perf.draw+=(performance.now()-t0-perf.draw)*.1;
  frames++;fpsTime+=rawDt;
  if(fpsTime>=.5){
    fps=Math.round(frames/fpsTime);frames=0;fpsTime=0;
    if(!document.hidden&&!paused()&&fps<38&&dpr>1){if(++perf.low>=6){dprCap=Math.max(1,dpr-.5);perf.low=0;perf.drops++;resize();}}else perf.low=0;
    const inDng=PW.dungeon&&PW.dungeon.active;
    const zn=inDng?`Dungeon [${PW.dungeon.DungeonManager.difficulty}]`:getZoneLabel(player.x,player.y);
    if(zn!==domCache.zone){$('zoneName').textContent=zn;domCache.zone=zn;}
    const dtEl=$('debugText');
    if(dtEl)dtEl.textContent=`PIXEL WORLD P08 · ${zn.toUpperCase()} · (${Math.round(player.x)},${Math.round(player.y)}) · ${fps} FPS`;
    if(botsOpen)renderBotsModal();
  }
}

function simulate(dt){
  for(const r of resources){if(r.charges===0&&r.respawn>0){r.respawn-=dt;if(r.respawn<=0){r.charges=r.max;r.respawn=0;}}}
  if(player.tonic>0){const b=Math.ceil(player.tonic);player.tonic=Math.max(0,player.tonic-dt);if(Math.ceil(player.tonic)!==b)updateQuestHud();if(player.tonic===0)toast('The tonic wears off.');}
  const inDng=PW.dungeon&&PW.dungeon.active;
  let nearWater=false;
  if(!inDng){
    const gx=Math.floor(player.x),gy=Math.floor(player.y);
    if(gx>=0&&gx<MAP){
      if(gy+2<MAP&&waterDepth[(gy+2)*MAP+gx]>0)nearWater=true;
      else if(gy-2>=0&&waterDepth[(gy-2)*MAP+gx]>0)nearWater=true;
    }
  }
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
      const maxCoord=(PW.dungeon&&PW.dungeon.active)?PW.dungeon.DUNGEON_SIZE-1.5:MAP-1.7;
      nx=Math.max(0.7,Math.min(maxCoord,nx));ny=Math.max(0.7,Math.min(maxCoord,ny));
      const isCol=(px,py)=>(PW.dungeon&&PW.dungeon.active)?PW.dungeon.DungeonManager.blockedAt(px,py):blockedAt(px,py);
      if(isCol(nx,ny)){
        if(!isCol(nx,player.y))ny=player.y;
        else if(!isCol(player.x,ny))nx=player.x;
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
  const showP=Boolean((a||pt)&&!player.dialogue);
  const fullP=a?a.label:((isCoarse?'':'[E] ')+pt);
  if(showP!==domCache.promptShow){$('prompt').style.display=showP?'block':'none';domCache.promptShow=showP;}
  if(showP&&fullP!==domCache.promptText){$('prompt').textContent=fullP;domCache.promptText=fullP;}

  const showProg=Boolean(a);
  if(showProg!==domCache.progShow){$('progressWrap').style.display=showProg?'block':'none';domCache.progShow=showProg;}
  if(showProg)$('progress').style.width=Math.min(100,a.time/a.total*100)+'%';
}

// 8. HOTBAR, BAG & QUEST SYSTEM
const ITEM_META={
  wood:{name:'Oak Log',rarity:'common',icon:'item_log'},
  stone:{name:'Stone',rarity:'common',icon:'rock_boulder'},
  berries:{name:'Wild Berries',rarity:'common',icon:'item_berries',edible:true,buff:20,heal:12},
  crystal:{name:'Crystal',rarity:'rare',icon:'crystal_ore'},
  crystal_pick:{name:'Crystal Pickaxe',rarity:'rare',emoji:'⛏️'},
  lantern:{name:'Crystal Lantern',rarity:'rare',emoji:'🏮'},
  dungeon_core:{name:'Dungeon Core',rarity:'legendary',emoji:'🔮'},
  ancient_coin:{name:'Ancient Coin',rarity:'rare',emoji:'🪙'},
  fishing_rod:{name:'Fishing Rod',rarity:'rare',emoji:'🎣'},
  fish_minnow:{name:'Silver Minnow',rarity:'common',emoji:'🐟',edible:true,buff:15,heal:15},
  fish_carp:{name:'River Carp',rarity:'common',emoji:'🐠',edible:true,buff:20,heal:20},
  fish_perch:{name:'Golden Perch',rarity:'common',emoji:'🐡',edible:true,buff:20,heal:22},
  fish_catfish:{name:'Mud Catfish',rarity:'common',emoji:'🐋',edible:true,buff:25,heal:28},
  fish_trout:{name:'Brook Trout',rarity:'rare',emoji:'🦈',edible:true,buff:35,heal:40},
  fish_eel:{name:'Electric Eel',rarity:'rare',emoji:'🐍',edible:true,buff:40,heal:45},
  fish_koi:{name:'Sunburst Koi',rarity:'rare',emoji:'🎏',edible:true,buff:45,heal:55},
  fish_crystal:{name:'Crystal Pike',rarity:'legendary',emoji:'💎',edible:true,buff:60,heal:75},
  fish_spirit:{name:'Spirit Leviathan',rarity:'legendary',emoji:'🐉',edible:true,buff:90,heal:100}
};

function addToHotbarIfSpace(id){
  if(player.hotbar.includes(id))return;
  const idx=player.hotbar.indexOf(null);
  if(idx!==-1)player.hotbar[idx]=id;
}

function renderHotbar(){
  const hb=$('hotbar');if(!hb)return;
  hb.innerHTML=player.hotbar.map((id,i)=>{
    const meta=id?ITEM_META[id]:null;
    const cnt=id?(player.inventory[id]||0):0;
    const rar=meta?`r-${meta.rarity}`:'';
    let inner='';
    if(meta){
      const u=meta.icon&&AS.still(meta.icon)?AS.url(meta.icon):'';
      inner=u?`<img src="${u}" alt="">`:`<span class="hemoji">${meta.emoji||'📦'}</span>`;
    }
    return `<div class="hslot ${rar} ${player.slot===i?'sel':''}" data-slot="${i}" title="${meta?meta.name:'Empty'}"><span class="hk">${i+1}</span>${inner}${cnt>0?`<span class="hc">${cnt}</span>`:''}</div>`;
  }).join('');
}
$('hotbar').addEventListener('click',e=>{
  const s=e.target.closest('[data-slot]');
  if(s){
    const idx=parseInt(s.dataset.slot,10);
    if(player.slot===idx)useSelectedHotbar();
    else selectSlot(idx);
  }
});

function useSelectedHotbar(){
  const id=player.hotbar[player.slot];
  if(!id)return;
  if(id==='fishing_rod'){
    if(!castFishing())toast('Face a lake or river shoreline to cast your Fishing Rod!',2400);
    return;
  }
  consumeItem(id);
}

function consumeItem(id){
  const meta=ITEM_META[id];
  if(!meta||!meta.edible||(player.inventory[id]||0)<=0)return;
  takeItems({[id]:1});
  player.tonic=Math.max(player.tonic,meta.buff||20);
  const healed=healPlayer(meta.heal||15);
  AU.sfx('tonic');
  toast(`Ate ${meta.name}! +${healed} HP & speed boost (${player.tonic}s)`,2400);
  refreshBag();autosave();
}

function updateHpHud(){
  const fill=$('hpFill'),txt=$('hpText');
  if(fill)fill.style.width=Math.max(0,Math.min(100,(player.hp/player.maxHp)*100))+'%';
  if(txt)txt.textContent=`HP ${Math.ceil(player.hp)}/${player.maxHp}`;
}

function healPlayer(amt){
  const before=player.hp;
  player.hp=Math.min(player.maxHp,player.hp+amt);
  updateHpHud();
  return Math.round(player.hp-before);
}

function damagePlayer(amt,source){
  if(player.invuln>0||player.hp<=0)return;
  player.invuln=0.85;
  player.hp=Math.max(0,player.hp-amt);
  updateHpHud();
  AU.sfx('error');
  toast(`-${amt} HP from ${source}!`,1800,true);
  if(player.hp<=0){
    player.hp=Math.round(player.maxHp*0.5);
    updateHpHud();
    if(PW.dungeon&&PW.dungeon.active)PW.dungeon.DungeonManager.exitDungeon(true);
  }
}

function getAttackPower(){
  let atk=18;
  if(game.progress.tools.axe)atk+=8;
  if(game.progress.tools.pick)atk+=12;
  if(game.progress.tools.crystal_pick)atk+=24;
  if(game.progress.blessed)atk+=10;
  return atk;
}

function addItem(id,qty=1){
  player.inventory[id]=(player.inventory[id]||0)+qty;
  addToHotbarIfSpace(id);
  game.changed=true;
  refreshBag();
}

let bagOpen=false,questOpen=false,botsOpen=false;
function toggleBag(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');bagOpen=!bagOpen;questOpen=false;botsOpen=false;$('questModal').hidden=true;$('botsModal').hidden=true;
  $('inventory').style.display=bagOpen?'block':'none';refreshBag();
}
function toggleQuestModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');questOpen=!questOpen;bagOpen=false;botsOpen=false;$('inventory').style.display='none';$('botsModal').hidden=true;
  $('questModal').hidden=!questOpen;if(questOpen)renderQuestModal();
}
function toggleBotsModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');botsOpen=!botsOpen;bagOpen=false;questOpen=false;$('inventory').style.display='none';$('questModal').hidden=true;
  $('botsModal').hidden=!botsOpen;if(botsOpen)renderBotsModal();
}
function renderBotsModal(){
  const list=$('botsList');
  if(!list||!PW.bots)return;
  const compId=PW.bots.companionId;
  list.innerHTML=PW.bots.bots.map(b=>{
    const isComp=compId===b.id;
    const zn=isComp&&(PW.dungeon&&PW.dungeon.active)?'In Dungeon (Ally)':getZoneLabel(b.x,b.y);
    const btn=isComp
      ?`<button type="button" data-dismiss-bot="${b.id}" style="background:#7f1d1d;border-color:#ef4444;padding:3px 7px;font-size:10px">Dismiss</button>`
      :`<button type="button" data-invite-bot="${b.id}" style="background:#14532d;border-color:#22c55e;padding:3px 7px;font-size:10px">Invite to Party</button>`;
    return `<div class="item" style="border-left:3px solid ${b.shirt.badge};flex-direction:column;align-items:flex-start">
      <div style="display:flex;width:100%;justify-content:space-between;align-items:center;font-weight:bold">
        <span style="color:${b.shirt.badge}">${b.name} ${isComp?'⭐':''}</span>
        ${btn}
      </div>
      <div style="font-size:10px;color:#94a3b8;margin-top:2px">Stage Q${b.questStage} · ${zn}</div>
      <div style="font-size:11px;color:#cbd5e1;margin-top:3px">Action: <b>${b.status}</b> · Wood ${b.inv.wood} · Stone ${b.inv.stone} · Crystal ${b.inv.crystal} · Fish ${b.inv.fish}</div>
    </div>`;
  }).join('');
}
$('botsList').addEventListener('click',e=>{
  const inv=e.target.closest('[data-invite-bot]');
  if(inv&&PW.bots){PW.bots.inviteCompanion(parseInt(inv.dataset.inviteBot,10));renderBotsModal();return;}
  const dis=e.target.closest('[data-dismiss-bot]');
  if(dis&&PW.bots){PW.bots.dismissCompanion();renderBotsModal();}
});
function selectSlot(i){player.slot=i;renderHotbar();}

function refreshBag(){
  const entries=Object.entries(player.inventory).filter(([,v])=>v>0);
  $('items').innerHTML=entries.length?entries.map(([k,v])=>{
    const m=ITEM_META[k]||{name:k,rarity:'common'};
    const u=m.icon&&AS.still(m.icon)?AS.url(m.icon):'';
    const vis=u?`<img src="${u}" alt="">`:`<span class="iem">${m.emoji||'📦'}</span>`;
    const eatBtn=m.edible?`<button type="button" data-eat="${k}">Eat</button>`:'';
    return `<div class="item r-${m.rarity}">${vis}<span>${m.name}</span><b>×${v}</b>${eatBtn}</div>`;
  }).join(''):'(empty)';
  const tl=[game.progress.tools.axe&&'Stone Axe',game.progress.tools.pick&&'Stone Pickaxe',hasRod()&&'Fishing Rod',game.progress.blessed&&'Shrine Blessing'].filter(Boolean);
  if(tl.length)$('items').insertAdjacentHTML('beforeend',`<div class="item" style="color:#9fd88a"><span>${tl.join(' · ')}</span></div>`);
  renderHotbar();
  updateQuestHud();
  if($('craft')&&!$('craft').hidden)renderCraft();
}
$('items').addEventListener('click',e=>{
  const b=e.target.closest('[data-eat]');
  if(b)consumeItem(b.dataset.eat);
});

let toastTimer;
function toast(s,ms=1800,err=false){
  const e=$('toast');e.textContent=s;e.style.borderColor=err?'#e8806a':'#686e7a';
  e.style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.style.opacity=0,ms);
}

let dialogueIndex=0,dlg={lines:[],end:null};
function openDialogue(speaker,lines,end){
  player.dialogue=true;dialogueIndex=0;dlg={lines,end};$('speaker').textContent=speaker;
  const pu=speaker===npc.name&&AS.still('portrait_moss');$('portrait').hidden=!pu;if(pu)$('portrait').src=AS.url('portrait_moss');
  $('line').textContent=lines[0];$('dialogue').style.display='block';AU.sfx('ui');
}
function advanceDialogue(){
  dialogueIndex++;AU.sfx('ui');
  if(dialogueIndex>=dlg.lines.length){
    player.dialogue=false;$('dialogue').style.display='none';
    const e=dlg.end;dlg={lines:[],end:null};if(e)e();
  }else $('line').textContent=dlg.lines[dialogueIndex];
}

// ===================== QUESTS, SHRINE & CRAFTING =====================
const Q_NEED={wood:3,berries:2},SHRINE_NEED=2;
const newProgress=()=>({quest:0,tools:{axe:false,pick:false},blessed:false,crafted:0});
const have=k=>player.inventory[k]||0;
const totalFishCount=()=>Object.entries(player.inventory).filter(([k])=>k.startsWith('fish_')).reduce((s,[,v])=>s+v,0);
const rareFishCount=()=>Object.entries(player.inventory).filter(([k])=>{const m=ITEM_META[k];return m&&(m.rarity==='rare'||m.rarity==='legendary');}).reduce((s,[,v])=>s+v,0);

function getActiveQuestInfo(){
  const q=game.progress.quest;
  if(q===0)return{title:"Elder Moss's Welcome",objs:[{label:'Speak with Elder Moss in Village',cur:0,max:1}]};
  if(q===1)return{title:'Forest Supplies',objs:[
    {label:'Oak Logs',cur:Math.min(have('wood'),Q_NEED.wood),max:Q_NEED.wood},
    {label:'Wild Berries',cur:Math.min(have('berries'),Q_NEED.berries),max:Q_NEED.berries}
  ]};
  if(q===2)return{title:'Angler of the Twin Lakes',objs:[
    {label:'Craft Fishing Rod',cur:hasRod()?1:0,max:1},
    {label:'Catch Fish from Lakes',cur:Math.min(Math.max(totalFishCount(),game.stats.fishCaught||0),3),max:3}
  ]};
  if(q===3)return{title:'Awaken the Northern Shrine',objs:[
    {label:'Offer Crystals at Shrine',cur:Math.min(have('crystal'),SHRINE_NEED),max:SHRINE_NEED}
  ]};
  if(q===4)return{title:'Sacred Lake Offering',objs:[
    {label:'Catch Rare/Legendary Fish',cur:Math.min(Math.max(rareFishCount(),game.stats.rareFishCaught||0),1),max:1}
  ]};
  if(q===5)return{title:'Return to Elder Moss',objs:[{label:'Report Shrine Awakening',cur:0,max:1}]};
  return{title:'Master of Pixel World',objs:[{label:'Explore Rift Gates, Fish & Craft!',cur:1,max:1}]};
}

function updateQuestHud(){
  const e=$('quest');if(!e)return;
  if(!game.started){e.hidden=true;return;}
  e.hidden=false;
  const info=getActiveQuestInfo();
  const rows=info.objs.map(o=>`<div class="q-obj"><span>${o.label}</span><span class="q-cnt ${o.cur>=o.max?'done':''}">${o.cur}/${o.max}</span></div>`).join('');
  const buff=player.tonic>0?`<div class="q-obj" style="color:#4ade80"><span>⚡ Speed Boost</span><span>${Math.ceil(player.tonic)}s</span></div>`:'';
  e.innerHTML=`<div class="q-head"><span>ACTIVE QUEST [Q]</span><span>Q${game.progress.quest}</span></div><b>${info.title}</b>${rows}${buff}`;
}

function renderQuestModal(){
  const list=$('questList');if(!list)return;
  const q=game.progress.quest;
  const stages=[
    {id:0,title:"Elder Moss's Welcome",desc:'Speak with Elder Moss near the Central Village plaza.'},
    {id:1,title:'Forest Supplies',desc:'Gather 3 Oak Logs and 2 Wild Berries and return to Elder Moss.'},
    {id:2,title:'Angler of the Twin Lakes',desc:'Craft a Fishing Rod at the campfire (2 Wood + 1 Stone) and catch 3 fish from the East or West lake.'},
    {id:3,title:'Awaken the Northern Shrine',desc:'Cross the South Main Bridge to mine 2 Crystals, then offer them at the Northern Shrine beneath the World Tree.'},
    {id:4,title:'Sacred Lake Offering',desc:'Catch at least 1 Rare or Legendary fish (Brook Trout, Electric Eel, Sunburst Koi, Crystal Pike, or Spirit Leviathan).'},
    {id:5,title:'Return to Elder Moss',desc:'Tell Elder Moss about the awakened World Tree Shrine.'}
  ];
  list.innerHTML=stages.map(s=>{
    const st=q>s.id?'✅ Completed':q===s.id?'🟡 Active':'🔒 Upcoming';
    return `<div class="item" style="flex-direction:column;align-items:flex-start">
      <div style="display:flex;width:100%;justify-content:space-between;font-weight:bold"><span>${s.title}</span><span style="font-size:10px">${st}</span></div>
      <div style="font-size:11px;color:#cbd5e1;margin-top:3px">${s.desc}</div>
    </div>`;
  }).join('');
}

function setQuest(n){game.progress.quest=n;game.changed=true;updateQuestHud();autosave();}
function takeItems(cost){for(const [k,v] of Object.entries(cost)){player.inventory[k]-=v;if(player.inventory[k]<=0)delete player.inventory[k];}}
const hasItems=cost=>Object.entries(cost).every(([k,v])=>have(k)>=v);

function elderTalk(){
  const q=game.progress.quest,n=npc.name;
  if(q===0)return openDialogue(n,npc.lines,()=>{setQuest(1);toast('New quest: Forest Supplies',3000);AU.sfx('quest');});
  if(q===1){
    if(hasItems(Q_NEED))return openDialogue(n,[
      'Fine oak wood and sweet berries — thank you!',
      'Next, craft a Fishing Rod at the village campfire (2 Wood + 1 Stone) and catch 3 fish from the East or West lakes!',
      'Talk to Angler Finn by the West Lake bridge if you need tips.'
    ],()=>{takeItems(Q_NEED);setQuest(2);refreshBag();toast('Quest updated: Angler of the Twin Lakes',3500);AU.sfx('quest');});
    return openDialogue(n,[`I still need ${Math.max(0,Q_NEED.wood-have('wood'))} wood and ${Math.max(0,Q_NEED.berries-have('berries'))} berries.`,'Chop the oak trees and pick berries around the woods.']);
  }
  if(q===2){
    if(Math.max(totalFishCount(),game.stats.fishCaught||0)>=3){
      return openDialogue(n,[
        'Impressive catch! You have mastered the lakes.',
        'Now cross the South Main Bridge to mine 2 Crystals, then carry them North to the World Tree Shrine!'
      ],()=>{setQuest(3);toast('Quest updated: Awaken the Northern Shrine',3500);AU.sfx('quest');});
    }
    return openDialogue(n,['Craft a Fishing Rod at the campfire and catch 3 fish in the East or West lakes!']);
  }
  if(q===3)return openDialogue(n,['Cross the South Main Bridge for Crystals, then offer 2 at the Northern Shrine beneath the World Tree.']);
  if(q===4){
    if(Math.max(rareFishCount(),game.stats.rareFishCaught||0)>=1){
      return openDialogue(n,[
        'A Rare creature of the deep! The World Tree resonates with your spirit.',
        'You have completed every trial in Pixel World P08. Explore the Rift Gates and 50x50 dungeons!'
      ],()=>{setQuest(6);AU.sfx('quest');});
    }
    return openDialogue(n,['The Shrine seeks the blessing of a Rare or Legendary fish from the lakes. Keep casting!']);
  }
  if(q===5)return openDialogue(n,['The World Tree Shrine shines across the entire valley! You are a true guardian of Pixel World.'],()=>{setQuest(6);AU.sfx('quest');});
  return openDialogue(n,['The World Tree glows brighter every day. Safe travels, friend!']);
}

function anglerTalk(){
  openDialogue(anglerNpc.name,anglerNpc.lines);
}

function shrinePrompt(){const q=game.progress.quest;return q===3?'Offer 2 crystals':q>=4?'Pray at shrine':'Examine shrine';}
function shrineUse(sh){
  const q=game.progress.quest;
  if(q===3){
    if(have('crystal')>=SHRINE_NEED){
      takeItems({crystal:SHRINE_NEED});
      game.progress.blessed=true;
      setQuest(4);
      refreshBag();
      fx.push({x:sh.x,y:sh.y-1.2,t:0,big:true});
      AU.sfx('shrine');
      toast('Shrine awakened! Blessing unlocked (+25% double harvest). Now catch 1 Rare fish!',4500);
    }else{
      toast(`The Shrine requires ${SHRINE_NEED} crystals (you have ${have('crystal')}).`,3500,true);
      AU.sfx('error');
    }
    return;
  }
  if(q>=4){
    fx.push({x:sh.x,y:sh.y-1.2,t:0});
    AU.sfx('shrine');
    toast('Warm emerald light surrounds you beneath the World Tree.',3000);
    return;
  }
  toast(sh.lines[sh.idx%sh.lines.length],3500);sh.idx++;fx.push({x:sh.x,y:sh.y-1.2,t:0});AU.sfx('shrine');
}

const RECIPES=[
  {id:'fishing_rod',name:'Fishing Rod',desc:'Cast into lakes & rivers to catch 9 fish species',cost:{wood:2,stone:1},once:true,isItem:true},
  {id:'axe',name:'Stone Axe',desc:'Chop trees 40% faster (+8 ATK)',cost:{wood:4,stone:2},once:true},
  {id:'pick',name:'Stone Pickaxe',desc:'Mine rocks & crystals 40% faster (+12 ATK)',cost:{wood:3,stone:4},once:true},
  {id:'crystal_pick',name:'Crystal Pickaxe',desc:'Heavy dungeon weapon & crystal breaker (+24 ATK)',cost:{crystal:3,stone:3},once:true},
  {id:'lantern',name:'Crystal Lantern',desc:'Illuminates dark 50×50 dungeon corridors',cost:{crystal:2,wood:2},once:true,isProgressFlag:'lantern'},
  {id:'tonic',name:'Berry Tonic',desc:'+30% move speed for 60 s & +35 HP',cost:{berries:3},once:false}
];
let craftOpen=false;
const owned=r=>r.once&&(r.isItem?hasRod():r.isProgressFlag?!!game.progress[r.isProgressFlag]:game.progress.tools[r.id]);
const canCraft=r=>!owned(r)&&hasItems(r.cost);

function openCraft(){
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
  if(r.isItem){player.inventory[r.id]=(player.inventory[r.id]||0)+1;addToHotbarIfSpace(r.id);}
  else if(r.isProgressFlag){game.progress[r.isProgressFlag]=true;}
  else if(r.once)game.progress.tools[r.id]=true;
  else{player.tonic=60;healPlayer(35);AU.sfx('tonic');}
  game.progress.crafted++;game.changed=true;
  toast('Crafted: '+r.name,2500);
  if(r.once)AU.sfx('craft');
  refreshBag();renderCraft();autosave();
  return true;
}

$('recipes').addEventListener('click',e=>{const b=e.target.closest('[data-craft]');if(b)craft(b.dataset.craft);});
$('craftClose').addEventListener('click',closeCraft);
$('bagCloseBtn').addEventListener('click',toggleBag);
$('questBtn').addEventListener('click',toggleQuestModal);
$('questCloseBtn').addEventListener('click',toggleQuestModal);
$('botsBtn').addEventListener('click',toggleBotsModal);
$('botsCloseBtn').addEventListener('click',toggleBotsModal);
$('quest').addEventListener('click',toggleQuestModal);

// 9. MOBILE TOUCH CONTROLS
const isCoarse=matchMedia('(pointer:coarse)').matches;
const stick=$('stick'),knob=$('knob');let stickPointer=null;
function setStick(e){
  const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=34,l=Math.hypot(dx,dy),s=l>max?max/l:1;
  touchVec={x:dx*s/max,y:dy*s/max};knob.style.left=`calc(50% + ${dx*s}px)`;knob.style.top=`calc(50% + ${dy*s}px)`;
}
stick.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);setStick(e);});
stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)setStick(e);});
function releaseStick(e){if(e.pointerId===stickPointer){stickPointer=null;touchVec={x:0,y:0};knob.style.left='50%';knob.style.top='50%';}}
stick.addEventListener('pointerup',releaseStick);stick.addEventListener('pointercancel',releaseStick);
$('act').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
$('bag').addEventListener('pointerdown',e=>{e.preventDefault();toggleBag();});
let lastTap=0;
canvas.addEventListener('pointerdown',e=>{if(!isCoarse)return;const now=Date.now();if(now-lastTap<280)interact();lastTap=now;});

// 10. PROFILE, BACKWARD-COMPATIBLE SAVE/LOAD & AUTOSAVE
const SAVE_FORMAT='pixel-world-save',SAVE_VERSION=5,MIN_VERSION=2,AUTOSAVE_KEY='pixelworld.autosave',SETTINGS_KEY='pixelworld.settings';
const ITEM_IDS=['wood','stone','berries','crystal','fishing_rod','crystal_pick','lantern','dungeon_core','ancient_coin',...FISH_TABLE.map(f=>f.id)];
const RESPAWN={tree:30,rock:40,bush:20,crystal:60};
const SHIRTS=[{name:'Blue',main:C.cloth,dark:C.clothDark},{name:'Green',main:C.grass,dark:C.grassDark},{name:'Gray',main:C.stone,dark:C.stoneDark},{name:'Sand',main:C.dirt,dark:C.dirtDark}];
const FACES=['up','down','left','right'];
const NAME_MAX=16,MAX_STACK=999999,MAX_OFFLINE=7*86400,MAX_FILE_BYTES=1e6;
const newStats=()=>({playSeconds:0,gathered:{wood:0,stone:0,berries:0,crystal:0},fishCaught:0,rareFishCaught:0});
const game={started:false,profile:{name:'Traveler',shirt:0},stats:newStats(),progress:newProgress(),fileSavedAt:0,changed:false,storageOk:true,settings:{autosave:true,music:true,sfx:true,volume:.6}};
let menuOpen=false;
const paused=()=>!game.started||menuOpen||craftOpen||bagOpen||questOpen||botsOpen;

function blockedAt(x,y){
  if(inWater(x,y))return true;
  const gx=Math.floor(x),gy=Math.floor(y);
  if(gx>=0&&gy>=0&&gx<MAP&&gy<MAP){
    const idx=gy*MAP+gx;
    const statics=colGrid[idx];
    for(let i=0;i<statics.length;i++){const c=statics[i];if(distIso({x,y},c)<c.r)return true;}
    const resList=resGrid[idx];
    for(let i=0;i<resList.length;i++){const o=resList[i];if(o.kind!=='bush'&&o.charges>0&&distIso({x,y},o)<13)return true;}
  }
  return distIso({x,y},npc)<13||distIso({x,y},anglerNpc)<13;
}

function checksum(str){
  let h1=0xdeadbeef,h2=0x41c6ce57;
  for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return(4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');
}
const clampNum=(v,min,max,def)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):def;
const clampInt=(v,min,max,def)=>Math.floor(clampNum(v,min,max,def));
const round2=v=>Math.round(v*100)/100;
function cleanName(v){return String(v==null?'':v).replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,NAME_MAX)||'Traveler';}

function snapshot(){
  const inv={};for(const id of ITEM_IDS)if(player.inventory[id]>0)inv[id]=player.inventory[id];
  return{
    game:'pixel-world',version:SAVE_VERSION,savedAt:Date.now(),
    profile:{name:game.profile.name,shirt:game.profile.shirt},
    player:{x:round2(player.x),y:round2(player.y),face:player.face,hp:Math.round(player.hp),maxHp:player.maxHp},
    inventory:inv,hotbar:player.hotbar,
    stats:{playSeconds:Math.floor(game.stats.playSeconds),gathered:{...game.stats.gathered},fishCaught:game.stats.fishCaught||0,rareFishCaught:game.stats.rareFishCaught||0},
    progress:{quest:game.progress.quest,tools:{...game.progress.tools},blessed:game.progress.blessed,lantern:!!game.progress.lantern,crafted:game.progress.crafted},
    dungeon:PW.dungeon?PW.dungeon.DungeonManager.serialize():null,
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
  const inventory={};for(const id of ITEM_IDS){const n=clampInt(d.inventory&&d.inventory[id],0,MAX_STACK,0);if(n>0)inventory[id]=n;}
  const gathered={};for(const id of ['wood','stone','berries','crystal'])gathered[id]=clampInt(g[id],0,1e9,0);
  let res=null;
  if(w.seed===SEED&&w.mapSize===MAP&&Array.isArray(w.resources)&&w.resources.length>=1&&w.resources.length<=resources.length){
    res=[];
    for(let i=0;i<w.resources.length;i++){
      const s=w.resources[i],b=resources[i];if(!s||s.kind!==b.kind){res=null;break;}
      const charges=clampInt(s.charges,0,b.max,b.max);let respawn=clampNum(s.respawn,0,RESPAWN[b.kind],0);
      if(charges===0&&respawn<=0)respawn=RESPAWN[b.kind];
      res.push({charges,respawn:charges===0?respawn:0});
    }
  }
  const isLegacyMap=!w.mapSize||w.mapSize<MAP;
  const px=isLegacyMap?SPAWN.x:clampNum(p.x,.7,MAP-1.7,SPAWN.x);
  const py=isLegacyMap?SPAWN.y:clampNum(p.y,.7,MAP-1.7,SPAWN.y);
  const hb=Array.isArray(d.hotbar)&&d.hotbar.length===8?d.hotbar.map(x=>ITEM_IDS.includes(x)?x:null):['fishing_rod','berries',null,null,null,null,null,null];

  return{
    savedAt:clampNum(d.savedAt,0,Date.now(),Date.now()),
    profile:{name:cleanName(pr.name),shirt:Number.isInteger(pr.shirt)&&pr.shirt>=0&&pr.shirt<SHIRTS.length?pr.shirt:0},
    player:{x:px,y:py,face:FACES.includes(p.face)?p.face:'down',hp:clampInt(p.hp,1,999,100),maxHp:clampInt(p.maxHp,50,999,100)},
    inventory,hotbar:hb,
    stats:{playSeconds:clampInt(st.playSeconds,0,1e9,0),gathered,fishCaught:clampInt(st.fishCaught,0,1e9,0),rareFishCaught:clampInt(st.rareFishCaught,0,1e9,0)},
    resources:res,
    dungeon:d.dungeon||null,
    progress:{quest:clampInt(pg.quest,0,6,0),tools:{axe:tl.axe===true,pick:tl.pick===true,crystal_pick:tl.crystal_pick===true},blessed:pg.blessed===true,lantern:pg.lantern===true,crafted:clampInt(pg.crafted,0,1e6,0)}
  };
}

function ensureGraphicsReady(){
  resize();
  if(AS&&!AS.ready&&AS.total===0)AS.start();
  groundChunks.clear();
  waterFr=null;
}

function applySave(c){
  ensureGraphicsReady();
  buildWorld();cam.init=false;
  game.profile={...c.profile};
  game.stats={playSeconds:c.stats.playSeconds,gathered:{...c.stats.gathered},fishCaught:c.stats.fishCaught||0,rareFishCaught:c.stats.rareFishCaught||0};
  game.progress={quest:c.progress.quest,tools:{...c.progress.tools},blessed:c.progress.blessed,lantern:!!c.progress.lantern,crafted:c.progress.crafted};
  player.tonic=0;
  player.hp=c.player.hp||100;player.maxHp=c.player.maxHp||100;
  updateHpHud();
  for(const k of Object.keys(player.inventory))delete player.inventory[k];
  Object.assign(player.inventory,c.inventory);
  player.hotbar=[...c.hotbar];
  if(c.resources)c.resources.forEach((s,i)=>{resources[i].charges=s.charges;resources[i].respawn=s.respawn;});
  const away=Math.min(MAX_OFFLINE,Math.max(0,(Date.now()-c.savedAt)/1000));let regrown=0;
  for(const r of resources)if(r.charges===0){r.respawn-=away;if(r.respawn<=0){r.charges=r.max;r.respawn=0;regrown++;}}
  let x=c.player.x,y=c.player.y;if(blockedAt(x,y)){x=SPAWN.x;y=SPAWN.y;}
  player.x=x;player.y=y;player.face=c.player.face;player.walk=0;player.action=null;player.dialogue=false;player.target=null;
  cancelFishing(null);
  $('dialogue').style.display='none';closeCraft0();bagOpen=false;questOpen=false;botsOpen=false;
  $('inventory').style.display='none';$('questModal').hidden=true;$('botsModal').hidden=true;
  game.changed=false;game.started=true;refreshBag();
  if(PW.bots)PW.bots.reset(game.profile.name);
  if(PW.dungeon)PW.dungeon.DungeonManager.restore(c.dungeon);
  drawMinimap(true);
  return{away,regrown};
}

function startNew(name,shirt){
  ensureGraphicsReady();
  buildWorld();cam.init=false;game.profile={name:cleanName(name),shirt};game.stats=newStats();game.progress=newProgress();player.tonic=0;
  player.hp=100;player.maxHp=100;updateHpHud();
  for(const k of Object.keys(player.inventory))delete player.inventory[k];
  player.hotbar=['fishing_rod','berries',null,null,null,null,null,null];
  Object.assign(player,{x:SPAWN.x,y:SPAWN.y,face:'down',walk:0,action:null,dialogue:false,target:null});
  cancelFishing(null);
  $('dialogue').style.display='none';closeCraft0();bagOpen=false;questOpen=false;botsOpen=false;
  $('inventory').style.display='none';$('questModal').hidden=true;$('botsModal').hidden=true;
  game.fileSavedAt=0;game.changed=false;game.started=true;refreshBag();
  if(PW.bots)PW.bots.reset(game.profile.name);
  if(PW.dungeon)PW.dungeon.DungeonManager.resetOverworld(SEED+777);
  drawMinimap(true);autosave();
}

// ---- browser storage ----
function readSettings(){try{const s=JSON.parse(localStorage.getItem(SETTINGS_KEY));if(s){if(typeof s.autosave==='boolean')game.settings.autosave=s.autosave;if(typeof s.music==='boolean')game.settings.music=s.music;if(typeof s.sfx==='boolean')game.settings.sfx=s.sfx;if(typeof s.volume==='number'&&isFinite(s.volume))game.settings.volume=Math.min(1,Math.max(0,s.volume));}}catch(e){}AU.configure(game.settings);}
function writeSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(game.settings));}catch(e){}}
function autosave(){if(!game.started||!game.settings.autosave)return;try{localStorage.setItem(AUTOSAVE_KEY,pack(snapshot()));game.storageOk=true;}catch(e){game.storageOk=false;}}
function loadAutosave(){try{const t=localStorage.getItem(AUTOSAVE_KEY);if(!t)return null;const r=parseSave(t);return r.ok?r.data:null;}catch(e){return null;}}

// ---- save file export / import ----
function fileName(){const d=new Date(),p=n=>String(n).padStart(2,'0');
 const slug=game.profile.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'player';
 return `pixelworld-${slug}-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;}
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
 const info=applySave(r.data);closeMenu();$('title').hidden=true;autosave();
 toast(`Loaded ${game.profile.name}`+(info.regrown>0?` · ${info.regrown} resource${info.regrown>1?'s':''} regrew`:''),3500);
}

// ---- status text / menus ----
function fmtDur(s){s=Math.floor(s);if(s<60)return s+'s';if(s<3600)return Math.floor(s/60)+'m';return Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m';}
function ago(ms){return ms?fmtDur((Date.now()-ms)/1000)+' ago':'never';}
function saveStatus(){return `Autosave ${game.settings.autosave?(game.storageOk?'ON':'ON (blocked)'):'OFF'} · File save: ${ago(game.fileSavedAt)}`;}
function refreshMenu(){$('musicChk').checked=game.settings.music;$('sfxChk').checked=game.settings.sfx;$('volRange').value=Math.round(game.settings.volume*100);$('menuInfo').textContent=`${game.profile.name} · played ${fmtDur(game.stats.playSeconds)}`;$('menuStatus').textContent=saveStatus();$('autosaveChk').checked=game.settings.autosave;}
function closeCraft0(){craftOpen=false;$('craft').hidden=true;}
function openMenu(){if(!game.started||menuOpen||craftOpen)return;AU.sfx('ui');menuOpen=true;keys.clear();touchVec={x:0,y:0};player.walk=0;$('menu').hidden=false;refreshMenu();}
function closeMenu(){if(menuOpen)AU.sfx('ui');menuOpen=false;$('menu').hidden=true;}
function toggleMenu(){menuOpen?closeMenu():openMenu();}
function showTitleMain(){
  const a=loadAutosave();
  $('titleMain').hidden=false;$('titleCreate').hidden=true;
  const card=$('indexProfile');card.hidden=!a;
  if(a){$('indexName').textContent=a.profile.name;$('indexAvatar').textContent='🧑🏻‍🌾';$('indexAvatar').style.borderColor=(SHIRTS[a.profile.shirt]||SHIRTS[0]).main;$('indexStats').textContent=`${fmtDur(a.stats.playSeconds)} đã chơi · ${a.stats.fishCaught||0} cá · ${a.stats.rareFishCaught||0} cá hiếm`;}
  $('btnContinue').hidden=!a;$('continueInfo').hidden=!a;
  if(a)$('continueInfo').textContent=`${a.profile.name} · played ${fmtDur(a.stats.playSeconds)} · saved ${ago(a.savedAt)}`;
}
function showTitle(){
  closeMenu();
  if(PW.dungeon&&PW.dungeon.active)PW.dungeon.DungeonManager.exitDungeon(false);
  $('title').hidden=false;
  showTitleMain();
}
let pickShirt=0;
function renderSwatches(){
  const box=$('swatches');box.innerHTML='';
  SHIRTS.forEach((s,i)=>{
    const b=document.createElement('button');b.type='button';b.className='sw'+(i===pickShirt?' sel':'');
    b.style.background=s.main;b.title=s.name;b.setAttribute('aria-label',s.name);
    b.addEventListener('click',()=>{pickShirt=i;renderSwatches();});
    box.appendChild(b);
  });
  $('shirtName').textContent=SHIRTS[pickShirt].name;
}
function beginCreate(){
  $('titleMain').hidden=true;$('titleCreate').hidden=false;pickShirt=0;renderSwatches();$('nameIn').value='';$('nameIn').focus();
}
function finishCreate(){
  try{
    startNew($('nameIn').value,pickShirt);
    $('title').hidden=true;
    toast(`Welcome to Pixel World P08, ${game.profile.name}`);
  }catch(err){
    if(PW.dungeon&&PW.dungeon.ErrorGuard)PW.dungeon.ErrorGuard.record('finishCreate',err);
    $('title').hidden=true;
  }
}

$('btnContinue').addEventListener('click',()=>{const a=loadAutosave();if(!a){showTitleMain();return;}applySave(a);$('title').hidden=true;toast(`Welcome back, ${game.profile.name}`);});
$('btnNew').addEventListener('click',beginCreate);
$('btnImport').addEventListener('click',()=>$('fileIn').click());
$('btnStart').addEventListener('click',finishCreate);
$('btnBack').addEventListener('click',showTitleMain);
$('nameIn').addEventListener('keydown',e=>{if(e.key==='Enter')finishCreate();});
$('menuBtn').addEventListener('click',toggleMenu);
$('debugToggle').addEventListener('click',()=>{const d=$('debug'),c=d.classList.toggle('collapsed');$('debugToggle').textContent=c?'＋':'−';$('debugToggle').setAttribute('aria-label',c?'Mở rộng thông tin debug':'Thu gọn thông tin debug');});
$('fullscreenBtn').addEventListener('click',async()=>{try{if(!document.fullscreenElement){await document.documentElement.requestFullscreen();$('fullscreenBtn').textContent='⤢';}else{await document.exitFullscreen();$('fullscreenBtn').textContent='⛶';}}catch(e){toast('Thiết bị hoặc trình duyệt không hỗ trợ toàn màn hình.',2200,true);}});
document.addEventListener('fullscreenchange',()=>{$('fullscreenBtn').textContent=document.fullscreenElement?'⤢':'⛶';});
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

PW.worldApi={
  MAP,SPAWN,BRIDGES,FISH_TABLE,SHIRTS,npc,anglerNpc,
  get resources(){return resources;},
  get fx(){return fx;},
  get elapsed(){return elapsed;},
  get W(){return W;},
  get H(){return H;},
  cam,game,AU,
  iso,screenPos,distIso,blockedAt,inWater,onBridge,getZoneLabel,
  getPlayer:()=>player,
  drawPlayerFn:drawPlayer,
  cancelFishing,
  damagePlayer,healPlayer,getAttackPower,addItem,toast,autosave
};

if(PW.dungeon&&PW.dungeon.DungeonManager)PW.dungeon.DungeonManager.resetOverworld(SEED+777);
readSettings();showTitleMain();renderHotbar();

if(new URLSearchParams(location.search).has('test')){
  window.__pixelWorld={
    playerAnim,ACTION_ANIM,nearest,game,player,checksum,pack,snapshot,parseSave,autosave,SEED,MAP,
    get resources(){return resources;},teleport(x,y){player.x=x;player.y=y;},blockedAt,PW,cam,
    get structs(){return structs;},get deer(){return deer;},get fx(){return fx;},inWater,onBridge,BRIDGES,
    craft,RECIPES,setQuest,elderTalk,shrineUse,refreshBag,perf,AU,fishing,FISH_TABLE,
    get groundChunks(){return groundChunks;},get dpr(){return dpr;},get craftOpen(){return craftOpen;},get waterTiles(){return waterTiles;}
  };
}

function loop(t){rawDt=Math.min((t-last)/1000||0,1);const dt=Math.min(rawDt,0.05);last=t;update(dt);requestAnimationFrame(loop);}
AS.start();
requestAnimationFrame(loop);
})();