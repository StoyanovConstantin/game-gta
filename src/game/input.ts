import type { SimInput } from '../sim/types';
import type { RadioId } from '../content/radio';

export interface FrameInput extends SimInput {
  pause: boolean;
  /** Edge-triggered radio switch: 0 = no change. */
  radio: RadioId | 0;
}

const BLOCKED_KEYS = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
]);

/**
 * Keyboard + touch. Keyboard reads the raw key set; touch controls push
 * analog steering and pedal states through the setters below (see
 * `ui/touchControls.ts`). Both sources are merged, so a phone with a
 * bluetooth keyboard keeps working.
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private throwQueued = false;
  private pauseQueued = false;
  private radioQueued: RadioId | 0 = 0;
  private touchSteer = 0;
  private touchGas = false;
  private touchReverse = false;
  private touchBrake = false;
  private touchNitro = false;
  private attached = false;
  private suspended = false;

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.keys.clear();
    this.touchSteer = 0;
    this.touchGas = false;
    this.touchReverse = false;
    this.touchBrake = false;
    this.touchNitro = false;
  }

  /** HUD button: queue one throw on the next read. */
  queueThrow(): void {
    if (this.suspended) return;
    this.throwQueued = true;
  }

  /** HUD pause button: queue the pause overlay on the next read. */
  queuePause(): void {
    if (this.suspended) return;
    this.pauseQueued = true;
  }

  /** Radio widget: queue a station switch on the next read. */
  queueRadio(radio: RadioId): void {
    if (this.suspended) return;
    this.radioQueued = radio;
  }

  /** Analog wheel lock picked by the touch controls: -1 full left, +1 full right. */
  setTouchSteer(value: number): void {
    if (this.suspended) return;
    this.touchSteer = Math.max(-1, Math.min(1, value));
  }

  /** Touch gas pedal: held = full throttle. */
  setTouchGas(value: boolean): void {
    if (this.suspended) return;
    this.touchGas = value;
  }

  /** Touch reverse pedal: held = brake, then reverse. */
  setTouchReverse(value: boolean): void {
    if (this.suspended) return;
    this.touchReverse = value;
  }

  /** HUD drift button: hold to pull the handbrake. */
  setTouchBrake(value: boolean): void {
    if (this.suspended) return;
    this.touchBrake = value;
  }

  /** HUD nitro button: hold to boost. */
  setTouchNitro(value: boolean): void {
    if (this.suspended) return;
    this.touchNitro = value;
  }

  /** Drops one-shot actions but keeps held keys (used after the intro screen). */
  clearEdges(): void {
    this.throwQueued = false;
    this.pauseQueued = false;
    this.radioQueued = 0;
  }

  /** Drops edge events queued while an overlay (pause/settings) was focused. */
  clearQueues(): void {
    this.clearEdges();
    this.keys.clear();
    this.resetTouch();
  }

  /**
   * While a menu overlay is open the game must not swallow input. Touch
   * controls release everything so the car does not keep accelerating under
   * the pause overlay.
   */
  setSuspended(value: boolean): void {
    this.suspended = value;
    if (!value) return;
    this.keys.clear();
    this.resetTouch();
    this.clearEdges();
  }

  read(): FrameInput {
    let throttle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    let steer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    if (this.touchGas) throttle += 1;
    if (this.touchReverse) throttle -= 1;
    // Nitro is also a launch button: tapping it without gas must still boost.
    if (this.touchNitro && !this.touchReverse && throttle <= 0) throttle = 1;
    if (Math.abs(this.touchSteer) > Math.abs(steer)) steer = this.touchSteer;

    const result: FrameInput = {
      throttle: Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake: this.keys.has('Space') || this.touchBrake,
      nitro: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchNitro,
      throwPackage: this.throwQueued,
      pause: this.pauseQueued,
      radio: this.radioQueued,
    };

    this.throwQueued = false;
    this.pauseQueued = false;
    this.radioQueued = 0;
    return result;
  }

  private resetTouch(): void {
    this.touchSteer = 0;
    this.touchGas = false;
    this.touchReverse = false;
    this.touchBrake = false;
    this.touchNitro = false;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.suspended) return;
    if (!event.repeat) {
      if (event.code === 'KeyE') this.throwQueued = true;
      if (event.code === 'Escape') this.pauseQueued = true;
      if (event.code === 'Digit1' || event.code === 'Numpad1') this.radioQueued = 1;
      if (event.code === 'Digit2' || event.code === 'Numpad2') this.radioQueued = 2;
      if (event.code === 'Digit3' || event.code === 'Numpad3') this.radioQueued = 3;
      if (event.code === 'F3') {
        // debug toggle is handled by the scene through the URL flag; F3 just
        // keeps the browser from opening its own search panel.
      }
    }
    this.keys.add(event.code);
    if (BLOCKED_KEYS.has(event.code)) event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.keys.clear();
    this.resetTouch();
  };
}
