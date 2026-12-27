<#
.SYNOPSIS
  Updates a manual install of Obsidian from GitHub Releases, or restores the previous version.
.DESCRIPTION
  1. Downloads the release archive and checks its SHA-256 against the one GitHub reports.
  2. Backs up the installed files to <Spicetify userdata>\Backups\obsidian\.
  3. Copies the new files and runs `spicetify apply`, which restarts Spotify.
  4. Confirms that Spotify's own copy carries the new version; otherwise restores the backup.
  Obsidian settings and listening history live in Spotify's storage and are not touched.
  Marketplace installs do not need this script: restarting Spotify downloads the new version.
.PARAMETER Version
  Version to install, for example 7.1.1. Default: the latest release.
.PARAMETER Rollback
  Restore the files saved by the last update.
.PARAMETER Package
  Install from a local archive instead of downloading. Requires -Sha256.
.EXAMPLE
  .\update.ps1
.EXAMPLE
  .\update.ps1 -Rollback
#>
[CmdletBinding()]
param(
  [string]$Version,
  [switch]$Rollback,
  [string]$Package,
  [string]$Sha256,
  [string]$UserData,
  [string]$XpuiDir,
  [string]$Spicetify = 'spicetify'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repo = 'makkiattooo/obsidian-spicetify'
$required = 'theme.js', 'user.css', 'color.ini', 'manifest.json'

function Step($text) { Write-Host "==> $text" }

function Get-ThemeVersion($path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  $first = Get-Content -LiteralPath $path -TotalCount 1
  if ($first -match '^/\* Obsidian (\d+\.\d+\.\d+[0-9A-Za-z.\-]*) ') { return $Matches[1] }
  return $null
}

function Invoke-Apply {
  $global:LASTEXITCODE = 0
  & $Spicetify apply | Out-Host
  return ($LASTEXITCODE -eq 0)
}

# What Spotify really runs is its own copy, not the theme folder.
function Test-Applied($expected) {
  if ((Get-ThemeVersion (Join-Path $XpuiDir 'extensions\theme.js')) -ne $expected) { return $false }
  $css = Join-Path $XpuiDir 'user.css'
  return (Test-Path -LiteralPath $css) -and ((Get-Content -LiteralPath $css -TotalCount 1) -like "/* Obsidian $expected *")
}

function Copy-ThemeFiles($from, $to) {
  foreach ($f in $required) { Copy-Item -LiteralPath (Join-Path $from $f) -Destination (Join-Path $to $f) -Force }
}

$temp = $null
try {
  if (-not (Get-Command $Spicetify -ErrorAction SilentlyContinue)) { throw 'Spicetify was not found on PATH.' }
  if (-not $UserData) { $UserData = (& $Spicetify path userdata | Select-Object -First 1).Trim() }
  if (-not $XpuiDir) { $XpuiDir = Join-Path (& $Spicetify config spotify_path | Select-Object -First 1).Trim() 'Apps\xpui' }
  $dest = Join-Path $UserData 'Themes\Obsidian'
  $backups = Join-Path $UserData 'Backups\obsidian'
  if (-not (Test-Path -LiteralPath (Join-Path $dest 'theme.js'))) {
    throw "No manual install found in $dest. Use install.ps1 from the release archive (Marketplace installs only need a Spotify restart)."
  }
  $current = (& $Spicetify config current_theme | Select-Object -First 1)
  if ("$current".Trim() -ne 'Obsidian') {
    throw "Spicetify's current theme is '$current', not Obsidian. Nothing was changed. Marketplace installs only need a Spotify restart."
  }

  if ($Rollback) {
    $last = Get-ChildItem -LiteralPath $backups -Directory -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if (-not $last) { throw "There is no backup to restore in $backups." }
    $old = Get-ThemeVersion (Join-Path $last.FullName 'theme.js')
    Step "Restoring Obsidian $old from $($last.FullName)"
    Copy-ThemeFiles $last.FullName $dest
    if (-not (Invoke-Apply)) { throw "Files are restored, but 'spicetify apply' failed. Run 'spicetify restore backup apply'." }
    if (-not (Test-Applied $old)) { throw "Files are restored, but Spotify's copy is not $old. Run 'spicetify restore backup apply'." }
    Step "Done: Obsidian $old is installed again."
    exit 0
  }

  $temp = Join-Path ([IO.Path]::GetTempPath()) ("obsidian-update-" + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $temp | Out-Null

  if ($Package) {
    if (-not $Version -or -not $Sha256) { throw '-Package needs -Version and -Sha256.' }
    $zip = $Package
  } else {
    Step 'Looking for the release'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $path = if ($Version) { "tags/v$($Version.TrimStart('v'))" } else { 'latest' }
    $release = Invoke-RestMethod -UseBasicParsing -Uri "https://api.github.com/repos/$repo/releases/$path" -Headers @{ Accept = 'application/vnd.github+json' }
    $Version = $release.tag_name.TrimStart('v')
    $asset = $release.assets | Where-Object { $_.name -eq "obsidian-$Version.zip" } | Select-Object -First 1
    if (-not $asset) { throw "Release v$Version has no obsidian-$Version.zip." }
    if ("$($asset.digest)" -notmatch '^sha256:([0-9a-f]{64})$') { throw 'GitHub reports no SHA-256 for the archive, so it cannot be checked. Nothing was changed.' }
    $Sha256 = $Matches[1]
    Step "Downloading Obsidian $Version ($([math]::Round($asset.size / 1MB, 2)) MB)"
    $zip = Join-Path $temp $asset.name
    Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $zip
  }

  Step 'Checking the archive (SHA-256)'
  $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $Sha256.ToLowerInvariant()) { throw "Checksum mismatch: expected $Sha256, got $actual. Nothing was changed." }
  Expand-Archive -LiteralPath $zip -DestinationPath $temp -Force
  $source = Join-Path $temp "obsidian-$Version"
  foreach ($f in $required) { if (-not (Test-Path -LiteralPath (Join-Path $source $f))) { throw "The archive has no $f. Nothing was changed." } }
  if ((Get-ThemeVersion (Join-Path $source 'theme.js')) -ne $Version) { throw "The archive does not contain Obsidian $Version. Nothing was changed." }

  # Back up what Spotify is running; the theme folder may already hold newer files that were never applied.
  $folderVersion = Get-ThemeVersion (Join-Path $dest 'theme.js')
  $appliedVersion = Get-ThemeVersion (Join-Path $XpuiDir 'extensions\theme.js')
  $oldVersion = if ($appliedVersion) { $appliedVersion } else { $folderVersion }
  if ($appliedVersion -eq $Version -and (Test-Applied $Version)) { Step "Obsidian $Version is already installed."; exit 0 }
  $backup = Join-Path $backups "$(Get-Date -Format 'yyyyMMdd-HHmmss-fff')-$oldVersion"
  Step "Backing up Obsidian $oldVersion to $backup"
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  Copy-ThemeFiles $dest $backup
  if ($appliedVersion) {
    Copy-Item -LiteralPath (Join-Path $XpuiDir 'extensions\theme.js') -Destination (Join-Path $backup 'theme.js') -Force
    $appliedCss = Join-Path $XpuiDir 'user.css'
    if (Test-Path -LiteralPath $appliedCss) { Copy-Item -LiteralPath $appliedCss -Destination (Join-Path $backup 'user.css') -Force }
  }

  Step "Installing Obsidian $Version (Spotify restarts)"
  try {
    Copy-ThemeFiles $source $dest
    foreach ($f in 'README.md', 'CHANGELOG.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md') {
      $p = Join-Path $source $f
      if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination $dest -Force }
    }
    if (-not (Invoke-Apply)) { throw "'spicetify apply' failed." }
    if (-not (Test-Applied $Version)) { throw "Spotify's copy is still not Obsidian $Version after apply." }
  } catch {
    Step "Failed: $($_.Exception.Message) Restoring Obsidian $oldVersion."
    Copy-ThemeFiles $backup $dest
    if (-not (Invoke-Apply)) { throw "The previous files are back in the theme folder, but 'spicetify apply' failed again. If Spotify was updated, run 'spicetify restore backup apply', then run this script again." }
    throw "The update was not installed; Obsidian $oldVersion is restored. Fix the problem above and run the script again."
  }
  Step "Done: Obsidian $Version is installed. To go back: run this script with -Rollback."
  exit 0
} catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($temp -and (Test-Path -LiteralPath $temp)) { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue }
}
