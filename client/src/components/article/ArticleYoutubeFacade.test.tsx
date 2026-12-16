import React from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";

let ArticleYoutubeFacade: typeof import("./ArticleYoutubeFacade").ArticleYoutubeFacade;
let createRoot: typeof import("react-dom/client").createRoot;
let root: Root | null = null;

beforeAll(async () => {
  const { window, document } = parseHTML("<!doctype html><html><body></body></html>");
  Object.assign(globalThis, {
    React,
    window,
    document,
    HTMLElement: window.HTMLElement,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  if (typeof globalThis.navigator === "undefined") {
    Object.assign(globalThis, { navigator: { userAgent: "Node.js" } });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ ArticleYoutubeFacade } = await import("./ArticleYoutubeFacade"));
});

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function mount(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  React.act(() => root!.render(ui));
  return host;
}

describe("ArticleYoutubeFacade", () => {
  it("shows a poster and mounts the iframe only after click", () => {
    const el = mount(<ArticleYoutubeFacade videoId="dQw4w9WgXcQ" />);
    const facade = el.querySelector('[data-testid="article-youtube-facade"]');
    expect(facade).toBeTruthy();
    const poster = el.querySelector(
      '[data-testid="article-youtube-poster"]',
    ) as HTMLImageElement | null;
    expect(poster?.getAttribute("src")).toBe(
      "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(el.querySelector('[data-testid="article-youtube-iframe"]')).toBeNull();

    React.act(() => {
      (facade as HTMLButtonElement).click();
    });
    const iframe = el.querySelector(
      '[data-testid="article-youtube-iframe"]',
    ) as HTMLIFrameElement | null;
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute("src")).toContain(
      "youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
  });

  it("uses a custom https poster when provided", () => {
    const el = mount(
      <ArticleYoutubeFacade
        videoId="dQw4w9WgXcQ"
        poster="https://cdn.example/custom.webp"
      />,
    );
    const poster = el.querySelector(
      '[data-testid="article-youtube-poster"]',
    ) as HTMLImageElement | null;
    expect(poster?.getAttribute("src")).toBe("https://cdn.example/custom.webp");
  });

});
