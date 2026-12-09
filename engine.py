#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover
"""
Seedance Music Remover - Local Cinematic Audio Separation Engine
Uses ZFTurbo's MIT-licensed CDX23 HTDemucs4 3-stem ensemble (Dialogue, Effects, Music)
running locally on CUDA GPU (with CPU fallback).
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

MODEL_FILES = [
    (
        "97d170e1-a778de4a.th",
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-a778de4a.th",
    ),
    (
        "97d170e1-dbb4db15.th",
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-dbb4db15.th",
    ),
    (
        "97d170e1-e41a5468.th",
        "https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/v.1.0.0/97d170e1-e41a5468.th",
    ),
]

VALID_STEMS = ("no_music", "dialog", "effects", "music")
SAMPLE_RATE = 44100


def emit(event_type: str, json_mode: bool, **kwargs):
    payload = {"type": event_type, **kwargs}
    if json_mode:
        print(json.dumps(payload, ensure_ascii=False), flush=True)
    else:
        msg = kwargs.get("message", "")
        pct = kwargs.get("percent")
        if pct is not None:
            print(f"[{pct:5.1f}%] {msg}", flush=True)
        elif msg:
            print(msg, flush=True)


def find_tool(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / f"{name}.exe",
        Path(f"C:/ffmpeg/bin/{name}.exe"),
        Path(f"/opt/homebrew/bin/{name}"),
        Path(f"/usr/local/bin/{name}"),
    ]
    for c in candidates:
        if c.is_file():
            return str(c)
    raise FileNotFoundError(
        f"{name} was not found on PATH. Install FFmpeg (Windows: `winget install Gyan.FFmpeg`, macOS: `brew install ffmpeg`)."
    )


def probe_media_duration(input_path: Path) -> float | None:
    """Return max(container duration, video stream duration, audio stream duration) in seconds."""
    try:
        ffprobe = find_tool("ffprobe")
    except FileNotFoundError:
        return None
    cmd = [
        ffprobe,
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=duration",
        "-of",
        "json",
        str(input_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        return None
    try:
        data = json.loads(res.stdout)
        durations = []
        fmt_dur = data.get("format", {}).get("duration")
        if fmt_dur and fmt_dur != "N/A":
            durations.append(float(fmt_dur))
        for st in data.get("streams", []):
            sd = st.get("duration")
            if sd and sd != "N/A":
                durations.append(float(sd))
        return max(durations) if durations else None
    except Exception:
        return None


def ensure_models(models_dir: Path, count: int, json_mode: bool) -> list[Path]:
    models_dir.mkdir(parents=True, exist_ok=True)
    selected = MODEL_FILES[:count]
    paths = []
    for idx, (filename, url) in enumerate(selected):
        dest = models_dir / filename
        if not dest.is_file() or dest.stat().st_size < 1_000_000:
            emit(
                "progress",
                json_mode,
                percent=2.0 + idx * 5.0,
                message=f"Downloading CDX23 model {idx + 1}/{count} ({filename})...",
            )
            tmp = dest.with_suffix(".tmp")
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(dest)
        paths.append(dest)
    return paths


def extract_audio_to_wav(input_path: Path, wav_path: Path, ffmpeg_bin: str, target_duration: float | None):
    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_path),
        "-vn",
    ]
    # Pad tail with silence if audio stream is slightly shorter than video stream
    # (prevents 1-frame truncation in DaVinci Resolve on AI-generated MP4 clips)
    if target_duration and target_duration > 0:
        padded_dur = target_duration + 0.05
        cmd += ["-af", "apad", "-t", f"{padded_dur:.6f}"]

    cmd += [
        "-ac",
        "2",
        "-ar",
        str(SAMPLE_RATE),
        "-c:a",
        "pcm_f32le",
        str(wav_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg audio extraction failed: {res.stderr.strip()}")


def load_htdemucs_checkpoint(ckpt_path: Path, device: str):
    import torch
    from demucs.states import load_model

    orig_torch_load = torch.load

    def _compat_load(*args, **kwargs):
        kwargs.setdefault("weights_only", False)
        return orig_torch_load(*args, **kwargs)

    torch.load = _compat_load
    try:
        model = load_model(ckpt_path)
    finally:
        torch.load = orig_torch_load

    model.to(device)
    model.eval()
    return model


def map_source_name(name: str) -> str:
    low = name.strip().lower()
    if low in ("dialog", "dialogue", "speech", "vocals", "voice"):
        return "dialog"
    if low in ("effect", "effects", "sfx", "fx"):
        return "effects"
    if low in ("music", "score"):
        return "music"
    return low


def compute_waveform_peaks(audio_ch_first, num_bars: int = 140) -> list[float]:
    """Compute normalized peak bars (0..1) for crisp UI waveform rendering."""
    import numpy as np

    mono = np.mean(np.abs(audio_ch_first), axis=0)
    n = mono.shape[0]
    if n == 0:
        return [0.0] * num_bars
    edges = np.linspace(0, n, num_bars + 1, dtype=np.int64)
    peaks = []
    for i in range(num_bars):
        seg = mono[edges[i] : edges[i + 1]]
        peaks.append(float(np.max(seg)) if seg.size else 0.0)
    max_val = max(peaks) if peaks else 0.0
    if max_val > 1e-6:
        peaks = [round(min(1.0, p / max_val), 4) for p in peaks]
    else:
        peaks = [0.0] * num_bars
    return peaks


def separate_file(
    input_path: Path,
    outdir: Path,
    requested_stems: list[str],
    quality: str,
    device_pref: str,
    shifts: int,
    overlap: float,
    models_dir: Path,
    preview_dir: Path | None,
    stage_only: bool,
    json_mode: bool,
) -> dict:
    import numpy as np
    import soundfile as sf
    import torch
    from demucs.apply import apply_model

    t0 = time.time()
    if not input_path.is_file():
        raise FileNotFoundError(f"Input file not found: {input_path}")

    ffmpeg_bin = find_tool("ffmpeg")

    mps_available = hasattr(torch.backends, "mps") and torch.backends.mps.is_available()

    if device_pref == "auto":
        if torch.cuda.is_available():
            device = "cuda"
        elif mps_available:
            device = "mps"
        else:
            device = "cpu"
    elif device_pref == "cuda":
        if torch.cuda.is_available():
            device = "cuda"
        elif mps_available:
            device = "mps"
        else:
            emit("log", json_mode, message="GPU requested but unavailable; falling back to CPU.")
            device = "cpu"
    else:
        device = "cpu"

    if device == "cuda":
        dev_label = f"CUDA ({torch.cuda.get_device_name(0)})"
    elif device == "mps":
        dev_label = "Apple Silicon GPU (MPS)"
    else:
        dev_label = "CPU"
    model_count = 3 if quality == "ensemble" else 1

    emit(
        "progress",
        json_mode,
        percent=1.0,
        message=f"Preparing {input_path.name} on {dev_label} ({model_count}-model CDX23)...",
    )

    model_paths = ensure_models(models_dir, model_count, json_mode)
    target_duration = probe_media_duration(input_path)

    with tempfile.TemporaryDirectory(prefix="seedance_stems_") as tmpdir:
        tmp_wav = Path(tmpdir) / "extracted.wav"
        emit("progress", json_mode, percent=10.0, message="Extracting 44.1 kHz stereo audio...")
        extract_audio_to_wav(input_path, tmp_wav, ffmpeg_bin, target_duration)

        audio_np, sr = sf.read(tmp_wav, dtype="float32", always_2d=True)
        if sr != SAMPLE_RATE:
            raise RuntimeError(f"Unexpected sample rate {sr}, expected {SAMPLE_RATE}")

        duration_sec = audio_np.shape[0] / float(sr)
        orig_ch_first = audio_np.T  # (2, samples)
        wav = torch.from_numpy(orig_ch_first)

        # Standard Demucs normalization
        ref = wav.mean(0)
        ref_mean = ref.mean()
        ref_std = ref.std() + 1e-8
        wav_norm = (wav - ref_mean) / ref_std
        mix = wav_norm.unsqueeze(0)

        accum = {
            "dialog": np.zeros_like(orig_ch_first, dtype=np.float32),
            "effects": np.zeros_like(orig_ch_first, dtype=np.float32),
            "music": np.zeros_like(orig_ch_first, dtype=np.float32),
        }

        for idx, ckpt_path in enumerate(model_paths):
            pct_base = 16.0 + (idx / float(model_count)) * 70.0
            emit(
                "progress",
                json_mode,
                percent=pct_base,
                message=f"Running CDX23 model {idx + 1}/{model_count} on {device.upper()}...",
            )
            model = load_htdemucs_checkpoint(ckpt_path, device)
            sources = [map_source_name(s) for s in getattr(model, "sources", ["dialog", "effect", "music"])]

            with torch.no_grad():
                out = apply_model(
                    model,
                    mix,
                    shifts=shifts,
                    split=True,
                    overlap=overlap,
                    progress=False,
                    device=device,
                )
            out = (out[0] * ref_std + ref_mean).cpu().numpy()

            for s_idx, s_name in enumerate(sources):
                if s_name in accum:
                    accum[s_name] += out[s_idx]

            del model, out
            if device == "cuda":
                torch.cuda.empty_cache()

        for k in accum:
            accum[k] /= float(model_count)

        stems_data = {
            "dialog": accum["dialog"],
            "effects": accum["effects"],
            "music": accum["music"],
            "no_music": accum["dialog"] + accum["effects"],
        }

        base_name = input_path.stem
        outputs = {}

        if not stage_only:
            outdir.mkdir(parents=True, exist_ok=True)
            emit("progress", json_mode, percent=90.0, message="Writing 32-bit float WAV stems...")
            for stem_key in requested_stems:
                if stem_key not in stems_data:
                    continue
                out_path = outdir / f"{base_name}_{stem_key}.wav"
                sf.write(str(out_path), stems_data[stem_key].T, SAMPLE_RATE, subtype="FLOAT")
                outputs[stem_key] = str(out_path)

        # Write lightweight 16-bit preview files + all 4 lossless 32-bit float staged stems
        # so Apply to Timeline is instant for ANY stem combination without re-running the AI model
        previews = {}
        staged_stems = {}
        if preview_dir is not None:
            emit("progress", json_mode, percent=94.0, message="Caching lossless stems & interactive previews...")
            preview_dir.mkdir(parents=True, exist_ok=True)
            preview_map = {
                "original": orig_ch_first,
                "dialog": stems_data["dialog"],
                "effects": stems_data["effects"],
                "music": stems_data["music"],
            }
            for p_key, p_arr in preview_map.items():
                p_path = preview_dir / f"{p_key}.wav"
                sf.write(str(p_path), np.clip(p_arr.T, -1.0, 1.0), SAMPLE_RATE, subtype="PCM_16")
                previews[p_key] = str(p_path)

            for s_key in VALID_STEMS:
                s_path = preview_dir / f"float_{s_key}.wav"
                sf.write(str(s_path), stems_data[s_key].T, SAMPLE_RATE, subtype="FLOAT")
                staged_stems[s_key] = str(s_path)

        # Compute normalized peaks for each lane (scaled relative to original mix peak so
        # quiet stems visually look quieter than loud stems, just like a real DAW!)
        orig_abs_max = float(np.max(np.abs(orig_ch_first))) + 1e-6

        def _rel_peaks(arr, bars=140):
            mono = np.mean(np.abs(arr), axis=0)
            n = mono.shape[0]
            if n == 0:
                return [0.0] * bars
            edges = np.linspace(0, n, bars + 1, dtype=np.int64)
            res = []
            for i in range(bars):
                seg = mono[edges[i] : edges[i + 1]]
                v = float(np.max(seg)) / orig_abs_max if seg.size else 0.0
                res.append(round(min(1.0, v), 4))
            return res

        waveforms = {
            "original": _rel_peaks(orig_ch_first, 140),
            "no_music": _rel_peaks(stems_data["no_music"], 140),
            "dialog": _rel_peaks(stems_data["dialog"], 140),
            "effects": _rel_peaks(stems_data["effects"], 140),
            "music": _rel_peaks(stems_data["music"], 140),
        }

    elapsed = time.time() - t0
    emit(
        "done",
        json_mode,
        percent=100.0,
        message=f"Done in {elapsed:.1f}s ({duration_sec:.1f}s audio).",
        outputs=outputs,
        stagedStems=staged_stems,
        previews=previews,
        waveforms=waveforms,
        duration=duration_sec,
        elapsed=elapsed,
        device=device,
    )
    return outputs


def parse_args():
    p = argparse.ArgumentParser(description="CDX23 Cinematic Stem Separator (Dialogue / Effects / Music)")
    p.add_argument("--input", required=True, help="Input video or audio file path")
    p.add_argument("--outdir", default="", help="Output directory (defaults to same folder as input file)")
    p.add_argument("--stems", default="no_music", help="Comma-separated stems to write: no_music,dialog,effects,music")
    p.add_argument("--quality", choices=("ensemble", "fast"), default="ensemble")
    p.add_argument("--device", choices=("auto", "cuda", "cpu"), default="auto")
    p.add_argument("--shifts", type=int, default=1)
    p.add_argument("--overlap", type=float, default=0.25)
    p.add_argument("--models-dir", default=str(Path(__file__).resolve().parent / "models"))
    p.add_argument("--preview-dir", default="", help="Optional temp directory for 16-bit preview & staged 32-bit WAVs")
    p.add_argument("--stage-only", action="store_true", help="Only write to preview-dir (do not write to outdir yet)")
    p.add_argument("--json-progress", action="store_true")
    return p.parse_args()


def main():
    args = parse_args()
    input_path = Path(args.input).resolve()
    outdir = Path(args.outdir).resolve() if args.outdir else input_path.parent
    requested_stems = [s.strip().lower() for s in args.stems.split(",") if s.strip()]
    requested_stems = [s for s in requested_stems if s in VALID_STEMS]
    if not requested_stems:
        requested_stems = ["no_music"]

    preview_dir = Path(args.preview_dir).resolve() if args.preview_dir else None

    try:
        separate_file(
            input_path=input_path,
            outdir=outdir,
            requested_stems=requested_stems,
            quality=args.quality,
            device_pref=args.device,
            shifts=args.shifts,
            overlap=args.overlap,
            models_dir=Path(args.models_dir),
            preview_dir=preview_dir,
            stage_only=args.stage_only,
            json_mode=args.json_progress,
        )
    except Exception as exc:
        emit("error", args.json_progress, message=str(exc))
        sys.exit(1)


if __name__ == "__main__":
    main()
