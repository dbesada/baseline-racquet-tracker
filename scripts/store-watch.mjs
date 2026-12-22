// Notices when a store stops giving prices. The price check never fails for
// one store, so without this a broken store goes unseen: its saved prices
// simply disappear after 24 hours.
//
// Each check compares a store's listings with its usual count, per part of the
// site (racquets, strings, …). Once a store has been down for a day it
// gets one warning, and no more until it has recovered.

const hourMs = 60 * 60 * 1000;
// A day, allowing for a check that starts a little early.
const waitMs = 23.5 * hourMs;

// The lists of results in the price check's state file.
const resultLists = {
  racquets: "retailerResults",
  strings: "stringSourceResults",
  accessories: "accessorySourceResults",
  balls: "ballSourceResults",
  shoes: "shoeSourceResults",
  used: "usedSourceResults",
};

// "ATR Sports used inventory" → "ATR Sports"; "Kijiji: Wilson racquet" → "Kijiji".
const storeName = (result) => String(result.store ?? result.source ?? "").split(":")[0].replace(/ used inventory$/, "");

// One row per store and part of the site. A store can have several feeds or
// searches for one part: they are added up, and it answered if any of them did.
function countsByStore(state) {
  const rows = new Map();
  for (const [part, list] of Object.entries(resultLists)) {
    for (const result of state[list] ?? []) {
      const store = storeName(result);
      if (!store || result.configured === false) continue;
      const key = `${part}|${store}`;
      const row = rows.get(key) ?? { store, part, count: 0, answered: false, error: null };
      row.count += result.offers ?? 0;
      row.answered ||= Boolean(result.ok);
      row.error ??= result.error?.replace(`${store}: `, "") || null;
      rows.set(key, row);
    }
  }
  return rows;
}

// The highest recent count, fading by 2% per check (about 15% a day), so a few
// sold-out listings don't lower it at once.
const nextUsual = (count, usual = 0) => Math.max(count, Math.round(usual * 98) / 100);
// Nothing at all, or under 30% of the usual count.
const isLow = (count, usual) => usual > 0 && (count === 0 || (usual >= 10 && count < usual * 0.3));
// A store with only a few listings can simply sell out, so it is left alone
// unless it also fails to answer.
const isWatched = (row) => row.usual >= (row.answered ? 5 : 3);

// The next `storeWatch`, from the one in the previous state and this check's
// results. Stores that are no longer checked drop out of it.
export function updateStoreWatch(previousWatch, state) {
  const { checkedAt } = state;
  const now = Date.parse(checkedAt);
  const watch = {};
  for (const [key, row] of countsByStore(state)) {
    const before = previousWatch?.[key];
    // After a warning about a partial drop, the smaller count is the new usual.
    const settled = before?.warnedCount > 0 && row.count > 0;
    const low = !settled && isLow(row.count, before?.usual ?? 0);
    watch[key] = low
      ? { ...row, usual: before.usual, lastGoodAt: before.lastGoodAt, lowSince: before.lowSince ?? checkedAt, warnedAt: before.warnedAt ?? null, warnedCount: before.warnedCount ?? null }
      : { ...row, usual: nextUsual(row.count, settled ? 0 : before?.usual), lastGoodAt: row.count ? checkedAt : null, lowSince: null, warnedAt: null, warnedCount: null };
  }
  const watched = Object.values(watch).filter(isWatched);
  const low = watched.filter((row) => row.lowSince);
  // Most stores answering with empty lists empties the site at once, so that
  // can't wait. (A store that doesn't answer keeps its saved prices for a day.)
  const wait = low.filter((row) => row.answered).length > watched.length / 2 ? 0 : waitMs;
  const due = new Set(low.filter((row) => !row.warnedAt && now - Date.parse(row.lowSince) >= wait).map((row) => row.store));
  // One warning covers every part of the store that is down.
  for (const row of Object.values(watch)) {
    if (row.lowSince && !row.warnedAt && due.has(row.store)) Object.assign(row, { warnedAt: checkedAt, warnedCount: row.count });
  }
  return watch;
}

function byStore(rows) {
  const stores = new Map();
  for (const row of rows) {
    const entry = stores.get(row.store) ?? { store: row.store, parts: [], count: 0, usual: 0, lastGoodAt: null, error: null };
    entry.parts.push(row.part);
    entry.count += row.count;
    entry.usual += Math.round(row.usual);
    if (row.lastGoodAt && !(entry.lastGoodAt > row.lastGoodAt)) entry.lastGoodAt = row.lastGoodAt;
    entry.error ??= row.error;
    stores.set(row.store, entry);
  }
  return [...stores.values()];
}

// Stores whose warning is due in this very check.
export function newStoreWarnings(state) {
  return byStore(Object.values(state.storeWatch ?? {}).filter((row) => row.warnedAt && row.warnedAt === state.checkedAt));
}

// Every store with a gap now, for the admin site: those that stopped first,
// then those that have given nothing since the watch began. Most stores never
// have used racquets, so an empty used list is only shown when it had some.
export function quietStores(state) {
  const rows = Object.values(state.storeWatch ?? {});
  return [
    ...byStore(rows.filter((row) => row.lowSince)),
    ...byStore(rows.filter((row) => !row.lowSince && !row.count && row.part !== "used")),
  ];
}

// Error texts come from outside: kept to one short line, so they can't start
// a new workflow command or output in the GitHub run.
const oneLine = (value) => String(value).replace(/\s+/g, " ").trim().slice(0, 240);
const torontoDay = (value) => new Date(value).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });

// The short text used as the failed job's name (GitHub's email shows it), and
// one line per store for the run's page.
export function describeWarnings(warnings) {
  const named = warnings.slice(0, 3).map(({ store, parts }) => `${store} (${parts.join(", ")})`);
  if (warnings.length > 3) named.push(`${warnings.length - 3} more`);
  return {
    title: oneLine(`No prices from ${named.join("; ")}`),
    lines: warnings.map(({ store, parts, count, usual, lastGoodAt, error }) => oneLine(`${store}: ${count} of its usual ${usual} listings (${parts.join(", ")}). `
      + `Last normal check: ${lastGoodAt ? torontoDay(lastGoodAt) : "unknown"}. ${error ? `Error: ${error}` : count ? "It answers, but most listings are gone." : "It answers, but without listings."}`)),
  };
}
