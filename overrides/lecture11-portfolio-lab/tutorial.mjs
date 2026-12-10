import { REngine } from './r-engine.mjs';
import { SolverPanel } from './solver-ui.mjs';
import { LESSONS, STORAGE_KEY, SEED_REVISION, restoreDrafts, getRunTarget, consoleProgram, parseConsole } from './tutorial-model.mjs';

const $ = id => document.getElementById(id);
let stored = null;
try { stored = localStorage.getItem(STORAGE_KEY); } catch {}
const state = { ...restoreDrafts(stored), outputs: {}, busy: false, runningCode: false, storageOK: true };
let engineState = 'loading';
let solver = null;
const lesson = () => LESSONS.find(item => item.id === state.active);
const draft = item => state.drafts[item.id] ?? item.code;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ active: state.active, drafts: state.drafts, seedRevision: SEED_REVISION }));
    state.storageOK = true;
  } catch { state.storageOK = false; }
  $('draft-status').textContent = state.storageOK ? 'Edits saved in this browser' : 'Copy your code before leaving; browser storage is unavailable.';
}
function editorHeight() {
  const count = $('r-code').value.split('\n').length;
  $('r-code').rows = Math.min(32, Math.max(9, count + 1));
}
function controls() {
  $('run-code').disabled = state.busy || !engine.ready;
  $('run-code').textContent = state.runningCode && state.runAll ? 'Running…' : 'Run all';
  $('run-selection').disabled = state.busy || !engine.ready;
  $('run-selection').textContent = state.runningCode && !state.runAll ? 'Running…'
    : $('r-code').selectionEnd > $('r-code').selectionStart ? 'Run selection' : 'Run line';
  $('clear-r').disabled = state.busy || !engine.ready;
  $('r-code').readOnly = state.busy;
  $('reset-example').disabled = state.busy;
  $('download-current').disabled = state.busy;
  $('retry-r').hidden = engineState !== 'error';
  $('stop-r').hidden = !state.runningCode;
  document.querySelectorAll('[data-lesson]').forEach(button => { button.disabled = state.busy; });
  const index = LESSONS.findIndex(item => item.id === state.active);
  $('previous-lesson').disabled = state.busy || index === 0;
  $('next-lesson').disabled = state.busy || index === LESSONS.length - 1;
  $('next-lesson').hidden = index === LESSONS.length - 1;
  $('finish-link').hidden = index !== LESSONS.length - 1;
  solver?.updateControls();
}
function showOutput() {
  const output = state.outputs[state.active];
  $('output').textContent = output?.text ?? 'Run your code to see its output here.';
  $('output').classList.toggle('output-error', output?.status === 'error');
  $('output-state').className = 'output-state ' + (output?.status ?? '');
  if (!output) $('output-state').textContent = 'Not run yet';
  else $('output-state').textContent = output.scope + ' · ' + (output.status === 'error' ? 'R error' : 'Finished')
    + (output.code !== $('r-code').value ? ' · Code edited since run' : ' · ' + output.seconds.toFixed(2) + ' s');
}
function selectLesson(id, moveFocus = false) {
  if (state.busy || !LESSONS.some(item => item.id === id)) return;
  state.active = id;
  const item = lesson();
  const index = LESSONS.indexOf(item);
  $('lesson-position').textContent = 'EXERCISE ' + (index + 1) + ' OF ' + LESSONS.length;
  $('lesson-title').textContent = item.title;
  $('lesson-introduction').textContent = item.introduction;
  $('lesson-explanation').innerHTML = item.explanation;
  $('lesson-note').innerHTML = item.note;
  $('lesson-task').textContent = item.task;
  $('hint-copy').innerHTML = item.hint || '';
  $('lesson-hint').hidden = !item.hint;
  $('lesson-hint').open = false;
  $('math-copy').innerHTML = item.math || '';
  $('lesson-math').hidden = !item.math;
  $('lesson-math').open = false;
  $('try-copy').textContent = item.tryIt;
  $('example-label').textContent = item.kind === 'live'
    ? 'Live walkthrough · write your code here'
    : item.id === 'validate' ? 'Ready to run with your chosen weights'
    : item.id === 'correlated' ? 'Write the missing steps' : 'Fill in the TODOs';
  $('practice-note').hidden = item.id !== 'correlated';
  $('solver-panel').hidden = item.id !== 'presampling';
  $('validation-context').hidden = item.id !== 'validate';
  document.querySelector('.lesson').classList.toggle('lesson-live', item.kind === 'live');
  $('try-copy').parentElement.hidden = !item.tryIt;
  $('lesson-note').hidden = !item.note;
  $('reset-title').textContent = item.kind === 'live' ? 'Clear this editor?' : 'Restore this starter code?';
  $('confirm-reset').textContent = item.kind === 'live' ? 'Clear editor' : 'Restore starter';
  $('r-code').value = draft(item);
  $('r-code').setSelectionRange(0, 0);
  $('r-code').setAttribute('aria-label', item.title + ' R code');
  $('r-code').scrollTop = 0;
  editorHeight();
  document.querySelectorAll('[data-lesson]').forEach(button => {
    if (button.dataset.lesson === id) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  showOutput(); save(); controls();
  if (moveFocus) {
    $('lesson-title').focus({ preventScroll: true });
    $('lesson-title').scrollIntoView({ block: 'start', behavior: 'auto' });
  }
}
const engine = new REngine((kind, label, error) => {
  engineState = kind;
  if (kind === 'stopped') {
    state.outputs = {};
    solver?.onSessionClear();
    $('session-note').textContent = 'R variables cleared. Your code is kept.';
    showOutput();
  }
  $('engine-status').textContent = label;
  $('engine-status').className = 'engine-status ' + kind;
  $('engine-help').textContent = kind === 'error'
    ? 'R could not start. Retry R, or download the exercises below and use RStudio. ' + (error?.message || '')
    : kind === 'loading' ? 'Loading R and MASS. No exercise runs until you press Run.' : '';
  $('engine-help').hidden = !['error', 'loading'].includes(kind);
  controls();
});
async function run(all = false, fromKeyboard = false) {
  if (state.busy || !engine.ready) return;
  const id = state.active;
  const editor = $('r-code');
  const code = editor.value;
  const target = getRunTarget(code, editor.selectionStart, editor.selectionEnd, all);
  if (id === 'validate' && !solver.transferred) {
    state.outputs[id] = { status: 'error', text: 'First solve in Exercise 3 and select “Use result in R”. This supplies the current decision and model inputs.', code, scope: target.label, seconds: 0 };
    showOutput(); return;
  }
  if (!target.code.trim()) {
    if (fromKeyboard && target.next !== null) editor.setSelectionRange(target.next, target.next);
    $('run-announcement').textContent = 'Choose a line with code, or select the code to run.';
    return;
  }
  const start = performance.now();
  if (id !== 'validate') solver.onSessionClear();
  if (id === 'presampling') solver.onPresamplingRun();
  state.busy = true; state.runningCode = true; state.runAll = all;
  $('output-state').textContent = 'Running…';
  $('output-state').className = 'output-state';
  $('run-announcement').textContent = 'Running ' + target.label.toLowerCase() + ' in R.';
  controls();
  try {
    const result = parseConsole(await engine.evaluate(consoleProgram(target.code)));
    state.outputs[id] = { ...result, code, scope: target.label, seconds: (performance.now() - start) / 1000 };
    $('session-note').textContent = 'Variables stay across exercises until you clear R, stop R, or reload.';
    if (fromKeyboard && !all && target.next !== null && result.status === 'success') {
      editor.setSelectionRange(target.next, target.next);
    }
  } catch (error) {
    const message = String(error?.message || error);
    state.outputs[id] = { status: 'error', text: message + (message.includes('R was stopped') ? ' R variables were cleared.' : ''), code, scope: target.label, seconds: (performance.now() - start) / 1000 };
  } finally {
    state.busy = false; state.runningCode = false;
    showOutput(); controls();
    $('run-announcement').textContent = state.outputs[id].status === 'error' ? 'R reported an error. Read the output below.' : 'R finished. The output is ready.';
    if (fromKeyboard) editor.focus({ preventScroll: true });
    else $('output-section').scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
}

solver = new SolverPanel({
  engine,
  isBusy: () => state.busy,
  setBusy: busy => { state.busy = busy; controls(); },
  onInvalidate: () => {
    delete state.outputs.validate;
    if (state.active === 'validate') showOutput();
  },
  onTransfer: () => {
    delete state.outputs.validate;
    selectLesson('validate', true);
  }
});
solver.updateValidationNote();

for (const [index, item] of LESSONS.entries()) {
  const button = document.createElement('button');
  button.type = 'button'; button.dataset.lesson = item.id;
  const number = document.createElement('span'); number.className = 'module-number'; number.textContent = String(index + 1);
  const copy = document.createElement('span');
  const title = document.createElement('strong'); title.textContent = item.title;
  const topic = document.createElement('small'); topic.textContent = item.topic;
  copy.append(title, topic); button.append(number, copy);
  button.addEventListener('click', () => selectLesson(item.id, true));
  $('module-list').append(button);
}
$('r-code').addEventListener('input', () => {
  state.drafts[state.active] = $('r-code').value;
  save(); editorHeight(); showOutput(); controls();
});
for (const event of ['select', 'keyup', 'pointerup']) $('r-code').addEventListener(event, controls);
document.addEventListener('selectionchange', () => { if (document.activeElement === $('r-code')) controls(); });
$('r-code').addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); run(event.shiftKey, true); }
});
$('run-code').addEventListener('click', () => run(true));
$('run-selection').addEventListener('click', () => run());
$('clear-r').addEventListener('click', () => engine.stop());
$('retry-r').addEventListener('click', () => engine.init());
$('stop-r').addEventListener('click', () => engine.stop());
$('previous-lesson').addEventListener('click', () => { const index = LESSONS.indexOf(lesson()); if (index > 0) selectLesson(LESSONS[index - 1].id, true); });
$('next-lesson').addEventListener('click', () => { const index = LESSONS.indexOf(lesson()); if (index < LESSONS.length - 1) selectLesson(LESSONS[index + 1].id, true); });
$('reset-example').addEventListener('click', () => {
  if ($('r-code').value === lesson().code) return;
  $('reset-dialog').showModal();
});
$('cancel-reset').addEventListener('click', () => $('reset-dialog').close());
$('confirm-reset').addEventListener('click', () => {
  delete state.drafts[state.active]; delete state.outputs[state.active];
  $('reset-dialog').close(); selectLesson(state.active);
  $('r-code').focus();
});
$('download-current').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([$('r-code').value + '\n'], {type:'text/plain'}));
  const link = document.createElement('a');
  link.href = url; link.download = 'lecture11-' + state.active + '.R';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
selectLesson(state.active);
engine.init();
