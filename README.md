# Seedance Music Remover

**No matter how much you beg, Seedance 2.5 will still sneak in some funky piano or weird ambient music. Cut it off while keeping everything else in place!**

<p>
  <a href="https://youtube.com/romanloginovsky" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/Support%20the%20Author-Subscribe%20on%20YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Subscribe on YouTube" /></a>&nbsp;
  <a href="LICENSE" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge" alt="License: MIT" /></a>
</p>

<p align="center">
  <img src="assets/preview.png" alt="Seedance Music Remover UI in DaVinci Resolve Studio" width="680" />
</p>

---

## What It Does

A local GPU plugin for **DaVinci Resolve Studio** that splits AI video audio into **Dialogue**, **Effects**, and **Music** (using CDX23 HTDemucs4), so you drop the music without losing footsteps, wind, or voices.

- **Live Sync:** Click any clip on your Timeline or Media Pool and it loads right away.
- **Video + Waveform Preview:** Watch your clip while switching between **Original** and **No Music**, or Mute/Solo any stem.
- **Flexible Tracks:** Place 1 clean **No Music** track, 2 stems (**Dialogue + Effects**), or all 3 color-coded stems (**Music** muted by default).
- **Non-Destructive:** Frame-exact sync, auto-linked to video, saves 32-bit float WAVs next to your clip, and never touches the source video.

---

## Install (1 Click)

**Requirements:** DaVinci Resolve **Studio 19+**, Python 3.10-3.12, and FFmpeg.

### Windows (NVIDIA GPU or CPU)
1. Clone or download this repo to a permanent folder:
   ```powershell
   git clone https://github.com/rloginovsky/seedance-music-remover.git
   ```
2. Double-click **`install.bat`** *(right-click -> Run as administrator if prompted)*.
3. Restart DaVinci Resolve Studio and open **Workspace -> Workflow Integrations -> Seedance Stem Remover**.

### macOS (Apple Silicon GPU or Intel)
1. Clone or download this repo:
   ```bash
   git clone https://github.com/rloginovsky/seedance-music-remover.git
   cd seedance-music-remover
   ```
2. Run the installer:
   ```bash
   chmod +x install.sh && ./install.sh
   ```
3. Restart DaVinci Resolve Studio and open **Workspace -> Workflow Integrations -> Seedance Stem Remover**.

### Linux
Blackmagic Design does not support Electron Workflow Integration Plugins on Linux, so the Resolve UI is Windows and macOS only. You can still run the separation engine from the CLI:
```bash
python3 engine.py --input clip.mp4 --stems no_music,dialog,effects,music
```

> **Uninstall:** Run `uninstall.bat` (Windows) or `./uninstall.sh` (macOS) and restart Resolve.

---

## How to Use

1. Open **Workspace -> Workflow Integrations -> Seedance Stem Remover**.
2. Click any clip on your **Timeline** (it syncs automatically with a live video preview).
3. Pick **1 Track**, **2 Stems**, or **3 Stems**, then click **Separate & Preview** (to audition first) or **Separate & Apply** (one-click replace and link).

---

## Support the Author

If this plugin saves you time in the edit bay, subscribe on YouTube:

<p>
  <a href="https://youtube.com/romanloginovsky" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/YouTube-youtube.com%2Fromanloginovsky-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Subscribe to Roman Loginovsky on YouTube" /></a>
</p>

---

## License & Credits

- **MIT License:** see [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Powered by <a href="https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing" target="_blank" rel="noopener noreferrer">ZFTurbo CDX23</a> (MIT) and <a href="https://github.com/facebookresearch/demucs" target="_blank" rel="noopener noreferrer">Meta Demucs</a> (MIT). Workflow inspired by <a href="https://anymatic.io/" target="_blank" rel="noopener noreferrer">anymatic.io</a>.
- *Independent community plugin, not affiliated with Blackmagic Design.*
