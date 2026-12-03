import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const outputDirectory = resolve("dist");
const staticFiles = [
  "daily-verses.js",
  "daily-content.js",
  "sw.js",
  "manifest.webmanifest",
  "Logo.jpeg",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png"
];

mkdirSync(outputDirectory, { recursive: true });
for (const file of staticFiles) {
  copyFileSync(resolve(file), resolve(outputDirectory, file));
}
