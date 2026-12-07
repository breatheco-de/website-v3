import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/components/databases/ItemEditModal", () => ({
  ItemEditModal: () => null,
}));

import { MarkdownEditorField } from "./MarkdownEditorField";

function renderField(
  props: Partial<React.ComponentProps<typeof MarkdownEditorField>> = {},
): string {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MarkdownEditorField value="# Hello" onChange={() => {}} {...props} />
    </QueryClientProvider>,
  );
}

describe("MarkdownEditorField", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({}),
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows an entry-variable badge for exact entry bindings", () => {
    const html = renderField({ value: "{{ entry.content }}" });
    expect(html).toContain('data-testid="badge-entry-binding"');
    expect(html).toContain("Entry variable");
    expect(html).toContain("{{ entry.content }}");
  });

  it("does not show the badge for mixed or plain markdown", () => {
    expect(renderField({ value: "Hello {{ entry.content }}" })).not.toContain(
      "badge-entry-binding",
    );
    expect(renderField({ value: "# Hello" })).not.toContain("badge-entry-binding");
    expect(renderField({ value: "{{ brand.name }}" })).not.toContain("badge-entry-binding");
  });

  it("still renders Edit Markdown for bound fields", () => {
    const html = renderField({
      value: "{{ entry.content }}",
      entryFieldEdit: {
        contentType: "blog",
        slug: "post-1",
        locale: "en",
        resolvedPreview: "# Resolved body",
      },
    });
    expect(html).toContain('data-testid="button-edit-markdown"');
    expect(html).toContain("Entry variable");
  });
});
