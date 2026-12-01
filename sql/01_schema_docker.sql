-- ============================================================
--  Backup Monitor — PostgreSQL Schema (Docker version)
--  Docker auto-creates DB via POSTGRES_DB env var
--  This runs inside the already-connected database
-- ============================================================

-- Extension สำหรับ UUID
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. servers — SQL Server ที่ต้อง backup
-- ============================================================
CREATE TABLE IF NOT EXISTS servers (
    server_id    SERIAL       PRIMARY KEY,
    server_name  VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(200) NOT NULL,
    host_address VARCHAR(255),
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 2. backup_targets — ปลายทาง (Local / NAS / Cloud)
-- ============================================================
CREATE TABLE IF NOT EXISTS backup_targets (
    target_id     SERIAL      PRIMARY KEY,
    target_code   VARCHAR(50) NOT NULL UNIQUE,
    target_name   VARCHAR(200) NOT NULL,
    target_type   VARCHAR(20)  NOT NULL CHECK (target_type IN ('local','nas','cloud')),
    path_template VARCHAR(500),
    is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. backup_jobs — log ผลลัพธ์ backup ทุก job
-- ============================================================
CREATE TABLE IF NOT EXISTS backup_jobs (
    job_id           BIGSERIAL    PRIMARY KEY,
    server_id        INT          NOT NULL REFERENCES servers(server_id),
    target_id        INT          NOT NULL REFERENCES backup_targets(target_id),
    database_name    VARCHAR(200) NOT NULL,
    backup_type      VARCHAR(20)  NOT NULL DEFAULT 'FULL'
                     CHECK (backup_type IN ('FULL','DIFF','LOG')),
    status           VARCHAR(20)  NOT NULL
                     CHECK (status IN ('ok','warn','fail','running')),
    start_time       TIMESTAMPTZ  NOT NULL,
    end_time         TIMESTAMPTZ,
    duration_seconds INT          GENERATED ALWAYS AS (
                         EXTRACT(EPOCH FROM (end_time - start_time))::INT
                     ) STORED,
    file_size_bytes  BIGINT,
    backup_file_path VARCHAR(1000),
    error_code       INT,
    message          TEXT,
    machine_name     VARCHAR(200),
    script_version   VARCHAR(50),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_backup_jobs_start_time
    ON backup_jobs (start_time DESC);

CREATE INDEX IF NOT EXISTS idx_backup_jobs_server_start
    ON backup_jobs (server_id, start_time DESC);

CREATE INDEX IF NOT EXISTS idx_backup_jobs_status
    ON backup_jobs (status, start_time DESC);

CREATE INDEX IF NOT EXISTS idx_backup_jobs_start_date
    ON backup_jobs (((start_time AT TIME ZONE 'Asia/Bangkok')::DATE));

-- ============================================================
-- 4. alert_rules — กำหนด threshold สำหรับแจ้งเตือน
-- ============================================================
CREATE TABLE IF NOT EXISTS alert_rules (
    rule_id         SERIAL      PRIMARY KEY,
    rule_name       VARCHAR(200) NOT NULL,
    server_id       INT          REFERENCES servers(server_id),
    target_id       INT          REFERENCES backup_targets(target_id),
    alert_type      VARCHAR(50)  NOT NULL
                    CHECK (alert_type IN ('no_backup','duration_exceed','size_drop','consecutive_fail')),
    threshold_value INT,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Function: updated_at trigger
-- ============================================================
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_servers_updated_at ON servers;
CREATE TRIGGER trg_servers_updated_at
    BEFORE UPDATE ON servers
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
