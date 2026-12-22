// The small price bars on a racquet card: one bar per recorded day, oldest
// first. A higher price draws a taller bar, as on any price chart.

const lowest = 28;
const range = 42;

/**
 * Bar heights in percent of the chart's height.
 * @param {number[]} prices
 */
export function trendBarHeights(prices) {
  if (!prices.length) return [];
  const max = Math.max(...prices);
  const min = Math.min(...prices);
  // A price that has not moved draws a level row at mid height.
  if (max === min) return prices.map(() => lowest + range / 2);
  return prices.map((price) => lowest + ((price - min) / (max - min)) * range);
}

/**
 * What the bars show, in words, for the tooltip and screen readers.
 * @param {number[]} prices oldest first
 * @param {(value: number) => string} format
 * @param {string} grip
 */
export function trendSummary(prices, format, grip) {
  if (!prices.length) return `No price history yet (${grip} grip)`;
  const first = prices[0];
  const last = prices[prices.length - 1];
  // One recorded day has nothing to compare with.
  if (prices.length === 1) return `Lowest price ${format(last)} (1 recorded day, ${grip} grip)`;
  const days = `last ${prices.length} recorded days, ${grip} grip`;
  if (first === last && Math.max(...prices) === Math.min(...prices)) return `Lowest price unchanged at ${format(last)} (${days})`;
  if (last < first) return `Lowest price down ${format(first - last)} to ${format(last)} (${days})`;
  if (last > first) return `Lowest price up ${format(last - first)} to ${format(last)} (${days})`;
  return `Lowest price back at ${format(last)} (${days})`;
}
