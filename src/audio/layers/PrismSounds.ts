import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Mirage, PrismWarden } from '@/gameplay/enemies/PrismWarden';
import { LightBeam } from '@/gameplay/hazards/LightBeam';
import { TurningMirror } from '@/gameplay/Mirror';
import { RESONANCE_RADIUS } from '@/gameplay/ResonantCrystal';
import { clamp } from '@/gameplay/mathUtils';

import { Changes } from './Stage';
import type { SoundLayer, Stage } from './Stage';

const WARDEN_REACH = 520;
/** So many beams at once are the bars of a cage. */
const CAGE_BARS = 7;
/** Burst of an image of the Warden, metres, as in `PrismWarden.ts`. */
const IMAGE_BLAST = 230;

/** Chapter 5: the light of the lighthouse, ringing crystals, and the Prism Warden. */
export class PrismSounds implements SoundLayer {
  private readonly mirrors: readonly TurningMirror[];
  private readonly wardens: readonly PrismWarden[];
  private readonly eclipses: readonly Eclipse[];
  private readonly images: readonly Mirage[];
  private readonly notches = new Changes<number>();
  private readonly arrivals = new Changes<boolean>();
  private readonly charges = new Changes<boolean>();
  private readonly splits = new Changes<boolean>();
  private bars = 0;
  private barsAt = -1;

  constructor(private readonly stage: Stage) {
    const { audio, roster, world } = stage;
    this.mirrors = roster.of(TurningMirror);
    this.wardens = roster.of(PrismWarden);
    this.eclipses = roster.of(Eclipse);
    this.images = roster.of(Mirage);
    stage.on('telegraphStarted', ({ telegraph }) => {
      if (telegraph.shape.kind !== 'beam' || !this.buildsCages(telegraph.ownerId)) return;
      if (this.barsAt !== world.time) this.bars = 0;
      this.barsAt = world.time;
      if (++this.bars === CAGE_BARS) audio.play('cageRise', { volume: 0.8, reverb: 0.5 });
    });
    stage.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
      const { ownerId, shape } = telegraph;
      if (wasCancelled || shape.kind !== 'corridor') return;
      if (!this.wardens.some(({ id }) => id === ownerId)) return;
      const at = stage.place(telegraph);
      audio.play('splinters', { at, volume: 1, reach: 220, reverb: 0.3 });
    });
  }

  update(): void {
    const { audio, world } = this.stage;
    for (const hazard of world.hazards) if (hazard instanceof LightBeam) this.shine(hazard);
    for (const mirror of this.mirrors) {
      if (!this.notches.of(mirror, mirror.notch)) continue;
      audio.play('mirrorTurn', { at: mirror.position, volume: 1.1, reach: 300 });
    }
    for (const warden of this.wardens) this.follow(warden);
  }

  onExplosion({ entityId, position: at }: GameEvents['explosion']): boolean {
    const entity = this.stage.world.entity(entityId);
    if (entity?.kind !== 'prism_resonant') return false;
    this.stage.audio.play('crystalRing', { at, volume: 1.2, reach: 420, reverb: 0.4 });
    return true;
  }

  onBlast({ damage, radius, position: at }: GameEvents['blast']): boolean {
    const isResonance = damage === 'explosive' && radius === RESONANCE_RADIUS;
    if (!isResonance && !(damage === 'kinetic' && radius === IMAGE_BLAST)) return false;
    this.burst(at);
    return true;
  }

  onPart({ entityId, part, state, position: at }: GameEvents['partChanged']): boolean {
    if (part !== 'door' || !this.wardens.some(({ id }) => id === entityId)) return false;
    const name = state === PartState.Broken ? 'wardenOpen' : 'wardenClose';
    this.stage.audio.play(name, { at, volume: 1.2, reach: WARDEN_REACH, reverb: 0.5 });
    return true;
  }

  private burst(at: Vector3): void {
    this.stage.audio.play('crystalBurst', { at, volume: 1.6, reach: 380, reverb: 0.5 });
  }

  /** Cages belong to the Warden, and to Eclipse when she remembers it. */
  private buildsCages(ownerId: number): boolean {
    return (
      this.wardens.some(({ id }) => id === ownerId) ||
      this.eclipses.some(
        ({ id, remembered }) => id === ownerId && remembered === 'boss_prism_warden',
      )
    );
  }

  /** The steady light hums where it passes, and rises while the lens charges. */
  private shine(beam: LightBeam): void {
    const { audio } = this.stage;
    const { path, charge } = beam;
    let least = Infinity;
    for (let i = 0; i < path.count; i++) {
      const leg = path.legs[i];
      if (!leg) continue;
      leg.direction.scaleToRef(leg.length, end).addInPlace(leg.origin);
      const gap = this.stage.distanceTo(this.stage.passingToRef(leg.origin, end, place));
      if (gap >= least) continue;
      least = gap;
      near.copyFrom(place);
    }
    if (least < Infinity) audio.loop('lightBeam', 0.45 + 0.5 * charge, 1 + 0.5 * charge, near);
    if (this.charges.of(beam, charge > 0) && charge > 0) audio.play('lightCharge', { volume: 0.7 });
    if (this.arrivals.of(beam, path.hasArrived) && path.hasArrived) {
      audio.play('lightArrives', { volume: 0.8, reverb: 0.6 });
    }
  }

  private follow(warden: PrismWarden): void {
    const { audio } = this.stage;
    const { position: at, openness, isSplit } = warden;
    if (this.splits.of(warden, isSplit) && isSplit) {
      audio.play('wardenSplit', { at, volume: 1.3, reach: WARDEN_REACH, reverb: 0.6 });
    }
    // Its images hum along: which of them is real cannot be heard, only seen.
    const near = isSplit ? (this.stage.nearest(this.images)?.position ?? at) : at;
    audio.loop(
      'wardenHum',
      0.5 + 0.35 * clamp(openness, 0, 1),
      0.94 + 0.18 * openness,
      near,
      WARDEN_REACH,
    );
  }
}

const end = new Vector3();
const place = new Vector3();
const near = new Vector3();
