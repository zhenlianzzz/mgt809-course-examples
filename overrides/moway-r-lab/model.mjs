export const COLUMNS = ['day', 'arrivals', 'previous', 'charged', 'backlog', 'cost'];
export const FIXED_ARRIVALS = [3, 0, 4, 1, 5, 0, 2, 4, 1, 3];

function script({ broken = false, random = false } = {}) {
  return `# MoWay / Night Shift
# One unit = 10 cars. One dock charges 1 unit/night.
num_docks <- 2
daily_cost <- 10000
initial_backlog <- 0

${random ? '# Same seed = same arrivals on each run.\nset.seed(1)\narrivals <- sample(0:5, 30, replace = TRUE,\n                   prob = c(.3, .3, .2, .1, .05, .05))' : '# A repeatable ten-night experiment.\narrivals <- c(3, 0, 4, 1, 5, 0, 2, 4, 1, 3)'}
n_days <- length(arrivals)

result <- data.frame(
  day = seq_len(n_days), arrivals = arrivals,
  previous = 0, charged = 0, backlog = 0, cost = 0
)

for (day in seq_len(n_days)) {
${broken ? '  # Something is wrong with the starting queue.\n  previous <- 0' : '  if (day == 1) {\n    previous <- initial_backlog\n  } else {\n    previous <- result$backlog[day - 1]\n  }'}

  result$previous[day] <- previous
  result$charged[day] <- min(num_docks,
                            previous + arrivals[day])
  result$backlog[day] <- previous + arrivals[day] -
                          result$charged[day]
  result$cost[day] <- result$backlog[day] * daily_cost
}

# This table drives the animation.
result
`;
}
export const MISSIONS = {
  explore: { title: 'Explore the hub', code: script(), description: 'Run the working model, then change the number of docks. Watch your R code decide which cars charge and which wait.', hint: 'Try num_docks <- 3. Keep the arrivals unchanged so the comparison is fair.' },
  repair: { title: 'Find the missing cars', code: script({broken:true}), description: 'The simulator loses cars overnight. Run the broken model, find the first bad night, and repair the code so every car is accounted for.', hint: 'On night 1, previous should equal initial_backlog. On later nights, it should read the previous row: result$backlog[day - 1].' },
  random: { title: 'A month of surprises', code: script({random:true}), description: 'R samples 30 nights of demand. Test different dock counts, replay a busy night, and see how the overnight queue builds and clears.', hint: 'Keep set.seed(1) while comparing docks. Change the seed when you want a fresh month of demand.' }
};

// Execute the student's actual script in a fresh R environment. Base R only.
// A narrow text boundary transports computed rows; no R calculation is replaced in JS.
export function buildRWrapper(code) {
  return `local({
    .moway_env <- new.env(parent = globalenv())
    .moway_output <- capture.output(eval(parse(text = ${JSON.stringify(code)}), envir = .moway_env))
    .moway_get <- function(name) {
      if (!exists(name, envir = .moway_env, inherits = FALSE)) stop(paste("Missing", name, "in your script."))
      get(name, envir = .moway_env, inherits = FALSE)
    }
    .moway_result <- .moway_get("result")
    if (!is.data.frame(.moway_result)) stop("result must be a data.frame.")
    .moway_columns <- c("day", "arrivals", "previous", "charged", "backlog", "cost")
    if (!all(.moway_columns %in% names(.moway_result))) stop("result needs columns: day, arrivals, previous, charged, backlog, cost.")
    if (nrow(.moway_result) < 1 || nrow(.moway_result) > 365) stop("Please return between 1 and 365 nights for this prototype.")
    if (!all(vapply(.moway_result[.moway_columns], is.numeric, logical(1)))) stop("All result columns must be numeric.")
    .moway_config <- lapply(c("num_docks", "daily_cost", "initial_backlog"), .moway_get)
    if (!all(vapply(.moway_config, function(x) is.numeric(x) && length(x) == 1 && is.finite(x), logical(1)))) stop("num_docks, daily_cost, and initial_backlog must each be one finite number.")
    .moway_rows <- apply(.moway_result[.moway_columns], 1, function(row) paste(row, collapse = "\\t"))
    paste(c("MOWAY_V1", paste(unlist(.moway_config), collapse = "\\t"), .moway_rows,
            "MOWAY_CONSOLE", head(.moway_output, 300)), collapse = "\\n")
  })`;
}

export function decodeResult(raw) {
  const lines = raw.split('\n');
  if (lines[0] !== 'MOWAY_V1') throw new Error('R did not return a simulation table. Keep result as the final data frame.');
  const marker = lines.indexOf('MOWAY_CONSOLE');
  if(marker < 3) throw new Error('R returned an incomplete table.');
  const config = lines[1].split('\t').map(Number);
  if(config.length !== 3) throw new Error('R returned invalid settings.');
  const rows = lines.slice(2, marker).map(line => {
    const values = line.split('\t').map(Number);
    if (values.length !== COLUMNS.length) throw new Error('Each result row must have all six columns.');
    return Object.fromEntries(COLUMNS.map((col,i) => [col,values[i]]));
  });
  return { config: { docks:config[0], dailyCost:config[1], initial:config[2] }, rows, console:lines.slice(marker+1).join('\n') };
}

export function validateResult({config, rows}) {
  if (!Number.isInteger(config.docks) || config.docks < 1 || config.docks > 6) throw new Error('For this prototype, set num_docks to a whole number from 1 to 6.');
  if (!Number.isFinite(config.dailyCost) || config.dailyCost < 0 || config.dailyCost > 1000000) throw new Error('Set daily_cost between 0 and 1,000,000 dollars per unit-night.');
  if (!Number.isInteger(config.initial) || config.initial < 0 || config.initial > 100) throw new Error('Set initial_backlog to a whole number from 0 to 100.');
  if (!rows.length || rows.length > 365) throw new Error('Return between 1 and 365 nights.');
  const issues = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const fail = (message, field) => issues.push({ index:i, day:i+1, message, field });
    if (COLUMNS.some(c => !Number.isFinite(r[c]))) { fail('This row contains a missing or non-finite value. Inspect the R results before continuing.', 'value'); continue; }
    if (r.day !== i+1) { fail('The day column must count consecutive nights from 1.', 'day'); continue; }
    if (['arrivals','previous','charged','backlog'].some(c=>!Number.isInteger(r[c])||r[c]<0)) { fail('Cars cannot be negative or fractional. Check the counts in this row.', 'counts'); continue; }
    if (r.arrivals > 100 || r.backlog > 10000) { fail('This run exceeds the prototype’s display limit (100 arrivals per night; 10,000 waiting units).', 'limit'); continue; }
    const expectedPrevious = i === 0 ? config.initial : rows[i-1].backlog;
    if (r.previous !== expectedPrevious) { fail(`Night ${i+1} starts with ${r.previous} waiting unit${r.previous===1?'':'s'}, but ${expectedPrevious} should carry over${i===0?' from initial_backlog':' from the previous night'}. ${r.previous < expectedPrevious ? 'The missing cars still need to charge.' : 'The code has created extra cars.'}`, 'previous'); continue; }
    if (r.charged > config.docks) { fail(`Your code charged ${r.charged} units with only ${config.docks} docks. One dock can charge one unit per night.`, 'charged'); continue; }
    if (r.charged > r.previous+r.arrivals) { fail('Your code charged more units than were available. Count waiting cars plus new arrivals.', 'charged'); continue; }
    if (r.backlog !== r.previous+r.arrivals-r.charged) { fail('Some cars are missing or counted twice. Starting queue + arrivals must equal charged + ending queue.', 'backlog'); continue; }
    if (r.charged !== Math.min(config.docks, r.previous+r.arrivals)) { fail('A dock was left idle while cars were waiting. This mission requires every available dock to work.', 'charged'); continue; }
    if (Math.abs(r.cost-r.backlog*config.dailyCost) > .01) { fail(`Delay cost should be ${r.backlog} waiting units × $${config.dailyCost.toLocaleString()} for this night.`, 'cost'); }
  }
  return issues;
}

export function money(n) { return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n); }
export function escapeHTML(s) { return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
