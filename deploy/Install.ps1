#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Installe Plex Remote (serveur HTTP + API + touches clavier) et le lance dans la session qui affiche Plex HTPC.

.DESCRIPTION
  Pas de service Windows : un service tourne en session 0, sans bureau, et ne peut pas envoyer de touches à Plex HTPC.
  L'application (sans fenêtre) est lancée par la tâche planifiée « PlexRemote » à l'ouverture de session de -User,
  et relancée si elle s'arrête en erreur.
  - Programme : %ProgramFiles%\PlexRemote (copie de <dépôt>\publish, produit par deploy\Publish.ps1)
  - Données   : %ProgramData%\PlexRemote (secrets.json : jeton Plex ; logs\plex-remote.log)

.EXAMPLE
  .\Install.ps1 -User TV -DenonHost 192.168.1.20   # première installation (compte de la session affichée sur la télé)
  .\Install.ps1                     # mise à jour : compte repris de la tâche, ampli de secrets.json, jeton Plex des user-secrets
  .\Install.ps1 -PlexToken xxxx
  .\Install.ps1 -Uninstall
#>
param(
    [string]$User,
    [string]$DenonHost,
    [string]$PlexToken,
    [string]$HaToken,
    [string]$Source = (Join-Path (Split-Path $PSScriptRoot -Parent) 'publish'),
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$TaskName = 'PlexRemote'
$Port = 5180
$InstallDir = Join-Path $env:ProgramFiles 'PlexRemote'
$DataDir = Join-Path $env:ProgramData 'PlexRemote'
# Messages dans la langue de Windows (français, sinon anglais), comme l'application.
$French = [Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'fr'
function T([string]$Fr, [string]$En) { if ($French) { $Fr } else { $En } }
if (-not $User -and -not $Uninstall) {
    # Mise à jour : compte de la tâche déjà installée.
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($task) { $User = ($task.Principal.UserId -split '\\')[-1] }
    if (-not $User) { throw (T "-User <compte> requis : compte Windows dont la session s'affiche sur la télé." '-User <account> required: Windows account whose session is shown on the TV.') }
}
$Account = "$env:COMPUTERNAME\$User"

function Stop-PlexRemote {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    }
    Get-Process -Name 'PlexRemote' -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 1
}

if ($Uninstall) {
    Stop-PlexRemote
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host (T "Désinstallé. Données conservées dans $DataDir (à supprimer à la main si besoin)." "Uninstalled. Data kept in $DataDir (delete it by hand if needed).") -ForegroundColor Green
    return
}

if (-not (Test-Path (Join-Path $Source 'PlexRemote.exe'))) {
    throw (T "Rien à installer dans $Source : lancer d'abord deploy\Publish.ps1 (sans droits administrateur)." "Nothing to install in ${Source}: run deploy\Publish.ps1 first (no administrator rights needed).")
}

# Jeton Plex : paramètre, sinon user-secrets « plex-remote » du compte qui lance le script.
if (-not $PlexToken) {
    $userSecrets = Join-Path $env:APPDATA 'Microsoft\UserSecrets\plex-remote\secrets.json'
    if (Test-Path $userSecrets) { $PlexToken = (Get-Content $userSecrets -Raw | ConvertFrom-Json).'Plex:Token' }
}
$existing = Join-Path $DataDir 'secrets.json'
if (-not $PlexToken -and -not (Test-Path $existing)) {
    throw (T 'Jeton Plex introuvable : lancer Setup.cmd, ou -PlexToken <jeton>.' 'Plex token not found: run Setup.cmd, or use -PlexToken <token>.')
}

Write-Host (T "Arrêt de l'instance en cours…" 'Stopping the running instance…')
Stop-PlexRemote

Write-Host (T "Copie du programme dans $InstallDir…" "Copying the program to $InstallDir…")
New-Item -ItemType Directory -Force $InstallDir | Out-Null
robocopy $Source $InstallDir /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw (T "Copie en échec (robocopy $LASTEXITCODE)." "Copy failed (robocopy $LASTEXITCODE).") }

Write-Host (T "Données dans $DataDir (accès : administrateurs, SYSTEM, $Account)…" "Data in $DataDir (access: administrators, SYSTEM, $Account)…")
New-Item -ItemType Directory -Force (Join-Path $DataDir 'logs') | Out-Null
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
foreach ($rule in @(
        @('*S-1-5-32-544', 'FullControl'),   # Administrateurs
        @('*S-1-5-18', 'FullControl'),       # SYSTEM
        @($Account, 'Modify'))) {
    $id = if ($rule[0].StartsWith('*')) { New-Object System.Security.Principal.SecurityIdentifier $rule[0].TrimStart('*') } else { New-Object System.Security.Principal.NTAccount $rule[0] }
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule $id, $rule[1], $inherit, 'None', 'Allow'))
}
Set-Acl -Path $DataDir -AclObject $acl
# Jeton Home Assistant (bouton « Éteindre ») : -HaToken, sinon variable utilisateur HA_TOKEN, sinon valeur déjà installée.
if (-not $HaToken) { $HaToken = [Environment]::GetEnvironmentVariable('HA_TOKEN', 'User') }
$old = if (Test-Path $existing) { Get-Content $existing -Raw | ConvertFrom-Json } else { $null }
if (-not $PlexToken) { $PlexToken = $old.Plex.Token }
if (-not $HaToken) { $HaToken = $old.HomeAssistant.Token }
$secrets = @{ Plex = @{ Token = $PlexToken } }
if ($HaToken) { $secrets.HomeAssistant = @{ Token = $HaToken } }
# Ampli Denon (volume) : -DenonHost, sinon valeur déjà installée, sinon Output.Host de HTPC Companion.
if (-not $DenonHost) { $DenonHost = $old.Denon.Host }
$htpcConfig = Join-Path $env:ProgramData 'HtpcCompanion\config.json'
if (-not $DenonHost -and (Test-Path $htpcConfig)) { $DenonHost = (Get-Content $htpcConfig -Raw | ConvertFrom-Json).Output.Host }
if ($DenonHost) { $secrets.Denon = @{ Host = $DenonHost } }
else { Write-Warning (T 'Ampli Denon non configuré (-DenonHost) : pas de réglage du volume.' 'No Denon receiver configured (-DenonHost): no volume control.') }
# HTPC Companion (écran Réglages) : clé de son API d'administration (127.0.0.1 seulement), lue dans ses secrets (admin).
$htpcSettings = Join-Path $env:ProgramData 'HtpcCompanion\secrets\unlock-settings.json'
if (Test-Path $htpcSettings) {
    $htpc = Get-Content $htpcSettings -Raw | ConvertFrom-Json
    if ($htpc.AdminApiKey) {
        # Pas « $port » : PowerShell ignore la casse, ce serait $Port (5180) de l'application.
        $htpcPort = if ($htpc.ApiPort) { $htpc.ApiPort } else { 5098 }
        $secrets.HtpcCompanion = @{ AdminKey = $htpc.AdminApiKey; BaseUrl = "http://127.0.0.1:$htpcPort" }
    } else { Write-Warning (T 'HTPC Companion sans AdminApiKey : relancer son Install.ps1 -Only Unlock, puis ce script.' 'HTPC Companion has no AdminApiKey: run its Install.ps1 -Only Unlock, then this script again.') }
} else { Write-Host (T "HTPC Companion (facultatif) non installé, ou sans déverrouillage : ses réglages n'apparaîtront pas dans l'application." 'HTPC Companion (optional) not installed, or without unlock: its settings are not available in the app.') }
$secrets | ConvertTo-Json | Set-Content -Path $existing -Encoding utf8

$rule = Get-NetFirewallRule -DisplayName 'Plex Remote' -ErrorAction SilentlyContinue
if ($rule -and ($rule | Get-NetFirewallPortFilter).LocalPort -ne "$Port") {
    Write-Host (T "Pare-feu : règle existante corrigée (port $Port)…" "Firewall: existing rule corrected (port $Port)…")
    $rule | Set-NetFirewallRule -LocalPort $Port
}
if (-not $rule) {
    Write-Host (T "Pare-feu : ouverture du port $Port (réseaux privés)…" "Firewall: opening port $Port (private networks)…")
    New-NetFirewallRule -DisplayName 'Plex Remote' -Direction Inbound -Protocol TCP -LocalPort $Port -Profile Private -Action Allow | Out-Null
}

Write-Host (T "Tâche planifiée « $TaskName » (ouverture de session de $Account)…" "Scheduled task '$TaskName' (when $Account logs on)…")
$exe = Join-Path $InstallDir 'PlexRemote.exe'
$action = New-ScheduledTaskAction -Execute $exe -WorkingDirectory $InstallDir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $Account
$principal = New-ScheduledTaskPrincipal -UserId $Account -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority 5
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
    -Description "Plex Remote : télécommande web de Plex HTPC (http://$($env:COMPUTERNAME.ToLower()):$Port)." -Force | Out-Null

try {
    Start-ScheduledTask -TaskName $TaskName
}
catch {
    Write-Warning (T "Démarrage impossible maintenant ($($_.Exception.Message)) : il aura lieu à la prochaine ouverture de session de $Account." "Cannot start now ($($_.Exception.Message)): it will start the next time $Account logs on.")
    return
}

$status = $null
for ($i = 0; $i -lt 30 -and -not $status; $i++) {
    Start-Sleep -Milliseconds 500
    try { $status = Invoke-RestMethod "http://localhost:$Port/api/player/capabilities" -TimeoutSec 2 } catch { }
}
if (-not $status) {
    Write-Warning (T "Plex Remote ne répond pas. Journal : $DataDir\logs\plex-remote.log" "Plex Remote does not answer. Log: $DataDir\logs\plex-remote.log")
    return
}

$session = (Get-Process -Name 'PlexRemote' | Select-Object -First 1).SessionId
Write-Host (T "Plex Remote démarré (session $session) : http://$($env:COMPUTERNAME.ToLower()):$Port" "Plex Remote started (session $session): http://$($env:COMPUTERNAME.ToLower()):$Port") -ForegroundColor Green
if (-not $status.keyboard) {
    Write-Warning (T "Touches clavier indisponibles : la session $session n'est pas celle affichée à l'écran. La session de $Account doit être ouverte sur la console." "Keyboard buttons unavailable: session $session is not the one on screen. $Account must be logged on at the console.")
}
