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
  | "flowAriaLabel"
  | "popupFooter";

const EN_FALLBACK: Readonly<Record<MessageKey, string>> = {
  appName: "DuckDuckGo → Start Redirect",
  appDesc:
    "Redirects duckduckgo.com and www.duckduckgo.com to start.duckduckgo.com, preserving your path, query, and URL fragment.",
  actionTitle: "DuckDuckGo → Start",
  popupTitle: "DuckDuckGo → Start",
  statusActive: "Active. Visits to DuckDuckGo are redirected.",
  statusRedirecting: "This tab is on DuckDuckGo — redirecting…",
  flowAriaLabel: "Redirect mapping",
  popupFooter:
    "Redirects $1 and $2 to $3. Path and query are preserved.",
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
          : i18n.getMessage(key, substitutions as string & string[]);
      if (typeof resolved === "string" && resolved.length > 0) {
        return resolved;
      }
    } catch {
      // Fall through to English fallback if the host API throws.
    }
  }

  if (Object.prototype.hasOwnProperty.call(EN_FALLBACK, key)) {
    return substitutePositional(
      EN_FALLBACK[key as MessageKey],
      substitutions,
    );
  }
  return "";
}

/** Return the browser UI language (BCP-47 style, e.g. `en`, `pt-BR`, `my`). */
export function getUILanguage(): string {
  const i18n = getExtensionApi()?.i18n;
  try {
    const raw = i18n?.getUILanguage?.();
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.trim().replace(/_/g, "-");
    }
  } catch {
    // Fall back to default English below.
  }
  return "en";
}

/**
 * Determine text direction (`ltr` or `rtl`) from WebExtension `@@bidi_dir`,
 * falling back to BCP-47 primary subtag inspection.
 */
export function getTextDirection(uiLang = getUILanguage()): "ltr" | "rtl" {
  const i18n = getExtensionApi()?.i18n;
  try {
    const bidiDir = i18n?.getMessage?.("@@bidi_dir");
    if (bidiDir === "rtl" || bidiDir === "ltr") {
      return bidiDir;
    }
  } catch {
    // Fall through to subtag detection.
  }
  const primary = uiLang.split(/[-_]/)[0]?.toLowerCase() ?? "en";
  return RTL_PRIMARY_SUBTAGS.has(primary) ? "rtl" : "ltr";
}

/**
 * Apply `<html lang="..." dir="ltr|rtl">` and populate static `[data-i18n]` /
 * `[data-i18n-aria-label]` attributes in the document.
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
    if (key) {
      const text = getMessage(key);
      if (text) el.textContent = text;
    }
  }

  for (const el of doc.querySelectorAll<HTMLElement>(
    "[data-i18n-aria-label]",
  )) {
    const key = el.dataset.i18nAriaLabel;
    if (key) {
      const label = getMessage(key);
      if (label) el.setAttribute("aria-label", label);
    }
  }

  return { lang, dir };
}

/**
 * Render a localized message containing positional host/code placeholders into
 * `container` using safe DOM node creation (`createTextNode` + `<code dir="ltr">`),
 * avoiding `innerHTML` and isolating LTR hostnames inside RTL sentences.
 */
export function renderCodeInterpolatedMessage(
  container: HTMLElement,
  key: MessageKey | string,
  codeTokens: readonly string[],
): void {
  const doc = container.ownerDocument;
  const sentinels = codeTokens.map((_, idx) => `\uE000${idx}\uE001`);
  const formatted = getMessage(key, sentinels);

  const nodes: Node[] = [];
  const parts = formatted.split(/(\uE000\d+\uE001)/g);
  for (const part of parts) {
    if (!part) continue;
    const match = /^\uE000(\d+)\uE001$/.exec(part);
    if (match) {
      const idx = Number(match[1]);
      const codeEl = doc.createElement("code");
      codeEl.setAttribute("dir", "ltr");
      codeEl.textContent = codeTokens[idx] ?? "";
      nodes.push(codeEl);
    } else {
      nodes.push(doc.createTextNode(part));
    }
  }

  container.replaceChildren(...nodes);
}
