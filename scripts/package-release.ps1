# Builds the frontend, publishes a self-contained Windows exe, and zips it.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host '1/3 Interfeys yigilmoqda...'
Push-Location frontend
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
Pop-Location

Write-Host '2/3 Windows ilova (self-contained) yigilmoqda...'
$outDir = Join-Path $root 'release\MyStudio-win-x64'
if (Test-Path $outDir) { Remove-Item $outDir -Recurse -Force }
dotnet publish host/MyStudio.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -p:DebugSymbols=false -o $outDir
if ($LASTEXITCODE -ne 0) { throw 'Publish failed' }

Write-Host '3/3 Zip tayyorlanmoqda...'
$zip = Join-Path $root 'release\MyStudio-win-x64.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $outDir '*') -DestinationPath $zip
Write-Host "Tayyor: $zip"
