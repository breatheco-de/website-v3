import { Braces, FileText, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface MarkdownVariableChooserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expression: string;
  fieldPath: string;
  /** First lines of the resolved entry value, when known. */
  resolvedPreview?: string;
  /** When false, hide/disable Edit variable content (no contentType/slug). */
  canEditVariableContent: boolean;
  variableContentLoading?: boolean;
  onEditVariableContent: () => void;
  onEditLink: () => void;
}

function previewLines(text: string | undefined, max = 4): string[] {
  if (!text?.trim()) return [];
  return text
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .slice(0, max);
}

/** Presentational body — tested without Radix Dialog portals. */
export function MarkdownVariableChooserBody({
  expression,
  fieldPath,
  resolvedPreview,
  canEditVariableContent,
  variableContentLoading = false,
  onEditVariableContent,
  onEditLink,
  onCancel,
}: {
  expression: string;
  fieldPath: string;
  resolvedPreview?: string;
  canEditVariableContent: boolean;
  variableContentLoading?: boolean;
  onEditVariableContent: () => void;
  onEditLink: () => void;
  onCancel: () => void;
}) {
  const lines = previewLines(resolvedPreview);

  return (
    <div data-testid="markdown-variable-chooser-body" className="space-y-4">
      <div className="space-y-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold leading-none tracking-tight">
          <FileText className="h-5 w-5" />
          This markdown comes from a variable
        </h2>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            This section does not store the article body itself — it links to an entry
            field. Editing the variable updates that entry and keeps the link. Editing
            the link changes the{" "}
            <code className="text-xs px-1 py-0.5 rounded bg-muted text-foreground font-mono">
              {"{{ … }}"}
            </code>{" "}
            on this section only.
          </p>
          <p className="font-mono text-xs px-2 py-1.5 rounded-md bg-muted text-foreground break-all">
            {expression}
          </p>
          {lines.length > 0 && (
            <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5 space-y-0.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Current value preview
              </p>
              {lines.map((line, i) => (
                <p key={i} className="truncate text-xs font-mono text-foreground/80">
                  {line}
                </p>
              ))}
            </div>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer text-foreground font-medium">
              Read more (advanced)
            </summary>
            <ul className="mt-2 list-disc pl-5 space-y-1 font-mono">
              <li>field: {fieldPath}</li>
              <li>
                Edit variable content uses the same Fields-tab pencil path (database or
                content-type overrides).
              </li>
              <li>
                Edit the link writes the section YAML expression via the section editor
                onChange.
              </li>
            </ul>
          </details>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          data-testid="button-markdown-var-cancel"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onEditLink}
          data-testid="button-markdown-edit-link"
        >
          <Braces className="mr-1.5 h-3.5 w-3.5" />
          Edit the link
        </Button>
        <Button
          type="button"
          onClick={onEditVariableContent}
          disabled={!canEditVariableContent || variableContentLoading}
          data-testid="button-markdown-edit-variable"
        >
          <Pencil className="mr-1.5 h-3.5 w-3.5" />
          {variableContentLoading ? "Loading…" : "Edit variable content"}
        </Button>
      </div>
    </div>
  );
}

export function MarkdownVariableChooserDialog({
  open,
  onOpenChange,
  expression,
  fieldPath,
  resolvedPreview,
  canEditVariableContent,
  variableContentLoading = false,
  onEditVariableContent,
  onEditLink,
}: MarkdownVariableChooserDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="dialog-markdown-variable-chooser"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>This markdown comes from a variable</DialogTitle>
          <DialogDescription>
            Choose whether to edit the entry field value or the section link.
          </DialogDescription>
        </DialogHeader>
        <MarkdownVariableChooserBody
          expression={expression}
          fieldPath={fieldPath}
          resolvedPreview={resolvedPreview}
          canEditVariableContent={canEditVariableContent}
          variableContentLoading={variableContentLoading}
          onEditVariableContent={onEditVariableContent}
          onEditLink={onEditLink}
          onCancel={() => onOpenChange(false)}
        />
        {/* Keep DialogFooter slot for a11y structure without duplicating buttons */}
        <DialogFooter className="sr-only" />
      </DialogContent>
    </Dialog>
  );
}
