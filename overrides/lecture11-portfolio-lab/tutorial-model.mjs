import { LESSONS } from './lessons.mjs';
export { LESSONS };
export const STORAGE_KEY = 'mgt809-lecture11-r-exercises-v2';
export const SEED_REVISION = 1;

export function restoreDrafts(raw) {
  const result = { active: LESSONS[0].id, drafts: {} };
  let saved;
  try { saved = JSON.parse(raw); } catch { return result; }
  if (!saved || typeof saved !== 'object') return result;
  if (LESSONS.some(item => item.id === saved.active)) result.active = saved.active;
  for (const item of LESSONS) {
    const code = saved.drafts?.[item.id];
    if (typeof code === 'string' && code.length <= 50000) {
      // Update seed lines once, preserving the rest of each saved exercise.
      result.drafts[item.id] = saved.seedRevision === SEED_REVISION ? code
        : code.replace(/^([ \t]*set\.seed\([ \t]*)\d+([ \t]*\)[ \t]*(?:#.*)?)$/gm, '$11$2');
    }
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
  if (!exists(".lecture11_tutorial", envir = globalenv(), inherits = FALSE)) {
    assign(".lecture11_tutorial", new.env(parent = globalenv()), envir = globalenv())
  }
  .student <- get(".lecture11_tutorial", envir = globalenv(), inherits = FALSE)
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
