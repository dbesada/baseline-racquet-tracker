// The order of products on the strings page.
//
// Within a string type the everyday packages come first: a set strings one
// racquet, while a reel holds about sixteen sets and costs ten times as much.

/** Sets and single packages before half sets, reels last. */
export const stringShelfOrder = ["Set", "Single package", "Half set", "Reel"];

const byName = (a, b) => a.brand.localeCompare(b.brand, "en-CA", { sensitivity: "base" })
  || a.title.localeCompare(b.title, "en-CA", { sensitivity: "base" });
const price = (group) => group.bestOffer.currentPrice ?? Infinity;
const saving = (group) => {
  const { compareAtPrice, currentPrice } = group.bestOffer;
  return compareAtPrice && currentPrice != null && compareAtPrice > currentPrice ? (compareAtPrice - currentPrice) / compareAtPrice : 0;
};
const shelf = (group) => {
  const rank = stringShelfOrder.indexOf(group.format);
  return rank < 0 ? stringShelfOrder.length : rank;
};

/**
 * Sorts string products for the page. String types always keep their order,
 * so each type's section lists its own products in the chosen order.
 * @template {{ type: string, brand: string, title: string, format: string, bestOffer: { currentPrice: number | null, compareAtPrice?: number | null } }} T
 * @param {T[]} groups
 * @param {"featured" | "price-asc" | "price-desc" | "discount"} sort
 * @param {string[]} typeOrder
 * @returns {T[]}
 */
export function sortStringGroups(groups, sort, typeOrder) {
  const within = sort === "price-asc" ? (a, b) => price(a) - price(b) || byName(a, b)
    : sort === "price-desc" ? (a, b) => (b.bestOffer.currentPrice ?? 0) - (a.bestOffer.currentPrice ?? 0) || byName(a, b)
    : sort === "discount" ? (a, b) => saving(b) - saving(a) || price(a) - price(b) || byName(a, b)
    : (a, b) => shelf(a) - shelf(b) || byName(a, b) || price(a) - price(b);
  return [...groups].sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || within(a, b));
}
