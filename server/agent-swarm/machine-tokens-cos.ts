/**
 * Chief of staff (skills-read Bearer) may mint eval-ingest only when missing.
 * Status never includes the raw token. Staff UI keeps rotate.
 */
import {
  machineTokenStatus,
  mintMachineToken,
} from "../agent-machine-tokens";

const MINT_WARNING =
  "Copy now — the raw token is not stored and will not be shown again. Write it into caxton-evals/.env on the shared CoS/Evaluator machine; never put it in webhooks.";

export type CosEvalIngestStatus = ReturnType<typeof machineTokenStatus>;

export type CosEvalIngestMintResult =
  | {
      ok: true;
      minted: true;
      token: string;
      kind: "eval_ingest";
      createdAt: string;
      warning: string;
      configured: true;
      envOverride: boolean;
      rotatedAt?: string;
    }
  | {
      ok: true;
      minted: false;
      configured: boolean;
      createdAt?: string;
      rotatedAt?: string;
      envOverride: boolean;
    };

export function getCosEvalIngestStatus(): CosEvalIngestStatus {
  return machineTokenStatus("eval_ingest");
}

/** Mint only when neither hash nor env override is configured. */
export function mintCosEvalIngestIfMissing(): CosEvalIngestMintResult {
  const status = machineTokenStatus("eval_ingest");
  if (status.configured) {
    return {
      ok: true,
      minted: false,
      configured: status.configured,
      createdAt: status.createdAt,
      rotatedAt: status.rotatedAt,
      envOverride: status.envOverride,
    };
  }
  const minted = mintMachineToken("eval_ingest");
  const after = machineTokenStatus("eval_ingest");
  return {
    ok: true,
    minted: true,
    token: minted.token,
    kind: "eval_ingest",
    createdAt: minted.createdAt,
    warning: MINT_WARNING,
    configured: true,
    envOverride: after.envOverride,
    rotatedAt: after.rotatedAt,
  };
}
