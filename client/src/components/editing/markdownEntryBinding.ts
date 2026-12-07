import { EXACT_ENTRY_OR_SINGLE_VAR_PATTERN } from "@shared/entryTemplateVars";

export interface ExactEntryMarkdownBinding {
  /** Trimmed full expression, e.g. `{{ entry.content | … }}`. */
  expression: string;
  /** Field path after `entry.` / `single.`, e.g. `content`. */
  fieldPath: string;
  hasFallback: boolean;
}

/**
 * When a markdown field value is exactly one `{{ entry.* }}` / `{{ single.* }}`
 * expression (optional pipe fallback), staff should edit the entry field — not
 * the braces on the section — unless they explicitly choose to edit the link.
 */
export function parseExactEntryMarkdownBinding(
  value: string,
): ExactEntryMarkdownBinding | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = trimmed.match(EXACT_ENTRY_OR_SINGLE_VAR_PATTERN);
  if (!match) return null;
  return {
    expression: trimmed,
    fieldPath: match[1],
    hasFallback: match[2] !== undefined,
  };
}

export function isExactEntryMarkdownBinding(value: string): boolean {
  return parseExactEntryMarkdownBinding(value) !== null;
}

/**
 * Soft-confirm when Edit-the-link Save would replace an exact entry binding
 * with fixed text (or any non-exact-entry value).
 */
export function shouldConfirmEntryUnbindOnSave(
  originalValue: string,
  draftValue: string,
  guardEnabled: boolean,
): boolean {
  return (
    guardEnabled &&
    isExactEntryMarkdownBinding(originalValue) &&
    !isExactEntryMarkdownBinding(draftValue)
  );
}
