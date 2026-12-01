#!/usr/bin/env node
// Compare two folders file by file (sha256) and list what was added,
// removed or changed. Use it to check that a rebuild only changed what you
// meant to change before you deploy it.
//
//   node scripts/compare.mjs live dist
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error("Usage: node scripts/compare.mjs <before> <after>");
  process.exit(1);
}

async function hashes(root) {
  const out = new Map();
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name !== "_manifest.json") {
        out.set(relative(root, full), createHash("sha256").update(await readFile(full)).digest("hex"));
      }
    }
  }
  await walk(root);
  return out;
}

const [before, after] = await Promise.all([hashes(a), hashes(b)]);
const rows = [];
for (const [file, hash] of after) {
  if (!before.has(file)) rows.push(`+ added    ${file}`);
  else if (before.get(file) !== hash) rows.push(`~ changed  ${file}`);
}
for (const file of before.keys()) if (!after.has(file)) rows.push(`- removed  ${file}`);

console.log(rows.length ? rows.sort((x, y) => x.slice(11).localeCompare(y.slice(11))).join("\n") : "No differences.");
console.log(`\n${before.size} files before, ${after.size} after, ${rows.length} differences.`);
