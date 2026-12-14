(() => {
'use strict';
async function bundle(manifest,readText){
 manifest.replay={contract:'REPLAY.json',agentEntry:'START_HERE.md',tool:'replay/replay.py',viewport:[1280,720],clock:'milliseconds'};
 const locked={
  version:1,source:'REFERENCE.html',manifest:'MANIFEST.json',
  frame:{width:1280,height:720,devicePixelRatio:1,background:'renderer',timeUnit:'ms',origin:'renderer start'},
  referenceCapture:{command:'python replay/replay.py capture',report:'reference/report.json'},
  compare:{command:'python replay/replay.py compare',candidateFolder:'candidate',report:'comparison/report.json',maxFractionPixelsOutsideTolerance:0,channelTolerance:0},
  pages:manifest.items.flatMap(x=>x.slides.map(s=>({slide:s.order,exhibit:x.order,originalPage:s.originalPage,source:s.path}))),
  exhibits:manifest.items.map(x=>({
   exhibit:x.order,id:x.id,title:x.title,sourcePageAssets:x.referenceSlides,
   playback:'source page order',output:x.slides.map(s=>({slide:s.order,originalPage:s.originalPage,source:s.path})),
   timing:x.motionSpecification,geometry:x.rebuildGuide,spec:x.folder+'/SPEC.json',
   chapter:x.nativeVideo?'native PowerPoint recording':x.rasterTimeline?'JPEG raster cues':'approved still',
   video:x.nativeVideo,deck:x.nativeDeck,guide:x.nativeGuide,declaredTimes:x.frames.map(f=>f.ms).filter(Number.isFinite)
  }))
 };
 const intro=[
  '# 从原展品到可编辑 PPT｜'+manifest.projectName,'',
  '1. 优先读 agent/BRIEF.md 和 agent/PLAN.json。执行 python agent/build.py 生成原生底稿。原稿 '+manifest.nativePageCount+' 页，参考 '+manifest.slideCount+' 张。MANIFEST 与 REPLAY 记录工作台参考画面顺序，同一展品重复选入时分别保留。',
  '2. 双击 REFERENCE.html。标为「PowerPoint 实播」的是已经收录的放映 MP4，优先打开与它同目录的模板 PPTX 和制作指南，保留原生对象以及独立的文字、形状和动画。不要把静帧或视频铺满作为 PPT 页面。',
  '3. 静帧展品的 JPEG 叠化只演示已确认关键静帧，时间点保留；不把它当作每一帧的 PowerPoint 真值。重做时以 01-POWERPOINT.md、01-LAYOUT-MOTION.json 和 01-FRAMES.csv 为准。',
  '4. 如需基线采样，用下列命令在已安装 Python 和 Playwright 的环境运行。REFERENCE.html 本身离线打开。',
  '```','python -m pip install -r replay/requirements.txt','python -m playwright install chromium','python replay/replay.py capture','```',
  '5. 在实际 PowerPoint 中放映并独立取样，按 reference/report.json 的编号保存到 candidate/；用 python replay/replay.py compare 对照像素。逐项记录页号、时间码、遮罩、几何、字幕、节奏和差异修复。不以网页播放器替代 PPTX 放映验收，不把换文案后的像素差异混同为动画失败。',
  '6. 交付可编辑 PPTX、制作源和 QA.md，列出已验证、近似和未验证项目。'
 ].join('\n')+'\n';
 const scripts=['replay/replay.py','replay/requirements.txt'];
 return [['START_HERE.md',intro],['REPLAY.json',JSON.stringify(locked,null,2)],...await Promise.all(scripts.map(async path=>[path,await readText(path+'?v=1')]))];
}
window.ExportReplay=Object.freeze({bundle});
})();
