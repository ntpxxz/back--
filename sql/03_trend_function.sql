CREATE OR REPLACE FUNCTION fn_get_backup_trend(p_start_date DATE, p_end_date DATE, p_server_name VARCHAR DEFAULT 'all')
RETURNS TABLE (
    backup_date     DATE,
    total_size_gb   NUMERIC,
    avg_duration_min NUMERIC,
    success_rate    NUMERIC,
    total_jobs      BIGINT,
    ok_jobs         BIGINT,
    warn_jobs       BIGINT,
    fail_jobs       BIGINT
)
LANGUAGE sql STABLE AS $$
    SELECT
        (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE AS backup_date,
        ROUND(SUM(j.file_size_bytes)::NUMERIC / 1073741824, 2) AS total_size_gb,
        ROUND(AVG(j.duration_seconds)::NUMERIC / 60, 1) AS avg_duration_min,
        ROUND(COUNT(*) FILTER (WHERE j.status = 'ok')::NUMERIC / NULLIF(COUNT(*), 0) * 100, 2) AS success_rate,
        COUNT(*) AS total_jobs,
        COUNT(*) FILTER (WHERE j.status = 'ok') AS ok_jobs,
        COUNT(*) FILTER (WHERE j.status = 'warn') AS warn_jobs,
        COUNT(*) FILTER (WHERE j.status = 'fail') AS fail_jobs
    FROM backup_jobs j
    JOIN servers s ON s.server_id = j.server_id
    WHERE (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE >= p_start_date
      AND (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE <= p_end_date
      AND (p_server_name = 'all' OR s.server_name = p_server_name)
    GROUP BY (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE
    ORDER BY backup_date;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'backup_api_user') THEN
        GRANT EXECUTE ON FUNCTION fn_get_backup_trend(DATE, DATE, VARCHAR) TO backup_api_user;
    END IF;
END
$$;
