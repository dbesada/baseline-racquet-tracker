import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { racquetHash, racquetKeyFromHash, racquetStepFor } from "../app/ui/racquet-link.js";

test("racquet links round-trip and reject anything that is not a model key", () => {
  assert.equal(racquetHash("blade-98-v9"), "#racquet-blade-98-v9");
  assert.equal(racquetKeyFromHash("#racquet-blade-98-v9"), "blade-98-v9");
  for (const hash of ["", "#top", "#racquet-", "#racquet-<script>", "#racquet-%E0%A4%A", "#racquet-Blade", "#racquet-a/b", null]) {
    assert.equal(racquetKeyFromHash(hash), null, String(hash));
  }
});

test("one history step per visit carries the open racquet, however many are opened", () => {
  const hash = racquetHash("blade-v9");
  const closed = { racquetOpen: false, onRacquetStep: false };
  assert.equal(racquetStepFor("", "blade-v9", closed), "push", "the first racquet opened from the page adds the step");
  assert.equal(racquetStepFor("#top", "blade-v9", closed), "push");
  assert.equal(racquetStepFor("#racquet-retired-model", "blade-v9", closed), "push", "an old link the page ignored is not a step of its own");
  assert.equal(racquetStepFor(hash, "blade-v9", closed), "keep", "a shared link, or Forward, already names the racquet");
  assert.equal(racquetStepFor(hash, "blade-v9", { racquetOpen: true, onRacquetStep: true }), "keep");
  assert.equal(racquetStepFor(racquetHash("ezone-98"), "blade-v9", { racquetOpen: true, onRacquetStep: true }), "replace", "going from one racquet to another");
  assert.equal(racquetStepFor(racquetHash("ezone-98"), "blade-v9", { racquetOpen: true, onRacquetStep: false }), "replace", "also when the first one came from a shared link");
  assert.equal(racquetStepFor("", "blade-v9", { racquetOpen: false, onRacquetStep: true }), "replace", "after closing with the X, the next racquet reuses the step");
});

test("the page opens a racquet from its link, keeps the address in step, and offers Copy link", async () => {
  const [app, dialogs] = await Promise.all([
    readFile(new URL("../app/ui/BaselineApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/RacquetDialogs.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(app, /window\.addEventListener\("hashchange", openFromLink\)/);
  assert.match(app, /if \(modelKey && modelNames\?\.\[modelKey\]\) \{ setRacquetTab\("specs"\); setRacquetAlertOpen\(false\); setRetailerModelKey\(modelKey\); \}/, "only known racquets open");
  assert.match(app, /if \(step === "replace"\) window\.history\.replaceState\(window\.history\.state, "", racquetHash\(retailerModelKey\)\);/);
  assert.match(app, /else if \(linkedRacquet\.current && racquetKeyFromHash\(window\.location\.hash\)\) \{\s*window\.history\.replaceState\(window\.history\.state, "", page\);/, "closing clears only a racquet link the page set, and keeps the step's mark");
  // Back closes a racquet opened from the page: the page adds one marked history step for it.
  assert.match(app, /if \(window\.location\.hash\) window\.history\.replaceState\(window\.history\.state, "", page\);\s*window\.history\.pushState\(\{ \[racquetStepMark\]: true \}, "", racquetHash\(retailerModelKey\)\);/, "an address such as #top is dropped first, or Back would scroll there");
  assert.doesNotMatch(app, /history\.back\(\)/, "the page never goes back by itself: with the framework that would reload it");
  assert.match(app, /if \(modelKey && knownModels\.current\?\.\[modelKey\]\) return;[\s\S]{0,330}if \(modelKey && pageOnScreen\) window\.history\.replaceState\(window\.history\.state, "", pageOnScreen\);[\s\S]{0,120}if \(!linkedRacquet\.current\) return;\s*setImagePreviewKey\(null\);\s*setRetailerModelKey\(null\);/, "Back onto anything but a known racquet closes the pop-up, and the address never names a racquet that is not shown");
  assert.match(app, /if \(modelKey && modelKey === linkedRacquet\.current\) return;/, "a racquet that is already open is left as it is");
  // The page's own #top links scroll without adding history steps.
  assert.equal((app.match(/onClick=\{scrollToAnchor\}/g) ?? []).length, 3);
  assert.match(app, /event\.preventDefault\(\);\s*target\.scrollIntoView\(\{ behavior: "smooth" \}\);/);
  assert.match(app, /window\.addEventListener\("popstate", onBackOrForward\)/);
  // The framework fetches the page again on every Back (a reload on the static site): a move within the page skips that,
  // and only while Baseline is the page on screen.
  assert.match(app, /return kind === "traverse" && target\.pathname \+ target\.search === pageOnScreen \? Promise\.resolve\(\) : navigate\(href, redirectDepth, kind, \.\.\.rest\);/);
  assert.match(app, /return \(\) => \{ pageOnScreen = null; window\.removeEventListener\("popstate", onBackOrForward\); \};/);
  assert.match(app, /if \(typeof navigate !== "function"\) return;/, "nothing is replaced when the framework has no such entry point");
  assert.match(dialogs, /<CopyRacquetLink modelKey=\{modelKey\} \/>/);
});
