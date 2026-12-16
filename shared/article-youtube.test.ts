import { describe, expect, it } from "vitest";
import {
  buildArticleYoutubeEmbedUrl,
  extractYouTubeId,
  normalizeArticleYoutubePoster,
  parseYoutubeFenceBody,
  posterFromYoutubeMeta,
  resolveArticleYoutubePoster,
  youtubeHqdefaultUrl,
} from "./article-youtube";

describe("extractYouTubeId", () => {
  it("accepts a bare 11-char id", () => {
    expect(extractYouTubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("parses watch, short, embed, and youtu.be URLs", () => {
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("rejects empty or non-YouTube input", () => {
    expect(extractYouTubeId("")).toBeNull();
    expect(extractYouTubeId("not-a-video")).toBeNull();
    expect(extractYouTubeId("https://vimeo.com/123")).toBeNull();
  });
});

describe("parseYoutubeFenceBody", () => {
  it("uses the first non-empty line", () => {
    expect(parseYoutubeFenceBody("\n  dQw4w9WgXcQ  \n")).toBe("dQw4w9WgXcQ");
    expect(
      parseYoutubeFenceBody("https://www.youtube.com/watch?v=dQw4w9WgXcQ\nextra"),
    ).toBe("dQw4w9WgXcQ");
  });

  it("returns null when nothing parseable", () => {
    expect(parseYoutubeFenceBody("")).toBeNull();
    expect(parseYoutubeFenceBody("not youtube")).toBeNull();
  });
});

describe("poster meta and resolve", () => {
  it("reads poster=https from fence meta", () => {
    expect(
      posterFromYoutubeMeta("poster=https://cdn.example/frame.webp"),
    ).toBe("https://cdn.example/frame.webp");
  });

  it("ignores non-https posters", () => {
    expect(posterFromYoutubeMeta("poster=http://cdn.example/x.webp")).toBeUndefined();
    expect(normalizeArticleYoutubePoster("javascript:alert(1)")).toBeUndefined();
  });

  it("defaults to hqdefault", () => {
    expect(youtubeHqdefaultUrl("dQw4w9WgXcQ")).toBe(
      "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(resolveArticleYoutubePoster("dQw4w9WgXcQ")).toBe(
      "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(
      resolveArticleYoutubePoster("dQw4w9WgXcQ", "https://cdn.example/custom.webp"),
    ).toBe("https://cdn.example/custom.webp");
  });
});

describe("buildArticleYoutubeEmbedUrl", () => {
  it("uses nocookie + autoplay after click", () => {
    const url = buildArticleYoutubeEmbedUrl("dQw4w9WgXcQ");
    expect(url).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(url).toContain("autoplay=1");
    expect(url).toContain("rel=0");
  });
});
