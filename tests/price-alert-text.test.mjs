import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { savedAlertMessage, startingTarget, targetAlreadyMet } from "../app/lib/price-alert-text.js";
import { createPriceAlerts } from "../scripts/price-alerts.mjs";

const price = (value) => `$${value}`;

test("the alert form does not start on a target the price has already reached", () => {
  assert.equal(startingTarget(340, 309), "");
  assert.equal(startingTarget(309, 309), "");
  assert.equal(startingTarget(280, 309), "280");
  // No known price (another grip, or nothing in stock): keep the suggestion.
  assert.equal(startingTarget(340, null), "340");
  assert.equal(startingTarget(0, 309), "");
});

test("the saved message tells the truth about a target that is already met", () => {
  assert.equal(savedAlertMessage("target", 280, 309, price), "We'll notify you when it's $280 or less.");
  assert.equal(savedAlertMessage("target", 280, null, price), "We'll notify you when it's $280 or less.");
  assert.equal(savedAlertMessage("drop", undefined, 309, price), "We'll notify you whenever the best price drops.");
  const met = savedAlertMessage("target", 340, 309, price);
  assert.match(met, /already \$309/);
  assert.match(met, /goes above \$340 and comes back down/);
  assert.doesNotMatch(met, /We'll notify you when it's/);
  // A visitor on another grip is told which grip's price the alert follows.
  assert.match(savedAlertMessage("target", 340, 309, price, "L3"), /the L3 price is already \$309/);
});

test("the wording matches what the alert sender does with a target that is already met", async () => {
  const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
  const state = (value) => ({ offers: { a: { id: "a", modelKey: "blade-v9", price: value, store: "ATR Sports", inStock: true } } });
  const folder = await mkdtemp(join(tmpdir(), "baseline-alert-text-"));
  const sent = [];
  const alerts = createPriceAlerts({ storePath: join(folder, "alerts.json"), keysPath: join(folder, "keys.json"), send: async (target, payload) => { sent.push(JSON.parse(payload)); }, warn: () => {} });

  assert.ok(targetAlreadyMet(340, 309));
  await alerts.setAlert({ subscription, modelKey: "blade-v9", mode: "target", target: 340, currentPrice: 309 });
  // Still under the target, even lower: quiet, as the form says.
  await alerts.notifyAfterCheck(state(299));
  assert.equal(sent.length, 0);
  // Above the target, then back down: now it notifies.
  await alerts.notifyAfterCheck(state(360));
  await alerts.notifyAfterCheck(state(335));
  assert.equal(sent.length, 1);
});
