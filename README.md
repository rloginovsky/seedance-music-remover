# Seedance Music Remover

**Kick the unsolicited AI band out of your Seedance 2.5 clips inside DaVinci Resolve Studio.**
Keep the voices. Keep the sound effects. Mute the score.

[![Subscribe on YouTube](https://img.shields.io/badge/Support%20the%20Author-Subscribe%20on%20YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtube.com/romanloginovsky)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

---

## What It Does

AI video generators (**Seedance 2.5**, **Kling**, **Veo**, **Sora**) often add background music even when you ask for none. Standard vocal removers delete footsteps and SFX along with the music.

This **DaVinci Resolve Studio** plugin runs **CDX23 HTDemucs4** 100% locally on your GPU to split any clip into **Dialogue**, **Effects**, and **Music**:

- **Live Sync** — Click any clip on your Timeline or Media Pool and it loads automatically.
- **Video + Waveform Preview** — Watch your clip while A/B toggling **Original** vs **No Music**, or Solo/Mute individual stems.
- **Flexible Tracks** — Drop 1 clean **No Music** track, 2 stems (**Dialogue + Effects**), or all 3 color-coded stems (**Music** muted by default).
- **Non-Destructive** — Frame-exact alignment, auto-linked to video, saves 32-bit float WAVs next to your clip, and never touches the original video file.

---

## Install (1 Click)

**Requirements:** DaVinci Resolve **Studio 19+**, Python 3.10–3.12, and FFmpeg.

### Windows (NVIDIA GPU or CPU)
1. Clone or download this repo to a permanent folder:
   ```powershell
   git clone https://github.com/rloginovsky/seedance-music-remover.git
   ```
2. Double-click **`install.bat`** *(right-click → Run as administrator if prompted)*.
3. Restart DaVinci Resolve Studio and open **Workspace → Workflow Integrations → Seedance Stem Remover**.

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
3. Restart DaVinci Resolve Studio and open **Workspace → Workflow Integrations → Seedance Stem Remover**.

### Linux
Blackmagic Design does not support Electron Workflow Integration Plugins on Linux, so the Resolve UI window is Windows & macOS only. You can still run the local separation engine directly from the CLI:
```bash
python3 engine.py --input clip.mp4 --stems no_music,dialog,effects,music
```

> **Uninstall:** Run `uninstall.bat` (Windows) or `./uninstall.sh` (macOS) and restart Resolve.

---

## How to Use

1. Open **Workspace → Workflow Integrations → Seedance Stem Remover**.
2. Click any clip on your **Timeline** (it syncs automatically with a live video preview).
3. Choose **1 Track**, **2 Stems**, or **3 Stems**, then click **Separate & Preview** (to audition first) or **Separate & Apply** (one-click replace & link).

---

## Support the Author

If this plugin saves you time in the edit bay, the best way to support it is to subscribe on YouTube:

[![Subscribe to Roman Loginovsky on YouTube](https://img.shields.io/badge/YouTube-youtube.com%2Fromanloginovsky-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtube.com/romanloginovsky)

---

## License & Credits

- **MIT License** — see [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Powered by [ZFTurbo CDX23](https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing) (MIT) and [Meta Demucs](https://github.com/facebookresearch/demucs) (MIT). Workflow inspired by [anymatic.io](https://anymatic.io/).
- *Independent community plugin — not affiliated with Blackmagic Design.*
