<#
.SYNOPSIS
  Construit puis installe Plex Remote sur cette machine, sans intervention : publication (compte courant), puis
  Install.ps1 relancé en administrateur (sans invite si l'UAC est réglé ainsi, sinon une invite UAC).

.DESCRIPTION
  À lancer après chaque correctif. Le journal de l'installation est écrit dans deploy\last-install.log (ignoré par git).
  Échoue (code 1) si l'application ne répond pas ensuite.
#>
param([switch]$SkipPublish)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$log = Join-Path $PSScriptRoot 'last-install.log'

if (-not $SkipPublish) { & (Join-Path $PSScriptRoot 'Publish.ps1') }

$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
$install = Join-Path $PSScriptRoot 'Install.ps1'
Remove-Item $log -ErrorAction SilentlyContinue

if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    & $install *>&1 | Tee-Object -FilePath $log
}
else {
    # Hôte PowerShell du même type que le courant (pwsh ou powershell), élevé, journalisé dans un fichier.
    $shell = (Get-Process -Id $PID).Path
    $args2 = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "& '$install' *>&1 | Out-File -FilePath '$log' -Encoding utf8")
    $p = Start-Process -FilePath $shell -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList $args2
    if (Test-Path $log) { Get-Content $log }
    if ($p.ExitCode) { throw "Install.ps1 a échoué (code $($p.ExitCode)). Voir $log" }
}

$status = $null
for ($i = 0; $i -lt 20 -and -not $status; $i++) {
    try { $status = Invoke-RestMethod 'http://localhost:5180/api/player/capabilities' -TimeoutSec 2 } catch { Start-Sleep -Milliseconds 500 }
}
if (-not $status) { throw "Plex Remote ne répond pas après l'installation. Voir $log et %ProgramData%\PlexRemote\logs." }
Write-Host "Déployé : http://localhost:5180 répond (touches clavier : $($status.keyboard))." -ForegroundColor Green