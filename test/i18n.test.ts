import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  applyDocumentLocale,
  getMessage,
  getTextDirection,
  getUILanguage,
  renderCodeInterpolatedMessage,
} from "../src/i18n.js";
import { renderPopup } from "../src/popup.js";

const here = dirname(fileURLToPath(import.meta.url));
const localesRoot = resolve(here, "../_locales");

interface CatalogEntry {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

function loadLocaleCatalog(locale: string): Record<string, CatalogEntry> {
  return JSON.parse(
    readFileSync(resolve(localesRoot, locale, "messages.json"), "utf8"),
  ) as Record<string, CatalogEntry>;
}

/**
 * Emulates standard Chrome/Firefox `i18n.getMessage` substitution against a real
 * `_locales/<locale>/messages.json` catalog.
 */
function createFakeI18n(locale: string, dir: "ltr" | "rtl" = "ltr") {
  const catalog = loadLocaleCatalog(locale);
  return {
    getUILanguage: () => locale,
    getMessage: (key: string, substitutions?: string | string[]) => {
      if (key === "@@bidi_dir") return dir;
      const entry = catalog[key];
      if (!entry) return "";
      const subs = (
        substitutions === undefined
          ? []
          : Array.isArray(substitutions)
            ? substitutions
            : [substitutions]
      ).map((s) => {
        // Mirror Chromium's native C-string NUL termination in chrome.i18n.
        const nul = s.indexOf("\u0000");
        return nul >= 0 ? s.slice(0, nul) : s;
      });
      let msg = entry.message;
      if (entry.placeholders) {
        for (const [phName, phDef] of Object.entries(entry.placeholders)) {
          const resolved = phDef.content.replace(/\$(\d+)/g, (m, n: string) => {
            const idx = Number(n) - 1;
            return idx >= 0 && idx < subs.length ? subs[idx] : m;
          });
          msg = msg.replace(
            new RegExp(`\\$${phName}\\$`, "gi"),
            () => resolved,
          );
        }
      }
      return msg;
    },
  };
}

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

describe("i18n helpers & popup rendering across canary locales", () => {
  it("falls back cleanly to English when neither browser nor chrome i18n is present", () => {
    expect(getUILanguage()).toBe("en");
    expect(getTextDirection()).toBe("ltr");
    expect(getMessage("appName")).toBe("Start Redirect (Unofficial)");

    const footer = document.createElement("footer");
    renderCodeInterpolatedMessage(footer, "popupFooter", [
      "duckduckgo.com",
      "www.duckduckgo.com",
      "start.duckduckgo.com",
    ]);
    expect(footer.textContent).toBe(
      "Rewrites duckduckgo.com and www.duckduckgo.com to start.duckduckgo.com, keeping path, query, and fragment.",
    );
    expect(footer.querySelectorAll('code[dir="ltr"]')).toHaveLength(3);
  });

  it("prefers browser.i18n over chrome.i18n on Firefox and applies RTL dir for Arabic", async () => {
    mountPopupDom();
    const updateSpy = vi.fn();
    (globalThis as unknown as { browser: unknown }).browser = {
      i18n: createFakeI18n("ar", "rtl"),
      permissions: { contains: vi.fn().mockResolvedValue(true) },
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 1, url: "https://start.duckduckgo.com/?q=privacy" },
        ]),
        update: updateSpy,
      },
    };

    await renderPopup(document);

    const arCatalog = loadLocaleCatalog("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.getElementById("flow")?.getAttribute("dir")).toBe("ltr");
    expect(document.getElementById("status")?.textContent).toBe(
      arCatalog.statusActive.message,
    );
    expect(document.getElementById("unofficial")?.textContent).toBe(
      arCatalog.unofficialNotice.message,
    );
    const codes = [...document.querySelectorAll("#footer code")];
    expect(codes.map((c) => c.textContent)).toEqual([
      "duckduckgo.com",
      "www.duckduckgo.com",
      "start.duckduckgo.com",
    ]);
    for (const c of codes) {
      expect(c.getAttribute("dir")).toBe("ltr");
    }
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("renders Burmese (my), Japanese (ja), German (de), Traditional Chinese (zh_TW), Norwegian Nynorsk (nn), Persian (fa), and Hebrew (he) catalogs", async () => {
    for (const locale of ["my", "ja", "de", "zh_TW", "nn", "fa", "he"] as const) {
      mountPopupDom();
      const updateSpy = vi.fn();
      const dir = locale === "he" || locale === "fa" ? "rtl" : "ltr";
      (globalThis as unknown as { chrome: unknown }).chrome = {
        i18n: createFakeI18n(locale, dir),
        permissions: { contains: vi.fn().mockResolvedValue(true) },
        tabs: {
          query: vi.fn().mockResolvedValue([
            { id: 42, url: "https://duckduckgo.com/?q=localized&ia=web#top" },
          ]),
          update: updateSpy,
        },
      };

      await renderPopup(document);

      const catalog = loadLocaleCatalog(locale);
      expect(document.documentElement.dir).toBe(dir);
      expect(document.getElementById("status")?.textContent).toBe(
        catalog.statusRedirecting.message,
      );
      expect(document.getElementById("flow")?.getAttribute("aria-label")).toBe(
        catalog.flowAriaLabel.message,
      );
      expect(document.getElementById("unofficial")?.textContent).toBe(
        catalog.unofficialNotice.message,
      );
      expect(updateSpy).toHaveBeenCalledWith(42, {
        url: "https://start.duckduckgo.com/?q=localized&ia=web#top",
      });
    }
  });

  it("detects RTL from primary language subtag when @@bidi_dir is unavailable", () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      i18n: {
        getUILanguage: () => "he_IL",
        getMessage: () => "",
      },
    };
    const applied = applyDocumentLocale(document);
    expect(applied).toEqual({ lang: "he-IL", dir: "rtl" });
  });

  it("never passes NUL bytes in chrome.i18n substitutions (Chromium C-string safety)", () => {
    const seenSubs: string[] = [];
    const fake = createFakeI18n("en", "ltr");
    (globalThis as unknown as { chrome: unknown }).chrome = {
      i18n: {
        getUILanguage: () => "en",
        getMessage: (key: string, substitutions?: string | string[]) => {
          if (Array.isArray(substitutions)) seenSubs.push(...substitutions);
          else if (typeof substitutions === "string") seenSubs.push(substitutions);
          return fake.getMessage(key, substitutions);
        },
      },
    };

    const footer = document.createElement("footer");
    renderCodeInterpolatedMessage(footer, "popupFooter", [
      "duckduckgo.com",
      "www.duckduckgo.com",
      "start.duckduckgo.com",
    ]);

    expect(seenSubs.length).toBe(3);
    for (const s of seenSubs) {
      expect(s).not.toContain("\u0000");
    }
    expect(footer.textContent).toBe(
      "Rewrites duckduckgo.com and www.duckduckgo.com to start.duckduckgo.com, keeping path, query, and fragment.",
    );
    expect([...footer.querySelectorAll("code")].map((c) => c.textContent)).toEqual([
      "duckduckgo.com",
      "www.duckduckgo.com",
      "start.duckduckgo.com",
    ]);
  });
});
