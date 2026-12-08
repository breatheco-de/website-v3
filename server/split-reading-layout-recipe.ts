/**
 * Idempotent "split reading layout" recipe for shared-layout content types:
 * ensure fields + strategy, stamp template article→CTA→article→CTA sequence.
 */

import * as fs from "fs";
import * as path from "path";
import yaml from "js-yaml";
import {
  getContentTypeConfig,
  getFolder,
  readRawContentTypesYml,
  resetRegistry,
  writeRawContentTypesYml,
} from "./content-types";
import { dumpContentYaml, loadContentYamlObject } from "./content-yaml";
import { resolveTemplateLocalePath } from "./shared-layout-paths";
import { markFileAsModified } from "./sync-state";

export type ArticleLayoutMode = "normal" | "split";

export type SplitReadingRecipeInput = {
  contentType: string;
  contentRoot: string;
  /** Locales to rewrite templates for. Default: all template locales present + site locales. */
  locales?: string[];
  /** When inserting into an existing template, index for the first new article (default: append). */
  insertIndex?: number;
  confirm?: boolean;
  author?: string;
  /**
   * upgrade = rewrite article/CTA region for types that already have articles (blog one-time).
   * insert = used when adding the first article (may keep hero/breadcrumb/faq).
   */
  mode?: "upgrade" | "insert";
};

export type SplitReadingRecipePreview = {
  contentType: string;
  fields_to_add: string[];
  fields_already_present: string[];
  strategy_constraints_added: string[];
  template_locales: string[];
  paths: string[];
};

export type SplitReadingRecipeResult =
  | {
      ok: true;
      preview: boolean;
      paths: string[];
      fields_added: string[];
      fields_already_present: string[];
      strategy_constraints_added: string[];
      side_effects: { kind: string; paths: string[] }[];
      warnings: { code: string; message: string }[];
    }
  | { ok: false; status: number; code: string; error: string; preview?: SplitReadingRecipePreview };

const SPLIT_STRATEGY_CONSTRAINTS = [
  "Substantial guides should split at the primary CTA: content = setup/definition before the offer; content_continued = deep dive after (no second intro). Short posts may leave content_continued empty.",
  "Primary CTA (call_to_action) is required on attached posts. Resolve offer via interactive-exercise → workshop → downloadable → product get-more-info (funnel.products). New writes use promotion shape: offer_kind, target_slug, cta_buttons with full URLs.",
  "Secondary CTA (cta_secondary) is optional; prefer a different offer than primary when a second good target exists. Pair with content_continued when possible (guidance only).",
];

const CONTENT_CONTINUED_FILL = {
  goal: "editorial",
  purpose:
    "Continuation of the same article after the primary CTA. Do not re-introduce the topic; headings continue the shared TOC. Leave empty for short posts (slot stays hidden).",
  constraints: [
    "Only use when the post intentionally splits around the primary offer",
    "No duplicate H1/title; start at the next H2",
  ],
};

const PRIMARY_CTA_FILL = {
  goal: "conversion",
  purpose:
    "Primary CTA after the main body (or lead). Prefer promotion buttons. Offer ladder: list_entries interactive-exercise → workshop → downloadable → else product info from funnel.products / list_products. Set offer_kind, target_slug, and full button URL(s) from list_entries urls. Legacy form-shaped values still soft-read at render until rewritten.",
  constraints: [
    "When writing promotion shape include offer_kind + target_slug + cta_buttons[].url from list_entries",
    "Before conversion_name or tags on form-shaped values, call explain_site topic component-behaviors",
    "Never invent CRM tags",
  ],
};

const SECONDARY_CTA_FILL = {
  goal: "conversion",
  purpose:
    "Optional secondary promotion CTA after content_continued. Same offer ladder as primary; use a different target when a second good offer exists. Empty stays hidden.",
  constraints: [
    "Promotion shape only: offer_kind, target_slug, title/subtitle, cta_buttons with URLs",
    "Do not duplicate primary target_slug when another offer fits",
  ],
};

const PRIMARY_CTA_SCHEMA = {
  type: "object",
  required: ["title", "subtitle"],
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    eyebrow: { type: "string" },
    offer_kind: {
      type: "string",
      description: "interactive_exercise | workshop | downloadable | product_info",
    },
    target_slug: { type: "string" },
    cta_buttons: {
      type: "array",
      items: {
        type: "object",
        required: ["text", "url"],
        properties: {
          text: { type: "string" },
          url: { type: "string" },
          variant: { type: "string" },
          button_variant: { type: "string" },
        },
        additionalProperties: false,
      },
    },
    conversion_name: { type: "string" },
    tags: { type: "string" },
    program: { type: "string" },
    submit_label: { type: "string" },
    success: {
      type: "object",
      properties: {
        message: { type: "string" },
        url: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

const SECONDARY_CTA_SCHEMA = {
  type: "object",
  required: ["title", "subtitle", "offer_kind", "target_slug", "cta_buttons"],
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    eyebrow: { type: "string" },
    offer_kind: { type: "string" },
    target_slug: { type: "string" },
    cta_buttons: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["text", "url"],
        properties: {
          text: { type: "string" },
          url: { type: "string" },
          variant: { type: "string" },
          button_variant: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

function buildSplitArticleSections(locale: string): Record<string, unknown>[] {
  const isEs = locale === "es";
  return [
    {
      type: "article",
      version: "v1.0",
      section_id: "article-split-main",
      show_toc: true,
      toc_position: "side",
      maxWidth: { desktop: "xl" },
      max_width: "md",
      paddingY: { desktop: "md" },
      content: "{{ entry.content }}",
      authors: "{{ entry.authors }}",
      show_authors: false,
      show_updated_at: false,
      show_reading_time: true,
      updated_at: "{{ entry.updated_at }}",
    },
    {
      type: "cta_banner",
      version: "1.0",
      variant: "promotion",
      section_id: "cta-split-primary",
      maxWidth: { desktop: "6xl" },
      paddingY: { desktop: "md" },
      marginY: { desktop: "none md" },
      background: "secondary",
      title: "{{ entry.call_to_action.title }}",
      subtitle: "{{ entry.call_to_action.subtitle }}",
      eyebrow: "{{ entry.call_to_action.eyebrow | }}",
      cta_buttons: "{{ entry.call_to_action.cta_buttons | [] }}",
      conversion_name: "{{ entry.call_to_action.conversion_name | }}",
      program: "{{ entry.call_to_action.program | }}",
      submit_label: "{{ entry.call_to_action.submit_label | }}",
      success: "{{ entry.call_to_action.success | }}",
    },
    {
      type: "article",
      version: "v1.0",
      section_id: "article-split-continued",
      show_toc: false,
      maxWidth: { desktop: "xl" },
      max_width: "md",
      paddingY: { desktop: "md sm" },
      content: "{{ entry.content_continued | }}",
    },
    {
      type: "cta_banner",
      version: "1.0",
      variant: "promotion",
      section_id: "cta-split-secondary",
      maxWidth: { desktop: "6xl" },
      paddingY: { desktop: "md" },
      marginY: { desktop: "none md" },
      title: "{{ entry.cta_secondary.title | }}",
      subtitle: "{{ entry.cta_secondary.subtitle | }}",
      eyebrow: "{{ entry.cta_secondary.eyebrow | }}",
      cta_buttons: "{{ entry.cta_secondary.cta_buttons | [] }}",
    },
    {
      type: "faq",
      version: "v1.0",
      section_id: "faq-split",
      title: isEs ? "Preguntas frecuentes" : "Frequently Asked Questions",
      hardcoded_entries: "{{ entry.faq_entries | [] }}",
      paddingY: { desktop: "sm" },
      maxWidth: { desktop: "xl" },
    },
  ];
}

function isSplitRecipeSection(s: Record<string, unknown>): boolean {
  const id = typeof s.section_id === "string" ? s.section_id : "";
  return (
    id.startsWith("article-split-") ||
    id.startsWith("cta-split-") ||
    id === "faq-split" ||
    s.type === "article" ||
    // Replace legacy form mid-CTA and any prior promotion CTAs with the recipe block.
    s.type === "cta_banner" ||
    s.type === "faq"
  );
}

function mergeTemplateSections(
  existing: unknown[],
  locale: string,
  mode: "upgrade" | "insert",
  insertIndex?: number,
): Record<string, unknown>[] {
  const splitBlock = buildSplitArticleSections(locale);
  const sections = existing
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object" && !Array.isArray(s))
    .map((s) => ({ ...s }));

  if (mode === "upgrade") {
    const existingFaq = sections.find((s) => s.type === "faq");
    const kept = sections.filter((s) => !isSplitRecipeSection(s));
    // Prefer keeping leading chrome (breadcrumb/hero/schema) then split block.
    const lead = kept.filter((s) =>
      ["breadcrumb", "hero", "schema_org"].includes(String(s.type)),
    );
    const tail = kept.filter(
      (s) => !["breadcrumb", "hero", "schema_org"].includes(String(s.type)),
    );
    const block = splitBlock.map((s) => {
      if (s.type !== "faq" || !existingFaq) return s;
      // Keep prior FAQ title / bank filters; rebind hardcoded_entries to entry field.
      const {
        type: _t,
        version: _v,
        section_id: _id,
        ...faqRest
      } = existingFaq;
      return {
        ...s,
        ...faqRest,
        section_id: s.section_id,
        hardcoded_entries:
          existingFaq.hardcoded_entries ?? s.hardcoded_entries,
      };
    });
    return [...lead, ...block, ...tail];
  }

  // insert: remove empty placeholder articles if any, then splice split block
  const withoutArticles = sections.filter((s) => s.type !== "article");
  const idx =
    insertIndex !== undefined && insertIndex >= 0
      ? Math.min(insertIndex, withoutArticles.length)
      : withoutArticles.length;
  return [
    ...withoutArticles.slice(0, idx),
    ...splitBlock,
    ...withoutArticles.slice(idx),
  ];
}

function ensureContentTypeFields(
  contentType: string,
  contentRoot: string,
  author?: string,
  dryRun = false,
): {
  fields_added: string[];
  fields_already_present: string[];
  strategy_constraints_added: string[];
  path: string | null;
  changed: boolean;
} {
  const raw = readRawContentTypesYml(contentRoot);
  if (!raw) {
    return {
      fields_added: [],
      fields_already_present: [],
      strategy_constraints_added: [],
      path: null,
      changed: false,
    };
  }
  const doc = yaml.load(raw.content) as Record<string, unknown>;
  const entry = doc[contentType];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return {
      fields_added: [],
      fields_already_present: [],
      strategy_constraints_added: [],
      path: null,
      changed: false,
    };
  }
  const cfg = entry as Record<string, unknown>;
  const fieldMapping =
    cfg.field_mapping && typeof cfg.field_mapping === "object" && !Array.isArray(cfg.field_mapping)
      ? ({ ...(cfg.field_mapping as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  const editor =
    cfg.editor && typeof cfg.editor === "object" && !Array.isArray(cfg.editor)
      ? ({ ...(cfg.editor as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  const fields_added: string[] = [];
  const fields_already_present: string[] = [];
  let changed = false;

  const ensureField = (
    key: string,
    mapping: unknown,
    editorHint: Record<string, unknown>,
  ) => {
    if (fieldMapping[key] !== undefined || editor[key] !== undefined) {
      fields_already_present.push(key);
      // Still refresh fill_intent / schema for call_to_action dual-shape
      if (key === "call_to_action" && editor[key] && typeof editor[key] === "object") {
        const prev = editor[key] as Record<string, unknown>;
        editor[key] = {
          ...prev,
          ...editorHint,
          fill_intent: editorHint.fill_intent ?? prev.fill_intent,
          schema: editorHint.schema ?? prev.schema,
          description: editorHint.description ?? prev.description,
        };
        changed = true;
      }
      return;
    }
    fieldMapping[key] = mapping;
    editor[key] = editorHint;
    fields_added.push(key);
    changed = true;
  };

  ensureField("content_continued", { source: "content_continued", default: null }, {
    type: "markdown",
    fill_intent: CONTENT_CONTINUED_FILL,
  });

  ensureField("call_to_action", { source: "call_to_action", default: null }, {
    type: "json",
    required: "attached",
    description: "Primary CTA (promotion preferred; legacy form shape still soft-read).",
    fill_intent: PRIMARY_CTA_FILL,
    schema: PRIMARY_CTA_SCHEMA,
  });

  ensureField("cta_secondary", { source: "cta_secondary", default: null }, {
    type: "json",
    description: "Optional secondary promotion CTA after continued body.",
    fill_intent: SECONDARY_CTA_FILL,
    schema: SECONDARY_CTA_SCHEMA,
  });

  // Refresh content fill_intent for split guidance when content already exists
  if (editor.content && typeof editor.content === "object") {
    const prev = editor.content as Record<string, unknown>;
    const fi = (prev.fill_intent as Record<string, unknown>) || {};
    editor.content = {
      ...prev,
      fill_intent: {
        ...fi,
        goal: fi.goal || "editorial",
        purpose:
          "Main article body bound into the shared template (lead when splitting). For substantial posts, end before the primary CTA and put the deep dive in content_continued.",
        constraints: [
          ...((Array.isArray(fi.constraints) ? fi.constraints : []) as string[]).filter(
            (c) => !String(c).includes("content_continued"),
          ),
          "When splitting: setup/definition here; deep dive in content_continued",
        ],
      },
    };
    changed = true;
  }

  const strategy_constraints_added: string[] = [];
  const strategy =
    cfg.strategy && typeof cfg.strategy === "object" && !Array.isArray(cfg.strategy)
      ? ({ ...(cfg.strategy as Record<string, unknown>) } as Record<string, unknown>)
      : { purpose: "Shared-layout content with optional split reading layout." };
  const existingConstraints = Array.isArray(strategy.constraints)
    ? [...(strategy.constraints as unknown[])]
    : [];
  for (const c of SPLIT_STRATEGY_CONSTRAINTS) {
    if (!existingConstraints.some((x) => String(x) === c)) {
      existingConstraints.push(c);
      strategy_constraints_added.push(c);
      changed = true;
    }
  }
  strategy.constraints = existingConstraints;

  if (!changed) {
    return {
      fields_added,
      fields_already_present,
      strategy_constraints_added,
      path: null,
      changed: false,
    };
  }

  const ctPath = `${contentRoot}/content-types.yml`;
  if (dryRun) {
    return {
      fields_added,
      fields_already_present,
      strategy_constraints_added,
      path: ctPath,
      changed: true,
    };
  }

  cfg.field_mapping = fieldMapping;
  cfg.editor = editor;
  cfg.strategy = strategy;
  doc[contentType] = cfg;
  const next = yaml.dump(doc, { lineWidth: 120, noRefs: true });
  writeRawContentTypesYml(next, contentRoot, author);
  return {
    fields_added,
    fields_already_present,
    strategy_constraints_added,
    path: ctPath,
    changed: true,
  };
}

function resolveLocales(
  contentType: string,
  contentRoot: string,
  requested?: string[],
): string[] {
  if (requested && requested.length) return [...new Set(requested)];
  const folder = getFolder(contentType, contentRoot);
  if (!folder) return ["en"];
  const dir = path.join(contentRoot, folder);
  const found = new Set<string>();
  for (const name of ["en", "es"]) {
    const p = resolveTemplateLocalePath(dir, name);
    if (p && fs.existsSync(p)) found.add(name);
  }
  if (found.size === 0) found.add("en");
  return [...found];
}

/**
 * Apply (or preview) the split reading layout recipe.
 */
export function applySplitReadingLayoutRecipe(
  input: SplitReadingRecipeInput,
): SplitReadingRecipeResult {
  const { contentType, contentRoot } = input;
  const config = getContentTypeConfig(contentType, contentRoot);
  if (!config) {
    return { ok: false, status: 404, code: "unknown_content_type", error: `Unknown content type ${contentType}` };
  }
  if (!config.single_template && !config.database) {
    return {
      ok: false,
      status: 400,
      code: "not_shared_layout",
      error: "Split reading layout recipe requires a shared-layout content type (single_template or database).",
    };
  }

  const locales = resolveLocales(contentType, contentRoot, input.locales);
  const mode = input.mode || "upgrade";
  const folder = getFolder(contentType, contentRoot);
  if (!folder) {
    return { ok: false, status: 400, code: "missing_directory", error: "Content type has no directory" };
  }
  const typeDir = path.join(contentRoot, folder);

  const dryRun = !input.confirm;
  const fieldPlan = ensureContentTypeFields(contentType, contentRoot, input.author, dryRun);

  const paths: string[] = [];
  if (fieldPlan.path) paths.push(fieldPlan.path);

  const templatePaths = locales.map((locale) => {
    const abs = resolveTemplateLocalePath(typeDir, locale) || path.join(typeDir, `template.${locale}.yml`);
    return abs.includes(contentRoot)
      ? abs.slice(abs.indexOf(contentRoot)).split(path.sep).join("/")
      : abs.split(path.sep).join("/");
  });
  paths.push(...templatePaths);

  if (dryRun) {
    return {
      ok: true,
      preview: true,
      paths: [...new Set(paths)],
      fields_added: fieldPlan.fields_added,
      fields_already_present: fieldPlan.fields_already_present,
      strategy_constraints_added: fieldPlan.strategy_constraints_added,
      side_effects: [{ kind: "preview", paths: [...new Set(paths)] }],
      warnings: [
        {
          code: "split_reading_preview",
          message:
            "Preview only — nothing written. Re-call with confirm:true to write content-types.yml and template.{locale}.yml.",
        },
      ],
    };
  }

  for (const locale of locales) {
    const templatePath = resolveTemplateLocalePath(typeDir, locale);
    let existingSections: unknown[] = [];
    let meta: Record<string, unknown> = {};
    let rest: Record<string, unknown> = {};
    if (templatePath && fs.existsSync(templatePath)) {
      const raw = fs.readFileSync(templatePath, "utf-8");
      const parsed = loadContentYamlObject(raw) || {};
      existingSections = Array.isArray(parsed.sections) ? parsed.sections : [];
      if (parsed.meta && typeof parsed.meta === "object") {
        meta = parsed.meta as Record<string, unknown>;
      }
      const { sections: _s, meta: _m, ...other } = parsed;
      rest = other;
    }
    const nextSections = mergeTemplateSections(
      existingSections,
      locale,
      mode,
      input.insertIndex,
    );
    const out: Record<string, unknown> = {
      ...rest,
      ...(Object.keys(meta).length ? { meta } : {}),
      sections: nextSections,
      updated_at: new Date().toISOString(),
    };
    const abs =
      templatePath ||
      path.join(typeDir, `template.${locale}.yml`);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, dumpContentYaml(out, { lineWidth: 120 }), "utf-8");
    const rel = abs.split(path.sep).join("/");
    // Prefer contentRoot-relative path
    const relFromRoot = path.relative(path.resolve(contentRoot, ".."), abs).split(path.sep).join("/");
    const contentRel = abs.includes(contentRoot)
      ? abs.slice(abs.indexOf(contentRoot)).split(path.sep).join("/")
      : relFromRoot;
    paths.push(contentRel);
    markFileAsModified(contentRel, input.author || "agent", undefined, contentRoot);
  }
  resetRegistry(contentRoot);

  return {
    ok: true,
    preview: false,
    paths: [...new Set(paths)],
    fields_added: fieldPlan.fields_added,
    fields_already_present: fieldPlan.fields_already_present,
    strategy_constraints_added: fieldPlan.strategy_constraints_added,
    side_effects: [{ kind: "split_reading_layout", paths: [...new Set(paths)] }],
    warnings: [
      {
        code: "split_reading_applied",
        message:
          "Shared template updated for split reading layout. Entry bodies and CTAs were not bulk-rewritten. Detached entries are unaffected. Soft-read still maps legacy form CTAs at render.",
      },
    ],
  };
}

/** Count article sections on a sections array (for first-article gates). */
export function countArticleSections(sections: unknown): number {
  if (!Array.isArray(sections)) return 0;
  return sections.filter((s) => s && typeof s === "object" && (s as { type?: string }).type === "article")
    .length;
}
