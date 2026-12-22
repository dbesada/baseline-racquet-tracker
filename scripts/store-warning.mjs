import { appendFile, readFile } from "node:fs/promises";
import { describeWarnings, newStoreWarnings } from "./store-watch.mjs";

// After a price check on GitHub: says which stores have stopped giving prices.
// Sets the step's `warning` output, which the workflow turns into a failed job
// of that name, so GitHub emails the owner. Never fails itself: the prices of
// all other stores are already published.
// Usage: node scripts/store-warning.mjs .data/baseline-monitor.json

const state = JSON.parse(await readFile(process.argv[2] ?? ".data/baseline-monitor.json", "utf8"));
const warnings = newStoreWarnings(state);
if (!warnings.length) console.log("No store has newly stopped giving prices.");
else {
  const { title, lines } = describeWarnings(warnings);
  // GitHub reads "::warning::" lines as notes on the run's page.
  for (const line of lines) console.log(`::warning title=A store stopped giving prices::${line.replaceAll("%", "%25")}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `warning=${title}\n`);
}
