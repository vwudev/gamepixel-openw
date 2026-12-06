(() => {
'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d');
ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
const PW=window.PW,SP=PW.sprites,AS=PW.assets;
const $=id=>document.getElementById(id);
const C={outline:'#1a1c2c',grassLight:'#5fa84a',grass:'#468c3c',grassDark:'#2f6b35',dirt:'#a8774a',dirtDark:'#7a5232',stone:'#9aa0a8',stoneDark:'#686e7a',wood:'#8a5a34',woodDark:'#5c3a22',leaf:'#6bb552',leafDark:'#34763a',skin:'#e8b98a',cloth:'#3b6fc4',clothDark:'#27478a',cream:'#f4f1de'};
const TILE_W=64,TILE_H=32,MAP=24,SEED=1337;
let W=640,H=360,dpr=1,last=0,elapsed=0,fps=0,frames=0,fpsTime=0;
function resize(){const d=Math.min(devicePixelRatio||1,2);canvas.width=Math.floor(innerWidth*d);canvas.height=Math.floor(innerHeight*d);canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';ctx.setTransform(d,0,0,d,0,0);W=innerWidth;H=innerHeight;dpr=d;}
addEventListener('resize',resize);resize();
const iso=(x,y)=>({x:(x-y)*32,y:(x+y)*16});
const hash=(x,y)=>{let n=(x*374761393+y*668265263+SEED*1442695041)|0;n=(n^(n>>>13))*1274126177;return (n^(n>>>16))>>>0;};
let world=[],resources=[],decor=[],npc={x:14,y:14,name:'Elder Moss',lines:[
'Welcome to the Starter Forest, traveler.',
'Chop trees, mine rocks and pick berries. Everything you gather goes into your bag - press I to open it.',
'The World Tree Hub lies beyond these woods, but the road is not open yet. Come back after the next update.'
]};
function randGen(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function cellPos(x,y){return iso(x,y);}
// ---- P3 scenery: structures, wildlife, ambient effects. Added AFTER the P2 resource generation, using the same rng
// stream, so resource positions (and therefore P2 save files) are unchanged.
let structs=[],deer=[],fx=[],flies=[];
const clearOf=(x,y,r,extra)=>{for(const o of resources)if(Math.hypot(o.x-x,o.y-y)<r)return false;for(const s of structs)if(Math.hypot(s.x-x,s.y-y)<(s.clear||2)+r-2)return false;return Math.hypot(x-12,y-12)>=3&&Math.hypot(x-14,y-14)>=3;};
function grid(n,r){const c=[];for(let i=0;i<n;i++)for(let j=0;j<n;j++)c.push([i-(n-1)/2,j-(n-1)/2,r]);return c;}
function placeScenery(rng,used){
 structs=[];deer=[];fx=[];flies=[];
 const add=s=>{structs.push(s);decor=decor.filter(d=>Math.hypot(d.x-s.x,d.y-s.y)>(s.clear||2));return s;};
 const pick=(list,r)=>{for(const [tx,ty] of list)for(let d=0;d<=4;d++)for(let i=-d;i<=d;i++)for(let j=-d;j<=d;j++){if(Math.max(Math.abs(i),Math.abs(j))!==d)continue;const x=tx+i,y=ty+j;if(x>=2&&y>=2&&x<=21&&y<=21&&Math.abs(x-y)>2&&clearOf(x,y,r))return[x,y];}return null;};
 const h=pick([[7,15],[17,7],[7,7],[17,17],[6,11],[18,12]],3);
 if(h){add({kind:'house',x:h[0],y:h[1],still:'house_starter',bias:.9,shadow:78,clear:3.5,col:grid(3,19)});
  const cx=h[0]+3,cy=h[1]+3;
  for(let k=1;k<=4;k++)if(clearOf(cx,cy-k,.6))add({kind:'fence',x:cx,y:cy-k,still:'fence',clear:.6,col:[[0,0,11]]});
  for(let k=1;k<=3;k++)if(clearOf(cx-k,cy,.6))add({kind:'fence',x:cx-k,y:cy,still:'fence',flip:true,clear:.6,col:[[0,0,11]]});
  const f=pick([[h[0]+1.5,h[1]+4.5],[h[0]-4,h[1]+2],[h[0]+4,h[1]-4]],1.5);
  if(f){add({kind:'campfire',x:f[0],y:f[1],clear:1.2,col:[[0,0,10]]});flies.push({x:f[0]+1,y:f[1]-1});}}
 const sh=pick([[18,6],[6,18],[19,19],[5,5],[18,12]],3);
 if(sh){add({kind:'shrine',x:sh[0],y:sh[1],still:'shrine',shadow:44,clear:2.5,col:[[0,0,20]],prompt:'Examine shrine',reach:46,idx:0,
  lines:['The crystal hums softly. Moss has crept over the old steps.','Faint green sparks drift up from the stone, as if the shrine remembers someone.','Nothing happens yet - but the road to the World Tree Hub feels a little closer.']});flies.push({x:sh[0],y:sh[1]});}
 const an=pick([[3,3],[20,3],[3,20],[20,20]],3);
 if(an)add({kind:'ancient',x:an[0],y:an[1],still:'tree_ancient',shadow:64,clear:3,col:[[0,0,18]]});
 for(let i=0,n=0;i<200&&n<5;i++){const x=1.5+rng()*21,y=1.5+rng()*21;if(clearOf(x,y,2.5)&&decor.every(d=>Math.hypot(d.x-x,d.y-y)>1.5)){add({kind:'rocks',x,y,still:'rock_cluster',shadow:36,clear:2,col:[[0,0,15]],flip:rng()<.5});n++;}}
 for(let i=0,n=0;i<200&&n<2;i++){const x=2+rng()*20,y=2+rng()*20;if(clearOf(x,y,2)){const d={x,y,hx:x,hy:y,state:'idle',timer:1+rng()*3,tx:x,ty:y,flip:false,id:n,rng:randGen(SEED+77+n)};deer.push(d);n++;}}
 const b=resources.find(r=>r.kind==='bush');if(b)flies.push({x:b.x,y:b.y});
}
function buildWorld(){
 world=[];resources=[];decor=[];
 for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){const h=hash(x,y);let type=Math.abs(x-y)<=1?'dirt':(h%17===0?'stone':(h%2?'grass':'grass2'));world.push({x,y,type});}
 const rng=randGen(SEED),used=new Set(['12,12','14,14']);let counts={tree:8,rock:6,bush:6,decor:18};
 function free(){for(let i=0;i<300;i++){let x=1+Math.floor(rng()*(MAP-2)),y=1+Math.floor(rng()*(MAP-2)),k=x+','+y;if(used.has(k))continue;if(Math.hypot(x-12,y-12)<3||Math.hypot(x-14,y-14)<3)continue;used.add(k);return{x,y};}return null;}
 for(const [kind,count] of [['tree',8],['rock',6],['bush',6]])for(let i=0;i<count;i++){const p=free();if(p)resources.push({...p,kind,charges:kind==='bush'?2:3,max:kind==='bush'?2:3,respawn:0,action:kind==='tree'?1.5:kind==='rock'?2:1,collider:kind==='tree'?8:kind==='rock'?8:0});}
 for(let i=0;i<11;i++){const p=free();if(p)decor.push({...p,kind:'tree'});}
 world.sort((a,b)=>(a.x+a.y)-(b.x+b.y)); // painter order, computed once
 placeScenery(rng,used);
}
buildWorld();
const player={x:12,y:12,px:0,py:0,face:'down',walk:0,inventory:{},target:null,action:null,dialogue:false};
const cam={x:0,y:0,init:false};
function updateCamera(dt){const t=iso(player.x,player.y);if(!cam.init||Math.hypot(t.x-cam.x,t.y-cam.y)>500){cam.x=t.x;cam.y=t.y;cam.init=true;}else{const k=1-Math.exp(-dt*9);cam.x+=(t.x-cam.x)*k;cam.y+=(t.y-cam.y)*k;}}
function screenPos(x,y){const p=iso(x,y);return{x:W/2+p.x-cam.x,y:H/2+p.y-cam.y+12};}
function poly(points,fill,stroke=C.outline){ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
function tile(t){const p=screenPos(t.x,t.y),x=Math.round(p.x),y=Math.round(p.y);
 const edge=t.x===MAP-1||t.y===MAP-1;
 const ok=edge?SP.still(ctx,'tile_block',x,y):SP.still(ctx,'tile_grass',x,y,{flip:(hash(t.x,t.y)&1)===1});
 if(!ok){poly([[x,y-16],[x+32,y],[x,y+16],[x-32,y]],t.type==='dirt'?C.dirt:C.grass);ctx.fillStyle=t.type==='dirt'?C.dirtDark:C.grassLight;ctx.fillRect(x-16,y-4,3,2);return;}
 if(t.type==='dirt'){ctx.save();ctx.globalAlpha=.72;poly([[x,y-15],[x+30,y],[x,y+15],[x-30,y]],C.dirt,null);ctx.restore();ctx.fillStyle=C.dirtDark;ctx.fillRect(x-1,y+8,3,2);}
}
function pixel(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h);}
function spriteTree(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),base=Math.round(p.y);if(depleted){pixel(cx-5,base-10,5,8,C.wood);pixel(cx,base-10,5,8,C.woodDark);pixel(cx-5,base-12,10,2,C.dirt);return;}
 pixel(cx-3,base-28,3,26,C.wood);pixel(cx,base-28,3,26,C.woodDark);
 for(let yy=-18;yy<=18;yy+=4)for(let xx=-18;xx<=18;xx+=4)if(xx*xx+yy*yy<340){const n=hash(x*9+xx,y*9+yy)%9;pixel(cx+xx,base-48+yy,4,4,n===0?C.leaf:n<3?C.grass:C.leafDark);}
 pixel(cx-19,base-48,4,4,C.outline);pixel(cx+16,base-48,4,4,C.outline);
}
function spriteRock(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);if(depleted){pixel(cx-8,b-5,7,4,C.stoneDark);pixel(cx+2,b-4,6,3,C.stone);}else{pixel(cx-11,b-9,22,9,C.stoneDark);pixel(cx-7,b-13,14,8,C.stone);pixel(cx-6,b-12,7,3,C.cream);}}
function spriteBush(x,y,depleted=false){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y);pixel(cx-11,b-9,22,8,C.leafDark);pixel(cx-6,b-13,13,8,C.leaf);if(!depleted){pixel(cx-5,b-12,2,2,C.cloth);pixel(cx+3,b-9,2,2,C.cloth);pixel(cx,b-15,2,2,C.cloth);}}
function character(x,y,face,walk,main=C.cloth,dark=C.clothDark){const p=screenPos(x,y),cx=Math.round(p.x),b=Math.round(p.y),bob=walk?Math.floor(elapsed*10)%2:0;pixel(cx-4,b-13-bob,3,12,dark);pixel(cx+1,b-13+bob,3,12,dark);pixel(cx-5,b-2,4,2,C.woodDark);pixel(cx+1,b-2,4,2,C.woodDark);pixel(cx-5,b-27-bob,10,13+bob,main);pixel(cx+3,b-27-bob,2,12,dark);pixel(cx-4,b-36-bob,8,9,face==='up'?C.woodDark:C.skin);if(face!=='up'){pixel(cx-4,b-36-bob,8,3,C.woodDark);pixel(cx-2,b-31-bob,1,1,C.outline);pixel(cx+1,b-31-bob,1,1,C.outline);}pixel(cx-7,b-26,2,8,dark);pixel(cx+5,b-26,2,8,dark);}
const ph=(x,y,len)=>(hash(x*7+3,y*13+5)%1000)/1000*len;
function drawTree(x,y,depleted,flip){const p=screenPos(x,y);
 if(depleted){SP.shadow(ctx,p.x,p.y,18);if(!SP.still(ctx,'tree_stump',p.x,p.y))spriteTree(x,y,true);return;}
 SP.shadow(ctx,p.x,p.y,36);
 if(!SP.anim(ctx,'tree_sway',elapsed,p.x,p.y,{phase:ph(x,y,5),flip}))if(!SP.still(ctx,'tree_oak',p.x,p.y,{flip}))spriteTree(x,y,false);}
function drawRock(o){const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?10:22);
 if(!SP.still(ctx,'rock_boulder',p.x,p.y,d?{scale:.45,filter:'brightness(.8)'}:{flip:(hash(o.x,o.y)&1)===1}))spriteRock(o.x,o.y,d);}
function drawBush(o){const p=screenPos(o.x,o.y),d=o.charges===0;SP.shadow(ctx,p.x,p.y,d?18:24);
 if(d){if(!SP.still(ctx,'bush_berry',p.x,p.y,{scale:.85,alpha:.8,filter:'grayscale(.85) brightness(.7)'}))spriteBush(o.x,o.y,true);return;}
 if(!SP.anim(ctx,'bush_sway',elapsed,p.x,p.y,{phase:ph(o.x,o.y,4)}))if(!SP.still(ctx,'bush_berry',p.x,p.y))spriteBush(o.x,o.y,false);}
function setPlayerAnim(){const id=player.dialogue?'player_greeting':player.action?'player_gathering':player.walk>0?(player.sprint?'player_run':'player_walk'):'player_idle';
 if(id!==player.animId){player.animId=id;player.animT0=elapsed;}return id;}
function drawPlayer(){const p=screenPos(player.x,player.y),id=setPlayerAnim();SP.shadow(ctx,p.x,p.y,15);
 if(!SP.anim(ctx,id,elapsed-player.animT0,p.x,p.y,{flip:player.face==='left'})){const sh=SHIRTS[game.profile.shirt]||SHIRTS[0];character(player.x,player.y,player.face,player.walk>0,sh.main,sh.dark);}}
function drawNpc(){const p=screenPos(npc.x,npc.y);SP.shadow(ctx,p.x,p.y,15);if(!SP.anim(ctx,'moss_idle',elapsed,p.x,p.y))character(npc.x,npc.y,'down',false,C.wood,C.woodDark);}
function drawDeer(d){const p=screenPos(d.x,d.y);SP.shadow(ctx,p.x,p.y,16);const id=d.state==='walk'?'deer_walk':'deer_idle';SP.anim(ctx,id,elapsed,p.x,p.y,{phase:d.id*1.7,flip:d.flip});}
function drawStruct(s){const p=screenPos(s.x,s.y);
 if(s.kind==='campfire'){SP.shadow(ctx,p.x,p.y,18);SP.still(ctx,'item_log',p.x-9,p.y+1,{});SP.still(ctx,'item_log',p.x+9,p.y+2,{flip:true});SP.anim(ctx,'campfire',elapsed,p.x,p.y-3);return;}
 if(s.shadow)SP.shadow(ctx,p.x,p.y+2,s.shadow,.22);
 SP.still(ctx,s.still,p.x,p.y,{flip:s.flip});}
function updateDeer(dt){for(const d of deer){d.timer-=dt;
 if(d.state==='idle'){if(d.timer<=0){const r=d.rng,a=r()*6.283,m=1+r()*2.5;d.tx=Math.max(1,Math.min(22,d.hx+Math.cos(a)*m));d.ty=Math.max(1,Math.min(22,d.hy+Math.sin(a)*m));d.state='walk';d.timer=8;}}
 else{const dx=d.tx-d.x,dy=d.ty-d.y,l=Math.hypot(dx,dy);if(l<.1||d.timer<=0){d.state='idle';d.timer=2+d.rng()*4;continue;}
  const sp=0.9*dt,nx=d.x+dx/l*sp,ny=d.y+dy/l*sp;if(blockedAt(nx,ny)||distIso({x:nx,y:ny},player)<22){d.state='idle';d.timer=1.5+d.rng()*2;continue;}
  d.x=nx;d.y=ny;const sx=(dx-dy);if(Math.abs(sx)>.05)d.flip=sx<0;}}}
let vig=null,vigKey='';
function vignette(){const k=W+'x'+H;if(vigKey!==k){vigKey=k;const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.38,W/2,H/2,Math.hypot(W,H)*.56);g.addColorStop(0,'rgba(8,14,20,0)');g.addColorStop(1,'rgba(8,14,20,.45)');vig=g;}ctx.fillStyle=vig;ctx.fillRect(0,0,W,H);}
function draw(){
 ctx.clearRect(0,0,W,H);ctx.fillStyle='#18232b';ctx.fillRect(0,0,W,H);
 for(const t of world){const p=screenPos(t.x,t.y);if(p.x>-60&&p.x<W+60&&p.y>-50&&p.y<H+60)tile(t);}
 const objs=[];
 for(const o of decor)objs.push([o.x+o.y,()=>drawTree(o.x,o.y,false,(hash(o.y,o.x)&1)===1)]);
 for(const o of resources)objs.push([o.x+o.y,o.kind==='tree'?()=>drawTree(o.x,o.y,o.charges===0,(hash(o.y,o.x)&1)===1):o.kind==='rock'?()=>drawRock(o):()=>drawBush(o)]);
 for(const s of structs)objs.push([s.x+s.y+(s.bias||0),()=>drawStruct(s)]);
 for(const d of deer)objs.push([d.x+d.y,()=>drawDeer(d)]);
 objs.push([npc.x+npc.y,drawNpc]);objs.push([player.x+player.y,drawPlayer]);
 objs.sort((a,b)=>a[0]-b[0]);
 for(const o of objs)o[1]();
 // ambient layers: fire glow, fireflies, gather sparks, vignette
 for(const s of structs)if(s.kind==='campfire'){const p=screenPos(s.x,s.y);SP.glow(ctx,p.x,p.y-12,95,.22+.05*Math.sin(elapsed*9));}
 flies.forEach((f,i)=>{const p=screenPos(f.x,f.y);SP.anim(ctx,'fireflies',elapsed,p.x,p.y-26,{phase:i*.37,alpha:.9});});
 for(const f of fx){const p=screenPos(f.x,f.y),k=f.t/.6;SP.still(ctx,'vfx_spark',p.x,p.y-22,{scale:.45+.8*k,alpha:1-k});}
 vignette();
 if(game.started){const pp=screenPos(player.x,player.y);ctx.font='bold 10px ui-monospace,monospace';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle=C.outline;ctx.strokeText(game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);ctx.fillStyle=C.cream;ctx.fillText(game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);ctx.textAlign='left';}
}
const keys=new Set();let touchVec={x:0,y:0},actHeld=false;
addEventListener('keydown',e=>{const k=e.key.toLowerCase(),tag=e.target&&e.target.tagName;if(k==='escape'){if(!e.repeat)toggleMenu();return;}if(tag==='INPUT'||tag==='TEXTAREA'||paused())return;if(['arrowup','arrowdown','arrowleft','arrowright',' ','tab'].includes(k))e.preventDefault();keys.add(k);if(!e.repeat){if(k==='e'||k===' ')interact();if(k==='i'||k==='tab')toggleBag();}});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function moveInput(){let x=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),y=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);if(!x&&!y){x=touchVec.x;y=touchVec.y;}let l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}return{x,y};}
function distIso(a,b){const p=iso(a.x-b.x,a.y-b.y);return Math.hypot(p.x,p.y);}
function nearest(){let list=[...resources.filter(r=>r.charges>0),npc,...structs.filter(s=>s.prompt)];let best=null,d=Infinity;for(const o of list){const dd=distIso(player,o);if(dd<(o.reach||36)&&dd<d){best=o;d=dd;}}return best;}
function promptText(){const t=player.target;if(!t)return '';if(t.prompt)return t.prompt;return t===npc?'Talk':t.kind==='tree'?'Chop tree':t.kind==='rock'?'Mine rock':'Pick berries';}
function interact(){if(paused())return;if(player.dialogue){advanceDialogue();return;}if(player.action)return;const t=player.target||nearest();if(!t)return;if(t===npc){openDialogue();return;}if(t.lines){toast(t.lines[t.idx%t.lines.length],3500);t.idx++;fx.push({x:t.x,y:t.y-1.2,t:0});return;}if(t.charges<=0)return;const label=t.kind==='tree'?'Chopping tree…':t.kind==='rock'?'Mining rock…':'Picking berries…';player.action={target:t,time:0,total:t.action,label};}
function completeAction(a){const t=a.target;if(t.charges<=0)return;t.charges--;const item=t.kind==='tree'?'wood':t.kind==='rock'?'stone':'berries';player.inventory[item]=(player.inventory[item]||0)+1;toast('+1 '+item);if(t.charges===0)t.respawn=RESPAWN[t.kind];game.stats.gathered[item]++;fx.push({x:t.x,y:t.y,t:0});game.changed=true;refreshBag();autosave();}
function update(dt){elapsed+=dt;
 if(!paused()){game.stats.playSeconds+=dt;simulate(dt);updateDeer(dt);for(const f of fx)f.t+=dt;fx=fx.filter(f=>f.t<.6);}
else{$('prompt').style.display='none';$('progressWrap').style.display='none';}
 updateCamera(dt);
 draw();
 frames++;fpsTime+=dt;if(fpsTime>=.5){fps=Math.round(frames/fpsTime);frames=0;fpsTime=0;$('debug').innerHTML=`PIXEL WORLD P3 · STARTER FOREST<br>Tile 64×32 · ${W}×${H} · ${fps} FPS · ${AS.status()}<br>${saveStatus()}`;}
}
function simulate(dt){
 for(const r of resources){if(r.charges===0&&r.respawn>0){r.respawn-=dt;if(r.respawn<=0){r.charges=r.max;r.respawn=0;}}}
 if(!player.dialogue){const v=moveInput();if(player.action&&(Math.abs(v.x)+Math.abs(v.y))>0.05)player.action=null;
 if(player.action){player.action.time+=dt;if(player.action.time>=player.action.total){const a=player.action;player.action=null;completeAction(a);}}
 else if(Math.abs(v.x)+Math.abs(v.y)>0.02){player.sprint=!!keys.has('shift');const speed=96*(player.sprint?1.6:1),sx=v.x*speed*dt,sy=v.y*.5*speed*dt;
  // Screen-space movement (as in the Godot build): convert the screen delta to grid axes.
  let nx=player.x+(sx/32+sy/16)/2,ny=player.y+(sy/16-sx/32)/2;
  nx=Math.max(0.7,Math.min(22.3,nx));ny=Math.max(0.7,Math.min(22.3,ny));
  // Slide along solid objects instead of stopping dead.
  if(blockedAt(nx,ny)){if(!blockedAt(nx,player.y))ny=player.y;else if(!blockedAt(player.x,ny))nx=player.x;else{nx=player.x;ny=player.y;}}
  player.x=nx;player.y=ny;player.walk+=dt;if(v.y<-.05)player.face='up';else if(v.y>.05)player.face='down';else if(v.x<-.05)player.face='left';else if(v.x>.05)player.face='right';
 }else{player.walk=0;player.sprint=false;}
 }
 player.target=nearest();
 const a=player.action;$('prompt').style.display=(a||player.target)&&!player.dialogue?'block':'none';$('prompt').textContent=a?a.label:((isCoarse?'':'[E] ')+promptText());
 $('progressWrap').style.display=a?'block':'none';$('progress').style.width=a?Math.min(100,a.time/a.total*100)+'%':'0%';
}
let bagOpen=false;function toggleBag(){if(paused())return;bagOpen=!bagOpen;$('inventory').style.display=bagOpen?'block':'none';refreshBag();}
const ICON={wood:'item_log',stone:'rock_boulder',berries:'item_berries'};
function refreshBag(){const entries=Object.entries(player.inventory);$('items').innerHTML=entries.length?entries.map(([k,v])=>{const u=AS.still(ICON[k])?AS.url(ICON[k]):'';return `<div class="item">${u?`<img src="${u}" alt="">`:''}<span>${k[0].toUpperCase()+k.slice(1)}</span><b>×${v}</b></div>`;}).join(''):'(empty)';}
let toastTimer;function toast(s,ms=1800,err=false){const e=$('toast');e.textContent=s;e.style.borderColor=err?'#e8806a':'#686e7a';e.style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.style.opacity=0,ms);}
let dialogueIndex=0;function openDialogue(){player.dialogue=true;dialogueIndex=0;$('speaker').textContent=npc.name;{const pu=AS.still('portrait_moss');$('portrait').hidden=!pu;if(pu)$('portrait').src=AS.url('portrait_moss');}$('line').textContent=npc.lines[0];$('dialogue').style.display='block';}
function advanceDialogue(){dialogueIndex++;if(dialogueIndex>=npc.lines.length){player.dialogue=false;$('dialogue').style.display='none';}else $('line').textContent=npc.lines[dialogueIndex];}
const isCoarse=matchMedia('(pointer:coarse)').matches;
const stick=$('stick'),knob=$('knob');let stickPointer=null;
function setStick(e){const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=38,l=Math.hypot(dx,dy),s=l>max?max/l:1;touchVec={x:dx*s/max,y:dy*s/max};knob.style.left=`calc(50% + ${dx*s}px)`;knob.style.top=`calc(50% + ${dy*s}px)`;}
stick.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);setStick(e);});
stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)setStick(e);});
function releaseStick(e){if(e.pointerId===stickPointer){stickPointer=null;touchVec={x:0,y:0};knob.style.left='50%';knob.style.top='50%';}}
stick.addEventListener('pointerup',releaseStick);stick.addEventListener('pointercancel',releaseStick);
$('act').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
$('bag').addEventListener('pointerdown',e=>{e.preventDefault();toggleBag();});
let lastTap=0;canvas.addEventListener('pointerdown',e=>{if(!isCoarse)return;const now=Date.now();if(now-lastTap<280)interact();lastTap=now;});
// ===================== P2: profile, save files, autosave =====================
// Static site => no server authority. Save files are plain JSON with a checksum that only detects
// corruption and casual edits; anyone can recompute it. Never treat a save as trusted.
const SAVE_FORMAT='pixel-world-save',SAVE_VERSION=2,AUTOSAVE_KEY='pixelworld.autosave',SETTINGS_KEY='pixelworld.settings';
const ITEM_IDS=['wood','stone','berries'],RESPAWN={tree:30,rock:40,bush:20};
const SHIRTS=[{name:'Blue',main:C.cloth,dark:C.clothDark},{name:'Green',main:C.grass,dark:C.grassDark},{name:'Gray',main:C.stone,dark:C.stoneDark},{name:'Sand',main:C.dirt,dark:C.dirtDark}];
const FACES=['up','down','left','right'],SPAWN={x:12,y:12};
const NAME_MAX=16,MAX_STACK=999999,MAX_OFFLINE=7*86400,MAX_FILE_BYTES=1e6;
const newStats=()=>({playSeconds:0,gathered:{wood:0,stone:0,berries:0}});
const game={started:false,profile:{name:'Traveler',shirt:0},stats:newStats(),fileSavedAt:0,changed:false,storageOk:true,settings:{autosave:true}};
let menuOpen=false;
function paused(){return !game.started||menuOpen;}
function blockedAt(x,y){for(const o of resources)if(o.kind!=='bush'&&o.charges>0&&distIso({x,y},o)<13)return true;for(const o of decor)if(distIso({x,y},o)<13)return true;for(const s of structs)for(const c of s.col)if(distIso({x,y},{x:s.x+c[0],y:s.y+c[1]})<c[2])return true;return distIso({x,y},npc)<13;}

function checksum(str){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');}
const clampNum=(v,min,max,def)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):def;
const clampInt=(v,min,max,def)=>Math.floor(clampNum(v,min,max,def));
const round2=v=>Math.round(v*100)/100;
function cleanName(v){return String(v==null?'':v).replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,NAME_MAX)||'Traveler';}

function snapshot(){const inv={};for(const id of ITEM_IDS)if(player.inventory[id]>0)inv[id]=player.inventory[id];
 return{game:'pixel-world',version:SAVE_VERSION,savedAt:Date.now(),
  profile:{name:game.profile.name,shirt:game.profile.shirt},
  player:{x:round2(player.x),y:round2(player.y),face:player.face},
  inventory:inv,
  stats:{playSeconds:Math.floor(game.stats.playSeconds),gathered:{...game.stats.gathered}},
  world:{seed:SEED,resources:resources.map(r=>({kind:r.kind,charges:r.charges,respawn:round2(Math.max(0,r.respawn))}))}};}
function pack(data){return JSON.stringify({format:SAVE_FORMAT,checksum:checksum(JSON.stringify(data)),data},null,1);}

const fail=error=>({ok:false,error});
function parseSave(text){
 let o;try{o=JSON.parse(text);}catch(e){return fail('Not a valid save file (could not read it as JSON).');}
 if(!o||o.format!==SAVE_FORMAT||typeof o.data!=='object'||o.data===null)return fail('This is not a Pixel World save file.');
 const d=o.data;
 if(d.game!=='pixel-world'||!Number.isInteger(d.version))return fail('This is not a Pixel World save file.');
 if(d.version>SAVE_VERSION)return fail('This save was made by a newer version of the game. Update the game first.');
 if(d.version<SAVE_VERSION)return fail('This save is from an old version that is no longer supported.');
 if(o.checksum!==checksum(JSON.stringify(d)))return fail('Save file is damaged or was edited (checksum mismatch).');
 return{ok:true,data:sanitize(d)};
}
// Never trust file contents: whitelist, clamp and fall back to safe defaults.
function sanitize(d){
 const pr=d.profile||{},p=d.player||{},st=d.stats||{},g=st.gathered||{},w=d.world||{};
 const inventory={};for(const id of ITEM_IDS){const n=clampInt(d.inventory&&d.inventory[id],0,MAX_STACK,0);if(n>0)inventory[id]=n;}
 const gathered={};for(const id of ITEM_IDS)gathered[id]=clampInt(g[id],0,1e9,0);
 let res=null;
 if(w.seed===SEED&&Array.isArray(w.resources)&&w.resources.length===resources.length){res=[];
  for(let i=0;i<resources.length;i++){const s=w.resources[i],b=resources[i];if(!s||s.kind!==b.kind){res=null;break;}
   const charges=clampInt(s.charges,0,b.max,b.max);let respawn=clampNum(s.respawn,0,RESPAWN[b.kind],0);
   if(charges===0&&respawn<=0)respawn=RESPAWN[b.kind];res.push({charges,respawn:charges===0?respawn:0});}}
 return{savedAt:clampNum(d.savedAt,0,Date.now(),Date.now()),
  profile:{name:cleanName(pr.name),shirt:Number.isInteger(pr.shirt)&&pr.shirt>=0&&pr.shirt<SHIRTS.length?pr.shirt:0},
  player:{x:clampNum(p.x,.7,22.3,SPAWN.x),y:clampNum(p.y,.7,22.3,SPAWN.y),face:FACES.includes(p.face)?p.face:'down'},
  inventory,stats:{playSeconds:clampInt(st.playSeconds,0,1e9,0),gathered},resources:res};
}
// Replaces the whole game state with a sanitized save. Returns {away, regrown} for the welcome message.
function applySave(c){
 buildWorld();cam.init=false;
 game.profile={...c.profile};game.stats={playSeconds:c.stats.playSeconds,gathered:{...c.stats.gathered}};
 for(const k of Object.keys(player.inventory))delete player.inventory[k];Object.assign(player.inventory,c.inventory);
 if(c.resources)c.resources.forEach((s,i)=>{resources[i].charges=s.charges;resources[i].respawn=s.respawn;});
 // Lazy offline update: depleted resources regrow by the real time that passed (capped at 7 days).
 const away=Math.min(MAX_OFFLINE,Math.max(0,(Date.now()-c.savedAt)/1000));let regrown=0;
 for(const r of resources)if(r.charges===0){r.respawn-=away;if(r.respawn<=0){r.charges=r.max;r.respawn=0;regrown++;}}
 let x=c.player.x,y=c.player.y;if(blockedAt(x,y)){x=SPAWN.x;y=SPAWN.y;}
 player.x=x;player.y=y;player.face=c.player.face;player.walk=0;player.action=null;player.dialogue=false;player.target=null;
 $('dialogue').style.display='none';game.changed=false;game.started=true;refreshBag();
 return{away,regrown};
}
function startNew(name,shirt){
 buildWorld();cam.init=false;game.profile={name:cleanName(name),shirt};game.stats=newStats();
 for(const k of Object.keys(player.inventory))delete player.inventory[k];
 Object.assign(player,{x:SPAWN.x,y:SPAWN.y,face:'down',walk:0,action:null,dialogue:false,target:null});
 $('dialogue').style.display='none';game.fileSavedAt=0;game.changed=false;game.started=true;refreshBag();autosave();
}

// ---- browser storage (convenience only; can be cleared by the browser) ----
function readSettings(){try{const s=JSON.parse(localStorage.getItem(SETTINGS_KEY));if(s&&typeof s.autosave==='boolean')game.settings.autosave=s.autosave;}catch(e){}}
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
 if(game.started&&game.changed&&!confirm('Loading this file replaces your current progress, which has changes not saved to a file. Continue?'))return;
 const info=applySave(r.data);closeMenu();$('title').hidden=true;autosave();
 toast(`Loaded ${game.profile.name}`+(info.regrown>0?` · ${info.regrown} resource${info.regrown>1?'s':''} regrew while you were away`:''),3500);
}

// ---- status text / menus ----
function fmtDur(s){s=Math.floor(s);if(s<60)return s+'s';if(s<3600)return Math.floor(s/60)+'m';return Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m';}
function ago(ms){return ms?fmtDur((Date.now()-ms)/1000)+' ago':'never';}
function saveStatus(){return `Autosave ${game.settings.autosave?(game.storageOk?'ON':'ON (browser storage blocked)'):'OFF'} · File save: ${ago(game.fileSavedAt)}${game.changed?' · unsaved progress':''}`;}
function refreshMenu(){$('menuInfo').textContent=`${game.profile.name} · played ${fmtDur(game.stats.playSeconds)}`;$('menuStatus').textContent=saveStatus();$('autosaveChk').checked=game.settings.autosave;}
function openMenu(){if(!game.started||menuOpen)return;menuOpen=true;keys.clear();touchVec={x:0,y:0};player.walk=0;$('menu').hidden=false;refreshMenu();}
function closeMenu(){menuOpen=false;$('menu').hidden=true;}
function toggleMenu(){menuOpen?closeMenu():openMenu();}
function showTitleMain(){const a=loadAutosave();$('titleMain').hidden=false;$('titleCreate').hidden=true;$('btnContinue').hidden=!a;$('continueInfo').hidden=!a;
 if(a)$('continueInfo').textContent=`${a.profile.name} · played ${fmtDur(a.stats.playSeconds)} · saved ${ago(a.savedAt)}`;}
function showTitle(){closeMenu();$('title').hidden=false;showTitleMain();}
let pickShirt=0;
function renderSwatches(){const box=$('swatches');box.innerHTML='';SHIRTS.forEach((s,i)=>{const b=document.createElement('button');b.type='button';b.className='sw'+(i===pickShirt?' sel':'');b.style.background=s.main;b.title=s.name;b.setAttribute('aria-label',s.name);b.addEventListener('click',()=>{pickShirt=i;renderSwatches();});box.appendChild(b);});$('shirtName').textContent=SHIRTS[pickShirt].name;}
function beginCreate(){if(loadAutosave()&&!confirm('Starting a new game overwrites the autosave in this browser. Download a save file first if you want to keep it. Continue?'))return;
 $('titleMain').hidden=true;$('titleCreate').hidden=false;pickShirt=0;renderSwatches();$('nameIn').value='';$('nameIn').focus();}
function finishCreate(){startNew($('nameIn').value,pickShirt);$('title').hidden=true;toast(`Welcome, ${game.profile.name}`);}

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
$('autosaveChk').addEventListener('change',e=>{game.settings.autosave=e.target.checked;writeSettings();if(e.target.checked)autosave();refreshMenu();});
$('fileIn').addEventListener('change',e=>{importFile(e.target.files[0]);e.target.value='';});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();importFile(e.dataTransfer&&e.dataTransfer.files[0]);});
document.addEventListener('click',e=>{if(e.target.tagName==='BUTTON')e.target.blur();}); // keep game keys working after a click
setInterval(autosave,15000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave();});
addEventListener('pagehide',autosave);
readSettings();showTitleMain();
if(new URLSearchParams(location.search).has('test'))window.__pixelWorld={game,player,checksum,pack,snapshot,parseSave,autosave,SEED,get resources(){return resources;},teleport(x,y){player.x=x;player.y=y;},blockedAt,PW,cam,get structs(){return structs;},get deer(){return deer;},get fx(){return fx;}};

function loop(t){const dt=Math.min((t-last)/1000||0,0.05);last=t;update(dt);requestAnimationFrame(loop);}
AS.start();
requestAnimationFrame(loop);
})();
