import { KEY, LEGACY_KEY, ARRIVALS, COLUMNS, freshSheet, restoreSheet, migrateLegacySheet, visibleColumns, checkExamples, sequenceIssue } from './framework-model.mjs';

const $ = id => document.getElementById(id);
function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
let state, storageAvailable = true, hadDraft = false, importedDraft = false;
try {
  const raw = localStorage.getItem(KEY);
  const legacy = raw === null ? localStorage.getItem(LEGACY_KEY) : null;
  hadDraft = Boolean(raw || legacy);
  importedDraft = legacy !== null;
  state = importedDraft ? migrateLegacySheet(legacy) : restoreSheet(raw);
} catch { state = freshSheet(); storageAvailable = false; }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageAvailable = true; }
  catch { storageAvailable = false; }
  $('sheet-save-status').textContent = storageAvailable ? 'Saved in this browser' : 'Unable to save in this browser';
  $('storage-note').hidden = storageAvailable;
}

function clearChecks() {
  $('example-feedback').replaceChildren();
  $('example-feedback').className = 'sheet-feedback';
  document.querySelectorAll('.example-input[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
}

function renderTable() {
  const columns = visibleColumns(state);
  const head = $('sheet-head'), body = $('sheet-body');
  head.replaceChildren(); body.replaceChildren();
  const letters = el('tr', null, { class: 'column-letters', 'aria-hidden': 'true' });
  for (let i = 0; i <= columns.length; i++) letters.append(el('th', String.fromCharCode(65 + i)));
  const headers = el('tr');
  const clock = el('th', null, { scope: 'col', class: 'day-column' });
  clock.append(el('strong', 'day'), el('span', 'the clock', { class: 'column-unit' }));
  headers.append(clock);
  for (const column of columns) {
    const th = el('th', null, { scope: 'col', class: `column-${column.id}` });
    th.append(el('strong', column.variable), el('span', column.unit, { class: 'column-unit' }));
    headers.append(th);
  }
  head.append(letters, headers);
  for (const period of state.laterRules ? ['first', 'later'] : ['first']) {
    const rules = el('tr', null, { class: `relationship-row ${period}-rule` });
    const label = el('th', null, { scope: 'row' });
    const isFirst = period === 'first';
    label.append(el('strong', isFirst ? 'Day 1 rule' : 'Day i, i from 2-365'), el('span', isFirst ? 'Starts empty' : 'Read yesterday’s remaining', { class: 'row-note' }));
    rules.append(label);
    for (const column of columns) {
      const cell = el('td', null, { class: `column-${column.id}` });
      const textarea = el('textarea', null, { id: `rule-${period}-${column.id}`, rows: '4', maxlength: '500', placeholder: column.prompts[period], 'aria-label': `${isFirst ? 'Day 1' : 'Day i, i from 2-365'} ${column.label.toLowerCase()} relationship`, spellcheck: 'false' });
      textarea.value = state.relationships[period][column.id];
      textarea.addEventListener('input', () => { state.relationships[period][column.id] = textarea.value; save(); });
      cell.append(textarea); rules.append(cell);
    }
    body.append(rules);
  }
  ARRIVALS.forEach((arrival, index) => {
    const row = el('tr', null, { class: 'example-row' });
    const day = el('th', null, { scope: 'row' });
    day.append(el('strong', `Day ${index + 1}`));
    if (index === 0) day.append(el('span', 'Starts empty', { class: 'row-note' }));
    row.append(day);
    for (const column of columns) {
      const cell = el('td', null, { class: `column-${column.id}` });
      if (column.id === 'arrivals') cell.append(el('span', String(arrival), { class: 'given-value' }));
      else {
        const input = el('input', null, { id: `day-${index + 1}-${column.id}`, class: 'example-input', type: 'text', inputmode: 'numeric', maxlength: '32', autocomplete: 'off', 'aria-label': `Day ${index + 1} ${column.label.toLowerCase()}`, placeholder: column.id === 'cost' ? '$ …' : '…' });
        input.value = state.rows[index][column.id];
        input.addEventListener('input', () => { state.rows[index][column.id] = input.value; clearChecks(); save(); });
        cell.append(input);
      }
      row.append(cell);
    }
    body.append(row);
  });
  const middle = el('tr', null, { class: 'continuation-row' });
  middle.append(el('th', 'Days 4–364', { scope: 'row' }));
  middle.append(el('td', 'Repeat the Day 2 onward relationships, reading the previous day’s remaining each time.', { colspan: String(columns.length) }));
  body.append(middle);
  const last = el('tr', null, { class: 'last-day' });
  last.append(el('th', 'Day 365', { scope: 'row' }));
  columns.forEach(() => last.append(el('td', '…', { 'aria-label': 'Not simulated yet' })));
  body.append(last);
  $('planning-table').style.setProperty('--data-columns', columns.length);
  $('cost-note').hidden = !state.cost;
  $('check-note').textContent = 'Checks the numbers in the three example rows. Discuss your written relationships together.';
  clearChecks();
}

function renderSequence() {
  $('sequence-list').replaceChildren(...state.order.map((id, index) => {
    const column = COLUMNS.find(c => c.id === id);
    const item = el('li', null, { class: 'sequence-item' });
    const label = el('span', column.label, { class: 'operation-name' });
    const actions = el('div', null, { class: 'sequence-moves' });
    for (const [delta, text] of [[-1, 'Earlier'], [1, 'Later']]) {
      const button = el('button', text, { type: 'button', 'aria-label': `Move ${column.label.toLowerCase()} ${text.toLowerCase()}`, 'data-operation': id, 'data-delta': String(delta) });
      button.disabled = index + delta < 0 || index + delta >= state.order.length;
      button.addEventListener('click', () => {
        [state.order[index], state.order[index + delta]] = [state.order[index + delta], state.order[index]];
        save(); renderSequence(); $('sequence-feedback').textContent = '';
        const moved = document.querySelector(`[data-operation="${id}"][data-delta="${delta}"]`);
        const focusTarget = moved.disabled ? moved.parentElement.querySelector('button:not(:disabled)') : moved;
        focusTarget?.focus({ preventScroll: true });
      });
      actions.append(button);
    }
    item.append(label, actions); return item;
  }));
}

$('check-examples').addEventListener('click', () => {
  clearChecks();
  const result = checkExamples(state), feedback = $('example-feedback');
  if (result.errors.length) {
    feedback.classList.add('notice');
    const first = result.errors[0], name = COLUMNS.find(c => c.id === first.id).label;
    feedback.append(el('strong', `Revisit Day ${first.day}: ${name.toLowerCase()}`), el('p', first.message), el('p', `${result.errors.length} of ${result.checked} number cells still need attention. Highlighted cells are blank or do not match the case.`));
    for (const error of result.errors) $(`day-${error.day}-${error.id}`).setAttribute('aria-invalid', 'true');
  } else {
    feedback.classList.add('success');
    feedback.append(el('strong', 'Your three days connect correctly.'), el('p', `The remaining groups are 1, 2, and 0. Day 1 starts empty; later days use the previous day’s remaining groups.${state.cost ? ' The three mornings incur $30,000 in total delay cost.' : ' Add delay cost when you are ready to track the cost.'}`), el('p', 'This checks your example numbers. Your written relationships are notes to discuss and translate into R.'));
  }
});

$('check-sequence').addEventListener('click', () => {
  const issue = sequenceIssue(state.order);
  $('sequence-feedback').textContent = issue || 'Arrival, charged, remaining, then delay cost. From Day 2 onward, the charging calculation also reads the previous day’s remaining.';
});
for (const flag of ['laterRules', 'cost']) {
  const control = $({laterRules:'add-later-rules', cost:'add-cost'}[flag]);
  control.checked = state[flag];
  control.addEventListener('change', () => {
    state[flag] = control.checked; save(); renderTable();
    $('sheet-change-status').textContent = `${flag === 'laterRules' ? 'Day i relationship row (i from 2-365)' : 'Delay cost column'} ${state[flag] ? 'added' : 'hidden'}. Hidden entries are kept.`;
  });
}
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => $(button.dataset.close).close());
$('open-help').addEventListener('click', () => $('help-dialog').showModal());
$('open-restart').addEventListener('click', () => $('restart-dialog').showModal());
$('confirm-restart').addEventListener('click', () => {
  state = freshSheet();
  for (const id of ['add-later-rules', 'add-cost']) $(id).checked = false;
  for (const details of document.querySelectorAll('details')) details.open = false;
  $('sequence-feedback').textContent = ''; $('sheet-change-status').textContent = 'Worksheet cleared.'; $('imported-notes').hidden = true;
  save(); renderTable(); renderSequence(); $('restart-dialog').close(); $('sheet-title').focus();
});

for (const column of COLUMNS) {
  const definition = el('dd');
  if (column.answers.first === column.answers.later) definition.append(el('p', `Every day: ${column.answers.first}`));
  else for (const period of ['first', 'later']) {
    const rule = el('p');
    rule.append(el('strong', period === 'first' ? 'Day 1: ' : 'Day i, i from 2-365: '), document.createTextNode(column.answers[period]));
    definition.append(rule);
  }
  $('reference-relationships').append(el('dt', column.variable), definition);
}
renderTable(); renderSequence();
$('imported-notes').hidden = !importedDraft || !Object.values(state.relationships.later).some(text => text.trim());
if (importedDraft) save();
$('sheet-save-status').textContent = storageAvailable ? (hadDraft ? 'Draft restored in this browser' : 'Saves as you type') : 'Unable to save in this browser';
$('storage-note').hidden = storageAvailable;
