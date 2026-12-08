/**
 * Soft-read legacy form-shaped blog `call_to_action` into promotion CTA props.
 * New promotion-shaped values (cta_buttons with urls) pass through.
 */

export type PromotionCtaButton = {
  text: string;
  url: string;
  variant?: string;
  button_variant?: string;
};

export type PromotionCtaView = {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  cta_buttons: PromotionCtaButton[];
  /** True when buttons were derived from a legacy form-shaped CTA. */
  soft_read?: boolean;
};

function nonEmptyString(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t || undefined;
}

function hasPromotionButtons(raw: Record<string, unknown>): boolean {
  const buttons = raw.cta_buttons;
  if (!Array.isArray(buttons) || buttons.length === 0) return false;
  return buttons.some((b) => {
    if (!b || typeof b !== "object" || Array.isArray(b)) return false;
    const o = b as Record<string, unknown>;
    return !!nonEmptyString(o.url) && !!nonEmptyString(o.text);
  });
}

/**
 * Locale-aware fallback destinations when soft-reading form CTAs.
 * Order: success.url → career-programs/{program} → apply → program-comparison.
 */
export function softReadPromotionUrl(
  raw: Record<string, unknown>,
  locale: string,
): string | undefined {
  const loc = locale === "es" ? "es" : "en";
  const success = raw.success;
  if (success && typeof success === "object" && !Array.isArray(success)) {
    const url = nonEmptyString((success as Record<string, unknown>).url);
    if (url) return url;
  }

  const program = nonEmptyString(raw.program);
  if (program) {
    return loc === "es"
      ? `/es/programas-de-carrera/${program}`
      : `/en/career-programs/${program}`;
  }

  const conversion = nonEmptyString(raw.conversion_name);
  if (conversion === "student_application") {
    return loc === "es" ? "/es/aplica" : "/en/apply";
  }

  return loc === "es" ? "/es/comparar-programas" : "/en/program-comparison";
}

/**
 * Normalize entry.call_to_action (or bound section props) for promotion banners.
 */
export function normalizeCallToActionForPromotion(
  raw: unknown,
  locale: string,
): PromotionCtaView | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const title = nonEmptyString(obj.title);
  const subtitle = nonEmptyString(obj.subtitle);
  const eyebrow = nonEmptyString(obj.eyebrow);

  if (hasPromotionButtons(obj)) {
    const cta_buttons = (obj.cta_buttons as unknown[])
      .map((b) => {
        if (!b || typeof b !== "object" || Array.isArray(b)) return null;
        const o = b as Record<string, unknown>;
        const text = nonEmptyString(o.text);
        const url = nonEmptyString(o.url);
        if (!text || !url) return null;
        const out: PromotionCtaButton = { text, url };
        const variant = nonEmptyString(o.variant) ?? nonEmptyString(o.button_variant);
        if (variant) {
          out.variant = variant;
          out.button_variant = variant;
        }
        return out;
      })
      .filter((b): b is PromotionCtaButton => !!b);
    if (cta_buttons.length === 0 && !title && !subtitle) return null;
    return { eyebrow, title, subtitle, cta_buttons };
  }

  // Legacy form shape — derive a single button only when form-ish fields exist.
  // Empty objects must stay empty (no default program-comparison URL).
  const hasFormSignal = !!(
    nonEmptyString(obj.conversion_name) ||
    nonEmptyString(obj.program) ||
    nonEmptyString(obj.submit_label) ||
    (obj.success &&
      typeof obj.success === "object" &&
      !Array.isArray(obj.success) &&
      nonEmptyString((obj.success as Record<string, unknown>).url)) ||
    title ||
    subtitle
  );
  if (!hasFormSignal) return null;

  const url = softReadPromotionUrl(obj, locale);
  const label =
    nonEmptyString(obj.submit_label) ||
    (locale === "es" ? "Más información" : "Learn more");

  if (!title && !subtitle && !url) return null;

  const cta_buttons: PromotionCtaButton[] = url
    ? [{ text: label, url, variant: "primary", button_variant: "primary" }]
    : [];

  return {
    eyebrow,
    title,
    subtitle,
    cta_buttons,
    soft_read: true,
  };
}

/** True when a promotion view has nothing meaningful to show. */
export function isEmptyPromotionView(view: PromotionCtaView | null | undefined): boolean {
  if (!view) return true;
  const hasTitle = !!view.title?.trim();
  const hasButtons = (view.cta_buttons?.length ?? 0) > 0;
  return !hasTitle && !hasButtons;
}
