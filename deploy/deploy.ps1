# ============================================================
#  Backup Monitor v1.0.0 — deploy on a new Windows server
#  Usage: powershell -ExecutionPolicy Bypass -File .\deploy.ps1
# ============================================================
# "Continue": in PowerShell 5.1, docker writing to stderr must not abort the script;
# every docker call below is checked with $LASTEXITCODE instead.
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

$ImageTar = "images\backuptrack-1.0.0.tar.gz"
$ApiImage = "backuptrack-api:1.0.0"

# -- 1. .env --
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "[!] Created .env from .env.example - edit DB_PASSWORD / JWT_SECRET / DB_HOST, then re-run." -ForegroundColor Yellow
    exit 1
}
$cfg = @{}
Get-Content ".env" | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object {
    $cfg[$Matches[1]] = $Matches[2].Trim()
}
if ((Get-Content ".env" -Raw) -match "CHANGE_ME") {
    Write-Host "[!] .env still contains CHANGE_ME values - set DB_PASSWORD and JWT_SECRET first." -ForegroundColor Red
    exit 1
}
function Cfg($k, $d) { if ($cfg.ContainsKey($k) -and $cfg[$k]) { $cfg[$k] } else { $d } }
$DbMode    = Cfg "DB_MODE" "external"
$DbNetwork = Cfg "DB_NETWORK" "db-net"
$DbHost    = Cfg "DB_HOST" "pg-main"
$DbPort    = Cfg "DB_PORT" "5432"
$DbName    = Cfg "DB_NAME" "backup_monitor"
$DbUser    = Cfg "DB_USER" "rootpg"
$DbPass    = Cfg "DB_PASSWORD" ""
$UiPort    = Cfg "UI_PORT" "3113"

# -- 2. Load images --
Write-Host "[1/4] Loading images..." -ForegroundColor Cyan
if (Test-Path "$ImageTar.sha256") {
    $expected = (Get-Content "$ImageTar.sha256").Split(" ")[0].TrimStart("*").ToLower()
    $actual = (Get-FileHash $ImageTar -Algorithm SHA256).Hash.ToLower()
    if ($expected -ne $actual) { Write-Host "[x] Checksum mismatch - file corrupted during copy" -ForegroundColor Red; exit 1 }
    Write-Host "    checksum OK"
}
docker load -i $ImageTar
if ($LASTEXITCODE -ne 0) { exit 1 }

# -- 3. Network --
Write-Host "[2/4] Network: $DbNetwork" -ForegroundColor Cyan
docker network inspect $DbNetwork 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    docker network create $DbNetwork | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "[x] Cannot create network $DbNetwork" -ForegroundColor Red; exit 1 }
}

# -- 4. Database --
Write-Host "[3/4] Database mode: $DbMode" -ForegroundColor Cyan
if ($DbMode -eq "bundled") {
    # schema is applied automatically from .\sql on first start
    docker compose --profile db up -d
    if ($LASTEXITCODE -ne 0) { exit 1 }
}
else {
    # DB_HOST may be a container name, host.docker.internal, or an IP/hostname
    $containers = docker ps --format "{{.Names}}"
    if ($containers -contains $DbHost) {
        Write-Host "    $DbHost is a running container"
        $nets = docker inspect -f "{{json .NetworkSettings.Networks}}" $DbHost
        if ($nets -notmatch "`"$DbNetwork`"") {
            Write-Host "    connecting $DbHost to $DbNetwork"
            docker network connect $DbNetwork $DbHost
        }
    }
    else {
        Write-Host "    $DbHost is not a container - connecting over TCP ${DbHost}:${DbPort}"
    }

    docker run --rm --network $DbNetwork --add-host "host.docker.internal:host-gateway" `
        -v "${PSScriptRoot}:/pkg:ro" `
        -e DB_HOST=$DbHost -e DB_PORT=$DbPort -e DB_NAME=$DbName -e DB_USER=$DbUser -e DB_PASSWORD=$DbPass `
        $ApiImage node /pkg/tools/db-init.js
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[x] Database init failed. Check DB_HOST / DB_PORT / DB_USER / DB_PASSWORD in .env" -ForegroundColor Red
        Write-Host "    If PostgreSQL is installed on Windows: listen_addresses='*' in postgresql.conf" -ForegroundColor Red
        Write-Host "    and allow Docker subnets in pg_hba.conf (see README-DEPLOY.md)" -ForegroundColor Red
        exit 1
    }
    docker compose up -d
    if ($LASTEXITCODE -ne 0) { exit 1 }
}

# -- 5. Verify --
Write-Host "[4/4] Waiting for API..." -ForegroundColor Cyan
for ($i = 0; $i -lt 30; $i++) {
    try {
        $h = Invoke-RestMethod -Uri "http://localhost:3114/api/health" -TimeoutSec 3
        if ($h.status -eq "healthy") {
            Write-Host ""
            Write-Host "=== Deploy complete ===" -ForegroundColor Green
            Write-Host "  Frontend : http://<server-ip>:$UiPort"
            Write-Host "  API      : http://<server-ip>:3114/api/health"
            Write-Host "  Logs     : docker compose logs -f"
            exit 0
        }
    } catch {}
    Start-Sleep -Seconds 2
}
Write-Host "[!] API not healthy yet - check: docker compose logs api" -ForegroundColor Yellow
exit 1
