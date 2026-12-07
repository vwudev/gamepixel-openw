// ... existing code ...
// 1. MAP EXPANSION (100x100 ISOMETRIC ZONES, RIVER-TO-LAKE, BANK-TO-BANK BRIDGES)
const TILE_W=64,TILE_H=32,MAP=100,SEED=1337;
const SPAWN={x:50,y:51};

function isLakeOrRiver(x,y){
  // Western Mirror Lake centered at (21, 50)
  const dxW=(x-21)/8.8,dyW=(y-50)/9.2;
  if(dxW*dxW+dyW*dyW<=1.0)return true;
  // Eastern Sunburst Lake centered at (79, 50)
  const dxE=(x-79)/8.8,dyE=(y-50)/9.2;
  if(dxE*dxE+dyE*dyE<=1.0)return true;
  // Connecting Winding River south of village (centered cleanly at y=66 when x=50)
  if(x>=24&&x<=76){
    const ry=66+Math.sin((x-50)*0.11)*1.8;
    if(Math.abs(y-ry)<=1.35)return true;
  }
  // Northern Brook feeding Eastern Lake (centered cleanly at x=74 when y=33)
  if(y>=22&&y<=43){
    const bx=74+Math.sin((y-33)*0.22)*1.5;
    if(Math.abs(x-bx)<=1.15)return true;
  }
  return false;
}

// Wide, bank-to-bank wooden bridges with generous walkable clearance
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
// ... existing code ...
let structs=[],deer=[],fx=[],flies=[],waterTiles=[],minimapCache=null;
let colGrid=null,resGrid=null;
const clearOf=(x,y,r)=>{
  if(reservedAt(x,y))return false;
  for(const o of resources)if(Math.hypot(o.x-x,o.y-y)<r)return false;
  for(const s of structs)if(Math.hypot(s.x-x,s.y-y)<(s.clear||2)+r-2)return false;
  return Math.hypot(x-SPAWN.x,y-SPAWN.y)>=3.5&&Math.hypot(x-npc.x,y-npc.y)>=3.5;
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

function placeScenery(rng){
  structs=[];deer=[];fx=[];flies=[];
  const add=s=>{structs.push(s);decor=decor.filter(d=>Math.hypot(d.x-s.x,d.y-s.y)>(s.clear||2));return s;};

  // Expanded Central Village (4 Houses, Fences, Campfire)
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
  add({kind:'ancient',x:42,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:58,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:16,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});
  add({kind:'ancient',x:84,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});

  // Decorative Rock Clusters (well-spaced)
  for(let i=0,n=0;i<260&&n<14;i++){
    const x=6+rng()*(MAP-12),y=6+rng()*(MAP-12);
    if(clearOf(x,y,3.2)&&decor.every(d=>Math.hypot(d.x-x,d.y-y)>2.5)){
      add({kind:'rocks',x,y,still:'rock_cluster',shadow:36,clear:2.5,col:[[0,0,15]],flip:rng()<.5});
      n++;
    }
  }

  // Wildlife Deer across zones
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
    if(Math.hypot(x-SPAWN.x,y-SPAWN.y)<4||Math.hypot(x-npc.x,y-npc.y)<3.5)return false;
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

  // Structured Biome Distribution (zero random clumping or blocked routes)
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
// ... existing code ...
// 3. CHUNKED GROUND CACHE (20x20 CHUNKS) & PROCEDURAL WATER SHADER
// Replaces the single 13000x6660 offscreen canvas (~346 MB VRAM) with lazy-baked 20x20 tile chunks (~15 MB active)
const CHUNK_SIZE=20,CHUNKS_PER_SIDE=Math.ceil(MAP/CHUNK_SIZE);
const groundChunks=new Map();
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

// Compute tight O(1) isometric grid bounds currently visible inside viewport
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
// ... existing code ...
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
    // Plank cross-beams for clear visual affordance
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
// ... existing code ...
const onScreen=(x,y)=>{const p=screenPos(x,y);return p.x>-260&&p.x<W+260&&p.y>-90&&p.y<H+380;};

let minimapTimer=0;
function drawMinimap(force=false){
  if(!force&&minimapTimer>0)return;
  minimapTimer=0.08; // ~12.5 Hz minimap refresh saves ~80% canvas blits
  const mm=$('minimap');
  if(!mm||!minimapCache)return;
  const mc=mm.getContext('2d');
  mc.clearRect(0,0,MAP,MAP);
  mc.drawImage(minimapCache,0,0);

  mc.fillStyle='#fbbf24';mc.fillRect(48,11,5,5);
  mc.fillStyle='#22c55e';mc.fillRect(Math.round(npc.x)-1,Math.round(npc.y)-1,3,3);
  mc.fillStyle='#38bdf8';mc.fillRect(Math.round(anglerNpc.x)-1,Math.round(anglerNpc.y)-1,3,3);

  if(PW.bots)PW.bots.drawMinimap(mc);

  const px=Math.round(player.x),py=Math.round(player.y);
  mc.fillStyle='#ffffff';mc.fillRect(px-2,py-2,5,5);
  mc.fillStyle='#ef4444';mc.fillRect(px-1,py-1,3,3);
}
// ... existing code ...
// Reusable zero-allocation depth-sorted render list
const renderQueue=[];
function draw(){
  ctx.clearRect(0,0,W,H);ctx.fillStyle='#18232b';ctx.fillRect(0,0,W,H);
  if(AS.ready)drawGround();
  else for(const t of world){if(t.type==='water')continue;const p=screenPos(t.x,t.y);if(p.x>-60&&p.x<W+60&&p.y>-50&&p.y<H+60)tile(t);}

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
  renderQueue.push({d:npc.x+npc.y,t:4,o:npc});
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
    }
  }

  drawFishing();

  for(const s of structs)if(s.kind==='campfire'&&onScreen(s.x,s.y)){const p=screenPos(s.x,s.y);SP.glow(ctx,p.x,p.y-12,95,.22+.05*Math.sin(elapsed*9));}
  flies.forEach((f,i)=>{if(onScreen(f.x,f.y)){const p=screenPos(f.x,f.y);SP.anim(ctx,'fireflies',elapsed,p.x,p.y-26,{phase:i*.37,alpha:.9});}});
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
  }
});
// ... existing code ...
const domCache={promptShow:false,promptText:'',progShow:false,zone:''};
function update(dt){
  elapsed+=dt;
  if(minimapTimer>0)minimapTimer-=dt;
  if(!paused()){
    game.stats.playSeconds+=dt;
    simulate(dt);
    updateDeer(dt);
    if(PW.bots)PW.bots.update(dt);
    updateFishing(dt);
    for(const f of fx)f.t+=dt;
    fx=fx.filter(f=>f.t<.6);
  }else{
    if(domCache.promptShow){$('prompt').style.display='none';domCache.promptShow=false;}
    if(domCache.progShow){$('progressWrap').style.display='none';domCache.progShow=false;}
  }
  updateCamera(dt);
  const t0=performance.now();draw();perf.draw+=(performance.now()-t0-perf.draw)*.1;
  frames++;fpsTime+=rawDt;
  if(fpsTime>=.5){
    fps=Math.round(frames/fpsTime);frames=0;fpsTime=0;
    if(!document.hidden&&!paused()&&fps<38&&dpr>1){if(++perf.low>=6){dprCap=Math.max(1,dpr-.5);perf.low=0;perf.drops++;resize();}}else perf.low=0;
    const zn=getZoneLabel(player.x,player.y);
    if(zn!==domCache.zone){$('zoneName').textContent=zn;domCache.zone=zn;}
    const botCnt=PW.bots?PW.bots.bots.length:0;
    $('debug').innerHTML=`PIXEL WORLD P07 · ${zn.toUpperCase()}<br>Pos (${Math.round(player.x)},${Math.round(player.y)}) · ${fps} FPS (${perf.draw.toFixed(1)}ms) · ${botCnt} Bots`;
    if(botsOpen)renderBotsModal();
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
      nx=Math.max(0.7,Math.min(MAP-1.7,nx));ny=Math.max(0.7,Math.min(MAP-1.7,ny));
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
  const showP=Boolean((a||pt)&&!player.dialogue);
  const fullP=a?a.label:((isCoarse?'':'[E] ')+pt);
  if(showP!==domCache.promptShow){$('prompt').style.display=showP?'block':'none';domCache.promptShow=showP;}
  if(showP&&fullP!==domCache.promptText){$('prompt').textContent=fullP;domCache.promptText=fullP;}

  const showProg=Boolean(a);
  if(showProg!==domCache.progShow){$('progressWrap').style.display=showProg?'block':'none';domCache.progShow=showProg;}
  if(showProg)$('progress').style.width=Math.min(100,a.time/a.total*100)+'%';
}

// 8. HOTBAR, BAG & QUEST SYSTEM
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
  list.innerHTML=PW.bots.bots.map(b=>{
    const zn=getZoneLabel(b.x,b.y);
    return `<div class="item" style="border-left:3px solid ${b.shirt.badge};flex-direction:column;align-items:flex-start">
      <div style="display:flex;width:100%;justify-content:space-between;font-weight:bold">
        <span style="color:${b.shirt.badge}">${b.name}</span>
        <span style="color:#94a3b8;font-size:10px">Stage Q${b.questStage} · ${zn}</span>
      </div>
      <div style="font-size:11px;color:#cbd5e1;margin-top:3px">Action: <b>${b.status}</b> · Wood ${b.inv.wood} · Stone ${b.inv.stone} · Crystal ${b.inv.crystal} · Fish ${b.inv.fish}</div>
    </div>`;
  }).join('');
}
function selectSlot(i){player.slot=i;renderHotbar();}
// ... existing code ...
$('recipes').addEventListener('click',e=>{const b=e.target.closest('[data-craft]');if(b)craft(b.dataset.craft);});
$('craftClose').addEventListener('click',closeCraft);
$('bagCloseBtn').addEventListener('click',toggleBag);
$('questBtn').addEventListener('click',toggleQuestModal);
$('questCloseBtn').addEventListener('click',toggleQuestModal);
$('botsBtn').addEventListener('click',toggleBotsModal);
$('botsCloseBtn').addEventListener('click',toggleBotsModal);
$('quest').addEventListener('click',toggleQuestModal);
// ... existing code ...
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
// ... existing code ...
  let x=c.player.x,y=c.player.y;if(blockedAt(x,y)){x=SPAWN.x;y=SPAWN.y;}
  player.x=x;player.y=y;player.face=c.player.face;player.walk=0;player.action=null;player.dialogue=false;player.target=null;
  $('dialogue').style.display='none';closeCraft0();game.changed=false;game.started=true;refreshBag();
  if(PW.bots)PW.bots.reset(game.profile.name);
  drawMinimap(true);
  return{away,regrown};
}

function startNew(name,shirt){
  buildWorld();cam.init=false;game.profile={name:cleanName(name),shirt};game.stats=newStats();game.progress=newProgress();player.tonic=0;
  for(const k of Object.keys(player.inventory))delete player.inventory[k];
  player.hotbar=['fishing_rod','berries',null,null,null,null,null,null];
  Object.assign(player,{x:SPAWN.x,y:SPAWN.y,face:'down',walk:0,action:null,dialogue:false,target:null});
  $('dialogue').style.display='none';closeCraft0();game.fileSavedAt=0;game.changed=false;game.started=true;refreshBag();
  if(PW.bots)PW.bots.reset(game.profile.name);
  drawMinimap(true);autosave();
}
// ... existing code ...
async function importFile(file){
  if(!file)return;
  if(file.size>MAX_FILE_BYTES){toast('That file is too large to be a save file.',4000,true);return;}
  let text;try{text=await file.text();}catch(e){toast('Could not read that file.',4000,true);return;}
  const r=parseSave(text);
  if(!r.ok){toast(r.error,4500,true);return;}
  const info=applySave(r.data);closeMenu();$('title').hidden=true;autosave();
  toast(`Loaded ${game.profile.name}`+(info.regrown>0?` · ${info.regrown} resource${info.regrown>1?'s':''} regrew`:''),3500);
}
// ... existing code ...
function beginCreate(){
  $('titleMain').hidden=true;$('titleCreate').hidden=false;pickShirt=0;renderSwatches();$('nameIn').value='';$('nameIn').focus();
}
function finishCreate(){startNew($('nameIn').value,pickShirt);$('title').hidden=true;toast(`Welcome to Pixel World P07, ${game.profile.name}`);}
// ... existing code ...
readSettings();showTitleMain();renderHotbar();

PW.worldApi={
  MAP,SPAWN,BRIDGES,FISH_TABLE,SHIRTS,npc,anglerNpc,
  get resources(){return resources;},
  get fx(){return fx;},
  get elapsed(){return elapsed;},
  iso,screenPos,distIso,blockedAt,inWater,onBridge,getZoneLabel,
  getPlayer:()=>player
};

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