# MGT 809 - Lecture 11: simulation, presampling, and optimization
# Use one exercise at a time. In RStudio, install MASS once if needed:
# install.packages("MASS")
# The website prepares MASS for you.
# Returns and weights use decimals: 0.10 means 10%.

# EXERCISE 1 - LIVE WALKTHROUGH
# Write the independent-return model here with the instructor.





# EXERCISE 2 - ADD CORRELATION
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
  # TODO: Generate one joint draw of returns for the three stocks.

  # TODO: Calculate and store the portfolio return for this iteration.

}

mean(total_return_by_iteration)
sd(total_return_by_iteration)
var(total_return_by_iteration)

# EXERCISE 3 - PRESAMPLE, THEN OPTIMIZE
set.seed(3)
library(MASS)

stock_mean <- c(0.14, 0.11, 0.10)
cov_mat <- matrix(c(
  0.04,   0.018,  0.0064,
  0.018,  0.0225, 0.0084,
  0.0064, 0.0084, 0.0064
), 3, 3)

# TODO: Generate all 1000 scenarios with one mvrnorm() call.

# EXERCISE 4 - SIMULATE YOUR CHOSEN WEIGHTS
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
