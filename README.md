# DuckDuckGo → Start Redirect

A tiny Manifest V3 WebExtension (Firefox + Chrome) that redirects
`duckduckgo.com` and `www.duckduckgo.com` to **`start.duckduckgo.com`**,
preserving your path, query string, and fragment.

## Why

`start.duckduckgo.com` is a distinct origin from `duckduckgo.com`. Some people
deliberately route their searches through `start.` for a cleaner /
cookie-fresh search origin (the original author's stated goal was cookie
clearing). This extension makes that automatic: type a query in the address
bar, hit DuckDuckGo, and you land on `start.` every time — without manually
editing the host or keeping a bookmark.

```
https://duckduckgo.com/?q=privacy   →   https://start.duckduckgo.com/?q=privacy
https://www.duckduckgo.com/settings →   https://start.duckduckgo.com/settings
```

## How it works

Two layers, both derived from one source of truth
(`SOURCE_HOSTS` / `TARGET_HOST` in `src/rewrite.ts`):

1. **`declarativeNetRequest` static rules** (`rules.json`, generated from
   `src/rules.ts`). These fire at the network layer on the `main_frame`
   request, before the original page loads — no flash of `duckduckgo.com`, no
   extra back-button history entry. This is the primary mechanism.
2. **`webNavigation.onBeforeNavigate` fallback** (`src/background.ts`). Runs the
   identical pure `rewriteUrl()` logic as a belt-and-suspenders for installs /
   transitions where the static rule doesn't apply, and to keep behavior
   identical across browsers.

### What it deliberately does *not* touch

- `start.duckduckgo.com` itself — guarded against, so there is no redirect loop.
- Other functional subdomains: `html.`, `lite.`, `links.`, etc. — left alone so
  those endpoints keep working.
- Suffix-spoof lookalikes like `duckduckgo.com.evil.example` — host matching is
  **exact**, never a suffix match.
- `http://` is upgraded to `https://` on the rewrite (never a cleartext
  downgrade).

## Permissions

| Permission             | Why |
| ---------------------- | --- |
| `declarativeNetRequest`| Apply the static host-redirect rule. |
| `webNavigation`        | The fallback redirect listener. |
| `tabs`                 | Issue `tabs.update()` in the fallback and reflect status in the popup. |
| host: `*://(www.)duckduckgo.com/*` | Scope of the rules and listener. |

No analytics, no network calls of its own, no remote code.

## Build

All install/build/test is offloaded; locally you only need Node ≥ 20.

```bash
npm install
npm run build      # gen rules → vite build → assemble & validate dist/
npm test           # vitest unit tests
npm run package    # build + produce web-ext.zip
```

Output lands in `dist/` (a complete, loadable extension) and `web-ext.zip`
(ready for AMO / Chrome Web Store).

## Load it unpacked

**Chrome / Edge**

1. `npm run build`
2. Go to `chrome://extensions`, enable *Developer mode*.
3. *Load unpacked* → select the `dist/` folder.

**Firefox**

1. `npm run build`
2. Go to `about:debugging#/runtime/this-firefox`.
3. *Load Temporary Add-on…* → select `dist/manifest.json`.

## Project layout

```
_locales/         45 WebExtension locale bundles (incl. Burmese `my`)
store-listings/   localized Chrome Web Store / AMO descriptions & policy revision metadata
src/
  rewrite.ts      pure host-rewrite logic (the only thing with real behavior)
  rules.ts        builds the declarativeNetRequest ruleset from rewrite.ts
  background.ts   MV3 service worker + webNavigation fallback
  i18n.ts         cross-browser WebExtension i18n + RTL/Bidi-safe DOM helper
  popup.html/.ts  localized status popup
  manifest.json   MV3 manifest (Chrome + Firefox via browser_specific_settings)
scripts/
  gen-rules.ts    src/rules.ts → src/rules.json
  postbuild.ts    copy static assets & _locales/ into dist/ + validate manifest & i18n
  zip.ts          dist/ → web-ext.zip
test/             vitest suites for rewrite, rules, background, and popup i18n
tests/            Python verification suite (`test_extension_i18n.py`) for all 45 locales
```

## Tests

The unit and localization suites cover the load-bearing logic exhaustively:
apex/www rewriting, query/path/fragment preservation, http→https upgrade, the
loop guard, exact-host matching (rejecting suffix spoofs and sibling
subdomains), DNR rule shape, the background navigation handler, popup
`browser.i18n`/`chrome.i18n` rendering (including RTL Bidi isolation and tall
scripts), and deterministic validation across all 45 `_locales/` bundles and
`store-listings/` (key/placeholder parity, `appName <= 45`, `appDesc <= 132`,
NFC normalization, and policy-revision sync). See `test/` and `tests/`.

## License

MIT — see [LICENSE](./LICENSE).
