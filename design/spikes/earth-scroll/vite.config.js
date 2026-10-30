import { defineConfig } from "vite";
import { resolve } from "node:path";

// Throwaway spike. Pages: index (the scroll story), fonts (glyph test), bake (renders the stills and the
// satellite sprite from our own canvas so the fallbacks are real renders, not drawings).
export default defineConfig({
  server: { port: 5180, strictPort: true },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        fonts: resolve(import.meta.dirname, "fonts.html"),
        bake: resolve(import.meta.dirname, "bake.html"),
      },
    },
  },
});
