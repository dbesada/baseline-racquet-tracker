// Wording for the price alert form in a racquet's pop-up.

// A target alert saved at or above today's price is stored as already met
// (scripts/price-alerts.mjs and cloudflare/worker.js), so it stays quiet until
// the price goes above the target and comes back down. `currentPrice` is
// today's best price when the page knows it, otherwise null.
export function targetAlreadyMet(target, currentPrice) {
  return Number.isFinite(currentPrice) && currentPrice > 0 && Number.isFinite(target) && target > 0 && currentPrice <= target;
}

// The target the form starts with: the suggested one, unless the price has
// already reached it.
export function startingTarget(target, currentPrice) {
  return target > 0 && !targetAlreadyMet(target, currentPrice) ? String(target) : "";
}

// What the form says once an alert is saved. `format` writes a number as a
// price. `grip`: the grip alerts are priced in, when it is not the visitor's.
export function savedAlertMessage(mode, target, currentPrice, format, grip) {
  if (mode !== "target") return "We'll notify you whenever the best price drops.";
  if (targetAlreadyMet(target, currentPrice)) {
    return `Saved, but the ${grip ? `${grip} ` : ""}price is already ${format(currentPrice)}. This alert stays quiet until the price goes above ${format(target)} and comes back down. To hear about the next drop, choose "On any price drop".`;
  }
  return `We'll notify you when it's ${format(target)} or less.`;
}
