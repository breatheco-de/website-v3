/**
 * Diagnose a missing draft/variant file at write time so saves can return a
 * staff-friendly message instead of a raw "file not found" path.
 */

import fs from "fs";
import {
  codeForMissingVariant,
  staffMessageForMissingVariant,
  type MissingVariantCode,
} from "@shared/missing-variant";
import { getEntryContentDir, hasLiveLocaleFile } from "../draft-entry";
import { isTemplateVersioningSlug } from "../shared-layout-entry";

export type MissingVariantDiagnosis = {
  code: MissingVariantCode;
  error: string;
  liveExists: boolean;
  details: {
    variant: string;
    locale: string;
    live_exists: boolean;
  };
};

export function diagnoseMissingVariant(opts: {
  contentType: string;
  slug: string;
  locale: string;
  variant: string;
  contentRoot?: string;
}): MissingVariantDiagnosis {
  const dir = getEntryContentDir(opts.contentType, opts.slug, opts.contentRoot);
  const templateMode = isTemplateVersioningSlug(opts.slug);
  const liveExists =
    fs.existsSync(dir) && hasLiveLocaleFile(dir, opts.locale, templateMode);
  return {
    code: codeForMissingVariant(liveExists),
    error: staffMessageForMissingVariant(liveExists),
    liveExists,
    details: {
      variant: opts.variant,
      locale: opts.locale,
      live_exists: liveExists,
    },
  };
}
