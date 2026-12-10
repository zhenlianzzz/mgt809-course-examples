// A small constrained differential-evolution search for the teaching model.
// Scenarios are inputs: this module never simulates or replaces stock returns.
// The result is the best allocation found, not a certificate of global optimality.

const EPS = 1e-10;
const DEFAULTS = Object.freeze({ target: .12, cutoff: -.10, budget: 'all', objective: 'loss', seed: 11, iterations: 160, startWeights: Object.freeze([.5, .25, .25]) });
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sum = a => a[0] + a[1] + a[2];
const finiteTriple = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);

export function validateScenarioData(data) {
  if (!data || !Array.isArray(data.rows) || data.rows.length < 20 || data.rows.length > 20000) {
    throw new Error('Use a sample with 20 to 20,000 rows and three stock-return columns.');
  }
  if (!data.rows.every(finiteTriple)) throw new Error('Every sample row must contain three finite numeric returns. Complete the sampling code first.');
  if (!finiteTriple(data.means)) throw new Error('stock_mean must contain three finite numeric means.');
  const cov = data.covariance;
  if (!Array.isArray(cov) || cov.length !== 3 || !cov.every(finiteTriple)) throw new Error('cov_mat must be a finite 3 by 3 covariance matrix.');
  const scale = Math.max(...cov.flat().map(Math.abs), 1e-12);
  const tolerance = scale * 1e-9;
  for (let i = 0; i < 3; i++) {
    if (cov[i][i] < -tolerance) throw new Error('Covariance diagonal entries must be nonnegative.');
    for (let j = i + 1; j < 3; j++) {
      if (Math.abs(cov[i][j] - cov[j][i]) > tolerance) throw new Error('cov_mat must be symmetric.');
      if (cov[i][i] * cov[j][j] - cov[i][j] * cov[j][i] < -scale * scale * 1e-9) {
        throw new Error('cov_mat must be positive semidefinite.');
      }
    }
  }
  const determinant = cov[0][0] * (cov[1][1] * cov[2][2] - cov[1][2] * cov[2][1])
    - cov[0][1] * (cov[1][0] * cov[2][2] - cov[1][2] * cov[2][0])
    + cov[0][2] * (cov[1][0] * cov[2][1] - cov[1][1] * cov[2][0]);
  if (determinant < -(scale ** 3) * 1e-9) throw new Error('cov_mat must be positive semidefinite.');
  return Object.freeze({
    rows: Object.freeze(data.rows.map(row => Object.freeze([...row]))),
    means: Object.freeze([...data.means]),
    covariance: Object.freeze(cov.map(row => Object.freeze([...row])))
  });
}

export function validateSettings(settings = {}, data) {
  const value = { ...DEFAULTS, ...settings };
  if (!Number.isFinite(value.target)) throw new Error('Enter a finite expected-return target.');
  if (!Number.isFinite(value.cutoff)) throw new Error('Enter a finite loss cutoff.');
  if (!['atMost', 'all'].includes(value.budget)) throw new Error('Choose whether to invest up to 100% or exactly 100%.');
  if (!['loss', 'sd'].includes(value.objective)) throw new Error('Choose loss probability or portfolio standard deviation.');
  if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > 4294967295) throw new Error('The search seed must be an integer from 0 to 4,294,967,295.');
  if (!Number.isInteger(value.iterations) || value.iterations < 1 || value.iterations > 1000) throw new Error('Use between 1 and 1,000 search iterations.');
  if (!finiteTriple(value.startWeights) || value.startWeights.some(w => w < 0 || w > 1)) throw new Error('Enter three starting weights between 0% and 100%.');
  value.startWeights = Object.freeze([...value.startWeights]);
  if (data && finiteTriple(data.means)) {
    const largest = Math.max(...data.means, ...(value.budget === 'atMost' ? [0] : []));
    if (value.target > largest + EPS) throw new Error(`No feasible allocation: the largest possible expected return is ${(100 * largest).toFixed(2)}%. Lower the target.`);
  }
  return Object.freeze(value);
}

function metrics(rows, weights, cutoff) {
  let sampleMean = 0, m2 = 0, lossCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const outcome = dot(rows[i], weights);
    if (outcome <= cutoff) lossCount++;
    const delta = outcome - sampleMean;
    sampleMean += delta / (i + 1);
    m2 += delta * (outcome - sampleMean);
  }
  return { lossProbability: lossCount / rows.length, lossCount,
    sd: Math.sqrt(Math.max(0, m2 / (rows.length - 1))), sampleMean, totalInvested: sum(weights) };
}

export function evaluatePortfolio(rows, weights, cutoff) {
  if (!Array.isArray(rows) || rows.length < 2 || !rows.every(finiteTriple)) throw new Error('Portfolio evaluation needs at least two finite three-stock rows.');
  if (!finiteTriple(weights) || !Number.isFinite(cutoff)) throw new Error('Use three finite weights and a finite cutoff.');
  return metrics(rows, weights, cutoff);
}

export function isFeasible(weights, means, settings) {
  if (!finiteTriple(weights) || !finiteTriple(means)) return false;
  const total = sum(weights);
  return weights.every(w => w >= -EPS && w <= 1 + EPS)
    && (settings.budget === 'all' ? Math.abs(total - 1) <= EPS : total <= 1 + EPS)
    && dot(weights, means) >= settings.target - EPS;
}

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Euclidean projection onto nonnegative weights with total 1 (or at most 1).
function projectBudget(raw, budget) {
  const positive = raw.map(w => Math.max(0, w));
  if (budget === 'atMost' && sum(positive) <= 1) return positive;
  const sorted = [...raw].sort((a, b) => b - a);
  let accumulated = 0, theta = 0;
  for (let j = 0; j < 3; j++) {
    accumulated += sorted[j];
    const candidate = (accumulated - 1) / (j + 1);
    if (sorted[j] > candidate) theta = candidate;
  }
  const weights = raw.map(w => Math.max(0, w - theta));
  const total = sum(weights);
  return weights.map(w => w / total);
}

function better(a, b, objective) {
  if (!b) return true;
  const first = objective === 'loss' ? 'lossProbability' : 'sd';
  const second = objective === 'loss' ? 'sd' : 'lossProbability';
  if (a[first] !== b[first]) return a[first] < b[first];
  if (a[second] !== b[second]) return a[second] < b[second];
  if (a.expectedReturn !== b.expectedReturn) return a.expectedReturn > b.expectedReturn;
  for (let j = 0; j < 3; j++) if (a.weights[j] !== b.weights[j]) return a.weights[j] < b.weights[j];
  return false;
}

export async function solvePortfolio(input, requested = {}, { onProgress, shouldStop } = {}) {
  const data = validateScenarioData(input);
  const settings = validateSettings(requested, data);
  const rng = randomSource(settings.seed);
  const cashAllowed = settings.budget === 'atMost';
  const highestMean = Math.max(...data.means, ...(cashAllowed ? [0] : []));
  if (settings.target > highestMean + EPS) throw new Error(`No feasible allocation: the largest possible expected return is ${(100 * highestMean).toFixed(2)}%. Lower the target.`);
  const highest = [0, 0, 0];
  if (!(cashAllowed && highestMean === 0 && Math.max(...data.means) < 0)) highest[data.means.indexOf(highestMean)] = 1;
  // Convex mixing with the highest-mean feasible vertex enforces the mean
  // constraint without accepting penalty-only, infeasible search results.
  const repair = raw => {
    let weights = projectBudget(raw, settings.budget);
    const expected = dot(weights, data.means);
    if (expected < settings.target) {
      const denominator = highestMean - expected;
      const fraction = denominator > 0 ? Math.min(1, Math.max(0, (settings.target - expected) / denominator)) : 1;
      weights = weights.map((w, j) => (1 - fraction) * w + fraction * highest[j]);
    }
    return weights;
  };
  let evaluations = 0;
  const score = weights => {
    evaluations++;
    return { weights: [...weights], ...metrics(data.rows, weights, settings.cutoff), expectedReturn: dot(weights, data.means) };
  };
  const checkStop = () => {
    if (shouldStop?.()) {
      const error = new Error('Optimization stopped. Your fixed sample is unchanged.');
      error.name = 'AbortError';
      throw error;
    }
  };
  checkStop();
  const baselineWeights = settings.startWeights;
  const baseline = { ...score(baselineWeights), feasible: isFeasible(baselineWeights, data.means, settings) };
  baseline.objectiveValue = settings.objective === 'loss' ? baseline.lossProbability : baseline.sd;
  const candidates = [score(repair(highest))];
  if (baseline.feasible) candidates.push(score(baselineWeights));
  // Coarse feasible seeds improve boundary coverage; DE below still searches
  // continuous allocations and is not restricted to this grid.
  for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10 - a; b++) {
    const cValues = cashAllowed ? Array.from({ length: 11 - a - b }, (_, c) => c) : [10 - a - b];
    for (const c of cValues) {
      const weights = [a / 10, b / 10, c / 10];
      if (isFeasible(weights, data.means, settings)) candidates.push(score(weights));
    }
  }
  candidates.sort((a, b) => better(a, b, settings.objective) ? -1 : better(b, a, settings.objective) ? 1 : 0);
  const population = candidates.slice(0, 8);
  while (population.length < 48) {
    const draw = Array.from({ length: cashAllowed ? 4 : 3 }, () => -Math.log(Math.max(Number.EPSILON, rng())));
    const total = draw.reduce((a, b) => a + b, 0);
    population.push(score(repair(draw.slice(0, 3).map(v => v / total))));
  }
  let best = population.reduce((chosen, p) => better(p, chosen, settings.objective) ? p : chosen, null);
  const progress = iteration => onProgress?.({ iteration, iterations: settings.iterations, evaluations,
    objectiveValue: settings.objective === 'loss' ? best.lossProbability : best.sd,
    weights: [...best.weights], expectedReturn: best.expectedReturn, lossProbability: best.lossProbability, sd: best.sd });
  progress(0);
  for (let iteration = 1; iteration <= settings.iterations; iteration++) {
    checkStop();
    for (let i = 0; i < population.length; i++) {
      const picks = [];
      while (picks.length < 3) {
        const index = Math.floor(rng() * population.length);
        if (index !== i && !picks.includes(index)) picks.push(index);
      }
      const [a, b, c] = picks.map(index => population[index].weights);
      const scale = .5 + .4 * rng();
      const forced = Math.floor(rng() * 3);
      const trial = population[i].weights.map((w, j) => rng() < .8 || j === forced ? a[j] + scale * (b[j] - c[j]) : w);
      const candidate = score(repair(trial));
      if (better(candidate, population[i], settings.objective)) population[i] = candidate;
      if (better(candidate, best, settings.objective)) best = candidate;
    }
    if (iteration % 4 === 0 || iteration === settings.iterations) progress(iteration);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  checkStop();
  if (!isFeasible(best.weights, data.means, settings)) throw new Error('The search did not produce a feasible allocation. Check the constraints and try again.');
  return Object.freeze({ ...best, weights: Object.freeze([...best.weights]), evaluations,
    iterations: settings.iterations, seed: settings.seed,
    objectiveValue: settings.objective === 'loss' ? best.lossProbability : best.sd,
    baseline: Object.freeze({ ...baseline, weights: Object.freeze([...baseline.weights]) }), status: 'complete' });
}
