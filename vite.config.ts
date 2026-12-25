import { cp } from "node:fs/promises";
import { defineConfig } from "vitest/config";

/** The KTX2 loader fetches its transcoder at runtime, so it has to be served as a static file. */
const basisTranscoder = {
  name: "basis-transcoder",

  async buildStart() {
    await cp("node_modules/three/examples/jsm/libs/basis", "public/basis", { recursive: true });
  },
};

export default defineConfig({
  plugins: [basisTranscoder],
  build: { target: "es2023", chunkSizeWarningLimit: 1200 },
  test: { include: ["tests/**/*.test.ts"] },
});
