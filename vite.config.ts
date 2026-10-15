import { defineConfig } from "vite";
import { resolve } from "node:path";

// Three.js is the default; --mode pixi preserves the original 2D renderer.
// Production builds are served from /game/ (GitHub project site
// https://lmy375.github.io/game/), so asset URLs must be prefixed accordingly.
export default defineConfig(({ mode, command }) => ({
  base: command === "build" ? "/game/" : "/",
  root: mode === "pixi" ? "src/platform/pixi" : "src/platform/three",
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
    outDir: resolve(__dirname, mode === "pixi" ? "dist-pixi" : "dist"),
    emptyOutDir: true,
    target: "es2020",
  },
}));
