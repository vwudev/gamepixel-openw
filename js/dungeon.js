/* Pixel World P08 — Random Gate & Procedural 50x50 Dungeon Engine (js/dungeon.js)
   Modules:
   1. GateManager      - Random valid Overworld gate spawning (EASY / NORMAL / HARD / BRUTAL) & return handling
   2. DungeonGenerator - Seeded 50x50 procedural maze (rooms, corridors, junctions, dead ends, BFS-verified)
   3. MazeRenderer     - Isometric 2:1 (64x32) viewport-culled dungeon renderer & dynamic lantern lighting
   4. TrapSystem       - Spike Trap, Arrow Trap, Pressure Plate, Locked Door, Hidden Passage
   5. DungeonLoot      - Difficulty & seed-scaled Chests (chest.png) and Rare Resource Nodes
   6. DungeonEnemy     - Lv.1-999 enemies & bosses (Bat, Slime, Goblin, Cave Wolf, Elite/Nightmare Bosses)
   7. DungeonManager   - Teleport lifecycle, combat bridge, minimap rendering & save serialization */
(function(){
'use strict';
const PW=window.PW=window.PW||{};

const DIFFICULTIES={
  EASY:{
    id:'EASY',label:'Easy',color:'#4ade80',border:'#166534',glow:'rgba(74,222,128,0.45)',
    lvMin:1,lvMax:45,enemyMult:1.0,enemyCount:10,chestCount:4,nodeCount:4,lootMult:1
  },
  NORMAL:{
    id:'NORMAL',label:'Normal',color:'#38bdf8',border:'#075985',glow:'rgba(56,189,248,0.45)',
    lvMin:50,lvMax:220,enemyMult:2.1,enemyCount:14,chestCount:5,nodeCount:6,lootMult:2
  },
  HARD:{
    id:'HARD',label:'Hard',color:'#f59e0b',border:'#92400e',glow:'rgba(245,158,11,0.50)',
    lvMin:250,lvMax:620,enemyMult:4.0,enemyCount:18,chestCount:6,nodeCount:8,lootMult:3
  },
  BRUTAL:{
    id:'BRUTAL',label:'Brutal',color:'#ef4444',border:'#991b1b',glow:'rgba(239,68,68,0.55)',
    lvMin:650,lvMax:999,enemyMult:7.2,enemyCount:22,chestCount:8,nodeCount:10,lootMult:4
  }
};
const DIFF_ORDER=['EASY','NORMAL','HARD','BRUTAL'];

function mulberry32(seed){
  let a=seed>>>0;
  return function(){
    a=(a+0x6D2B79F5)|0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return((t^(t>>>14))>>>0)/4294967296;
  };
}

// ============================================================================
// 1. GATE MANAGER (Open World Gate Spawning, Rendering & Interaction)
// ============================================================================
const GateManager={
  gates:[],
  nextId:1,

  reset(seed=2026){
    this.gates=[];
    this.nextId=1;
    const rng=mulberry32(seed);
    for(const diffKey of DIFF_ORDER){
      this.spawnRandomGate(diffKey,rng);
    }
    for(let i=0;i<2;i++){
      const dk=DIFF_ORDER[Math.floor(rng()*DIFF_ORDER.length)];
      this.spawnRandomGate(dk,rng);
    }
  },

  isValidOverworldSpot(x,y){
    const api=PW.worldApi;
    if(!api)return false;
    if(x<8||y<8||x>api.MAP-9||y>api.MAP-9)return false;
    if(api.inWater(x,y)||api.onBridge(x,y)||api.blockedAt(x,y))return false;
    if(Math.hypot(x-api.SPAWN.x,y-api.SPAWN.y)<9)return false;
    if(Math.hypot(x-50,y-15)<9)return false;
    if(Math.hypot(x-api.npc.x,y-api.npc.y)<7)return false;
    if(Math.hypot(x-api.anglerNpc.x,y-api.anglerNpc.y)<7)return false;
    for(const g of this.gates){
      if(Math.hypot(g.x-x,g.y-y)<14)return false;
    }
    return true;
  },

  spawnRandomGate(diffKey,rng=Math.random){
    const api=PW.worldApi;
    if(!api)return null;
    const cfg=DIFFICULTIES[diffKey]||DIFFICULTIES.EASY;
    for(let attempt=0;attempt<350;attempt++){
      const x=10+Math.floor(rng()*(api.MAP-20));
      const y=10+Math.floor(rng()*(api.MAP-20));
      if(!this.isValidOverworldSpot(x,y))continue;
      const gateSeed=((Math.floor(rng()*0x7fffffff))^(x*73856093)^(y*19349663))>>>0;
      const gate={
        id:this.nextId++,
        x:x+0.5,
        y:y+0.5,
        difficulty:cfg.id,
        seed:gateSeed,
        cleared:false,
        reach:44
      };
      this.gates.push(gate);
      return gate;
    }
    return null;
  },

  findNearestGate(px,py,maxIsoDist=46){
    const api=PW.worldApi;
    if(!api)return null;
    let best=null,bestD=Infinity;
    for(const g of this.gates){
      const d=api.distIso({x:px,y:py},g);
      if(d<=maxIsoDist&&d<bestD){best=g;bestD=d;}
    }
    return best;
  },

  drawGate(ctx,g,elapsed){
    const api=PW.worldApi;
    if(!api)return;
    const cfg=DIFFICULTIES[g.difficulty]||DIFFICULTIES.EASY;
    const p=api.screenPos(g.x,g.y);
    if(p.x<-120||p.x>api.W+120||p.y<-120||p.y>api.H+120)return;

    const cx=Math.round(p.x),by=Math.round(p.y);
    ctx.save();

    const pulse=0.85+0.15*Math.sin(elapsed*4+g.id);
    const grad=ctx.createRadialGradient(cx,by-20,2,cx,by-20,38*pulse);
    grad.addColorStop(0,cfg.glow);
    grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=grad;
    ctx.beginPath();ctx.ellipse(cx,by,34*pulse,17*pulse,0,0,Math.PI*2);ctx.fill();

    ctx.fillStyle='#273043';
    ctx.strokeStyle='#0f172a';
    ctx.lineWidth=1.5;
    ctx.fillRect(cx-17,by-44,6,42);ctx.strokeRect(cx-17,by-44,6,42);
    ctx.fillRect(cx+11,by-44,6,42);ctx.strokeRect(cx+11,by-44,6,42);
    ctx.fillStyle='#334155';
    ctx.fillRect(cx-20,by-49,40,7);ctx.strokeRect(cx-20,by-49,40,7);

    ctx.fillStyle=cfg.color;
    ctx.fillRect(cx-3,by-48,6,5);

    const pGrad=ctx.createLinearGradient(cx,by-42,cx,by-2);
    pGrad.addColorStop(0,'#0f172a');
    pGrad.addColorStop(0.5,cfg.color);
    pGrad.addColorStop(1,'#f8fafc');
    ctx.globalAlpha=0.85;
    ctx.fillStyle=pGrad;
    ctx.beginPath();ctx.ellipse(cx,by-22,10,19,0,0,Math.PI*2);ctx.fill();

    ctx.strokeStyle='#ffffff';
    ctx.lineWidth=1.2;
    const rot=(elapsed*2.5+g.id)%(Math.PI*2);
    ctx.beginPath();
    ctx.arc(cx,by-22,6,rot,rot+Math.PI*1.1);
    ctx.stroke();

    for(let k=0;k<3;k++){
      const ang=elapsed*2.2+k*2.1+g.id;
      const px=cx+Math.cos(ang)*14;
      const py=by-24+Math.sin(ang*1.5)*14;
      ctx.fillStyle=cfg.color;
      ctx.fillRect(Math.round(px),Math.round(py),2,2);
    }

    ctx.globalAlpha=1;
    ctx.font='bold 9px ui-monospace,monospace';
    ctx.textAlign='center';
    ctx.lineWidth=3;
    ctx.strokeStyle='#0b0e17';
    const tag=`[${cfg.id}] Gate Lv.${cfg.lvMin}-${cfg.lvMax}`;
    ctx.strokeText(tag,cx,by-55);
    ctx.fillStyle=cfg.color;
    ctx.fillText(tag,cx,by-55);
    ctx.textAlign='left';
    ctx.restore();
  },

  drawMinimap(mc){
    for(const g of this.gates){
      const cfg=DIFFICULTIES[g.difficulty]||DIFFICULTIES.EASY;
      mc.fillStyle=cfg.color;
      mc.fillRect(Math.round(g.x)-1,Math.round(g.y)-1,3,3);
    }
  }
};

// ============================================================================
// 2. DUNGEON GENERATOR (Deterministic 50x50 Maze with Guaranteed Connectivity)
// ============================================================================
const DUNGEON_SIZE=50;

const DungeonGenerator={
  generate(seed,difficultyKey){
    const cfg=DIFFICULTIES[difficultyKey]||DIFFICULTIES.EASY;
    const rng=mulberry32(seed);
    const N=DUNGEON_SIZE;
    const grid=new Uint8Array(N*N);
    const setTile=(x,y,v)=>{if(x>=1&&y>=1&&x<N-1&&y<N-1)grid[y*N+x]=v;};
    const getTile=(x,y)=>(x>=0&&y>=0&&x<N&&y<N)?grid[y*N+x]:0;

    const rooms=[];
    const overlaps=(rx,ry,rw,rh,pad=2)=>{
      for(const r of rooms){
        if(rx-pad<r.x+r.w&&rx+rw+pad>r.x&&ry-pad<r.y+r.h&&ry+rh+pad>r.y)return true;
      }
      return false;
    };

    const spawnRoom={id:0,x:4,y:4,w:6,h:6,kind:'spawn',cx:7,cy:7};
    rooms.push(spawnRoom);
    for(let y=spawnRoom.y;y<spawnRoom.y+spawnRoom.h;y++){
      for(let x=spawnRoom.x;x<spawnRoom.x+spawnRoom.w;x++)setTile(x,y,1);
    }

    const bossRoom={id:1,x:38,y:38,w:8,h:8,kind:'boss',cx:42,cy:42};
    rooms.push(bossRoom);
    for(let y=bossRoom.y;y<bossRoom.y+bossRoom.h;y++){
      for(let x=bossRoom.x;x<bossRoom.x+bossRoom.w;x++)setTile(x,y,4);
    }

    const targetRooms=9+Math.floor(rng()*3);
    for(let attempt=0;attempt<250&&rooms.length<targetRooms;attempt++){
      const rw=4+Math.floor(rng()*4);
      const rh=4+Math.floor(rng()*4);
      const rx=2+Math.floor(rng()*(N-rw-4));
      const ry=2+Math.floor(rng()*(N-rh-4));
      if(overlaps(rx,ry,rw,rh,2))continue;
      const room={id:rooms.length,x:rx,y:ry,w:rw,h:rh,kind:'normal',cx:Math.floor(rx+rw/2),cy:Math.floor(ry+rh/2)};
      rooms.push(room);
      for(let y=ry;y<ry+rh;y++){
        for(let x=rx;x<rx+rw;x++)setTile(x,y,1);
      }
    }

    const corridorCells=[];
    const carveCorridor=(x0,y0,x1,y1)=>{
      let cx=x0,cy=y0;
      const horizFirst=rng()<0.5;
      const step=(nx,ny)=>{
        for(let dy=0;dy<=1;dy++){
          for(let dx=0;dx<=1;dx++){
            const tx=nx+dx,ty=ny+dy;
            if(tx>=1&&ty>=1&&tx<N-1&&ty<N-1&&grid[ty*N+tx]===0){
              grid[ty*N+tx]=2;
              corridorCells.push({x:tx,y:ty});
            }
          }
        }
      };
      if(horizFirst){
        while(cx!==x1){cx+=cx<x1?1:-1;step(cx,cy);}
        while(cy!==y1){cy+=cy<y1?1:-1;step(cx,cy);}
      }else{
        while(cy!==y1){cy+=cy<y1?1:-1;step(cx,cy);}
        while(cx!==x1){cx+=cx<x1?1:-1;step(cx,cy);}
      }
    };

    const connected=[rooms[0]];
    const remaining=rooms.slice(1);
    while(remaining.length>0){
      let bestA=null,bestB=null,bestIdx=-1,bestD=Infinity;
      for(const a of connected){
        for(let i=0;i<remaining.length;i++){
          const b=remaining[i];
          const d=Math.hypot(a.cx-b.cx,a.cy-b.cy);
          if(d<bestD){bestD=d;bestA=a;bestB=b;bestIdx=i;}
        }
      }
      carveCorridor(bestA.cx,bestA.cy,bestB.cx,bestB.cy);
      connected.push(bestB);
      remaining.splice(bestIdx,1);
    }

    if(rooms.length>=5){
      carveCorridor(rooms[2].cx,rooms[2].cy,rooms[4].cx,rooms[4].cy);
    }
    const deadEnds=[];
    for(let b=0;b<3;b++){
      const base=rooms[2+(b%(rooms.length-2))];
      const dir=[[1,0],[-1,0],[0,1],[0,-1]][Math.floor(rng()*4)];
      const len=5+Math.floor(rng()*4);
      const ex=Math.max(2,Math.min(N-4,base.cx+dir[0]*len));
      const ey=Math.max(2,Math.min(N-4,base.cy+dir[1]*len));
      carveCorridor(base.cx,base.cy,ex,ey);
      deadEnds.push({x:ex,y:ey});
    }

    let hiddenPassage=null,secretRoom=null;
    for(let attempt=0;attempt<120&&!secretRoom;attempt++){
      const base=rooms[2+Math.floor(rng()*(rooms.length-2))];
      const sx=base.x+base.w+1;
      const sy=base.y;
      if(sx+4<N-2&&sy+4<N-2&&!overlaps(sx,sy,4,4,0)){
        secretRoom={id:rooms.length,x:sx,y:sy,w:4,h:4,kind:'secret',cx:sx+2,cy:sy+2};
        rooms.push(secretRoom);
        for(let y=sy;y<sy+4;y++)for(let x=sx;x<sx+4;x++)setTile(x,y,3);
        hiddenPassage={x:base.x+base.w,y:sy+1};
      }
    }

    let lockedDoor=null;
    for(let dx=-3;dx<=3&&!lockedDoor;dx++){
      const tx=bossRoom.x-1,ty=bossRoom.cy+dx;
      if(tx>2&&ty>2&&ty<N-2&&getTile(tx,ty)>0&&getTile(tx,ty-1)===0&&getTile(tx,ty+1)===0){
        lockedDoor={x:tx,y:ty};
      }
    }

    const spawnPoint={x:spawnRoom.cx+0.5,y:spawnRoom.cy+0.5};
    const exitPoint={x:bossRoom.cx+0.5,y:bossRoom.cy-2.0};
    const bossPoint={x:bossRoom.cx+0.5,y:bossRoom.cy+0.5};

    const visited=new Uint8Array(N*N);
    const q=[[spawnRoom.cx,spawnRoom.cy]];
    visited[spawnRoom.cy*N+spawnRoom.cx]=1;
    const reachableFloor=[];
    while(q.length>0){
      const [cx,cy]=q.shift();
      reachableFloor.push({x:cx,y:cy,type:grid[cy*N+cx]});
      for(const [ox,oy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=cx+ox,ny=cy+oy;
        if(nx<1||ny<1||nx>=N-1||ny>=N-1)continue;
        const idx=ny*N+nx;
        if(visited[idx])continue;
        const isSecretDoor=hiddenPassage&&nx===hiddenPassage.x&&ny===hiddenPassage.y;
        if(grid[idx]>0||isSecretDoor){
          visited[idx]=1;
          q.push([nx,ny]);
        }
      }
    }

    return{
      seed,
      difficulty:cfg.id,
      size:N,
      grid,
      rooms,
      deadEnds,
      spawnPoint,
      exitPoint,
      bossPoint,
      hiddenPassage,
      secretRoom,
      lockedDoor,
      reachableFloor,
      rng
    };
  }
};

// ============================================================================
// 3. TRAP & OBJECT SYSTEM (Spike, Arrow, Pressure Plate, Locked Door, Hidden Passage)
// ============================================================================
const TrapSystem={
  traps:[],
  arrows:[],
  mechanisms:[],

  init(layout){
    this.traps=[];
    this.arrows=[];
    this.mechanisms=[];
    const rng=layout.rng;
    const N=layout.size;
    const used=new Set([
      `${Math.floor(layout.spawnPoint.x)},${Math.floor(layout.spawnPoint.y)}`,
      `${Math.floor(layout.exitPoint.x)},${Math.floor(layout.exitPoint.y)}`,
      `${Math.floor(layout.bossPoint.x)},${Math.floor(layout.bossPoint.y)}`
    ]);

    const addMech=(m)=>{this.mechanisms.push(m);used.add(`${m.x},${m.y}`);};

    if(layout.lockedDoor){
      addMech({id:'door_boss',kind:'door',x:layout.lockedDoor.x,y:layout.lockedDoor.y,open:false});
      const candidates=layout.reachableFloor.filter(c=>
        c.type===1&&
        Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)>6&&
        Math.hypot(c.x-layout.bossPoint.x,c.y-layout.bossPoint.y)>9&&
        !used.has(`${c.x},${c.y}`)
      );
      if(candidates.length>0){
        const pt=candidates[Math.floor(rng()*candidates.length)];
        addMech({id:'plate_boss',kind:'plate',x:pt.x,y:pt.y,pressed:false,targetId:'door_boss',label:'Boss Gate unlocked!'});
      }else{
        this.mechanisms[0].open=true;
      }
    }

    if(layout.hiddenPassage){
      addMech({id:'hidden_wall',kind:'hidden',x:layout.hiddenPassage.x,y:layout.hiddenPassage.y,open:false});
      const candidates=layout.reachableFloor.filter(c=>
        (c.type===1||c.type===2)&&
        Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)>5&&
        !used.has(`${c.x},${c.y}`)
      );
      if(candidates.length>0){
        const pt=candidates[Math.floor(rng()*candidates.length)];
        addMech({id:'plate_secret',kind:'plate',x:pt.x,y:pt.y,pressed:false,targetId:'hidden_wall',label:'A Hidden Passage rumbled open!'});
      }else{
        const hm=this.mechanisms.find(m=>m.id==='hidden_wall');
        if(hm)hm.open=true;
      }
    }

    const cfg=DIFFICULTIES[layout.difficulty]||DIFFICULTIES.EASY;
    const trapTarget=6+cfg.lootMult*3;
    const floorPool=layout.reachableFloor.filter(c=>
      (c.type===1||c.type===2)&&
      Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)>5.5&&
      Math.hypot(c.x-layout.bossPoint.x,c.y-layout.bossPoint.y)>5.5&&
      !used.has(`${c.x},${c.y}`)
    );

    for(let i=0;i<floorPool.length&&this.traps.length<trapTarget;i++){
      const idx=Math.floor(rng()*floorPool.length);
      const cell=floorPool.splice(idx,1)[0];
      if(used.has(`${cell.x},${cell.y}`))continue;

      let wallDir=null;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(layout.grid[(cell.y-dy)*N+(cell.x-dx)]===0&&layout.grid[(cell.y+dy)*N+(cell.x+dx)]>0){
          wallDir={dx,dy};break;
        }
      }

      if(wallDir&&rng()<0.42){
        this.traps.push({
          kind:'arrow',
          x:cell.x+0.5,
          y:cell.y+0.5,
          dx:wallDir.dx,
          dy:wallDir.dy,
          timer:rng()*2.2,
          period:2.4,
          damage:Math.round(10*Math.sqrt(cfg.enemyMult))
        });
      }else{
        this.traps.push({
          kind:'spike',
          x:cell.x+0.5,
          y:cell.y+0.5,
          phase:rng()*4.0,
          cycle:4.0,
          active:false,
          warn:false,
          hitCooldown:0,
          damage:Math.round(12*Math.sqrt(cfg.enemyMult))
        });
      }
      used.add(`${cell.x},${cell.y}`);
    }
  },

  isBlocking(x,y){
    const gx=Math.floor(x),gy=Math.floor(y);
    for(const m of this.mechanisms){
      if((m.kind==='door'||m.kind==='hidden')&&!m.open&&m.x===gx&&m.y===gy)return true;
    }
    return false;
  },

  update(dt,player,companion){
    const api=PW.worldApi;
    if(!api)return;

    for(const m of this.mechanisms){
      if(m.kind!=='plate'||m.pressed)continue;
      const pOn=Math.hypot(player.x-(m.x+0.5),player.y-(m.y+0.5))<0.65;
      const bOn=companion&&Math.hypot(companion.x-(m.x+0.5),companion.y-(m.y+0.5))<0.65;
      if(pOn||bOn){
        m.pressed=true;
        const target=this.mechanisms.find(t=>t.id===m.targetId);
        if(target)target.open=true;
        if(api.AU)api.AU.sfx('quest');
        if(api.toast)api.toast(m.label||'Mechanism activated!',3000);
        if(api.fx)api.fx.push({x:m.x+0.5,y:m.y+0.5,t:0,big:true});
      }
    }

    for(const tr of this.traps){
      if(tr.kind==='spike'){
        tr.phase=(tr.phase+dt)%tr.cycle;
        tr.warn=tr.phase>=2.2&&tr.phase<2.9;
        tr.active=tr.phase>=2.9;
        if(tr.hitCooldown>0)tr.hitCooldown=Math.max(0,tr.hitCooldown-dt);

        if(tr.active&&tr.hitCooldown<=0&&Math.hypot(player.x-tr.x,player.y-tr.y)<0.58){
          tr.hitCooldown=1.25;
          if(api.damagePlayer)api.damagePlayer(tr.damage,'Spike Trap');
        }
      }else if(tr.kind==='arrow'){
        tr.timer+=dt;
        if(tr.timer>=tr.period){
          tr.timer=0;
          this.arrows.push({
            x:tr.x,y:tr.y,dx:tr.dx,dy:tr.dy,
            speed:7.5,life:1.6,damage:tr.damage
          });
        }
      }
    }

    const layout=DungeonManager.layout;
    for(let i=this.arrows.length-1;i>=0;i--){
      const a=this.arrows[i];
      a.x+=a.dx*a.speed*dt;
      a.y+=a.dy*a.speed*dt;
      a.life-=dt;
      const gx=Math.floor(a.x),gy=Math.floor(a.y);
      if(a.life<=0||!layout||gx<1||gy<1||gx>=layout.size-1||gy>=layout.size-1||layout.grid[gy*layout.size+gx]===0){
        this.arrows.splice(i,1);
        continue;
      }
      if(Math.hypot(player.x-a.x,player.y-a.y)<0.52){
        if(api.damagePlayer)api.damagePlayer(a.damage,'Arrow Trap');
        if(api.fx)api.fx.push({x:a.x,y:a.y,t:0});
        this.arrows.splice(i,1);
      }
    }
  },

  drawFloorTraps(ctx){
    const api=PW.worldApi;
    if(!api)return;

    for(const m of this.mechanisms){
      if(m.kind!=='plate')continue;
      const p=api.screenPos(m.x+0.5,m.y+0.5);
      if(p.x<-60||p.x>api.W+60||p.y<-60||p.y>api.H+60)continue;
      ctx.save();
      ctx.fillStyle=m.pressed?'#16a34a':'#eab308';
      ctx.strokeStyle='#0f172a';ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.moveTo(p.x,p.y-7);ctx.lineTo(p.x+14,p.y);ctx.lineTo(p.x,p.y+7);ctx.lineTo(p.x-14,p.y);
      ctx.closePath();ctx.fill();ctx.stroke();
      ctx.restore();
    }

    for(const tr of this.traps){
      const p=api.screenPos(tr.x,tr.y);
      if(p.x<-60||p.x>api.W+60||p.y<-60||p.y>api.H+60)continue;
      ctx.save();
      if(tr.kind==='spike'){
        ctx.fillStyle=tr.active?'#7f1d1d':tr.warn?'#92400e':'#1e293b';
        ctx.strokeStyle='#0f172a';ctx.lineWidth=1;
        ctx.beginPath();
        ctx.moveTo(p.x,p.y-9);ctx.lineTo(p.x+18,p.y);ctx.lineTo(p.x,p.y+9);ctx.lineTo(p.x-18,p.y);
        ctx.closePath();ctx.fill();ctx.stroke();

        const h=tr.active?9:tr.warn?3:1;
        ctx.fillStyle=tr.active?'#f87171':tr.warn?'#fbbf24':'#64748b';
        for(const [ox,oy] of [[-6,-2],[6,-2],[0,2],[-6,3],[6,3]]){
          ctx.beginPath();
          ctx.moveTo(p.x+ox-2,p.y+oy);
          ctx.lineTo(p.x+ox,p.y+oy-h);
          ctx.lineTo(p.x+ox+2,p.y+oy);
          ctx.closePath();ctx.fill();
        }
      }else if(tr.kind==='arrow'){
        ctx.fillStyle='#475569';
        ctx.fillRect(Math.round(p.x)-5,Math.round(p.y)-10,10,10);
        ctx.fillStyle='#ef4444';
        ctx.fillRect(Math.round(p.x)-2,Math.round(p.y)-7,4,4);
      }
      ctx.restore();
    }
  },

  drawDoorsAndArrows(ctx){
    const api=PW.worldApi;
    if(!api)return;

    for(const m of this.mechanisms){
      if(m.kind==='door'&&!m.open){
        const p=api.screenPos(m.x+0.5,m.y+0.5);
        ctx.save();
        ctx.fillStyle='#334155';ctx.strokeStyle='#0f172a';ctx.lineWidth=1.5;
        ctx.fillRect(Math.round(p.x)-14,Math.round(p.y)-34,28,34);
        ctx.strokeRect(Math.round(p.x)-14,Math.round(p.y)-34,28,34);
        ctx.fillStyle='#f59e0b';
        ctx.fillRect(Math.round(p.x)-3,Math.round(p.y)-20,6,6);
        ctx.restore();
      }else if(m.kind==='hidden'&&!m.open){
        MazeRenderer.drawWallBlock(ctx,m.x,m.y,true);
      }
    }

    for(const a of this.arrows){
      const p=api.screenPos(a.x,a.y);
      ctx.save();
      ctx.fillStyle='#fef08a';
      ctx.strokeStyle='#ef4444';
      ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(p.x,p.y-10,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.restore();
    }
  }
};

// ============================================================================
// 4. DUNGEON LOOT (Chests & Rare Resource Nodes scaled by Difficulty & Seed)
// ============================================================================
const DungeonLoot={
  chests:[],
  nodes:[],

  init(layout){
    this.chests=[];
    this.nodes=[];
    const cfg=DIFFICULTIES[layout.difficulty]||DIFFICULTIES.EASY;
    const rng=layout.rng;
    const occupied=new Set([
      `${Math.floor(layout.spawnPoint.x)},${Math.floor(layout.spawnPoint.y)}`,
      `${Math.floor(layout.exitPoint.x)},${Math.floor(layout.exitPoint.y)}`,
      `${Math.floor(layout.bossPoint.x)},${Math.floor(layout.bossPoint.y)}`
    ]);
    for(const tr of TrapSystem.traps)occupied.add(`${Math.floor(tr.x)},${Math.floor(tr.y)}`);
    for(const m of TrapSystem.mechanisms)occupied.add(`${m.x},${m.y}`);

    const placeChest=(x,y,tier)=>{
      const k=`${x},${y}`;
      if(occupied.has(k))return false;
      occupied.add(k);
      this.chests.push({
        id:this.chests.length+1,
        x:x+0.5,
        y:y+0.5,
        tier,
        opened:false,
        reach:40
      });
      return true;
    };

    if(layout.secretRoom){
      placeChest(layout.secretRoom.cx,layout.secretRoom.cy,'secret');
    }

    placeChest(Math.floor(layout.bossPoint.x)+1,Math.floor(layout.bossPoint.y)+1,'boss');

    for(const de of layout.deadEnds){
      if(this.chests.length<cfg.chestCount)placeChest(de.x,de.y,'branch');
    }

    const floorCandidates=layout.reachableFloor.filter(c=>
      (c.type===1||c.type===3)&&
      Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)>5&&
      !occupied.has(`${c.x},${c.y}`)
    );

    while(this.chests.length<cfg.chestCount&&floorCandidates.length>0){
      const idx=Math.floor(rng()*floorCandidates.length);
      const c=floorCandidates.splice(idx,1)[0];
      placeChest(c.x,c.y,'normal');
    }

    while(this.nodes.length<cfg.nodeCount&&floorCandidates.length>0){
      const idx=Math.floor(rng()*floorCandidates.length);
      const c=floorCandidates.splice(idx,1)[0];
      const k=`${c.x},${c.y}`;
      if(occupied.has(k))continue;
      occupied.add(k);
      const kind=rng()<0.65?'crystal':'rock';
      this.nodes.push({
        id:this.nodes.length+1,
        x:c.x+0.5,
        y:c.y+0.5,
        kind,
        charges:3,
        max:3,
        reach:38
      });
    }
  },

  openChest(ch){
    if(ch.opened)return;
    const api=PW.worldApi;
    const cfg=DIFFICULTIES[DungeonManager.difficulty]||DIFFICULTIES.EASY;
    ch.opened=true;

    const mult=cfg.lootMult*(ch.tier==='boss'||ch.tier==='secret'?2:1);
    const crystals=1+Math.floor(Math.random()*mult);
    const coins=2*mult;
    const rewards=[{id:'crystal',qty:crystals},{id:'ancient_coin',qty:coins}];

    if(ch.tier==='boss'||cfg.id==='HARD'||cfg.id==='BRUTAL'){
      rewards.push({id:'dungeon_core',qty:1});
    }
    if(Math.random()<0.45){
      const rareFish=['fish_trout','fish_koi','fish_crystal','fish_spirit'];
      const pick=rareFish[Math.min(rareFish.length-1,Math.floor(Math.random()*cfg.lootMult))];
      rewards.push({id:pick,qty:1});
    }

    for(const r of rewards){
      if(api&&api.addItem)api.addItem(r.id,r.qty);
    }
    if(api&&api.AU)api.AU.sfx('shrine');
    if(api&&api.fx)api.fx.push({x:ch.x,y:ch.y,t:0,big:true});
    const summary=rewards.map(r=>`+${r.qty} ${r.id.replace('_',' ')}`).join(', ');
    if(api&&api.toast)api.toast(`Chest Opened! ${summary}`,3400);
    if(api&&api.autosave)api.autosave();
  },

  mineNode(node){
    if(node.charges<=0)return;
    const api=PW.worldApi;
    node.charges--;
    const item=node.kind==='crystal'?'crystal':'stone';
    const qty=2;
    if(api&&api.addItem)api.addItem(item,qty);
    if(api&&api.AU)api.AU.sfx('mine');
    if(api&&api.fx)api.fx.push({x:node.x,y:node.y,t:0});
    if(api&&api.toast)api.toast(`+${qty} ${item}`,1800);
  },

  draw(ctx,elapsed){
    const api=PW.worldApi,SP=PW.sprites;
    if(!api)return;

    for(const ch of this.chests){
      const p=api.screenPos(ch.x,ch.y);
      if(p.x<-80||p.x>api.W+80||p.y<-80||p.y>api.H+80)continue;
      if(SP)SP.shadow(ctx,p.x,p.y,15);
      const drawn=SP&&SP.still(ctx,'chest',p.x,p.y,ch.opened?{variant:'grey',alpha:0.75}:{});
      if(!drawn){
        const cx=Math.round(p.x),by=Math.round(p.y);
        ctx.fillStyle=ch.opened?'#475569':'#b45309';
        ctx.strokeStyle='#0f172a';ctx.lineWidth=1.5;
        ctx.fillRect(cx-10,by-14,20,14);ctx.strokeRect(cx-10,by-14,20,14);
        ctx.fillStyle=ch.opened?'#64748b':'#fbbf24';
        ctx.fillRect(cx-2,by-9,4,4);
      }
    }

    for(const n of this.nodes){
      const p=api.screenPos(n.x,n.y);
      if(p.x<-80||p.x>api.W+80||p.y<-80||p.y>api.H+80)continue;
      const d=n.charges<=0;
      if(SP){
        SP.shadow(ctx,p.x,p.y,d?10:20);
        if(!d&&n.kind==='crystal')SP.glow(ctx,p.x,p.y-18,36,0.16+0.05*Math.sin(elapsed*3+n.id),'rgba(56,189,248,1)');
        const sid=n.kind==='crystal'?'crystal_ore':'rock_boulder';
        if(SP.still(ctx,sid,p.x,p.y,d?{scale:0.5,variant:'grey'}:{}))continue;
      }
      ctx.fillStyle=d?'#475569':(n.kind==='crystal'?'#38bdf8':'#94a3b8');
      ctx.fillRect(Math.round(p.x)-8,Math.round(p.y)-12,16,12);
    }
  }
};

// ============================================================================
// 5. DUNGEON ENEMY & BOSS SYSTEM (Lv.1–999 across 4 Difficulties)
// ============================================================================
const ENEMY_POOLS={
  EASY:[
    {type:'bat',name:'Cave Bat',baseHp:32,baseAtk:7,speed:2.9,color:'#a855f7',accent:'#e9d5ff',size:11},
    {type:'slime',name:'Moss Slime',baseHp:46,baseAtk:9,speed:1.9,color:'#22c55e',accent:'#bbf7d0',size:13}
  ],
  NORMAL:[
    {type:'goblin',name:'Low-tier Goblin',baseHp:75,baseAtk:15,speed:2.5,color:'#65a30d',accent:'#fef08a',size:14},
    {type:'wolf',name:'Cave Wolf',baseHp:68,baseAtk:18,speed:3.3,color:'#64748b',accent:'#f8fafc',size:14}
  ],
  HARD:[
    {type:'elite_goblin',name:'Elite Goblin',baseHp:140,baseAtk:26,speed:2.8,color:'#ea580c',accent:'#fed7aa',size:16},
    {type:'dread_wolf',name:'Shadow Wolf',baseHp:130,baseAtk:30,speed:3.6,color:'#4f46e5',accent:'#c7d2fe',size:16}
  ],
  BRUTAL:[
    {type:'elite_monster',name:'Abyssal Berserker',baseHp:240,baseAtk:42,speed:3.1,color:'#dc2626',accent:'#fecaca',size:18},
    {type:'elite_goblin',name:'Dread Warlord',baseHp:220,baseAtk:38,speed:2.9,color:'#9333ea',accent:'#f3e8ff',size:17}
  ]
};

const BOSS_TEMPLATES={
  EASY:{type:'boss_slime',name:'King Slime',baseHp:140,baseAtk:16,speed:2.1,color:'#10b981',accent:'#fef08a',size:24},
  NORMAL:{type:'boss_goblin',name:'Goblin Chieftain',baseHp:260,baseAtk:26,speed:2.5,color:'#0284c7',accent:'#bae6fd',size:25},
  HARD:{type:'high_boss',name:'High-level Boss',baseHp:480,baseAtk:40,speed:2.7,color:'#d97706',accent:'#fef08a',size:28},
  BRUTAL:{type:'nightmare_boss',name:'Nightmare Boss',baseHp:880,baseAtk:62,speed:3.0,color:'#b91c1c',accent:'#fca5a5',size:32}
};

const DungeonEnemy={
  enemies:[],

  init(layout){
    this.enemies=[];
    const cfg=DIFFICULTIES[layout.difficulty]||DIFFICULTIES.EASY;
    const pool=ENEMY_POOLS[cfg.id]||ENEMY_POOLS.EASY;
    const rng=layout.rng;

    const bt=BOSS_TEMPLATES[cfg.id]||BOSS_TEMPLATES.EASY;
    const bossLv=cfg.lvMax;
    const bossHp=Math.round(bt.baseHp*(1+bossLv/350));
    this.enemies.push({
      id:1,
      isBoss:true,
      type:bt.type,
      name:bt.name,
      level:bossLv,
      hp:bossHp,
      maxHp:bossHp,
      atk:Math.round(bt.baseAtk*(1+bossLv/500)),
      speed:bt.speed,
      color:bt.color,
      accent:bt.accent,
      size:bt.size,
      x:layout.bossPoint.x,
      y:layout.bossPoint.y,
      hx:layout.bossPoint.x,
      hy:layout.bossPoint.y,
      state:'IDLE',
      atkCd:0,
      hurtTimer:0
    });

    const candidates=layout.reachableFloor.filter(c=>
      Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)>7.5&&
      Math.hypot(c.x-layout.bossPoint.x,c.y-layout.bossPoint.y)>6.0
    );

    for(let i=0;i<cfg.enemyCount&&candidates.length>0;i++){
      const idx=Math.floor(rng()*candidates.length);
      const c=candidates.splice(idx,1)[0];
      const tpl=pool[Math.floor(rng()*pool.length)];
      const distRatio=Math.min(1,Math.hypot(c.x-layout.spawnPoint.x,c.y-layout.spawnPoint.y)/55);
      const lv=Math.max(1,Math.min(999,Math.round(cfg.lvMin+(cfg.lvMax-cfg.lvMin)*(0.15+distRatio*0.75)+rng()*10)));
      const maxHp=Math.round(tpl.baseHp*(1+lv/420));
      this.enemies.push({
        id:this.enemies.length+1,
        isBoss:false,
        type:tpl.type,
        name:tpl.name,
        level:lv,
        hp:maxHp,
        maxHp,
        atk:Math.round(tpl.baseAtk*(1+lv/550)),
        speed:tpl.speed,
        color:tpl.color,
        accent:tpl.accent,
        size:tpl.size,
        x:c.x+0.5,
        y:c.y+0.5,
        hx:c.x+0.5,
        hy:c.y+0.5,
        state:'PATROL',
        atkCd:0,
        hurtTimer:0
      });
    }
  },

  findNearestEnemy(px,py,maxDist=1.9){
    let best=null,bestD=Infinity;
    for(const e of this.enemies){
      if(e.hp<=0)continue;
      const d=Math.hypot(e.x-px,e.y-py);
      if(d<=maxDist&&d<bestD){best=e;bestD=d;}
    }
    return best;
  },

  damageEnemy(e,dmg,fromX,fromY){
    if(!e||e.hp<=0)return;
    const api=PW.worldApi;
    e.hp=Math.max(0,e.hp-dmg);
    e.hurtTimer=0.22;
    const dx=e.x-fromX,dy=e.y-fromY,l=Math.hypot(dx,dy)||1;
    const nx=e.x+(dx/l)*0.35,ny=e.y+(dy/l)*0.35;
    if(!DungeonManager.blockedAt(nx,ny)){e.x=nx;e.y=ny;}

    if(api&&api.fx)api.fx.push({x:e.x,y:e.y,t:0,big:e.isBoss});
    if(api&&api.AU)api.AU.sfx('chop');

    if(e.hp<=0){
      const cfg=DIFFICULTIES[DungeonManager.difficulty]||DIFFICULTIES.EASY;
      if(api&&api.addItem)api.addItem('ancient_coin',e.isBoss?5*cfg.lootMult:cfg.lootMult);
      if(e.isBoss){
        if(api&&api.addItem)api.addItem('dungeon_core',1);
        if(api&&api.AU)api.AU.sfx('quest');
        if(api&&api.toast)api.toast(`BOSS DEFEATED: ${e.name} (Lv.${e.level})! Return Portal unlocked!`,4200);
      }else if(api&&api.toast){
        api.toast(`Defeated ${e.name} (Lv.${e.level})!`,1600);
      }
    }
  },

  update(dt,player){
    const api=PW.worldApi;
    for(const e of this.enemies){
      if(e.hp<=0)continue;
      if(e.atkCd>0)e.atkCd=Math.max(0,e.atkCd-dt);
      if(e.hurtTimer>0)e.hurtTimer=Math.max(0,e.hurtTimer-dt);

      const dPlayer=Math.hypot(player.x-e.x,player.y-e.y);
      const aggroRange=e.isBoss?8.5:6.2;
      const atkRange=e.isBoss?1.35:0.95;

      if(dPlayer<=aggroRange){
        if(dPlayer<=atkRange){
          if(e.atkCd<=0){
            e.atkCd=e.isBoss?1.35:1.55;
            if(api&&api.damagePlayer)api.damagePlayer(e.atk,`${e.name} (Lv.${e.level})`);
          }
        }else{
          const dx=player.x-e.x,dy=player.y-e.y,l=Math.hypot(dx,dy)||1;
          const sp=e.speed*dt;
          let nx=e.x+(dx/l)*sp,ny=e.y+(dy/l)*sp;
          if(DungeonManager.blockedAt(nx,ny)){
            if(!DungeonManager.blockedAt(nx,e.y))ny=e.y;
            else if(!DungeonManager.blockedAt(e.x,ny))nx=e.x;
            else{nx=e.x;ny=e.y;}
          }
          e.x=nx;e.y=ny;
        }
      }
    }
  },

  draw(ctx,elapsed){
    const api=PW.worldApi,SP=PW.sprites;
    if(!api)return;

    for(const e of this.enemies){
      if(e.hp<=0)continue;
      const p=api.screenPos(e.x,e.y);
      if(p.x<-100||p.x>api.W+100||p.y<-100||p.y>api.H+100)continue;
      const cx=Math.round(p.x),by=Math.round(p.y);
      const bob=Math.sin(elapsed*6+e.id)*2;

      if(SP)SP.shadow(ctx,cx,by,e.size);
      ctx.save();

      ctx.fillStyle=e.hurtTimer>0?'#ffffff':e.color;
      ctx.strokeStyle='#090d16';
      ctx.lineWidth=1.8;
      const sz=e.size;
      ctx.beginPath();
      ctx.arc(cx,by-sz*0.75+bob,sz*0.75,0,Math.PI*2);
      ctx.fill();ctx.stroke();

      ctx.fillStyle=e.accent;
      ctx.fillRect(cx-Math.round(sz*0.35),by-Math.round(sz*0.85)+bob,3,3);
      ctx.fillRect(cx+Math.round(sz*0.18),by-Math.round(sz*0.85)+bob,3,3);

      if(e.isBoss){
        ctx.strokeStyle='#fbbf24';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.ellipse(cx,by,sz*1.1,sz*0.55,0,0,Math.PI*2);ctx.stroke();
      }

      const bw=e.isBoss?54:34;
      const topY=by-Math.round(sz*1.65)+bob;
      ctx.fillStyle='rgba(15,23,42,0.88)';
      ctx.fillRect(cx-bw/2,topY,bw,4);
      ctx.fillStyle=e.isBoss?'#f59e0b':'#ef4444';
      ctx.fillRect(cx-bw/2,topY,Math.round(bw*(e.hp/e.maxHp)),4);

      ctx.font='bold 9px ui-monospace,monospace';
      ctx.textAlign='center';
      ctx.lineWidth=3;ctx.strokeStyle='#090d16';
      const lbl=`Lv.${e.level} ${e.name}`;
      ctx.strokeText(lbl,cx,topY-3);
      ctx.fillStyle=e.isBoss?'#fbbf24':'#f8fafc';
      ctx.fillText(lbl,cx,topY-3);
      ctx.textAlign='left';
      ctx.restore();
    }
  }
};

// ============================================================================
// 6. MAZE RENDERER (Isometric 2:1 64x32 Dungeon Renderer & Dynamic Lighting)
// ============================================================================
const MazeRenderer={
  drawWallBlock(ctx,gx,gy,cracked=false){
    const api=PW.worldApi;
    const p=api.screenPos(gx+0.5,gy+0.5);
    const x=Math.round(p.x),y=Math.round(p.y),h=24;

    ctx.beginPath();
    ctx.moveTo(x,y-16-h);ctx.lineTo(x+32,y-h);ctx.lineTo(x,y+16-h);ctx.lineTo(x-32,y-h);
    ctx.closePath();
    ctx.fillStyle=cracked?'#374151':'#262d3d';
    ctx.fill();
    ctx.strokeStyle='#0f172a';ctx.lineWidth=1;ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x-32,y-h);ctx.lineTo(x,y+16-h);ctx.lineTo(x,y+16);ctx.lineTo(x-32,y);
    ctx.closePath();
    ctx.fillStyle='#191e2b';ctx.fill();ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x+32,y-h);ctx.lineTo(x,y+16-h);ctx.lineTo(x,y+16);ctx.lineTo(x+32,y);
    ctx.closePath();
    ctx.fillStyle='#111520';ctx.fill();ctx.stroke();

    if(cracked){
      ctx.strokeStyle='#94a3b8';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(x-8,y-12);ctx.lineTo(x-2,y-4);ctx.lineTo(x-6,y+4);ctx.stroke();
    }
  },

  drawFloorTile(ctx,gx,gy,type){
    const api=PW.worldApi;
    const p=api.screenPos(gx+0.5,gy+0.5);
    const x=Math.round(p.x),y=Math.round(p.y);

    ctx.beginPath();
    ctx.moveTo(x,y-16);ctx.lineTo(x+32,y);ctx.lineTo(x,y+16);ctx.lineTo(x-32,y);
    ctx.closePath();

    const alt=(gx+gy)%2===0;
    if(type===4)ctx.fillStyle=alt?'#3b1d2e':'#311726';
    else if(type===3)ctx.fillStyle=alt?'#1e3a4c':'#193140';
    else if(type===2)ctx.fillStyle=alt?'#283142':'#222a38';
    else ctx.fillStyle=alt?'#313b4e':'#2b3445';

    ctx.fill();
    ctx.strokeStyle='rgba(15,23,42,0.55)';
    ctx.lineWidth=1;
    ctx.stroke();
  },

  drawPortal(ctx,pt,label,color,elapsed){
    const api=PW.worldApi;
    const p=api.screenPos(pt.x,pt.y);
    const cx=Math.round(p.x),by=Math.round(p.y);
    ctx.save();
    const r=15+Math.sin(elapsed*4)*2;
    const g=ctx.createRadialGradient(cx,by,2,cx,by,r*1.8);
    g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g;
    ctx.beginPath();ctx.ellipse(cx,by,r*1.6,r*0.8,0,0,Math.PI*2);ctx.fill();

    ctx.strokeStyle=color;ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(cx,by,r,r*0.5,0,0,Math.PI*2);ctx.stroke();

    ctx.font='bold 9px ui-monospace,monospace';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#090d16';
    ctx.strokeText(label,cx,by-18);
    ctx.fillStyle=color;
    ctx.fillText(label,cx,by-18);
    ctx.textAlign='left';
    ctx.restore();
  },

  render(ctx,layout,player,companion,elapsed){
    const api=PW.worldApi;
    if(!api||!layout)return;
    const W=api.W,H=api.H,cam=api.cam,N=layout.size;

    ctx.clearRect(0,0,W,H);
    ctx.fillStyle='#090d16';
    ctx.fillRect(0,0,W,H);

    const corners=[[0,0],[W,0],[0,H],[W,H]];
    let minX=N,maxX=0,minY=N,maxY=0;
    for(const [sx,sy] of corners){
      const dx=sx-W*0.5+cam.x,dy=sy-H*0.5+cam.y-12;
      const gx=(dx/32+dy/16)*0.5,gy=(dy/16-dx/32)*0.5;
      if(gx<minX)minX=gx;if(gx>maxX)maxX=gx;
      if(gy<minY)minY=gy;if(gy>maxY)maxY=gy;
    }
    const x0=Math.max(0,Math.floor(minX-3)),x1=Math.min(N-1,Math.ceil(maxX+3));
    const y0=Math.max(0,Math.floor(minY-3)),y1=Math.min(N-1,Math.ceil(maxY+3));

    for(let y=y0;y<=y1;y++){
      for(let x=x0;x<=x1;x++){
        const t=layout.grid[y*N+x];
        if(t>0)this.drawFloorTile(ctx,x,y,t);
      }
    }

    TrapSystem.drawFloorTraps(ctx);
    this.drawPortal(ctx,layout.spawnPoint,'Return Portal','#38bdf8',elapsed);
    this.drawPortal(ctx,layout.exitPoint,'Exit Gate Portal','#4ade80',elapsed);

    const queue=[];
    for(let y=y0;y<=y1;y++){
      for(let x=x0;x<=x1;x++){
        if(layout.grid[y*N+x]===0){
          let adjFloor=false;
          for(const [ox,oy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1]]){
            const nx=x+ox,ny=y+oy;
            if(nx>=0&&ny>=0&&nx<N&&ny<N&&layout.grid[ny*N+nx]>0){adjFloor=true;break;}
          }
          if(adjFloor)queue.push({d:x+y+1,fn:()=>this.drawWallBlock(ctx,x,y,false)});
        }
      }
    }

    queue.push({d:player.x+player.y,fn:()=>api.drawPlayerFn()});
    if(companion&&PW.bots)queue.push({d:companion.x+companion.y,fn:()=>PW.bots.drawBot(ctx,companion)});
    queue.sort((a,b)=>a.d-b.d);

    for(const item of queue)item.fn();
    TrapSystem.drawDoorsAndArrows(ctx);
    DungeonLoot.draw(ctx,elapsed);
    DungeonEnemy.draw(ctx,elapsed);

    if(api.fx&&PW.sprites){
      for(const f of api.fx){
        const p=api.screenPos(f.x,f.y),k=f.t/0.6;
        PW.sprites.still(ctx,'vfx_spark',p.x,p.y-20,{scale:(f.big?0.9:0.45)+0.8*k,alpha:1-k});
      }
    }

    const pp=api.screenPos(player.x,player.y);
    const hasLantern=api.game&&api.game.progress&&api.game.progress.lantern;
    const lightR=hasLantern?Math.max(W,H)*0.55:Math.max(W,H)*0.34;
    const darkGrad=ctx.createRadialGradient(pp.x,pp.y-16,lightR*0.25,pp.x,pp.y-16,lightR);
    darkGrad.addColorStop(0,'rgba(9,13,22,0)');
    darkGrad.addColorStop(1,hasLantern?'rgba(9,13,22,0.45)':'rgba(9,13,22,0.78)');
    ctx.fillStyle=darkGrad;
    ctx.fillRect(0,0,W,H);

    if(api.game&&api.game.started){
      ctx.font='bold 10px ui-monospace,monospace';ctx.textAlign='center';
      ctx.lineWidth=3;ctx.strokeStyle='#090d16';
      ctx.strokeText(api.game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);
      ctx.fillStyle='#f4f1de';
      ctx.fillText(api.game.profile.name,Math.round(pp.x),Math.round(pp.y)-72);
      ctx.textAlign='left';
    }
  }
};

// ============================================================================
// 7. DUNGEON MANAGER (State Orchestration, Minimap & Save Integration)
// ============================================================================
const DungeonManager={
  active:false,
  difficulty:'EASY',
  seed:0,
  layout:null,
  returnPos:null,
  minimapCv:null,

  enterGate(gate){
    const api=PW.worldApi;
    if(!api||!gate)return;
    const pl=api.getPlayer();
    this.returnPos={x:pl.x,y:pl.y,gateId:gate.id};
    this.difficulty=gate.difficulty;
    this.seed=gate.seed;
    this.layout=DungeonGenerator.generate(gate.seed,gate.difficulty);

    TrapSystem.init(this.layout);
    DungeonLoot.init(this.layout);
    DungeonEnemy.init(this.layout);

    pl.x=this.layout.spawnPoint.x;
    pl.y=this.layout.spawnPoint.y;
    pl.action=null;
    api.cam.init=false;

    const comp=PW.bots&&PW.bots.getCompanion?PW.bots.getCompanion():null;
    if(comp){
      comp.x=pl.x+0.8;
      comp.y=pl.y+0.8;
      comp.waypoints=[];
      comp.state='FOLLOW';
    }

    this.active=true;
    this.buildDungeonMinimap();
    if(api.AU)api.AU.sfx('shrine');
    const cfg=DIFFICULTIES[this.difficulty];
    if(api.toast)api.toast(`Entered [${cfg.label}] Rift Dungeon (50×50 · Lv.${cfg.lvMin}-${cfg.lvMax})!`,3400);
    if(api.autosave)api.autosave();
  },

  exitDungeon(rescued=false){
    const api=PW.worldApi;
    if(!api)return;
    const pl=api.getPlayer();
    const ret=this.returnPos||{x:api.SPAWN.x,y:api.SPAWN.y};
    pl.x=ret.x;
    pl.y=ret.y;
    pl.action=null;
    api.cam.init=false;

    const comp=PW.bots&&PW.bots.getCompanion?PW.bots.getCompanion():null;
    if(comp){
      comp.x=pl.x+1.0;
      comp.y=pl.y+1.0;
      comp.waypoints=[];
    }

    this.active=false;
    this.layout=null;
    if(api.AU)api.AU.sfx('quest');
    if(api.toast){
      api.toast(rescued?'Rescued from Dungeon! Returned to Open World.':'Returned through Portal to Open World.',3200);
    }
    if(api.autosave)api.autosave();
  },

  blockedAt(x,y){
    if(!this.layout)return false;
    const N=this.layout.size;
    const r=0.25;
    for(const [ox,oy] of [[-r,-r],[r,-r],[-r,r],[r,r]]){
      const gx=Math.floor(x+ox),gy=Math.floor(y+oy);
      if(gx<1||gy<1||gx>=N-1||gy>=N-1)return true;
      if(this.layout.grid[gy*N+gx]===0)return true;
      if(TrapSystem.isBlocking(x+ox,y+oy))return true;
    }
    for(const n of DungeonLoot.nodes){
      if(n.charges>0&&Math.hypot(x-n.x,y-n.y)<0.55)return true;
    }
    return false;
  },

  getPrompt(player){
    if(!this.active||!this.layout)return'';
    if(Math.hypot(player.x-this.layout.spawnPoint.x,player.y-this.layout.spawnPoint.y)<1.4)return'Return to Open World';
    if(Math.hypot(player.x-this.layout.exitPoint.x,player.y-this.layout.exitPoint.y)<1.4)return'Exit Dungeon Portal';

    const en=DungeonEnemy.findNearestEnemy(player.x,player.y,2.0);
    if(en)return`Attack ${en.name} (Lv.${en.level})`;

    for(const ch of DungeonLoot.chests){
      if(!ch.opened&&Math.hypot(player.x-ch.x,player.y-ch.y)<1.35)return'Open Treasure Chest';
    }
    for(const n of DungeonLoot.nodes){
      if(n.charges>0&&Math.hypot(player.x-n.x,player.y-n.y)<1.35)return`Mine ${n.kind==='crystal'?'Crystal':'Stone'}`;
    }
    return'';
  },

  interact(player){
    if(!this.active||!this.layout)return false;
    const api=PW.worldApi;

    if(Math.hypot(player.x-this.layout.spawnPoint.x,player.y-this.layout.spawnPoint.y)<1.4||
       Math.hypot(player.x-this.layout.exitPoint.x,player.y-this.layout.exitPoint.y)<1.4){
      this.exitDungeon(false);
      return true;
    }

    const en=DungeonEnemy.findNearestEnemy(player.x,player.y,2.1);
    if(en){
      const dmg=api&&api.getAttackPower?api.getAttackPower():18;
      DungeonEnemy.damageEnemy(en,dmg,player.x,player.y);
      return true;
    }

    for(const ch of DungeonLoot.chests){
      if(!ch.opened&&Math.hypot(player.x-ch.x,player.y-ch.y)<1.45){
        DungeonLoot.openChest(ch);
        return true;
      }
    }

    for(const n of DungeonLoot.nodes){
      if(n.charges>0&&Math.hypot(player.x-n.x,player.y-n.y)<1.45){
        DungeonLoot.mineNode(n);
        return true;
      }
    }
    return false;
  },

  update(dt,player){
    if(!this.active)return;
    const comp=PW.bots&&PW.bots.getCompanion?PW.bots.getCompanion():null;
    TrapSystem.update(dt,player,comp);
    DungeonEnemy.update(dt,player);
  },

  render(ctx,player,elapsed){
    if(!this.active)return;
    const comp=PW.bots&&PW.bots.getCompanion?PW.bots.getCompanion():null;
    MazeRenderer.render(ctx,this.layout,player,comp,elapsed);
  },

  buildDungeonMinimap(){
    if(!this.layout)return;
    const N=this.layout.size;
    const cv=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(N,N):document.createElement('canvas');
    cv.width=N;cv.height=N;
    const c=cv.getContext('2d');
    c.fillStyle='#090d16';c.fillRect(0,0,N,N);
    for(let y=0;y<N;y++){
      for(let x=0;x<N;x++){
        const t=this.layout.grid[y*N+x];
        if(t===0)continue;
        c.fillStyle=t===4?'#701a75':t===3?'#0369a1':'#475569';
        c.fillRect(x,y,1,1);
      }
    }
    this.minimapCv=cv;
  },

  drawMinimap(mc,mmW,mmH,player){
    if(!this.active||!this.minimapCv||!this.layout)return false;
    const N=this.layout.size;
    mc.clearRect(0,0,mmW,mmH);
    mc.drawImage(this.minimapCv,0,0,N,N,0,0,mmW,mmH);
    const sx=mmW/N,sy=mmH/N;

    mc.fillStyle='#38bdf8';
    mc.fillRect(Math.round(this.layout.spawnPoint.x*sx)-2,Math.round(this.layout.spawnPoint.y*sy)-2,4,4);
    mc.fillStyle='#4ade80';
    mc.fillRect(Math.round(this.layout.exitPoint.x*sx)-2,Math.round(this.layout.exitPoint.y*sy)-2,4,4);

    mc.fillStyle='#fbbf24';
    for(const ch of DungeonLoot.chests){
      if(!ch.opened)mc.fillRect(Math.round(ch.x*sx)-1,Math.round(ch.y*sy)-1,3,3);
    }

    for(const e of DungeonEnemy.enemies){
      if(e.hp<=0)continue;
      mc.fillStyle=e.isBoss?'#f43f5e':'#fb7185';
      const r=e.isBoss?4:2;
      mc.fillRect(Math.round(e.x*sx)-1,Math.round(e.y*sy)-1,r,r);
    }

    mc.fillStyle='#ffffff';
    mc.fillRect(Math.round(player.x*sx)-2,Math.round(player.y*sy)-2,5,5);
    mc.fillStyle='#ef4444';
    mc.fillRect(Math.round(player.x*sx)-1,Math.round(player.y*sy)-1,3,3);
    return true;
  },

  serialize(){
    return{
      gates:GateManager.gates.map(g=>({id:g.id,x:g.x,y:g.y,difficulty:g.difficulty,seed:g.seed,cleared:!!g.cleared})),
      active:this.active,
      difficulty:this.difficulty,
      seed:this.seed,
      returnPos:this.returnPos
    };
  },

  restore(saved){
    if(!saved||!Array.isArray(saved.gates)||saved.gates.length===0){
      this.resetOverworld();
      return;
    }
    GateManager.gates=saved.gates.map(g=>({
      id:g.id||GateManager.nextId++,
      x:Number(g.x)||45,
      y:Number(g.y)||45,
      difficulty:DIFFICULTIES[g.difficulty]?g.difficulty:'EASY',
      seed:(g.seed>>>0)||12345,
      cleared:!!g.cleared,
      reach:44
    }));
    this.active=false;
    this.layout=null;
    if(saved.active&&saved.seed&&DIFFICULTIES[saved.difficulty]){
      this.returnPos=saved.returnPos||{x:50,y:51};
      this.enterGate({
        id:0,
        x:this.returnPos.x,
        y:this.returnPos.y,
        difficulty:saved.difficulty,
        seed:saved.seed>>>0
      });
    }
  },

  resetOverworld(seed=2026){
    this.active=false;
    this.layout=null;
    this.returnPos=null;
    GateManager.reset(seed);
  }
};

PW.dungeon={
  DIFFICULTIES,
  DUNGEON_SIZE,
  GateManager,
  DungeonGenerator,
  MazeRenderer,
  TrapSystem,
  DungeonLoot,
  DungeonEnemy,
  DungeonManager,
  get active(){return DungeonManager.active;}
};
})();