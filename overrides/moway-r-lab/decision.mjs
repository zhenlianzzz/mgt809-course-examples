const $ = id => document.getElementById(id);
const key = 'moway-decision-v1';
// Retain earlier notes in storage without displaying or editing them.
const defaults = { two: '4,439,980', three: '789,500', recommendation: '' };
let draft = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && typeof saved === 'object') {
    for (const field of Object.keys(defaults)) {
      if (typeof saved[field] === 'string') draft[field] = saved[field].slice(0, field === 'recommendation' ? 3000 : 30);
    }
  }
} catch {}
$('delay-two').value = draft.two;
$('delay-three').value = draft.three;
const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value).replace(/\.00$/, '');
function amount(text) {
  const clean = text.trim().replace(/^\$/, '').replaceAll(',', '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER - 5000000 ? value : null;
}
function render() {
  const two = amount(draft.two), three = amount(draft.three);
  $('delay-two').setAttribute('aria-invalid', String(two === null));
  $('delay-three').setAttribute('aria-invalid', String(three === null));
  $('cost-error').hidden = two !== null && three !== null;
  $('total-two').textContent = two === null ? '—' : money(two);
  $('total-three').textContent = three === null ? '—' : money(three + 5000000);
  $('estimate-note').textContent = draft.two === defaults.two && draft.three === defaults.three
    ? 'Example: 1,000 trials of 365 days, each starting empty. Replace these estimates with your own if you used a warm-up.'
    : 'Using your entered delay-cost estimates. Each estimate should cover 365 days, after any warm-up period.';
  if (two === null || three === null) {
    $('comparison').textContent = 'Complete both estimates to compare total annual costs.';
    return;
  }
  const difference = Math.round((three + 5000000 - two) * 100) / 100;
  $('comparison').textContent = difference === 0 ? 'Both options have the same estimated total annual cost.'
    : `${difference > 0 ? 'Keeping two docks' : 'Adding a third dock'} costs ${money(Math.abs(difference))} less per year with these estimates.`;
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(draft)); } catch {}
}
for (const [id, field] of [['delay-two', 'two'], ['delay-three', 'three']]) {
  $(id).addEventListener('input', () => { draft[field] = $(id).value; render(); save(); });
}
render();
