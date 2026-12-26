/**
 * Package browser-specific extension archives (`dist/` and `dist-chromium/`)
 * plus a `SHA256SUMS.txt` manifest under `release/`, and maintain `web-ext.zip`
 * at the repo root (Firefox build) for tooling compatibility.
 */
import archiver from "archiver";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, "..");
const distFirefox = resolve(rootDir, "dist");
const distChromium = resolve(rootDir, "dist-chromium");
const releaseDir = resolve(rootDir, "release");

for (const dir of [distFirefox, distChromium]) {
  if (!existsSync(resolve(dir, "manifest.json"))) {
    console.error(`zip: ${dir}/manifest.json not found — run \`npm run build\` first.`);
    process.exit(1);
  }
}

const manifest = JSON.parse(
  readFileSync(resolve(distFirefox, "manifest.json"), "utf8"),
) as { version: string };
const version = manifest.version;

mkdirSync(releaseDir, { recursive: true });

function zipDirectory(sourceDir: string, outPath: string): Promise<number> {
  return new Promise((resolvePromise, rejectPromise) => {
    const output = createWriteStream(outPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolvePromise(archive.pointer()));
    archive.on("warning", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") console.warn(err);
      else rejectPromise(err);
    });
    archive.on("error", rejectPromise);

    archive.pipe(output);
    archive.directory(sourceDir + "/", false);
    void archive.finalize();
  });
}

function sha256File(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

const chromiumZip = resolve(
  releaseDir,
  `start-redirect-ddg-chromium-${version}.zip`,
);
const firefoxZip = resolve(
  releaseDir,
  `start-redirect-ddg-firefox-${version}.zip`,
);

const chromiumBytes = await zipDirectory(distChromium, chromiumZip);
const firefoxBytes = await zipDirectory(distFirefox, firefoxZip);
copyFileSync(firefoxZip, resolve(rootDir, "web-ext.zip"));

const checksumLines = [chromiumZip, firefoxZip]
  .map((p) => `${sha256File(p)}  ${basename(p)}`)
  .sort();
const sumsPath = resolve(releaseDir, "SHA256SUMS.txt");
writeFileSync(sumsPath, checksumLines.join("\n") + "\n", "utf8");

console.log(`zip → ${chromiumZip} (${chromiumBytes} bytes)`);
console.log(`zip → ${firefoxZip} (${firefoxBytes} bytes)`);
console.log(`zip → ${sumsPath}`);
