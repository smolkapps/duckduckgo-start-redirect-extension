/**
 * Background service worker (MV3).
 *
 * The primary redirect is handled declaratively by the static DNR ruleset
 * (see rules.json / src/rules.ts), which fires at the network layer before the
 * page loads. This worker adds a defensive `webNavigation.onBeforeNavigate`
 * fallback that runs the SAME pure `rewriteUrl` logic, so the extension still
 * works if:
 *   - DNR is unavailable/disabled for the install, or
 *   - a navigation slips through (e.g. some history/SPA transitions),
 * and so behavior is identical across Chrome and Firefox.
 *
 * Uses the `webextension-polyfill`-style global: Firefox exposes `browser`,
 * Chrome exposes `chrome`. We pick whichever exists. Tab updates use the
 * promise-returning API where available and fall back to the callback form.
 */
import { rewriteUrl } from "./rewrite.js";

// Cross-browser API handle. `globalThis.browser` on Firefox; else `chrome`.
const api: typeof chrome =
  (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome;

/**
 * Navigate the given tab to `url`. Resolves when the update is issued.
 * Swallows errors (tab closed mid-flight, etc.) so a single failure can't crash
 * the worker.
 */
function updateTab(tabId: number, url: string): void {
  try {
    api.tabs.update(tabId, { url });
  } catch {
    // tab may have been closed between the navigation event and now — ignore.
  }
}

/**
 * Handler for a navigation-starting event. Only acts on top-level frames
 * (frameId === 0); sub-frames are never rewritten. Exported for unit testing.
 */
export function handleNavigation(
  details: { tabId: number; url: string; frameId: number },
  navigate: (tabId: number, url: string) => void = updateTab,
): boolean {
  if (details.frameId !== 0) return false; // only the main frame
  if (details.tabId < 0) return false; // e.g. prerender with no real tab
  const next = rewriteUrl(details.url);
  if (next === null || next === details.url) return false;
  navigate(details.tabId, next);
  return true;
}

// Wire up the fallback listener. Restrict the URL filter to the source hosts so
// the worker isn't woken for unrelated navigations.
if (api.webNavigation?.onBeforeNavigate?.addListener) {
  api.webNavigation.onBeforeNavigate.addListener(
    (details) => {
      handleNavigation(details);
    },
    {
      url: [
        { hostEquals: "duckduckgo.com" },
        { hostEquals: "www.duckduckgo.com" },
      ],
    },
  );
}
