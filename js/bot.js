/* Pixel World P08 — Autonomous Player-Bots & Party Companion Module (js/bot.js)
   Spawns self-named AI adventurers that navigate roads and bridges, gather wood/stone/berries/crystals,
   fish at the twin lakes, pray at the Northern Shrine, and accompany the player into 50x50 dungeons. */
(function(){
'use strict';
const PW=window.PW=window.PW||{};

const NAME_PREFIXES=[
  'Kael','Lyra','Rowan','Talia','Bram','Sora','Milo','Pippa','Orion','Wren',
  'Cedric','Nova','Finn','Iris','Jasper','Hazel','Leo','Mira','Theo','Freya',
  'Ash','Nora','Jude','Cora','Finnick','Sylvi','Drake','Anya','Corin','Vesper'
];
const NAME_SUFFIXES=[
  '','','','_Fox','Mist','Leaf','Vale','Wood','Brook','Stone',
  'Star','Wind','Oak','fin','walker','7','99','_GG','Craft','Light'
];

const SHIRT_ACCENTS=[
  {name:'Blue',main:'#3b6fc4',dark:'#27478a',badge:'#60a5fa'},
  {name:'Green',main:'#468c3c',dark:'#2f6b35',badge:'#4ade80'},
  {name:'Crimson',main:'#c2413b',dark:'#882924',badge:'#f87171'},
  {name:'Amber',main:'#c4832b',dark:'#8a5617',badge:'#fbbf24'},
  {name:'Teal',main:'#2b8a8a',dark:'#1b5c5c',badge:'#2dd4bf'},
  {name:'Violet',main:'#7c4dff',dark:'#512da8',badge:'#c084fc'}
];

const BOT_COUNT=6;

function seededRng(seed){
  let a=seed>>>0;
  return()=>{
    a=(a+0x6D2B79F5)|0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return((t^(t>>>14))>>>0)/4294967296;
  };
}

class BotManager{
  constructor(){
    this.bots=[];
    this.seedCounter=9001;
    this.companionId=null;
  }

  getCompanion(){
    if(this.companionId===null)return null;
    return this.bots.find(b=>b.id===this.companionId)||null;
  }

  inviteCompanion(id){
    const bot=this.bots.find(b=>b.id===id);
    if(!bot)return false;
    this.companionId=id;
    bot.waypoints=[];
    bot.state='FOLLOW';
    bot.status='Party Companion';
    this.say(bot,'Joined your party! Lead the way!',3.0);
    return true;
  }

  dismissCompanion(){
    const bot=this.getCompanion();
    if(bot){
      this.say(bot,'Heading back to explore solo!',2.5);
      bot.state='THINK';
      bot.stateTimer=0.5;
    }
    this.companionId=null;
  }

  generateUniqueName(rng,taken){
    for(let attempt=0;attempt<60;attempt++){
      const p=NAME_PREFIXES[Math.floor(rng()*NAME_PREFIXES.length)];
      const s=NAME_SUFFIXES[Math.floor(rng()*NAME_SUFFIXES.length)];
      const candidate=(p+s).slice(0,14);
      if(!taken.has(candidate.toLowerCase())){
        taken.add(candidate.toLowerCase());
        return candidate;
      }
    }
    const fallback='Traveler_'+(taken.size+1);
    taken.add(fallback.toLowerCase());
    return fallback;
  }

  reset(playerName){
    const api=PW.worldApi;
    if(!api)return;
    this.companionId=null;
    const rng=seededRng(this.seedCounter++);
    const taken=new Set();
    if(playerName)taken.add(String(playerName).trim().toLowerCase());

    const spawnSpots=(api.botSpawns&&api.botSpawns.length)?api.botSpawns:[{x:api.SPAWN.x,y:api.SPAWN.y+2,lake:'west'}];

    this.bots=[];
    for(let i=0;i<BOT_COUNT;i++){
      const spot=spawnSpots[i%spawnSpots.length];
      const name=this.generateUniqueName(rng,taken);
      const shirtIdx=i%SHIRT_ACCENTS.length;
      const startStage=i%3;
      this.bots.push({
        id:i,
        name,
        shirt:SHIRT_ACCENTS[shirtIdx],
        x:spot.x,
        y:spot.y,
        face:'down',
        walk:0,
        wphase:rng()*4,
        animId:'player_idle',
        animT0:0,
        preferredLake:spot.lake,
        questStage:startStage,
        inv:{wood:startStage>=2?3:0,stone:2,berries:startStage>=2?2:0,crystal:0,fish:0},
        tools:{axe:startStage>=2,pick:startStage>=2,rod:startStage>=4},
        state:'THINK',
        stateTimer:0.3+rng()*1.2,
        actionDur:1.5,
        actionKind:null,
        targetObj:null,
        waypoints:[],
        bubble:'',
        bubbleTimer:0,
        status:'Idle',
        stuckTimer:0,
        lastX:spot.x,
        lastY:spot.y,
        fishState:'NONE',
        fishTimer:0,
        fishTarget:null,
        rng
      });
    }
  }

  say(bot,text,dur=2.6){
    bot.bubble=text;
    bot.bubbleTimer=dur;
  }

  // Walkability grid (1 tile cells), built once from the game's own collision test.
  walkGrid(){
    const api=PW.worldApi,N=api.MAP;
    if(this._wg&&this._wgN===N)return this._wg;
    const g=new Uint8Array(N*N);
    const ok=(x,y)=>!api.blockedAt(x,y);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const cx=x+.5,cy=y+.5;
      g[y*N+x]=(ok(cx,cy)&&ok(cx+.3,cy)&&ok(cx-.3,cy)&&ok(cx,cy+.3)&&ok(cx,cy-.3))?1:0;
    }
    this._wg=g;this._wgN=N;return g;
  }

  snapWalkable(g,N,x,y){
    const gx=Math.max(0,Math.min(N-1,Math.floor(x))),gy=Math.max(0,Math.min(N-1,Math.floor(y)));
    if(g[gy*N+gx])return[gx,gy];
    for(let r=1;r<=8;r++){
      let best=null,bd=1e9;
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
        if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
        const nx=gx+dx,ny=gy+dy;
        if(nx<0||ny<0||nx>=N||ny>=N||!g[ny*N+nx])continue;
        const d=Math.hypot(nx+.5-x,ny+.5-y);if(d<bd){bd=d;best=[nx,ny];}
      }
      if(best)return best;
    }
    return null;
  }

  lineClear(x0,y0,x1,y1){
    const api=PW.worldApi,d=Math.hypot(x1-x0,y1-y0),n=Math.max(1,Math.ceil(d/0.35));
    for(let i=1;i<n;i++){
      const t=i/n,x=x0+(x1-x0)*t,y=y0+(y1-y0)*t;
      if(api.blockedAt(x,y)||api.blockedAt(x+.25,y)||api.blockedAt(x-.25,y)||api.blockedAt(x,y+.25)||api.blockedAt(x,y-.25))return false;
    }
    return true;
  }

  planRoute(bot,tx,ty){
    const api=PW.worldApi,N=api.MAP,g=this.walkGrid();
    const s=this.snapWalkable(g,N,bot.x,bot.y),e=this.snapWalkable(g,N,tx,ty);
    if(!s||!e){bot.waypoints=[{x:tx,y:ty}];return;}
    // A* with 8-neighbour moves, octile heuristic
    const si=s[1]*N+s[0],ei=e[1]*N+e[0];
    const gs=new Float32Array(N*N).fill(1e9),from=new Int32Array(N*N).fill(-1),closed=new Uint8Array(N*N);
    const heap=[[0,si]];gs[si]=0;
    const hf=(x,y)=>{const dx=Math.abs(x-e[0]),dy=Math.abs(y-e[1]);return Math.max(dx,dy)+.414*Math.min(dx,dy);};
    const push=(it)=>{heap.push(it);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){let l=2*i+1,r=l+1,m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
    let found=false,guard=0;
    while(heap.length&&guard++<60000){
      const [,ci]=pop();if(closed[ci])continue;closed[ci]=1;
      if(ci===ei){found=true;break;}
      const cx=ci%N,cy=(ci/N)|0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;
        const nx=cx+dx,ny=cy+dy;
        if(nx<0||ny<0||nx>=N||ny>=N)continue;
        const ni=ny*N+nx;if(!g[ni]||closed[ni])continue;
        if(dx&&dy&&(!g[cy*N+nx]||!g[ny*N+cx]))continue;
        const ng=gs[ci]+(dx&&dy?1.414:1);
        if(ng<gs[ni]){gs[ni]=ng;from[ni]=ci;push([ng+hf(nx,ny),ni]);}
      }
    }
    if(!found){bot.waypoints=[{x:tx,y:ty}];return;}
    const cells=[];for(let i=ei;i!==-1;i=from[i])cells.push({x:(i%N)+.5,y:((i/N)|0)+.5});
    cells.reverse();
    // string pulling: keep only corners that are needed
    const pts=[];let ax=bot.x,ay=bot.y,k=0;
    while(k<cells.length){
      let far=k;
      for(let j=cells.length-1;j>k;j--){if(this.lineClear(ax,ay,cells[j].x,cells[j].y)){far=j;break;}}
      pts.push(cells[far]);ax=cells[far].x;ay=cells[far].y;k=far+1;
    }
    pts.push({x:tx,y:ty});
    bot.waypoints=pts;
  }

  findNearestResource(bot,kind){
    const api=PW.worldApi;
    if(!api||!api.resources)return null;
    let best=null,bestD=Infinity;
    for(const r of api.resources){
      if(r.kind!==kind||r.charges<=0)continue;
      const d=Math.hypot(r.x-bot.x,r.y-bot.y);
      if(d<bestD){bestD=d;best=r;}
    }
    return best;
  }

  pickNextObjective(bot){
    const api=PW.worldApi;
    if(!api)return;

    if(bot.questStage===0){
      bot.status='Seeking Elder Moss';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x+1.3,api.npc.y+0.8);
      bot.state='MOVE';
      return;
    }

    if(bot.questStage===1){
      if(bot.inv.wood<3){
        const tree=this.findNearestResource(bot,'tree');
        if(tree){
          bot.status='Chopping Oak';
          bot.targetObj=tree;
          this.planRoute(bot,tree.x,tree.y+1.1);
          bot.state='MOVE';
          return;
        }
      }
      if(bot.inv.berries<2){
        const bush=this.findNearestResource(bot,'bush');
        if(bush){
          bot.status='Picking Berries';
          bot.targetObj=bush;
          this.planRoute(bot,bush.x,bush.y+1.0);
          bot.state='MOVE';
          return;
        }
      }
      bot.status='Turning in Quest';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x+1.3,api.npc.y+0.8);
      bot.state='MOVE';
      return;
    }

    if(bot.questStage===2){
      if(bot.inv.crystal<2){
        const cry=this.findNearestResource(bot,'crystal');
        if(cry){
          bot.status='Mining Crystal';
          bot.targetObj=cry;
          this.planRoute(bot,cry.x,cry.y+1.1);
          bot.state='MOVE';
          return;
        }
      }
      bot.status='To Northern Shrine';
      bot.targetObj={kind:'shrine',x:api.SHRINE.x,y:api.SHRINE.y+1};
      this.planRoute(bot,api.SHRINE.x+(bot.id%2===0?-1.5:1.5),api.SHRINE.y+2.6);
      bot.state='MOVE';
      return;
    }

    if(bot.questStage===3){
      bot.status='Reporting to Elder';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x-1.2,api.npc.y+1.0);
      bot.state='MOVE';
      return;
    }

    const doFish=bot.questStage===4||bot.rng()<0.55;
    if(doFish){
      const spots=(api.fishSpots&&api.fishSpots[bot.preferredLake==='west'?'west':'east'])||[];
      if(!spots.length){bot.state='THINK';bot.stateTimer=1.5;return;}
      const sp=spots[bot.id%spots.length];
      bot.status='Lake Fishing';
      bot.targetObj={kind:'fish_spot',wx:sp.wx,wy:sp.wy,face:sp.face};
      this.planRoute(bot,sp.x,sp.y);
      bot.state='MOVE';
      return;
    }

    const kinds=['tree','rock','bush'];
    const k=kinds[Math.floor(bot.rng()*kinds.length)];
    const res=this.findNearestResource(bot,k);
    if(res){
      bot.status=k==='tree'?'Gathering Wood':k==='rock'?'Mining Stone':'Foraging Berries';
      bot.targetObj=res;
      this.planRoute(bot,res.x,res.y+1.1);
      bot.state='MOVE';
    }else{
      bot.state='THINK';
      bot.stateTimer=1.5;
    }
  }

  onArrive(bot){
    const api=PW.worldApi;
    const t=bot.targetObj;
    bot.walk=0;

    if(!t){bot.state='THINK';bot.stateTimer=0.8;return;}

    if(t===api.npc){
      bot.face='up';
      bot.state='CHAT';
      bot.stateTimer=2.0;
      if(bot.questStage===0){
        bot.questStage=1;
        this.say(bot,'Got my quest from Elder Moss!');
      }else if(bot.questStage===1&&bot.inv.wood>=3&&bot.inv.berries>=2){
        bot.inv.wood-=3;bot.inv.berries-=2;
        bot.tools.axe=true;bot.tools.pick=true;
        bot.questStage=2;
        this.say(bot,'Tools crafted! Off to Crystal Bank!');
      }else if(bot.questStage===3){
        bot.tools.rod=true;
        bot.questStage=4;
        this.say(bot,'Shrine blessed! Time to fish!');
      }else{
        this.say(bot,'Greetings, Elder Moss!');
      }
      return;
    }

    if(t.kind==='shrine'){
      bot.face='up';
      bot.state='CHAT';
      bot.stateTimer=2.2;
      if(bot.inv.crystal>=2)bot.inv.crystal-=2;
      bot.questStage=3;
      api.fx.push({x:api.SHRINE.x,y:api.SHRINE.y+.2,t:0,big:true});
      this.say(bot,'Offered crystals at the Shrine!');
      return;
    }

    if(t.kind==='fish_spot'){
      bot.face=t.face||'right';
      bot.state='FISHING';
      bot.fishState='CAST';
      bot.fishTimer=2.5+bot.rng()*2.5;
      bot.fishTarget={x:t.wx,y:t.wy};
      bot.status='Fishing…';
      this.say(bot,'Casting line…',1.6);
      return;
    }

    if(t.charges>0){
      bot.state='ACTION';
      bot.actionKind=t.kind;
      bot.stateTimer=0;
      bot.actionDur=t.kind==='tree'?1.4:t.kind==='rock'?1.8:t.kind==='crystal'?2.2:1.0;
      const dx=((t.x-t.y)-(bot.x-bot.y))*32;
      bot.face=dx<0?'left':'right';
    }else{
      bot.state='THINK';
      bot.stateTimer=0.6;
    }
  }

  update(dt){
    const api=PW.worldApi;
    if(!api)return;
    const pl=api.getPlayer();
    const inDungeon=PW.dungeon&&PW.dungeon.active;

    for(const bot of this.bots){
      if(bot.bubbleTimer>0){
        bot.bubbleTimer=Math.max(0,bot.bubbleTimer-dt);
        if(bot.bubbleTimer===0)bot.bubble='';
      }

      // Party Companion Mode (follows Player across Open World and inside 50x50 Dungeons)
      if(bot.id===this.companionId&&pl){
        bot.status=inDungeon?'Dungeon Ally':'Party Companion';
        bot.atkCd=Math.max(0,(bot.atkCd||0)-dt);

        if(inDungeon&&PW.dungeon.DungeonEnemy){
          const enemy=PW.dungeon.DungeonEnemy.findNearestEnemy(bot.x,bot.y,3.2);
          if(enemy){
            const d=Math.hypot(enemy.x-bot.x,enemy.y-bot.y);
            if(d>1.0){
              const sp=3.1*dt,nx=bot.x+((enemy.x-bot.x)/d)*sp,ny=bot.y+((enemy.y-bot.y)/d)*sp;
              if(!PW.dungeon.DungeonManager.blockedAt(nx,ny)){bot.x=nx;bot.y=ny;bot.walk+=dt;bot.wphase+=dt;}
            }else if(bot.atkCd<=0){
              bot.atkCd=1.1;
              PW.dungeon.DungeonEnemy.damageEnemy(enemy,14,bot.x,bot.y);
              this.say(bot,'Take that!',1.1);
            }
            continue;
          }
        }

        const dx=pl.x-bot.x,dy=pl.y-bot.y,dist=Math.hypot(dx,dy);
        if(dist>12){
          bot.x=pl.x;bot.y=pl.y;bot.walk=0;
        }else if(dist>1.6){
          const sp=3.35*dt;
          let nx=bot.x+(dx/dist)*sp,ny=bot.y+(dy/dist)*sp;
          const isBlocked=inDungeon?PW.dungeon.DungeonManager.blockedAt(nx,ny):api.blockedAt(nx,ny);
          if(!isBlocked){
            bot.x=nx;bot.y=ny;bot.walk+=dt;bot.wphase+=dt;
            const sx=(dx-dy),sy=(dx+dy);
            if(Math.abs(sy)>Math.abs(sx))bot.face=sy<0?'up':'down';
            else bot.face=sx<0?'left':'right';
          }
        }else{
          bot.walk=0;
        }
        continue;
      }

      if(inDungeon)continue;

      if(bot.state==='THINK'){
        bot.walk=0;
        bot.stateTimer-=dt;
        if(bot.stateTimer<=0)this.pickNextObjective(bot);
        continue;
      }

      if(bot.state==='CHAT'){
        bot.walk=0;
        bot.stateTimer-=dt;
        if(bot.stateTimer<=0){
          bot.state='THINK';
          bot.stateTimer=0.5+bot.rng()*0.8;
        }
        continue;
      }

      if(bot.state==='ACTION'){
        bot.walk=0;
        bot.stateTimer+=dt;
        if(bot.stateTimer>=bot.actionDur){
          const t=bot.targetObj;
          if(t&&t.charges>0){
            t.charges--;
            if(t.charges===0)t.respawn=t.kind==='tree'?30:t.kind==='rock'?40:t.kind==='crystal'?60:20;
            const itemMap={tree:'wood',rock:'stone',bush:'berries',crystal:'crystal'};
            const got=itemMap[t.kind]||'wood';
            bot.inv[got]=(bot.inv[got]||0)+1;
            api.fx.push({x:t.x,y:t.y,t:0});
            this.say(bot,`+1 ${got}`,1.6);
          }
          bot.actionKind=null;
          bot.state='THINK';
          bot.stateTimer=0.4+bot.rng()*0.6;
        }
        continue;
      }

      if(bot.state==='FISHING'){
        bot.walk=0;
        bot.fishTimer-=dt;
        if(bot.fishState==='CAST'&&bot.fishTimer<=1.0){
          bot.fishState='BITE';
          this.say(bot,'! Fish on!',1.1);
        }else if(bot.fishTimer<=0){
          const pool=api.FISH_TABLE;
          const pick=pool[Math.floor(bot.rng()*pool.length)];
          bot.inv.fish=(bot.inv.fish||0)+1;
          if(bot.questStage===4&&bot.inv.fish>=3)bot.questStage=5;
          api.fx.push({x:bot.fishTarget.x,y:bot.fishTarget.y,t:0,big:pick.rarity!=='common'});
          this.say(bot,`Caught ${pick.icon} ${pick.name}!`,2.4);
          bot.fishState='NONE';
          bot.state='THINK';
          bot.stateTimer=1.2+bot.rng()*1.5;
        }
        continue;
      }

      if(bot.state==='MOVE'){
        const wp=bot.waypoints[0];
        if(!wp){this.onArrive(bot);continue;}
        const dx=wp.x-bot.x,dy=wp.y-bot.y,dist=Math.hypot(dx,dy);
        if(dist<0.38){
          bot.waypoints.shift();
          if(bot.waypoints.length===0)this.onArrive(bot);
          continue;
        }

        const speed=2.65*dt;
        let nx=bot.x+(dx/dist)*speed;
        let ny=bot.y+(dy/dist)*speed;

        if(pl&&Math.hypot(nx-pl.x,ny-pl.y)<1.05){
          nx=bot.x-(dy/dist)*speed*0.8;
          ny=bot.y+(dx/dist)*speed*0.8;
        }

        if(api.blockedAt(nx,ny)){
          if(!api.blockedAt(nx,bot.y))ny=bot.y;
          else if(!api.blockedAt(bot.x,ny))nx=bot.x;
          else{
            const px=bot.x-(dy/dist)*speed;
            const py=bot.y+(dx/dist)*speed;
            if(!api.blockedAt(px,py)){nx=px;ny=py;}
            else{nx=bot.x;ny=bot.y;}
          }
        }

        bot.x=Math.max(1.2,Math.min(api.MAP-2.2,nx));
        bot.y=Math.max(1.2,Math.min(api.MAP-2.2,ny));
        bot.walk+=dt;
        bot.wphase+=dt;

        const sx=(dx-dy),sy=(dx+dy);
        if(Math.abs(sy)>Math.abs(sx))bot.face=sy<0?'up':'down';
        else bot.face=sx<0?'left':'right';

        bot.stuckTimer+=dt;
        if(bot.stuckTimer>=1.2){
          if(Math.hypot(bot.x-bot.lastX,bot.y-bot.lastY)<0.22){
            bot.waypoints=[];
            bot.state='THINK';
            bot.stateTimer=0.4;
          }
          bot.lastX=bot.x;bot.lastY=bot.y;bot.stuckTimer=0;
        }
      }
    }
  }

  drawBot(ctx,bot){
    const api=PW.worldApi,SP=PW.sprites,AS=PW.assets;
    if(!api||!SP)return;
    const p=api.screenPos(bot.x,bot.y);
    const elapsed=api.elapsed;

    SP.shadow(ctx,p.x,p.y,15);

    let id='player_idle',flip=bot.face==='left',vert=false;
    if(bot.state==='CHAT')id='player_greeting';
    else if(bot.state==='ACTION'){
      const map={tree:'player_chop',rock:'player_mine',crystal:'player_mine',bush:'player_gathering'};
      const cand=map[bot.actionKind]||'player_gathering';
      id=AS&&AS.anim(cand)?cand:'player_gathering';
    }else if(bot.walk>0){
      const vid=bot.face==='up'?'player_walk_up':'player_walk_down';
      if((bot.face==='up'||bot.face==='down')&&AS&&AS.anim(vid)){id=vid;vert=true;flip=false;}
      else id='player_walk';
    }

    if(id!==bot.animId){bot.animId=id;bot.animT0=elapsed;}
    const t=vert?bot.wphase:elapsed-bot.animT0;

    if(!SP.anim(ctx,id,t,p.x,p.y,{flip})){
      const cx=Math.round(p.x),b=Math.round(p.y),bob=bot.walk>0?Math.floor(elapsed*10)%2:0;
      ctx.fillStyle=bot.shirt.dark;
      ctx.fillRect(cx-4,b-13-bob,3,12);ctx.fillRect(cx+1,b-13+bob,3,12);
      ctx.fillStyle=bot.shirt.main;
      ctx.fillRect(cx-5,b-27-bob,10,13+bob);
      ctx.fillStyle='#e8b98a';
      ctx.fillRect(cx-4,b-36-bob,8,9);
    }

    if(bot.state==='FISHING'&&bot.fishTarget){
      const bp=api.screenPos(bot.fishTarget.x,bot.fishTarget.y);
      const sx=p.x+(bot.face==='left'?-11:11),sy=p.y-26;
      ctx.save();
      ctx.strokeStyle='rgba(244,241,222,0.8)';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(sx,sy);
      ctx.quadraticCurveTo((sx+bp.x)*0.5,Math.max(sy,bp.y)+5,bp.x,bp.y);
      ctx.stroke();
      ctx.fillStyle=bot.fishState==='BITE'?'#fbbf24':'#ef4444';
      ctx.beginPath();ctx.arc(bp.x,bp.y+Math.sin(elapsed*5)*1.5,3,0,Math.PI*2);ctx.fill();
      ctx.restore();
    }

    const nx=Math.round(p.x),ny=Math.round(p.y)-68;
    ctx.font='bold 9px ui-monospace,monospace';
    ctx.textAlign='center';
    ctx.lineWidth=3;
    ctx.strokeStyle='#121621';
    const label=`${bot.name} · Q${bot.questStage}`;
    ctx.strokeText(label,nx,ny);
    ctx.fillStyle=bot.shirt.badge;
    ctx.fillText(label,nx,ny);

    if(bot.bubble){
      const by=ny-13;
      const w=ctx.measureText(bot.bubble).width+10;
      ctx.fillStyle='rgba(18,22,33,0.88)';
      ctx.fillRect(nx-w/2,by-10,w,13);
      ctx.strokeStyle=bot.shirt.badge;
      ctx.lineWidth=1;
      ctx.strokeRect(nx-w/2,by-10,w,13);
      ctx.fillStyle='#f4f1de';
      ctx.fillText(bot.bubble,nx,by);
    }
    ctx.textAlign='left';
  }

  drawMinimap(mc){
    for(const bot of this.bots){
      mc.fillStyle=bot.shirt.badge;
      mc.fillRect(Math.round(bot.x)-1,Math.round(bot.y)-1,2,2);
    }
  }
}

PW.bots=new BotManager();
})();