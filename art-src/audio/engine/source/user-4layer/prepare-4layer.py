#!/usr/bin/env python3
"""Prepare the shipped three-layer engine set.

Sources (provided by the project owner):
  art-src/audio/engine/source/user-4layer/sfx_engine_idle_loop.ogg
  art-src/audio/engine/source/user-4layer/sfx_engine_low_loop.ogg
  art-src/audio/engine/source/user-4layer/sfx_engine_mid_loop.ogg

Mapping in the game: idle at rest, low while moving, mid from ~90 % of top
speed. The supplied `high` loop is archived in `source/user-4layer/` and not
shipped.

The raw files are 22.05 kHz mono, have peaks at/over full scale and do not end on
a period boundary. Processing:

  * DC removal and a 35 Hz high-pass;
  * loop repair: find the latest point in the last 20 % that best matches the
    first 200 ms (normalised cross-correlation), cut there and crossfade 20 ms —
    no clicks, no flam;
  * circular resample to 48 kHz, so the browser does not break the seam with
    its own (non-periodic) resampler;
  * loudness matched by 120 Hz high-passed RMS (what a phone speaker hears);
  * peak safety below -0.7 dBFS.

Outputs:
  public/assets/audio/sfx_engine_{idle,low,mid}_loop.ogg
  art-src/audio/engine/sfx_engine_{idle,low,mid}_loop.wav
  art-src/audio/engine/engine-layers-preview.ogg (13 s audition)

Usage: python tools/prepare-engine-samples.py
Requires: numpy, scipy, soundfile.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SOURCE_DIR = Path("art-src/audio/engine/source/user-4layer")
MASTER_DIR = Path("art-src/audio/engine")
OUT_DIR = Path("public/assets/audio")
KEYS = ("idle", "low", "mid")
TARGET_AUDIBLE_RMS = 0.075
TARGET_SAMPLE_RATE = 48_000
MAX_PEAK = 0.92
LOOP_FADE_SECONDS = 0.020
MATCH_WINDOW_SECONDS = 0.200
SEARCH_FROM = 0.80


def circular_filter(x: np.ndarray, sos: np.ndarray, passes: int = 3) -> np.ndarray:
    tiled = np.tile(x, passes)
    filtered = signal.sosfilt(sos, tiled)
    start = len(x) * (passes // 2)
    return filtered[start : start + len(x)]


def audible_rms(y: np.ndarray, sample_rate: int) -> float:
    """Per-channel 120 Hz high-passed RMS, averaged in power."""
    channels = [y] if y.ndim == 1 else [y[:, index] for index in range(y.shape[1])]
    sos = signal.butter(2, 120, "highpass", fs=sample_rate, output="sos")
    power = 0.0
    for channel in channels:
        high_passed = circular_filter(channel, sos)
        power += float(np.mean(high_passed ** 2))
    return float(np.sqrt(power / len(channels)))


def a_weighted_rms(y: np.ndarray, sample_rate: int) -> float:
    mono = y.mean(axis=1) if y.ndim == 2 else y
    spec = np.fft.rfft(mono)
    freqs = np.fft.rfftfreq(len(mono), 1 / sample_rate)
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


def best_loop_point(y: np.ndarray, sample_rate: int) -> tuple[int, float]:
    """Latest lag in the search window whose continuation matches the head."""
    mono = y.mean(axis=1) if y.ndim == 2 else y
    window = min(int(MATCH_WINDOW_SECONDS * sample_rate), len(mono) // 4)
    head = mono[:window].astype(np.float64)
    head -= head.mean()
    head_norm = float(np.sqrt(np.sum(head ** 2)))

    start = int(SEARCH_FROM * len(mono))
    stop = len(mono) - window
    if stop <= start:
        return len(mono), 0.0

    segment = mono[start : stop + window].astype(np.float64)
    dots = np.correlate(segment, head, mode="valid")[: stop - start + 1]
    cumulative = np.concatenate(([0.0], np.cumsum(segment ** 2)))
    energy = cumulative[window : window + len(dots)] - cumulative[: len(dots)]
    denominator = head_norm * np.sqrt(np.maximum(energy, 1e-18))
    correlations = dots / denominator

    # Prefer the longest loop that is within 0.02 of the best match, so the
    # layer does not repeat more often than necessary.
    threshold = float(np.max(correlations)) - 0.02
    candidates = np.where(correlations >= threshold)[0]
    best = int(candidates[-1]) if len(candidates) else int(np.argmax(correlations))
    return start + best, float(correlations[best])


def repair_loop(y: np.ndarray, sample_rate: int) -> tuple[np.ndarray, float]:
    loop_end, correlation = best_loop_point(y, sample_rate)
    if correlation < 0.80 or loop_end <= int(0.5 * sample_rate):
        # Not periodic enough for a clean cut: fall back to a long crossfade.
        loop_end = len(y)
        correlation = 0.0

    fade = min(int(LOOP_FADE_SECONDS * sample_rate), loop_end // 4)
    loop = y[: loop_end - fade].copy()
    if correlation >= 0.80 and fade > 1:
        # tail continues into the head, so start at full tail weight
        for index in range(fade):
            weight = index / (fade - 1)
            loop[index] = y[index] * weight + y[loop_end - fade + index] * (1 - weight)
    elif fade > 1:
        # fallback: equal-power crossfade of the tail into the head
        angle = np.linspace(0, np.pi / 2, fade)
        loop[:fade] = y[:fade] * np.sin(angle)[:, None] + y[loop_end - fade : loop_end] * np.cos(angle)[:, None]
    return loop, correlation


def process(path: Path) -> tuple[np.ndarray, int, dict]:
    source, sample_rate = sf.read(path, always_2d=True)
    y = source.astype(np.float64)
    y -= y.mean(axis=0, keepdims=True)

    # Choose the loop point on the raw waveform: the sub-bass carries most of
    # the periodic energy, so a high-pass first would blur the match.
    loop, correlation = repair_loop(y, sample_rate)

    sos = signal.butter(2, 35, "highpass", fs=sample_rate, output="sos")
    loop = np.column_stack(
        [circular_filter(loop[:, channel], sos) for channel in range(loop.shape[1])]
    )

    # Circular (periodic) resample to the usual WebAudio rate: the browser then
    # decodes without its own non-circular resampler, which would break the seam.
    if sample_rate != TARGET_SAMPLE_RATE:
        target_length = int(round(len(loop) * TARGET_SAMPLE_RATE / sample_rate))
        loop = signal.resample(loop, target_length, axis=0)
        sample_rate = TARGET_SAMPLE_RATE

    audible = audible_rms(loop, sample_rate)
    gain = min(4.0, max(0.25, TARGET_AUDIBLE_RMS / max(audible, 1e-9)))
    loop *= gain

    peak = float(np.max(np.abs(loop)))
    if peak > MAX_PEAK:
        loop *= MAX_PEAK / peak
        gain *= MAX_PEAK / peak

    stats = {
        "seconds": len(loop) / sample_rate,
        "correlation": correlation,
        "gain": gain,
        "audible": audible_rms(loop, sample_rate),
        "peak": float(np.max(np.abs(loop))),
        "a": a_weighted_rms(loop, sample_rate),
        "seam": seam_ratio(loop),
    }
    return loop, sample_rate, stats


def write_preview(rendered: dict[str, tuple[np.ndarray, int]]) -> Path:
    """13 s audition: idle -> low -> mid with equal-power crossfades."""
    sample_rate = next(iter(rendered.values()))[1]
    total = 13 * sample_rate
    t = np.arange(total) / sample_rate

    up = np.clip((t - 2.5) / 1.5, 0, 1)
    down = np.clip((t - 8.0) / 1.5, 0, 1)
    gains = {
        "idle": np.cos(up * np.pi / 2),
        "low": np.sin(up * np.pi / 2) * np.cos(down * np.pi / 2),
        "mid": np.sin(down * np.pi / 2),
    }

    mix = np.zeros((total, next(iter(rendered.values()))[0].shape[1]))
    for key, (audio, _) in rendered.items():
        tiled = np.resize(audio, (total, audio.shape[1]))
        mix += tiled * gains[key][:, None]

    fade = int(0.03 * sample_rate)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "engine-layers-preview.ogg"
    sf.write(path, mix, sample_rate, format="OGG", subtype="VORBIS")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    rendered: dict[str, tuple[np.ndarray, int]] = {}
    for key in KEYS:
        source_path = SOURCE_DIR / f"sfx_engine_{key}_loop.ogg"
        if not source_path.exists():
            raise SystemExit(f"Missing {source_path}")

        audio, sample_rate, stats = process(source_path)
        rendered[key] = (audio, sample_rate)

        print(
            f"{key:5s} {stats['seconds']:.2f}s sr={sample_rate} ch={audio.shape[1]} "
            f"loop-corr={stats['correlation']:.3f} gain={stats['gain']:.2f} "
            f"audible={stats['audible']:.4f} peak={stats['peak']:.3f} "
            f"A={stats['a']:.4f} seam/p99={stats['seam']:.2f}"
        )

        wav_path = MASTER_DIR / f"sfx_engine_{key}_loop.wav"
        sf.write(wav_path, audio, sample_rate, subtype="PCM_16")

        ogg_path = OUT_DIR / f"sfx_engine_{key}_loop.ogg"
        sf.write(ogg_path, audio, sample_rate, format="OGG", subtype="VORBIS")
        print(f"  -> {ogg_path} ({ogg_path.stat().st_size / 1024:.0f} KB)")

    preview = write_preview(rendered)
    print(f"  -> {preview} (idle 0-2.5 s, low 4-8 s, mid 9.5-13 s)")


if __name__ == "__main__":
    main()
