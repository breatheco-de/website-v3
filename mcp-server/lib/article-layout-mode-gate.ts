/**
 * First article on a shared template: staff dialog parity for MCP.
 * Agents must pass article_layout_mode: "normal" | "split" before inserting.
 */

import type { McpWarning, NextAction } from "./respond.js";
import { actionRequired } from "./respond.js";

export type ArticleLayoutMode = "normal" | "split";

export function countArticleSections(
  sections: Array<Record<string, unknown>> | undefined | null,
): number {
  if (!Array.isArray(sections)) return 0;
  return sections.filter((s) => s && s.type === "article").length;
}

/** True when writing the shared template shell and this add would be the first article. */
export function isFirstArticleOnSharedTemplate(opts: {
  layoutTarget: string | undefined;
  slug: string;
  existingSections: Array<Record<string, unknown>>;
  newSectionType: unknown;
}): boolean {
  if (opts.newSectionType !== "article") return false;
  const onTemplate =
    opts.layoutTarget === "type_template" ||
    opts.slug === "template" ||
    opts.slug === "single";
  if (!onTemplate) return false;
  return countArticleSections(opts.existingSections) === 0;
}

/** True when a proposed full sections array would introduce the first article onto a template that had none. */
export function proposalIntroducesFirstArticle(opts: {
  isSharedTemplate: boolean;
  liveSections: Array<Record<string, unknown>>;
  proposedSections: unknown;
}): boolean {
  if (!opts.isSharedTemplate) return false;
  if (countArticleSections(opts.liveSections) > 0) return false;
  if (!Array.isArray(opts.proposedSections)) return false;
  return countArticleSections(opts.proposedSections as Array<Record<string, unknown>>) >= 1;
}

export function parseArticleLayoutMode(value: unknown): ArticleLayoutMode | undefined {
  if (value === "normal" || value === "split") return value;
  return undefined;
}

export function articleLayoutModeRequiredResult(opts: {
  tool: string;
  contentType: string;
  slug: string;
  locale: string;
  site?: string;
  /** Extra args to echo in retry hints (section, index, etc.). */
  retryArgsBase?: Record<string, unknown>;
  /** When true, split path is add_section (not propose_change). */
  forProposal?: boolean;
}) {
  const siteArg = opts.site ? { site: opts.site } : {};
  const base = {
    contentType: opts.contentType,
    slug: opts.slug,
    locale: opts.locale,
    ...siteArg,
    ...(opts.retryArgsBase ?? {}),
  };

  const warnings: McpWarning[] = [
    {
      code: "article_layout_mode_required",
      message:
        "This is the first article on the shared template. Choose article_layout_mode: " +
        '"normal" (one article body) or "split" (main body → primary CTA → optional continued body → optional secondary CTA; also ensures content-type fields). ' +
        "Later article adds do not re-ask. Empty optional slots stay hidden. Detached entries are unaffected. " +
        "See explain_site topic shared-layout.",
    },
  ];

  const next_actions: NextAction[] = opts.forProposal
    ? [
        {
          tool: "add_section",
          priority: "recommended",
          reason:
            "Preferred for split: run the recipe (fields + template sequence). Pass article_layout_mode split and a minimal article section; confirm_live_edit / layout_target as usual. Apply later needs confirm_affected_entries when using proposals for other template edits.",
          args_hint: {
            ...base,
            article_layout_mode: "split",
            section: { type: "article", content: "{{ entry.content }}" },
            layout_target: "type_template",
            confirm_layout_target: true,
            confirm_live_edit: true,
          },
        },
        {
          tool: opts.tool,
          priority: "optional",
          reason:
            "Normal only: retry this proposal with article_layout_mode: normal and sections that add a single article (no CTA recipe).",
          args_hint: {
            ...base,
            article_layout_mode: "normal",
          },
        },
      ]
    : [
        {
          tool: "add_section",
          priority: "recommended",
          reason: "Retry with article_layout_mode: split to stamp fields + article→CTA→article→CTA on the template.",
          args_hint: {
            ...base,
            article_layout_mode: "split",
          },
        },
        {
          tool: "add_section",
          priority: "optional",
          reason: "Retry with article_layout_mode: normal to insert a single article only.",
          args_hint: {
            ...base,
            article_layout_mode: "normal",
          },
        },
      ];

  return actionRequired(
    {
      success: false,
      action_required: "article_layout_mode_required",
      code: "article_layout_mode_required",
      message:
        `First article on shared template for ${opts.contentType}: pass article_layout_mode "normal" or "split". ` +
        "Split also ensures content_continued, call_to_action, cta_secondary and fill intents — it does not bulk-rewrite entry bodies. Detached entries unchanged.",
      details: {
        modes: {
          normal: "Insert one article section (existing add_section behavior).",
          split:
            "Run split reading layout recipe: fields + strategy + template sequence article → promotion primary → article continued → promotion secondary.",
        },
        confirm_affected_entries:
          "Template writes reach every attached entry in that locale; proposals still need confirm_affected_entries on apply. Live add_section uses layout_target type_template confirms.",
        non_effects: [
          "Does not detach entries",
          "Does not rewrite existing entry body Markdown in bulk",
          "Does not change detached entry layouts",
        ],
      },
      warnings,
    },
    next_actions,
  );
}
