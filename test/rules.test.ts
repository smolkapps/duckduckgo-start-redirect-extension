import { describe, it, expect } from "vitest";
import { buildRules } from "../src/rules.js";
import { SOURCE_HOSTS, TARGET_HOST } from "../src/rewrite.js";

describe("buildRules (declarativeNetRequest static ruleset)", () => {
  const rules = buildRules();

  it("emits one rule per source host per scheme (http + https)", () => {
    expect(rules).toHaveLength(SOURCE_HOSTS.length * 2);
  });

  it("assigns unique positive integer ids starting at 1", () => {
    const ids = rules.map((r) => r.id);
    expect(ids).toEqual([1, 2, 3, 4]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toBeGreaterThan(0);
  });

  it("every rule redirects to the target host over https", () => {
    for (const r of rules) {
      expect(r.action.type).toBe("redirect");
      expect(r.action.redirect.transform.host).toBe(TARGET_HOST);
      expect(r.action.redirect.transform.scheme).toBe("https");
    }
  });

  it("each rule is scoped to main_frame only", () => {
    for (const r of rules) {
      expect(r.condition.resourceTypes).toEqual(["main_frame"]);
    }
  });

  it("uses START-anchored urlFilters for exact-host matching (no subdomain bleed)", () => {
    for (const r of rules) {
      // Must begin with the left anchor so it pins the host at the URL start.
      expect(r.condition.urlFilter.startsWith("|")).toBe(true);
      // ...and must NOT use the `||` domain anchor (which would match subdomains).
      expect(r.condition.urlFilter.startsWith("||")).toBe(false);
    }
  });

  it("covers exactly the apex and www over both schemes", () => {
    const filters = rules.map((r) => r.condition.urlFilter).sort();
    expect(filters).toEqual(
      [
        "|http://duckduckgo.com/",
        "|http://www.duckduckgo.com/",
        "|https://duckduckgo.com/",
        "|https://www.duckduckgo.com/",
      ].sort(),
    );
  });

  it("no urlFilter matches the destination host (no redirect loop)", () => {
    // The anchored filters must never be a prefix of a start.duckduckgo.com URL.
    const destUrls = [
      "https://start.duckduckgo.com/",
      "https://start.duckduckgo.com/?q=x",
      "http://start.duckduckgo.com/",
    ];
    for (const r of rules) {
      const needle = r.condition.urlFilter.slice(1); // drop the leading "|"
      for (const url of destUrls) {
        expect(url.startsWith(needle)).toBe(false);
      }
    }
  });

  it("no urlFilter matches sibling functional subdomains", () => {
    const siblingUrls = [
      "https://html.duckduckgo.com/html/?q=x",
      "https://lite.duckduckgo.com/lite/?q=x",
      "https://links.duckduckgo.com/?q=x",
    ];
    for (const r of rules) {
      const needle = r.condition.urlFilter.slice(1);
      for (const url of siblingUrls) {
        expect(url.startsWith(needle)).toBe(false);
      }
    }
  });

  it("does match the real apex/www homepage URLs", () => {
    const hitUrls = [
      "https://duckduckgo.com/",
      "https://duckduckgo.com/?q=x",
      "http://duckduckgo.com/?q=x",
      "https://www.duckduckgo.com/?q=x",
    ];
    for (const url of hitUrls) {
      const matched = rules.some((r) => url.startsWith(r.condition.urlFilter.slice(1)));
      expect(matched).toBe(true);
    }
  });

  it("serializes to valid JSON", () => {
    expect(() => JSON.parse(JSON.stringify(rules))).not.toThrow();
  });
});
