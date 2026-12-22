import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { sectionCount } from "../app/lib/section-count.js";

const source = (path) => readFile(new URL(`../app/ui/${path}`, import.meta.url), "utf8");

test("the best price on every product card is a link to the store, through /go/", async () => {
  const through = /href=\{outboundHref\(offer\.id\)\} target="_blank" rel=\{outboundRel\}/.source;
  for (const [file, className] of [["ShoeMarket.tsx", "accessory-card-price"], ["BallMarket.tsx", "accessory-card-price"], ["AccessoryMarket.tsx", "accessory-card-price"], ["StringMarket.tsx", "string-card-price"], ["SpecialEditionMarket.tsx", "special-price-link"]]) {
    const ui = await source(file);
    assert.match(ui, new RegExp(`<a className="${className}" ${through}>`), file);
    assert.doesNotMatch(ui, new RegExp(`<div className="${className}"`), file);
  }
});

test("the racquet pop-up leads with the lowest price and its store link, and the alert form starts closed", async () => {
  const dialogs = await source("RacquetDialogs.tsx");
  assert.match(dialogs, /<a className="racquet-dialog-best" href=\{outboundHref\(best\.id\)\} target="_blank" rel=\{outboundRel\}>/);
  assert.ok(dialogs.indexOf("racquet-dialog-best") < dialogs.indexOf("racquet-dialog-tabs"), "the price comes before the tabs");
  assert.ok(dialogs.indexOf("racquet-dialog-tabs") < dialogs.indexOf("<PriceAlertControl"), "the alert form comes after them");
  const alert = await source("PriceAlertControl.tsx");
  assert.match(alert, /<details className="price-alert" open=\{open\}/);
  assert.match(alert, /useState\(Boolean\(defaultOpen\)\)/);
  assert.match(dialogs, /<PriceAlertControl key=\{modelKey\} modelKey=\{modelKey\} target=\{target\} currentPrice=\{alertPrice\} followsGrip=\{otherGrip\} defaultOpen=\{alertOpen\}/);
  // A pre-order listing is not headed "Best price": racquet offers always arrive as in stock, so the title decides.
  assert.match(dialogs, /preorderTitle\.test\(best\.title\) \? "Pre-order price" : "Best price"/);
  // The bell on a racquet card still opens the form ready to fill in.
  assert.match(await source("RacquetBrowser.tsx"), /className="target-alert" onClick=\{\(\) => cards\.onOpenAlert\(modelKey\)\}/);
  const app = await source("BaselineApp.tsx");
  assert.match(app, /alertOpen=\{racquetAlertOpen\}/);
  // Alerts follow the priced grip, so the form is given that grip's price, not the visitor's.
  assert.match(app, /uniqueRetailerOffers\(\(dashboard\?\.offers \?\? \[\]\)\.filter\(\(offer\) => offer\.modelKey === retailerModelKey && offer\.inStock && offer\.currentPrice !== null\)\)\[0\]\?\.currentPrice \?\? null/);
  assert.match(app, /const openRacquetAlert = \(modelKey: string\) => \{ setRacquetTab\("specs"\); setRacquetAlertOpen\(true\); setRetailerModelKey\(modelKey\); \};/);
});

test("featured order lists racquets with a price before those without, and cards never wait long to appear", async () => {
  const browser = await source("RacquetBrowser.tsx");
  assert.match(browser, /return sort === "featured" \? \[\.\.\.sorted\.filter\(\(key\) => pricedKeys\.has\(key\)\), \.\.\.sorted\.filter\(\(key\) => !pricedKeys\.has\(key\)\)\] : sorted;/);
  assert.match(browser, /Math\.min\(index % cataloguePageSize, maxStaggeredCards\) \* 70/);
  assert.doesNotMatch(browser, /index \* 70/);
  assert.doesNotMatch(await source("UsedMarket.tsx"), /\$\{index \* 70\}ms/);
});

test("a section that lists part of its products says how many there are in all", async () => {
  assert.equal(sectionCount(6, 396), "6 of 396 products");
  assert.equal(sectionCount(5, 5), "5 products");
  assert.equal(sectionCount(1, 1), "1 product");
  for (const file of ["StringMarket.tsx", "AccessoryMarket.tsx"]) assert.match(await source(file), /sectionCount\(section\.groups\.length, totalIn\(section\.(type|category)\)\)/, file);
});
