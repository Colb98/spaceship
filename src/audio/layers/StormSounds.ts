import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { LightningRod } from '@/gameplay/enemies/LightningRod';
import { Stormcaller } from '@/gameplay/enemies/Stormcaller';
import { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import { Storm } from '@/gameplay/hazards/Storm';
import { clamp } from '@/gameplay/mathUtils';
import { StormGate } from '@/gameplay/StormGate';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Metres per second. Twice as fast as on Earth, or the rumble would belong to the next bolt. */
const SPEED_OF_THUNDER = 700;
const LONGEST_DELAY = 3.2;
/** Closer than this a bolt cracks, further away it only rolls, metres. */
const CRACK_RANGE = 420;
/** Discharges shorter than this are sparks between ships and no lightning, seconds. */
const SPARK_SECONDS = 0.2;
const TWIN_REACH = 420;

/** Chapter 7: thunder, gusts, static on the hull, lightning towers, and the Tempest Twins. */
export class StormSounds implements SoundLayer {
  private readonly rods: readonly LightningRod[];
  private readonly callers: readonly Stormcaller[];
  private readonly twins: readonly TempestTwin[];
  private readonly rings: readonly StormGate[];
  private readonly gusts = new Flip();
  private readonly drinks = new Flip();
  private readonly passed = new Changes<boolean>();
  private readonly swaps = new Changes<boolean>();
  private readonly falls = new Changes<boolean>();

  constructor(private readonly stage: Stage) {
    const { roster } = stage;
    this.rods = roster.of(LightningRod);
    this.callers = roster.of(Stormcaller);
    this.twins = roster.of(TempestTwin);
    this.rings = roster.of(StormGate);
  }

  update(): void {
    const { audio, ear } = this.stage;
    const storm = this.stage.hazard(Storm);
    if (storm) {
      const { windStrength, staticLeft } = storm;
      if (windStrength > 0.02) audio.loop('wind', 0.75 * windStrength, 0.8 + 0.35 * windStrength);
      if (this.gusts.to(storm.isGustComing) > 0) audio.play('gust', { volume: 1 });
      if (staticLeft > 0) audio.loop('crackle', 0.2 + 0.3 * clamp(staticLeft / 3, 0, 1));
      const isDrinking = (storm.cloudAt(ear)?.charge ?? 0) > 0.03;
      if (this.drinks.to(isDrinking) > 0) audio.play('cloudDrink', { volume: 0.75 });
    }
    for (const ring of this.rings) {
      if (this.passed.of(ring, ring.isPassed)) audio.play('gatePass', { volume: 1.1, reverb: 0.4 });
    }
    this.hum();
    this.followTwins();
  }

  /** The crack comes with the flash, the roll as late as the bolt is far. */
  onBeam({ damage, seconds, origin, end }: GameEvents['beamFired']): boolean {
    if (damage !== 'electric') return false;
    const { audio } = this.stage;
    const at = this.stage.passing(origin, end);
    if (seconds < SPARK_SECONDS) {
      audio.play('arc', { at, volume: 0.45, rate: 1.35 });
      return true;
    }
    const gap = this.stage.distanceTo(at);
    const isNatural = seconds < 0.35;
    if (gap < CRACK_RANGE) {
      audio.play(isNatural ? 'thunderNear' : 'arc', { at, volume: 1.15, reach: 300, reverb: 0.4 });
    }
    if (isNatural || gap > CRACK_RANGE) this.roll(at, gap, isNatural ? 1 : 0.5);
    return true;
  }

  onShield({ entityId, isUp, position: at }: GameEvents['shieldChanged']): boolean {
    if (!this.twins.some(({ id }) => id === entityId)) return false;
    // Both change at the same moment: the one that gets it makes the sound.
    if (isUp) this.stage.audio.play('shieldSwap', { at, volume: 1.2, reach: 600, reverb: 0.4 });
    return true;
  }

  private roll(at: Vector3, gap: number, volume: number): void {
    const delay = Math.min(LONGEST_DELAY, gap / SPEED_OF_THUNDER);
    const rate = clamp(1.05 - gap / 9000, 0.75, 1.05);
    this.stage.audio.play('thunderFar', { at, volume, delay, rate, reach: 1300, reverb: 0.5 });
  }

  /** Everything that holds a charge hums; one hears the nearest. */
  private hum(): void {
    const { audio } = this.stage;
    const rod = this.stage.nearest(this.rods);
    if (rod) {
      const isLoaded = rod.isCharged || rod.isOpen;
      const rate = isLoaded ? 1.25 : 0.9;
      audio.loop('tesla', isLoaded ? 0.9 : 0.4, rate, rod.position, 300);
    }
    const caller = this.stage.nearest(this.callers);
    if (caller) audio.loop('tesla', 0.5, 1.35, caller.position);
  }

  private followTwins(): void {
    const { audio } = this.stage;
    for (const twin of this.twins) {
      const { position: at, pair, isDown } = twin;
      const isSwapping = pair.isSwapping && pair.holder === twin;
      if (!isDown) audio.loop('tesla', 0.7, 0.8, at, TWIN_REACH);
      if (this.swaps.of(twin, isSwapping) && isSwapping) {
        audio.play('swapNotice', { at, volume: 1.1, reach: 700, reverb: 0.3 });
      }
      if (!this.falls.of(twin, isDown)) continue;
      if (isDown) audio.play('twinsVoice', { at, volume: 1.2, rate: 0.7, reach: 900, reverb: 0.6 });
      else audio.play('twinRevive', { at, volume: 1.3, reach: 900, reverb: 0.5 });
    }
  }
}
