<#
.SYNOPSIS
  Installation guidée de Plex Remote (et, au choix, de HTPC Companion). Lancée par un double-clic sur Setup.cmd.

.DESCRIPTION
  Se relance en administrateur, détecte le compte de la télé et le jeton Plex, propose l'ampli Denon et HTPC Companion,
  appelle deploy\Install.ps1, puis affiche l'adresse et son QR code pour le téléphone. Relancer pour mettre à jour :
  les valeurs déjà installées sont reprises. Compatible Windows PowerShell 5.1.

.EXAMPLE
  .\Setup.ps1 -CheckOnly   # affiche ce qui est détecté, n'installe rien
  .\Setup.ps1 -Yes         # aucune question : valeurs détectées, sans HTPC Companion
#>
param([switch]$Yes, [switch]$CheckOnly, [switch]$Pause)
$ErrorActionPreference = 'Stop'
$PlexUrl = 'http://127.0.0.1:32400'
$Port = 5180
$CompanionRepo = 'hashcode-adrien/htpc-companion'
$French = [Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'fr'
function T([string]$Fr, [string]$En) { if ($French) { $Fr } else { $En } }
function Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }
function Ask([string]$Question, [string]$Default) {
    if ($Yes -or $CheckOnly) { return $Default }
    $answer = (Read-Host $(if ($Default) { "$Question [$Default]" } else { $Question })).Trim()
    if ($answer) { $answer } else { $Default }
}
function Confirm-Choice([string]$Question) { (Ask "$Question (o/y = $(T 'oui' 'yes'))" 'n') -match '^[oOyY]' }

# ---------- Détection ----------
function Get-ProcessOwner([string]$Name) {
    Get-Process -Name $Name -IncludeUserName -ErrorAction SilentlyContinue | Where-Object UserName | Select-Object -First 1 -ExpandProperty UserName
}
function Read-Json([string]$Path) { if (Test-Path $Path) { Get-Content $Path -Raw -Encoding UTF8 | ConvertFrom-Json } }

# Compte de la télé : tâche déjà installée, sinon propriétaire de Plex HTPC, sinon session affichée à l'écran.
function Find-TvAccount {
    $task = Get-ScheduledTask -TaskName 'PlexRemote' -ErrorAction SilentlyContinue
    if ($task) { return $task.Principal.UserId }
    $owner = Get-ProcessOwner 'Plex HTPC'
    if ($owner) { return $owner }
    (Get-CimInstance Win32_ComputerSystem).UserName
}

# 'ok', 'refused' (jeton refusé) ou 'down' (serveur injoignable).
function Test-PlexToken([string]$Token) {
    try {
        Invoke-WebRequest "$PlexUrl/library/sections" -Headers @{ 'X-Plex-Token' = $Token } -UseBasicParsing -TimeoutSec 10 | Out-Null
        return 'ok'
    }
    catch { if ($_.Exception.Response) { return 'refused' } else { return 'down' } }
}

# Jeton : valeur installée, sinon registre des comptes connectés (celui qui fait tourner le serveur Plex d'abord). Chacun est essayé.
function Find-PlexToken {
    $installed = (Read-Json (Join-Path $env:ProgramData 'PlexRemote\secrets.json')).Plex.Token
    if ($installed -and (Test-PlexToken $installed) -eq 'ok') { return $installed }
    $sids = @()
    $owner = Get-ProcessOwner 'Plex Media Server'
    if ($owner) { $sids += (New-Object Security.Principal.NTAccount $owner).Translate([Security.Principal.SecurityIdentifier]).Value }
    $sids += Get-ChildItem 'Registry::HKEY_USERS' -ErrorAction SilentlyContinue | Where-Object PSChildName -match '^S-1-(5-21|12-1)-[\d-]+$' | ForEach-Object PSChildName
    foreach ($sid in $sids | Select-Object -Unique) {
        $key = Get-ItemProperty "Registry::HKEY_USERS\$sid\Software\Plex, Inc.\Plex Media Server" -ErrorAction SilentlyContinue
        if ($key.PlexOnlineToken -and (Test-PlexToken $key.PlexOnlineToken) -eq 'ok') { return $key.PlexOnlineToken }
    }
}

function Test-Receiver([string]$Address) {
    $client = New-Object Net.Sockets.TcpClient
    try { $client.ConnectAsync($Address, 23).Wait(3000) -and $client.Connected } catch { $false } finally { $client.Close() }
}

# Adresse du PC sur le réseau de la maison (carte avec passerelle, la plus prioritaire).
function Get-LanAddress {
    Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
        Sort-Object { $_.NetIPv4Interface.InterfaceMetric } | Select-Object -First 1
}

# ---------- HTPC Companion ----------
# Configuration de départ : l'exemple de la version téléchargée, adapté aux réponses. Tout se modifie ensuite (écran Réglages).
function New-CompanionConfig($Example, [string]$User, [string]$Receiver, [string]$HomeAssistantIp, [string]$Screensaver, [string]$PlexExe) {
    $Example.HtpcUser = $User
    if ($PlexExe) { $Example.Kiosk.Apps.plex.Launch = $PlexExe }
    if ($Receiver) { $Example.Output.Type = 'denon'; $Example.Output.Host = $Receiver }
    $Example.Unlock.Enabled = [bool]$HomeAssistantIp
    $Example.Unlock.HomeAssistantIp = $HomeAssistantIp
    $Example.Screensaver.Enabled = $Screensaver -ne 'none'
    if ($Screensaver -ne 'none') {
        $Example.Screensaver.Mode = $Screensaver
        $Example.Screensaver.WindowsHdr = if ($Screensaver -eq 'hdr') { 'on' } else { 'unchanged' }
    }
    $Example
}

# Télécharge la dernière version dans $Folder et vérifie son empreinte SHA-256 publiée par GitHub.
function Get-Companion([string]$Folder) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    $release = Invoke-RestMethod "https://api.github.com/repos/$CompanionRepo/releases/latest" -UseBasicParsing
    $asset = $release.assets | Where-Object name -like 'htpc-companion-*.zip' | Select-Object -First 1
    if (-not $asset) { throw (T 'Archive de HTPC Companion introuvable sur GitHub.' 'HTPC Companion archive not found on GitHub.') }
    Write-Host "$($asset.name) ($([int]($asset.size / 1MB)) MB)"
    $zip = Join-Path $Folder $asset.name
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing
    if ("sha256:$((Get-FileHash $zip -Algorithm SHA256).Hash)" -ne $asset.digest) { throw (T 'HTPC Companion : empreinte SHA-256 incorrecte.' 'HTPC Companion: wrong SHA-256.') }
    $target = Join-Path $Folder 'htpc-companion'
    Expand-Archive $zip $target
    $target
}

function Install-Companion([string]$User, [string]$Receiver) {
    $ip = ''
    do {
        $ip = Ask (T 'Adresse IP de Home Assistant, pour déverrouiller le PC à distance (Entrée : sans)' 'Home Assistant IP address, to unlock the PC remotely (Enter: none)') ''
        $parsed = $null
        $valid = -not $ip -or [Net.IPAddress]::TryParse($ip, [ref]$parsed)
        if (-not $valid) { Write-Warning (T 'Adresse IP attendue, par exemple 192.168.1.10.' 'IP address expected, for example 192.168.1.10.') }
    } while (-not $valid)
    do { $saver = (Ask (T "Écran de veille Apple TV : none (aucun), sdr, hdr (télécharge les vidéos, active le HDR de Windows)" 'Apple TV screensaver: none, sdr, hdr (downloads the videos, turns Windows HDR on)') 'none').ToLower() } while ($saver -notin 'none', 'sdr', 'hdr')

    # Dossier réservé aux administrateurs : ces scripts tournent avec leurs droits.
    $folder = Join-Path $env:ProgramFiles "PlexRemote-setup-$([guid]::NewGuid())"
    New-Item -ItemType Directory $folder | Out-Null
    try {
        $source = Get-Companion $folder
        $plexExe = Get-Process -Name 'Plex HTPC' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path
        $config = New-CompanionConfig (Read-Json (Join-Path $source 'config.example.json')) $User $Receiver $ip $saver $plexExe
        $config | ConvertTo-Json -Depth 10 | Set-Content (Join-Path $source 'config.json') -Encoding UTF8
        & (Join-Path $source 'Install.ps1')
    }
    finally { Remove-Item $folder -Recurse -Force -ErrorAction SilentlyContinue }
    if ($ip) { Write-Host (T "Home Assistant : valeurs à copier dans $env:ProgramData\HtpcCompanion\secrets\homeassistant-secrets.txt, puis https://github.com/$CompanionRepo#install (étape 5)." "Home Assistant: values to copy are in $env:ProgramData\HtpcCompanion\secrets\homeassistant-secrets.txt, then see https://github.com/$CompanionRepo#install (step 5).") -ForegroundColor Yellow }
}

# ---------- Droits administrateur ----------
$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host (T 'Droits administrateur requis : accepter la demande de Windows.' 'Administrator rights needed: accept the Windows prompt.')
    $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Pause')
    if ($Yes) { $arguments += '-Yes' }
    if ($CheckOnly) { $arguments += '-CheckOnly' }
    $process = Start-Process (Get-Process -Id $PID).Path -Verb RunAs -ArgumentList $arguments -Wait -PassThru
    exit $process.ExitCode
}

$code = 0
try {
    $source = Join-Path $PSScriptRoot 'publish'
    if (-not $CheckOnly -and -not (Test-Path (Join-Path $source 'PlexRemote.exe'))) {
        throw (T "Application absente de $source : utiliser l'archive de la page Releases, ou lancer deploy\Publish.ps1." "No application in ${source}: use the zip from the Releases page, or run deploy\Publish.ps1.")
    }

    Step (T 'Compte de la télé' 'TV account')
    $account = Find-TvAccount
    if (-not $account -and ($Yes -or $CheckOnly)) { throw (T 'Compte non détecté : ouvrir Plex HTPC sur la télé, puis relancer.' 'Account not detected: open Plex HTPC on the TV, then run this again.') }
    while ($true) {
        $account = Ask (T 'Compte Windows dont la session est affichée sur la télé' 'Windows account whose session is shown on the TV') $account
        $user = ("$account" -split '\\')[-1]
        if ($user -and (Get-LocalUser -Name $user -ErrorAction SilentlyContinue)) { break }
        $message = T "Compte local « $user » introuvable." "Local account '$user' not found."
        if ($Yes -or $CheckOnly) { throw $message }
        Write-Warning $message; $account = ''
    }
    Write-Host "OK : $user" -ForegroundColor Green

    Step (T 'Serveur Plex' 'Plex server')
    if ((Test-PlexToken '') -eq 'down') { throw (T "Plex Media Server ne répond pas sur $PlexUrl : le démarrer, puis relancer." "Plex Media Server does not answer on ${PlexUrl}: start it, then run this again.") }
    $token = Find-PlexToken
    if ($token) { Write-Host (T 'OK : jeton Plex détecté et accepté.' 'OK: Plex token found and accepted.') -ForegroundColor Green }
    elseif ($Yes -or $CheckOnly) { throw (T 'Jeton Plex non détecté : relancer sans -Yes pour le saisir.' 'Plex token not detected: run without -Yes to type it.') }
    while (-not $token) {
        Write-Host (T 'Jeton non détecté. Où le trouver :' 'Token not detected. Where to find it:') 'https://support.plex.tv/articles/204059436'
        $typed = [Net.NetworkCredential]::new('', (Read-Host (T 'Jeton Plex (masqué)' 'Plex token (hidden)') -AsSecureString)).Password.Trim()
        if ($typed -and (Test-PlexToken $typed) -eq 'ok') { $token = $typed } else { Write-Warning (T 'Jeton refusé par le serveur Plex.' 'The Plex server refused this token.') }
    }

    Step (T 'Ampli Denon ou Marantz (volume), facultatif' 'Denon or Marantz receiver (volume), optional')
    $companionConfig = Join-Path $env:ProgramData 'HtpcCompanion\config.json'
    $receiver = (Read-Json (Join-Path $env:ProgramData 'PlexRemote\secrets.json')).Denon.Host
    if (-not $receiver) { $receiver = (Read-Json $companionConfig).Output.Host }
    $receiver = Ask (T "Adresse IP de l'ampli (Entrée : garder la valeur affichée, sinon sans)" 'Receiver IP address (Enter: keep the value shown, otherwise none)') $receiver
    if (-not $receiver) { Write-Host (T 'Sans ampli.' 'No receiver.') }
    elseif (Test-Receiver $receiver) { Write-Host "OK : $receiver" -ForegroundColor Green }
    else { Write-Warning (T "$receiver ne répond pas (port 23) : vérifier l'adresse et le contrôle réseau de l'ampli. Valeur gardée." "$receiver does not answer (port 23): check the address and the receiver's network control. Value kept.") }

    Step (T 'HTPC Companion, facultatif' 'HTPC Companion, optional')
    $withCompanion = $false
    if (Test-Path $companionConfig) { Write-Host (T 'Déjà installé : laissé tel quel.' 'Already installed: left as is.') }
    else { $withCompanion = Confirm-Choice (T 'Installer aussi HTPC Companion (Plex toujours en plein écran, déverrouillage par Home Assistant, écran de veille) ?' 'Also install HTPC Companion (Plex always full screen, unlock from Home Assistant, screensaver)?') }

    if (-not $CheckOnly) {
        # HTPC Companion d'abord : Install.ps1 reprend la clé de son API pour l'écran Réglages.
        if ($withCompanion) {
            try { Install-Companion $user $receiver }
            catch { Write-Warning (T "HTPC Companion non installé : $($_.Exception.Message) Plex Remote s'installe quand même." "HTPC Companion not installed: $($_.Exception.Message) Plex Remote is installed anyway.") }
        }
        Step (T 'Installation de Plex Remote' 'Installing Plex Remote')
        & (Join-Path $PSScriptRoot 'deploy\Install.ps1') -User $user -PlexToken $token -DenonHost $receiver
    }

    Step (T 'Sur le téléphone' 'On the phone')
    $lan = Get-LanAddress
    $name = "http://$($env:COMPUTERNAME.ToLower()):$Port"
    if ($lan) {
        $url = "http://$(@($lan.IPv4Address)[0].IPAddress):$Port"
        . (Join-Path $PSScriptRoot 'deploy\QrCode.ps1')
        Show-QrCode $url
        Write-Host (T "Scanner ce code ou ouvrir $url (ou $name)," "Scan this code or open $url (or $name),") -ForegroundColor Green
        Write-Host (T "puis « Sur l'écran d'accueil » et choisir le code PIN dans Réglages (roue dentée)." "then 'Add to Home Screen' and choose the PIN code in Settings (gear icon).")
        if ($lan.NetProfile.NetworkCategory -eq 'Public') { Write-Warning (T 'Windows considère ce réseau comme public : le téléphone sera bloqué. Le passer en « privé » dans Paramètres > Réseau.' "Windows treats this network as public: the phone will be blocked. Set it to 'Private' in Settings > Network.") }
    }
    else { Write-Host (T "Ouvrir $name" "Open $name") -ForegroundColor Green }
    if ($CheckOnly) { Write-Host (T "`nVérification seulement : rien n'a été installé." "`nCheck only: nothing was installed.") -ForegroundColor Yellow }
}
catch { Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red; $code = 1 }
if ($Pause) { Read-Host (T "`nEntrée pour fermer" "`nPress Enter to close") | Out-Null }
exit $code
