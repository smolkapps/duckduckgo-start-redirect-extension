/**
 * Produce a distributable `web-ext.zip` from the built `dist/` directory, ready
 * to upload to AMO (addons.mozilla.org) or the Chrome Web Store, or to load as
 * an unpacked/temporary add-on.
 *
 * Uses the pure-Node `archiver` package so the build needs NO system tools
 * (`zip` is not installed on every host). We zip the *contents* of dist/ so the
 * manifest sits at the archive root, which both stores require.
 */
import archiver from "archiver";
import { createWriteStream, existsSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "../dist");
const out = resolve(here, "../web-ext.zip");

if (!existsSync(resolve(dist, "manifest.json"))) {
  console.error("zip: dist/manifest.json not found — run `npm run build` first.");
  process.exit(1);
}

if (existsSync(out)) rmSync(out);

const output = createWriteStream(out);
const archive = archiver("zip", { zlib: { level: 9 } });

output.on("close", () => {
  console.log(`zip → ${out} (${archive.pointer()} bytes)`);
});
archive.on("warning", (err: NodeJS.ErrnoException) => {
  if (err.code === "ENOENT") console.warn(err);
  else throw err;
});
archive.on("error", (err: Error) => {
  throw err;
});

archive.pipe(output);
// Add the *contents* of dist/ at the archive root.
archive.directory(dist + "/", false);
await archive.finalize();
