import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { parse } from "yaml";
import { PDFDocument } from "pdf-lib";
import { findPrivateData } from "../src/lib/privacy.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = process.env.DIST_DIR ?? join(root, "dist");
const contentDir = process.env.CONTENT_DIR ?? join(root, "..", "content");
const { name } = parse(
  readFileSync(join(contentDir, process.env.CONTENT_SET ?? "example", "site.yaml"), "utf8"),
);

class Refusal extends Error {}
const fail = (msg) => {
  throw new Refusal(msg);
};
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

function fileFor(url) {
  const path = normalize(decodeURIComponent(new URL(url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  return existsSync(file) ? file : null;
}

const server = createServer((req, res) => {
  const file = fileFor(req.url ?? "/");
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();

const browser = await chromium.launch();
let pdf;
let text;
let hrefs;
try {
  const page = await browser.newPage();
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  const res = await page.goto(`http://127.0.0.1:${port}/print/resume`);
  if (!res?.ok()) fail(`/print/resume returned ${res?.status()}; refusing to render a blank resume`);
  await page.evaluate(() => document.fonts.ready);
  text = await page.locator("body").innerText();
  if (!text.includes(name)) fail(`/print/resume does not contain "${name}"; refusing to render it`);
  hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
} catch (err) {
  if (!(err instanceof Refusal)) throw err;
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
if (process.exitCode) process.exit();

const found = findPrivateData([text, ...hrefs.filter((h) => !h.startsWith("mailto:"))].join("\n"));
if (found.length) {
  console.error(`resume contains private data: ${found.join(", ")}`);
  process.exit(1);
}

const pages = (await PDFDocument.load(pdf)).getPageCount();
if (pages !== 1) {
  console.error(`resume.pdf has ${pages} pages; it must fit on one US Letter page`);
  process.exit(1);
}

await mkdir(dist, { recursive: true });
await writeFile(join(dist, "resume.pdf"), pdf);
console.log(`resume.pdf: 1 page, ${(pdf.length / 1024).toFixed(1)} KB`);
