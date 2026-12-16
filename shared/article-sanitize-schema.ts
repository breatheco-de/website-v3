/**
 * Shared rehype-sanitize schema for article HTML (live render, editor preview,
 * and HTML→Markdown convert). Keep client ArticleDefault and server enhance aligned.
 */
import { defaultSchema } from "rehype-sanitize";

export const articleSanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "iframe",
    "video",
    "source",
    "figure",
    "figcaption",
    "div",
    "span",
  ],
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      "className",
      "dataLanguage",
      "dataTheme",
      "dataMeta",
      ["className", /^language-/],
      ["className", /^line$/],
    ],
    span: [
      ...(defaultSchema.attributes?.span ?? []),
      "className",
      "style",
      "dataLine",
      ["className", /^katex/],
      ["className", /^math/],
    ],
    pre: [
      ...(defaultSchema.attributes?.pre ?? []),
      "className",
      "style",
      "dataLanguage",
      "dataTheme",
      "tabIndex",
    ],
    figure: [
      "dataRehypePrettyCodeFigure",
      "className",
      "dataArticleYoutube",
      "dataPoster",
    ],
    figcaption: ["dataRehypePrettyCodeTitle", "className"],
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      "className",
      "dataArticleAlert",
      "role",
      ["className", /^katex/],
    ],
    p: [...(defaultSchema.attributes?.p ?? []), "className"],
    iframe: ["src", "width", "height", "allowFullScreen", "allow", "title", "frameBorder"],
    video: ["src", "controls", "width", "height", "poster", "autoPlay", "loop", "muted"],
    source: ["src", "type"],
    "*": [
      ...(((defaultSchema.attributes as Record<string, unknown>)?.["*"] as unknown[]) ?? []),
      "className",
      "style",
      "dataLanguage",
      "dataTheme",
      "dataLine",
      "dataRehypePrettyCodeFigure",
      "dataArticleAlert",
      "dataArticleYoutube",
      "dataPoster",
      "ariaHidden",
      "ariaLabel",
    ],
  },
};
