/**
 * Core, pure URL-rewriting logic for the DuckDuckGo → start.duckduckgo.com
 * redirector. Kept free of any WebExtension API so it can be unit-tested in
 * plain Node/jsdom and reused identically by the static declarativeNetRequest
 * rule generator and the webNavigation runtime fallback.
 *
 * Author's intent: visiting the canonical DuckDuckGo search host should land on
 * `start.duckduckgo.com` instead (which the author uses for cookie clearing /
 * a fresh settings origin). We rewrite ONLY the bare apex and its `www`
 * variant — never `start.` itself (loop), and never other functional subdomains
 * such as `html.`/`lite.`/`duckduckgo.com`-suffixed lookalike hosts.
 */

/** The destination host every matched request is rewritten to. */
export const TARGET_HOST = "start.duckduckgo.com";

/**
 * Hosts we actively rewrite. Exactly the apex and its `www` alias.
 * Comparison is always case-insensitive and exact (no suffix matching), so a
 * spoof host like `duckduckgo.com.evil.example` is never matched.
 */
export const SOURCE_HOSTS: ReadonlyArray<string> = ["duckduckgo.com", "www.duckduckgo.com"];

/**
 * Decide whether a given hostname is one we should rewrite.
 * Pure string compare — no DNS, no URL parsing side effects.
 */
export function isRewritableHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (h === TARGET_HOST) return false; // already at destination — avoid a loop
  return SOURCE_HOSTS.includes(h);
}

/**
 * Given an absolute URL string, return the rewritten URL string, or `null` if
 * the URL should be left untouched. Path, query string, and fragment are all
 * preserved verbatim; only the host is swapped.
 *
 * Returns `null` (rather than throwing) for unparseable input so callers in the
 * extension's hot path can treat "no change" and "bad input" identically.
 */
export function rewriteUrl(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  // Only http/https are worth rewriting; leave file:, about:, moz-extension:, etc.
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  if (!isRewritableHost(url.hostname)) return null;

  url.hostname = TARGET_HOST;
  // Force https on the destination — start.duckduckgo.com is HTTPS-only and we
  // never want to downgrade a user to cleartext during the rewrite.
  url.protocol = "https:";
  return url.toString();
}
