import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Damage, Entity } from '../Entity';
import { rotateToRef, unrotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { BeamShape } from '../PortalSystem';
import type { World } from '../World';
import { closestOnSegmentToRef } from '../collision';
import { Emplacement } from './Emplacement';
import { capsule, sphere } from './shapes';

const RANGE = 1500;
/** Damage during one loading that makes the charge go off in the barrel. */
const INTERRUPT_DAMAGE = 150;
const BACKFIRE_DAMAGE = 330;
/** After a backfire it takes much longer until it can load again, seconds. */
const CLEANING_SECONDS = 9;
const LOAD_SECONDS = 5.5;
/** What a shot meant for a transport does to a fighter in its way. */
const FIGHTER_DAMAGE = 60;

/**
 * Chapter 9. Heavy gun that breaks ships far larger than the player's. It loads for a long time
 * behind a thick red line, and with its coil open: enough hits by then, and the shot goes off
 * in its own barrel.
 */
export class SiegeGun extends Emplacement {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 950, isVital: true, armour: 0.45 },
    { id: 'breech', toughness: 1e6, overflow: 0, armour: 0.85 },
  ]);
  readonly shapes = [
    sphere('breech', [0, 21, -13], 10),
    capsule('hull', [0, 3, 0], [0, 15, 0], 10),
    capsule('hull', [0, 18, 4], [0, 22, 34], 4.5),
  ];
  readonly boundingRadius = 39;
  override scrap = 16;
  /** Whom to shoot at. The player when it returns null. */
  chooseVictim: (() => Entity | null) | null = null;
  isAwake = true;
  /** Asked before each loading: lets a battery of guns take turns. */
  mayLoad: (() => boolean) | null = null;
  /** Simulation time at which the shot under way will land, 0 while it is not loading. */
  firesAt = 0;
  private reload: number;
  private pain = 0;

  constructor(
    private readonly shotDamage: number,
    firstShotAfter = 3,
    /** Largest angle to either side of its front, radians. All round without it. */
    private readonly traverse = Math.PI,
  ) {
    super('alien_siege_gun');
    this.reload = firstShotAfter;
  }

  get isLoading(): boolean {
    return this.firesAt > 0;
  }

  /** World position of the coil: the place to hit while it loads. */
  get coil(): Vector3 {
    return rotateToRef(COIL, this.rotation, new Vector3()).addInPlace(this.position);
  }

  /** Whether the barrel can point at a place: not into its own ground, nor behind its back. */
  covers(place: Vector3): boolean {
    const local = place.subtract(this.position);
    if (local.length() > RANGE) return false;
    unrotateToRef(local, this.rotation, local);
    return local.y > 0 && Math.abs(Math.atan2(local.x, local.z)) <= this.traverse;
  }

  override stun(world: World, seconds: number): void {
    super.stun(world, seconds);
    this.unload(world);
  }

  override onDamaged(damage: Damage, world: World): void {
    if (!this.isLoading || !this.isAlive) return;
    // Hits on the open coil count in full, the rest is caught by the housing.
    this.pain += damage.part === 'breech' ? damage.amount : damage.amount * 0.35;
    if (this.pain < INTERRUPT_DAMAGE) return;
    world.telegraphs.cancelOwner(world, this.id);
    this.unload(world);
    this.reload += CLEANING_SECONDS;
    const position = this.coil;
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'backfire', position });
    const up = Vector3.Up();
    const amount = BACKFIRE_DAMAGE / (1 - this.parts.armourOf('hull'));
    world.damageEntity(this, 'hull', amount, 'explosive', position, up, up, this.id);
  }

  protected think(world: World, dt: number): void {
    if (this.isLoading) {
      if (world.time > this.firesAt) this.unload(world);
      return;
    }
    if (!this.isAwake) return;
    this.reload -= dt;
    if (this.reload > 0) return;
    const victim = this.chooseVictim?.() ?? this.findPrey(world);
    if (!victim || !this.covers(victim.position) || this.mayLoad?.() === false) {
      this.reload = 0.5;
      return;
    }
    this.load(world, victim);
  }

  private load(world: World, victim: Entity): void {
    const muzzle = rotateToRef(MUZZLE, this.rotation, new Vector3()).addInPlace(this.position);
    const delay = world.director.warningTime(LOAD_SECONDS);
    this.firesAt = world.time + delay;
    this.pain = 0;
    this.parts.setArmour('breech', 0);
    const beam: BeamShape = {
      kind: 'beam',
      origin: muzzle,
      direction: victim.position.subtract(muzzle).normalize(),
      length: RANGE + 400,
      radius: 12,
    };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape: beam,
      delay,
      lockBefore: 0.9,
      onTrack: () => {
        const left = Math.max(0, this.firesAt - world.time);
        victim.position.addToRef(victim.velocity.scaleToRef(left, ahead), beam.direction);
        beam.direction.subtractInPlace(beam.origin).normalize();
      },
      onLand: () => {
        this.land(world, beam, victim);
      },
    });
  }

  private land(world: World, beam: BeamShape, victim: Entity): void {
    const { origin, direction, length, radius } = beam;
    const end = origin.add(direction.scale(length));
    world.strike(beam, FIGHTER_DAMAGE, 'plasma', this.faction, this.id);
    world.events.emit('beamFired', {
      ownerId: this.id,
      damage: 'plasma',
      origin: origin.clone(),
      end,
      radius,
      seconds: 0.7,
    });
    // The full force only finds something to work on in a large hull.
    if (victim === world.player || !victim.isAlive) return;
    const at = closestOnSegmentToRef(victim.position, origin, end, new Vector3());
    if (Vector3.Distance(at, victim.position) > radius + victim.boundingRadius * 0.7) return;
    const course = direction.clone();
    const back = course.scale(-1);
    world.damageEntity(victim, 'hull', this.shotDamage, 'plasma', at, back, course, this.id);
  }

  private unload(world: World): void {
    if (!this.isLoading) return;
    this.firesAt = 0;
    this.parts.setArmour('breech', 0.85);
    this.reload = world.rng.range(8, 11) * world.director.pause;
  }
}

const COIL = new Vector3(0, 21, -13);
const MUZZLE = new Vector3(0, 23, 40);
const ahead = new Vector3();
