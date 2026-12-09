(() => {
'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d');
ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
const PW=window.PW,SP=PW.sprites,AS=PW.assets,WM=PW.worldMap,MU=PW.mapUtils;
const $=id=>document.getElementById(id);

const C={
  outline:'#1a1c2c',grassLight:'#5fa84a',grass:'#468c3c',grassDark:'#2f6b35',
  dirt:'#a8774a',dirtDark:'#7a5232',stone:'#9aa0a8',stoneDark:'#686e7a',
  wood:'#8a5a34',woodDark:'#5c3a22',leaf:'#6bb552',leafDark:'#34763a',
  skin:'#e8b98a',cloth:'#3b6fc4',clothDark:'#27478a',cream:'#f4f1de'
};

// Pull Map Constants & Helpers from js/worldmap.js
const MAP=WM.MAP,SEED=WM.SEED,SPAWN=WM.SPAWN,BRIDGES=WM.BRIDGES;
const {hash,iso,distIso,inWater,onBridge}=MU;
const npc=WM.npc,anglerNpc=WM.anglerNpc,femaleNpc=WM.femaleNpc,maleNpc=WM.maleNpc;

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

let fx=[];
const CHUNK_SIZE=20,CHUNKS_PER_SIDE=Math.ceil(MAP/CHUNK_SIZE);
const groundChunks=new Map();

function buildWorld(){
  groundChunks.clear();
  WM.build({
    openCraft,
    shrinePrompt,
    shrineUse
  });
}
buildWorld();

// 2. PLAYER, CAMERA & PROJECTION
const perf={draw:0,low:0,drops:0};
const player={
  x:SPAWN.x,y:SPAWN.y,px:0,py:0,face:'down',sideDir:'right',walk:0,
  hp:100,maxHp:100,invuln:0,
  inventory:{},hotbar:['fishing_rod','berries',null,null,null,null,null,null],slot:0,
  target:null,action:null,dialogue:false,tonic:0,sprint:false,wphase:0,animId:'player_walk_down',animT0:0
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
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)tiles.push(WM.tileGrid[y*MAP+x]);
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
      if(WM.waterDepth[idx]===0)continue;
      const p=screenPos(x,y);
      const bank=WM.waterDepth[idx]===1?waterFr.shallow:waterFr.deep;
      ctx.drawImage(bank[(fi+x*2+y)&7],Math.round(p.x)-34,Math.round(p.y)-18,68,36);
    }
  }
}

function drawBridges(){
  for(const b of BRIDGES){
    const p=screenPos(b.x,b.y);
    if(p.x<-220||p.x>W+220||p.y<-140||p.y>H+140)continue;
    if(SP.anim(ctx,'bridge_set',0,p.x,p.y,{cell:b.dir==='ns'?0:1,scale:1.2}))continue;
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

// 4. SPRITES & ENTITY RENDERERS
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

// 3 Tree Animations (tree_small_sway, tree_medium_sway, tree_large_sway) + Animated Stump (tree_stump_anim)
function drawTree(x,y,depleted,flip,variant=1){
  const p=screenPos(x,y);
  if(depleted){
    SP.shadow(ctx,p.x,p.y,18);
    if(!SP.anim(ctx,'tree_stump_anim',elapsed,p.x,p.y,{phase:ph(x,y,3),flip}))
      if(!SP.still(ctx,'tree_stump',p.x,p.y,{flip}))spriteTree(x,y,true);
    return;
  }
  const treeKey=variant===0?'tree_small_sway':variant===2?'tree_large_sway':'tree_medium_sway';
  const shRad=variant===0?28:variant===2?42:35;
  SP.shadow(ctx,p.x,p.y,shRad);
  if(!SP.anim(ctx,treeKey,elapsed,p.x,p.y,{phase:ph(x,y,5),flip}))
    if(!SP.still(ctx,'tree_oak',p.x,p.y,{flip}))spriteTree(x,y,false);
}

function drawRock(o){
  const p=screenPos(o.x,o.y),d=o.charges===0,flip=(hash(o.x,o.y)&1)===1;
  SP.shadow(ctx,p.x,p.y,d?10:22);
  if(!SP.anim(ctx,'ore_item_set',0,p.x,p.y,d?{cell:0,scale:.55,variant:'dim'}:{cell:0,flip}))
    if(!SP.still(ctx,'rock_boulder',p.x,p.y,d?{scale:.45,variant:'dim'}:{flip}))spriteRock(o.x,o.y,d);
}

// Berry Bush Animation (bush_sway)
function drawBush(o){
  const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?18:24);
  if(d){
    if(!SP.anim(ctx,'bush_sway',0,p.x,p.y,{cell:0,scale:.82,alpha:.78,variant:'grey'}))
      if(!SP.still(ctx,'bush_berry',p.x,p.y,{scale:.85,alpha:.8,variant:'grey'}))spriteBush(o.x,o.y,true);
    return;
  }
  if(!SP.anim(ctx,'bush_sway',elapsed,p.x,p.y,{phase:ph(o.x,o.y,4)}))
    if(!SP.still(ctx,'bush_berry',p.x,p.y))spriteBush(o.x,o.y,false);
}

function drawCrystal(o){
  const p=screenPos(o.x,o.y),d=o.charges===0,flip=(hash(o.x,o.y)&1)===1;
  SP.shadow(ctx,p.x,p.y,d?12:26);
  if(!d)SP.glow(ctx,p.x,p.y-22,44,.13+.05*Math.sin(elapsed*3+o.x),'rgba(110,235,225,1)');
  if(!SP.anim(ctx,'ore_item_set',0,p.x,p.y,d?{cell:1,scale:.6,variant:'grey'}:{cell:1,flip}))
    if(!SP.still(ctx,'crystal_ore',p.x,p.y,d?{scale:.6,variant:'grey'}:{flip}))spriteCrystal(o.x,o.y,d);
}

function drawFarmPlot(fp){
  const p=screenPos(fp.x,fp.y);
  const soilKey=fp.soil==='watered'?'tile_farm_watered':fp.soil==='plowed'?'tile_farm_plowed':'tile_farm_empty';
  if(!SP.anim(ctx,soilKey,0,p.x,p.y,{cell:0})){
    const fill=fp.soil==='watered'?'#4a2f1d':fp.soil==='plowed'?'#6e472b':'#8a5d3b';
    const border=fp.soil==='watered'?'#1e3a5f':'#2a1a10';
    poly([[p.x,p.y-13],[p.x+26,p.y],[p.x,p.y+13],[p.x-26,p.y]],fill,border);
  }
  if(fp.stage===1){
    if(!SP.anim(ctx,'crop_seeds',elapsed,p.x,p.y))pixel(p.x-2,p.y-4,4,4,'#38bdf8');
  }else if(fp.stage===2){
    if(!SP.anim(ctx,'crop_sprout',elapsed,p.x,p.y,{phase:fp.id*0.5}))pixel(p.x-3,p.y-8,6,8,'#4ade80');
  }else if(fp.stage===3){
    if(!SP.anim(ctx,'crop_mature',elapsed,p.x,p.y,{phase:fp.id*0.5}))pixel(p.x-4,p.y-12,8,12,'#22c55e');
  }else if(fp.stage===4){
    if(!SP.anim(ctx,'crop_harvest',elapsed,p.x,p.y,{phase:fp.id*0.5}))pixel(p.x-5,p.y-14,10,14,'#f59e0b');
    SP.glow(ctx,p.x,p.y-12,24,0.16+0.06*Math.sin(elapsed*4+fp.id),'rgba(250,204,21,1)');
  }
}

// Player animation selector. Sheets: assets/sheets/player_*.webp (see assets/atlas.js, built by tools/build_player_sheets.py).
//   idle   : player_idle_down / player_idle_up (looping); sideways idle = frame 0 of player_walk_side
//   walk   : player_walk_down / player_walk_up / player_walk_side
//   sprint : player_carry_walk_down (down) / player_gather_up (up) / player_walk_side played faster (sideways)
//   action : player_chop (tree) / player_mine (rock, crystal) / player_gathering (bush, other)
//   talk   : player_greeting      fishing: player_fish_rod (cast) + player_idle_staff (wait/fight), see js/fishing.js
// o.flip = "character should look LEFT"; sprites.js mirrors sheets tagged faces:'left' accordingly.
const ONCE_FPS_MIN=10,ONCE_FPS_MAX=24,SPRINT_ANIM_RATE=1.5;
const ACTION_ANIM={tree:'player_chop',rock:'player_mine',crystal:'player_mine'};
const PLAYER_ANIM={idleDown:'player_idle_down',idleUp:'player_idle_up',walkDown:'player_walk_down',walkUp:'player_walk_up',walkSide:'player_walk_side',
  runDown:'player_carry_walk_down',runUp:'player_gather_up',greeting:'player_greeting',gathering:'player_gathering',attack:'player_attack_sword'};
function playerAnim(){
  const fishAnim=PW.fishing&&PW.fishing.system?PW.fishing.system.getAtlasAnim(player):null;
  if(fishAnim)return fishAnim;

  const a=player.action,PA=PLAYER_ANIM;
  const isLeft=(player.face==='left'||(player.face!=='right'&&player.sideDir==='left'));
  const o={flip:false};
  let id;

  if(player.dialogue){
    id=PA.greeting;
    o.flip=isLeft;
  }else if(a){
    const actKey=ACTION_ANIM[a.target&&a.target.kind];
    id=(actKey&&AS.anim(actKey))?actKey:PA.gathering;
    if(id===actKey){
      o.once=true;o.t=a.time;o.fps=Math.max(ONCE_FPS_MIN,Math.min(ONCE_FPS_MAX,AS.anim(id).e.n/Math.max(.05,a.total)));
      o.flip=a.flip;
    }else{
      o.flip=isLeft;
    }
  }else if(player.walk>0){
    if(player.face==='up'){
      id=player.sprint&&AS.anim(PA.runUp)?PA.runUp:PA.walkUp;
      o.vert=true;
    }else if(player.face==='down'){
      id=player.sprint&&AS.anim(PA.runDown)?PA.runDown:PA.walkDown;
      o.vert=true;
    }else{
      id=PA.walkSide;o.flip=isLeft;
      const w=AS.anim(id);
      if(player.sprint&&w)o.fps=(w.e.fps||12)*SPRINT_ANIM_RATE;
    }
  }else{
    if(player.face==='up')id=PA.idleUp;
    else if(player.face==='left'||player.face==='right'){id=PA.walkSide;o.flip=isLeft;o.idle=true;}   // sideways: hold frame 0
    else id=PA.idleDown;
  }
  o.id=id;
  return o;
}

function drawPlayer(){
  const p=screenPos(player.x,player.y),pa=playerAnim(),id=pa.id;
  SP.shadow(ctx,p.x,p.y,15);
  if(id!==player.animId){player.animId=id;player.animT0=elapsed;}
  const t=pa.idle?0:(pa.once?pa.t:pa.vert?(player.wphase||0):elapsed-player.animT0);
  if(!SP.anim(ctx,id,t,p.x,p.y,{flip:pa.flip,fps:pa.fps})){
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
  if(!SP.anim(ctx,'npc_angler_finn_fishing',elapsed,p.x,p.y,{phase:0.4}))character(anglerNpc.x,anglerNpc.y,'down',false,'#2563eb','#1e3a8a');
  ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;
  ctx.strokeText(anglerNpc.name,Math.round(p.x),Math.round(p.y)-66);ctx.fillStyle='#7dd3fc';ctx.fillText(anglerNpc.name,Math.round(p.x),Math.round(p.y)-66);ctx.textAlign='left';
}

// 4-Directional Animated Female NPC (npc_female_idle_*, npc_female_walk_*, npc_female_run_*)
function drawFemaleNpc(){
  const p=screenPos(femaleNpc.x,femaleNpc.y);SP.shadow(ctx,p.x,p.y,15);
  const mode=femaleNpc.walk>0?(femaleNpc.running?'run':'walk'):'idle';
  const dir=femaleNpc.face||'down';
  const animKey=`npc_female_${mode}_${dir}`;
  if(!SP.anim(ctx,animKey,elapsed,p.x,p.y,{phase:0.2}))
    character(femaleNpc.x,femaleNpc.y,dir,femaleNpc.walk>0,'#db2777','#9d174d');
  ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;
  ctx.strokeText(femaleNpc.name,Math.round(p.x),Math.round(p.y)-66);ctx.fillStyle='#f9a8d4';ctx.fillText(femaleNpc.name,Math.round(p.x),Math.round(p.y)-66);ctx.textAlign='left';
}

// 4-Directional Animated Male NPC (npc_male_idle_*, npc_male_walk_*, npc_male_run_*)
function drawMaleNpc(){
  const p=screenPos(maleNpc.x,maleNpc.y);SP.shadow(ctx,p.x,p.y,15);
  const mode=maleNpc.walk>0?(maleNpc.running?'run':'walk'):'idle';
  const dir=maleNpc.face||'down';
  const animKey=`npc_male_${mode}_${dir}`;
  if(!SP.anim(ctx,animKey,elapsed,p.x,p.y,{phase:0.7}))
    character(maleNpc.x,maleNpc.y,dir,maleNpc.walk>0,'#d97706','#92400e');
  ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;
  ctx.strokeText(maleNpc.name,Math.round(p.x),Math.round(p.y)-68);ctx.fillStyle='#fde68a';ctx.fillText(maleNpc.name,Math.round(p.x),Math.round(p.y)-68);ctx.textAlign='left';
}

function drawDeer(d){
  const p=screenPos(d.x,d.y);SP.shadow(ctx,p.x,p.y,16);
  const id=d.state==='walk'?'deer_walk':'deer_idle';
  SP.anim(ctx,id,elapsed,p.x,p.y,{phase:d.id*1.7,flip:d.flip});
}

// Campfire Animation (campfire) + Fence Set (fence_set) + Structures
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
  if(s.animSheet&&SP.anim(ctx,s.animSheet,0,p.x,p.y,{cell:s.cell||0,flip:s.flip,scale:s.scale||1}))return;
  SP.still(ctx,s.still,p.x,p.y,{flip:s.flip,scale:s.scale||1});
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

// 5. FISHING SYSTEM BRIDGE
const FISH_TABLE=(PW.fishing&&PW.fishing.FISH_TABLE)||[];
const fishSys=PW.fishing&&PW.fishing.system;

function hasRod(){
  return (player.inventory.fishing_rod||0)>0||player.hotbar.includes('fishing_rod');
}
function facingWaterSpot(){return fishSys?fishSys.getActiveSpot(player):null;}
function castFishing(){return fishSys?fishSys.cast(player,hasRod()):false;}
function reelFishing(){if(fishSys)fishSys.pullAction();}
function cancelFishing(msg){if(fishSys)fishSys.cancel(msg);}
function updateFishing(dt){if(fishSys)fishSys.update(dt,player);}
function drawFishing(){
  if(!fishSys)return;
  fishSys.drawPreviewReticle(ctx,player,hasRod(),elapsed);
  fishSys.drawWorldLineAndBobber(ctx,player,elapsed);
}

// 6. MINIMAP & MAIN DRAW LOOP
let minimapTimer=0;
function drawMinimap(force=false){
  if(!force&&minimapTimer>0)return;
  minimapTimer=0.08;
  const mm=$('minimap');
  if(!mm||!WM.minimapCache)return;
  const mc=mm.getContext('2d');
  mc.clearRect(0,0,MAP,MAP);
  mc.drawImage(WM.minimapCache,0,0);

  mc.fillStyle='#fbbf24';mc.fillRect(48,11,5,5);
  mc.fillStyle='#22c55e';mc.fillRect(Math.round(npc.x)-1,Math.round(npc.y)-1,3,3);
  mc.fillStyle='#38bdf8';mc.fillRect(Math.round(anglerNpc.x)-1,Math.round(anglerNpc.y)-1,3,3);
  mc.fillStyle='#f472b6';mc.fillRect(Math.round(femaleNpc.x)-1,Math.round(femaleNpc.y)-1,3,3);
  mc.fillStyle='#f59e0b';mc.fillRect(Math.round(maleNpc.x)-1,Math.round(maleNpc.y)-1,3,3);

  if(PW.dungeon&&PW.dungeon.GateManager)PW.dungeon.GateManager.drawMinimap(mc);
  if(PW.bots)PW.bots.drawMinimap(mc);

  const px=Math.round(player.x),py=Math.round(player.y);
  mc.fillStyle='#ffffff';mc.fillRect(px-2,py-2,5,5);
  mc.fillStyle='#ef4444';mc.fillRect(px-1,py-1,3,3);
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
          const t=WM.tileGrid[y*MAP+x];
          if(!t||t.type==='water')continue;
          const p=screenPos(t.x,t.y);
          tile(t,ctx,Math.round(p.x),Math.round(p.y));
        }
      }
    }

    drawWater();
    if(fishSys&&fishSys.shadows)fishSys.shadows.drawAll(ctx,elapsed);
    drawBridges();
    for(let i=0;i<WM.farmPlots.length;i++){
      const fp=WM.farmPlots[i];
      if(onScreen(fp.x,fp.y))drawFarmPlot(fp);
    }

    renderQueue.length=0;
    for(let i=0;i<WM.decor.length;i++){const o=WM.decor[i];if(onScreen(o.x,o.y))renderQueue.push({d:o.x+o.y,t:0,o});}
    for(let i=0;i<WM.resources.length;i++){const o=WM.resources[i];if(onScreen(o.x,o.y))renderQueue.push({d:o.x+o.y,t:1,o});}
    for(let i=0;i<WM.structs.length;i++){const s=WM.structs[i];if(onScreen(s.x,s.y))renderQueue.push({d:s.x+s.y+(s.bias||0),t:2,o:s});}
    for(let i=0;i<WM.deer.length;i++){const d=WM.deer[i];if(onScreen(d.x,d.y))renderQueue.push({d:d.x+d.y,t:3,o:d});}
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
    renderQueue.push({d:femaleNpc.x+femaleNpc.y,t:9,o:femaleNpc});
    renderQueue.push({d:maleNpc.x+maleNpc.y,t:10,o:maleNpc});
    renderQueue.push({d:player.x+player.y,t:5,o:player});
    renderQueue.sort((a,b)=>a.d-b.d);

    for(let i=0;i<renderQueue.length;i++){
      const item=renderQueue[i],o=item.o;
      switch(item.t){
        case 0:drawTree(o.x,o.y,false,(hash(o.y,o.x)&1)===1,o.variant);break;
        case 1:
          if(o.kind==='tree')drawTree(o.x,o.y,o.charges===0,(hash(o.y,o.x)&1)===1,o.variant);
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
        case 9:drawFemaleNpc();break;
        case 10:drawMaleNpc();break;
      }
    }

    drawFishing();

    for(const s of WM.structs)if(s.kind==='campfire'&&onScreen(s.x,s.y)){const p=screenPos(s.x,s.y);SP.glow(ctx,p.x,p.y-12,95,.22+.05*Math.sin(elapsed*9));}
    WM.flies.forEach((f,i)=>{if(onScreen(f.x,f.y)){const p=screenPos(f.x,f.y);SP.anim(ctx,'fireflies',elapsed,p.x,p.y-26,{phase:i*.37,alpha:.9});}});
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

// 7. INPUT, HOTBAR, QUESTS, FARMING & CAMPFIRE CRAFTING
const keys=new Set();let touchVec={x:0,y:0};
addEventListener('keydown',e=>{
  const k=e.key.toLowerCase(),tag=e.target&&e.target.tagName;
  if(k==='escape'){
    if(!e.repeat){
      if(craftOpen)closeCraft();
      else if(bagOpen)toggleBag();
      else if(questOpen)toggleQuestModal();
      else if(botsOpen)toggleBotsModal();
      else if(fishRevOpen)toggleFishReviewModal();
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
    if(k==='r'&&fishSys&&fishSys.state==='IDLE')fishSys.cycleSpot(player);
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

function nearestFarmPlot(){
  let best=null,d=Infinity;
  for(const fp of WM.farmPlots){
    const dd=distIso(player,fp);
    if(dd<(fp.reach||34)&&dd<d){best=fp;d=dd;}
  }
  return best;
}

function nearest(){
  const list=[npc,anglerNpc,femaleNpc,maleNpc,...WM.structs.filter(s=>s.prompt)];
  const gx=Math.floor(player.x),gy=Math.floor(player.y);
  if(gx>=0&&gy>=0&&gx<MAP&&gy<MAP&&WM.resGrid){
    const nearby=WM.resGrid[gy*MAP+gx];
    for(let i=0;i<nearby.length;i++)if(nearby[i].charges>0)list.push(nearby[i]);
  }
  let best=null,d=Infinity;
  for(const o of list){
    const dd=distIso(player,o);
    if(dd<(o.reach||38)&&dd<d){best=o;d=dd;}
  }
  return best;
}

function farmPrompt(fp){
  if(fp.stage===4)return'Harvest Crop';
  if(fp.soil==='empty')return'Till Soil';
  if(fp.soil==='plowed')return'Water Soil';
  if(fp.stage===0)return have('berries')>0?'Plant Berry Seed':'Plant Seed (Need 1 Berry)';
  return`Crop Growing (${Math.min(100,Math.round(((fp.stage-1)*8+fp.grow)/24*100))}%)`;
}

function promptText(){
  if(PW.dungeon&&PW.dungeon.active)return PW.dungeon.DungeonManager.getPrompt(player);
  if(fishSys){
    if(fishSys.state==='BITE')return'HOOK! [E / Space / Tap]';
    if(fishSys.state==='FIGHT')return'PULL IN GREEN ZONE! [E / Space / Tap]';
    if(fishSys.state==='WAIT'||fishSys.state==='CAST')return'Waiting for bite…';
  }
  if(PW.dungeon&&PW.dungeon.GateManager){
    const g=PW.dungeon.GateManager.findNearestGate(player.x,player.y,46);
    if(g)return`Enter [${g.difficulty}] Gate`;
  }
  const t=player.target;
  if(t){
    if(t.promptFn)return t.promptFn();
    if(t.prompt)return t.prompt;
    return(t===npc||t===anglerNpc||t===femaleNpc||t===maleNpc)?'Talk':t.kind==='tree'?'Chop tree':t.kind==='rock'?'Mine rock':t.kind==='crystal'?'Mine crystal':'Pick berries';
  }
  const fp=nearestFarmPlot();
  if(fp)return farmPrompt(fp);
  if(facingWaterSpot())return hasRod()?'Cast Fishing Rod [E] · [R] Aim':'Shoreline (Craft Rod at Campfire)';
  return'';
}

const ITEM_OF={tree:'wood',rock:'stone',bush:'berries',crystal:'crystal'};
const VERB={tree:'Chopping tree…',rock:'Mining rock…',bush:'Picking berries…',crystal:'Mining crystal…'};
const SFX_OF={tree:'chop',rock:'mine',bush:'rustle',crystal:'mine'};
const toolMult=k=>k==='tree'?(game.progress.tools.axe?.6:1):(k==='rock'||k==='crystal')?(game.progress.tools.pick?.6:1):1;

function interactFarmPlot(fp){
  if(fp.stage===4){
    const qty=game.progress.blessed&&Math.random()<0.3?3:2;
    addItem('farm_crop',qty);
    fp.stage=0;fp.grow=0;fp.soil='plowed';
    AU.sfx('pickup');
    fx.push({x:fp.x,y:fp.y,t:0,big:true});
    toast(`Harvested +${qty} Golden Harvest!`,2400);
    autosave();
    return true;
  }
  if(fp.soil==='empty'){
    fp.soil='plowed';
    AU.sfx('rustle');
    fx.push({x:fp.x,y:fp.y,t:0});
    toast('Tilled soil plot! Water it next.',1800);
    autosave();
    return true;
  }
  if(fp.soil==='plowed'){
    fp.soil='watered';
    AU.sfx('pickup');
    fx.push({x:fp.x,y:fp.y,t:0});
    toast('Watered soil! Ready to plant a Berry Seed.',1800);
    autosave();
    return true;
  }
  if(fp.soil==='watered'&&fp.stage===0){
    if(have('berries')<=0){
      toast('You need 1 Wild Berry to plant a seed!',2200,true);
      AU.sfx('error');
      return true;
    }
    takeItems({berries:1});
    fp.stage=1;fp.grow=0;
    refreshBag();
    AU.sfx('pickup');
    fx.push({x:fp.x,y:fp.y,t:0});
    toast('Planted seeds! Watch them sprout and mature.',2200);
    autosave();
    return true;
  }
  toast('Crop is growing nicely in watered soil!',1600);
  return true;
}

function interact(){
  AU.unlock();
  if(paused())return;
  if(player.dialogue){advanceDialogue();return;}
  if(PW.dungeon&&PW.dungeon.active){
    PW.dungeon.DungeonManager.interact(player);
    return;
  }
  if(fishSys&&fishSys.state!=='IDLE'){reelFishing();return;}
  if(player.action)return;

  if(PW.dungeon&&PW.dungeon.GateManager){
    const g=PW.dungeon.GateManager.findNearestGate(player.x,player.y,46);
    if(g){PW.dungeon.DungeonManager.enterGate(g);return;}
  }

  const t=player.target||nearest();
  if(!t){
    const fp=nearestFarmPlot();
    if(fp){interactFarmPlot(fp);return;}
    if(castFishing())return;
    return;
  }
  if(t===npc){elderTalk();return;}
  if(t===anglerNpc){anglerTalk();return;}
  if(t===femaleNpc){femaleNpcTalk();return;}
  if(t===maleNpc){maleNpcTalk();return;}
  if(t.onUse){t.onUse(t);return;}
  if(t.lines){toast(t.lines[t.idx%t.lines.length],3500);t.idx++;fx.push({x:t.x,y:t.y-1.2,t:0});return;}
  if(t.charges<=0)return;

  const actKey=ACTION_ANIM[t.kind];
  const anim=(actKey&&AS.anim(actKey))?actKey:null;
  let flip=player.sideDir==='left';
  if(anim){
    const dx=((t.x-t.y)-(player.x-player.y))*32;
    if(dx<-4){flip=true;player.sideDir='left';player.face='left';}
    else if(dx>4){flip=false;player.sideDir='right';player.face='right';}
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
      else WM.update(dt,player);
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
    const zn=inDng?`Dungeon [${PW.dungeon.DungeonManager.difficulty}]`:WM.getZoneLabel(player.x,player.y);
    if(zn!==domCache.zone){$('zoneName').textContent=zn;domCache.zone=zn;}
    const dtEl=$('debugText');
    if(dtEl)dtEl.textContent=`PIXEL WORLD · ${zn.toUpperCase()} · (${Math.round(player.x)},${Math.round(player.y)}) · ${fps} FPS`;
    if(botsOpen)renderBotsModal();
  }
  if(fishRevOpen&&fishSys)fishSys.renderReviewBoard($('fishReviewCanvas'),fishRevAnimIdx,elapsed);
}

function simulate(dt){
  if(player.tonic>0){const b=Math.ceil(player.tonic);player.tonic=Math.max(0,player.tonic-dt);if(Math.ceil(player.tonic)!==b)updateQuestHud();if(player.tonic===0)toast('The tonic wears off.');}
  const inDng=PW.dungeon&&PW.dungeon.active;
  let nearWater=false;
  if(!inDng){
    const gx=Math.floor(player.x),gy=Math.floor(player.y);
    if(gx>=0&&gx<MAP){
      if(gy+2<MAP&&WM.waterDepth[(gy+2)*MAP+gx]>0)nearWater=true;
      else if(gy-2>=0&&WM.waterDepth[(gy-2)*MAP+gx]>0)nearWater=true;
    }
  }
  AU.water(nearWater?0.75:0.1);

  if(!player.dialogue){
    const v=moveInput();
    if((Math.abs(v.x)+Math.abs(v.y))>0.05){
      if(player.action)player.action=null;
      if(fishSys&&fishSys.state!=='IDLE')cancelFishing(null);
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
      const isCol=(px,py)=>(PW.dungeon&&PW.dungeon.active)?PW.dungeon.DungeonManager.blockedAt(px,py):WM.blockedAt(px,py);
      if(isCol(nx,ny)){
        if(!isCol(nx,player.y))ny=player.y;
        else if(!isCol(player.x,ny))nx=player.x;
        else{nx=player.x;ny=player.y;}
      }
      player.x=nx;player.y=ny;player.walk+=dt;
      if((player.stepT=(player.stepT||0)-dt)<=0){AU.sfx('step');player.stepT=player.sprint?.2:.32;}
      player.wphase=(player.wphase||0)+dt*(player.sprint?SPRINT_ANIM_RATE:1);
      const ax=Math.abs(v.x),ay=Math.abs(v.y),fh=ax>.05?(v.x<0?'left':'right'):null,fv=ay>.05?(v.y<0?'up':'down'):null;
      if(fh)player.sideDir=fh;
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
  farm_crop:{name:'Golden Harvest',rarity:'rare',emoji:'🌾',edible:true,buff:35,heal:38},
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

let bagOpen=false,questOpen=false,botsOpen=false,fishRevOpen=false,fishRevAnimIdx=0;
function toggleBag(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');bagOpen=!bagOpen;questOpen=false;botsOpen=false;fishRevOpen=false;$('questModal').hidden=true;$('botsModal').hidden=true;$('fishReviewModal').hidden=true;
  $('inventory').style.display=bagOpen?'block':'none';refreshBag();
}
function toggleQuestModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');questOpen=!questOpen;bagOpen=false;botsOpen=false;fishRevOpen=false;$('inventory').style.display='none';$('botsModal').hidden=true;$('fishReviewModal').hidden=true;
  $('questModal').hidden=!questOpen;if(questOpen)renderQuestModal();
}
function toggleBotsModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');botsOpen=!botsOpen;bagOpen=false;questOpen=false;fishRevOpen=false;$('inventory').style.display='none';$('questModal').hidden=true;$('fishReviewModal').hidden=true;
  $('botsModal').hidden=!botsOpen;if(botsOpen)renderBotsModal();
}
function toggleFishReviewModal(){
  if(!game.started||menuOpen||craftOpen)return;
  AU.sfx('ui');fishRevOpen=!fishRevOpen;bagOpen=false;questOpen=false;botsOpen=false;
  $('inventory').style.display='none';$('questModal').hidden=true;$('botsModal').hidden=true;
  $('fishReviewModal').hidden=!fishRevOpen;
  if(fishRevOpen){
    const meta=$('fishReviewMeta');
    if(meta)meta.innerHTML='<b>Native Atlas Sheets:</b> player_idle_staff, player_fish_rod (autoGrid calibrated)<br><b>Shadow Classes (4):</b> Small (11px), Medium (16px), Large (23px), Rare (21px + Cyan Glow)';
    if(fishSys)fishSys.renderReviewBoard($('fishReviewCanvas'),fishRevAnimIdx,elapsed);
  }
}

function renderBotsModal(){
  const list=$('botsList');
  if(!list||!PW.bots)return;
  const compId=PW.bots.companionId;
  list.innerHTML=PW.bots.bots.map(b=>{
    const isComp=compId===b.id;
    const zn=isComp&&(PW.dungeon&&PW.dungeon.active)?'In Dungeon (Ally)':WM.getZoneLabel(b.x,b.y);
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
  return{title:'Master of Pixel World',objs:[{label:'Explore Rift Gates, Farm, Fish & Craft!',cur:1,max:1}]};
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
        'You have completed every trial in Pixel World. Explore the Rift Gates, farm plots, and 50x50 dungeons!'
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

function femaleNpcTalk(){
  femaleNpc.talkTimer=4.5;
  openDialogue(femaleNpc.name,femaleNpc.lines,()=>{
    if(have('berries')===0){
      addItem('berries',2);
      toast('Villager Clara gifted +2 Wild Berries for planting!',2600);
      AU.sfx('pickup');
    }
  });
}

function maleNpcTalk(){
  maleNpc.talkTimer=4.5;
  openDialogue(maleNpc.name,maleNpc.lines,()=>{
    if(have('wood')===0){
      addItem('wood',2);
      toast('Forester Bram shared +2 Oak Logs!',2400);
      AU.sfx('pickup');
    }
  });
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
$('fishRevBtn').addEventListener('click',toggleFishReviewModal);
$('fishRevCloseBtn').addEventListener('click',toggleFishReviewModal);
$('fishRevAnimBtn').addEventListener('click',()=>{fishRevAnimIdx=(fishRevAnimIdx+1)%4;if(fishSys)fishSys.renderReviewBoard($('fishReviewCanvas'),fishRevAnimIdx,elapsed);});
$('fhTrack').addEventListener('pointerdown',e=>{e.preventDefault();if(fishSys)fishSys.pullAction();});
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
const ITEM_IDS=['wood','stone','berries','farm_crop','crystal','fishing_rod','crystal_pick','lantern','dungeon_core','ancient_coin',...FISH_TABLE.map(f=>f.id)];
const RESPAWN={tree:30,rock:40,bush:20,crystal:60};
const SHIRTS=[{name:'Blue',main:C.cloth,dark:C.clothDark},{name:'Green',main:C.grass,dark:C.grassDark},{name:'Gray',main:C.stone,dark:C.stoneDark},{name:'Sand',main:C.dirt,dark:C.dirtDark}];
const FACES=['up','down','left','right'];
const NAME_MAX=16,MAX_STACK=999999,MAX_OFFLINE=7*86400,MAX_FILE_BYTES=1e6;
const newStats=()=>({playSeconds:0,gathered:{wood:0,stone:0,berries:0,crystal:0},fishCaught:0,rareFishCaught:0});
const game={started:false,profile:{name:'Traveler',shirt:0},stats:newStats(),progress:newProgress(),fileSavedAt:0,changed:false,storageOk:true,settings:{autosave:true,music:true,sfx:true,volume:.6}};
let menuOpen=false;
const paused=()=>!game.started||menuOpen||craftOpen||bagOpen||questOpen||botsOpen||fishRevOpen;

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
    farm:WM.farmPlots.map(fp=>({soil:fp.soil,stage:fp.stage,grow:round2(fp.grow)})),
    world:{seed:SEED,mapSize:MAP,resources:WM.resources.map(r=>({kind:r.kind,charges:r.charges,respawn:round2(Math.max(0,r.respawn))}))}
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
  if(w.seed===SEED&&w.mapSize===MAP&&Array.isArray(w.resources)&&w.resources.length>=1&&w.resources.length<=WM.resources.length){
    res=[];
    for(let i=0;i<w.resources.length;i++){
      const s=w.resources[i],b=WM.resources[i];if(!s||s.kind!==b.kind){res=null;break;}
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
    farm:Array.isArray(d.farm)?d.farm:null,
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
  if(c.resources)c.resources.forEach((s,i)=>{WM.resources[i].charges=s.charges;WM.resources[i].respawn=s.respawn;});
  if(c.farm&&c.farm.length===WM.farmPlots.length){
    c.farm.forEach((sf,i)=>{
      if(sf&&['empty','plowed','watered'].includes(sf.soil)){
        WM.farmPlots[i].soil=sf.soil;
        WM.farmPlots[i].stage=clampInt(sf.stage,0,4,0);
        WM.farmPlots[i].grow=clampNum(sf.grow,0,8,0);
      }
    });
  }
  const away=Math.min(MAX_OFFLINE,Math.max(0,(Date.now()-c.savedAt)/1000));let regrown=0;
  for(const r of WM.resources)if(r.charges===0){r.respawn-=away;if(r.respawn<=0){r.charges=r.max;r.respawn=0;regrown++;}}
  let x=c.player.x,y=c.player.y;if(WM.blockedAt(x,y)){x=SPAWN.x;y=SPAWN.y;}
  player.x=x;player.y=y;player.face=c.player.face;player.sideDir=c.player.face==='left'?'left':'right';player.walk=0;player.action=null;player.dialogue=false;player.target=null;
  cancelFishing(null);
  $('dialogue').style.display='none';closeCraft0();bagOpen=false;questOpen=false;botsOpen=false;fishRevOpen=false;
  $('inventory').style.display='none';$('questModal').hidden=true;$('botsModal').hidden=true;$('fishReviewModal').hidden=true;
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
  Object.assign(player,{x:SPAWN.x,y:SPAWN.y,face:'down',sideDir:'right',walk:0,action:null,dialogue:false,target:null});
  cancelFishing(null);
  $('dialogue').style.display='none';closeCraft0();bagOpen=false;questOpen=false;botsOpen=false;fishRevOpen=false;
  $('inventory').style.display='none';$('questModal').hidden=true;$('botsModal').hidden=true;$('fishReviewModal').hidden=true;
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
    toast(`Welcome to Pixel World, ${game.profile.name}`);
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
  MAP,SPAWN,BRIDGES,FISH_TABLE,SHIRTS,npc,anglerNpc,femaleNpc,maleNpc,
  get resources(){return WM.resources;},
  get farmPlots(){return WM.farmPlots;},
  get fx(){return fx;},
  get elapsed(){return elapsed;},
  get W(){return W;},
  get H(){return H;},
  cam,game,AU,
  iso,screenPos,distIso,
  blockedAt:(x,y)=>WM.blockedAt(x,y),
  inWater,onBridge,
  getZoneLabel:(x,y)=>WM.getZoneLabel(x,y),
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
    get resources(){return WM.resources;},get farmPlots(){return WM.farmPlots;},teleport(x,y){player.x=x;player.y=y;},
    blockedAt:(x,y)=>WM.blockedAt(x,y),PW,cam,
    get structs(){return WM.structs;},get deer(){return WM.deer;},get fx(){return fx;},inWater,onBridge,BRIDGES,
    craft,RECIPES,setQuest,elderTalk,shrineUse,refreshBag,perf,AU,fishing:fishSys,FISH_TABLE,
    get groundChunks(){return groundChunks;},get dpr(){return dpr;},get craftOpen(){return craftOpen;},get waterTiles(){return WM.waterTiles;}
  };
}

function loop(t){rawDt=Math.min((t-last)/1000||0,1);const dt=Math.min(rawDt,0.05);last=t;update(dt);requestAnimationFrame(loop);}
AS.start();
requestAnimationFrame(loop);
})();