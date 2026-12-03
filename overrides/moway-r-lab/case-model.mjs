export const STORAGE_KEY='moway-case-v1';
export const GROUP_SIZE=10;
export const CAPACITY=20;
export const DELAY_PER_GROUP=10000;
export const ARRIVAL_HISTORY=[{cars:0,nights:30},{cars:10,nights:30},{cars:20,nights:20},{cars:30,nights:10},{cars:40,nights:5},{cars:50,nights:5}];
export const PLANS={keep:'Keep two docks',permanent:'Add a permanent dock'};
export const BELIEFS={enough:'Two docks should prevent waiting.',waiting:'Some cars could still be delayed.',unsure:'I’m not sure yet.'};
let waiting=[];
export const NIGHTS=[30,30,0].map((arrivals,i)=>{
  const name=['Monday','Tuesday','Wednesday'][i];
  const incoming=Array.from({length:arrivals/GROUP_SIZE},(_,j)=>({id:`${i}-${j}`,born:i}));
  const available=[...waiting,...incoming];
  const charged=available.slice(0,CAPACITY/GROUP_SIZE);
  const remaining=available.slice(CAPACITY/GROUP_SIZE);
  const night={name,arrivals,previous:waiting.length*GROUP_SIZE,available,charged,remaining,backlog:remaining.length*GROUP_SIZE,cost:remaining.length*DELAY_PER_GROUP};
  waiting=remaining;return night;
});
export const freshState=()=>({screen:0,unlocked:0,belief:'',night:0,revealed:[false,false,false],draft:{plan:'',reason:'',evidence:''},recommendation:null});
export function restoreState(raw){
  const s=freshState();let v;try{v=JSON.parse(raw);}catch{return s;}if(!v||typeof v!=='object')return s;
  if(Object.hasOwn(BELIEFS,v.belief))s.belief=v.belief;
  if(s.belief&&Array.isArray(v.revealed)){for(let i=0;i<3;i++){if(v.revealed[i]===true&&(i===0||s.revealed[i-1]))s.revealed[i]=true;else break;}}
  s.night=Math.min(Number.isInteger(v.night)?Math.max(v.night,0):0,Math.min(s.revealed.filter(Boolean).length,2));
  const maxAllowed=s.revealed.every(Boolean)?3:s.belief?2:1;
  s.unlocked=Math.min(Number.isInteger(v.unlocked)?Math.max(0,v.unlocked):0,maxAllowed);
  s.screen=Math.min(Number.isInteger(v.screen)?Math.max(0,v.screen):0,s.unlocked);
  if(v.draft&&typeof v.draft==='object')for(const key of Object.keys(s.draft))if(typeof v.draft[key]==='string')s.draft[key]=v.draft[key].slice(0,2000);
  if(!Object.hasOwn(PLANS,s.draft.plan))s.draft.plan='';
  if(s.revealed.every(Boolean)&&v.recommendation&&!validateRecommendation(v.recommendation))s.recommendation={...v.recommendation};
  return s;
}
export function checkPrediction(index,backlog,cost){
  const n=NIGHTS[index];
  if(!n||!Number.isFinite(backlog)||!Number.isFinite(cost)||backlog<0||cost<0)return{ok:false,field:'backlog',message:'Enter a nonnegative number for both predictions.'};
  if(backlog!==n.backlog){
    const message=n.previous>0&&backlog===Math.max(0,n.arrivals-CAPACITY)?`Remember the ${n.previous} cars still waiting from ${NIGHTS[index-1].name}. They join tonight’s ${n.arrivals} new arrivals.`:n.arrivals===0?`No new cars arrive, but ${n.previous} cars are already waiting. The two docks can charge up to ${CAPACITY}.`:`Count all ${n.previous+n.arrivals} cars needing a charge, then use the ${CAPACITY} spaces available tonight.`;
    return{ok:false,field:'backlog',message};
  }
  if(cost!==n.cost)return{ok:false,field:'cost',message:`Your waiting-car count is right. Each group of 10 cars still waiting costs $10,000. ${n.backlog===0?'No waiting cars means no delay cost.':`${n.backlog} cars make ${n.backlog/GROUP_SIZE} group${n.backlog===10?'':'s'}.`}`};
  return{ok:true,message:`${n.backlog} cars remain waiting. The delay cost is $${n.cost.toLocaleString('en-US')}.`};
}
export function validateRecommendation(draft){
  if(!draft||!Object.hasOwn(PLANS,draft.plan))return'Choose an approach.';
  if(typeof draft.reason!=='string'||!draft.reason.trim())return'Explain why you favor this approach.';
  if(typeof draft.evidence!=='string'||!draft.evidence.trim())return'Name evidence that could change your recommendation.';
  return null;
}
