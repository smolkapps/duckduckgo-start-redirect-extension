/**
 * Generates `src/rules.json` from the single source of truth in `src/rules.ts`.
 * Run as part of `npm run build` (and directly via `npm run gen:rules`) so the
 * static declarativeNetRequest ruleset can never drift from SOURCE_HOSTS.
 */
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRules } from "../src/rules.js";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../src/rules.json");

const rules = buildRules();
writeFileSync(out, JSON.stringify(rules, null, 2) + "\n", "utf8");
console.log(`gen:rules → wrote ${rules.length} rule(s) to ${out}`);
