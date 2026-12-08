#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover

set -euo pipefail

PLUGIN_DEST="/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins/com.antigravity.seedancestemremover"

if [ -d "$PLUGIN_DEST" ]; then
    sudo rm -rf "$PLUGIN_DEST"
    echo "Removed Seedance Music Remover from DaVinci Resolve Studio."
    echo "Restart DaVinci Resolve Studio to complete removal."
else
    echo "Plugin is not currently installed at: $PLUGIN_DEST"
fi
