/* BKmatch CAD import plugin v1. No network dependencies. */
(function (global) {
  'use strict';
  const MAX_POINTS = 20000, MAX_BYTES = 10 * 1024 * 1024;
  const defaults = () => ({left:0, top:0, width:100, height:100, rotation:0});
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  const unit = x => finite(x) && x >= 0 && x <= 1;
  const text = x => typeof x === 'string' || finite(x) ? String(x).trim() : '';
  function parse(input) {
    const doc = typeof input === 'string' ? JSON.parse(input.replace(/^\uFEFF/, '')) : structuredClone(input);
    if (!object(doc) || doc.coordinateSystem !== 'normalized' || doc.origin !== 'top-left') throw Error('JSON 必須為 normalized 座標及 top-left 原點');
    if (!finite(doc.width) || doc.width <= 0 || !finite(doc.height) || doc.height <= 0) throw Error('CAD 範圍寬高必須大於 0');
    if (!Array.isArray(doc.points) || doc.points.length > MAX_POINTS) throw Error('points 必須為陣列，最多 20,000 點');
    if (doc.count !== undefined && (!Number.isSafeInteger(doc.count) || doc.count !== doc.points.length)) throw Error('count 與 points 數量不一致');
    return doc;
  }
  function calibration(value = defaults()) {
    const c = Object.fromEntries(Object.entries(defaults()).map(([k,v])=>[k,value?.[k]??v]));
    for (const k of Object.keys(defaults())) if (!finite(c[k])) throw Error('校正欄位請輸入有效數字');
    if (Math.abs(c.left)>1000 || Math.abs(c.top)>1000 || c.width<=0 || c.width>1000 || c.height<=0 || c.height>1000 || Math.abs(c.rotation)>360) throw Error('校正範圍無效：寬高須大於 0，旋轉介於 −360～360 度');
    return c;
  }
  function transform(p, value) {
    const c=calibration(value),angle=c.rotation*Math.PI/180,dx=p.x-.5,dy=p.y-.5;
    // Rotation is clockwise in top-left image coordinates. Y is NOT inverted.
    const x=c.left/100+(.5+dx*Math.cos(angle)-dy*Math.sin(angle))*c.width/100;
    const y=c.top/100+(.5+dx*Math.sin(angle)+dy*Math.cos(angle))*c.height/100;
    const snap = n => Math.abs(n)<1e-12?0:Math.abs(n-1)<1e-12?1:n;
    return {x:snap(x),y:snap(y)};
  }
  const key = (id, floor) => JSON.stringify([id, floor]);
  function validateRecord(p) {
    const c=p.cadImport;
    if (c===undefined) return;
    if (!object(c) || c.version!==1 || !text(c.sourceId) || typeof c.sourceId!=='string' || typeof c.floor!=='string' || !object(c.source) || !unit(c.source.x) || !unit(c.source.y)) throw Error('CAD 來源資料格式錯誤');
    for (const k of ['cadX','cadY']) if(c.source[k]!==undefined&&!finite(c.source[k])) throw Error('CAD 原始座標無效');
    calibration(c.calibration);
  }
  function preview(doc, plan, project, settings) {
    const c=calibration(settings),seen=new Set(project.points.filter(p=>p.planId===plan.id&&p.cadImport).map(p=>key(p.cadImport.sourceId,p.cadImport.floor)));
    const entries=doc.points.map((p,index)=>{
      const result={index:index+1,id:text(p?.id),source:p};
      try {
        if(!object(p)||!result.id||result.id.length>200) throw Error('缺少有效 id（最多 200 字）');
        if(!unit(p.x)||!unit(p.y)) throw Error('x、y 必須為 0～1 的數字');
        for(const k of ['cadX','cadY']) if(p[k]!==undefined&&!finite(p[k])) throw Error(k+' 必須為數字');
        result.floor=text(p.floor??doc.floor);
        Object.assign(result,transform(p,c));
        if(!unit(result.x)||!unit(result.y)) throw Error('校正後超出圖面，請調整有效範圍');
        const id=key(result.id,result.floor);
        result.kind=seen.has(id)?'duplicate':'ready';
        seen.add(id);
      } catch(e) { result.kind='failed';result.error=e.message; }
      return result;
    });
    return {entries,ready:entries.filter(e=>e.kind==='ready').length,duplicates:entries.filter(e=>e.kind==='duplicate').length,failed:entries.filter(e=>e.kind==='failed').length,calibration:c};
  }
  let editor=null;
  function mount(host) {
    if(document.getElementById('cadImportButton')) return;
    const style=document.createElement('style');
    style.textContent='#cadImportDialog{width:min(1000px,calc(100vw - 24px));padding:0}#cadImportDialog .cad-head,#cadImportDialog .cad-footer{position:sticky;background:white;padding:12px 16px;z-index:2;display:flex;gap:8px;align-items:center;border-bottom:1px solid #dce5eb}#cadImportDialog .cad-head{top:0}#cadImportDialog .cad-footer{bottom:0;border-top:1px solid #dce5eb;flex-wrap:wrap}#cadImportDialog .cad-body{padding:12px 16px}#cadDropZone{border:2px dashed #91adb6;border-radius:8px;padding:15px;text-align:center}#cadDropZone.cad-over{background:#e6f4f2}#cadPreviewCanvas{display:block;width:100%;height:auto;background:white;border:1px solid #dce5eb;touch-action:pan-y}#cadImportDialog .cad-calibration{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}#cadImportDialog .cad-calibration input{width:100%;min-width:0;font-size:16px}#cadImportDialog .cad-calibration label{min-width:0;font-size:12px}#cadImportRows{max-height:170px;overflow:auto;font-size:12px;overflow-wrap:anywhere}#cadImportRows>div{padding:3px 0;border-bottom:1px solid #eef1f3}#cadImportSummary,#cadImportError{white-space:pre-wrap;overflow-wrap:anywhere}#cadImportError{color:#b32732}#cadPointSource{font-size:12px;overflow-wrap:anywhere}#cadPointSource .cad-position{display:grid;grid-template-columns:1fr 1fr;gap:8px}#cadPointSource input{width:100%;min-width:0}@media(max-width:600px){#cadImportDialog .cad-calibration{grid-template-columns:1fr 1fr}#cadImportDialog h2{font-size:16px}#cadImportDialog .cad-body{padding:10px}#cadImportRows{max-height:110px}}';
    document.head.append(style);
    const button=document.createElement('button');button.id='cadImportButton';button.type='button';button.textContent='匯入 CAD 銲接點位';host.anchor.append(button);
    const dialog=document.createElement('dialog');dialog.id='cadImportDialog';dialog.setAttribute('aria-labelledby','cadImportTitle');
    dialog.innerHTML='<div class="cad-head"><h2 id="cadImportTitle">CAD 銲接點位匯入</h2><span class="grow"></span><button type="button" id="cadClose">關閉</button></div><div class="cad-body"><p id="cadTarget" class="muted"></p><div id="cadDropZone"><label class="file">選取 JSON<input id="cadJsonFile" type="file" accept=".json,application/json"></label><div class="muted">或將 JSON 拖曳至此／平面圖上（一次一個檔案）</div></div><p id="cadImportError" role="alert"></p><section id="cadImportContent" hidden><details id="cadCorrection"><summary>座標校正：留白、裁切與旋轉</summary><p class="muted">設定 CAD 範圍在整張圖面的位置，百分比以平面圖原始寬高計算。正角度為順時針；原始 Y 不反轉。只影響本次新增點位。</p><div class="cad-calibration" id="cadCalibrationFields"></div><button type="button" id="cadReset">重設為完整圖面</button><p id="cadAspectWarning" class="muted"></p></details><p id="cadImportSummary" role="status"></p><p class="muted">藍點：將新增；橘點：重複略過；灰點：既有點位。失敗列不建立。</p><canvas id="cadPreviewCanvas" aria-label="CAD 點位匯入預覽"></canvas><details><summary>點位檢查明細</summary><div id="cadImportRows"></div></details></section></div><div class="cad-footer"><span class="muted" id="cadResult" role="status"></span><span class="grow"></span><button type="button" class="primary" id="cadConfirm" disabled>確認匯入</button><button type="button" id="cadCancel">取消</button></div>';
    document.body.append(dialog);
    const $=id=>document.getElementById(id);
    const fields={};
    for(const [k,label]of Object.entries({left:'左側位置 %',top:'上側位置 %',width:'有效寬度 %',height:'有效高度 %',rotation:'順時針角度 °'})){
      const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type='number';input.step='any';input.inputMode='decimal';input.id='cad_'+k;input.value=defaults()[k];input.oninput=()=>refresh();l.append(input);$('cadCalibrationFields').append(l);fields[k]=input;
    }
    let session=null,renderVersion=0,loading=0,working=false;
    const settings=()=>Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value.trim()===''?NaN:Number(el.value)]));
    function setCalibration(c){for(const [k,v]of Object.entries(calibration(c)))fields[k].value=v;}
    function guard(){if(!host.ready())throw Error('請等待本機資料及目前作業完成');const plan=host.getPlan();if(!plan)throw Error('請先匯入並選取平面圖');return plan;}
    function open(){try{const plan=guard();session={planId:plan.id,project:host.getProject(),image:plan.image,doc:null,filename:''};loading++;renderVersion++;$('cadTarget').textContent='匯入目標：'+plan.name;$('cadImportError').textContent='';$('cadResult').textContent='';$('cadImportContent').hidden=true;$('cadConfirm').disabled=true;$('cadJsonFile').value='';setCalibration(plan.cadCalibration||defaults());if(!dialog.open)dialog.showModal();return true;}catch(e){host.message(e.message);return false;}}
    function current(){const p=guard();if(!session||session.project!==host.getProject()||p.id!==session.planId||p.image!==session.image)throw Error('目標圖面或專案已變更，請重新開啟匯入');return p;}
    async function paint(result,plan,version){
      const image=new Image();image.src=plan.image;await image.decode();if(version!==renderVersion||!dialog.open)return;
      const canvas=$('cadPreviewCanvas'),zoom=Math.min(1,1800/Math.max(plan.width,plan.height));canvas.width=Math.round(plan.width*zoom);canvas.height=Math.round(plan.height*zoom);const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
      function dot(p,color,size){ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,size,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke();}
      for(const p of host.getProject().points.filter(p=>p.planId===plan.id))dot(p,'#7a8890',3);
      for(const e of result.entries)if(e.kind!=='failed')dot(e,e.kind==='ready'?'#087fce':'#c98100',4);
    }
    async function refresh(){
      const version=++renderVersion;$('cadConfirm').disabled=true;$('cadImportError').textContent='';
      if(!session?.doc)return;
      try{const plan=current(),result=preview(session.doc,plan,host.getProject(),settings());session.result=result;$('cadImportContent').hidden=false;
        $('cadImportSummary').textContent='可匯入 '+result.ready+' 點｜重複 '+result.duplicates+' 點｜失敗 '+result.failed+' 點';
        const ratio=(plan.width*result.calibration.width)/(plan.height*result.calibration.height),angle=Math.abs(result.calibration.rotation)%180,sourceRatio=angle===90?session.doc.height/session.doc.width:session.doc.width/session.doc.height;
        $('cadAspectWarning').textContent=Math.abs(ratio/sourceRatio-1)>.02?'CAD 範圍與圖面有效區比例不同，請核對留白及旋轉後再確認。':'';
        const rows=$('cadImportRows');rows.replaceChildren();for(const e of result.entries.slice(0,300)){const row=document.createElement('div');row.textContent='#'+e.index+' '+(e.id||'無 ID')+'｜'+(e.kind==='ready'?'將新增':e.kind==='duplicate'?'重複略過':'失敗：'+e.error);rows.append(row);}if(result.entries.length>300){const more=document.createElement('p');more.textContent='明細顯示前 300 筆；預覽、統計及匯入涵蓋全部 '+result.entries.length+' 筆。';rows.append(more);}
        await paint(result,plan,version);if(version===renderVersion)$('cadConfirm').disabled=working||!result.ready;
      }catch(e){if(version===renderVersion&&session){session.result=null;$('cadImportError').textContent=e.message;}}
    }
    async function loadFile(file){
      if(working)return;if(!dialog.open&&!open())return;const token=++loading;
      session.doc=null;session.result=null;$('cadImportContent').hidden=true;$('cadConfirm').disabled=true;$('cadResult').textContent='';$('cadImportError').textContent='';
      try{current();if(!/\.json$/i.test(file.name))throw Error('請選擇 JSON 檔案');if(file.size>MAX_BYTES)throw Error('JSON 檔案超過 10 MB');const doc=parse(await file.text());if(token!==loading||!dialog.open)return;session.doc=doc;session.filename=file.name;await refresh();}catch(e){if(token===loading)$('cadImportError').textContent='無法匯入：'+e.message;}
    }
    async function confirmImport(){
      if(working||!session?.doc)return;working=true;$('cadConfirm').disabled=true;
      for(const el of dialog.querySelectorAll('input,button'))el.disabled=true;
      try{
        const plan=current(),result=preview(session.doc,plan,host.getProject(),settings());
        if(!result.ready){await refresh();return;}
        const root=structuredClone(session.doc);delete root.points;const at=new Date().toISOString();
        const additions=result.entries.filter(e=>e.kind==='ready').map(e=>({x:e.x,y:e.y,label:text(e.source.member).slice(0,160),cadImport:{version:1,sourceId:e.id,floor:e.floor,source:structuredClone(e.source),document:root,calibration:{...result.calibration},filename:session.filename,importedAt:at}}));
        await host.commit({project:session.project,planId:plan.id,image:session.image,additions,calibration:result.calibration});
        const summary='成功匯入 '+result.ready+' 點｜重複 '+result.duplicates+' 點｜失敗 '+result.failed+' 點';
        $('cadResult').textContent=summary;host.message(summary);await refresh();
      }catch(e){const r=session?.result;$('cadResult').textContent='成功匯入 0 點｜重複 '+(r?.duplicates||0)+' 點｜失敗 '+((r?.failed||0)+(r?.ready||0))+' 點';$('cadImportError').textContent='未建立點位：'+e.message;}
      finally{working=false;for(const el of dialog.querySelectorAll('input,button'))el.disabled=false;$('cadConfirm').disabled=!session?.result?.ready;}
    }
    function close(){if(working)return;loading++;renderVersion++;dialog.close();session=null;}
    button.onclick=open;$('cadClose').onclick=close;$('cadCancel').onclick=close;$('cadConfirm').onclick=confirmImport;
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    $('cadReset').onclick=()=>{setCalibration(defaults());refresh();};
    $('cadJsonFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)loadFile(file);};
    const zone=$('cadDropZone');
    for(const target of [zone,host.dropTarget]){
      target.addEventListener('dragover',e=>{if(target!==zone&&![...(e.dataTransfer?.items||[])].some(i=>i.kind==='file'))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';zone.classList.add('cad-over');});
      target.addEventListener('dragleave',()=>zone.classList.remove('cad-over'));
      target.addEventListener('drop',e=>{const files=[...(e.dataTransfer?.files||[])];if(target!==zone&&!files.some(f=>/\.json$/i.test(f.name)))return;e.preventDefault();e.stopPropagation();zone.classList.remove('cad-over');if(working)return;if(!dialog.open&&!open())return;if(files.length!==1){$('cadImportError').textContent='請一次匯入一個 JSON 檔案';return;}loadFile(files[0]);});
    }
    const detail=document.createElement('details');detail.id='cadPointSource';detail.className='dialog-more';detail.hidden=true;
    detail.innerHTML='<summary>CAD 來源與點位位置</summary><p id="cadSourceText"></p><div class="cad-position"><label class="field"><span>圖面 X %</span><input id="cadPointX" type="number" step="any" min="0" max="100" inputmode="decimal"></label><label class="field"><span>圖面 Y %</span><input id="cadPointY" type="number" step="any" min="0" max="100" inputmode="decimal"></label></div><p class="muted">調整位置後按原有「儲存」，CAD 原始座標保留。X 向右、Y 向下。</p>';
    document.getElementById('pointMore').append(detail);
    editor={editPoint(p){detail.hidden=!p.cadImport;detail.open=false;detail.dataset.pointId=p.id;for(const id of ['cadPointX','cadPointY'])$(id).disabled=!p.cadImport;if(!p.cadImport)return;const c=p.cadImport;$('cadSourceText').textContent='CAD '+c.sourceId+'｜'+(c.floor?'樓層 '+c.floor+'｜':'')+'原始座標 ('+(c.source.cadX??'未提供')+', '+(c.source.cadY??'未提供')+')';$('cadPointX').value=p.x*100;$('cadPointY').value=p.y*100;},readPointPosition(p){if(!p.cadImport||detail.dataset.pointId!==p.id)return {};const x=$('cadPointX').value.trim(),y=$('cadPointY').value.trim();if(!x||!y||!unit(Number(x)/100)||!unit(Number(y)/100))throw Error('圖面位置必須介於 0～100%');return {x:Number(x)/100,y:Number(y)/100};}};
    return {open,loadFile,refresh};
  }
  global.BKmatchImport={parse,preview,transform,calibration,validateRecord,mount,editPoint:p=>editor?.editPoint(p),readPointPosition:p=>editor?.readPointPosition(p)||{}};
})(window);
