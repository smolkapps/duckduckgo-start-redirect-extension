# Worklog — DuckDuckGo Start Redirect Extension Localization

## Goal
Execute full global WebExtension localization across 45 locales (including Burmese `my`) for `duckduckgo-start-redirect-extension`, adhering to `MODULAR-APP-LOCALIZATION-PLAYBOOK.md` (Adapter E: Browser Extensions, Four-Layer Doctrine, RTL/Tall-Script layout safety, zero AI-tells, strict CWS/AMO Unicode character budgets) and `LLM_UI_SMELLS.md`.

## Baseline & Audit Findings (2026-12-25)
- Baseline commit: `d61e638` (`DuckDuckGo → start.duckduckgo.com redirect WebExtension (MV3)`).
- Reviewed `README.md`, `package.json`, `src/*`, `scripts/*`, `test/*`, `MODULAR-APP-LOCALIZATION-PLAYBOOK.md`, `LLM_UI_SMELLS.md`, and `APP-USER-TESTING-GUIDE.md`.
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
   - Added `tests/test_extension_i18n.py` (7 deterministic tests: manifest `default_locale` & tokens, 45+ locale presence incl. Burmese `my`, valid NFC JSON + 100% key & placeholder parity, `appName <= 45` & `appDesc <= 132` + ASCII domain preservation, regional browser idioms & zero AI-tells, store listing & `policy_revision` parity, and `dist/_locales` parity).
   - Added `test/i18n.test.ts` (Vitest runtime tests for `src/i18n.ts` and `src/popup.ts` across `en`, `ar`, `he`, `my`, `ja`, `de`, `zh_TW`).
   - Verified `npm run typecheck`, `npm run package` (`web-ext.zip` with 45 `_locales/*/messages.json`), `npm test` (47 Vitest tests + 7 Python `unittest` tests), and headless Chrome visual renders (`en`, `de`, `ja`, `ar`, `my`, `ml`).

## Current State & Next Steps
- All build, typecheck, packaging, unit, i18n, and visual checks pass.
- Ready to commit as `smolkai <smolkai@users.noreply.github.com>` and fast-forward push to `origin/main`.
