/**
 * Toolbar popup script.
 *
 * 1. Verifies that required host permissions (`duckduckgo.com`,
 *    `www.duckduckgo.com`) are actually granted before claiming "Active"
 *    (critical on Firefox MV3 where host permissions are user-revocable, and on
 *    Chrome when Site Access is switched to "On click").
 * 2. When host access is missing, displays an explicit notice and an "Allow
 *    site access" button bound to `permissions.request`.
 * 3. When host access is active and the current tab happens to be on a
 *    rewritable host (for example a tab opened before install), redirects that
 *    tab immediately using `activeTab`.
 */
import {
  applyDocumentLocale,
  getMessage,
  renderCodeInterpolatedMessage,
} from "./i18n.js";
import {
  HOST_ORIGINS,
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

export async function hasRequiredHostPermissions(
  api: typeof chrome | undefined = getExtensionApi(),
): Promise<boolean> {
  if (!api?.permissions?.contains) return true;
  try {
    const res = await api.permissions.contains({
      origins: [...HOST_ORIGINS],
    });
    return Boolean(res);
  } catch {
    return false;
  }
}

export async function requestHostPermissions(
  api: typeof chrome | undefined = getExtensionApi(),
): Promise<boolean> {
  if (!api?.permissions?.request) return false;
  try {
    const res = await api.permissions.request({
      origins: [...HOST_ORIGINS],
    });
    return Boolean(res);
  } catch {
    return false;
  }
}

async function currentTab(
  api: typeof chrome | undefined = getExtensionApi(),
): Promise<chrome.tabs.Tab | undefined> {
  try {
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

  const accessPanel = doc.getElementById("access-panel");
  const grantBtn = doc.getElementById("grant-access") as HTMLButtonElement | null;
  const api = getExtensionApi();

  const hasAccess = await hasRequiredHostPermissions(api);
  if (!hasAccess) {
    status.textContent = getMessage("statusNeedsAccess");
    status.classList.add("status-warning");
    if (accessPanel) accessPanel.hidden = false;
    if (grantBtn) {
      grantBtn.onclick = async () => {
        const hadFocus = doc.activeElement === grantBtn;
        const granted = await requestHostPermissions(api);
        if (granted) {
          await renderPopup(doc);
          if (hadFocus) status.focus();
        }
      };
    }
    return;
  }

  status.classList.remove("status-warning");
  if (accessPanel) accessPanel.hidden = true;

  const tab = await currentTab(api);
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
      api?.tabs?.update(tab.id, { url: next });
    }
  } else {
    status.textContent = getMessage("statusActive");
  }
}

void renderPopup();
