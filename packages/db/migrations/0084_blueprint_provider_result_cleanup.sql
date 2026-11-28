-- A crashed Worker could leave the raw Provider result in a running step before
-- the encrypted recovery payload was introduced. Stop automatically resuming
-- those jobs because replaying without the encrypted result would charge twice.
WITH affected_jobs AS (
  SELECT DISTINCT step.job_id
  FROM job_steps AS step
  INNER JOIN jobs AS job ON job.id = step.job_id
  WHERE step.output ? 'providerResult'
    AND job.type = 'generate_blueprint'
)
UPDATE jobs AS job
SET status = 'failed',
    error_code = 'RECOVERY_RESULT_PURGED',
    error_message = '已保存的故事蓝图生成结果已清理，请重新生成。',
    finished_at = COALESCE(job.finished_at, now()),
    updated_at = now()
FROM affected_jobs
WHERE job.id = affected_jobs.job_id
  AND job.status IN ('queued', 'preparing', 'running', 'paused');

WITH affected_jobs AS (
  SELECT DISTINCT step.job_id
  FROM job_steps AS step
  INNER JOIN jobs AS job ON job.id = step.job_id
  WHERE step.output ? 'providerResult'
    AND job.type = 'generate_blueprint'
)
UPDATE work_blueprints AS blueprint
SET status = 'failed',
    updated_at = now()
FROM affected_jobs
WHERE blueprint.job_id = affected_jobs.job_id
  AND blueprint.status IN (
    'queued',
    'running',
    'waiting_model_config',
    'budget_paused'
  );

WITH affected_jobs AS (
  SELECT DISTINCT step.job_id
  FROM job_steps AS step
  INNER JOIN jobs AS job ON job.id = step.job_id
  WHERE step.output ? 'providerResult'
    AND job.type = 'generate_blueprint'
)
UPDATE job_step_attempts AS attempt
SET status = 'failed',
    error_code = 'RECOVERY_RESULT_PURGED',
    error_message = '已保存的故事蓝图生成结果已清理，请重新生成。',
    finished_at = COALESCE(attempt.finished_at, now())
FROM job_steps AS step,
     affected_jobs
WHERE step.job_id = affected_jobs.job_id
  AND step.output ? 'providerResult'
  AND attempt.job_id = step.job_id
  AND attempt.step_key = step.step_key
  AND attempt.attempt = step.attempt
  AND attempt.status = 'running';

WITH affected_jobs AS (
  SELECT DISTINCT step.job_id
  FROM job_steps AS step
  INNER JOIN jobs AS job ON job.id = step.job_id
  WHERE step.output ? 'providerResult'
    AND job.type = 'generate_blueprint'
)
INSERT INTO job_events
  (id, job_id, work_id, branch_id, user_id, sequence, event_type, payload)
SELECT
  gen_random_uuid(),
  job.id,
  job.work_id,
  job.branch_id,
  job.user_id,
  (
    SELECT COALESCE(MAX(sequence), 0) + 1
    FROM job_events
    WHERE job_id = job.id
  ),
  'blueprint.recovery_result_purged',
  jsonb_build_object(
    'step', step.step_key,
    'errorCode', 'RECOVERY_RESULT_PURGED'
  )
FROM jobs AS job
INNER JOIN affected_jobs ON affected_jobs.job_id = job.id
INNER JOIN LATERAL (
  SELECT step_key
  FROM job_steps
  WHERE job_id = job.id AND output ? 'providerResult'
  ORDER BY started_at DESC
  LIMIT 1
) AS step ON true;

UPDATE job_steps AS step
SET output = step.output - 'providerResult',
    status = CASE WHEN status = 'running' THEN 'failed' ELSE status END,
    error_code = COALESCE(error_code, 'RECOVERY_RESULT_PURGED'),
    error_message = COALESCE(
      error_message,
      '已保存的故事蓝图生成结果已清理，请重新生成。'
    ),
    finished_at = COALESCE(step.finished_at, now())
WHERE step.output ? 'providerResult'
  AND step.job_id IN (
    SELECT id FROM jobs WHERE type = 'generate_blueprint'
  );
