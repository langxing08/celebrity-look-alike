// Server-only trial_task settlement — the production measurement policy.
//
// One trial_task row per logical job is written by the Worker itself, at a
// final server-verified task settlement, into the existing shipsite_events
// table. The id is deterministic — "evs_" plus the first 16 lowercase hex
// characters of the SHA-256 of the UTF-8 JSON array
// ["trial_task", projectId, stableJobId] — and the insert is INSERT OR
// IGNORE, so a retried or replayed settlement of the same job can never
// produce a second row.
//
// Measurement rules kept here:
// - Fixed project only: rows are written when the Worker's SHIPSITE_PROJECT_ID
//   is exactly "prj_b6091418-915" (this site's own var, declared in
//   wrangler.toml) and for no other project.
// - access is "free" or "paid", taken from the actual entitlement reserved
//   for the job (packs included) by the settlement point that calls this —
//   never inferred from a lane, a page claim, a price or a current plan.
// - outcome is "ok" only when the job delivered a usable result, "error"
//   otherwise.
// - cost_micros is the actual total cost in USD millionths, retries included,
//   when the settlement point measured one; null when unknown.
// - allowance is the free limit per 30 days, or null when unlimited or
//   unknown.
// - hit is 1 exactly once per account reaching the free limit, else 0.
// - covered_from is an ISO timestamp only when measurement has been
//   continuous and complete under this policy since that moment, else null.
// Unknown values are stored as null, never guessed.
//
// This site's product task (the celebrity match) runs entirely in the
// visitor's browser and completes nowhere on the server: there is no
// trustworthy server-side settlement for it, so no trial_task row may be
// written from the page kit's browser-reported completion events. That is
// why nothing on the site calls this module yet — the module exists so a
// genuine server settlement point (if one is ever added) writes correct
// rows, and so the id scheme stays exactly the platform's.
//
// Browser rejection: "trial_task" is a worker-only event name. The page
// kit's POST /api/_site/events sink (backend/forms.mjs, WORKER_ONLY_EVENTS)
// refuses it with 400, so a browser can never synthesise a trial_task row.
import { createHash } from "node:crypto";

export const TRIAL_PROJECT_ID = "prj_b6091418-915";
export const TRIAL_TASK_EVENT = "trial_task";

/** evs_ + first 16 lowercase hex chars of SHA-256(["trial_task", projectId, stableJobId]) UTF-8. */
export function trialTaskEventId(projectId, stableJobId) {
  const digest = createHash("sha256")
    .update(JSON.stringify([TRIAL_TASK_EVENT, projectId, stableJobId]), "utf8")
    .digest("hex");
  return `evs_${digest.slice(0, 16)}`;
}

const STABLE_JOB_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/**
 * Write one trial_task row for a settled logical job. Server-only: call it
 * from Worker code that has just verified a settlement server-side — never
 * from a browser-supplied payload.
 *
 * Returns { written: true, id } on a first write, { written: false,
 * replayed: true, id } when the job was already settled (INSERT OR IGNORE
 * kept the single row), or { written: false, reason } when the call did not
 * meet the policy (wrong project, unknown job id, unproven access/outcome,
 * no store) and nothing was written.
 */
export async function recordTrialTask(env, job) {
  const projectId = env?.SHIPSITE_PROJECT_ID;
  if (projectId !== TRIAL_PROJECT_ID) return { written: false, reason: "project" };
  const db = env?.DB;
  if (!db) return { written: false, reason: "store" };
  const stableJobId = typeof job?.stableJobId === "string" ? job.stableJobId.trim() : "";
  if (!STABLE_JOB_ID.test(stableJobId)) return { written: false, reason: "job_id" };
  // access and outcome must be proven by the settlement point, never guessed.
  const access = job?.access;
  if (access !== "free" && access !== "paid") return { written: false, reason: "access" };
  const outcome = job?.outcome;
  if (outcome !== "ok" && outcome !== "error") return { written: false, reason: "outcome" };
  const finite = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
  const props = {
    access,
    outcome,
    cost_micros: finite(job?.costMicros),
    allowance: finite(job?.allowance),
    hit: job?.hit === 1 || job?.hit === true ? 1 : 0,
    covered_from: typeof job?.coveredFrom === "string" && ISO_TS.test(job.coveredFrom) ? job.coveredFrom : null,
  };
  const id = trialTaskEventId(projectId, stableJobId);
  const result = await db
    .prepare(
      "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .bind(id, TRIAL_TASK_EVENT, "/", JSON.stringify(props), new Date().toISOString(), null)
    .run();
  const written = (result?.meta?.changes ?? 0) > 0;
  return written ? { written, id } : { written, id, replayed: true };
}
