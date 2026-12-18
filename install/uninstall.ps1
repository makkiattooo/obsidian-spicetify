<#
.SYNOPSIS
  Removes Obsidian from Spotify and returns to the default Spicetify theme (or to stock Spotify).
.DESCRIPTION
  Default: selects Spicetify's built-in default theme and re-applies. Obsidian's files stay in Themes\Obsidian so you can switch back.
  -Restore: runs `spicetify restore`, which returns Spotify to its original, unmodified state (this also removes your other Spicetify extensions/themes from the running client; their files stay on disk).
  -RemoveFiles: additionally MOVES Themes\Obsidian to Themes\Obsidian.removed-<timestamp> (never deletes).
  Your Obsidian settings and local listening history are stored in Spotify's own browser storage and are NOT removed by this script;
  to delete them use Obsidian > Settings > Privacy (delete history) and Settings > Import/Export (reset).
.EXAMPLE
  .\uninstall.ps1 -WhatIf
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param([switch]$Restore, [switch]$RemoveFiles)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command spicetify -ErrorAction SilentlyContinue)) { throw 'Spicetify was not found on PATH.' }

if ($PSCmdlet.ShouldProcess('Spotify', $(if ($Restore) { 'spicetify restore' } else { 'switch to the default Spicetify theme' }))) {
  if ($Restore) {
    & spicetify restore
  } else {
    & spicetify config current_theme SpicetifyDefault
    & spicetify apply
  }
  if ($LASTEXITCODE -ne 0) { throw "spicetify exited with code $LASTEXITCODE." }
}

if ($RemoveFiles) {
  $userdata = (& spicetify path userdata | Select-Object -First 1).Trim()
  $dest = Join-Path (Join-Path $userdata 'Themes') 'Obsidian'
  if ((Test-Path $dest) -and $PSCmdlet.ShouldProcess($dest, 'Move aside')) {
    $moved = "$dest.removed-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Move-Item -LiteralPath $dest -Destination $moved
    Write-Host "Obsidian folder moved to: $moved (delete it manually if you no longer need it)."
  }
}
