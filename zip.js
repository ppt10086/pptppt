(function(root){
 'use strict';
 const enc=new TextEncoder(),table=new Uint32Array(256);
 for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;table[i]=c;}
 function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
 function build(files){let at=0,cs=0;const chunks=[],central=[],names=new Set();
  if(files.length>65535)throw new Error('文件数量超出 ZIP 上限');
  const dv=a=>new DataView(a.buffer),w16=(d,p,v)=>d.setUint16(p,v,true),w32=(d,p,v)=>d.setUint32(p,v,true);
  for(const [raw,data,deflated] of files){const name=String(raw);
   if(!name||name.includes('\\')||name.startsWith('/')||name.split('/').some(s=>!s||s==='..'||s==='.')||names.has(name))throw new Error('不合法或重复的文件路径');
   names.add(name);
   const nb=enc.encode(name),b=typeof data==='string'?enc.encode(data):new Uint8Array(data), h=new Uint8Array(30), hd=dv(h), f=new Uint8Array(46),fd=dv(f),crc=crc32(b),payload=deflated??b,method=deflated?8:0;
   if(nb.length>65535||at+payload.length+nb.length+30>0xffffffff)throw new Error('ZIP 超出大小上限');
   w32(hd,0,0x04034b50);w16(hd,4,20);w16(hd,6,0x800);w16(hd,8,method);w16(hd,12,33);w32(hd,14,crc);w32(hd,18,payload.length);w32(hd,22,b.length);w16(hd,26,nb.length);
   w32(fd,0,0x02014b50);w16(fd,4,20);w16(fd,6,20);w16(fd,8,0x800);w16(fd,10,method);w16(fd,14,33);w32(fd,16,crc);w32(fd,20,payload.length);w32(fd,24,b.length);w16(fd,28,nb.length);w32(fd,42,at);
   chunks.push(h,nb,payload);central.push(f,nb);at+=h.length+nb.length+payload.length;cs+=f.length+nb.length;
  }
  if(at+cs+22>0xffffffff)throw new Error('ZIP 超出大小上限');
  const end=new Uint8Array(22),d=dv(end);w32(d,0,0x06054b50);w16(d,8,files.length);w16(d,10,files.length);w32(d,12,cs);w32(d,16,at);
  return new Blob([...chunks,...central,end],{type:'application/zip'});
 }
 function zip(files){return build(files);}
 async function compress(files){
  try{new CompressionStream('deflate-raw');}catch{return zip(files);}
  const result=new Array(files.length);let next=0;
  const worker=async()=>{
   for(let j;(j=next++)<files.length;){
    const [name,data]=files[j],b=typeof data==='string'?enc.encode(data):new Uint8Array(data);
    let deflated;
    if(b.length>180&&!/\.(pdf|png|jpe?g|webp|avif)$/i.test(name)){
     try{
      const buf=await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
      if(buf.byteLength<b.byteLength)deflated=new Uint8Array(buf);
     }catch{/* stored mode remains a valid archive */}
    }
    result[j]=[name,b,deflated];
   }
  };
  await Promise.all(Array.from({length:4},worker));
  return build(result);
 }
 root.MuseumZip={zip,compress};if(typeof module!=='undefined')module.exports=root.MuseumZip;
})(globalThis);
