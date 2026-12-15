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

// Dialog and Agent package share the same numbered PowerPoint instructions.
const exhibitRecipes = {
 "original-01": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与逐帧表整理",
  "url": "https://www.bilibili.com/video/BV1u2TM6bEeY/?t=0",
  "steps": [
   "把背景照片铺满画布，再复制一份，只保留左侧约 17% 的窄条。对齐两张图，置顶窄条并在右缘加暗影。",
   "在两层之间画四枚圆角胶囊，每枚配一个独立编号。把胶囊左端藏在窄条下方，只露出右端。",
   "为四个状态各复制一页，向右拉长当前胶囊，收回上一枚。右侧标题另设位移，末页四组图文从下方依次进入。",
   "用插入 → 链接 → 本文档中的位置，把各编号热区指向对应页。"
  ],
  "check": "仅有参考帧。按工程包内 01-LAYOUT-MOTION.json 定位，按 01-FRAMES.csv 校时，检查左侧遮罩是否漏出标签。"
 },
 "MP01": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入一条水平线和等距日期节点。另画进度线、游标和竖线，按 Alt+F10 打开选择窗格，分别命名为 !!Elapsed、!!DateLens、!!DateStem。",
   "按 Ctrl+D 复制幻灯片两次。逐页把游标和竖线移到下一周，进度线只拉长右端。",
   "第 2、3 页选择切换 → 平滑 → 对象，持续 1.60 秒。选中当周三行文字，添加淡入，设为与上一动画同时、0.48 秒。"
  ],
  "check": "按 F5，每次翻页确认游标对准当周节点，三行要求自动出现。"
 },
 "MP02": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入 4 行 3 列的对比表。把决定性指标拆成表外的标签、A 值、B 值三个文本框。",
   "分别添加淡入，在动画窗格中按标签、A、B 排序，持续时间依次为 0.55、0.65、0.85 秒。",
   "在选择窗格将 B 值命名为 !!Seat-B。复制幻灯片，把这个文本框移到推荐区并放大，第 2 页设平滑切换 1.80 秒。"
  ],
  "check": "修改容量时同步修改两页的 B 值，放映时检查数字从表旁移动到推荐区。"
 },
 "MP03": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入等宽的矩形色带，按单元值排出基数。将新增部分的色带分成首购和复购两组，各自保留独立名称。",
   "复制页面，固定基数，把新增方块分成两块。示例中两格代表 80，三格代表 120，总增量为 200。",
   "再复制一页，突出复购三格并标注 120 ÷ 200。给后两页分别设置 1.50 秒、1.35 秒的平滑切换。"
  ],
  "check": "换数据后同步调整格数、增量和占比，核对分项之和。"
 },
 "MP04": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "用矩形画责任行和左缘色条，另插入圆形任务卡。按 Alt+F10，将三者命名为 !!OwnerRow、!!OwnerEdge、!!Manuscript。",
   "复制页面，移动任务卡到授权核验处。同步移动高亮行和色条，写入阻塞原因。",
   "再复制一页，把任务卡移到发布位置。后两页用切换 → 平滑 → 对象，设为 1.25 秒，勾选单击鼠标换页。"
  ],
  "check": "停在第 2 页讲解阻塞，确认下一次单击才继续交接。"
 },
 "MP05": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "用横竖两条分界线画四象限。将每个圆点、标签和注释编组，按 Alt+F10 依次命名为 !!entryA 至 !!entryD。",
   "复制幻灯片，在第 2 页保留轴线和选中的 B 组，弱化其余三个组，放大拥堵风险的标记。",
   "在行动区加入后果和开闸方案，第 2 页选择切换 → 平滑 → 对象，持续 1.50 秒。"
  ],
  "check": "从第 1 页放映，确认焦点始终落在同一个风险点。"
 },
 "MP06": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "用等距细矩形排出波形，叠放半透明选区和起止线。按 Alt+F10 找到 !!Select 和 !!StartBoundary。",
   "复制页面，放大 5 至 7 秒的选区，并让左右边界随波形移动。",
   "再复制一页，移去选中区段，将右段向左接到左段。第 2、3 页分别设平滑切换 1.28、1.48 秒。"
  ],
  "check": "选中操作按钮，用插入 → 链接 → 本文档中的位置指定目标页，放映测试选段、删除、返回。"
 },
 "MP07": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "选中 !!CostBridge，在图表设计 → 编辑数据中填写预算、支出和结余。三页各有独立的工作簿，需要同步更新。",
   "在柱形上方放一个无填充的描边矩形，命名为 !!Emphasis，独立于图表。",
   "复制两页，先把框缩到节省额，再移到结余柱。各页锁定相同纵轴范围，后两页设平滑切换 1.58 秒。"
  ],
  "check": "核对示例节省 1,500 元后结余 600 元，换数据要同时更新说明和焦点框。"
 },
 "MP08": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入原图并锁定纵横比，把待观察的亮点置于圆形标记中心，另画引线和说明。",
   "按 Alt+F10，保留 !!Voyager、!!Target、!!Leader。复制整页，进入图片格式 → 裁剪，固定取景框并放大框内照片。",
   "将底图放大至原来的 8 倍，拖动图片让亮点重新对准圆心。第 2 页设平滑切换 1.95 秒。"
  ],
  "check": "来回翻页，核对圆心没有漂移，保留照片署名。"
 },
 "MP09": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "制作建议总览、客流表和成本表三页。将客流、成本各自做成独立的可点击形状。",
   "选中客流形状按 Ctrl+K，选本文档中的位置 → 第 2 页。成本形状同样链接第 3 页。",
   "在两个明细页分别绘制返回按钮并链接第 1 页。给明细页设置 1.55 秒平滑切换。"
  ],
  "check": "按 F5，依次测试总览到客流再返回、总览到成本再返回，两条路线都要独立可用。"
 },
 "MP10": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "先画路线底图，把起终点和共同地标固定。用插入 → 形状 → 任意多边形沿道路绘制路线，把站点做成独立圆点。",
   "复制页面，只移动需要绕行的线段和站点。按 Alt+F10 保留对应线段的名称，修改 !!Minutes 的时长。",
   "两页都设切换 → 平滑 → 对象，持续 1.60 秒。用 Ctrl+K 给路线按钮添加双向页内链接。"
  ],
  "check": "切换两条线路，确认地标不动，耗时与停靠条件同步变化。"
 },
 "MP11": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "选中 !!distribution，通过图表设计 → 编辑数据更新分布，固定坐标轴。另画时限线 !!cut 和半透明区间 !!window。",
   "复制页面，把时限线从第 4 天移到第 3 天。将区间宽度设置成两个刻度间的距离。",
   "用另一种颜色标出新增超时，更新 !!count 与说明。第 2 页设置平滑切换 1.60 秒。"
  ],
  "check": "核对总量不变，新增超时只计入两个阈值之间的数据。"
 },
 "MP12": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "把通知标题、日期、星期、正文和报名信息拆成独立文本框，日期底板单独命名为 !!Calendar。",
   "复制页面，移动原有日期与地点到上方，放大日期底板，留出正文位置。",
   "再复制一页，将正文收成短段并对齐报名信息。后两页分别设置对象平滑 1.60、1.28 秒。"
  ],
  "check": "检查日期和地点在三页内容一致，缩短正文后重新核对换行。"
 },
 "MP13": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "画两条任务带和一道合稿线，用 Alt+F10 分别命名为 !!Survey、!!Interview、!!Merge。按同一日刻度对齐起点。",
   "复制页面，只缩短较短的任务带，并拉长等待区。合稿线仍对齐较长任务的终点。",
   "再复制一页，缩短关键任务，左移合稿线和后续编辑区，更新总天数。两次平滑切换均设 1.60 秒。"
  ],
  "check": "按 F5 逐步查看，总工期第一次仍为 6 天，第二次才变为 5 天。"
 },
 "MP14": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "绘制分钟刻度，单独绘制截止线。用矩形表示 12 分钟校对时段，在选择窗格中命名为 !!Proof。",
   "复制幻灯片，按住 Shift 横移时段及起止标签，整体提前 10 分钟，保持矩形宽度不变。",
   "把 !!Time 从 17:02 改为 16:52，同步修改余量说明。第 2 页选切换 → 平滑 → 对象，持续 1.85 秒。"
  ],
  "check": "放映核对两端等距移动、截止线静止，前后校对时长仍为 12 分钟。"
 },
 "MP15": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入三张封面，按 Alt+F10 分别命名为 !!HarbourArt、!!HillArt、!!BloomArt。将每张封面的标题和票数排在一起。",
   "复制页面，先上下错开三张封面，分别更新原票、核减数和有效票。",
   "再复制一页，按有效票数横向换位，让名称和票数随对应图片一起移动。放大获选封面。"
  ],
  "check": "第 2、3 页分别设平滑切换 1.45、1.80 秒。检查换位后标题仍与各自封面对应。"
 },
 "MP16": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "先画房间网格、门窗和入口。插入两块等比例工作台，命名为 !!DeskA 和 !!DeskB，与地面分开。",
   "复制页面，保持两张桌子的尺寸和方向不变，分别向相反方向平移，空出中央区域。",
   "将 !!PrintArea 放在两桌之间，填写按网格换算的面积。第 2 页设置平滑切换 1.75 秒。"
  ],
  "check": "检查示例空出的 9 平方米不包含桌面，工作台没有移出墙线。"
 },
 "MP17": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "每条引语和代号各用一个文本框，成对选中后按 Ctrl+G。按 Alt+F10 打开选择窗格，将五组命名为 !!voiceA1、!!voiceB1、!!voiceC1、!!voiceA2、!!voiceB2。",
   "选中左侧幻灯片缩略图按 Ctrl+D。第 2 页把 A1、B1 移到左栏，C1、A2 移到右栏，B2 留在下方。拖动整组，保留双叹号。",
   "在第 2 页选切换 → 平滑 → 效果选项 → 对象，持续时间填 1.60 秒，使用单击换页。",
   "复制第 2 页，保留 B2 组并移到页首下方。再单击组内引语，将字号从 19 磅调到 37 磅，平滑切换改为 1.75 秒。"
  ],
  "check": "回到第 1 页按 Shift+F5，单击两次再往回翻。每个代号都应跟随原话。改词时同步更新前两页五组引语及第 3 页的 B2。"
 },
 "MP18": {
  "label": "馆内原创",
  "origin": "依据馆内制作说明整理",
  "url": "",
  "steps": [
   "插入一个文字框，复制一份，分别设成蓝色和红色。按 Alt+F10 命名为 !!BlueFace 和 !!RedFace。",
   "选中两层，用形状格式 → 对齐 → 水平居中、垂直居中，使基线和字号一致。",
   "复制页面，让两层分别向左右错开。再复制一页，让两层回到同一位置。第 2、3 页分别设平滑切换 1.64、1.80 秒。"
  ],
  "check": "用开始 → 替换同步更新三页共六处字样，放映检查最后一页重影完全消失。"
 },
 "S04": {
  "label": "教程对照 · 00:26",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1494y1x7kK/?t=26",
  "steps": [
   "用圆角矩形做书页，拖黄色控点缩小圆角。打开设置形状格式，加入轻微阴影。",
   "用渐变矩形做装订处的明暗带。复制到另一侧，沿中线对齐，分别放上图片和文本。",
   "复制整页替换内容。约 01:52 打开切换选项，选双页卷曲，检查右页向左翻过书脊。"
  ],
  "check": "馆内版第 2、3 页均为 1.24 秒。换照片时保留书脊位置。"
 },
 "S07": {
  "label": "教程对照 · 00:12",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV16Z421M7YL/?t=12",
  "steps": [
   "00:12 剪切纸纹图，右击页面 → 设置背景格式 → 图片或纹理填充 → 剪贴板。",
   "00:28 裁好一根纸轴并复制，选中两根按顶端对齐，把它们并拢在页面中心。",
   "00:49 将山水图放到轴后。动画 → 劈裂，效果选项选从中间向左右展开，开始设为与上一动画同时。",
   "01:10 分别为左右轴添加向左、向右的直线路径，终点落在画卷两边，时长与劈裂相同。01:52 给题字添加淡入。"
  ],
  "check": "教程把路径平滑开始与结束设为零。馆内版保留缓动，展开用 2 秒，题字淡入用 0.65 秒。"
 },
 "S09": {
  "label": "教程对照 · 00:16",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1xJ4m1T7PJ/?t=16",
  "steps": [
   "00:16 让风景图铺满一页。复制图片，右键设置背景格式 → 图片或纹理填充 → 剪贴板，保留上层同图。",
   "00:28 选中上层图片，添加强调动画 → 放大/缩小。效果设 120%，与上一动画同时开始，持续 5 秒。",
   "00:52 画与页面等宽的横条，设无轮廓、幻灯片背景填充，添加柔化边缘，再把上层图片的缩放效果复制到横条。",
   "01:20 把错位标题和小字置于顶层，放映检查文字不动、横条内外景物错层移动。"
  ],
  "check": "原教程可重复到幻灯片末尾。馆内版只播放一轮，避免回卷。"
 },
 "S10": {
  "label": "教程对照 · 00:04",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1gB4y1e7MH/?t=4",
  "steps": [
   "选中主体，依次用动画 → 添加动画叠加飞入、淡化、两次放大/缩小。每次都从添加动画进入，防止替换前一项。",
   "打开动画窗格，将四项放在同一时间组。00:21 将淡化设为 1 秒，第二次缩放设为 0.75 秒，延迟 0.01 秒。",
   "00:34 右击缩放项 → 效果选项，调整两次缩放的比例，第二次设为 400%。预览时检查飞入和放大同时发生。"
  ],
  "check": "馆内版将主体位移与缩放写成 0.77 秒的原生时间线。替换 REPLACEABLE PHONE HERO PNG 时使用更改图片。"
 },
 "S11": {
  "label": "教程对照 · 00:13",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1Vm411R7S1/?t=13",
  "steps": [
   "插入文本框，用插入 → 符号添加重复符号，字体选微软雅黑，字符间距改为紧缩，段落居中。",
   "00:55 从添加动画选择动作路径，调整路径大小和角度，让路径起点与文字的初始位置重合。",
   "打开效果选项 → 动画文本，按字母顺序播放，逐步调节间隔，使符号在同一路径上首尾相随。"
  ],
  "check": "馆内版改为两组弧线绕透明定位点旋转，每轮 8.30 秒。改线色时保留定位点，照片与标题不参与旋转。"
 },
 "S12": {
  "label": "教程对照 · 00:04",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1xL411E7W6/?t=4",
  "steps": [
   "插入柱形图并编辑数据。复制图表，从开始 → 粘贴 → 选择性粘贴转成可拆分的图元，右击取消组合两次。",
   "00:18 用圆角矩形替换各柱，统一底部对齐。让年份标签跟随各自的柱形。",
   "00:36 复制页面，调整柱宽、柱高与横向分布。先做数据最多的页面，再逐页减少一列，完成后倒排页面。",
   "为相邻页添加平滑切换，单段时间设为 0.75 秒，核对新柱从右端长出。"
  ],
  "check": "馆内版把三轮增长压在同一页。修改年份时同步维护柱底、数值和标签位置。"
 },
 "S13": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1JE411w73J/?t=0",
  "steps": [
   "按住 Shift 画正圆，设置无填充、浅色细轮廓。用对齐工具把圆心固定在波源。",
   "在动画窗格中为圆添加放大和淡出，两项同时启动，调整终点使圆边越出上下画幅。",
   "复制波圈，把每一圈的启动时间向后错开约 0.8 秒，最后一圈完全淡出后再换页。"
  ],
  "check": "馆内版把每圈分成 36 段控制透明度。用选择窗格按波圈编号改整圈，衔接处半径要相等。"
 },
 "S15": {
  "label": "作者案例",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/ui-navigation-demo-using-animation/",
  "steps": [
   "用宽屏版式画左侧导航栏，等距排五个图标，在图标下面放一块正方形选中色块。",
   "复制页面，固定导航栏，让色块下移一个图标间距。把照片与青色切面移向左侧，将标志缩小移至右上角。",
   "为两页设置平滑，再在动画窗格按顺序给三组产品加进入效果。"
  ],
  "check": "作者示例结合页内动画和平滑。馆内只取首次换景，将其做成 2.60 秒单页轨道，菜单、产品和标志分层编辑。"
 },
 "S16": {
  "label": "作者案例",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/morph-intro/",
  "steps": [
   "在幻灯片上插入窄长矩形，旋转成斜带并延伸到画布外。用选择窗格给每条带设置唯一的双叹号名称。",
   "复制页面，保留名称，改变两条对角斜带的角度、长度和位置。在选择窗格调节前后顺序，使它们在中间交织。",
   "仅给首幕添加擦入，后续选择切换 → 平滑 → 对象，逐页改变颜色。"
  ],
  "check": "馆内斜带名为 !!ribbon-00 到 !!ribbon-23，换场为 2.13 秒，第 3 页停在暖色状态。"
 },
 "S26": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/animated-timelines/",
  "steps": [
   "画好固定的时间轴，把月份标签与两侧节点分组。在前一页将下个月的节点摆在画布外。",
   "复制页面，把下一组节点移回轴线上。按原作者的两个方案，月名字母逐个变化可选平滑 → 字符，整组移入则选对象。",
   "放映检查新月份从右侧进入，两侧节点同时靠拢，轴线不漂移。"
  ],
  "check": "馆内改成单页轨道。保留 JAN-STAY、FEB-BADGE、FEB-LEFT、FEB-RIGHT 四组，标签起始右移 1010 磅，左右组各外移 512 磅。"
 },
 "S27": {
  "label": "作者案例",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/morph-as-slide-design/",
  "steps": [
   "用正方形旋转 45° 做装饰板，填充白到浅灰的渐变，加入白色细线。把方板放在幻灯片本页，避开母版。",
   "复制幻灯片，将旧标题移至左边界外，新标题从页顶移入。移动原有方板，让它们在下一页重新排列。",
   "再复制一页，把上、下方画布外的照片移入版心。两页选择切换 → 平滑 → 对象。"
  ],
  "check": "馆内两次切换为 2.00、2.03 秒。前后页都保留移动对象，以免出现突然淡换。"
 },
 "S30": {
  "label": "作者案例",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/carousel-motion-effect/",
  "steps": [
   "在同一行放入多张独立照片，用图片格式 → 图片效果 → 映像添加倒影。下方另画细线和进度块。",
   "复制幻灯片，将下一张图移到主要位置并放大，旧图缩小移向另一侧，同时平移进度块。",
   "逐页复制并用平滑切换串联。原作者用七页完成轮转，动画窗格不另加动画。"
  ],
  "check": "馆内取前两次换图，在单页用 7 条横向轨道完成。替换 !!S30-photo 系列时保持裁剪比例。"
 },
 "S31": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/can-morph-be-used-with-videos/",
  "steps": [
   "插入一张比取景框更宽的全景照片，进入图片格式 → 裁剪，把多余画面留在裁剪框外。",
   "复制页面，再进裁剪模式。拖动框内的照片向左，保持取景框边界不动。",
   "再复制一页，往右拖回另一处景物。给后两页应用平滑切换，检查边缘不露白。"
  ],
  "check": "馆内版用固定白色矩形裁出窗口。移动 !!Panorama Image，先左移约 405 磅，再右移 216 磅，分别用 1.72、1.80 秒。"
 },
 "S82": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/look-back-phone-chat-conversation-animation/",
  "steps": [
   "将每个聊天气泡、头像与文本编成一组，在手机框内留出可见区域。",
   "原作者早期做法是给气泡组添加向上直线路径，后来的做法是复制整页，在下一页移动气泡组并选择平滑切换。",
   "把下一条气泡预放在视窗下方。每次向上移动已有气泡后，再将下一条移入，保持原有间距。"
  ],
  "check": "馆内采用单页 3.60 秒轨道，前三组同步推移，第四组单独跟进。调整气泡高度后要同步调整遮罩。"
 },
 "S83": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://www.brightcarbon.com/blog/masking-effects-powerpoint-stencils-animation/",
  "steps": [
   "插入比画布更宽的照片。上面铺一个不透明矩形，再输入粗体标题。",
   "先选矩形，再按 Shift 选文字，点形状格式 → 合并形状 → 剪除，得到镂空字窗。",
   "在选择窗格选底图，动画 → 添加动画 → 直线路径。拖红绿端点，使照片在字后向左移动且始终覆盖字窗。",
   "双击路径，勾选自动翻转，再到计时中设置重复次数。"
  ],
  "check": "馆内单程 9.34 秒。换图时保留遮罩和正文的位置。"
 },
 "S97": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/powerpoint-video-picture-frame/",
  "steps": [
   "将照片放在上层，在其下方放一层略大的同宽高比画面，裁剪后露出均匀的窄边。原作者以视频作为动态边框。",
   "馆内改用独立照片、托底和框线。将它们编组，命名为 !!EvidenceCartridge。",
   "把组缩小放在左上方，旋转 −11.2°。复制页面，将组移至左侧阅读区，放大至页面宽度的 54%，恢复 0°。"
  ],
  "check": "第 2 页应用对象平滑 1.31 秒，检查画框斜落、回正时文字仍保持原位。"
 },
 "S99": {
  "label": "作者图文教程",
  "origin": "作者示例与馆内复做",
  "url": "https://thepowerpointblog.com/3d-turntable/",
  "steps": [
   "原作者在第 1 页对三维模型添加转盘强调，复制后将模型缩小并右移，给第 2 页添加平滑切换。",
   "馆内改用静态照片和左侧信息栏。将照片放右侧，把深青色矩形移到页面左边界外。",
   "给矩形添加向右的直线动作路径，终点贴左边缘。在动画窗格里设置平滑结束，再让主标题和三组正文依次进入。"
  ],
  "check": "馆内单页时长 4.80 秒。换照片时用图片格式 → 更改图片，避免覆盖左栏文字。"
 },
 "S106": {
  "label": "教程对照 · 00:13",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1i64y1p72p/?t=13",
  "steps": [
   "00:13 插入五张图片，另画一个居中的圆角矩形。用形状效果 → 映像调整倒影，再复制出左右两组较小的矩形。",
   "00:40 让小矩形对称排列，后排置底，全部取消轮廓。复制页面，保持每页的五个图框位置一致。",
   "01:02 逐张剪切照片，选对应矩形 → 设置形状格式 → 图片或纹理填充 → 剪贴板。相邻页将同一张图顺次换到下一格。",
   "02:08 选中后续幻灯片，点切换 → 平滑。放映检查右图进中间，主图退向左侧。"
  ],
  "check": "馆内改为三页同名图片，切换分别为 1.16、1.21 秒。用更改图片同步替换各页对应照片。"
 },
 "S110": {
  "label": "教程对照 · 00:04",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1iX4y1V7iN/?t=4",
  "steps": [
   "00:04 设置深色背景，输入 0 到 9，缩窄文本框使每行只显示一位数。复制成三列，顶端对齐、横向分布。",
   "00:22 在读数窗口上方画同色矩形，复制到下方，置于数字前面，只露出一行。给边缘加轻微阴影。",
   "00:40 复制整页，在选择窗格中逐列选中数字，按方向键上移，让目标数字落入窗口。",
   "00:49 给第 2 页添加平滑切换，检查数字连续向上滚动。"
  ],
  "check": "馆内用 !!reel-1、!!reel-2、!!reel-3 三组。示例 000 → 138 分别上移 1、3、8 个行距，平滑 1.76 秒。"
 },
 "S24": {
  "label": "馆内复做 · 原片 · 00:03",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1Dk4y1d7hz/?t=3",
  "steps": [
   "把手机外框、屏幕和边缘组合，图片保留在组内。打开选择窗格，标题、两段正文和下一节内容各自独立。",
   "给手机组叠加缩放与竖直路径，让宽高同比例变化。把开始放在 0.42 秒，2.87 秒归位，标题单独淡出。",
   "在动画窗格将正文设为 3.515 秒开始、5.10 秒结束。下一节从下方进入，时间为 6.53 至 8.13 秒。"
  ],
  "check": "馆内版将三个动作放在同一页。改内容时展开组内编辑，保留连续路径。"
 },
 "S25": {
  "label": "教程对照 · 00:28",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1Ty411q7KD/?t=28",
  "steps": [
   "右击画布设置图片背景，插入等大的深色矩形压暗画面。再插入正六边形，复制一份，按住 Ctrl 和 Shift 从中心放大副本。",
   "保留外环的细描边，内层选设置形状格式 → 幻灯片背景填充，去掉轮廓。章号另用独立文本框。",
   "复制页面，分别旋转内外六边形一个角，替换右栏文案，添加平滑切换。"
  ],
  "check": "馆内内外环均逆时针转 60°，章号不旋转。旧图留底，新图透明度从 100% 到 0%，切换 1.19 秒。"
 },
 "S32": {
  "label": "教程对照 · 00:27",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1MK4y1n78J/?t=27",
  "steps": [
   "在页面中心画矩形，选形状格式 → 对齐，分别水平、垂直居中。复制形状，进入视图 → 幻灯片母版。",
   "插入图片占位符，粘贴矩形并对齐。先选占位符，再选裁切形状，用合并形状 → 相交，关闭母版。",
   "在普通视图插入照片，复制斜面并保持边缘平行。约 02:55 复制页面，拉开色块并调整图片，给后一页添加平滑切换。"
  ],
  "check": "馆内改成单页原生轨道。展开 Mask layers 改斜面，用更改图片替换 Photo - Change Picture。"
 },
 "S33": {
  "label": "教程对照 · 00:17",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1PmfhYJEoT/?t=17",
  "steps": [
   "准备群像和单人照片，先复制幻灯片，再在切换选项中选择平滑。将用于取景的圆形与底图分开。",
   "在第 2 页收小圆窗，保留底片尺寸，让人物从侧面移进来。给文字和人物分别安排终点。",
   "再复制页面，将圆窗移到右上角，把下一张头像从左侧移入，同时替换介绍文字。"
  ],
  "check": "馆内保留 !!ensemble-held-image，后两页平滑时长为 1.32 秒和 0.80 秒。检查群像没有随圆窗一起缩小。"
 },
 "S35": {
  "label": "教程对照 · 00:09",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV19C4y1K7yX/?t=9",
  "steps": [
   "将背景设为米色，插入四个与幻灯片等高的窄矩形，取消轮廓，分别填色。",
   "为每个色签加章号和标题，插入四张对应的图片并置于底层，收在色签后。",
   "00:36 复制幻灯片，将第一个色签移到左侧，拉出第一张图。再复制一页，收回旧图，移开第二个色签，展开下一张。",
   "重复至四章都能展示。选中五页，应用切换 → 平滑，检查相邻页图片和色签方向一致。"
  ],
  "check": "馆内版色签宽 160 磅，四次切换依次为 1.38、1.37、1.41、1.45 秒。"
 },
 "S36": {
  "label": "教程对照 · 00:19",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV19y421q7W5/?t=19",
  "steps": [
   "插入 → 形状 → 空心弧。用 iSlide 调整控点，分出一个 60° 的扇区。",
   "打开环形布局，将数量设为 6，共用同一中心，调整偏移角使六段首尾相接。",
   "为可见扇区设置形状格式 → 图片或纹理填充。将扇区绕同一轴心组合，保留标题在组外。"
  ],
  "check": "馆内版在选择窗格展开 Wheel - native rotation pivot 换图。绕画面下方的轴点旋转 60°，用时 1.32 秒。"
 },
 "S41": {
  "label": "馆内复做 · 原片 · 01:34",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1nP411f74s/?t=94",
  "steps": [
   "插入同一张图两次，使用图片格式 → 裁剪，让两张图起始都落在右侧同一位置，宽 308 磅、高 332 磅。",
   "把底图命名为 !!Expanding Landscape，保留一张独立小图在前景。复制页面，将底图向左上移并放大至铺满画面。",
   "给前景小图添加白色边线，保持图框位置。后一页设置切换 → 平滑 → 对象，持续 1.46 秒。"
  ],
  "check": "两层图片都需要更改图片，检查主景是否对应，文字底部的渐变遮罩要保留。"
 },
 "S42": {
  "label": "教程对照 · 00:23",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1B34y197ii/?t=23",
  "steps": [
   "将去掉背景的产品图片放进页面，按展示顺序把其余产品缩小排在角落，对应文字放在画布外。",
   "00:32 复制页面，将旧说明拖到左侧画布外，再将新说明从右边拖进正文区。",
   "将旧产品缩回缩略图位置，把下一张放大并移到展示台。约 01:00 给后一页添加平滑切换。"
  ],
  "check": "馆内版为四页，切换约 1.92 至 1.95 秒。只改产品和文案，固定圆台及背景光晕。"
 },
 "S44": {
  "label": "教程对照 · 00:04",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1wZ4y187zX/?t=4",
  "steps": [
   "插入 → 图表 → 百分比堆积条形图。编辑数据，第一项输入完成率，第二项用 1 减去第一项。",
   "把剩余部分设为灰色，删除多余坐标轴和图例。插入圆角矩形，对齐进度条边缘。",
   "用两个矩形合并出白色遮罩，放在图表前方露出圆角窗口。给完成率加文本标签。"
  ],
  "check": "馆内用 40 个原生状态模拟回弹。左端固定，右端先越过目标、回缩再落定。示例轨道宽 688，80% 对应宽度 550.4，改数时同步移动标签。"
 },
 "S50": {
  "label": "教程对照 · 00:09",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1Xg411L7iV/?t=9",
  "steps": [
   "把照片填入胶片窗口，连同胶片底和齿孔一起选中，按 Ctrl+G 编组。",
   "添加动画 → 动作路径 → 直线。把路径旋转到与胶片长边平行，双击动画，将平滑开始、平滑结束都设为零。",
   "00:55 复制胶片，放大后放到左侧底层。选中副本的路径，打开效果选项 → 反转路径方向。"
  ],
  "check": "馆内版保持左侧正文不动，只移动右侧胶片。用选择窗格展开胶片组换图，检查齿孔和照片同速移动。"
 },
 "S52": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1aM41127Vd/?t=0",
  "steps": [
   "将居中的图片、暗罩、题名与三道环线分离。分别组合四套图片和文字，把各自起始位置叠在中心区域。",
   "打开动画窗格，为每组同时添加对角线移动和放大。先定终点，调整平滑结束，让四组停在各自角落。",
   "按左上、右上、右下、左下顺序延迟启动，固定中心题名。"
  ],
  "check": "馆内四组分别由 13、14、13、12 个带时间的原生状态构成。换内容时要同步所有状态。"
 },
 "S55": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1bU4y1Z7ry/?t=0",
  "steps": [
   "上下各插入一行标题，分别向画面两侧错开。新标题使用整行文本框，通过字体 → 字符间距调宽字距。",
   "为上下两行各画一道无轮廓的径向渐变光带，中间亮、边缘透明，分别设成暖白与冰蓝。",
   "复制页面，收紧字距，让两行相向归位。放大光带并淡出，在第 2 页应用对象平滑 1.85 秒。"
  ],
  "check": "馆内旧稿使用 !!Glyph 对象。替换既有内容时两页保持同名，固定照片与上下分隔线。"
 },
 "S57": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1xa4y1r7v7/?t=0",
  "steps": [
   "在底图上放置独立图表面板，画好九个数据节点，依次用线连接。月份、单位、数值和说明分别放置。",
   "用与面板同色的矩形覆盖折线，在动画窗格添加向右的路径，或给遮罩添加向右擦除的退出效果。",
   "按折线经过各节点的先后添加标记，末段再淡入原因说明，坐标轴全程固定。"
  ],
  "check": "原教程在 After Effects 中使用关键帧和修剪路径。以上为 PowerPoint 替代步骤，改数据后同步节点和遮罩边界。"
 },
 "S58": {
  "label": "教程对照 · 00:12",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1WE421L7xf/?t=12",
  "steps": [
   "将首张风景图铺满页面，画四个矩形作为缩略图，分别用图片或纹理填充。按底端对齐，再横向分布。",
   "将第一张缩略图上移，复制整页。把第一张移回基线，将第二张沿竖直方向升高，替换主画面。",
   "重复复制至四页，选择后续页 → 切换 → 平滑 → 对象。检查每个缩略图仅上下移动。"
  ],
  "check": "馆内版上移量为画面高度的 5.83%，转场约 0.93 秒。将 !!Hero 新图叠在旧底图上，避免淡化时闪白。"
 },
 "S37": {
  "label": "教程对照 · 00:04",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1he4y1e77F/?t=4",
  "steps": [
   "将说明放在左侧，突出关键词。在图片与文字之间加圆形装饰，在底部放渐变蒙版，再加按钮与辅助文字。",
   "馆内复做时把背景、标题、正文、青色标本编成一组，放在琥珀色页面上方。用选择窗格暂时隐藏上层。",
   "给旧标本添加向右下的动作路径，两道圆环同时放大。重新显示青色组，给整组添加圆形扩展的进入效果。"
  ],
  "check": "青色组约在 0.80 秒开始，持续 0.98 秒。保留整组，让文字和图像一起从圆窗显露。"
 },
 "S39": {
  "label": "馆内复做 · 原片 · 00:10",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1GA411571B/?t=10",
  "steps": [
   "在同一页放三张可替换照片，每张另配一组半透明卡片。按 Alt+F10 分别找到 Scene 1、2、3。",
   "给照片上方加竖向遮罩，把下一张图放在右侧。保持图像比例，横向展开遮罩，让新场景从右向左显露。",
   "在动画窗格为旧卡片设置向左退出，新卡片沿照片前缘跟进。复制这一段到第三幕，前一段停稳再启动。"
  ],
  "check": "馆内版总轨道为 5.40 秒。更换照片时也换掉卡内对应的光学贴片，防止残留旧景。"
 },
 "S48": {
  "label": "馆内复做 · 原片 · 00:05",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1ub421n78a/?t=5",
  "steps": [
   "插入三个同心椭圆，向下小幅错开形成底座。把居中标题复制到后一页并上移，保留四周框线。",
   "在底座上水平分布三组数据源，再加双菱形节点。按 Alt+F10 为各对象设置唯一的双叹号名称。",
   "依次复制状态页，把下层等比缩小并下移。在上面由右向左排开五个四边形，外侧面板顶边逐渐抬高。",
   "继续缩拢中层，再展开屏阵和两侧说明。给连续状态页应用切换 → 平滑 → 对象。"
  ],
  "check": "馆内版共 13 页。按页替换对应图文，逐次放映检查下层始终留在原轴线上。"
 },
 "S49": {
  "label": "教程对照 · 00:17",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1214y1R7ML/?t=17",
  "steps": [
   "00:17 插入主图。在图片下端画矩形，设为黑色渐变填充，分别调整两端透明度。",
   "00:40 插入圆角矩形，复制三份，分别放入缩略图。选中四张，执行底端对齐和横向分布。",
   "将第一张上移，复制页面后将它移回原位，升起第二张并替换主图。为后一页添加平滑切换。"
  ],
  "check": "馆内用一页的分时状态做换图，约 0.73 秒经过白场。按选择窗格里的时间顺序替换主图，其余两张索引保持静止。"
 },
 "S62": {
  "label": "馆内复做 · 原片 · 00:09",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1R5411v7z7/?t=9",
  "steps": [
   "在图片上方画自由曲线闭合成开口，用原生形状编辑顶点。将外围做成遮罩，照片放在后面。",
   "左栏上下各放一块与背景同色的矩形。把旧章号放在窗口内，新章号排在下方，置于两块遮罩后面。",
   "复制页面，上移章号和正文，扩大右侧窗口。保留页眉、页脚和照片位置，第 2 页设对象平滑 1.88 秒。"
  ],
  "check": "馆内保留可编辑的自由形状窗口。改章号后检查上下两个边缘都能遮住未入场的文字。"
 },
 "S63": {
  "label": "教程对照 · 00:08",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1fV4y1H7MN/?t=8",
  "steps": [
   "画一条导航底带，在需要开口处叠加圆形。先选底带再选圆，点击形状格式 → 合并形状 → 剪除。",
   "将开口边缘处理成圆角，补上同色图形与圆点。复制页面，移动圆点到下一站，分别填入两页图文。",
   "00:30 给第 2 页添加平滑切换，检查圆点和切口始终对齐。"
  ],
  "check": "馆内用单页路径重做。同步移动两个同心圆，旧图上退，新图从上方落下，最后让指标从蓝轨下方出现。"
 },
 "S64": {
  "label": "教程对照 · 00:47",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1554y1G7Fr/?t=47",
  "steps": [
   "在幻灯片中放好人物和文字。选中幻灯片缩略图，按 Ctrl+D 复制，保留前后页的原对象。",
   "在第 2 页移动人物，而后选切换 → 平滑。需开窗时，在无轮廓矩形上按 Shift 画正圆，先选矩形再选圆，用合并形状 → 剪除。",
   "馆内案例改用四组人物。将前两组和后两组分别从上下方向排进同一行，保留职责文字为独立对象。"
  ],
  "check": "以下载原稿的三页为准。让职责卡在人像落位时显现，检查人物没有在两段之间停顿。"
 },
 "S65": {
  "label": "馆内复做 · 原片 · 00:06",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1wW4y1M7D4/?t=6",
  "steps": [
   "画好总图和两个黄色定位点，地图与定位点编组。用四块同背景色矩形围出固定视窗，另放独立详情牌。",
   "复制总览页，围绕 A 点移动并放大地图组，随后将详情牌从约 5% 展开。复制一页按相反方向收回。再为 B 点做一对页面。",
   "选中 A、B 热点，按 Ctrl+K → 本文档中的位置，分别链接第 2、4 页。详情页返回按钮分别链接第 3、5 页。"
  ],
  "check": "第 3、5 页都要保留两个入口。按 F5 走完 A 和 B 两条往返路线，检查黄点没有脱离地图。"
 },
 "S69": {
  "label": "馆内复做 · 原片 · 00:08",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1724y1L7iS/?t=8",
  "steps": [
   "按统一量尺画五对独立柱形，底端对齐。百分比、站点标签、圆点和线段分别放置。",
   "在选择窗格分别找出每一对柱，修改高度后同步把中心上移高度增量的一半，锁住柱底。",
   "在动画窗格从左至右错开各组的增长时间，在后半段让点和连接线依次出现。"
  ],
  "check": "馆内单页增长轨道持续 3 秒。这里的柱形与数字独立，改数据时须同步标签、圆点和连线。"
 },
 "S72": {
  "label": "教程对照 · 00:14",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1MG4y1P7YM/?t=14",
  "steps": [
   "统一照片尺寸并排成横列。画一条黑色无轮廓矩形，沿上边复制等距的小白方块形成齿孔。",
   "复制整条齿孔到下边，把上下黑边与照片编组。复制一份放在下方，左右两端补足画布外的图片。",
   "选中两条胶片，各自添加水平直线路径，一条向左、一条向右。设为与上一动画同时，距离和持续时间相同。"
  ],
  "check": "馆内的 Reel 1 向右、Reel 2 向左，轨道约 7.17 秒。展开组内更改图片，避免拆组丢失运动。"
 },
 "S73": {
  "label": "馆内复做 · 原片 · 00:03",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1KP4y1W7nL/?t=3",
  "steps": [
   "将每张卡的照片、编号、标题和正文分别编组，在选择窗格中依次命名为 !!card-group-01 至 !!card-group-04。",
   "把四组叠到中央，先在画面四列标出各自落点。逐组添加移动路径，外侧两张的行程较长。",
   "用添加动画叠加旋转，左右两边取相反方向。中途角度最大，再反向转回，结束时让四卡底端对齐。"
  ],
  "check": "馆内将移动和旋转写入同一页的 4.10 秒轨道。改字请展开组合，保留四组的旋转中心。"
 },
 "S80": {
  "label": "教程对照 · 00:19",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1op4y1N7st/?t=19",
  "steps": [
   "在图片两侧画无轮廓黑色长条，复制等距小矩形做出齿孔。将图和边条编组，再复制第二条。",
   "动画 → 添加动画 → 直线路径。对齐绿色起点与第一张图，拖动红色终点，确保末张图片能进入画面。",
   "给第二组设置反向路径，两组都选与上一动画同时。双击路径，将平滑开始和结束调到零。"
  ],
  "check": "原教程为横向胶片。馆内转成竖向双列，左上右下，各移动画面高度的 82.8%，持续 1.60 秒。"
 },
 "S81": {
  "label": "教程对照 · 00:22",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1gw411U7TN/?t=22",
  "steps": [
   "按住 Shift 画圆弧，在形状轮廓中设置颜色和粗细。复制两次，三条弧顶端对齐并横向分布。",
   "复制三条弧作暗色底轨，各自置于彩弧下方。拖动彩弧黄色控点，使弧长对应各自的百分比。",
   "给三条彩弧添加向上的直线路径，同时落入底轨，再分别加入数值、名称、样本量和口径。"
  ],
  "check": "馆内底轨为 278°，彩弧扫过角度为 278° × 比例。三条弧的起点在落点下方 1.75 英寸，改百分比时连同控点一起调。"
 },
 "S84": {
  "label": "馆内复做 · 原片 · 00:03",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1cZ4y1Z7rg/?t=3",
  "steps": [
   "插入宽屏照片，图片格式 → 裁剪 → 填充。上下各画一块黑色无轮廓矩形，标题和副题单独放到最上层。",
   "为照片添加向下直线路径，只改变纵坐标。给上幕加向下路径、下幕加向上路径，两个终点保留足够的取景高度。",
   "把标题和副题路径设为向上。打开动画窗格，让各层同时开始，末段减速，检查上下幕没有盖住主题。"
  ],
  "check": "馆内全段为 4.74 秒。用选择窗格暂时隐藏遮片可检查底图，完成后恢复显示。"
 },
 "S86": {
  "label": "馆内复做 · 原片 · 00:10",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1Tx421X7HR/?t=10",
  "steps": [
   "用与背景同色的矩形盖住文字区域，在顶层输入粗体字。先选矩形，再按 Shift 选文字。",
   "点击形状格式 → 合并形状 → 剪除，得到镂空字窗。把景物素材放在字窗后，保留文字内部的封闭区域。",
   "馆内版选中字窗下的照片，添加向左的直线路径。预览时拖动路径终点，确保移动全程笔画里都有图像。"
  ],
  "check": "底图向左移动 4.30 秒，末段减速。新标题需要重新剪除，正文、照片和外框不参与移动。"
 },
 "S89": {
  "label": "馆内复做 · 原片 · 01:05",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1G4421X7yE/?t=65",
  "steps": [
   "建立三张横向并列的卡片，分别放置编号、标题、正文。下方画蓝色横幅，把结论和配图独立排放。",
   "在选择窗格为卡片底板和文字命名，复制页面。第 2 页把三卡改成左侧纵向排列，逐个调整文字框宽度。",
   "把原蓝色横幅向右上拉高扩成右栏，移动结论和配图。点切换 → 平滑 → 对象，设为 1.96 秒。"
  ],
  "check": "检查三张卡片排序一致，蓝色横幅是连续展开，正文没有被挤出卡面。"
 },
 "S95": {
  "label": "馆内复做 · 原片 · 00:12",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1b541137vN/?t=12",
  "steps": [
   "在页面中线两边各画一页纸，等宽对齐。用渐变窄条做书脊，页边、图片、页码和正文保持独立可编辑。",
   "复制整页，保留书脊位置和两侧纸张边界，只更新下一跨页的图片和段落。",
   "选中第 2 页，打开切换 → 页面卷曲 → 效果选项，选双页卷曲，方向从右往左，持续时间 0.96 秒。"
  ],
  "check": "按 Shift+F5 预览，检查纸背阴影越过中线，书脊稳定，翻完后两页完整展开。"
 },
 "S133": {
  "label": "教程对照 · 00:14",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV16m2tYqEUQ/?t=14",
  "steps": [
   "选中图片，打开图片格式 → 图片效果 → 柔化边缘，调节柔化程度，让图像融入背景。把文案放在独立文本框中。",
   "馆内复做时在白卡上放置标题、说明和原图。第 1 页把白卡放在下边界外，第 2 页移入版心。",
   "复制第 2 页，把卡片从 612 磅放大到 816 磅宽，同步调整图文尺寸。再复制一页，选图片格式 → 颜色 → 灰度。"
  ],
  "check": "馆内软边约 15 磅。三次对象平滑分别为 0.86、1.02、0.85 秒，背景不跟卡片移动。"
 },
 "S137": {
  "label": "馆内复做 · 原片 · 00:19",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV15F411E7P8/?t=19",
  "steps": [
   "插入四张照片并横向分布，分别在选择窗格中命名为 !! 可点击照片 加各自编号。",
   "复制索引页，将选中的同名图片从 194 × 144 磅放大到满版，裁剪 → 填充，再放上底部题注。",
   "在索引页选中该图，按 Ctrl+K → 本文档中的位置 → 对应详情页。给大图及返回按钮添加回到第 1 页的链接。"
  ],
  "check": "为进出状态添加 1.05 秒对象平滑。按 F5 逐图检查，手动演示时可关闭自动换页。"
 },
 "S141": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1eb421b7ok/?t=0",
  "steps": [
   "将图片裁好后复制一份。原图上叠加一块黑色矩形，透明度约 36%，让副本位于暗层上方。",
   "选中副本，图片格式 → 裁剪 → 裁剪为形状 → 椭圆，再选纵横比 1:1。拖动裁剪框，保持框内照片与原图对齐。",
   "给圆窗命名为 !! 持续实景圆窗。复制页面，逐页调整圆形裁剪区域，底图和暗层保持不动。"
  ],
  "check": "后三页设置对象平滑 1.13 秒。检查圆内外线条能接上，亮窗应沿原图移动。"
 },
 "S144": {
  "label": "馆内复做 · 原片 · 00:03",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1q64y1u7VB/?t=3",
  "steps": [
   "在深色背景上插入产品图，锁定纵横比。按 Alt+F10 将图片命名为 !! 岩影产品图。",
   "在宽 960 磅的页面上把图片左边设为 −40 磅、宽 644 磅。将独立正文框放在横坐标 640 磅，宽 261 磅。",
   "复制页面，把产品图左边调至 38 磅、宽度改为 561 磅。右侧文字先排好，再让产品向左侧阅读区收拢。"
  ],
  "check": "使用切换 → 平滑 → 对象，时长 1.12 秒。换产品时保留同名图，核对没有挤占正文。"
 },
 "S145": {
  "label": "教程对照 · 00:08",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1Zk4y1a7eL/?t=8",
  "steps": [
   "把正反两张图片设成相同尺寸，水平、垂直居中叠放。先在选择窗格里选中第一张。",
   "约 00:26 打开动画 → 添加动画 → 更多退出效果，选横向收拢的效果，让第一面收成一条侧棱。",
   "约 00:31 选第二张，添加进入动画 → 伸展，方向与前一面一致。设为上一动画之后，预览两面衔接。"
  ],
  "check": "馆内用九页对象平滑保留四次翻牌。每张卡宽 148 → 3 → 148 磅，中心不变，收窄 0.57 秒、展开 0.59 秒。"
 },
 "S149": {
  "label": "馆内复做 · 原片 · 00:19",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1UV411B7N7/?t=19",
  "steps": [
   "插入 → 图表，选择簇状柱形图，再插入圆环图。分别用编辑数据填入同一组分类和数值。",
   "把两张图分别放在宽 386 磅的卡片上，底部放独立的结论文本。复制页面，将主卡放大到宽 504 磅，另一张收至 211 磅。",
   "再复制页面，把焦点切到另一张卡，最后复制初始页恢复并排。选中后三页，应用对象平滑 1.16 秒。"
  ],
  "check": "修改数据时逐页检查两个图表的数据表和结论，固定图表的分类顺序。"
 },
 "S154": {
  "label": "馆内复做 · 原片 · 00:00",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV1ys4y1X761/?t=0",
  "steps": [
   "在页面下方画四个箭尾标签，按水平分布对齐，标签下方另画一条蓝色短线，作为选中标记。",
   "复制页面三次，逐页替换左侧插画、右侧标题和正文。每页将原来的蓝线向右移动一个标签间距。",
   "给每个箭尾按 Ctrl+K，选本文档中的位置并指向对应章节。让每页都保留四个入口。"
  ],
  "check": "馆内宽 960 磅，间距 213 磅，平滑切换 1.01 秒。放映测试跨章跳转和返回。"
 },
 "S162": {
  "label": "教程对照 · 00:09",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1EV411n7Uf/?t=9",
  "steps": [
   "建立黑底白字页面，输入关键词。把起始文字放到页面下方，留出向上收束的空间。",
   "给文字添加直线路径，拖动红色终点，使文字朝远处的汇聚点移动。",
   "00:56 用添加动画叠加强调 → 放大/缩小，尺寸填 70%，与移动同时开始。复制到其他关键词，错开时间。"
  ],
  "check": "馆内改用六页同名文字对象，每页平滑 1 秒。主焦点为 42 磅，远一层减 7 磅，最低 10 磅，并逐层调暗。"
 },
 "S176": {
  "label": "馆内复做 · 原片 · 00:17",
  "origin": "依据演示与馆内底稿整理",
  "url": "https://www.bilibili.com/video/BV12pJBzSEpu/?t=17",
  "steps": [
   "先排四行四列的数据区，将 16 根条形分别命名为 !! 独立柱 加行列号。把标题、图例和左侧正文留在独立层。",
   "复制页面，只保留第三列鲜色，其他列调淡。再复制两次，做全部调淡和全部恢复。",
   "复制出共轴页，按四个时段分行，让各条从相同横坐标开始。将条高设为 7.5 磅，隐藏小图上的数值，再做返回状态。",
   "选后五页分别设对象平滑 0.218、0.188、0.285、0.270、0.240 秒。"
  ],
  "check": "原视频演示生成动态素材再插入。馆内使用可编辑原生柱形，改数时同步修正各页同名条的宽度。"
 },
 "S177": {
  "label": "教程对照 · 00:49",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1wcCQBdE18/?t=49",
  "steps": [
   "画覆盖图片的矩形作为暗层。再插入圆角矩形，将黄色控点拖到两端呈半圆，复制出六个长窗。",
   "错开各窗的上下边缘。用同一张照片填充，逐个调整裁剪，让跨窗的拱线和砖缝保持连续。给圆窗加轻微阴影。",
   "馆内将六窗铺在左侧，把三条说明放到右侧独立文本框。先让整页遮光层在约 0.30 秒内退去。"
  ],
  "check": "三条说明在 0.90、1.12、1.35 秒开始擦入，持续 0.92、0.895、0.94 秒。换图时底图和六个窗口都要更新。"
 },
 "S183": {
  "label": "教程对照 · 00:09",
  "origin": "原教程操作与馆内复做",
  "url": "https://www.bilibili.com/video/BV1SP41157HB/?t=9",
  "steps": [
   "插入正圆，调整大小。轮廓使用向右的线性渐变，把左端透明度调到 100%，只保留靠近读点的弧线。",
   "沿弧线放置年份，将中间年份放大并加深。右侧另放该年份对应的标题与说明。",
   "00:42 复制页面，移动年份，让下一年进入固定读点，更新右侧内容。再复制一次，给后两页添加对象平滑。"
  ],
  "check": "馆内相邻年份间隔 26°，当前年份 23 磅，其他 13 磅。两次切换分别 1.24、1.41 秒，底图和读点不动。"
 }
};
function recipeFor(x){
 const recipe=exhibitRecipes[x.id];
 if(recipe)return recipe;
 const instruction=asText(x.implementation);
 return {label:'馆内制作说明',origin:'按原稿核对',url:'',steps:instruction?[instruction]:[],check:'对照实播放映核对对象、顺序与时长。'};
}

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
 const recipe=recipeFor(x),method=make('section','detail-method');
 const head=make('div','method-head'),steps=make('ol');
 const source=recipe.url&&link(recipe.label,recipe.url,false);
 head.append(make('h3','','复刻方式'),source||make('span','',recipe.label));
 for(const step of recipe.steps)steps.append(make('li','',step));
 method.append(head,steps,make('p','method-check',recipe.check));
 body.append(method);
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
   reproduction:x.implementation,recipe:recipeFor(x),sources:x.sources,guide:guide?guides.get(guide):undefined,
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
