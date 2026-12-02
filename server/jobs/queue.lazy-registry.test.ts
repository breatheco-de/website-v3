import { describe, expect, it, vi } from "vitest";

const { enqueueMock, buildMock } = vi.hoisted(() => {
  const enqueueMock = vi.fn().mockResolvedValue({ id: 1 });
  const builder: Record<string, unknown> = { enqueue: enqueueMock };
  for (const m of ["queue", "unique", "availableAt", "maxAttempts", "retryDelay", "backoffStrategy"]) {
    builder[m] = vi.fn(() => builder);
  }
  return { enqueueMock, buildMock: vi.fn(() => builder) };
});

vi.mock("sidequest", async (importOriginal) => {
  const actual = await importOriginal<typeof import("sidequest")>();
  return {
    ...actual,
    Sidequest: { ...actual.Sidequest, configure: vi.fn(async () => undefined), build: buildMock },
  };
});

// Fresh module, nothing registered: in production jobs load from dist/sidequest.jobs.js, a separate
// esbuild bundle with its own copy of queue.ts whose registry registerAllJobs() never filled.
import { enqueueJob } from "./queue";
import { IndexNowSubmitJob } from "./definitions/indexnow-submit";

describe("enqueueJob from a context that never called registerAllJobs", () => {
  it("loads the registry and queues the job", async () => {
    await expect(enqueueJob("indexnow_submit", { site: "site_4geeks-com", contentRoot: "/x" })).resolves.toEqual({
      queued: true,
    });
    expect(buildMock).toHaveBeenCalledWith(IndexNowSubmitJob);
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it("still refuses an unknown job type", async () => {
    await expect(enqueueJob("no_such_job", {})).resolves.toEqual({ queued: false });
  });
});
