#!/usr/bin/env python3
"""Prepare the shipped three-layer engine from the vinish.dev recordings.

Sources (2 s seamless loops, 48 kHz stereo, CC BY 4.0):
  art-src/audio/engine/source/vinish/engine_idle_loop.wav
  art-src/audio/engine/source/vinish/engine_cruise_loop.wav
  art-src/audio/engine/source/vinish/engine_rev_loop.wav

Processing is deliberately light so the recordings stay natural:
  * DC removal and a 45 Hz high-pass (subsonic rumble / phone speakers);
  * a small low-shelf cut on idle, a presence shelf on all layers;
  * circular filtering, so the 2 s loop stays sample-accurate (no crossfade);
  * loudness matched by a 120 Hz high-passed RMS, which tracks what a phone
    speaker actually reproduces, instead of full-band RMS dominated by sub-bass;
  * peak safety below -0.7 dBFS.

Outputs:
  public/assets/audio/sfx_engine_{idle,mid,high}_loop.ogg  (runtime, stereo)
  art-src/audio/engine/sfx_engine_{idle,mid,high}_loop.wav (16-bit masters)
  art-src/audio/engine/engine-layers-preview.ogg           (12 s audition)

Usage: python tools/prepare-engine-samples.py
Requires: numpy, scipy, soundfile.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SR = 48_000
SOURCE_DIR = Path("art-src/audio/engine/source/vinish")
MASTER_DIR = Path("art-src/audio/engine")
OUT_DIR = Path("public/assets/audio")
TARGET_AUDIBLE_RMS = 0.075
MAX_PEAK = 0.92

# key -> (source file, processing)
LAYERS = {
    "idle": {
        "source": "engine_idle_loop.wav",
        "highpass": 45.0,
        "low_shelf_db": -4.0,
        "low_shelf_hz": 130.0,
        "peak_hz": 350.0,
        "peak_db": 0.5,
        "high_shelf_db": 2.0,
        "high_shelf_hz": 2000.0,
    },
    "mid": {
        "source": "engine_cruise_loop.wav",
        "highpass": 45.0,
        "low_shelf_db": -2.0,
        "low_shelf_hz": 130.0,
        "peak_hz": 350.0,
        "peak_db": 0.5,
        "high_shelf_db": 2.0,
        "high_shelf_hz": 2000.0,
    },
    "high": {
        "source": "engine_rev_loop.wav",
        "highpass": 45.0,
        "low_shelf_db": 0.0,
        "low_shelf_hz": 130.0,
        "peak_hz": 350.0,
        "peak_db": 0.0,
        "high_shelf_db": 1.0,
        "high_shelf_hz": 2000.0,
    },
}


# --- RBJ EQ helpers --------------------------------------------------------


def peaking_sos(freq: float, gain_db: float, q: float = 1.0) -> np.ndarray:
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    alpha = math.sin(w0) / (2 * q)
    c = math.cos(w0)
    a0 = 1 + alpha / a
    return np.array(
        [
            [
                (1 + alpha * a) / a0,
                (-2 * c) / a0,
                (1 - alpha * a) / a0,
                1.0,
                (-2 * c) / a0,
                (1 - alpha / a) / a0,
            ]
        ]
    )


def low_shelf_sos(freq: float, gain_db: float, slope: float = 1.0) -> np.ndarray:
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    c = math.cos(w0)
    alpha = math.sin(w0) / 2 * math.sqrt((a + 1 / a) * (1 / slope - 1) + 2)
    tsa = 2 * math.sqrt(a) * alpha
    b0 = a * ((a + 1) - (a - 1) * c + tsa)
    b1 = 2 * a * ((a - 1) - (a + 1) * c)
    b2 = a * ((a + 1) - (a - 1) * c - tsa)
    a0 = (a + 1) + (a - 1) * c + tsa
    a1 = -2 * ((a - 1) + (a + 1) * c)
    a2 = (a + 1) + (a - 1) * c - tsa
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def high_shelf_sos(freq: float, gain_db: float, slope: float = 1.0) -> np.ndarray:
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    c = math.cos(w0)
    alpha = math.sin(w0) / 2 * math.sqrt((a + 1 / a) * (1 / slope - 1) + 2)
    tsa = 2 * math.sqrt(a) * alpha
    b0 = a * ((a + 1) + (a - 1) * c + tsa)
    b1 = -2 * a * ((a - 1) + (a + 1) * c)
    b2 = a * ((a + 1) + (a - 1) * c - tsa)
    a0 = (a + 1) - (a - 1) * c + tsa
    a1 = 2 * ((a - 1) - (a + 1) * c)
    a2 = (a + 1) - (a - 1) * c - tsa
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def circular_filter(x: np.ndarray, sos: np.ndarray, passes: int = 4) -> np.ndarray:
    """Filter a periodic buffer to steady state so the loop seam stays intact."""
    tiled = np.tile(x, passes)
    filtered = signal.sosfilt(sos, tiled)
    start = len(x) * (passes // 2)
    return filtered[start : start + len(x)]


# --- measurements ----------------------------------------------------------


def audible_rms(y: np.ndarray) -> float:
    """Per-channel 120 Hz high-passed RMS, averaged in power (matches the game)."""
    channels = [y] if y.ndim == 1 else [y[:, index] for index in range(y.shape[1])]
    sos = signal.butter(2, 120, "highpass", fs=SR, output="sos")
    power = 0.0
    for channel in channels:
        hp = circular_filter(channel, sos)
        power += float(np.mean(hp ** 2))
    return float(np.sqrt(power / len(channels)))


def a_weighted_rms(y: np.ndarray) -> float:
    mono = y.mean(axis=1) if y.ndim == 2 else y
    spec = np.fft.rfft(mono)
    freqs = np.fft.rfftfreq(len(mono), 1 / SR)
    f = np.maximum(freqs, 1e-6)
    ra = (12194 ** 2 * f ** 4) / (
        (f ** 2 + 20.6 ** 2)
        * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2))
        * (f ** 2 + 12194 ** 2)
    )
    a = ra * 10 ** (2.0 / 20)
    return float(np.sqrt(np.mean(np.fft.irfft(spec * a, n=len(mono)) ** 2)))


def seam_ratio(y: np.ndarray) -> float:
    mono = y.mean(axis=1) if y.ndim == 2 else y
    seam = float(np.max(np.abs(mono[0] - mono[-1])))
    step = float(np.percentile(np.abs(np.diff(mono)), 99))
    return seam / max(step, 1e-9)


# --- processing ------------------------------------------------------------


def process(config: dict, source: np.ndarray) -> tuple[np.ndarray, float]:
    y = source.astype(np.float64)
    y -= y.mean(axis=0, keepdims=True)

    stages = [signal.butter(2, config["highpass"], "highpass", fs=SR, output="sos")]
    if config["low_shelf_db"]:
        stages.append(low_shelf_sos(config["low_shelf_hz"], config["low_shelf_db"]))
    if config["peak_db"]:
        stages.append(peaking_sos(config["peak_hz"], config["peak_db"]))
    if config["high_shelf_db"]:
        stages.append(high_shelf_sos(config["high_shelf_hz"], config["high_shelf_db"]))
    sos = np.vstack(stages)
    y = np.column_stack([circular_filter(y[:, channel], sos) for channel in range(y.shape[1])])

    audible = audible_rms(y)
    gain = min(4.0, max(0.25, TARGET_AUDIBLE_RMS / max(audible, 1e-9)))
    y *= gain

    peak = float(np.max(np.abs(y)))
    if peak > MAX_PEAK:
        y *= MAX_PEAK / peak
        gain *= MAX_PEAK / peak

    return y, gain


def write_preview(rendered: dict[str, np.ndarray]) -> Path:
    """12 s audition: idle -> mid -> high with the game's equal-power crossfades."""
    sample_count = 12 * SR
    t = np.arange(sample_count) / SR
    tracks = {key: np.resize(value, (sample_count, value.shape[1])) for key, value in rendered.items()}

    up = np.clip((t - 3.0) / 2.0, 0, 1)
    down = np.clip((t - 7.0) / 2.0, 0, 1)
    gains = {
        "idle": np.cos(up * np.pi / 2),
        "mid": np.sin(up * np.pi / 2) * np.cos(down * np.pi / 2),
        "high": np.sin(down * np.pi / 2),
    }
    mix = sum(tracks[key] * gains[key][:, None] for key in tracks)

    fade = int(0.03 * SR)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "engine-layers-preview.ogg"
    sf.write(path, mix, SR, format="OGG", subtype="VORBIS")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    rendered: dict[str, np.ndarray] = {}
    for key, config in LAYERS.items():
        source_path = SOURCE_DIR / config["source"]
        if not source_path.exists():
            raise SystemExit(
                f"Missing {source_path}. Download the CC BY 4.0 loops from "
                "https://vinish.dev/free-sound-effects/car-engine-loops"
            )

        source, sample_rate = sf.read(source_path, always_2d=True)
        if sample_rate != SR:
            raise SystemExit(f"{source_path}: expected {SR} Hz, got {sample_rate}")
        if len(source) != 2 * SR:
            raise SystemExit(f"{source_path}: expected a 2 s loop, got {len(source) / SR:.3f} s")

        audio, gain = process(config, source)
        rendered[key] = audio

        rms = float(np.sqrt(np.mean(audio ** 2)))
        peak = float(np.max(np.abs(audio)))
        print(
            f"{key:5s} {len(audio)/SR:.2f}s ch={audio.shape[1]} "
            f"audible={audible_rms(audio):.4f} full={rms:.4f} peak={peak:.3f} "
            f"A={a_weighted_rms(audio):.4f} gain={gain:.2f} seam/p99={seam_ratio(audio):.2f}"
        )

        wav_path = MASTER_DIR / f"sfx_engine_{key}_loop.wav"
        sf.write(wav_path, audio, SR, subtype="PCM_16")

        ogg_path = OUT_DIR / f"sfx_engine_{key}_loop.ogg"
        sf.write(ogg_path, audio, SR, format="OGG", subtype="VORBIS")
        print(f"  -> {ogg_path} ({ogg_path.stat().st_size / 1024:.0f} KB)")

    preview = write_preview(rendered)
    print(f"  -> {preview} (idle 0-3 s, crossfade, mid 5-7 s, high 9-12 s)")
    print("Source: vinish.dev — Car Engine Loops, CC BY 4.0 (edited: EQ, loudness, loop-safe).")


if __name__ == "__main__":
    main()
