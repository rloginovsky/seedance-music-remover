#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover
# One-click macOS installer for DaVinci Resolve Studio (19+)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_SRC="$REPO_ROOT/com.antigravity.seedancestemremover"
RESOLVE_BASE="/Library/Application Support/Blackmagic Design/DaVinci Resolve"
RESOLVE_WF_NODE="$RESOLVE_BASE/Developer/Workflow Integrations/Examples/SamplePlugin/WorkflowIntegration.node"
PLUGIN_DEST="$RESOLVE_BASE/Workflow Integration Plugins/com.antigravity.seedancestemremover"

echo ""
echo "=========================================================="
echo "  Seedance Music Remover — macOS DaVinci Resolve Setup"
echo "=========================================================="
echo ""

# 1. Verify DaVinci Resolve Studio
echo "[1/5] Checking DaVinci Resolve Studio..."
if [ ! -f "$RESOLVE_WF_NODE" ]; then
    echo "ERROR: Could not find DaVinci Resolve WorkflowIntegration.node at:"
    echo "  $RESOLVE_WF_NODE"
    echo "Workflow Integration Plugins require DaVinci Resolve Studio (19+)."
    exit 1
fi
echo "  Found DaVinci Resolve Workflow Integration runtime."

# 2. Check Python 3 & FFmpeg
echo "[2/5] Checking Python 3 & FFmpeg..."
if ! command -v python3 >/dev/null 2>&1; then
    echo "ERROR: python3 not found. Install Python 3.10–3.12 (e.g. brew install python@3.12)."
    exit 1
fi
echo "  Python: $(python3 --version)"

if ! command -v ffmpeg >/dev/null 2>&1; then
    if command -v brew >/dev/null 2>&1; then
        echo "  FFmpeg not found. Installing via Homebrew..."
        brew install ffmpeg
    else
        echo "ERROR: ffmpeg is required. Install it via Homebrew (brew install ffmpeg) and re-run."
        exit 1
    fi
else
    echo "  FFmpeg: $(command -v ffmpeg)"
fi

# 3. Set up isolated .venv (Apple Silicon MPS / CPU via PyTorch)
echo "[3/5] Setting up local Python AI environment (.venv)..."
VENV_DIR="$REPO_ROOT/.venv"
VENV_PY="$VENV_DIR/bin/python3"

if [ ! -x "$VENV_PY" ]; then
    python3 -m venv "$VENV_DIR"
fi

if "$VENV_PY" -c "import torch, demucs, soundfile, numpy" >/dev/null 2>&1; then
    echo "  Dependencies already installed in .venv."
else
    "$VENV_PY" -m pip install --upgrade pip
    "$VENV_PY" -m pip install torch torchaudio
    "$VENV_PY" -m pip install -r "$REPO_ROOT/requirements.txt"
fi

# 4. Pre-download ZFTurbo CDX23 MIT-licensed weights (~162 MB)
echo "[4/5] Checking CDX23 model weights (~162 MB)..."
MODELS_DIR="$REPO_ROOT/models"
mkdir -p "$MODELS_DIR"
for FILE in "97d170e1-a778de4a.th" "97d170e1-dbb4db15.th" "97d170e1-e41a5468.th"; do
    DEST="$MODELS_DIR/$FILE"
    if [ ! -f "$DEST" ] || [ "$(wc -c < "$DEST")" -lt 1000000 ]; then
        echo "  Downloading $FILE..."
        curl -fL --silent --show-error -o "$DEST" \
            "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/$FILE"
    else
        echo "  Cached: $FILE"
    fi
done

# 5. Install plugin into DaVinci Resolve Studio (may prompt for sudo password)
echo "[5/5] Installing plugin into DaVinci Resolve Studio..."
sudo mkdir -p "$PLUGIN_DEST"
for F in manifest.xml package.json main.js preload.js index.html styles.css renderer.js; do
    sudo cp -f "$PLUGIN_SRC/$F" "$PLUGIN_DEST/$F"
done
sudo cp -f "$RESOLVE_WF_NODE" "$PLUGIN_DEST/WorkflowIntegration.node"
printf '{"engineRoot": "%s"}\n' "$REPO_ROOT" | sudo tee "$PLUGIN_DEST/config.json" >/dev/null

echo ""
echo "=========================================================="
echo "  Installation complete!"
echo "=========================================================="
echo "Next step:"
echo "  1. Restart DaVinci Resolve Studio."
echo "  2. Open Workspace -> Workflow Integrations -> Seedance Stem Remover."
echo ""
