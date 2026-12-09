/* Pixel World P9 - authored world map (150x150, fixed layout).
   Pure data/generation, no rendering and no gameplay logic. game.js consumes PW.worldmap.
   Every placement is either hand-authored here or produced by a seeded sampler with fixed seed,
   so the map is identical on every load, in every save and on every device. */
(function(){
'use strict';
const PW=window.PW=window.PW||{};
const MAP=150,SEED=1337;

// ---------------------------------------------------------------- landmarks
const SPAWN={x:75,y:79};
const NPC={x:79,y:73.6};            // Elder Moss, beside the hub campfire
const ANGLER={x:40.6,y:73.4};       // Angler Finn, on the Mirror Lake shore
const SHRINE={x:75,y:17},WORLD_TREE={x:75,y:11.5};
const HUB={x:75,y:76};

// ---------------------------------------------------------------- noise / rng
const h2=(ix,iy,s)=>{let n=(ix*374761393+iy*668265263+s*1442695041)|0;n=(n^(n>>>13))*1274126177;return((n^(n>>>16))>>>0)/4294967296;};
function vnoise(x,y,s){
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  const a=h2(ix,iy,s),b=h2(ix+1,iy,s),c=h2(ix,iy+1,s),d=h2(ix+1,iy+1,s);
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}
function rngOf(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

// ---------------------------------------------------------------- water
// Lakes are slightly irregular ellipses; the river is a polyline with a gently varying width.
const LAKES=[
  {id:'mirror',  name:'Mirror Lake',     x:22, y:76, rx:13,  ry:15,  w1:.07,p1:.6, w2:.04,p2:1.9},
  {id:'sunburst',name:'Sunburst Lake',   x:108,y:46, rx:12,  ry:9,   w1:.08,p1:2.2,w2:.05,p2:.4},
  {id:'dragon',  name:'Dragonmere',      x:131,y:124,rx:14,  ry:11,  w1:.06,p1:1.1,w2:.04,p2:3.0},
  {id:'fern',    name:'Fern Pond',       x:38, y:33, rx:5.5, ry:4.2, w1:.10,p1:.3, w2:.05,p2:1.2},
  {id:'moon',    name:'Moonpond',        x:30, y:130,rx:8,   ry:6,   w1:.09,p1:1.7,w2:.04,p2:.8}
];
const RIVER={name:'Silverrun',pts:[[31,88],[37,95],[46,99.5],[57,101],[67,100.5],[83,100.5],[93,100],[103,101],[111,104.5],[118,110],[123,116]],hw:1.7};
const BRIDGES=[{x:75,y:100.5,hw:1.75,hh:3.4,dir:'ns'}];

function lakeHit(l,x,y){
  const dx=(x-l.x)/l.rx,dy=(y-l.y)/l.ry,a=Math.atan2(dy,dx);
  const lim=1+l.w1*Math.sin(3*a+l.p1)+l.w2*Math.sin(5*a+l.p2);
  return dx*dx+dy*dy<=lim*lim;
}
function distSeg(px,py,ax,ay,bx,by){
  const vx=bx-ax,vy=by-ay,t=clamp(((px-ax)*vx+(py-ay)*vy)/(vx*vx+vy*vy||1),0,1);
  return Math.hypot(px-(ax+vx*t),py-(ay+vy*t));
}
function riverHit(x,y){
  const P=RIVER.pts;
  for(let i=0;i<P.length-1;i++){
    if(distSeg(x,y,P[i][0],P[i][1],P[i+1][0],P[i+1][1])<=RIVER.hw+0.35*Math.sin(x*.21)+0.25*Math.sin(y*.37+1))return true;
  }
  return false;
}
function onBridge(x,y){
  for(const b of BRIDGES)if(Math.abs(x-b.x)<=b.hw&&Math.abs(y-b.y)<=b.hh)return b;
  return null;
}
const nearBridgeApproach=(x,y)=>BRIDGES.some(b=>Math.abs(x-b.x)<=b.hw+2.4&&Math.abs(y-b.y)<=b.hh+2.4);

const water=new Uint8Array(MAP*MAP);
for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){
  let w=riverHit(x,y);
  if(!w)for(const l of LAKES)if(lakeHit(l,x,y)){w=true;break;}
  water[y*MAP+x]=w?1:0;
}
const isWater=(x,y)=>{
  const ix=Math.round(x),iy=Math.round(y);
  return ix>=0&&iy>=0&&ix<MAP&&iy<MAP&&water[iy*MAP+ix]===1;
};

// ---------------------------------------------------------------- roads, plazas, fields, plateau
// roads: axis-aligned [x0,y0,x1,y1,halfWidth]; halfWidth 1 = 3 tiles wide, 0.5 = 1 tile trail
const ROADS=[
  [75,26,75,134,1],            // Great North-South road: Shrine - Hearthvale - bridge - Riverside
  [39,76,140,76,1],            // Great East-West road: Mirror Lake - Hearthvale - Sunfield
  [75,30,106,30,1],[106,30,106,26,1],     // Highland road to the mining camp
  [48,118,114,118,1],          // Riverside road to the Dragonmere dock
  [40,76,40,44,.5],[40,44,29,44,.5],      // Woodcutter's trail to the lumber camp
  [48,118,48,128,.5],                     // meadow trail
  // house paths (door to the nearest main road)
  [62,67,62,76,.5],[88,67,88,76,.5],[62,85,62,76,.5],[88,85,88,76,.5],
  [63,114,63,118,.5],[87,114,87,118,.5],[63,122,63,118,.5],[87,122,87,118,.5],
  [127,69,127,76,.5],[141,69,141,76,.5],[127,83,127,76,.5],[141,83,141,76,.5]
];
// plazas: [cx,cy,halfSize]
const PLAZAS=[[75,76,6],[75,118,5],[134,76,4],[106,26,3],[38,76,2],[112,118,2],[29,43,3]];
const COURTS=[{x:75,y:16,r:6.3}];            // shrine courtyard
// fenced farmland: gate faces the road
const FIELDS=[
  {x0:92, y0:62,x1:104,y1:72,gate:'s',crops:3},{x0:107,y0:62,x1:119,y1:72,gate:'s',crops:3},
  {x0:92, y0:80,x1:104,y1:90,gate:'n',crops:3},{x0:107,y0:80,x1:119,y1:90,gate:'n',crops:0},
  {x0:46, y0:122,x1:58,y1:134,gate:'n',crops:3},{x0:92,y0:122,x1:104,y1:134,gate:'n',crops:3}
];
const PLATEAU={x:124,y:24,rx:20,ry:14};      // Stonehold quarry floor
const inPlateau=(x,y)=>{const dx=(x-PLATEAU.x)/PLATEAU.rx,dy=(y-PLATEAU.y)/PLATEAU.ry;return dx*dx+dy*dy<=1;};

const T_GRASS=0,T_DIRT=1,T_FIELD=2,T_ROCK=3,T_SAND=4;
const type=new Uint8Array(MAP*MAP);
function segHit(x,y,s){
  const lx=Math.min(s[0],s[2]),hx=Math.max(s[0],s[2]),ly=Math.min(s[1],s[3]),hy=Math.max(s[1],s[3]),hw=s[4];
  return x>=lx-hw&&x<=hx+hw&&y>=ly-hw&&y<=hy+hw;
}
for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){
  const i=y*MAP+x;let t=T_GRASS;
  if(inPlateau(x,y))t=T_ROCK;
  if(FIELDS.some(f=>x>=f.x0&&x<=f.x1&&y>=f.y0&&y<=f.y1))t=T_FIELD;
  if(ROADS.some(r=>segHit(x,y,r))||PLAZAS.some(p=>Math.abs(x-p[0])<=p[2]&&Math.abs(y-p[1])<=p[2])||
     COURTS.some(c=>Math.hypot(x-c.x,y-c.y)<=c.r)||onBridge(x,y))t=T_DIRT;
  type[i]=t;
}
// sandy shores: land within 1-2 tiles of water, ragged edge
for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){
  const i=y*MAP+x;
  if(water[i]||type[i]!==T_GRASS)continue;
  let d=9;
  for(let dy=-2;dy<=2&&d>1;dy++)for(let dx=-2;dx<=2;dx++){
    const nx=x+dx,ny=y+dy;
    if(nx>=0&&ny>=0&&nx<MAP&&ny<MAP&&water[ny*MAP+nx]){d=Math.min(d,Math.max(Math.abs(dx),Math.abs(dy)));}
  }
  if(d===1||(d===2&&h2(x,y,SEED+5)<.45))type[i]=T_SAND;
}
const TYPE_NAME=['grass','dirt','field','rockfloor','sand'];
function terrainAt(x,y){
  if(x<0||y<0||x>=MAP||y>=MAP)return'grass';
  const i=y*MAP+x;
  return water[i]?'water':TYPE_NAME[type[i]];
}

// ---------------------------------------------------------------- authored structures
const HOUSES=[
  // Hearthvale (hub): four corner houses facing the plaza
  [62,64],[88,64],[62,88],[88,88],
  // Riverside Hamlet
  [63,111],[87,111],[63,125],[87,125],
  // Sunfield farmhouses
  [127,65],[141,65],[127,87],[141,87]
];
const CAMPFIRES=[[75,74],[29,42],[106,24.5],[75,116.5],[134,74.5]];
const ANCIENTS=[[67,14.5,1.25],[83,14.5,1.25],[48,22,1],[102,12,1],[20,100,1],[100,140,1],[140,100,1]];
const PROPS=[ // lumber camp, mining camp, docks
  ['tree_stump',25,45,1],['tree_stump',33,46,1],['tree_stump',26,39,1],['tree_stump',32,39.5,1],
  ['item_log',31,44.5,1],['item_log',26.5,43,1],['chest',32,41,1],
  ['chest',109,27,1],['item_log',103,28,1],['item_log',109,23,1],
  ['chest',37.5,78.6,1],['item_log',111,120.6,1]
];

// ---------------------------------------------------------------- reservation mask (nothing random may land here)
const resv=new Uint8Array(MAP*MAP);
function stamp(cx,cy,r){
  for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(MAP-1,Math.ceil(cy+r));y++)
    for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(MAP-1,Math.ceil(cx+r));x++)
      if(Math.hypot(x-cx,y-cy)<=r)resv[y*MAP+x]=1;
}
for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){
  const i=y*MAP+x;
  if(water[i]){stamp(x,y,1.2);}
  else if(type[i]===T_DIRT){stamp(x,y,1.6);}
  else if(type[i]===T_FIELD){stamp(x,y,1.2);}
}
for(const h of HOUSES)stamp(h[0],h[1],4.6);
for(const c of CAMPFIRES)stamp(c[0],c[1],3);
for(const a of ANCIENTS)stamp(a[0],a[1],3.6);
stamp(WORLD_TREE.x,WORLD_TREE.y,6);stamp(SHRINE.x,SHRINE.y,5);
stamp(ANGLER.x,ANGLER.y,2.5);stamp(NPC.x,NPC.y,2.5);stamp(SPAWN.x,SPAWN.y,3.5);
for(const p of PROPS)stamp(p[1],p[2],2);
for(const b of BRIDGES)for(let y=Math.floor(b.y-b.hh-3);y<=Math.ceil(b.y+b.hh+3);y++)for(let x=Math.floor(b.x-b.hw-3);x<=Math.ceil(b.x+b.hw+3);x++)resv[y*MAP+x]=1;
const reserved=(x,y)=>{const ix=Math.round(x),iy=Math.round(y);return ix<0||iy<0||ix>=MAP||iy>=MAP||resv[iy*MAP+ix]===1;};

// ---------------------------------------------------------------- seeded sampler (fixed seed => fixed map)
function sampler(seed){
  const rng=rngOf(seed),cell=6,grid=new Map(),pts=[];
  const key=(x,y)=>Math.floor(x/cell)+','+Math.floor(y/cell);
  const near=(x,y,d)=>{
    const cx=Math.floor(x/cell),cy=Math.floor(y/cell),k=Math.ceil(d/cell);
    for(let j=-k;j<=k;j++)for(let i=-k;i<=k;i++){
      const a=grid.get((cx+i)+','+(cy+j));
      if(a)for(const p of a)if(Math.hypot(p.x-x,p.y-y)<d)return true;
    }
    return false;
  };
  return{rng,pts,
    add(x,y){const p={x,y};pts.push(p);const k=key(x,y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(p);return p;},
    near,
    // dart throwing inside the box [x0,x1]x[y0,y1]; weight(x,y) in 0..1 shapes density
    fill(x0,x1,y0,y1,n,minD,weight,extra){
      const out=[];
      for(let t=0;t<n*70&&out.length<n;t++){
        const x=Math.round(x0+rng()*(x1-x0)),y=Math.round(y0+rng()*(y1-y0));
        if(x<2||y<2||x>MAP-3||y>MAP-3||water[y*MAP+x]||reserved(x,y))continue;
        if(extra&&!extra(x,y))continue;
        const w=weight?weight(x,y):1;
        if(rng()>w||near(x,y,minD))continue;
        out.push(this.add(x,y));
      }
      return out;
    }};
}
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};

// ---------------------------------------------------------------- layout (structures, resources, decor, deer, fish spots)
function layout(){
  const S=sampler(SEED+11),out={structs:[],resources:[],decor:[],deer:[],flies:[],fishSpots:{west:[],east:[]},botSpawns:[]};
  const st=(o)=>out.structs.push(o);

  // --- settlements
  for(const [x,y] of HOUSES)st({kind:'house',x,y});
  for(const [x,y] of CAMPFIRES)st({kind:'campfire',x,y});
  st({kind:'world_tree',x:WORLD_TREE.x,y:WORLD_TREE.y});
  st({kind:'shrine',x:SHRINE.x,y:SHRINE.y});
  for(const [x,y,sc] of ANCIENTS)st({kind:'ancient',x,y,scale:sc});
  for(const [still,x,y] of PROPS)st({kind:'prop',still,x,y});
  // plaza garden fences (gaps left for the main roads)
  for(const yy of [68.5,83.5]){
    for(let x=69;x<=81;x++)if(Math.abs(x-75)>2)st({kind:'fence',x:x+.5,y:yy});
  }
  // farm fences (perimeter, one gate gap on the road side)
  for(const f of FIELDS){
    const gx=(f.x0+f.x1)>>1;
    const gate=(x,y)=>(f.gate==='s'&&y===f.y1&&Math.abs(x-gx)<=1)||(f.gate==='n'&&y===f.y0&&Math.abs(x-gx)<=1);
    for(let x=f.x0;x<=f.x1;x++)for(const y of [f.y0,f.y1])if(!gate(x,y))st({kind:'fence',x:x+.5,y:y+.5});
    for(let y=f.y0+1;y<f.y1;y++)for(const x of [f.x0,f.x1])st({kind:'fence',x:x+.5,y:y+.5,flip:true});
  }
  // crops (harvestable berries) in staggered rows
  for(const f of FIELDS){
    if(!f.crops)continue;
    for(let j=0,y=f.y0+2;y<=f.y1-2;y+=f.crops,j++)for(let i=0,x=f.x0+2;x<=f.x1-2;x+=f.crops,i++){
      if((i+j)%2===0)out.resources.push({x,y,kind:'bush'});
    }
  }
  // --- avenue trees: tidy rows along the main roads
  const avenue=(vert,c,a0,a1,step,off)=>{
    for(let a=a0;a<=a1;a+=step){
      for(const sg of [-1,1]){
        const x=Math.round(vert?c+sg*off:a),y=Math.round(vert?a:c+sg*off);
        if(x<2||y<2||x>MAP-3||y>MAP-3||water[y*MAP+x]||type[y*MAP+x]!==T_GRASS)continue;
        if(Math.hypot(x-HUB.x,y-HUB.y)<10||S.near(x,y,3)||inPlateau(x,y))continue;
        out.decor.push(S.add(x,y));
      }
    }
  };
  avenue(true,75,34,62,6,3.6);avenue(true,75,90,95,6,3.6);avenue(true,75,106,113,6,3.6);
  avenue(false,76,46,66,6,3.6);avenue(false,76,84,90,6,3.6);
  avenue(false,118,52,68,6,3.4);avenue(false,118,82,98,6,3.4);

  // --- forests, meadows, border belt (seeded, shaped by noise so that clearings look natural)
  const edgeD=(x,y)=>Math.min(x,y,MAP-1-x,MAP-1-y);
  const nwWoods=(x,y)=>{
    if(x<6||x>56||y<6||y>60)return 0;
    const e=Math.min(smooth(6,13,x),smooth(6,13,y),1-smooth(48,56,x),1-smooth(52,60,y));
    const n=vnoise(x*.085,y*.085,SEED+3);
    if(Math.hypot(x-29,y-42)<7.5)return 0;           // lumber camp clearing
    return clamp(e*(.1+1.35*n)*.95,0,.95);
  };
  const forestTrees=S.fill(5,57,5,61,240,3.2,nwWoods);
  const belt=S.fill(0,MAP-1,0,MAP-1,260,2.7,(x,y)=>edgeD(x,y)<7?.95:0);
  const swMeadow=S.fill(6,56,100,146,30,6,(x,y)=>.35*vnoise(x*.06,y*.06,SEED+9));
  const seTrees=S.fill(96,146,98,146,26,6,(x,y)=>.32*vnoise(x*.06,y*.06,SEED+13)+(edgeD(x,y)<12?.2:0));
  const neTrees=S.fill(58,146,6,38,38,5.5,(x,y)=>(inPlateau(x,y)?0:.38*vnoise(x*.07,y*.07,SEED+17)));
  const midTrees=S.fill(40,115,34,62,24,6,(x,y)=>.32*vnoise(x*.07,y*.07,SEED+19));
  const windbreak=[];
  for(let x=92;x<=120;x+=5){for(const y of [59,93]){if(!reserved(x,y)&&!water[y*MAP+x]&&!S.near(x,y,3)){windbreak.push(S.add(x,y));}}}
  // harvestable share: roughly every third woodland tree, every fourth elsewhere (decor otherwise)
  const mark=(arr,every,phase)=>arr.forEach((p,i)=>{if((i+phase)%every===0)out.resources.push({x:p.x,y:p.y,kind:'tree'});else out.decor.push(p);});
  mark(forestTrees,3,0);mark(swMeadow,2,1);mark(seTrees,4,2);mark(neTrees,3,1);mark(midTrees,3,0);
  for(const p of belt)out.decor.push(p);for(const p of windbreak)out.decor.push(p);

  // --- stone & crystal
  const rocks=S.fill(PLATEAU.x-19,PLATEAU.x+19,PLATEAU.y-13,PLATEAU.y+13,30,3.6,(x,y)=>inPlateau(x,y)?1:0,(x,y)=>inPlateau(x,y));
  for(const p of rocks)out.resources.push({x:p.x,y:p.y,kind:'rock'});
  const quartz=S.fill(PLATEAU.x-17,PLATEAU.x+17,PLATEAU.y-11,PLATEAU.y+11,8,8.5,(x,y)=>inPlateau(x,y)?1:0,(x,y)=>inPlateau(x,y));
  for(const p of quartz)out.resources.push({x:p.x,y:p.y,kind:'crystal'});
  const lowRocks=S.fill(6,144,100,146,16,8,(x,y)=>.5*vnoise(x*.08,y*.08,SEED+23),(x,y)=>!inPlateau(x,y));
  for(const p of lowRocks)out.resources.push({x:p.x,y:p.y,kind:'rock'});
  // southern crystal bank and shrine crystals (quest items)
  [[57,105],[65,107.5],[85,107],[93,105],[48,106],[61,22],[89,22]].forEach(([x,y])=>{S.add(x,y);out.resources.push({x,y,kind:'crystal'});});
  // decorative rock clusters
  const clusters=S.fill(4,146,4,146,34,7,(x,y)=>.45*vnoise(x*.09,y*.09,SEED+29)+(inPlateau(x,y)?.25:0),(x,y)=>edgeD(x,y)>8);
  clusters.forEach((p,i)=>out.structs.push({kind:'rocks',x:p.x,y:p.y,flip:i%2===0}));

  // --- berries along trails and meadows
  const bushes=S.fill(36,112,34,64,12,3.6,()=>.5)
    .concat(S.fill(8,56,100,144,10,3.6,()=>.5)).concat(S.fill(6,56,8,60,14,3.6,(x,y)=>nwWoods(x,y)>0?.35:0));
  for(const p of bushes)out.resources.push({x:p.x,y:p.y,kind:"bush"});

  // --- wildlife and ambience
  [[32,22],[46,50],[16,38],[22,112],[42,138],[104,134],[140,96],[100,32],[88,128]].forEach(([x,y],i)=>out.deer.push({x,y,id:i}));
  out.flies.push({x:76,y:73},{x:75,y:15},{x:73,y:12},{x:77,y:12},{x:30,y:41},{x:108,y:23.5},{x:75,y:117},{x:134,y:73.5},{x:40,y:36},{x:31,y:128});

  // --- bot anchor points
  out.botSpawns=[[71.5,79.5,'west'],[78.5,79.5,'east'],[71.5,73,'west'],[79.5,71.5,'east'],[75,81.5,'west'],[68.5,76,'east']]
    .map(([x,y,lake])=>({x,y,lake}));
  // fishing spots: scan from the lake centre to the shore so they always sit on real shoreline
  const spot=(lake,cy,dir,bank)=>{
    const L=LAKES.find(l=>l.id===lake);let x=Math.round(L.x);
    while(x>0&&x<MAP-1&&water[Math.round(cy)*MAP+x])x+=dir;
    // x is the first land tile in direction dir; last water tile is x-dir
    const lastWater=x-dir;
    return{x:x+dir*bank,y:cy,wx:lastWater-dir*0.4,wy:cy,face:dir>0?'left':'right'};
  };
  out.fishSpots.west=[spot('mirror',74,1,1.4),spot('mirror',78,1,1.4)];
  out.fishSpots.east=[spot('sunburst',44,-1,1.4),spot('sunburst',48,-1,1.4)];
  return out;
}

// ---------------------------------------------------------------- zone names
function zoneLabel(x,y){
  if(Math.abs(x-75)<=16&&y<=29)return'World Tree & Shrine';
  if(inPlateau(x,y)||(x>=100&&y<=38&&x<=146))return'Stonehold Quarry';
  if(x>=104&&y>=100)return'Dragonmere Shore';
  if(Math.abs(x-HUB.x)<=19&&Math.abs(y-HUB.y)<=15)return'Hearthvale Village';
  if(x<=38&&y>=60&&y<=92)return'Mirror Lake';
  if(x>=90&&x<=146&&y>=56&&y<=96)return'Sunfield Farmlands';
  if(y>=96&&y<=105&&x>=28&&x<=124)return'Silverrun River';
  if(x>=52&&x<=100&&y>=105)return'Riverside Hamlet';
  if(x<52&&y>=96)return'Moonpond Meadows';
  if(x<=60&&y<=62)return'Whispering Woods';
  if(x>=90&&y<=56)return'Sunburst Lake';
  return'Hearthvale Plains';
}

PW.worldmap={MAP,SEED,SPAWN,NPC,ANGLER,SHRINE,WORLD_TREE,HUB,LAKES,RIVER,BRIDGES,FIELDS,PLATEAU,
  isWater,onBridge,nearBridgeApproach,terrainAt,reserved,layout,zoneLabel,inPlateau};
})();
