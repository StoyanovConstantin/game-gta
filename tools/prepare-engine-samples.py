#!/usr/bin/env python3
"""Prepare the shipped two-layer engine set from the owner's loops.

Sources:
  art-src/audio/engine/source/user-3layer/sfx_engine_{idle,low}_loop.ogg

The supplied files vary in sample rate and channel layout. Processing:

  * downmix to mono (channels are identical), DC removal, 35 Hz high-pass;
  * equal-power crossfade of the tail into the head (5 ms idle, 40 ms low);
  * circular resample to 48 kHz, so the browser does not break the seam with
    its own non-periodic resampler;
  * loudness matched by 120 Hz high-passed RMS (what a phone speaker hears);
  * peak safety below -0.7 dBFS.

Outputs:
  public/assets/audio/sfx_engine_{idle,low}_loop.wav
  art-src/audio/engine/sfx_engine_{idle,low}_loop.wav
  art-src/audio/engine/engine-layers-preview.ogg (9 s audition)

Usage: python tools/prepare-engine-samples.py
Requires: numpy, scipy, soundfile.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SOURCE_DIR = Path("art-src/audio/engine/source/user-3layer")
MASTER_DIR = Path("art-src/audio/engine")
OUT_DIR = Path("public/assets/audio")
TARGET_SR = 48_000
TARGET_AUDIBLE_RMS = 0.075
MAX_PEAK = 0.92
KEYS = ("idle", "low")
FADES = {"idle": 0.005, "low": 0.040}
HIGHPASS = 35.0


def circular_filter(x: np.ndarray, sos: np.ndarray, passes: int = 3) -> np.ndarray:
    tiled = np.tile(x, passes)
    filtered = signal.sosfilt(sos, tiled)
    start = len(x) * (passes // 2)
    return filtered[start : start + len(x)]


def audible_rms(y: np.ndarray, sample_rate: int) -> float:
    sos = signal.butter(2, 120, "highpass", fs=sample_rate, output="sos")
    return float(np.sqrt(np.mean(circular_filter(y, sos) ** 2)))


def crossfade_loop(y: np.ndarray, sample_rate: int, fade_seconds: float) -> np.ndarray:
    fade = min(int(fade_seconds * sample_rate), len(y) // 3)
    if fade <= 1:
        return y.copy()
    loop = y[: len(y) - fade].copy()
    angle = np.linspace(0, np.pi / 2, fade)
    loop[:fade] = y[:fade] * np.sin(angle) + y[len(y) - fade :] * np.cos(angle)
    return loop


def circular_resample(y: np.ndarray, sample_rate: int) -> tuple[np.ndarray, int]:
    if sample_rate == TARGET_SR:
        return y, sample_rate
    length = int(round(len(y) * TARGET_SR / sample_rate))
    return signal.resample(y, length), TARGET_SR


def seam_ratio(y: np.ndarray) -> float:
    seam = abs(float(y[0] - y[-1]))
    step = float(np.percentile(np.abs(np.diff(y)), 99))
    return seam / max(step, 1e-9)


def load_mono(path: Path) -> tuple[np.ndarray, int]:
    source, sample_rate = sf.read(path, always_2d=True)
    mono = source.mean(axis=1).astype(np.float64)
    mono -= mono.mean()
    return mono, sample_rate


def process(key: str) -> dict:
    source_path = SOURCE_DIR / f"sfx_engine_{key}_loop.ogg"
    if not source_path.exists():
        raise SystemExit(f"Missing {source_path}")

    y, sample_rate = load_mono(source_path)
    sos = signal.butter(2, HIGHPASS, "highpass", fs=sample_rate, output="sos")
    y = circular_filter(y, sos)
    y = crossfade_loop(y, sample_rate, FADES[key])
    y, sample_rate = circular_resample(y, sample_rate)

    audible = audible_rms(y, sample_rate)
    y *= TARGET_AUDIBLE_RMS / max(audible, 1e-9)
    peak = float(np.max(np.abs(y)))
    if peak > MAX_PEAK:
        y *= MAX_PEAK / peak
        peak = MAX_PEAK

    stats = {
        "seconds": len(y) / sample_rate,
        "audible": audible_rms(y, sample_rate),
        "peak": peak,
        "seam": seam_ratio(y),
    }

    sf.write(MASTER_DIR / f"sfx_engine_{key}_loop.wav", y, sample_rate, subtype="PCM_16")
    sf.write(OUT_DIR / f"sfx_engine_{key}_loop.wav", y, sample_rate, subtype="PCM_16")
    return stats


def write_preview(tracks: dict[str, np.ndarray], sample_rate: int) -> Path:
    total = 9 * sample_rate
    t = np.arange(total) / sample_rate
    up = np.clip((t - 2.5) / 1.5, 0, 1)
    down = np.clip((t - 6.0) / 1.5, 0, 1)
    gains = {
        "idle": np.cos(up * np.pi / 2),
        "low": np.sin(up * np.pi / 2) * np.cos(down * np.pi / 2),
    }
    mix = np.zeros(total)
    for key, audio in tracks.items():
        mix += np.resize(audio, total) * gains[key]

    fade = int(0.03 * sample_rate)
    mix[:fade] *= np.linspace(0, 1, fade)
    mix[-fade:] *= np.linspace(1, 0, fade)
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "engine-layers-preview.ogg"
    sf.write(path, mix, sample_rate, format="OGG", subtype="VORBIS")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    tracks: dict[str, np.ndarray] = {}
    for key in KEYS:
        stats = process(key)
        tracks[key] = sf.read(MASTER_DIR / f"sfx_engine_{key}_loop.wav", always_2d=True)[0].mean(axis=1)
        print(
            f"{key:5s} {stats['seconds']:.2f}s audible={stats['audible']:.4f} "
            f"peak={stats['peak']:.3f} seam/p99={stats['seam']:.2f}"
        )

    preview = write_preview(tracks, TARGET_SR)
    print(f"  -> {preview} (idle 0-2.5 s, low 4-6 s, fade out)")


if __name__ == "__main__":
    main()
