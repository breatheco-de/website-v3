import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import type { AddressInfo } from "net";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentIndex } from "../content-index";
import { resetRegistry } from "../content-types";

vi.mock("./_helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./_helpers")>()),
  requireCapability: vi.fn(async () => ({ authorized: true, author: "test" })),
}));
vi.mock("../sync-state", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sync-state")>()),
  markFileAsModified: vi.fn(),
}));

const { registerContentRoutes } = await import("./content");

const FOLDER_SLUG = "what-is-inkling-2-mini";
const ES_URL_SLUG = "que-es-inkling-2-mini";

let tempDir: string;
let contentRoot: string;
let ci: ContentIndex;
let server: http.Server | null = null;
let baseUrl = "";

function write(rel: string, body: string) {
  const abs = path.join(contentRoot, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, "utf-8");
}

function writeFixture() {
  write(
    "content-types.yml",
    `blog:
  directory: blog
  single_template: true
  field_mapping:
    title: title
    description: description
    _slug: slug
    _locale: locale
  url_pattern:
    en: /en/blog/:slug
    es: /es/blog/:slug
`,
  );
  write(
    "blog/single.en.yml",
    [
      "meta:",
      '  page_title: "{{ single.title }}"',
      "sections:",
      "  - type: hero",
      "    id: hero-1",
      "    data:",
      '      title: "{{ single.title }}"',
      "",
    ].join("\n"),
  );
  write(
    "blog/single.es.yml",
    [
      "meta:",
      '  page_title: "{{ single.title }}"',
      "sections:",
      "  - type: hero",
      "    id: hero-1",
      "    data:",
      '      title: "{{ single.title }}"',
      "",
    ].join("\n"),
  );
  write(
    `blog/${FOLDER_SLUG}/_common.yml`,
    [`slug: ${FOLDER_SLUG}`, "title: Inkling 2 Mini", "description: Open model", ""].join("\n"),
  );
  write(
    `blog/${FOLDER_SLUG}/en.yml`,
    [`slug: ${FOLDER_SLUG}`, "title: What is Inkling 2 Mini", ""].join("\n"),
  );
  write(
    `blog/${FOLDER_SLUG}/es.yml`,
    [`slug: ${ES_URL_SLUG}`, "title: Qué es Inkling 2 Mini", ""].join("\n"),
  );
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.site = {
      contentIndex: ci,
      contentRoot,
    } as any;
    next();
  });
  registerContentRoutes(app);
  server = http.createServer(app);
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
}

async function postJson(pathname: string, body: unknown = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function getJson(pathname: string) {
  const res = await fetch(`${baseUrl}${pathname}`);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "detach-slug-resolve-"));
  contentRoot = path.join(tempDir, "site_test");
  fs.mkdirSync(contentRoot, { recursive: true });
  writeFixture();
  resetRegistry(contentRoot);
  ci = new ContentIndex(contentRoot);
  ci.scanFast();
  ci.scanSlow();
  await startServer();
});

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((err) => (err ? reject(err) : resolve()));
    });
    server = null;
  }
  resetRegistry(contentRoot);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("detach/reattach resolve locale URL slugs to the page folder", () => {
  it("POST detach with the Spanish address bakes the real folder and creates no stray dir", async () => {
    const { status, body } = await postJson(`/api/content/blog/${ES_URL_SLUG}/detach`);

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.entryId).toBe(FOLDER_SLUG);
    expect(body.locales).toEqual(expect.arrayContaining(["en", "es"]));

    const common = fs.readFileSync(
      path.join(contentRoot, "blog", FOLDER_SLUG, "_common.yml"),
      "utf-8",
    );
    expect(common).toMatch(/detached:\s*true/);
    expect(fs.existsSync(path.join(contentRoot, "blog", ES_URL_SLUG))).toBe(false);
  });

  it("GET attach-status with the Spanish address reports the page folder id", async () => {
    const before = await getJson(`/api/content/blog/${ES_URL_SLUG}/attach-status`);
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({
      isSharedLayout: true,
      detached: false,
      entryId: FOLDER_SLUG,
    });

    await postJson(`/api/content/blog/${ES_URL_SLUG}/detach`);

    const after = await getJson(`/api/content/blog/${ES_URL_SLUG}/attach-status`);
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({
      isSharedLayout: true,
      detached: true,
      entryId: FOLDER_SLUG,
    });
  });

  it("POST detach for an unknown slug returns 404 and writes nothing", async () => {
    const { status, body } = await postJson("/api/content/blog/does-not-exist/detach");

    expect(status).toBe(404);
    expect(body.code).toBe("entry_not_found");
    expect(fs.existsSync(path.join(contentRoot, "blog", "does-not-exist"))).toBe(false);
  });
});
