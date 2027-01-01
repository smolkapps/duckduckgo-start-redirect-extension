# Worklog — DuckDuckGo Start Redirect Extension Localization

## Goal
Execute full global WebExtension localization across 45 locales (including Burmese `my`) for `duckduckgo-start-redirect-extension`, covering RTL/tall-script layout safety, copy hygiene, and Chrome Web Store / AMO Unicode character budgets.

## Baseline & Audit Findings (2026-12-25)
- Baseline commit: `d61e638` (`DuckDuckGo → start.duckduckgo.com redirect WebExtension (MV3)`).
- Reviewed `README.md`, `package.json`, `src/*`, `scripts/*`, and `test/*`.
- **Finding 1 (Manifest CWS character limit breach)**: Original hardcoded `src/manifest.json` `"description"` was 140 characters, exceeding Chrome Web Store's 132-character hard limit. Tightened English `appDesc` to 119 characters and enforced `len(appName) <= 45` and `len(appDesc) <= 132` (both Unicode code points and UTF-16 code units) across all 45 locales (max `appName` = 35/45 in `pt_PT`; max `appDesc` = 130/132 in `en_GB`).
- **Finding 2 (Popup mid-TLD wrap & RTL spacing)**: Visual headless Chrome smoke renders across `en`, `de`, `ja`, `ar`, `my`, and `ml` revealed `word-break: break-all` in `.flow` split `start.duckduckgo.com` into `start.duckduckgo.c` / `om` at 300–320px width, and attached Arabic conjunction `و` directly against `www.duckduckgo.com`. Widened popup body to `336px`, switched `.flow` to `display: flex; flex-wrap: wrap` at `11.5px` monospace so `duckduckgo.com → start.duckduckgo.com` renders on one clean line, and added typographic spacing around LTR hostnames in Arabic (`ar`).

## Actions Completed
1. **WebExtension i18n Wiring**:
   - Updated `src/manifest.json` with `"default_locale": "en"`, `"name": "__MSG_appName__"`, `"description": "__MSG_appDesc__"`, and `"action.default_title": "__MSG_actionTitle__"`, leaving all permissions, host patterns (`*://duckduckgo.com/*`, `*://www.duckduckgo.com/*`), and `declarative_net_request` / `background` redirect rules completely untouched.
   - Added `src/i18n.ts` supporting `browser.i18n` and `chrome.i18n`, English fallback strings, runtime `<html lang dir="ltr|rtl">` detection (`@@bidi_dir` + RTL primary language subtag fallback), and `renderCodeInterpolatedMessage` using `createTextNode` + `<code dir="ltr">` (zero `innerHTML`, AMO `addons-linter` clean, full RTL Bidi isolation).
   - Updated `src/popup.html` and `src/popup.ts` with logical CSS layout, `1.55` vertical line-height for tall scripts (`my`, `th`, `vi`, Indic scripts), and localized UI strings.
   - Updated `scripts/postbuild.ts` to copy `_locales/` into `dist/_locales/` and fail the build if `default_locale`, any manifest `__MSG_*__` key, or the `45` / `132` character limits are violated.
2. **45 Global Locales & Store Listings**:
   - Generated `_locales/<locale>/messages.json` for all 45 locales: `en`, `en_GB`, `es`, `es_419`, `pt_BR`, `pt_PT`, `fr`, `de`, `it`, `nl`, `sv`, `da`, `no`, `fi`, `pl`, `cs`, `sk`, `hu`, `ro`, `hr`, `sl`, `ca`, `el`, `tr`, `ru`, `uk`, `ar`, `he`, `hi`, `mr`, `bn`, `gu`, `kn`, `ml`, `ta`, `te`, `th`, `vi`, `id`, `ms`, `ja`, `ko`, `zh_CN`, `zh_TW`, `my`.
   - Generated `store-listings/<locale>/description.txt`, `store-listings/<locale>/metadata.json`, and `store-listings/policy_revision.json` (`policy_revision: "2026-12-25.v1"`, SHA-256 locked to `en` source disclosures).
3. **Verification Suites & Packaging**:
   - Added `tests/test_extension_i18n.py` (7 deterministic tests: manifest `default_locale` & tokens, 45+ locale presence incl. Burmese `my`, valid NFC JSON + 100% key & placeholder parity, `appName <= 45` & `appDesc <= 132` + ASCII domain preservation, regional browser idioms & copy hygiene, store listing & `policy_revision` parity, and `dist/_locales` parity).
   - Added `test/i18n.test.ts` (Vitest runtime tests for `src/i18n.ts` and `src/popup.ts` across `en`, `ar`, `he`, `my`, `ja`, `de`, `zh_TW`).
   - Verified `npm run typecheck`, `npm run package` (`web-ext.zip` with 45 `_locales/*/messages.json`), `npm test` (47 Vitest tests + 7 Python `unittest` tests), and headless Chrome visual renders (`en`, `de`, `ja`, `ar`, `my`, `ml`).

## Current State & Next Steps
- All build, typecheck, packaging, unit, i18n, and visual checks pass.
- Ready to commit as `smolkai <smolkai@users.noreply.github.com>` and fast-forward push to `origin/main`.

---

# Release Log — v1.1.0 (2026-12-26)

## Changes
1. **Static DNR-only redirects**: Removed `src/background.ts` and `test/background.test.ts` after live Chromium testing showed `webNavigation.onBeforeNavigate` calling `tabs.update()` raced ahead of static DNR rules (`net::ERR_ABORTED`). Top-level redirects now run strictly through the 4 static `declarativeNetRequest` rules (`2 hosts x 2 schemes`) as atomic `307` rewrites with no background service worker and no extra Back-button history entry.
2. **Least-privilege permissions**: Switched manifest permissions from `["declarativeNetRequest", "webNavigation", "tabs"]` to `["declarativeNetRequestWithHostAccess", "activeTab"]` scoped to `*://duckduckgo.com/*` and `*://www.duckduckgo.com/*`, removing Chrome's broad browsing-history and block-content install warnings.
3. **Revocable host-permission handling**: Updated `src/popup.ts` and `src/popup.html` to query `permissions.contains({ origins: HOST_ORIGINS })` (failing closed on errors), show a status warning and **Allow site access** button (`permissions.request`) when access is off, restore focus to `#status` after granting, and add `role="status"` / `role="group"` accessibility attributes.
4. **Independent branding and non-affiliation notice**: Renamed the extension to **Start Redirect (Unofficial)** across all 45 locales (`popupTitle: "Start Redirect"`), replaced icons and popup palette with neutral slate/teal, removed the decorative status dot, and added an explicit non-affiliation notice in the popup, store listings (`policy_revision: "2026-12-26.v2"`), and `README.md`.
5. **Dual browser packaging**: Added `gecko_android.strict_min_version: "142.0"`, mirrored `no` -> `nb` in `dist/_locales/` for Firefox, added `minimum_chrome_version: "96"` and stripped `browser_specific_settings` in `dist-chromium/manifest.json`, validated `host_permissions` and `rules.json` in `scripts/postbuild.ts`, and produced `release/start-redirect-ddg-chromium-1.1.0.zip`, `release/start-redirect-ddg-firefox-1.1.0.zip`, and `release/SHA256SUMS.txt`.
6. **ASCII sentinel hardening**: Replaced code-interpolation sentinels in `src/i18n.ts` with pure printable ASCII tokens and added a Chromium C-string NUL-truncation regression test in `test/i18n.test.ts`; updated popup tests to mount the real `src/popup.html`.

## Verification
- `npm run typecheck`: pass
- `npm run package`: pass (`dist/`, `dist-chromium/`, Chromium + Firefox release zips, `SHA256SUMS.txt`)
- `npm test`: Vitest + Python `tests/test_extension_i18n.py` pass
- `addons-linter release/start-redirect-ddg-firefox-1.1.0.zip`: 0 errors, 0 warnings, 0 notices
- Live Chromium 161 (unpacked from `start-redirect-ddg-chromium-1.1.0.zip`): 0 manifest/runtime/install warnings, `simplePermissions: []`, 10/10 redirect URLs clean `307` with 0 `ERR_ABORTED`, clean Back-button return to `example.com`, working interactive search on `start.duckduckgo.com`, `html.`/`lite.` untouched, `ON_CLICK` revocation triggers warning + grant button, and light/dark screenshots captured (`docs/screenshots/popup-{light,dark}.png`).
- Not runtime-tested: live Firefox desktop and Firefox for Android (verified via `addons-linter` and Vitest `browser.*` mocks).

---

# Release Log — v1.1.1 (2027-01-01): Pass-2 Character-0 Monolingual Native-Speaker Audit

## Goal
Execute the mandatory Pass-2 `100%`-target-language character-0 native-speaker audit across all non-English UI (`_locales/*`) and Store (`store-listings/*`) surfaces using an independent non-Gemini model family (`APP-LOCALIZATION-PLAYBOOK.md §5.2`), expand locale coverage to 48 locales with Firefox Norwegian (`nb`, `nn`) and Persian (`fa`), and ship verified `v1.1.1` release archives.

## Actions & Audit Findings
1. **Expanded Coverage to 48 Locales (`+nb`, `+nn`, `+fa`)**:
   - Added dedicated `_locales/nb/` (Norwegian Bokmål for Firefox `nb-NO`), authentic `_locales/nn/` (Norwegian Nynorsk for Firefox `nn-NO`: `utviding`, `ikkje`, `nettstadstilgang`, `fana`), and `_locales/fa/` (Persian RTL) alongside matching `store-listings/{nb,nn,fa}/` bundles and updated `store-listings/policy_revision.json` (`locale_count: 48`, `policy_revision: "2026-12-26.v2"`).
   - Updated `scripts/postbuild.ts` so `dist/` (Firefox) ships all 48 locales (`no`, `nb`, `nn`, `fa`, `my`, etc.) while `dist-chromium/` strips Firefox-only `nb` and `nn`, shipping 46 Chrome Web Store-valid locales.
   - Replaced all `U+200C` ZWNJ characters with spaces in Persian store listing copy (`store-listings/fa/` and AMO-imported `fa` `appDesc`/`summary`) per `APP-LOCALIZATION-PLAYBOOK.md §6.4` so Mozilla AMO does not concatenate Persian words when stripping ZWNJ.
2. **47/47 Independent Cross-Family Character-0 Monolingual Native-Speaker Audit**:
   - Generated character-0 target-language prompts for all 47 non-English locales via `agent-fleet-config/scripts/gen_native_speaker_reviewers.py --print-prompt <locale> --mode api-review` (every prompt starts at character 0 in the target language with zero English meta-framing).
   - Audited 33 locales on Anthropic `claude-opus-5-5-high` (`agy-3p` via `fleet-router run --no-tools --only codex,agy-3p`) and 14 locales on DeepSeek `deepseek-ai/DeepSeek-V4.1-Flash-1017#high` (Tier A Nebius Token Factory via `opencode run`), applying **195 UI fixes** (`_locales/*/messages.json`) and **47 Store fixes** (`store-listings/*/description.txt` + `metadata.json`):
     - **Factual scope fixes caught only by target-language Pass-2**: Fixed Arabic (`ar`) and Hebrew (`he`) store listings where "top-level page requests" had been narrowed to "homepage requests" (`طلب الصفحة الرئيسية` / `בקשות דף ראשי`); fixed Bangla (`bn`), Gujarati (`gu`), Hindi (`hi`), and Telugu (`te`) store listings where the HTTPS upgrade bullet omitted `duckduckgo.com / www.duckduckgo.com` (falsely claiming all `http://` visits redirect to `start.duckduckgo.com`); restored missing `hash`/`fragment` preservation in `appDesc` across 26+ locales within the `<= 132`-char CWS budget; broadened Japanese `appDesc` `検索語` ("search word") to `クエリ` ("query").
     - **Regional & browser-idiom fixes**: Standardized Catalan `camí` across `appDesc` and `popupFooter`, fixed European Portuguese `redireciona … para` (`pt_PT`) vs Brazilian `pt_BR`, verified Taiwan `zh_TW` (`擴充功能`, `重新導向`, `分頁`) vs Mainland `zh_CN`, Peninsular `es` (`pestaña`, `marcador`) vs Latin American `es_419`, and Malay `ms` vs Indonesian `id`.
3. **Deterministic Verification & Packaging (`v1.1.1`)**:
   - Extended `tests/test_extension_i18n.py` (48 required locales, `FIREFOX_ONLY_LOCALES = {"nb", "nn"}`, Nynorsk lexical checks, Persian `U+200C` ZWNJ store-listing guard, 48 Firefox vs 46 Chromium `dist` parity) and `test/i18n.test.ts` (added `fa` RTL and `nn` LTR popup rendering tests).
   - Verified `npm run typecheck`, `npm run package` (`release/start-redirect-ddg-{chromium,firefox}-1.1.1.zip` + `release/SHA256SUMS.txt`), `npm test` (46 Vitest tests + 7 Python `unittest` tests), and `npx addons-linter release/start-redirect-ddg-firefox-1.1.1.zip` (`0 errors, 0 warnings, 0 notices`).
