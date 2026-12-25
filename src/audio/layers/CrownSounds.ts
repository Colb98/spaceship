import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { EclipseHulk } from '@/gameplay/enemies/EclipseHulk';
import { AccretionStream } from '@/gameplay/hazards/AccretionStream';
import { GravityField } from '@/gameplay/hazards/GravityField';
import { clamp, smoothstep } from '@/gameplay/mathUtils';
import { HULK_TIMES } from '@/view/rigs/crown';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

const ECLIPSE_REACH = 1300;
/**
 * Speed of `eclipseDrink` at her end. Its light is gone after 2.3 s, but the game shows the death of
 * a boss in slow motion, and it only gets dark there after 3.2 s.
 */
const LAST_DRINK_RATE = 0.72;
/** Single grains of the stream do this little to the ship and to others: they are its roar. */
const GRAIN_SEVERITY = 0.06;
const DUST_SEVERITY = 0.015;
/** A blast of folded space at least this large was a well that fell in on itself, metres. */
const WELL_BLAST = 200;

/** Chapter 10: the burning disc, gravity wells, slow time, and Eclipse. */
export class CrownSounds implements SoundLayer {
  private readonly eclipses: readonly Eclipse[];
  private readonly hulks: readonly EclipseHulk[];
  private readonly bare = new Changes<boolean>();
  private readonly known = new WeakSet();
  private readonly flung = new Flip();
  private readonly slowed = new Flip();
  private stream: AccretionStream | null = null;
  private isSlow = false;
  /** The end of Eclipse, from the last hit until the burst: when and where. */
  private end: { at: number; place: Vector3 } | null = null;

  constructor(private readonly stage: Stage) {
    const { audio, roster } = stage;
    this.eclipses = roster.of(Eclipse);
    this.hulks = roster.of(EclipseHulk);
    stage.on('abilityUsed', ({ ability }) => {
      if (ability === 'lamp') audio.play('lamp', { volume: 0.9, reverb: 0.7 });
    });
  }

  update(): void {
    const { audio, world } = this.stage;
    if (this.end) this.burst(this.end, world.time - this.end.at);
    this.stream = this.stage.hazard(AccretionStream);
    if (this.stream) {
      const { density, exposure } = this.stream;
      // Behind a rock the stream still roars, but on the other side of it.
      const heard = 0.35 * density + 0.65 * exposure;
      if (heard > 0.02) audio.loop('stream', 0.75 * heard, 0.85 + 0.25 * exposure);
      this.stage.dull(0.3 * (density - exposure));
    }
    if (world.slowTime instanceof GravityField) this.bend(world.slowTime);
    for (const eclipse of this.eclipses) this.follow(eclipse);
    for (const { position: at, pace } of this.hulks) {
      // Her time runs out: the groan of her hull gets deeper until it all but stands still.
      audio.loop('hulk', 0.45, 0.22 + 0.78 * pace, at, 1600);
    }
  }

  onHit({ targetId, damage, severity }: GameEvents['hit']): boolean {
    if (!this.stream || damage !== 'kinetic') return false;
    return severity < (this.stage.isPlayer(targetId) ? GRAIN_SEVERITY : DUST_SEVERITY);
  }

  onBlast({ damage, radius, position: at }: GameEvents['blast']): boolean {
    if (damage !== 'rift' || radius < WELL_BLAST) return false;
    this.stage.audio.play('wellBurst', { at, volume: 1.6, reach: 520, reverb: 0.5 });
    return true;
  }

  onBeam({ ownerId, damage, origin, end }: GameEvents['beamFired']): boolean {
    const isMainGun = damage === 'plasma' && this.eclipses.some(({ id }) => id === ownerId);
    if (!isMainGun) return false;
    const at = this.stage.passing(origin, end);
    this.stage.audio.play('eclipseFire', { at, volume: 1.15, reach: 420, reverb: 0.5 });
    return true;
  }

  /** She does not burst at once: her light falls back into her heart, as in `EclipseFall`. */
  onExplosion({ entityId, position }: GameEvents['explosion']): boolean {
    const { audio, world } = this.stage;
    if (!(world.entity(entityId) instanceof Eclipse)) return false;
    this.end = { at: world.time, place: position.clone() };
    const options = { at: position, reach: ECLIPSE_REACH, reverb: 0.5 };
    audio.duckMusic(0.85, 6);
    audio.play('explosionLarge', { ...options, volume: 2 });
    audio.play('eclipseDrink', { ...options, volume: 1.5, rate: LAST_DRINK_RATE });
    return true;
  }

  private burst({ place: at }: { place: Vector3 }, age: number): void {
    // One moment without a sound, then all of it at once.
    if (age < HULK_TIMES.burst) {
      this.stage.dull(smoothstep(HULK_TIMES.blaze, HULK_TIMES.dark, age));
      return;
    }
    this.end = null;
    this.stage.audio.play('explosionBoss', { at, volume: 4, reach: ECLIPSE_REACH, reverb: 0.6 });
  }

  private bend(field: GravityField): void {
    const { audio, ear } = this.stage;
    for (const well of field.wells) {
      if (this.known.has(well)) continue;
      this.known.add(well);
      if (well.openness > 0.5) continue;
      audio.play('wellOpen', { at: well.position, volume: 1.3, reach: 600, reverb: 0.5 });
    }
    const well = field.nearest(ear);
    if (well) {
      const depth = well.depthAt(ear) * well.openness;
      audio.loop('well', 0.5 * depth ** 0.8, 0.8 + 0.45 * depth);
    }
    const { sling, slowness } = field;
    if (this.flung.to(sling > 0.35) > 0) audio.play('slingshot', { volume: 0.85, reverb: 0.3 });
    if (sling > 0.05) audio.loop('sling', 0.38 * sling, 0.8 + 0.5 * sling);
    const slow = this.slowed.to(slowness > (this.isSlow ? 0.12 : 0.35));
    if (slow !== 0) this.isSlow = slow > 0;
    if (slow !== 0) audio.play(slow > 0 ? 'slowIn' : 'slowOut', { volume: 0.7 });
    if (slowness > 0.04) audio.loop('slowTime', 0.36 * slowness);
    this.stage.dull(0.42 * slowness);
  }

  /** Her light can be heard. When she drinks it for the main gun there is silence. */
  private follow(eclipse: Eclipse): void {
    const { audio } = this.stage;
    const { position: at, darkness, isBare } = eclipse;
    audio.loop(
      'corona',
      0.6 * (1 - 0.92 * clamp(darkness, 0, 1)),
      1 - 0.25 * darkness,
      at,
      ECLIPSE_REACH,
    );
    if (!this.bare.of(eclipse, isBare)) return;
    if (isBare) audio.duckMusic(0.55, 2.6);
    const name = isBare ? 'eclipseDrink' : 'eclipseLight';
    audio.play(name, { at, volume: 1.4, reach: ECLIPSE_REACH, reverb: 0.5 });
  }
}
