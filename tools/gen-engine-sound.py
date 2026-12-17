#!/usr/bin/env python3
"""Generate the experimental synthetic engine layers (not used at runtime).

The shipped engine set is prepared from real recordings by
``tools/prepare-engine-samples.py``; this script is kept as a deterministic
fallback/reference and writes only into ``art-src/audio/engine/synthetic/`` so
it can never overwrite the runtime files.

Each layer is a physically-inspired, perfectly loopable steady-state engine
note (4-cylinder, 4-stroke): firing pulses excite a small bank of exhaust
resonances, intake noise and a mechanical click sit on top, and the whole mix
is saturated, EQ'd and normalised.

Periodicity: the buffer is exactly ``LOOP_SECONDS`` long, every firing event is
placed on a grid of ``N_FIRES / LOOP_SECONDS`` with wrap-around tails, and all
continuous tones/LFOs sit on multiples of ``1 / LOOP_SECONDS``. The rendered
loop therefore joins itself sample-accurately instead of relying on a crossfade.

Outputs (synthetic, not shipped):
  art-src/audio/engine/synthetic/*.ogg
  art-src/audio/engine/synthetic/*.wav

Usage: python tools/gen-engine-sound.py
Requires: numpy, scipy, soundfile (pip install numpy scipy soundfile).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SR = 44_100
LOOP_SECONDS = 4.0
N = int(SR * LOOP_SECONDS)
OUT_DIR = Path("art-src/audio/engine/synthetic")
MASTER_DIR = OUT_DIR
TARGET_RMS = 0.10
MAX_PEAK = 0.9


@dataclass
class Layer:
    key: str
    label: str
    fires: int
    pulse_decay: float
    attack: float
    resonances: list[tuple[float, float, float]]
    puff_gain: float
    puff_decay: float
    puff_band: tuple[float, float]
    body_hz: float
    body_gain_db: float
    highpass_hz: float
    lowpass_hz: float
    drive: float
    intake_gain: float
    intake_band: tuple[float, float]
    intake_peak_hz: float
    intake_peak_gain_db: float
    lope_hz: float
    lope_depth: float
    jitter: float
    low_shelf_db: float = -7.0
    high_shelf_db: float = 5.0
    whine: float = 0.0
    whine_hz: float = 0.0
    noise_variants: int = 8
    seed: int = 0
    buffers: dict = field(default_factory=dict)

    @property
    def f0(self) -> float:
        return self.fires / LOOP_SECONDS


LAYERS = [
    Layer(
        key="idle",
        label="idle / 960 rpm",
        fires=128,  # 32 Hz firing rate
        pulse_decay=0.070,
        attack=0.0018,
        resonances=[(120, 0.050, 1.00), (240, 0.040, 0.90), (360, 0.026, 0.68), (480, 0.016, 0.44)],
        puff_gain=0.55,
        puff_decay=0.035,
        puff_band=(200, 1800),
        body_hz=240,
        body_gain_db=2.5,
        highpass_hz=90,
        lowpass_hz=1700,
        drive=1.2,
        intake_gain=0.050,
        intake_band=(400, 2000),
        intake_peak_hz=900,
        intake_peak_gain_db=2.0,
        lope_hz=0.75,
        lope_depth=0.080,
        jitter=0.00040,
        low_shelf_db=-6.0,
        high_shelf_db=6.0,
        seed=11,
    ),
    Layer(
        key="mid",
        label="cruise / 2400 rpm",
        fires=320,  # 80 Hz
        pulse_decay=0.025,
        attack=0.0012,
        resonances=[(150, 0.030, 1.00), (300, 0.020, 0.90), (450, 0.012, 0.60), (600, 0.008, 0.40)],
        puff_gain=0.90,
        puff_decay=0.018,
        puff_band=(300, 3600),
        body_hz=300,
        body_gain_db=2.0,
        highpass_hz=90,
        lowpass_hz=3400,
        drive=1.6,
        intake_gain=0.130,
        intake_band=(600, 3200),
        intake_peak_hz=1500,
        intake_peak_gain_db=3.0,
        lope_hz=1.5,
        lope_depth=0.030,
        jitter=0.00012,
        low_shelf_db=-5.0,
        high_shelf_db=5.0,
        seed=12,
    ),
    Layer(
        key="high",
        label="high / 4710 rpm",
        fires=628,  # 157 Hz
        pulse_decay=0.0115,
        attack=0.0009,
        resonances=[(170, 0.017, 1.00), (340, 0.010, 0.90), (510, 0.006, 0.60), (680, 0.004, 0.45)],
        puff_gain=1.35,
        puff_decay=0.009,
        puff_band=(500, 6000),
        body_hz=340,
        body_gain_db=1.5,
        highpass_hz=95,
        lowpass_hz=5400,
        drive=2.0,
        intake_gain=0.220,
        intake_band=(900, 5000),
        intake_peak_hz=2400,
        intake_peak_gain_db=3.0,
        lope_hz=2.0,
        lope_depth=0.020,
        jitter=0.00006,
        low_shelf_db=-3.0,
        high_shelf_db=4.0,
        whine=0.008,
        whine_hz=2600.0,
        seed=13,
    ),
]


# --- small helpers ---------------------------------------------------------


def add_wrapped(buffer: np.ndarray, start: int, wave: np.ndarray) -> None:
    """Add `wave` at `start`, wrapping past the end for a seamless loop."""
    size = len(buffer)
    start %= size
    length = len(wave)
    if length >= size:
        # Extremely long tail: fold it over itself.
        for offset in range(0, length, size):
            chunk = wave[offset : offset + size]
            buffer[: len(chunk)] += chunk
        return
    end = start + length
    if end <= size:
        buffer[start:end] += wave
    else:
        first = size - start
        buffer[start:] += wave[:first]
        buffer[: length - first] += wave[first:]


def circular_filter(x: np.ndarray, sos: np.ndarray, passes: int = 4) -> np.ndarray:
    """Steady-state filter for a periodic signal: filter several copies, keep the middle one."""
    tiled = np.tile(x, passes)
    filtered = signal.sosfilt(sos, tiled)
    start = N * (passes // 2)
    return filtered[start : start + N]


def peaking_sos(freq: float, gain_db: float, q: float = 1.1) -> np.ndarray:
    """RBJ peaking EQ as a single second-order section."""
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    alpha = math.sin(w0) / (2 * q)
    cos_w0 = math.cos(w0)
    b0 = 1 + alpha * a
    b1 = -2 * cos_w0
    b2 = 1 - alpha * a
    a0 = 1 + alpha / a
    a1 = -2 * cos_w0
    a2 = 1 - alpha / a
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def low_shelf_sos(freq: float, gain_db: float, slope: float = 1.0) -> np.ndarray:
    """RBJ low shelf: negative gain removes sub-bass that phones cannot play."""
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / 2 * math.sqrt((a + 1 / a) * (1 / slope - 1) + 2)
    two_sqrt_a_alpha = 2 * math.sqrt(a) * alpha
    b0 = a * ((a + 1) - (a - 1) * cos_w0 + two_sqrt_a_alpha)
    b1 = 2 * a * ((a - 1) - (a + 1) * cos_w0)
    b2 = a * ((a + 1) - (a - 1) * cos_w0 - two_sqrt_a_alpha)
    a0 = (a + 1) + (a - 1) * cos_w0 + two_sqrt_a_alpha
    a1 = -2 * ((a - 1) + (a + 1) * cos_w0)
    a2 = (a + 1) + (a - 1) * cos_w0 - two_sqrt_a_alpha
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def high_shelf_sos(freq: float, gain_db: float, slope: float = 1.0) -> np.ndarray:
    """RBJ high shelf: brings back induction/mechanical detail on small speakers."""
    a = 10 ** (gain_db / 40.0)
    w0 = 2 * math.pi * freq / SR
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / 2 * math.sqrt((a + 1 / a) * (1 / slope - 1) + 2)
    two_sqrt_a_alpha = 2 * math.sqrt(a) * alpha
    b0 = a * ((a + 1) + (a - 1) * cos_w0 + two_sqrt_a_alpha)
    b1 = -2 * a * ((a - 1) + (a + 1) * cos_w0)
    b2 = a * ((a + 1) + (a - 1) * cos_w0 - two_sqrt_a_alpha)
    a0 = (a + 1) - (a - 1) * cos_w0 + two_sqrt_a_alpha
    a1 = 2 * ((a - 1) - (a + 1) * cos_w0)
    a2 = (a + 1) - (a - 1) * cos_w0 - two_sqrt_a_alpha
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]])


def normalise(x: np.ndarray, rms_target: float) -> np.ndarray:
    x = x - x.mean()
    rms = float(np.sqrt(np.mean(x ** 2)))
    if rms > 0:
        x = x * (rms_target / rms)
    peak = float(np.max(np.abs(x)))
    if peak > MAX_PEAK:
        # Soft-limit the rare transients without flattening the body.
        x = np.tanh(x / MAX_PEAK) * MAX_PEAK
        rms = float(np.sqrt(np.mean(x ** 2)))
        if rms > 0:
            x = x * (rms_target / rms)
        peak = float(np.max(np.abs(x)))
        if peak > MAX_PEAK:
            x = x * (MAX_PEAK / peak)
    return x


# --- rendering -------------------------------------------------------------


def make_noise_variants(layer: Layer, rng: np.random.Generator) -> list[np.ndarray]:
    length = int(min(0.55, max(8 * layer.puff_decay, 8 * layer.pulse_decay, 0.03)) * SR)
    sos = signal.butter(2, layer.puff_band, "bandpass", fs=SR, output="sos")
    variants = []
    for _ in range(layer.noise_variants):
        raw = rng.standard_normal(length)
        shaped = signal.sosfilt(sos, raw)
        variants.append(shaped / max(float(np.max(np.abs(shaped))), 1e-9))
    return variants


def make_click_variants(layer: Layer, rng: np.random.Generator) -> list[np.ndarray]:
    length = int(0.004 * SR)
    sos = signal.butter(3, 1800, "highpass", fs=SR, output="sos")
    variants = []
    for _ in range(layer.noise_variants):
        raw = rng.standard_normal(length)
        shaped = signal.sosfilt(sos, raw)
        variants.append(shaped / max(float(np.max(np.abs(shaped))), 1e-9))
    return variants


def render(layer: Layer) -> np.ndarray:
    rng = np.random.default_rng(layer.seed)
    f0 = layer.f0

    # --- firing pulses -----------------------------------------------------
    pulse_len = int(min(0.55, max(8 * layer.pulse_decay, 8 * layer.puff_decay, 0.03)) * SR)
    tt = np.arange(pulse_len) / SR
    attack = 1 - np.exp(-tt / layer.attack)

    noise_variants = make_noise_variants(layer, rng)
    click_variants = make_click_variants(layer, rng)

    def build_pulse() -> np.ndarray:
        wave = np.zeros(pulse_len)
        for freq, decay, gain in layer.resonances:
            # A little per-strike scatter smears the harmonic lines the way a
            # real exhaust does, instead of sounding like a static organ.
            detuned = freq * rng.uniform(0.985, 1.015)
            phase = rng.uniform(0, 2 * math.pi)
            wave += gain * np.sin(2 * math.pi * detuned * tt + phase) * np.exp(-tt / decay)
        wave *= attack
        return wave

    pulse_variants = [build_pulse() for _ in range(layer.noise_variants)]
    for wave in pulse_variants:
        fade = int(0.012 * SR)
        wave[-fade:] *= np.linspace(1, 0, fade) ** 2

    # --- event grid --------------------------------------------------------
    fires = layer.fires
    times = np.arange(fires) / f0 + rng.uniform(-layer.jitter, layer.jitter, fires)
    times %= LOOP_SECONDS
    pattern = np.array([1.0, 0.90, 1.0, 0.95, 0.98, 0.88, 1.0, 0.94])
    gains = pattern[np.arange(fires) % len(pattern)] * rng.uniform(0.92, 1.08, fires)
    variants = rng.integers(0, layer.noise_variants, fires)

    pulses = np.zeros(N)
    for n in range(fires):
        variant = int(variants[n])
        pulse = pulse_variants[variant] * gains[n]
        puff = noise_variants[variant]
        puff = puff[:pulse_len] * np.exp(-tt / layer.puff_decay) * attack * layer.puff_gain
        click = click_variants[variant]
        click = np.pad(click, (0, max(0, pulse_len - len(click))))[:pulse_len]
        click = click * np.exp(-tt / 0.0012) * 0.50
        add_wrapped(pulses, int(times[n] * SR), pulse + puff + click)

    # --- continuous body ---------------------------------------------------
    t = np.arange(N) / SR
    body = np.zeros(N)
    # Firing-order tones give the low end a stable pitch.
    for multiple, amp in ((1.0, 0.030), (2.0, 0.018)):
        freq = f0 * multiple
        body += amp * np.sin(2 * math.pi * freq * t + rng.uniform(0, 2 * math.pi))

    # --- intake / induction noise -----------------------------------------
    white = rng.standard_normal(N)
    intake_sos = signal.butter(2, layer.intake_band, "bandpass", fs=SR, output="sos")
    intake = circular_filter(white, intake_sos)
    intake = circular_filter(intake, peaking_sos(layer.intake_peak_hz, layer.intake_peak_gain_db, 0.9))
    intake /= max(float(np.max(np.abs(intake))), 1e-9)

    # --- mix, lope and saturation -----------------------------------------
    lope = 1 + layer.lope_depth * np.sin(2 * math.pi * layer.lope_hz * t + 0.9)
    mix = (pulses * 1.0 + body * 0.35 + intake * layer.intake_gain) * lope
    if layer.whine:
        whine = np.sin(2 * math.pi * layer.whine_hz * t) * (
            1 + 0.25 * np.sin(2 * math.pi * 1.75 * t)
        )
        mix += whine * layer.whine * (0.6 + 0.4 * np.sin(2 * math.pi * 0.5 * t + 0.4))

    mix -= mix.mean()
    mix /= max(float(np.max(np.abs(mix))), 1e-9)
    mix = np.tanh(layer.drive * mix) / math.tanh(layer.drive)

    # --- EQ ----------------------------------------------------------------
    stages = [
        signal.butter(2, layer.highpass_hz, "highpass", fs=SR, output="sos"),
        low_shelf_sos(140, layer.low_shelf_db),
        peaking_sos(layer.body_hz, layer.body_gain_db, 1.0),
        high_shelf_sos(1800, layer.high_shelf_db),
        signal.butter(2, layer.lowpass_hz, "low", fs=SR, output="sos"),
    ]
    sos = np.vstack(stages)
    mix = circular_filter(mix, sos)

    return normalise(mix, TARGET_RMS)


# --- reporting -------------------------------------------------------------


def report(layer: Layer, x: np.ndarray) -> None:
    n = len(x)
    rms = float(np.sqrt(np.mean(x ** 2)))
    peak = float(np.max(np.abs(x)))
    crest = 20 * math.log10(peak / max(rms, 1e-9))

    window = np.hanning(n)
    spec = np.abs(np.fft.rfft(x * window))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    power = spec ** 2
    total = max(power.sum(), 1e-9)
    centroid = float((spec * freqs).sum() / max(spec.sum(), 1e-9))
    cumulative = np.cumsum(power)
    rolloff = float(freqs[np.searchsorted(cumulative, cumulative[-1] * 0.85)])

    steps = np.abs(np.diff(x))
    seam = abs(float(x[0] - x[-1]))
    seam_ratio = seam / max(float(np.percentile(steps, 99)), 1e-9)

    low = float(power[freqs < 300].sum() / total)
    mid = float(power[(freqs >= 300) & (freqs < 1500)].sum() / total)
    high = float(power[freqs >= 1500].sum() / total)

    print(
        f"{layer.key:5s} f0={layer.f0:6.1f}Hz ({layer.label:18s}) "
        f"rms={rms:.3f} peak={peak:.3f} crest={crest:4.1f}dB "
        f"centroid={centroid:5.0f}Hz rolloff={rolloff:5.0f}Hz "
        f"low/mid/high={low:.2f}/{mid:.2f}/{high:.2f} seam/p99={seam_ratio:.2f}"
    )


def write_preview(rendered: dict[str, np.ndarray]) -> Path:
    """12 s audition: idle -> mid -> high with the same equal-power crossfades."""
    total = 12 * SR
    t = np.arange(total) / SR
    idle = np.resize(rendered["idle"], total)
    mid = np.resize(rendered["mid"], total)
    high = np.resize(rendered["high"], total)

    up1 = np.clip((t - 3.0) / 2.0, 0, 1)
    down1 = np.clip((t - 7.0) / 2.0, 0, 1)
    g_idle = np.cos(up1 * np.pi / 2)
    g_mid = np.sin(up1 * np.pi / 2) * np.cos(down1 * np.pi / 2)
    g_high = np.sin(down1 * np.pi / 2)

    mix = idle * g_idle + mid * g_mid + high * g_high
    fade = int(0.03 * SR)
    mix[:fade] *= np.linspace(0, 1, fade)
    mix[-fade:] *= np.linspace(1, 0, fade)
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= 0.85 / peak

    path = MASTER_DIR / "engine-layers-preview.ogg"
    sf.write(path, mix, SR, format="OGG", subtype="VORBIS")
    print(f"  -> {path} (audition: idle 0-3 s, mid 5-7 s, high 9-12 s)")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MASTER_DIR.mkdir(parents=True, exist_ok=True)

    rendered: dict[str, np.ndarray] = {}
    for layer in LAYERS:
        audio = render(layer)
        rendered[layer.key] = audio
        report(layer, audio)

        wav_path = MASTER_DIR / f"sfx_engine_{layer.key}_loop.wav"
        sf.write(wav_path, audio, SR, subtype="PCM_16")

        ogg_path = OUT_DIR / f"sfx_engine_{layer.key}_loop.ogg"
        sf.write(ogg_path, audio, SR, format="OGG", subtype="VORBIS")
        print(f"  -> {ogg_path} ({ogg_path.stat().st_size / 1024:.0f} KB), {wav_path.name}")

    write_preview(rendered)


if __name__ == "__main__":
    main()
