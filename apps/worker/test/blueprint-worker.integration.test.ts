import { readFileSync } from "node:fs";

import { createDatabasePool, runMigrations } from "@novel-brain/db";
import {
  AiProviderError,
  FakeAiProvider,
  encryptSensitiveValue,
  type AiGateway,
  type GenerationRequest,
} from "@novel-brain/ai";
import { BLUEPRINT_JOB_STEPS, type GenerateBlueprintJob } from "@novel-brain/contracts";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { BlueprintJobProcessor } from "../src/blueprints/blueprint.processor";
import { WorkerBlueprintRepository } from "../src/blueprints/blueprint.repository";

const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://novelbrain:novelbrain@localhost:5432/novelbrain_test";

describe("blueprint worker persistence", () => {
  let pool: ReturnType<typeof createDatabasePool>;
  let repository: WorkerBlueprintRepository;
  const originalEncryptionKey = process.env.MODEL_CONFIG_ENCRYPTION_KEY;
  const originalAllowInsecureLocalKey = process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY;

  beforeAll(async () => {
    await ensureDatabaseExists(databaseUrl);
    process.env.DATABASE_URL = databaseUrl;
    process.env.MODEL_CONFIG_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
    process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY = "true";
    await runMigrations(databaseUrl);
    pool = createDatabasePool(databaseUrl);
    repository = new WorkerBlueprintRepository();
  });

  afterAll(async () => {
    await repository?.onModuleDestroy();
    await pool?.end();
    restoreEnvironmentVariable("MODEL_CONFIG_ENCRYPTION_KEY", originalEncryptionKey);
    restoreEnvironmentVariable("ALLOW_INSECURE_LOCAL_MODEL_KEY", originalAllowInsecureLocalKey);
  });

  it("persists candidates, checkpoints and ready notification without prose", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const processor = new BlueprintJobProcessor(repository, new FakeAiProvider());

    await processor.process(seeded.payload);

    const blueprint = await pool.query<{
      status: string;
      progress: number;
      current_step: string;
      story_bible_draft: { cards: unknown[] };
      core_settings_draft: unknown[];
      outline_draft: { nodes: unknown[]; sceneCards: unknown[] };
      cost: { totalTokens: number };
    }>(
      `SELECT status, progress, current_step, story_bible_draft, core_settings_draft,
              outline_draft, cost
         FROM work_blueprints
        WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(blueprint.rows[0]).toMatchObject({
      status: "waiting_review",
      progress: 100,
      current_step: "await_review",
    });
    expect(blueprint.rows[0]?.story_bible_draft.cards).toHaveLength(9);
    expect(blueprint.rows[0]?.core_settings_draft.length).toBeGreaterThanOrEqual(7);
    expect(blueprint.rows[0]?.outline_draft.nodes.length).toBeGreaterThan(1);
    expect(blueprint.rows[0]?.outline_draft.sceneCards).toHaveLength(24);
    expect(blueprint.rows[0]?.cost.totalTokens).toBeGreaterThan(0);

    const steps = await pool.query<{ step_key: string; status: string }>(
      `SELECT step_key, status
         FROM job_steps
        WHERE job_id = $1
        ORDER BY created_at, step_key`,
      [seeded.jobId],
    );
    expect(steps.rows).toHaveLength(6);
    expect(steps.rows.every((step) => step.status === "succeeded")).toBe(true);

    const checkpoints = await pool.query<{ revision: number; step_key: string }>(
      `SELECT revision, step_key
         FROM job_checkpoints
        WHERE job_id = $1
        ORDER BY revision`,
      [seeded.jobId],
    );
    expect(checkpoints.rows.map((checkpoint) => checkpoint.revision)).toEqual([1, 2, 3, 4, 5, 6]);

    const attempts = await pool.query<{
      step_key: string;
      status: string;
      checkpoint_revision: number;
      cost: { totalTokens: number };
    }>(
      `SELECT step_key, status, checkpoint_revision, cost
         FROM job_step_attempts
        WHERE job_id = $1
        ORDER BY step_key`,
      [seeded.jobId],
    );
    expect(attempts.rows).toHaveLength(6);
    expect(attempts.rows.every((attempt) => attempt.status === "succeeded")).toBe(true);
    expect(attempts.rows.every((attempt) => attempt.checkpoint_revision > 0)).toBe(true);
    expect(
      attempts.rows
        .filter((attempt) => ["story_bible", "core_settings", "outline"].includes(attempt.step_key))
        .every((attempt) => attempt.cost.totalTokens > 0),
    ).toBe(true);

    const reservations = await pool.query<{
      idempotency_key: string;
      status: string;
      settled_tokens: number;
      settled_cost_cny: number;
    }>(
      `SELECT idempotency_key, status, settled_tokens, settled_cost_cny
         FROM cost_reservations
        WHERE job_id = $1
        ORDER BY idempotency_key`,
      [seeded.jobId],
    );
    expect(reservations.rows).toHaveLength(3);
    expect(reservations.rows.every((reservation) => reservation.status === "settled")).toBe(true);
    expect(reservations.rows.every((reservation) => reservation.settled_tokens > 0)).toBe(true);
    expect(reservations.rows.every((reservation) => reservation.settled_cost_cny > 0)).toBe(true);

    const events = await pool.query<{ event_type: string }>(
      `SELECT event_type FROM job_events WHERE job_id = $1 ORDER BY sequence`,
      [seeded.jobId],
    );
    expect(
      events.rows.filter((event) => event.event_type === "blueprint.step.succeeded"),
    ).toHaveLength(6);

    const notification = await pool.query<{
      type: string;
      payload: { title: string; message: string; href: string };
      dedupe_key: string;
    }>(
      `SELECT type, payload, dedupe_key
         FROM notifications
        WHERE user_id = $1
        ORDER BY created_at DESC`,
      [seeded.userId],
    );
    expect(notification.rows).toHaveLength(1);
    expect(notification.rows[0]).toMatchObject({
      type: "blueprint_ready",
      payload: {
        title: "故事蓝图已生成",
        message: "故事圣经、核心设定和初始大纲已准备好，请逐项审阅。",
        href: `/workspace/${seeded.workId}/blueprint`,
      },
      dedupe_key: `blueprint:${seeded.jobId}:ready:6`,
    });

    const prose = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM chapter_versions
        WHERE work_id = $1`,
      [seeded.workId],
    );
    expect(prose.rows[0]?.count).toBe(0);
  });

  it("waits for model configuration without creating candidates", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    await pool.query(`UPDATE jobs SET model_config_id = NULL WHERE id = $1`, [seeded.jobId]);
    const provider = new FailIfCalledGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    const blueprint = await pool.query<{
      status: string;
      story_bible_draft: unknown;
      core_settings_draft: unknown[];
    }>(
      `SELECT status, story_bible_draft, core_settings_draft
         FROM work_blueprints WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(blueprint.rows[0]).toMatchObject({
      status: "waiting_model_config",
      story_bible_draft: null,
      core_settings_draft: [],
    });
    expect(provider.calls).toBe(0);
    await expectNotification(
      pool,
      seeded.userId,
      "blueprint_waiting_model_config",
      `blueprint:${seeded.jobId}:waiting_model_config:0`,
      {
        title: "故事蓝图正在等待模型配置",
        message: "配置可用的规划模型后，可从当前检查点继续。",
        href: "/workspace/settings/account",
      },
    );
  });

  it("does not resurrect a job cancelled after the worker loaded it", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const loaded = await repository.loadJob(seeded.payload);
    expect(loaded).toBeDefined();
    await pool.query(`UPDATE jobs SET status = 'cancelled' WHERE id = $1`, [seeded.jobId]);
    await pool.query(`UPDATE work_blueprints SET status = 'cancelled' WHERE id = $1`, [
      seeded.blueprintId,
    ]);

    const checkpoint = await repository.begin(seeded.payload, loaded!);

    expect(checkpoint).toBeUndefined();
    const statuses = await pool.query<{ job_status: string; blueprint_status: string }>(
      `SELECT j.status AS job_status, wb.status AS blueprint_status
         FROM jobs AS j
         INNER JOIN work_blueprints AS wb ON wb.job_id = j.id
        WHERE j.id = $1`,
      [seeded.jobId],
    );
    expect(statuses.rows[0]).toEqual({
      job_status: "cancelled",
      blueprint_status: "cancelled",
    });
  });

  it("loads the configured price for the selected model", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    process.env.BLUEPRINT_MODEL_RATES_JSON = JSON.stringify({
      "deepseek-chat": 0.000003,
    });
    process.env.BLUEPRINT_MODEL_CONTEXT_WINDOWS_JSON = JSON.stringify({
      "deepseek-chat": 64_000,
    });
    try {
      const loaded = await repository.loadJob(seeded.payload);
      expect(loaded?.modelConfig?.ratePerTokenCny).toBe(0.000003);
      expect(loaded?.modelConfig?.contextWindowTokens).toBe(64_000);
    } finally {
      delete process.env.BLUEPRINT_MODEL_RATES_JSON;
      delete process.env.BLUEPRINT_MODEL_CONTEXT_WINDOWS_JSON;
    }
  });

  it("honors optional genre-pack fields from the persisted field schema", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const pack = await pool.query<{ id: string; fields: unknown; field_schema: unknown }>(
      `SELECT gp.id, gp.fields, gp.field_schema
         FROM works AS w
         INNER JOIN genre_packs AS gp ON gp.id = w.template_pack_id
        WHERE w.id = $1`,
      [seeded.workId],
    );
    const packId = pack.rows[0]!.id;
    try {
      await pool.query(
        `UPDATE genre_packs
            SET fields = '{"genre":"仙侠","world":"修真世界","tone":"冷峻"}'::jsonb,
                field_schema = '[
                  {"key":"genre","label":"题材","type":"text","required":true,"options":[]},
                  {"key":"world","label":"世界","type":"text","required":true,"options":[]},
                  {"key":"tone","label":"基调","type":"text","required":false,"options":[]}
                ]'::jsonb
          WHERE id = $1`,
        [packId],
      );

      await new BlueprintJobProcessor(repository, new FakeAiProvider()).process(seeded.payload);

      const blueprint = await pool.query<{
        missing_fields: Array<{ key: string; required: boolean; severity: string }>;
      }>(`SELECT missing_fields FROM work_blueprints WHERE id = $1`, [seeded.blueprintId]);
      expect(blueprint.rows[0]?.missing_fields).toContainEqual(
        expect.objectContaining({
          key: "genre_pack:tone",
          required: false,
          severity: "P1",
        }),
      );
    } finally {
      await pool.query(
        `UPDATE genre_packs SET fields = $2::jsonb, field_schema = '[]'::jsonb WHERE id = $1`,
        [packId, JSON.stringify(pack.rows[0]!.fields)],
      );
    }
  });

  it("resumes from an encrypted persisted provider result before advancing the checkpoint", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const storyBibleResult = await new FakeAiProvider().generateText({
      operation: "blueprint_story_bible",
      prompt: "seed cached story bible result",
    });
    await seedPendingProviderResult(pool, repository, seeded, {
      providerResultEncrypted: encryptSensitiveValue(JSON.stringify(storyBibleResult)),
    });
    const provider = new CountingFakeGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.generatedCalls).toBe(2);
    const blueprint = await pool.query<{ status: string }>(
      `SELECT status FROM work_blueprints WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(blueprint.rows[0]?.status).toBe("waiting_review");
  });

  it("fails safely when an encrypted provider result cannot be decrypted", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    await seedPendingProviderResult(pool, repository, seeded, {
      providerResultEncrypted: JSON.stringify({
        version: 1,
        wrappedDataKey: 123,
        encryptedKey: "not-a-valid-encrypted-key",
      }),
    });
    const provider = new CountingFakeGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.generatedCalls).toBe(0);
    const failed = await pool.query<{ status: string; error_code: string; output_text: string }>(
      `SELECT j.status, j.error_code, js.output::text AS output_text
         FROM jobs AS j
         INNER JOIN job_steps AS js
           ON js.job_id = j.id AND js.step_key = 'story_bible'
        WHERE j.id = $1`,
      [seeded.jobId],
    );
    expect(failed.rows[0]).toMatchObject({
      status: "failed",
      error_code: "RECOVERY_RESULT_UNREADABLE",
    });
    expect(failed.rows[0]?.output_text).not.toContain("providerResultEncrypted");
    const reservation = await pool.query<{ status: string; failure_class: string | null }>(
      `SELECT status, failure_class
         FROM cost_reservations
        WHERE job_id = $1`,
      [seeded.jobId],
    );
    expect(reservation.rows[0]).toEqual({
      status: "released",
      failure_class: "unknown",
    });
  });

  it("preserves an encrypted result when the recovery key is temporarily unavailable", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const storyBibleResult = await new FakeAiProvider().generateText({
      operation: "blueprint_story_bible",
      prompt: "seed encrypted result before key outage",
    });
    const encryptedResult = encryptSensitiveValue(JSON.stringify(storyBibleResult));
    await seedPendingProviderResult(pool, repository, seeded, {
      providerResultEncrypted: encryptedResult,
    });
    const provider = new CountingFakeGateway();

    delete process.env.MODEL_CONFIG_ENCRYPTION_KEY;
    process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY = "false";
    try {
      await new BlueprintJobProcessor(repository, provider).process(seeded.payload);
    } finally {
      process.env.MODEL_CONFIG_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
      process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY = "true";
    }

    expect(provider.generatedCalls).toBe(0);
    const failed = await pool.query<{ status: string; error_code: string; output_text: string }>(
      `SELECT j.status, j.error_code, js.output::text AS output_text
         FROM jobs AS j
         INNER JOIN job_steps AS js
           ON js.job_id = j.id AND js.step_key = 'story_bible'
        WHERE j.id = $1`,
      [seeded.jobId],
    );
    expect(failed.rows[0]).toMatchObject({
      status: "failed",
      error_code: "RECOVERY_KEY_UNAVAILABLE",
    });
    expect(failed.rows[0]?.output_text).toContain("providerResultEncrypted");
  });

  it("preserves an encrypted result when the configured recovery key is wrong", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const storyBibleResult = await new FakeAiProvider().generateText({
      operation: "blueprint_story_bible",
      prompt: "seed encrypted result before key mismatch",
    });
    await seedPendingProviderResult(pool, repository, seeded, {
      providerResultEncrypted: encryptSensitiveValue(JSON.stringify(storyBibleResult)),
    });
    const provider = new CountingFakeGateway();

    process.env.MODEL_CONFIG_ENCRYPTION_KEY = "f".repeat(32);
    try {
      await new BlueprintJobProcessor(repository, provider).process(seeded.payload);
    } finally {
      process.env.MODEL_CONFIG_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
    }

    expect(provider.generatedCalls).toBe(0);
    const failed = await pool.query<{ status: string; error_code: string; output_text: string }>(
      `SELECT j.status, j.error_code, js.output::text AS output_text
         FROM jobs AS j
         INNER JOIN job_steps AS js
           ON js.job_id = j.id AND js.step_key = 'story_bible'
        WHERE j.id = $1`,
      [seeded.jobId],
    );
    expect(failed.rows[0]).toMatchObject({
      status: "failed",
      error_code: "RECOVERY_KEY_UNAVAILABLE",
    });
    expect(failed.rows[0]?.output_text).toContain("providerResultEncrypted");
  });

  it("purges legacy plaintext Provider results and closes their audit state", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    await seedPendingProviderResult(pool, repository, seeded, {
      providerResult: {
        text: "LEGACY_BLUEPRINT_PROVIDER_PRIVATE_CANARY",
        model: "fake-model",
      },
    });
    const unrelatedJobId = uuidv7();
    await pool.query(
      `INSERT INTO jobs
         (id, work_id, branch_id, user_id, type, status, progress, current_step,
          job_type, work_item_key, idempotency_key, budget, checkpoint, cost)
       SELECT $1, work_id, branch_id, user_id, 'batch_plan', 'running', 0, 'prepare',
              'book', 'book', $2, budget, checkpoint, cost
         FROM jobs
        WHERE id = $3`,
      [unrelatedJobId, `unrelated-provider-result-${unrelatedJobId}`, seeded.jobId],
    );
    await pool.query(
      `INSERT INTO job_steps
         (id, job_id, work_id, branch_id, user_id, step_key, status, attempt, output, started_at)
       SELECT $1, id, work_id, branch_id, user_id, 'other_provider_result', 'running', 1,
              '{"providerResult":{"text":"UNRELATED_PRIVATE_CANARY"}}'::jsonb, now()
         FROM jobs
        WHERE id = $2`,
      [uuidv7(), unrelatedJobId],
    );

    await pool.query(
      readFileSync("packages/db/migrations/0084_blueprint_provider_result_cleanup.sql", "utf8"),
    );

    const state = await pool.query<{
      job_status: string;
      error_code: string;
      blueprint_status: string;
      output_text: string;
      attempt_status: string;
      attempt_error_code: string;
      event_count: number;
    }>(
      `SELECT j.status AS job_status, j.error_code,
              wb.status AS blueprint_status, js.output::text AS output_text,
              jsa.status AS attempt_status, jsa.error_code AS attempt_error_code,
              (
                SELECT count(*)::int
                FROM job_events
                WHERE job_id = j.id
                  AND event_type = 'blueprint.recovery_result_purged'
              ) AS event_count
         FROM jobs AS j
         INNER JOIN work_blueprints AS wb ON wb.job_id = j.id
         INNER JOIN job_steps AS js
           ON js.job_id = j.id AND js.step_key = 'story_bible'
         INNER JOIN job_step_attempts AS jsa
           ON jsa.job_id = js.job_id
          AND jsa.step_key = js.step_key
          AND jsa.attempt = js.attempt
        WHERE j.id = $1`,
      [seeded.jobId],
    );
    expect(state.rows[0]).toMatchObject({
      job_status: "failed",
      error_code: "RECOVERY_RESULT_PURGED",
      blueprint_status: "failed",
      attempt_status: "failed",
      attempt_error_code: "RECOVERY_RESULT_PURGED",
      event_count: 1,
    });
    expect(state.rows[0]?.output_text).not.toContain("providerResult");
    expect(state.rows[0]?.output_text).not.toContain("LEGACY_BLUEPRINT_PROVIDER_PRIVATE_CANARY");
    const unrelated = await pool.query<{ status: string; output_text: string }>(
      `SELECT job.status, step.output::text AS output_text
         FROM jobs AS job
         INNER JOIN job_steps AS step ON step.job_id = job.id
        WHERE job.id = $1`,
      [unrelatedJobId],
    );
    expect(unrelated.rows[0]).toMatchObject({ status: "running" });
    expect(unrelated.rows[0]?.output_text).toContain("UNRELATED_PRIVATE_CANARY");
  });

  it.each(["waiting_model_config", "budget_paused"])(
    "keeps paused jobs consistent when purging legacy results from %s blueprints",
    async (blueprintStatus) => {
      await pool.query("TRUNCATE TABLE users CASCADE");
      const seeded = await seedQueuedBlueprint(pool);
      await seedPendingProviderResult(pool, repository, seeded, {
        providerResult: {
          text: "LEGACY_PAUSED_PROVIDER_PRIVATE_CANARY",
          model: "fake-model",
        },
      });
      await pool.query(`UPDATE jobs SET status = 'paused' WHERE id = $1`, [seeded.jobId]);
      await pool.query(`UPDATE work_blueprints SET status = $2 WHERE id = $1`, [
        seeded.blueprintId,
        blueprintStatus,
      ]);

      await pool.query(
        readFileSync("packages/db/migrations/0084_blueprint_provider_result_cleanup.sql", "utf8"),
      );

      const state = await pool.query<{ job_status: string; blueprint_status: string }>(
        `SELECT job.status AS job_status, blueprint.status AS blueprint_status
           FROM jobs AS job
           INNER JOIN work_blueprints AS blueprint ON blueprint.job_id = job.id
          WHERE job.id = $1`,
        [seeded.jobId],
      );
      expect(state.rows[0]).toEqual({
        job_status: "failed",
        blueprint_status: "failed",
      });
    },
  );

  it("reuses a provider result after a real checkpoint commit failure without double charging", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const failingRepository = new FailOnceBlueprintRepository();
    const canary = "BLUEPRINT_PROVIDER_RESULT_PRIVATE_CANARY";
    const provider = new CanaryStoryBibleGateway(canary);
    try {
      await new BlueprintJobProcessor(failingRepository, provider).process(seeded.payload);
      const failed = await pool.query<{ status: string; cost: { totalTokens: number } }>(
        `SELECT status, cost FROM jobs WHERE id = $1`,
        [seeded.jobId],
      );
      expect(failed.rows[0]?.status).toBe("failed");
      expect(failed.rows[0]?.cost.totalTokens).toBeGreaterThan(0);
      const pendingTrace = await pool.query<{ output_text: string }>(
        `SELECT output::text AS output_text
           FROM job_steps
          WHERE job_id = $1 AND step_key = 'story_bible'`,
        [seeded.jobId],
      );
      expect(pendingTrace.rows[0]?.output_text).not.toContain(canary);
      expect(pendingTrace.rows[0]?.output_text).toContain("providerResultEncrypted");

      await pool.query(`UPDATE jobs SET status = 'queued' WHERE id = $1`, [seeded.jobId]);
      await pool.query(`UPDATE work_blueprints SET status = 'queued' WHERE id = $1`, [
        seeded.blueprintId,
      ]);
      await new BlueprintJobProcessor(failingRepository, provider).process(seeded.payload);
      expect(provider.generatedCalls).toBe(3);

      const completed = await pool.query<{
        status: string;
        cost: { totalTokens: number };
        story_cost: { totalTokens: number };
      }>(
        `SELECT j.status, j.cost, js.cost AS story_cost
           FROM jobs AS j
           INNER JOIN job_steps AS js
             ON js.job_id = j.id AND js.step_key = 'story_bible'
          WHERE j.id = $1`,
        [seeded.jobId],
      );
      expect(completed.rows[0]?.status).toBe("waiting_review");
      expect(completed.rows[0]?.cost.totalTokens).toBe(provider.generatedTokens);
    } finally {
      await failingRepository.onModuleDestroy();
    }
  });

  it.each(BLUEPRINT_JOB_STEPS)(
    "recovers after the worker stops following the %s checkpoint without repeating provider calls",
    async (crashStep) => {
      await pool.query("TRUNCATE TABLE users CASCADE");
      const seeded = await seedQueuedBlueprint(pool);
      const crashingRepository = new CrashAfterCommitRepository(crashStep);
      const provider = new CountingFakeGateway();
      try {
        await expect(
          new BlueprintJobProcessor(crashingRepository, provider).process(seeded.payload),
        ).rejects.toThrow("simulated worker crash");

        const interrupted = await pool.query<{ job_status: string; blueprint_status: string }>(
          `SELECT j.status AS job_status, wb.status AS blueprint_status
             FROM jobs AS j
             INNER JOIN work_blueprints AS wb ON wb.job_id = j.id
            WHERE j.id = $1`,
          [seeded.jobId],
        );
        expect(interrupted.rows[0]).toEqual({
          job_status: "running",
          blueprint_status: "running",
        });

        await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

        expect(provider.generatedCalls).toBe(3);
        const recovered = await pool.query<{ status: string; current_step: string }>(
          `SELECT status, current_step FROM work_blueprints WHERE id = $1`,
          [seeded.blueprintId],
        );
        expect(recovered.rows[0]).toEqual({
          status: "waiting_review",
          current_step: "await_review",
        });
      } finally {
        await crashingRepository.onModuleDestroy();
      }
    },
  );

  it("keeps a job cancelled when cancellation happens during a provider call", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const cancellingRepository = new CancelDuringProviderRepository(pool);
    const provider = new CountingFakeGateway();
    try {
      await new BlueprintJobProcessor(cancellingRepository, provider).process(seeded.payload);

      expect(provider.generatedCalls).toBe(1);
      const statuses = await pool.query<{ job_status: string; blueprint_status: string }>(
        `SELECT j.status AS job_status, wb.status AS blueprint_status
           FROM jobs AS j
           INNER JOIN work_blueprints AS wb ON wb.job_id = j.id
          WHERE j.id = $1`,
        [seeded.jobId],
      );
      expect(statuses.rows[0]).toEqual({
        job_status: "cancelled",
        blueprint_status: "cancelled",
      });
      const storyStep = await pool.query<{ status: string }>(
        `SELECT status FROM job_steps
          WHERE job_id = $1 AND step_key = 'story_bible'`,
        [seeded.jobId],
      );
      expect(storyStep.rows[0]?.status).toBe("succeeded");
    } finally {
      await cancellingRepository.onModuleDestroy();
    }
  });

  it("does not publish ready after cancellation lands before completion is persisted", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const cancellingRepository = new CancelBeforeReadyRepository(pool);
    const provider = new CountingFakeGateway();
    try {
      await new BlueprintJobProcessor(cancellingRepository, provider).process(seeded.payload);

      const statuses = await pool.query<{ job_status: string; blueprint_status: string }>(
        `SELECT j.status AS job_status, wb.status AS blueprint_status
           FROM jobs AS j
           INNER JOIN work_blueprints AS wb ON wb.job_id = j.id
          WHERE j.id = $1`,
        [seeded.jobId],
      );
      expect(statuses.rows[0]).toEqual({
        job_status: "cancelled",
        blueprint_status: "cancelled",
      });
      const ready = await pool.query<{ count: number }>(
        `SELECT count(*)::int AS count
           FROM notifications
          WHERE user_id = $1 AND type = 'blueprint_ready'`,
        [seeded.userId],
      );
      expect(ready.rows[0]?.count).toBe(0);
    } finally {
      await cancellingRepository.onModuleDestroy();
    }
  });

  it("calls the provider again when a persisted result fails schema validation", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const provider = new MalformedStoryOnceGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);
    const failed = await pool.query<{ status: string; error_code: string }>(
      `SELECT status, error_code FROM jobs WHERE id = $1`,
      [seeded.jobId],
    );
    expect(failed.rows[0]).toMatchObject({
      status: "failed",
      error_code: "MODEL_RESPONSE_INVALID",
    });

    await pool.query(`UPDATE jobs SET status = 'queued' WHERE id = $1`, [seeded.jobId]);
    await pool.query(`UPDATE work_blueprints SET status = 'queued' WHERE id = $1`, [
      seeded.blueprintId,
    ]);
    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.storyBibleCalls).toBe(2);
    const completed = await pool.query<{ status: string }>(
      `SELECT status FROM work_blueprints WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(completed.rows[0]?.status).toBe("waiting_review");
  });

  it("pauses at the budget gate before calling the provider", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    await pool.query(
      `UPDATE jobs
          SET budget = '{"maxTokens":1000,"maxCostCny":0.1}'::jsonb
        WHERE id = $1`,
      [seeded.jobId],
    );
    const provider = new FailIfCalledGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    const blueprint = await pool.query<{ status: string; cost: { totalTokens: number } }>(
      `SELECT status, cost FROM work_blueprints WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(blueprint.rows[0]).toMatchObject({
      status: "budget_paused",
      cost: { totalTokens: 0 },
    });
    expect(provider.calls).toBe(0);
    await expectNotification(
      pool,
      seeded.userId,
      "blueprint_budget_paused",
      `blueprint:${seeded.jobId}:budget:1`,
      {
        title: "故事蓝图已暂停",
        message: expect.stringMatching(
          /^预计还需要 [\d,]+ token \/ \d+\.\d{4} 元，请调整预算后继续。$/u,
        ),
        href: `/workspace/${seeded.workId}/blueprint`,
      },
    );
  });

  it("resumes from the budget checkpoint without repeating completed provider calls", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    await pool.query(
      `UPDATE jobs
          SET budget = '{"maxTokens":12000,"maxCostCny":1}'::jsonb
        WHERE id = $1`,
      [seeded.jobId],
    );
    const provider = new FixedUsageGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.generatedCalls).toBe(1);
    const paused = await pool.query<{ status: string; checkpoint_version: number }>(
      `SELECT wb.status, j.checkpoint_version
         FROM work_blueprints AS wb
         INNER JOIN jobs AS j ON j.id = wb.job_id
        WHERE wb.id = $1`,
      [seeded.blueprintId],
    );
    expect(paused.rows[0]).toEqual({
      status: "budget_paused",
      checkpoint_version: 2,
    });

    await requeueBlueprintForRecovery(pool, seeded, {
      maxTokens: 600_000,
      maxCostCny: 10,
    });

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.generatedCalls).toBe(3);
    const completed = await pool.query<{ status: string }>(
      `SELECT status FROM work_blueprints WHERE id = $1`,
      [seeded.blueprintId],
    );
    expect(completed.rows[0]?.status).toBe("waiting_review");
  });

  it("records provider rate limits as a failed notification with preserved checkpoint", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const provider = new RateLimitedGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    const job = await pool.query<{
      status: string;
      error_code: string;
      checkpoint_version: number;
    }>(
      `SELECT status, error_code, checkpoint_version
         FROM jobs WHERE id = $1`,
      [seeded.jobId],
    );
    expect(job.rows[0]).toMatchObject({
      status: "failed",
      error_code: "MODEL_RATE_LIMITED",
      checkpoint_version: 1,
    });
    const attempt = await pool.query<{ status: string; error_code: string }>(
      `SELECT status, error_code
         FROM job_step_attempts
        WHERE job_id = $1 AND step_key = 'story_bible'`,
      [seeded.jobId],
    );
    expect(attempt.rows[0]).toMatchObject({
      status: "failed",
      error_code: "MODEL_RATE_LIMITED",
    });
    const reservation = await pool.query<{ status: string; failure_class: string }>(
      `SELECT status, failure_class
         FROM cost_reservations
        WHERE job_id = $1`,
      [seeded.jobId],
    );
    expect(reservation.rows[0]).toMatchObject({
      status: "released",
      failure_class: "rate_limit",
    });
    const failedEvent = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM job_events
        WHERE job_id = $1 AND event_type = 'blueprint.step.failed'`,
      [seeded.jobId],
    );
    expect(failedEvent.rows[0]?.count).toBe(1);
    await expectNotification(
      pool,
      seeded.userId,
      "blueprint_failed",
      `blueprint:${seeded.jobId}:failed:1`,
      {
        title: "故事蓝图生成失败",
        message: "故事蓝图生成失败，检查点已保留",
        href: `/workspace/${seeded.workId}/blueprint`,
      },
    );
  });

  it("keeps prompt canaries, keys and provider error details out of stored traces", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const keyCanary = "sk-blueprint-trace-canary-never-persist";
    const privateCanary = "PRIVATE_BLUEPRINT_PROMPT_AND_PROSE_CANARY";
    await pool.query(`UPDATE model_configs SET encrypted_key = $2 WHERE id = $1`, [
      seeded.modelConfigId,
      keyCanary,
    ]);
    await pool.query(`UPDATE works SET title = $2, idea = $2 WHERE id = $1`, [
      seeded.workId,
      privateCanary,
    ]);

    const provider = new LeakyFailureGateway(`${keyCanary} ${privateCanary}`);
    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    expect(provider.prompts.some((prompt) => prompt.includes(privateCanary))).toBe(true);
    const trace = await pool.query<{ persisted_text: string }>(
      `SELECT concat_ws(
          E'\n',
          (
            SELECT string_agg(
              concat_ws(' ', status, error_code, error_message, checkpoint::text, cost::text),
              E'\n'
            )
              FROM jobs
             WHERE id = $1
          ),
          (
            SELECT string_agg(
              concat_ws(' ', status, error_code, error_message, output::text, cost::text),
              E'\n'
            )
              FROM job_steps
             WHERE job_id = $1
          ),
          (
            SELECT string_agg(
              concat_ws(' ', status, error_code, error_message, output_refs::text, cost::text),
              E'\n'
            )
              FROM job_step_attempts
             WHERE job_id = $1
          ),
          (
            SELECT string_agg(concat_ws(' ', event_type, payload::text), E'\n')
              FROM job_events
             WHERE job_id = $1
          ),
          (
            SELECT string_agg(concat_ws(' ', type, payload::text), E'\n')
              FROM notifications
             WHERE user_id = $2
          )
        ) AS persisted_text`,
      [seeded.jobId, seeded.userId],
    );

    expect(trace.rows[0]?.persisted_text).not.toContain(keyCanary);
    expect(trace.rows[0]?.persisted_text).not.toContain(privateCanary);
  });

  it("preserves committed step costs when a later provider call fails", async () => {
    await pool.query("TRUNCATE TABLE users CASCADE");
    const seeded = await seedQueuedBlueprint(pool);
    const provider = new SecondStepRateLimitedGateway();

    await new BlueprintJobProcessor(repository, provider).process(seeded.payload);

    const result = await pool.query<{
      job_cost: { inputTokens: number; outputTokens: number; totalTokens: number };
      step_cost: { inputTokens: number; outputTokens: number; totalTokens: number };
    }>(
      `SELECT j.cost AS job_cost, js.cost AS step_cost
         FROM jobs AS j
         INNER JOIN job_steps AS js
           ON js.job_id = j.id AND js.step_key = 'story_bible'
        WHERE j.id = $1`,
      [seeded.jobId],
    );

    expect(result.rows[0]?.step_cost.totalTokens).toBeGreaterThan(0);
    expect(result.rows[0]?.job_cost.inputTokens).toBe(
      (result.rows[0]?.step_cost.inputTokens ?? 0) + 100,
    );
    expect(result.rows[0]?.job_cost.outputTokens).toBe(
      (result.rows[0]?.step_cost.outputTokens ?? 0) + 20,
    );
    expect(result.rows[0]?.job_cost.totalTokens).toBe(
      (result.rows[0]?.step_cost.totalTokens ?? 0) + 120,
    );
  });
});

class FailIfCalledGateway implements AiGateway {
  calls = 0;

  async generateText(): Promise<never> {
    this.calls += 1;
    throw new Error("Provider must not be called");
  }

  async *streamText(): AsyncIterable<{ text: string; done: boolean }> {
    yield { text: "", done: true };
  }
}

class RateLimitedGateway extends FailIfCalledGateway {
  override async generateText(): Promise<never> {
    this.calls += 1;
    throw new AiProviderError("rate limited", {
      failureClass: "rate_limit",
      retryable: true,
    });
  }
}

class LeakyFailureGateway implements AiGateway {
  readonly prompts: string[] = [];

  constructor(private readonly message: string) {}

  async generateText(input: GenerationRequest): Promise<never> {
    this.prompts.push(input.prompt);
    throw new AiProviderError(this.message, {
      failureClass: "unknown",
      retryable: false,
    });
  }

  async *streamText(): AsyncIterable<{ text: string; done: boolean }> {
    yield { text: "", done: true };
  }
}

class CountingFakeGateway extends FakeAiProvider {
  generatedCalls = 0;
  generatedTokens = 0;

  override async generateText(input: GenerationRequest) {
    this.generatedCalls += 1;
    const result = await super.generateText(input);
    this.generatedTokens += result.usage.inputTokens + result.usage.outputTokens;
    return result;
  }
}

class CanaryStoryBibleGateway extends CountingFakeGateway {
  constructor(private readonly canary: string) {
    super();
  }

  override async generateText(input: GenerationRequest) {
    const result = await super.generateText(input);
    if (input.operation !== "blueprint_story_bible") {
      return result;
    }
    const storyBible = JSON.parse(result.text) as {
      cards: Array<{ content: string }>;
    };
    storyBible.cards[0]!.content = this.canary;
    return {
      ...result,
      text: JSON.stringify(storyBible),
    };
  }
}

class FixedUsageGateway extends FakeAiProvider {
  generatedCalls = 0;

  override async generateText(input: GenerationRequest) {
    this.generatedCalls += 1;
    return {
      ...(await super.generateText(input)),
      usage: {
        inputTokens: 500,
        outputTokens: 500,
      },
    };
  }
}

class FailOnceBlueprintRepository extends WorkerBlueprintRepository {
  private shouldFail = true;

  override async commitStep(
    commit: Parameters<WorkerBlueprintRepository["commitStep"]>[0],
  ): ReturnType<WorkerBlueprintRepository["commitStep"]> {
    if (commit.step === "story_bible" && this.shouldFail) {
      this.shouldFail = false;
      throw new Error("simulated checkpoint transaction failure");
    }
    return super.commitStep(commit);
  }
}

class CrashAfterCommitRepository extends WorkerBlueprintRepository {
  private crashed = false;

  constructor(private readonly crashStep: (typeof BLUEPRINT_JOB_STEPS)[number]) {
    super();
  }

  override async commitStep(
    commit: Parameters<WorkerBlueprintRepository["commitStep"]>[0],
  ): ReturnType<WorkerBlueprintRepository["commitStep"]> {
    const checkpoint = await super.commitStep(commit);
    if (!this.crashed && commit.step === this.crashStep) {
      this.crashed = true;
      throw new Error(`simulated worker crash after ${this.crashStep}`);
    }
    return checkpoint;
  }

  override async fail(...args: Parameters<WorkerBlueprintRepository["fail"]>): Promise<void> {
    if (this.crashed) {
      throw new Error("simulated worker crash during failure handling");
    }
    return super.fail(...args);
  }
}

class CancelDuringProviderRepository extends WorkerBlueprintRepository {
  constructor(private readonly testPool: ReturnType<typeof createDatabasePool>) {
    super();
  }

  override async recordProviderResult(
    ...args: Parameters<WorkerBlueprintRepository["recordProviderResult"]>
  ): Promise<void> {
    await super.recordProviderResult(...args);
    if (args[1] === "story_bible") {
      await this.testPool.query(`UPDATE jobs SET status = 'cancelled' WHERE id = $1`, [
        args[0].jobId,
      ]);
      await this.testPool.query(
        `UPDATE work_blueprints SET status = 'cancelled' WHERE job_id = $1`,
        [args[0].jobId],
      );
    }
  }
}

class CancelBeforeReadyRepository extends WorkerBlueprintRepository {
  constructor(private readonly testPool: ReturnType<typeof createDatabasePool>) {
    super();
  }

  override async commitStep(
    commit: Parameters<WorkerBlueprintRepository["commitStep"]>[0],
  ): ReturnType<WorkerBlueprintRepository["commitStep"]> {
    const checkpoint = await super.commitStep(commit);
    if (commit.step === "await_review") {
      await this.testPool.query(`UPDATE jobs SET status = 'cancelled' WHERE id = $1`, [
        commit.payload.jobId,
      ]);
      await this.testPool.query(
        `UPDATE work_blueprints SET status = 'cancelled' WHERE job_id = $1`,
        [commit.payload.jobId],
      );
    }
    return checkpoint;
  }
}

class MalformedStoryOnceGateway extends FakeAiProvider {
  storyBibleCalls = 0;

  override async generateText(input: GenerationRequest) {
    if (input.operation === "blueprint_story_bible") {
      this.storyBibleCalls += 1;
      if (this.storyBibleCalls === 1) {
        return {
          text: "not-json",
          model: "fake-blueprint",
          finishReason: "stop" as const,
          usage: { inputTokens: 10, outputTokens: 2 },
        };
      }
    }
    return super.generateText(input);
  }
}

class SecondStepRateLimitedGateway implements AiGateway {
  private readonly successfulProvider = new FakeAiProvider();

  async generateText(input: GenerationRequest) {
    if (input.operation === "blueprint_core_settings") {
      throw new AiProviderError("second blueprint call was rate limited", {
        failureClass: "rate_limit",
        retryable: true,
        usage: { inputTokens: 100, outputTokens: 20 },
      });
    }
    return this.successfulProvider.generateText(input);
  }

  streamText(input: GenerationRequest) {
    return this.successfulProvider.streamText(input);
  }
}

async function expectNotification(
  pool: ReturnType<typeof createDatabasePool>,
  userId: string,
  type: string,
  dedupeKey: string,
  expectedPayload?: Record<string, unknown>,
) {
  const notification = await pool.query<{ type: string; payload: unknown }>(
    `SELECT type, payload FROM notifications
      WHERE user_id = $1 AND dedupe_key = $2`,
    [userId, dedupeKey],
  );
  expect(notification.rows).toHaveLength(1);
  expect(notification.rows[0]?.type).toBe(type);
  if (expectedPayload) {
    expect(notification.rows[0]?.payload).toEqual(expectedPayload);
  }
}

async function requeueBlueprintForRecovery(
  pool: ReturnType<typeof createDatabasePool>,
  seeded: Awaited<ReturnType<typeof seedQueuedBlueprint>>,
  budget?: { maxTokens: number; maxCostCny: number },
) {
  await pool.query(
    `UPDATE jobs
        SET status = 'queued',
            budget = COALESCE($2::jsonb, budget),
            error_code = NULL,
            error_message = NULL,
            finished_at = NULL
      WHERE id = $1`,
    [seeded.jobId, budget ? JSON.stringify(budget) : null],
  );
  await pool.query(`UPDATE work_blueprints SET status = 'queued' WHERE id = $1`, [
    seeded.blueprintId,
  ]);
}

async function seedPendingProviderResult(
  pool: ReturnType<typeof createDatabasePool>,
  repository: WorkerBlueprintRepository,
  seeded: Awaited<ReturnType<typeof seedQueuedBlueprint>>,
  output: Record<string, unknown>,
) {
  const loaded = await repository.loadJob(seeded.payload);
  if (!loaded) {
    throw new Error("Seeded blueprint job could not be loaded");
  }
  const checkpoint = await repository.begin(seeded.payload, loaded);
  if (!checkpoint) {
    throw new Error("Seeded blueprint job could not begin");
  }
  const reserved = await repository.reserveProviderCall(
    seeded.payload,
    "story_bible",
    checkpoint,
    1_000,
    0.1,
  );
  if (!reserved) {
    throw new Error("Seeded blueprint Provider call could not reserve");
  }
  await pool.query(
    `UPDATE job_steps
        SET output = $3::jsonb
      WHERE job_id = $1 AND step_key = $2`,
    [seeded.jobId, "story_bible", JSON.stringify(output)],
  );
}

function restoreEnvironmentVariable(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}

async function seedQueuedBlueprint(pool: ReturnType<typeof createDatabasePool>) {
  const userId = uuidv7();
  const existingPack = await pool.query<{ id: string }>(
    `SELECT id FROM genre_packs WHERE key = 'xianxia' ORDER BY version DESC LIMIT 1`,
  );
  const packId = existingPack.rows[0]?.id ?? uuidv7();
  const workId = uuidv7();
  const branchId = uuidv7();
  const versionNodeId = uuidv7();
  const modelConfigId = uuidv7();
  const jobId = uuidv7();
  const blueprintId = uuidv7();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, display_name)
     VALUES ($1, $2, 'hash', '蓝图 Worker 作者')`,
    [userId, `${userId}@example.com`],
  );
  await pool.query(
    `INSERT INTO model_configs
       (id, user_id, provider, label, base_url, model, purposes, encrypted_key,
        key_masked, is_default)
     VALUES ($1, $2, 'deepseek', '规划模型', 'https://api.deepseek.com',
             'deepseek-chat', '["planning"]'::jsonb, 'encrypted', 'sk-****', true)`,
    [modelConfigId, userId],
  );
  if (!existingPack.rows[0]) {
    await pool.query(
      `INSERT INTO genre_packs
         (id, key, version, label, fields, rules, ui_hints, generation_guidance)
       VALUES ($1, 'xianxia', 1, '仙侠',
               '{"genre":"仙侠","world":"修真世界"}'::jsonb,
               '[]'::jsonb,
               '{"worldLabel":"修真世界"}'::jsonb,
               '{"protagonistArchetypes":["杂役"],"conflictSeeds":["旧案"],
                 "worldRuleSeeds":["力量有代价"],"forbiddenElements":["无代价飞升"]}'::jsonb)`,
      [packId],
    );
  }
  await pool.query(
    `INSERT INTO works
       (id, user_id, title, pen_name, genre, scale_target, chapter_length_target,
        source_mode, idea, template_pack_id, settings)
     VALUES ($1, $2, '忘川书', '蓝图 Worker 作者', 'xianxia', 'short', 3000,
             'idea', '一个被宗门抛弃的杂役，意外得到一本会吞噬记忆的古书。',
             $3, '{}'::jsonb)`,
    [workId, userId, packId],
  );
  await pool.query(
    `INSERT INTO work_branches (id, work_id, user_id, name)
     VALUES ($1, $2, $3, 'main')`,
    [branchId, workId, userId],
  );
  await pool.query(
    `INSERT INTO version_nodes
       (id, work_id, branch_id, user_id, node_type, object_type, object_id,
        object_version, snapshot_id, payload, actor_id, message)
     VALUES ($1, $2, $3, $4, 'snapshot', 'work', $2, 1, $1, '{}'::jsonb, $4, '创建作品')`,
    [versionNodeId, workId, branchId, userId],
  );
  await pool.query(`UPDATE work_branches SET head_node_id = $2 WHERE id = $1`, [
    branchId,
    versionNodeId,
  ]);
  const estimate = {
    ruleVersion: "blueprint-estimate-v1",
    planned: { volumes: 1, chapters: 12, scenes: 24 },
    estimatedTokens: 40000,
    estimatedCostCny: 0.08,
    defaultBudget: { maxTokens: 48000, maxCostCny: 0.5 },
    assumptions: ["测试估算"],
  };
  const checkpoint = {
    schemaVersion: 1,
    revision: 0,
    step: "prepare",
    inputHash: "a".repeat(64),
    payload: {},
  };
  await pool.query(
    `INSERT INTO jobs
       (id, work_id, branch_id, user_id, model_config_id, job_type, type, status,
        progress, current_step, idempotency_key, budget, checkpoint, cost)
     VALUES ($1, $2, $3, $4, $5, 'book', 'generate_blueprint', 'queued',
             0, 'prepare', $6, '{"maxTokens":600000,"maxCostCny":10}'::jsonb,
             $7::jsonb,
             '{"inputTokens":0,"outputTokens":0,"totalTokens":0,"costCny":0}'::jsonb)`,
    [
      jobId,
      workId,
      branchId,
      userId,
      modelConfigId,
      `blueprint-${jobId}`,
      JSON.stringify(checkpoint),
    ],
  );
  await pool.query(
    `INSERT INTO work_blueprints
       (id, work_id, branch_id, user_id, job_id, input_hash, estimate, cost)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb,
             '{"inputTokens":0,"outputTokens":0,"totalTokens":0,"costCny":0}'::jsonb)`,
    [blueprintId, workId, branchId, userId, jobId, "a".repeat(64), JSON.stringify(estimate)],
  );
  const payload: GenerateBlueprintJob = {
    jobId,
    jobType: "generate_blueprint",
    workId,
    branchId,
    actorId: userId,
    modelConfigId,
    idempotencyKey: `blueprint-${jobId}`,
    budget: { maxTokens: 600000, maxCostCny: 10 },
    checkpoint: {
      schemaVersion: 1,
      revision: 0,
      step: "prepare",
      inputHash: "a".repeat(64),
      payload: {},
    },
  };
  return { userId, workId, jobId, blueprintId, payload };
}

async function ensureDatabaseExists(url: string): Promise<void> {
  const target = new URL(url);
  const databaseName = decodeURIComponent(target.pathname.slice(1));
  if (!databaseName || databaseName === "postgres") {
    throw new Error("TEST_DATABASE_URL must name a dedicated test database");
  }
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const adminPool = createDatabasePool(adminUrl.toString());
  try {
    await adminPool.query(`CREATE DATABASE "${databaseName.replaceAll('"', '""')}"`);
  } catch (error) {
    if (!(
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "42P04"
    )) {
      throw error;
    }
  } finally {
    await adminPool.end();
  }
}
