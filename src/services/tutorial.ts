export type TutorialStep = 'gas' | 'throw' | 'drift' | 'radio' | 'done';

export interface TutorialTelemetry {
  speed: number;
  hasTarget: boolean;
  deliveries: number;
  handbrake: boolean;
  stars: number;
  /** True on the frame the player switched the radio. */
  radioPressed: boolean;
}

const DRIFT_TIMEOUT = 18;
const RADIO_TIMEOUT = 15;
const RADIO_WAIT = 20;

/**
 * Contextual first-run tutorial (GDD §13). It never blocks input: it only
 * decides which single hint to show and advances when the player actually
 * performs the action. After the first completed run `tutorialDone` is saved
 * and the service stays disabled until the player asks for a replay.
 */
export class TutorialService {
  private step: TutorialStep = 'gas';
  private timer = 0;
  private enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) this.step = 'done';
  }

  get current(): TutorialStep {
    return this.step;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  get isActive(): boolean {
    return this.enabled && this.step !== 'done';
  }

  /** Settings → "show tutorial again". */
  enable(): void {
    this.enabled = true;
    this.step = 'gas';
    this.timer = 0;
  }

  disable(): void {
    this.enabled = false;
    this.step = 'done';
    this.timer = 0;
  }

  update(telemetry: TutorialTelemetry, dt: number): TutorialStep {
    if (!this.enabled || this.step === 'done') return this.step;

    this.timer += dt;

    switch (this.step) {
      case 'gas':
        if (telemetry.speed >= 10) this.advance('throw');
        break;

      case 'throw':
        if (telemetry.deliveries > 0) this.advance('drift');
        break;

      case 'drift':
        if ((telemetry.handbrake && telemetry.speed > 8) || this.timer >= DRIFT_TIMEOUT) {
          this.advance('radio');
        }
        break;

      case 'radio':
        if (telemetry.stars > 0 && (telemetry.radioPressed || this.timer >= RADIO_TIMEOUT)) {
          this.advance('done');
        } else if (telemetry.stars === 0 && this.timer >= RADIO_WAIT) {
          this.advance('done');
        }
        break;
    }

    return this.step;
  }

  private advance(step: TutorialStep): void {
    this.step = step;
    this.timer = 0;
  }
}
