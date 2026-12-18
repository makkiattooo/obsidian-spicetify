<#
.SYNOPSIS
  Installs Obsidian (Spicetify theme) from the release folder this script lives in.
.DESCRIPTION
  Copies the theme into <Spicetify userdata>\Themes\Obsidian, selects it in Spicetify and applies it.
  An existing Themes\Obsidian folder is MOVED to Obsidian.backup-<timestamp>, never deleted.
  Nothing else is touched. Your Obsidian settings and listening history live inside Spotify's own storage and are kept.
.PARAMETER NoApply
  Copy files and set the Spicetify config but do not run `spicetify backup apply`.
.PARAMETER ThemesDir
  Install into this Themes folder instead of the Spicetify default (used for testing).
.PARAMETER NoConfig
  Only copy files; do not call spicetify config/apply.
.EXAMPLE
  .\install.ps1
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param([switch]$NoApply, [switch]$NoConfig, [string]$ThemesDir)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$required = 'user.css', 'theme.js', 'color.ini', 'manifest.json'
foreach ($f in $required) {
  if (-not (Test-Path (Join-Path $here $f))) { throw "Missing $f next to install.ps1. Run this script from the extracted Obsidian release folder." }
}

if (-not $ThemesDir) {
  if (-not (Get-Command spicetify -ErrorAction SilentlyContinue)) {
    throw "Spicetify was not found on PATH. Install Spicetify first (https://spicetify.app), run 'spicetify backup apply' once, then re-run this script."
  }
  $userdata = (& spicetify path userdata | Select-Object -First 1).Trim()
  if (-not $userdata -or -not (Test-Path $userdata)) { throw "Could not determine the Spicetify user data folder (spicetify path userdata)." }
  $ThemesDir = Join-Path $userdata 'Themes'
}
$dest = Join-Path $ThemesDir 'Obsidian'

if ($PSCmdlet.ShouldProcess($dest, 'Install Obsidian')) {
  New-Item -ItemType Directory -Force -Path $ThemesDir | Out-Null
  if (Test-Path $dest) {
    $backup = "$dest.backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Move-Item -LiteralPath $dest -Destination $backup
    Write-Host "Existing Obsidian folder moved to: $backup"
  }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  foreach ($f in 'user.css', 'theme.js', 'color.ini', 'manifest.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md', 'CHANGELOG.md') {
    $p = Join-Path $here $f
    if (Test-Path $p) { Copy-Item -LiteralPath $p -Destination $dest }
  }
  $fonts = Join-Path $here 'fonts'
  if (Test-Path $fonts) { Copy-Item -LiteralPath $fonts -Destination $dest -Recurse }
  Write-Host "Obsidian files installed to: $dest"

  if (-not $NoConfig) {
    & spicetify config current_theme Obsidian color_scheme Obsidian inject_css 1 replace_colors 1 inject_theme_js 1
    if ($LASTEXITCODE -ne 0) { throw "spicetify config failed (exit $LASTEXITCODE)." }
    if (-not $NoApply) {
      & spicetify backup apply
      if ($LASTEXITCODE -ne 0) { throw "spicetify backup apply failed (exit $LASTEXITCODE). See https://spicetify.app/docs/faq" }
      Write-Host 'Obsidian applied. Spotify restarts with the theme.'
    } else {
      Write-Host "Run 'spicetify backup apply' to finish."
    }
  }
}
