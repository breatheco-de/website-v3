/**
 * When a draft/variant YAML is missing at save time — usually published or discarded
 * while someone still had the editor open.
 */

export const DRAFT_ALREADY_LIVE_CODE = "draft_already_live";
export const DRAFT_MISSING_CODE = "draft_missing";

/** Staff-facing: variant gone and this locale is live (published or discarded after a prior live). */
export const DRAFT_ALREADY_LIVE_STAFF_MESSAGE =
  "This draft is no longer available — it was published or discarded while you were editing. Your changes were not saved. Open the live page (without the draft in the URL) to continue.";

/** Staff-facing: variant gone and this locale is not live. */
export const DRAFT_MISSING_STAFF_MESSAGE =
  "This draft no longer exists — it may have been deleted. Your changes were not saved.";

export type MissingVariantCode =
  | typeof DRAFT_ALREADY_LIVE_CODE
  | typeof DRAFT_MISSING_CODE;

export function staffMessageForMissingVariant(liveExists: boolean): string {
  return liveExists ? DRAFT_ALREADY_LIVE_STAFF_MESSAGE : DRAFT_MISSING_STAFF_MESSAGE;
}

export function codeForMissingVariant(liveExists: boolean): MissingVariantCode {
  return liveExists ? DRAFT_ALREADY_LIVE_CODE : DRAFT_MISSING_CODE;
}
