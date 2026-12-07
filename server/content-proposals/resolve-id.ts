/**
 * Short proposal id resolution for staff share links.
 * Full UUID stays the canonical identity; prefixes open only when unique.
 */

export const PROPOSAL_ID_PREFIX_MIN = 8;

const FULL_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Hex + optional hyphens, at least the first UUID segment length. */
const PREFIX_RE = /^[0-9a-f][0-9a-f-]{6,34}$/i;

export type ProposalIdPrefixMatch = {
  id: string;
  title: string;
  status: string;
  kind: string;
};

export type ProposalIdResolveFound = {
  status: "found";
  id: string;
  via: "exact" | "prefix";
};

export type ProposalIdResolveAmbiguous = {
  status: "ambiguous";
  prefix: string;
  matches: ProposalIdPrefixMatch[];
};

export type ProposalIdResolveNotFound = { status: "not_found" };

export type ProposalIdResolveResult =
  | ProposalIdResolveFound
  | ProposalIdResolveAmbiguous
  | ProposalIdResolveNotFound;

export function normalizeProposalIdQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isFullProposalUuid(id: string): boolean {
  return FULL_UUID_RE.test(id);
}

/** Whether a missing exact id may be treated as a unique prefix lookup. */
export function canPrefixResolveProposalId(id: string): boolean {
  if (id.length < PROPOSAL_ID_PREFIX_MIN) return false;
  if (isFullProposalUuid(id)) return false;
  return PREFIX_RE.test(id);
}

export function escapeProposalIdLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}
