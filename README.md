# Start Redirect (Unofficial)

A small Manifest V3 browser extension for Chromium and Firefox that redirects `duckduckgo.com` and `www.duckduckgo.com` to **`start.duckduckgo.com`**, keeping your URL path, query string, and hash fragment intact.

> **Unofficial extension:** This is an independent, free, open-source project under the MIT license. It isn't affiliated with, sponsored by, or endorsed by DuckDuckGo, Inc.

<p align="center">
  <img src="docs/screenshots/popup-light.png" alt="Start Redirect toolbar popup in light mode showing active status, duckduckgo.com to start.duckduckgo.com rule, and non-affiliation notice" width="320" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/popup-dark.png" alt="Start Redirect toolbar popup in dark mode showing active status, duckduckgo.com to start.duckduckgo.com rule, and non-affiliation notice" width="320" />
</p>

## Why use `start.duckduckgo.com`?

`start.duckduckgo.com` runs on a separate origin from `duckduckgo.com`, so site settings saved on `duckduckgo.com` may not carry over. If you prefer searching on `start.duckduckgo.com` without editing the address bar by hand or keeping a separate bookmark, this extension sends any link, bookmark, or address-bar search aimed at `duckduckgo.com` straight there.

```text
https://duckduckgo.com/?q=privacy      ->  https://start.duckduckgo.com/?q=privacy
https://www.duckduckgo.com/settings    ->  https://start.duckduckgo.com/settings
https://duckduckgo.com/?q=cats#images  ->  https://start.duckduckgo.com/?q=cats#images
http://duckduckgo.com/?q=upgrade       ->  https://start.duckduckgo.com/?q=upgrade
```

## Install

Prebuilt Chromium and Firefox archives (with SHA-256 checksums) are published on the [GitHub Releases](https://github.com/smolkapps/duckduckgo-start-redirect-extension/releases/latest) page. The extension isn't yet listed on the Chrome Web Store or Mozilla Add-ons (AMO), so manual installation from a release zip is the current way to install it.

### Chrome, Brave, Edge, or Arc (Chrome 96+)

1. Download `start-redirect-ddg-chromium-<version>.zip` from the latest release and unzip it into a permanent folder (Chrome reads unpacked extensions directly from that folder).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

### Firefox (temporary test load)

1. Download `start-redirect-ddg-firefox-<version>.zip` from the latest release and unzip it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and pick `manifest.json` inside the unzipped folder.

Unsigned Firefox add-ons can only be loaded temporarily in standard Firefox releases, so Firefox removes them when you restart the browser. Note that the Firefox package passes Mozilla's `addons-linter` with 0 errors and 0 warnings, and targets Firefox 140+ / Firefox for Android 142+ in its manifest, but it hasn't yet been runtime-tested in a live Firefox desktop or Android browser. If Firefox starts with site access turned off for `duckduckgo.com`, open the toolbar popup and click **Allow site access**.

### Private / Incognito windows

Both Chrome and Firefox keep extensions disabled in Incognito or Private windows by default. If you want redirects there too, turn on **Allow in Incognito** (Chrome) or **Run in Private Windows** (Firefox) in your browser's extension details.

### Verify downloads

Each release includes `SHA256SUMS.txt` covering both archives. After downloading your zip and `SHA256SUMS.txt` into the same directory, run:

```bash
shasum -a 256 --ignore-missing -c SHA256SUMS.txt   # macOS
sha256sum --ignore-missing -c SHA256SUMS.txt       # Linux
```

## How it works

All redirect rules are generated from one file (`src/rewrite.ts`) into 4 static Manifest V3 `declarativeNetRequest` rules (`rules.json`, covering `http://` and `https://` for both `duckduckgo.com` and `www.duckduckgo.com`). Because the browser applies those static rules at the network layer before `duckduckgo.com` begins loading, network-layer redirects run with no background service worker, no page flash, and no extra entry added to your Back button history. Plain `http://` visits to either host are upgraded to `https://start.duckduckgo.com` at the same time.

If you already have a `duckduckgo.com` tab open (for instance before installing or before granting site access) and click the toolbar icon, the popup uses `activeTab` to redirect that open tab directly.

### What it leaves alone

- `start.duckduckgo.com` itself, so there is never a redirect loop.
- Other DuckDuckGo subdomains (`html.duckduckgo.com`, `lite.duckduckgo.com`, `links.duckduckgo.com`, and others).
- Subframes (`iframe` embeds) and subresources.
- Lookalike domains such as `duckduckgo.com.example.com`, because matching is pinned to the exact host.

## Permissions and privacy

This extension collects zero data, runs no analytics, makes no external network calls, and runs no background script.

| Permission | Why it's needed |
| --- | --- |
| `declarativeNetRequestWithHostAccess` | Applies the 4 static host-redirect rules strictly on hosts you allow. Doesn't trigger Chrome's broad "Block content on any page" warning. |
| `activeTab` | Lets the toolbar popup check and redirect the current tab when you click the icon (for example, a tab already open on `duckduckgo.com` before install). Doesn't request browsing-history access. |
| Host access: `*://duckduckgo.com/*`, `*://www.duckduckgo.com/*` | Limits redirects to those two exact hosts. Chrome will still ask you to allow the extension to read and change data on `duckduckgo.com` and `www.duckduckgo.com`, and nothing else. If you switch site access to "On click" in Chrome or keep host access off in Firefox, the popup detects it and shows an **Allow site access** button. |

## Build from source

Requires Node.js 20 or newer (plus Python 3 if you want to run the localization test suite).

```bash
npm install
npm run typecheck  # TypeScript check
npm run package    # build dist/ (Firefox) + dist-chromium/ (Chromium) + release zips + SHA256SUMS.txt
npm test           # Vitest unit tests + Python localization and store-listing checks
```

Built outputs land in:

- `dist/` (Firefox MV3 layout with `browser_specific_settings` targeting Firefox 140+ / Firefox for Android 142+ and all 48 `_locales/` bundles including Norwegian `nb` and `nn`; passes `addons-linter`, not yet runtime-tested on live Firefox)
- `dist-chromium/` (Chromium MV3 layout omitting Firefox-only manifest keys and Firefox-only `nb`/`nn` locale folders, declaring `minimum_chrome_version: "96"`, and shipping 46 Chrome Web Store locales)
- `release/start-redirect-ddg-chromium-<version>.zip`, `release/start-redirect-ddg-firefox-<version>.zip`, and `release/SHA256SUMS.txt`

## Project layout

```text
_locales/         48 WebExtension locale bundles (including RTL `ar`/`fa`/`he`, Firefox `nb`/`nn`, and Burmese `my`)
docs/screenshots/ Light and dark popup screenshots captured from Chromium
icons/            Brand-independent toolbar and store PNG icons (16, 32, 48, 128 px)
store-listings/   Localized store summaries, descriptions, and policy-revision metadata (48 locales)
src/
  rewrite.ts      Pure host-rewrite logic and allowed host constants
  rules.ts        Builds the 4 static declarativeNetRequest rules from rewrite.ts
  i18n.ts         Cross-browser WebExtension i18n + RTL/Bidi-safe DOM interpolation
  popup.html/.ts  Status popup with revocable host-permission detection
  manifest.json   Manifest V3 source manifest
scripts/
  gen-rules.ts    Generates src/rules.json from src/rules.ts
  postbuild.ts    Assembles and validates dist/ and dist-chromium/
  zip.ts          Builds release zips and SHA256SUMS.txt
test/             Vitest suites (rewrite, rules, i18n, popup)
tests/            Python verification suite (test_extension_i18n.py) across all 48 locales
```

## License

MIT. See [LICENSE](./LICENSE). Free, open source, and has no tracking or paywalls.
