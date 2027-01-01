#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Deterministic localization & store-listing verification suite for duckduckgo-start-redirect-extension."""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = REPO_ROOT / "src" / "manifest.json"
LOCALES_DIR = REPO_ROOT / "_locales"
STORE_LISTINGS_DIR = REPO_ROOT / "store-listings"
DIST_DIR = REPO_ROOT / "dist"
DIST_CHROMIUM_DIR = REPO_ROOT / "dist-chromium"

REQUIRED_LOCALES = (
    "en",
    "en_GB",
    "es",
    "es_419",
    "pt_BR",
    "pt_PT",
    "fr",
    "de",
    "it",
    "nl",
    "sv",
    "da",
    "no",
    "nb",
    "nn",
    "fi",
    "pl",
    "cs",
    "sk",
    "hu",
    "ro",
    "hr",
    "sl",
    "ca",
    "el",
    "tr",
    "ru",
    "uk",
    "ar",
    "fa",
    "he",
    "hi",
    "mr",
    "bn",
    "gu",
    "kn",
    "ml",
    "ta",
    "te",
    "th",
    "vi",
    "id",
    "ms",
    "ja",
    "ko",
    "zh_CN",
    "zh_TW",
    "my",
)

FIREFOX_ONLY_LOCALES = frozenset({"nb", "nn"})

BANNED_MARKETING_WORDS = (
    "delve",
    "supercharge",
    "unleash",
    "elevate",
    "realm",
    "seamless",
    "game-changer",
    "game changer",
    "cutting-edge",
    "next-generation",
    "empower",
    "streamline",
    "utilize",
    "leverage",
    "facilitate",
    "robust",
    "comprehensive",
    "showcase",
    "boasts",
    "foster",
    "tapestry",
    "load-bearing",
)

MSG_REF_RE = re.compile(r"__MSG_([A-Za-z0-9_@]+)__")
NAMED_PLACEHOLDER_RE = re.compile(r"\$([A-Za-z0-9_]+)\$")
RAW_POSITIONAL_RE = re.compile(r"\$[1-9]")


def utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def collect_manifest_msg_keys(obj: object, found: set[str] | None = None) -> set[str]:
    if found is None:
        found = set()
    if isinstance(obj, str):
        for match in MSG_REF_RE.finditer(obj):
            token = match.group(1)
            if not token.startswith("@@"):
                found.add(token)
    elif isinstance(obj, list):
        for item in obj:
            collect_manifest_msg_keys(item, found)
    elif isinstance(obj, dict):
        for val in obj.values():
            collect_manifest_msg_keys(val, found)
    return found


class ExtensionI18nTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        cls.en_catalog = json.loads(
            (LOCALES_DIR / "en" / "messages.json").read_text(encoding="utf-8")
        )
        cls.locale_dirs = sorted(
            p.name for p in LOCALES_DIR.iterdir() if p.is_dir()
        )

    def test_manifest_default_locale_and_msg_tokens(self) -> None:
        self.assertEqual(self.manifest.get("manifest_version"), 3)
        self.assertEqual(self.manifest.get("default_locale"), "en")
        self.assertEqual(self.manifest.get("name"), "__MSG_appName__")
        self.assertEqual(self.manifest.get("description"), "__MSG_appDesc__")
        self.assertEqual(
            self.manifest.get("action", {}).get("default_title"),
            "__MSG_actionTitle__",
        )

        # Ensure least-privilege DNR permissions, no racing background worker, and Android gecko metadata.
        self.assertEqual(
            self.manifest.get("permissions"),
            ["declarativeNetRequestWithHostAccess", "activeTab"],
        )
        self.assertNotIn("background", self.manifest)
        self.assertEqual(
            self.manifest.get("host_permissions"),
            ["*://duckduckgo.com/*", "*://www.duckduckgo.com/*"],
        )
        self.assertEqual(
            self.manifest.get("browser_specific_settings", {})
            .get("gecko", {})
            .get("data_collection_permissions", {})
            .get("required"),
            ["none"],
        )
        self.assertEqual(
            self.manifest.get("browser_specific_settings", {})
            .get("gecko_android", {})
            .get("strict_min_version"),
            "142.0",
        )

        referenced_keys = collect_manifest_msg_keys(self.manifest)
        self.assertTrue(
            {"appName", "appDesc", "actionTitle"}.issubset(referenced_keys)
        )
        for key in referenced_keys:
            self.assertIn(key, self.en_catalog)

    def test_required_45_locales_present_including_burmese(self) -> None:
        self.assertGreaterEqual(len(self.locale_dirs), 48)
        missing = set(REQUIRED_LOCALES) - set(self.locale_dirs)
        self.assertFalse(missing, f"Missing required locales: {sorted(missing)}")
        for required_special in ("my", "no", "nb", "nn", "fa"):
            self.assertIn(required_special, self.locale_dirs)

    def test_all_locales_valid_json_key_and_placeholder_parity(self) -> None:
        en_keys = set(self.en_catalog.keys())
        self.assertTrue(
            {
                "appName",
                "appDesc",
                "actionTitle",
                "popupTitle",
                "statusActive",
                "statusRedirecting",
                "statusNeedsAccess",
                "grantAccessButton",
                "flowAriaLabel",
                "popupFooter",
                "unofficialNotice",
            }.issubset(en_keys)
        )

        for locale in self.locale_dirs:
            msg_path = LOCALES_DIR / locale / "messages.json"
            self.assertTrue(msg_path.is_file(), f"Missing {msg_path}")
            raw = msg_path.read_text(encoding="utf-8")
            catalog = json.loads(raw)
            self.assertEqual(
                set(catalog.keys()),
                en_keys,
                f"Key mismatch in locale '{locale}'",
            )

            for key, en_entry in self.en_catalog.items():
                entry = catalog[key]
                self.assertIsInstance(entry, dict, f"{locale}.{key} must be an object")
                msg = entry.get("message")
                desc = entry.get("description")
                self.assertIsInstance(msg, str, f"{locale}.{key}.message missing")
                self.assertTrue(msg.strip(), f"{locale}.{key}.message is empty")
                self.assertEqual(
                    msg,
                    msg.strip(),
                    f"{locale}.{key}.message has leading/trailing whitespace",
                )
                self.assertEqual(
                    msg,
                    unicodedata.normalize("NFC", msg),
                    f"{locale}.{key}.message is not NFC-normalized",
                )
                self.assertIsInstance(desc, str, f"{locale}.{key}.description missing")
                self.assertTrue(desc.strip(), f"{locale}.{key}.description is empty")

                # No raw $1/$2 positional markers directly inside message strings.
                self.assertIsNone(
                    RAW_POSITIONAL_RE.search(msg),
                    f"{locale}.{key} uses raw positional marker instead of named placeholder",
                )

                # Placeholder parity against English source entry.
                en_tokens = sorted(
                    t.lower()
                    for t in NAMED_PLACEHOLDER_RE.findall(en_entry["message"])
                )
                loc_tokens = sorted(
                    t.lower() for t in NAMED_PLACEHOLDER_RE.findall(msg)
                )
                self.assertEqual(
                    loc_tokens,
                    en_tokens,
                    f"Named placeholder token mismatch in {locale}.{key}: {loc_tokens} != {en_tokens}",
                )

                en_placeholders = en_entry.get("placeholders")
                loc_placeholders = entry.get("placeholders")
                if en_placeholders is None:
                    self.assertIsNone(
                        loc_placeholders,
                        f"Unexpected placeholders block in {locale}.{key}",
                    )
                else:
                    self.assertIsInstance(
                        loc_placeholders,
                        dict,
                        f"Missing placeholders block in {locale}.{key}",
                    )
                    en_ph_norm = {
                        k.lower(): v["content"] for k, v in en_placeholders.items()
                    }
                    loc_ph_norm = {
                        k.lower(): v.get("content")
                        for k, v in loc_placeholders.items()
                    }
                    self.assertEqual(
                        loc_ph_norm,
                        en_ph_norm,
                        f"Placeholder definition mismatch in {locale}.{key}",
                    )
                    for ph_token in set(loc_tokens):
                        self.assertIn(
                            ph_token,
                            loc_ph_norm,
                            f"Token ${ph_token.upper()}$ in {locale}.{key} lacks placeholder definition",
                        )

    def test_cws_and_amo_character_limits_and_domain_integrity(self) -> None:
        for locale in self.locale_dirs:
            catalog = json.loads(
                (LOCALES_DIR / locale / "messages.json").read_text(encoding="utf-8")
            )
            app_name = catalog["appName"]["message"]
            app_desc = catalog["appDesc"]["message"]

            self.assertLessEqual(
                len(app_name),
                45,
                f"{locale}: appName exceeds 45 Unicode chars ({len(app_name)}): {app_name!r}",
            )
            self.assertLessEqual(
                utf16_len(app_name),
                45,
                f"{locale}: appName exceeds 45 UTF-16 code units ({utf16_len(app_name)})",
            )
            self.assertLessEqual(
                len(app_desc),
                132,
                f"{locale}: appDesc exceeds 132 Unicode chars ({len(app_desc)}): {app_desc!r}",
            )
            self.assertLessEqual(
                utf16_len(app_desc),
                132,
                f"{locale}: appDesc exceeds 132 UTF-16 code units ({utf16_len(app_desc)})",
            )

            # Brand-independent extension titles (never impersonate official DuckDuckGo branding).
            for title_key in ("appName", "actionTitle", "popupTitle"):
                title_val = catalog[title_key]["message"]
                self.assertNotIn(
                    "duckduckgo",
                    title_val.lower(),
                    f"{locale}: {title_key} must not contain 'duckduckgo': {title_val!r}",
                )

            # Explicit unofficial notice must identify DuckDuckGo, Inc.
            self.assertIn(
                "duckduckgo",
                catalog["unofficialNotice"]["message"].lower(),
                f"{locale}: unofficialNotice must reference DuckDuckGo, Inc.",
            )

            # Domain names must remain intact ASCII in appDesc.
            for host in (
                "duckduckgo.com",
                "www.duckduckgo.com",
                "start.duckduckgo.com",
            ):
                self.assertIn(
                    host,
                    app_desc,
                    f"{locale}: appDesc must preserve literal hostname {host}",
                )

    def test_script_quality_regional_idioms_and_copy_hygiene(self) -> None:
        # Burmese Unicode (NFC, non-Zawgyi, Myanmar block present, ASCII digits preserved).
        my_catalog = json.loads(
            (LOCALES_DIR / "my" / "messages.json").read_text(encoding="utf-8")
        )
        my_name = my_catalog["appName"]["message"]
        self.assertTrue(
            any(0x1000 <= ord(ch) <= 0x109F for ch in my_name),
            "Burmese appName must contain Myanmar Unicode script characters",
        )
        for key, item in my_catalog.items():
            text = item["message"]
            self.assertIsNone(
                re.search(r"[\u1060-\u1097]", text),
                f"Zawgyi code point detected in my.{key}",
            )
            self.assertIsNone(
                re.search(r"[\u0980-\u09FF]", text),
                f"Stray Bengali code point detected in my.{key}",
            )
        my_listing = (STORE_LISTINGS_DIR / "my" / "description.txt").read_text(
            encoding="utf-8"
        )
        self.assertIsNone(
            re.search(r"[\u1060-\u1097\u0980-\u09FF]", my_listing),
            "Zawgyi or stray Bengali code point detected in my store listing",
        )

        # Arabic spacing: conjunction و must not attach directly to LTR hostnames.
        ar_combined = (LOCALES_DIR / "ar" / "messages.json").read_text(
            encoding="utf-8"
        ) + "\n" + (STORE_LISTINGS_DIR / "ar" / "description.txt").read_text(
            encoding="utf-8"
        )
        self.assertIsNone(
            re.search(r"و(?:duckduckgo|www\.duckduckgo|start\.duckduckgo)", ar_combined),
            "Arabic conjunction و attached directly to LTR hostname",
        )

        # Romanian comma-below diacritics (no legacy cedilla ş/ţ).
        ro_text = (LOCALES_DIR / "ro" / "messages.json").read_text(encoding="utf-8")
        for legacy in ("ş", "ţ", "Ş", "Ţ"):
            self.assertNotIn(
                legacy, ro_text, f"Legacy cedilla {legacy!r} found in Romanian catalog"
            )

        # Taiwan Traditional Chinese uses Taiwan browser vocabulary, not Mainland terms.
        zh_tw_desc = (STORE_LISTINGS_DIR / "zh_TW" / "description.txt").read_text(
            encoding="utf-8"
        )
        self.assertIn("擴充功能", zh_tw_desc)
        self.assertIn("重新導向", zh_tw_desc)
        self.assertNotIn("扩展程序", zh_tw_desc)

        # European Portuguese uses 'separador' for browser tab, Brazilian uses 'guia'.
        pt_pt_catalog = json.loads(
            (LOCALES_DIR / "pt_PT" / "messages.json").read_text(encoding="utf-8")
        )
        pt_br_catalog = json.loads(
            (LOCALES_DIR / "pt_BR" / "messages.json").read_text(encoding="utf-8")
        )
        self.assertIn("separador", pt_pt_catalog["statusRedirecting"]["message"])
        self.assertIn("guia", pt_br_catalog["statusRedirecting"]["message"])

        # Firefox Norwegian: `nb` (Bokmål) and authentic `nn` (Nynorsk) both present alongside `no`.
        nn_catalog = json.loads(
            (LOCALES_DIR / "nn" / "messages.json").read_text(encoding="utf-8")
        )
        self.assertIn("utviding", nn_catalog["unofficialNotice"]["message"].lower())
        self.assertIn("ikkje", nn_catalog["unofficialNotice"]["message"].lower())

        # Persian (`fa`) AMO store listing must replace U+200C ZWNJ with spaces (APP-LOCALIZATION-PLAYBOOK.md §6.4).
        fa_store_desc = (STORE_LISTINGS_DIR / "fa" / "description.txt").read_text(
            encoding="utf-8"
        )
        fa_store_meta = (STORE_LISTINGS_DIR / "fa" / "metadata.json").read_text(
            encoding="utf-8"
        )
        self.assertNotIn("\u200c", fa_store_desc, "U+200C ZWNJ found in fa store description")
        self.assertNotIn("\u200c", fa_store_meta, "U+200C ZWNJ found in fa store metadata")

        # Avoid banned marketing buzzwords and raw Markdown formatting across messages & store listings.
        for locale in self.locale_dirs:
            msg_text = (LOCALES_DIR / locale / "messages.json").read_text(
                encoding="utf-8"
            )
            listing_text = (
                STORE_LISTINGS_DIR / locale / "description.txt"
            ).read_text(encoding="utf-8")
            combined_lower = (msg_text + "\n" + listing_text).lower()
            for banned in BANNED_MARKETING_WORDS:
                self.assertNotIn(
                    banned,
                    combined_lower,
                    f"Banned marketing buzzword {banned!r} found in locale '{locale}'",
                )
            self.assertNotIn("**", listing_text, f"Raw Markdown '**' in {locale} store listing")
            self.assertIsNone(
                re.search(r"^#{1,6}\s", listing_text, flags=re.MULTILINE),
                f"Raw Markdown heading in {locale} store listing",
            )
            self.assertNotIn(
                "webNavigation",
                listing_text,
                f"Removed webNavigation still claimed in {locale} store listing",
            )
            self.assertIn(
                "declarativeNetRequestWithHostAccess",
                listing_text,
                f"Missing declarativeNetRequestWithHostAccess in {locale} store listing",
            )
            self.assertIn(
                "activeTab",
                listing_text,
                f"Missing activeTab in {locale} store listing",
            )

    def test_store_listings_and_policy_revision_parity(self) -> None:
        policy_path = STORE_LISTINGS_DIR / "policy_revision.json"
        self.assertTrue(policy_path.is_file(), "Missing store-listings/policy_revision.json")
        policy = json.loads(policy_path.read_text(encoding="utf-8"))
        self.assertEqual(policy.get("default_locale"), "en")

        listing_dirs = sorted(
            p.name for p in STORE_LISTINGS_DIR.iterdir() if p.is_dir()
        )
        self.assertEqual(
            listing_dirs,
            self.locale_dirs,
            "store-listings locales must match _locales 1:1",
        )

        en_desc = (STORE_LISTINGS_DIR / "en" / "description.txt").read_text(
            encoding="utf-8"
        ).strip()
        expected_sha = hashlib.sha256(
            json.dumps(
                {
                    "policy_revision": policy["policy_revision"],
                    "data_collection": "none",
                    "telemetry": False,
                    "remote_code": False,
                    "permissions": ["declarativeNetRequestWithHostAccess", "activeTab"],
                    "background_script": False,
                    "unofficial_disclaimer": True,
                    "source_hosts": ["duckduckgo.com", "www.duckduckgo.com"],
                    "target_host": "start.duckduckgo.com",
                    "en_store_description": unicodedata.normalize("NFC", en_desc),
                },
                ensure_ascii=False,
                sort_keys=True,
            ).encode("utf-8")
        ).hexdigest()
        self.assertEqual(
            policy.get("en_source_sha256"),
            expected_sha,
            "store-listings/policy_revision.json SHA-256 drifted from English source",
        )
        self.assertEqual(
            policy.get("invariants", {}).get("permissions"),
            ["declarativeNetRequestWithHostAccess", "activeTab"],
        )
        self.assertFalse(policy.get("invariants", {}).get("background_script"))
        self.assertTrue(policy.get("invariants", {}).get("unofficial_disclaimer"))

        for locale in self.locale_dirs:
            catalog = json.loads(
                (LOCALES_DIR / locale / "messages.json").read_text(encoding="utf-8")
            )
            meta_path = STORE_LISTINGS_DIR / locale / "metadata.json"
            desc_path = STORE_LISTINGS_DIR / locale / "description.txt"
            self.assertTrue(meta_path.is_file(), f"Missing {meta_path}")
            self.assertTrue(desc_path.is_file(), f"Missing {desc_path}")

            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            desc = desc_path.read_text(encoding="utf-8").strip()

            self.assertEqual(meta.get("locale"), locale)
            self.assertEqual(meta.get("name"), catalog["appName"]["message"])
            self.assertEqual(meta.get("summary"), catalog["appDesc"]["message"])
            self.assertEqual(meta.get("policy_revision"), policy["policy_revision"])
            self.assertEqual(meta.get("en_source_sha256"), expected_sha)
            self.assertGreaterEqual(len(desc), 200, f"{locale}: store description too short")
            self.assertLessEqual(len(desc), 4000, f"{locale}: store description exceeds 4000 chars")
            self.assertIn("duckduckgo.com", desc)
            self.assertIn("start.duckduckgo.com", desc)

    def test_dist_bundle_locales_when_built(self) -> None:
        if not (DIST_DIR / "manifest.json").is_file():
            self.skipTest("dist/ not built; run npm run build first")
        dist_manifest = json.loads(
            (DIST_DIR / "manifest.json").read_text(encoding="utf-8")
        )
        self.assertEqual(dist_manifest.get("default_locale"), "en")
        self.assertNotIn("background", dist_manifest)
        self.assertIn("browser_specific_settings", dist_manifest)
        self.assertNotIn("minimum_chrome_version", dist_manifest)
        dist_locales = sorted(
            p.name for p in (DIST_DIR / "_locales").iterdir() if p.is_dir()
        )
        self.assertEqual(dist_locales, self.locale_dirs)
        self.assertIn("nb", dist_locales)
        self.assertIn("nn", dist_locales)

        if not (DIST_CHROMIUM_DIR / "manifest.json").is_file():
            self.skipTest("dist-chromium/ not built; run npm run build first")
        chr_manifest = json.loads(
            (DIST_CHROMIUM_DIR / "manifest.json").read_text(encoding="utf-8")
        )
        self.assertEqual(chr_manifest.get("default_locale"), "en")
        self.assertNotIn("background", chr_manifest)
        self.assertNotIn("browser_specific_settings", chr_manifest)
        self.assertEqual(chr_manifest.get("minimum_chrome_version"), "96")
        self.assertEqual(
            chr_manifest.get("permissions"),
            ["declarativeNetRequestWithHostAccess", "activeTab"],
        )
        chr_locales = sorted(
            p.name
            for p in (DIST_CHROMIUM_DIR / "_locales").iterdir()
            if p.is_dir()
        )
        self.assertEqual(
            chr_locales,
            sorted(set(self.locale_dirs) - FIREFOX_ONLY_LOCALES),
        )


if __name__ == "__main__":
    unittest.main()
