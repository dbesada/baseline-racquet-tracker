import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { matchesNameSearch } from "../app/lib/name-search.js";
import { changedTargets, isOwnTarget } from "../app/lib/own-targets.js";
import { trendBarHeights, trendSummary } from "../app/lib/price-trend.js";
import { racquetOffersOnScreen, sourceHealthLine, stalePriceCount } from "../app/lib/source-health-text.js";
import { sortStringGroups, stringShelfOrder } from "../app/lib/string-order.js";
import { glossary } from "../app/ui/glossary.js";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const dollars = (value) => `$${value.toFixed(2)}`;

test("only the targets a visitor changed are saved, and only those count as theirs", () => {
  const published = { "blade-v9": 300, "ezone-98": 280, "speed-mp": 260 };
  const targets = { "blade-v9": 300, "ezone-98": 250, "speed-mp": 260 };
  assert.deepEqual(changedTargets(targets, published), { "ezone-98": 250 });
  assert.deepEqual(changedTargets(published, published), {}, "an untouched table saves nothing");
  assert.deepEqual(changedTargets({ "blade-v9": 200 }, {}), { "blade-v9": 200 }, "a used target with no published value is the visitor's");
  assert.deepEqual(changedTargets(undefined, published), {});

  assert.equal(isOwnTarget(targets, published, "ezone-98"), true);
  assert.equal(isOwnTarget(targets, published, "blade-v9"), false, "a published target is a suggestion, not the visitor's choice");
  assert.equal(isOwnTarget(targets, published, "not-a-racquet"), false);
  assert.equal(isOwnTarget(targets, undefined, "blade-v9"), true, "in the owner's admin view every target is the owner's");
});

test("the public page saves own targets only and words a published target as a suggestion", async () => {
  const [catalogue, browser, hero, dialogs] = await Promise.all([
    read("app/ui/baseline-catalogue.ts"), read("app/ui/RacquetBrowser.tsx"), read("app/ui/RetailHero.tsx"), read("app/ui/RacquetDialogs.tsx"),
  ]);
  assert.match(catalogue, /publishedTargets: dashboard\.targets,\s*publishedUsedTargets: dashboard\.usedTargets,/);
  // A browser holding the old whole table is trimmed when it loads, without failing where storage is blocked.
  assert.match(catalogue, /const targets = changedTargets\(preferences\.targets, dashboard\.targets\);\s*const usedTargets = changedTargets\(preferences\.usedTargets, dashboard\.usedTargets\);/);
  assert.match(catalogue, /try \{ writePublicPreferences\(\{ \.\.\.preferences, targets, usedTargets \}\); \} catch \{/);
  assert.match(catalogue, /targets: \{ \.\.\.dashboard\.targets, \.\.\.targets \},\s*usedTargets: \{ \.\.\.dashboard\.usedTargets, \.\.\.usedTargets \},/);
  assert.match(catalogue, /targets: changedTargets\(dashboard\.targets, dashboard\.publishedTargets\),\s*usedTargets: changedTargets\(dashboard\.usedTargets, dashboard\.publishedUsedTargets\),/);
  assert.match(browser, /!data\?\.publicPreview \? "Target price" : isOwnTarget\(data\.targets, data\.publishedTargets, modelKey\) \? "Your target" : "Suggested target"/);
  assert.match(hero, /\{selected\.delta <= 0 \? "below target" : "above target"\}/, "the home chip stays short: a longer one overflows the card on small phones");
  assert.match(dialogs, /isOwnTarget\(data\?\.targets, data\?\.publishedTargets, modelKey\) \? "Your target" : "Suggested target"/);
  assert.doesNotMatch(glossary["target-public"].title, /your/i);
  assert.match(glossary["target-public"].text, /suggested by Baseline/);
});

test("a racquet card says Watching only for the watchlist and does not repeat its spec source", async () => {
  const browser = await read("app/ui/RacquetBrowser.tsx");
  assert.match(browser, /const statusLabel = belowTarget \? "Target hit" : releaseLabel \?\? \(data\?\.modelOrder\.includes\(modelKey\) \? "Watching" : null\);/);
  assert.match(browser, /\{statusLabel && <span className=\{`deal-pill /);
  assert.match(browser, /\{validation\.tone !== "consensus" && <span>Specs: \{spec\?\.source \?\? "Catalogue fallback"\}<\/span>\}/, "the consensus badge already says the same thing");
});

test("the name search needs every typed word, in any order, and ignores case and punctuation", () => {
  assert.equal(matchesNameSearch("", "Babolat", "RPM Blast"), true, "an empty search matches everything");
  assert.equal(matchesNameSearch("   ", "Babolat"), true);
  assert.equal(matchesNameSearch("rpm blast", "Babolat", "RPM Blast 17 Tennis String Set"), true);
  assert.equal(matchesNameSearch("blast babolat", "Babolat", "RPM Blast 17"), true);
  assert.equal(matchesNameSearch("rpm power", "Babolat", "RPM Blast 17"), false);
  assert.equal(matchesNameSearch("gel resolution", "Asics", "Men's Gel-Resolution X"), true);
  assert.equal(matchesNameSearch("gelresolution", "Asics", "Men's Gel-Resolution X"), true);
  assert.equal(matchesNameSearch("Gel-Resolution", "Asics", "Mens GelResolution 9"), true, "a typed word may sit inside a longer one");
  assert.equal(matchesNameSearch("technifibre", "Tecnifibre", "X-One Biphase"), false, "no guessing at misspellings");
  assert.equal(matchesNameSearch("volkl", "Völkl", "Cyclone 17"), true, "accents do not matter");
  assert.equal(matchesNameSearch("1.25", "Luxilon", "ALU Power 1.25"), true);
  assert.equal(matchesNameSearch("alu", undefined, "Luxilon ALU Power"), true);
  assert.equal(matchesNameSearch("reso", "Asics", "Men's Gel-Resolution X"), true, "a word still being typed");
  // Stores write some names as one word: letters are also found inside a longer word.
  assert.equal(matchesNameSearch("tour pro", "Yonex", "Yonex Polytour Pro 125"), true);
  assert.equal(matchesNameSearch("poly tour 125", "Yonex", "Yonex Polytour Pro 125"), true);
  assert.equal(matchesNameSearch("court lite 4", "Nike", "NikeCourt Lite 4"), true);
  assert.equal(matchesNameSearch("sonic", "adidas", "adidas Adizero Ubersonic 5"), true);
  assert.equal(matchesNameSearch("gel resolution asics", "Asics", "Asics GelResolution 9"), true);
  // Numbers must start a word, so a gauge or version does not match part of another number.
  assert.equal(matchesNameSearch("17", "Babolat", "RPM Blast 117"), false);
  assert.equal(matchesNameSearch("9", "Asics", "Court FF 3 1995"), false);
  assert.equal(matchesNameSearch("9", "Asics", "Gel-Resolution 9"), true);
  assert.equal(matchesNameSearch("man", "Brand", "Woman's Trainer"), false);
  for (const query of ["mens", "men", "mens gel resolution"]) {
    assert.equal(matchesNameSearch(query, "Asics", "Men's Gel-Resolution X"), true, query);
    assert.equal(matchesNameSearch(query, "Asics", "Women's Gel-Resolution X"), false, `${query} must not find a women's shoe`);
  }
  assert.equal(matchesNameSearch("womens", "Asics", "Women's Gel-Resolution X"), true);
  assert.equal(matchesNameSearch("ff3", "Asics", "Court FF 3"), true, "a typed word may run across a space in the name");
  assert.equal(matchesNameSearch("gel resolution", "Asics", "GelResolution 9"), true, "and typed words may be one word in the name");
  for (const query of ["ヨネックス", "!!!", "½"]) assert.equal(matchesNameSearch(query, "Yonex", "Poly Tour Pro"), false, `${query}: nothing searchable is not a match for everything`);
  // A string card covers several gauges and package listings: the page passes its format, gauges and every listing title.
  const card = ["Babolat", "Babolat RPM Blast 16 Tennis String Set", "Polyester", "Set", "16 16g gauge", "17 17g gauge", "Babolat RPM Blast 16 Tennis String Set", "Babolat RPM Blast 17 Black 12m"];
  assert.equal(matchesNameSearch("rpm blast 17", ...card), true);
  assert.equal(matchesNameSearch("rpm blast 17g", ...card), true);
  assert.equal(matchesNameSearch("rpm blast 17 gauge", ...card), true);
  assert.equal(matchesNameSearch("rpm blast black", ...card), true);
  assert.equal(matchesNameSearch("rpm blast 18", ...card), false);
});

test("the strings and shoes pages have a name search, and shoes open at the lowest price", async () => {
  const [strings, shoes] = await Promise.all([read("app/ui/StringMarket.tsx"), read("app/ui/ShoeMarket.tsx")]);
  for (const source of [strings, shoes]) assert.match(source, /<label className="market-search"><span>Search<\/span><input type="search"/);
  assert.match(strings, /matchesNameSearch\(search, group\.brand, group\.title, group\.type, group\.format, \.\.\.group\.gauges\.filter\(\(gauge\) => gauge !== "Not listed"\)\.map\(\(gauge\) => `\$\{gauge\} \$\{gauge\}g gauge`\), \.\.\.group\.offers\.map\(\(offer\) => offer\.title\)\)/);
  assert.match(shoes, /matchesNameSearch\(search, group\.brand, group\.title, shoeSearchWords\(group\), \.\.\.group\.offers\.map\(\(offer\) => offer\.title\)\)/);
  assert.match(shoes, /group\.gender === "Junior" \? "kids jr youth" : ""/);
  assert.match(shoes, /group\.key\.endsWith\(":wide"\) \? "wide" : ""/);
  assert.match(shoes, /const defaultShoeSort: ShoeSort = "price-asc";/);
  assert.match(shoes, /useState<ShoeSort>\(defaultShoeSort\)/);
  assert.match(shoes, /setSort\(defaultShoeSort\);/, "Clear returns to the default order");
  assert.match(strings, /<option value="featured">Sets first<\/option><option value="price-asc">Price: low to high<\/option>/);
});

test("strings list sets before reels inside each type, and sort by price inside each type", () => {
  const group = (type, format, brand, title, currentPrice, compareAtPrice = null) => ({ type, format, brand, title, bestOffer: { currentPrice, compareAtPrice } });
  const groups = [
    group("Polyester", "Reel", "Babolat", "RPM Blast Reel", 299.95),
    group("Multifilament", "Set", "Wilson", "NXT 16", 24, 30),
    group("Polyester", "Half set", "Yonex", "Poly Tour Pro half", 9),
    group("Polyester", "Set", "Luxilon", "ALU Power", 22.95),
    group("Polyester", "Single package", "Head", "Lynx Pack", 15, 25),
    group("Polyester", "Set", "Babolat", "RPM Blast", 19.95),
  ];
  const typeOrder = ["Polyester", "Multifilament"];
  const titles = (sort) => sortStringGroups(groups, sort, typeOrder).map((entry) => entry.title);
  assert.deepEqual(stringShelfOrder, ["Set", "Single package", "Half set", "Reel"]);
  assert.deepEqual(titles("featured"), ["RPM Blast", "ALU Power", "Lynx Pack", "Poly Tour Pro half", "RPM Blast Reel", "NXT 16"]);
  assert.deepEqual(titles("price-asc"), ["Poly Tour Pro half", "Lynx Pack", "RPM Blast", "ALU Power", "RPM Blast Reel", "NXT 16"]);
  assert.deepEqual(titles("price-desc"), ["RPM Blast Reel", "ALU Power", "RPM Blast", "Lynx Pack", "Poly Tour Pro half", "NXT 16"]);
  assert.deepEqual(titles("discount").slice(0, 2), ["Lynx Pack", "Poly Tour Pro half"], "the biggest saving leads, then the lowest price");
  assert.equal(groups[0].title, "RPM Blast Reel", "the list passed in is left as it was");
});

test("the price bars draw a higher price taller and describe themselves", () => {
  assert.deepEqual(trendBarHeights([]), []);
  assert.deepEqual(trendBarHeights([200, 200, 200]), [49, 49, 49], "an unchanged price is a level row");
  const [high, low, middle] = trendBarHeights([300, 200, 250]);
  assert.equal(high, 70);
  assert.equal(low, 28);
  assert.equal(middle, 49);
  assert.equal(trendSummary([], dollars, "L3"), "No price history yet (L3 grip)");
  assert.equal(trendSummary([200, 200], dollars, "L3"), "Lowest price unchanged at $200.00 (last 2 recorded days, L3 grip)");
  assert.equal(trendSummary([220, 210, 199], dollars, "L3"), "Lowest price down $21.00 to $199.00 (last 3 recorded days, L3 grip)");
  assert.equal(trendSummary([199, 220], dollars, "L2"), "Lowest price up $21.00 to $220.00 (last 2 recorded days, L2 grip)");
  assert.equal(trendSummary([200, 180, 200], dollars, "L3"), "Lowest price back at $200.00 (last 3 recorded days, L3 grip)");
  assert.equal(trendSummary([200], dollars, "L3"), "Lowest price $200.00 (1 recorded day, L3 grip)", "one day has nothing to compare with");
});

test("the status line warns only about earlier prices in the section on screen", () => {
  assert.deepEqual(sourceHealthLine({ failures: 0, staleHere: 0, checked: "2h ago" }), { tone: "healthy", text: "All stores up to date" });
  assert.deepEqual(sourceHealthLine({ failures: 17, staleHere: 0, checked: "2h ago" }), { tone: "healthy", text: "Last checked 2h ago" }, "a store that failed but shows no price here is not a warning");
  assert.deepEqual(sourceHealthLine({ failures: 17, staleHere: 12, checked: "2h ago" }), { tone: "partial", text: "12 prices here from an earlier check" });
  assert.deepEqual(sourceHealthLine({ failures: 1, staleHere: 1, checked: "5m ago" }), { tone: "partial", text: "1 price here from an earlier check" });
  assert.equal(stalePriceCount(undefined), 0);
  assert.equal(stalePriceCount([
    { sourceState: "stale", inStock: true, currentPrice: 100 },
    { sourceState: "stale", inStock: false, currentPrice: 100 },
    { sourceState: "stale", inStock: true, currentPrice: null },
    { sourceState: "fresh", inStock: true, currentPrice: 100 },
    { sourceState: "stale", currentPrice: 90 },
  ]), 2, "only prices a visitor can see are counted");
});

test("the status line counts the racquets on screen, not the whole catalogue", () => {
  const brandOf = (modelKey) => (modelKey.startsWith("blade") ? "Wilson" : modelKey.startsWith("pure") ? "Babolat" : null);
  const offer = (id, modelKey, title = id) => ({ id, modelKey, title, sourceState: "stale", inStock: true, currentPrice: 100 });
  const data = {
    modelOrder: ["blade-v9"],
    offers: [offer("a", "blade-v9"), offer("b", "blade-v9"), offer("c", "pure-aero-98"), offer("d", "ezone-98"), offer("s1", "other-sale", "Wilson Burn 100"), offer("s2", "other-sale", "Babolat Boost")],
    saleOffers: [offer("s1", "other-sale", "Wilson Burn 100"), offer("s2", "other-sale", "Babolat Boost")],
  };
  const ids = (view) => racquetOffersOnScreen(view, data, brandOf).map((entry) => entry.id).join(",");
  assert.equal(ids("all"), "a,b,s1,s2", "the watchlist and the sale rack under it");
  assert.equal(ids("catalogue"), "a,b,c,d", "every tracked racquet; the sale rack is not on that page");
  assert.equal(ids("Wilson"), "a,b,s1");
  assert.equal(ids("Babolat"), "c,s2");
  assert.equal(ids("Yonex"), "");
  assert.equal(racquetOffersOnScreen("all", {}, brandOf).length, 0, "nothing loaded yet");
  assert.equal(stalePriceCount(racquetOffersOnScreen("Babolat", data, brandOf)), 2);
  // A sale-rack listing that is also a watchlist racquet is counted once.
  assert.equal(racquetOffersOnScreen("all", { modelOrder: ["blade-v9"], offers: [offer("a", "blade-v9")], saleOffers: [offer("a", "blade-v9")] }, brandOf).length, 1);
});

test("the phone bottom bar scrolls after the page has redrawn, keeps the brand, and marks where you are", async () => {
  const [app, styles] = await Promise.all([read("app/ui/BaselineApp.tsx"), read("app/globals.css")]);
  assert.match(app, /const goToRetail = \(view: BrandViewKey \| null, anchor: string\) => \{\s*setActiveMarket\("retail"\);\s*if \(view\) setActiveBrand\(view\);\s*window\.requestAnimationFrame\(\(\) => document\.getElementById\(anchor\)\?\.scrollIntoView\(\{ behavior: "smooth" \}\)\);/);
  assert.match(app, /onClick=\{\(\) => goToRetail\(racquetBrandActive \? null : "catalogue", "browse-market"\)\}/, "Racquets keeps a chosen brand");
  assert.match(app, /onClick=\{\(\) => \{ if \(!racquetBrandActive\) setActiveBrand\("catalogue"\); catalogue\.resetPaging\(\); \}\}>Racquets</);
  assert.equal((app.match(/aria-current=\{/g) ?? []).length, 3);
  assert.match(styles, /\.mobile-dock button\[aria-current="page"\] \{ color: var\(--ink\); \}/);
});

test("the coach button shrinks past the top of the page and gives way to the phone comparison tray", async () => {
  const [app, coach, styles] = await Promise.all([read("app/ui/BaselineApp.tsx"), read("app/ui/BaselineCoach.tsx"), read("app/globals.css")]);
  assert.match(app, /setCoachCompact\(labelTimedOut \|\| window\.scrollY > coachCompactAfter\)/);
  assert.match(app, /compact=\{coachCompact\}/);
  assert.match(coach, /\$\{compact \? "compact" : ""\}/);
  assert.match(coach, /aria-label="Open Baseline Coach"/, "the round button keeps its name for screen readers");
  assert.match(styles, /\.coach-launch\.compact \.coach-launch-label, \.coach-launch\.compact \.coach-launch-short \{ display: none; \}/);
  assert.match(styles, /\.coach-launch\.raised \{ display: none; \}/);
});

test("phones: fields are 16px so iPhones do not zoom, and the price card comes before the start box", async () => {
  const styles = await read("app/globals.css");
  assert.match(styles, /@media \(max-width: 720px\) \{\s*select \{ min-height: 48px; font-size: 1rem !important; \}[^}]*\s*input \{ font-size: 16px !important; \}/);
  assert.match(styles, /\.top-grip-select select \{ width: 150px; min-height: 36px; padding: 6px 6px 6px 10px; font-size: 16px !important; \}/);
  assert.match(styles, /\.hero-copy \{ display: contents; \}\s*\.hero > \.court-card \{ order: 1; margin-top: 28px; \}\s*\.hero-copy > \.start-here \{ order: 2; margin-top: 22px; \}/);
});

test("the browse menu names shoes, and the intro says what Baseline compares", async () => {
  const [app, hero] = await Promise.all([read("app/ui/BaselineApp.tsx"), read("app/ui/RetailHero.tsx")]);
  assert.match(app, />Shoes &amp; more <span aria-hidden="true">/);
  assert.match(app, /\{ key: "shoes", label: "Shoes" \}/);
  assert.match(hero, /compares tennis racquet, string and shoe prices at Canadian stores every 3 hours/);
});

test("a shoe card shows the store's photo and falls back to the drawn tile", async () => {
  const [shoes, monitor] = await Promise.all([read("app/ui/ShoeMarket.tsx"), read("scripts/check-prices.mjs")]);
  assert.match(shoes, /if \(!imageUrl \|\| failed\) return <div className="accessory-mark shoe-mark" aria-hidden="true">/);
  assert.match(shoes, /<Image src=\{imageUrl\} alt="" width=\{84\} height=\{84\} unoptimized onError=\{\(\) => setFailed\(true\)\} \/>/);
  assert.match(shoes, /const photo = offer\.imageUrl;/, "the photo is the listing the price links to, never another colourway's");
  assert.match(monitor, /const imageUrl = listingPhoto\(product, null, origin, false, shoePhotoWidth\);/);
});
