const fs = require("node:fs/promises");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "www");
const FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "local-icons.js",
  "manifest.json",
  "sw.js",
  "icon.svg",
  "constitution-template.txt"
];

async function build() {
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(OUT, { recursive: true });
  await Promise.all(FILES.map((file) => fs.copyFile(path.join(ROOT, file), path.join(OUT, file))));
}

build().catch((error) => {
  console.error(error);
  process.exit(1);
});
