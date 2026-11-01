import { defineConfig } from "vite";
import { resolve } from "node:path";

const page = (n: string) => resolve(import.meta.dirname, n);

export default defineConfig({
  server: { port: 5173, host: "127.0.0.1" },
  build: {
    rollupOptions: {
      input: {
        index: page("index.html"),
        poljoprivreda: page("poljoprivreda.html"),
        poslovna: page("poslovna.html"),
        solarni: page("solarni.html"),
        voda: page("voda.html"),
        ekoloska: page("ekoloska.html"),
      },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
