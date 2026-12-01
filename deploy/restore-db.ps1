# ============================================================
#  Backup Monitor — clone data: restore data\backup_monitor_*.dump
#  into the database configured in .env (REPLACES its contents)
#
#  Usage: powershell -ExecutionPolicy Bypass -File .\restore-db.ps1
#         ... -DumpFile data\backup_monitor_20261201_1137.dump
#         ... -DumpFile pg-backups\daily\backup_monitor-20261202.sql.gz   (scheduled backup)
#         ... -Force          (skip the confirmation prompt)
# ============================================================
param(
    [string]$DumpFile,
    [switch]$Force,
    [switch]$SkipRestart
)
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

$PgImage     = "postgres:15-alpine"
$PgImageTar  = "images\postgres-15-alpine.tar.gz"
$ApiImage    = "backuptrack-api:1.0.0"
# .sql.gz files come from pg_dump 18 (backup worker) - restore them with its psql 18
$BackupImage = "prodrigestivill/postgres-backup-local:latest"

# -- .env --
if (-not (Test-Path ".env")) { Write-Host "[x] .env not found - run deploy.ps1 first" -ForegroundColor Red; exit 1 }
$cfg = @{}
Get-Content ".env" | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object { $cfg[$Matches[1]] = $Matches[2].Trim() }
function Cfg($k, $d) { if ($cfg.ContainsKey($k) -and $cfg[$k]) { $cfg[$k] } else { $d } }
$DbNetwork = Cfg "DB_NETWORK" "db-net"
$DbHost    = Cfg "DB_HOST" "pg-main"
$DbPort    = Cfg "DB_PORT" "5432"
$DbName    = Cfg "DB_NAME" "backup_monitor"
$DbUser    = Cfg "DB_USER" "rootpg"
$DbPass    = Cfg "DB_PASSWORD" ""

# -- 1. Dump file --
if (-not $DumpFile) {
    $latest = Get-ChildItem "data\backup_monitor_*.dump" -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if (-not $latest) { Write-Host "[x] No data\backup_monitor_*.dump found" -ForegroundColor Red; exit 1 }
    $DumpFile = "data\$($latest.Name)"
}
if (-not (Test-Path $DumpFile)) { Write-Host "[x] $DumpFile not found" -ForegroundColor Red; exit 1 }
$DumpPath = (Resolve-Path $DumpFile).Path
$DumpDir  = Split-Path $DumpPath -Parent
$DumpName = Split-Path $DumpPath -Leaf
$IsSqlGz  = $DumpName -like "*.sql.gz"
if ($DumpName -like "*latest*") {
    Write-Host "[x] Pass the dated file (e.g. backup_monitor-20261202.sql.gz), not the *-latest link" -ForegroundColor Red; exit 1
}
if ($IsSqlGz) {
    docker image inspect $BackupImage 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "[x] $BackupImage not loaded - run setup-backup.ps1 first" -ForegroundColor Red; exit 1 }
}
Write-Host "[1/6] Dump file: $DumpName" -ForegroundColor Cyan
if (-not $IsSqlGz -and (Test-Path "$DumpFile.sha256")) {
    $expected = (Get-Content "$DumpFile.sha256").Split(" ")[0].TrimStart("*").ToLower()
    $actual = (Get-FileHash $DumpFile -Algorithm SHA256).Hash.ToLower()
    if ($expected -ne $actual) { Write-Host "[x] Checksum mismatch - file corrupted during copy" -ForegroundColor Red; exit 1 }
    Write-Host "    checksum OK"
}

if (-not $Force) {
    Write-Host ""
    Write-Host "  This REPLACES all data in database '$DbName' on ${DbHost}:${DbPort}" -ForegroundColor Yellow
    Write-Host "  (a backup of the current data is taken first)" -ForegroundColor Yellow
    $answer = Read-Host "  Type YES to continue"
    if ($answer -ne "YES") { Write-Host "Cancelled."; exit 1 }
}

# -- 2. pg client image --
Write-Host "[2/6] PostgreSQL client image" -ForegroundColor Cyan
docker image inspect $PgImage 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    if (-not (Test-Path $PgImageTar)) { Write-Host "[x] $PgImage missing and $PgImageTar not found" -ForegroundColor Red; exit 1 }
    docker load -i $PgImageTar
    if ($LASTEXITCODE -ne 0) { exit 1 }
}

# Runs a pg client tool against the target DB, with .\data mounted at /data
function Invoke-Pg {
    docker run --rm --network $DbNetwork --add-host "host.docker.internal:host-gateway" `
        -v "${PSScriptRoot}\data:/data" -e PGPASSWORD=$DbPass $PgImage @args
}

# -- 3. Safety backup of the target --
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$preName = "pre-restore_$stamp.dump"
Write-Host "[3/6] Backing up current data -> data\$preName" -ForegroundColor Cyan
Invoke-Pg pg_dump -h $DbHost -p $DbPort -U $DbUser -d $DbName -Fc --no-owner --no-acl -f "/data/$preName"
if ($LASTEXITCODE -ne 0) { Write-Host "[x] Backup of current data failed - nothing changed" -ForegroundColor Red; exit 1 }

# -- 4. Restore (single transaction: all or nothing) --
if (-not $SkipRestart) {
    Write-Host "    stopping backuptrack-api during restore"
    docker stop backuptrack-api 2>&1 | Out-Null
}
Write-Host "[4/6] Restoring $DumpName ..." -ForegroundColor Cyan
if ($IsSqlGz) {
    # Plain SQL dump: recreate the public schema, then replay the file - all in one transaction.
    # pg_dump 18 emits "SET transaction_timeout", which PostgreSQL < 17 rejects; drop that line.
    docker run --rm --network $DbNetwork --add-host "host.docker.internal:host-gateway" `
        -v "${DumpDir}:/in:ro" -e PGPASSWORD=$DbPass --entrypoint sh $BackupImage -c `
        "{ echo 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'; gunzip -c '/in/$DumpName' | sed '/^SET transaction_timeout/d'; } | psql -h '$DbHost' -p '$DbPort' -U '$DbUser' -d '$DbName' --single-transaction -v ON_ERROR_STOP=1 -q -o /dev/null"
}
else {
    docker run --rm --network $DbNetwork --add-host "host.docker.internal:host-gateway" `
        -v "${DumpDir}:/in:ro" -e PGPASSWORD=$DbPass $PgImage `
        pg_restore -h $DbHost -p $DbPort -U $DbUser -d $DbName `
        --clean --if-exists --no-owner --no-acl --single-transaction "/in/$DumpName"
}
$restoreOk = ($LASTEXITCODE -eq 0)
if (-not $restoreOk) {
    Write-Host "[x] Restore failed and was rolled back - existing data is unchanged" -ForegroundColor Red
    if (-not $SkipRestart) { docker start backuptrack-api 2>&1 | Out-Null }
    exit 1
}

# -- 5. Re-apply schema extras (trend function, indexes) on top of the restored data --
#    02 (seed rows) and 04 (default users) are skipped so the cloned data stays exact
Write-Host "[5/6] Re-applying schema extras (01, 03)" -ForegroundColor Cyan
docker run --rm --network $DbNetwork --add-host "host.docker.internal:host-gateway" `
    -v "${PSScriptRoot}:/pkg:ro" -e SQL_FILES="01_schema_docker.sql,03_trend_function.sql" `
    -e DB_HOST=$DbHost -e DB_PORT=$DbPort -e DB_NAME=$DbName -e DB_USER=$DbUser -e DB_PASSWORD=$DbPass `
    $ApiImage node /pkg/tools/db-init.js
if ($LASTEXITCODE -ne 0) { Write-Host "[!] sql re-apply failed (data is restored)" -ForegroundColor Yellow }

# -- 6. Verify + restart --
Write-Host "[6/6] Row counts" -ForegroundColor Cyan
Invoke-Pg psql -h $DbHost -p $DbPort -U $DbUser -d $DbName -c `
    "SELECT (SELECT count(*) FROM backup_jobs) AS backup_jobs, (SELECT count(*) FROM servers) AS servers, (SELECT count(*) FROM users) AS users, (SELECT max(start_time) FROM backup_jobs) AS latest_job;"
if (-not $SkipRestart) {
    docker start backuptrack-api 2>&1 | Out-Null
    Write-Host "    backuptrack-api started"
}
Write-Host ""
Write-Host "=== Clone complete ===" -ForegroundColor Green
Write-Host "  Previous data saved in data\$preName"
