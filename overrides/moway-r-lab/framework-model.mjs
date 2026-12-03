export const KEY = 'moway-planning-sheet-v2';
export const LEGACY_KEY = 'moway-planning-sheet-v1';
export const GIVEN = Object.freeze({ capacity: 2, delayRate: 10000, days: 365, carsPerGroup: 10 });
export const ARRIVALS = Object.freeze([3, 3, 0]);
export const COLUMNS = [
  { id: 'arrivals', label: 'Arrival', variable: 'arrival', unit: 'groups', prompts: { first: 'Where do today’s new arrivals come from?', later: 'How do we get new arrivals each day?' }, answers: { first: 'Draw new arrivals from the case’s arrival frequencies.', later: 'Draw new arrivals from the case’s arrival frequencies.' } },
  { id: 'charged', label: 'Charged', variable: 'charged', unit: 'groups', prompts: { first: 'The hub starts empty. How many of today’s arrivals can charge?', later: 'Use yesterday’s remaining + today’s arrival. How many can charge?' }, answers: { first: 'The smaller of today’s arrival and capacity.', later: 'The smaller of (yesterday’s remaining + today’s arrival) and capacity.' } },
  { id: 'remaining', label: 'Remaining', variable: 'remaining', unit: 'groups', prompts: { first: 'What is left from today’s arrival after charging?', later: 'Include yesterday’s remaining. What is left after charging?' }, answers: { first: 'Today’s arrival − today’s charged.', later: 'Yesterday’s remaining + today’s arrival − today’s charged.' } },
  { id: 'cost', label: 'Delay cost', variable: 'delay_cost', unit: 'dollars', prompts: { first: 'Which groups incur the cost after charging?', later: 'Which groups incur the cost after charging?' }, answers: { first: 'Today’s remaining × $10,000.', later: 'Today’s remaining × $10,000.' } },
];
export const START_ORDER = ['arrivals', 'remaining', 'charged', 'cost'];
const rowFields = ['charged', 'remaining', 'cost'];

// Keep rNames in stored drafts for compatibility; headings now always use variable names.
export function freshSheet() {
  return {
    laterRules: false, cost: false, rNames: false,
    relationships: Object.fromEntries(['first', 'later'].map(period => [period, Object.fromEntries(COLUMNS.map(c => [c.id, '']))])),
    rows: ARRIVALS.map(() => Object.fromEntries(rowFields.map(id => [id, '']))),
    order: [...START_ORDER],
  };
}

export function visibleColumns(state) {
  return COLUMNS.filter(c => c.id !== 'cost' || state.cost);
}

export function restoreSheet(raw) {
  const state = freshSheet();
  let stored;
  try { stored = JSON.parse(raw); } catch { return state; }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return state;
  for (const flag of ['laterRules', 'cost', 'rNames']) state[flag] = stored[flag] === true;
  for (const period of ['first', 'later']) for (const { id } of COLUMNS) {
    if (typeof stored.relationships?.[period]?.[id] === 'string') state.relationships[period][id] = stored.relationships[period][id].slice(0, 500);
  }
  if (Array.isArray(stored.rows)) {
    state.rows.forEach((row, i) => {
      for (const id of rowFields) if (typeof stored.rows[i]?.[id] === 'string') row[id] = stored.rows[i][id].slice(0, 32);
    });
  }
  if (Array.isArray(stored.order) && stored.order.length === COLUMNS.length && new Set(stored.order).size === COLUMNS.length && stored.order.every(id => COLUMNS.some(c => c.id === id))) state.order = [...stored.order];
  return state;
}

export function migrateLegacySheet(raw) {
  let legacy;
  try { legacy = JSON.parse(raw); } catch { return freshSheet(); }
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return freshSheet();
  const hasNotes = COLUMNS.some(({ id }) => typeof legacy.relationships?.[id] === 'string' && legacy.relationships[id].trim());
  return restoreSheet(JSON.stringify({
    laterRules: hasNotes, cost: legacy.cost, rNames: legacy.rNames,
    relationships: { first: {}, later: legacy.relationships }, rows: legacy.rows,
    order: Array.isArray(legacy.order) ? legacy.order.filter(id => id !== 'carryover') : undefined,
  }));
}

export function exampleRows(arrivals = ARRIVALS) {
  let previousRemaining = 0;
  return arrivals.map((arrival, i) => {
    if (!Number.isInteger(arrival) || arrival < 0) throw new Error('Arrivals must be nonnegative whole groups.');
    const charged = Math.min(previousRemaining + arrival, GIVEN.capacity);
    const remaining = previousRemaining + arrival - charged;
    const row = { day: i + 1, previousRemaining, arrivals: arrival, charged, remaining, cost: remaining * GIVEN.delayRate };
    previousRemaining = remaining;
    return row;
  });
}

function parseCount(value, money = false) {
  let text = String(value).trim();
  if (money) {
    text = text.replace(/^\$\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0+)?$/.test(text)) return null;
    text = text.replaceAll(',', '');
  } else if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) ? number : null;
}

export function checkExamples(state) {
  const columns = visibleColumns(state).filter(c => c.id !== 'arrivals');
  const expected = exampleRows();
  const errors = [];
  for (let i = 0; i < expected.length; i++) {
    for (const column of columns) {
      const value = parseCount(state.rows[i][column.id], column.id === 'cost');
      if (value === expected[i][column.id]) continue;
      const prompts = {
        charged: i === 0 ? 'Day 1 starts empty. Charge the smaller of today’s arrival and the 2-group capacity.' : 'Add the previous day’s remaining to today’s arrival, then charge at most 2 groups.',
        remaining: i === 0 ? 'Day 1 starts empty. Subtract today’s charged groups from today’s arrival.' : 'Add the previous day’s remaining to today’s arrival, then subtract today’s charged groups.',
        cost: 'Multiply the groups remaining after charging by the given $10,000 rate.',
      };
      errors.push({ day: i + 1, id: column.id, message: value === null ? `Enter a whole ${column.id === 'cost' ? 'dollar amount' : 'group count'}. ${prompts[column.id]}` : prompts[column.id] });
    }
  }
  return { errors, checked: columns.length * expected.length };
}

export function sequenceIssue(order) {
  if (!Array.isArray(order) || order.length !== COLUMNS.length || new Set(order).size !== COLUMNS.length || order.some(id => !COLUMNS.some(c => c.id === id))) return 'Use each column exactly once.';
  for (const [before, after] of [['arrivals', 'charged'], ['charged', 'remaining'], ['remaining', 'cost']]) {
    if (order.indexOf(before) > order.indexOf(after)) return `${COLUMNS.find(c => c.id === before).label} is needed before ${COLUMNS.find(c => c.id === after).label.toLowerCase()} can be calculated.`;
  }
  return null;
}
