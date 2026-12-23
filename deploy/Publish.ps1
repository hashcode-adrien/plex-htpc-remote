# Construit l'application (PWA + API) dans <dépôt>\publish. Sans droits administrateur.
# Ensuite, en administrateur : deploy\Install.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'publish'

Push-Location (Join-Path $root 'web')
try {
    npm install --no-fund --no-audit
    if ($LASTEXITCODE) { throw "npm install a échoué ($LASTEXITCODE)." }
    npm run build
    if ($LASTEXITCODE) { throw "Build de la PWA en échec ($LASTEXITCODE)." }
}
finally { Pop-Location }

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
dotnet publish (Join-Path $root 'backend\src\PlexRemote.Api') -c Release -o $out --nologo
if ($LASTEXITCODE) { throw "dotnet publish a échoué ($LASTEXITCODE)." }

Write-Host "Publié dans $out" -ForegroundColor Green
