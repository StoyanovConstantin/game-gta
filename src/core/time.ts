/**
 * Fixed-timestep accumulator. Simulation always runs at a stable rate,
 * rendering interpolates between the last two states.
 */
export class FixedStepper {
  readonly step: number;
  private accumulator = 0;

  constructor(hz = 60) {
    this.step = 1 / hz;
  }

  reset(): void {
    this.accumulator = 0;
  }

  /** Returns interpolation alpha in [0, 1) for rendering. */
  advance(dt: number, run: (step: number) => void, maxSteps = 3): number {
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= this.step && steps < maxSteps) {
      run(this.step);
      this.accumulator -= this.step;
      steps++;
    }
    if (steps === maxSteps) this.accumulator = 0;
    return this.accumulator / this.step;
  }
}
