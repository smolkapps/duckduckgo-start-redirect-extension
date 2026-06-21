import { defineConfig } from "vite";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Vite build for an MV3 WebExtension.
 *
 * Key constraints baked in here:
 *  - Output filenames are STABLE (no content hashes) because manifest.json and
 *    popup.html reference fixed paths (`background.js`, `popup.js`).
 *  - NO code splitting / shared chunks: a background service worker and a popup
 *    module must each be self-contained, so `inlineDynamicImports` would fight
 *    multiple entries — instead we disable manualChunks and let Rollup inline
 *    the tiny shared `rewrite.ts` into each bundle (it's a few hundred bytes).
 *  - The popup HTML is the html entry so Vite rewrites its <script src> for us;
 *    background is a pure JS entry.
 */
export default defineConfig({
  root: resolve(root, "src"),
  publicDir: false,
  build: {
    outDir: resolve(root, "dist"),
    emptyOutDir: true,
    target: "es2022",
    minify: false, // reviewable output; the extension is tiny so size is moot
    sourcemap: false,
    rollupOptions: {
      input: {
        background: resolve(root, "src/background.ts"),
        popup: resolve(root, "src/popup.html"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name].[ext]",
        // Inline the shared module into each entry so there is no separate
        // chunk the service worker would need to import at runtime.
        manualChunks: undefined,
        inlineDynamicImports: false,
      },
    },
  },
});
