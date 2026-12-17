import { Emitter } from '../core/events';
import type { IPlatform } from '../platform/types';

export type LifecycleEventMap = {
  /** Emitted whenever the effective mute state changes. */
  mute: boolean;
  /** Platform asked to pause (ad, purchase window, tab switch, ...). */
  pause: undefined;
  /** Platform asked to resume. */
  resume: undefined;
};

/**
 * The only place that decides whether sound is on and whether GameplayAPI
 * is active. Mute is a set of reasons, not a boolean: sound comes back only
 * when *every* reason is gone.
 */
export class Lifecycle {
  readonly events = new Emitter<LifecycleEventMap>();

  private readonly muteReasons = new Set<string>();
  private gameplayActive = false;
  private readySent = false;
  private readonly unsubscribers: Array<() => void> = [];

  constructor(private readonly platform: IPlatform) {}

  bind(): void {
    this.unsubscribers.push(this.platform.onPause(() => this.handlePlatformPause()));
    this.unsubscribers.push(this.platform.onResume(() => this.handlePlatformResume()));

    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('focus', this.handleFocus);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  dispose(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;

    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('focus', this.handleFocus);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.events.clear();
  }

  get muted(): boolean {
    return this.muteReasons.size > 0;
  }

  get isGameplayActive(): boolean {
    return this.gameplayActive;
  }

  ready(): void {
    if (this.readySent) return;
    this.readySent = true;
    this.platform.ready();
  }

  startGameplay(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this.platform.startGameplay();
  }

  stopGameplay(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.platform.stopGameplay();
  }

  muteFor(reason: string): void {
    if (this.muteReasons.has(reason)) return;
    const wasMuted = this.muted;
    this.muteReasons.add(reason);
    if (!wasMuted) this.emitMute();
  }

  unmuteFor(reason: string): void {
    if (!this.muteReasons.delete(reason)) return;
    if (!this.muted) this.emitMute();
  }

  private emitMute(): void {
    this.events.emit('mute', this.muted);
  }

  private handlePlatformPause(): void {
    this.muteFor('platform');
    this.stopGameplay();
    this.events.emit('pause', undefined);
  }

  private handlePlatformResume(): void {
    this.unmuteFor('platform');
    this.events.emit('resume', undefined);
  }

  private readonly handleBlur = (): void => {
    this.muteFor('focus');
  };

  private readonly handleFocus = (): void => {
    this.unmuteFor('focus');
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) this.muteFor('focus');
    else this.unmuteFor('focus');
  };
}
