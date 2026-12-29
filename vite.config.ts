import { defineConfig } from "vite";
import { resolve } from "node:path";

// Two renderers share one game core:
//   - three2 (default): Three.js 3D with auto-rigged Hunyuan models -> dist/three2/
//   - pixi (--mode pixi): PixiJS 2D presentation -> dist/pixi/
// Each build is a self-contained sub-app using a relative base, so a single
// landing page (dist/index.html) can link to both regardless of the hosting
// mount path (e.g. the GitHub project site at /game/).
const targets = {
  three2: { root: "src/platform/three2", outDir: "dist/three2" },
  pixi: { root: "src/platform/pixi", outDir: "dist/pixi" },
} as const;

export default defineConfig(({ mode, command }) => {
  const target = mode === "pixi" ? targets.pixi : targets.three2;
  return {
    base: command === "build" ? "./" : "/",
    root: target.root,
    resolve: {
      alias: {
        "@core": resolve(__dirname, "src/game-core"),
        "@data": resolve(__dirname, "src/game-data"),
        "@meta": resolve(__dirname, "src/game-meta"),
      },
    },
    test: {
      globals: true,
      environment: "node",
      include: ["tests/**/*.test.ts"],
      root: resolve(__dirname),
    },
    build: {
      outDir: resolve(__dirname, target.outDir),
      emptyOutDir: true,
      target: "es2020",
    },
  };
});
