param(
    [Parameter(Mandatory = $true)][string]$SqlInstance,
    [Parameter(Mandatory = $true)][string]$SqlUser,
    [Parameter(Mandatory = $true)][string]$SqlPassword,
    [Parameter(Mandatory = $false)][string]$ApiUrl = "http://192.168.101.222:3114/api",
    [string]$ServerName = "svspd219",
    [string]$TargetCode = "192.168.101.219",
    [int]$LookbackHours = 24
)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=== Backup History Sync (v1.1) ===" -ForegroundColor Cyan
Write-Host ""

if ([string]::IsNullOrEmpty($SqlPassword)) {
    Write-Error "Password required"
    exit 1
}

Write-Host "Step 1: SQL Connection Test" -ForegroundColor Cyan
try {
    $test = Invoke-Sqlcmd -ServerInstance $SqlInstance -Username $SqlUser -Password $SqlPassword -Query "SELECT 1" -ErrorAction Stop
    Write-Host "  [OK] Connected" -ForegroundColor Green
}
catch {
    Write-Host "  [ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host "Step 2: Query Backup Status (Last $LookbackHours hours)" -ForegroundColor Cyan

$sql = "SELECT TOP 10000 database_name, type, backup_start_date, backup_finish_date, backup_size, DATEDIFF(MINUTE, backup_start_date, ISNULL(backup_finish_date, GETDATE())) AS DurationMin, CASE WHEN is_damaged = 1 THEN 'FAILED' WHEN backup_finish_date IS NULL THEN 'RUNNING' ELSE 'SUCCESS' END AS BackupStatus FROM msdb.dbo.backupset WHERE backup_finish_date >= DATEADD(hour, -$LookbackHours, GETDATE()) AND database_name NOT IN ('master', 'model', 'msdb', 'tempdb') AND type IN ('D', 'I', 'L') ORDER BY backup_finish_date DESC"

try {
    $backups = Invoke-Sqlcmd -ServerInstance $SqlInstance -Username $SqlUser -Password $SqlPassword -Query $sql -ErrorAction Stop
    $count = if ($backups -is [array]) { $backups.Count } else { 1 }
    Write-Host "  [OK] Found $count records" -ForegroundColor Green
}
catch {
    Write-Host "  [ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

if ($count -eq 0) {
    Write-Host "  No backups found"
    exit 0
}

Write-Host ""
Write-Host "Backup Status:" -ForegroundColor Yellow

$successCount = 0
$failCount = 0
$runningCount = 0

foreach ($backup in $backups) {
    $status = $backup.BackupStatus

    if ($status -eq "SUCCESS") { $successCount++ }
    elseif ($status -eq "FAILED") { $failCount++ }
    elseif ($status -eq "RUNNING") { $runningCount++ }
}

Write-Host "  SUCCESS: $successCount" -ForegroundColor Green
if ($failCount -gt 0) {
    Write-Host "  FAILED: $failCount" -ForegroundColor Red
}
if ($runningCount -gt 0) {
    Write-Host "  RUNNING: $runningCount" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "Recent Backups:" -ForegroundColor Yellow

$displayCount = 0
foreach ($backup in $backups) {
    if ($displayCount -ge 15) { break }

    $db = $backup.database_name
    $type = if ($backup.type -eq "D") { "FULL" } elseif ($backup.type -eq "I") { "DIFF" } elseif ($backup.type -eq "L") { "LOG" } else { "FULL" }
    $sizeGB = [math]::Round($backup.backup_size / 1GB, 2)
    $duration = $backup.DurationMin
    $status = $backup.BackupStatus

    $statusColor = switch ($status) {
        "SUCCESS" { "Green" }
        "FAILED" { "Red" }
        "INCOMPLETE" { "Yellow" }
        "RUNNING" { "Cyan" }
        default { "White" }
    }

    $icon = switch ($status) {
        "SUCCESS" { "OK" }
        "FAILED" { "X" }
        "INCOMPLETE" { "?" }
        "RUNNING" { ">" }
        default { "-" }
    }

    Write-Host "  [$icon] $db ($type) $sizeGB GB ${duration}min $status" -ForegroundColor $statusColor
    $displayCount++
}

Write-Host ""
Write-Host "Step 3: Test API" -ForegroundColor Cyan
try {
    $health = Invoke-RestMethod -Uri "$ApiUrl/health" -Method GET -TimeoutSec 5 -ErrorAction Stop
    Write-Host "  [OK] API healthy" -ForegroundColor Green
}
catch {
    Write-Host "  [ERROR] API not responding" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Step 4: Send Successful Backups to API" -ForegroundColor Cyan

$sentCount = 0
$sendFailCount = 0
$batchSize = 500
$batch = [System.Collections.Generic.List[object]]::new()

foreach ($backup in $backups) {
    if ($backup.BackupStatus -ne "SUCCESS") { continue }

    $type = if ($backup.type -eq "D") { "FULL" } elseif ($backup.type -eq "I") { "DIFF" } elseif ($backup.type -eq "L") { "LOG" } else { "FULL" }

    $batch.Add(@{
            databaseName  = $backup.database_name
            backupType    = $type
            status        = "ok"
            startTime     = "{0:yyyy-MM-ddTHH:mm:ss}+07:00" -f $backup.backup_start_date
            endTime       = "{0:yyyy-MM-ddTHH:mm:ss}+07:00" -f $backup.backup_finish_date
            fileSizeBytes = [long]$backup.backup_size
        })

    if ($batch.Count -ge $batchSize) {
        $payload = @{ serverName = $ServerName; targetCode = $TargetCode; jobs = $batch.ToArray() } | ConvertTo-Json -Depth 5
        try {
            $r = Invoke-RestMethod -Uri "$ApiUrl/jobs/batch" -Method POST -ContentType "application/json" -Body $payload -TimeoutSec 30 -ErrorAction Stop
            Write-Host "  [BATCH] Sent $($batch.Count) records, inserted: $($r.inserted)" -ForegroundColor Green
            $sentCount += $r.inserted
        }
        catch {
            Write-Host "  [BATCH-FAIL] $($_.Exception.Message)" -ForegroundColor Red
            $sendFailCount += $batch.Count
        }
        $batch.Clear()
    }
}

# Flush remaining
if ($batch.Count -gt 0) {
    $payload = @{ serverName = $ServerName; targetCode = $TargetCode; jobs = $batch.ToArray() } | ConvertTo-Json -Depth 5
    try {
        $r = Invoke-RestMethod -Uri "$ApiUrl/jobs/batch" -Method POST -ContentType "application/json" -Body $payload -TimeoutSec 30 -ErrorAction Stop
        Write-Host "  [BATCH] Sent $($batch.Count) records, inserted: $($r.inserted)" -ForegroundColor Green
        $sentCount += $r.inserted
    }
    catch {
        Write-Host "  [BATCH-FAIL] $($_.Exception.Message)" -ForegroundColor Red
        $sendFailCount += $batch.Count
    }
}

Write-Host ""
Write-Host "=== SUMMARY ===" -ForegroundColor Cyan
Write-Host "SQL Server Backups:"
Write-Host "  Success: $successCount" -ForegroundColor Green
if ($failCount -gt 0) {
    Write-Host "  Failed: $failCount" -ForegroundColor Red
}
if ($runningCount -gt 0) {
    Write-Host "  Running: $runningCount" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "API Sync: Sent $sentCount backups" -ForegroundColor $(if ($sentCount -gt 0) { "Green" } else { "Yellow" })

if ($failCount -gt 0) {
    Write-Host ""
    Write-Host "WARNING: Failed backups detected!" -ForegroundColor Red
    exit 1
}
else {
    Write-Host "✅ Complete!" -ForegroundColor Green
    exit 0
}
