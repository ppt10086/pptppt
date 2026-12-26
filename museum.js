/* LGCrystal components for the public museum. Keep selection and player state in app.js. */
(() => {
 'use strict';
 const root=document.documentElement;
 const system=matchMedia('(prefers-color-scheme: dark)');
 const appearance=$('appearance'),settingKey='museum:appearance';
 let mode='light';
 try{mode=localStorage.getItem(settingKey)||mode;}catch{}
 const initial=Array.from(appearance.children).find(b=>b.dataset.value===mode)||appearance.firstElementChild;
 initial.dataset.active='true';
 mode=initial.dataset.value;
 function setPalette(){
  root.dataset.theme=mode==='system'?(system.matches?'dark':'light'):mode;
  drawPrint();
 }
 setPalette();
 system.addEventListener('change',setPalette);
 LGAutoShell.mount(appearance);
 appearance.addEventListener('lg-change',e=>{
  mode=e.detail.value;
  setPalette();
  try{localStorage.setItem(settingKey,mode);}catch{}
 });
 LGCheckboxGlass.mountSwitch(document.querySelector('[data-lg-switch]'));
 LGInputGlass.mountInput(document.querySelector('[data-lg-input]'));
 LGProgressGlass.mount($('export-progress'));
 const options=LGAccordionGlass.mount($('options'));
 new ResizeObserver(options.refresh).observe($('brief'));
 const rims=new ResizeObserver(entries=>{
  for(const {target} of entries){
   target.style.setProperty('--lg-rim-k',LGCrystal.sizeRimFactor(target.offsetWidth,target.offsetHeight).toFixed(2));
  }
 });
 for(const id of ['bench','touch-drop']){
  const el=$(id);
  LGLayoutGlass.attachSiblingGlass(el,{idleBlur:24});
  rims.observe(el.firstElementChild);
 }
 for(const id of ['settings-toggle','filters-toggle','copy-task','export','filters-clear']){
  const el=$(id);
  el.classList.add('lg-crystal-rim');
  rims.observe(el);
 }
 const search=$('query').closest('[data-lg-gpt-search]');
 $('query').addEventListener('focus',()=>search.dataset.focused='true');
 $('query').addEventListener('blur',()=>search.dataset.focused='false');

 for(const opener of [$('settings-toggle'),$('filters-toggle')]){
  const panel=$(opener.getAttribute('popovertarget'));
  function place(){
   if(!panel.matches(':popover-open'))return;
   const a=opener.getBoundingClientRect(), h=panel.scrollHeight+2;
   const top=innerHeight-a.bottom<h+20 && a.top>=h+20?a.top-h-8:a.bottom+8;
   const x=Math.max(12,Math.min(innerWidth-panel.offsetWidth-12,innerWidth-a.right));
   panel.style.setProperty('--menu-top',Math.max(12,Math.min(innerHeight-12-h,top))+'px');
   panel.style.setProperty('--menu-right',x+'px');
  }
  panel.addEventListener('beforetoggle',e=>{if(e.newState==='open')requestAnimationFrame(place);});
  new ResizeObserver(place).observe(panel);
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,{passive:true});
 }

 const lights=LGWindowGlass.mountTrafficLights(details.querySelector('[data-lg-traffic-lights]'));
 const resume=$('resume-detail');
 function zoom(on){
  details.dataset.zoomed=String(on);
  lights.setZoomed(on);
  $('detail-content').scrollTop=0;
 }
 zoom(false);
 details.addEventListener('lg-window-action',e=>{
  const action=e.detail.action;
  if(action==='zoom'){zoom(details.dataset.zoomed!=='true');return;}
  if(action==='minimize'){
   resume.dataset.id=details.dataset.exhibitId;
   resume.textContent=$('detail-title').textContent;
   resume.setAttribute('aria-label','恢复预览 '+resume.textContent);
   resume.hidden=false;
  }
  details.close();
  if(!resume.hidden)resume.focus({preventScroll:true});
 });
 details.addEventListener('close',()=>zoom(false));
 resume.addEventListener('click',()=>{
  const item=byId.get(resume.dataset.id);
  resume.hidden=true;
  if(item)openDetails(item,true);
 });
})();
