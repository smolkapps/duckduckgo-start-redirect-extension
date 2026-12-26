/**
 * Post-build step: assemble and validate both browser packages:
 *  - `dist/`          Firefox MV3 build (includes `browser_specific_settings`)
 *  - `dist-chromium/` Chromium MV3 build (omits `browser_specific_settings`)
 *
 * Copies static assets Vite does not own (`manifest.json`, `rules.json`,
 * `icons/`, and `_locales/`) and fails loudly on missing files, broad
 * permissions regressions, stale `background` keys, or CWS/AMO length breaches.
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, "..");
const srcDir = resolve(rootDir, "src");
const iconsSrc = resolve(rootDir, "icons");
const localesSrc = resolve(rootDir, "_locales");
const distFirefox = resolve(rootDir, "dist");
const distChromium = resolve(rootDir, "dist-chromium");

function copyInto(file: string, fromDir = srcDir, toDir = distFirefox): void {
  const from = resolve(fromDir, file);
  const to = resolve(toDir, file);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

// 1) Static top-level assets into dist/ (Firefox layout).
copyInto("manifest.json");
copyInto("rules.json");

// 2) Icons.
const iconsDist = resolve(distFirefox, "icons");
mkdirSync(iconsDist, { recursive: true });
if (existsSync(iconsSrc)) {
  for (const f of readdirSync(iconsSrc)) {
    if (f.endsWith(".png")) {
      copyFileSync(resolve(iconsSrc, f), resolve(iconsDist, f));
    }
  }
}

// 3) WebExtension `_locales/<locale>/messages.json`.
const localesDist = resolve(distFirefox, "_locales");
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

// 4) Assemble dist-chromium/ with Firefox-only keys stripped and Chrome 96+
//    floor added (`declarativeNetRequestWithHostAccess` shipped in Chrome 96).
rmSync(distChromium, { recursive: true, force: true });
cpSync(distFirefox, distChromium, { recursive: true });
const chromiumManifestPath = resolve(distChromium, "manifest.json");
const chromiumManifest = JSON.parse(
  readFileSync(chromiumManifestPath, "utf8"),
) as Record<string, unknown>;
delete chromiumManifest.browser_specific_settings;
chromiumManifest.minimum_chrome_version = "96";
writeFileSync(
  chromiumManifestPath,
  JSON.stringify(chromiumManifest, null, 2) + "\n",
  "utf8",
);

// 4b) Firefox resolves Norwegian Bokmål as `nb` (`nb-NO` -> `nb`), whereas
//     Chrome Web Store accepts `no` and rejects `nb`. Mirror `no` -> `nb` in
//     the Firefox `dist/` bundle only so both browsers localize Norwegian.
const noLocaleSrc = resolve(localesSrc, "no", "messages.json");
if (existsSync(noLocaleSrc)) {
  const nbDistDir = resolve(localesDist, "nb");
  mkdirSync(nbDistDir, { recursive: true });
  copyFileSync(noLocaleSrc, resolve(nbDistDir, "messages.json"));
}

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

function validateBundle(
  bundleDir: string,
  target: "firefox" | "chromium",
): number {
  const manifest = JSON.parse(
    readFileSync(resolve(bundleDir, "manifest.json"), "utf8"),
  );

  // Guard against broad permissions, host-scope drift, or racing background listeners.
  const expectedPermissions = [
    "declarativeNetRequestWithHostAccess",
    "activeTab",
  ];
  const expectedHostPermissions = [
    "*://duckduckgo.com/*",
    "*://www.duckduckgo.com/*",
  ];
  if (
    JSON.stringify(manifest.permissions) !==
    JSON.stringify(expectedPermissions)
  ) {
    console.error(
      `postbuild (${target}): unexpected permissions ${JSON.stringify(manifest.permissions)}`,
    );
    process.exit(1);
  }
  if (
    JSON.stringify(manifest.host_permissions) !==
    JSON.stringify(expectedHostPermissions)
  ) {
    console.error(
      `postbuild (${target}): unexpected host_permissions ${JSON.stringify(manifest.host_permissions)}`,
    );
    process.exit(1);
  }
  if ("background" in manifest) {
    console.error(
      `postbuild (${target}): manifest must not declare a background worker/script`,
    );
    process.exit(1);
  }
  if (target === "firefox") {
    const gecko = manifest.browser_specific_settings?.gecko;
    const android = manifest.browser_specific_settings?.gecko_android;
    if (!gecko?.id || !gecko?.data_collection_permissions?.required) {
      console.error("postbuild (firefox): missing gecko metadata");
      process.exit(1);
    }
    if (!android?.strict_min_version) {
      console.error(
        "postbuild (firefox): missing gecko_android.strict_min_version",
      );
      process.exit(1);
    }
    if ("minimum_chrome_version" in manifest) {
      console.error(
        "postbuild (firefox): manifest must omit minimum_chrome_version",
      );
      process.exit(1);
    }
  } else {
    if ("browser_specific_settings" in manifest) {
      console.error(
        "postbuild (chromium): manifest must omit browser_specific_settings",
      );
      process.exit(1);
    }
    if (manifest.minimum_chrome_version !== "96") {
      console.error(
        `postbuild (chromium): expected minimum_chrome_version "96", got ${JSON.stringify(manifest.minimum_chrome_version)}`,
      );
      process.exit(1);
    }
  }

  // Validate generated rules.json contents (exact 4 host x scheme main_frame redirects).
  const rulesPath = resolve(bundleDir, "rules.json");
  if (!existsSync(rulesPath)) {
    console.error(`postbuild (${target}): missing rules.json`);
    process.exit(1);
  }
  const rules = JSON.parse(readFileSync(rulesPath, "utf8")) as Array<{
    action?: { type?: string; redirect?: { transform?: { scheme?: string; host?: string } } };
    condition?: { urlFilter?: string; resourceTypes?: string[] };
  }>;
  const expectedFilters = [
    "|https://duckduckgo.com/",
    "|http://duckduckgo.com/",
    "|https://www.duckduckgo.com/",
    "|http://www.duckduckgo.com/",
  ];
  const actualFilters = rules.map((r) => r.condition?.urlFilter);
  if (
    rules.length !== 4 ||
    JSON.stringify(actualFilters) !== JSON.stringify(expectedFilters) ||
    !rules.every(
      (r) =>
        r.action?.type === "redirect" &&
        r.action?.redirect?.transform?.scheme === "https" &&
        r.action?.redirect?.transform?.host === "start.duckduckgo.com" &&
        JSON.stringify(r.condition?.resourceTypes) === JSON.stringify(["main_frame"]),
    )
  ) {
    console.error(
      `postbuild (${target}): rules.json failed invariant check: ${JSON.stringify(rules)}`,
    );
    process.exit(1);
  }

  const referenced: string[] = [];
  const pushIcons = (icons?: Record<string, string>) => {
    if (icons) referenced.push(...Object.values(icons));
  };
  pushIcons(manifest.icons);
  pushIcons(manifest.action?.default_icon);
  if (manifest.action?.default_popup) referenced.push(manifest.action.default_popup);
  for (const r of manifest.declarative_net_request?.rule_resources ?? []) {
    if (r.path) referenced.push(r.path);
  }

  const missing = [...new Set(referenced)].filter(
    (p) => !existsSync(resolve(bundleDir, p)),
  );
  if (missing.length > 0) {
    console.error(`postbuild (${target}): manifest references missing files:`);
    for (const m of missing) console.error("  - " + m);
    process.exit(1);
  }

  const manifestMsgKeys = new Set<string>();
  collectMsgKeys(manifest, manifestMsgKeys);
  if (manifestMsgKeys.size > 0 && typeof manifest.default_locale !== "string") {
    console.error(
      `postbuild (${target}): manifest uses __MSG_*__ tokens without default_locale`,
    );
    process.exit(1);
  }

  const bundleLocales = resolve(bundleDir, "_locales");
  if (typeof manifest.default_locale === "string") {
    const defaultMsgPath = resolve(
      bundleLocales,
      manifest.default_locale,
      "messages.json",
    );
    if (!existsSync(defaultMsgPath)) {
      console.error(
        `postbuild (${target}): default_locale "${manifest.default_locale}" missing`,
      );
      process.exit(1);
    }

    for (const entry of readdirSync(bundleLocales).sort()) {
      const msgPath = resolve(bundleLocales, entry, "messages.json");
      if (!existsSync(msgPath)) continue;
      const catalog = JSON.parse(readFileSync(msgPath, "utf8")) as Record<
        string,
        { message?: string }
      >;
      for (const key of manifestMsgKeys) {
        const val = catalog[key]?.message;
        if (typeof val !== "string" || val.trim().length === 0) {
          console.error(
            `postbuild (${target}): locale "${entry}" missing required manifest key "${key}"`,
          );
          process.exit(1);
        }
      }
      const appName = catalog.appName?.message ?? "";
      const appDesc = catalog.appDesc?.message ?? "";
      if ([...appName].length > 45 || appName.length > 45) {
        console.error(
          `postbuild (${target}): locale "${entry}" appName exceeds 45 chars`,
        );
        process.exit(1);
      }
      if ([...appDesc].length > 132 || appDesc.length > 132) {
        console.error(
          `postbuild (${target}): locale "${entry}" appDesc exceeds 132 chars`,
        );
        process.exit(1);
      }
    }
  }

  return referenced.length;
}

const firefoxRefs = validateBundle(distFirefox, "firefox");
const chromiumRefs = validateBundle(distChromium, "chromium");

console.log(
  `postbuild → dist/ (${firefoxRefs} refs) and dist-chromium/ (${chromiumRefs} refs) validated (${copiedLocales} locale(s) OK)`,
);
