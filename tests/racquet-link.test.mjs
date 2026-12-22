import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { racquetHash, racquetKeyFromHash } from "../app/ui/racquet-link.js";

test("racquet links round-trip and reject anything that is not a model key", () => {
  assert.equal(racquetHash("blade-98-v9"), "#racquet-blade-98-v9");
  assert.equal(racquetKeyFromHash("#racquet-blade-98-v9"), "blade-98-v9");
  for (const hash of ["", "#top", "#racquet-", "#racquet-<script>", "#racquet-%E0%A4%A", "#racquet-Blade", "#racquet-a/b", null]) {
    assert.equal(racquetKeyFromHash(hash), null, String(hash));
  }
});

test("the page opens a racquet from its link, keeps the address in step, and offers Copy link", async () => {
  const [app, dialogs] = await Promise.all([
    readFile(new URL("../app/ui/BaselineApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/RacquetDialogs.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(app, /window\.addEventListener\("hashchange", openFromLink\)/);
  assert.match(app, /if \(modelKey && modelNames\?\.\[modelKey\]\) \{ setRacquetTab\("specs"\); setRacquetAlertOpen\(false\); setRetailerModelKey\(modelKey\); \}/, "only known racquets open");
  assert.match(app, /window\.history\.replaceState\(null, "", racquetHash\(retailerModelKey\)\)/);
  assert.match(app, /else if \(linkedRacquet\.current && racquetKeyFromHash\(window\.location\.hash\)\)/, "closing clears only a racquet link the page set");
  // Back closes a racquet opened from the page: the page adds one history step for it.
  assert.match(app, /if \(linkedRacquet\.current \|\| historyStep\.current === "spare"\) window\.history\.replaceState\(null, "", racquetHash\(retailerModelKey\)\);\s*else window\.history\.pushState\(null, "", racquetHash\(retailerModelKey\)\);/, "another racquet, or one opened after closing with the X, adds no second step");
  assert.match(app, /window\.history\.replaceState\(null, "", window\.location\.pathname \+ window\.location\.search\);\s*if \(historyStep\.current === "open"\) historyStep\.current = "spare";/, "closing with the X never moves through history");
  assert.doesNotMatch(app, /history\.back\(\)/, "the page never goes back by itself: with the framework that would reload it");
  assert.match(app, /historyStep\.current = "none";\s*if \(!linkedRacquet\.current\) return;\s*setImagePreviewKey\(null\);\s*setRetailerModelKey\(null\);/);
  assert.match(app, /window\.addEventListener\("popstate", onBackOrForward\)/);
  // The framework fetches the page again on every Back (a reload on the static site): a move within the page skips that.
  assert.match(app, /return kind === "traverse" && target\.pathname \+ target\.search === page \? Promise\.resolve\(\) : navigate\(href, redirectDepth, kind, \.\.\.rest\);/);
  assert.match(app, /if \(typeof navigate !== "function"\) return;/, "nothing is replaced when the framework has no such entry point");
  assert.match(dialogs, /<CopyRacquetLink modelKey=\{modelKey\} \/>/);
});
