'use strict';
window.mountPreviewLoop = function mountPreviewLoop(video, stage, cadence=30) {
 const capture=document.createElement('canvas'), screen=document.createElement('canvas');
 const input=capture.getContext('2d',{alpha:false}), output=screen.getContext('2d',{alpha:false});
 if(!input||!output||typeof createImageBitmap!=='function')return null;
 screen.className='loop-canvas';screen.hidden=true;screen.setAttribute('aria-hidden','true');
 const frames=[],decoded=new Map();
 const presented=typeof video.requestVideoFrameCallback==='function';
 let active=false,replaying=false,disposed=false,recording=0,animation=0,pending=0;
 let elapsed=0,started=0,lastShown=-1,lastTime=-Infinity,finished=false;
 let preparedIndex=-1,preparedDirection=0;

 function record(time,force=false){
  if(disposed||!video.videoWidth||video.readyState<2)return;
  const interval=Math.max(1/cadence,video.duration/215);
  if(time<=lastTime||(!force&&(time-lastTime<interval-.0015||pending>=(cadence>30?6:4))))return;
  if(!capture.width||!frames.length){
   capture.width=Math.min(video.videoWidth,960,Math.max(320,Math.round(stage.clientWidth*Math.min(devicePixelRatio,1.6))));
   capture.height=Math.round(capture.width*video.videoHeight/video.videoWidth);
   screen.width=capture.width;screen.height=capture.height;
  }
  const frame={time,blob:null};frames.push(frame);lastTime=time;pending++;
  input.drawImage(video,0,0,capture.width,capture.height);
  capture.toBlob(blob=>{
   pending--;if(disposed)return;
   frame.blob=blob;
   if(finished&&!pending)prepare();
  },'image/jpeg',cadence>30?.96:.92);
 }
 function captureFrame(now,metadata){
  recording=0;
  if(!active||replaying||finished||disposed)return;
  record(metadata?.mediaTime??video.currentTime);
  listen();
 }
 function listen(){
  if(!recording&&!finished&&!replaying)recording=presented?video.requestVideoFrameCallback(captureFrame):requestAnimationFrame(captureFrame);
 }
 function stopRecording(){
  if(recording){
   if(presented)video.cancelVideoFrameCallback(recording);else cancelAnimationFrame(recording);
  }
  recording=0;
 }
 function startFrame(){record(0,true);}
 function endFrame(){
  stopRecording();
  record(video.duration,true);
  finished=true;
  if(!pending)prepare();
 }
 function prepare(){
  for(let i=frames.length-1;i>=0;i--)if(!frames[i].blob)frames.splice(i,1);
  if(frames.length<2){
   video.loop=true;
   if(active){video.currentTime=0;video.play()?.catch(()=>{});}
   return;
  }
  replaying=true;
  if(active)resumeFrames();
 }
 function frameAt(time){
  let left=0,right=frames.length-1;
  while(left<right){
   const middle=Math.ceil((left+right)/2);
   if(frames[middle].time<=time)left=middle;else right=middle-1;
  }
  return left;
 }
 function prepareFrames(index,direction){
  if(index===preparedIndex&&direction===preparedDirection)return;
  preparedIndex=index;preparedDirection=direction;
  const edge=frames.length-1,period=edge*2;
  const needed=new Set();
  for(let distance=0;distance<(cadence>30?12:9);distance++){
   const cursor=((index+distance*direction)%period+period)%period;
   needed.add(cursor<=edge?cursor:period-cursor);
  }
  for(const [key,state] of decoded){
   if(!needed.has(key)){state.bitmap?.close();decoded.delete(key);}
  }
  for(const key of needed){
   if(decoded.has(key))continue;
   const state={};decoded.set(key,state);
   createImageBitmap(frames[key].blob).then(bitmap=>{
    if(decoded.get(key)===state)state.bitmap=bitmap;else bitmap.close();
   }).catch(()=>{if(decoded.get(key)===state)decoded.delete(key);});
  }
 }
 function replay(now){
  animation=0;
  if(!active||disposed)return;
  const first=frames[0].time,end=frames.at(-1).time,run=end-first;
  const phase=(elapsed+now-started)%(run*2000)/1000;
  const time=first+Math.abs(run-phase);
  const direction=phase<run?-1:1;
  const index=frameAt(time+.002);
  prepareFrames(index,direction);
  const bitmap=decoded.get(index)?.bitmap;
  if(bitmap&&index!==lastShown){
   output.drawImage(bitmap,0,0);
   screen.hidden=false;
   screen.dataset.frameTime=String(frames[index].time);
   lastShown=index;
  }
  const label=direction<0?'reverse':'forward';
  if(screen.dataset.direction!==label)screen.dataset.direction=label;
  animation=requestAnimationFrame(replay);
 }
 function resumeFrames(){
  if(animation)return;
  started=performance.now();
  animation=requestAnimationFrame(replay);
 }
 video.addEventListener('loadeddata',startFrame,{once:true});
 video.addEventListener('ended',endFrame,{once:true});
 stage.append(screen);
 return {
  play(){
   active=true;
   if(replaying){resumeFrames();return;}
   if(finished&&!video.loop)return;
   if(video.loop&&video.ended)video.currentTime=0;
   listen();return video.play();
  },
  pause(){
   active=false;stopRecording();video.pause();
   if(animation){elapsed+=performance.now()-started;cancelAnimationFrame(animation);animation=0;}
   for(const state of decoded.values())state.bitmap?.close();
   decoded.clear();preparedIndex=-1;
  },
  destroy(){
   if(disposed)return;
   this.pause();disposed=true;frames.length=0;
   video.removeEventListener('loadeddata',startFrame);video.removeEventListener('ended',endFrame);
   screen.remove();capture.width=0;screen.width=0;
  }
 };
};

window.mountStillLoop = function mountStillLoop(images,stage){
 const frames=images.slice().sort((a,b)=>a.time-b.time),duration=frames.at(-1).time;
 if(!duration)return null;
 const surface=document.createElement('div'),tracks=[];
 surface.className='raster-stage';surface.setAttribute('aria-hidden','true');
 frames.forEach(({src,time},index)=>{
  const frame=document.createElement('img');frame.alt='';frame.src=src;frame.draggable=false;
  surface.append(frame);
  if(!index)return;
  frame.style.opacity='0';
  const ramp=Math.min(380,(time-frames[index-1].time)/2);
  const track=frame.animate([
   {opacity:0},{opacity:0,offset:(time-ramp)/duration},{opacity:1,offset:time/duration},{opacity:1}
  ],{duration,iterations:Infinity,direction:'alternate',fill:'both'});
  track.pause();track.currentTime=0;tracks.push(track);
 });
 stage.append(surface);
 return {
  element:surface,
  play(){for(const track of tracks)track.play();},
  pause(){for(const track of tracks)if(track.playState!=='idle')track.pause();},
  destroy(){for(const track of tracks)track.cancel();surface.remove();}
 };
};
