import { pickSaleOffers } from "./sale-rack.js";

// The dashboard as a shopper with their grip size sees it. The price check
// publishes prices for one grip (`pricedGripSize`, L3), the grips that cost
// something else (`gripPrices`), and offers that do not come in that grip
// (`otherGripOffers`). Price history and alerts always follow the priced grip.
//
// Adds `gripsElsewhere`: for each racquet no store has in this grip, the grips
// it can be bought in.
export function dashboardForGrip(dashboard) {
  // Data published before Dec 22, 2026 read "4 3/8" as L0 too: show it as it is.
  if (!dashboard.pricedGripSize) return dashboard;
  const grip = dashboard.gripSize;
  const everyGrip = [...dashboard.offers, ...(dashboard.otherGripOffers ?? [])];
  const isPricedGrip = grip === dashboard.pricedGripSize;
  const forGrip = (offer) => {
    const own = offer.gripPrices?.[grip];
    return own ? { ...offer, currentPrice: own.price, compareAtPrice: own.compareAtPrice, previousPrice: null } : offer;
  };
  const offers = isPricedGrip ? dashboard.offers : everyGrip.filter((offer) => offer.gripSizes.includes(grip)).map(forGrip);
  const stocked = new Set(offers.map((offer) => offer.modelKey));
  const elsewhere = new Map();
  for (const offer of everyGrip) {
    if (offer.modelKey === "other-sale" || stocked.has(offer.modelKey)) continue;
    if (!elsewhere.has(offer.modelKey)) elsewhere.set(offer.modelKey, new Set());
    for (const size of offer.gripSizes) elsewhere.get(offer.modelKey).add(size);
  }
  return {
    ...dashboard,
    offers,
    // The special editions page lists every grip on purpose, so only prices change.
    ...(dashboard.specialOffers ? { specialOffers: dashboard.specialOffers.map(forGrip) } : {}),
    saleOffers: isPricedGrip ? dashboard.saleOffers : pickSaleOffers(offers),
    gripsElsewhere: Object.fromEntries([...elsewhere].map(([modelKey, sizes]) => [modelKey, [...sizes].sort()])),
  };
}
