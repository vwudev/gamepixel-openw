/* Pixel World P08f - validated async asset loader.
   Atlas is the single source of truth. Shared spritesheets are fetched once,
   then each animation region is checked against the decoded image dimensions. */
(function(){
'use strict';
const PW=window.PW=window.PW||{};
const atlas=window.PW_ATLAS||{stills:{},anims:{}};
const A={_srcs:{},atlas,images:{},failed:[],errors:[],total:0,done:0,ready:false,base:'assets/'};

function validate(id,e,im){
  if(!im||!im.naturalWidth||!im.naturalHeight)return 'image decode failed';
  if(e.fw){
    const fw=Number(e.fw),fh=Number(e.fh),cols=Number(e.cols),n=Number(e.n);
    const row0=Number(e.row0||0),rows=Math.ceil(n/cols);
    if(!Number.isInteger(fw)||!Number.isInteger(fh)||!Number.isInteger(cols)||
       !Number.isInteger(n)||!Number.isInteger(row0)||fw<=0||fh<=0||cols<=0||n<=0||row0<0)
      return 'invalid frame metadata';
    if(n>cols*rows)return 'invalid frame count';
    const needW=fw*cols,needH=fh*(row0+rows);
    if(im.naturalWidth<needW||im.naturalHeight<needH)
      return `sheet too small: got ${im.naturalWidth}x${im.naturalHeight}, need at least ${needW}x${needH}`;
    if(e.sheetW&&im.naturalWidth!==e.sheetW)
      return `sheet width mismatch: got ${im.naturalWidth}, expected ${e.sheetW}`;
    if(e.sheetH&&im.naturalHeight!==e.sheetH)
      return `sheet height mismatch: got ${im.naturalHeight}, expected ${e.sheetH}`;
    if(e.sheetRows&&Math.ceil(im.naturalHeight/fh)!==e.sheetRows)
      return `sheet row mismatch: got ${Math.ceil(im.naturalHeight/fh)}, expected ${e.sheetRows}`;
    return '';
  }
  if(e.w&&im.naturalWidth!==e.w)return `width mismatch: got ${im.naturalWidth}, expected ${e.w}`;
  if(e.h&&im.naturalHeight!==e.h)return `height mismatch: got ${im.naturalHeight}, expected ${e.h}`;
  return '';
}
function load(id,e){
  A.total++;
  let p=A._srcs[e.src];
  if(!p){
    p=A._srcs[e.src]=new Promise(resolve=>{
      const im=new Image();
      im.onload=()=>resolve(im);
      im.onerror=()=>resolve(null);
      im.src=A.base+e.src;
    });
  }
  return p.then(im=>{
    const problem=validate(id,e,im);
    if(problem){
      const msg=`${id} (${e.src}): ${problem}`;
      A.failed.push(id);A.errors.push(msg);
      console.warn('[assets] invalid asset:',msg);
    }else A.images[id]=im;
    A.done++;
  }).catch(err=>{
    const msg=`${id} (${e.src}): ${err&&err.message||err}`;
    A.failed.push(id);A.errors.push(msg);A.done++;
    console.warn('[assets] load error:',msg);
  });
}
A.start=function(){
  A.ready=false;A.failed.length=0;A.errors.length=0;A.total=0;A.done=0;
  const jobs=[];
  for(const [id,e] of Object.entries(atlas.stills))jobs.push(load('s:'+id,e));
  for(const [id,e] of Object.entries(atlas.anims))jobs.push(load('a:'+id,e));
  return Promise.all(jobs).then(()=>{A.ready=true;return A.status();});
};
A.still=id=>{const e=atlas.stills[id],im=A.images['s:'+id];return e&&im?{e,im}:null;};
A.anim=id=>{const e=atlas.anims[id],im=A.images['a:'+id];return e&&im?{e,im}:null;};
A.url=id=>{const e=atlas.stills[id];return e?A.base+e.src:'';};
A.status=()=>`${A.done}/${A.total} assets${A.failed.length?' ('+A.failed.length+' failed)':''}`;
A.diagnostics=()=>({ready:A.ready,total:A.total,done:A.done,failed:A.failed.slice(),errors:A.errors.slice()});
PW.assets=A;
})();