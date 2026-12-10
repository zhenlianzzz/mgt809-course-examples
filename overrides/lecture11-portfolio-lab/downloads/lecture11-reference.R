# MGT 809 - Lecture 11: simulation, presampling, and optimization
# Use one exercise at a time. In RStudio, install MASS once if needed:
# install.packages("MASS")
# The website prepares MASS for you.
# Returns and weights use decimals: 0.10 means 10%.

# REFERENCE SOLUTIONS - CHECK AFTER TRYING
# Exercise 1 is intentionally blank on the website. The code below is
# an after-class reference for the independent-return walkthrough.

# EXERCISE 1 - INDEPENDENT RETURNS
set.seed(1)

sim_length <- 10000
stocks_mean <- c(0.14, 0.11, 0.10)
stocks_sd <- c(0.20, 0.15, 0.08)
allocation <- c(0.50, 0.25, 0.25)

total_return_by_iteration <- rep(0, sim_length)

for (i in 1:sim_length) {
  stock_A <- rnorm(1, stocks_mean[1], stocks_sd[1])
  stock_B <- rnorm(1, stocks_mean[2], stocks_sd[2])
  stock_C <- rnorm(1, stocks_mean[3], stocks_sd[3])
  stock_returns <- c(stock_A, stock_B, stock_C)

  total_return_by_iteration[i] <- sum(stock_returns * allocation)
}

mean(total_return_by_iteration)
sd(total_return_by_iteration)
var(total_return_by_iteration)

# EXERCISE 2 - CORRELATED RETURNS
set.seed(1)
library(MASS)

sim_length <- 10000
stock_mean <- c(0.14, 0.11, 0.10)
cov_mat <- matrix(c(
  0.04,   0.018,  0.0064,
  0.018,  0.0225, 0.0084,
  0.0064, 0.0084, 0.0064
), 3, 3)
allocation <- c(0.50, 0.25, 0.25)

total_return_by_iteration <- rep(0, sim_length)

for (i in 1:sim_length) {
  returns <- mvrnorm(1, stock_mean, cov_mat)
  total_return_by_iteration[i] <- sum(returns * allocation)
}

mean(total_return_by_iteration)
sd(total_return_by_iteration)
var(total_return_by_iteration)

# EXERCISE 3 - PRESAMPLING
set.seed(3)
library(MASS)

stock_mean <- c(0.14, 0.11, 0.10)
cov_mat <- matrix(c(
  0.04,   0.018,  0.0064,
  0.018,  0.0225, 0.0084,
  0.0064, 0.0084, 0.0064
), 3, 3)

# Generate all 1000 scenarios with one mvrnorm() call.
sample <- mvrnorm(1000, stock_mean, cov_mat)

# Load R sample to Solver. Review the objective and constraints, then Solve.
# Select Use result in R to send the chosen allocation to Exercise 4.
# Download the result as R code to keep the model and weights.

# EXERCISE 4 - SIMULATE YOUR CHOSEN WEIGHTS
# This illustrative allocation lets the reference run by itself.
# To use your own selected weights, replace these two lines by sourcing
# your downloaded result R file.
chosen_weights <- c(0.50, 0.00, 0.50)
loss_cutoff <- -0.10

# Use result in R in Exercise 3 supplies the weights and stock model.
set.seed(99)
library(MASS)

sim_length <- 10000
allocation <- chosen_weights

total_return_by_iteration <- rep(0, sim_length)

for (i in 1:sim_length) {
  returns <- mvrnorm(1, stock_mean, cov_mat)
  total_return_by_iteration[i] <- sum(returns * allocation)
}

allocation
mean(total_return_by_iteration)
sd(total_return_by_iteration)
var(total_return_by_iteration)

# Probability of a return at or below the cutoff selected in Solver.
mean(total_return_by_iteration <= loss_cutoff)
