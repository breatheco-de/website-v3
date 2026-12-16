import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  type ComponentProps,
} from "react";
import {
  FileCode,
  List,
  Maximize2,
  Minimize2,
  Pencil,
  Save,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import type { Element as HastElement } from "hast";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import {
  MermaidFenceChart,
  collectHastText,
  durationFromMeta,
  isMermaidCodeNode,
  remarkFenceMeta,
  speedFromMeta,
} from "@/components/geekchart/MermaidFenceChart";
import {
  ArticleYoutubeFacade,
  isYoutubeCodeNode,
  youtubeFenceMeta,
} from "@/components/article/ArticleYoutubeFacade";
import {
  normalizeMathDelimiters,
  remarkMathOptions,
  rehypeKatexOptions,
} from "@shared/markdown-math";
import { articleSanitizeSchema } from "@shared/article-sanitize-schema";
import {
  extractYouTubeId,
  parseYoutubeFenceBody,
  posterFromYoutubeMeta,
} from "@shared/article-youtube";
import { resolveArticleVideoControls } from "@/components/article/resolveArticleVideoControls";
import {
  htmlToMarkdown,
  isHtmlHeavy,
  isNearEmptyMarkdown,
} from "@/lib/html-to-markdown";
import { ItemEditModal, type EditorConfig } from "@/components/databases/ItemEditModal";
import { getDebugToken, resolveAuthorName } from "@/hooks/useDebugAuth";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import {
  isExactEntryMarkdownBinding,
  parseExactEntryMarkdownBinding,
  shouldConfirmEntryUnbindOnSave,
} from "./markdownEntryBinding";
import { MarkdownVariableChooserDialog } from "./MarkdownVariableChooserDialog";
import "./prose-preview.css";

interface TocPreviewItem {
  text: string;
  level: number;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTocFromMarkdown(markdown: string): TocPreviewItem[] {
  const lines = markdown.split("\n");
  const items: TocPreviewItem[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = line.match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      items.push({
        level: match[1].length,
        text: stripInlineMarkdown(match[2].trim()),
      });
    }
  }

  return items;
}

type FieldSource = "original" | "db_override" | "ct_override" | "entry_default";

type FieldProvenanceRow = {
  field: string;
  effective: unknown;
  source: FieldSource;
  calculated?: boolean;
  group?: "seo";
  deprecated_locked?: boolean;
};

type ProvenanceResponse = {
  hasDatabase: boolean;
  fields: FieldProvenanceRow[];
  layerFileName?: string;
  isVariantLayer?: boolean;
};

type ContentTypeConfig = {
  editor?: Record<string, EditorConfig>;
  database?: { slug?: string } | null;
};

export interface MarkdownEntryFieldEditContext {
  contentType: string;
  slug: string;
  locale: string;
  /** Page/draft variant (same as Fields tab), not the section component variant. */
  variant?: string;
  /** Resolved entry value for chooser preview (may be empty). */
  resolvedPreview?: string;
}

interface MarkdownEditorFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** When set, shows a TOC on/off toggle next to Edit Markdown */
  showToc?: boolean;
  onShowTocChange?: (showToc: boolean) => void;
  /**
   * When the field value is an exact `{{ entry.* }}` binding, enables the
   * chooser and Fields-tab pencil path for editing variable content.
   */
  entryFieldEdit?: MarkdownEntryFieldEditContext;
  "data-testid"?: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getDebugToken();
  if (token) headers["X-Debug-Token"] = token;
  return headers;
}

export function MarkdownEditorField({
  value,
  onChange,
  label = "Content",
  showToc,
  onShowTocChange,
  entryFieldEdit,
  "data-testid": testId,
}: MarkdownEditorFieldProps) {
  const { toast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [openedFromChooser, setOpenedFromChooser] = useState(false);
  const [variableLoading, setVariableLoading] = useState(false);
  const [levelChooserRow, setLevelChooserRow] = useState<FieldProvenanceRow | null>(null);
  const [editing, setEditing] = useState<{
    field: string;
    level: "database" | "content_type";
    value: unknown;
  } | null>(null);
  const [variantConfirmOpen, setVariantConfirmOpen] = useState(false);
  const variantConfirmRef = useRef<{ resolve: (ok: boolean) => void } | null>(null);
  const [provenanceMeta, setProvenanceMeta] = useState<{
    hasDatabase: boolean;
    isVariantLayer: boolean;
    layerFileName?: string;
  } | null>(null);

  const binding = useMemo(() => parseExactEntryMarkdownBinding(value), [value]);
  const canEditVariableContent = !!(
    entryFieldEdit?.contentType &&
    entryFieldEdit?.slug &&
    binding
  );

  const variantParam =
    typeof entryFieldEdit?.variant === "string" &&
    entryFieldEdit.variant.trim() &&
    entryFieldEdit.variant.trim() !== "default"
      ? entryFieldEdit.variant.trim()
      : undefined;

  const { data: ctConfig } = useQuery<ContentTypeConfig>({
    queryKey: ["/api/content-types", entryFieldEdit?.contentType, "config"],
    queryFn: () =>
      fetch(`/api/content-types/${entryFieldEdit!.contentType}/config`).then((r) => r.json()),
    enabled: !!entryFieldEdit?.contentType && (chooserOpen || !!editing || !!levelChooserRow),
  });

  const { data: dbEditor } = useQuery<Record<string, EditorConfig>>({
    queryKey: ["/api/databases", ctConfig?.database?.slug, "editor-config"],
    queryFn: async () => {
      const dbSlug = ctConfig?.database?.slug;
      if (!dbSlug) return {};
      const res = await fetch(`/api/databases/${dbSlug}`);
      if (!res.ok) return {};
      const data = await res.json();
      return (data.config?.editor as Record<string, EditorConfig>) || {};
    },
    enabled: !!ctConfig?.database?.slug && (chooserOpen || !!editing || !!levelChooserRow),
  });

  const editorMap = useMemo(
    () => ({ ...(dbEditor || {}), ...(ctConfig?.editor || {}) }),
    [ctConfig?.editor, dbEditor],
  );

  const { data: attachStatus } = useQuery<{ detached?: boolean }>({
    queryKey: [
      "/api/content",
      entryFieldEdit?.contentType,
      entryFieldEdit?.slug,
      "attach-status",
      entryFieldEdit?.locale,
    ],
    queryFn: async () => {
      const res = await fetch(
        `/api/content/${encodeURIComponent(entryFieldEdit!.contentType)}/${encodeURIComponent(entryFieldEdit!.slug)}/attach-status?locale=${encodeURIComponent(entryFieldEdit!.locale)}`,
      );
      if (!res.ok) return { detached: false };
      return res.json();
    },
    enabled: !!entryFieldEdit?.contentType && !!entryFieldEdit?.slug && !!editing,
    staleTime: 30_000,
  });

  const tocItems = extractTocFromMarkdown(value);
  const charCount = value.length;
  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
  const tocToggleEnabled = typeof onShowTocChange === "function";
  const tocActive = showToc === true;

  const previewLines = value.split("\n").filter((l) => l.trim().length > 0).slice(0, 6);

  const handleEditClick = () => {
    if (binding) {
      setChooserOpen(true);
      return;
    }
    setOpenedFromChooser(false);
    setModalOpen(true);
  };

  const handleEditLink = () => {
    setChooserOpen(false);
    setOpenedFromChooser(true);
    setModalOpen(true);
  };

  const openPencilForRow = useCallback(
    (row: FieldProvenanceRow, hasDatabase: boolean) => {
      if (row.calculated || row.field.startsWith("_") || row.group === "seo") {
        toast({
          title: "Cannot edit this field",
          description: "This entry field is read-only from here.",
          variant: "destructive",
        });
        return;
      }
      if (row.deprecated_locked) {
        toast({
          title: "Field is retired",
          description: "This field cannot take a new value.",
          variant: "destructive",
        });
        return;
      }
      if (row.source === "ct_override" || (!hasDatabase && row.source === "entry_default")) {
        setEditing({ field: row.field, level: "content_type", value: row.effective });
        return;
      }
      if (row.source === "db_override") {
        setEditing({ field: row.field, level: "database", value: row.effective });
        return;
      }
      if (!hasDatabase) {
        setEditing({ field: row.field, level: "content_type", value: row.effective });
        return;
      }
      setLevelChooserRow(row);
    },
    [toast],
  );

  const handleEditVariableContent = async () => {
    if (!binding || !entryFieldEdit?.contentType || !entryFieldEdit?.slug) return;
    setVariableLoading(true);
    try {
      const q = new URLSearchParams({ locale: entryFieldEdit.locale || "en" });
      if (variantParam) q.set("variant", variantParam);
      const res = await fetch(
        `/api/content-types/${encodeURIComponent(entryFieldEdit.contentType)}/field-provenance/${encodeURIComponent(entryFieldEdit.slug)}?${q}`,
      );
      if (!res.ok) {
        throw new Error("Failed to load where this field is stored");
      }
      const data = (await res.json()) as ProvenanceResponse;
      const row = data.fields.find((f) => f.field === binding.fieldPath);
      if (!row) {
        throw new Error(
          `Field "${binding.fieldPath}" was not found on this entry. Check Field Mappings.`,
        );
      }
      setProvenanceMeta({
        hasDatabase: !!data.hasDatabase,
        isVariantLayer: !!data.isVariantLayer || !!variantParam,
        layerFileName: data.layerFileName,
      });
      setChooserOpen(false);
      openPencilForRow(row, !!data.hasDatabase);
    } catch (err) {
      toast({
        title: "Could not open variable content",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
      // Stay on chooser — do not open brace editor.
    } finally {
      setVariableLoading(false);
    }
  };

  const confirmVariantSaveIfNeeded = async (): Promise<boolean> => {
    if (!provenanceMeta?.isVariantLayer) return true;
    return new Promise((resolve) => {
      variantConfirmRef.current = { resolve };
      setVariantConfirmOpen(true);
    });
  };

  const invalidateAfterFieldSave = () => {
    if (!entryFieldEdit) return;
    void queryClient.invalidateQueries({
      queryKey: [
        "/api/content-types",
        entryFieldEdit.contentType,
        "field-provenance",
        entryFieldEdit.slug,
      ],
    });
    void queryClient.invalidateQueries({
      queryKey: ["/api/content-types", entryFieldEdit.contentType, "db-overrides", entryFieldEdit.slug],
    });
  };

  return (
    <>
      <div
        className="rounded-md border border-input bg-background"
        data-testid={testId || "markdown-editor-field"}
      >
        <div className="flex items-center justify-between gap-2 border-b border-input bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-2">
            <FileCode className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">{label}</span>
          </div>
          <div className="flex items-center gap-2">
            {tocToggleEnabled && (
              <div className="flex items-center gap-2">
                <Label
                  htmlFor="markdown-toc-toggle"
                  className="text-xs font-medium text-muted-foreground whitespace-nowrap cursor-pointer"
                >
                  Table of Contents
                </Label>
                <Switch
                  id="markdown-toc-toggle"
                  checked={tocActive}
                  onCheckedChange={onShowTocChange}
                  data-testid="toggle-show-toc"
                />
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleEditClick}
              data-testid="button-edit-markdown"
            >
              <Pencil className="mr-1.5 h-3.5 w-3.5" />
              Edit Markdown
            </Button>
          </div>
        </div>

        <div className="px-3 py-3 space-y-3">
          {previewLines.length > 0 ? (
            <div className="space-y-1">
              {previewLines.map((line, i) => (
                <p
                  key={i}
                  className="truncate text-xs text-muted-foreground font-mono leading-relaxed"
                >
                  {line}
                </p>
              ))}
              {value.split("\n").filter((l) => l.trim()).length > 6 && (
                <p className="text-xs text-muted-foreground/60 italic">
                  ...and more
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic">No content yet</p>
          )}

          <div className="flex items-center gap-3 flex-wrap">
            <Badge variant="secondary" className="text-xs font-normal">
              {charCount.toLocaleString()} chars
            </Badge>
            <Badge variant="secondary" className="text-xs font-normal">
              {wordCount.toLocaleString()} words
            </Badge>
            {tocItems.length > 0 && (
              <Badge variant="secondary" className="text-xs font-normal">
                <List className="mr-1 h-3 w-3" />
                {tocItems.length} heading{tocItems.length !== 1 ? "s" : ""}
              </Badge>
            )}
            {binding && (
              <Badge variant="outline" className="text-xs font-normal" data-testid="badge-entry-binding">
                Entry variable
              </Badge>
            )}
          </div>

          {tocItems.length > 0 && (
            <div
              className={cn(
                "relative rounded-md border border-border bg-muted/20 p-2.5",
              )}
            >
              {tocToggleEnabled && !tocActive && (
                <Badge
                  variant="destructive"
                  className="absolute top-2 right-2 z-10 text-[10px] font-medium px-1.5 py-0"
                  data-testid="badge-toc-hidden"
                >
                  TOC is hidden
                </Badge>
              )}
              <div className={cn(tocToggleEnabled && !tocActive && "opacity-50")}>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider pr-24">
                  Table of Contents
                </p>
                <ul className="space-y-0.5">
                  {tocItems.map((item, i) => (
                    <li
                      key={i}
                      className="text-xs text-muted-foreground"
                      style={{ paddingLeft: `${(item.level - 1) * 12}px` }}
                    >
                      {item.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {binding && (
        <MarkdownVariableChooserDialog
          open={chooserOpen}
          onOpenChange={setChooserOpen}
          expression={binding.expression}
          fieldPath={binding.fieldPath}
          resolvedPreview={entryFieldEdit?.resolvedPreview}
          canEditVariableContent={canEditVariableContent}
          variableContentLoading={variableLoading}
          onEditVariableContent={() => void handleEditVariableContent()}
          onEditLink={handleEditLink}
        />
      )}

      <Dialog
        open={!!levelChooserRow}
        onOpenChange={(v) => {
          if (!v) setLevelChooserRow(null);
        }}
      >
        <DialogContent className="sm:max-w-md" data-testid="dialog-markdown-override-level">
          <DialogHeader>
            <DialogTitle>Where should this override live?</DialogTitle>
            <DialogDescription>
              Choose how{" "}
              <code className="font-mono text-xs">{levelChooserRow?.field}</code> is stored.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Database override</span> — Updates the
              cached database value across listings and this page.
            </p>
            <p>
              <span className="font-medium text-foreground">Content type override</span> — Updates
              this page&apos;s YAML only for this locale.
            </p>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => {
                if (!levelChooserRow) return;
                setEditing({
                  field: levelChooserRow.field,
                  level: "database",
                  value: levelChooserRow.effective,
                });
                setLevelChooserRow(null);
              }}
              data-testid="button-markdown-choose-db-level"
            >
              Database override
            </Button>
            <Button
              className="w-full sm:w-auto"
              onClick={() => {
                if (!levelChooserRow) return;
                setEditing({
                  field: levelChooserRow.field,
                  level: "content_type",
                  value: levelChooserRow.effective,
                });
                setLevelChooserRow(null);
              }}
              data-testid="button-markdown-choose-ct-level"
            >
              Content type override
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={variantConfirmOpen}
        onOpenChange={(v) => {
          if (!v) {
            variantConfirmRef.current?.resolve(false);
            variantConfirmRef.current = null;
            setVariantConfirmOpen(false);
          }
        }}
      >
        <AlertDialogContent data-testid="dialog-markdown-variant-save-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Save to variant file?</AlertDialogTitle>
            <AlertDialogDescription>
              You are editing{" "}
              <code className="font-mono text-xs">
                {provenanceMeta?.layerFileName || variantParam}
              </code>
              , not the published{" "}
              <code className="font-mono text-xs">{entryFieldEdit?.locale || "en"}.yml</code>.
              Continue saving to the variant layer?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                variantConfirmRef.current?.resolve(false);
                variantConfirmRef.current = null;
              }}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                variantConfirmRef.current?.resolve(true);
                variantConfirmRef.current = null;
                setVariantConfirmOpen(false);
              }}
            >
              Save to variant
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editing && entryFieldEdit && (
        <ItemEditModal
          onlyFields={[editing.field]}
          editorOverrides={editorMap}
          overrideLevel={editing.level}
          contentType={entryFieldEdit.contentType}
          dbName={editing.level === "database" ? ctConfig?.database?.slug : undefined}
          item={{ [editing.field]: editing.value }}
          title={`Edit ${editing.field}`}
          entryDetached={!!attachStatus?.detached}
          onClose={() => setEditing(null)}
          onSave={async (built) => {
            if (editing.level === "content_type") {
              const ok = await confirmVariantSaveIfNeeded();
              if (!ok) {
                throw new Error("Save cancelled — no changes written.");
              }
            }
            const headers = await authHeaders();
            const author = await resolveAuthorName();
            if (editing.level === "database") {
              const res = await fetch(
                `/api/content-types/${encodeURIComponent(entryFieldEdit.contentType)}/db-overrides/${encodeURIComponent(entryFieldEdit.slug)}`,
                {
                  method: "PUT",
                  headers,
                  body: JSON.stringify({ fields: built, author: author || undefined }),
                },
              );
              if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error((err as { error?: string }).error || "Failed to save database override");
              }
            } else {
              const res = await fetch(
                `/api/content-types/${encodeURIComponent(entryFieldEdit.contentType)}/field-overrides/${encodeURIComponent(entryFieldEdit.slug)}`,
                {
                  method: "PUT",
                  headers,
                  body: JSON.stringify({
                    locale: entryFieldEdit.locale,
                    variant: variantParam,
                    fields: built,
                    author: author || undefined,
                  }),
                },
              );
              if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error((err as { error?: string }).error || "Failed to save field");
              }
            }
            invalidateAfterFieldSave();
            toast({
              title: "Variable content saved",
              description: `Updated ${editing.field}. The section link is unchanged.`,
            });
          }}
        />
      )}

      <MarkdownEditorModal
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) setOpenedFromChooser(false);
        }}
        value={value}
        onChange={onChange}
        guardExactEntryUnbind={openedFromChooser}
      />
    </>
  );
}

interface MarkdownEditorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (value: string) => void;
  /** When true, saving a draft that is no longer an exact entry binding asks for confirm. */
  guardExactEntryUnbind?: boolean;
}

function MarkdownEditorModal({
  open,
  onOpenChange,
  value,
  onChange,
  guardExactEntryUnbind = false,
}: MarkdownEditorModalProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(value);
  const [showPreview, setShowPreview] = useState(true);
  const [unbindConfirmOpen, setUnbindConfirmOpen] = useState(false);
  const [convertConfirmOpen, setConvertConfirmOpen] = useState(false);
  const [preConvertDraft, setPreConvertDraft] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(value);
      setUnbindConfirmOpen(false);
      setConvertConfirmOpen(false);
      setPreConvertDraft(null);
    }
  }, [open, value]);

  useEffect(() => {
    if (open && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [open]);

  const applySave = () => {
    onChange(draft);
    setPreConvertDraft(null);
    onOpenChange(false);
  };

  const handleSave = () => {
    if (shouldConfirmEntryUnbindOnSave(value, draft, guardExactEntryUnbind)) {
      setUnbindConfirmOpen(true);
      return;
    }
    applySave();
  };

  const handleCancel = () => {
    setPreConvertDraft(null);
    onOpenChange(false);
  };

  const isExactBinding = isExactEntryMarkdownBinding(draft);
  // Always offer Convert when editing freeform Markdown — detection alone was
  // hiding the button for HTML that didn't match the heavy heuristic (and for
  // server-enhanced `<!--article-html-v1-->` bodies). Confirm dialog still gates.
  const showConvert = !isExactBinding;
  const convertSuggested = showConvert && isHtmlHeavy(draft);
  const canUndoConvert = preConvertDraft !== null;

  const runConvert = () => {
    setConvertConfirmOpen(false);
    try {
      const { markdown, strippedUnsafe } = htmlToMarkdown(draft);
      if (isNearEmptyMarkdown(markdown)) {
        toast({
          title: "Could not convert to Markdown",
          description: "The result was empty or nearly empty. Your draft was left unchanged.",
          variant: "destructive",
        });
        return;
      }
      setPreConvertDraft(draft);
      setDraft(markdown);
      if (strippedUnsafe) {
        toast({
          title: "Converted to Markdown",
          description: "Removed unsafe HTML (scripts or handlers). Review the preview before saving.",
        });
      } else {
        toast({
          title: "Converted to Markdown",
          description: "Review the preview before saving.",
        });
      }
    } catch {
      toast({
        title: "Could not convert to Markdown",
        description: "Conversion failed. Your draft was left unchanged.",
        variant: "destructive",
      });
    }
  };

  const handleUndoConvert = () => {
    if (preConvertDraft === null) return;
    setDraft(preConvertDraft);
    setPreConvertDraft(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "s") {
      e.preventDefault();
      handleSave();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      handleCancel();
    }
  };

  const handleTabKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newValue = draft.substring(0, start) + "  " + draft.substring(end);
      setDraft(newValue);
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      });
    }
  };

  const charCount = draft.length;
  const wordCount = draft.trim() ? draft.trim().split(/\s+/).length : 0;
  const hasChanges = draft !== value;
  const previewMarkdown = useMemo(() => normalizeMathDelimiters(draft), [draft]);
  const previewRehypePlugins = useMemo(
    () =>
      [
        rehypeRaw,
        [rehypeKatex, rehypeKatexOptions],
        [rehypeSanitize, articleSanitizeSchema],
      ] as NonNullable<ComponentProps<typeof ReactMarkdown>["rehypePlugins"]>,
    [],
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="flex flex-col p-0 gap-0"
          style={{ maxWidth: "95vw", width: "95vw", height: "90vh", maxHeight: "90vh" }}
          onKeyDown={handleKeyDown}
        >
          <DialogHeader className="flex-none border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <DialogTitle className="flex items-center gap-2">
                  <FileCode className="h-5 w-5" />
                  Markdown Editor
                </DialogTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs font-normal">
                    {charCount.toLocaleString()} chars
                  </Badge>
                  <Badge variant="secondary" className="text-xs font-normal">
                    {wordCount.toLocaleString()} words
                  </Badge>
                  {hasChanges && (
                    <Badge variant="outline" className="text-xs font-normal text-destructive border-destructive/40">
                      Unsaved changes
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canUndoConvert && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleUndoConvert}
                    data-testid="button-undo-html-convert"
                  >
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                    Undo convert
                  </Button>
                )}
                {showConvert && (
                  <Button
                    type="button"
                    variant={convertSuggested ? "default" : "outline"}
                    size="sm"
                    onClick={() => setConvertConfirmOpen(true)}
                    data-testid="button-convert-html-to-markdown"
                    title={
                      convertSuggested
                        ? "This draft looks like HTML — convert to Markdown"
                        : "Convert HTML in this draft to Markdown"
                    }
                  >
                    <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                    Convert to Markdown
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPreview(!showPreview)}
                  data-testid="button-toggle-preview"
                >
                  {showPreview ? (
                    <>
                      <Minimize2 className="mr-1.5 h-3.5 w-3.5" />
                      Hide Preview
                    </>
                  ) : (
                    <>
                      <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
                      Show Preview
                    </>
                  )}
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-none border-b border-border bg-muted/20 px-4 py-2 space-y-1.5 text-sm text-muted-foreground">
            <p>
              Math uses{" "}
              <code className="text-xs bg-muted px-1 rounded text-foreground">\(...\)</code>{" "}
              inline and{" "}
              <code className="text-xs bg-muted px-1 rounded text-foreground">\[...\]</code>{" "}
              for display (LaTeX). Prices stay as{" "}
              <code className="text-xs bg-muted px-1 rounded text-foreground">$99</code>
              {" "}— a single <code className="text-xs bg-muted px-1 rounded">$</code> is not math.
              {" "}YouTube: use a{" "}
              <code className="text-xs bg-muted px-1 rounded text-foreground">```youtube</code>
              {" "}fence (id or watch URL); the page shows a thumbnail until play.
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-foreground font-medium">
                Read more (advanced)
              </summary>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li className="font-mono">shared/markdown-math.ts</li>
                <li className="font-mono">server/markdown-enhance.ts</li>
                <li className="font-mono">shared/article-youtube.ts</li>
                <li>
                  Published articles: KaTeX HTML from the server enhance cache (same family as
                  Shiki). This preview runs KaTeX in-browser.
                </li>
                <li>
                  Optional poster:{" "}
                  <code className="bg-muted px-1 rounded text-foreground">
                    ```youtube poster=https://…
                  </code>
                  {" "}(https only). YouTube iframes still become click-to-play without rewriting
                  the file. Bare YouTube links stay links. Prefer the fence over{" "}
                  <code className="bg-muted px-1 rounded">&lt;video&gt;</code> for embeds.
                </li>
              </ul>
            </details>
          </div>

          <div className="flex-1 flex min-h-0">
            <div className={cn("flex flex-col min-h-0", showPreview ? "w-1/2 border-r border-border" : "w-full")}>
              <div className="flex-none px-3 py-1.5 border-b border-border bg-muted/20">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Markdown
                </span>
              </div>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleTabKey}
                className="flex-1 w-full resize-none bg-background p-4 font-mono text-sm outline-none"
                spellCheck={false}
                data-testid="textarea-markdown-editor"
              />
            </div>

            {showPreview && (
              <div className="flex w-1/2 flex-col min-h-0">
                <div className="flex-none px-3 py-1.5 border-b border-border bg-muted/20">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Preview
                  </span>
                </div>
                <ScrollArea className="flex-1">
                  <div className="p-6 prose-preview">
                    <ReactMarkdown
                      remarkPlugins={[
                        remarkGfm,
                        [remarkMath, remarkMathOptions],
                        remarkFenceMeta,
                      ]}
                      rehypePlugins={previewRehypePlugins}
                      components={{
                        code: ({ className, children, node, ...props }) => {
                          if (isMermaidCodeNode(node)) {
                            const source = collectHastText(node).trim();
                            return (
                              <MermaidFenceChart
                                source={source}
                                speed={speedFromMeta(node)}
                                duration={durationFromMeta(node)}
                                showWarnings
                                phoneCheck
                              />
                            );
                          }
                          if (isYoutubeCodeNode(node)) {
                            const videoId = parseYoutubeFenceBody(
                              collectHastText(node).trim(),
                            );
                            if (videoId) {
                              return (
                                <ArticleYoutubeFacade
                                  videoId={videoId}
                                  poster={posterFromYoutubeMeta(youtubeFenceMeta(node))}
                                />
                              );
                            }
                          }
                          return (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        },
                        pre: ({ children, node, ...props }) => {
                          const codeChild = node?.children.find(
                            (c): c is HastElement => c.type === "element" && c.tagName === "code",
                          );
                          if (isMermaidCodeNode(codeChild)) {
                            return <>{children}</>;
                          }
                          if (
                            isYoutubeCodeNode(codeChild) &&
                            parseYoutubeFenceBody(collectHastText(codeChild).trim())
                          ) {
                            return <>{children}</>;
                          }
                          return <pre {...props}>{children}</pre>;
                        },
                        iframe: ({ src, title, ...props }) => {
                          const videoId =
                            typeof src === "string" ? extractYouTubeId(src) : null;
                          if (videoId) {
                            return <ArticleYoutubeFacade videoId={videoId} />;
                          }
                          return (
                            <iframe
                              src={src}
                              title={title || "Embedded content"}
                              className="my-6 w-full aspect-video rounded-lg border-0"
                              {...props}
                            />
                          );
                        },
                        video: ({ className, node: _node, ...props }) => (
                          <video
                            className={cn("my-4 max-w-full", className)}
                            {...props}
                            controls={resolveArticleVideoControls(props)}
                          />
                        ),
                      }}
                    >
                      {previewMarkdown}
                    </ReactMarkdown>
                  </div>
                </ScrollArea>
              </div>
            )}
          </div>

          <DialogFooter className="flex-none border-t border-border px-4 py-3">
            <div className="flex w-full items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Press Ctrl+S to save, Esc to cancel
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCancel}
                  data-testid="button-markdown-cancel"
                >
                  <X className="mr-1.5 h-3.5 w-3.5" />
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  data-testid="button-markdown-save"
                >
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  Save
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={convertConfirmOpen} onOpenChange={setConvertConfirmOpen}>
        <AlertDialogContent data-testid="dialog-convert-html-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Convert HTML to Markdown?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                This body looks like HTML. Convert turns it into Markdown for easier editing.
                Some HTML-only styling may not carry over, and unsafe markup (scripts, event
                handlers) will be removed. Allowed embeds such as videos may stay as HTML.
              </span>
              <span className="block">
                Review the preview before you save. You can undo the convert until you save or
                close.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-convert-html-cancel">
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={runConvert}
              data-testid="button-convert-html-confirm"
            >
              Convert
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={unbindConfirmOpen} onOpenChange={setUnbindConfirmOpen}>
        <AlertDialogContent data-testid="dialog-markdown-unbind-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the variable link?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;re replacing the link with fixed text on this section. Other entries
              will not feed this field anymore. The entry&apos;s own content is unchanged —
              only this section&apos;s link is removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-markdown-unbind-cancel">
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={applySave}
              data-testid="button-markdown-unbind-confirm"
            >
              Replace link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
