/**
 * Post-build step: assemble a complete, loadable extension in `dist/`.
 *
 * Vite emits the compiled JS (background.js, popup.js) and the processed
 * popup.html. This script copies the static assets Vite doesn't own —
 * manifest.json, rules.json, and the icon set — and then validates that every
 * file the manifest references actually exists, failing loudly if not. That
 * turns "I forgot to ship rules.json" from a silent runtime breakage in the
 * browser into a build error here.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, "../src");
const iconsSrc = resolve(here, "../icons");
const dist = resolve(here, "../dist");

function copyInto(file: string, fromDir = srcDir, toDir = dist): void {
  const from = resolve(fromDir, file);
  const to = resolve(toDir, file);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

// 1) Static top-level assets.
copyInto("manifest.json");
copyInto("rules.json");

// 2) Icons.
const iconsDist = resolve(dist, "icons");
mkdirSync(iconsDist, { recursive: true });
if (existsSync(iconsSrc)) {
  for (const f of readdirSync(iconsSrc)) {
    if (f.endsWith(".png")) {
      copyFileSync(resolve(iconsSrc, f), resolve(iconsDist, f));
    }
  }
}

// 3) Validate the manifest's referenced files all exist in dist.
const manifest = JSON.parse(readFileSync(resolve(dist, "manifest.json"), "utf8"));
const referenced: string[] = [];

const pushIcons = (icons?: Record<string, string>) => {
  if (icons) referenced.push(...Object.values(icons));
};
pushIcons(manifest.icons);
pushIcons(manifest.action?.default_icon);
if (manifest.action?.default_popup) referenced.push(manifest.action.default_popup);
if (manifest.background?.service_worker) referenced.push(manifest.background.service_worker);
for (const s of manifest.background?.scripts ?? []) referenced.push(s);
for (const r of manifest.declarative_net_request?.rule_resources ?? []) {
  if (r.path) referenced.push(r.path);
}

const missing = [...new Set(referenced)].filter((p) => !existsSync(resolve(dist, p)));
if (missing.length > 0) {
  console.error("postbuild: manifest references missing files in dist/:");
  for (const m of missing) console.error("  - " + m);
  process.exit(1);
}

console.log(`postbuild → dist/ assembled and validated (${referenced.length} referenced paths OK)`);
