import { describe, expect, it } from 'vitest';
import {
  ENGINE_BOOST_END_KMH,
  ENGINE_BOOST_FROM_KMH,
  ENGINE_BOOST_MAX,
  ENGINE_DEBUG_MAX_KMH,
  ENGINE_IDLE_FROM_KMH,
  ENGINE_IDLE_ONLY_KMH,
  ENGINE_LAYERS,
  ENGINE_TARGET_AUDIBLE_RMS,
  audibleRmsOfChannel,
  engineMix,
  parseEngineDebug,
  rmsGain,
  rmsOfChannel,
} from './engineLayers';

describe('layered engine mix', () => {
  it('has idle and low layers pointing at WAV loops', () => {
    expect(ENGINE_LAYERS.map((layer) => layer.key)).toEqual(['idle', 'low']);
    for (const layer of ENGINE_LAYERS) {
      expect(layer.file).toMatch(/^assets\/audio\/sfx_engine_[a-z]+_loop\.wav$/);
    }
  });

  it('boosts the idle layer above the driving layer', () => {
    const idle = ENGINE_LAYERS.find((layer) => layer.key === 'idle');
    const low = ENGINE_LAYERS.find((layer) => layer.key === 'low');
    expect(idle?.boost).toBeGreaterThan(1);
    expect(low?.boost ?? 1).toBe(1);
  });

  it('keeps only idle at or below 5 km/h', () => {
    for (const speed of [0, 1, ENGINE_IDLE_ONLY_KMH]) {
      const mix = engineMix(speed);
      expect(mix.idle).toBeCloseTo(1, 6);
      expect(mix.low).toBeCloseTo(0, 6);
    }
  });

  it('crossfades idle out between 5 and 35 km/h', () => {
    expect(engineMix(20).idle).toBeCloseTo(Math.SQRT1_2, 6);
    expect(engineMix(20).low).toBeCloseTo(Math.SQRT1_2, 6);

    let previousIdle = 1;
    let previousLow = 0;
    for (let speed = 0; speed <= ENGINE_IDLE_FROM_KMH; speed += 0.5) {
      const mix = engineMix(speed);
      expect(mix.idle).toBeLessThanOrEqual(previousIdle + 1e-9);
      expect(mix.low).toBeGreaterThanOrEqual(previousLow - 1e-9);
      previousIdle = mix.idle;
      previousLow = mix.low;
    }
    expect(engineMix(ENGINE_IDLE_FROM_KMH).idle).toBeCloseTo(0, 6);
    expect(engineMix(ENGINE_IDLE_FROM_KMH).low).toBeCloseTo(1, 6);
  });

  it('keeps the driving layer at full level up to 120 km/h', () => {
    for (const speed of [35, 60, 100, ENGINE_BOOST_FROM_KMH]) {
      const mix = engineMix(speed);
      expect(mix.low).toBeCloseTo(1, 6);
      expect(mix.highSpeed).toBeCloseTo(1, 6);
    }
  });

  it('boosts the driving layer above 120 km/h up to +35 %', () => {
    const middle = engineMix((ENGINE_BOOST_FROM_KMH + ENGINE_BOOST_END_KMH) / 2);
    expect(middle.highSpeed).toBeGreaterThan(1);
    expect(middle.highSpeed).toBeLessThan(ENGINE_BOOST_MAX);
    expect(engineMix(ENGINE_BOOST_END_KMH).highSpeed).toBeCloseTo(ENGINE_BOOST_MAX, 6);
    expect(engineMix(250).highSpeed).toBeCloseTo(ENGINE_BOOST_MAX, 6);
  });

  it('clamps invalid and negative speeds', () => {
    expect(engineMix(-10).idle).toBeCloseTo(1, 6);
    expect(engineMix(Number.NaN).idle).toBeCloseTo(1, 6);
  });

  it('normalises sample loudness with sane clamps', () => {
    expect(rmsGain(ENGINE_TARGET_AUDIBLE_RMS)).toBeCloseTo(1, 6);
    expect(rmsGain(1)).toBe(0.25);
    expect(rmsGain(0.001)).toBe(4);
    expect(rmsGain(0)).toBe(1);
  });

  it('measures audible RMS above 120 Hz, not sub-bass', () => {
    const sampleRate = 48_000;
    const seconds = 1;
    const t = Array.from({ length: sampleRate * seconds }, (_, i) => i / sampleRate);
    const sine = (frequency: number, amplitude = 1): Float32Array =>
      Float32Array.from(t, (value) => amplitude * Math.sin(2 * Math.PI * frequency * value));

    expect(audibleRmsOfChannel(sine(1000), sampleRate)).toBeGreaterThan(0.65);
    expect(audibleRmsOfChannel(sine(40), sampleRate)).toBeLessThan(0.1);
    expect(audibleRmsOfChannel(new Float32Array(sampleRate).fill(0.5), sampleRate)).toBeLessThan(0.01);
    expect(audibleRmsOfChannel(new Float32Array(0), sampleRate)).toBe(0);
  });

  it('measures RMS over a PCM channel', () => {
    expect(rmsOfChannel(new Float32Array([1, -1, 1, -1]), 1)).toBeCloseTo(1, 6);
    expect(rmsOfChannel(new Float32Array([0, 0, 0, 0]))).toBe(0);
    expect(rmsOfChannel(new Float32Array([0.5, 0.5]))).toBeCloseTo(0.5, 6);
  });

  it('parses the ?engine audition override', () => {
    expect(parseEngineDebug(null)).toBeNull();
    expect(parseEngineDebug('')).toBeNull();
    expect(parseEngineDebug('  ')).toBeNull();
    expect(parseEngineDebug('idle')).toBe(0);
    expect(parseEngineDebug('low')).toBeCloseTo(60 / ENGINE_DEBUG_MAX_KMH, 6);
    expect(parseEngineDebug('MID')).toBe(1);
    expect(parseEngineDebug('HIGH')).toBe(1);
    expect(parseEngineDebug('1')).toBe(1);
    expect(parseEngineDebug('0.5')).toBe(0.5);
    expect(parseEngineDebug('0,75')).toBe(0.75);
    expect(parseEngineDebug('2')).toBe(1);
    expect(parseEngineDebug('-1')).toBe(0);
    expect(parseEngineDebug('loud')).toBeNull();
  });
});
