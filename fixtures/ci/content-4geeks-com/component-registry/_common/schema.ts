/**
 * Common schemas shared across multiple components
 * These are imported by individual component schemas
 */
import { z } from "zod";

// CTA Button - used in many components
export const ctaTrackingSchema = z.enum(["none", "add_to_cart", "click_begin_checkout"]);

export const ctaButtonSchema = z.object({
  text: z.string(),
  url: z
    .string()
    .describe(
      "Link target: path (/en/…), https://…, #section_id (modal if type:modal else scroll), #top/#bottom, or inline#section_id. Agents: explain_site topic sections.",
    ),
  variant: z.enum(["primary", "secondary", "outline", "accent"]),
  /**
   * Ecommerce CTA intent. Required on field-editor `cta-tracking` paths (save-time).
   * Optional in Zod so legacy YAML still parses until migration; use `none` when unbound intent.
   */
  tracking: ctaTrackingSchema.optional(),
  button_variant: z.string().optional(),
  text_color: z.string().optional(),
  icon: z.string().optional(),
  us_only: z.boolean().optional(),
});

export type CtaButton = z.infer<typeof ctaButtonSchema>;

// Video configuration - used in hero, two_column, etc.
export const videoOverlayOnMutedSchema = z.object({
  title: z
    .string()
    .optional()
    .describe("Overlay title shown while the clip autoplays muted"),
  subtitle: z
    .string()
    .optional()
    .describe("Overlay subtitle; often a click-to-listen prompt"),
  icon: z
    .string()
    .optional()
    .describe("Icon slug for the muted overlay (icon-picker, e.g. volume-x)"),
  restart_video_on_click: z
    .boolean()
    .optional()
    .describe(
      "Local files only: unmute continues from current time when false, restarts from 0 when true. YouTube always restarts",
    ),
});

export type VideoOverlayOnMuted = z.infer<typeof videoOverlayOnMutedSchema>;

export const videoConfigSchema = z.object({
  url: z.string().optional(),
  ratio: z.string().optional(),
  mobile_ratio: z.string().optional(),
  width: z.string().optional(), // CSS width value e.g., "400px", "100%"
  muted: z.boolean().optional(),
  autoplay: z.boolean().optional(),
  loop: z.boolean().optional(),
  preview_image_url: z.string().optional(),
  with_shadow_border: z.boolean().optional(),
  open_modal_on_click: z
    .boolean()
    .optional()
    .describe(
      "Desktop: open the video Dialog on play/unmute click (default true). Set false to play inline. Mobile preview always plays inline",
    ),
  show_controls_on_autoplay: z
    .boolean()
    .optional()
    .describe(
      "Local files only: show native player controls while autoplaying (default false). Ignored for YouTube/embeds",
    ),
  overlay_on_muted: videoOverlayOnMutedSchema
    .optional()
    .describe(
      "Optional card over muted autoplay (local files or YouTube). Presence enables the overlay; ignored when autoplay is off",
    ),
});

export type VideoConfig = z.infer<typeof videoConfigSchema>;

// Backward compatible video input - accepts string URL or full object
// Use normalizeVideoConfig() helper to convert to VideoConfig
export const videoInputSchema = z.union([z.string(), videoConfigSchema]);

export type VideoInput = z.infer<typeof videoInputSchema>;

// Image reference - used in hero, features_grid, etc.
export const imageSchema = z.object({
  src: z.string(),
  alt: z.string(),
});

export type ImageDef = z.infer<typeof imageSchema>;

// Image with CSS properties - for editable image positioning and styling
export const imageWithStyleSchema = z.object({
  src: z.string(),
  alt: z.string().optional(),
  object_fit: z.enum(["cover", "contain", "fill", "none", "scale-down"]).optional(),
  object_position: z.string().optional(), // e.g., "center top", "50% 20%", "left center"
  width: z.string().optional(), // CSS width value
  height: z.string().optional(), // CSS height value
  max_width: z.string().optional(),
  max_height: z.string().optional(),
  border_radius: z.string().optional(), // e.g., "8px", "1rem", "50%"
  opacity: z.number().min(0).max(1).optional(),
  filter: z.string().optional(), // e.g., "grayscale(100%)", "brightness(1.2)"
});

export type ImageWithStyle = z.infer<typeof imageWithStyleSchema>;

export const leadFormComponentRendererSchema = z.enum([
  "text",
  "phone",
  "textarea",
  "select",
  "cards",
  "simple-list",
  "grouped-list",
]);

/** Cards picker arrangement: equal grid vs first option full-width + rest below. */
export const leadFormCardsLayoutSchema = z.enum(["grid", "showcase"]);

/** Optional marketing overlays / extra choices merged by `value` over form-options pools. */
export const leadFormFieldOptionSchema = z
  .object({
    value: z.string(),
  })
  .passthrough();

/** Catalog or this-entry-field options source for choice fields. Object only. */
export const leadFormFieldSourceSchema = z
  .object({
    content_type: z.string().optional(),
    database: z.string().optional(),
    related_field: z.string().optional(),
    query: z.string().optional(),
    value_path: z.string().min(1),
    label_path: z.string().min(1),
  })
  .strict()
  .superRefine((val, ctx) => {
    const kinds = [val.content_type, val.database, val.related_field].filter(
      (s) => typeof s === "string" && s.trim().length > 0,
    );
    if (kinds.length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "source cannot set more than one of content_type, database, or related_field",
      });
    }
    if (kinds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "source must set content_type, database, or related_field",
      });
    }
  });

// Lead Form field config
export const leadFormFieldConfigSchema = z.object({
  visible: z.boolean().optional(),
  required: z.boolean().optional(),
  /** YAML strings; after resolveDeep may be number/boolean (e.g. entry.id → event_id). */
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  default_country: z.string().optional(), // ISO 3166-1 alpha-2 e.g. "ES", "US" – passed to PhoneInput defaultCountry
  helper_text: z.string().optional(),
  placeholder: z.string().optional(),
  show_label: z.boolean().optional(),
  label: z.string().optional(),
  slugs: z.array(z.string()).optional(), // Legacy: limits which programs appear when source is omitted
  /**
   * Options source: catalog content_type/database (/api/query-options) or
   * related_field (this entry’s CT field). Requires value_path and label_path.
   * When set, runtime cardinality overrides authored visible/default/required.
   */
  source: leadFormFieldSourceSchema.optional(),
  /** How the field is shown. Omitting uses LeadForm runtime defaults (email→text, program→select, …). */
  component_renderer: leadFormComponentRendererSchema.optional(),
  /**
   * Cards arrangement only (`component_renderer: cards`).
   * `grid` (default) = equal columns; `showcase` = first option full-width, rest in a row below.
   */
  layout: leadFormCardsLayoutSchema.optional(),
  /** Merge by `value` over pool options (programs/locations/source). Passthrough for label/title/description/group/cta/icon/badge. */
  options: z.array(leadFormFieldOptionSchema).optional(),
});

// Webhook configuration — used at form-level, per-event, and global tracking level.
// `url` is required (may include {{ entry.* }} / {{ visitor.* }} templates on forms).
// Default delivery is strict (await upstream); set fail_silently for fire-and-forget.
export const webhookConfigSchema = z.object({
  url: z.string().min(1),
  method: z.enum(["POST", "GET"]).optional(),
  /** Outbound request headers (form templates OK; global settings = literal secrets). */
  headers: z.record(z.string()).optional(),
  /**
   * When true, `/api/leads/webhook-delivery` responds 200 before upstream finishes
   * (marketing fire-and-forget). Omit / false = await upstream; non-2xx → 502.
   */
  fail_silently: z.boolean().optional(),
});

export type WebhookConfig = z.infer<typeof webhookConfigSchema>;

/**
 * Override condition: prefer field_property_slug (template resolved at match time).
 * Legacy form_field_slug / entry_field_slug still accepted. See shared/resolveLeadFormOverride.ts
 */
export const leadFormOverrideConditionSchema = z
  .object({
    /** Template left operand, e.g. "{{ form.program }}" / "{{ entry.event_started }}". */
    field_property_slug: z.string().optional(),
    /** @deprecated Prefer field_property_slug with {{ form.* }} */
    form_field_slug: z.string().optional(),
    /** @deprecated Prefer field_property_slug with {{ entry.* }} */
    entry_field_slug: z.string().optional(),
    /** Default equals. contains = substring on strings; membership on arrays of scalars. */
    match_method: z.enum(["equals", "contains"]).optional(),
    /** Compared value; {{ form.* }} / {{ visitor.* }} / templates via match-time resolve. */
    value: z.unknown(),
  })
  .passthrough();

/** First matching form_override overlays form root for UI + submit (deep-merge messages/success/webhook). */
export const leadFormOverrideSchema = z
  .object({
    conditions: z.array(leadFormOverrideConditionSchema).min(1),
    conversion_name: z.string().optional(),
    ecommerce_product_field: z.string().optional(),
    success: z
      .object({
        url: z.string().optional(),
        message: z.string().optional(),
        /**
         * Non-blocking: invalidate the current entry page query after submit success
         * so entry fields refresh while success.url / message still run.
         */
        reload_entry_fields: z.boolean().optional(),
      })
      .optional(),
    tags: z.string().optional(),
    automations: z.string().optional(),
    webhook: webhookConfigSchema.optional(),
    messages: z.record(z.unknown()).optional(),
  })
  .passthrough();

export type LeadFormOverrideSchema = z.infer<typeof leadFormOverrideSchema>;

/** @deprecated Use leadFormOverrideConditionSchema */
export const leadFormRouteConditionSchema = leadFormOverrideConditionSchema;
/** @deprecated Use leadFormOverrideSchema */
export const leadFormRouteSchema = leadFormOverrideSchema;
/** @deprecated Use LeadFormOverrideSchema */
export type LeadFormRouteSchema = LeadFormOverrideSchema;

// Lead Form data schema
export const leadFormDataSchema = z.object({
  variant: z.enum(["stacked", "inline"]).optional(),
  conversion_name: z.string().optional(), // Tracking event name for conversions
  /**
   * Submit field name used to resolve ecommerce product identity for analytics (item_id).
   * Default "program". Funnel.products scopes allowed values when set on the page.
   */
  ecommerce_product_field: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  submit_label: z.string().optional(),
  tags: z.string().optional(),
  automations: z.string().optional(),
  // Form-level webhook — highest priority in the three-level chain
  webhook: webhookConfigSchema.optional(),
  // Known UI slots + catchall for hidden payload keys (e.g. event_id).
  // plan / current_download / event_* etc. are accepted via catchall.
  fields: z
    .object({
      email: leadFormFieldConfigSchema.optional(),
      first_name: leadFormFieldConfigSchema.optional(),
      last_name: leadFormFieldConfigSchema.optional(),
      phone: leadFormFieldConfigSchema.optional(),
      program: leadFormFieldConfigSchema.optional(),
      region: leadFormFieldConfigSchema.optional(),
      location: leadFormFieldConfigSchema.optional(),
      coupon: leadFormFieldConfigSchema.optional(),
      referral_key: leadFormFieldConfigSchema.optional(),
      client_comments: leadFormFieldConfigSchema.optional(),
    })
    .catchall(leadFormFieldConfigSchema)
    .optional(),
  success: z.object({
    url: z.string().optional(),
    message: z.string().optional(),
    /**
     * Non-blocking: invalidate the current entry page query after submit success
     * so entry fields refresh while success.url / message still run.
     */
    reload_entry_fields: z.boolean().optional(),
  }).optional(),
  /**
   * Continuous form_overrides: first match overlays form props for UI + submit.
   * Conditions prefer field_property_slug templates ({{ form.* }} / {{ entry.* }} / {{ visitor.* }});
   * legacy form_field_slug / entry_field_slug still work.
   */
  form_overrides: z.array(leadFormOverrideSchema).optional(),
  /** Phase copy for signup forms (guest/login/incomplete/ready). Override messages deep-merge here. */
  messages: z.record(z.unknown()).optional(),
  is_signup: z.boolean().optional(),
  allow_signup: z.boolean().optional(),
  /**
   * When true, after the visitor has a consumer token (new signup or already logged in),
   * LeadForm calls /api/auth/grant-free-plan (checking → pay) for the resolved free plan.
   * Soft-fails on error so lead delivery and success redirect still run. Opt-in per form
   * (e.g. interactive-exercise); not implied by is_signup alone.
   */
  grant_free_plan: z.boolean().optional(),
  terms_url: z.string().optional(),
  privacy_url: z.string().optional(),
  consent: z.object({
    email: z.boolean().optional(),
    sms: z.boolean().optional(),
    whatsapp: z.boolean().optional(),
    marketing: z.boolean().optional(),
    marketing_text: z.string().optional(),
    sms_text: z.string().optional(),
    sms_usa_only: z.boolean().optional(),
    sms_countries: z.array(z.string()).optional(),
    sms_countries_mode: z.enum(["include", "exclude"]).optional(),
    whatsapp_countries: z.array(z.string()).optional(),
    whatsapp_countries_mode: z.enum(["include", "exclude"]).optional(),
  }).catchall(z.union([z.boolean(), z.string(), z.array(z.string())])).optional(),
  show_terms: z.boolean().optional(),
  className: z.string().optional(),
  button_className: z.string().optional(),
  button_variant: z.enum(["primary", "secondary", "outline", "accent"]).optional(),
  terms_className: z.string().optional(),
});

export type LeadFormData = z.infer<typeof leadFormDataSchema>;

// Card item - used in ai_learning, mentorship
export const cardItemSchema = z.object({
  icon: z.string(),
  title: z.string(),
  description: z.string(),
});

export type CardItem = z.infer<typeof cardItemSchema>;

// Stat item - used in certificate, etc.
export const statItemSchema = z.object({
  value: z.string(),
  label: z.string(),
  description: z.string().optional(),
  benefits: z.array(z.object({ text: z.string() })).optional(),
});

export type StatItem = z.infer<typeof statItemSchema>;

// Logo item - used in whos_hiring
export const logoItemSchema = z.object({
  src: z.string(),
  alt: z.string(),
});

export type LogoItem = z.infer<typeof logoItemSchema>;

/**
 * Testimonial bank row — shared by the three testimonials listings.
 *
 * Same shape whether the row came from the `testimonials` database or from a
 * section's `hardcoded_entries`. Passthrough so layout-only extras (slide
 * country/status/achievement, carousel outcome) validate without adding DB
 * columns for them.
 */
export const testimonialBankRowSchema = z
  .object({
    student_name: z.string(),
    student_thumb: z.string().optional(),
    student_video: z.string().optional(),
    excerpt: z.string().optional(),
    full_text: z.string().optional(),
    content: z.string().optional(),
    related_features: z.array(z.string()).optional(),
    priority: z.number().optional(),
    rating: z.number().optional(),
    linkedin_url: z.string().optional(),
    role: z.string().optional(),
    company: z.string().optional(),
    featured: z.boolean().optional(),
  })
  .passthrough();

export type TestimonialBankRow = z.infer<typeof testimonialBankRowSchema>;

/** Keep in sync with shared/schema permanentFilterSchema / userFilterSchema. */
const listingPermanentFilterSchema = z.object({
  item_property_slug: z.string(),
  value: z.unknown(),
});

const listingUserFilterSchema = z.object({
  item_property_slug: z.string(),
  component_renderer: z.enum(["text-input", "dropdown", "tags"]),
  default_value: z.unknown().optional(),
  all_label: z.string().optional(),
  split_comma_values: z.boolean().optional(),
});

/** Listing query for testimonials sections — resolved server-side into `items`. */
export const testimonialsDynamicEntriesSchema = z.object({
  content_type: z.string().optional(),
  database: z.string().optional(),
  limit: z.number().optional(),
  sort: z.string().optional(),
  search: z.string().optional(),
  item_template: z.record(z.string(), z.unknown()).optional(),
  hardcoded_entries: z.array(testimonialBankRowSchema).optional(),
  permanent_filters: z.array(listingPermanentFilterSchema).optional(),
  user_filters: z.array(listingUserFilterSchema).optional(),
  ignored_entries: z.array(z.string()).optional(),
});

export type TestimonialsDynamicEntries = z.infer<typeof testimonialsDynamicEntriesSchema>;
