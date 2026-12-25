# Construit l'application (PWA + API) dans <dépôt>\publish. Sans droits administrateur.
# Ensuite, en administrateur : deploy\Install.ps1
# -Package : archive de version dist\plex-remote-<version>.zip (runtime .NET inclus, rien à installer sur le HTPC),
# produite par .github\workflows\release.yml ; publish\ n'est pas touché.
param([switch]$Package)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$project = Join-Path $root 'backend\src\PlexRemote.Api\PlexRemote.Api.csproj'
$out = Join-Path $root 'publish'
$options = @()
if ($Package) {
    $version = ([xml](Get-Content $project -Raw)).SelectSingleNode('//Version').InnerText
    $stage = Join-Path $root "dist\plex-remote-$version"
    if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
    $out = Join-Path $stage 'publish'
    $options = '-r', 'win-x64', '--self-contained', '-p:DebugType=none'
}

Push-Location (Join-Path $root 'web')
try {
    if ($Package) { npm ci --no-fund --no-audit } else { npm install --no-fund --no-audit }
    if ($LASTEXITCODE) { throw "npm install a échoué ($LASTEXITCODE)." }
    npm run build
    if ($LASTEXITCODE) { throw "Build de la PWA en échec ($LASTEXITCODE)." }
}
finally { Pop-Location }

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
dotnet publish $project -c Release -o $out --nologo @options
if ($LASTEXITCODE) { throw "dotnet publish a échoué ($LASTEXITCODE)." }

if ($Package) {
    New-Item -ItemType Directory -Force (Join-Path $stage 'deploy') | Out-Null
    foreach ($f in 'Install.ps1', 'QrCode.ps1') { Copy-Item (Join-Path $PSScriptRoot $f) (Join-Path $stage 'deploy') }
    foreach ($f in 'Setup.cmd', 'Setup.ps1', 'README.md', 'LICENSE') { Copy-Item (Join-Path $root $f) $stage }

    # Licences des bibliothèques incluses dans la PWA (dépendances de production) et du runtime .NET.
    $web = Join-Path $root 'web'
    $notices = @('Plex Remote includes the .NET runtime (MIT, https://github.com/dotnet/runtime) and these npm packages:')
    Push-Location $web
    try { $packages = npm ls --omit=dev --all --parseable | Select-Object -Skip 1 | Sort-Object -Unique } finally { Pop-Location }
    foreach ($dir in $packages) {
        $info = Get-Content (Join-Path $dir 'package.json') -Raw | ConvertFrom-Json
        $notices += "`n===== $($info.name) $($info.version) ($($info.license))"
        $file = Get-ChildItem $dir -File | Where-Object Name -match '^licen[sc]e' | Select-Object -First 1
        if ($file) { $notices += (Get-Content $file.FullName -Raw -Encoding UTF8).Trim() }
    }
    Set-Content (Join-Path $stage 'THIRD-PARTY-NOTICES.txt') $notices -Encoding UTF8

    Compress-Archive $stage "$stage.zip" -Force
    Write-Host "Archive : $stage.zip" -ForegroundColor Green
    return
}

Write-Host "Publié dans $out" -ForegroundColor Green
