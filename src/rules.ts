/**
 * Generates the static declarativeNetRequest (DNR) ruleset that performs the
 * host redirect at the network layer (before the page ever loads — no flash of
 * the original page, no extra navigation entry). The same rules are written to
 * `rules.json` at build time by `scripts/gen-rules.ts`, so the network-layer
 * behavior and the runtime fallback in `background.ts` stay derived from one
 * source of truth (`SOURCE_HOSTS` / `TARGET_HOST`).
 *
 * IMPORTANT — exact-host matching:
 *   DNR's `condition.requestDomains` matches the listed domain AND all of its
 *   subdomains. Using it here would be a bug: a rule for `duckduckgo.com` would
 *   also match `start.duckduckgo.com` (→ redirect loop) and `html.`/`lite.`
 *   (→ broken endpoints). We therefore match on `urlFilter` with the left
 *   START anchor `|`, e.g. `|https://duckduckgo.com/`, which is pinned to the
 *   beginning of the URL and so matches ONLY that exact host — `start.…` begins
 *   with `https://start` and never matches. This mirrors the exact-host compare
 *   in `rewrite.ts`.
 *
 * DNR `redirect.transform.host` swaps only the host and preserves the rest of
 * the URL (path, query, fragment) automatically, mirroring `rewriteUrl`.
 */
import { SOURCE_HOSTS, TARGET_HOST } from "./rewrite.js";

/** Minimal shape of a DNR rule — enough for what this extension needs. */
export interface DnrRule {
  id: number;
  priority: number;
  action: {
    type: "redirect";
    redirect: {
      transform: {
        scheme: "https";
        host: string;
      };
    };
  };
  condition: {
    // Start-anchored exact-host URL filter, e.g. "|https://duckduckgo.com/".
    urlFilter: string;
    resourceTypes: ["main_frame"];
  };
}

/** Schemes we anchor on. http is included so an http hit still gets upgraded+redirected. */
const SCHEMES = ["https", "http"] as const;

/**
 * Build the ruleset: one rule per (host × scheme) so each `urlFilter` pins the
 * exact host at the URL start. IDs are unique positive integers starting at 1.
 */
export function buildRules(): DnrRule[] {
  const rules: DnrRule[] = [];
  let id = 1;
  for (const host of SOURCE_HOSTS) {
    for (const scheme of SCHEMES) {
      rules.push({
        id: id++,
        priority: 1,
        action: {
          type: "redirect",
          redirect: {
            transform: {
              scheme: "https",
              host: TARGET_HOST,
            },
          },
        },
        condition: {
          // Left-anchored to the URL start → exact host, no subdomains.
          urlFilter: `|${scheme}://${host}/`,
          resourceTypes: ["main_frame"],
        },
      });
    }
  }
  return rules;
}
