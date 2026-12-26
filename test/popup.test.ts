import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi, afterEach } from "vitest";
import { HOST_ORIGINS } from "../src/rewrite.js";
import {
  hasRequiredHostPermissions,
  renderPopup,
  requestHostPermissions,
} from "../src/popup.js";

const here = dirname(fileURLToPath(import.meta.url));
const popupHtmlSource = readFileSync(resolve(here, "../src/popup.html"), "utf8");

function mountPopupDom(): void {
  const withoutScripts = popupHtmlSource.replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    "",
  );
  const parsed = new DOMParser().parseFromString(withoutScripts, "text/html");
  document.documentElement.lang = parsed.documentElement.lang || "en";
  document.documentElement.dir = parsed.documentElement.dir || "ltr";
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
}

afterEach(() => {
  delete (globalThis as unknown as { browser?: unknown }).browser;
  delete (globalThis as unknown as { chrome?: unknown }).chrome;
});

describe("popup permission handling and tab redirect", () => {
  it("shows missing-access warning and grant button when host permissions are absent", async () => {
    mountPopupDom();
    let granted = false;
    const containsSpy = vi.fn(async () => granted);
    const requestSpy = vi.fn(async () => {
      granted = true;
      return true;
    });
    const updateSpy = vi.fn();

    (globalThis as unknown as { browser: unknown }).browser = {
      permissions: { contains: containsSpy, request: requestSpy },
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 17, url: "https://duckduckgo.com/?q=privacy" },
        ]),
        update: updateSpy,
      },
    };

    await renderPopup(document);

    expect(containsSpy).toHaveBeenCalledWith({ origins: [...HOST_ORIGINS] });
    const status = document.getElementById("status")!;
    const panel = document.getElementById("access-panel")!;
    const btn = document.getElementById("grant-access") as HTMLButtonElement;

    expect(status.classList.contains("status-warning")).toBe(true);
    expect(status.textContent).toContain("Site access is off");
    expect(panel.hidden).toBe(false);
    expect(updateSpy).not.toHaveBeenCalled();

    // Clicking "Allow site access" requests permissions, restores focus, and redirects the active tab.
    btn.focus();
    btn.click();
    await vi.waitFor(() => {
      expect(requestSpy).toHaveBeenCalledWith({ origins: [...HOST_ORIGINS] });
      expect(panel.hidden).toBe(true);
      expect(status.classList.contains("status-warning")).toBe(false);
      expect(document.activeElement).toBe(status);
      expect(updateSpy).toHaveBeenCalledWith(17, {
        url: "https://start.duckduckgo.com/?q=privacy",
      });
    });
  });

  it("keeps the access warning visible if the user declines permissions.request", async () => {
    mountPopupDom();
    const requestSpy = vi.fn(async () => false);
    (globalThis as unknown as { chrome: unknown }).chrome = {
      permissions: {
        contains: vi.fn(async () => false),
        request: requestSpy,
      },
      tabs: { query: vi.fn().mockResolvedValue([]), update: vi.fn() },
    };

    await renderPopup(document);

    const panel = document.getElementById("access-panel")!;
    const btn = document.getElementById("grant-access") as HTMLButtonElement;
    expect(panel.hidden).toBe(false);

    btn.click();
    await vi.waitFor(() => expect(requestSpy).toHaveBeenCalledTimes(1));
    expect(panel.hidden).toBe(false);
    expect(
      document.getElementById("status")!.classList.contains("status-warning"),
    ).toBe(true);
  });

  it("hides the access button and shows active status when host access is granted", async () => {
    mountPopupDom();
    const updateSpy = vi.fn();
    (globalThis as unknown as { chrome: unknown }).chrome = {
      permissions: {
        contains: vi.fn(async () => true),
        request: vi.fn(),
      },
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 5, url: "https://start.duckduckgo.com/?q=done" },
        ]),
        update: updateSpy,
      },
    };

    await renderPopup(document);

    expect(document.getElementById("access-panel")!.hidden).toBe(true);
    const status = document.getElementById("status")!;
    expect(status.classList.contains("status-warning")).toBe(false);
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe(
      "Active. Visits to duckduckgo.com redirect to start.duckduckgo.com.",
    );
    expect(document.getElementById("flow")!.getAttribute("role")).toBe("group");
    expect(document.getElementById("unofficial")!.textContent).toContain(
      "Not affiliated",
    );
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("fails closed to missing-access warning if permissions.contains throws", async () => {
    mountPopupDom();
    const failingApi = {
      permissions: {
        contains: vi.fn().mockRejectedValue(new Error("permission query failed")),
        request: vi.fn().mockResolvedValue(false),
      },
      tabs: { query: vi.fn().mockResolvedValue([]), update: vi.fn() },
    };
    (globalThis as unknown as { browser: unknown }).browser = failingApi;

    expect(
      await hasRequiredHostPermissions(failingApi as unknown as typeof chrome),
    ).toBe(false);

    await renderPopup(document);

    expect(
      document.getElementById("status")!.classList.contains("status-warning"),
    ).toBe(true);
    expect(document.getElementById("status")!.textContent).toBe(
      "Site access is off. Allow access to redirect duckduckgo.com.",
    );
    expect(document.getElementById("access-panel")!.hidden).toBe(false);
  });

  it("handles missing permissions API cleanly in standalone preview", async () => {
    expect(await hasRequiredHostPermissions(undefined)).toBe(true);
    expect(await requestHostPermissions(undefined)).toBe(false);
  });
});
