// Shareable racquet links: #racquet-<model key> opens that racquet's pop-up.

const prefix = "#racquet-";

/** @param {string} modelKey */
export function racquetHash(modelKey) {
  return `${prefix}${encodeURIComponent(modelKey)}`;
}

/**
 * How the address follows a racquet pop-up that is opening:
 *   "keep"    the address already names it (a shared link, or Forward);
 *   "replace" another racquet is open, or this history step was added for an
 *             earlier racquet and is reused;
 *   "push"    add one history step, so Back closes the pop-up.
 * @param {string} currentHash
 * @param {string} modelKey
 * @param {{ racquetOpen: boolean, onRacquetStep: boolean }} state
 * @returns {"keep" | "replace" | "push"}
 */
export function racquetStepFor(currentHash, modelKey, { racquetOpen, onRacquetStep }) {
  if (currentHash === racquetHash(modelKey)) return "keep";
  return racquetOpen || onRacquetStep ? "replace" : "push";
}

/** The model key in a #racquet-… address, or null. @param {string} hash */
export function racquetKeyFromHash(hash) {
  if (typeof hash !== "string" || !hash.startsWith(prefix)) return null;
  try {
    const key = decodeURIComponent(hash.slice(prefix.length));
    return /^[a-z0-9-]{1,80}$/.test(key) ? key : null;
  } catch {
    return null;
  }
}
