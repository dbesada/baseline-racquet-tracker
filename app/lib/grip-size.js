// Grip sizes in store listings, and the price of each. Shared by the price
// check and the site, so both read "4 3/8" the same way.

const eighths = { "1/8": "L1", "1/4": "L2", "2/8": "L2", "3/8": "L3", "1/2": "L4", "4/8": "L4", "5/8": "L5" };
const fractions = { "⅛": " 1/8", "¼": " 1/4", "⅜": " 3/8", "½": " 1/2", "⅝": " 5/8" };

const measured = /(?<![\d/.])4\s*-?\s*([1-5]\/[248])(?!\d)/g;
const numbered = /(?<![a-z0-9])(?:l|g|grip\s*(?:size\s*)?|size\s*)#?([0-5])(?![\d/])/g;

// Matches a grip size in lower-case text, to leave it out when reading a title.
export const gripLabels = new RegExp(`${measured.source}|${numbered.source}`, "g");

// Every grip a text names: "L3", "G3", "Grip 3", "4 3/8", "4-3/8" or "4⅜".
// L0 is a 4 inch grip, so a bare 4 counts only when it is not the start of a
// longer size ("4 3/8") or the number of another one ("Grip 4" is L4).
export function gripSizesIn(text) {
  const found = new Set();
  const rest = String(text ?? "").toLowerCase()
    .replace(/[⅛¼⅜½⅝]/g, (character) => fractions[character])
    .replace(measured, (_match, eighth) => { if (eighths[eighth]) found.add(eighths[eighth]); return " | "; })
    .replace(numbered, (_match, number) => { found.add(`L${number}`); return " | "; });
  const inches = /(?<![\w./-])4(?:\.0)?\s*(?:"|”|''|in(?:ch(?:es)?)?\b)/.test(rest);
  // A plain 4 beside another size is that size's number: "4 (4 1/2)" is only L4.
  if (inches || (!found.size && /(?<![\w./-])4(?:\.0)?(?!\s*-?\s*[\w./])/.test(rest))) found.add("L0");
  return [...found].sort();
}

// The price a shopper with `gripSize` pays: the cheapest variant in that grip,
// with that variant's own "was" price. When no variant has the grip, the
// cheapest of any. `gripPrices` lists the grips that cost something else.
// variants: [{ price, compareAtPrice, gripSizes }]; prices of 0 are ignored.
export function pricesByGrip(variants, gripSize) {
  const valid = variants.filter(({ price }) => Number.isFinite(price) && price > 0);
  if (!valid.length) return null;
  const cheapest = (list) => {
    const best = list.reduce((low, variant) => (variant.price < low.price ? variant : low));
    return { price: best.price, compareAtPrice: best.compareAtPrice > best.price ? best.compareAtPrice : null };
  };
  const byGrip = new Map([...new Set(valid.flatMap((variant) => variant.gripSizes))].sort()
    .map((grip) => [grip, cheapest(valid.filter((variant) => variant.gripSizes.includes(grip)))]));
  const main = byGrip.get(gripSize) ?? cheapest(valid);
  const others = [...byGrip].filter(([, entry]) => entry.price !== main.price);
  return { ...main, ...(others.length ? { gripPrices: Object.fromEntries(others) } : {}) };
}
