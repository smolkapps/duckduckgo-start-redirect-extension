import { defineConfig } from "vite";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Vite build for the MV3 WebExtension toolbar popup.
 *
 * Redirects are executed declaratively by static `declarativeNetRequest` rules
 * (`rules.json`), so no background service worker is needed. Output filenames
 * remain stable (`popup.html`, `popup.js`) for manifest reviewability.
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
        popup: resolve(root, "src/popup.html"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name].[ext]",
        manualChunks: undefined,
      },
    },
  },
});
