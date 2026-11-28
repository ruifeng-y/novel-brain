-- A crashed Worker could leave the raw Provider result in a running step before
-- the encrypted recovery payload was introduced. Stop automatically resuming
-- those jobs because replaying without the encrypted result would charge twice.
WITH affected_jobs AS (
  SELECT DISTINCT job_id
  FROM job_steps
  WHERE output ? 'providerResult'
)
UPDATE jobs AS job
SET status = 'failed',
    error_code = 'RECOVERY_RESULT_PURGED',
    error_message = '已保存的故事蓝图生成结果已清理，请重新生成。',
    finished_at = COALESCE(job.finished_at, now()),
    updated_at = now()
FROM affected_jobs
WHERE job.id = affected_jobs.job_id
  AND job.status IN ('queued', 'running');

WITH affected_jobs AS (
  SELECT DISTINCT job_id
  FROM job_steps
  WHERE output ? 'providerResult'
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

UPDATE job_steps
SET output = output - 'providerResult',
    status = CASE WHEN status = 'running' THEN 'failed' ELSE status END,
    error_code = COALESCE(error_code, 'RECOVERY_RESULT_PURGED'),
    error_message = COALESCE(
      error_message,
      '已保存的故事蓝图生成结果已清理，请重新生成。'
    ),
    finished_at = COALESCE(finished_at, now())
WHERE output ? 'providerResult';
