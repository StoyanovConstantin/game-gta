/**
 * Two-layer engine sound: an idle loop and a driving loop. There is no
 * discrete gearbox; the mix follows the car's speed in km/h.
 *
 *   <= 5 km/h   — idle only;
 *   5..35 km/h  — equal-power crossfade from idle to the driving loop;
 *   >= 35 km/h  — driving loop only;
 *   > 120 km/h  — the driving loop gets louder towards the nitro top speed.
 *
 * Pure helpers live here so the mix can be tested without WebAudio;
 * `AudioService` only feeds them buffers and gains.
 */
export interface EngineLayerDef {
  key: 'idle' | 'low';
  file: string;
  /** AAC copy for browsers without Ogg Vorbis (iOS Safari). */
  fallback?: string;
  /** Per-layer trim on top of the master engine gain (default 1). */
  boost?: number;
}

export const ENGINE_LAYERS: readonly EngineLayerDef[] = [
  {
    key: 'idle',
    file: 'assets/audio/sfx_engine_idle_loop.wav',
    boost: 1.2,
  },
  {
    key: 'low',
    file: 'assets/audio/sfx_engine_low_loop.wav',
  },
];

/** Below this speed the idle layer starts fading in. */
export const ENGINE_IDLE_FROM_KMH = 35;
/** At or below this speed only the idle layer is audible. */
export const ENGINE_IDLE_ONLY_KMH = 5;
/** Above this speed the driving layer gets a volume boost. */
export const ENGINE_BOOST_FROM_KMH = 120;
/** Speed where the boost reaches its maximum (nitro top speed). */
export const ENGINE_BOOST_END_KMH = 185;
/** Maximum driving-layer boost at `ENGINE_BOOST_END_KMH` (+35 %). */
export const ENGINE_BOOST_MAX = 1.35;
/** Debug override uses 0..1 of this speed. */
export const ENGINE_DEBUG_MAX_KMH = ENGINE_BOOST_END_KMH;

export interface EngineMix {
  idle: number;
  low: number;
  /** Multiplier applied to the driving layer above 120 km/h. */
  highSpeed: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Layer gains for a speed in km/h. Idle and low gains use an equal-power fade. */
export function engineMix(speedKmh: number): EngineMix {
  const speed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const fade = clamp01((speed - ENGINE_IDLE_ONLY_KMH) / (ENGINE_IDLE_FROM_KMH - ENGINE_IDLE_ONLY_KMH));
  const angle = (fade * Math.PI) / 2;
  const idle = Math.cos(angle);
  const low = Math.sin(angle);

  const boostT = clamp01(
    (speed - ENGINE_BOOST_FROM_KMH) / (ENGINE_BOOST_END_KMH - ENGINE_BOOST_FROM_KMH),
  );

  return {
    idle,
    low,
    highSpeed: 1 + boostT * (ENGINE_BOOST_MAX - 1),
  };
}

/** Loudness every layer is normalised to before mixing. */
export const ENGINE_TARGET_AUDIBLE_RMS = 0.075;
export const ENGINE_AUDIBLE_CUTOFF_HZ = 120;

/**
 * Gain that brings a sample to `ENGINE_TARGET_AUDIBLE_RMS`. Clamped so a
 * silent or clipped file cannot blow up the mix.
 */
export function rmsGain(rms: number, target = ENGINE_TARGET_AUDIBLE_RMS): number {
  if (!(rms > 1e-5)) return 1;
  return Math.min(4, Math.max(0.25, target / rms));
}

/**
 * RMS after a 2nd-order Butterworth high-pass at 120 Hz. Full-band RMS is
 * dominated by sub-bass a phone speaker cannot reproduce, so the engine mix
 * equalises this band instead. The filter is run circularly (three passes) so
 * a seamless loop stays seamless.
 */
export function audibleRmsOfChannel(
  data: Float32Array,
  sampleRate: number,
  cutoff = ENGINE_AUDIBLE_CUTOFF_HZ,
): number {
  const length = data.length;
  if (length === 0) return 0;

  const w0 = (2 * Math.PI * cutoff) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((1 + cos) / 2) / a0;
  const b1 = -(1 + cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;

  let x1 = data[length - 1]!;
  let x2 = data[Math.max(0, length - 2)]!;
  let y1 = 0;
  let y2 = 0;
  let sum = 0;

  // Two passes settle the state, the third one is measured.
  const passes = 3;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < length; i++) {
      const x = data[i]!;
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      if (pass === passes - 1) sum += y * y;
    }
  }
  return Math.sqrt(sum / length);
}

/** Cheap RMS over a (possibly huge) PCM channel, sampled with a stride. */
export function rmsOfChannel(data: Float32Array, stride = 16): number {
  if (data.length === 0) return 0;
  const step = Math.max(1, Math.floor(stride));
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += step) {
    const value = data[i]!;
    sum += value * value;
    count++;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/**
 * Debug override for auditioning the engine mix: `?engine=0.9` locks the mix,
 * and `idle` / `low` jump to a representative speed. `mid` and `high` are kept
 * as aliases for the top speed so old links keep working.
 */
export function parseEngineDebug(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const named = value.trim().toLowerCase();
  if (named === 'idle') return 0;
  if (named === 'low') return 60 / ENGINE_DEBUG_MAX_KMH;
  if (named === 'mid' || named === 'high') return 1;
  const numeric = Number(named.replace(',', '.'));
  if (!Number.isFinite(numeric)) return null;
  return Math.min(1, Math.max(0, numeric));
}
