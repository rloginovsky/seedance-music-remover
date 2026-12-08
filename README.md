# Seedance Music Remover (for DaVinci Resolve Studio)

> **Kick the unsolicited AI band out of your Seedance 2.5 clips. Keep the voices. Keep the SFX.**

AI video generators like **Seedance 2.5**, **Kling**, **Veo**, and **Sora** love sneaking dramatic background music onto your generated clips — even when you prompt *"no music."* Standard 2-stem vocal removers throw away footsteps, wind, impacts, and room tone along with the score.

**Seedance Music Remover** is a native **DaVinci Resolve Studio Workflow Integration Plugin** that runs **ZFTurbo's MIT-licensed CDX23 HTDemucs4 3-stem cinematic model** 100% locally on your GPU to split clips into **Dialogue**, **Effects**, and **Music** — with live video & waveform A/B auditioning and frame-exact, non-destructive timeline replacement.

---

## Features

- **3-Stem Cinematic Separation (100% Local GPU):** Separates **Dialogue** (Orange), **Effects** (Teal), and **Music** (Yellow), plus a ready-to-drop **No Music Mix** (Green = Dialogue + Effects) using an ensemble of 3 CDX23 HTDemucs4 models on CUDA (with CPU fallback).
- **Live Sync with DaVinci Resolve:** Click any clip on your **Timeline** or **Media Pool** and the plugin automatically syncs to it — no manual refreshing.
- **Synced Video & Waveform Preview Studio:** Watch the actual clip while A/B toggling **Original** vs **No Music** vs **Custom Mix**, with clickable 140-bar color-coded waveforms and per-stem **Mute (`M`) / Solo (`S`)** controls.
- **Flexible Track Modes:** Output a single **No Music** track, **2 stems** (Dialogue + Effects), **3 stems** (Dialogue + Effects + Music, with Music muted on the timeline by default), or any custom combination.
- **Non-Destructive & Reversible Timeline Replacement:**
  - Automatically aligns to trimmed clips with **0-frame-exact duration verification**.
  - Replaces or mutes the original audio track and **links the video clip to the new audio track(s)**.
  - Your original video file on disk is **never modified** — press `F` (Match Frame) or `Ctrl+Z` anytime.
  - Saves lossless **32-bit float stereo WAV (44.1 kHz)** stems right next to the original video clip by default.
- **Clean VRAM Lifecycle:** Runs inference in an isolated `.venv` worker process so GPU memory is immediately freed back to DaVinci Resolve after every clip.

---

## Requirements

- **DaVinci Resolve Studio 19+** (Workflow Integration Plugins require the Studio edition)
- **Windows 10 / 11** *(macOS manual notes below)*
- **Python 3.10 – 3.12** ([python.org](https://www.python.org/downloads/) — check *"Add Python to PATH"*)
- **FFmpeg** (the Windows installer can install it automatically via `winget`)
- **NVIDIA GPU** recommended (CUDA auto-detected; CPU fallback supported)

---

## Quick Install (Windows — 1 Click)

1. **Download or clone** this repository to a permanent folder (for example `C:\Tools\seedance-music-remover`):
   ```powershell
   git clone https://github.com/rloginovsky/seedance-music-remover.git
   ```
2. **Double-click `install.bat`** *(or right-click → **Run as administrator** if Windows prompts for `%PROGRAMDATA%` access)*.
   - The installer automatically:
     - Copies `WorkflowIntegration.node` locally from your own DaVinci Resolve Studio installation
     - Detects your NVIDIA GPU (CUDA) or CPU and builds an isolated Python `.venv`
     - Downloads the 3 MIT-licensed CDX23 model checkpoints (~162 MB total)
     - Installs the plugin into DaVinci Resolve Studio's `Workflow Integration Plugins` folder
3. **Restart DaVinci Resolve Studio** (if it was open).
4. Open **Workspace → Workflow Integrations → Seedance Stem Remover**.

### Uninstall (Windows)
Double-click **`uninstall.bat`** and restart DaVinci Resolve Studio.

### Updating After `git pull`
Just run **`install.bat`** again — it detects your existing `.venv` and cached models and updates the plugin files in under a second.

---

## Usage

1. Open **Workspace → Workflow Integrations → Seedance Stem Remover**.
2. Click any clip on your **Timeline** (or switch to **Media Pool** in the header). The clip name, duration, and video preview appear automatically.
3. Pick your **Output Tracks** (`1 Track`, `2 Stems`, `3 Stems`, or `Custom`) and toggle **Replace Original Audio** if you want the new track swapped in and linked automatically.
4. Click **Separate & Preview** to audition `Original` vs `No Music` with synced video first, or **Separate & Apply** to separate and place directly onto your timeline in one click.

---

## Troubleshooting

- **Plugin doesn't appear under `Workspace → Workflow Integrations`:** Make sure you are running **DaVinci Resolve Studio** (not the Free edition) and restarted Resolve after running `install.bat`.
- **Logs:** Every selection sync, separation run, and timeline placement is logged to `plugin.log` in this repository folder (and visible in the collapsible **Activity Log** drawer inside the plugin).

---

## Credits & Licenses

- **Plugin Code:** Licensed under the **MIT License** — see [LICENSE](LICENSE).
- **Cinematic Separation Model:** [ZFTurbo / MVSEP-CDX23-Cinematic-Sound-Demixing](https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing) (MIT License), built on [Meta Demucs / HTDemucs4](https://github.com/facebookresearch/demucs) (MIT License).
- **Inspiration:** Workflow inspired by [anymatic.io](https://anymatic.io/).
- **Third-Party Notices:** See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for full license texts and notices (including PyTorch, NumPy, soundfile, FFmpeg, and the Blackmagic Design DaVinci Resolve SDK notice).

> *This is an independent open-source community plugin and is not affiliated with or endorsed by Blackmagic Design.*
