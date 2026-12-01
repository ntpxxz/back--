-- ============================================================
--  Backup Monitor — users + alert_rules
--  (tables that exist in production but were missing from 01–03)
--  Idempotent: safe to re-run
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    user_id     SERIAL       PRIMARY KEY,
    username    VARCHAR(50)  NOT NULL UNIQUE,
    password    VARCHAR(255) NOT NULL,
    email       VARCHAR(255),
    full_name   VARCHAR(200),
    role        VARCHAR(20)  NOT NULL DEFAULT 'user',
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_rules (
    rule_id         SERIAL       PRIMARY KEY,
    rule_name       VARCHAR(200) NOT NULL,
    server_id       INT          REFERENCES servers(server_id),
    target_id       INT          REFERENCES backup_targets(target_id),
    alert_type      VARCHAR(50)  NOT NULL
                    CHECK (alert_type IN ('no_backup','duration_exceed','size_drop','consecutive_fail')),
    threshold_value INT,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Default accounts (same as the current server)
INSERT INTO users (username, password, full_name, role) VALUES
    ('admin',    'CHANGE_ME', 'System Administrator', 'admin'),
    ('operator', 'CHANGE_ME', 'Backup Operator',      'user')
ON CONFLICT (username) DO NOTHING;
