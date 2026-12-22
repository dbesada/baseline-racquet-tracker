// The one-line status above each section's results.
//
// A store that could not be checked matters to a visitor only where one of its
// earlier prices is still on the page. So the line warns only when the section
// on screen shows such prices, and otherwise just says when prices were checked.

/**
 * @param {{ failures: number, staleHere: number, checked: string }} status
 *   failures: sources that did not answer the last check;
 *   staleHere: prices in the section on screen kept from an earlier check;
 *   checked: when the last check ran, in words ("2h ago").
 * @returns {{ tone: "healthy" | "partial", text: string }}
 */
export function sourceHealthLine({ failures, staleHere, checked }) {
  if (staleHere > 0) return { tone: "partial", text: `${staleHere} ${staleHere === 1 ? "price" : "prices"} here from an earlier check` };
  if (failures > 0) return { tone: "healthy", text: `Last checked ${checked}` };
  return { tone: "healthy", text: "All stores up to date" };
}

/**
 * How many of a section's listed prices were kept from an earlier check.
 * @param {Array<{ sourceState?: string, inStock?: boolean, currentPrice?: number | null }> | undefined} offers
 */
export function stalePriceCount(offers) {
  return (offers ?? []).filter((offer) => offer.sourceState === "stale" && offer.inStock !== false && offer.currentPrice != null).length;
}
