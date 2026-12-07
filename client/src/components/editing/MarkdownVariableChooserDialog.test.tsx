import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownVariableChooserBody } from "./MarkdownVariableChooserDialog";

type BodyProps = React.ComponentProps<typeof MarkdownVariableChooserBody>;

function render(props: Partial<BodyProps> = {}): string {
  const defaults: BodyProps = {
    expression: "{{ entry.content }}",
    fieldPath: "content",
    resolvedPreview: "# Hello\n\nWorld",
    canEditVariableContent: true,
    onEditVariableContent: () => {},
    onEditLink: () => {},
    onCancel: () => {},
    ...props,
  };
  return renderToStaticMarkup(<MarkdownVariableChooserBody {...defaults} />);
}

type AnyElement = React.ReactElement<Record<string, unknown>>;

function findByTestId(node: React.ReactNode, testId: string): AnyElement | null {
  if (!React.isValidElement(node)) {
    if (Array.isArray(node)) {
      for (const child of node) {
        const hit = findByTestId(child, testId);
        if (hit) return hit;
      }
    }
    return null;
  }
  const el = node as AnyElement;
  if (el.props["data-testid"] === testId) return el;
  return findByTestId(el.props.children as React.ReactNode, testId);
}

describe("MarkdownVariableChooserBody", () => {
  it("shows framing, expression, preview, and both actions", () => {
    const html = render();
    expect(html).toContain("This markdown comes from a variable");
    expect(html).toContain("{{ entry.content }}");
    expect(html).toContain("# Hello");
    expect(html).toContain('data-testid="button-markdown-edit-variable"');
    expect(html).toContain('data-testid="button-markdown-edit-link"');
    expect(html).toContain("field: content");
  });

  it("disables Edit variable content when canEditVariableContent is false", () => {
    const html = render({ canEditVariableContent: false });
    expect(html).toMatch(
      /data-testid="button-markdown-edit-variable"[^>]*disabled|disabled[^>]*data-testid="button-markdown-edit-variable"/,
    );
  });

  it("invokes callbacks from the action buttons", () => {
    const onEditVariableContent = vi.fn();
    const onEditLink = vi.fn();
    const tree = MarkdownVariableChooserBody({
      expression: "{{ entry.content }}",
      fieldPath: "content",
      canEditVariableContent: true,
      onEditVariableContent,
      onEditLink,
      onCancel: () => {},
    });
    const editVar = findByTestId(tree, "button-markdown-edit-variable");
    const editLink = findByTestId(tree, "button-markdown-edit-link");
    expect(editVar).not.toBeNull();
    expect(editLink).not.toBeNull();
    (editVar!.props.onClick as () => void)();
    (editLink!.props.onClick as () => void)();
    expect(onEditVariableContent).toHaveBeenCalledTimes(1);
    expect(onEditLink).toHaveBeenCalledTimes(1);
  });
});
