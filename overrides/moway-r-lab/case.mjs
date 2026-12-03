import {STORAGE_KEY,ARRIVAL_HISTORY,NIGHTS,PLANS,BELIEFS,freshState,restoreState,checkPrediction,validateRecommendation} from './case-model.mjs';
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
let canSave=true,state;
try{state=restoreState(localStorage.getItem(STORAGE_KEY));}catch{state=freshState();canSave=false;}
let editing=false;
function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));canSave=true;}catch{canSave=false;}renderSaveStatus();}
function renderSaveStatus(){
  $('save-status').textContent=canSave?'Saved on this device':'Progress cannot be saved';
  $('saved-note').textContent=canSave?'Saved in this browser to revisit when you compare annual costs in Step 4. Download a copy to keep it elsewhere.':'This browser could not save your recommendation. Keep this page open and download your case notes before leaving.';
}
function openScreen(screen,{focus=true}={}){
  if(screen>state.unlocked)return;
  state.screen=screen;save();renderScreen();
  if(focus){const heading=$(`screen-${screen}`).querySelector('h1');heading.focus({preventScroll:true});$('case-content').scrollIntoView({behavior:'instant',block:'start'});}
}
function unlock(screen){state.unlocked=Math.max(state.unlocked,screen);openScreen(screen);}
function renderScreen(){
  document.querySelectorAll('.screen').forEach((el,i)=>el.hidden=i!==state.screen);
  document.querySelectorAll('[data-screen]').forEach(button=>{const i=Number(button.dataset.screen);button.disabled=i>state.unlocked;if(i===state.screen)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
  document.querySelectorAll('input[name=belief]').forEach(input=>{input.checked=input.value===state.belief;input.disabled=state.revealed.some(Boolean);});
  $('start-nights').disabled=!state.belief;
  $('belief-note').textContent=state.revealed.some(Boolean)?'Your opening prediction is kept so you can revisit it.':'Save your first instinct. You’ll test it next.';
  if(state.screen===2)renderNight();
  if(state.screen===3)renderRecommendation();
}
function fillDraft(){
  document.querySelectorAll('input[name=plan]').forEach(input=>input.checked=input.value===state.draft.plan);
  for(const key of ['reason','evidence'])$(`${key}-input`).value=state.draft[key];
}
function updateDraft(){
  state.draft.plan=document.querySelector('input[name=plan]:checked')?.value||'';
  for(const key of ['reason','evidence'])state.draft[key]=$(`${key}-input`).value;
  save();
}
function renderHistory(){
  $('history-chart').replaceChildren(...ARRIVAL_HISTORY.map(({cars,nights})=>{
    const row=document.createElement('div');row.className='history-row';
    const label=document.createElement('span');label.textContent=`${cars} cars`;
    const track=document.createElement('div');track.className='history-track';track.setAttribute('aria-hidden','true');const bar=document.createElement('div');bar.className='history-bar';bar.style.width=`${nights/30*100}%`;track.append(bar);
    const count=document.createElement('span');count.textContent=`${nights} nights`;row.append(label,track,count);return row;
  }));
}
function nightFeedback(title,text,kind=''){
  $('night-feedback').className=`night-feedback ${kind}`;
  const heading=document.createElement('strong');heading.textContent=title;
  const copy=document.createElement('p');copy.textContent=text;$('night-feedback').replaceChildren(heading,copy);
}
function renderNight(){
  const n=NIGHTS[state.night],revealed=state.revealed[state.night];
  const accessibleNight=Math.min(state.revealed.filter(Boolean).length,2);
  document.querySelectorAll('[data-night]').forEach(button=>{const i=Number(button.dataset.night);button.disabled=i>accessibleNight;if(i===state.night)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
  $('shift-heading').textContent=`${n.name} · ${revealed?'charged by morning':'before charging'}`;
  $('night-position').textContent=`Night ${state.night+1} of 3`;
  $('carry-count').textContent=n.previous;$('arrivals-count').textContent=n.arrivals;$('total-count').textContent=n.previous+n.arrivals;
  $('waiting-input').value=revealed?n.backlog:'';$('cost-input').value=revealed?n.cost:'';
  $('waiting-input').readOnly=revealed;$('cost-input').readOnly=revealed;
  $('check-night').hidden=revealed;$('next-night').hidden=!revealed;
  $('next-night').textContent=state.night===2?'Make my recommendation':`Start ${NIGHTS[state.night+1].name}`;
  if(revealed){
    const explanation=state.night===0?'These 10 cars stay here overnight. You will see the same group again on Tuesday.':state.night===1?'The 10 cars left from Monday charged first. Twenty of Tuesday’s new arrivals must now wait.':'The quiet night clears the 20 waiting cars. Earlier delay costs still count.';
    nightFeedback('Prediction confirmed',`${n.backlog} cars waiting · ${money(n.cost)} delay cost. ${explanation}`,'success');
    $('scene-caption').textContent=explanation;
  }else{
    nightFeedback('Think one night at a time.',n.previous?`Tonight begins with ${n.previous} cars already waiting. New arrivals join them.`:'Use the waiting cars and new arrivals together.');
    $('scene-caption').textContent=n.previous?`${n.previous} orange cars carried over from ${NIGHTS[state.night-1].name}. They get first access to the docks tonight.`:'Charging has not started. All 30 cars need a place tonight.';
  }
  renderCars();renderRecord();
}
const ns='http://www.w3.org/2000/svg';
const carNodes=new Map();
function svg(tag,attrs={}){const node=document.createElementNS(ns,tag);for(const[key,value]of Object.entries(attrs))node.setAttribute(key,value);return node;}
function renderCars(){
  const compact=matchMedia('(max-width:650px)').matches;
  $('night-stage').setAttribute('viewBox',compact?'0 0 420 420':'0 0 820 310');
  $('wide-stage').toggleAttribute('hidden',compact);$('compact-stage').toggleAttribute('hidden',!compact);
  const n=NIGHTS[state.night],revealed=state.revealed[state.night],present=new Set(n.available.map(c=>c.id));
  for(const[id,node]of carNodes)if(!present.has(id)){node.remove();carNodes.delete(id);}
  n.available.forEach((car,i)=>{
    let node=carNodes.get(car.id);
    if(!node){
      node=svg('g',{class:'car-group','data-car-id':car.id});node.style.transform='translate(-70px, 175px)';
      node.append(svg('rect',{class:'car-body',x:-30,y:-17,width:60,height:34,rx:10,fill:car.born===state.night?'#8acdf1':'#fac67b'}),svg('path',{d:'M-14-11H7L13-5V5L7 11H-14Z',fill:'#24424c'}),svg('path',{d:'M25-10V-3M25 3V10',stroke:'#f7efc2','stroke-width':3}),svg('rect',{x:-21,y:-20,width:12,height:4,rx:2,fill:'#071219'}),svg('rect',{x:-21,y:16,width:12,height:4,rx:2,fill:'#071219'}));
      const count=svg('text',{y:43,class:'car-count'});count.textContent='10 cars';const origin=svg('text',{y:61,class:'car-origin'});node.append(count,origin);$('night-cars').append(node);carNodes.set(car.id,node);
    }
    let x,y,color;
    if(!revealed){x=compact?100+(i%2)*210:83+(i%2)*133;y=compact?75+Math.floor(i/2)*95:120+Math.floor(i/2)*101;color=car.born<state.night?'#fac67b':'#8acdf1';}
    else{
      const dock=n.charged.findIndex(c=>c.id===car.id);
      if(dock>=0){x=compact?60+dock*105:367+dock*112;y=compact?325:163;color='#b7ed78';}
      else{x=(compact?270:659)+n.remaining.findIndex(c=>c.id===car.id)*(compact?95:94);y=compact?325:163;color='#fac67b';}
    }
    node.querySelector('.car-body').setAttribute('fill',color);
    node.querySelector('.car-origin').textContent=car.born<state.night?`From ${NIGHTS[car.born].name}`:'New tonight';
    // Keep each group's identity across nights, including the orange group carried forward.
    node.dataset.target=`translate(${x}px, ${y}px)`;
    requestAnimationFrame(()=>{if(node.isConnected)node.style.transform=node.dataset.target;});
  });
  $('night-stage').setAttribute('aria-label',`${n.name}: ${n.previous} cars carried over and ${n.arrivals} new arrivals. ${revealed?`${n.charged.length*10} cars charged, ${n.backlog} still waiting.`:'Two docks can charge 20 cars. Make your prediction to reveal the morning.'} Each icon represents 10 cars.`);
}
function renderRecord(){
  $('shift-record').replaceChildren(...NIGHTS.map((n,i)=>{
    const tr=document.createElement('tr');if(i===state.night)tr.className='current';const seen=state.revealed[i];
    const values=[n.name,i===0||state.revealed[i-1]?n.previous:null,n.arrivals,seen?n.charged.length*10:null,seen?n.backlog:null,seen?money(n.cost):null];
    values.forEach(value=>{const td=document.createElement('td');td.textContent=value===null?'—':value;if(value===null)td.className='unknown';tr.append(td);});return tr;
  }));
  const count=state.revealed.filter(Boolean).length,total=NIGHTS.reduce((sum,n,i)=>sum+(state.revealed[i]?n.cost:0),0);
  $('record-total').textContent=count?`${money(total)} delay cost across ${count} revealed night${count===1?'':'s'}`:'Reveal a morning to record its result';
  $('record-note').textContent=count===3?'All 60 cars were eventually charged. The timing still caused $30,000 of delay costs.':'Future results stay hidden until you predict them.';
}
function renderRecommendation(){
  const beliefTitle=document.createElement('strong');beliefTitle.textContent='Your opening prediction: ';
  $('opening-belief').replaceChildren(beliefTitle,document.createTextNode(BELIEFS[state.belief]||''));
  const showSaved=state.recommendation&&!editing;
  $('recommendation-form').hidden=!!showSaved;$('saved-recommendation').hidden=!showSaved;
  if(!showSaved){fillDraft();return;}
  const r=state.recommendation;
  const items=[['Your approach',PLANS[r.plan]],['Your reasoning',r.reason],['Evidence that could change your mind',r.evidence]];
  $('saved-content').replaceChildren(...items.map(([label,value])=>{const section=document.createElement('div');section.className='saved-item';const l=document.createElement('span');l.textContent=label;const p=document.createElement('p');p.textContent=value;section.append(l,p);return section;}));
  renderSaveStatus();
}
function caseNotes(){
  const r=state.recommendation;if(!r)return;
  const text=['MoWay — Step 1 case notes','',`Opening prediction: ${BELIEFS[state.belief]}`,'','Three-night record (cars):','Night | Carried over | New arrivals | Charged | Waiting | Delay cost',...NIGHTS.map(n=>`${n.name} | ${n.previous} | ${n.arrivals} | ${n.charged.length*10} | ${n.backlog} | ${money(n.cost)}`),'','Total delay cost: $30,000','',`Initial recommendation: ${PLANS[r.plan]}`,'',`Reasoning: ${r.reason}`,'',`Evidence that could change my mind: ${r.evidence}`,'','This is a preliminary recommendation, before the full-year simulation.'].join('\n');
  return text;
}
function downloadNotes(){
  const text=caseNotes();if(!text)return;
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='moway-step-1-case-notes.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.querySelectorAll('[data-screen]').forEach(b=>b.addEventListener('click',()=>openScreen(Number(b.dataset.screen))));
document.querySelectorAll('[data-back]').forEach(b=>b.addEventListener('click',()=>openScreen(Number(b.dataset.back))));
$('start-case').addEventListener('click',()=>unlock(1));
document.querySelectorAll('input[name=belief]').forEach(input=>input.addEventListener('change',()=>{if(state.revealed.some(Boolean))return;state.belief=input.value;save();$('start-nights').disabled=false;}));
$('belief-form').addEventListener('submit',event=>{event.preventDefault();if(state.belief)unlock(2);});
document.querySelectorAll('[data-night]').forEach(button=>button.addEventListener('click',()=>{state.night=Number(button.dataset.night);save();renderNight();}));
$('prediction-form').addEventListener('submit',event=>{
  event.preventDefault();if(state.revealed[state.night])return;
  const result=checkPrediction(state.night,$('waiting-input').valueAsNumber,$('cost-input').valueAsNumber);
  if(!result.ok){nightFeedback('Try that again',result.message,'error');$(result.field==='cost'?'cost-input':'waiting-input').focus();return;}
  state.revealed[state.night]=true;if(state.revealed.every(Boolean))state.unlocked=3;save();renderNight();
  if(matchMedia('(max-width:850px)').matches)document.querySelector('.shift-scene').scrollIntoView({behavior:'instant',block:'start'});
  document.querySelector('[data-screen="3"]').disabled=state.unlocked<3;
  $('next-night').focus({preventScroll:true});
});
$('next-night').addEventListener('click',()=>{if(!state.revealed[state.night])return;if(state.night===2){unlock(3);return;}state.night++;save();renderNight();if(matchMedia('(max-width:850px)').matches)document.querySelector('.shift-scene').scrollIntoView({behavior:'instant',block:'start'});$('waiting-input').focus({preventScroll:true});});
$('recommendation-form').addEventListener('input',updateDraft);
$('recommendation-form').addEventListener('submit',event=>{
  event.preventDefault();updateDraft();const error=validateRecommendation(state.draft);$('recommend-error').hidden=!error;
  if(error){$('recommend-error').textContent=error;return;}
  state.recommendation={...state.draft,createdAt:new Date().toISOString()};editing=false;save();renderRecommendation();$('saved-title').focus({preventScroll:true});$('saved-recommendation').scrollIntoView({behavior:'instant',block:'start'});
});
$('edit-recommendation').addEventListener('click',()=>{editing=true;state.draft={plan:state.recommendation.plan,reason:state.recommendation.reason,evidence:state.recommendation.evidence};renderRecommendation();$('reason-input').focus();});
$('download-notes').addEventListener('click',()=>{$('notes-text').value=caseNotes();$('notes-dialog').showModal();});
$('save-notes-file').addEventListener('click',downloadNotes);
matchMedia('(max-width:650px)').addEventListener('change',()=>{if(state.screen===2)renderCars();});
$('open-facts').addEventListener('click',()=>$('facts-dialog').showModal());$('open-help').addEventListener('click',()=>$('help-dialog').showModal());$('open-restart').addEventListener('click',()=>$('restart-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
$('confirm-restart').addEventListener('click',()=>{state=freshState();editing=false;$('restart-dialog').close();$('recommend-error').hidden=true;fillDraft();openScreen(0);});
renderHistory();fillDraft();renderSaveStatus();renderScreen();
