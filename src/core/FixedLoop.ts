/** Simulation rate. Flight and combat feel the same on every machine and frame rate. */
export const STEP_SECONDS = 1 / 60;
/** After a long stall the simulation slows down instead of jumping ahead. */
const MAX_STEPS_PER_FRAME = 5;

/** Turns variable frame times into fixed simulation steps plus an interpolation factor. */
export class FixedLoop {
  /** 1 = normal speed. Hit stop and slow motion lower it for a moment. */
  timeScale = 1;
  private accumulator = 0;

  constructor(private readonly step: () => void) {}

  /** Runs the due steps and returns how far the frame lies between the last two states (0 to 1). */
  advance(frameSeconds: number): number {
    this.accumulator += Math.max(0, frameSeconds) * this.timeScale;
    let steps = 0;
    while (this.accumulator >= STEP_SECONDS) {
      if (steps === MAX_STEPS_PER_FRAME) {
        this.accumulator = 0;
        break;
      }
      this.step();
      this.accumulator -= STEP_SECONDS;
      steps++;
    }
    return this.accumulator / STEP_SECONDS;
  }
}
