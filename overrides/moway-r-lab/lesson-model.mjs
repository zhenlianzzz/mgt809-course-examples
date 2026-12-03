import { COLUMNS, decodeResult, validateResult, buildRWrapper } from './model.mjs';
export { COLUMNS, decodeResult, validateResult, buildRWrapper };

export const BLOCKS = [
  { id:'previous', title:'Bring yesterday forward', code:`if (day == 1) {
  result$previous[day] <- initial_backlog
} else {
  result$previous[day] <- result$backlog[day - 1]
}` },
  { id:'charged', title:'Use the available docks', code:`result$charged[day] <- min(num_docks,
  result$previous[day] + result$arrivals[day])` },
  { id:'backlog', title:'Keep the unfinished work', code:`result$backlog[day] <- result$previous[day] +
  result$arrivals[day] - result$charged[day]` },
  { id:'cost', title:'Calculate tonight’s delay cost', code:`result$cost[day] <- result$backlog[day] * daily_cost` }
];
export const CASES = [
  {name:'Busy and quiet nights', arrivals:[3,0,4], initial:0},
  {name:'An empty hub', arrivals:[0,0,1], initial:0},
  {name:'Cars already waiting', arrivals:[0,3,1], initial:2}
];
export const REPAIR_START = `for (day in seq_len(n_days)) {
  # This code loses the overnight queue. Repair it.
  result$previous[day] <- 0

  result$charged[day] <- min(num_docks,
    result$previous[day] + result$arrivals[day])

  result$backlog[day] <- result$previous[day] +
    result$arrivals[day] - result$charged[day]

  result$cost[day] <- result$backlog[day] * daily_cost
}`;
export const SOLUTION_LOOP = `for (day in seq_len(n_days)) {
${BLOCKS.map(b=>b.code.split('\n').map(x=>'  '+x).join('\n')).join('\n\n')}
}`;
export function setupR(arrivals=[3,0,4], initial=0, blank='NA_real_') {
  return `num_docks <- 2
daily_cost <- 10000
initial_backlog <- ${initial}
arrivals <- c(${arrivals.join(', ')})
n_days <- length(arrivals)
result <- data.frame(day = seq_len(n_days), arrivals = arrivals,
  previous = ${blank}, charged = ${blank}, backlog = ${blank}, cost = ${blank})`;
}
export function assembleScript(order, scenario=CASES[0]) {
  if(order.length!==4||new Set(order).size!==4||order.some(id=>!BLOCKS.some(b=>b.id===id)))throw new Error('Use each of the four blocks exactly once.');
  return `${setupR(scenario.arrivals,scenario.initial)}\nfor (day in seq_len(n_days)) {\n${order.map(id=>BLOCKS.find(b=>b.id===id).code).join('\n')}\n}\nresult`;
}
export function repairScript(code, scenario=CASES[0]) { return `${setupR(scenario.arrivals,scenario.initial)}\n${code}\nresult`; }

export function traceSpec(day, step) {
  const columns=['previous','charged','backlog','cost'];
  const write={day,column:columns[step]};
  const reads= step===0?(day>1?[{day:day-1,column:'backlog'}]:[]):step===1?[{day,column:'previous'},{day,column:'arrivals'}]:step===2?[{day,column:'previous'},{day,column:'arrivals'},{day,column:'charged'}]:[{day,column:'backlog'}];
  const rhs=[day===1?'initial_backlog':'result$backlog[day - 1]',
    'min(num_docks, result$previous[day] + result$arrivals[day])',
    'result$previous[day] + result$arrivals[day] - result$charged[day]',
    'result$backlog[day] * daily_cost'][step];
  return {write,reads,rhs,code:BLOCKS[step].code,needRead:step===0&&day>1};
}
export const TRACE_INIT = `.moway_trace <- new.env(parent = globalenv())
evalq({${setupR()}
day <- 1
}, envir = .moway_trace)
invisible(NULL)`;
export const TRACE_SNAPSHOT = `with(.moway_trace,
  paste(apply(result, 1, function(row) paste(row, collapse = "\\t")), collapse = "\\n"))`;
export function parseTrace(raw) {
  return raw.trim().split('\n').map(line=>Object.fromEntries(line.split('\t').map((v,i)=>[COLUMNS[i],v==='NA'?null:Number(v)])));
}

// The two editable blocks run in their real R scopes inside this program.
export function repeatedScript(storeCode, summaryCode, years=10) {
  if(!Number.isInteger(years)||years<1||years>500)throw new Error('Choose 1 to 500 simulated years.');
  return `set.seed(1)
num_docks <- 2
daily_cost <- 10000
initial_backlog <- 0
n_days <- 365
n_years <- ${years}
annual_costs <- rep(NA_real_, n_years)
for (year in seq_len(n_years)) {
  arrivals <- sample(0:5, n_days, replace = TRUE,
    prob = c(.3, .3, .2, .1, .05, .05))
  result <- data.frame(day=seq_len(n_days), arrivals=arrivals,
    previous=NA_real_, charged=NA_real_, backlog=NA_real_, cost=NA_real_)
  ${SOLUTION_LOOP}
  # Your first block: save this year's total in its own slot.
  ${storeCode}
}
# Your second block: summarize the simulated years.
${summaryCode}
result`;
}
export function repeatWrapper(code, years) {
  return `local({
    .student <- new.env(parent=globalenv())
    .out <- capture.output(eval(parse(text=${JSON.stringify(code)}), envir=.student))
    if (!exists("annual_costs",.student,inherits=FALSE)) stop("Create annual_costs in your code.")
    if (!exists("expected_annual_cost",.student,inherits=FALSE)) stop("Create expected_annual_cost in your second block.")
    .a <- .student$annual_costs
    .m <- .student$expected_annual_cost
    if (!is.numeric(.a) || length(.a) != ${years}) stop("annual_costs needs one numeric slot per simulated year. Did you overwrite the vector?")
    if (!is.numeric(.m) || length(.m) != 1) stop("expected_annual_cost must be a single number.")
    # Independent reference recurrence on the same seeded arrival paths.
    set.seed(1)
    .reference <- numeric(${years})
    for (.y in seq_len(${years})) {
      .arrivals <- sample(0:5,365,replace=TRUE,prob=c(.3,.3,.2,.1,.05,.05))
      .waiting <- 0
      .total <- 0
      for (.arr in .arrivals) { .waiting <- max(0,.waiting+.arr-2); .total <- .total+.waiting*10000 }
      .reference[.y] <- .total
    }
    .last <- .student$result
    .rows <- apply(.last,1,function(row) paste(row,collapse="\\t"))
    paste(c("REPEAT_V1",paste(.a,collapse="\\t"),as.character(.m),paste(.reference,collapse="\\t"),
      "LAST_YEAR",.rows,"END_ROWS"),collapse="\\n")
  })`;
}
export function parseRepeated(raw, years) {
  const l=raw.split('\n');if(l[0]!=='REPEAT_V1')throw new Error('R returned an unexpected result.');
  const costs=l[1].split('\t').map(x=>x==='NA'?null:Number(x));
  const mean=l[2]==='NA'?null:Number(l[2]);
  const reference=l[3].split('\t').map(Number);
  const end=l.indexOf('END_ROWS');
  if(costs.length!==years||reference.length!==years||l[4]!=='LAST_YEAR'||end<5)throw new Error('Keep one result per year and a daily result table.');
  const rows=parseTrace(l.slice(5,end).join('\n'));
  let issue=null;
  const blank=costs.findIndex(x=>x===null||!Number.isFinite(x));
  const wrong=costs.findIndex((x,i)=>x!==null&&Math.abs(x-reference[i])>.01);
  const expected=reference.reduce((a,b)=>a+b,0)/reference.length;
  if(blank>=0)issue={part:'store',message:`Year ${blank+1} has no saved total. The assignment belongs inside the outer loop, and its destination needs [year].`};
  else if(wrong>=0)issue={part:'store',message:`Year ${wrong+1} has ${costs[wrong].toLocaleString()} in its slot. Add all 365 daily costs to get that year's total; averaging days gives a daily cost.`};
  else if(mean===null||!Number.isFinite(mean)||Math.abs(mean-expected)>.01)issue={part:'summary',message:'Each slot is now a whole year. Average those annual totals to estimate expected annual delay cost.'};
  return {costs,mean,reference,rows,issue,expected};
}
