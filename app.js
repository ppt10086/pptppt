'use strict';
const $=id=>document.getElementById(id);
const make=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!=null)n.textContent=t;return n;};
const button=(label,cls,run)=>{const b=make('button',cls,label);b.type='button';b.addEventListener('click',run);return b;};
function exhibitAction(icon,label,run,kind='exhibit-action'){
 const control=button('',`icon-btn ${kind} ${icon}`,run);
 control.dataset.lgButton='';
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
 $('bench').dataset.collapsed=String(!open);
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
// Reserve the first requests for the five covers. Warm gallery posters ahead of scrolling.
const nearbyPosters=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(entry.isIntersecting)loadPoster(entry.target);
 }
},{rootMargin:'560px 0px'}):null;
function loadPoster(video){
 if(!video.dataset.poster)return;
 nearbyPosters.unobserve(video);
 video.poster=video.dataset.poster;
 delete video.dataset.poster;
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
 }else if(poster){
  if(!interactive&&nearbyPosters){
   v.dataset.poster=poster;
   nearbyPosters.observe(v);
  }else v.poster=poster;
 }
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
  nearbyPosters?.unobserve(v);v.pause();v.remove();
  if(!interactive&&x.motionFallback)backup=mountCardImage(x,into,poster);
  else {into.append(poster);backup={play(){},pause(){},destroy(){poster.remove();}};}
  if(playing)backup.play();
 }
 v.addEventListener('error',fallback);
 return {element:v,play(){
  playing=true;
  if(backup)return backup.play();
  loadPoster(v);
  if(v.ended&&!preview)v.currentTime=0;
  return (preview?preview.play():v.play())?.catch(error=>{if(error.name!=='AbortError')fallback();});
 },pause(){playing=false;preview?.pause();v.pause();backup?.pause();},destroy(){
  destroyed=true;nearbyPosters?.unobserve(v);preview?.destroy();v.pause();v.removeAttribute('src');v.load();v.remove();backup?.destroy();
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
 const lineColor=document.documentElement.dataset.theme==='dark'?'rgba(255,189,154,':'rgba(162,88,58,';
 for(let i=0;i<=lines;i++){
  const t=i/lines;
  const wave=Math.sin(phase-1.55*t),echo=Math.sin(phase-1.55*t-.76);
  const lift=(narrow?.026:.041)*wave;
  const spread=.032*echo;
  ink.strokeStyle=lineColor+((84-48*t)/255)+')';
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
 previewToggle.checked=playing;
 previewToggle.closest('[data-lg-switch]').__lgSwitch?.sync();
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
previewToggle.addEventListener('change',()=>{
 const next=previewToggle.checked;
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
 if(!items.length){$('result').textContent='';$('options').__lgAccordion?.collapse();}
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
  pager.append(prev);
  for(let i=0;i<count;i++){
   const num=button(String(i+1),'page-index',()=>showPage(i));
   num.setAttribute('aria-label','第 '+(i+1)+' 页');
   if(i===shelfPage)num.setAttribute('aria-current','page');
   pager.append(num);
  }
  pager.append(next);
  for(const b of pager.children)b.dataset.lgButton='';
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
   card.dataset.lgGlassCard='';
   const inner=make('div','lg-glass-card__inner');
   box.append(meta,title);inner.append(visual,box);card.append(inner);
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

// Use the saved exhibit's native motion, even when its reference uses a different technique.
const exhibitRecipes = {
 "original-01": {
  "effect": "遮罩抽拉",
  "objects": "四枚等宽胶囊连同编号在固定遮罩后横移，左端始终藏在画宽约 17% 的接缝下。",
  "timing": "上一枚退回时下一枚伸出。按 01-FRAMES.csv 的 tabN_right 和 tabN_cx 同步圆尾与数字，右侧内容随状态切换。",
  "preserve": "只移动胶囊和编号，禁止水平拉伸数字。遮罩用底图的同位置裁片，换图后一起更新。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1u2TM6bEeY/?t=0"
 },
 "MP01": {
  "effect": "时间游标推进",
  "objects": "!!DateLens 和 !!DateStem 共用横坐标，!!Elapsed 左端锁定，右端跟随游标。",
  "timing": "两次对象平滑各 1.60 秒，每次前进一个节点。落点页三行要求各用 0.48 秒显现。",
  "preserve": "改日期间距时同步移动节点、竖线和进度终点，底轴不能漂移。",
  "label": "馆内原创",
  "url": ""
 },
 "MP02": {
  "effect": "对比值移入结论",
  "objects": "决定性指标独立于表格。!!Seat-B 在表旁和推荐区是同一对象，只有它跨页移动。",
  "timing": "标签、A、B 在 0、0.20、0.45 秒开始淡入，分别持续 0.55、0.65、0.85 秒。下一页用 1.80 秒平滑承接 B。",
  "preserve": "两页保留同名 B 值并同步改数。把它并回表格会失去移动轨迹。",
  "label": "馆内原创",
  "url": ""
 },
 "MP03": {
  "effect": "增量拆分与聚焦",
  "objects": "固定 !!base 基数带。新增的 !!first 两格和 !!repeat 三格各自跨页配对，从连续色带分成两组。",
  "timing": "先平滑 1.50 秒拆出两组，再用 1.35 秒突出复购组。每一格代表相同数值。",
  "preserve": "按同一单位重算两组宽度和占比，保持分拆前后新增总长一致。",
  "label": "馆内原创",
  "url": ""
 },
 "MP04": {
  "effect": "任务卡交接",
  "objects": "圆卡 !!Manuscript 在责任行间移动。!!OwnerRow 和 !!OwnerEdge 同时定位到当前负责人。",
  "timing": "每次单击触发 1.25 秒对象平滑。中间页停在核验环节，下一次单击才继续。",
  "preserve": "卡片中心、高亮行中线和色条中心始终同高，改行距要三者一起调。",
  "label": "馆内原创",
  "url": ""
 },
 "MP05": {
  "effect": "象限聚焦",
  "objects": "坐标轴固定，圆点、标签与注释按风险各自组合。!!entryB 保留位置，其他组弱化。",
  "timing": "用 1.50 秒对象平滑放大目标标记并转入处置说明，视线始终落在 B 点。",
  "preserve": "改数据先重定坐标，再更新两页的同一组。放大前后核对圆心和注释指向。",
  "label": "馆内原创",
  "url": ""
 },
 "MP06": {
  "effect": "局部放大与剪接",
  "objects": "波形、!!Select 和 !!StartBoundary 共用时间刻度，选段放大后删除中间部分，两端接合。",
  "timing": "平滑 1.28 秒聚焦 5–7 秒，再用 1.48 秒合拢缺口。按钮链接负责选段、删除和返回。",
  "preserve": "换区间时按同一时间比例移动选区和边界。改页序后复查三个按钮的跳转目标。",
  "label": "馆内原创",
  "url": ""
 },
 "MP07": {
  "effect": "瀑布图焦点迁移",
  "objects": "原生图表 !!CostBridge 与高亮框 !!Emphasis 分离，框跟随所讲的支出或结余柱。",
  "timing": "相邻页用 1.58 秒平滑移动焦点。各页图表保持同一坐标范围，避免整张图跳动。",
  "preserve": "三页数据表分开保存。改数要同步更新三份，并把焦点框重新对齐柱顶和柱底。",
  "label": "馆内原创",
  "url": ""
 },
 "MP08": {
  "effect": "定点放大",
  "objects": "照片 !!Voyager 在固定裁剪框内放大，!!Target 圆心始终压住同一亮点，引线接在圆边。",
  "timing": "圆标、引线、注释依次从 0.75、0.915、1.10 秒进入，再以 1.95 秒对象平滑放大取景。",
  "preserve": "换图先找两页共同的细节，再调整框内图片偏移。往返切换时细节不能滑出圆心。",
  "label": "馆内原创",
  "url": ""
 },
 "MP09": {
  "effect": "证据分支往返",
  "objects": "总览的客流、成本各有独立热区，分别进入两张证据页，两页各自链接回总览。",
  "timing": "进入总览用 1.40 秒平滑，进入证据页用 1.55 秒。由点击目标决定走哪条路线。",
  "preserve": "保留跨页同名对象和回程链接。重排后逐条测试从总览进入再返回。",
  "label": "馆内原创",
  "url": ""
 },
 "MP10": {
  "effect": "路线改道",
  "objects": "起终点和共同地标不动。绕行线段与站点同名配对，!!Minutes 在固定位置换值。",
  "timing": "两种路线间平滑 1.60 秒，移动分岔段和接驳点，保持公共路段重合。",
  "preserve": "改路径后把相邻线段端点吸合，站点中心要始终落在路线上。",
  "label": "馆内原创",
  "url": ""
 },
 "MP11": {
  "effect": "阈值滑移",
  "objects": "!!distribution 保留同一分布。!!cut 横移，!!window 只覆盖新旧阈值之间的区间。",
  "timing": "1.60 秒对象平滑，把时限从第 4 天推到第 3 天，色带宽度对应一天。",
  "preserve": "固定横轴尺度。改阈值后重新计算色带两端和区间计数，分布总量不变。",
  "label": "馆内原创",
  "url": ""
 },
 "MP12": {
  "effect": "通知重排为海报",
  "objects": "日期底板 !!Calendar、日期和地点分层，原来的信息块跨页移动并改变字号。",
  "timing": "先用 1.60 秒平滑把日期提到上方，再用 1.28 秒扩大视觉重点并重排正文。",
  "preserve": "同一字段沿用同名文本框。改长标题后核对终态换行与日期底板的留白。",
  "label": "馆内原创",
  "url": ""
 },
 "MP13": {
  "effect": "并行排程收缩",
  "objects": "!!Survey、!!Interview 共用起点。!!Merge 始终对齐较晚完成的任务，空档由等待区补齐。",
  "timing": "两次平滑各 1.60 秒。先缩短短任务，闸线不动。再缩短长任务，闸线和总工期一起提前。",
  "preserve": "按同一日刻度换算两条带宽。合稿位置取两条终点的较大值，不能跟随任意一条。",
  "label": "馆内原创",
  "url": ""
 },
 "MP14": {
  "effect": "时段整体前移",
  "objects": "校对条 !!Proof 和起止标签组成一个时间窗口，截止线和刻度固定。",
  "timing": "1.85 秒对象平滑，窗口两端同时提前 10 分钟，条宽仍对应 12 分钟。",
  "preserve": "改提前量时给两端相同的位移，保持标签对准条边和分钟刻度。",
  "label": "馆内原创",
  "url": ""
 },
 "MP15": {
  "effect": "封面换位",
  "objects": "每张封面、名称和票数保留各自身份。三组先上下错开再横向换位，最后聚焦获选项。",
  "timing": "对象平滑先用 1.45 秒拉开层次，再用 1.80 秒完成排序和聚焦。",
  "preserve": "按封面身份匹配跨页对象，不能按名次重命名。复查换位后票数仍属于原封面。",
  "label": "馆内原创",
  "url": ""
 },
 "MP16": {
  "effect": "双桌让位",
  "objects": "房间网格和门窗锁定。!!DeskA 与 !!DeskB 等比保持原尺寸，沿相反方向移动。",
  "timing": "用 1.75 秒对象平滑拉开间距，两桌停稳后中央形成连续空地。",
  "preserve": "按平面图比例计算净空面积。换场地后先定位墙线，再确定桌子终点。",
  "label": "馆内原创",
  "url": ""
 },
 "MP17": {
  "effect": "引语归组与单条放大",
  "objects": "!!voiceA1 等五组各自绑定说话人和原话。第 2 页 A1、B1 左移，C1、A2 右移，B2 单独留在下方。",
  "timing": "第一次单击用 1.60 秒对象平滑归组。第二次用 1.75 秒让同一个 !!voiceB2 上移，组内 !!quoteB2 从 19 磅放大到 37 磅。",
  "preserve": "保留组名和子对象名，直接改组内文字。最后一页沿用 B2 组，确保代号随原话移动，放大时没有两份引语交叉淡化。",
  "label": "馆内原创",
  "url": ""
 },
 "MP18": {
  "effect": "双色分版再套准",
  "objects": "!!BlueFace 与 !!RedFace 是两个独立文字层，共用字体、字号、字距与基线。",
  "timing": "先用 1.64 秒对象平滑分开两版，再用 1.80 秒让两层中心与基线重合。",
  "preserve": "三页六处文字同步改，检查末页字腔边缘没有第二圈彩边。",
  "label": "馆内原创",
  "url": ""
 },
 "S04": {
  "effect": "中缝卷页",
  "objects": "左右半页共用一条固定书脊，页边与装订阴影在相邻跨页重合。",
  "timing": "第 2、3 页使用原生双页卷曲 pageCurlDouble，每次 1.24 秒，纸面绕中缝翻过。",
  "preserve": "只换跨页内容，保留纸张外框和中线。翻页中段应看见弯曲纸背，落页后书脊不跳动。",
  "label": "教程对照 · 00:26",
  "url": "https://www.bilibili.com/video/BV1494y1x7kK/?t=26"
 },
 "S07": {
  "effect": "双轴开卷",
  "objects": "ScrollPanel 从中央向左右劈裂。LeftRod、RightRod 各走一条水平直线，题字 Calligraphy 单独淡入。",
  "timing": "0.78 秒三者同时起动，展开用 2 秒。左右轴分别外移画宽的 37.81% 和 37.73%，前后各一半时间用于加减速。1.85 秒题字开始淡入，持续 0.65 秒。",
  "preserve": "改画幅后按卷面两端重定路径，起点仍在中央。让题字在开卷途中出现，别等轴停稳才显示。",
  "label": "教程对照 · 00:12",
  "url": "https://www.bilibili.com/video/BV16Z421M7YL/?t=12"
 },
 "S09": {
  "effect": "柔边错层缩放",
  "objects": "同一张湖图分成静止背景和前景 ZoomLake。三条柔边带 Strip1–3 取幻灯片背景填充，标题置顶固定。",
  "timing": "前景与三条带同时等比放大到 120%，持续 5 秒，前半加速、后半减速，播完保持终态。",
  "preserve": "换图同步替换背景和前景，保持同一取景。横带只放大形状，带内仍透出静止的背景，才能看到错层。",
  "label": "教程对照 · 00:16",
  "url": "https://www.bilibili.com/video/BV1xJ4m1T7PJ/?t=16"
 },
 "S10": {
  "effect": "主体从纵深推近",
  "objects": "手机主图沿右下至落点的轨迹移动，同步放大、淡入。编号与三组英文独立跟进。",
  "timing": "0.02–0.79 秒主体缓出，前 0.42 秒淡入。编号从 0.59 秒进入，英文从 0.79 秒起每隔 0.185 秒跟进。",
  "preserve": "用更改图片保留主图对象和透明边距，校准主体视觉中心，避免移到终点才突然变大。",
  "label": "教程对照 · 00:04",
  "url": "https://www.bilibili.com/video/BV1gB4y1e7MH/?t=4"
 },
 "S11": {
  "effect": "双弧反向拖尾",
  "objects": "两组长短弧各用四个透明锚点确定同一圆心，圆形照片、金边与标题锁定。",
  "timing": "两组同时执行原生陀螺旋，一组顺时针 1057°，另一组逆时针 721°，均持续 8.30 秒。",
  "preserve": "换照片后重合照片与弧组圆心。移动弧线时连同透明锚点一起移动，保留两组不同的角速度。",
  "label": "教程对照 · 00:13",
  "url": "https://www.bilibili.com/video/BV1Vm411R7S1/?t=13"
 },
 "S12": {
  "effect": "逐年增柱与重排",
  "objects": "柱身、顶帽、底帽和年份是四个联动对象。右端新柱向上长，旧柱同步左收并重排。",
  "timing": "单页连续三轮。已有柱的长轨道约 4 秒，后入柱分别用 2.536 和 1.134 秒追上最后落点。",
  "preserve": "柱底固定，顶帽跟柱顶，年份跟横坐标。改数要联动柱高和中心高度，避免整柱浮起。",
  "label": "教程对照 · 00:04",
  "url": "https://www.bilibili.com/video/BV1xL411E7W6/?t=4"
 },
 "S13": {
  "effect": "同心波纹衰减",
  "objects": "所有圆环共用一个波源，半径逐渐增大，透明度随扩散增加。文字和渐变底保持静止。",
  "timing": "每隔约 0.8 秒发出一圈，每圈用 36 个约 0.10 秒的连续状态衔接，末圈淡尽后停留。",
  "preserve": "移动波源要同步所有状态的圆心，前一段末半径等于后一段初半径，尾段完全透明后再隐藏。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1JE411w73J/?t=0"
 },
 "S15": {
  "effect": "侧栏驱动换景",
  "objects": "导航栏锁定，选中色块下移一格。青色切面退向左缘，标志缩到右上，设备依次露出。",
  "timing": "各层共用 2.60 秒页内时间线，先让选中状态改变，再收切面，最后让三组设备错时显现。",
  "preserve": "调整菜单间距时同步修改色块终点。设备置于切面下层，保持揭开顺序。",
  "label": "作者案例",
  "url": "https://thepowerpointblog.com/ui-navigation-demo-using-animation/"
 },
 "S16": {
  "effect": "斜带交织",
  "objects": "24 条 !!ribbon 各自保留身份，斜带通过端点、角度及前后层次的变化交织。标题独立。",
  "timing": "首屏错时擦入，约 2.38 秒开始对象平滑，持续 2.13 秒。约 4.51 秒形成暖色构图。",
  "preserve": "两态保留 !!ribbon-00 至 23 的一一对应，斜带两端要超出画布，转到中间角度也不露断头。",
  "label": "作者案例",
  "url": "https://thepowerpointblog.com/morph-intro/"
 },
 "S24": {
  "effect": "手机回收接正文",
  "objects": "手机框、屏幕与边缘作为一组等比缩小并移动，封面标题单独淡出，正文和下一节各走独立轨迹。",
  "timing": "同一页 10.30 秒。0.42–2.87 秒回收手机，3.515–5.10 秒正文进入，6.53–8.13 秒下一节上滑。",
  "preserve": "在组内换屏幕图，保持外框与内容同速。保留各段之间的停留，避免拆页导致中途重新定位。",
  "label": "原片对照 · 00:03",
  "url": "https://www.bilibili.com/video/BV1Dk4y1d7hz/?t=3"
 },
 "S25": {
  "effect": "六边形转场",
  "objects": "旧图窗、新图窗、外轮廓共用中心，章号独立。旧图留底，新图在旋转中显现。",
  "timing": "1.19 秒对象平滑，三层同步逆时针转 60°，新图透明度从 100% 降到 0%。章号淡换，正文上移。",
  "preserve": "逐页保留图窗同名配对。只让图窗转，数字始终正立，转到半程轮廓和图边仍重合。",
  "label": "教程对照 · 00:28",
  "url": "https://www.bilibili.com/video/BV1Ty411q7KD/?t=28"
 },
 "S26": {
  "effect": "时间轴相向归位",
  "objects": "时间轴固定。JAN-STAY 原地淡出，FEB-BADGE 从右移入，FEB-LEFT 与 FEB-RIGHT 从两边靠拢。",
  "timing": "总轨道 3.40 秒。标签起点在目标右侧 1010 磅，两侧节点各外移 512 磅。一月在 0.52 秒开始淡出，持续 0.385 秒。",
  "preserve": "改版面后以轴上目标位置为准重算组偏移，节点与月份标注要同时落在刻度上。",
  "label": "作者图文教程",
  "url": "https://thepowerpointblog.com/animated-timelines/"
 },
 "S27": {
  "effect": "方板连续换景",
  "objects": "标题、两张照片和斜方板分别跨页匹配。方板在两段之间保持连续的运动位置。",
  "timing": "第一次对象平滑 2 秒，旧标题左退、新标题从上方落下。第二次 2.03 秒，照片从上下两侧相向进入。",
  "preserve": "退场对象保留在下一页画布外。两段共用中间页的方板，避免交接时重置角度。",
  "label": "作者案例",
  "url": "https://thepowerpointblog.com/morph-as-slide-design/"
 },
 "S30": {
  "effect": "照片变宽接力",
  "objects": "三张 !!S30-photo 各有中心横坐标和宽度两条轨道，第七条控制底部进度块。",
  "timing": "6.167 秒内同向滑动两次，下一张在移入时变宽，前一张边退边收，进度块跟随焦点缓停。",
  "preserve": "更改图片时保留各自裁剪比例。同步修改中心和宽度，确保相邻照片交界不漏底。",
  "label": "作者案例",
  "url": "https://thepowerpointblog.com/carousel-motion-effect/"
 },
 "S31": {
  "effect": "定窗横移",
  "objects": "!!Fixed Crop Matte 固定窗口，只有 !!Panorama Image 在窗口后横移，标题与窗沿不动。",
  "timing": "对象平滑先用 1.72 秒左移约 405 磅，再用 1.80 秒从该位置向右回移约 216 磅。",
  "preserve": "替换全景图时预留双向移动余量。以窗口两端检查最远位置，不能出现空边。",
  "label": "作者图文教程",
  "url": "https://thepowerpointblog.com/can-morph-be-used-with-videos/"
 },
 "S32": {
  "effect": "斜面拉开",
  "objects": "照片向下略向右移动，Mask layers 横向展开，标题、导向方块和正文独立跟进。",
  "timing": "照片用 1.10 秒，遮罩用 1.30 秒。标题、方块、正文分别延迟 0.215、0.242、0.562 秒进入。",
  "preserve": "只替换底图，保持遮罩在上层。按移动全程预留照片出血，尤其检查斜边上下端。",
  "label": "教程对照 · 00:27",
  "url": "https://www.bilibili.com/video/BV1MK4y1n78J/?t=27"
 },
 "S33": {
  "effect": "圆窗收束与移焦",
  "objects": "!!ensemble-held-image 保持原尺寸。先收圆窗，再把圆窗整体移向右上，人物和正文独立进入。",
  "timing": "第一次对象平滑 1.32 秒，缩小开口并引入头像。第二次 0.80 秒，保持开口大小平移，下一人从左入画。",
  "preserve": "分开控制遮罩和群像，缩窗时人脸尺寸不变。重设照片后先对准收束中心。",
  "label": "教程对照 · 00:17",
  "url": "https://www.bilibili.com/video/BV1PmfhYJEoT/?t=17"
 },
 "S35": {
  "effect": "章节色签滑展",
  "objects": "各章色签在对应插图前方。当前图收回时下一签横移、变色，露出后面的插图。",
  "timing": "四次对象平滑依次为 1.38、1.37、1.41、1.45 秒。原稿色签宽 160 磅，签宽决定横移步距。",
  "preserve": "保留 !!Image-1 至 4 的图序和遮盖层级。调整签宽后同步修改各页停靠位置。",
  "label": "教程对照 · 00:09",
  "url": "https://www.bilibili.com/video/BV19C4y1K7yX/?t=9"
 },
 "S36": {
  "effect": "六格轮盘换图",
  "objects": "六块照片按 60° 等分，围绕画面下方同一轴心组成 Wheel。主标题和说明独立固定。",
  "timing": "1.32 秒内整组先加速再减速，转过 60°，使相邻照片停在上一张的中心位置。",
  "preserve": "在组内替换各扇区图片，保留旋转中心。若更改格数，每次转角按 360° 除以格数重算。",
  "label": "教程对照 · 00:19",
  "url": "https://www.bilibili.com/video/BV19y421q7W5/?t=19"
 },
 "S37": {
  "effect": "双环扩张揭幕",
  "objects": "外环与内盘同心扩大，化石向右下滑移，青色图文作为一个整体从圆心显现。",
  "timing": "双环延迟 0.63 秒，化石延迟 0.645 秒，三者各用 1.02 秒。青色组在 0.802 秒开始圆形揭示，持续 0.983 秒。",
  "preserve": "保持双环与圆形揭示的中心一致，换内容时保留青色组，避免文字提前透出。",
  "label": "教程对照 · 00:04",
  "url": "https://www.bilibili.com/video/BV1he4y1e77F/?t=4"
 },
 "S39": {
  "effect": "三幕连续换景",
  "objects": "每幕照片、光学贴片和文字卡分层。竖向边界横移，下一幕卡片贴着图片前缘进入，旧卡同步离开。",
  "timing": "在 5.40 秒内做两轮缓入、横向展开和减速停稳，三幕共用同一时间线。",
  "preserve": "换照片同时更换卡内贴片，确保虚化区域与底图同源，卡片和图像前缘不脱节。",
  "label": "原片对照 · 00:10",
  "url": "https://www.bilibili.com/video/BV1GA411571B/?t=10"
 },
 "S41": {
  "effect": "从小图展开全景",
  "objects": "两层同源照片起点重合。!!Expanding Landscape 移向左上并放大，前层小图留在原处，白边浮现。",
  "timing": "1.46 秒对象平滑，让背景连续扩展，文字下的渐变层独立保留。",
  "preserve": "两层必须同步换图，校准起点裁剪和主体位置。只有背层承担大幅位移。",
  "label": "原片对照 · 01:34",
  "url": "https://www.bilibili.com/video/BV1nP411f74s/?t=94"
 },
 "S42": {
  "effect": "缩略图升为主角",
  "objects": "圆台和光晕固定。旧产品缩回右下，新产品从缩略位斜向左上放大，文案水平交接。",
  "timing": "四页间每次对象平滑约 1.92–1.95 秒，旧文向左退、新文从右进，随主图一起落定。",
  "preserve": "每件产品沿用自己的对象名和缩略槽位。替换后让产品底面始终落在台面上。",
  "label": "教程对照 · 00:23",
  "url": "https://www.bilibili.com/video/BV1B34y197ii/?t=23"
 },
 "S44": {
  "effect": "进度条越界回弹",
  "objects": "左端锚定，条形右端带着百分比一起滑动。目标长度等于轨道宽度乘完成率。",
  "timing": "40 个原生状态共 1.30 秒。0.60 秒约达目标的 100.6%，0.80 秒回到 97.8%，随后收敛至目标。",
  "preserve": "改完成率时按相同曲线重算每一帧的长度和标签位置。保留短暂越界，避免截成匀速增长。",
  "label": "教程对照 · 00:04",
  "url": "https://www.bilibili.com/video/BV1wZ4y187zX/?t=4"
 },
 "S48": {
  "effect": "立体系统逐层搭建",
  "objects": "底盘、三组数据源、融合节点和屏阵共用中轴。先落底层，再逐层显现上层与两侧规则。",
  "timing": "13 页对象平滑，单段 0.73–1.98 秒。每段以已搭好的下层为起点，上层进入时下层不重播。",
  "preserve": "逐页保留同名底盘、导线和节点。调整层高时跟着移动连接线端点，防止悬空。",
  "label": "原片对照 · 00:05",
  "url": "https://www.bilibili.com/video/BV1ub421n78a/?t=5"
 },
 "S49": {
  "effect": "索引交接与白场换图",
  "objects": "第一张高位卡回落，第二张同时升高，另两张锁定。主图在索引交接时经过白场。",
  "timing": "53 个连续状态覆盖约 1.73 秒，约 0.73 秒到达白场，随后新主图显现。",
  "preserve": "替换两段主图及其缩略图，保持中间白场和卡片基线，不能直接叠化两幅照片。",
  "label": "教程对照 · 00:17",
  "url": "https://www.bilibili.com/video/BV1214y1R7ML/?t=17"
 },
 "S50": {
  "effect": "斜向胶片滚动",
  "objects": "胶片底、齿孔和窗口照片共用一个组合，沿胶片长边平移。左侧文字独立。",
  "timing": "斜移持续 3.17 秒，标题和两段正文分别从 0.11、0.43、0.82 秒进入，显示后留在原位。",
  "preserve": "换图保持胶片组和齿距。调整斜角要让位移向量同步转向，防止横向漂移。",
  "label": "教程对照 · 00:09",
  "url": "https://www.bilibili.com/video/BV1Xg411L7iV/?t=9"
 },
 "S52": {
  "effect": "四角扇出",
  "objects": "中间题图和环线不动，四组图文从同一中心出发，沿各自对角线边移动边放大。",
  "timing": "左上、右上、右下、左下依次展开，各用 13、14、13、12 个状态。首组从 0.233 秒开始，末组在 2.10 秒落定。",
  "preserve": "逐组同步更新所有状态。改落点时保留共享起点和逐渐缩短的末段步距。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1aM41127Vd/?t=0"
 },
 "S55": {
  "effect": "双向聚字与扫光",
  "objects": "上下两行相向收拢，暖白与冰蓝两道光带分别覆盖对应文字，照片和分隔线固定。",
  "timing": "1.85 秒对象平滑，文字由疏到密，光带亮芯先扩开再退去。",
  "preserve": "保留上下行的对应关系。换长短文时按整行宽度重定光带范围和收拢间距，避免照到另一行。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1bU4y1Z7ry/?t=0"
 },
 "S57": {
  "effect": "折线揭示与节点强调",
  "objects": "折线在前景遮罩 TRACE-front-cover 下保持完整，遮罩向右移开，面积、光柱、数值分层接入。",
  "timing": "遮罩移动 1.10 秒，面积从 1.05 秒进入，光柱从 1.74 秒进入，数值在 2.16 秒跟上。",
  "preserve": "改数据同步调整节点和标注。遮罩前沿需越过目标点后再显示强调，防止折线被提前看见。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1xa4y1r7v7/?t=0"
 },
 "S58": {
  "effect": "季节叠化与索引升降",
  "objects": "新主图覆盖旧底图，当前缩略图下降到基线，下一张同步升起。渐变层、标题区和页脚锁定。",
  "timing": "每次对象平滑 0.933 秒。选中项升高画面高度的 5.83%，主图同步交叠淡换。",
  "preserve": "保持各季主图和索引对应，旧图留底至新图完全显现，避免中间闪白。",
  "label": "教程对照 · 00:12",
  "url": "https://www.bilibili.com/video/BV1WE421L7xf/?t=12"
 },
 "S62": {
  "effect": "章号上卷与开窗",
  "objects": "旧号向上退，新号从下方进入，两者共用上下遮罩。右侧自由形状开口扩大，底图和顶部说明保持原位。",
  "timing": "1.88 秒对象平滑，编号沿同一竖轴连续推进，右侧图窗同步扩展。",
  "preserve": "按章号实际字高重算步距。遮罩要同时盖住上方退场和下方待入场的字。",
  "label": "原片对照 · 00:09",
  "url": "https://www.bilibili.com/video/BV1R5411v7z7/?t=9"
 },
 "S63": {
  "effect": "导航圆点引导换景",
  "objects": "底轨固定，两个同心圆一起右移。旧图向上退、新图从上方落下，两组文字错峰交替，指标最后升起。",
  "timing": "旧图轨道 0.633 秒，新图 1.90 秒，导航圆点 1.80 秒，统计圆片在后段从轨下露出。",
  "preserve": "按站点中心定位圆点与开口，保持两圆同心。指标起点应完全藏在底轨下方。",
  "label": "教程对照 · 00:08",
  "url": "https://www.bilibili.com/video/BV1fV4y1H7MN/?t=8"
 },
 "S64": {
  "effect": "人物分流再列队",
  "objects": "!!Person-1 至 4 沿上下两路分开，再回到同一行。职责卡分别跟随对应人物落位。",
  "timing": "跨页平滑 0.41 秒，末页人物轨道 1.95 秒，旋转段 1.75 秒。角色文字在后半段显现。",
  "preserve": "首尾两段沿用同一人物身份和裁剪中心，接续点不要增加等待，落位后各人对应各自说明。",
  "label": "教程对照 · 00:47",
  "url": "https://www.bilibili.com/video/BV1554y1G7Fr/?t=47"
 },
 "S65": {
  "effect": "地图定点放大与返回",
  "objects": "地图与黄点同组，固定视窗裁掉外围。A、B 热点各有自己的放大页和返回页。",
  "timing": "进入时地图用 0.83 秒贴近热点，详情用 1.16 秒展开。返回时详情用 0.58 秒收起，地图用 1.18 秒复位。",
  "preserve": "更换地图后重新对齐黄点及透明热区，保留两个返回页的双入口，验证两条链路可往返。",
  "label": "原片对照 · 00:06",
  "url": "https://www.bilibili.com/video/BV1wW4y1M7D4/?t=6"
 },
 "S69": {
  "effect": "锁底生长与增幅接力",
  "objects": "五对柱形共用底线。高度增加多少，中心向上移动其一半，圆点和增幅线跟随对应柱顶。",
  "timing": "单页轨道 3 秒，各站依次缓起缓停。首站增幅点从 0.874 秒进入，末站从 2.706 秒进入，各用 0.28 秒。",
  "preserve": "按同一量尺重算高度、中心和标注。任何一帧都应保持柱底齐平。",
  "label": "原片对照 · 00:08",
  "url": "https://www.bilibili.com/video/BV1724y1L7iS/?t=8"
 },
 "S72": {
  "effect": "双轨反向走片",
  "objects": "上轨 Reel 1 向右，下轨 Reel 2 向左。每轨的照片、黑边与齿孔整体移动。",
  "timing": "两组同时起动，各用 37 个位置控制点，在 7.167 秒内从短促起步过渡到连续流动。",
  "preserve": "在组内换图，保留轨道间距与两端备用画面。加长行程前先补足胶片长度。",
  "label": "教程对照 · 00:14",
  "url": "https://www.bilibili.com/video/BV1MG4y1P7YM/?t=14"
 },
 "S73": {
  "effect": "牌堆扇展回正",
  "objects": "四组 !!card-group 共用中央起点。照片、标题和编号一起移动，外侧两张走得更远。",
  "timing": "4.10 秒单页轨道，平移时同步旋转，中段倾角最大，末段减速回正成四列。",
  "preserve": "替换组内内容，保留每张卡的旋转中心。改变列宽要重算四个中心落点。",
  "label": "原片对照 · 00:03",
  "url": "https://www.bilibili.com/video/BV1KP4y1W7nL/?t=3"
 },
 "S80": {
  "effect": "双列反向竖移",
  "objects": "左列向上、右列向下，文字与波形边界锁定。每列照片和两侧齿孔作为一组。",
  "timing": "两条竖直相对路径同时开始，各用 1.60 秒移动画高的 82.8%，水平方向位移为零。",
  "preserve": "按画高同步缩放两条路径，组内换图后核对第一帧和末帧都没有空档。",
  "label": "教程对照 · 00:19",
  "url": "https://www.bilibili.com/video/BV1op4y1N7st/?t=19"
 },
 "S81": {
  "effect": "三弧同步归位",
  "objects": "暗色底轨静止，三条彩弧按各自比例裁定角度，再从下方一起升到同心位置。",
  "timing": "彩弧从目标下方 1.75 英寸出发，共用 4.50 秒时间线。数值从约 1.86 秒开始显现，样本和说明随后跟上。",
  "preserve": "彩弧角度等于 278° 乘指标比例。换数字要改弧长，保留共同起始角和圆心。",
  "label": "教程对照 · 00:22",
  "url": "https://www.bilibili.com/video/BV1gw411U7TN/?t=22"
 },
 "S82": {
  "effect": "对话滚动跟进",
  "objects": "每条气泡、头像和文字成组。前三组等距上推，第四组单独跟进，手机框与裁剪边界不动。",
  "timing": "四组共用 3.60 秒页内轨道。先让已有对话腾出下方空间，再让新气泡进入并一起停稳。",
  "preserve": "长文换行后按实际气泡高度重算组间距和上移量，避免旧消息溢出屏幕。",
  "label": "作者图文教程",
  "url": "https://thepowerpointblog.com/look-back-phone-chat-conversation-animation/"
 },
 "S83": {
  "effect": "字窗往返取景",
  "objects": "固定镂空字形和正文，只有背后的 Tide Panorama 左右平移，画面仅从笔画内透出。",
  "timing": "延迟 0.68 秒，左移画宽的 29.6875%，单程 9.34 秒，缓入 34.6%、缓出 50%，再自动反向。",
  "preserve": "换图时两端都要覆盖字窗。新标题需重建镂空轮廓，保留字腔和自动反向设置。",
  "label": "作者图文教程",
  "url": "https://www.brightcarbon.com/blog/masking-effects-powerpoint-stencils-animation/"
 },
 "S84": {
  "effect": "上下幕收幅",
  "objects": "照片整体下移，上遮片下压、下遮片上抬，标题逆向上移。照片本身不改变长宽比。",
  "timing": "4.74 秒内上下幕以不等距离推进，终态仍保留水面和远景，标题先离开遮挡区域。",
  "preserve": "单独调整两块遮片的终点。换图按终态可见区域定位主体，避免用压扁照片代替裁切。",
  "label": "原片对照 · 00:03",
  "url": "https://www.bilibili.com/video/BV1cZ4y1Z7rg/?t=3"
 },
 "S86": {
  "effect": "暗层退去与字内漂移",
  "objects": "固定字窗、正文和纪实主图，字窗下的第二张照片向左移，初始暗层独立退去。",
  "timing": "两条轨道同时运行 4.30 秒，底图末段减速，外部主图始终静止。",
  "preserve": "保留两张图的独立对象。更换标题要重做剪除轮廓，最远端仍要填满全部笔画。",
  "label": "原片对照 · 00:10",
  "url": "https://www.bilibili.com/video/BV1Tx421X7HR/?t=10"
 },
 "S89": {
  "effect": "三卡重排与横幅展开",
  "objects": "三张并列卡逐一对应左侧三行，底部蓝色结论条连续扩大成右侧图文区。",
  "timing": "用 1.96 秒对象平滑同时改变卡片的位置和尺寸，蓝色区域与正文分层过渡。",
  "preserve": "维持每张底板、编号和文字的原始配对。终态按窄列核对换行，蓝色横幅不能被新色块替代。",
  "label": "原片对照 · 01:05",
  "url": "https://www.bilibili.com/video/BV1G4421X7yE/?t=65"
 },
 "S95": {
  "effect": "书脊翻页",
  "objects": "两页各承载一对完整跨页，纸边、书脊阴影和版心保持对齐。",
  "timing": "原生双页卷曲 pageCurlDouble 用 0.96 秒从右边起卷，越过中线向左落下。",
  "preserve": "换图文时保留左右页宽度与中缝位置，翻完后两侧边缘不能错位。",
  "label": "原片对照 · 00:12",
  "url": "https://www.bilibili.com/video/BV1b541137vN/?t=12"
 },
 "S97": {
  "effect": "画框斜落回正",
  "objects": "!!EvidenceCartridge 把照片、托底和框线锁为一组，报告标题与正文保持静止。",
  "timing": "第一段对象平滑 1.31 秒，同时斜落、放大和回正。下一段同样用 1.31 秒滑回。",
  "preserve": "改组内照片，保留整组中心、旋转角与框边。三个变化应同时发生，中间不插停顿页。",
  "label": "作者图文教程",
  "url": "https://thepowerpointblog.com/powerpoint-video-picture-frame/"
 },
 "S99": {
  "effect": "侧栏先行与文字跟入",
  "objects": "照片固定在右边，深色面板从左缘进入。标题、分隔线和三组正文各自跟进。",
  "timing": "4.80 秒单页时间线。面板先滑入并减速，标题先于正文出现，正文按阅读顺序错时进入。",
  "preserve": "按面板宽度重设画外起点，文字始终位于面板上方。每一行开始时，底色要已到达该行。",
  "label": "作者图文教程",
  "url": "https://thepowerpointblog.com/3d-turntable/"
 },
 "S106": {
  "effect": "五图轮换聚焦",
  "objects": "五张 !!Replaceable field image 各有固定编号。右邻图移到中心并放大，中心图左移缩小，最外两张留在后层。",
  "timing": "两次对象平滑分别为 1.16、1.21 秒。横移和缩放同步完成，正文跟随中心图切换。",
  "preserve": "按图片身份跨页匹配，不能按槽位编号。替换三页同一张照片时保留裁剪、圆角和叠放顺序。",
  "label": "教程对照 · 00:13",
  "url": "https://www.bilibili.com/video/BV1i64y1p72p/?t=13"
 },
 "S110": {
  "effect": "三位机械滚数",
  "objects": "!!reel-1 至 3 各是一列等行距数字。!!mask-top 与 !!mask-bottom 压在数字上方，只露一行。",
  "timing": "1.76 秒对象平滑，三列同时向上，分别走 1、3、8 个行距，读数从 000 到 138。行程不同，停稳时间相同。",
  "preserve": "从零起算时，每列上移量等于目标位数字乘行距。改字号后重测行距与窗高，停稳时不能露出邻行。",
  "label": "教程对照 · 00:04",
  "url": "https://www.bilibili.com/video/BV1iX4y1V7iN/?t=4"
 },
 "S133": {
  "effect": "白卡上提与去色",
  "objects": "白卡、红色证据图和说明分层同名配对，背景固定。先让卡入场，再把视线引到图像。",
  "timing": "三段对象平滑依次为 0.86 秒上移、1.02 秒放大、0.85 秒转入去色状态。",
  "preserve": "保留同一图片的裁剪与约 15 磅柔边，最后只改颜色，避免去色时画面错位。",
  "label": "教程对照 · 00:14",
  "url": "https://www.bilibili.com/video/BV16m2tYqEUQ/?t=14"
 },
 "S137": {
  "effect": "缩略图展开与归位",
  "objects": "四张图各自绑定热区与放大页。同名图片从原槽位扩到全幅，返回时收回原位。",
  "timing": "每段对象平滑 1.05 秒，图位由 194 × 144 磅扩大到 960 × 540 磅。手动点击与自动轮看共用这些状态。",
  "preserve": "更改图片保留对应图名，满版按比例裁剪。调整页序后逐一核对入口和回程链接。",
  "label": "原片对照 · 00:19",
  "url": "https://www.bilibili.com/video/BV15F411E7P8/?t=19"
 },
 "S141": {
  "effect": "局部明场追踪",
  "objects": "底图和暗层固定。圆窗位于暗层上方，显示同一底图对应位置的明亮裁片。",
  "timing": "三段对象平滑各 1.13 秒。圆窗移动时同步改变窗内取景，使画面细节仍与暗底对齐。",
  "preserve": "更换底图时同步更换各页裁片，维持相同缩放。检查跨过圆边的线条是否连续。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1eb421b7ok/?t=0"
 },
 "S144": {
  "effect": "主图回收让出阅读列",
  "objects": "!! 岩影产品图独立于右栏纸张、标题和正文。正文先进入阅读位，大图随后向左回收。",
  "timing": "三页间两次对象平滑各 1.12 秒。用中间页错开图文的落位时刻，右栏先停，主图继续收小。",
  "preserve": "保持产品宽高比和各页同名匹配。终态图片右缘不能遮住正文。",
  "label": "原片对照 · 00:03",
  "url": "https://www.bilibili.com/video/BV1q64y1u7VB/?t=3"
 },
 "S145": {
  "effect": "侧翻换面",
  "objects": "四张卡各自沿竖向中轴收窄，在只剩一条边时切换正反面，其他卡不动。",
  "timing": "每张卡用两次对象平滑，0.57 秒从 148 磅收到 3 磅，0.59 秒展开到 148 磅。四次翻面共九页。",
  "preserve": "宽度变化时左右边缘等量反向移动，保持中心和高度。只在最窄状态换图。",
  "label": "教程对照 · 00:08",
  "url": "https://www.bilibili.com/video/BV1Zk4y1a7eL/?t=8"
 },
 "S149": {
  "effect": "双图表轮流聚焦",
  "objects": "柱形卡和环形卡独立匹配，展示同一份数据。先放大柱形卡，再突出环形卡，最后等宽并排。",
  "timing": "三次对象平滑各 1.16 秒。底板、图表与小标题同步换位，结论留在对应图下方。",
  "preserve": "逐页同步两个原生图表的数据源、分类顺序和配色。改尺寸时保持标题与卡片中心对齐。",
  "label": "原片对照 · 00:19",
  "url": "https://www.bilibili.com/video/BV1UV411B7N7/?t=19"
 },
 "S154": {
  "effect": "章节指示线滑移",
  "objects": "四个箭尾标签固定，同一条 !! 菜单激活条 在标签下方移动，插画与说明随章节替换。",
  "timing": "相邻章用 1.01 秒对象平滑，指示线向右移动一个标签间距，原稿为 213 磅。",
  "preserve": "按每个标签中心设置终点。改章节数时同步调整菜单链接和各页选中位置。",
  "label": "原片对照 · 00:00",
  "url": "https://www.bilibili.com/video/BV1ys4y1X761/?t=0"
 },
 "S162": {
  "effect": "关键词向纵深收束",
  "objects": "每个关键词跨页保持同名，位置向汇聚点靠近时同步缩小、变暗，其余词接替主焦点。",
  "timing": "六页间每次对象平滑 1 秒。主焦点 42 磅，向远处每层减 7 磅，最小 10 磅。",
  "preserve": "按文字身份配对，换长词时按整框中心重新排布。保留字号、亮度和纵深的一致顺序。",
  "label": "教程对照 · 00:09",
  "url": "https://www.bilibili.com/video/BV1EV411n7Uf/?t=9"
 },
 "S176": {
  "effect": "矩阵聚焦与共轴对比",
  "objects": "16 根条形各自跨页匹配，固定左栏、标题和图例。第三列先突出，全淡后恢复，再收成共轴细条。",
  "timing": "五次对象平滑依次为 218、188、285、270、240 毫秒。六页分别停留约 260、380、70、850、850、390 毫秒。",
  "preserve": "沿用行列编号，数据决定条宽，共轴状态条高 7.5 磅。更改数值须同步所有状态的宽度和标签。",
  "label": "原片对照 · 00:17",
  "url": "https://www.bilibili.com/video/BV12pJBzSEpu/?t=17"
 },
 "S177": {
  "effect": "六窗透景与分段显字",
  "objects": "六个长圆窗显示同一张照片的不同区域。入场遮光层逐渐退去，右栏三段文字固定位置擦入。",
  "timing": "总轨道 3.70 秒。前三百毫秒暗层由约 60% 不透明退至透明。三段从 0.90、1.12、1.35 秒开始，分别用 0.92、0.895、0.94 秒。",
  "preserve": "底图和六个裁片一起换。所有窗共用一个取景尺度，检查拱线跨窗连续，正文框不能随擦入移动。",
  "label": "教程对照 · 00:49",
  "url": "https://www.bilibili.com/video/BV1wcCQBdE18/?t=49"
 },
 "S183": {
  "effect": "弧轨年份交接",
  "objects": "年份沿同一圆弧上移，间隔 26°。读点固定，经过读点的年份放大加深，原年份缩小退出。",
  "timing": "两段对象平滑分别为 1.24、1.41 秒，焦点字号 23 磅，其他年份 13 磅。右侧说明随焦点更新。",
  "preserve": "按年份保留对象名。调整弧半径时按相同圆心和角间距重算位置，焦点始终对准读点。",
  "label": "教程对照 · 00:09",
  "url": "https://www.bilibili.com/video/BV1SP41157HB/?t=9"
 }
};
function recipeFor(x){
 const r=exhibitRecipes[x.id];
 if(!r)return {effect:'原稿动效',label:'馆内制作说明',url:'',origin:'核对原稿',steps:[asText(x.motion),asText(x.implementation)].filter(Boolean),check:'对照放映核验对象和时序。'};
 return {...r,origin:x.rasterTimeline?'参考帧与逐帧表':'馆内 PPTX',steps:[r.objects,r.timing],check:r.preserve};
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
 const head=make('div','method-head'),rows=make('dl');
 const source=recipe.url&&link(recipe.label,recipe.url,false);
 head.append(make('h3','','关键动效 · '+recipe.effect),source||make('span','',recipe.label));
 for(const [title,text] of [['对象联动',recipe.objects],['运动时序',recipe.timing],['复刻要点',recipe.preserve]]){
  if(text)rows.append(make('dt','',title),make('dd','',text));
 }
 if(!rows.childElementCount)rows.append(make('dd','',recipe.steps.join(' ')));
 method.append(head,rows);
 body.append(method);
 $('resume-detail').hidden=true;
 details.showModal();body.scrollTop=0;syncAllThumbs();syncSpotlight();
 if((playExplicitly||previewEnabled())&&!document.hidden)detailPlayer?.play()?.catch?.(()=>{});
}
function cleanName(s){return (s.trim()||'未命名演示').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[ .]+$/,'').slice(0,70)||'演示工程';}
function ext(path){try{const n=new URL(safe(path)).pathname.match(/\.([a-z0-9]{1,6})$/i);return n?'.'+n[1].toLowerCase():'.bin';}catch{return '.bin';}}
async function asset(path){const url=safe(path);if(!url)throw new Error('展品资源路径不合法');const r=await fetch(url,{redirect:'error'});if(!r.ok)throw new Error('展品资源读取失败 '+r.status);return r.arrayBuffer();}
async function assembleReference(project,brief,chosen,outline,onItem){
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
  onItem?.(i+1);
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
 const bar=$('export-progress'),progress=bar.__lgProgress;
 const advance=step=>progress?.set(100*step/(chosen.length+2));
 bar.hidden=false;progress?.set(0,true);
 busy=true;drop.inert=true;$('bench-fields').inert=true;$('export').disabled=true;$('export').setAttribute('aria-busy','true');setStatus('正在读取展品…');
 try{
  const project=cleanName($('project').value),brief=$('brief').value.trim();
  const {files,manifest}=await assembleReference(project,brief,chosen,$('outline').value.trim(),advance);
  advance(chosen.length+1);
  setStatus('正在压缩原稿与实播…');
  const blob=await MuseumZip.compress(files);const url=URL.createObjectURL(blob);const link=make('a');
  link.href=url;link.download=project+'-AI工程包.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  progress?.set(100,true);
  setStatus('已导出 '+chosen.length+' 件展品 · '+manifest.nativePageCount+' 页原稿');
 }catch(e){setStatus('导出未完成：'+e.message+'。工作台内容仍保留，可重试。');}
 finally{
  bar.hidden=true;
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
