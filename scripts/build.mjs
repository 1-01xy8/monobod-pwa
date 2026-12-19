// Copies only reviewed static runtime files; no sources, tests or native data.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const source = fileURLToPath(new URL("../", import.meta.url));
const output = path.resolve(process.argv[2] ?? path.join(source, "dist"));
if (output === source || source.startsWith(output + path.sep))
  throw Error("Choose a separate output directory");
const files = [
  "index.html",
  "app.js",
  "domain.js",
  "style.css",
  "manifest.webmanifest",
  "catalogue.json",
  "contours.png",
  "apple-touch-icon.png",
  "icons/apple-touch-people.png",
  "icons/people-192.png",
  "icons/people-512.png",
];
await mkdir(output, { recursive: true });
if ((await readdir(output)).length)
  throw Error("Output directory must be empty; choose a fresh directory");
await mkdir(path.join(output, "icons"));
const hash = createHash("sha256");
for (const file of files) {
  let bytes = await readFile(path.join(source, file));
  if (file === "index.html" && process.env.MONOBOD_PUBLIC_URL) {
    const base = process.env.MONOBOD_PUBLIC_URL.replace(/\/?$/, "/");
    const iconURL = new URL("apple-touch-icon.png", base).href;
    bytes = Buffer.from(
      bytes
        .toString()
        .replace('href="./apple-touch-icon.png"', `href="${iconURL}"`),
    );
  }
  hash.update(file);
  hash.update(bytes);
  await writeFile(path.join(output, file), bytes);
}
const worker = await readFile(path.join(source, "sw.js"), "utf8");
hash.update(worker);
await writeFile(
  path.join(output, "sw.js"),
  worker.replace(
    /const RELEASE = ["'][^"']+["'];/,
    `const RELEASE = "${hash.digest("hex").slice(0, 16)}";`,
  ),
);
await writeFile(path.join(output, ".nojekyll"), "");
console.log(`Static preview: ${output}`);
