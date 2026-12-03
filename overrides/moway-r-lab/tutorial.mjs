import { REngine } from './r-engine.mjs';
import { LESSONS, STORAGE_KEY, restoreDrafts, getRunTarget, consoleProgram, parseConsole } from './tutorial-model.mjs';

const $ = id => document.getElementById(id);
let stored = null;
try { stored = localStorage.getItem(STORAGE_KEY); } catch {}
const state = { ...restoreDrafts(stored), outputs: {}, busy: false, storageOK: true };
let engineState = 'loading';
const lesson = () => LESSONS.find(item => item.id === state.active);
const draft = item => state.drafts[item.id] ?? item.code;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ active: state.active, drafts: state.drafts }));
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
  $('run-code').textContent = state.busy && state.runAll ? 'Running…' : 'Run all';
  $('run-selection').disabled = state.busy || !engine.ready;
  $('run-selection').textContent = state.busy && !state.runAll ? 'Running…'
    : $('r-code').selectionEnd > $('r-code').selectionStart ? 'Run selection' : 'Run line';
  $('clear-r').disabled = state.busy || !engine.ready;
  $('r-code').readOnly = state.busy;
  $('reset-example').disabled = state.busy;
  $('retry-r').hidden = engineState !== 'error';
  $('stop-r').hidden = !state.busy;
  document.querySelectorAll('[data-lesson]').forEach(button => { button.disabled = state.busy; });
  const index = LESSONS.findIndex(item => item.id === state.active);
  $('previous-lesson').disabled = state.busy || index === 0;
  $('next-lesson').disabled = state.busy || index === LESSONS.length - 1;
  $('next-lesson').hidden = index === LESSONS.length - 1;
  $('decision-link').hidden = index !== LESSONS.length - 1;
}
function showOutput() {
  const output = state.outputs[state.active];
  $('output').textContent = output?.text ?? 'Run the example to see its output here.';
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
  $('lesson-position').textContent = 'MODULE ' + (index + 1) + ' OF ' + LESSONS.length;
  $('lesson-title').textContent = item.title;
  $('lesson-introduction').textContent = item.introduction;
  $('lesson-explanation').innerHTML = item.explanation;
  $('lesson-note').innerHTML = item.note;
  $('try-copy').textContent = item.tryIt;
  $('example-label').textContent = item.id === 'draw' ? 'Worked example' : 'Fill in the TODOs';
  $('practice-note').hidden = item.id === 'draw';
  $('initialization-discussion').hidden = item.id !== 'years';
  $('initialization-discussion').open = false;
  $('earlier-day-one').hidden = item.id !== 'days' || !state.drafts.first?.trim();
  $('earlier-day-one').open = false;
  $('earlier-day-one-code').textContent = state.drafts.first ?? '';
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
    $('session-note').textContent = 'R variables cleared. Your code is kept.';
    showOutput();
  }
  $('engine-status').textContent = label;
  $('engine-status').className = 'engine-status ' + kind;
  $('engine-help').textContent = kind === 'error'
    ? 'R could not start. Check your connection and use Retry R. ' + (error?.message || '')
    : kind === 'loading' ? 'The first visit may take a moment to load R.' : '';
  $('engine-help').hidden = !['error', 'loading'].includes(kind);
  controls();
});
async function run(all = false, fromKeyboard = false) {
  if (state.busy || !engine.ready) return;
  const id = state.active;
  const editor = $('r-code');
  const code = editor.value;
  const target = getRunTarget(code, editor.selectionStart, editor.selectionEnd, all);
  if (!target.code.trim()) {
    if (fromKeyboard && target.next !== null) editor.setSelectionRange(target.next, target.next);
    $('run-announcement').textContent = 'Choose a line with code, or select the code to run.';
    return;
  }
  const start = performance.now();
  state.busy = true; state.runAll = all;
  $('output-state').textContent = 'Running…';
  $('output-state').className = 'output-state';
  $('run-announcement').textContent = 'Running ' + target.label.toLowerCase() + ' in R.';
  controls();
  try {
    const result = parseConsole(await engine.evaluate(consoleProgram(target.code)));
    state.outputs[id] = { ...result, code, scope: target.label, seconds: (performance.now() - start) / 1000 };
    $('session-note').textContent = 'Variables stay across modules until you clear R, stop R, or reload.';
    if (fromKeyboard && !all && target.next !== null && result.status === 'success') {
      editor.setSelectionRange(target.next, target.next);
    }
  } catch (error) {
    const message = String(error?.message || error);
    state.outputs[id] = { status: 'error', text: message + (message.includes('R was stopped') ? ' R variables were cleared.' : ''), code, scope: target.label, seconds: (performance.now() - start) / 1000 };
  } finally {
    state.busy = false;
    showOutput(); controls();
    $('run-announcement').textContent = state.outputs[id].status === 'error' ? 'R reported an error. Read the output below.' : 'R finished. The output is ready.';
    if (fromKeyboard) editor.focus({ preventScroll: true });
    else $('output-section').scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
}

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
selectLesson(state.active);
engine.init();
