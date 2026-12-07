/* Pixel World P07 — Autonomous Player-Bots Module (js/bot.js)
   Spawns self-named AI adventurers that navigate roads and bridges, gather wood/stone/berries/crystals,
   fish at the twin lakes, pray at the Northern Shrine, and progress through quests autonomously. */
(function(){
'use strict';
const PW=window.PW=window.PW||{};

// Curated name generator pools so every bot creates a distinct, natural pixel-RPG adventurer name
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
    this.panelOpen=false;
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
    const rng=seededRng(this.seedCounter++);
    const taken=new Set();
    if(playerName)taken.add(String(playerName).trim().toLowerCase());

    // Distributed starting anchors across village & roads
    const spawnSpots=[
      {x:46.5,y:52.0,lake:'west'},
      {x:53.5,y:52.0,lake:'east'},
      {x:49.0,y:45.5,lake:'west'},
      {x:51.5,y:55.5,lake:'east'},
      {x:37.0,y:50.0,lake:'west'},
      {x:63.0,y:50.0,lake:'east'}
    ];

    this.bots=[];
    for(let i=0;i<BOT_COUNT;i++){
      const spot=spawnSpots[i%spawnSpots.length];
      const name=this.generateUniqueName(rng,taken);
      const shirtIdx=i%SHIRT_ACCENTS.length;
      const startStage=i%3; // Stagger initial quest stages so bots immediately populate all world activities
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
        questStage:startStage, // 0: Talk Elder, 1: Gather Wood/Berries, 2: Mine Crystals & Shrine, 3: Report Elder, 4: Lake Fishing, 5: Free Roam
        inv:{wood:startStage>=2?3:0,stone:2,berries:startStage>=2?2:0,crystal:0,fish:0},
        tools:{axe:startStage>=2,pick:startStage>=2,rod:startStage>=4},
        state:'THINK', // THINK | MOVE | ACTION | FISHING | CHAT
        stateTimer:0.3+rng()*1.2,
        actionDur:1.5,
        actionKind:null,
        targetPos:null,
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

  // Compute safe bridge-routed waypoints so bots never get stuck across rivers or lake channels
  planRoute(bot,tx,ty){
    const pts=[];
    let cx=bot.x,cy=bot.y;

    // 1. Check West Lake Causeway (x ~ 30.5, y = 50)
    if((cx<29.0&&tx>32.5)||(cx>32.5&&tx<29.0)){
      if(cx<29.0){pts.push({x:26.5,y:50.0},{x:34.5,y:50.0});cx=34.5;cy=50.0;}
      else{pts.push({x:34.5,y:50.0},{x:26.5,y:50.0});cx=26.5;cy=50.0;}
    }

    // 2. Check East Lake Causeway (x ~ 69.5, y = 50)
    if((cx<67.5&&tx>71.5)||(cx>71.5&&tx<67.5)){
      if(cx<67.5){pts.push({x:65.5,y:50.0},{x:73.5,y:50.0});cx=73.5;cy=50.0;}
      else{pts.push({x:73.5,y:50.0},{x:65.5,y:50.0});cx=65.5;cy=50.0;}
    }

    // 3. Check Northeast Brook Bridge (x ~ 74.0, y = 33.0)
    if(cy<44&&ty<44&&((cx<72.0&&tx>76.0)||(cx>76.0&&tx<72.0))){
      if(cx<72.0){pts.push({x:70.5,y:33.0},{x:77.5,y:33.0});cx=77.5;cy=33.0;}
      else{pts.push({x:77.5,y:33.0},{x:70.5,y:33.0});cx=70.5;cy=33.0;}
    }

    // 4. Check South Main River Bridge (x = 50.0, y = 66.0)
    if((cy<64.2&&ty>67.8)||(cy>67.8&&ty<64.2)){
      if(cy<64.2){pts.push({x:50.0,y:62.2},{x:50.0,y:69.8});cx=50.0;cy=69.8;}
      else{pts.push({x:50.0,y:69.8},{x:50.0,y:62.2});cx=50.0;cy=62.2;}
    }

    pts.push({x:tx,y:ty});
    bot.waypoints=pts;
  }

  findNearestResource(bot,kind){
    const api=PW.worldApi;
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

    // Stage 0: Visit Elder Moss in Central Village
    if(bot.questStage===0){
      bot.status='Seeking Elder Moss';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x+1.3,api.npc.y+0.8);
      bot.state='MOVE';
      return;
    }

    // Stage 1: Gather 3 Wood + 2 Berries for Elder Moss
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
      // Turn in supplies to Elder Moss
      bot.status='Turning in Quest';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x+1.3,api.npc.y+0.8);
      bot.state='MOVE';
      return;
    }

    // Stage 2: Cross South Bridge to mine 2 Crystals, then offer at Northern Shrine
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
      bot.targetObj={kind:'shrine',x:50,y:18};
      this.planRoute(bot,50+(bot.id%2===0?-1.5:1.5),19.2);
      bot.state='MOVE';
      return;
    }

    // Stage 3: Report Shrine awakening back to Elder Moss
    if(bot.questStage===3){
      bot.status='Reporting to Elder';
      bot.targetObj=api.npc;
      this.planRoute(bot,api.npc.x-1.2,api.npc.y+1.0);
      bot.state='MOVE';
      return;
    }

    // Stage 4 & 5: Go Fish at Twin Lakes or Gather/Explore
    const doFish=bot.questStage===4||bot.rng()<0.55;
    if(doFish){
      const spots=bot.preferredLake==='west'
        ?[{x:26.5,y:48.5,wx:24.5,wy:48.5,face:'left'},{x:26.5,y:51.5,wx:24.5,wy:51.5,face:'left'}]
        :[{x:73.5,y:48.5,wx:75.5,wy:48.5,face:'right'},{x:73.5,y:51.5,wx:75.5,wy:51.5,face:'right'}];
      const sp=spots[bot.id%spots.length];
      bot.status='Lake Fishing';
      bot.targetObj={kind:'fish_spot',wx:sp.wx,wy:sp.wy,face:sp.face};
      this.planRoute(bot,sp.x,sp.y);
      bot.state='MOVE';
      return;
    }

    // Secondary gathering/patrol activity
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
      api.fx.push({x:50,y:17.2,t:0,big:true});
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

    // Resource node (tree, rock, bush, crystal)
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

    for(const bot of this.bots){
      if(bot.bubbleTimer>0){
        bot.bubbleTimer=Math.max(0,bot.bubbleTimer-dt);
        if(bot.bubbleTimer===0)bot.bubble='';
      }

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

        // Avoid walking through the human player
        if(pl&&Math.hypot(nx-pl.x,ny-pl.y)<1.05){
          nx=bot.x-(dy/dist)*speed*0.8;
          ny=bot.y+(dx/dist)*speed*0.8;
        }

        if(api.blockedAt(nx,ny)){
          if(!api.blockedAt(nx,bot.y))ny=bot.y;
          else if(!api.blockedAt(bot.x,ny))nx=bot.x;
          else{
            // Sidestep perpendicular to clear corner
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

        // Screen-space facing direction
        const sx=(dx-dy),sy=(dx+dy);
        if(Math.abs(sy)>Math.abs(sx))bot.face=sy<0?'up':'down';
        else bot.face=sx<0?'left':'right';

        // Stuck recovery check every 1.2s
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

    SP.shadow(ctx,p.x,p.y,14);

    // Choose matching sprite animation state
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
      // Fallback pixel character in bot's custom shirt color
      const cx=Math.round(p.x),b=Math.round(p.y),bob=bot.walk>0?Math.floor(elapsed*10)%2:0;
      ctx.fillStyle=bot.shirt.dark;
      ctx.fillRect(cx-4,b-13-bob,3,12);ctx.fillRect(cx+1,b-13+bob,3,12);
      ctx.fillStyle=bot.shirt.main;
      ctx.fillRect(cx-5,b-27-bob,10,13+bob);
      ctx.fillStyle='#e8b98a';
      ctx.fillRect(cx-4,b-36-bob,8,9);
    }

    // Fishing rod line when bot is fishing at the lake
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

    // Overhead Adventurer Nameplate + Quest Stage Tag
    const nx=Math.round(p.x),ny=Math.round(p.y)-68;
    ctx.font='bold 9px ui-monospace,monospace';
    ctx.textAlign='center';
    ctx.lineWidth=3;
    ctx.strokeStyle='#121621';
    const label=`${bot.name} · Q${bot.questStage}`;
    ctx.strokeText(label,nx,ny);
    ctx.fillStyle=bot.shirt.badge;
    ctx.fillText(label,nx,ny);

    // Speech / Action Bubble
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