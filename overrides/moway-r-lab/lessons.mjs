import { REngine } from './r-engine.mjs';
import { BLOCKS, CASES, COLUMNS, REPAIR_START, SOLUTION_LOOP, setupR, assembleScript, repairScript, traceSpec, TRACE_INIT, TRACE_SNAPSHOT, parseTrace, buildRWrapper, decodeResult, validateResult, repeatedScript, repeatWrapper, parseRepeated } from './lesson-model.mjs';
import { money, escapeHTML } from './model.mjs';

const $=id=>document.getElementById(id);
const storageKey='moway-code-lessons-v2';
const STORE_START='annual_costs[year] <- NA_real_';
const SUMMARY_START='expected_annual_cost <- NA_real_';
const meta={
  trace:{goal:'TABLE INDEXING',title:'Which cell changes next?',description:'Choose the cell this line writes to. Predict its new value. Then let R check your reasoning.',goals:['Read a named column with $.','Distinguish the current row, [day], from the previous row, [day - 1].','Handle the first night, which has no previous row.']},
  assemble:{goal:'DEPENDENCIES WITHIN A LOOP',title:'Build one working night.',description:'Put the four code blocks in an order that works. Then test your loop on three different arrival patterns.',goals:['Calculate a value before another line uses it.','Translate capacity and waiting into min(), subtraction, and cost.','Recognize the four operations repeated on every day.']},
  repair:{goal:'STATE THAT CARRIES FORWARD',title:'Where did yesterday’s cars go?',description:'The script runs, but its model is wrong. Inspect the table, repair the loop, and pass all three scenarios.',goals:['Find a logic error even when R reports no syntax error.','Keep unfinished work from one day to the next.','Handle both an empty starting queue and cars already waiting.']},
  repeat:{goal:'DAYS INSIDE YEARS',title:'365 days make one annual cost.',description:'Complete two R blocks: save each year’s total inside the outer loop, then summarize the years after it finishes.',goals:['Distinguish dependent days within one year from independent simulated years.','Reset the daily table for each new simulated year.','Sum daily costs, store one total in [year], and average the annual totals.']}
};
const state={lesson:'trace',busy:false,op:0,traceInitialized:false,day:1,step:0,answered:false,selection:'write',read:null,write:null,rows:[],completed:[],order:['charged','cost','previous','backlog'],tests:[],activeRow:0,issues:[],hint:0,repeat:null};
let saved={};try{saved=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
state.completed=Array.isArray(saved.completed)?saved.completed.filter(x=>meta[x]):[];
$('repair-code').value=typeof saved.repair==='string'?saved.repair:REPAIR_START;
$('store-code').value=typeof saved.store==='string'?saved.store:STORE_START;
$('summary-code').value=typeof saved.summary==='string'?saved.summary:SUMMARY_START;
$('provided-loop').textContent=SOLUTION_LOOP;

function save(){try{localStorage.setItem(storageKey,JSON.stringify({repair:$('repair-code').value,store:$('store-code').value,summary:$('summary-code').value,completed:state.completed}));}catch{$('repair-save').textContent='Download to save';}}
function feedback(title,copy,kind='',continuation=false){$('feedback').className=`feedback panel ${kind}`;$('feedback-title').textContent=title;$('feedback-copy').textContent=copy;$('feedback-mark').textContent=kind==='success'?'✓':kind==='error'?'!':'i';$('lesson-continue').hidden=!continuation;}
function updateNav(){document.querySelectorAll('[data-lesson]').forEach(b=>{if(b.dataset.lesson===state.lesson)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');b.querySelector('.completion').textContent=state.completed.includes(b.dataset.lesson)?'✓':'';b.disabled=state.busy;});}
function completed(lesson){if(!state.completed.includes(lesson))state.completed.push(lesson);save();updateNav();}

const engine=new REngine((kind,label,error)=>{
  $('engine-status').textContent=label;$('engine-status').className=`engine ${kind}`;$('retry-r').hidden=kind!=='error';$('stop-r').hidden=kind!=='busy';
  if(kind==='stopped'){state.op++;state.busy=false;state.traceInitialized=false;feedback('R was stopped','Your code is preserved. The R engine is restarting.','error');}
  if(kind==='error')feedback('R could not load','Check your connection, then use Retry R. '+(error?.message||''),'error');
  updateButtons();
  if(kind==='ready'&&state.lesson==='trace'&&!state.traceInitialized&&!state.busy)initializeTrace();
});
function updateButtons(){
  const disabled=state.busy||!engine?.ready;
  ['check-prediction','check-order','check-repair','check-repeat'].forEach(id=>$(id).disabled=disabled);
  $('check-prediction').disabled=disabled||state.answered||!state.traceInitialized;
  $('next-step').disabled=disabled;$('restart').disabled=state.busy;
  ['repair-code','store-code','summary-code'].forEach(id=>$(id).readOnly=state.busy);
  ['assemble-hint','repair-hint','repeat-hint'].forEach(id=>$(id).disabled=state.busy);
  ['prediction','pick-read','pick-write'].forEach(id=>$(id).disabled=state.busy||state.answered);
  $('year-count').disabled=state.busy;document.querySelectorAll('.block-actions button').forEach(b=>b.disabled=state.busy||b.dataset.edge==='true');updateNav();
}
async function task(fn){if(state.busy)return;const op=++state.op;state.busy=true;updateButtons();try{await fn(op);}catch(e){if(op===state.op)feedback('Check your R code',String(e.message||e),'error');}finally{if(op===state.op){state.busy=false;updateButtons();}}}
const currentOp=op=>op===state.op;

function initialRows(scenario=CASES[0]){return scenario.arrivals.map((x,i)=>({day:i+1,arrivals:x,previous:null,charged:null,backlog:null,cost:null}));}
async function initializeTrace(){
  if(!engine.ready||state.busy)return;
  await task(async op=>{await engine.evaluate(TRACE_INIT,'void');const raw=await engine.evaluate(TRACE_SNAPSHOT);if(!currentOp(op))return;state.traceInitialized=true;state.rows=parseTrace(raw);state.day=1;state.step=0;state.answered=false;state.read=null;state.write=null;state.selection='write';renderTrace();feedback('Start with the highlighted block','Click the cell this code will write to. Enter the value it should receive, then check your prediction.');});
}

function layout(){
  const table=$('live-table').closest('.state-panel');
  if(matchMedia('(max-width:820px)').matches&&state.lesson==='trace')$('trace-panel').insertBefore(table,document.querySelector('.prediction-area'));
  else document.querySelector('.state-column').prepend(table);
}
function setLesson(lesson){
  if(state.busy||!meta[lesson])return;state.lesson=lesson;state.hint=0;state.issues=[];state.activeRow=0;state.currentInitial=0;
  for(const key of Object.keys(meta))$(`${key}-panel`).hidden=key!==lesson;
  $('goal-label').textContent=`LEARNING GOAL · ${meta[lesson].goal}`;$('mission-title').textContent=meta[lesson].title;$('mission-description').textContent=meta[lesson].description;
  $('learning-goals').replaceChildren(...meta[lesson].goals.map(t=>{const li=document.createElement('li');li.textContent=t;return li;}));
  $('annual-panel').hidden=lesson!=='repeat';$('checks-panel').hidden=!['assemble','repair'].includes(lesson);$('setup-panel').hidden=lesson==='repeat';
  $('setup-code').textContent=setupR();$('table-title').textContent=lesson==='repeat'?'Inspect the last simulated year':'The program’s memory';
  state.rows=initialRows();state.tests=CASES.map(c=>({name:c.name,status:'waiting'}));renderTests();
  if(lesson==='trace'){
    state.traceInitialized=false;state.day=1;state.step=0;state.answered=false;state.read=null;state.write=null;state.selection='write';$('prediction').value='';renderTrace();
    if(engine.ready)initializeTrace();
    else feedback('Start with the highlighted block','While R loads, notice day = 1. The first night starts from initial_backlog.');
  }else if(lesson==='assemble'){
    renderBlocks();renderTable();renderVariables();renderMini();$('table-instruction').textContent='The cells will show what your chosen order actually computes.';$('expression').textContent='Read a value only after it has been calculated.';feedback('Put the dependencies in order','Use Move earlier and Move later. Then run your four blocks in R.');
  }else if(lesson==='repair'){
    renderTable();renderVariables();renderMini();$('table-instruction').textContent='Run the code first. Select a result row to inspect it.';$('expression').textContent='A program can run successfully and still lose cars.';feedback('Run the broken loop once','Compare the backlog on night 1 with the starting queue on night 2. Then edit the R code.');
  }else{
    state.repeat=null;renderTable();renderVariables();renderMini();renderAnnual();refreshRepeat();$('table-instruction').textContent='After execution, this table contains the last simulated year.';$('expression').textContent='Inner loop: day = 1…365. Outer loop: year = 1…n_years.';feedback('Complete the two editable R blocks','First save a total in annual_costs[year]. After the loop, assign expected_annual_cost.');
  }
  updateNav();updateButtons();layout();
}

function renderTrace(){
  const spec=traceSpec(state.day,state.step);$('trace-position').textContent=`Night ${state.day} · step ${state.step+1} of 4`;$('trace-code').replaceChildren();
  let line=2;
  BLOCKS.forEach((block,i)=>{
    const el=document.createElement('div');el.className=`code-block ${i===state.step?(state.answered?'executed':'active'):''}`;
    el.innerHTML=`<span class="line-number">${line}</span><pre>${escapeHTML(block.code)}</pre>`;line+=block.code.split('\n').length; $('trace-code').append(el);
  });
  $('task-number').textContent=state.step+1;
  $('prompt-title').textContent=state.answered?'R executed this block.':spec.needRead?'Choose the read cell and the write cell.':'Choose the cell that will change.';
  $('prompt-copy').textContent=state.answered?'Inspect the highlighted cells and the new value before moving on.':spec.needRead?`day is ${state.day}. First select where yesterday’s backlog is read, then where today’s starting queue is written.`:'Click a cell in the result table, then enter the value that R will put there.';
  $('pick-read').hidden=!spec.needRead;$('pick-read').disabled=state.answered;$('pick-write').disabled=state.answered;
  $('read-choice').textContent=state.read?`row ${state.read.day} · ${state.read.column}`:'Choose a cell';
  $('write-choice').textContent=state.write?`row ${state.write.day} · ${state.write.column}`:'Choose a cell in the table';
  $('pick-read').className=`cell-picker ${state.selection==='read'&&!state.answered?'selecting':''} ${state.read?'selected':''}`;
  $('pick-write').className=`cell-picker ${state.selection==='write'&&!state.answered?'selecting':''} ${state.write?'selected':''}`;
  $('prediction').disabled=state.answered;$('check-prediction').hidden=state.answered;$('next-step').hidden=!state.answered;
  $('next-step').textContent=state.step===3?(state.day===3?'Continue to Assemble':`Start night ${state.day+1}`):'Next line';
  $('table-instruction').textContent=state.answered?'Blue = read from. Green = written to.':state.selection==='read'?'Select the cell the code reads from.':'Select the cell the code writes to.';
  const dayText=state.day===1?'day = 1 · the first night has no previous row':`day = ${state.day} · day - 1 = ${state.day-1}`;
  $('expression').textContent=state.answered?`${spec.rhs}\nR stored ${state.rows[state.day-1][spec.write.column]} in result$${spec.write.column}[${state.day}]` : dayText;
  state.activeRow=state.day-1;renderTable();renderVariables();renderMini();updateButtons();
}
function pickCell(day,column){
  if(state.lesson!=='trace'||state.answered||state.busy)return;
  if(state.selection==='read'){state.read={day,column};state.selection='write';}else state.write={day,column};
  renderTrace();
}
function cellEquals(a,b){return a&&b&&a.day===b.day&&a.column===b.column;}
async function checkPrediction(){
  const spec=traceSpec(state.day,state.step);
  if(spec.needRead&&!cellEquals(state.read,spec.reads[0])){feedback('Look at the right-hand side',`[day - 1] refers to row ${state.day-1}. Select its backlog cell as the source.`,'error');state.selection='read';renderTrace();return;}
  if(!cellEquals(state.write,spec.write)){feedback('Look to the left of <-',`result$${spec.write.column}[day] writes into the ${spec.write.column} column on the current night. Select that destination cell.`,'error');state.selection='write';renderTrace();return;}
  if($('prediction').value.trim()===''){feedback('Make a prediction first','Enter the number you think this block will store.','error');$('prediction').focus();return;}
  const prediction=Number($('prediction').value);
  await task(async op=>{
    const expected=await engine.evaluate(`with(.moway_trace, as.numeric(${spec.rhs}))`,'number');
    if(!currentOp(op))return;
    if(!Number.isFinite(prediction)||Math.abs(prediction-expected)>.01){feedback('Try that calculation again',state.step===0?(state.day===1?'The first night starts from initial_backlog = 0.':'Read the number in yesterday’s backlog cell.') : state.step===1?'Add the starting queue and arrivals. min() chooses the smaller of that total and the two docks.':state.step===2?'Start with waiting units plus new arrivals, then subtract the units charged.':'Each remaining unit costs $10,000 for this night.','error');return;}
    await engine.evaluate(`evalq({${spec.code}}, .moway_trace)`,'void');const raw=await engine.evaluate(TRACE_SNAPSHOT);if(!currentOp(op))return;
    state.rows=parseTrace(raw);state.answered=true;renderTrace();
    feedback('Prediction confirmed by R',`The code stored ${spec.write.column==='cost'?money(expected):expected} in row ${state.day}, column ${spec.write.column}. ${state.step===0&&state.day>1?'The previous night’s unfinished work is now part of this night.':'The other cells keep their existing values.'}`,'success');
    if(state.day===3&&state.step===3){completed('trace');feedback('You traced a system with memory','You followed the current row, the previous row, and the first-night exception. Next, put the calculations in order yourself.','success',true);}
  });
}
async function nextStep(){
  if(state.day===3&&state.step===3){setLesson('assemble');return;}
  if(state.step===3){state.day++;state.step=0;await task(()=>engine.evaluate(`.moway_trace$day <- ${state.day}`,'void'));}else state.step++;
  state.answered=false;state.read=null;state.write=null;state.selection=traceSpec(state.day,state.step).needRead?'read':'write';$('prediction').value='';renderTrace();
  feedback(state.day===2&&state.step===0?'This is where memory matters':'Predict the next update',state.day===2&&state.step===0?'One unit waited overnight. Find the cell that carries it into night 2.':'Only the highlighted block will run. Identify its destination and predict the result.');
}

function renderVariables(){
  const items=state.lesson==='trace'?[['day',state.day,true],['num_docks',2],['initial_backlog',0],['daily_cost',10000]]:state.lesson==='repeat'?[['day','1…365'],['year',`1…${$('year-count').value}`,true],['n_days',365]]:[['day',state.activeRow+1,true],['num_docks',2],['initial_backlog',state.currentInitial||0]];
  $('variables').replaceChildren(...items.map(([k,v,current])=>{const s=document.createElement('span');s.className=`variable ${current?'current':''}`;s.textContent=`${k} = ${v}`;return s;}));
}
function renderTable(){
  const spec=state.lesson==='trace'?traceSpec(state.day,state.step):null;
  const body=$('live-body');body.replaceChildren();
  state.rows.forEach((row,i)=>{
    const tr=document.createElement('tr');tr.className=`${i===state.activeRow?'current':''} ${state.issues.some(x=>x.index===i)?'invalid':''}`;
    COLUMNS.forEach(column=>{
      const td=document.createElement('td');const value=row[column];if(value===null||!Number.isFinite(value))td.classList.add('unknown');
      const key={day:i+1,column};
      if(spec){
        if(state.answered&&spec.reads.some(x=>cellEquals(x,key)))td.classList.add('read');
        if(state.answered&&cellEquals(spec.write,key))td.classList.add('write');
        if(!state.answered&&cellEquals(state.read,key))td.classList.add('picked-read');
        if(!state.answered&&cellEquals(state.write,key))td.classList.add('picked-write');
      }
      const btn=document.createElement('button');btn.type='button';btn.dataset.day=i+1;btn.dataset.column=column;
      btn.textContent=value===null||!Number.isFinite(value)?'—':column==='cost'?money(value):String(value);
      btn.setAttribute('aria-label',`Row ${i+1}, ${column}: ${value===null||!Number.isFinite(value)?'not calculated':value}`);
      btn.addEventListener('click',()=>{if(state.lesson==='trace')pickCell(i+1,column);else{state.activeRow=i;renderTable();renderVariables();renderMini();$('expression').textContent=`Inspecting night ${i+1}: these are the values returned by R.`;}});
      td.append(btn);tr.append(td);
    });body.append(tr);
  });
  $('table-footnote').textContent=state.lesson==='repeat'?`${state.rows.length} days in the last simulated year`:'— = not calculated yet';
}

function renderBlocks(){
  $('blocks').replaceChildren();state.order.forEach((id,i)=>{
    const b=BLOCKS.find(x=>x.id===id),el=document.createElement('div');el.className='order-block';
    const h=document.createElement('header');const title=document.createElement('span');title.textContent=b.title;h.append(title);
    const actions=document.createElement('div');actions.className='block-actions';
    [[-1,'Move earlier'],[1,'Move later']].forEach(([delta,label])=>{const btn=document.createElement('button');btn.textContent=label;btn.setAttribute('aria-label',`${label}: ${b.title}`);const edge=i+delta<0||i+delta>=state.order.length;btn.dataset.edge=String(edge);btn.disabled=edge||state.busy;btn.addEventListener('click',()=>{[state.order[i],state.order[i+delta]]=[state.order[i+delta],state.order[i]];renderBlocks();feedback('Order updated','Run this order in R to see which values it produces.');});actions.append(btn);});
    h.append(actions);const pre=document.createElement('pre');pre.textContent=b.code;el.append(h,pre);$('blocks').append(el);
  });
}
function renderTests(){
  $('test-list').replaceChildren(...state.tests.map(t=>{const li=document.createElement('li');li.className=`check-${t.status}`;li.textContent=`${t.status==='passed'?'✓':t.status==='failed'?'!':'○'}  ${t.name}${t.status==='passed'?' · passed':t.status==='failed'?' · inspect the table':''}`;return li;}));
}
async function checkProgram(kind){
  await task(async op=>{
    feedback('Testing your loop in R','Checking the busy nights, the empty hub, and cars already waiting.');
    state.tests=CASES.map(c=>({name:c.name,status:'waiting'}));renderTests();let shown=false,failed=false;
    for(let i=0;i<CASES.length;i++){
      const c=CASES[i],code=kind==='assemble'?assembleScript(state.order,c):repairScript($('repair-code').value,c);
      let run,issues;
      try{run=decodeResult(await engine.evaluate(buildRWrapper(code)));issues=validateResult(run);
        if(run.rows.length!==c.arrivals.length||run.rows.some((r,j)=>r.arrivals!==c.arrivals[j])||run.config.docks!==2||run.config.dailyCost!==10000||run.config.initial!==c.initial)issues.unshift({index:0,message:'Keep the supplied arrivals and settings. Repair the loop so it works with each input scenario.'});
      }catch(e){if(!currentOp(op))return;state.tests[i].status='failed';renderTests();feedback('R could not finish this scenario',`${c.name}: ${e.message}`,'error');return;}
      if(!currentOp(op))return;
      state.tests[i].status=issues.length?'failed':'passed';renderTests();
      if(!shown||(!failed&&issues.length)){
        state.rows=run.rows;state.issues=issues;state.activeRow=issues.length?issues[0].index:0;state.currentInitial=c.initial;renderTable();renderVariables();renderMini();$('setup-code').textContent=setupR(c.arrivals,c.initial);$('table-instruction').textContent=`Scenario: ${c.name}. Select a row to inspect it.`;shown=true;
      }
      if(issues.length&&!failed){failed=true;feedback(kind==='assemble'?'A calculation used a value too early':'The queue lost track of its cars',issues[0].field==='value'?'A required value is still NA when this row is calculated. Put the starting queue before charging, and the ending queue before cost.':issues[0].message,'error');$('expression').textContent=`First issue: night ${issues[0].index+1}. ${issues[0].message}`;}
    }
    if(!failed){completed(kind);feedback(kind==='assemble'?'Your four blocks form a working loop':'Your repair works in all three situations',kind==='assemble'?'Starting queue, charging, remaining queue, then cost. Each block has the values it needs.':'The same code handles quiet nights, busy nights, and a queue already waiting at the start.','success',true);$('expression').textContent='All three scenarios passed using your code in real R.';}
  });
}

function refreshRepeat(){const code=repeatedScript($('store-code').value,$('summary-code').value,Number($('year-count').value));$('full-repeat-code').textContent=code;return code;}
function renderAnnual(){
  const r=state.repeat,years=Number($('year-count').value);const slots=$('annual-slots');slots.replaceChildren();
  const count=Math.min(years,50);
  for(let i=0;i<count;i++){
    const el=document.createElement('div');const value=r?.costs[i];el.className=`annual-slot ${r&&(value===null||Math.abs(value-r.reference[i])>.01)?'error':''}`;
    const label=document.createElement('small');label.textContent=`[${i+1}]`;const val=document.createElement('span');val.textContent=value===null||value===undefined?'NA':money(value);el.append(label,val);slots.append(el);
  }
  if(years>50){const note=document.createElement('p');note.className='muted';note.textContent=`Showing 50 of ${years} slots. All ${years} are included in the check and average.`;slots.append(note);}
  $('annual-mean').textContent=r?.mean!==null&&r?.mean!==undefined&&Number.isFinite(r.mean)?money(r.mean):'Not calculated yet';
  $('annual-note').textContent=r&&!r.issue?`${years} simulated years, each 365 days. This is delay cost only; dock investment is a separate decision.`:'Sum the days within each year. Average the annual totals.';
}
async function checkRepeat(){
  const years=Number($('year-count').value),code=refreshRepeat();
  feedback(`Running ${years} simulated years`,`R is calculating 365 days per year, then checking your saved annual totals.${years===500?' This can take about 15 seconds.':''}`);
  await task(async op=>{const start=performance.now();const raw=await engine.evaluate(repeatWrapper(code,years));if(!currentOp(op))return;const result=parseRepeated(raw,years);state.repeat=result;state.rows=result.rows;state.activeRow=0;state.issues=[];renderAnnual();renderTable();renderVariables();renderMini();
    if(result.issue){feedback('The saved results need one more step',result.issue.message,'error');$('expression').textContent=result.issue.part==='store'?'Inside the outer loop: one complete year goes into annual_costs[year].':'After the outer loop: take the average of the complete annual totals.';}
    else{completed('repeat');feedback('You built a simulation of many years',`${years} annual totals match the independent check. Their mean is ${money(result.mean)}. R finished in ${((performance.now()-start)/1000).toFixed(2)} seconds.`,'success');$('expression').textContent='365 days → sum(result$cost) → annual_costs[year]\nMany years → mean(annual_costs) → expected annual delay cost';}
  });
}

const ns='http://www.w3.org/2000/svg';
function sv(tag,attrs={}){const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;}
const miniCars=new Map();
function renderMini(){
  const row=state.rows[state.activeRow]||{day:1,arrivals:3,previous:null,charged:null,backlog:null};
  $('mini-night').textContent=`Night ${row.day}`;
  const arrivals=Number.isFinite(row.arrivals)?row.arrivals:0;
  const previous=Number.isFinite(row.previous)?row.previous:(state.activeRow===0?(state.currentInitial||0):(state.rows[state.activeRow-1]?.backlog||0));
  const charged=Number.isFinite(row.charged)?Math.max(0,row.charged):0;
  const backlog=Number.isFinite(row.backlog)?Math.max(0,row.backlog):null;
  const remaining=backlog===null?Math.max(0,previous+arrivals-charged):backlog;
  const assignments=[];
  for(let i=0;i<Math.min(charged,4);i++)assignments.push({x:274+(i%2)*68,y:91+Math.floor(i/2)*39,color:'#b7ed78',type:'charging'});
  for(let i=0;i<Math.min(remaining,6);i++){
    const waiting=backlog!==null||i<Math.max(0,previous-charged);
    assignments.push({x:(backlog===null?34:498)+(i%3)*48,y:91+Math.floor(i/3)*39,color:waiting?'#fac67b':'#8acdf1',type:waiting?'waiting':'available'});
  }
  for(let i=0;i<assignments.length;i++){
    let car=miniCars.get(i);if(!car){car=sv('g',{class:'mini-car'});car.append(sv('rect',{x:-19,y:-12,width:38,height:24,rx:8,class:'body'}),sv('path',{d:'M-10-8H5L9-4V5L5 9H-10Z',fill:'#1b3947'}),sv('rect',{x:15,y:-8,width:4,height:5,rx:1,fill:'#f7f3c4'}),sv('rect',{x:15,y:4,width:4,height:5,rx:1,fill:'#f7f3c4'}));car.style.transform='translate(-30px, 100px)';$('mini-cars').append(car);miniCars.set(i,car);}
    const a=assignments[i];car.querySelector('.body').setAttribute('fill',a.color);requestAnimationFrame(()=>car.style.transform=`translate(${a.x}px, ${a.y}px)`);
  }
  for(const [i,car]of miniCars)if(i>=assignments.length){car.remove();miniCars.delete(i);}
  const extra=Math.max(0,remaining-6);$('mini-counts').textContent=`${arrivals} arriving · ${charged} charged · ${backlog===null?'backlog not yet calculated':`${backlog} waiting`}${extra?` (+${extra} offscreen)`:''}`;
  $('mini-caption').textContent=backlog===null?'Blue units are new arrivals. Orange units carried over from last night. Follow the code to find out which units remain waiting.':state.issues.some(x=>x.index===state.activeRow)?'These are the values reported by the broken R model. Use the table and error message to find the missing cars.':`${backlog} waiting units = ${backlog*10} cars. ${row.cost===null?'The cost line has not run yet.':`${money(row.cost||0)} delay cost for this night.`}`;
  $('mini-stage').setAttribute('aria-label',`${arrivals} arriving units, ${charged} charged, ${backlog===null?'backlog not yet calculated':`${backlog} waiting units`}. One unit is ten cars.`);
}

function download(name,code){const url=URL.createObjectURL(new Blob([code],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
document.querySelectorAll('[data-lesson]').forEach(b=>b.addEventListener('click',()=>setLesson(b.dataset.lesson)));
$('pick-read').addEventListener('click',()=>{state.selection='read';renderTrace();});$('pick-write').addEventListener('click',()=>{state.selection='write';renderTrace();});
$('check-prediction').addEventListener('click',checkPrediction);$('prediction').addEventListener('keydown',e=>{if(e.key==='Enter'&&!$('check-prediction').disabled){e.preventDefault();checkPrediction();}});$('next-step').addEventListener('click',nextStep);
$('check-order').addEventListener('click',()=>checkProgram('assemble'));$('check-repair').addEventListener('click',()=>checkProgram('repair'));$('check-repeat').addEventListener('click',checkRepeat);
$('restart').addEventListener('click',()=>{if(state.lesson==='assemble')state.order=['charged','cost','previous','backlog'];if(state.lesson==='repair')$('repair-code').value=REPAIR_START;if(state.lesson==='repeat'){$('store-code').value=STORE_START;$('summary-code').value=SUMMARY_START;}save();setLesson(state.lesson);});
$('lesson-continue').addEventListener('click',()=>{const names=['trace','assemble','repair','repeat'];setLesson(names[Math.min(3,names.indexOf(state.lesson)+1)]);});
$('assemble-hint').addEventListener('click',()=>feedback('Read each right-hand side','Charging needs the starting queue. Backlog needs the number charged. Cost needs the ending backlog.'));
$('repair-hint').addEventListener('click',()=>{state.hint++;feedback('Follow the queue across rows',state.hint===1?'The first night starts from initial_backlog. Every later night should read yesterday’s backlog.':'Use an if (day == 1) branch for the initial value. Otherwise, read result$backlog[day - 1] into result$previous[day].');});
$('repeat-hint').addEventListener('click',()=>{state.hint++;feedback('Two different levels of aggregation',state.hint===1?'Inside the outer loop, add the daily costs and put the total in slot [year]. After that loop, average the saved annual totals.':'First block: annual_costs[year] <- sum(result$cost). Second block: expected_annual_cost <- mean(annual_costs).');});
['repair-code','store-code','summary-code'].forEach(id=>{$(id).addEventListener('input',()=>{save();if(id!=='repair-code')refreshRepeat();});$(id).addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();e.target.setRangeText('  ',e.target.selectionStart,e.target.selectionEnd,'end');save();if(id!=='repair-code')refreshRepeat();}});});
$('year-count').addEventListener('change',()=>{state.repeat=null;refreshRepeat();renderAnnual();renderVariables();feedback('Number of years updated','Run again to generate and summarize the new set of simulated years.');});
$('repair-download').addEventListener('click',()=>download('moway-repaired-loop.R',repairScript($('repair-code').value)));
$('repeat-download').addEventListener('click',()=>download('moway-repeated-years.R',refreshRepeat()));
$('retry-r').addEventListener('click',()=>engine.init());$('stop-r').addEventListener('click',()=>engine.stop());
$('open-help').addEventListener('click',()=>$('help-dialog').showModal());['close-help','close-help-primary'].forEach(id=>$(id).addEventListener('click',()=>$('help-dialog').close()));
matchMedia('(max-width:820px)').addEventListener('change',layout);
setLesson('trace');engine.init();
