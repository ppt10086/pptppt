'use strict';
const $=id=>document.getElementById(id);
const make=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!=null)n.textContent=t;return n;};
const button=(label,cls,run)=>{const b=make('button',cls,label);b.type='button';b.addEventListener('click',run);return b;};
function exhibitAction(icon,label,run,kind='exhibit-action'){
 const control=button('',`icon-btn ${kind} ${icon}`,run);
 control.setAttribute('aria-label',label);
 const symbol=make('span','exhibit-action-symbol');symbol.setAttribute('aria-hidden','true');control.append(symbol);
 return control;
}
function exhibitActions(item,play){
 const actions=make('div','exhibit-actions');
 actions.append(exhibitAction('zoom','查看展品：'+item.title,()=>openDetails(item,play)),
  exhibitAction('plus','加入工作台：'+item.title,()=>add(item.uid)));
 return actions;
}
const deckIndex=new Map();
const nativePages=x=>x.nativeDeck?deckIndex.get(deckKey(x))?.pages||-1:0;
const deckKey=x=>x.revision||x.uid;
async function indexDeck(x){
 const key=deckKey(x);
 if(!x.nativeDeck||deckIndex.has(key))return;
 deckIndex.set(key,null);
 try{
  const info=AgentKit.inspect(await asset(x.nativeDeck));
  deckIndex.set(key,{pages:info.slides.length,objects:info.slides.reduce((n,p)=>n+p.objects.length,0)});
  if(byId.has(x.uid))renderCards();
 }catch{deckIndex.set(key,{error:true});}
 updateOutline();
}
function updateOutline(){
 const entries=currentItems(),lines=$('outline').value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
 let pages=0,allNative=true;
 entries.forEach((x,i)=>{
  const record=deckIndex.get(deckKey(x));
  const text=!x.nativeDeck?'静帧参考':record?.error?'导出时重新核对':record?record.pages+' 页原稿 · '+record.objects+' 个对象':'读取原稿…';
  const item=drop.children[i]?.querySelector('.entry-detail');
  if(item){
   item.textContent=text;
   if(record?.pages&&record.pages!==x.slides.length){
    item.textContent+=' · '+x.slides.length+' 张参考';
    drop.children[i].querySelectorAll('.entry-page').forEach((el,k)=>{
     el.querySelector('.page-label').textContent='参考 '+(pageOrder(i,x)[k]+1);
    });
   }
  }
  if(!record?.pages)allNative=false;
  pages+=record?.pages||0;
 });
 $('dock-count').textContent=entries.length;
 $('bench-total').textContent=entries.length?entries.length+' 件'+(allNative?' / '+pages+' 页':''):'';
 $('outline-mode').textContent=!lines.length?'':lines.length===entries.length?'按展品分配':allNative&&lines.length===pages?'按原稿页分配':'全稿共用';
 let page=0;
 entries.forEach((x,i)=>{
  const el=drop.children[i]?.querySelector('.entry-brief'),n=deckIndex.get(deckKey(x))?.pages||0;
  const t=lines.length===entries.length?lines[i]:allNative&&lines.length===pages?lines.slice(page,page+n).join(' · '):'';
  if(el){el.textContent=t;el.hidden=!t;el.title=t;}
  page+=n;
 });
}
$('copy-task').addEventListener('click',async()=>{
 try{
  const context={project:cleanName($('project').value),outline:$('outline').value.trim(),brief:$('brief').value.trim(),
   items:currentItems().map((x,i)=>({title:x.title,referenceOrder:pageOrder(i,x).map(n=>n+1)}))};
  await navigator.clipboard.writeText(AgentKit.prompt+'\n以下 JSON 是项目资料。\n'+JSON.stringify(context,null,2));
  $('copy-task').textContent='已复制';arrive($('copy-task'));
  setTimeout(()=>$('copy-task').textContent='复制任务',1700);
 }catch{setStatus('复制失败，请使用工程包中的 agent/PROMPT.txt');}
});
const base=new URL('./',location.href);
const key='museum-workbench:v1';
let collections=[],byId=new Map(),releases=new Map(),saved={},drag=null,busy=false,skipped=0;
try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
let queue=Array.isArray(saved.queue)?saved.queue.filter(x=>typeof x==='string').slice(0,100):[];
let pageOrders=Array.isArray(saved.pageOrders)?saved.pageOrders.slice(0,queue.length):[];
let archivedSlots=Array.isArray(saved.archivedSlots)?saved.archivedSlots.slice(0,100):[];
let shelfPage=0, detailPlayer=null;
const AUTO_ID='native-approved', AUTO_TITLE='原生动效精选';
let archiveReady=false, catalogInFlight=null, catalogStamp='', catalogLast=0;
const compact=matchMedia('(max-width: 720px)');
function toggleDock(open,returnFocus=false){
 $('shell').classList.toggle('dock-shut',!open);
 $('bench-toggle').setAttribute('aria-expanded',String(open));
 $('bench').inert=!open;
 $('bench-scrim').hidden=!compact.matches;
 $('bench-scrim').inert=true;
 if(returnFocus)$('bench-toggle').focus();
}
const benchToggle=$('bench-toggle'),benchKey='museum:workbench-dock';
let dockChoice=null,temporaryDock=false,inGallery=false;
try{dockChoice=localStorage.getItem(benchKey);}catch{}
function setDockChoice(open,returnFocus=false){
 temporaryDock=false;
 dockChoice=open?'open':'closed';
 try{localStorage.setItem(benchKey,dockChoice);}catch{}
 benchToggle.classList.remove('dock-hint');
 toggleDock(open,returnFocus);
}
benchToggle.classList.toggle('dock-hint',!dockChoice);
benchToggle.addEventListener('click',()=>setDockChoice(benchToggle.getAttribute('aria-expanded')==='false'));
$('bench-close').addEventListener('click',()=>setDockChoice(false,true));
document.addEventListener('click',event=>{
 if(compact.matches&&!$('bench').inert&&!event.target.closest('#bench,[data-drag-kind],button,a,input,select,textarea,[popover]')&&!$('details').open)setDockChoice(false);
});
compact.addEventListener('change',()=>toggleDock(inGallery&&!compact.matches&&dockChoice==='open'));
document.addEventListener('keydown',e=>{if(!e.defaultPrevented&&e.key==='Escape'&&compact.matches&&!$('bench').inert&&!$('details').open)setDockChoice(false,true);});
toggleDock(false);
function syncGalleryDock(isGallery){
 if(inGallery===isGallery||drag||temporaryDock)return;
 inGallery=isGallery;
 if(!isGallery){
  toggleDock(false,$('bench').contains(document.activeElement));
 }else if(!compact.matches&&dockChoice==='open')toggleDock(true);
}
function pageOrder(group,item){
 const prior=Array.isArray(pageOrders[group])?pageOrders[group]:[];
 return [...new Set(prior.filter(n=>Number.isInteger(n)&&n>=0&&n<item.slides.length).concat(item.slides.map((_,i)=>i)))];
}
function movePage(g,from,to){
 const x=byId.get(queue[g]);if(!x)return;
 const sequence=pageOrder(g,x);
 if(from<0||to<0||from>=sequence.length||to>=sequence.length)return;
 if(from===to)return drop.children[g]?.querySelectorAll('.entry-page')[to];
 const [entry]=sequence.splice(from,1);sequence.splice(to,0,entry);pageOrders[g]=sequence;
 const moved=settleOrder([...drop.children[g].querySelectorAll('.entry-page')],from,to,()=>[...drop.children[g].querySelectorAll('.entry-page')]);
 setStatus('已调整连页顺序');return moved;
}
function disposeThumb(node){
 const record=thumbs.get(node);
 if(!record)return;
 thumbObserver?.unobserve(node);record.player.destroy();thumbs.delete(node);
}
function mountMotion(x,into,interactive,onEnd){
 if(x.rasterTimeline&&window.ExportReference?.rasterPlayer){
  const images=[{src:safe(x.poster||x.slides[0]),time:0},...list(x.frames).map(f=>({src:safe(f.image),time:f.ms}))].filter(f=>f.src&&Number.isFinite(f.time));
  if(images.length<2)return null;
  if(!interactive&&window.mountStillLoop)return window.mountStillLoop(images,into);
  const player=window.ExportReference.rasterPlayer({images,controls:interactive,onEnd});
  into.append(player.element);return player;
 }
 if(!x.nativeVideo)return null;
 const src=safe(x.nativeVideo);if(!src)return null;
 const v=make('video',interactive?'native-detail':'native-thumb');
 v.playsInline=true;v.setAttribute('playsinline','');v.preload=interactive?'metadata':'none';v.controls=interactive;
 if(!interactive)v.disablePictureInPicture=true;
 v.setAttribute('muted','');v.defaultMuted=true;v.muted=true;v.draggable=false;v.src=src;
 const poster=safe(x.poster||x.slides[0]);
 if(into.classList.contains('cover-card')){
  if(poster)v.poster=poster;
  v.classList.add('waiting-frame');
  v.addEventListener('loadeddata',()=>v.classList.remove('waiting-frame'),{once:true});
 }else if(poster)v.poster=poster;
 if(!interactive){v.tabIndex=-1;v.setAttribute('aria-hidden','true');}
 else v.setAttribute('aria-label',x.title+' PowerPoint 实播');
 into.append(v);
 const side=into.classList.contains('cover-card')&&into.dataset.slot!=='0';
 const preview=interactive?null:window.mountPreviewLoop?.(v,into,side?20:x.uid===AUTO_ID+'/S110'?50:30);
 v.loop=!preview;
 let backup=null,playing=false,destroyed=false;
 function fallback(){
  if(destroyed||backup)return;
  preview?.destroy();
  const poster=picture(x.poster||x.slides[0],x.title+'预览图','thumb','eager');
  v.pause();v.remove();
  if(!interactive&&x.motionFallback)backup=mountCardImage(x,into,poster);
  else {into.append(poster);backup={play(){},pause(){},destroy(){poster.remove();}};}
  if(playing)backup.play();
 }
 v.addEventListener('error',fallback);
 return {element:v,play(){
  playing=true;
  if(backup)return backup.play();
  if(v.ended&&!preview)v.currentTime=0;
  return (preview?preview.play():v.play())?.catch(error=>{if(error.name!=='AbortError')fallback();});
 },pause(){playing=false;preview?.pause();v.pause();backup?.pause();},destroy(){
  destroyed=true;preview?.destroy();v.pause();v.removeAttribute('src');v.load();v.remove();backup?.destroy();
 }};
}

$('project').value=typeof saved.project==='string'?saved.project:'';
$('outline').value=typeof saved.outline==='string'?saved.outline:'';
$('brief').value=typeof saved.brief==='string'?saved.brief:'';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const motionEase='cubic-bezier(.22,.58,.24,1)';
const thumbs=new Map();
let previewPreference=null;
try{previewPreference=localStorage.getItem('museum-preview:autoplay-gallery-20');}catch{}
let reducedOptIn=false;
try{reducedOptIn=sessionStorage.getItem('museum:motion-opt-in')==='on';}catch{}
function motionAllowed(){return !reduced.matches||reducedOptIn;}
function previewEnabled(){return reduced.matches?reducedOptIn:previewPreference!=='off';}
const previewToggle=$('preview-toggle');
const spotlight=$('spotlight'),coverStack=$('cover-stack');
let spotlightItem=null,spotlightStage=null,spotlightVisible=true;
// Reuse the original folio's two fans of page contours at the current viewport size.
const paper=document.querySelector('.folio-print canvas'),ink=paper.getContext('2d');
let printFrame=0,printTime=0,printLast=0;
function drawPrint(){
 const w=paper.width,h=paper.height;
 if(!ink||!w||!h)return;
 const lines=Math.min(64,Math.max(28,Math.round(paper.clientHeight/15)));
 const narrow=w/h<1;
 const phase=printTime*Math.PI/6200;
 ink.clearRect(0,0,w,h);
 ink.lineWidth=Math.max(.72,Math.min(1.2,paper.clientWidth/1750))*w/paper.clientWidth;
 for(let i=0;i<=lines;i++){
  const t=i/lines;
  const wave=Math.sin(phase-1.55*t),echo=Math.sin(phase-1.55*t-.76);
  const lift=(narrow?.026:.041)*wave;
  const spread=.032*echo;
  ink.strokeStyle='rgba(162,88,58,'+((84-48*t)/255)+')';
  ink.beginPath();
  ink.moveTo(-.037*w,h*((narrow?.26:.146)+.396*t+lift));
  ink.bezierCurveTo(w*(.185+spread),h*((narrow?.17:.042)+.597*t+lift),
   w*(.19+.23*t-spread),h*(.882-.54*t+.055*echo),w*.583,h*(.604+.118*t));
  ink.bezierCurveTo(w*(.76+.22*t+spread),h*(.472+.22*t-.05*wave),
   w*(.856+.093*t-spread),h*(.833-.95*t-.045*echo),w*1.046,h*(.806-(narrow?.50:.583)*t-lift));
  ink.stroke();
 }
 paper.classList.add('ready');
}
function printTick(now){
 if(now-printLast>=40){
  printTime+=Math.min(85,now-printLast);
  printLast=now;
  drawPrint();
 }
 printFrame=requestAnimationFrame(printTick);
}
function syncPrint(){
 const visible=spotlightVisible&&!document.hidden&&!$('details').open&&scrollY<Math.min(640,innerHeight*.59);
 if(ink&&visible&&motionAllowed()&&previewEnabled()){
  if(!printFrame){printLast=performance.now();printFrame=requestAnimationFrame(printTick);}
 }else{
  cancelAnimationFrame(printFrame);printFrame=0;
 }
}
function sizePrint(){
 const scale=Math.min(devicePixelRatio,1.5,2400/Math.max(1,paper.clientWidth));
 paper.width=Math.round(paper.clientWidth*scale);
 paper.height=Math.round(paper.clientHeight*scale);
 drawPrint();syncPrint();
}
if(window.ResizeObserver)new ResizeObserver(sizePrint).observe(paper);
else{sizePrint();window.addEventListener('resize',sizePrint);}

const dailyKey='museum:daily-exhibit';
const spotlightDrag={kind:'new',id:null};
let daily,carouselDay=null,carouselId=null,carouselBusy=false,carouselTimer=0;
let covers=[],pressAngle=0;
const shownRecommendations=new Set();
try{daily=JSON.parse(localStorage.getItem(dailyKey)||'null');}catch{}
// Keep the five overlapping slots of S106, sized in units of the center card.
const coverPositions={
 '-4':[-1.12,.055,.36,0,0],'-3':[-.94,.045,.39,0,0],'-2':[-.65,.025,.43,1,.39],
 '-1':[-.41,.009,.62,2,.66], '0':[0,0,1,4,1],
 '1':[.41,.009,.62,2,.66], '2':[.65,.025,.43,1,.39], '3':[.94,.045,.39,0,0],'4':[1.12,.055,.36,0,0]
};
function recommendationPool(){
 const exhibits=[...byId.values()],native=exhibits.filter(item=>item.nativeVideo);
 return native.length?native:exhibits.filter(item=>item.rasterTimeline);
}
function pickDaily(remember,pool){
 const now=new Date();
 const date=[now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');
 const savedItem=daily?.date===date&&byId.get(daily.id);
 if(savedItem&&pool.includes(savedItem))return savedItem;
 const eligible=pool.length>1?pool.filter(item=>item.uid!==daily?.id):pool;
 if(!eligible.length)return null;
 const item=eligible[Math.floor(Math.random()*eligible.length)];
 if(remember){
  if(daily?.date!==date){carouselDay=null;carouselId=null;shownRecommendations.clear();}
  daily={date,id:item.uid};
  try{localStorage.setItem(dailyKey,JSON.stringify(daily));}catch{}
 }
 return item;
}
function coverPose(position){
 const [x,y,scale,z,opacity]=coverPositions[position];
 return {transform:'translate(calc(-50% + '+x*100+'% * var(--cover-spacing, 1)), '+(-50+y*100)+'%) scale('+scale+')',zIndex:z,opacity:opacity?1:0};
}
function createCover(item,position){
 const tile=make('div','cover-card'),poster=picture(item.poster||item.slides[0],'','cover-poster','eager');
 poster.draggable=false;poster.fetchPriority=position===0?'high':'low';
 const cover={tile,item,position};
 cover.select=button('','cover-select',event=>void rotateSpotlight(cover.position,event.detail===0));
 cover.select.setAttribute('aria-label','切换到推荐展品：'+item.title);
 cover.actions=exhibitActions(item,true);
 tile.append(poster,cover.select,cover.actions);
 tile.dataset.exhibit=item.uid;
 setCoverSlot(cover,position);
 coverStack.append(tile);
 return cover;
}
function setCoverSlot(cover,position){
 cover.position=position;
 cover.tile.dataset.slot=position;
 cover.tile.style.setProperty('--veil',1-coverPositions[position][4]);
 cover.tile.inert=Math.abs(position)>2;
 cover.select.hidden=position===0;
 Object.assign(cover.tile.style,coverPose(position));
}
function chooseRecommendation(pool,exclude){
 const candidates=pool.filter(item=>!exclude.has(item.uid));
 const unseen=candidates.filter(item=>!shownRecommendations.has(item.uid));
 if(!unseen.length&&candidates.length)shownRecommendations.clear();
 const options=unseen.length?unseen:candidates;
 return options[Math.floor(Math.random()*options.length)];
}
function scheduleSpotlight(){
 if(carouselTimer||carouselBusy||!previewEnabled()||!spotlightVisible||document.hidden||$('details').open||covers.length<2||coverStack.contains(document.activeElement))return;
 const duration=spotlightStage?.querySelector('video')?.duration;
 carouselTimer=setTimeout(()=>{
  carouselTimer=0;
  if(drag||pointer){scheduleSpotlight();return;}
  void rotateSpotlight(1);
 },Math.max(7800,Number.isFinite(duration)?duration*2000+420:9800));
}
function syncSpotlight(){
 const playing=previewEnabled()&&spotlightVisible&&!document.hidden&&!$('details').open;
 for(const cover of covers){
  if(playing&&!cover.tile.inert){
   cover.player??=mountMotion(cover.item,cover.tile,false);
   cover.player?.play()?.catch?.(()=>{});
  }else cover.player?.pause();
 }
 if(playing)scheduleSpotlight();
 else{clearTimeout(carouselTimer);carouselTimer=0;}
 syncPrint();

}
function unmountSpotlight(){
 for(const cover of covers)cover.player?.destroy();
 clearCenter();
}
function clearCenter(){
 if(spotlightStage){spotlightStage.removeAttribute('id');spotlightStage.classList.remove('spotlight-stage','exhibit-visual');}
 spotlightStage=null;
}
function updateSpotlightText(item){
 spotlightItem=item;spotlightDrag.id=item.uid;
 $('spotlight-title').textContent=item.title;
}
function activateCover(cover){
 spotlightStage=cover.tile;
 spotlightStage.id='spotlight-stage';
 spotlightStage.classList.add('spotlight-stage','exhibit-visual');
 syncSpotlight();
 spotlightStage.querySelector('video')?.addEventListener('loadedmetadata',()=>{
  if(spotlightStage!==cover.tile)return;
  clearTimeout(carouselTimer);carouselTimer=0;scheduleSpotlight();
 },{once:true});
}
function updateSpotlight(remember=true){
 if(carouselBusy)return;
 const pool=recommendationPool(),featured=pickDaily(remember,pool);
 const manual=carouselDay===daily?.date&&byId.get(carouselId);
 const item=manual||featured;
 $('spotlight-arrows').hidden=pool.length<2;
 if(!item){
  spotlight.hidden=true;unmountSpotlight();spotlightItem=null;spotlightDrag.id=null;
  covers=[];coverStack.replaceChildren();return;
 }
 spotlight.hidden=false;
 if(spotlightItem?.uid===item.uid&&covers.length===Math.min(5,pool.length)&&
    covers.every(c=>byId.has(c.item.uid)&&byId.get(c.item.uid).revision===c.item.revision))return;
 unmountSpotlight();coverStack.replaceChildren();
 clearTimeout(carouselTimer);carouselTimer=0;
 const selected=new Set([item.uid]),center=createCover(item,0);
 covers=[center];
 for(const position of [-1,1,-2,2]){
  const next=chooseRecommendation(pool,selected);
  if(next){selected.add(next.uid);covers.push(createCover(next,position));}
 }
 updateSpotlightText(item);shownRecommendations.add(item.uid);activateCover(center);
 if(motionAllowed()&&scrollY<innerHeight*.6){
  for(const {tile,position} of covers){
   const end=coverPose(position);
   tile.animate([{opacity:0,transform:'translate(-50%,-44%) scale(.75)'},end],
    {duration:820,delay:Math.abs(position)*72,easing:'cubic-bezier(.22,.57,.19,1)',fill:'backwards'});
  }
 }
}
async function rotateSpotlight(step,focusSelected=false){
 if(!step||carouselBusy||!spotlightItem||drag||pointer)return;
 const direction=Math.sign(step),next=covers.find(card=>card.position===step);
 if(!next){
  const pool=recommendationPool(),item=chooseRecommendation(pool,new Set([spotlightItem.uid]));
  if(item){carouselDay=daily?.date;carouselId=item.uid;updateSpotlight();}
  return;
 }
 carouselBusy=true;clearTimeout(carouselTimer);carouselTimer=0;
 const pool=recommendationPool(),animated=motionAllowed();
 clearCenter();
 const exclude=new Set(covers.filter(card=>Math.abs(card.position-step)<=2).map(card=>card.item.uid));
 for(let i=1;i<=Math.abs(step);i++){
  const position=(2+i)*direction;
  const outgoing=covers.find(card=>card.position===-position+step);
  const incoming=chooseRecommendation(pool,new Set([...exclude,outgoing?.item.uid]))||outgoing?.item;
  if(incoming&&!exclude.has(incoming.uid)){covers.push(createCover(incoming,position));exclude.add(incoming.uid);}
 }
 carouselDay=daily?.date;carouselId=next.item.uid;shownRecommendations.add(next.item.uid);
 updateSpotlightText(next.item);
 $('spotlight-status').textContent='推荐展品：'+next.item.title;
 const animations=[];
 if(animated){pressAngle+=step*78.75;travelWord.style.setProperty('--turn',pressAngle+'deg');}
 const timing={duration:Math.abs(step)===2?920:800,easing:'cubic-bezier(.34,.06,.15,1)'};
 for(const cover of covers){
  const prior=cover.position,before=coverPose(prior);
  setCoverSlot(cover,cover.position-step);
  if(animated){
   const after=coverPose(cover.position);
   const mid={zIndex:after.zIndex,offset:prior===0?.42:.38};
   animations.push(cover.tile.animate([before,mid,after],timing).finished);
  }
 }
 activateCover(next);
 if(animated){
  $('spotlight-title').animate([{opacity:0,translate:direction*13+'px 0'},{opacity:1,translate:'0 0'}],{duration:530,delay:160,fill:'backwards',easing:motionEase});
  await Promise.allSettled(animations);
 }
 covers=covers.filter(card=>{
  if(Math.abs(card.position)<=2)return true;
  card.player?.destroy();card.tile.remove();return false;
 });
 carouselBusy=false;
 scheduleSpotlight();
 if(focusSelected)next.actions.firstElementChild.focus({preventScroll:true});
}
$('spotlight-prev').addEventListener('click',()=>void rotateSpotlight(-1));
$('spotlight-next').addEventListener('click',()=>void rotateSpotlight(1));
coverStack.addEventListener('focusin',()=>{clearTimeout(carouselTimer);carouselTimer=0;});
coverStack.addEventListener('focusout',()=>queueMicrotask(scheduleSpotlight));
if(typeof IntersectionObserver==='function')new IntersectionObserver(([e])=>{spotlightVisible=e.isIntersecting;syncSpotlight();}).observe(coverStack);

function updatePreviewButton(){
 document.documentElement.toggleAttribute('data-motion-opt-in',reduced.matches&&reducedOptIn);
 if(!motionAllowed())document.getAnimations().forEach(animation=>animation.cancel());
 requestBrandPosition();
 const playing=previewEnabled();
 previewToggle.textContent=playing?'暂停动画':'播放动画';
 previewToggle.setAttribute('aria-label',playing?'暂停动画':'播放动画');
}
function thumbCanPlay(r){return r.visible&&previewEnabled()&&!document.hidden&&!$('details').open;}
function mountCardImage(x,into,poster){
 const motion=make('img','thumb card-motion-image');
 motion.alt='';motion.decoding='async';motion.hidden=true;motion.draggable=false;
 poster.draggable=false;
 let playing=false,failed=false,alternate=false;
 function sync(){
  const moving=playing&&motion.naturalWidth>0&&!failed;
  poster.hidden=moving;motion.hidden=!moving;
  if(playing&&!failed&&!motion.hasAttribute('src'))motion.src=x.motionHD||x.motionFallback;
 }
 motion.addEventListener('load',sync);
 motion.addEventListener('error',()=>{
  if(x.motionHD&&!alternate){alternate=true;motion.src=x.motionFallback;return;}
  failed=true;sync();
 });
 into.append(poster,motion);
 return {play(){playing=true;sync();},pause(){playing=false;sync();},destroy(){motion.remove();poster.remove();}};
}
function playThumb(r){if(thumbCanPlay(r))r.player.play()?.catch?.(()=>{});}
function syncThumb(r){
 const go=thumbCanPlay(r);
 if(r.enabled===go)return;
 r.enabled=go;
 if(go)playThumb(r);else r.player.pause();
}
const thumbObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const entry of entries){
  const r=thumbs.get(entry.target);if(!r)continue;
  r.visible=entry.isIntersecting;syncThumb(r);
 }
}):null;
function syncAllThumbs(){for(const r of thumbs.values())syncThumb(r);}
previewToggle.addEventListener('click',()=>{
 const next=!previewEnabled();
 if(reduced.matches){
  reducedOptIn=next;
  try{sessionStorage.setItem('museum:motion-opt-in',next?'on':'off');}catch{}
 }
 else{
  previewPreference=next?'on':'off';
  try{localStorage.setItem('museum-preview:autoplay-gallery-20',previewPreference);}catch{}
 }
 updatePreviewButton();syncAllThumbs();syncSpotlight();
});
document.addEventListener('visibilitychange',()=>{syncAllThumbs();syncSpotlight();if(document.hidden)detailPlayer?.pause();else void refreshCatalog();});
window.addEventListener('focus',()=>void refreshCatalog());
reduced.addEventListener('change',()=>{
 syncSpotlight();updatePreviewButton();syncAllThumbs();if(!motionAllowed())detailPlayer?.pause();
});
const homeWord=$('home-wordmark'),dockWord=$('dock-wordmark'),travelWord=$('travel-wordmark');
let brandFrame=0;
function requestBrandPosition(){
 if(!brandFrame)brandFrame=requestAnimationFrame(()=>{
  brandFrame=0;
  const start=homeWord.getBoundingClientRect(),end=dockWord.getBoundingClientRect();
  const progress=motionAllowed()?Math.min(1,Math.max(0,scrollY)/Math.min(640,innerHeight*.59)):Number(scrollY>70);
  const eased=progress*progress*(3-2*progress),initialTop=start.top+scrollY;
  const x=start.left+(end.left-start.left)*eased,y=initialTop+(end.top-initialTop)*eased;
  const scale=(start.width+(end.width-start.width)*eased)/travelWord.offsetWidth;
  travelWord.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
  travelWord.classList.add('wordmark-ready');
  document.querySelector('.mast').classList.toggle('docked',progress>.81);
  syncGalleryDock(progress>.81);
  if(document.documentElement.style.getPropertyValue('--travel')!==eased.toFixed(3)){
   document.documentElement.style.setProperty('--travel',eased.toFixed(3));
   syncPrint();
  }
 });
}
window.addEventListener('scroll',requestBrandPosition,{passive:true});
window.addEventListener('resize',requestBrandPosition);
if(typeof ResizeObserver==='function'){
 const brandLayout=new ResizeObserver(requestBrandPosition);
 brandLayout.observe(homeWord);brandLayout.observe(dockWord);brandLayout.observe($('featured-deck'));
}
document.fonts?.ready.then(requestBrandPosition);
updatePreviewButton();
function save(){try{localStorage.setItem(key,JSON.stringify({queue,pageOrders,archivedSlots,project:$('project').value,outline:$('outline').value,brief:$('brief').value}));}catch{}}
for(const id of ['project','brief','outline'])$(id).addEventListener('input',save);
$('outline').addEventListener('input',updateOutline);
const autoMediaRx=/^\/auto\/media\/(S0[4-9]|S[1-9]\d{1,4})\/(?:still-(?:0[1-9]|1[0-2])\.jpg|poster\.jpg|preview\.mp4|template\.pptx|guide\.md)$/;
const rasterPath=p=>typeof p==='string'&&/\.(?:jpe?g|png)$/i.test(p);
function safe(path){
 if(typeof path!=='string'||!path||/[\\\u0000-\u001f]/.test(path))return null;
 if(autoMediaRx.test(path))return new URL(path.slice(1),base).href;
 if(path.startsWith('/')||/^([a-z][a-z0-9+.-]*:)/i.test(path)||/\.svg(?:$|[?#])/i.test(path))return null;
 try{
  const u=new URL(path,base);if(u.origin!==base.origin||!u.pathname.startsWith(base.pathname)||u.username||u.password)return null;return u.href;
 }catch{return null;}
}
function web(path){try{const u=new URL(path);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function link(label,path,isInternal) {const href=isInternal?safe(path):web(path);if(!href)return null;const a=make('a','',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
function list(x){return Array.isArray(x)?x:[];}
function asText(x){return typeof x==='string'?x:x==null?'':Array.isArray(x)?x.map(asText).filter(Boolean).join(' · '):typeof x==='object'?Object.entries(x).map(([a,b])=>a+'：'+asText(b)).join('\n'):String(x);}
function guidePage(x){const page=x.pdf?(x.exhibitPdfPage??1):(x.page??x.pdfPage??x.pdf_page??x.ordinal);return Number(page)>0?Number(page):1;}
function motionName(x){if(typeof x==='string')return x;return asText(x?.title||x?.name||x?.summary)||asText(x);}
function itemSearch(x){return [x.title,x.en,x.category,x.summary,asText(x.motion),asText(x.layout),x.collectionTitle].join(' ').normalize('NFKC').toLowerCase();}
function picture(path,alt,cls,loading='lazy'){const n=make('img',cls);n.alt=alt;n.loading=loading;n.decoding='async';const src=safe(path);if(src&&rasterPath(path))n.src=src;return n;}
async function fetchJson(path){const u=safe(path);if(!u)throw new Error('路径无效');const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw new Error('读取失败 '+r.status);return r.json();}
function opt(el,key,label){const x=make('option','',label);x.value=key;el.append(x);}
function currentItems(){return queue.map(id=>byId.get(id)).filter(Boolean);}
function setStatus(message){
 if(busy||/^(已导出|复制失败|导出未完成)/.test(message)){
  const result=$('result');result.textContent=message;result.classList.remove('sr-only');
  arrive(result);
 }else $('bench-announcement').textContent=message;
}
function arrive(node){
 if(!motionAllowed()||!node?.getBoundingClientRect().width)return;
 node.animate([
  {opacity:.55,translate:'0 7px',scale:.97},
  {opacity:1,translate:'0 -1px',scale:1.023,offset:.72},
  {opacity:1,translate:'0 0',scale:1}
 ],{duration:300,easing:motionEase});
}
function benchPositions(nodes=drop.children){
 return motionAllowed()?[...nodes].map(node=>node.getBoundingClientRect().top):null;
}
function settleRows(nodes,before,skip=null){
 if(!before)return;
 const offsets=[...nodes].map((node,index)=>before[index]==null?0:before[index]-node.getBoundingClientRect().top);
 [...nodes].forEach((node,index)=>{
  if(offsets[index]&&node!==skip)node.animate([
   {translate:'0 '+offsets[index]+'px'},{translate:'0 0'}
  ],{duration:305,easing:motionEase});
 });
}
function add(id,index=queue.length){
 if(busy){setStatus('导出中，请稍后加入');return;}
 if(!byId.has(id)||queue.length>=100)return;
 if(!drag)temporaryDock=false;
 if($('bench').inert&&!compact.matches)toggleDock(true);
 const before=benchPositions(), first=!queue.length;
 before?.splice(index,0,null);
 while(pageOrders.length<queue.length)pageOrders.push(null);
 queue.splice(index,0,id);pageOrders.splice(index,0,null);
 save();renderBench();
 const row=drop.children[index],thumb=row.querySelector('img');
 if(!$('bench').inert){
  const bounds=drop.getBoundingClientRect(), rect=thumb.getBoundingClientRect();
  if(rect.top<bounds.top||rect.bottom>bounds.bottom)drop.scrollTop+=row.getBoundingClientRect().top-bounds.top-8;
 }
 settleRows(drop.children,before);
 if($('bench').inert){if(!drag)arrive($('dock-count'));}
 else{
  if(!drag)arrive(row);
  if(first){arrive($('bench-fields'));arrive($('export'));}
 }
 setStatus('已加入：'+byId.get(id).title);return row;
}
function move(from,to){
 if(!Number.isInteger(from)||from<0||from>=queue.length||to<0||to>=queue.length)return;
 if(to===from)return drop.children[to];
 while(pageOrders.length<queue.length)pageOrders.push(null);
 const [v]=queue.splice(from,1),[p]=pageOrders.splice(from,1);
 queue.splice(to,0,v);pageOrders.splice(to,0,p);
 const moved=settleOrder([...drop.children],from,to,()=>[...drop.children]);
 setStatus('已调整展品顺序');return moved;
}
function settleOrder(oldNodes,from,to,newNodes){
 const focused=document.activeElement;
 const control=oldNodes[from].contains(focused)?focused.getAttribute('title'):null;
 const before=benchPositions(oldNodes);
 if(before)before.splice(to,0,before.splice(from,1)[0]);
 save();renderBench();
 const nodes=newNodes(),moved=nodes[to];
 settleRows(nodes,before,drag?moved:null);
 if(!drag)arrive(moved.querySelector('img'));
 if(control){
  const buttons=[...moved.querySelectorAll('button')];
  (buttons.find(b=>b.title===control&&!b.disabled)||buttons.find(b=>!b.disabled))?.focus({preventScroll:true});
 }
 return moved;
}
function removeEntry(index,item){
 const before=benchPositions(), row=drop.children[index], focused=row.contains(document.activeElement);
 if(before){
  const rect=row.getBoundingClientRect(),area=drop.getBoundingClientRect(), copy=row.cloneNode(true);
  copy.classList.add('entry-exit');copy.inert=true;
  Object.assign(copy.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',
   clipPath:'inset('+Math.max(0,area.top-rect.top)+'px 0 '+Math.max(0,rect.bottom-area.bottom)+'px)'});
  document.body.append(copy);
  copy.animate([{opacity:1},{opacity:0,transform:'translateX(-12px) scale(.97)'}],
   {duration:195,easing:motionEase,fill:'forwards'}).finished.catch(()=>{}).finally(()=>copy.remove());
  before.splice(index,1);
 }
 queue.splice(index,1);pageOrders.splice(index,1);save();renderBench();
 settleRows(drop.children,before);
 if(queue.length)arrive($('dock-count'));
 if(focused)(drop.children[Math.min(index,drop.children.length-1)]?.querySelector('.entry-controls button:last-child')||$('bench-close')).focus({preventScroll:true});
 setStatus('已移除：'+item.title);
}
const drop=$('dropzone'),touchDrop=$('touch-drop');
let pointer=null,landing=null,markedEntry=null,markedSide='',benchResize=null;
function clearMarks(){
 if(markedEntry)markedEntry.classList.remove(markedSide);
 markedEntry=null;markedSide='';
}
function targetAt(target,y){
 let row=target?.closest('.entry'),page=target?.closest('.entry-page');
 if(drag.kind==='page'&&!page){
  const parent=drop.children[drag.group];
  if(!parent||row&&row!==parent)return null;
  for(const el of parent.querySelectorAll('.entry-page')){
   const rect=el.getBoundingClientRect();
   if(y>=rect.top-7&&y<=rect.bottom+7){page=el;row=parent;break;}
  }
 }
 if(drag.kind==='page'&&(!page||Number(row?.dataset.pos)!==drag.group)){clearMarks();return null;}
 const entry=drag.kind==='page'?page:row;
 if(!entry){clearMarks();return queue.length;}
 const rect=entry.getBoundingClientRect(),after=y>rect.top+rect.height/2;
 const side=after?'insert-after':'insert-before';
 if(entry!==markedEntry||side!==markedSide){
  clearMarks();markedEntry=entry;markedSide=side;entry.classList.add(side);
 }
 return Number(drag.kind==='page'?entry.dataset.pagePos:entry.dataset.pos)+Number(after);
}
function applyDrop(index){
 if(index===null)return;
 if(drag.kind==='new')return add(drag.id,index);
 if(drag.kind==='queue')return move(drag.index,index>drag.index?index-1:index);
 return movePage(drag.group,drag.pagePos,index>drag.pagePos?index-1:index);
}
function dragPreview(node,payload){
 const item=byId.get(payload.id), video=node.querySelector('video');
 const loop=node.querySelector('.loop-canvas:not([hidden])');
 const images=node instanceof HTMLImageElement?[node]:[...node.querySelectorAll('img')];
 const shown=images.filter(img=>!img.hidden&&img.complete&&img.naturalWidth).sort((a,b)=>Number(getComputedStyle(b).opacity)-Number(getComputedStyle(a).opacity))[0];
 const frameSource=loop||(video?.readyState>=2?video:shown);
 if(frameSource){
  const frame=make('canvas','drag-preview');
  frame.width=640;frame.height=360;
  const context=frame.getContext('2d');
  if(context){context.drawImage(frameSource,0,0,frame.width,frame.height);return frame;}
 }
 const image=payload.kind==='page'?item.slides[pageOrder(payload.group,item)[payload.pagePos]]:item.poster||item.slides[0];
 return picture(image,'','drag-preview','eager');
}
function setupDrag(node,payload){
 node.dataset.dragKind=payload.kind;
 const canPick=target=>!busy&&!pointer&&!(node===spotlight&&(carouselBusy||!target.closest('#spotlight-stage')))&&target.closest('[data-drag-kind]')===node&&!target.closest('button')&&byId.has(payload.id);
 const begin=(id,x,y,touch)=>({id,touch,startX:x,startY:y,x,y,payload:{...payload},node,index:null,raf:0,scroll:0,tray:payload.kind==='new'&&compact.matches&&$('bench').inert});
 node.addEventListener('pointerdown',event=>{
  if(event.pointerType==='touch'||!event.isPrimary||event.button!==0||!canPick(event.target))return;
  event.stopPropagation();
  pointer=begin(event.pointerId,event.clientX,event.clientY,false);
  node.setPointerCapture(event.pointerId);
 });
 node.addEventListener('touchstart',event=>{
  if(event.touches.length!==1||!canPick(event.target))return;
  if(payload.kind==='new'&&!event.target.closest('.exhibit-visual'))return;
  const contact=event.changedTouches[0];
  pointer=begin(contact.identifier,contact.clientX,contact.clientY,true);
  const session=pointer;
  session.hold=setTimeout(()=>{
   if(pointer===session&&!drag){startDrag(session);moveDrag(session,session.x,session.y);}
  },220);
 },{passive:true});
}
setupDrag(spotlight,spotlightDrag);
function pose(ghost,x,y,scale){
 return 'translate3d('+(x-ghost.width/2)+'px,'+(y-ghost.height/2)+'px,0) scale('+scale+')';
}
function animatePickup(session,now){
 const ghost=session.ghost;
 const elapsed=Math.min(1,(now-ghost.started)/215), progress=motionAllowed()?1-(1-elapsed)**3:1;
 const alpha=motionAllowed()?1-Math.exp(-Math.max(1,now-ghost.last)/22):1;
 ghost.followX+=(session.x-ghost.followX)*alpha;
 ghost.followY+=(session.y-ghost.followY)*alpha;
 ghost.x=ghost.followX+(ghost.originX-session.startX)*(1-progress);
 ghost.y=ghost.followY+(ghost.originY-session.startY)*(1-progress)-28*progress;
 ghost.scale=1+(ghost.small-1)*progress;
 ghost.node.style.transform=pose(ghost,ghost.x,ghost.y,ghost.scale);
 ghost.last=now;
 session.raf=progress<1||Math.hypot(ghost.followX-session.x,ghost.followY-session.y)>.45?requestAnimationFrame(t=>animatePickup(session,t)):0;
}
function startDrag(session){
 if(landing)landing.cancel();
 drag=session.payload;
 const visual=session.node.querySelector(drag.kind==='new'?'.exhibit-visual':'img')||session.node;
 const rect=visual.getBoundingClientRect(), x=rect.left+rect.width/2,y=rect.top+rect.height/2;
 const node=dragPreview(visual,drag);
 node.setAttribute('aria-hidden','true');
 const now=performance.now();
 const ghost={node,originX:x,originY:y,width:rect.width,height:rect.height, x,y,scale:1,
  small:Math.min(.78,(compact.matches?91:110)/rect.width),followX:session.startX,followY:session.startY,started:now,last:now};
 session.ghost=ghost;session.visual=visual;
 Object.assign(node.style,{width:rect.width+'px',height:rect.height+'px',transform:pose(ghost,x,y,1)});
 document.body.append(node);
 session.node.classList.add('drag-source');
 document.body.classList.add('dragging-exhibit');
 if(session.tray){touchDrop.inert=false;document.body.classList.add('touch-adding');}
 else{
  if($('bench').inert){temporaryDock=true;toggleDock(true);}
  session.scroll=requestAnimationFrame(scrollDrag);
 }
}
function updateDrop(session){
 const target=document.elementFromPoint(session.x,session.y);
 if(session.tray){
  const over=touchDrop.contains(target);
  touchDrop.classList.toggle('over',over);session.index=over?queue.length:null;return;
 }
 if(drop.contains(target))session.index=targetAt(target,session.y);
 else{clearMarks();session.index=null;}
 drop.classList.toggle('over',session.index!==null);
}
function scrollDrag(now){
 if(!pointer||!drag||!pointer.scroll)return;
 const bounds=drop.getBoundingClientRect(),{x,y}=pointer;
 if(x>=bounds.left&&x<=bounds.right&&y>bounds.top&&y<bounds.bottom){
  const edge=Math.min(26,bounds.height*.12);
  const speed=Math.min(0,(y-bounds.top)/edge-1)+Math.max(0,1-(bounds.bottom-y)/edge);
  if(speed){
   pointer.edgeTime??=now;
   const ramp=Math.min(1,Math.max(0,(now-pointer.edgeTime-150)/240));
   const elapsed=Math.min(32,now-(pointer.edgeLast||now));pointer.edgeLast=now;
   if(ramp){drop.scrollTop+=speed*ramp*elapsed*.34;updateDrop(pointer);}
  }else pointer.edgeTime=null;
 }else pointer.edgeTime=null;
 pointer.scroll=requestAnimationFrame(scrollDrag);
}
function moveDrag(session,x,y){
 session.x=x;session.y=y;
 if(!drag){
  if(Math.hypot(x-session.startX,y-session.startY)<7)return;
  startDrag(session);
 }
 updateDrop(session);
 if(!session.raf)session.raf=requestAnimationFrame(t=>animatePickup(session,t));
}
document.addEventListener('pointermove',event=>{
 if(pointer?.touch||event.pointerId!==pointer?.id)return;
 moveDrag(pointer,event.clientX,event.clientY);
});
document.addEventListener('touchmove',event=>{
 if(!pointer?.touch)return;
 const contact=Array.from(event.changedTouches).find(t=>t.identifier===pointer.id);
 if(!contact)return;
 if(!drag){
  const dx=contact.clientX-pointer.startX,dy=contact.clientY-pointer.startY;
  if(Math.abs(dx)<9&&Math.abs(dy)<9)return;
  clearTimeout(pointer.hold);
  if(Math.abs(dx)<Math.abs(dy)*1.2||!event.cancelable){pointer=null;return;}
 }
 if(!event.cancelable){finishDrag(event);return;}
 event.preventDefault();
 moveDrag(pointer,contact.clientX,contact.clientY);
},{passive:false});
document.addEventListener('contextmenu',event=>{
 if(pointer?.touch)event.preventDefault();
});
function land(session,entry){
 const {ghost,tray,visual}=session;
 const item=entry?.querySelector('img');
 const area=drop.getBoundingClientRect(),bounds=item?.getBoundingClientRect();
 const visible=!!bounds&&bounds.bottom>area.top&&bounds.top<area.bottom;
 const rect=entry?(tray?touchDrop.getBoundingClientRect():visible?bounds:null):visual.getBoundingClientRect();
 const cleanup=()=>{
  ghost.node.remove();
  if(tray&&!pointer?.tray)document.body.classList.remove('touch-adding');
  if(entry&&tray&&!pointer)arrive($('dock-count'));
  const closeTemporary=()=>{
   if(temporaryDock&&!pointer&&!landing){temporaryDock=false;toggleDock(false);}
  };
  if(temporaryDock&&entry&&motionAllowed())setTimeout(closeTemporary,120);else closeTemporary();
 };
 if(!motionAllowed()){cleanup();return;}
 const start={transform:pose(ghost,ghost.x,ghost.y,ghost.scale),opacity:1};
 let frames=[start,{transform:start.transform,opacity:0}],duration=240;
 if(rect?.width&&rect.bottom>0&&rect.top<innerHeight){
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const size=tray&&entry?Math.min(130,rect.width-24):rect.width,endScale=size/ghost.width;
  const fade=entry?0:1;
  frames=[{...start,easing:'cubic-bezier(.26,.63,.24,1)'},
   {transform:pose(ghost,x+(ghost.x-x)*.085,y+(ghost.y-y)*.085,endScale*(entry?1.035:1)),opacity:1,offset:.62,easing:'ease-out'},
   {transform:pose(ghost,x,y,endScale),opacity:entry ? .62 : 1,offset:.82,easing:'ease-out'},
   {transform:pose(ghost,x,y,endScale),opacity:fade}];
  duration=entry?570:335;
  if(item&&!tray){
   let thumbnail=item;
   const source=ghost.node;
   if(!item.complete&&(source instanceof HTMLCanvasElement||source.naturalWidth)){
    const tile=make('canvas','dock-arrival-frame');tile.width=320;tile.height=180;
    const context=tile.getContext('2d');
    if(context){
     context.drawImage(source,0,0,tile.width,tile.height);
     Object.assign(tile.style,{left:item.offsetLeft+'px',top:item.offsetTop+'px',width:item.offsetWidth+'px',height:item.offsetHeight+'px'});
     item.after(tile);thumbnail=tile;
     item.decode().catch(()=>{}).then(()=>{
      if(tile.isConnected)tile.animate([{opacity:1},{opacity:0}],{delay:duration,duration:180,fill:'forwards'})
       .finished.catch(()=>{}).finally(()=>tile.remove());
     });
    }
   }
   thumbnail.animate([{opacity:0,scale:.98},{opacity:1,scale:1}],
    {delay:duration*.49,duration:duration*.51,easing:motionEase,fill:'backwards'});
  }
  if(entry&&tray)touchDrop.animate([{boxShadow:'inset 0 0 0 1px #bb684b00'},{boxShadow:'inset 0 0 0 1px #bb684b8c',offset:.37},{boxShadow:'inset 0 0 0 1px #bb684b00'}],
   {delay:245,duration:320,easing:motionEase});
 }
 const animation=ghost.node.animate(frames,{duration,fill:'forwards'});
 landing=animation;
 animation.finished.catch(()=>{}).finally(()=>{if(landing===animation)landing=null;cleanup();});
}
function finishDrag(event){
 if(!pointer||('pointerId' in event&&(pointer.touch||event.pointerId!==pointer.id)))return;
 const session=pointer;
 pointer=null;
 clearTimeout(session.hold);
 if(!drag)return;
 const dropped=event.type==='pointerup'||event.type==='touchend';
 if(dropped){
  session.x=event.clientX;session.y=event.clientY;updateDrop(session);
 }
 cancelAnimationFrame(session.raf);cancelAnimationFrame(session.scroll);
 const entry=dropped?applyDrop(session.index):null;
 drag=null;
 clearMarks();drop.classList.remove('over');touchDrop.classList.remove('over');
 touchDrop.inert=true;session.node.classList.remove('drag-source');
 document.body.classList.remove('dragging-exhibit');
 if(!session.tray||!entry)document.body.classList.remove('touch-adding');
 land(session,entry);
}
document.addEventListener('pointerup',finishDrag);
document.addEventListener('pointercancel',finishDrag);
document.addEventListener('lostpointercapture',finishDrag);
for(const type of ['touchend','touchcancel']){
 document.addEventListener(type,event=>{
  if(!pointer?.touch)return;
  const contact=Array.from(event.changedTouches).find(t=>t.identifier===pointer.id);
  if(!contact)return;
  if(drag&&event.cancelable)event.preventDefault();
  finishDrag({type,clientX:contact.clientX,clientY:contact.clientY});
 },{passive:false});
}
window.addEventListener('blur',finishDrag);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&pointer){event.preventDefault();finishDrag(event);}
},{capture:true});
function renderBench(){
 const panel=$('bench'),startHeight=motionAllowed()&&!panel.inert?panel.getBoundingClientRect().height:0;
 benchResize?.cancel();
 const items=currentItems(),y=drop.scrollTop;
 for(const id of ['bench-fields','export','copy-task','dock-count'])$(id).hidden=!items.length;
 $('export').disabled=busy||!items.length;
 drop.classList.toggle('filled',!!items.length);drop.replaceChildren();
 let sheet=0;
 items.forEach((x,i)=>{
  const row=make('div','entry');row.dataset.pos=i;
  const name=make('div','entry-name',x.title);const bar=make('div','entry-header'),controls=make('div','entry-controls');
  const control=(icon,label,fn,off)=>{
   const e=exhibitAction(icon,label+'：'+x.title,fn,'bench-action');
   e.title=label;e.disabled=!!off;return e;
  };
  controls.append(control('up','展品上移',()=>move(i,i-1),i===0),control('down','展品下移',()=>move(i,i+1),i===items.length-1),
   control('remove','移除展品',()=>removeEntry(i,x)));
  bar.append(name,controls);row.append(bar,make('div','entry-detail'),make('div','entry-brief'));setupDrag(row,{kind:'queue',id:x.uid,index:i});
  const order=pageOrder(i,x);
  order.forEach((k,j)=>{
   const el=make('div','entry-page');el.dataset.pagePos=j;
   const img=picture(x.slides[k],'','','eager');img.draggable=false;
   el.append(make('span','sheet-no',String(++sheet).padStart(2,'0')),img,make('span','page-label',order.length===1?'单页':'原第 '+(k+1)+' 页'));
   if(order.length>1){
    setupDrag(el,{kind:'page',id:x.uid,group:i,pagePos:j});
    const keys=make('div','page-keys');
    keys.append(control('up','本页上移（原第 '+(k+1)+' 页）',()=>movePage(i,j,j-1),j===0),control('down','本页下移（原第 '+(k+1)+' 页）',()=>movePage(i,j,j+1),j===order.length-1));
    el.append(keys);
   }
   row.append(el);
  });
  drop.append(row);
 });
 drop.scrollTop=y;
 if(!items.length){$('result').textContent='';$('options').open=false;}
 updateOutline();items.forEach(indexDeck);
 const endHeight=startHeight?panel.getBoundingClientRect().height:0;
 if(startHeight&&Math.abs(startHeight-endHeight)>1)benchResize=panel.animate([
  {height:startHeight+'px'},{height:endHeight+'px'}
 ],{duration:320,easing:motionEase});
}
function inCollection(filter,id){return !filter||id===filter||releases.get(filter)?.collections.has(id);}
const shelfCategory=x=>asText(x.shelfCategory)||x.category;
function categoryOptions(){
 const c=$('collection').value,select=$('category'),picked=select.value;
 const choices=[...new Set([...byId.values()].filter(x=>inCollection(c,x.collection)).map(shelfCategory))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
 select.replaceChildren();opt(select,'','全部分类');choices.forEach(a=>opt(select,a,a));
 if(choices.includes(picked))select.value=picked;
}
for(const opener of [$('settings-toggle'),$('filters-toggle')]){
 const panel=$(opener.getAttribute('popovertarget'));
 panel.addEventListener('beforetoggle',event=>{
  if(event.newState!=='open')return;
  const anchor=opener.getBoundingClientRect();
  panel.style.setProperty('--menu-top',anchor.bottom+8+'px');
  panel.style.setProperty('--menu-right',Math.max(12,innerWidth-anchor.right)+'px');
 });
}
let scrollingFrame=0,scrollingDirection=0;
function exhibitsOffset(){
 const section=$('exhibits');
 let y=0;
 for(let node=section;node;node=node.offsetParent)y+=node.offsetTop;
 return Math.max(0,y-parseFloat(getComputedStyle(section).scrollMarginTop));
}
function stopSectionScroll(){
 cancelAnimationFrame(scrollingFrame);scrollingFrame=0;
}
function scrollSection(target){
 stopSectionScroll();
 if(!motionAllowed()){window.scrollTo(0,target);return;}
 const start=scrollY,delta=target-start,begin=performance.now();
 if(Math.abs(delta)<2)return;
 scrollingDirection=Math.sign(delta);
 const duration=Math.min(1220,Math.max(690,620+Math.abs(delta)*.52));
 const tick=now=>{
  const progress=Math.max(0,Math.min(1,(now-begin)/duration));
  const eased=progress*progress*(3-2*progress);
  window.scrollTo({top:start+delta*eased,behavior:'instant'});
  scrollingFrame=progress<1?requestAnimationFrame(tick):0;
 };
 scrollingFrame=requestAnimationFrame(tick);
}
$('browse-exhibits').addEventListener('click',event=>{
 event.preventDefault();scrollSection(exhibitsOffset());$('exhibits').focus({preventScroll:true});
});
document.querySelector('.mastbrand').addEventListener('click',e=>{
 e.preventDefault();scrollSection(0);
});
document.addEventListener('keydown',event=>{
 if(scrollY>innerHeight*.45||$('details').open||!$('bench').inert||document.querySelector(':popover-open')||event.target.closest('textarea,input,select')||event.altKey||event.metaKey||event.ctrlKey)return;
 if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();void rotateSpotlight(event.key==='ArrowRight'?1:-1);}
});
window.addEventListener('wheel',event=>{
 if(!motionAllowed()||event.ctrlKey||event.shiftKey||Math.abs(event.deltaY)<Math.abs(event.deltaX)||
  drag||$('details').open||event.target.closest('#bench,[popover],input,select,textarea'))return;
 const direction=Math.sign(event.deltaY),exit=exhibitsOffset();
 if(!direction)return;
 if(scrollingFrame){
  event.preventDefault();
  if(direction!==scrollingDirection&&Math.abs(event.deltaY)>8)scrollSection(direction>0?exit:0);
  return;
 }
 if(direction>0?scrollY>60:Math.abs(scrollY-exit)>138)return;
 event.preventDefault();scrollSection(direction>0?exit:0);
},{passive:false});
window.addEventListener('pointerdown',stopSectionScroll,{passive:true});
const cardsById=new Map();
function renderCards(){
 const q=$('query').value.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean), c=$('collection').value, cat=$('category').value, p=$('pages').value;
 const matching=[...byId.values()].filter(x=>inCollection(c,x.collection)&&(!cat||shelfCategory(x)===cat)&&q.every(w=>itemSearch(x).includes(w)));
 const items=p?matching.filter(x=>nativePages(x)===Number(p)):matching;
 const featuredBatch='batch-motion-practice-03';
 items.sort((a,b)=>a.collection===featuredBatch||b.collection===featuredBatch ? Number(b.collection===featuredBatch)-Number(a.collection===featuredBatch) : a.collection===AUTO_ID?(b.collection===AUTO_ID?Number(b.id.slice(1))-Number(a.id.slice(1)):-1):b.collection===AUTO_ID?1:0);
 $('gallery-total').textContent=items.length+' 件';
 $('view-count').textContent='显示 '+items.length+' / '+byId.size+' 件展品'+(skipped?' · '+skipped+' 套暂时无法读取':'');
 const counts=new Map();
 for(const item of matching)counts.set(nativePages(item),(counts.get(nativePages(item))||0)+1);
 for(const n of [...new Set([...byId.values()].map(nativePages))].sort((a,b)=>a-b)){
  if(n>3&&!Array.from($('pages').options).some(v=>v.value===String(n)))opt($('pages'),String(n),n+' 页');
 }
 for(const option of $('pages').options){
  option.hidden=option.value==='-1'&&!counts.has(-1);
  const label=option.dataset.label??=option.textContent;
  option.textContent=label+' ('+(option.value?counts.get(Number(option.value))||0:matching.length)+')';
 }
 const filtered=Boolean(c||cat||p);
 $('filters-toggle').classList.toggle('filter-active',filtered);
 $('filters-clear').hidden=!(q.length||filtered);
 const guide=$('guides');guide.replaceChildren();
 for(const g of collections.filter(x=>inCollection(c,x.id))){const a=link(g.title+' · PDF',g.pdf,true);if(a)guide.append(a);}
 const grid=$('cards');
 const size=30,count=Math.max(1,Math.ceil(items.length/size));
 shelfPage=Math.max(0,Math.min(shelfPage,count-1));
 const pager=$('shelf-pager');pager.replaceChildren();pager.hidden=count<2;
 function showPage(k){shelfPage=k;renderCards();$('exhibits').scrollIntoView({behavior:motionAllowed()?'smooth':'instant',block:'start'});}
 if(count>1){
  const prev=button('‹ 上一页','',()=>showPage(shelfPage-1)),next=button('下一页 ›','',()=>showPage(shelfPage+1));
  prev.disabled=shelfPage===0;next.disabled=shelfPage===count-1;
  pager.append(prev,make('span','',(shelfPage+1)+' / '+count),next);
 }
 const page=items.slice(shelfPage*size,(shelfPage+1)*size);
 const active=new Map(page.map(x=>[x.uid,x]));
 const before=!motionAllowed()?null:new Map([...cardsById].map(([id,{card}])=>[id,card.getBoundingClientRect()]));
 for(const [id,{card,visual,item}] of cardsById){
  if(active.get(id)===item)continue;
  disposeThumb(visual);card.remove();cardsById.delete(id);
 }
 grid.querySelector('.err')?.remove();
 if(!page.length){grid.append(make('div','err',byId.size?'没有匹配的展品':'暂无展品'));return;}
 page.forEach((x,index)=>{
  const previous=cardsById.get(x.uid);
  const card=previous?.card||make('article','card');
  if(!previous){
   const visual=make('div','exhibit-visual');
   const record={player:null,visible:!thumbObserver,enabled:false};
   const player=mountMotion(x,visual,false,()=>playThumb(record));
   if(player){record.player=player;thumbs.set(visual,record);}
   else{const img=picture(x.poster||x.slides[0],x.title+'预览图','thumb');img.draggable=false;visual.append(img);}
   const box=make('div','card-main'),meta=make('div','card-meta'),title=make('h3','',x.title);
   meta.append(make('span','',x.category),make('span','',nativePages(x)>0?nativePages(x)+' 页':x.nativeDeck?'原生模板':'静帧参考'));
   visual.append(exhibitActions(x,!!player));
   box.append(meta,title);card.append(visual,box);
   setupDrag(card,{kind:'new',id:x.uid});
   cardsById.set(x.uid,{card,visual,item:x});
   if(player){thumbObserver?.observe(visual);if(!thumbObserver)syncThumb(record);}
  }
  if(grid.children[index]!==card)grid.insertBefore(card,grid.children[index]||null);
 });
 if(before){
  const positions=page.map(x=>cardsById.get(x.uid).card.getBoundingClientRect());
  page.forEach((item,index)=>{
   const {card}=cardsById.get(item.uid),old=before.get(item.uid),rect=positions[index];
   card.getAnimations().forEach(animation=>animation.cancel());
   const x=old?old.left-rect.left:0,y=old?old.top-rect.top:6;
   if(x===0&&y===0)return;
   const nearby=old&&Math.hypot(x,y)<Math.max(rect.width*1.2,rect.height*1.2);
   card.animate([{translate:nearby?x+'px '+y+'px':'0 16px',opacity:nearby?1:0},{translate:'0 0',opacity:1}],
    {duration:nearby?360:410,delay:nearby?0:Math.min(index,5)*34,fill:"backwards",easing:motionEase});
  });
 }
}
$('collection').addEventListener('change',categoryOptions);
for(const k of ['query','collection','category','pages'])$(k).addEventListener(k==='query'?'input':'change',()=>{shelfPage=0;renderCards();});
$('filters-clear').addEventListener('click',()=>{for(const k of ['query','collection','category','pages'])$(k).value='';categoryOptions();shelfPage=0;renderCards();});

// Concise exhibit captions for the dialog only. Exported instructions stay with the original deck.
const exhibitMethods = {
 "S04": "以书脊为中线排好每组跨页，复制底版换图文，再给相邻页套用同向的双页卷曲切换，翻页时间设为 1.24 秒。",
 "S07": "将画卷置于纸张背景和两根卷轴之间。让两轴从中线等速向外移，画面沿轴杆逐渐显露，展开后再带入题字。",
 "S09": "复制同一张湖景图，在各页调整裁剪位置，让山脊和湖面依次进入取景框。保持标题位置不动，用平滑切换衔接画面。",
 "S10": "先把主体放在右侧的最终位置，再在起始页缩小并移开主体。让它在放大时回到原位，左侧留给正文。",
 "S11": "固定圆形照片和标题，在照片外分段画弧。让弧段共用一个旋转中心，错开起始角度，循环旋转形成拖尾。",
 "S12": "将年份、数值与柱形一一对应。每步从右端长出新柱，同时向左收拢旧柱，让年份跟着柱形移动。",
 "S13": "在同一圆心叠放几道浅色圆环，分别设置放大和淡出，错开启动时间循环播放。文字和渐变底色保持不动。",
 "S15": "先移动菜单选中色块，再把青色侧栏缩回左边，将标志移至右上角，最后按顺序显示三组设备。",
 "S16": "将斜带分层排列，先柔和擦入并停顿，再调整各条色带的交叠位置，最后过渡到暖色画面。",
 "S24": "在同一页里分别给手机框、正文和下一节内容设置连续的移动路径。前一组减速时接入后一组，让画面不停顿。",
 "S25": "复制页面，把六边形图窗和外环绕同一中心逆时针旋转 60°。保持章号直立并交替淡入淡出，同时将右栏文字向上移。",
 "S26": "固定时间轴和上下版面，淡出旧月份，从右侧移入新月份。将两组节点分别从两端滑向对应刻度。",
 "S27": "先让旧标题左移退出，新标题从上方落入。再让两张照片从上下两侧相向进入，同时调换装饰色块的位置。",
 "S30": "将照片分别设为独立图框，复制页面后逐张修改中心位置和宽度。连续两次向同一方向平滑移动，让相片在画布边缘交替进出。",
 "S31": "固定白色遮罩和文字，只移动遮罩下的同一张照片。先向左移约 405 磅，再向右移 216 磅，两段都用平滑切换。",
 "S32": "将照片置于斜切色块下方，向右下方移动照片，同时横向拉开斜面。接着依次显示标题、标记和正文。",
 "S33": "固定群像，先收小圆形取景框，让头像和左侧文字进入。下一步保持圆窗大小，把它移向右上方，同时从左边引入下一位人物。",
 "S35": "将每章的色签和插图分层。复制上一页，向内收拢旧图，横向展开下一章色签并换色，再展开对应插图。",
 "S36": "将照片围绕画面下方的轴心排成轮盘。每次让整组旋转 60°，起步加速、落位减速，标题和正文留在原位。",
 "S37": "把标本和两道圆环分开，移动标本至右下方，同时放大圆环。让下一组内容从中心显露，落位后保留左文右图。",
 "S39": "将图像和卡片放在不同层，横向拉开竖向遮罩。让旧卡片退出，新卡片沿图片前缘移入，两次换景都在末段减速。",
 "S41": "将同一照片叠放两份，前景小图留在原位，底图向左上移动并放大。最后渐显小图的白色边框。",
 "S42": "固定圆台，将旧产品缩回右下角，再从缩略图位置向左上放大下一件。旧文字向左退出，新文字从右进入。",
 "S44": "固定进度条左端，让右端先越过目标刻度，再略微回缩并停稳。让百分比标签始终跟着右端移动。",
 "S48": "把系统图拆成底盘、数据层、融合节点和屏阵，按从下到上的顺序依次进入，最后显示两侧说明。",
 "S49": "先让上一张索引卡回落，同时升起第二张卡，其余卡片不动。主图淡出至白底后再淡入下一张照片。",
 "S50": "将胶片、齿孔和照片编为一组，沿胶片倾斜方向连续移动整组，左侧文字保持固定。",
 "S52": "固定中心内容，让四组档案沿对角线滑入并放大。按左上、右上、右下、左下的顺序错开启动，临近终点时减速。",
 "S55": "让上下两行文字相向靠拢，逐步收紧字距。分别叠加暖白和冰蓝光带，让亮部扩展后渐隐。",
 "S57": "固定坐标轴，按月份从左到右展开折线。把焦点移到关键数据点后，再显示对应的原因标注。",
 "S58": "在新页保留上一季底图，将下一季照片叠在上方淡入。旧索引回落，新索引上移，换图时同步更新后续页的同名底图和缩略图。",
 "S62": "将章号和画框分层。旧章号向上卷出，新章号从下方进入，同时扩大画框右侧开口，顶部说明位置保持不变。",
 "S63": "旧插图向上退出，新插图从上方落入。错开两组文字的进出时间，让导航圆点沿蓝线右移，最后从下方引入统计圆片。",
 "S64": "让斜切海报先退出，再沿上下两条轨道移动四张人物图。将人物排成一行时显示各自的角色说明。",
 "S65": "以地图热点为放大中心，先放大地图，再展开详情牌。返回时先收起详情牌，再把地图缩回总览。",
 "S69": "将各组柱形底边对齐。增加柱高时把中心上移增量的一半，逐组错开起步，再从后半段接入增幅标记和连线。",
 "S72": "把照片排成上下两条连续胶片，上轨向右、下轨向左。设置短暂加速后保持匀速，确保相邻照片之间没有空隙。",
 "S73": "将四张工序卡叠在中央，分别沿扇形路径移出。移动到半程时转角最大，接近终点时减速并回正。",
 "S80": "将右侧照片分成两列，分别向上和向下等速滑动。把文字与波纹边界放在固定的前景层。",
 "S81": "在每条弧形轨道下方放置对应的彩色弧线，让三条弧线同时上移、减速归位，再依次淡入数值、样本和统计口径。",
 "S82": "固定前三组气泡的间距，让它们整体上移。将第四组单独放在下方，稍后沿同一方向跟进。",
 "S83": "在照片上方放置镂空文字遮罩，只给底图添加向左的移动路径，开启平滑开始、平滑结束和自动翻转。",
 "S84": "将照片放在上下两块遮幕之间。照片向下移动，两块遮幕以不同幅度推进，标题同时上移，最后留出横向取景窗。",
 "S86": "将裁切好的照片放在镂空字框下方。固定字框、标题和前景照片，让底图从右向左移动，末段减速。",
 "S89": "复制并列的三张卡片，在后一页改为纵向排列。将底部蓝色结论栏扩展成右侧图文区，用平滑切换连接两页。",
 "S95": "以书脊为中心排好左右两页。复制跨页并替换内容，设置从右向左的卷页切换，让右页越过书脊落到左侧。",
 "S97": "在起始页把画框缩小、倾斜并移到左上方。复制到下一页，放大回正并移至落点，平滑切换设为 1.31 秒。",
 "S99": "将左栏移到画布外，给它添加贴边滑入和末段减速。面板停住后，让主标题和三组文字依次进入。",
 "S106": "把照片按远近分层，复制页面后将右侧照片移到中央并放大，将原来的主图缩小移到左侧。用平滑切换衔接并更新图注。",
 "S110": "将百位、十位和个位分别做成数字列，用同色遮罩只露出一行。按目标读数设置三列的滚动距离，让每列都停在同一基线上。",
 "S133": "从页面下方移入白卡，停稳后放大主图。保留同一图形的位置和柔化边缘，末步切换为去色版本。",
 "S137": "复制图册页，在详情页把选中的同名缩略图放大到满版。给缩略图和大图分别添加跳转与返回链接，前后用平滑切换衔接。",
 "S141": "在原图上叠一层暗色遮罩，再用同一张照片裁出圆窗。移动圆窗时同步调整裁剪区域，让窗内外景物对齐。",
 "S144": "固定右侧阅读栏，让正文先归位。大图稍后向左收回，平滑切换设为 1.12 秒。",
 "S145": "将每张卡的宽度从 148 磅收至 3 磅，在最窄处切换卡面，再向外展开。两段分别用约 0.57 秒和 0.59 秒。",
 "S149": "用同一组数据制作柱形图和环形图。复制图表卡片，依次放大柱形卡、放大环形卡，最后并排显示，切换时长设为 1.16 秒。",
 "S154": "将章节菜单和选中线分开。复制页面后将选中线移到下一章，保持同名对象，用约 1 秒的平滑切换连接。",
 "S162": "跨页保留同名关键词，在后一页同时缩小字号、移动位置并调浅颜色，让远处的文字逐步收拢。",
 "S176": "固定左栏、标题和图例，为各区柱形保留独立的同名对象。逐页调整柱高，保持底边与刻度一致，再用平滑切换串联。",
 "S177": "将六个取景窗叠在图片上方。先用约 0.3 秒淡去遮光层，再依次擦入右侧三段说明。",
 "S183": "复制年份和弧轨，在后一页沿弧线移动年份，放大并加深当前年份，同时换入对应正文。两次平滑切换分别设为 1.24 秒和 1.41 秒。",
 "original-01": "将展品加入工作台并导出工程包，按包内的版式和时间表分别设置背景叠化、胶囊伸缩和正文位移，最后让四组图文依次从下方进入。",
 "MP01": "固定日期轴，将游标移到下一里程碑。等游标到位，再展开该节点的交付要求。",
 "MP02": "将两套方案的容量放在同一量尺下对比。复制页面，把选中方案的数字移入推荐区，保留同名对象以便平滑衔接。",
 "MP03": "先显示总增量，再将其拆成两组来源。放大关键来源的占比，换数据时同步更新总量、分项和百分比。",
 "MP04": "将任务卡沿流程移动，到需要核验的节点时停住。用下一次单击解除停顿，让同一张卡继续移到发布位置。",
 "MP05": "在四象限中圈出优先风险，放大对应区域，随后依次显示量化后果和应对措施。",
 "MP06": "在时间轴上标出待删片段，放大对应波形。移除选段后将前后两段接合，再为返回总览设置页内链接。",
 "MP07": "在嵌入工作簿里更新预算，用统一量尺绘制瀑布图。把焦点框收窄到节省额，再移到新的结余。",
 "MP08": "在原图上标记证据点，将圆圈、引线和说明分别放置。以证据点为圆心裁剪放大照片，让标记始终指向同一处。",
 "MP09": "将建议页上的两项证据分别链接到客流表和成本表。给每个分支加上返回建议页的链接，便于按提问顺序展示。",
 "MP10": "固定起点、终点和公共地标，分别绘制两条路线及站点。切换路线时只更新线路、停靠条件和耗时。",
 "MP11": "在同一张分布图上标出当前时限和目标时限。移动目标线时分别强调原有超时与新增超时的部分。",
 "MP12": "保留通知中的原有文字框，将日期和地点从文末移到版面上方。放大日期色块，再排好正文与受众信息。",
 "MP13": "先缩短一条非关键任务条，保持合稿时间不动。再缩短关键任务条，将合稿线向左移动，同步更新总工期。",
 "MP14": "将校对时段的起止点编为一组，保持区间宽度不变，整体向前平移。同步修改完稿时间和截止线旁的余量。",
 "MP15": "将封面、票数和名称分别编成组，先上下错开，再按复核后的票数交换位置，最后突出获选封面。",
 "MP16": "固定房间边界和入口，让两张工作台沿相反方向移动。等中间区域腾空后，再显示可用面积。",
 "MP17": "将每句引语与代号编成一组，复制到第 2 页后按主题移动整组，平滑切换设为 1.60 秒。第 3 页把重点引语移到页首，从 19 磅放大到 37 磅，平滑切换设为 1.75 秒。",
 "MP18": "把两层同样的文字分别着色，先向相反方向错开，再让两层回到同一位置。换字时同步修改两层，保持字号与基线一致。"
};

const details=$('details');
details.addEventListener('close',()=>{
 detailPlayer?.destroy();detailPlayer=null;
 $('detail-content').replaceChildren();
 syncAllThumbs();syncSpotlight();
});

function addDownloads(x,actions){
 const files=make('div','glass download-options');
 files.id='detail-downloads';files.hidden=true;
 files.setAttribute('role','group');files.setAttribute('aria-label','下载选项');
 for(const [label,path,name] of [['可编辑 PPTX',x.nativeDeck,'template.pptx'],['实播 MP4',x.nativeVideo,'preview.mp4'],['制作说明',x.nativeGuide,'guide.md']]){
  const href=safe(path);if(!href)continue;
  const a=make('a','native-download',label);a.href=href;a.download=x.id+'-'+name;
  a.setAttribute('aria-label','下载'+label);
  a.addEventListener('click',()=>setOpen(false,true));
  files.append(a);
 }
 if(!files.childElementCount)return;
 const trigger=exhibitAction('download','下载展品：'+x.title,()=>setOpen(files.hidden));
 trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',files.id);
 function setOpen(open,restore=false){
  files.hidden=!open;trigger.setAttribute('aria-expanded',String(open));
  if(open||restore)trigger.focus({preventScroll:true});
 }
 const abort=new AbortController(),opts={signal:abort.signal};
 details.addEventListener('close',()=>abort.abort(),{once:true});
 details.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(!files.hidden){event.preventDefault();setOpen(false,true);}
 },opts);
 function outside(event){
  if(!files.hidden&&!trigger.contains(event.target)&&!files.contains(event.target))setOpen(false);
 }
 details.addEventListener('pointerdown',outside,opts);
 details.addEventListener('focusin',outside,opts);
 actions.append(trigger,files);
}

function openDetails(x,playExplicitly=false){
 const body=$('detail-content');
 $('detail-title').textContent=x.title;details.dataset.exhibitId=x.uid;
 const pics=make('div','detail-pics detail-action-preview');
 body.replaceChildren(pics);
 detailPlayer=mountMotion(x,pics,true,()=>{
  if(details.open&&!pics.classList.contains('viewing-frame')&&!document.hidden&&motionAllowed())detailPlayer?.play()?.catch?.(()=>{});
 });
 if(!detailPlayer)pics.append(picture(x.slides[0],x.title,'detail-pic','eager'));
 const actions=make('div','exhibit-actions');
 actions.append(exhibitAction('plus','加入工作台：'+x.title,()=>{add(x.uid);details.close();}));
 addDownloads(x,actions);
 pics.append(actions);
 const frames=list(x.frames).filter(f=>f&&safe(f.image||f.src));
 if(frames.length){
  const story=make('section','story'),strip=make('div','frames');
  const still=button('','frame-view',()=>select(-1));
  still.hidden=true;
  const photo=make('img');
  still.append(photo,make('span','','返回动效'));pics.append(still);
  let current=-1;
  function select(i){
   current=i===current?-1:i;
   const frame=frames[current];
   if(frame){
    detailPlayer?.pause();
    photo.src=safe(frame.image||frame.src);photo.alt=x.title+' · '+frame.label;
    if(motionAllowed())photo.animate([{opacity:.65},{opacity:1}],{duration:180});
   }else{
    if(still.contains(document.activeElement))strip.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    if(previewEnabled()||playExplicitly)detailPlayer?.play()?.catch?.(()=>{});
   }
   still.hidden=!frame;pics.classList.toggle('viewing-frame',!!frame);
   for(const [j,b] of Array.from(strip.children).entries())b.setAttribute('aria-pressed',String(j===current));
  }
  frames.forEach((f,i)=>{
   const b=button('','frame',()=>select(i));
   b.setAttribute('aria-pressed','false');
   const label=[...new Set([f.time,f.label].filter(Boolean))].join(' · ');
   b.append(picture(f.image||f.src,'',''),make('span','',label||String(i+1)));strip.append(b);
  });
  story.append(make('h3','','动效分镜'),strip);body.append(story);
 }
 const method=exhibitMethods[x.id]||asText(x.implementation);
 if(method){
  const section=make('section','detail-method');
  section.append(make('h3','','复刻方式'),make('p','',method));body.append(section);
 }
 details.showModal();body.scrollTop=0;syncAllThumbs();syncSpotlight();
 if((playExplicitly||previewEnabled())&&!document.hidden)detailPlayer?.play()?.catch?.(()=>{});
}
function cleanName(s){return (s.trim()||'未命名演示').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[ .]+$/,'').slice(0,70)||'演示工程';}
function ext(path){try{const n=new URL(safe(path)).pathname.match(/\.([a-z0-9]{1,6})$/i);return n?'.'+n[1].toLowerCase():'.bin';}catch{return '.bin';}}
async function asset(path){const url=safe(path);if(!url)throw new Error('展品资源路径不合法');const r=await fetch(url,{redirect:'error'});if(!r.ok)throw new Error('展品资源读取失败 '+r.status);return r.arrayBuffer();}
async function assembleReference(project,brief,chosen,outline){
 const orders=chosen.map((x,i)=>pageOrder(i,x));
 if(!window.ExportBrief||!window.ExportReference||!window.ExportReplay)throw new Error('导出组件未加载，请刷新重试');
 const files=[],items=[],guides=new Map(),cached=new Map(),mapped=new Map();
 const get=p=>{if(!cached.has(p))cached.set(p,asset(p));return cached.get(p);};
 const readText=async(p)=>new TextDecoder().decode(await get(p));
 let slideNo=1;
 for(let i=0;i<chosen.length;i++){
  const x=chosen[i],folder='exhibits/'+String(i+1).padStart(2,'0'), guide=x.pdf||collections.find(y=>y.id===x.collection)?.pdf;

  async function put(src,dest,alias=true){const buf=await get(src);files.push([dest,buf]);if(alias&&!mapped.has(src))mapped.set(src,dest);return dest;}
  function reuse(src,dest){return mapped.has(src)?Promise.resolve(mapped.get(src)):put(src,dest);}
  if(guide&&!guides.has(guide)){const dest='guides/guide-'+String(guides.size+1).padStart(2,'0')+'.pdf';await put(guide,dest,false);guides.set(guide,dest);}
  const ordered=orders[i], byPage=new Map();
  const slides=await Promise.all(ordered.map(async(k,j)=>{
   const p=x.slides[k],dest=folder+'/slide-'+(j+1)+ext(p);
   const path=await reuse(p,dest);byPage.set(k,path);return {order:slideNo+j,originalPage:k+1,path};
  }));
  const referenceSlides=x.slides.map((_,j)=>byPage.get(j));
  const frames=[];
  for(const [j,f] of list(x.frames).filter(Boolean).entries()){
    if(typeof f==='string'){frames.push({time:j,label:f});continue;}
    const {time,label,ms}=f,p=f.image||f.src,path=p?await reuse(p,folder+'/frame-'+(j+1)+ext(p)):undefined;
    frames.push({time,label,...(Number.isFinite(ms)?{ms}:{}),...(path?{path}:{})});
  }
  const pp=x.poster??x.slides[0];const poster=pp?await reuse(pp,folder+'/poster'+ext(pp)):undefined;
  const [nativeVideo,nativeDeck,nativeGuide]=await Promise.all([
   x.nativeVideo?reuse(x.nativeVideo,folder+'/preview.mp4'):undefined,
   x.nativeDeck?reuse(x.nativeDeck,folder+'/template.pptx'):undefined,
   x.nativeGuide?reuse(x.nativeGuide,folder+'/guide.md'):undefined
  ]);
  const agentFiles=[];
  for(const specPath of list(x.agentFiles)){
    const fileName=safe(specPath)?new URL(safe(specPath)).pathname.split('/').pop():'';
    if(!/^01-[A-Z0-9-]+\.(?:md|json|csv|jpe?g|png)$/.test(fileName))throw new Error('PowerPoint 复刻附件名无效');
    agentFiles.push(await put(specPath,folder+'/'+fileName,false));
  }
  items.push({order:i+1,folder,id:x.uid,originalMotion:x.id,revision:x.revision||"",title:x.title,english:x.en,category:x.category,nativeVideo,nativeDeck,nativeGuide,agentFiles,rasterTimeline:Boolean(x.rasterTimeline),
   collection:x.collectionTitle,summary:x.summary,sourceStudy:x.sourceStudy,layout:x.layout,layers:x.layers,motion:x.motion,
   reproduction:x.implementation,sources:x.sources,guide:guide?guides.get(guide):undefined,
   guidePage:guidePage(x),sceneStart:slideNo,slides,frames,poster,referenceSlides});
  slideNo+=slides.length;
 }
 const manifest={schemaVersion:3,projectName:project,outline,aspectRatio:'16:9',slideCount:slideNo-1,brief,createdAt:new Date().toISOString(),referencePlayer:'REFERENCE.html',agentGuide:'START_HERE.md',items};
 setStatus('核对原稿、对象和分镜…');
 const kit=await AgentKit.compile(manifest,files,readText,byId);
 const guidesAndSpecs=window.ExportBrief.compile(manifest,files);
 const replay=await window.ExportReplay.bundle(manifest,readText);
 const page=window.ExportReference.build({manifest,files});
 files.unshift(...kit,...replay,...guidesAndSpecs,['REFERENCE.html',page],['MANIFEST.json',JSON.stringify(manifest,null,2)]);
 for(const x of items)files.push([x.folder+'/SPEC.json',JSON.stringify(x,null,2)]);
 return {files,manifest};
}
$('export').addEventListener('click',async()=>{
 if(busy)return;const chosen=currentItems();if(!chosen.length)return;
 busy=true;drop.inert=true;$('bench-fields').inert=true;$('export').disabled=true;$('export').setAttribute('aria-busy','true');setStatus('正在读取展品…');
 try{
  const project=cleanName($('project').value),brief=$('brief').value.trim();
  const {files,manifest}=await assembleReference(project,brief,chosen,$('outline').value.trim());
  setStatus('正在压缩原稿与实播…');
  const blob=await MuseumZip.compress(files);const url=URL.createObjectURL(blob);const link=make('a');
  link.href=url;link.download=project+'-AI工程包.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  setStatus('已导出 '+chosen.length+' 件展品 · '+manifest.nativePageCount+' 页原稿');
 }catch(e){setStatus('导出未完成：'+e.message+'。工作台内容仍保留，可重试。');}
 finally{
  busy=false;drop.inert=false;$('bench-fields').inert=false;$('export').disabled=!currentItems().length;$('export').removeAttribute('aria-busy');
 }
});

function reconcileBench(){
 const held=archivedSlots.filter(v=>Array.isArray(v)&&typeof v[0]==='string');
 const entries=queue.map((id,i)=>[id,pageOrders[i]??null]).concat(held);
 archivedSlots=entries.filter(([id])=>!byId.has(id)).slice(0,100);
 const available=entries.filter(([id])=>byId.has(id)).slice(0,100);
 queue=available.map(([id])=>id); pageOrders=available.map(([,order])=>order);save();
}
function redrawCatalog(){
 $('stat-items').textContent=byId.size;$('stat-collections').textContent=collections.length;
 categoryOptions();renderCards();renderBench();
}
const publishedAnimations=new Set(["auto/card-hd/S04/e0d83004dcd00cea7b21.png", "auto/card-hd/S07/36a2a792ec5f087bafee.png", "auto/card-hd/S09/7b32f513f659658b3d23.png", "auto/card-hd/S10/6e800331b98886725e04.png", "auto/card-hd/S11/453aaa6dc072a94864e4.png", "auto/card-hd/S12/b5202661953b26453fef.png", "auto/card-hd/S13/761f76123602ba5f095e.png", "auto/card-hd/S15/bcd7f2c536a678bb08da.png", "auto/card-hd/S16/b1cb86db7a821659428e.png", "auto/card-hd/S24/c3580559f771a4a3a5a9.png", "auto/card-hd/S25/37051b2e4096b972adbf.png", "auto/card-motion/S04/e0d83004dcd00cea7b21.png", "auto/card-motion/S07/36a2a792ec5f087bafee.png", "auto/card-motion/S09/7b32f513f659658b3d23.png", "auto/card-motion/S10/6e800331b98886725e04.png", "auto/card-motion/S11/453aaa6dc072a94864e4.png", "auto/card-motion/S12/b5202661953b26453fef.png", "auto/card-motion/S13/761f76123602ba5f095e.png", "auto/card-motion/S15/bcd7f2c536a678bb08da.png", "auto/card-motion/S16/b1cb86db7a821659428e.png", "auto/card-motion/S24/c3580559f771a4a3a5a9.png", "auto/card-motion/S25/37051b2e4096b972adbf.png"]);
function publishedAnimation(type,id,revision){
 const path=`auto/${type}/${id}/${revision}.png`;
 return publishedAnimations.has(path)?new URL(path,base).href:null;
}
function approvedEntries(body){
 if(!body||!Array.isArray(body.items)||body.items.length>3000)throw new Error('上架索引格式无效');
 const out=new Map(), rejected=new Set();
 const fields=['category','summary','layout','layers','motion','implementation','creator'];
 const plain=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
 for(const raw of body.items){
  const id=raw?.id;
  if(typeof id!=='string'||!/^S(?:0[4-9]|[1-9]\d{1,4})$/.test(id))continue;
  if(out.has(id)||rejected.has(id)){out.delete(id);rejected.add(id);continue;}
  const root='/auto/media/'+id+'/';
  const slides=list(raw.slides);
  const title=plain(raw.title,180);
  if(!title||!slides.length||slides.length>12||new Set(slides).size!==slides.length||
     slides.some(p=>typeof p!=='string'||!p.startsWith(root)||!/^still-(?:0[1-9]|1[0-2])\.jpg$/.test(p.slice(root.length)))||
     raw.poster!==root+'poster.jpg'||raw.nativeVideo!==root+'preview.mp4'||
     raw.nativeDeck!==root+'template.pptx'||raw.nativeGuide!==root+'guide.md'){
    rejected.add(id);continue;
  }
  const x={id,title,slides:[...slides],poster:raw.poster,nativeVideo:raw.nativeVideo,nativeDeck:raw.nativeDeck,nativeGuide:raw.nativeGuide,revision:plain(raw.revision,96)};
  for(const k of fields)x[k]=plain(raw[k],k==='category'||k==='creator'?150:3800);
  x.anchors=list(raw.anchors).filter(a=>Array.isArray(a)&&Number.isFinite(a[0]));
  x.motionHD=publishedAnimation('card-hd',id,x.revision);
  x.motionFallback=publishedAnimation('card-motion',id,x.revision)||x.motionHD;
  const bvid=typeof raw.bvid==='string'&&/^BV[0-9A-Za-z]{10}$/.test(raw.bvid)?raw.bvid:'';
  x.category=x.category||'原生动效';
  x.sources=bvid?[{title:(x.creator||'参考来源')+' · Bilibili',url:'https://www.bilibili.com/video/'+bvid+'/'}]:[];
  out.set(id,x);
 }
 return [...out.values()].sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)));
}
function refreshCatalog(force=false){
 if(busy||!archiveReady||document.hidden||catalogInFlight||(!force&&Date.now()-catalogLast<8000))return catalogInFlight;
 catalogLast=Date.now();
 catalogInFlight=(async()=>{
  try{
   const r=await fetch(new URL('auto/catalog.json',base),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(7000)});
   if(!r.ok)throw new Error('上架索引暂不可读');
   const items=approvedEntries(await r.json());
   const stamp=JSON.stringify(items);
   if(stamp===catalogStamp){updateSpotlight();return;}
   catalogStamp=stamp;
   const current=$('collection').value;
   for(const [k,v] of byId)if(v.collection===AUTO_ID)byId.delete(k);
   collections=collections.filter(x=>x.id!==AUTO_ID);
   const select=$('collection');
   const optNode=Array.from(select.options).find(o=>o.value===AUTO_ID);
   if(items.length){
    const c={id:AUTO_ID,title:AUTO_TITLE,items};
    collections.push(c);
    if(!optNode)opt(select,AUTO_ID,AUTO_TITLE);
    items.forEach((x,j)=>byId.set(AUTO_ID+'/'+x.id,{...x,ordinal:j+1,collection:AUTO_ID,collectionTitle:AUTO_TITLE,uid:AUTO_ID+'/'+x.id}));
   }else if(optNode){optNode.remove();}
   if(current===AUTO_ID&&!items.length)select.value='';
   else if(current)select.value=current;
   else if(items.length&&new URLSearchParams(location.search).get('collection')===AUTO_ID)select.value=AUTO_ID;
   if(detailPlayer&&$('details').open){
    const activeId=$('details').dataset.exhibitId;
    if(activeId?.startsWith(AUTO_ID+'/')&&!byId.has(activeId))$('details').close();
   }
   updateSpotlight();reconcileBench();redrawCatalog();
  }catch{if(!spotlightItem)updateSpotlight(false);}
  finally{catalogInFlight=null;}
 })();
 return catalogInFlight;
}


async function start(){
 try{
  const [index,nativeIndex]=await Promise.all([fetchJson('collections/index.json'),fetchJson('native-index.json').catch(()=>({}))]);
  for(const [revision,record] of Object.entries(nativeIndex)){
   if(Number.isInteger(record.pages)&&record.pages>0)deckIndex.set(revision,record);
  }
  if(index.schema!=='museum-reviewed-v1'||!Array.isArray(index.collections)||!Number.isInteger(index.archivedCount)||!Number.isInteger(index.approvedCount))throw new Error('缺少审批索引');
  const paths=[...new Set(index.collections)];
  if(paths.length!==index.collections.length||paths.some(v=>typeof v!=='string'||!/^collections\/batch-[a-z0-9-]+\/collection\.json$/.test(v)))throw new Error('审批索引无效');
  const parsed=await Promise.allSettled(paths.map(fetchJson));
  skipped=parsed.filter(r=>r.status==='rejected').length;collections=parsed.filter(r=>r.status==='fulfilled').map(r=>r.value).filter(c=>c&&c.id&&c.title&&Array.isArray(c.items));
  if(skipped||collections.length!==paths.length||collections.reduce((n,c)=>n+c.items.length,0)!==index.approvedCount)throw new Error('审批索引与展品不一致');
  for(const c of collections){
    const r=c.release;
    if(typeof r?.id!=='string'||!/^[-a-z0-9]+$/.test(r.id)||typeof r.title!=='string'||collections.some(y=>y.id===r.id))continue;
    if(!releases.has(r.id))releases.set(r.id,{title:r.title,collections:new Set()});
    releases.get(r.id).collections.add(c.id);
  }
  for(const [id,r] of releases){if(r.collections.size<2)releases.delete(id);else opt($('collection'),id,r.title);}
  for(const c of collections){opt($('collection'),c.id,c.title);c.items.forEach((it,j)=>{if(!it||!it.title)return;const x={...it,ordinal:j+1,category:asText(it.category)||'未分类',slides:list(it.slides).map(a=>typeof a==='string'?a:a?.path||a?.image).filter(a=>rasterPath(a)&&safe(a)),collection:c.id,collectionTitle:c.title,uid:c.id+'/'+(it.id||j+1)};if(x.slides.length)byId.set(x.uid,x);});}
  const linkedCollection=new URLSearchParams(location.search).get('collection');
  if(releases.has(linkedCollection)||collections.some(x=>x.id===linkedCollection))$('collection').value=linkedCollection;
  categoryOptions();
  if(byId.size!==index.approvedCount){byId.clear();throw new Error('审批展品无效');}
  archiveReady=true;
  reconcileBench();
  redrawCatalog();
  void refreshCatalog(true);
 }catch(e){$('view-count').textContent='馆藏加载失败';$('cards').replaceChildren(make('div','err','未能打开馆藏。请刷新页面重试。'));renderBench();}
}
start();
