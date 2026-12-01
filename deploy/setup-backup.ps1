# ============================================================
#  Backup Monitor — start scheduled PostgreSQL backups
#  Usage: powershell -ExecutionPolicy Bypass -File .\setup-backup.ps1
#  Reads DB_* and optional PG_BACKUP_* from .env
# ============================================================
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

$Image    = "prodrigestivill/postgres-backup-local:latest"
$ImageTar = "images\postgres-backup-local.tar.gz"

if (-not (Test-Path ".env")) { Write-Host "[x] .env not found - run deploy.ps1 first" -ForegroundColor Red; exit 1 }
$cfg = @{}
Get-Content ".env" | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object { $cfg[$Matches[1]] = $Matches[2].Trim() }
function Cfg($k, $d) { if ($cfg.ContainsKey($k) -and $cfg[$k]) { $cfg[$k] } else { $d } }
$BackupDir = Cfg "PG_BACKUP_DIR" ".\pg-backups"
$DbName    = Cfg "DB_NAME" "backup_monitor"
$Schedule  = Cfg "PG_BACKUP_SCHEDULE" "@daily"

# -- 1. Image --
Write-Host "[1/3] Backup image" -ForegroundColor Cyan
docker image inspect $Image 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    if (-not (Test-Path $ImageTar)) { Write-Host "[x] $Image missing and $ImageTar not found" -ForegroundColor Red; exit 1 }
    if (Test-Path "$ImageTar.sha256") {
        $expected = (Get-Content "$ImageTar.sha256").Split(" ")[0].TrimStart("*").ToLower()
        if ($expected -ne (Get-FileHash $ImageTar -Algorithm SHA256).Hash.ToLower()) {
            Write-Host "[x] Checksum mismatch - file corrupted during copy" -ForegroundColor Red; exit 1
        }
    }
    docker load -i $ImageTar
    if ($LASTEXITCODE -ne 0) { exit 1 }
}

# -- 2. Start --
Write-Host "[2/3] Starting backuptrack-pgbackup ($Schedule) -> $BackupDir" -ForegroundColor Cyan
New-Item -ItemType Directory -Force $BackupDir | Out-Null
docker compose -f docker-compose.backup.yml up -d
if ($LASTEXITCODE -ne 0) { exit 1 }

# -- 3. Wait for the first backup (BACKUP_ON_START) --
Write-Host "[3/3] Waiting for the first backup..." -ForegroundColor Cyan
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    $file = Get-ChildItem (Join-Path $BackupDir "daily") -Filter "$DbName-*.sql.gz" -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike "*latest*" } | Sort-Object LastWriteTime | Select-Object -Last 1
    if ($file -and $file.Length -gt 0) {
        Write-Host ""
        Write-Host "=== Backup is running ===" -ForegroundColor Green
        Write-Host ("  First backup : {0} ({1:N1} MB)" -f $file.FullName, ($file.Length / 1MB))
        Write-Host "  Schedule     : $Schedule (keep 7 daily / 4 weekly / 6 monthly)"
        Write-Host "  Logs         : docker logs backuptrack-pgbackup"
        exit 0
    }
}
Write-Host "[!] No backup file yet - check: docker logs backuptrack-pgbackup" -ForegroundColor Yellow
docker logs --tail 20 backuptrack-pgbackup
exit 1
