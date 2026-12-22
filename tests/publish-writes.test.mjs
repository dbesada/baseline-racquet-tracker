import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);

// D1's free plan counts written rows for the whole Cloudflare account, so
// publishing again with the same prices must write next to nothing.
test("publishing again writes only the links and prices that changed", { timeout: 60_000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), "baseline-writes-"));
  const offer = (id, modelKey, price, extra = {}) => ({ id, modelKey, store: "Tennis Giant", title: id, url: `https://tg.example/${id}`, price, gripSizes: ["L3"], inStock: true, ...extra });
  const state = { checkedAt: "2026-10-14T16:00:00.000Z", offers: { a: offer("a", "blade-v9", 279.95), b: offer("b", "clash-100", 299), c: offer("c", "ezone-98", 310) }, specialOffers: [offer("a", "blade-v9", 279.95)], retailerResults: [] };
  const db = new DatabaseSync(":memory:");
  db.exec(await readFile(new URL("../cloudflare/schema.sql", import.meta.url), "utf8"));
  const publish = async () => {
    await writeFile(join(folder, "state.json"), JSON.stringify(state));
    await run(process.execPath, ["scripts/publish-cloudflare.mjs", join(folder, "state.json"), join(folder, "none.json"), folder, "", join(folder, "none.mjs")]);
    const before = db.prepare("SELECT total_changes() AS n").get().n;
    db.exec(await readFile(join(folder, "offers.sql"), "utf8"));
    return db.prepare("SELECT total_changes() AS n").get().n - before;
  };
  const ids = () => db.prepare("SELECT id FROM offers ORDER BY id").all().map((row) => row.id);
  const hoursAgo = (hours) => Date.now() - hours * 60 * 60 * 1000;

  assert.equal(await publish(), 6, "three links and three lowest prices");
  assert.equal(db.prepare("SELECT kind FROM offers WHERE id = 'a'").get().kind, "special", "a listing in two lists is stored once");
  assert.equal(await publish(), 0, "nothing changed, nothing written");

  state.offers.a.url = state.specialOffers[0].url = "https://tg.example/a-moved";
  state.offers.b.price = 249;
  assert.equal(await publish(), 2, "one moved link and one new lowest price");
  assert.equal(db.prepare("SELECT url FROM offers WHERE id = 'a'").get().url, "https://tg.example/a-moved");
  assert.equal(db.prepare("SELECT price FROM model_prices WHERE model_key = 'clash-100'").get().price, 249);

  // A listed link is marked as seen again after a day, so it never expires.
  db.prepare("UPDATE offers SET seen_at = ? WHERE id = 'a'").run(hoursAgo(25));
  assert.equal(await publish(), 1);
  assert.ok(db.prepare("SELECT seen_at FROM offers WHERE id = 'a'").get().seen_at > hoursAgo(1));

  // A listing that goes loses its lowest price at once, but its link keeps working for a week.
  delete state.offers.c;
  db.prepare("UPDATE offers SET seen_at = ? WHERE id = 'c'").run(hoursAgo(7 * 24 + 23));
  assert.equal(await publish(), 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM model_prices WHERE model_key = 'ezone-98'").get().n, 0);
  assert.deepEqual(ids(), ["a", "b", "c"]);
  db.prepare("UPDATE offers SET seen_at = ? WHERE id = 'c'").run(hoursAgo(8 * 24 + 1));
  await publish();
  assert.deepEqual(ids(), ["a", "b"]);

  // A check that found no prices at all still leaves valid SQL.
  state.offers = {};
  state.specialOffers = [];
  await publish();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM model_prices").get().n, 0);
});
