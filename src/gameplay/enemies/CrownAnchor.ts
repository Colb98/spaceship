import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Damage } from '../Entity';
import { GravityField } from '../hazards/GravityField';
import type { Well } from '../hazards/GravityField';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { withoutParts } from './Boss';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const RING_RADIUS = 125;
const RING_PIECES = 12;
export const CLAMP_IDS = ['clamp_1', 'clamp_2', 'clamp_3'] as const;

const onRing = (degrees: number, radius: number): [number, number, number] => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.sin(angle) * radius, Math.cos(angle) * radius, 0];
};

/** A ring as wide as a street around a captured well, with three clamps that hold it. */
const SHAPES: readonly ColliderShape[] = [
  ...CLAMP_IDS.map((id, i) => sphere(id, onRing(i * 120, RING_RADIUS), 17)),
  ...Array.from({ length: RING_PIECES }, (_, i) =>
    capsule(
      'hull',
      onRing((i * 360) / RING_PIECES, RING_RADIUS),
      onRing(((i + 1) * 360) / RING_PIECES, RING_RADIUS),
      8,
    ),
  ),
];

const CLOSED_ARMOUR = 0.88;
/** Seconds the clamps glow and lie open after a ship was flung past the well. */
export const STRAIN_SECONDS = 18;
const WELL = { core: 40, reach: 860, strength: 74, slowest: 0.32 } as const;
const PULSE = { damage: 40, warning: 1.8, radius: 300, push: 330 } as const;
const COLLAPSE = { damage: 74, warning: 3.2, radius: 380 } as const;
const RANGE = 1000;

export interface CrownAnchorOptions {
  /** Damage each clamp takes. */
  toughness: number;
  /** Seconds between two pulses that push ships away. */
  pulseEvery?: number;
}

/**
 * Chapter 10. One of the three machines that hold on to the edge of the black hole. The well
 * in its middle keeps the clamps shut; only when a ship steals speed from the well do they
 * strain, glow, and lie open for a few seconds. So the way to break one is to fly past it.
 */
export class CrownAnchor extends EnemyShip {
  readonly parts: PartModel;
  shapes = SHAPES;
  readonly boundingRadius = 146;
  override scrap = 34;
  override readonly stunFactor = 0;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  /** Seconds left with open clamps. */
  strain = 0;
  /** Neither shoots nor pulses: its turn has not come yet. */
  isAsleep = false;
  /** The clamps are gone, and the well falls in on itself. */
  isCollapsing = false;
  well: Well | null = null;
  /** Course once it has torn itself loose. */
  readonly drift = new Vector3();

  private seenPasses = 0;
  private readonly pulseEvery: number;
  private pulseClock = 9;
  private volley = 0;
  private shotClock = 3;

  constructor({ toughness, pulseEvery = 17 }: CrownAnchorOptions) {
    super('alien_crown_anchor');
    this.pulseEvery = pulseEvery;
    this.parts = new PartModel([
      { id: 'hull', toughness: 1e6, isVital: true, armour: 1 },
      ...CLAMP_IDS.map((id) => ({ id, toughness, overflow: 0, armour: CLOSED_ARMOUR })),
    ]);
  }

  get isStrained(): boolean {
    return this.strain > 0;
  }

  /** Share of the clamps that are gone, with the damage to the others. */
  get progress(): number {
    return (
      1 - CLAMP_IDS.reduce((sum, id) => sum + this.parts.conditionOf(id), 0) / CLAMP_IDS.length
    );
  }

  /** Puts it into space together with its well. */
  settle(world: World, at: Vector3): this {
    this.teleport(at);
    const field = GravityField.of(world);
    this.well = field.open({ position: at, ...WELL });
    // It holds the well, not the other way round.
    field.keepsPace.add(this);
    world.spawn(this);
    return this;
  }

  override onDamaged({ part }: Damage, world: World): void {
    if (this.isCollapsing || this.parts.stateOf(part) !== PartState.Broken) return;
    const gone = CLAMP_IDS.filter((id) => this.parts.stateOf(id) === PartState.Broken);
    this.shapes = withoutParts(SHAPES, new Set(gone));
    if (gone.length === CLAMP_IDS.length) this.collapse(world);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.well?.close(0.4);
  }

  protected think(world: World, dt: number): void {
    this.velocity.copyFrom(this.drift);
    if (this.well) this.well.position.copyFrom(this.position);
    if (this.isCollapsing) return;
    this.watchForPasses();
    this.strain = Math.max(0, this.strain - dt);
    for (const id of CLAMP_IDS) this.parts.setArmour(id, this.isStrained ? 0 : CLOSED_ARMOUR);
    this.pulseClock -= dt;
    // It has no strength left for anything else while it strains.
    if (this.isStrained || this.isAsleep) return;
    if (this.pulseClock <= 0) this.pulse(world);
    this.shoot(world, dt);
  }

  /** Somebody stole speed from its well. */
  private watchForPasses(): void {
    const { passes = 0 } = this.well ?? {};
    if (passes === this.seenPasses) return;
    this.seenPasses = passes;
    this.strain = STRAIN_SECONDS;
  }

  /** Throws everything close by away from itself. */
  private pulse(world: World): void {
    const { player } = world;
    this.pulseClock = 1;
    if (!player?.isAlive || Vector3.Distance(player.position, this.position) > 620) return;
    this.pulseClock = this.pulseEvery * world.director.pause;
    const shape = {
      kind: 'sphere' as const,
      center: this.position.clone(),
      radius: PULSE.radius,
    };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(PULSE.warning),
      lockBefore: 0.3,
      onTrack: () => {
        shape.center.copyFrom(this.position);
      },
      onLand: () => {
        if (world.strike(shape, PULSE.damage, 'rift', this.faction, this.id) > 0) {
          player.position.subtractToRef(shape.center, away).normalize();
          player.velocity.addInPlace(away.scaleInPlace(PULSE.push));
        }
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: PULSE.radius,
          damage: 'rift',
        });
      },
    });
  }

  private shoot(world: World, dt: number): void {
    this.shotClock -= dt;
    if (this.shotClock > 0) return;
    const prey = this.findPrey(world);
    if (!prey || Vector3.Distance(prey.position, this.position) > RANGE) {
      this.shotClock = 0.6;
      return;
    }
    if (this.volley === 0) this.volley = 5;
    this.volley--;
    this.shotClock = this.volley === 0 ? 4.6 * world.director.pause : 0.18;
    const index = this.volley % CLAMP_IDS.length;
    if (this.parts.stateOf(CLAMP_IDS[index] ?? '') === PartState.Broken) return;
    const [x, y] = onRing(index * 120, RING_RADIUS);
    this.fireAt(world, ALIEN_WEAPONS.riftBolt, muzzle.set(x, y, 22), prey, 0.03);
  }

  /** Nothing holds the well any more: get away, best of all with the speed it has given. */
  private collapse(world: World): void {
    this.isCollapsing = true;
    world.telegraphs.cancelOwner(world, this.id);
    const shape = {
      kind: 'sphere' as const,
      center: this.position.clone(),
      radius: COLLAPSE.radius,
    };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(COLLAPSE.warning),
      lockBefore: 0,
      onTrack: () => {
        shape.center.copyFrom(this.position);
      },
      onLand: () => {
        world.strike(shape, COLLAPSE.damage, 'rift', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: COLLAPSE.radius,
          damage: 'rift',
        });
        world.destroy(this);
      },
    });
  }
}

const muzzle = new Vector3();
const away = new Vector3();
