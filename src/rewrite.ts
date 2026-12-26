/**
 * Core, pure URL-rewriting logic for redirecting duckduckgo.com and
 * www.duckduckgo.com to start.duckduckgo.com. Kept free of WebExtension APIs
 * so it can be unit-tested in plain Node/jsdom and reused identically by the
 * static declarativeNetRequest rule generator and the toolbar popup.
 *
 * We rewrite ONLY the bare apex and its `www` variant — never `start.` itself
 * (loop guard), and never sibling functional subdomains such as `html.`,
 * `lite.`, or lookalike suffix-spoof hosts.
 */

/** The destination host every matched request is rewritten to. */
export const TARGET_HOST = "start.duckduckgo.com";

/**
 * Hosts we actively rewrite. Exactly the apex and its `www` alias.
 * Comparison is always case-insensitive and exact (no suffix matching), so a
 * spoof host like `duckduckgo.com.evil.example` is never matched.
 */
export const SOURCE_HOSTS: ReadonlyArray<string> = [
  "duckduckgo.com",
  "www.duckduckgo.com",
];

/**
 * Exact host-permission match patterns required for DNR redirect rules.
 * Kept aligned with `host_permissions` in `src/manifest.json`.
 */
export const HOST_ORIGINS: ReadonlyArray<string> = SOURCE_HOSTS.map(
  (host) => `*://${host}/*`,
);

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
 * Returns `null` (rather than throwing) for unparseable input so callers can
 * treat "no change" and "bad input" identically.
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
