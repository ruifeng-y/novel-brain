# Post-V1 故事蓝图 Bootstrap 恢复、安全与验收

> Status: implementation candidate, pending final verification.
>
> Issue: #294. Parent: #286.
>
> Fixed base: `e774d6c4988e456fab6146fb54cebdb66e14c5bb`.

## Delivered

- Blueprint queue delivery is recoverable from the persisted queued state when the
  initial enqueue is rejected or BullMQ accepts and then loses the job.
- The Worker resumes from the latest committed checkpoint after interruption following
  `prepare`, `story_bible`, `core_settings`, `outline`, `validate` or `await_review`.
- Completed Provider steps are reused after recovery; only incomplete Provider steps
  execute again.
- A budget pause resumes from the persisted checkpoint without repeating completed
  Provider calls.
- Blueprint read, draft patch, budget, retry, cancel and confirm are tenant-scoped.
- Persisted job traces, events and notifications contain identifiers, hashes, counts,
  costs and author-facing status text, not Provider keys, prompts, prose or private
  context.
- Controlled Linux/Chromium Goldens and author signoff cover `new-project` and
  `work-overview` at 390 / 900 / 1180 / 1440.

## Recovery Contract

Postgres remains authoritative for job status, checkpoints, step attempts, costs,
candidates and the confirmation state machine. Redis/BullMQ only delivers work.

The fixed generation sequence is:

```text
prepare
  -> story_bible
  -> core_settings
  -> outline
  -> validate
  -> await_review
```

The Provider result is encrypted and persisted immediately after the call. A separate
transaction then commits the checkpoint, step attempt, cost and candidate state. If the
Worker dies between those writes, re-delivery decrypts and reuses the persisted result
instead of calling the Provider again. Corrupt recovery data fails safely without charging
the Provider again.

## Security and Isolation

- Every blueprint API path resolves tenant scope before reading or mutating state.
- Cross-tenant read, patch, budget, retry, cancel and confirm requests return
  `FORBIDDEN_TENANT_ACCESS`.
- `work_blueprints` has RLS coverage in the tenant boundary test suite.
- Operational trace fields retain source hashes, model identifiers, pricing versions,
  counts, token usage, costs and safe error codes. They do not retain prompt text,
  Provider keys, manuscript prose or private context packs.
- Blueprint notifications use author-facing titles, messages and routes only.

## Evidence

Machine-readable claims are recorded in
`docs/implementation/blueprint-bootstrap-evidence.json` and are only valid when their
corresponding command result is `passed`.

Pending final evidence:

- Typecheck, unit, integration, guardrails, PR range and migration checks.
- Focused `blueprint`, `new-project` and `work-overview` Playwright acceptance.
- Standards and Spec review against the fixed base.
- Final implementation head and PR CI run.

Visual evidence:

- `artifacts/ui/golden/new-project/new-project-{390,900,1180,1440}.png`
- `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-{390,900,1180,1440}.png`
- Candidate run: Production CI `46149704802`
- Signoff: `docs/ui/v1-prototype-signoff.md`

## Boundary

This closeout does not claim the deferred V1 10M capacity or long-horizon continuity
benchmarks. Those remain governed by ADR 0010, #102/#137 and the explicit CONT-001
deferral.
