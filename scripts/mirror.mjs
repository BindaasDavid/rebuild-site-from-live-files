#!/usr/bin/env node
// Download a deployed static site (HTML plus the JS, CSS, images and fonts it
// references) into a folder, keeping the original paths.
//
//   node scripts/mirror.mjs https://example.com live
//
// Starts from "/" and every URL in /sitemap.xml, then follows same-origin
// references in HTML (src, href), CSS (url()) and JS (import paths and
// quoted "/assets/..." strings). Nothing outside the origin is fetched.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const [origin, outDir = "live"] = process.argv.slice(2);
if (!origin) {
  console.error("Usage: node scripts/mirror.mjs <https://site> [outDir]");
  process.exit(1);
}
const base = new URL(origin);
const queue = new Set(["/", "/robots.txt", "/sitemap.xml"]);
const done = new Set();
const manifest = [];
let saved = 0;

const PATTERNS = [
  /(?:src|href)=["']([^"'#]+)["']/g, // HTML attributes
  /url\(\s*["']?([^"')]+)["']?\s*\)/g, // CSS url()
  /(?:import|from)\s*\(?\s*["']([^"']+\.(?:js|mjs|css))["']/g, // JS imports
  /["'](\/assets\/[^"']+)["']/g, // bundler asset strings
];

function localPath(pathname) {
  if (pathname.endsWith("/")) return join(pathname, "index.html");
  if (!/\.[a-z0-9]+$/i.test(pathname)) return `${pathname}.html`;
  return pathname;
}

function enqueue(ref, from) {
  try {
    const url = new URL(ref, new URL(from, base));
    if (url.origin === base.origin) queue.add(url.pathname);
  } catch {
    // not a URL (e.g. "data:" or a template string); skip it
  }
}

while (queue.size) {
  const [path] = queue;
  queue.delete(path);
  if (done.has(path)) continue;
  done.add(path);

  const res = await fetch(new URL(path, base), { redirect: "manual" });
  const type = res.headers.get("content-type") ?? "";
  manifest.push({ path, status: res.status, type, etag: res.headers.get("etag") });
  if (res.status !== 200) {
    console.log(`${res.status} ${path}`);
    continue;
  }
  // An SPA host answers unknown files with index.html. Don't save that as
  // sitemap.xml or robots.txt.
  if (/\.(?!html?$)[a-z0-9]+$/i.test(path) && type.includes("text/html")) {
    console.log(`skip ${path} (SPA fallback, file does not exist)`);
    continue;
  }
  const body = Buffer.from(await res.arrayBuffer());
  const file = join(outDir, localPath(path));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body);
  saved++;
  console.log(`200 ${path} (${body.length} bytes)`);

  if (/html|css|javascript|xml/.test(type)) {
    const text = body.toString("utf8");
    for (const pattern of PATTERNS) for (const m of text.matchAll(pattern)) enqueue(m[1], path);
    if (type.includes("xml")) for (const m of text.matchAll(/<loc>([^<]+)<\/loc>/g)) enqueue(m[1], path);
  }
}

await writeFile(join(outDir, "_manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`\nSaved ${saved} files to ${outDir}/`);
