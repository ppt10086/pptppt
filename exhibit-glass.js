'use strict';
// Reuse one Glasswork renderer for the hovered or focused preview action.
(() => {
 const Glasswork=window.MuseumGlasswork?.Glasswork;
 if(!Glasswork)return;
 const size=48,padding=8,extent=size+2*padding;
 const input=document.createElement('canvas'),output=document.createElement('canvas'),lens=document.createElement('canvas');
 input.width=input.height=output.width=output.height=extent;
 lens.width=lens.height=size;lens.className='glass-refraction';lens.setAttribute('aria-hidden','true');
 const backdrop=input.getContext('2d'),preview=lens.getContext('2d');
 if(!backdrop||!preview)return;
 let engine,hovered,focused,active,frame=0,lastTime=0,lastSample;
 const controlFor=target=>target instanceof Element?target.closest('.exhibit-action'):null;

 function drawable(visual){
  const loop=visual.querySelector('.loop-canvas:not([hidden])');
  if(loop?.width)return [loop,loop.width,loop.height];
  const video=visual.querySelector('video:not(.waiting-frame)');
  if(video?.readyState>=2)return [video,video.videoWidth,video.videoHeight,video.currentTime];
  const still=[...visual.querySelectorAll('img')].reverse().find(image=>image.naturalWidth&&getComputedStyle(image).opacity>.5);
  return still&&[still,still.naturalWidth,still.naturalHeight];
 }

 function paint(control){
  const source=drawable(control.parentElement.parentElement);
  if(!source)return false;
  const [image,width,height,time]=source;
  const area=control.getBoundingClientRect(),stage=image.getBoundingClientRect();
  if(!area.width||!stage.width||!stage.height)return false;
  const scale=Math.min(stage.width/width,stage.height/height);
  const x=(area.left-stage.left-(stage.width-width*scale)/2)/scale;
  const y=(area.top-stage.top-(stage.height-height*scale)/2)/scale;
  const cropWidth=area.width/scale,cropHeight=area.height/scale;
  const sample=[image,time,x,y,cropWidth,cropHeight];
  if(!(image instanceof HTMLCanvasElement)&&lastSample?.every((value,i)=>value===sample[i]))return true;
  backdrop.clearRect(0,0,extent,extent);
  backdrop.drawImage(image,x-cropWidth*padding/size,y-cropHeight*padding/size,cropWidth*extent/size,cropHeight*extent/size,0,0,extent,extent);
  if(!engine.render(input))return false;
  preview.clearRect(0,0,size,size);
  preview.drawImage(output,padding,padding,size,size,0,0,size,size);
  lastSample=sample;
  return true;
 }

 function tick(now){
  frame=0;
  if(document.hidden||!active?.isConnected){lens.remove();return;}
  if(now-lastTime>=30){
   try{
    if(paint(active)){if(lens.parentElement!==active)active.prepend(lens);}
    else lens.remove();
   }catch{lens.remove();return;}
   lastTime=now;
  }
  if(engine.status==='ready')frame=requestAnimationFrame(tick);
 }

 function show(){
  const control=hovered||focused;
  if(control!==active){active=control;lastSample=null;lens.remove();}
  if(!active||document.hidden){cancelAnimationFrame(frame);frame=0;lens.remove();return;}
  engine??=new Glasswork(output,{
   devicePixelRatio:1,autoResize:false,composite:'glass-only',
   shapes:[{x:padding,y:padding,width:size,height:size,radius:size/2}],
   settings:{thickness:9,blend:0,refractiveIndex:1.4,refractStrength:.36,saturation:1,tint:{a:0},lightIntensity:.18,ambientStrength:.32}
  });
  if(!frame&&engine.status==='ready')frame=requestAnimationFrame(tick);
 }

 document.addEventListener('pointerover',event=>{if(event.pointerType!=='touch'){hovered=controlFor(event.target);show();}});
 document.addEventListener('pointerout',event=>{if(event.pointerType!=='touch'){hovered=controlFor(event.relatedTarget);show();}});
 document.addEventListener('focusin',event=>{focused=event.target.matches(':focus-visible')?controlFor(event.target):null;show();});
 document.addEventListener('focusout',()=>{focused=null;show();});
 document.addEventListener('visibilitychange',show);
})();
