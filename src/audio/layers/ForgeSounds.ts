import type { GameEvents } from '@/contracts/events';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { ForgeTitan } from '@/gameplay/enemies/ForgeTitan';
import { Smelter } from '@/gameplay/enemies/Smelter';
import { ThrownBlock } from '@/gameplay/enemies/ThrownBlock';
import { FireWave } from '@/gameplay/hazards/FireWave';
import { MoltenWall } from '@/gameplay/hazards/MoltenWall';
import { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import { clamp } from '@/gameplay/mathUtils';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

const TITAN_REACH = 480;
/** Seconds that the recording of the front takes to reach its peak. */
const FRONT_RISE = 1;
/** Single bites of the fire are this small: they belong to the roar and are no hits. */
const BURN_SEVERITY = 0.12;
const SCORCH_SEVERITY = 0.025;

/** Chapter 3: solar storms, molten metal, and the Forge Titan with his hammer. */
export class ForgeSounds implements SoundLayer {
  private readonly titans: readonly ForgeTitan[];
  private readonly smelters: readonly Smelter[];
  private readonly eclipses: readonly Eclipse[];
  private readonly thrown: readonly ThrownBlock[];
  private readonly steps = new Changes<number>();
  private readonly heat = new Changes<string | null>();
  private readonly vents = new Changes<boolean>();
  private readonly known = new WeakSet();
  private readonly announced = new Flip();
  private readonly front = new Flip();
  private isBurning = false;

  constructor(private readonly stage: Stage) {
    const { roster } = stage;
    this.titans = roster.of(ForgeTitan);
    this.smelters = roster.of(Smelter);
    this.eclipses = roster.of(Eclipse);
    this.thrown = roster.of(ThrownBlock);
  }

  update(): void {
    const { audio, world } = this.stage;
    this.watchFire();
    for (const titan of this.titans) this.follow(titan);
    for (const { magnet } of this.eclipses) if (magnet) this.pull(magnet);
    const smelter = this.stage.nearest(this.smelters);
    if (smelter) audio.loop('forge', 0.5, 1.35, smelter.position, 180);
    for (const block of this.thrown) {
      if (this.known.has(block)) continue;
      this.known.add(block);
      if (block.kind !== 'slag_ball') continue;
      audio.play('slagThrow', { at: block.position, volume: 1.1, reach: 340 });
    }
    for (const hazard of world.hazards) {
      if (!(hazard instanceof MoltenWall)) continue;
      const { position } = hazard;
      audio.loop('molten', 1.1, 1, position, 260);
      if (this.known.has(hazard)) continue;
      this.known.add(hazard);
      audio.play('metalPour', { at: position, volume: 1.3, reach: 500, reverb: 0.4 });
    }
  }

  onHit({ targetId, damage, severity }: GameEvents['hit']): boolean {
    return (
      this.isBurning &&
      damage === 'laser' &&
      severity < (this.stage.isPlayer(targetId) ? BURN_SEVERITY : SCORCH_SEVERITY)
    );
  }

  /** The storm calls for shelter in time, and its front arrives with a blow. */
  private watchFire(): void {
    const { audio, world, ear } = this.stage;
    const storm = this.stage.hazard(SolarStorm);
    const wave = this.stage.hazard(FireWave);
    this.isBurning = false;
    let secondsLeft = Infinity;
    if (storm) {
      this.isBurning = storm.phase === 'burning';
      if (storm.phase === 'warning') secondsLeft = storm.phaseEndsAt - world.time;
    } else if (wave?.isActive) {
      const lead = wave.leadOf(ear);
      this.isBurning = lead < 0 && lead > -wave.depth;
      if (lead > 0) secondsLeft = lead / wave.speed;
    }
    if (this.announced.to(secondsLeft < 12.5) > 0) audio.play('shelterCall', { volume: 1 });
    if (this.front.to(secondsLeft < FRONT_RISE || this.isBurning) > 0) {
      audio.play('stormFront', { volume: 1, reverb: 0.3 });
    }
  }

  private follow(titan: ForgeTitan): void {
    const { audio } = this.stage;
    const { position: at, stride, heated, venting } = titan;
    audio.loop('forge', 0.8, titan.phase === 3 ? 1.12 : 0.9, at, TITAN_REACH);
    if (this.steps.of(titan, Math.floor(stride * 2))) {
      audio.play('titanStep', { at, volume: 1.1, reach: TITAN_REACH, reverb: 0.4 });
    }
    if (this.heat.of(titan, heated) && heated) {
      audio.play('plateHot', { at, volume: 1.1, reach: TITAN_REACH });
    }
    if (this.vents.of(titan, venting > 0) && venting > 0) {
      audio.play('titanVent', { at, volume: 1.3, reach: TITAN_REACH, reverb: 0.3 });
    }
    if (titan.magnet) this.pull(titan.magnet);
  }

  /** The magnet hums higher the closer the ship is dragged to the hammer. */
  private pull(at: ForgeTitan['position']): void {
    const share = clamp(1 - this.stage.distanceTo(at) / 950, 0, 1);
    this.stage.audio.loop('magnet', 0.35 + 0.45 * share, 0.85 + 0.4 * share);
  }
}
