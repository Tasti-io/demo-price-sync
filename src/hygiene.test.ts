/**
 * The claims this demo makes about itself, checked against its own files: the
 * vendored Harbour & Co copy is unedited, the server holds no model, network or
 * storage, the core holds no clock, and the words a visitor reads keep their promises.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

function files(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = path.join(dir, name);
    if (statSync(path.join(ROOT, rel)).isDirectory()) out.push(...files(rel, ext));
    else if (ext.test(name)) out.push(rel);
  }
  return out.sort();
}

const notTest = (f: string) => !/\.test\.ts$|test-helpers\.ts$/.test(f);
const serverFiles = [...files("api", /\.ts$/), ...files("server", /\.ts$/), ...files("src/core", /\.ts$/)].filter(
  notTest,
);
const pageFiles = [...files("src/app", /\.tsx?$/), ...files("src/ui", /\.tsx?$/), "index.html"];
const page = pageFiles.map(read).join("\n");

describe("it is the shared Harbour & Co, unedited", () => {
  it("the vendored copy matches its VERSION (the sync.mjs hash scheme)", () => {
    const vendored = [
      ...files("src/harbour", /\.ts$/).map((f) => ({ rel: `harbour/${path.basename(f)}`, abs: f })),
      { rel: "ui/tokens.css", abs: "src/ui/tokens.css" },
    ].sort((a, b) => (a.rel < b.rel ? -1 : 1));
    const h = createHash("sha256");
    for (const f of vendored) h.update(f.rel).update(read(f.abs));
    expect(h.digest("hex").slice(0, 16)).toBe(read("src/harbour/VERSION").trim());
  });
});

describe("no model, no network, no storage on the server; no clock in the core", () => {
  const src = serverFiles.map(read).join("\n");
  it("no network calls or model clients", () => {
    expect(src).not.toMatch(/fetch\(|anthropic|openai/i);
  });
  it("no writes, files or databases", () => {
    expect(src).not.toMatch(/writeFile|node:fs|supabase|redis|@vercel\/(kv|blob|postgres)|localStorage/i);
  });
  it("the core reads no clock and draws no random number", () => {
    const core = files("src/core", /\.ts$/).filter(notTest).map(read).join("\n");
    expect(core).not.toMatch(/Date\.now|new Date\(|Math\.random|process\.env/);
  });
  it("the core imports nothing but itself and the Harbour data", () => {
    for (const f of files("src/core", /\.ts$/).filter(notTest)) {
      for (const m of read(f).matchAll(/from "([^"]+)"/g)) expect(m[1], f).toMatch(/^\.\/|^\.\.\/harbour\//);
    }
  });
  it("code that runs in a function imports with explicit .js extensions", () => {
    for (const f of serverFiles) {
      for (const m of read(f).matchAll(/from "(\.[^"]+)"/g)) expect(m[1], f).toMatch(/\.js$/);
    }
  });
});

describe("the words", () => {
  it("no em dashes anywhere a visitor or reviewer reads", () => {
    for (const f of [...pageFiles, ...serverFiles, "README.md", "docs/architecture.md"]) {
      expect(read(f).includes("—"), f).toBe(false);
    }
  });
  it("the page says the channels are simulated", () => {
    expect(page).toMatch(/simulated/i);
  });
  it("and that Harbour & Co is fictional", () => {
    expect(page).toMatch(/fictional/i);
  });
  it("and never calls what is left profit", () => {
    expect(page).toMatch(/Not profit/);
  });
  it("money figures are labelled as arithmetic on an assumption", () => {
    expect(page).toMatch(/if volume holds/);
    expect(page).toMatch(/not a forecast/);
  });
  it("the page is indexable: no noindex", () => {
    expect(read("index.html")).not.toMatch(/noindex/);
  });
});
