export const STORAGE_KEY = 'moway-r-tutorial-v1';

const PARAMETERS = `capacity <- 2
delay_rate <- 10000`;
const MEMORY = `charged <- rep(0, n_days)
remaining <- rep(0, n_days)
delay_cost <- rep(0, n_days)`;
const TABLE = `daily <- data.frame(
  day = 1:n_days,
  arrival, charged, remaining, delay_cost
)`;
const DRAW = `arrival <- sample(
  0:5, size = n_days, replace = TRUE,
  prob = c(0.30, 0.30, 0.20, 0.10, 0.05, 0.05)
)`;

export const LESSONS = [
  {
    id: 'draw', title: 'Draw arrivals', topic: 'sample()',
    introduction: 'Use the probabilities from the data page to generate possible arrival counts. Arrival counts are measured in groups of ten cars.',
    explanation: '<code>sample()</code> draws from <code>0:5</code>. <code>prob</code> gives their probabilities, and <code>replace = TRUE</code> lets the same value appear again.',
    note: '<code>set.seed(1)</code> makes the example repeatable. Change the seed to get a different sequence.',
    tryIt: 'Change size from 10 to 20. Run the code again and count the results.',
    code: `set.seed(1)

arrival <- sample(
  0:5, size = 10, replace = TRUE,
  prob = c(0.30, 0.30, 0.20, 0.10, 0.05, 0.05)
)

arrival`
  },
  {
    id: 'table', title: 'Create the daily table', topic: 'Vectors and data.frame()',
    introduction: 'Give each day a place to store its arrivals, charging, remaining queue, and delay cost—the same columns as your planning worksheet.',
    explanation: 'The arrival vector is provided as an example. Fill the TODOs to create the other vectors and combine them with the day numbers using <code>data.frame()</code>. Start each vector with zeros.',
    note: 'Once the TODOs are complete, head(daily, 5) should show five rows of the 365-day table. These zeros are starting values; no days have been simulated yet.',
    tryIt: 'After filling the gaps, change n_days to 10. Can you display the entire table?',
    code: `n_days <- 365

arrival <- rep(0, n_days)
# TODO: Create charged, remaining, delay_cost.
# Start each vector with zeros.
# How many values does each vector need?

# TODO: Create a data frame named daily.
# Include day numbers 1 to n_days, then
# the four vectors.

head(daily, 5)`
  },
  {
    id: 'days', title: 'Simulate one year (one trial)', topic: 'Day 1 and the daily loop',
    introduction: 'Draw arrivals for 365 days, then follow the queue through that entire year. This is one simulation trial, producing one annual delay cost.',
    explanation: 'Day 1 starts with an empty queue. Fill its three TODOs using <code>[1]</code>, then complete the loop for Days 2–365 using <code>i</code>. Later days must account for groups still waiting from yesterday. <code>min()</code> can help limit charging.',
    note: 'One trial is one simulated year of 365 days. Once all TODOs are filled, display the first ten days and one annual total. Untouched zeros are starting values, not completed results.',
    tryIt: 'After completing the trial, change set.seed(1) to set.seed(2). Compare the arrivals and annual cost for another possible year. Keep n_days at 365.',
    code: `set.seed(1)
${PARAMETERS}
n_days <- 365

# Draw the arrivals for this one simulated year
${DRAW}
${MEMORY}

# Day 1: the queue starts empty
# TODO: Set charged[1].
# How many groups can be charged tonight?

# TODO: Set remaining[1].
# How many groups are still waiting?

# TODO: Set delay_cost[1].
# What does that waiting queue cost?

# Days 2 to 365: yesterday's queue carries on
for (i in 2:n_days) {
  # TODO: Set charged[i].
  # Include yesterday's queue; respect capacity.

  # TODO: Set remaining[i] after charging.

  delay_cost[i] <- remaining[i] * delay_rate
}

${TABLE}

head(daily, 10)
# TODO: Print the year's total delay cost.
# This is the result of one simulation trial.`
  },
  {
    id: 'years', title: 'Repeat whole years', topic: 'Many trials and nested loops',
    introduction: 'Repeat the entire 365-day trial sim_length times. Each trial is another possible year, with fresh arrivals and an empty starting queue. Use the annual results to estimate the average annual delay cost.',
    explanation: 'Copy the arrival draw and the rest of your completed one-year code into the empty loop. The outer loop uses <code>j</code> for the year; the inner loop uses <code>i</code> for the day. Keep <code>set.seed(1)</code> above the outer loop.',
    note: 'sim_length counts trials (simulated years); n_days stays at 365 days per trial. Save each year’s cost in annual_cost inside the outer loop, then calculate the overall average after it. Complete the loop and TODOs before interpreting the results.',
    tryIt: 'After completing the annual calculations, change sim_length from 10 to 50. Which vector needs more space, and which vectors should keep their original length?',
    code: `set.seed(1)
${PARAMETERS}
n_days <- 365
sim_length <- 10
# TODO: Create a zero-filled annual_cost vector.
# How many years will you store?

for (j in 1:sim_length) {

}

annual_cost
# TODO: Print the average annual delay cost.`
  }
];

export function restoreDrafts(raw) {
  const result = { active: LESSONS[0].id, drafts: {} };
  let saved;
  try { saved = JSON.parse(raw); } catch { return result; }
  if (!saved || typeof saved !== 'object') return result;
  const active = saved.active === 'first' ? 'days' : saved.active;
  if (LESSONS.some(item => item.id === active)) result.active = active;
  // Retain an edited former Day 1 exercise for optional reference; never run
  // that three-day program as the new year-long starter or overwrite a draft.
  for (const id of [...LESSONS.map(item => item.id), 'first']) {
    const code = saved.drafts?.[id];
    if (typeof code === 'string' && code.length <= 50000) result.drafts[id] = code;
  }
  return result;
}

// A selection is sent exactly as highlighted; otherwise use the cursor's line.
export function getRunTarget(code, start, end, all = false) {
  if (all) return { code, label: 'All code', selected: false, next: null };
  const selected = end > start;
  const from = selected ? start : code.slice(0, start).lastIndexOf('\n') + 1;
  const newline = code.indexOf('\n', start);
  const to = selected ? end : newline < 0 ? code.length : newline;
  const first = code.slice(0, from).split('\n').length;
  const last = code.slice(0, Math.max(from, to - 1)).split('\n').length;
  const lines = first === last ? 'Line ' + first : 'Lines ' + first + '–' + last;
  return {
    code: code.slice(from, to), label: selected ? 'Selection · ' + lines.toLowerCase() : lines,
    selected, next: selected ? null : Math.min(code.length, to + 1)
  };
}

// Reuse one student environment across runs and modules. Keep transport helpers
// in a separate local scope so rm(list = ls()) affects only student variables.
export function consoleProgram(code) {
  if (typeof code !== 'string' || code.length > 50000) throw new Error('Keep this example under 50,000 characters.');
  return `local({
  if (!exists(".moway_tutorial", envir = globalenv(), inherits = FALSE)) {
    assign(".moway_tutorial", new.env(parent = globalenv()), envir = globalenv())
  }
  .student <- get(".moway_tutorial", envir = globalenv(), inherits = FALSE)
  .failure <- NULL
  options(width = 88, max.print = 1000)
  .printed <- capture.output(
    withCallingHandlers(
      tryCatch({
        .expressions <- parse(text = ${JSON.stringify(code)})
        for (.expression in .expressions) {
          .answer <- withVisible(eval(.expression, envir = .student))
          if (.answer$visible) print(.answer$value)
        }
      }, error = function(e) { .failure <<- conditionMessage(e) }),
      warning = function(w) {
        cat("Warning: ", conditionMessage(w), "\\n", sep = "")
        invokeRestart("muffleWarning")
      },
      message = function(m) {
        cat(conditionMessage(m))
        invokeRestart("muffleMessage")
      }
    ), type = "output"
  )
  if (!is.null(.failure)) .printed <- c(.printed, paste("Error:", .failure))
  if (length(.printed) == 0) .printed <- "Code ran successfully. No printed output."
  if (length(.printed) > 250) .printed <- c(head(.printed, 250), "[Output limited to 250 lines.]")
  paste(c(if (is.null(.failure)) "OK" else "ERROR", .printed), collapse = "\\n")
})`;
}

export function parseConsole(raw) {
  const split = raw.indexOf('\n');
  const status = raw.slice(0, split);
  if (split < 0 || !['OK', 'ERROR'].includes(status)) throw new Error('R returned an unexpected response. Try running the example again.');
  return { status: status === 'OK' ? 'success' : 'error', text: raw.slice(split + 1) };
}
