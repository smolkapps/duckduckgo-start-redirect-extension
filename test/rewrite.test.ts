import { describe, it, expect } from "vitest";
import {
  rewriteUrl,
  isRewritableHost,
  TARGET_HOST,
  SOURCE_HOSTS,
} from "../src/rewrite.js";

describe("isRewritableHost", () => {
  it("matches the bare apex", () => {
    expect(isRewritableHost("duckduckgo.com")).toBe(true);
  });

  it("matches the www variant", () => {
    expect(isRewritableHost("www.duckduckgo.com")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isRewritableHost("DuckDuckGo.com")).toBe(true);
    expect(isRewritableHost("WWW.DUCKDUCKGO.COM")).toBe(true);
  });

  it("trims surrounding whitespace", () => {
    expect(isRewritableHost("  duckduckgo.com  ")).toBe(true);
  });

  it("does NOT match the destination host (loop guard)", () => {
    expect(isRewritableHost(TARGET_HOST)).toBe(false);
    expect(isRewritableHost("start.duckduckgo.com")).toBe(false);
  });

  it("does NOT match other functional subdomains", () => {
    expect(isRewritableHost("html.duckduckgo.com")).toBe(false);
    expect(isRewritableHost("lite.duckduckgo.com")).toBe(false);
    expect(isRewritableHost("links.duckduckgo.com")).toBe(false);
  });

  it("does NOT match suffix-spoof lookalike hosts", () => {
    expect(isRewritableHost("duckduckgo.com.evil.example")).toBe(false);
    expect(isRewritableHost("notduckduckgo.com")).toBe(false);
    expect(isRewritableHost("duckduckgo.com.")).toBe(false); // trailing dot
  });

  it("does NOT match unrelated hosts", () => {
    expect(isRewritableHost("duck.com")).toBe(false);
    expect(isRewritableHost("google.com")).toBe(false);
    expect(isRewritableHost("")).toBe(false);
  });
});

describe("rewriteUrl", () => {
  it("rewrites the bare homepage", () => {
    expect(rewriteUrl("https://duckduckgo.com/")).toBe("https://start.duckduckgo.com/");
  });

  it("rewrites without an explicit trailing slash", () => {
    // URL normalizes the apex to include a trailing slash.
    expect(rewriteUrl("https://duckduckgo.com")).toBe("https://start.duckduckgo.com/");
  });

  it("preserves the query string (a real search)", () => {
    expect(rewriteUrl("https://duckduckgo.com/?q=rust+webextension&ia=web")).toBe(
      "https://start.duckduckgo.com/?q=rust+webextension&ia=web",
    );
  });

  it("preserves the path", () => {
    expect(rewriteUrl("https://duckduckgo.com/settings")).toBe(
      "https://start.duckduckgo.com/settings",
    );
  });

  it("preserves the fragment", () => {
    expect(rewriteUrl("https://duckduckgo.com/?q=cats#images")).toBe(
      "https://start.duckduckgo.com/?q=cats#images",
    );
  });

  it("rewrites the www variant", () => {
    expect(rewriteUrl("https://www.duckduckgo.com/?q=x")).toBe(
      "https://start.duckduckgo.com/?q=x",
    );
  });

  it("upgrades http to https on rewrite (no cleartext downgrade)", () => {
    expect(rewriteUrl("http://duckduckgo.com/?q=x")).toBe(
      "https://start.duckduckgo.com/?q=x",
    );
  });

  it("preserves a non-default port? — apex has none, but path with encoded chars survives", () => {
    expect(rewriteUrl("https://duckduckgo.com/?q=a%20b%26c")).toBe(
      "https://start.duckduckgo.com/?q=a%20b%26c",
    );
  });

  it("returns null for the already-correct destination (no loop)", () => {
    expect(rewriteUrl("https://start.duckduckgo.com/?q=x")).toBeNull();
  });

  it("returns null for other DDG subdomains", () => {
    expect(rewriteUrl("https://html.duckduckgo.com/html/?q=x")).toBeNull();
    expect(rewriteUrl("https://lite.duckduckgo.com/lite/?q=x")).toBeNull();
  });

  it("returns null for suffix-spoof hosts", () => {
    expect(rewriteUrl("https://duckduckgo.com.evil.example/?q=x")).toBeNull();
  });

  it("returns null for unrelated hosts", () => {
    expect(rewriteUrl("https://www.google.com/search?q=x")).toBeNull();
    expect(rewriteUrl("https://duck.com/")).toBeNull();
  });

  it("returns null for non-http(s) schemes", () => {
    expect(rewriteUrl("ftp://duckduckgo.com/file")).toBeNull();
    expect(rewriteUrl("about:blank")).toBeNull();
    expect(rewriteUrl("moz-extension://abc/duckduckgo.com")).toBeNull();
  });

  it("returns null for unparseable input", () => {
    expect(rewriteUrl("not a url")).toBeNull();
    expect(rewriteUrl("")).toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(rewriteUrl(undefined as any)).toBeNull();
  });

  it("is idempotent: rewriting the output yields no further change", () => {
    const once = rewriteUrl("https://duckduckgo.com/?q=x");
    expect(once).not.toBeNull();
    expect(rewriteUrl(once as string)).toBeNull();
  });
});

describe("constants sanity", () => {
  it("target host is start.duckduckgo.com", () => {
    expect(TARGET_HOST).toBe("start.duckduckgo.com");
  });
  it("source hosts are exactly apex + www", () => {
    expect([...SOURCE_HOSTS].sort()).toEqual(
      ["duckduckgo.com", "www.duckduckgo.com"].sort(),
    );
  });
  it("target is never also a source (would loop)", () => {
    expect(SOURCE_HOSTS).not.toContain(TARGET_HOST);
  });
});
