# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover
<#
.SYNOPSIS
    One-click installer for Seedance Music Remover (DaVinci Resolve Studio).
#>

[CmdletBinding()]
param(
    [switch]$SkipVenv,
    [switch]$SkipModels
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginSrc = Join-Path $RepoRoot "com.antigravity.seedancestemremover"
$ResolveSupport = Join-Path $env:PROGRAMDATA "Blackmagic Design\DaVinci Resolve\Support"
$ResolvePluginsDir = Join-Path $ResolveSupport "Workflow Integration Plugins"
$PluginDest = Join-Path $ResolvePluginsDir "com.antigravity.seedancestemremover"
$ResolveWfNode = Join-Path $ResolveSupport "Developer\Workflow Integrations\Examples\SamplePlugin\WorkflowIntegration.node"

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Seedance Music Remover — DaVinci Resolve Studio Setup" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verify DaVinci Resolve Studio Workflow Integration SDK
Write-Host "[1/5] Checking DaVinci Resolve Studio..." -ForegroundColor Yellow
if (-not (Test-Path $ResolveWfNode)) {
    Write-Host "ERROR: Could not find DaVinci Resolve WorkflowIntegration.node at:" -ForegroundColor Red
    Write-Host "  $ResolveWfNode" -ForegroundColor Red
    Write-Host "Workflow Integration Plugins require DaVinci Resolve Studio (19+)." -ForegroundColor Red
    exit 1
}
Write-Host "  Found DaVinci Resolve Workflow Integration runtime." -ForegroundColor Green

# 2. Check Python & FFmpeg
Write-Host "[2/5] Checking Python & FFmpeg..." -ForegroundColor Yellow
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    Write-Host "ERROR: Python 3.10+ was not found on PATH." -ForegroundColor Red
    Write-Host "Install Python from https://www.python.org/downloads/ (check 'Add Python to PATH') and re-run." -ForegroundColor Red
    exit 1
}
$pyVer = & python --version 2>&1
Write-Host "  Python: $pyVer" -ForegroundColor Green

$ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpegCmd) {
    Write-Host "  FFmpeg not found on PATH. Attempting install via winget..." -ForegroundColor DarkYellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
    } else {
        Write-Host "ERROR: FFmpeg is required. Install it (winget install Gyan.FFmpeg) and re-run." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "  FFmpeg: $($ffmpegCmd.Source)" -ForegroundColor Green
}

# 3. Set up isolated Python .venv with PyTorch (CUDA if NVIDIA GPU found) + Demucs
$venvDir = Join-Path $RepoRoot ".venv"
$venvPy = Join-Path $venvDir "Scripts\python.exe"

if (-not $SkipVenv) {
    Write-Host "[3/5] Setting up local Python AI environment (.venv)..." -ForegroundColor Yellow
    if (-not (Test-Path $venvPy)) {
        Write-Host "  Creating virtual environment..."
        & python -m venv $venvDir
    }

    $hasDeps = $false
    try {
        & $venvPy -c "import torch, demucs, soundfile, numpy" 2>$null
        if ($LASTEXITCODE -eq 0) { $hasDeps = $true }
    } catch {}

    if ($hasDeps) {
        Write-Host "  Dependencies already installed in .venv (skipping pip install)." -ForegroundColor Green
    } else {
        & $venvPy -m pip install --upgrade pip
        $hasNvidia = $false
        if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
            $gpuInfo = & nvidia-smi --query-gpu=name --format=csv,noheader 2>$null
            if ($LASTEXITCODE -eq 0 -and $gpuInfo) {
                $hasNvidia = $true
                Write-Host "  Detected NVIDIA GPU: $gpuInfo — installing PyTorch CUDA (cu124)..." -ForegroundColor Cyan
            }
        }

        if ($hasNvidia) {
            & $venvPy -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
        } else {
            Write-Host "  No NVIDIA GPU detected — installing PyTorch CPU..." -ForegroundColor DarkYellow
            & $venvPy -m pip install torch torchaudio
        }
        & $venvPy -m pip install -r (Join-Path $RepoRoot "requirements.txt")
        Write-Host "  Python AI environment ready." -ForegroundColor Green
    }
} else {
    Write-Host "[3/5] Skipping .venv setup (-SkipVenv)." -ForegroundColor DarkGray
}

# 4. Pre-download ZFTurbo CDX23 MIT-licensed weights (~162 MB total)
$modelsDir = Join-Path $RepoRoot "models"
New-Item -ItemType Directory -Force -Path $modelsDir | Out-Null

if (-not $SkipModels) {
    Write-Host "[4/5] Checking CDX23 cinematic separation weights (~162 MB)..." -ForegroundColor Yellow
    $modelUrls = @(
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-a778de4a.th",
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-dbb4db15.th",
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-e41a5468.th"
    )
    foreach ($u in $modelUrls) {
        $fname = Split-Path $u -Leaf
        $dest = Join-Path $modelsDir $fname
        if (-not (Test-Path $dest) -or ((Get-Item $dest).Length -lt 1000000)) {
            Write-Host "  Downloading $fname..."
            curl.exe -L --fail --silent --show-error -o $dest $u
        } else {
            Write-Host "  Cached: $fname" -ForegroundColor DarkGray
        }
    }
    Write-Host "  All 3 CDX23 model weights ready." -ForegroundColor Green
} else {
    Write-Host "[4/5] Skipping model pre-download (-SkipModels)." -ForegroundColor DarkGray
}

# 5. Install Workflow Integration Plugin into DaVinci Resolve Studio
Write-Host "[5/5] Installing plugin into DaVinci Resolve Studio..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $PluginDest | Out-Null

$pluginFiles = @(
    "manifest.xml",
    "package.json",
    "main.js",
    "preload.js",
    "index.html",
    "styles.css",
    "renderer.js"
)
foreach ($f in $pluginFiles) {
    Copy-Item -Force (Join-Path $PluginSrc $f) (Join-Path $PluginDest $f)
}

# Copy Blackmagic Design's local WorkflowIntegration.node from user's own Resolve install
$destWfNode = Join-Path $PluginDest "WorkflowIntegration.node"
if (-not (Test-Path $destWfNode) -or ((Get-Item $destWfNode).Length -ne (Get-Item $ResolveWfNode).Length)) {
    Copy-Item -Force $ResolveWfNode $destWfNode
} else {
    Write-Host "  WorkflowIntegration.node already up to date." -ForegroundColor DarkGray
}

# Write portable config.json (UTF-8 without BOM) pointing to this repo folder
$cfg = @{ engineRoot = $RepoRoot } | ConvertTo-Json
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $PluginDest "config.json"), $cfg, $utf8NoBom)

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  Installation complete!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Installed to:"
Write-Host "  $PluginDest"
Write-Host ""
Write-Host "Next step:" -ForegroundColor Cyan
Write-Host "  1. Restart DaVinci Resolve Studio (if it is currently open)."
Write-Host "  2. Open Workspace -> Workflow Integrations -> Seedance Stem Remover."
Write-Host ""
