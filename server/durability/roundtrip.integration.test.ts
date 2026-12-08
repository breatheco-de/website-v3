/**
 * Prove Backup open work to cloud round-trips without a real GCS bucket:
 * local write → encrypted blob store → wipe local DB → hydrate → data returns.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSiteSqliteCacheForTests, getSiteSqlite } from "../db";
import { ensurePipelineDb, resetPipelineDbCache } from "../pipeline-db/runner";
import { exportAllProposals, type ProposalRecord } from "../content-proposals/service";
import { durabilityLeadsHotKey, durabilityProposalsHotKey } from "@shared/gcsKeys";
import { LEAD_OUTBOX_KEY_ENV } from "../ads/lead-outbox-crypto";

const gcsMemory = new Map<string, string>();

vi.mock("../encrypted-blob-store", () => ({
  isEncryptedGcsAvailable: () => true,
  encryptedGcsWriteKey: async (key: string, plaintext: string) => {
    gcsMemory.set(key, plaintext);
  },
  encryptedGcsReadKey: async (key: string) => gcsMemory.get(key) ?? null,
  encryptedGcsListPrefix: async (prefix: string) =>
    Array.from(gcsMemory.keys()).filter((k) => k.startsWith(prefix)),
  encryptedGcsWrite: async () => {},
  encryptedGcsRead: async () => null,
  scheduleEncryptedGcsWrite: () => {},
  writeLocalJson: () => {},
  readLocalJson: () => null,
}));

vi.mock("../gcs", () => ({
  gcs: {
    debouncedUpload: () => {},
    upload: async () => {},
    available: true,
  },
}));

const SITE = `site_durability_rt_${process.pid}`;
const LEAD_KEY = "a".repeat(64);

function siteDir(): string {
  return path.join("data", SITE.replace(/\//g, "-"));
}

function rmSite(): void {
  const dir = siteDir();
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

function sampleProposal(overrides: Partial<ProposalRecord> = {}): ProposalRecord {
  return {
    id: "prop-survive-1",
    site: SITE,
    fingerprint: "fp-survive",
    status: "open",
    kind: "edits",
    category: "content.field",
    title: "Survive redeploy probe",
    summary: "B".repeat(80),
    rationale: null,
    documentation: {},
    related_issue_ids: [],
    proposer_username: "tester",
    proposer_actor: { type: "ui" },
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_100_000,
    claim: null,
    tags: [],
    search_text: "survive",
    created_agent_session_id: null,
    promote_on_apply: false,
    review_mode: "soft",
    open_blocker_count: 0,
    no_auto_retry: false,
    escalated: false,
    escalated_at: null,
    escalated_by: null,
    escalated_note: null,
    close_reason: null,
    close_note: null,
    closed_by: null,
    closed_at: null,
    related_entries: [],
    review_situations: [],
    review_context_snapshot: null,
    decision_debug: null,
    supersedes_proposal_id: null,
    replaced_by_proposal_id: null,
    accepted_entry: null,
    implements_proposal_id: null,
    idea_funnel: null,
    author_content_at: null,
    reviewer_action_at: null,
    reviewer_action_by: null,
    reviewer_action_by_actor: {},
    outcome_review: null,
    outcome_review_note: null,
    outcome_review_expected: null,
    outcome_review_at: null,
    outcome_review_by: null,
    outcome_review_history: [],
    outcome_lesson_captured_at: null,
    outcome_lesson_captured_by: null,
    outcome_lesson_note: null,
    system_version: null,
    co_authors: [],
    all_or_nothing: false,
    reverts_proposal_id: null,
    stale_since: null,
    stale_flagged_at: null,
    idea_seo_target: null,
    seo_target_override: null,
    blocked_flagged_at: null,
    applies_after_proposal_id: null,
    dependent_overdue_flagged_at: null,
    url_slug_override: null,
    review_requested_at: null,
    entries: [
      {
        id: 1,
        proposal_id: "prop-survive-1",
        entry_key: "blog/hello",
        contentType: "blog",
        slug: "hello",
        locale: "en",
        variant: null,
        variant_fingerprint: null,
        status: "pending",
        ops: [{ field_path: "meta.title", value: "Hi" }],
        baseline_context: { values: {} },
        last_error: null,
        applied_at: null,
        applied_by: null,
        created_draft: false,
        published_diff: null,
        pre_apply_snapshot: null,
      },
    ],
    blockers: [],
    ...overrides,
  } as ProposalRecord;
}

async function enableSurvive(): Promise<void> {
  const { _resetDurabilityConfigForTests, setSurviveRedeploys } = await import("./config");
  _resetDurabilityConfigForTests();
  setSurviveRedeploys(true);
}

describe("Backup open work to cloud round-trip (fake GCS)", () => {
  beforeEach(async () => {
    gcsMemory.clear();
    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    fs.mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
    const { _resetDurabilityConfigForTests } = await import("./config");
    const { _resetDurabilityReadyForTests } = await import("./ready");
    const { _resetDurabilityUploadForTests } = await import("./upload-retry");
    _resetDurabilityConfigForTests();
    _resetDurabilityReadyForTests();
    _resetDurabilityUploadForTests();
    ensurePipelineDb(SITE, { skipBackup: true });
    process.env[LEAD_OUTBOX_KEY_ENV] = LEAD_KEY;
  });

  afterEach(async () => {
    const { _resetDurabilityUploadForTests } = await import("./upload-retry");
    const { _resetDurabilityConfigForTests } = await import("./config");
    const { _resetDurabilityReadyForTests } = await import("./ready");
    _resetDurabilityUploadForTests();
    _resetDurabilityConfigForTests();
    _resetDurabilityReadyForTests();
    const cfgPath = path.join(process.cwd(), "data", "durability-config.json");
    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);
    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    delete process.env[LEAD_OUTBOX_KEY_ENV];
    gcsMemory.clear();
    vi.useRealTimers();
  });

  it("restores an open proposal after local DB wipe (seeded hot blob)", async () => {
    await enableSurvive();
    const { insertProposalRecords } = await import("./proposal-import");
    const { hydrateProposalsFromGcs } = await import("./proposals");

    insertProposalRecords(SITE, [sampleProposal()], { skipExisting: false, markRestored: false });
    expect(exportAllProposals(SITE).map((p) => p.id)).toEqual(["prop-survive-1"]);

    // Simulate prior successful cloud backup of the hot set
    gcsMemory.set(
      durabilityProposalsHotKey(SITE),
      JSON.stringify({
        version: 1,
        site: SITE,
        exported_at: Date.now(),
        proposals: exportAllProposals(SITE),
      }),
    );

    // Ephemeral wipe
    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    ensurePipelineDb(SITE, { skipBackup: true });
    expect(exportAllProposals(SITE)).toHaveLength(0);

    await hydrateProposalsFromGcs(SITE);

    const restored = exportAllProposals(SITE);
    expect(restored).toHaveLength(1);
    expect(restored[0].id).toBe("prop-survive-1");
    expect(restored[0].title).toBe("Survive redeploy probe");
    expect(restored[0].entries).toHaveLength(1);
  });

  it("flushes hot blob via upload scheduler then hydrates after wipe", async () => {
    vi.useFakeTimers();
    await enableSurvive();
    const { insertProposalRecords } = await import("./proposal-import");
    const { scheduleProposalsHotFlush, hydrateProposalsFromGcs } = await import("./proposals");

    insertProposalRecords(SITE, [sampleProposal({ id: "prop-flush-2", title: "Flush path" })], {
      skipExisting: false,
      markRestored: false,
    });

    scheduleProposalsHotFlush(SITE);
    await vi.advanceTimersByTimeAsync(2_500);
    expect(gcsMemory.has(durabilityProposalsHotKey(SITE))).toBe(true);
    const stored = JSON.parse(gcsMemory.get(durabilityProposalsHotKey(SITE))!);
    expect(stored.proposals.some((p: { id: string }) => p.id === "prop-flush-2")).toBe(true);

    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    ensurePipelineDb(SITE, { skipBackup: true });
    expect(exportAllProposals(SITE)).toHaveLength(0);

    await hydrateProposalsFromGcs(SITE);
    expect(exportAllProposals(SITE).map((p) => p.id)).toEqual(["prop-flush-2"]);
  });

  it("skips existing ids on cold month restore and marks browse-only", async () => {
    await enableSurvive();
    const { insertProposalRecords, isProposalRestoredFromArchive } = await import("./proposal-import");
    const { restoreProposalHistoryMonth } = await import("./proposals");

    const closed: ProposalRecord = sampleProposal({
      id: "prop-old-1",
      status: "finished",
      closed_at: 1_600_000_000_000,
      updated_at: 1_600_000_000_000,
      title: "Archived finished",
    });
    gcsMemory.set(
      `durability/proposals/${SITE}/archive-2020-09.enc`,
      JSON.stringify({ version: 1, site: SITE, year_month: "2020-09", proposals: [closed] }),
    );

    // Local already has same id (hot conflict)
    insertProposalRecords(SITE, [sampleProposal({ id: "prop-old-1", title: "Local wins" })], {
      skipExisting: false,
      markRestored: false,
    });

    const skipResult = await restoreProposalHistoryMonth(SITE, "2020-09", { confirm: true });
    expect(skipResult.skipped).toBe(1);
    expect(skipResult.imported).toBe(0);
    expect(exportAllProposals(SITE)[0].title).toBe("Local wins");

    // Wipe local, restore again → imported + restored_from_archive
    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    ensurePipelineDb(SITE, { skipBackup: true });

    const imported = await restoreProposalHistoryMonth(SITE, "2020-09", { confirm: true });
    expect(imported.imported).toBe(1);
    expect(isProposalRestoredFromArchive(SITE, "prop-old-1")).toBe(true);
  });

  it("restores undelivered lead outbox and clears leases after wipe", async () => {
    await enableSurvive();
    const { hydrateLeadsFromGcs, buildLeadsHotSnapshot } = await import("./leads");
    const db = getSiteSqlite(SITE);
    const now = Date.now();

    db.prepare(
      `INSERT INTO lead_submissions (submission_id, created_at, form, is_test) VALUES (?, ?, ?, 0)`,
    ).run("lead-survive-1", now, "contact");

    db.prepare(
      `INSERT INTO lead_outbox (
        submission_id, status, payload_enc, webhook_source, url_host, method,
        attempts, cycle_attempts, next_attempt_at, lease_until, form, is_test,
        pulled_from_production, created_at, updated_at
      ) VALUES (?, 'retrying', ?, 'settings', 'crm.example', 'POST', 1, 1, ?, ?, 'contact', 0, 0, ?, ?)`,
    ).run("lead-survive-1", "enc-payload-probe", now + 60_000, now + 120_000, now, now);

    const snap = buildLeadsHotSnapshot(SITE);
    expect(snap.outbox).toHaveLength(1);
    gcsMemory.set(durabilityLeadsHotKey(SITE), JSON.stringify(snap));

    resetPipelineDbCache();
    clearSiteSqliteCacheForTests();
    rmSite();
    ensurePipelineDb(SITE, { skipBackup: true });

    await hydrateLeadsFromGcs(SITE);

    const row = getSiteSqlite(SITE)
      .prepare(`SELECT submission_id, status, payload_enc, lease_until FROM lead_outbox WHERE submission_id = ?`)
      .get("lead-survive-1") as {
      submission_id: string;
      status: string;
      payload_enc: string;
      lease_until: number | null;
    };
    expect(row.submission_id).toBe("lead-survive-1");
    expect(row.status).toBe("retrying");
    expect(row.payload_enc).toBe("enc-payload-probe");
    expect(row.lease_until).toBeNull();
  });

  it("refuses restore without confirm", async () => {
    await enableSurvive();
    const { restoreProposalHistoryMonth } = await import("./proposals");
    await expect(restoreProposalHistoryMonth(SITE, "2020-01", { confirm: false })).rejects.toThrow(
      /confirm_restore_proposal_history/i,
    );
  });
});
