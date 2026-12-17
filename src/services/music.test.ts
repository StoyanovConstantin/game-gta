import { describe, expect, it } from 'vitest';
import { MUSIC_PATTERNS, midiToHz, stepDuration } from './music';

describe('procedural music', () => {
  it('has three stations at the tempos from GDD §11', () => {
    expect(MUSIC_PATTERNS[1].bpm).toBe(100);
    expect(MUSIC_PATTERNS[2].bpm).toBe(112);
    expect(MUSIC_PATTERNS[3].bpm).toBe(140);
  });

  it('every station has an eight-bar loop with drums, bass, a lead and chords', () => {
    for (const pattern of Object.values(MUSIC_PATTERNS)) {
      expect(pattern.steps).toBe(128);
      const loopSeconds = (pattern.steps * 60) / pattern.bpm / 4;
      expect(loopSeconds).toBeGreaterThan(13);
      expect(pattern.kick.length).toBeGreaterThan(0);
      expect(pattern.snare.length).toBeGreaterThan(0);
      expect(pattern.hat.length).toBeGreaterThan(0);
      expect(pattern.bass.some((note) => note !== null)).toBe(true);
      expect(pattern.lead.some((note) => note !== null)).toBe(true);
      expect(pattern.chords.length).toBeGreaterThanOrEqual(16);
      expect(pattern.chords[pattern.chords.length - 1]!.step).toBe(120);
      expect(pattern.filter).toBeGreaterThan(500);
    }
  });

  it('notes stay in a sane MIDI range', () => {
    for (const pattern of Object.values(MUSIC_PATTERNS)) {
      const notes = [
        ...pattern.bass.filter((note): note is number => note !== null),
        ...pattern.lead.filter((note): note is number => note !== null),
        ...pattern.chords.flatMap((chord) => chord.notes),
      ];
      for (const note of notes) {
        expect(note).toBeGreaterThanOrEqual(28);
        expect(note).toBeLessThanOrEqual(96);
      }
    }
  });

  it('converts MIDI to Hz and applies swing', () => {
    expect(midiToHz(69)).toBeCloseTo(440, 6);
    expect(midiToHz(81)).toBeCloseTo(880, 6);

    const pattern = MUSIC_PATTERNS[1];
    const straight = stepDuration(pattern, 0);
    const swung = stepDuration(pattern, 1);
    expect(swung).toBeGreaterThan(straight);
    expect(straight + swung).toBeCloseTo(60 / pattern.bpm / 2, 6);
  });
});
