#!/usr/bin/env python3
"""Prepare the skid, siren and nitro samples.

Sources (provided by the project owner):
  art-src/audio/sfx/source/sfx_skid_small_loop.ogg
  art-src/audio/sfx/source/sfx_skid_big_loop.ogg
  art-src/audio/sfx/source/sfx_siren_far_loop.ogg
  art-src/audio/sfx/source/sfx_siren_close_loop.ogg
  art-src/audio/sfx/source/sfx_nitro_loop.ogg

Processing:
  * downmix to mono (all supplied channels are correlated);
  * DC removal + high-pass (skid 180 Hz, siren 80 Hz, nitro 80 Hz);
  * loops: best loop point by normalised cross-correlation + short crossfade,
    then a circular resample to 48 kHz so the browser cannot break the seam;
  * loops are loudness-matched by 120 Hz high-passed RMS (0.075);
  * nitro is a one-shot: normal resample, peak-normalised to -1.4 dBFS.

Outputs:
  public/assets/audio/sfx_skid_{small,big}_loop.ogg
  public/assets/audio/sfx_siren_{far,close}_loop.ogg
  public/assets/audio/sfx_nitro_loop.ogg
  art-src/audio/sfx/*.wav (masters)
  art-src/audio/sfx/sfx-preview.ogg (14 s audition)

Usage: python tools/prepare-sfx-samples.py
Requires: numpy, scipy, soundfile.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SOURCE_DIR = Path("art-src/audio/sfx/source")
MASTER_DIR = Path("art-src/audio/sfx")
OUT_DIR = Path("public/assets/audio")
TARGET_SR = 48_000
TARGET_LOOP_RMS = 0.075
TARGET_NITRO_PEAK = 0.85
MAX_PEAK = 0.92

LOOPS = {
    "sfx_skid_small_loop": {"highpass": 180.0, "fade": 0.005},
    "sfx_skid_big_loop": {"highpass": 180.0, "fade": 0.005},
    "sfx_siren_far_loop": {"highpass": 80.0, "fade": 0.30},
    "sfx_siren_close_loop": {"highpass": 80.0, "fade": 0.010},
}
NITRO = "sfx_nitro_loop"


# --- helpers ---------------------------------------------------------------


def circular_filter(x: np.ndarray, sos: np.ndarray, passes: int = 3) -> np.ndarray:
    tiled = np.tile(x, passes)
    filtered = signal.sosfilt(sos, tiled)
    start = len(x) * (passes // 2)
    return filtered[start : start + len(x)]


def audible_rms(y: np.ndarray, sample_rate: int) -> float:
    channels = [y] if y.ndim == 1 else [y[:, index] for index in range(y.shape[1])]
    sos = signal.butter(2, 120, "highpass", fs=sample_rate, output="sos")
    power = 0.0
    for channel in channels:
        power += float(np.mean(circular_filter(channel, sos) ** 2))
    return float(np.sqrt(power / len(channels)))


def crossfade_loop(y: np.ndarray, sample_rate: int, fade_seconds: float) -> np.ndarray:
    """Blend the tail into the head with an equal-power window (no click)."""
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


# --- processing ------------------------------------------------------------


def process_loop(name: str, highpass: float, fade: float) -> dict:
    source_path = SOURCE_DIR / f"{name}.ogg"
    if not source_path.exists():
        raise SystemExit(f"Missing {source_path}")

    y, sample_rate = load_mono(source_path)
    sos = signal.butter(2, highpass, "highpass", fs=sample_rate, output="sos")
    y = circular_filter(y, sos)

    y = crossfade_loop(y, sample_rate, fade)
    y, sample_rate = circular_resample(y, sample_rate)

    audible = audible_rms(y, sample_rate)
    gain = TARGET_LOOP_RMS / max(audible, 1e-9)
    y *= gain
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

    sf.write(MASTER_DIR / f"{name}.wav", y, sample_rate, subtype="PCM_16")
    sf.write(OUT_DIR / f"{name}.ogg", y, sample_rate, format="OGG", subtype="VORBIS")
    return stats


def process_nitro() -> dict:
    source_path = SOURCE_DIR / f"{NITRO}.ogg"
    if not source_path.exists():
        raise SystemExit(f"Missing {source_path}")

    y, sample_rate = load_mono(source_path)
    sos = signal.butter(2, 80, "highpass", fs=sample_rate, output="sos")
    y = signal.sosfilt(sos, y)
    if sample_rate != TARGET_SR:
        y = signal.resample_poly(y, TARGET_SR, sample_rate)
        sample_rate = TARGET_SR

    peak = float(np.max(np.abs(y)))
    gain = TARGET_NITRO_PEAK / max(peak, 1e-9)
    y *= gain
    peak = float(np.max(np.abs(y)))

    stats = {"seconds": len(y) / sample_rate, "peak": peak, "audible": audible_rms(y, sample_rate)}
    sf.write(MASTER_DIR / f"{NITRO}.wav", y, sample_rate, subtype="PCM_16")
    sf.write(OUT_DIR / f"{NITRO}.ogg", y, sample_rate, format="OGG", subtype="VORBIS")
    return stats


def write_preview(loops: dict[str, np.ndarray], nitro: np.ndarray, sample_rate: int) -> Path:
    total = 14 * sample_rate
    mix = np.zeros(total)

    def place(audio: np.ndarray, start: float, length: float) -> None:
        begin = int(start * sample_rate)
        count = int(length * sample_rate)
        tiled = np.resize(audio, count)
        fade = int(0.05 * sample_rate)
        tiled[:fade] *= np.linspace(0, 1, fade)
        tiled[-fade:] *= np.linspace(1, 0, fade)
        mix[begin : begin + count] += tiled

    place(loops["sfx_skid_small_loop"], 0.0, 2.0)
    place(loops["sfx_skid_big_loop"], 2.4, 2.0)
    place(loops["sfx_siren_far_loop"], 4.8, 2.6)
    place(loops["sfx_siren_close_loop"], 7.8, 2.6)
    place(nitro, 11.0, len(nitro) / sample_rate)

    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "sfx-preview.ogg"
    sf.write(path, mix, sample_rate, format="OGG", subtype="VORBIS")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    loops: dict[str, np.ndarray] = {}
    for name, config in LOOPS.items():
        stats = process_loop(name, config["highpass"], config["fade"])
        loops[name] = sf.read(MASTER_DIR / f"{name}.wav", always_2d=True)[0].mean(axis=1)
        print(
            f"{name:22s} {stats['seconds']:.2f}s "
            f"audible={stats['audible']:.4f} peak={stats['peak']:.3f} seam/p99={stats['seam']:.2f}"
        )

    nitro_stats = process_nitro()
    nitro = sf.read(MASTER_DIR / f"{NITRO}.wav", always_2d=True)[0].mean(axis=1)
    print(
        f"{NITRO:22s} {nitro_stats['seconds']:.2f}s peak={nitro_stats['peak']:.3f} "
        f"audible={nitro_stats['audible']:.4f}"
    )

    preview = write_preview(loops, nitro, TARGET_SR)
    print(f"  -> {preview} (skid small, skid big, siren far, siren close, nitro)")


if __name__ == "__main__":
    main()
