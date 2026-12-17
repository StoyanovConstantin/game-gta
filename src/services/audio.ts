import { MUSIC_PATTERNS, midiToHz, stepDuration, type MusicPattern } from './music';
import {
  ENGINE_BOOST_END_KMH,
  ENGINE_DEBUG_MAX_KMH,
  ENGINE_LAYERS,
  audibleRmsOfChannel,
  engineMix,
  parseEngineDebug,
  rmsGain,
  type EngineLayerDef,
} from './engineLayers';
import type { RadioId } from '../content/radio';
import { sirenLevel, sirenWeights, skidLevel, skidWeights } from './effectMix';
import { propBreakSound } from './propSounds';

const MUSIC_LOOKAHEAD = 0.25;
const MUSIC_TICK_MS = 60;
const CROSSFADE = 0.4;
/** Global music level trim: −30 % then another −20 % => 0.56. */
const MUSIC_BUS_TRIM = 0.56;
/** Per-station trim for the recorded tracks (measured RMS). */
const STATION_TRIM: Record<RadioId, number> = { 1: 0.72, 2: 1.15, 3: 1.0 };
/** Master gain for the sampled engine (layers are already RMS-normalised). */
const ENGINE_MASTER_GAIN = 0.4;
/** Bus levels for the sampled gameplay loops (files are RMS-normalised). */
const SKID_GAIN = 0.65;
const SIREN_GAIN = 0.45;
const NITRO_GAIN = 0.16; // 0.187 * 0.85 = 0.15895 -> 0.16
/** Impact trim: previous −20 % and another −20 % => 0.64. */
const CRASH_GAIN = 0.64;

interface StationBus {
  gain: GainNode;
  filter: BiquadFilterNode;
}

interface EngineLayer {
  def: EngineLayerDef;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Per-file gain that brings the sample to ENGINE_TARGET_RMS. */
  norm: number;
}

/**
 * WebAudio: one master bus, separate music/SFX buses, procedural music loops,
 * engine/siren/skid loops and short effects.
 *
 * Everything is lazy and guarded: without a user gesture or an AudioContext
 * the game stays silent instead of throwing. Mute is applied on the master
 * gain, so the loop nodes can keep running and resume instantly.
 */
export class AudioService {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  private stations: Partial<Record<RadioId, StationBus>> = {};
  private station: RadioId = 1;
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  /** Recorded station tracks streamed through MediaElementSource. */
  private readonly musicElements: Partial<Record<RadioId, HTMLAudioElement>> = {};
  private readonly musicElementGains: Partial<Record<RadioId, GainNode>> = {};
  private sampleMusicReady = false;
  private musicFadedOut = false;

  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineOscillators: OscillatorNode[] = [];
  /** Keeps the synth fallback silent once sampled layers are ready. */
  private synthGain: GainNode | null = null;
  private engineLayers: EngineLayer[] = [];
  private engineSamples = false;

  private sirenGain: GainNode | null = null;
  private sirenPan: StereoPannerNode | null = null;
  /** Sampled siren: two loops crossfaded by proximity, through the same pan. */
  private sirenBus: GainNode | null = null;
  private sirenFarGain: GainNode | null = null;
  private sirenCloseGain: GainNode | null = null;
  private sirenFarSource: AudioBufferSourceNode | null = null;
  private sirenCloseSource: AudioBufferSourceNode | null = null;

  private skidGain: GainNode | null = null;
  /** Sampled skid: small/big loops crossfaded by slide intensity. */
  private skidBus: GainNode | null = null;
  private skidSmallGain: GainNode | null = null;
  private skidBigGain: GainNode | null = null;
  private skidSmallSource: AudioBufferSourceNode | null = null;
  private skidBigSource: AudioBufferSourceNode | null = null;

  private nitroBuffer: AudioBuffer | null = null;
  private effectSamples = false;
  private readonly nitroVoices = new Set<AudioBufferSourceNode>();

  /** One-shot samples: impacts, prop break, delivery, star, countdown, busted. */
  private readonly oneShots = new Map<string, AudioBuffer>();
  private oneShotSamples = false;

  private musicVolume = 0.7;
  private sfxVolume = 0.8;
  private muted = false;
  private unlocked = false;
  /** `?engine=0.9` / `?engine=high` locks the mix for auditioning (0..1). */
  private readonly engineDebugRatio: number | null;

  constructor() {
    this.engineDebugRatio =
      typeof window === 'undefined'
        ? null
        : parseEngineDebug(new URLSearchParams(window.location.search).get('engine'));
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock(): void {
    if (!this.context) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;

      // Pin the context to 48 kHz so the engine WAV loops decode without the
      // browser's non-periodic resampler, which would break their seams.
      try {
        this.context = new Ctor({ sampleRate: 48000 });
      } catch {
        this.context = new Ctor();
      }
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.context.destination);

      this.musicBus = this.context.createGain();
      this.musicBus.gain.value = this.musicVolume * MUSIC_BUS_TRIM;
      this.musicBus.connect(this.master);

      this.sfxBus = this.context.createGain();
      this.sfxBus.gain.value = this.sfxVolume;
      this.sfxBus.connect(this.master);

      this.noise = this.createNoiseBuffer();
      this.createStations();
      this.createLoops();
      this.startMusic();
      this.startSampleMusic();
    }

    if (this.context.state === 'suspended') {
      void this.context.resume();
    }
    this.unlocked = true;
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.min(1, Math.max(0, music));
    this.sfxVolume = Math.min(1, Math.max(0, sfx));
    if (this.musicBus) {
      this.musicBus.gain.value = this.musicFadedOut
        ? 0.0001
        : this.musicVolume * MUSIC_BUS_TRIM;
    }
    if (this.sfxBus) this.sfxBus.gain.value = this.sfxVolume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
    }
    if (!muted && this.context) {
      // Do not fast-forward the whole pattern after a long mute.
      this.nextStepTime = this.context.currentTime + 0.05;
    }
    if (!muted && this.sampleMusicReady) {
      this.playMusicElement(this.station);
    }
  }

  /** Switches the music loop with a short crossfade (GDD §11). */
  setStation(station: RadioId): void {
    this.station = station;
    if (!this.context) return;

    const now = this.context.currentTime;
    this.musicFadedOut = false;
    const musicTarget = this.musicVolume * MUSIC_BUS_TRIM;
    if (this.musicBus) {
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(musicTarget, now, 0.08);
    }

    for (const [id, bus] of Object.entries(this.stations)) {
      const target = Number(id) === station ? 1 : 0;
      bus.gain.gain.setTargetAtTime(target, now, CROSSFADE / 3);
    }

    if (!this.sampleMusicReady) return;

    for (const [id, gain] of Object.entries(this.musicElementGains)) {
      if (!gain) continue;
      const key = Number(id) as RadioId;
      const target = key === station ? STATION_TRIM[key] : 0;
      gain.gain.setTargetAtTime(target, now, CROSSFADE / 3);
    }

    this.playMusicElement(station);

    const active = this.musicElements[station];
    if (active) {
      active.addEventListener('playing', () => this.pauseInactiveMusic(), { once: true });
      if (!active.paused) this.pauseInactiveMusic();
    }
  }

  private pauseInactiveMusic(): void {
    for (const [id, element] of Object.entries(this.musicElements)) {
      if (element && Number(id) !== this.station) element.pause();
    }
  }

  /** Fades the whole music bus out; used for the BUSTED end sting. */
  fadeOutMusic(seconds = 1.2): void {
    if (!this.context || !this.musicBus) return;
    this.musicFadedOut = true;
    const now = this.context.currentTime;
    const gain = this.musicBus.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(gain.value, 0.0001), now);
    gain.linearRampToValueAtTime(0.0001, now + Math.max(0.1, seconds));

    window.setTimeout(() => {
      if (!this.musicBus || this.musicBus.gain.value > 0.001) return;
      for (const element of Object.values(this.musicElements)) element?.pause();
    }, (seconds + 0.2) * 1000);
  }

  get currentStation(): RadioId {
    return this.station;
  }

  // --- loops ---------------------------------------------------------------

  setEngine(speedKmh: number, throttle: number, active = true): void {
    if (!this.context || !this.engineGain || !this.engineFilter) return;

    const nav = this.engineDebugRatio;
    const speed = nav !== null ? nav * ENGINE_DEBUG_MAX_KMH : Math.max(0, speedKmh);
    const gas = Math.min(1, Math.max(0, throttle));
    const now = this.context.currentTime;

    if (this.engineSamples && this.engineLayers.length > 0) {
      const mix = engineMix(speed);
      this.engineLayers.forEach((layer) => {
        const weight = layer.def.key === 'idle' ? mix.idle : mix.low;
        const highSpeed = layer.def.key === 'low' ? mix.highSpeed : 1;
        const target = weight * layer.norm * (layer.def.boost ?? 1) * highSpeed;
        layer.gain.gain.setTargetAtTime(target, now, 0.08);

        // Idle revs slightly with the throttle; the driving loop follows speed.
        const rate =
          layer.def.key === 'idle'
            ? 0.98 + gas * 0.05
            : 0.97 + Math.min(1, speed / ENGINE_BOOST_END_KMH) * 0.06;
        layer.source.playbackRate.setTargetAtTime(rate, now, 0.1);
      });
      this.engineGain.gain.setTargetAtTime(active ? ENGINE_MASTER_GAIN : 0, now, 0.08);
      const ratio = Math.min(1, speed / ENGINE_BOOST_END_KMH);
      this.engineFilter.frequency.setTargetAtTime(700 + ratio * 4200 + gas * 300, now, 0.1);
      return;
    }

    // Synth fallback until (or if) the samples cannot be decoded.
    const ratio = Math.min(1, speed / ENGINE_BOOST_END_KMH);
    const gain = active ? 0.016 + ratio * 0.02 + gas * 0.018 : 0;
    this.engineGain.gain.setTargetAtTime(gain, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + ratio * 1500, now, 0.1);

    const base = 54 + ratio * 132;
    this.engineOscillators.forEach((oscillator, index) => {
      oscillator.frequency.setTargetAtTime(base * (index === 1 ? 1.012 : 1), now, 0.08);
    });
  }

  setSiren(intensity: number, pan = 0): void {
    if (!this.context || !this.sirenGain || !this.sirenPan) return;
    const now = this.context.currentTime;
    const level = sirenLevel(intensity);
    this.sirenPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.1);

    if (this.effectSamples && this.sirenBus && this.sirenFarGain && this.sirenCloseGain) {
      const { far, close } = sirenWeights(level);
      this.sirenBus.gain.setTargetAtTime(level * SIREN_GAIN, now, 0.12);
      this.sirenFarGain.gain.setTargetAtTime(far, now, 0.12);
      this.sirenCloseGain.gain.setTargetAtTime(close, now, 0.12);
      return;
    }

    // Synth fallback until (or if) the samples cannot be decoded.
    this.sirenGain.gain.setTargetAtTime(level * 0.045, now, 0.12);
  }

  setSkid(active: boolean, intensity = 1): void {
    if (!this.context || !this.skidGain) return;
    const now = this.context.currentTime;
    const level = skidLevel(intensity);

    if (this.effectSamples && this.skidBus && this.skidSmallGain && this.skidBigGain) {
      const { small, big } = skidWeights(level);
      this.skidBus.gain.setTargetAtTime(active ? level * SKID_GAIN : 0, now, 0.05);
      this.skidSmallGain.gain.setTargetAtTime(small, now, 0.05);
      this.skidBigGain.gain.setTargetAtTime(big, now, 0.05);
      return;
    }

    // Synth fallback until (or if) the samples cannot be decoded.
    this.skidGain.gain.setTargetAtTime(active ? 0.045 + level * 0.035 : 0, now, 0.05);
  }

  /** Silences all gameplay loops (pause, result, scene shutdown). */
  stopGameplayLoops(): void {
    this.setEngine(0, 0, false);
    this.setSiren(0, 0);
    this.setSkid(false);
    for (const voice of this.nitroVoices) {
      try {
        voice.stop();
      } catch {
        // already stopped
      }
    }
    this.nitroVoices.clear();
  }

  // --- one-shot effects ----------------------------------------------------

  blip(frequency = 660, duration = 0.07, type: OscillatorType = 'triangle', volume = 0.18): void {
    if (!this.ready()) return;
    this.tone(this.sfxBus!, this.context!.currentTime, frequency, duration, { type, volume });
  }

  uiClick(): void {
    if (this.playSample('uiClick', 0.28)) return;
    this.blip(620, 0.045, 'triangle', 0.1);
  }

  uiConfirm(): void {
    if (!this.ready()) return;
    if (this.playSample('uiConfirm', 0.4)) return;
    const now = this.context!.currentTime;
    this.tone(this.sfxBus!, now, 660, 0.07, { type: 'triangle', volume: 0.12 });
    this.tone(this.sfxBus!, now + 0.06, 880, 0.09, { type: 'triangle', volume: 0.11 });
  }

  denied(): void {
    if (!this.ready()) return;
    if (this.playSample('uiDenied', 0.4)) return;
    this.blip(150, 0.16, 'sawtooth', 0.1);
  }

  purchase(): void {
    if (!this.ready()) return;
    if (this.playSample('purchase', 0.42)) return;
    const now = this.context!.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.tone(this.sfxBus!, now + index * 0.055, frequency, 0.11, {
        type: 'triangle',
        volume: 0.09,
      });
    });
  }

  delivery(style = false): void {
    if (!this.ready()) return;
    if (this.playSample(style ? 'deliveryStyle' : 'delivery', style ? 0.32 : 0.44)) return;

    const now = this.context!.currentTime;
    const base = style ? 880 : 784;
    this.tone(this.sfxBus!, now, base, 0.1, { type: 'triangle', volume: 0.12 });
    this.tone(this.sfxBus!, now + 0.07, base * 1.25, 0.13, { type: 'triangle', volume: 0.11 });
    if (style) {
      this.tone(this.sfxBus!, now + 0.15, base * 1.5, 0.18, { type: 'square', volume: 0.07 });
    }
  }

  miss(): void {
    if (!this.ready()) return;
    const now = this.context!.currentTime;
    this.tone(this.sfxBus!, now, 180, 0.14, {
      type: 'sawtooth',
      volume: 0.09,
      endFrequency: 110,
    });
  }

  nitro(): void {
    if (!this.ready()) return;
    const context = this.context!;
    const now = context.currentTime;

    if (this.nitroBuffer) {
      const duration = this.nitroBuffer.duration;
      const fadeIn = Math.min(0.006, duration / 4);
      const fadeOut = Math.min(0.04, duration / 4);

      const source = context.createBufferSource();
      source.buffer = this.nitroBuffer;

      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(NITRO_GAIN, now + fadeIn);
      gain.gain.setValueAtTime(NITRO_GAIN, now + duration - fadeOut);
      gain.gain.linearRampToValueAtTime(0.0001, now + duration);

      source.connect(gain);
      gain.connect(this.sfxBus!);
      source.onended = () => {
        this.nitroVoices.delete(source);
        source.disconnect();
        gain.disconnect();
      };
      this.nitroVoices.add(source);
      source.start(now);
      source.stop(now + duration + 0.02);
      return;
    }

    // Synth fallback until (or if) the sample cannot be decoded.
    this.noiseBurst(now, 0.34, 900, 1.2, 0.13, 'bandpass', 2800);
    this.tone(this.sfxBus!, now, 170, 0.38, {
      type: 'sawtooth',
      volume: 0.08,
      endFrequency: 78,
    });
  }

  impact(strength: number): void {
    if (!this.ready()) return;
    const pick = 1 + Math.floor(Math.random() * 3);
    const volume =
      Math.round(Math.min(0.4, 0.1 + Math.max(0, strength) * 0.02) * CRASH_GAIN * 100) / 100;
    if (this.playSample(`impact${pick}`, volume, 0.94 + Math.random() * 0.12)) return;

    const now = this.context!.currentTime;
    const synthVolume =
      Math.round(Math.min(0.24, 0.06 + strength * 0.02) * CRASH_GAIN * 100) / 100;
    this.noiseBurst(
      now,
      0.16 + Math.random() * 0.12,
      420 + Math.random() * 260,
      0.9,
      synthVolume,
      'lowpass',
    );
    this.tone(this.sfxBus!, now, 90 + Math.random() * 30, 0.2, {
      type: 'sine',
      volume: synthVolume * 0.8,
      endFrequency: 45,
    });
  }

  /** Dedicated destruction hit; palms/planters and lights use own samples. */
  propBreak(key = ''): void {
    const kind = propBreakSound(key);
    const rate = 0.97 + Math.random() * 0.06;
    if (kind === 'palm' && this.playSample('propPalmBreak', 0.26, rate)) return;
    if (kind === 'light' && this.playSample('propLightBreak', 0.26, rate)) return;
    if (this.playSample('propBreak', 0.26, rate)) return;
    this.impact(6);
  }

  star(): void {
    if (!this.ready()) return;
    if (this.playSample('starUp', 0.28)) return;

    const now = this.context!.currentTime;
    [659.25, 830.61, 987.77].forEach((frequency, index) => {
      this.tone(this.sfxBus!, now + index * 0.07, frequency, 0.14, {
        type: 'square',
        volume: 0.07,
      });
    });
  }

  /** Heart / nitro / wanted-star picked up on the road. */
  pickup(kind: 'heart' | 'nitro' | 'star'): void {
    if (!this.ready()) return;
    const name = kind === 'heart' ? 'pickupHeart' : kind === 'nitro' ? 'pickupNitro' : 'pickupStar';
    if (this.playSample(name, kind === 'star' ? 0.4 : 0.45)) return;
    if (kind === 'star') this.star();
    else this.purchase();
  }

  tick(): void {
    this.blip(1180, 0.035, 'square', 0.05);
  }

  /** Last-seconds warning; sampled when available, otherwise the plain tick. */
  countdown(): void {
    if (!this.ready()) return;
    if (this.playSample('countdown', 0.32)) return;
    this.tick();
  }

  radioSwitch(): void {
    if (!this.ready()) return;
    if (this.playSample('radioSwitch', 0.35)) return;

    const now = this.context!.currentTime;
    this.noiseBurst(now, 0.1, 1400, 3, 0.05, 'bandpass', 2600);
    this.tone(this.sfxBus!, now, 500, 0.08, { type: 'square', volume: 0.05, endFrequency: 760 });
  }

  /** Radio switch pressed while the station cooldown is still running. */
  radioDenied(): void {
    if (!this.ready()) return;
    if (this.playSample('radioDenied', 0.55)) return;
    this.denied();
  }

  /** Plays the end sting for every end reason; returns its length in seconds. */
  finish(reason: 'wrecked' | 'busted' | 'timeup' | 'running'): number {
    const sample = this.oneShots.get('finishBusted');
    if (sample && this.ready()) {
      this.playBuffer(sample, 0.4);
      return sample.duration;
    }
    if (!this.ready()) return 0;

    const now = this.context!.currentTime;
    const notes =
      reason === 'wrecked'
        ? [440, 330, 220]
        : reason === 'busted'
          ? [392, 311, 233]
          : [659.25, 523.25, 392];
    notes.forEach((frequency, index) => {
      this.tone(this.sfxBus!, now + index * 0.13, frequency, 0.3, {
        type: reason === 'timeup' ? 'triangle' : 'sawtooth',
        volume: 0.1,
      });
    });
    return 0.75;
  }

  // --- internals -----------------------------------------------------------

  private ready(): boolean {
    return Boolean(this.context && this.sfxBus && !this.muted);
  }

  private createNoiseBuffer(): AudioBuffer {
    const context = this.context!;
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private createStations(): void {
    const context = this.context!;
    const musicBus = this.musicBus!;

    for (const id of [1, 2, 3] as const) {
      const gain = context.createGain();
      gain.gain.value = id === this.station ? 1 : 0;

      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = MUSIC_PATTERNS[id].filter;
      filter.Q.value = 0.7;

      gain.connect(filter);
      filter.connect(musicBus);
      this.stations[id] = { gain, filter };
    }
  }

  private createLoops(): void {
    const context = this.context!;
    const sfx = this.sfxBus!;

    // Engine: two detuned saws through a low-pass, gain follows throttle.
    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;
    this.engineFilter.Q.value = 3.5;

    this.engineGain = context.createGain();
    this.engineGain.gain.value = 0;

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(sfx);

    // Separate gate so the oscillators mute as soon as sampled layers arrive.
    this.synthGain = context.createGain();
    this.synthGain.gain.value = 1;
    this.synthGain.connect(this.engineFilter);

    for (const detune of [0, -8]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = 60;
      oscillator.detune.value = detune;
      oscillator.connect(this.synthGain);
      oscillator.start();
      this.engineOscillators.push(oscillator);
    }

    // Siren: wailing tone, panned by the nearest cop's horizontal offset.
    this.sirenGain = context.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenPan = context.createStereoPanner();
    this.sirenGain.connect(this.sirenPan);
    this.sirenPan.connect(sfx);

    const sirenFilter = context.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.value = 1100;
    sirenFilter.Q.value = 2.5;
    sirenFilter.connect(this.sirenGain);

    const siren = context.createOscillator();
    siren.type = 'triangle';
    siren.frequency.value = 760;

    const lfo = context.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 1.7;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain);
    lfoGain.connect(siren.frequency);

    siren.connect(sirenFilter);
    siren.start();
    lfo.start();

    // Tyre screech: filtered noise loop.
    this.skidGain = context.createGain();
    this.skidGain.gain.value = 0;
    this.skidGain.connect(sfx);

    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1900;
    skidFilter.Q.value = 1.4;
    skidFilter.connect(this.skidGain);

    const skid = context.createBufferSource();
    skid.buffer = this.noise;
    skid.loop = true;
    skid.connect(skidFilter);
    skid.start();

    // Sample loading is async and best-effort: the synth stays as a fallback.
    void this.loadEngineLayers();
    void this.loadEffectSamples();
    void this.loadOneShotSamples();
  }

  /** Tries each URL in order; Safari needs the AAC fallback instead of Ogg. */
  private async decodeFirst(paths: readonly string[]): Promise<AudioBuffer> {
    const context = this.context;
    if (!context) throw new Error('AudioContext disposed');
    let lastError: unknown = null;
    for (const path of paths) {
      const url = new URL(path, document.baseURI).href;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${response.status} ${url}`);
        return await context.decodeAudioData(await response.arrayBuffer());
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError ?? new Error(`audio sample missing: ${paths[0] ?? '?'}`);
  }

  /**
   * Decodes the two engine loops and starts them silently. Until this
   * resolves, `setEngine` keeps driving the oscillator fallback.
   */
  private async loadEngineLayers(): Promise<void> {
    const context = this.context;
    if (!context) return;

    try {
      const buffers = await Promise.all(
        ENGINE_LAYERS.map((def) =>
          this.decodeFirst(def.fallback ? [def.file, def.fallback] : [def.file]),
        ),
      );
      if (!this.context) return; // disposed while decoding

      ENGINE_LAYERS.forEach((def, index) => {
        const buffer = buffers[index]!;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const gain = context.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(this.engineFilter!);
        source.start();

        let power = 0;
        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
          const rms = audibleRmsOfChannel(buffer.getChannelData(channel), buffer.sampleRate);
          power += rms * rms;
        }
        const audible = Math.sqrt(power / buffer.numberOfChannels);

        this.engineLayers.push({
          def,
          source,
          gain,
          norm: rmsGain(audible),
        });
      });

      // Steady-state loops do not need the synth's resonant peak.
      this.engineFilter!.Q.value = 1.2;
      this.engineSamples = true;
      this.synthGain?.gain.setTargetAtTime(0, context.currentTime, 0.08);
    } catch (error) {
      // Missing or undecodable files must never silence the game.
      console.warn('[sunset] engine samples unavailable, using synth', error);
    }
  }

  private async loadEffectSamples(): Promise<void> {
    const context = this.context;
    if (!context) return;

    const files = {
      skidSmall: 'assets/audio/sfx_skid_small_loop.ogg',
      skidBig: 'assets/audio/sfx_skid_big_loop.ogg',
      sirenFar: 'assets/audio/sfx_siren_far_loop.ogg',
      sirenClose: 'assets/audio/sfx_siren_close_loop.ogg',
      nitro: 'assets/audio/sfx_nitro_loop.ogg',
    } as const;

    try {
      const names = Object.keys(files) as (keyof typeof files)[];
      const buffers = await Promise.all(
        names.map((name) =>
          this.decodeFirst([files[name], files[name].replace(/\.ogg$/, '.m4a')]),
        ),
      );
      if (!this.context) return; // disposed while decoding

      const byName = Object.fromEntries(
        names.map((name, index) => [name, buffers[index]!]),
      ) as Record<keyof typeof files, AudioBuffer>;

      const makeLoop = (buffer: AudioBuffer, destination: AudioNode) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(destination);
        source.start();
        return { source, gain };
      };

      // Skid: two loops -> layer gains -> skid bus -> sfx.
      this.skidBus = context.createGain();
      this.skidBus.gain.value = 0;
      this.skidBus.connect(this.sfxBus!);
      const skidSmall = makeLoop(byName.skidSmall, this.skidBus);
      const skidBig = makeLoop(byName.skidBig, this.skidBus);
      this.skidSmallSource = skidSmall.source;
      this.skidSmallGain = skidSmall.gain;
      this.skidBigSource = skidBig.source;
      this.skidBigGain = skidBig.gain;

      // Siren: two loops -> layer gains -> siren bus -> existing stereo pan.
      this.sirenBus = context.createGain();
      this.sirenBus.gain.value = 0;
      this.sirenBus.connect(this.sirenPan!);
      const sirenFar = makeLoop(byName.sirenFar, this.sirenBus);
      const sirenClose = makeLoop(byName.sirenClose, this.sirenBus);
      this.sirenFarSource = sirenFar.source;
      this.sirenFarGain = sirenFar.gain;
      this.sirenCloseSource = sirenClose.source;
      this.sirenCloseGain = sirenClose.gain;

      this.nitroBuffer = byName.nitro;
      this.effectSamples = true;

      // Crossfade the procedural fallbacks out; the sample buses take over.
      const now = context.currentTime;
      this.skidGain?.gain.setTargetAtTime(0, now, 0.05);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.05);
    } catch (error) {
      // Missing or undecodable files must never silence the game.
      console.warn('[sunset] effect samples unavailable, using synth', error);
    }
  }

  private async loadOneShotSamples(): Promise<void> {
    const context = this.context;
    if (!context) return;

    const files = {
      propBreak: 'assets/audio/sfx_prop_break.ogg',
      propPalmBreak: 'assets/audio/sfx_prop_palm_break.ogg',
      propLightBreak: 'assets/audio/sfx_prop_light_break.ogg',
      impact1: 'assets/audio/sfx_impact_1.ogg',
      impact2: 'assets/audio/sfx_impact_2.ogg',
      impact3: 'assets/audio/sfx_impact_3.ogg',
      delivery: 'assets/audio/sfx_delivery.ogg',
      deliveryStyle: 'assets/audio/sfx_delivery_style.ogg',
      starUp: 'assets/audio/sfx_star_up.ogg',
      pickupStar: 'assets/audio/sfx_pickup_star.ogg',
      pickupHeart: 'assets/audio/sfx_pickup_heart.ogg',
      pickupNitro: 'assets/audio/sfx_pickup_nitro.ogg',
      radioSwitch: 'assets/audio/sfx_radio_switch.ogg',
      radioDenied: 'assets/audio/sfx_radio_denied.ogg',
      uiClick: 'assets/audio/sfx_ui_click.ogg',
      uiConfirm: 'assets/audio/sfx_ui_confirm.ogg',
      uiDenied: 'assets/audio/sfx_ui_denied.ogg',
      purchase: 'assets/audio/sfx_purchase.ogg',
      countdown: 'assets/audio/sfx_countdown.ogg',
      finishBusted: 'assets/audio/sfx_finish_busted.ogg',
    } as const;

    try {
      const names = Object.keys(files) as (keyof typeof files)[];
      const buffers = await Promise.all(
        names.map((name) =>
          this.decodeFirst([files[name], files[name].replace(/\.ogg$/, '.m4a')]),
        ),
      );
      if (!this.context) return; // disposed while decoding

      names.forEach((name, index) => {
        this.oneShots.set(name, buffers[index]!);
      });
      this.oneShotSamples = true;
    } catch (error) {
      // Missing or undecodable files must never silence the game.
      console.warn('[sunset] one-shot samples unavailable, using synth', error);
    }
  }

  private playBuffer(buffer: AudioBuffer, volume: number, rate = 1): void {
    if (!this.ready()) return;
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;

    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.sfxBus!);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  private playSample(name: string, volume: number, rate = 1): boolean {
    if (!this.oneShotSamples) return false;
    const buffer = this.oneShots.get(name);
    if (!buffer) return false;
    this.playBuffer(buffer, volume, rate);
    return true;
  }

  /**
   * Recorded radio tracks: streamed as media elements (no 180 MB of decoded
   * PCM), routed through gains into the music bus for crossfades and volume.
   */
  private startSampleMusic(): void {
    const context = this.context;
    if (!context || this.sampleMusicReady) return;

    // Safari (especially iOS 15/16) has no Ogg Vorbis; use the AAC copies.
    const probe = document.createElement('audio');
    const ext = probe.canPlayType('audio/ogg; codecs="vorbis"') !== '' ? 'ogg' : 'm4a';
    const files: Record<RadioId, string> = {
      1: `assets/audio/music_station_1_synthwave.${ext}`,
      2: `assets/audio/music_station_2_latin.${ext}`,
      3: `assets/audio/music_station_3_rock.${ext}`,
    };

    try {
      for (const id of [1, 2, 3] as const) {
        const element = document.createElement('audio');
        element.src = new URL(files[id], document.baseURI).href;
        element.loop = true;
        element.preload = 'none';
        element.style.display = 'none';
        document.body.appendChild(element);

        const gain = context.createGain();
        gain.gain.value = id === this.station ? STATION_TRIM[id] : 0;
        const source = context.createMediaElementSource(element);
        source.connect(gain);
        gain.connect(this.musicBus!);

        this.musicElements[id] = element;
        this.musicElementGains[id] = gain;
      }
      this.sampleMusicReady = true;
      this.playMusicElement(this.station);
    } catch (error) {
      console.warn('[sunset] recorded music unavailable, using synth', error);
    }
  }

  private playMusicElement(station: RadioId): void {
    const element = this.musicElements[station];
    if (!element) return;
    const result = element.play();
    if (result) {
      result
        .then(() => {
          if (this.station === station) this.stopProceduralMusic();
        })
        .catch(() => {
          // Autoplay may still be blocked; the next gesture retries.
        });
    }
  }

  private stopProceduralMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const bus of Object.values(this.stations)) {
      bus.gain.gain.setTargetAtTime(0, now, 0.1);
    }
  }

  private startMusic(): void {
    if (this.musicTimer !== null) return;
    this.nextStepTime = this.context!.currentTime + 0.08;

    this.musicTimer = window.setInterval(() => this.scheduleMusic(), MUSIC_TICK_MS);
  }

  private scheduleMusic(): void {
    const context = this.context;
    if (!context || this.muted) return;

    if (this.nextStepTime < context.currentTime) {
      this.nextStepTime = context.currentTime + 0.05;
    }

    const pattern = MUSIC_PATTERNS[this.station];
    const horizon = context.currentTime + MUSIC_LOOKAHEAD;

    while (this.nextStepTime < horizon) {
      this.playStep(pattern, this.stepIndex, this.nextStepTime);
      this.nextStepTime += stepDuration(pattern, this.stepIndex);
      this.stepIndex = (this.stepIndex + 1) % pattern.steps;
    }
  }

  private playStep(pattern: MusicPattern, step: number, time: number): void {
    const bus = this.stations[pattern.id]?.gain;
    if (!bus || !this.context) return;

    const beat = 60 / pattern.bpm;

    if (pattern.kick.includes(step)) this.kick(time, bus);
    if (pattern.snare.includes(step)) this.snare(time, bus);
    if (pattern.hat.includes(step)) this.hat(time, bus);

    const bass = pattern.bass[step];
    if (bass !== null) {
      this.tone(bus, time, midiToHz(bass), beat * 0.42, {
        type: pattern.waves.bass,
        volume: 0.11,
        attack: 0.012,
      });
    }

    const lead = pattern.lead[step];
    if (lead !== null) {
      this.tone(bus, time, midiToHz(lead), beat * 0.22, {
        type: pattern.waves.lead,
        volume: 0.035,
        attack: 0.008,
      });
    }

    for (const chord of pattern.chords) {
      if (chord.step !== step) continue;
      const duration = beat * 3.6;
      for (const note of chord.notes) {
        this.tone(bus, time, midiToHz(note), duration, {
          type: pattern.waves.pad,
          volume: 0.028,
          attack: 0.18,
        });
      }
    }
  }

  private kick(time: number, bus: AudioNode): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(150, time);
    oscillator.frequency.exponentialRampToValueAtTime(44, time + 0.16);
    gain.gain.setValueAtTime(0.32, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);

    oscillator.connect(gain);
    gain.connect(bus);
    oscillator.start(time);
    oscillator.stop(time + 0.32);
  }

  private snare(time: number, bus: AudioNode): void {
    const context = this.context!;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = 1900;
    filter.Q.value = 0.8;
    gain.gain.setValueAtTime(0.16, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    source.start(time);
    source.stop(time + 0.18);
  }

  private hat(time: number, bus: AudioNode): void {
    const context = this.context!;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    source.buffer = this.noise;
    filter.type = 'highpass';
    filter.frequency.value = 7200;
    gain.gain.setValueAtTime(0.045, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    source.start(time);
    source.stop(time + 0.06);
  }

  private tone(
    bus: AudioNode,
    time: number,
    frequency: number,
    duration: number,
    options: {
      type: OscillatorType;
      volume: number;
      attack?: number;
      endFrequency?: number;
    },
  ): void {
    const context = this.context;
    if (!context) return;

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const attack = options.attack ?? 0.008;

    oscillator.type = options.type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), time);
    if (options.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFrequency),
        time + duration,
      );
    }

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, options.volume), time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    oscillator.connect(gain);
    gain.connect(bus);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.03);
  }

  private noiseBurst(
    time: number,
    duration: number,
    frequency: number,
    q: number,
    volume: number,
    type: BiquadFilterType = 'bandpass',
    endFrequency?: number,
  ): void {
    const context = this.context;
    if (!context || !this.noise) return;

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, time);
    filter.Q.value = q;
    if (endFrequency !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
    }

    gain.gain.setValueAtTime(Math.max(0.0002, volume), time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus!);
    source.start(time);
    source.stop(time + duration + 0.02);
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    for (const oscillator of this.engineOscillators) {
      try {
        oscillator.stop();
      } catch {
        // already stopped
      }
    }
    this.engineOscillators = [];

    for (const layer of this.engineLayers) {
      try {
        layer.source.stop();
      } catch {
        // already stopped
      }
    }
    this.engineLayers = [];
    this.engineSamples = false;

    for (const source of [
      this.skidSmallSource,
      this.skidBigSource,
      this.sirenFarSource,
      this.sirenCloseSource,
    ]) {
      try {
        source?.stop();
      } catch {
        // already stopped
      }
    }
    for (const voice of this.nitroVoices) {
      try {
        voice.stop();
      } catch {
        // already stopped
      }
    }
    this.nitroVoices.clear();

    for (const element of Object.values(this.musicElements)) {
      if (!element) continue;
      element.pause();
      element.removeAttribute('src');
      element.load();
      element.remove();
    }
    for (const id of [1, 2, 3] as const) {
      delete this.musicElements[id];
      delete this.musicElementGains[id];
    }
    this.sampleMusicReady = false;
    this.musicFadedOut = false;

    void this.context?.close();
    this.context = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.stations = {};
    this.engineGain = null;
    this.engineFilter = null;
    this.synthGain = null;
    this.sirenGain = null;
    this.sirenPan = null;
    this.skidGain = null;
    this.skidBus = null;
    this.skidSmallGain = null;
    this.skidBigGain = null;
    this.skidSmallSource = null;
    this.skidBigSource = null;
    this.sirenBus = null;
    this.sirenFarGain = null;
    this.sirenCloseGain = null;
    this.sirenFarSource = null;
    this.sirenCloseSource = null;
    this.nitroBuffer = null;
    this.effectSamples = false;
    this.oneShots.clear();
    this.oneShotSamples = false;
    this.unlocked = false;
  }
}
