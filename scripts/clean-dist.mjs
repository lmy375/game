import { rm } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

await Promise.all(
  ["dist", "dist-pixi"].map((dir) =>
    rm(resolve(root, dir), { recursive: true, force: true }),
  ),
);

console.log("✓ cleaned dist/ and any legacy dist-pixi/");