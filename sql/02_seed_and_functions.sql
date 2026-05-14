-- ============================================================
--  Backup Monitor — Seed Data + Functions (Docker version)
--  No \connect needed — Docker init runs in target DB
-- ============================================================

-- ============================================================
-- Seed: servers (ข้อมูล SQL Server จริง)
-- ============================================================
INSERT INTO servers (server_name, display_name, host_address) VALUES
    ('SQLSRV01', 'SQL Server 01 (Production)', '192.168.101.219')
ON CONFLICT (server_name) DO NOTHING;

-- ============================================================
-- Seed: backup_targets
-- ============================================================
INSERT INTO backup_targets (target_code, target_name, target_type, path_template) VALUES
    ('local', 'Local Drive (D:\Backup)',     'local', 'D:\Backup\{server}\{date}'),
    ('nas',   'NAS Storage (\\NAS01\Backup)','nas',   '\\NAS01\Backup\{server}\{date}')
ON CONFLICT (target_code) DO NOTHING;

-- ============================================================
-- Function: fn_get_daily_summary
-- ============================================================
CREATE OR REPLACE FUNCTION fn_get_daily_summary(p_year INT, p_month INT)
RETURNS TABLE (
    backup_date     DATE,
    server_name     VARCHAR,
    display_name    VARCHAR,
    target_code     VARCHAR,
    target_name     VARCHAR,
    total_jobs      BIGINT,
    success_count   BIGINT,
    warn_count      BIGINT,
    fail_count      BIGINT,
    total_size_bytes BIGINT,
    avg_duration_sec NUMERIC,
    day_status      TEXT
)
LANGUAGE sql STABLE AS $$
    SELECT
        (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE AS backup_date,
        s.server_name,
        s.display_name,
        t.target_code,
        t.target_name,
        COUNT(*)                                                    AS total_jobs,
        COUNT(*) FILTER (WHERE j.status = 'ok')                    AS success_count,
        COUNT(*) FILTER (WHERE j.status = 'warn')                  AS warn_count,
        COUNT(*) FILTER (WHERE j.status = 'fail')                  AS fail_count,
        SUM(j.file_size_bytes)                                      AS total_size_bytes,
        AVG(j.duration_seconds)                                     AS avg_duration_sec,
        CASE
            WHEN COUNT(*) FILTER (WHERE j.status = 'fail') > 0 THEN 'fail'
            WHEN COUNT(*) FILTER (WHERE j.status = 'warn') > 0 THEN 'warn'
            ELSE 'ok'
        END                                                         AS day_status
    FROM backup_jobs j
    JOIN servers        s ON s.server_id = j.server_id
    JOIN backup_targets t ON t.target_id = j.target_id
    WHERE EXTRACT(YEAR  FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = p_year
      AND EXTRACT(MONTH FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = p_month
    GROUP BY
        (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE,
        s.server_name, s.display_name, t.target_code, t.target_name
    ORDER BY backup_date, s.server_name, t.target_code;
$$;

-- ============================================================
-- Function: fn_get_day_detail
-- ============================================================
CREATE OR REPLACE FUNCTION fn_get_day_detail(p_date DATE)
RETURNS TABLE (
    job_id           BIGINT,
    server_name      VARCHAR,
    display_name     VARCHAR,
    target_code      VARCHAR,
    target_name      VARCHAR,
    target_type      VARCHAR,
    database_name    VARCHAR,
    backup_type      VARCHAR,
    status           VARCHAR,
    start_time       TIMESTAMPTZ,
    end_time         TIMESTAMPTZ,
    duration_seconds INT,
    file_size_bytes  BIGINT,
    file_size_gb     NUMERIC,
    backup_file_path VARCHAR,
    error_code       INT,
    message          TEXT,
    machine_name     VARCHAR
)
LANGUAGE sql STABLE AS $$
    SELECT
        j.job_id,
        s.server_name,
        s.display_name,
        t.target_code,
        t.target_name,
        t.target_type,
        j.database_name,
        j.backup_type,
        j.status,
        j.start_time,
        j.end_time,
        j.duration_seconds,
        j.file_size_bytes,
        ROUND(j.file_size_bytes::NUMERIC / 1073741824, 2) AS file_size_gb,
        j.backup_file_path,
        j.error_code,
        j.message,
        j.machine_name
    FROM backup_jobs j
    JOIN servers        s ON s.server_id = j.server_id
    JOIN backup_targets t ON t.target_id = j.target_id
    WHERE (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE = p_date
    ORDER BY j.start_time DESC;
$$;

-- ============================================================
-- Function: fn_get_monthly_stats
-- ============================================================
CREATE OR REPLACE FUNCTION fn_get_monthly_stats(p_year INT, p_month INT)
RETURNS TABLE (
    server_name    VARCHAR,
    target_code    VARCHAR,
    total          BIGINT,
    success        BIGINT,
    warn           BIGINT,
    fail           BIGINT,
    success_rate   NUMERIC,
    max_size_gb    NUMERIC,
    avg_duration_min NUMERIC
)
LANGUAGE sql STABLE AS $$
    SELECT
        s.server_name,
        t.target_code,
        COUNT(*)                                                         AS total,
        COUNT(*) FILTER (WHERE j.status = 'ok')                         AS success,
        COUNT(*) FILTER (WHERE j.status = 'warn')                       AS warn,
        COUNT(*) FILTER (WHERE j.status = 'fail')                       AS fail,
        ROUND(
            COUNT(*) FILTER (WHERE j.status = 'ok')::NUMERIC / COUNT(*) * 100, 2
        )                                                                AS success_rate,
        ROUND(MAX(j.file_size_bytes)::NUMERIC / 1073741824, 2)          AS max_size_gb,
        ROUND(AVG(j.duration_seconds)::NUMERIC / 60, 1)                 AS avg_duration_min
    FROM backup_jobs j
    JOIN servers        s ON s.server_id = j.server_id
    JOIN backup_targets t ON t.target_id = j.target_id
    WHERE EXTRACT(YEAR  FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = p_year
      AND EXTRACT(MONTH FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = p_month
    GROUP BY s.server_name, t.target_code
    ORDER BY s.server_name, t.target_code;
$$;

-- ============================================================
-- Function: fn_insert_backup_job
-- ============================================================
CREATE OR REPLACE FUNCTION fn_insert_backup_job(
    p_server_name      VARCHAR,
    p_target_code      VARCHAR,
    p_database_name    VARCHAR,
    p_backup_type      VARCHAR,
    p_status           VARCHAR,
    p_start_time       TIMESTAMPTZ,
    p_end_time         TIMESTAMPTZ  DEFAULT NULL,
    p_file_size_bytes  BIGINT       DEFAULT NULL,
    p_backup_file_path VARCHAR      DEFAULT NULL,
    p_error_code       INT          DEFAULT NULL,
    p_message          TEXT         DEFAULT NULL,
    p_machine_name     VARCHAR      DEFAULT NULL,
    p_script_version   VARCHAR      DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
    v_server_id INT;
    v_target_id INT;
    v_job_id    BIGINT;
BEGIN
    SELECT server_id INTO v_server_id
    FROM servers WHERE server_name = p_server_name AND is_active = TRUE;

    IF v_server_id IS NULL THEN
        RAISE EXCEPTION 'Server not found: %', p_server_name;
    END IF;

    SELECT target_id INTO v_target_id
    FROM backup_targets WHERE target_code = p_target_code AND is_active = TRUE;

    IF v_target_id IS NULL THEN
        RAISE EXCEPTION 'Target not found: %', p_target_code;
    END IF;

    INSERT INTO backup_jobs (
        server_id, target_id, database_name, backup_type,
        status, start_time, end_time,
        file_size_bytes, backup_file_path,
        error_code, message, machine_name, script_version
    ) VALUES (
        v_server_id, v_target_id, p_database_name, p_backup_type,
        p_status, p_start_time, p_end_time,
        p_file_size_bytes, p_backup_file_path,
        p_error_code, p_message, p_machine_name, p_script_version
    )
    RETURNING job_id INTO v_job_id;

    RETURN v_job_id;
END;
$$;
