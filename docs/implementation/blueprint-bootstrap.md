# Post-V1 故事蓝图 Bootstrap 恢复、安全与验收

> Status: verified closeout evidence.
>
> Issue: #294. Parent: #286.
>
> Fixed base: `e774d6c4988e456fab6146fb54cebdb66e14c5bb`.
>
> Validated code head: `6fe7146606b7495ae9d20a50b060abb49e5270ff`.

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
- Migration `0084_blueprint_provider_result_cleanup.sql` removes legacy plaintext
  Provider recovery payloads, closes affected attempts/jobs/blueprints, and records an
  audit event without changing the schema catalog.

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

## Migration

- File: `packages/db/migrations/0084_blueprint_provider_result_cleanup.sql`
- Catalog change: none. The migration is data-only and filters strictly to
  `generate_blueprint` jobs.
- Behavior: strips legacy `providerResult`, marks active blueprint jobs and attempts
  failed with `RECOVERY_RESULT_PURGED`, and prevents automatic replay without an
  encrypted recovery payload.

## Evidence

Machine-readable claims are recorded in
`docs/implementation/blueprint-bootstrap-evidence.json` and are only valid when their
corresponding command result is `passed`.

Final verification:

- `pnpm check:migrations`
  Migration catalog validation and schema drift check passed at 6fe7146.
- `pnpm exec vitest run --config vitest.integration.config.mts apps/api/test/blueprint-provisioning.integration.test.ts -t "retries queue delivery|redelivers a blueprint|does not enqueue an orphan job"`
  3 queue recovery and idempotent enqueue tests passed.
- `pnpm exec vitest run --config vitest.integration.config.mts apps/worker/test/blueprint-worker.integration.test.ts -t "recovers after the worker stops"`
  All six checkpoint-stage hard-stop recovery cases passed without duplicate Provider calls.
- `pnpm exec vitest run --config vitest.integration.config.mts apps/worker/test/blueprint-worker.integration.test.ts -t "resumes from the budget checkpoint"`
  Budget pause resumed from the persisted checkpoint without repeating completed Provider calls.
- `pnpm exec vitest run --config vitest.integration.config.mts apps/api/test/blueprint-provisioning.integration.test.ts apps/api/test/tenant-rls.integration.test.ts -t "reads queued blueprints|rejects blueprint mutations|reports every tenant table|fails closed when user context is missing|does not leak transaction-local user context|isolates work blueprints"`
  Cross-tenant read, patch, budget, retry, cancel and confirm paths plus RLS coverage passed.
- `pnpm exec vitest run --config vitest.blueprint-redaction.config.mts -t "proves key|redacts key|emits only sanitized|keeps safe identifiers|forwards structured telemetry|keeps prompt canaries|fails safely when an encrypted provider result"`
  Ordinary logger, trace, event and notification canaries remained absent from persisted output.
- `pnpm typecheck`
  Workspace build and typecheck passed locally and in Production CI check.
- `pnpm test`
  135 local test files passed with 762 tests; Production CI check also passed pnpm test.
- `pnpm test:integration`
  38 integration files passed with 308 tests; Production CI check also passed the integration step.
- `pnpm test:guardrails`
  20 guardrail files passed with 162 tests and verified the final evidence binding.
- `pnpm test:e2e`
  Production CI playwright job succeeded and executed the Run Playwright step for all parity specs.
- `pnpm check:pr -- --base origin/main --head HEAD`
  PR range, commit and topology guardrails passed for e774d6c..6fe7146.
- `code-review e774d6c...HEAD`
  Final Standards and Spec review passed at 6fe7146 with zero unresolved blocking findings.
- `gh run view 46177043508 --json headSha,status,conclusion,workflowName,event,jobs`
  Production CI pull_request run 46177043508 succeeded; check and playwright jobs passed; Run Playwright step succeeded.

Code review resolved 31 findings across Standards and Spec, including recovery data
integrity, log/trace evidence, migration scope, visual-signoff hash binding, CI evidence
binding, and malformed-envelope handling. Final review had zero blocking findings.

Visual evidence:

- `artifacts/ui/golden/new-project/new-project-390.png`
- `artifacts/ui/golden/new-project/new-project-900.png`
- `artifacts/ui/golden/new-project/new-project-1180.png`
- `artifacts/ui/golden/new-project/new-project-1440.png`
- `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-390.png`
- `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-900.png`
- `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-1180.png`
- `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-1440.png`
- Candidate run: Production CI `46149704802`
- Signoff: `docs/ui/v1-prototype-signoff.md`

## Boundary

This closeout does not claim the deferred V1 10M capacity or long-horizon continuity
benchmarks. Those remain governed by ADR 0010, #102/#137 and the explicit CONT-001
deferral.
