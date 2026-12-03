# ==============================================================================
# Backup-MsSql-SqlServer.ps1 v2.0
# SQL Server Backup Script with JWT API Authentication
#
# Usage:
#   .\Backup-MsSql-SqlServer.ps1 -ServerName "SQLSRV01" -TargetCode "local"
#   .\Backup-MsSql-SqlServer.ps1 -ServerName "SQLSRV01" -TargetCode "nas" -BackupType DIFF
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory = $true)]
    [string]$ServerName,

    [Parameter(Mandatory = $true)]
    [ValidateSet('local', 'nas')]
    [string]$TargetCode,

    [ValidateSet('FULL', 'DIFF', 'LOG', 'COPY_ONLY')]
    [string]$BackupType = 'FULL',

    [string]$SqlInstance = $env:COMPUTERNAME,

    [string]$BackupRootPath = '',

    [string]$ApiBase = 'http://192.168.101.222:3114/api',

    [string]$ApiUsername = 'operator',

    [string]$ApiPassword = $env:BACKUP_API_PASSWORD,

    [string]$ScriptVersion = '2.0.0',

    [int]$ApiTimeoutSec = 30,

    [switch]$SkipApi = $false
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ==============================================================================
# Configuration
# ==============================================================================
$DefaultPaths = @{
    local = 'D:\Backup'
    nas   = '\\NAS01\Backup'
}

if ([string]::IsNullOrWhiteSpace($BackupRootPath)) {
    $BackupRootPath = $DefaultPaths[$TargetCode]
}

$MachineName = $env:COMPUTERNAME
$LogDir = Join-Path $BackupRootPath 'logs'
$FallbackLogFile = Join-Path $LogDir "fallback_$(Get-Date -Format 'yyyyMMdd').log"

# ==============================================================================
# Helper Functions
# ==============================================================================

function Initialize-Logging {
    if (-not (Test-Path $LogDir)) {
        New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
    }
}

function Write-Log {
    param([string]$Message, [ValidateSet('Info', 'Warning', 'Error')]$Level = 'Info')
    $timestamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    $logMsg = "[$timestamp] [$Level] $Message"
    Write-Host $logMsg
    Add-Content -Path $FallbackLogFile -Value $logMsg -Encoding UTF8 -ErrorAction SilentlyContinue
}

function Get-ApiToken {
    if ($SkipApi) { return $null }
    if ([string]::IsNullOrWhiteSpace($ApiPassword)) {
        Write-Warning 'API password not set in BACKUP_API_PASSWORD environment variable'
        return $null
    }

    try {
        $body = @{
            username = $ApiUsername
            password = $ApiPassword
        } | ConvertTo-Json

        $response = Invoke-RestMethod `
            -Uri "$ApiBase/auth/login" `
            -Method POST `
            -ContentType 'application/json' `
            -Body $body `
            -TimeoutSec $ApiTimeoutSec `
            -ErrorAction Stop

        return $response.token
    }
    catch {
        Write-Log "Failed to authenticate with API: $($_.Exception.Message)" -Level Warning
        return $null
    }
}

function Send-BackupLog {
    param (
        [string]$DatabaseName,
        [string]$Status,
        [datetime]$StartTime,
        [datetime]$EndTime,
        [long]$FileSizeBytes = 0,
        [string]$FilePath = '',
        [string]$Message = ''
    )

    if ($SkipApi) { return }

    $token = Get-ApiToken
    if ([string]::IsNullOrWhiteSpace($token)) {
        Write-Log "Skipping API log: no valid token" -Level Warning
        return
    }

    try {
        $body = @{
            serverName    = $ServerName
            targetCode    = $TargetCode
            databaseName  = $DatabaseName
            backupType    = $BackupType
            status        = $Status
            startTime     = $StartTime.ToUniversalTime().ToString('o')
            endTime       = $EndTime.ToUniversalTime().ToString('o')
            fileSizeBytes = if ($FileSizeBytes -gt 0) { $FileSizeBytes } else { $null }
            backupFilePath = if ($FilePath) { $FilePath } else { $null }
            message       = $Message
            machineName   = $MachineName
            scriptVersion = $ScriptVersion
        } | ConvertTo-Json

        $headers = @{ Authorization = "Bearer $token" }

        $response = Invoke-RestMethod `
            -Uri "$ApiBase/jobs" `
            -Method POST `
            -ContentType 'application/json' `
            -Body $body `
            -Headers $headers `
            -TimeoutSec $ApiTimeoutSec `
            -ErrorAction Stop

        Write-Log "API log recorded: JobID=$($response.jobId)"
    }
    catch {
        Write-Log "Failed to send backup log to API: $($_.Exception.Message)" -Level Warning
    }
}

function Format-FileSize {
    param([long]$Bytes)
    if ($Bytes -ge 1GB) { return '{0:F2} GB' -f ($Bytes / 1GB) }
    if ($Bytes -ge 1MB) { return '{0:F2} MB' -f ($Bytes / 1MB) }
    return "$Bytes B"
}

function Test-ApiHealth {
    if ($SkipApi) { return $true }

    try {
        $response = Invoke-RestMethod `
            -Uri "$ApiBase/health" `
            -TimeoutSec 10 `
            -ErrorAction Stop

        Write-Log "API Health: $($response.status)" -Level Info
        return $response.status -eq 'healthy'
    }
    catch {
        Write-Log "API Health Check failed: $($_.Exception.Message)" -Level Warning
        return $false
    }
}

# ==============================================================================
# Main Script
# ==============================================================================

Initialize-Logging

Write-Host ''
Write-Host '============================================' -ForegroundColor Cyan
Write-Host ' SQL Server Backup (v2.0)'                  -ForegroundColor Cyan
Write-Host '============================================' -ForegroundColor Cyan
Write-Host "Server   : $ServerName [$SqlInstance]"
Write-Host "Target   : $TargetCode [$BackupRootPath]"
Write-Host "Type     : $BackupType"
Write-Host "API      : $ApiBase"
Write-Host "Started  : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host ''

# Load SQL module
try {
    if (Get-Module -Name SqlServer -ListAvailable -ErrorAction SilentlyContinue) {
        Import-Module SqlServer -ErrorAction Stop
    }
    else {
        Import-Module SQLPS -DisableNameChecking -ErrorAction Stop
    }
}
catch {
    Write-Log "Failed to load SQL module: $($_.Exception.Message)" -Level Error
    throw
}

# Test API health
Test-ApiHealth | Out-Null

# Get databases
$databases = @(Get-SqlDatabase -ServerInstance $SqlInstance |
    Where-Object {
        $_.Status -eq 'Normal' -and
        $_.Name -notin @('master', 'model', 'msdb', 'tempdb', 'distribution')
    }).Name

if ($databases.Count -eq 0) {
    Write-Log 'No user databases found' -Level Warning
    exit 0
}

Write-Log "Found $($databases.Count) databases: $($databases -join ', ')" -Level Info

# Create target directory
$dateStr = Get-Date -Format 'yyyy-MM-dd'
$targetDir = Join-Path $BackupRootPath "$ServerName\$dateStr"
if (-not (Test-Path $targetDir)) {
    New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
    Write-Log "Created directory: $targetDir"
}

# Backup each database
$results = @{ ok = 0; warn = 0; fail = 0; total = 0 }

foreach ($dbName in $databases) {
    $results.total++
    $backupStartTime = Get-Date
    $ext = if ($BackupType -eq 'LOG') { 'trn' } else { 'bak' }
    $stamp = Get-Date -Format 'HHmmss'
    $fileName = "{0}_{1}_{2}.{3}" -f $dbName, $BackupType, $stamp, $ext
    $filePath = Join-Path $targetDir $fileName

    Write-Host "  [$dbName] ... " -NoNewline

    try {
        switch ($BackupType) {
            'FULL' {
                Backup-SqlDatabase `
                    -ServerInstance $SqlInstance `
                    -Database $dbName `
                    -BackupFile $filePath `
                    -BackupAction Database `
                    -CompressionOption On `
                    -Checksum
            }
            'DIFF' {
                Backup-SqlDatabase `
                    -ServerInstance $SqlInstance `
                    -Database $dbName `
                    -BackupFile $filePath `
                    -BackupAction Database `
                    -Incremental `
                    -CompressionOption On `
                    -Checksum
            }
            'LOG' {
                Backup-SqlDatabase `
                    -ServerInstance $SqlInstance `
                    -Database $dbName `
                    -BackupFile $filePath `
                    -BackupAction Log `
                    -CompressionOption On `
                    -Checksum
            }
            'COPY_ONLY' {
                Backup-SqlDatabase `
                    -ServerInstance $SqlInstance `
                    -Database $dbName `
                    -BackupFile $filePath `
                    -BackupAction Database `
                    -CompressionOption On `
                    -Checksum `
                    -CopyOnly
            }
        }

        $backupEndTime = Get-Date
        $fileSize = (Get-Item $filePath).Length
        $duration = ($backupEndTime - $backupStartTime).TotalSeconds
        $formattedSize = Format-FileSize $fileSize

        Write-Host "OK ($formattedSize, ${duration}s)" -ForegroundColor Green
        Write-Log "$dbName backup success: $formattedSize in ${duration}s"

        Send-BackupLog -DatabaseName $dbName -Status 'ok' `
            -StartTime $backupStartTime -EndTime $backupEndTime `
            -FileSizeBytes $fileSize -FilePath $filePath `
            -Message "$formattedSize, duration ${duration}s"

        $results.ok++
    }
    catch {
        $backupEndTime = Get-Date
        $errMsg = $_.Exception.Message

        Write-Host "FAIL: $errMsg" -ForegroundColor Red
        Write-Log "ERROR: $dbName backup failed: $errMsg" -Level Error

        Send-BackupLog -DatabaseName $dbName -Status 'fail' `
            -StartTime $backupStartTime -EndTime $backupEndTime `
            -Message $errMsg

        $results.fail++
    }
}

# Summary
Write-Host ''
Write-Host '============================================' -ForegroundColor Cyan
Write-Host " Summary"                                   -ForegroundColor Cyan
Write-Host '============================================' -ForegroundColor Cyan
Write-Host "  OK:    $($results.ok)" -ForegroundColor Green
Write-Host "  Fail:  $($results.fail)" -ForegroundColor $(if ($results.fail -eq 0) { 'Green' } else { 'Red' })
Write-Host "  Total: $($results.total)"
Write-Host "  Completed: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host ''

if ($results.fail -eq 0) {
    exit 0
}
else {
    exit 1
}
