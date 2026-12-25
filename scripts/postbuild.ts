/**
 * Post-build step: assemble a complete, loadable extension in `dist/`.
 *
 * Vite emits the compiled JS (background.js, popup.js) and the processed
 * popup.html. This script copies the static assets Vite doesn't own —
 * manifest.json, rules.json, the icon set, and `_locales/` — and then validates
 * that every file and `__MSG_*__` key the manifest references actually exists,
 * failing loudly if not.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, "../src");
const iconsSrc = resolve(here, "../icons");
const localesSrc = resolve(here, "../_locales");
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

// 3) WebExtension `_locales/<locale>/messages.json`.
const localesDist = resolve(dist, "_locales");
let copiedLocales = 0;
if (existsSync(localesSrc)) {
  for (const entry of readdirSync(localesSrc).sort()) {
    const localeDir = resolve(localesSrc, entry);
    if (!statSync(localeDir).isDirectory()) continue;
    const msgSrc = resolve(localeDir, "messages.json");
    if (!existsSync(msgSrc)) {
      console.error(`postbuild: missing messages.json in _locales/${entry}`);
      process.exit(1);
    }
    const msgDistDir = resolve(localesDist, entry);
    mkdirSync(msgDistDir, { recursive: true });
    copyFileSync(msgSrc, resolve(msgDistDir, "messages.json"));
    copiedLocales++;
  }
}

// 4) Validate the manifest's referenced files all exist in dist.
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

// 5) Validate WebExtension i18n manifest references across all shipped locales.
function collectMsgKeys(value: unknown, out: Set<string>): void {
  if (typeof value === "string") {
    for (const match of value.matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) {
      if (!match[1].startsWith("@@")) out.add(match[1]);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectMsgKeys(item, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectMsgKeys(v, out);
    }
  }
}

const manifestMsgKeys = new Set<string>();
collectMsgKeys(manifest, manifestMsgKeys);

if (manifestMsgKeys.size > 0 && typeof manifest.default_locale !== "string") {
  console.error("postbuild: manifest uses __MSG_*__ tokens without default_locale");
  process.exit(1);
}

if (typeof manifest.default_locale === "string") {
  const defaultMsgPath = resolve(
    localesDist,
    manifest.default_locale,
    "messages.json",
  );
  if (!existsSync(defaultMsgPath)) {
    console.error(
      `postbuild: default_locale "${manifest.default_locale}" missing at ${defaultMsgPath}`,
    );
    process.exit(1);
  }

  for (const entry of readdirSync(localesDist).sort()) {
    const msgPath = resolve(localesDist, entry, "messages.json");
    if (!existsSync(msgPath)) continue;
    const catalog = JSON.parse(readFileSync(msgPath, "utf8")) as Record<
      string,
      { message?: string }
    >;
    for (const key of manifestMsgKeys) {
      const val = catalog[key]?.message;
      if (typeof val !== "string" || val.trim().length === 0) {
        console.error(
          `postbuild: locale "${entry}" missing required manifest key "${key}"`,
        );
        process.exit(1);
      }
    }
    const nameLen = [...(catalog.appName?.message ?? "")].length;
    const descLen = [...(catalog.appDesc?.message ?? "")].length;
    if (nameLen > 45) {
      console.error(
        `postbuild: locale "${entry}" appName exceeds 45 chars (${nameLen})`,
      );
      process.exit(1);
    }
    if (descLen > 132) {
      console.error(
        `postbuild: locale "${entry}" appDesc exceeds 132 chars (${descLen})`,
      );
      process.exit(1);
    }
  }
}

console.log(
  `postbuild → dist/ assembled and validated (${referenced.length} referenced paths, ${copiedLocales} locale(s) OK)`,
);
