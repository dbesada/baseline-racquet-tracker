import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { classify, classifyUsed, photoShowsOtherVersion } from "../app/lib/catalog-matching.js";
import { gripSizesIn, pricesByGrip } from "../app/lib/grip-size.js";
import { dashboardForGrip } from "../app/lib/grip-view.js";
import { historySummary } from "../app/lib/price-history.js";
import { modelNames } from "../app/lib/racquet-catalogue.js";
import { mergeMonitorState } from "../scripts/dashboard-build.mjs";
import { bestPrices } from "../scripts/price-alerts.mjs";

test("real store listings go to the right racquet, or to none", async () => {
  // Titles from the live check of Dec 21, 2026, each reviewed by hand. null: a
  // version Baseline does not track, which must not set another racquet's price.
  const titles = JSON.parse(await readFile(new URL("./fixtures/listing-titles.json", import.meta.url), "utf8"));
  assert.ok(titles.length > 300);
  const wrong = titles.filter(([title, modelKey]) => classify(title) !== modelKey).map(([title, modelKey]) => `${title}: expected ${modelKey}, got ${classify(title)}`);
  assert.deepEqual(wrong, []);
});

test("every racquet's own name matches itself", () => {
  // An unlabelled TF40 305 may be the previous version, so it needs "V3" or a year.
  const needsVersion = new Set(["tf40-305", "tf40-305-18x20"]);
  for (const [modelKey, name] of Object.entries(modelNames)) {
    assert.equal(classify(needsVersion.has(modelKey) ? `${name} V3` : name), modelKey, name);
  }
});

test("a listing that names another generation or variant is not priced as the current racquet", () => {
  for (const title of [
    "Yonex EZONE 98 9th Gen", "Yonex VCORE 100L Sand Beige", "Yonex EZONE 98 v7", "Yonex VCORE 98L (7th generation)", "Yonex VCORE 95 (2023)",
    "Yonex VCORE 98 Tour (2023)", "Wilson Pro Staff 97 v15", "Wilson Shift 99 Pro V1", "Babolat Pure Strike 16x19 (3rd Gen.)",
    "Dunlop CX 200 OS 2024", "Dunlop CX 200 18x20 2027", "Dunlop FX 500 Lite", "Tecnifibre TF-40 305 16M", "Babolat Pure Aero 98 (Gen 9) x 2 Matched Pair",
    "Babolat Pure Strike 98 16/19 (305g) 101406-323", "Tecnifibre TF40 (305g) 16x19 14TF430563",
    // As the price check reads them, with the variant's grip after the title.
    "Babolat Pure Strike 16x19 (3rd Gen.) 4 3/8", "Babolat Pure Strike Tour (3rd Gen.) 4 1/4", "Babolat Pure Strike 100 2019", "Babolat Pure Strike 18x20 (2020)",
    "Yonex 22 EZONE 105", "Yonex EZONE 98+ (2022)", "Babolat Pure Drive+ (2021)", "Babolat Pure Drive Super Light (Gen 11)",
  ]) assert.equal(classify(title), null, title);
  for (const [title, modelKey] of [
    ["Yonex VCORE 100 Alpha SL Strung (8th Gen.)", "vcore-alpha"], ["Yonex EZONE 98 (8th Gen.) Blast Blue", "ezone-98"], ["Yonex EZONE 98 v8 Espresso Brown", "ezone-98"],
    ["Yonex EZONE 98 7th generation", "ezone-98-2022"], ["Babolat Pure Aero+ GEN 9 2026", "pure-aero-plus"], ["Babolat Pure Drive + gen 11", "pure-drive-plus"],
    ["Babolat Pure Drive Gen 11 + Backpack", "pure-drive-100"], ["Head Boom MP UL Alternate", "boom-mp-ul-2026"], ["Wilson RF 01 Future 280g", "rf-01-future"], ["RF 01 Future", "rf-01-future"], ["Wilson RF 01 300g", "rf-01"], ["Wilson RF 01 Pro (320g)", "rf-01-pro"], ["Wilson Clash 100 V3.0", "clash-100"], ["Wilson Pro Staff X v.14", "pro-staff-x"],
    ["Head Radical MP 2025 Unstrung (231015) 2 (4 1/4'')", "radical-mp-2025"], ["Babolat Pure Strike 98 16x19 4th Gen 4 3/8", "pure-strike-98"], ["Wilson Clash 100 v3 L2 (4 1/4)", "clash-100"],
  ]) assert.equal(classify(title), modelKey, title);
  assert.equal(classifyUsed("Babolat Pure Drive Plus Grip 3"), "pure-drive-plus");
  assert.equal(classifyUsed("Babolat Pure Aero + grip 4 3/8 gen 9"), "pure-aero-plus");
});

test("a store photo gives the version away when the title does not", () => {
  const cdn = (name) => `https://cdn.shopify.com/s/files/1/${name}?v=1757706034&width=900`;
  for (const [title, modelKey, photo] of [["Head Speed MP Unstrung", "speed-mp", "Head_SpeedMP_2024_Tennis_Racket_1.png"], ["Yonex VCORE 98", "vcore-98", "vcore982023_1024x1024_jpg.webp"], ["Yonex VCORE 100L", "vcore-100l", "07vc100l_in_1024x1024_jpg.webp"], ["VCORE ACE", "vcore-ace", "Vcore2023_6fa5fc84.jpg"]]) {
    assert.equal(photoShowsOtherVersion(title, modelKey, cdn(photo)), true, photo);
  }
  for (const [title, modelKey, photo] of [["Head Speed MP Unstrung", "speed-mp", "Head_Speed_MP_2026_1.png"], ["Boom MP", "boom-mp", "Screenshot2025-11-14at1.28.32PM.png"], ["Head Speed MP 2026", "speed-mp", "Head_SpeedMP_2024.png"], ["Yonex VCORE 98", "vcore-98", "08VC98.webp"], ["Yonex VCORE 98", "vcore-98", "a1b2c3.jpg"]]) {
    assert.equal(photoShowsOtherVersion(title, modelKey, cdn(photo)), false, `${title} ${photo}`);
  }
  assert.equal(photoShowsOtherVersion("Yonex VCORE 98", "vcore-98", undefined), false);
});

test("a 4 in grip is not read from the start of a longer size", () => {
  for (const [text, sizes] of [
    ["4 3/8", ["L3"]], ["L3 (4 3/8)", ["L3"]], ["4-3/8", ["L3"]], ["4⅜", ["L3"]], ["300g / 4 1/4 (L2)", ["L2"]], ["1 (4 1/8\") XS", ["L1"]], ["4 1/2", ["L4"]],
    ["L4", ["L4"]], ["Grip 4", ["L4"]], ["Grip 4 3/8", ["L3"]], ["L0", ["L0"]], ["0 (4\") XXS", ["L0"]], ["4 inch", ["L0"]], ["4", ["L0"]], ["4 1/4 4 3/8", ["L2", "L3"]], ["4 (4 1/2\") L", ["L4"]], ["4 1/2 (4)", ["L4"]], ["2 (4 1/4'')", ["L2"]], ["0 (4\") XXS 4 (4 1/2\") L", ["L0", "L4"]],
    ["Default Title", []], ["G310", []], ["Pack of 4 balls", []],
  ]) assert.deepEqual(gripSizesIn(text), sizes, text);
});

test("a price is the one for the shopper's grip, and never zero", () => {
  const variants = [
    { price: 0, compareAtPrice: 300, gripSizes: ["L3"] },
    { price: 269.99, compareAtPrice: NaN, gripSizes: ["L1"] },
    { price: 279.99, compareAtPrice: 329.99, gripSizes: ["L3"] },
    { price: 289.99, compareAtPrice: 0, gripSizes: ["L3"] },
  ];
  assert.deepEqual(pricesByGrip(variants, "L3"), { price: 279.99, compareAtPrice: 329.99, gripPrices: { L1: { price: 269.99, compareAtPrice: null } } });
  assert.equal(pricesByGrip(variants, "L2").price, 269.99, "no L2: the cheapest of any grip");
  assert.equal(pricesByGrip([variants[0]], "L3"), null);
  assert.deepEqual(pricesByGrip([variants[2]], "L3"), { price: 279.99, compareAtPrice: 329.99 }, "one price for every grip needs no list");
  const zero = { modelKey: "pure-aero-98", store: "A", price: 0, inStock: true };
  assert.deepEqual(bestPrices({ offers: { a: zero, b: { ...zero, store: "B", price: 349 } } }).get("pure-aero-98"), { price: 349, store: "B" });
  const days = ["2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28"].map((day, index) => ({ day, low: index === 1 ? 0 : 349 }));
  assert.equal(historySummary(days, 349, "2026-10-28").low30, 349);
});

test("choosing a grip shows only prices and stores for that grip", () => {
  const offer = (id, modelKey, price, gripSizes, extra = {}) => ({ id, modelKey, store: id, title: `Racquet ${id}`, url: `https://${id}.example/x`, price, gripSizes, ...extra });
  const dashboard = mergeMonitorState({ gripSize: "L3" }, {
    checkedAt: "2026-12-21T12:00:00.000Z",
    gripSize: "L3",
    offers: {
      a: offer("a", "blade-v9", 199, ["L3"]),
      b: offer("b", "blade-v9", 219, ["L2", "L3"], { gripPrices: { L2: { price: 209, compareAtPrice: 260 } } }),
      c: offer("c", "ezone-98", 359, ["L3", "L4"]),
      d: offer("d", "other-sale", 99, ["L3"], { compareAtPrice: 150, imageUrl: "https://d.example/d.jpg" }),
    },
    otherGripOffers: [offer("e", "blade-v9", 189, ["L1", "L2"]), offer("f", "other-sale", 79, ["L2"], { compareAtPrice: 120, imageUrl: "https://f.example/f.jpg" }), offer("g", "clash-100", 280, ["L1"])],
  });
  assert.equal(dashboard.pricedGripSize, "L3");
  const l3 = dashboardForGrip(dashboard);
  assert.deepEqual(l3.offers.map((entry) => entry.id), ["a", "b", "c", "d"], "the default grip is unchanged");
  assert.deepEqual(l3.saleOffers.map((entry) => [entry.id, entry.imageUrl]), [["d", "https://d.example/d.jpg"]]);
  assert.deepEqual(l3.gripsElsewhere, { "clash-100": ["L1"] });
  const l2 = dashboardForGrip({ ...dashboard, gripSize: "L2" });
  assert.deepEqual(l2.offers.map((entry) => [entry.id, entry.currentPrice]), [["b", 209], ["e", 189], ["f", 79]]);
  assert.equal(l2.offers[0].compareAtPrice, 260);
  assert.deepEqual(l2.saleOffers.map((entry) => [entry.id, entry.imageUrl]), [["f", "https://f.example/f.jpg"]]);
  assert.deepEqual(l2.gripsElsewhere, { "ezone-98": ["L3", "L4"], "clash-100": ["L1"] });
  assert.equal(dashboardForGrip({ ...dashboard, gripSize: "L2", specialOffers: [dashboard.offers[1]] }).specialOffers[0].currentPrice, 209);
  // Data published before this change has unreliable grip lists: shown as it is.
  const older = { gripSize: "L2", offers: dashboard.offers, saleOffers: [] };
  assert.equal(dashboardForGrip(older), older);
});
