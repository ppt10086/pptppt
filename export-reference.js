/* Self-contained offline reference: approved video, raster timings and stills. */
(() => {
'use strict';
const mime = p => ({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',mp4:'video/mp4'})[/\.([a-z0-9]+)$/i.exec(p)?.[1].toLowerCase()];
const json = v => JSON.stringify(v).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
function validKey(p){return typeof p==='string'&&!/[\x00-\x1f\\?#%]/.test(p)&&!/^(?:[a-z]+:|\/)/i.test(p)&&p.split('/').every(k=>k&&k!=='.'&&k!=='..');}
function bytes(v){
 if(typeof v==='string')return new TextEncoder().encode(v);
 if(v instanceof ArrayBuffer)return new Uint8Array(v);
 if(ArrayBuffer.isView(v))return new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
 throw TypeError('附件格式无效');
}
function base64(d){
 if(typeof d.toBase64==='function')return d.toBase64();
 let k='';for(let j=0;j<d.length;j+=16384)k+=String.fromCharCode(...d.subarray(j,j+16384));return btoa(k);
}
function rasterPlayer({images,controls=true,onEnd}){
 const el=(tag,c,t)=>{const v=document.createElement(tag);if(c)v.className=c;if(t)v.textContent=t;return v;};
 if(!Array.isArray(images)||!images.length)throw Error('缺少静帧');
 const frames=images.filter(v=>v&&typeof v.src==='string'&&Number.isFinite(v.time)).sort((a,b)=>a.time-b.time);
 if(!frames.length||frames[0].time!==0)throw Error('静帧缺少起点');
 const d=frames.at(-1).time, root=el('div','exhibit-motion'), stage=el('div','em-stage raster-stage');
 const imgs=frames.map((f,i)=>{const v=el('img');v.alt='';v.src=f.src;v.style.opacity=i?'0':'1';v.draggable=false;stage.append(v);return v;});
 root.append(stage);
 const go=el('button','secondary','播放'), slider=el('input'), control=el('div','em-controls');
 go.type='button';slider.type='range';slider.min='0';slider.max=String(Math.ceil(d));slider.step='any';slider.value='0';slider.setAttribute('aria-label','关键静帧播放进度');
 const note=el('small','','已确认 JPEG 关键静帧叠化 · 非 PowerPoint 实播');
 if(controls&&d>0){control.append(go,slider,note);root.append(control);}
 let raf=0, elapsed=0, active=false;
 function draw(ms){
  elapsed=Math.max(0,Math.min(d,ms));slider.value=String(elapsed);stage.dataset.elapsedMs=String(elapsed);stage.dataset.durationMs=String(d);
  const next=frames.findIndex(f=>f.time>elapsed);const prev=next<0?frames.length-1:Math.max(0,next-1);
  const transition=next>0?Math.min(380,(frames[next].time-frames[prev].time)/2):0;
  const a=transition?Math.max(0,Math.min(1,1-(frames[next].time-elapsed)/transition)):0;
  imgs.forEach((img,i)=>{img.style.opacity=i===prev?'1':i===next?String(a):'0';});
 }
 function pause(){cancelAnimationFrame(raf);active=false;go.textContent=elapsed===d?'重播':'播放';}
 function play(){
  if(active||!d)return;
  if(elapsed===d)draw(0);
  active=true;go.textContent='暂停';const t=performance.now()-elapsed;
  function tick(now){if(!active)return;draw(now-t);if(elapsed<d)raf=requestAnimationFrame(tick);else{pause();onEnd?.();}}
  raf=requestAnimationFrame(tick);
 }
 go.onclick=()=>active?pause():play();
 slider.oninput=()=>{pause();draw(Number(slider.value));};
 draw(0);
 return {element:root,play,pause,destroy(){pause();root.remove();},async sample(ms){pause();draw(ms);await Promise.all(imgs.map(i=>i.decode()));return {durationMs:d,elapsedMs:ms,kind:d?'approved-raster-cues':'reference-still',cues:frames.map(f=>f.time)};}};
}
const STYLE=`
*{box-sizing:border-box}html{font-family:"Segoe UI","Microsoft YaHei",sans-serif;background:#181522;color:#f8eddb;color-scheme:dark}body{margin:0}header{border-bottom:1px solid #504758;padding:18px 26px}header b,.eyebrow{color:#dafe69;font-size:.75em;letter-spacing:.12em}h1,h2{margin:.3em 0;overflow-wrap:anywhere}p{margin:.4em 0;line-height:1.5}
main{display:grid;grid-template-columns:minmax(0,1fr) minmax(170px,240px);gap:18px;max-width:1280px;margin:auto;padding:20px 26px}.visual{min-width:0}.stage-caption{margin-bottom:10px}#project-note,#parts,#static-note,#motion-description{color:#c3b7c0;font-size:.85em}label{display:grid;gap:6px}button,select{font:inherit;color:inherit;background:#211d2d;border:1px solid #594e64;padding:6px 9px}select{width:100%}#order{display:grid;gap:8px;margin:12px 0}
.sheet{display:grid;gap:4px;text-align:left;width:100%;cursor:pointer}.sheet[aria-pressed=true]{border-color:#dafe69;color:#dafe69}.sheet img,#still{width:100%;display:block;aspect-ratio:16/9;object-fit:contain;background:#0e0d13}.sheet span{font-size:.8em}.em-stage{position:relative;aspect-ratio:16/9;background:#0e0d13;overflow:hidden}.em-stage img,.em-stage video{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}.em-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}.em-controls input{accent-color:#dafe69}.controls{margin:8px 0}[hidden]{display:none!important}
@media(max-width:650px){main{grid-template-columns:1fr;padding:12px}aside{grid-row:1}#order{display:flex;overflow:auto}.sheet{min-width:112px;width:112px}}
`;
function viewer(){
 const $=id=>document.getElementById(id);
 const note=(id,value)=>{$(id).textContent=value??'';};
 const get=p=>typeof p==='string'&&Object.hasOwn(OFFLINE_DATA.assets,p)?OFFLINE_DATA.assets[p]:null;
 const image=p=>{const a=get(p);return a?.[0]?.startsWith('image/')?'data:'+a[0]+';base64,'+a[1]:'';};
 function movie(p){
  const a=get(p);if(a?.[0]!=='video/mp4')return '';
  const raw=atob(a[1]),buf=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)buf[i]=raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([buf],{type:a[0]}));
 }
 function wait(v,n){
  return new Promise((done,fail)=>{
    const tidy=()=>{clearTimeout(timer);v.removeEventListener(n,ok);v.removeEventListener('error',err);};
    const ok=()=>{tidy();done();},err=()=>{tidy();fail(Error('实播读取失败'));};
    const timer=setTimeout(err,7000);
    v.addEventListener(n,ok,{once:true});v.addEventListener('error',err,{once:true});
  });
 }
 function videoPlayer(it,url){
  const root=document.createElement('div');root.className='exhibit-motion';
  const stage=document.createElement('div');stage.className='em-stage';
  const v=document.createElement('video');v.controls=true;v.muted=true;v.playsInline=true;v.preload='auto';
  v.setAttribute('aria-label',it.title+' PowerPoint 实播');
  const still=image(it.poster);if(still)v.poster=still;
  stage.append(v);root.append(stage);
  v.src=url;
  v.addEventListener('timeupdate',()=>note('timecode',v.currentTime.toFixed(3)+'s'));
  return {element:root,pause:()=>v.pause(),destroy(){v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);root.remove();},async sample(ms){
   v.pause();
   if(v.readyState<1)await wait(v,'loadedmetadata');
   v.controls=false;
   const d=Math.round(v.duration*1000*1000)/1000;
   if(!Number.isFinite(d))throw Error('无实播时长');
   const pos=Math.min(Math.max(0,ms/1000),Math.max(0,v.duration-.001));
   if(Math.abs(v.currentTime-pos)>.00025){const ready=wait(v,'seeked');v.currentTime=pos;await ready;}
   if(v.readyState<2)await wait(v,'loadeddata');
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   return {durationMs:d,elapsedMs:ms,kind:'powerpoint-playback',cues:[0,d]};
  }};
 }
 const m=OFFLINE_DATA.manifest,items=Array.isArray(m.items)?m.items:[];
 note('project-title',m.projectName||'演示工程');
 const selector=$('exhibit-selector'), motion=$('motion'),still=$('still'),list=$('order'),back=$('back');
 let current=null,selected=-1;
 function open(i){
  const it=items[i];selected=i;current?.destroy();current=null;motion.replaceChildren();list.replaceChildren();
  still.hidden=true;motion.hidden=false;back.hidden=true;
  if(!it){note('exhibit-title','无选中展品');return;}
  note('exhibit-title',it.title);note('motion-description',typeof it.motion==='string'?it.motion:'');
  note('parts',[it.collection,it.category].filter(Boolean).join(' / '));
  const video=movie(it.nativeVideo);
  const src=image(it.poster||it.slides?.[0]?.path);
  const frames=[{src,time:0},...(it.rasterTimeline?it.frames||[]:[]).map(v=>({src:image(v.path),time:v.ms}))];
  if(video){current=videoPlayer(it,video);note('timecode','PowerPoint 实播');}
  else if(src){current=rasterPlayer({images:frames.filter(v=>v.src),controls:true});note('timecode',it.rasterTimeline?'JPEG 关键静帧叠化':'展品静帧');}
  if(current)motion.append(current.element);
  else note('motion','没有可播放的画面');
  for(const [j,s] of (it.slides||[]).entries()){
   const pic=image(s.path);if(!pic)continue;
   const button=document.createElement('button');button.type='button';button.className='sheet';button.setAttribute('aria-pressed','false');
   const img=document.createElement('img');img.src=pic;img.alt='';
   const label=document.createElement('span');label.textContent='第 '+(s.order??j+1)+' 页 · 原第 '+(s.originalPage??j+1)+' 页';
   button.append(img,label);list.append(button);
   button.onclick=()=>{current?.pause();motion.hidden=true;still.src=pic;still.alt=label.textContent;still.hidden=false;back.hidden=false;
    for(const row of list.children)row.setAttribute('aria-pressed',String(row===button));};
  }
 }
 items.forEach((it,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=(i+1)+' · '+it.title;selector.append(o);});
 selector.disabled=!items.length;selector.onchange=()=>open(Number(selector.value));
 back.onclick=()=>{still.hidden=true;motion.hidden=false;back.hidden=true;for(const row of list.children)row.setAttribute('aria-pressed','false');};
 open(0);
 window.MuseumReplay=Object.freeze({async sample(exhibit,ms){
  if(!Number.isInteger(exhibit)||exhibit<1||exhibit>items.length||!Number.isFinite(ms)||ms<0)throw RangeError('Unknown frame');
  if(selected!==exhibit-1){selector.value=String(exhibit-1);open(exhibit-1);}
  if(!still.hidden)back.click();
  if(!current)throw Error('缺少可播放素材');
  const state=await current.sample(ms);await document.fonts.ready;return state;
 }});
}
function build({manifest,files}){
 if(!manifest||!Array.isArray(files))throw Error('无有效工程清单');
 const assets=Object.create(null);
 for(const [p,data] of files){const m=validKey(p)&&mime(p);if(m&&!Object.hasOwn(assets,p))assets[p]=[m,base64(bytes(data))];}
 const payload=json({manifest,assets});
 const js=("const OFFLINE_DATA=JSON.parse(document.getElementById('bundle').textContent);"+rasterPlayer.toString()+";("+viewer.toString()+")();").replace(/<\/script/gi,'<\\/script');
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; media-src blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
 '<title>版式博物馆 · 离线参考</title><style>'+STYLE+'</style></head><body>'+
 '<header><b>SLIDE MUSEUM / OFFLINE REFERENCE</b><h1 id="project-title"></h1><p id="project-note">可离线看实播或静帧，不需要服务器。</p></header>'+
 '<main><section class="visual"><div class="stage-caption"><span class="eyebrow">展厅参考</span><h2 id="exhibit-title"></h2><span id="parts"></span> · <span id="timecode"></span></div><div id="motion"></div><img id="still" alt="" hidden><div class="controls"><button type="button" id="back" hidden>返回展品参考</button></div><p id="motion-description"></p></section>'+
 '<aside><label><span class="eyebrow">展品</span><select id="exhibit-selector"></select></label><p id="static-note">静帧按工作台拼装顺序排列。</p><div id="order"></div></aside></main>'+
 '<script id="bundle" type="application/json">'+payload+'</script><script>'+js+'</script></body></html>';
}
window.ExportReference=Object.freeze({build,rasterPlayer});
})();
