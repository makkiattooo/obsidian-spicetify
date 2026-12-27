<#
.SYNOPSIS
  Sets up Obsidian from nothing on Windows: installs Spicetify if it is missing, then the latest release of the theme.
.DESCRIPTION
  Spotify must already be installed with the installer from spotify.com (not the Microsoft Store) and have been opened once.
  Spicetify comes from its own official installer (github.com/spicetify/cli), which asks its own questions.
  The theme archive is checked against the SHA-256 GitHub reports. An existing Obsidian install is only updated.
.PARAMETER Package
  Install from a local archive instead of downloading. Needs -Version and -Sha256.
#>
[CmdletBinding()]
param(
  [string]$Package,
  [string]$Version,
  [string]$Sha256,
  [string]$SpicetifyInstaller = 'https://raw.githubusercontent.com/spicetify/cli/main/install.ps1'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repo = 'makkiattooo/obsidian-spicetify'

function Step($text) { Write-Host "==> $text" }

$temp = $null
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  if (-not (Test-Path -LiteralPath (Join-Path $env:APPDATA 'Spotify\Spotify.exe'))) {
    throw 'Spotify was not found. Install it from https://www.spotify.com/download/windows/ (not the Microsoft Store), sign in, then run this again.'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $env:APPDATA 'Spotify\prefs'))) {
    throw 'Open Spotify once and sign in, then run this again.'
  }

  $temp = Join-Path ([IO.Path]::GetTempPath()) ("obsidian-setup-" + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $temp | Out-Null

  $home_ = Join-Path $env:LOCALAPPDATA 'spicetify'
  if (-not (Get-Command spicetify -ErrorAction SilentlyContinue)) { $env:PATH = "$env:PATH;$home_" }
  if (-not (Get-Command spicetify -ErrorAction SilentlyContinue)) {
    Step 'Installing Spicetify with its official installer'
    $installer = Join-Path $temp 'spicetify-install.ps1'
    if (Test-Path -LiteralPath $SpicetifyInstaller) { Copy-Item -LiteralPath $SpicetifyInstaller -Destination $installer }
    else { Invoke-WebRequest -UseBasicParsing -Uri $SpicetifyInstaller -OutFile $installer }
    & powershell -NoProfile -ExecutionPolicy Bypass -File $installer
    if (-not (Get-Command spicetify -ErrorAction SilentlyContinue)) { throw 'Spicetify was not installed. See the messages above.' }
  }

  if ($Package) {
    if (-not $Version -or -not $Sha256) { throw '-Package needs -Version and -Sha256.' }
    $zip = $Package
  } else {
    Step 'Downloading the latest Obsidian release'
    $release = Invoke-RestMethod -UseBasicParsing -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ Accept = 'application/vnd.github+json' }
    $Version = $release.tag_name.TrimStart('v')
    $asset = $release.assets | Where-Object { $_.name -eq "obsidian-$Version.zip" } | Select-Object -First 1
    if (-not $asset -or "$($asset.digest)" -notmatch '^sha256:([0-9a-f]{64})$') { throw "Release v$Version has no archive that can be checked. Nothing was installed." }
    $Sha256 = $Matches[1]
    $zip = Join-Path $temp $asset.name
    Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $zip
  }
  $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $Sha256.ToLowerInvariant()) { throw "Checksum mismatch: expected $Sha256, got $actual. Nothing was installed." }
  Expand-Archive -LiteralPath $zip -DestinationPath $temp -Force
  $source = Join-Path $temp "obsidian-$Version"

  $userData = "$(& spicetify path userdata | Select-Object -First 1)".Trim()
  $installed = (Test-Path -LiteralPath (Join-Path $userData 'Themes\Obsidian\theme.js')) -and ("$(& spicetify config current_theme | Select-Object -First 1)".Trim() -eq 'Obsidian')
  if ($installed) {
    Step 'Obsidian is already installed: updating it'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $source 'update.ps1') -Package $zip -Version $Version -Sha256 $Sha256
    exit $LASTEXITCODE
  }

  Step "Installing Obsidian $Version"
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $source 'install.ps1') -NoApply
  if ($LASTEXITCODE -ne 0) { throw 'The theme files could not be installed. See the messages above.' }
  $global:LASTEXITCODE = 0
  & spicetify apply
  if ($LASTEXITCODE -ne 0) {
    & spicetify backup apply
    if ($LASTEXITCODE -ne 0) { throw "The theme is copied, but Spicetify could not apply it. Run 'spicetify restore backup apply' and see https://spicetify.app/docs/faq" }
  }
  Step "Done: Obsidian $Version is installed."
  exit 0
} catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($temp -and (Test-Path -LiteralPath $temp)) { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue }
}
