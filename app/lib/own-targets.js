// Target prices in the public beta. Every racquet starts with the target
// Baseline publishes; a visitor's own target is one they changed from it.

/**
 * The targets worth saving on the visitor's device: only the ones that differ
 * from the published targets, so later changes to those still reach them.
 * @param {Record<string, number>} [targets]
 * @param {Record<string, number>} [published]
 */
export function changedTargets(targets = {}, published = {}) {
  return Object.fromEntries(Object.entries(targets).filter(([key, value]) => published[key] !== value));
}

/**
 * True when the target for this racquet is the visitor's own. The owner's
 * admin view has no published copy: every target there is the owner's.
 * @param {Record<string, number> | undefined} targets
 * @param {Record<string, number> | undefined} published
 * @param {string} key
 */
export function isOwnTarget(targets, published, key) {
  if (!published) return true;
  return targets?.[key] !== undefined && targets[key] !== published[key];
}
