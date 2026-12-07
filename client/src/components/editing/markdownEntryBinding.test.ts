import { describe, expect, it } from "vitest";
import {
  isExactEntryMarkdownBinding,
  parseExactEntryMarkdownBinding,
  shouldConfirmEntryUnbindOnSave,
} from "./markdownEntryBinding";

describe("parseExactEntryMarkdownBinding", () => {
  it("matches exact entry and single expressions", () => {
    expect(parseExactEntryMarkdownBinding("{{ entry.content }}")).toEqual({
      expression: "{{ entry.content }}",
      fieldPath: "content",
      hasFallback: false,
    });
    expect(parseExactEntryMarkdownBinding("{{ single.body }}")).toEqual({
      expression: "{{ single.body }}",
      fieldPath: "body",
      hasFallback: false,
    });
  });

  it("matches pipe fallbacks and nested field paths", () => {
    const withPipe = parseExactEntryMarkdownBinding(
      '{{ entry.content | # Hello\n\nFallback }}',
    );
    expect(withPipe?.fieldPath).toBe("content");
    expect(withPipe?.hasFallback).toBe(true);
    expect(parseExactEntryMarkdownBinding("{{ entry.seo.description }}")?.fieldPath).toBe(
      "seo.description",
    );
  });

  it("rejects mixed strings, globals, and plain markdown", () => {
    expect(parseExactEntryMarkdownBinding("Hello {{ entry.content }}")).toBeNull();
    expect(parseExactEntryMarkdownBinding("{{ brand.name }}")).toBeNull();
    expect(parseExactEntryMarkdownBinding("# Hello world")).toBeNull();
    expect(parseExactEntryMarkdownBinding("")).toBeNull();
  });

  it("trims surrounding whitespace", () => {
    expect(parseExactEntryMarkdownBinding("  {{ entry.content }}  ")?.expression).toBe(
      "{{ entry.content }}",
    );
  });
});

describe("isExactEntryMarkdownBinding", () => {
  it("mirrors parseExactEntryMarkdownBinding null checks", () => {
    expect(isExactEntryMarkdownBinding("{{ entry.content }}")).toBe(true);
    expect(isExactEntryMarkdownBinding("x {{ entry.content }}")).toBe(false);
  });
});

describe("shouldConfirmEntryUnbindOnSave", () => {
  it("confirms only when guard is on and draft drops the exact binding", () => {
    expect(
      shouldConfirmEntryUnbindOnSave("{{ entry.content }}", "# article", true),
    ).toBe(true);
    expect(
      shouldConfirmEntryUnbindOnSave("{{ entry.content }}", "{{ entry.content }}", true),
    ).toBe(false);
    expect(
      shouldConfirmEntryUnbindOnSave("{{ entry.content }}", "{{ entry.body }}", true),
    ).toBe(false);
    expect(
      shouldConfirmEntryUnbindOnSave("{{ entry.content }}", "# article", false),
    ).toBe(false);
    expect(shouldConfirmEntryUnbindOnSave("# hi", "# article", true)).toBe(false);
  });
});
