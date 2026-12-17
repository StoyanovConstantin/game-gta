import { describe, expect, it } from 'vitest';
import { TutorialService, type TutorialTelemetry } from './tutorial';

function telemetry(partial: Partial<TutorialTelemetry> = {}): TutorialTelemetry {
  return {
    speed: 0,
    hasTarget: true,
    deliveries: 0,
    handbrake: false,
    stars: 0,
    radioPressed: false,
    ...partial,
  };
}

describe('tutorial', () => {
  it('stays off when the first run is already complete', () => {
    const tutorial = new TutorialService(false);
    expect(tutorial.isActive).toBe(false);
    expect(tutorial.update(telemetry({ speed: 40 }), 1)).toBe('done');
  });

  it('walks gas → throw → drift → radio → done', () => {
    const tutorial = new TutorialService(true);
    expect(tutorial.current).toBe('gas');

    tutorial.update(telemetry({ speed: 9.9 }), 1 / 60);
    expect(tutorial.current).toBe('gas');

    tutorial.update(telemetry({ speed: 10 }), 1 / 60);
    expect(tutorial.current).toBe('throw');

    tutorial.update(telemetry({ deliveries: 0 }), 1 / 60);
    expect(tutorial.current).toBe('throw');

    tutorial.update(telemetry({ deliveries: 1 }), 1 / 60);
    expect(tutorial.current).toBe('drift');

    tutorial.update(telemetry({ handbrake: true, speed: 5 }), 1 / 60);
    expect(tutorial.current).toBe('drift');

    tutorial.update(telemetry({ handbrake: true, speed: 15 }), 1 / 60);
    expect(tutorial.current).toBe('radio');

    tutorial.update(telemetry({ stars: 1 }), 1 / 60);
    expect(tutorial.current).toBe('radio');

    tutorial.update(telemetry({ stars: 1, radioPressed: true }), 1 / 60);
    expect(tutorial.current).toBe('done');
    expect(tutorial.isActive).toBe(false);
  });

  it('skips the radio step when no stars appear', () => {
    const tutorial = new TutorialService(true);
    tutorial.update(telemetry({ speed: 12 }), 1);
    tutorial.update(telemetry({ deliveries: 1 }), 1);
    tutorial.update(telemetry({ handbrake: true, speed: 20 }), 1);
    expect(tutorial.current).toBe('radio');

    tutorial.update(telemetry(), 20);
    expect(tutorial.current).toBe('done');
  });

  it('times out the drift hint so it never sticks forever', () => {
    const tutorial = new TutorialService(true);
    tutorial.update(telemetry({ speed: 12 }), 1);
    tutorial.update(telemetry({ deliveries: 1 }), 1);
    tutorial.update(telemetry(), 18);
    expect(tutorial.current).toBe('radio');
  });

  it('can be re-enabled from settings', () => {
    const tutorial = new TutorialService(false);
    tutorial.enable();
    expect(tutorial.current).toBe('gas');
    expect(tutorial.isActive).toBe(true);
    tutorial.disable();
    expect(tutorial.current).toBe('done');
  });
});
