export const LESSONS = [
  {
    "id": "independent",
    "title": "Build the independent model",
    "topic": "Live walkthrough",
    "kind": "live",
    "introduction": "Start with $10,000: $5,000 in A, $2,500 in B, and $2,500 in C. In R, use the budget fractions 0.50, 0.25, and 0.25. We will build the independent-return simulation together.",
    "task": "Follow the instructor and write the model in the blank editor. Run your code, then report the simulated mean, standard deviation, and probability that the portfolio return exceeds 10%. Compare these estimates with the theoretical predictions.",
    "explanation": "<p>The editor is intentionally blank. Each simulation trial represents one possible outcome for a one-year investment.</p><p>The mean stock returns are 14%, 11%, and 10%. Their standard deviations are 20%, 15%, and 8%.</p>",
    "note": "Use decimals for returns and allocations. A return of 0.12 means 12%. Keep your code here as we work through the example.",
    "tryIt": "After the walkthrough, change the allocation to 50% in A and 50% in C. How do the mean and standard deviation change?",
    "hint": "",
    "math": "",
    "code": ""
  },
  {
    "id": "correlated",
    "title": "Add correlation",
    "topic": "Coding exercise",
    "kind": "exercise",
    "introduction": "Keep the same allocation, but let the stock returns move together. The covariance matrix is supplied so you can focus on the simulation.",
    "task": "Write the two missing steps inside the loop: generate one joint draw of stock returns, then calculate and store the portfolio return for that iteration. Click Run all and report the simulated mean, standard deviation, and variance; compare the first two with the independent model.",
    "explanation": "<p><code>mvrnorm(n, mu, Sigma)</code> generates jointly normal returns. Supply the number of draws, the stock means, and the covariance matrix. Here the loop needs one joint draw per iteration.</p><p>Correlation describes how returns move together; the covariance matrix also includes how much each stock varies. Use the supplied matrix and the same weighted-sum calculation as in the independent model. The conversion and portfolio-variance formulas are in Optional math.</p>",
    "note": "With this seed, the completed code gives a mean near 12.19% and a standard deviation near 13.80%. The model mean is 12.25%. Positive correlations reduce the diversification benefit for this allocation.",
    "tryIt": "Set the off-diagonal entries of cov_mat to zero, keeping the diagonal entries and allocation unchanged. Run all again. What happens to the portfolio standard deviation?",
    "hint": "<p>For the first step, use <code>returns &lt;- mvrnorm(1, stock_mean, cov_mat)</code>. For the second, use <code>total_return_by_iteration[i] &lt;- sum(returns * allocation)</code>.</p>",
    "math": "<p>The diagonal entries are the stock variances. An off-diagonal entry is <strong>Cov(A, B) = Corr(A, B) × SD(A) × SD(B)</strong>. For A and B, <code>0.6 × 0.20 × 0.15 = 0.018</code>.</p><p>The supplied matrix uses correlations of 0.6 for A/B, 0.4 for A/C, and 0.7 for B/C. Portfolio variance is <code>t(allocation) %*% cov_mat %*% allocation</code>. Zero correlation implies independence in this joint normal model, but not for every distribution.</p>",
    "code": "set.seed(1)\nlibrary(MASS)\n\nsim_length <- 10000\nstock_mean <- c(0.14, 0.11, 0.10)\ncov_mat <- matrix(c(\n  0.04,   0.018,  0.0064,\n  0.018,  0.0225, 0.0084,\n  0.0064, 0.0084, 0.0064\n), 3, 3)\nallocation <- c(0.50, 0.25, 0.25)\n\ntotal_return_by_iteration <- rep(0, sim_length)\n\nfor (i in 1:sim_length) {\n  # TODO: Generate one joint draw of returns for the three stocks.\n\n  # TODO: Calculate and store the portfolio return for this iteration.\n\n}\n\nmean(total_return_by_iteration)\nsd(total_return_by_iteration)\nvar(total_return_by_iteration)"
  },
  {
    "id": "presampling",
    "title": "Presample, then optimize",
    "topic": "R + Solver exercise",
    "kind": "exercise",
    "introduction": "Generate the stock returns in R, then use Solver to divide a finite investment budget among the three stocks. Every proposed allocation will face the same possible years.",
    "task": "Complete the TODO and run the code. Click Load R sample to Solver, enter your budget and starting dollar amounts, review the objective and constraints, then click Solve. Record the chosen amounts and their shares of the budget, expected return, and estimated loss probability. Select Use result in R, then click Run all in Exercise 4 to simulate those weights.",
    "explanation": "<p>One <code>mvrnorm()</code> call can generate a matrix with 1,000 rows and three columns. Each row contains the returns for A, B, and C in one possible year.</p><p>Loading the sample takes a fixed copy for Solver. Solver changes the investment weights and recalculates portfolio performance on those rows. It does not generate new stock returns.</p><p>Start by minimizing the probability of a return of −10% or below, with at least 12% expected return and the entire budget invested. On a $10,000 budget, that means at least $1,200 expected profit and a loss cutoff of $1,000. You can change the budget and settings in the Solver panel.</p>",
    "note": "Expected return uses the supplied stock means. The loss probability is the fraction of sample outcomes at or below the selected cutoff. Solver reports the best feasible allocation it found; it does not certify a global optimum.",
    "tryIt": "Keep the loaded sample fixed. Raise the required expected return from 12% to 13% and solve again. How do the chosen weights and estimated loss probability change?",
    "hint": "<p>Below the TODO, write <code>sample &lt;- mvrnorm(1000, stock_mean, cov_mat)</code>. Run all, then load the result into Solver.</p>",
    "math": "<p>For fixed scenario returns, portfolio return is a weighted sum. Counting how many outcomes fall below a threshold makes the loss-probability objective stepwise. Presampling makes this objective repeatable, but does not make it smooth or remove sampling error.</p><p>The browser uses an evolutionary search that does not require derivatives. With jointly normal returns, portfolio risk can also be calculated analytically; this example teaches a workflow that extends to more complicated simulation models.</p>",
    "code": "set.seed(1)\nlibrary(MASS)\n\nstock_mean <- c(0.14, 0.11, 0.10)\ncov_mat <- matrix(c(\n  0.04,   0.018,  0.0064,\n  0.018,  0.0225, 0.0084,\n  0.0064, 0.0084, 0.0064\n), 3, 3)\n\n# TODO: Generate all 1000 scenarios with one mvrnorm() call.\n\n"
  },
  {
    "id": "validate",
    "title": "Simulate your chosen weights",
    "topic": "Simulation check",
    "kind": "run",
    "introduction": "Run the same correlated-return simulation as Exercise 2, now using the weights you chose in Exercise 3.",
    "task": "After selecting Use result in R in Exercise 3, click Run all. The code is complete. Read the allocation, mean return, standard deviation, variance, and loss probability in the output.",
    "explanation": "<p><code>allocation &lt;- chosen_weights</code> uses the budget fractions loaded from Solver: each stock’s dollar investment divided by the total budget. For example, $5,000 out of $10,000 becomes 0.50 in R. The stock means, covariance matrix, and loss cutoff are already in R too.</p><p>To try your own portfolio, change that line to an allocation such as <code>allocation &lt;- c(0.50, 0, 0.50)</code> and click Run all again.</p>",
    "note": "Results use decimals: 0.12 means 12%. The last number is the estimated probability of a return at or below the cutoff selected in Solver. Any uninvested money earns 0%.",
    "tryIt": "Try another allocation and compare its mean return, standard deviation, and loss probability. Keep the seed unchanged so both allocations face the same simulated years.",
    "hint": "",
    "math": "<p>The seed makes the simulation repeatable. Exercise 4 runs the correlated-return loop for 10,000 trials using your chosen weights. Compare its estimates with the 1,000-scenario results from Solver.</p>",
    "code": "# Use result in R in Exercise 3 supplies the weights and stock model.\nset.seed(1)\nlibrary(MASS)\n\nsim_length <- 10000\nallocation <- chosen_weights\n\ntotal_return_by_iteration <- rep(0, sim_length)\n\nfor (i in 1:sim_length) {\n  returns <- mvrnorm(1, stock_mean, cov_mat)\n  total_return_by_iteration[i] <- sum(returns * allocation)\n}\n\nallocation\nmean(total_return_by_iteration)\nsd(total_return_by_iteration)\nvar(total_return_by_iteration)\n\n# Probability of a return at or below the cutoff selected in Solver.\nmean(total_return_by_iteration <= loss_cutoff)"
  }
];
