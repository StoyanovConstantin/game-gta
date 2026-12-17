import type { RadioId } from '../content/radio';

/**
 * Procedural music loops. Real tracks replace these in M5; until then each
 * station gets a deterministic 32-step pattern at the tempo from GDD §11
 * (synthwave 100, latin 112, rock 140 BPM). Pure data, no WebAudio here, so
 * the arrangement is testable without a browser.
 */
export interface MusicPattern {
  id: RadioId;
  bpm: number;
  /** 16th-note steps in the loop. */
  steps: number;
  kick: readonly number[];
  snare: readonly number[];
  hat: readonly number[];
  /** MIDI note per 16th, or null for a rest. */
  bass: ReadonlyArray<number | null>;
  /** Sparse lead/arp line on top. */
  lead: ReadonlyArray<number | null>;
  /** Sustained pad chords started at the given steps. */
  chords: ReadonlyArray<{ step: number; notes: readonly number[] }>;
  waves: { bass: OscillatorType; lead: OscillatorType; pad: OscillatorType };
  /** Low-pass cutoff for the whole station bus. */
  filter: number;
  /** 0..0.25 delay applied to odd 16ths for a human groove. */
  swing: number;
}

function empty(steps = 32): Array<number | null> {
  return new Array<number | null>(steps).fill(null);
}

function bassLine(root: number, fifth: number, octave = 12): Array<number | null> {
  const line = empty();
  for (const step of [0, 3, 6, 10, 16, 19, 22, 26]) line[step] = root;
  for (const step of [8, 24]) line[step] = fifth;
  line[12] = root + octave;
  line[28] = fifth;
  return line;
}

function arp(notes: readonly number[], every = 2, offset = 2): Array<number | null> {
  const line = empty();
  let index = 0;
  for (let step = offset; step < 32; step += every) {
    line[step] = notes[index % notes.length]!;
    index++;
  }
  return line;
}

function repeat<T>(values: readonly T[], times: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < times; i++) out.push(...values);
  return out;
}

/**
 * Tiles a two-bar phrase into an eight-bar loop (~19 s at 100 BPM), which is
 * long enough to not feel like a 5-second ringtone. Real 30 s tracks replace
 * these in M5; the scheduler does not change.
 */
function expandLoop(pattern: MusicPattern, passes = 4): MusicPattern {
  return {
    ...pattern,
    steps: pattern.steps * passes,
    kick: repeat(pattern.kick, passes),
    snare: repeat(pattern.snare, passes),
    hat: repeat(pattern.hat, passes),
    bass: repeat(pattern.bass, passes),
    lead: repeat(pattern.lead, passes),
    chords: Array.from({ length: passes }, (_, pass) =>
      pattern.chords.map((chord) => ({
        step: chord.step + pass * pattern.steps,
        notes: chord.notes,
      })),
    ).flat(),
  };
}

const SYNTHWAVE: MusicPattern = {
  id: 1,
  bpm: 100,
  steps: 32,
  kick: [0, 8, 16, 24],
  snare: [4, 12, 20, 28],
  hat: [2, 6, 10, 14, 18, 22, 26, 30],
  bass: bassLine(33, 29),
  lead: arp([69, 72, 76, 79, 76, 72]),
  chords: [
    { step: 0, notes: [57, 60, 64] },
    { step: 8, notes: [53, 57, 60] },
    { step: 16, notes: [48, 52, 55] },
    { step: 24, notes: [55, 59, 62] },
  ],
  waves: { bass: 'sawtooth', lead: 'square', pad: 'triangle' },
  filter: 1800,
  swing: 0.04,
};

const LATIN: MusicPattern = {
  id: 2,
  bpm: 112,
  steps: 32,
  kick: [0, 6, 8, 16, 22, 24],
  snare: [12, 28],
  hat: [2, 6, 10, 14, 18, 22, 26, 30],
  bass: bassLine(38, 45),
  lead: arp([74, 77, 81, 84, 81, 77], 3, 3),
  chords: [
    { step: 0, notes: [50, 53, 57] },
    { step: 8, notes: [46, 50, 53] },
    { step: 16, notes: [43, 46, 50] },
    { step: 24, notes: [45, 49, 52] },
  ],
  waves: { bass: 'triangle', lead: 'square', pad: 'sawtooth' },
  filter: 2400,
  swing: 0.08,
};

const ROCK: MusicPattern = {
  id: 3,
  bpm: 140,
  steps: 32,
  kick: [0, 4, 8, 12, 16, 20, 24, 28],
  snare: [4, 12, 20, 28],
  hat: [2, 6, 10, 14, 18, 22, 26, 30],
  bass: bassLine(40, 45),
  lead: arp([76, 79, 83, 86], 4, 0),
  chords: [
    { step: 0, notes: [40, 47] },
    { step: 8, notes: [43, 50] },
    { step: 16, notes: [38, 45] },
    { step: 24, notes: [45, 52] },
  ],
  waves: { bass: 'sawtooth', lead: 'square', pad: 'sawtooth' },
  filter: 3200,
  swing: 0,
};

export const MUSIC_PATTERNS: Record<RadioId, MusicPattern> = {
  1: expandLoop(SYNTHWAVE),
  2: expandLoop(LATIN),
  3: expandLoop(ROCK),
};

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 16th-note duration in seconds, including a small swing on odd steps. */
export function stepDuration(pattern: MusicPattern, step: number): number {
  const base = 60 / pattern.bpm / 4;
  return step % 2 === 1 ? base * (1 + pattern.swing) : base * (1 - pattern.swing);
}
