import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describeWarnings, newStoreWarnings, quietStores, updateStoreWatch } from "../scripts/store-watch.mjs";

const hour = 60 * 60 * 1000;
const start = Date.parse("2026-11-05T18:18:00Z");
const racquets = (store, offers, error = null) => ({ store, ok: !error, offers, error });
// Runs one check every 3 hours over `counts(index)` and returns each state.
function runChecks(total, results) {
  const states = [];
  let watch;
  for (let index = 0; index < total; index += 1) {
    const state = { checkedAt: new Date(start + index * 3 * hour).toISOString(), ...results(index) };
    watch = state.storeWatch = updateStoreWatch(watch, state);
    states.push(state);
  }
  return states;
}
const warnedChecks = (states) => states.flatMap((state, index) => newStoreWarnings(state).map((warning) => [index, warning.store]));
const others = ["A", "B", "C", "D", "E", "F", "G"].map((name) => racquets(name, 40));

test("a store that stops answering is reported once, after a day, for every part of the site", () => {
  const states = runChecks(40, (index) => {
    const down = index >= 2 && index < 30;
    const result = down ? racquets("ATR Sports", 0, "ATR Sports: HTTP 404") : racquets("ATR Sports", 143);
    return { retailerResults: [...others, result], stringSourceResults: [{ ...result, offers: down ? 0 : 117 }], usedSourceResults: [{ source: "ATR Sports used inventory", ok: !down, offers: 0 }] };
  });
  assert.deepEqual(warnedChecks(states), [[10, "ATR Sports"]]);
  const [warning] = newStoreWarnings(states[10]);
  assert.deepEqual({ parts: warning.parts, count: warning.count, usual: warning.usual, lastGoodAt: warning.lastGoodAt }, { parts: ["racquets", "strings"], count: 0, usual: 260, lastGoodAt: states[1].checkedAt });
  assert.equal(warning.error, "HTTP 404", "the store is not named twice");
  assert.deepEqual(quietStores(states[29]).map((row) => row.store), ["ATR Sports"]);
  assert.deepEqual(quietStores(states[30]), []);
});

test("a store that answers with an empty list counts as down, and a second failure is reported again", () => {
  const states = runChecks(40, (index) => ({ retailerResults: [...others, racquets("Shop", (index >= 2 && index < 14) || index >= 20 ? 0 : 60)] }));
  assert.deepEqual(warnedChecks(states), [[10, "Shop"], [28, "Shop"]]);
  assert.match(describeWarnings(newStoreWarnings(states[10])).lines[0], /^Shop: 0 of its usual 60 listings \(racquets\)\. Last normal check: Nov 5\. It answers, but without listings\.$/);
});

test("short gaps, sold-out small stores and stores that never worked are not reported", () => {
  const states = runChecks(161, (index) => ({
    retailerResults: [
      ...others,
      racquets("Flaky", index % 8 === 0 ? 12 : 0, index % 8 === 0 ? null : "Flaky: HTTP 429"),
      racquets("One racquet", index < 5 ? 1 : 0),
      racquets("Three racquets", index < 5 ? 3 : 0),
      racquets("Never", 0, "Never: HTTP 403"),
      racquets("Slowly sold out", Math.max(40 - Math.floor(index / 4), 6)),
    ],
  }));
  assert.deepEqual(warnedChecks(states), []);
  assert.deepEqual(quietStores(states.at(-1)).map((row) => [row.store, row.lastGoodAt === null]), [["One racquet", false], ["Three racquets", false], ["Never", true]]);
});

test("losing most of a store's listings is reported, then becomes its usual count", () => {
  const states = runChecks(60, (index) => ({ retailerResults: [...others, racquets("Shop", index < 3 ? 100 : 20)] }));
  assert.deepEqual(warnedChecks(states), [[11, "Shop"]]);
  assert.match(describeWarnings(newStoreWarnings(states[11])).lines[0], /^Shop: 20 of its usual \d+ listings .* most listings are gone\.$/);
  assert.deepEqual(quietStores(states.at(-1)), []);
});

test("a warning covers the store's small lists, and a trickle after it is not a recovery", () => {
  const states = runChecks(60, (index) => {
    const error = index >= 15 ? "Shop: HTTP 500" : null;
    return { retailerResults: [...others, racquets("Shop", index < 2 ? 147 : index < 15 || index > 40 ? 0 : 2, error)], ballSourceResults: [racquets("Shop", index < 2 ? 4 : 0, error)] };
  });
  assert.deepEqual(warnedChecks(states), [[10, "Shop"]]);
  assert.deepEqual(newStoreWarnings(states[10])[0].parts, ["racquets", "balls"]);
  assert.deepEqual(quietStores(states[30]).map((row) => [row.store, row.count, row.usual]), [["Shop", 2, 151]]);
});

test("one check in which no store can be reached is not reported: saved prices stay up for a day", () => {
  const states = runChecks(20, (index) => ({ retailerResults: others.map((row) => (index === 4 || index === 9 ? { ...row, ok: false, offers: 0, error: "fetch failed" } : row)) }));
  assert.deepEqual(warnedChecks(states), []);
});

test("most stores answering with empty lists is reported at once, not after a day", () => {
  const states = runChecks(12, (index) => ({ retailerResults: others.map((row, position) => (index >= 4 && position < 5 ? { ...row, offers: 0 } : row)) }));
  assert.deepEqual([...new Set(warnedChecks(states).map(([index]) => index))], [4]);
  assert.equal(describeWarnings(newStoreWarnings(states[4])).title, "No prices from A (racquets); B (racquets); C (racquets); 2 more");
});

test("a store switched off by the owner is forgotten, and an older state without a watch starts one", () => {
  const down = [racquets("Shop", 0, "Shop: HTTP 500"), ...others];
  const states = runChecks(12, (index) => ({ retailerResults: index < 2 ? [racquets("Shop", 50), ...others] : index < 6 ? down : others }));
  assert.deepEqual(warnedChecks(states), []);
  assert.deepEqual(quietStores(states.at(-1)), []);
  assert.deepEqual(newStoreWarnings({ checkedAt: "2026-12-22T00:00:00Z" }), []);
  assert.deepEqual(quietStores({}), []);
});

test("the warning step names the store for GitHub, and an error text cannot add its own output", async () => {
  const folder = await mkdtemp(join(tmpdir(), "store-warning-"));
  const script = fileURLToPath(new URL("../scripts/store-warning.mjs", import.meta.url));
  const run = async (name, state) => {
    await writeFile(join(folder, `${name}.json`), JSON.stringify(state));
    await writeFile(join(folder, `${name}.out`), "");
    const { stdout } = await promisify(execFile)(process.execPath, [script, join(folder, `${name}.json`)], { env: { ...process.env, GITHUB_OUTPUT: join(folder, `${name}.out`) } });
    return { stdout, output: await readFile(join(folder, `${name}.out`), "utf8") };
  };
  const states = runChecks(12, (index) => ({ retailerResults: [...others, index < 2 ? racquets("Shop", 50) : racquets("Shop", 0, "HTTP 500 100%\n::error::x\nwarning=y")] }));
  const warned = await run("warned", states[10]);
  assert.equal(warned.output, "warning=No prices from Shop (racquets)\n");
  assert.equal(warned.stdout.trim().split(/\r?\n/).length, 1);
  assert.match(warned.stdout, /^::warning title=A store stopped giving prices::Shop: 0 of its usual 50 listings .*Error: HTTP 500 100%25 ::error::x warning=y/);
  const quiet = await run("quiet", states[11]);
  assert.equal(quiet.output, "");
});

test("the workflow reports a store after publishing, in a job of its own that fails", async () => {
  const workflow = (await readFile(new URL("../.github/workflows/cloudflare.yml", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
  assert.ok(workflow.indexOf("kv key put monitor-state.json") < workflow.indexOf("node scripts/store-warning.mjs"), "the report is saved before it is sent");
  assert.match(workflow, /id: stores\n\s+if: steps\.check\.outcome == 'success'/);
  assert.match(workflow, /store_warning: \$\{\{ steps\.stores\.outputs\.warning \}\}/);
  assert.match(workflow, /store-warning:\n\s+name: \$\{\{ needs\.prices\.outputs\.store_warning/);
  const monitor = await readFile(new URL("../scripts/check-prices.mjs", import.meta.url), "utf8");
  assert.match(monitor, /updateStoreWatch\(previous\.storeWatch, \{ checkedAt, retailerResults, stringSourceResults, accessorySourceResults, ballSourceResults, shoeSourceResults, usedSourceResults \}\)/);
  assert.match(monitor, /\n\s+storeWatch,\r?\n\}/);
});
