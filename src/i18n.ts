/**
 * Cross-browser WebExtension i18n helper (Firefox `browser.i18n` + Chrome
 * `chrome.i18n`) with safe DOM interpolation, RTL direction detection, and an
 * English fallback map for standalone/jsdom environments.
 */

export type MessageKey =
  | "appName"
  | "appDesc"
  | "actionTitle"
  | "popupTitle"
  | "statusActive"
  | "statusRedirecting"
  | "statusNeedsAccess"
  | "grantAccessButton"
  | "flowAriaLabel"
  | "popupFooter"
  | "unofficialNotice";

const EN_FALLBACK: Readonly<Record<MessageKey, string>> = {
  appName: "Start Redirect (Unofficial)",
  appDesc:
    "Unofficial tool redirecting duckduckgo.com and www.duckduckgo.com to start.duckduckgo.com, keeping path, query, and hash.",
  actionTitle: "Start Redirect (Unofficial)",
  popupTitle: "Start Redirect",
  statusActive:
    "Active. Visits to duckduckgo.com redirect to start.duckduckgo.com.",
  statusRedirecting: "Redirecting this tab to start.duckduckgo.com…",
  statusNeedsAccess:
    "Site access is off. Allow access to redirect duckduckgo.com.",
  grantAccessButton: "Allow site access",
  flowAriaLabel: "Redirect mapping",
  popupFooter:
    "Rewrites $1 and $2 to $3, keeping path, query, and fragment.",
  unofficialNotice:
    "Independent extension. Not affiliated with or endorsed by DuckDuckGo, Inc.",
};

const RTL_PRIMARY_SUBTAGS: ReadonlySet<string> = new Set([
  "ar",
  "ckb",
  "dv",
  "fa",
  "he",
  "iw",
  "ji",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
]);

interface ExtensionGlobal {
  browser?: typeof chrome;
  chrome?: typeof chrome;
}

function getExtensionApi(): typeof chrome | undefined {
  const g = globalThis as unknown as ExtensionGlobal;
  return g.browser ?? g.chrome;
}

function substitutePositional(
  template: string,
  substitutions?: string | string[],
): string {
  if (substitutions === undefined) return template;
  const values = Array.isArray(substitutions) ? substitutions : [substitutions];
  return template.replace(/\$(\d+)/g, (match, indexText: string) => {
    const idx = Number(indexText) - 1;
    return idx >= 0 && idx < values.length ? values[idx] : match;
  });
}

/**
 * Look up a localized message via `browser.i18n.getMessage` /
 * `chrome.i18n.getMessage`, falling back to the built-in English string when
 * running outside an extension runtime.
 */
export function getMessage(
  key: MessageKey | string,
  substitutions?: string | string[],
): string {
  const i18n = getExtensionApi()?.i18n;
  if (i18n?.getMessage) {
    try {
      const resolved =
        substitutions === undefined
          ? i18n.getMessage(key)
          : i18n.getMessage(key, substitutions);
      if (resolved) return resolved;
    } catch {
      // Fall back to English below.
    }
  }
  const fallback = EN_FALLBACK[key as MessageKey];
  if (!fallback) return "";
  return substitutePositional(fallback, substitutions);
}

/**
 * Detect the active UI language normalized to BCP-47 hyphen form (e.g. `zh-TW`).
 */
export function getUILanguage(): string {
  const i18n = getExtensionApi()?.i18n;
  if (i18n?.getUILanguage) {
    try {
      const raw = i18n.getUILanguage();
      if (raw) return raw.replace(/_/g, "-");
    } catch {
      // Fall back to English below.
    }
  }
  return "en";
}

/**
 * Detect text direction (`ltr` or `rtl`) using `@@bidi_dir` when available and
 * falling back to the primary language subtag.
 */
export function getTextDirection(lang = getUILanguage()): "ltr" | "rtl" {
  const i18n = getExtensionApi()?.i18n;
  if (i18n?.getMessage) {
    try {
      const bidi = i18n.getMessage("@@bidi_dir");
      if (bidi === "rtl" || bidi === "ltr") return bidi;
    } catch {
      // Fall back to primary-subtag detection below.
    }
  }
  const primary = lang.toLowerCase().split("-")[0] ?? "";
  return RTL_PRIMARY_SUBTAGS.has(primary) ? "rtl" : "ltr";
}

/**
 * Apply `lang`, `dir`, and all static `[data-i18n]` / `[data-i18n-aria-label]`
 * translations to the document without using `innerHTML`.
 */
export function applyDocumentLocale(doc: Document = document): {
  lang: string;
  dir: "ltr" | "rtl";
} {
  const lang = getUILanguage();
  const dir = getTextDirection(lang);
  doc.documentElement.lang = lang;
  doc.documentElement.dir = dir;

  for (const el of doc.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset.i18n;
    if (!key) continue;
    const text = getMessage(key);
    if (text) el.textContent = text;
  }

  for (const el of doc.querySelectorAll<HTMLElement>("[data-i18n-aria-label]")) {
    const key = el.dataset.i18nAriaLabel;
    if (!key) continue;
    const text = getMessage(key);
    if (text) el.setAttribute("aria-label", text);
  }

  return { lang, dir };
}

/**
 * Render a localized message containing literal LTR hostnames wrapped in
 * `<code dir="ltr">` elements via safe DOM nodes (no `innerHTML`, full RTL
 * Bidi isolation).
 */
export function renderCodeInterpolatedMessage(
  container: HTMLElement,
  key: MessageKey,
  codeTokens: readonly string[],
): void {
  // Use pure printable ASCII sentinels — Chromium's native C++ chrome.i18n
  // implementation truncates substitution strings at NUL (\u0000) bytes.
  const sentinels = codeTokens.map((_, idx) => `[[__HOST_TOKEN_${idx}__]]`);
  const resolved = getMessage(key, sentinels);
  const doc = container.ownerDocument;
  container.textContent = "";

  const parts = resolved.split(/(\[\[__HOST_TOKEN_\d+__\]\])/g);
  for (const part of parts) {
    if (!part) continue;
    const match = /^\[\[__HOST_TOKEN_(\d+)__\]\]$/.exec(part);
    if (match) {
      const token = codeTokens[Number(match[1])];
      if (token !== undefined) {
        const code = doc.createElement("code");
        code.dir = "ltr";
        code.textContent = token;
        container.appendChild(code);
        continue;
      }
    }
    container.appendChild(doc.createTextNode(part));
  }
}
