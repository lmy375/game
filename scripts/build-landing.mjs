import { cp, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "dist");

await mkdir(dist, { recursive: true });
await cp(resolve(here, "landing", "index.html"), resolve(dist, "index.html"));

console.log("✓ landing page written to dist/index.html");