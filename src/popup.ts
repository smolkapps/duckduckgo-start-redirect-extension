/**
 * Popup script. Reflects whether the current tab is on a host this extension
 * would rewrite, and (defensively) offers a one-click jump if the user somehow
 * landed on a rewritable host with the redirect disabled. Purely cosmetic — the
 * real work is done by DNR + the background fallback.
 */
import { isRewritableHost, rewriteUrl } from "./rewrite.js";

const api: typeof chrome =
  (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome;

async function currentTab(): Promise<chrome.tabs.Tab | undefined> {
  try {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return tabs[0];
  } catch {
    return undefined;
  }
}

async function render(): Promise<void> {
  const status = document.getElementById("status");
  if (!status) return;
  const tab = await currentTab();
  const url = tab?.url ?? "";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* non-URL tab (e.g. chrome://newtab) */
  }

  if (host && isRewritableHost(host)) {
    const next = rewriteUrl(url);
    status.textContent = "This tab is on DuckDuckGo — redirecting…";
    if (next && tab?.id != null) {
      api.tabs.update(tab.id, { url: next });
    }
  } else {
    status.textContent = "Active. Visits to DuckDuckGo are redirected.";
  }
}

void render();
