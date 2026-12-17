#!/usr/bin/env python3
"""Create AAC/M4A fallbacks for the Ogg runtime audio.

iOS Safari (Wang engine) still has spotty Ogg Vorbis support, so the game tries
Ogg first and falls back to these files. AAC is kept at 64 kbit/s: speech and
engine/effect one-shots stay clear, while the three radio tracks stay compact.

Usage: python tools/prepare-audio-fallbacks.py
Requires: av (PyAV), which ships its own FFmpeg build.
"""
from __future__ import annotations

from pathlib import Path

import av
from av.audio.resampler import AudioResampler

AUDIO_DIR = Path("public/assets/audio")
BITRATE = 64_000
RATE = 48_000


def transcode(source: Path) -> Path:
    target = source.with_suffix(".m4a")
    input_file = av.open(str(source))
    output_file = av.open(str(target), "w", format="mp4")
    try:
        source_stream = input_file.streams.audio[0]
        layout = source_stream.layout.name or "mono"
        output_stream = output_file.add_stream("aac", rate=RATE)
        output_stream.bit_rate = BITRATE
        output_stream.layout = layout
        resampler = AudioResampler(format="fltp", layout=layout, rate=RATE)

        for frame in input_file.decode(audio=0):
            for resampled in resampler.resample(frame):
                for packet in output_stream.encode(resampled):
                    output_file.mux(packet)

        for packet in output_stream.encode(None):
            output_file.mux(packet)
    finally:
        input_file.close()
        output_file.close()
    return target


def main() -> None:
    sources = sorted(AUDIO_DIR.glob("*.ogg"))
    if not sources:
        raise SystemExit(f"No Ogg files in {AUDIO_DIR}")
    for source in sources:
        target = transcode(source)
        print(f"{source.name:32s} -> {target.name} ({target.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
