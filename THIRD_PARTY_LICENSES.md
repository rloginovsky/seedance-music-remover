# Third-Party Licenses & Notices

Seedance Music Remover uses or interacts with the following open-source models, libraries, and third-party runtimes. None of the proprietary binaries or pre-trained model weights are redistributed inside this repository; open-source packages and weights are downloaded directly from their official upstream releases during installation or first run.

---

## 1. MVSEP-CDX23-Cinematic-Sound-Demixing (ZFTurbo)
- **Usage:** Pre-trained 3-stem cinematic separation checkpoints (`97d170e1-a778de4a.th`, `97d170e1-dbb4db15.th`, `97d170e1-e41a5468.th`) downloaded on demand from official GitHub Releases.
- **Source:** https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing
- **License:** MIT License

```text
MIT License

Copyright (c) 2023 Roman Solovyev (ZFTurbo)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Demucs / HTDemucs4 (Meta Research)
- **Usage:** Hybrid Transformer Demucs neural network architecture and inference utilities (`demucs`).
- **Source:** https://github.com/facebookresearch/demucs
- **License:** MIT License

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. PyTorch & torchaudio
- **Usage:** Local GPU (CUDA) / CPU deep-learning inference runtime installed into `.venv`.
- **Source:** https://github.com/pytorch/pytorch
- **License:** BSD-3-Clause License

---

## 4. NumPy
- **Usage:** Waveform peak computation and audio array math.
- **Source:** https://github.com/numpy/numpy
- **License:** BSD-3-Clause License

---

## 5. soundfile (PySoundFile) & libsndfile
- **Usage:** Reading and writing 32-bit float stereo WAV stems and 16-bit preview WAVs.
- **Source:** https://github.com/bastibe/python-soundfile
- **License:** PySoundFile is BSD-3-Clause; bundled `libsndfile` is LGPL-2.1-or-later.

---

## 6. FFmpeg & FFprobe (External System Tool)
- **Usage:** Invoked as an external user-installed CLI executable (`ffmpeg` / `ffprobe`) to extract 44.1 kHz stereo audio from video containers and probe exact video duration. FFmpeg is **not** bundled in this repository.
- **Source:** https://ffmpeg.org/
- **License:** LGPL-2.1-or-later / GPL-2.0-or-later (depending on the user's installed build).

---

## 7. Blackmagic Design DaVinci Resolve Studio Workflow Integration SDK
- **Usage:** This plugin runs inside the user's licensed copy of **DaVinci Resolve Studio** and loads `WorkflowIntegration.node` copied locally from the user's own DaVinci Resolve installation (`%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Developer\Workflow Integrations\Examples\SamplePlugin\WorkflowIntegration.node`).
- **Notice:** `WorkflowIntegration.node` is proprietary software owned by Blackmagic Design Pty. Ltd. and is **not** included in or distributed by this repository. DaVinci Resolve is a registered trademark of Blackmagic Design Pty. Ltd. This project is an independent community plugin and is not affiliated with or endorsed by Blackmagic Design.
