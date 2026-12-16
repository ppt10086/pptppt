(() => {
'use strict';
const fmt=s=>Array.isArray(s)?s.map(fmt).join('；'):s&&typeof s==='object'?Object.entries(s).map(([a,b])=>a+'：'+fmt(b)).join('；'):String(s??'');
function compile(m){
 const files=[], rows=[];
 for(const x of m.items){
  const kind=x.nativeVideo?'powerpoint-recording':x.rasterTimeline?'approved-raster-cues':'reference-still';
  x.motionSpecification=x.folder+'/TIMELINE.json';x.rebuildGuide=x.folder+'/REBUILD.md';
  const frames=(x.poster?[{ms:0,path:x.poster,label:'初始画面'}]:[]).concat(x.frames.filter(f=>f.path));
  files.push([x.motionSpecification,JSON.stringify({kind,clock:'milliseconds',video:x.nativeVideo,editableSource:x.nativeDeck,productionGuide:x.nativeGuide,frames,outputPages:x.slides,sourcePages:x.referenceSlides,geometryAndTiming:x.agentFiles},null,2)]);
  rows.push(x.order+'. '+x.title+' → '+x.rebuildGuide);
  files.push([x.rebuildGuide,[
   '# '+x.title+' · 展品 '+x.order,'',
   ...x.slides.map(s=>'- 参考第 '+s.order+' 页 ← 原参考第 '+s.originalPage+' 页：'+s.path),
   '', '以上为预览图序，原稿实际页数及组装顺序以 agent/PLAN.json 为准。不要去重。',
   x.nativeVideo?'先开 '+x.nativeDeck+'；'+x.nativeVideo+' 是实际 PowerPoint 放映，操作细节见 '+x.nativeGuide+'。':'该展品只提供 JPEG 时间点叠化，非 PowerPoint 放映。用随附逐帧表和图层曲线还原。',
   '位置：'+fmt(x.layout),'图层：'+fmt(x.layers),'动效：'+fmt(x.motion),'',...motionNotes(x.recipe),'## 原稿资料','',fmt(x.reproduction),'时序资料：'+x.motionSpecification,
   ...x.agentFiles.map(p=>'- '+p),'',
   '对照开场、中段、收尾和连页边界，验证方向、起止时刻、位置、比例、层序、遮罩和正文编辑性。不要拿整页图或视频充当候选 PPT 页。'
  ].join('\n')+'\n']);
 }
 return [
 ['README.md',['# 幻灯片拼装工程','','人看：解压后双击 REFERENCE.html，无需联网。','制作 Agent：先看 START_HERE.md 和 agent/PLAN.json，逐项打开 REBUILD.md；原生展品同时包含独立 PPTX、真实放映 MP4 和操作指南。','',...rows].join('\n')+'\n'],
 ['AI_BRIEF.md',['# '+m.projectName,'',m.outline,m.brief||'保留原展品的构图与动作，正文与素材可替换。','', '按 PLAN.json 装配原生底稿，MANIFEST 记录 '+m.slideCount+' 张预览；originalPage 指原参考图，order 指拼装图序。原生展品优先复用可编辑模板。工作台更换顺序后单独验证新相邻页之间的转场。保留用户指定内容和原生对象，不整页贴图。', '在目标 PowerPoint 中实际放映输出。对照 REFERENCE.html 对应实播时间与参考静帧，记录差异，未实测不标通过。旧展品 JPEG 叠化供布局参照，独立按 CSV / JSON 复刻并验收。','',...rows].join('\n')+'\n'],
 ...files];
}
function motionNotes(r){
 return ['### 关键动效 · '+r.effect+'（'+r.origin+'）','',
  '- **对象联动**　'+(r.objects||r.steps.join(' ')),
  '- **运动时序**　'+(r.timing||'以原稿为准'),
  '- **复刻要点**　'+r.check,'',...(r.url?[r.label+' '+r.url,'']:[])];
}
window.ExportBrief=Object.freeze({compile,motionNotes});
})();
