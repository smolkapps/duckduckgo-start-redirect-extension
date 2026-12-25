/**
 * Popup script. Reflects whether the current tab is on a host this extension
 * would rewrite, and (defensively) offers a one-click jump if the user somehow
 * landed on a rewritable host with the redirect disabled. Purely cosmetic — the
 * real work is done by DNR + the background fallback.
 */
import {
  applyDocumentLocale,
  getMessage,
  renderCodeInterpolatedMessage,
} from "./i18n.js";
import {
  SOURCE_HOSTS,
  TARGET_HOST,
  isRewritableHost,
  rewriteUrl,
} from "./rewrite.js";

function getExtensionApi(): typeof chrome | undefined {
  const g = globalThis as unknown as {
    browser?: typeof chrome;
    chrome?: typeof chrome;
  };
  return g.browser ?? g.chrome;
}

async function currentTab(): Promise<chrome.tabs.Tab | undefined> {
  try {
    const api = getExtensionApi();
    const tabs = await api?.tabs?.query({ active: true, currentWindow: true });
    return tabs?.[0];
  } catch {
    return undefined;
  }
}

export async function renderPopup(doc: Document = document): Promise<void> {
  applyDocumentLocale(doc);

  const footer = doc.getElementById("footer");
  if (footer) {
    renderCodeInterpolatedMessage(footer, "popupFooter", [
      SOURCE_HOSTS[0],
      SOURCE_HOSTS[1],
      TARGET_HOST,
    ]);
  }

  const status = doc.getElementById("status");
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
    status.textContent = getMessage("statusRedirecting");
    if (next && tab?.id != null) {
      getExtensionApi()?.tabs?.update(tab.id, { url: next });
    }
  } else {
    status.textContent = getMessage("statusActive");
  }
}

void renderPopup();
