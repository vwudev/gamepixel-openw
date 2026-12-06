/* Pixel World P3 - sprite & animation drawing. Pure rendering; no game logic. */
(function(){
'use strict';
const PW=window.PW,A=PW.assets;
const S=PW.sprites={};
// Draw a still anchored at its ground point (x,y in logical px). Returns false if the asset is unavailable.
S.still=function(ctx,id,x,y,o){
  const s=A.still(id);if(!s)return false;o=o||{};const e=s.e,k=(o.scale||1)/e.scale,w=e.w*k,h=e.h*k;
  const f=o.flip?-1:1;
  ctx.save();if(o.alpha!=null)ctx.globalAlpha=o.alpha;if(o.filter&&'filter' in ctx)ctx.filter=o.filter;
  ctx.translate(Math.round(x),Math.round(y));if(f<0)ctx.scale(-1,1);
  ctx.drawImage(s.im,-e.ax*k,-e.ay*k,w,h);ctx.restore();return true;
};
// Draw frame of an animation. t = seconds; o.phase offsets the loop.
S.frame=function(id,t){const a=A.anim(id);if(!a)return null;const e=a.e,i=Math.floor(t*e.fps)%e.n;return {a,i:i<0?i+e.n:i};};
S.anim=function(ctx,id,t,x,y,o){
  const f=S.frame(id,t+((o&&o.phase)||0));if(!f)return false;o=o||{};
  const e=f.a.e,k=(o.scale||1)/e.scale,col=f.i%e.cols,row=(f.i/e.cols)|0;
  let alpha=o.alpha==null?1:o.alpha;
  if(e.fade){const d=Math.min(f.i,e.n-1-f.i);if(d<e.fade)alpha*=(d+1)/(e.fade+1);}
  ctx.save();ctx.globalAlpha=alpha;if(e.blend==='add')ctx.globalCompositeOperation='lighter';
  ctx.translate(Math.round(x),Math.round(y));if(o.flip)ctx.scale(-1,1);
  ctx.drawImage(f.a.im,col*e.fw,row*e.fh,e.fw,e.fh,-e.ax*k,-e.ay*k,e.fw*k,e.fh*k);ctx.restore();return true;
};
S.shadow=function(ctx,x,y,rx,a){ctx.save();ctx.globalAlpha=a==null?.28:a;ctx.fillStyle='#0b1410';ctx.beginPath();ctx.ellipse(Math.round(x),Math.round(y),rx,rx*.4,0,0,6.2832);ctx.fill();ctx.restore();};
S.glow=function(ctx,x,y,r,a,col){const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col||'rgba(255,170,70,1)');g.addColorStop(1,'rgba(255,120,30,0)');ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=a;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.restore();};
})();
