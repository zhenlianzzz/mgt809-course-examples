import { validateScenarioData, solvePortfolio } from './solver-model.mjs';
import { sampleExportProgram, resultRCode, sampleCSV } from './solver-bridge.mjs';
import { consoleProgram, parseConsole } from './tutorial-model.mjs';
import { amountsToWeights } from './allocation-money.mjs';

const $ = id => document.getElementById(id);
const percent = number => (100 * number).toFixed(2) + '%';
const money = number => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(number);
const amountFields = ['amount-a', 'amount-b', 'amount-c'];
const fields = ['investment-budget', 'solver-objective', 'solver-cutoff', 'solver-target', 'solver-budget', 'solver-seed', ...amountFields];
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class SolverPanel {
  constructor({ engine, isBusy, setBusy, onTransfer, onInvalidate }) {
    Object.assign(this, { engine, isBusy, setBusy, onTransfer, onInvalidate, data: null, result: null,
      settings: null, stale: false, solving: false, cancelled: false, transferred: false });
    $('load-sample').addEventListener('click', () => this.load());
    $('solve-portfolio').addEventListener('click', () => this.solve());
    $('stop-solver').addEventListener('click', () => {
      this.cancelled = true; this.status('Stopping search…');
    });
    $('use-result-r').addEventListener('click', () => this.transfer());
    $('download-result').addEventListener('click', () => {
      if (this.result) download('lecture11-solver-result.R', resultRCode(this.data, this.result, this.settings));
    });
    $('download-sample').addEventListener('click', () => {
      if (this.data) download('lecture11-fixed-sample.csv', sampleCSV(this.data), 'text/csv');
    });
    for (const id of fields) $(id).addEventListener('input', () => {
      this.clearResult();
      this.updateBudgetDisplay();
      this.status(this.data && !this.stale ? 'Settings changed. Click Solve to search with these settings.' : 'Load your R sample before solving.');
      this.updateControls();
    });
    this.updateBudgetDisplay();
    this.updateControls();
  }
  updateBudgetDisplay() {
    const budget = Number($('investment-budget').value);
    const validBudget = $('investment-budget').value.trim() && Number.isFinite(budget) && budget > 0;
    const amounts = amountFields.map(id => $(id).value.trim() ? Number($(id).value) : NaN);
    for (const [index, stock] of ['a', 'b', 'c'].entries()) {
      const weight = amounts[index] / budget;
      $('share-' + stock).textContent = validBudget && Number.isFinite(weight) && weight >= 0
        ? percent(weight) + ' of budget · R weight ' + weight.toFixed(4) : 'Enter a budget and nonnegative amount.';
    }
    const totalLabel = validBudget ? money(budget) : 'the budget';
    $('solver-budget').options[0].textContent = 'At most ' + totalLabel + ' · cash allowed';
    $('solver-budget').options[1].textContent = 'Exactly ' + totalLabel + ' · fully invested';
    const target = $('solver-target').value.trim() ? Number($('solver-target').value) / 100 : NaN;
    $('solver-target-money').textContent = validBudget && Number.isFinite(target)
      ? 'At least ' + money(budget * target) + ' expected annual profit.' : 'Enter a budget and return target.';
    const cutoff = $('solver-cutoff').value.trim() ? Number($('solver-cutoff').value) / 100 : NaN;
    $('solver-cutoff-money').textContent = validBudget && Number.isFinite(cutoff)
      ? (cutoff < 0 ? 'A loss of ' + money(-budget * cutoff) + ' or more' : 'Annual profit of ' + money(budget * cutoff) + ' or less')
        + '; an ending value of ' + money(budget * (1 + cutoff)) + ' or less.'
      : 'Enter a budget and return cutoff.';
    try {
      amountsToWeights(amounts, budget);
      const invested = amounts.reduce((sum, value) => sum + value, 0);
      const remaining = Math.max(0, budget - invested);
      $('allocation-summary').textContent = money(invested) + ' invested · ' + money(remaining)
        + (remaining > 0 && $('solver-budget').value === 'all' ? ' still to allocate. Solver will invest the full budget.' : ' remaining as cash.');
      $('allocation-summary').classList.remove('solver-warning');
    } catch (error) {
      $('allocation-summary').textContent = error.message;
      $('allocation-summary').classList.add('solver-warning');
    }
  }
  status(text, kind = '') {
    $('solver-status').textContent = text;
    $('solver-status').className = 'solver-status ' + kind;
  }
  clearResult() {
    this.result = null; this.settings = null; this.transferred = false;
    this.onInvalidate();
    $('solver-result').hidden = true;
    this.updateValidationNote();
  }
  updateValidationNote() {
    $('validation-context').textContent = this.transferred && this.result
      ? 'Budget: ' + money(this.settings.investmentBudget) + '. Loaded from Solver: '
        + ['A', 'B', 'C'].map((stock, index) => stock + ' ' + money(this.result.weights[index] * this.settings.investmentBudget)
          + ' (' + percent(this.result.weights[index]) + ')').join(', ')
        + '. R uses each amount divided by the budget. Click Run all to simulate this allocation.'
      : 'In Exercise 3, select “Use result in R” to load the weights and stock model. Then click Run all here.';
  }
  updateControls() {
    const busy = this.isBusy();
    $('load-sample').disabled = busy || !this.engine.ready;
    $('solve-portfolio').disabled = busy || !this.data || this.stale;
    $('solve-portfolio').textContent = this.solving ? 'Searching…' : 'Solve';
    $('stop-solver').hidden = !this.solving;
    $('use-result-r').disabled = busy || !this.result || !this.engine.ready;
    $('download-result').disabled = busy || !this.result;
    $('download-sample').disabled = busy || !this.data;
    for (const id of fields) $(id).disabled = busy;
  }
  onPresamplingRun() {
    if (!this.data) return;
    this.stale = true; this.clearResult();
    $('solver-data-summary').textContent = 'You ran R again. Load the R sample again before solving, so Solver uses the current sample and model inputs.';
    this.status('Reload the sample from R.');
    this.updateControls();
  }
  onSessionClear() {
    this.transferred = false; this.onInvalidate(); this.updateValidationNote();
  }
  async load() {
    if (this.isBusy() || !this.engine.ready) return;
    this.clearResult(); this.data = null; this.setBusy(true);
    this.status('Reading sample, stock_mean, and cov_mat from R…');
    try {
      const raw = await this.engine.evaluate(sampleExportProgram());
      if (raw.startsWith('ERROR:')) throw new Error(raw.slice(6));
      this.data = validateScenarioData(JSON.parse(raw));
      this.stale = false;
      $('solver-data-summary').textContent = `${this.data.rows.length.toLocaleString()} fixed scenarios loaded from R. Means: A ${percent(this.data.means[0])}, B ${percent(this.data.means[1])}, C ${percent(this.data.means[2])}. These rows stay fixed until you load another sample.`;
      this.status('Sample loaded. Set the objective and constraints, then click Solve.', 'success');
    } catch (error) {
      $('solver-data-summary').textContent = 'No sample loaded. Complete the presampling code and run it before loading.';
      this.status(String(error.message || error), 'error');
    } finally { this.setBusy(false); this.updateControls(); }
  }
  readSettings() {
    for (const id of ['investment-budget', 'solver-cutoff', 'solver-target', 'solver-seed', ...amountFields]) {
      if (!$(id).value.trim() || !$(id).checkValidity()) throw new Error('Enter a valid number for ' + document.querySelector(`label[for="${id}"]`).textContent + '.');
    }
    const investmentBudget = Number($('investment-budget').value);
    const startWeights = amountsToWeights(amountFields.map(id => Number($(id).value)), investmentBudget);
    return {
      objective: $('solver-objective').value,
      cutoff: Number($('solver-cutoff').value) / 100,
      target: Number($('solver-target').value) / 100,
      budget: $('solver-budget').value,
      seed: Number($('solver-seed').value), iterations: 160,
      investmentBudget, startWeights
    };
  }
  async solve() {
    if (this.isBusy() || !this.data || this.stale) return;
    this.clearResult();
    let settings;
    try { settings = this.readSettings(); }
    catch (error) { this.status(error.message, 'error'); return; }
    this.solving = true; this.cancelled = false; this.setBusy(true);
    this.status('Searching allocations on the same fixed sample…');
    try {
      const result = await solvePortfolio(this.data, settings, {
        shouldStop: () => this.cancelled,
        onProgress: progress => {
          this.status(`Searching on ${this.data.rows.length.toLocaleString()} fixed scenarios. ${Number(progress.evaluations || 0).toLocaleString()} allocations evaluated…`);
        }
      });
      if (this.cancelled || result.status === 'cancelled') {
        this.status('Search stopped. Your sample and code are kept. Click Solve to start again.');
        return;
      }
      this.result = result; this.settings = settings;
      this.showResult();
      this.status('Search complete. Review the weights and constraints, then use the result in R.', 'success');
    } catch (error) { this.status(String(error.message || error), this.cancelled ? '' : 'error'); }
    finally { this.solving = false; this.setBusy(false); this.updateControls(); }
  }
  showResult() {
    const r = this.result, b = r.baseline;
    const allocation = weight => money(weight * this.settings.investmentBudget) + ' (' + percent(weight) + ')';
    const rows = [
      ['Investment budget', money(this.settings.investmentBudget), money(this.settings.investmentBudget)],
      ['Stock A', allocation(this.settings.startWeights[0]), allocation(r.weights[0])],
      ['Stock B', allocation(this.settings.startWeights[1]), allocation(r.weights[1])],
      ['Stock C', allocation(this.settings.startWeights[2]), allocation(r.weights[2])],
      ['Total invested', allocation(this.settings.startWeights.reduce((a, v) => a + v, 0)), allocation(r.totalInvested)],
      ['Cash · 0% return', allocation(Math.max(0, 1 - this.settings.startWeights.reduce((a, v) => a + v, 0))), allocation(Math.max(0, 1 - r.totalInvested))],
      ['Expected annual profit / return', allocation(b.expectedReturn), allocation(r.expectedReturn)],
      ['Loss probability · return ≤ ' + percent(this.settings.cutoff), percent(b.lossProbability), percent(r.lossProbability)],
      ['Standard deviation', percent(b.sd), percent(r.sd)],
      ['Meets constraints', b.feasible ? 'Yes' : 'No', 'Yes']
    ];
    $('solver-result-rows').replaceChildren(...rows.map(values => {
      const tr = document.createElement('tr');
      values.forEach((value, index) => {
        const cell = document.createElement(index === 0 ? 'th' : 'td');
        if (index === 0) cell.scope = 'row'; cell.textContent = value; tr.append(cell);
      });
      return tr;
    }));
    $('solver-result-note').textContent = `Allocation percentages are shares of the ${money(this.settings.investmentBudget)} budget. ${r.evaluations.toLocaleString()} allocations evaluated using ${this.data.rows.length.toLocaleString()} fixed scenarios. Expected return uses the supplied means; risk estimates use the sample. Dollar amounts and percentages are rounded for display; R receives full-precision weights.`;
    $('solver-r-code').value = resultRCode(this.data, this.result, this.settings);
    $('solver-result').hidden = false;
    $('solver-result').scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
  async transfer() {
    if (this.isBusy() || !this.result || !this.engine.ready) return;
    this.setBusy(true);
    try {
      const response = parseConsole(await this.engine.evaluate(consoleProgram(resultRCode(this.data, this.result, this.settings))));
      if (response.status === 'error') throw new Error(response.text);
      this.transferred = true;
      this.updateValidationNote();
      this.status('Weights loaded. Click Run all in Exercise 4 to simulate them.', 'success');
      this.setBusy(false); this.onTransfer();
    } catch (error) {
      this.status(String(error.message || error), 'error'); this.setBusy(false);
    }
    this.updateControls();
  }
}
