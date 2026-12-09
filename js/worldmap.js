/* Pixel World — Modular World Map, Terrain, Landmarks, Farm Garden & NPC Patrols (js/worldmap.js)
   Separated from js/game.js for clean map management and zero-regression scalability. */
(function(){
'use strict';
const PW=window.PW=window.PW||{};

const MAP=100,SEED=1337;
const SPAWN={x:50,y:51};

const BRIDGES=[
  {x:50.0,y:66.0,hw:1.75,hh:3.1,dir:'ns'},
  {x:30.2,y:50.0,hw:3.4,hh:1.65,dir:'ew'},
  {x:69.8,y:50.0,hw:3.4,hh:1.65,dir:'ew'},
  {x:74.0,y:33.0,hw:3.0,hh:1.65,dir:'ew'}
];

function hash(x,y){
  let n=(x*374761393+y*668265263+SEED*1442695041)|0;
  n=(n^(n>>>13))*1274126177;
  return(n^(n>>>16))>>>0;
}

function randGen(seed){
  let a=seed>>>0;
  return()=>{
    a=(a+0x6D2B79F5)|0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return((t^(t>>>14))>>>0)/4294967296;
  };
}

const iso=(x,y)=>({x:(x-y)*32,y:(x+y)*16});
const distIso=(a,b)=>{const p=iso(a.x-b.x,a.y-b.y);return Math.hypot(p.x,p.y);};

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
  (x>=38&&x<=62&&y>=38&&y<=61)||
  (x>=40&&x<=60&&y>=6&&y<=22)||
  (Math.abs(x-50)<=3&&y>=17&&y<=86)||
  (Math.abs(y-50)<=3&&x>=24&&x<=76);

function grid(n,r){
  const c=[];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)c.push([i-(n-1)/2,j-(n-1)/2,r]);
  return c;
}

class WorldMap{
  constructor(){
    this.MAP=MAP;
    this.SEED=SEED;
    this.SPAWN=SPAWN;
    this.BRIDGES=BRIDGES;

    this.world=[];
    this.tileGrid=[];
    this.waterDepth=new Uint8Array(MAP*MAP);
    this.waterTiles=[];
    this.resources=[];
    this.decor=[];
    this.farmPlots=[];
    this.structs=[];
    this.deer=[];
    this.flies=[];
    this.colGrid=null;
    this.resGrid=null;
    this.minimapCache=null;

    // 1. Elder Moss — Central Plaza North-East
    this.npc={
      x:52.2,y:49.5,name:'Elder Moss',
      lines:[
        'Welcome to the newly organized Pixel World, traveler!',
        'Chop Small, Medium, and Large oaks, mine crystals across the South Bridge, or tend our Village Farm Garden.',
        'Speak with Villager Clara near the farm plots, Forester Bram by the timber road, or Angler Finn by the West Lake!'
      ]
    };

    // 2. Angler Finn — Western Mirror Lake Pier Approach
    this.anglerNpc={
      x:34.2,y:48.2,name:'Angler Finn',
      lines:[
        'Ahoy! The West and East lakes teem with 9 species of fish.',
        'Craft a Fishing Rod at the village campfire (2 Wood + 1 Stone), face the shoreline, and press E or Space to cast!',
        'When a fish bites, keep the marker in the green zone and reel it in!'
      ]
    };

    // 3. Villager Clara — Village Farm Garden Caretaker (4-dir patrol + idle)
    this.femaleNpc={
      id:'female',
      x:45.2,y:47.2,homeX:45.2,homeY:47.2,
      face:'left',walk:0,running:false,talkTimer:0,
      waypoints:[{x:45.2,y:47.2},{x:45.2,y:50.5},{x:42.5,y:51.5},{x:45.2,y:50.5}],
      wpIdx:0,waitTimer:2.5,
      name:'Villager Clara',
      lines:[
        'Hello traveler! Welcome to our sunny Village Farm Garden on the west side of town.',
        'Use Wild Berries as seeds on the tilled soil plots (Empty -> Plowed -> Watered -> Seeds -> Sprout -> Mature -> Harvest)!',
        'Freshly harvested Golden Crops restore +38 HP and grant a speed boost!'
      ]
    };

    // 4. Forester Bram — Northern Grove & Plaza Patrol (4-dir patrol + idle)
    this.maleNpc={
      id:'male',
      x:48.2,y:44.0,homeX:48.2,homeY:44.0,
      face:'down',walk:0,running:false,talkTimer:0,
      waypoints:[{x:48.2,y:44.0},{x:51.8,y:44.0},{x:51.8,y:46.8},{x:48.2,y:46.8}],
      wpIdx:0,waitTimer:2.8,
      name:'Forester Bram',
      lines:[
        'Good day! I patrol the northern road between the Central Plaza and the Sacred World Tree.',
        'Look out for Small, Medium, and Large swaying oaks—each yields Oak Logs, and their animated stumps regrow over time.',
        'Cross the South Main Bridge if you are hunting for stone quarries and glowing crystal veins!'
      ]
    };
  }

  getNpcs(){
    return[this.npc,this.anglerNpc,this.femaleNpc,this.maleNpc];
  }

  getZoneLabel(x,y){
    if(y<23&&x>=36&&x<=64)return'World Tree & Shrine';
    if(x>=38&&x<=62&&y>=38&&y<=61)return'Central Village';
    if(x<34&&y>=38&&y<=62)return'Western Mirror Lake';
    if(x>66&&y>=38&&y<=62)return'Eastern Sunburst Lake';
    if(y>64)return'Southern Crystal Bank';
    return'Whispering Woods';
  }

  clearOf(x,y,r){
    if(reservedAt(x,y))return false;
    for(const o of this.resources)if(Math.hypot(o.x-x,o.y-y)<r)return false;
    for(const s of this.structs)if(Math.hypot(s.x-x,s.y-y)<(s.clear||2)+r-2)return false;
    if(Math.hypot(x-SPAWN.x,y-SPAWN.y)<3.5)return false;
    for(const n of this.getNpcs()){
      if(Math.hypot(x-n.x,y-n.y)<3.5)return false;
    }
    return true;
  }

  blockedAt(x,y){
    if(inWater(x,y))return true;
    const gx=Math.floor(x),gy=Math.floor(y);
    if(gx>=0&&gy>=0&&gx<MAP&&gy<MAP&&this.colGrid&&this.resGrid){
      const idx=gy*MAP+gx;
      const statics=this.colGrid[idx];
      for(let i=0;i<statics.length;i++){const c=statics[i];if(distIso({x,y},c)<c.r)return true;}
      const resList=this.resGrid[idx];
      for(let i=0;i<resList.length;i++){const o=resList[i];if(o.kind!=='bush'&&o.charges>0&&distIso({x,y},o)<13)return true;}
    }
    for(const n of this.getNpcs()){
      if(distIso({x,y},n)<13)return true;
    }
    return false;
  }

  rebuildSpatialGrids(){
    this.colGrid=Array.from({length:MAP*MAP},()=>[]);
    this.resGrid=Array.from({length:MAP*MAP},()=>[]);
    const addStatic=(gx,gy,cx,cy,rad)=>{
      const x0=Math.max(0,Math.floor(gx-1)),x1=Math.min(MAP-1,Math.ceil(gx+1));
      const y0=Math.max(0,Math.floor(gy-1)),y1=Math.min(MAP-1,Math.ceil(gy+1));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)this.colGrid[y*MAP+x].push({x:cx,y:cy,r:rad});
    };
    for(const o of this.decor)addStatic(o.x,o.y,o.x,o.y,13);
    for(const s of this.structs)for(const c of s.col)addStatic(s.x+c[0],s.y+c[1],s.x+c[0],s.y+c[1],c[2]);
    for(const r of this.resources){
      const x0=Math.max(0,Math.floor(r.x-1)),x1=Math.min(MAP-1,Math.ceil(r.x+1));
      const y0=Math.max(0,Math.floor(r.y-1)),y1=Math.min(MAP-1,Math.ceil(r.y+1));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)this.resGrid[y*MAP+x].push(r);
    }
  }

  buildMinimapCache(){
    const cv=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(MAP,MAP):document.createElement('canvas');
    cv.width=MAP;cv.height=MAP;
    const c=cv.getContext('2d');
    for(let y=0;y<MAP;y++){
      for(let x=0;x<MAP;x++){
        const idx=y*MAP+x,t=this.tileGrid[idx];
        if(!t)continue;
        if(t.type==='water')c.fillStyle=this.waterDepth[idx]===1?'#5ec8e5':'#247ba0';
        else if(t.type==='dirt')c.fillStyle='#a8774a';
        else if(t.type==='stone')c.fillStyle='#78828e';
        else c.fillStyle=(x+y)%2===0?'#4c9441':'#428439';
        c.fillRect(x,y,1,1);
      }
    }
    c.fillStyle='#c47d3b';
    for(const b of BRIDGES)c.fillRect(Math.floor(b.x-b.hw),Math.floor(b.y-b.hh),Math.ceil(b.hw*2),Math.ceil(b.hh*2));
    c.fillStyle='#e2e8f0';
    for(const s of this.structs)if(s.kind==='house')c.fillRect(Math.round(s.x)-1,Math.round(s.y)-1,3,3);
    c.fillStyle='#1f4d26';
    for(const o of this.resources)if(o.kind==='tree')c.fillRect(Math.round(o.x),Math.round(o.y),1,1);
    this.minimapCache=cv;
  }

  initFarmPlots(){
    this.farmPlots=[];
    const coords=[
      [41.0,47.0],[42.5,47.0],[44.0,47.0],
      [41.0,48.5],[42.5,48.5],[44.0,48.5],
      [41.0,50.0],[42.5,50.0],[44.0,50.0]
    ];
    const initialStates=[
      {soil:'watered',stage:4,grow:0},
      {soil:'watered',stage:3,grow:4},
      {soil:'watered',stage:2,grow:5},
      {soil:'watered',stage:1,grow:6},
      {soil:'plowed',stage:0,grow:0},
      {soil:'empty',stage:0,grow:0},
      {soil:'watered',stage:4,grow:0},
      {soil:'plowed',stage:0,grow:0},
      {soil:'empty',stage:0,grow:0}
    ];
    coords.forEach(([x,y],i)=>{
      const st=initialStates[i];
      this.farmPlots.push({
        id:i,x,y,
        soil:st.soil,
        stage:st.stage,
        grow:st.grow,
        reach:34
      });
    });
  }

  placeScenery(rng,callbacks){
    this.structs=[];this.deer=[];this.flies=[];
    const add=s=>{
      this.structs.push(s);
      this.decor=this.decor.filter(d=>Math.hypot(d.x-s.x,d.y-s.y)>(s.clear||2));
      return s;
    };

    // 4 Organized Village Cottages surrounding the Central Plaza
    add({kind:'house',x:41.5,y:41.5,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
    add({kind:'house',x:58.5,y:41.5,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
    add({kind:'house',x:41.5,y:57.5,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
    add({kind:'house',x:58.5,y:57.5,still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});

    // Village Perimeter Fences (using STR_005_WOODEN_FENCE_SET / fence_set)
    for(let k=0;k<4;k++){
      add({kind:'fence',x:45.2+k,y:40.8,still:'fence',animSheet:'fence_set',cell:k%2,clear:.6,col:[[0,0,10]]});
      add({kind:'fence',x:45.2+k,y:58.2,still:'fence',animSheet:'fence_set',cell:k%2,clear:.6,col:[[0,0,10]]});
    }

    // Central Campfire Crafting Hub (animated campfire sheet)
    add({kind:'campfire',x:50.0,y:48.2,clear:1.2,col:[[0,0,10]],prompt:'Craft at campfire',reach:48,onUse:callbacks.openCraft});
    this.flies.push({x:51.0,y:47.4});

    // Northern Sacred Grove — Giant World Tree & Ancient Shrine
    add({kind:'world_tree',x:50,y:11.5,still:'tree_ancient',scale:2.35,shadow:135,clear:4.5,col:grid(3,24)});
    add({kind:'shrine',x:50,y:17,still:'shrine',scale:1.45,shadow:62,clear:3.0,col:[[0,0,26]],prompt:'Examine shrine',promptFn:callbacks.shrinePrompt,onUse:callbacks.shrineUse,reach:54,idx:0,
      lines:[
        'The crystal hums beneath the towering World Tree. Ancient roots coil around the stone altar.',
        'Faint emerald sparks drift upward, resonating with the waters of the East and West lakes.',
        'Bring crystals from the southern bank and rare fish from the lakes to awaken the Shrine.'
      ]
    });
    this.flies.push({x:50,y:16},{x:48,y:13},{x:52,y:13});

    // Flanking Guardian Trees
    add({kind:'ancient',x:42,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
    add({kind:'ancient',x:58,y:14.5,still:'tree_ancient',scale:1.25,shadow:74,clear:3,col:[[0,0,18]]});
    add({kind:'ancient',x:16,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});
    add({kind:'ancient',x:84,y:20,still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});

    // Scenic Rock Clusters
    for(let i=0,n=0;i<260&&n<14;i++){
      const x=6+rng()*(MAP-12),y=6+rng()*(MAP-12);
      if(this.clearOf(x,y,3.2)&&this.decor.every(d=>Math.hypot(d.x-x,d.y-y)>2.5)){
        add({kind:'rocks',x,y,still:'rock_cluster',shadow:36,clear:2.5,col:[[0,0,15]],flip:rng()<.5});
        n++;
      }
    }

    // Forest Deer Herds
    const deerHomes=[[36,32],[64,32],[34,74],[66,74],[22,26],[78,26]];
    deerHomes.forEach(([hx,hy],n)=>{
      this.deer.push({x:hx,y:hy,hx,hy,state:'idle',timer:1+rng()*3,tx:hx,ty:hy,flip:false,id:n,rng:randGen(SEED+77+n)});
    });

    const b=this.resources.find(r=>r.kind==='bush');
    if(b)this.flies.push({x:b.x,y:b.y});
  }

  build(callbacks){
    this.world=[];
    this.resources=[];
    this.decor=[];
    this.tileGrid=new Array(MAP*MAP);
    this.waterDepth=new Uint8Array(MAP*MAP);

    // Reset NPC patrol starting points cleanly
    Object.assign(this.femaleNpc,{x:45.2,y:47.2,face:'left',walk:0,running:false,talkTimer:0,wpIdx:0,waitTimer:2.5});
    Object.assign(this.maleNpc,{x:48.2,y:44.0,face:'down',walk:0,running:false,talkTimer:0,wpIdx:0,waitTimer:2.8});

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
        this.world.push(t);
        this.tileGrid[y*MAP+x]=t;
      }
    }

    for(let y=0;y<MAP;y++){
      for(let x=0;x<MAP;x++){
        if(this.tileGrid[y*MAP+x].type!=='water'){this.waterDepth[y*MAP+x]=0;continue;}
        let nearLand=false;
        for(let dy=-1;dy<=1;dy++){
          for(let dx=-1;dx<=1;dx++){
            const nx=x+dx,ny=y+dy;
            if(nx>=0&&ny>=0&&nx<MAP&&ny<MAP&&this.tileGrid[ny*MAP+nx].type!=='water'){
              nearLand=true;break;
            }
          }
          if(nearLand)break;
        }
        this.waterDepth[y*MAP+x]=nearLand?1:2;
      }
    }

    const rng=randGen(SEED),placed=[];
    const farFromAll=(x,y,minD)=>{
      if(reservedAt(x,y))return false;
      if(Math.hypot(x-SPAWN.x,y-SPAWN.y)<4)return false;
      for(const n of this.getNpcs()){
        if(Math.hypot(x-n.x,y-n.y)<3.8)return false;
      }
      for(const p of placed)if(Math.hypot(p.x-x,p.y-y)<minD)return false;
      return true;
    };
    const freeInZone=(xMin,xMax,yMin,yMax,minD=3.6)=>{
      for(let i=0;i<400;i++){
        const x=xMin+Math.floor(rng()*(xMax-xMin));
        const y=yMin+Math.floor(rng()*(yMax-yMin));
        if(!farFromAll(x,y,minD))continue;
        const pt={x,y};placed.push(pt);return pt;
      }
      return null;
    };

    // Northwest & Northeast Timber Groves — Balanced distribution of Small (0), Medium (1), Large (2) Trees
    for(let i=0;i<18;i++){const p=freeInZone(8,38,10,36,4.0);if(p)this.resources.push({...p,kind:'tree',variant:i%3,charges:3,max:3,respawn:0,action:1.5,collider:8});}
    for(let i=0;i<18;i++){const p=freeInZone(62,92,10,38,4.0);if(p)this.resources.push({...p,kind:'tree',variant:(i+1)%3,charges:3,max:3,respawn:0,action:1.5,collider:8});}

    // Southwest & Southeast Stone Quarries
    for(let i=0;i<12;i++){const p=freeInZone(10,40,71,90,3.8);if(p)this.resources.push({...p,kind:'rock',charges:3,max:3,respawn:0,action:2,collider:8});}
    for(let i=0;i<12;i++){const p=freeInZone(60,90,71,90,3.8);if(p)this.resources.push({...p,kind:'rock',charges:3,max:3,respawn:0,action:2,collider:8});}

    // Berry Bushes (Animated bush_sway)
    for(let i=0;i<24;i++){const p=freeInZone(12,88,14,84,3.8);if(p)this.resources.push({...p,kind:'bush',charges:2,max:2,respawn:0,action:1,collider:0});}

    // Perimeter Scenic Trees (Small / Medium / Large Sway Animations)
    for(let i=0;i<30;i++){const p=freeInZone(5,95,6,94,4.4);if(p)this.decor.push({...p,kind:'tree',variant:i%3});}

    // Crystal Ore Veins (South Crystal Bank & Northern Foothills)
    const crystalSpots=[
      [43,72],[57,72],[47,77],[53,79],[37,75],[63,75],
      [39,22],[61,22],[33,18],[67,18]
    ];
    for(const [tx,ty] of crystalSpots){
      if(!reservedAt(tx,ty)){
        this.resources.push({x:tx,y:ty,kind:'crystal',charges:3,max:3,respawn:0,action:3,collider:8});
        this.decor=this.decor.filter(d=>Math.hypot(d.x-tx,d.y-ty)>3.0);
      }
    }

    this.waterTiles=this.world.filter(t=>t.type==='water');
    this.world.sort((a,b)=>(a.x+a.y)-(b.x+b.y));
    this.initFarmPlots();
    this.placeScenery(rng,callbacks);
    this.rebuildSpatialGrids();
    this.buildMinimapCache();
  }

  updatePatrolNpc(n,dt,player){
    if(n.talkTimer>0){
      n.talkTimer=Math.max(0,n.talkTimer-dt);
      n.walk=0;
      const dx=player.x-n.x,dy=player.y-n.y;
      const sx=(dx-dy),sy=(dx+dy);
      if(Math.abs(sy)>Math.abs(sx))n.face=sy<0?'up':'down';
      else n.face=sx<0?'left':'right';
      return;
    }

    if(n.waitTimer>0){
      n.waitTimer-=dt;
      n.walk=0;
      return;
    }

    const wp=n.waypoints[n.wpIdx];
    const dx=wp.x-n.x,dy=wp.y-n.y,dist=Math.hypot(dx,dy);
    if(dist<0.18){
      n.x=wp.x;n.y=wp.y;
      n.walk=0;
      n.waitTimer=2.4+(n.wpIdx%2)*1.1;
      n.wpIdx=(n.wpIdx+1)%n.waypoints.length;
      return;
    }

    const spd=1.35*dt;
    const nx=n.x+(dx/dist)*spd,ny=n.y+(dy/dist)*spd;
    if(distIso({x:nx,y:ny},player)<20){
      n.walk=0;
      return;
    }
    n.x=nx;n.y=ny;
    n.walk+=dt;

    const sx=(dx-dy),sy=(dx+dy);
    if(Math.abs(sy)>Math.abs(sx))n.face=sy<0?'up':'down';
    else n.face=sx<0?'left':'right';
  }

  update(dt,player){
    for(const r of this.resources){
      if(r.charges===0&&r.respawn>0){
        r.respawn-=dt;
        if(r.respawn<=0){r.charges=r.max;r.respawn=0;}
      }
    }
    for(const fp of this.farmPlots){
      if(fp.soil==='watered'&&fp.stage>=1&&fp.stage<4){
        fp.grow+=dt;
        if(fp.grow>=8.0){fp.grow=0;fp.stage++;}
      }
    }
    this.updatePatrolNpc(this.femaleNpc,dt,player);
    this.updatePatrolNpc(this.maleNpc,dt,player);

    for(const d of this.deer){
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
        if(this.blockedAt(nx,ny)||distIso({x:nx,y:ny},player)<22){d.state='idle';d.timer=1.5+d.rng()*2;continue;}
        d.x=nx;d.y=ny;const sx=(dx-dy);if(Math.abs(sx)>.05)d.flip=sx<0;
      }
    }
  }
}

PW.worldMap=new WorldMap();
PW.mapUtils={MAP,SEED,SPAWN,BRIDGES,hash,randGen,iso,distIso,isLakeOrRiver,onBridge,nearBridgeApproach,inWater,reservedAt};
})();