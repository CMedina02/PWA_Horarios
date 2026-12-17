param([switch]$Install)
$ErrorActionPreference = 'Stop'
$receiverScript = Join-Path $PSScriptRoot 'receiver.mjs'
$node = (Get-Command node.exe -ErrorAction Stop).Source
if (-not $Install) {
  & $node $receiverScript --setup
  exit $LASTEXITCODE
}
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $receiverScript + '"') -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $account
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Estroktor Studio - Recepcion' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Recepción local de archivos de asistencia.' -Force | Out-Null
Start-ScheduledTask -TaskName 'Estroktor Studio - Recepcion'
Write-Host 'Recepción programada para el inicio de sesión de este usuario.'

