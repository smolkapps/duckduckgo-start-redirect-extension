import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * background.ts runs top-level code that registers a webNavigation listener and
 * reads a cross-browser `browser`/`chrome` global. We install a minimal fake
 * before importing it, then exercise the exported pure-ish `handleNavigation`
 * with an injected navigate spy (so no real tab API is needed).
 */

interface FakeListener {
  addListener: ReturnType<typeof vi.fn>;
}

const addListenerSpy = vi.fn();

// Minimal chrome shim sufficient for module top-level + handler default path.
const fakeChrome = {
  tabs: { update: vi.fn() },
  webNavigation: {
    onBeforeNavigate: { addListener: addListenerSpy } as FakeListener,
  },
};

// Expose as the global the module looks for. It prefers `browser`, then `chrome`.
(globalThis as unknown as { chrome: typeof fakeChrome }).chrome = fakeChrome;

// Import AFTER the global is in place. The module registers its listener at
// load time, so snapshot that call BEFORE any beforeEach can clear mock state.
const { handleNavigation } = await import("../src/background.js");
const registrationCallsAtLoad = addListenerSpy.mock.calls.length;
const registrationFilterAtLoad = addListenerSpy.mock.calls[0]?.[1];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("background module registration", () => {
  it("registers a webNavigation.onBeforeNavigate listener at load", () => {
    expect(registrationCallsAtLoad).toBe(1);
    expect(registrationFilterAtLoad.url).toEqual([
      { hostEquals: "duckduckgo.com" },
      { hostEquals: "www.duckduckgo.com" },
    ]);
  });
});

describe("handleNavigation", () => {
  it("navigates the main frame from duckduckgo.com to start", () => {
    const nav = vi.fn();
    const acted = handleNavigation(
      { tabId: 7, url: "https://duckduckgo.com/?q=x", frameId: 0 },
      nav,
    );
    expect(acted).toBe(true);
    expect(nav).toHaveBeenCalledWith(7, "https://start.duckduckgo.com/?q=x");
  });

  it("ignores sub-frames (frameId !== 0)", () => {
    const nav = vi.fn();
    const acted = handleNavigation(
      { tabId: 7, url: "https://duckduckgo.com/?q=x", frameId: 1 },
      nav,
    );
    expect(acted).toBe(false);
    expect(nav).not.toHaveBeenCalled();
  });

  it("ignores navigations with no real tab (tabId < 0)", () => {
    const nav = vi.fn();
    const acted = handleNavigation(
      { tabId: -1, url: "https://duckduckgo.com/?q=x", frameId: 0 },
      nav,
    );
    expect(acted).toBe(false);
    expect(nav).not.toHaveBeenCalled();
  });

  it("does nothing when already on the destination host", () => {
    const nav = vi.fn();
    const acted = handleNavigation(
      { tabId: 7, url: "https://start.duckduckgo.com/?q=x", frameId: 0 },
      nav,
    );
    expect(acted).toBe(false);
    expect(nav).not.toHaveBeenCalled();
  });

  it("does nothing for unrelated hosts", () => {
    const nav = vi.fn();
    const acted = handleNavigation(
      { tabId: 7, url: "https://example.com/", frameId: 0 },
      nav,
    );
    expect(acted).toBe(false);
    expect(nav).not.toHaveBeenCalled();
  });

  it("uses the default navigate (api.tabs.update) when none injected", () => {
    const acted = handleNavigation({
      tabId: 9,
      url: "https://www.duckduckgo.com/?q=y",
      frameId: 0,
    });
    expect(acted).toBe(true);
    expect(fakeChrome.tabs.update).toHaveBeenCalledWith(9, {
      url: "https://start.duckduckgo.com/?q=y",
    });
  });
});
