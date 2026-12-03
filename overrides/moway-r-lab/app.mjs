import { MISSIONS, buildRWrapper, decodeResult, validateResult, money, escapeHTML } from './model.mjs';

const $ = id => document.getElementById(id);
const ns = 'http://www.w3.org/2000/svg';
const state = { runtime:null, ready:false, busy:false, run:null, issues:[], index:-1, playing:false, animating:false, token:0, playSession:0, mission:'explore', dirty:false, lastCode:'', queue:[], carId:0, speed:1, runtimeEpoch:0 };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const storageKey='moway-night-shift-v1';
let loadTarget='explore';
let startupPromise;
let currentRunToken=0;

function svg(tag, attrs={}, text) {
  const el=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if(text!==undefined) el.textContent=text;
  return el;
}
function consoleText(text) { $('console-output').textContent=text; }
function runtimeStatus(text, type='') { $('runtime-status').textContent=text; $('runtime-status').className=`runtime ${type}`; }
function feedback(title, text, kind='', hint=false) {
  $('feedback').className=`feedback panel ${kind}`;
  $('feedback-title').textContent=title; $('feedback-text').textContent=text;
  $('feedback-icon').textContent=kind==='success'?'✓':kind==='error'?'!':'i';
  $('hint').hidden=!hint;
}

function highlightCode() {
  const source=$('code').value;
  const regex=/(#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:if|else|for|in|TRUE|FALSE|NULL)\b|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_.][\w.]*(?=\s*\()|<-)/g;
  let result='',start=0, match;
  while((match=regex.exec(source))) {
    result+=escapeHTML(source.slice(start,match.index));
    const t=match[0]; const cls=t[0]==='#'?'comment':/^['"]/.test(t)?'string':/^(if|else|for|in|TRUE|FALSE|NULL)$/.test(t)?'keyword':/^\d/.test(t)?'number':t==='<-'?'op':'fn';
    result+=`<span class="${cls}">${escapeHTML(t)}</span>`; start=regex.lastIndex;
  }
  $('highlight').innerHTML=result+escapeHTML(source.slice(start))+'\n';
  $('line-numbers').textContent=Array.from({length:source.split('\n').length},(_,i)=>i+1).join('\n');
  syncEditorScroll();
}
function syncEditorScroll() {
  $('highlight').scrollTop=$('code').scrollTop;
  $('highlight').scrollLeft=$('code').scrollLeft;
  $('line-numbers').scrollTop=$('code').scrollTop;
}
function saveCode() {
  try { localStorage.setItem(storageKey,JSON.stringify({code:$('code').value,mission:state.mission})); $('save-status').textContent='Saved on this device'; }
  catch { $('save-status').textContent='Download to keep your code'; }
}
function markEdited() {
  highlightCode(); saveCode(); state.dirty=$('code').value!==state.lastCode;
  $('editor-state').textContent=state.run&&state.dirty?'Edited · run again to update the hub':'Edit the code, then run it.';
  if(state.run&&state.dirty) $('run-summary').textContent='Showing the previous run';
}
function setMission(mission) {
  state.mission=mission; $('mission-select').value=mission;
  $('mission-description').textContent=MISSIONS[mission].description;
  $('code').value=MISSIONS[mission].code; state.dirty=true; highlightCode(); saveCode();
  $('code-wrap').scrollTop=0; $('code-wrap').scrollLeft=0;
  $('code').scrollTop=0; $('code').scrollLeft=0; syncEditorScroll();
  clearRun();
  feedback(mission==='repair'?'The overnight queue has a bug':'Your next experiment', mission==='repair'?'Run this script and watch night 2. Then fix how the starting queue is calculated.':MISSIONS[mission].hint,'',true);
}

async function initRuntime() {
  const epoch=++state.runtimeEpoch;
  state.ready=false; $('run').disabled=true; runtimeStatus('Starting R…','loading');
  try {
    const {WebR, ChannelType}=await import('https://webr.r-wasm.org/v0.6.1/webr.mjs');
    if(epoch!==state.runtimeEpoch)return;
    // PostMessage works on ordinary static hosting without cross-origin isolation.
    const runtime=new WebR({baseUrl:'https://webr.r-wasm.org/v0.6.1/',channelType:ChannelType.PostMessage,interactive:false});
    state.runtime=runtime;
    await runtime.init();
    if(epoch!==state.runtimeEpoch){runtime.close();return;}
    const version=await runtime.evalRString('as.character(getRversion())');
    if(epoch!==state.runtimeEpoch)return;
    state.ready=true; runtimeStatus(`R ${version} ready`); $('run').disabled=false;
    consoleText(`R ${version} is ready.\nYour code runs in this browser with webR 0.6.1.\nPress Run R code to begin.`);
  } catch(error) {
    if(epoch!==state.runtimeEpoch)return;
    state.ready=false; runtimeStatus('R could not start','error');
    $('run').disabled=false; $('run').innerHTML='Retry loading R';
    feedback('R could not load','Check your connection, then press Retry loading R. The R runtime is downloaded the first time you open the game.','error');
    consoleText(String(error.message||error));
  }
}

function stopPlayback() { state.playing=false; state.animating=false; state.token++; state.playSession++; $('play').textContent='Play'; }
function clearRun() {
  stopPlayback();state.run=null;state.issues=[];state.index=-1;state.queue=[];
  $('stage-start').hidden=false; $('car-layer').replaceChildren(); drawDocks(2);
  $('day-label').textContent='Before night 1'; setPhase('Awaiting your code');
  $('stage-description').textContent='Run your R code to animate arrivals, charging, and the overnight queue. Each car icon represents ten cars.';
  ['arrivals','charged','backlog','cost'].forEach(k=>$(`metric-${k}`).textContent='—');
  $('metric-cars').textContent='— cars';$('metric-tonight').textContent='$10,000 / unit-night';
  $('chart-empty').hidden=false;$('chart').setAttribute('hidden','');$('run-summary').textContent='No run yet';$('run-total').textContent='';
  $('result-table').innerHTML='<tr><td colspan="6">Run your code to see its result data frame.</td></tr>';
  $('scrubber').value=0;$('playback-count').textContent='0 / 10 nights';
  ['play','next','replay','scrubber'].forEach(id=>$(id).disabled=true);
}
function updateControls() {
  const has=!!state.run;
  const firstBad=state.issues.length?state.issues[0].index:Infinity;
  const ended=!has||state.index>=state.run.rows.length-1||state.index>=firstBad;
  $('play').disabled=!has||state.busy;
  $('next').disabled=!has||state.busy||state.animating||ended;
  $('replay').disabled=!has||state.busy;
  $('scrubber').disabled=!has||state.busy;
  $('play').textContent=state.playing?'Pause':has&&ended?'Replay':'Play';
  $('scrubber').value=state.index+1;
  $('playback-count').textContent=has?`${state.index+1} / ${state.run.rows.length} nights`:'0 / 10 nights';
}
function setPhase(label, active=false) { $('phase-label').textContent=label; $('phase-label').className=`phase-pill ${active?'active':''}`; }

async function runCode() {
  if(state.busy)return;
  if(!state.ready){startupPromise=initRuntime();return;}
  stopPlayback(); clearRun();
  const code=$('code').value;
  const runToken=++currentRunToken;
  state.busy=true;$('run').disabled=true;$('run').textContent='Running R…';$('stop-r').hidden=false;
  $('load-mission').disabled=true;
  $('editor-state').textContent='Executing your script…';runtimeStatus('R is running…','loading');
  const start=performance.now();
  const timeout=setTimeout(()=>{if(state.busy&&runToken===currentRunToken) stopR('This run took longer than 20 seconds. Check for an infinite loop or reduce the number of nights.');},20000);
  try {
    const raw=await state.runtime.evalRString(buildRWrapper(code));
    if(runToken!==currentRunToken)return;
    const run=decodeResult(raw); const issues=validateResult(run);
    state.run=run;state.issues=issues;state.index=-1;state.lastCode=code;state.dirty=$('code').value!==code;
    const elapsed=(performance.now()-start)/1000;
    $('run-summary').textContent=state.dirty?'Showing the previous run':`${run.rows.length} nights · ${elapsed.toFixed(2)}s in R`;
    $('editor-state').textContent=state.dirty?'Edited · run again to update the hub':'Executed in real R · results ready';
    consoleText(`R finished in ${elapsed.toFixed(2)} seconds.\n${issues.length?`Model check: first issue on night ${issues[0].day}.`:'All nights passed the model checks.'}\n\n${run.console||'(Your script produced no printed output.)'}`);
    $('scrubber').max=run.rows.length;$('stage-start').hidden=true;
    renderResults();resetStage();
    if(issues.length) feedback(`Inspect night ${issues[0].day}`,issues[0].message,'error',true);
    else if(state.mission==='repair') feedback('The cars are accounted for',`All ${run.rows.length} nights pass. Replay the first two nights to see the queue carry over correctly.`,'success');
    else feedback('Your model is running',`${run.rows.length} nights pass the checks. Each night plays in three steps: arrivals, charging, then the overnight queue.`,'success');
  } catch(error) {
    if(runToken!==currentRunToken)return;
    feedback('R found a problem',String(error.message||error).replace(/^Error:\s*/,''),'error',true);
    consoleText(`R error\n${String(error.message||error)}\n\nFix the script and run again. No previous result is being replayed.`);
    $('editor-state').textContent='Fix the R error, then run again.';
  } finally {
    clearTimeout(timeout);
    if(runToken===currentRunToken){
      state.busy=false;$('load-mission').disabled=false;$('run').disabled=!state.ready;$('run').innerHTML='<span class="play-icon" aria-hidden="true"></span>Run R code';$('stop-r').hidden=true;runtimeStatus('R ready');updateControls();
    }
  }
  if(state.run&&runToken===currentRunToken){state.playing=true;playLoop();}
}
function stopR(message='Execution stopped. Your code is preserved. R is restarting.') {
  currentRunToken++;state.busy=false;state.ready=false;state.runtimeEpoch++;
  $('load-mission').disabled=false;
  $('editor-state').textContent='Execution stopped · your code is preserved';
  try{state.runtime?.close();}catch{}
  $('stop-r').hidden=true;$('run').innerHTML='<span class="play-icon" aria-hidden="true"></span>Run R code';
  feedback('R was stopped',message,'error',true);updateControls();startupPromise=initRuntime();
}

const dockPosition=(i)=>({x:336+(i%3)*102,y:i<3?152:263});
const queuePosition=(i)=>({x:751+(i%3)*57,y:145+Math.floor(i/3)*68});
function drawDocks(count, active=0) {
  $('dock-layer').replaceChildren();
  for(let i=0;i<count;i++) {
    const p=dockPosition(i),g=svg('g',{class:`dock ${i<active?'active':''}`});
    g.append(svg('rect',{class:'dock-frame',x:p.x-28,y:p.y-39,width:74,height:71,rx:8}),svg('rect',{class:'charger',x:p.x-19,y:p.y-51,width:16,height:23,rx:3}),svg('text',{x:p.x+9,y:p.y+49},`DOCK ${i+1}`));
    g.append(svg('path',{d:`M${p.x-12} ${p.y-47} l-3 7 h4 l-2 8 7-11 h-4 l2-4z`,fill:'#13252c'}));
    $('dock-layer').append(g);
  }
  $('dock-count').textContent=`${count} dock${count===1?'':'s'}`;
}
function makeCar(type, position, label='×10') {
  const g=svg('g',{class:`car ${type}`,'data-car-id':++state.carId});
  g.append(svg('ellipse',{cx:7,cy:5,rx:26,ry:15,fill:'#000',opacity:'.22'}));
  for(const [x,y] of [[-19,-17],[18,-17],[-19,10],[18,10]]) g.append(svg('rect',{x,y,width:7,height:7,rx:2,fill:'#07141a'}));
  g.append(svg('rect',{class:'body',x:-24,y:-14,width:51,height:29,rx:10}),svg('path',{d:'M-10-10 H7 L12-5 V6 L7 11 H-10 L-14 6 V-5Z',fill:'#193742'}),svg('path',{d:'M-7-9H5V10H-7Z',fill:'#3c5b66'}),svg('rect',{x:22,y:-9,width:4,height:6,rx:1,fill:'#f5f1b5'}),svg('rect',{x:22,y:4,width:4,height:6,rx:1,fill:'#f5f1b5'}),svg('text',{x:1,y:31},label));
  g.style.transform=`translate(${position.x}px, ${position.y}px)`;
  $('car-layer').append(g);return g;
}
function moveCar(car, position, type) {car.style.transform=`translate(${position.x}px, ${position.y}px)`;car.setAttribute('class',`car ${type}`);}
function cleanCars(){ $('car-layer').replaceChildren();state.queue=[]; }
function buildQueue(count) {
  cleanCars();
  for(let i=0;i<Math.min(count,9);i++) state.queue.push(makeCar('waiting',queuePosition(i)));
  $('overflow-label').textContent=count>9?`+ ${count-9} more waiting units`:'';
}
function resetStage() {
  stopPlayback();state.index=-1;buildQueue(state.run.config.initial);drawDocks(state.run.config.docks);
  $('day-label').textContent='Before night 1';setPhase('Ready for arrivals');
  $('stage-description').textContent=`Ready for night 1. ${state.run.config.initial} units are waiting and ${state.run.config.docks} docks are available. Each icon represents 10 cars.`;
  showMetrics(null);updateControls();updateChartSelection();
}
function showMetrics(row, phase='end') {
  const run=state.run;if(!run)return;
  $('metric-arrivals').textContent=row?row.arrivals:0;
  $('metric-charged').textContent=row&&(phase==='charging'||phase==='end')?row.charged:0;
  const queue=row?(phase==='end'||phase==='charging'?row.backlog:row.previous):run.config.initial;
  $('metric-backlog').textContent=queue;$('metric-cars').textContent=`${queue*10} cars`;
  const completed=phase==='end'?state.index+1:Math.max(0,state.index);
  const total=run.rows.slice(0,completed).reduce((sum,r)=>sum+r.cost,0);
  $('metric-cost').textContent=money(total);
  $('metric-tonight').textContent=row&&phase==='end'?`${money(row.cost)} tonight`:`${money(run.config.dailyCost)} / unit-night`;
}
const wait=(ms,token)=>new Promise(resolve=>setTimeout(()=>resolve(token===state.token),reduceMotion?60:ms/state.speed));

async function animateNight(index) {
  const run=state.run;if(!run)return false;
  const token=++state.token;state.animating=true;state.index=index;updateControls();
  const row=run.rows[index];const issue=state.issues.find(x=>x.index===index);
  $('day-label').textContent=`Night ${index+1}`; updateChartSelection();
  const previous=index===0?run.config.initial:run.rows[index-1].backlog;
  buildQueue(previous); drawDocks(run.config.docks);
  if(issue) {
    setPhase('Model check failed');
    feedback(`Pause: inspect night ${index+1}`,issue.message,'error',true);
    $('stage-description').textContent=`Paused before night ${index+1}. ${previous} units carry over. ${issue.message}`;
    $('metric-arrivals').textContent=Number.isFinite(row.arrivals)?row.arrivals:'?';
    $('metric-charged').textContent='—';$('metric-backlog').textContent=previous;$('metric-cars').textContent=`${previous*10} cars carried over`;
    $('metric-cost').textContent=money(run.rows.slice(0,index).reduce((s,r)=>s+r.cost,0));$('metric-tonight').textContent='Paused before this night';
    for(let i=0;i<Math.min(Math.max(0,row.arrivals||0),5);i++)makeCar('arrival',{x:48+i*45,y:193});
    state.playing=false;state.animating=false;updateControls();return false;
  }
  setPhase('Cars arriving',true);showMetrics(row,'arrivals');
  // Only the visible groups are drawn; all counts and costs use the complete R row.
  const arrivals=[];
  for(let i=0;i<Math.min(row.arrivals,15);i++) arrivals.push(makeCar('arrival',{x:-40-i*58,y:193}));
  if(!await wait(70,token))return false;
  arrivals.forEach((car,i)=>moveCar(car,{x:42+(i%4)*53,y:167+Math.floor(i/4)*43},'arrival'));
  if(!await wait(1000,token))return false;
  const available=[...state.queue,...arrivals];
  setPhase('Docks charging',true);drawDocks(run.config.docks,row.charged);showMetrics(row,'charging');
  const charged=available.slice(0,row.charged);
  charged.forEach((car,i)=>moveCar(car,dockPosition(i),'charging'));
  const waiting=available.slice(row.charged);
  waiting.forEach((car,i)=>i<9?moveCar(car,queuePosition(i),'waiting'):car.remove());
  $('overflow-label').textContent=row.backlog>9?`+ ${row.backlog-9} more waiting units`:'';
  if(!await wait(1300,token))return false;
  setPhase('Charged cars depart',true);
  charged.forEach((car,i)=>moveCar(car,{x:960+i*60,y:337},'charging'));
  if(!await wait(850,token))return false;
  buildQueue(row.backlog);drawDocks(run.config.docks);setPhase(row.backlog?'Queue carries into tomorrow':'All cars charged');showMetrics(row,'end');
  $('stage-description').textContent=`Night ${row.day}: ${row.arrivals} units arrived, ${row.charged} charged, ${row.backlog} remain overnight. Delay cost ${money(row.cost)}. Each unit represents 10 cars.`;
  state.animating=false;updateControls();
  if(index===run.rows.length-1) {
    const total=run.rows.reduce((sum,r)=>sum+r.cost,0), max=Math.max(...run.rows.map(r=>r.backlog));
    feedback('Shift complete',`${run.config.docks} docks · ${money(total)} in delay costs · peak backlog ${max} units (${max*10} cars). Change the code and run again to compare.`,'success',true);
  }
  return true;
}
async function playLoop() {
  if(!state.run||state.busy)return;
  const session=++state.playSession;
  state.playing=true;updateControls();
  while(session===state.playSession&&state.playing&&state.index<state.run.rows.length-1) {
    const ok=await animateNight(state.index+1);
    if(!ok||!state.playing)break;
    const token=state.token;
    if(!await wait(600,token))break;
  }
  if(session===state.playSession){state.playing=false;updateControls();}
}
function inspectNight(index) {
  if(!state.run||state.busy)return;
  stopPlayback();
  const firstBad=state.issues.length?state.issues[0].index:Infinity;
  index=Math.min(index,firstBad);
  if(index<0){resetStage();return;}
  if(index===firstBad){animateNight(index);return;}
  state.index=index;const row=state.run.rows[index];buildQueue(row.backlog);drawDocks(state.run.config.docks);
  $('day-label').textContent=`Night ${index+1}`;setPhase('End of night');showMetrics(row);updateControls();updateChartSelection();
  $('stage-description').textContent=`End of night ${row.day}. ${row.backlog} units, or ${row.backlog*10} cars, are waiting.`;
}

function renderResults() {
  const {rows}=state.run;
  $('result-table').replaceChildren();
  rows.forEach((r,i)=>{
    const tr=document.createElement('tr');tr.dataset.index=i;tr.tabIndex=0;
    if(state.issues.some(x=>x.index===i))tr.className='invalid';
    ['day','arrivals','previous','charged','backlog','cost'].forEach(k=>{const td=document.createElement('td');td.textContent=k==='cost'&&Number.isFinite(r[k])?money(r[k]):String(r[k]);tr.append(td);});
    tr.addEventListener('click',()=>inspectNight(i));tr.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();inspectNight(i);}});$('result-table').append(tr);
  });
  const chart=$('chart');chart.replaceChildren();chart.removeAttribute('hidden');$('chart-empty').hidden=true;
  const max=Math.max(1,...rows.map(r=>Number.isFinite(r.backlog)?Math.max(0,r.backlog):0));
  const left=32,right=788,top=14,bottom=118,width=right-left,barWidth=width/rows.length;
  [0,.5,1].forEach(f=>{
    const y=bottom-f*(bottom-top);chart.append(svg('line',{x1:left,y1:y,x2:right,y2:y,stroke:'#2c434e','stroke-dasharray':'3 4'}),svg('text',{x:left-7,y:y+4,'text-anchor':'end',fill:'#94aebc','font-size':11},String(Math.round(max*f*10)/10)));
  });
  rows.forEach((r,i)=>{
    const h=Number.isFinite(r.backlog)?Math.max(0,r.backlog)/max*(bottom-top):0;
    const bar=svg('rect',{x:left+i*barWidth+2,y:bottom-Math.max(2,h),width:Math.max(1,barWidth-4),height:Math.max(2,h),rx:Math.min(3,barWidth/4),class:`chart-bar ${state.issues.some(x=>x.index===i)?'invalid':''}`,'data-index':i,tabindex:0,role:'button','aria-label':`Inspect night ${i+1}: backlog ${r.backlog}`});
    bar.append(svg('title',{},`Night ${i+1}: ${r.backlog} waiting units`));bar.addEventListener('click',()=>inspectNight(i));bar.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();inspectNight(i);}});chart.append(bar);
    if(rows.length<=15||i===0||i===rows.length-1||(i+1)%5===0)chart.append(svg('text',{x:left+(i+.5)*barWidth,y:139,'text-anchor':'middle',fill:'#94aebc','font-size':11},String(i+1)));
  });
  $('run-total').textContent=state.issues.length?'Contains a model error':`${money(rows.reduce((s,r)=>s+r.cost,0))} total delay`;
}
function updateChartSelection() {
  document.querySelectorAll('[data-index]').forEach(el=>el.classList.toggle('selected',Number(el.dataset.index)===state.index));
}
function switchTab(which) {
  ['chart','table','console'].forEach(key=>{$(`${key}-tab`).setAttribute('aria-selected',String(key===which));$(`${key}-panel`).hidden=key!==which;});
}

$('code').addEventListener('input',markEdited);
$('code').addEventListener('scroll',syncEditorScroll);
$('code').addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();runCode();}
  if(e.key==='Tab'){e.preventDefault();const start=e.target.selectionStart,end=e.target.selectionEnd;e.target.setRangeText('  ',start,end,'end');markEdited();}
});
$('run').addEventListener('click',runCode);$('stop-r').addEventListener('click',()=>stopR());
$('load-mission').addEventListener('click',()=>{loadTarget=$('mission-select').value;if($('code').value!==MISSIONS[state.mission].code)$('replace-dialog').showModal();else setMission(loadTarget);});
$('confirm-replace').addEventListener('click',()=>{$('replace-dialog').close();setMission(loadTarget);});$('cancel-replace').addEventListener('click',()=>$('replace-dialog').close());
$('hint').addEventListener('click',()=>{$('feedback-text').textContent=MISSIONS[state.mission].hint;$('hint').hidden=true;});
$('play').addEventListener('click',()=>{
  if(state.playing){const index=state.index;stopPlayback();inspectNight(index);return;}
  if(!state.run)return;
  const firstBad=state.issues.length?state.issues[0].index:Infinity;
  if(state.index>=state.run.rows.length-1||state.index>=firstBad)resetStage();
  playLoop();
});
$('next').addEventListener('click',async()=>{if(state.animating)return;state.playing=false;await animateNight(state.index+1);});
$('replay').addEventListener('click',()=>{resetStage();state.playing=true;playLoop();});
$('scrubber').addEventListener('input',e=>inspectNight(Number(e.target.value)-1));
$('speed').addEventListener('change',e=>state.speed=Number(e.target.value));
['chart','table','console'].forEach(key=>$(`${key}-tab`).addEventListener('click',()=>switchTab(key)));
$('download').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([$('code').value],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='moway-night-shift.R';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('help').addEventListener('click',()=>$('help-dialog').showModal());['close-help','start-playing'].forEach(id=>$(id).addEventListener('click',()=>$('help-dialog').close()));

let saved;
try{saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
if(saved&&typeof saved.code==='string'&&MISSIONS[saved.mission]){state.mission=saved.mission;$('mission-select').value=state.mission;$('mission-description').textContent=MISSIONS[state.mission].description;$('code').value=saved.code;}
else $('code').value=MISSIONS.explore.code;
highlightCode();drawDocks(2);startupPromise=initRuntime();
window.addEventListener('beforeunload',()=>{saveCode();try{state.runtime?.close();}catch{}});
