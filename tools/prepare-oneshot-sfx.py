#!/usr/bin/env python3
"""Prepare the one-shot SFX added by the project owner.

Sources:
  art-src/audio/sfx/source/sfx_prop_break.ogg
  art-src/audio/sfx/source/sfx_impact_{1,2,3}.ogg
  art-src/audio/sfx/source/sfx_delivery.ogg
  art-src/audio/sfx/source/sfx_delivery_style.ogg
  art-src/audio/sfx/source/sfx_star_up.ogg
  art-src/audio/sfx/source/sfx_pickup_{star,heart,nitro}.ogg
  art-src/audio/sfx/source/sfx_radio_{switch,denied}.ogg
  art-src/audio/sfx/source/sfx_ui_{click,confirm,denied}.ogg
  art-src/audio/sfx/source/sfx_purchase.ogg
  art-src/audio/sfx/source/sfx_countdown.ogg
  art-src/audio/sfx/source/sfx_finish_busted.ogg

All are one-shots, so no loop repair. Processing:
  * downmix to mono when the channels are correlated, otherwise keep stereo;
  * DC removal and 30 Hz high-pass;
  * resample to 48 kHz (matching the game's AudioContext);
  * peak-normalise to -1.4 dBFS and add short click-free fades.

Outputs:
  public/assets/audio/<same names>.ogg
  art-src/audio/sfx/<same names>.wav
  art-src/audio/sfx/sfx-oneshots-preview.ogg (audition)

Usage: python tools/prepare-oneshot-sfx.py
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
TARGET_PEAK = 0.85

# name -> keep stereo? (music-like delivery sounds keep their width)
FILES = {
    "sfx_prop_break": False,
    "sfx_prop_palm_break": False,
    "sfx_prop_light_break": False,
    "sfx_impact_1": False,
    "sfx_impact_2": False,
    "sfx_impact_3": False,
    "sfx_delivery": True,
    "sfx_delivery_style": True,
    "sfx_star_up": False,
    "sfx_pickup_star": True,
    "sfx_pickup_heart": False,
    "sfx_pickup_nitro": False,
    "sfx_radio_switch": True,
    "sfx_radio_denied": False,
    "sfx_ui_click": False,
    "sfx_ui_confirm": False,
    "sfx_ui_denied": False,
    "sfx_purchase": False,
    "sfx_countdown": False,
    "sfx_finish_busted": False,
}


def load(path: Path, keep_stereo: bool) -> tuple[np.ndarray, int]:
    source, sample_rate = sf.read(path, always_2d=True)
    if not keep_stereo or source.shape[1] == 1:
        data = source.mean(axis=1, keepdims=True)
    else:
        data = source.astype(np.float64)
    data = data - data.mean(axis=0, keepdims=True)
    return data, sample_rate


def process(name: str) -> dict:
    path = SOURCE_DIR / f"{name}.ogg"
    if not path.exists():
        raise SystemExit(f"Missing {path}")

    data, sample_rate = load(path, FILES[name])
    sos = signal.butter(2, 30, "highpass", fs=sample_rate, output="sos")
    data = signal.sosfilt(sos, data, axis=0)

    if sample_rate != TARGET_SR:
        data = signal.resample_poly(data, TARGET_SR, sample_rate, axis=0)
        sample_rate = TARGET_SR

    peak = float(np.max(np.abs(data)))
    if peak > 0:
        data *= TARGET_PEAK / peak

    fade_in = int(0.001 * sample_rate)
    fade_out = int(0.010 * sample_rate)
    data[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    data[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]

    sf.write(MASTER_DIR / f"{name}.wav", data, sample_rate, subtype="PCM_16")
    sf.write(OUT_DIR / f"{name}.ogg", data, sample_rate, format="OGG", subtype="VORBIS")

    return {
        "seconds": len(data) / sample_rate,
        "rms": float(np.sqrt(np.mean(data ** 2))),
        "peak": float(np.max(np.abs(data))),
        "channels": data.shape[1],
    }


def write_preview(rendered: dict[str, np.ndarray], sample_rate: int) -> Path:
    placements = [
        ("sfx_impact_1", 0.0),
        ("sfx_impact_2", 1.1),
        ("sfx_impact_3", 2.3),
        ("sfx_prop_break", 3.9),
        ("sfx_delivery", 4.7),
        ("sfx_delivery_style", 6.2),
        ("sfx_star_up", 7.6),
        ("sfx_countdown", 11.2),
        ("sfx_finish_busted", 12.6),
    ]
    total = int(17.0 * sample_rate)
    mix = np.zeros(total)
    for name, start in placements:
        audio = rendered[name].mean(axis=1)
        if name == "sfx_finish_busted":
            audio = audio[: int(4.0 * sample_rate)]
        begin = int(start * sample_rate)
        count = min(len(audio), total - begin)
        segment = audio[:count].copy()
        fade = int(0.03 * sample_rate)
        segment[:fade] *= np.linspace(0, 1, fade)
        segment[-fade:] *= np.linspace(1, 0, fade)
        mix[begin : begin + count] += segment

    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "sfx-oneshots-preview.ogg"
    # Write in blocks: a single 17 s Vorbis write can exhaust libsndfile's stack.
    with sf.SoundFile(path, "w", samplerate=sample_rate, channels=1, format="OGG", subtype="VORBIS") as handle:
        block = 4096
        for offset in range(0, len(mix), block):
            handle.write(mix[offset : offset + block])
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    rendered: dict[str, np.ndarray] = {}
    for name in FILES:
        stats = process(name)
        rendered[name] = sf.read(MASTER_DIR / f"{name}.wav", always_2d=True)[0]
        print(
            f"{name:22s} {stats['seconds']:.2f}s ch={stats['channels']} "
            f"rms={stats['rms']:.3f} peak={stats['peak']:.3f}"
        )

    preview = write_preview(rendered, TARGET_SR)
    print(f"  -> {preview} (impacts, prop, delivery, star, countdown, busted)")


if __name__ == "__main__":
    main()
