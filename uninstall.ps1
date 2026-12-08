# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover
<#
.SYNOPSIS
    Removes the Seedance Music Remover plugin from DaVinci Resolve Studio.
#>

$ErrorActionPreference = "Stop"
$PluginDest = Join-Path $env:PROGRAMDATA "Blackmagic Design\DaVinci Resolve\Support\Workflow Integration Plugins\com.antigravity.seedancestemremover"

if (Test-Path $PluginDest) {
    Remove-Item -Recurse -Force $PluginDest
    Write-Host "Removed Seedance Music Remover from DaVinci Resolve Studio." -ForegroundColor Green
    Write-Host "Restart DaVinci Resolve Studio to complete removal."
} else {
    Write-Host "Plugin is not currently installed at: $PluginDest" -ForegroundColor Yellow
}
