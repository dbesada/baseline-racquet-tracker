import assert from "node:assert/strict";
import test from "node:test";
import worker from "../cloudflare/worker.js";

// In a file of its own, because the Worker keeps the Access keys it has read.
test("the admin report leaves out crawler bursts and says how many fell in its period", async () => {
  const realFetch = globalThis.fetch;
  const keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "report" };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const team = "report-team.cloudflareaccess.com";
  const body = `${encode({ alg: "RS256", kid: "report" })}.${encode({ aud: ["aud-1"], iss: `https://${team}`, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  const token = `${body}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
  const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const click = (ts) => ({ ts, retailer: "ATR Sports", network: null, kind: "racquet", model: "blade-v9" });
  const crawled = Array.from({ length: 100 }, () => click(daysAgo(40)));
  const clicks = [click(daysAgo(1)), click(daysAgo(70)), ...crawled];
  let loadedSince = null;
  const db = {
    prepare: (sql) => ({
      bind(since) { if (/FROM clicks/.test(sql)) loadedSince = since; this.since = since; return this; },
      async all() { return { results: /FROM clicks/.test(sql) ? clicks.filter((row) => row.ts >= this.since) : [] }; },
    }),
  };
  const report = async (days) => (await worker.fetch(
    new Request(`https://baseline.besada.net/api/analytics?days=${days}`, { headers: { "cf-access-jwt-assertion": token } }),
    { DB: db, DATA: { get: async () => null }, ADMIN_HOST: "baseline.besada.net", ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: "aud-1" }, {},
  )).json();
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
    const week = await report(7);
    assert.deepEqual([week.totals.buyClicks, week.automatedClicks], [1, 0]);
    const quarter = await report(90);
    assert.deepEqual([quarter.totals.buyClicks, quarter.automatedClicks], [2, 100], "the 90-day report loads all of its clicks");
    assert.ok(loadedSince < daysAgo(89));
    assert.equal(quarter.retailerWeeks.totalClicks, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});
