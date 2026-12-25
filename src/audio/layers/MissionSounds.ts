import type { Text } from '@/contracts/text';
import type { Mission } from '@/gameplay/Mission';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** The clock is heard for the last seconds of a deadline, and hurries for the very last. */
const TICKING = 10;
const HURRYING = 4;
/** Titles of the goals in `chapters/endless/sector.ts`. */
const ENDLESS_TITLES = { start: 'Endless mode', wave: 'Wave ', calm: 'A moment of calm' } as const;

/** Radio, goals and deadlines, and the waves, breaks and gifts of the endless mode. */
export class MissionSounds implements SoundLayer {
  private readonly titles = new Changes<string | null>();
  private readonly messages = new Changes<Mission['message']>();
  private readonly breaks = new Flip();
  private readonly offers = new Flip();
  private readonly ending = new Flip();
  private lastTick = Infinity;

  constructor(
    private readonly stage: Stage,
    private readonly isEndless: boolean,
  ) {}

  update(): void {
    const { audio, mission } = this.stage;
    const { objective, message } = mission;
    if (this.messages.of(mission, message) && message) {
      // The voice that comes over the radio in between is none of ours.
      const isStranger = message.speaker === 'alien';
      audio.play('radio', { volume: isStranger ? 0.9 : 0.6, rate: isStranger ? 0.45 : 1 });
    }
    if (this.titles.of(mission, objective?.title.en ?? null) && objective) this.announce(objective);
    if (this.isEndless && this.breaks.to(mission.isResting) > 0) this.clearWave();
    if (this.offers.to(mission.choice !== null) > 0) audio.play('gift', { volume: 0.8 });
    if (this.ending.to(mission.status === 'lost') > 0) audio.play('defeat', { volume: 0.8 });
    this.tick();
  }

  private announce({ title }: { title: Text }): void {
    const { audio, mission } = this.stage;
    if (!this.isEndless) {
      audio.play('objective', { volume: 0.5 });
      return;
    }
    if (mission.isResting || title.en === ENDLESS_TITLES.start) return;
    // The titles are all that tells a wave from the calm after it, or from a boss.
    if (title.en === ENDLESS_TITLES.calm) this.clearWave();
    else {
      const isWave = title.en.startsWith(ENDLESS_TITLES.wave);
      audio.play('waveStart', { volume: 0.85, rate: isWave ? 1 : 0.8, reverb: 0.4 });
    }
  }

  private clearWave(): void {
    this.stage.audio.play('waveClear', { volume: 0.75, reverb: 0.4 });
  }

  private tick(): void {
    const { audio, mission } = this.stage;
    const { deadline, isResting, status, world } = mission;
    const left = deadline === null || isResting || status !== 'running' ? 0 : deadline - world.time;
    if (left <= 0 || left > TICKING) {
      this.lastTick = Infinity;
      return;
    }
    const beat = Math.ceil(left > HURRYING ? left : left * 2);
    if (beat === this.lastTick) return;
    this.lastTick = beat;
    audio.play('clockTick', {
      volume: left > HURRYING ? 0.4 : 0.6,
      rate: left > HURRYING ? 1 : 1.2,
    });
  }
}
