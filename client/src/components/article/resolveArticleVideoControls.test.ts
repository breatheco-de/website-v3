import { describe, expect, it } from "vitest";
import { resolveArticleVideoControls } from "./resolveArticleVideoControls";

describe("resolveArticleVideoControls", () => {
  it("forces controls on a bare src-only video", () => {
    expect(resolveArticleVideoControls({})).toBe(true);
  });

  it("leaves autoplay+muted decorative clips without controls", () => {
    expect(resolveArticleVideoControls({ autoPlay: true, muted: true })).toBe(false);
    expect(resolveArticleVideoControls({ autoplay: "", muted: "" })).toBe(false);
  });

  it("keeps authored controls on any tag", () => {
    expect(resolveArticleVideoControls({ controls: true })).toBe(true);
    expect(resolveArticleVideoControls({ controls: "", autoPlay: true, muted: true })).toBe(true);
    expect(resolveArticleVideoControls({ controls: "true", muted: true })).toBe(true);
  });

  it("forces controls when only muted or only autoplay", () => {
    expect(resolveArticleVideoControls({ muted: true })).toBe(true);
    expect(resolveArticleVideoControls({ autoPlay: true })).toBe(true);
    expect(resolveArticleVideoControls({ autoplay: true })).toBe(true);
  });
});
