param(
    [string]$Action = "Create"
)

$taskName = "Backup History Sync - svspd219"
$scriptPath = "D:\SAM\backuptrack\Sync-BackupHistory.ps1"
$args = '-SqlInstance "192.168.101.219" -SqlUser "DATALYZER" -SqlPassword "NMB54321" -ServerName "svspd219" -TargetCode "local"'

if ($Action -eq "Create") {
    # ลบ task เก่า
    $taskExists = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($taskExists) {
        Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
        Write-Host "ลบ task เก่าแล้ว" -ForegroundColor Yellow
    }

    # สร้าง Task Scheduler
    $trigger = New-ScheduledTaskTrigger -Daily -At 08:00
    $taskAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -File `"$scriptPath`" $args"
    $settings = New-ScheduledTaskSettingsSet -RunOnlyIfNetworkAvailable -Compatibility Win8
    Register-ScheduledTask -TaskName $taskName -Trigger $trigger -Action $taskAction -Settings $settings -RunLevel Highest -Force

    Write-Host "✅ Task Scheduler สร้างสำเร็จ!" -ForegroundColor Green
    Write-Host "Task Name: $taskName" -ForegroundColor Cyan
    Write-Host "Schedule: ทุกวัน 08:00" -ForegroundColor Cyan
}
elseif ($Action -eq "Delete") {
    $taskExists = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($taskExists) {
        Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
        Write-Host "❌ ลบ Task Scheduler สำเร็จ" -ForegroundColor Green
    }
}
elseif ($Action -eq "Test") {
    & $scriptPath -SqlInstance "192.168.101.219" -SqlUser "DATALYZER" -SqlPassword "NMB54321" -ServerName "svspd219" -TargetCode "local"
}
