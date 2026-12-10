// Convert dollar amounts to shares of the whole investment budget.
// Any uninvested share remains cash; never rescale entered amounts to fit.
export function amountsToWeights(amounts, investmentBudget) {
  if (!Number.isFinite(investmentBudget) || investmentBudget <= 0) {
    throw new Error('Enter a total investment budget greater than $0.');
  }
  if (!Array.isArray(amounts) || amounts.length !== 3
      || !amounts.every(amount => Number.isFinite(amount) && amount >= 0)) {
    throw new Error('Enter three finite, nonnegative investment amounts in dollars.');
  }
  if (amounts.some(amount => amount > investmentBudget)) {
    throw new Error('Each stock investment must be no more than the total dollar budget.');
  }
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  // Permit only floating-point addition noise, not an extra cent of spending.
  if (!Number.isFinite(total) || total - investmentBudget > 4 * Number.EPSILON * investmentBudget) {
    throw new Error('The starting investment amounts exceed the total dollar budget. Reduce them before solving.');
  }
  return amounts.map(amount => amount / investmentBudget);
}
