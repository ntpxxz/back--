# ==============================================================
#  Backup-MsSql-PG.ps1
#  Backup SQL Server databases แล้วส่ง log ไปยัง REST API
#  (API เชื่อม PostgreSQL backup_monitor)
#
#  วิธีใช้:
#    .\Backup-MsSql-PG.ps1 -ServerName "SQLSRV01" -TargetCode "local"
#    .\Backup-MsSql-PG.ps1 -ServerName "SQLSRV01" -TargetCode "nas"
#    .\Backup-MsSql-PG.ps1 -ServerName "SQLSRV01" -TargetCode "local" -BackupType DIFF
# ==============================================================
[CmdletBinding()]
param (
    [Parameter(Mandatory = $true)]
    [string]$ServerName,               # ต้องตรงกับ servers.server_name ใน DB

    [Parameter(Mandatory = $true)]
    [ValidateSet('local', 'nas')]
    [string]$TargetCode,

    [ValidateSet('FULL', 'DIFF', 'LOG')]
    [string]$BackupType = 'FULL',

    [string]$SqlInstance = $env:COMPUTERNAME,   # หรือ 'HOST\INSTANCE'

    [string]$BackupRootPath = '',     # ถ้าว่างจะใช้ default ตาม TargetCode

    [string]$ApiBase = 'http://192.168.101.225:3001/api',

    [string]$ScriptVersion = '1.0.0',

    [int]$ApiTimeoutSec = 30
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ==============================================================
# Config
# ==============================================================
$DefaultPaths = @{
    local = 'D:\Backup'
    nas   = '\\NAS01\Backup'
}
if ([string]::IsNullOrWhiteSpace($BackupRootPath)) {
    $BackupRootPath = $DefaultPaths[$TargetCode]
}
$MachineName = $env:COMPUTERNAME

# ==============================================================
# Helper: ส่ง log ไป API
# ==============================================================
function Send-BackupLog {
    param (
        [string]   $DatabaseName,
        [string]   $Status,
        [datetime] $StartTime,
        [datetime] $EndTime,
        [long]     $FileSizeBytes = 0,
        [string]   $FilePath = '',
        [int]      $ErrorCode = 0,
        [string]   $Message = ''
    )

    $body = [ordered]@{
        serverName     = $ServerName
        targetCode     = $TargetCode
        databaseName   = $DatabaseName
        backupType     = $BackupType
        status         = $Status
        startTime      = $StartTime.ToUniversalTime().ToString('o')
        endTime        = $EndTime.ToUniversalTime().ToString('o')
        fileSizeBytes  = if ($FileSizeBytes -gt 0) { $FileSizeBytes } else { $null }
        backupFilePath = if ($FilePath) { $FilePath }   else { $null }
        errorCode      = if ($ErrorCode -ne 0) { $ErrorCode } else { $null }
        message        = $Message
        machineName    = $MachineName
        scriptVersion  = $ScriptVersion
    } | ConvertTo-Json -Depth 2

    try {
        $response = Invoke-RestMethod `
            -Uri            "$ApiBase/jobs" `
            -Method         POST `
            -ContentType    'application/json; charset=utf-8' `
            -Body           ([System.Text.Encoding]::UTF8.GetBytes($body)) `
            -TimeoutSec     $ApiTimeoutSec

        Write-Host "    [API] OK  JobID=$($response.jobId)" -ForegroundColor DarkGray
    }
    catch {
        $errMsg = $_.Exception.Message
        Write-Warning "    [API] Failed: $errMsg"

        # Fallback: เขียน log ไฟล์เผื่อ API ล่ม
        $fallbackLog = Join-Path $BackupRootPath "api_fallback_$(Get-Date -Format 'yyyyMMdd').log"
        try {
            "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') | $ServerName | $DatabaseName | $Status | API_ERROR: $errMsg" |
            Add-Content -Path $fallbackLog -Encoding UTF8
        }
        catch {
            Write-Warning "    [Fallback log] Cannot write: $($_.Exception.Message)"
        }
    }
}

# ==============================================================
# Helper: Format file size
# ==============================================================
function Format-FileSize([long]$bytes) {
    if ($bytes -ge 1GB) { return '{0:F2} GB' -f ($bytes / 1GB) }
    if ($bytes -ge 1MB) { return '{0:F2} MB' -f ($bytes / 1MB) }
    return "$bytes B"
}

# ==============================================================
# Main
# ==============================================================
Write-Host ''
Write-Host '======================================' -ForegroundColor Cyan
Write-Host ' SQL Server Backup Script'             -ForegroundColor Cyan
Write-Host '======================================' -ForegroundColor Cyan
Write-Host "Server   : $ServerName  [$SqlInstance]"
Write-Host "Target   : $TargetCode  [$BackupRootPath]"
Write-Host "Type     : $BackupType"
Write-Host "API      : $ApiBase"
Write-Host "Started  : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host ''

# โหลด SQL module
if (Get-Module -Name SqlServer -ListAvailable -ErrorAction SilentlyContinue) {
    Import-Module SqlServer -ErrorAction Stop
}
else {
    Import-Module SQLPS -DisableNameChecking -ErrorAction Stop
}

# ตรวจสอบ API ก่อนเริ่ม
try {
    $health = Invoke-RestMethod -Uri "$ApiBase/health" -TimeoutSec 10
    Write-Host "[API Health] $($health.status)  db_time=$($health.db_time)" -ForegroundColor DarkGreen
}
catch {
    Write-Warning "[API Health] Cannot reach API: $($_.Exception.Message)"
    Write-Warning "Backup will continue but logs may not be recorded."
}
Write-Host ''

# ดึง database list — ข้าม system databases
$databases = (Get-SqlDatabase -ServerInstance $SqlInstance |
    Where-Object {
        $_.Status -eq 'Normal' -and
        $_.Name -notin @('master', 'model', 'msdb', 'tempdb', 'distribution')
    }).Name

if (-not $databases -or $databases.Count -eq 0) {
    Write-Warning 'No user databases found. Exiting.'
    exit 0
}

Write-Host "Databases ($($databases.Count)): $($databases -join ', ')"
Write-Host ''

# สร้างโฟลเดอร์ปลายทาง
$dateStr = Get-Date -Format 'yyyy-MM-dd'
$targetDir = Join-Path $BackupRootPath "$ServerName\$dateStr"
if (-not (Test-Path $targetDir)) {
    New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
    Write-Host "Created folder: $targetDir" -ForegroundColor DarkGray
}

# ============================================================
# Loop backup แต่ละ database
# ============================================================
$results = @{ ok = 0; warn = 0; fail = 0 }

foreach ($dbName in $databases) {
    $startTime = Get-Date
    $ext = if ($BackupType -eq 'LOG') { 'trn' } else { 'bak' }
    $stamp = Get-Date -Format 'HHmmss'
    $fileName = "{0}_{1}_{2}.{3}" -f $dbName, $BackupType, $stamp, $ext
    $filePath = Join-Path $targetDir $fileName

    Write-Host "  [$dbName]" -NoNewline -ForegroundColor White

    try {
        # ทำ backup ตาม type
        switch ($BackupType) {
            'FULL' {
                Backup-SqlDatabase `
                    -ServerInstance  $SqlInstance `
                    -Database        $dbName `
                    -BackupFile      $filePath `
                    -BackupAction    Database `
                    -CompressionOption On `
                    -Checksum
            }
            'DIFF' {
                Backup-SqlDatabase `
                    -ServerInstance  $SqlInstance `
                    -Database        $dbName `
                    -BackupFile      $filePath `
                    -BackupAction    Database `
                    -Incremental `
                    -CompressionOption On `
                    -Checksum
            }
            'LOG' {
                Backup-SqlDatabase `
                    -ServerInstance  $SqlInstance `
                    -Database        $dbName `
                    -BackupFile      $filePath `
                    -BackupAction    Log `
                    -CompressionOption On
            }
        }

        $endTime = Get-Date
        $fileSize = if (Test-Path $filePath) { (Get-Item $filePath).Length } else { 0L }
        $elapsed = [math]::Round(($endTime - $startTime).TotalSeconds)
        $sizeStr = Format-FileSize $fileSize

        Write-Host "  OK  $sizeStr  ${elapsed}s" -ForegroundColor Green

        Send-BackupLog `
            -DatabaseName   $dbName `
            -Status         'ok' `
            -StartTime      $startTime `
            -EndTime        $endTime `
            -FileSizeBytes  $fileSize `
            -FilePath       $filePath `
            -Message        "Backup completed. Size: $sizeStr, Duration: ${elapsed}s"

        $results.ok++

    }
    catch {
        $endTime = Get-Date
        $errMsg = $_.Exception.Message
        $errCode = if ($null -ne $_.Exception.HResult) { $_.Exception.HResult } else { -1 }

        Write-Host "  FAIL  $errMsg" -ForegroundColor Red

        Send-BackupLog `
            -DatabaseName   $dbName `
            -Status         'fail' `
            -StartTime      $startTime `
            -EndTime        $endTime `
            -ErrorCode      $errCode `
            -Message        $errMsg

        $results.fail++
    }
}

# ============================================================
# Summary
# ============================================================
Write-Host ''
Write-Host '======================================' -ForegroundColor Cyan
Write-Host ' Summary'                              -ForegroundColor Cyan
Write-Host '======================================' -ForegroundColor Cyan
Write-Host "  Success  : $($results.ok)"   -ForegroundColor Green
Write-Host "  Warning  : $($results.warn)" -ForegroundColor Yellow
Write-Host "  Failed   : $($results.fail)" -ForegroundColor Red
Write-Host "  Finished : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host ''

if ($results.fail -gt 0) { exit 1 } else { exit 0 }
