import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import type { ColliderShape } from '../collision';
import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { damp } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const COLLAR_AT = new Vector3(0, 22, 0);
/** The mast, a round collar with the coil inside, and the spike that catches the lightning. */
const SHAPES: readonly ColliderShape[] = [
  sphere('collar', [COLLAR_AT.x, COLLAR_AT.y, COLLAR_AT.z], 24),
  capsule('hull', [0, -84, 0], [0, -14, 0], 15),
  capsule('hull', [0, 54, 0], [0, 96, 0], 5),
];

/**
 * Alien tower that catches lightning and hands it on to the next one. Its collar is sealed,
 * except for the seconds after the charge has left it.
 */
export class LightningRod extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'collar', toughness: 2000, isVital: true, armour: 0.96 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 104;
  override scrap = 34;
  override readonly stunFactor = 0;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  /** Seconds for which the collar stays open. */
  openLeft = 0;
  /** For drawing: 0 sealed, 1 open. */
  openness = 0;
  /** The charge is in this tower now. */
  isCharged = false;
  private reload = 2;

  constructor() {
    super('alien_lightning_rod');
  }

  get isOpen(): boolean {
    return this.openLeft > 0;
  }

  open(seconds: number): void {
    this.openLeft = seconds;
    this.parts.setArmour('collar', 0);
  }

  protected think(world: World, dt: number): void {
    this.velocity.setAll(0);
    if (this.openLeft > 0) {
      this.openLeft -= dt;
      if (this.openLeft <= 0) this.parts.setArmour('collar', 0.96);
    }
    this.openness = damp(this.openness, this.isOpen ? 1 : 0, 0.2, dt);
    // An open collar can be seen from far away, and it does not stay open for long.
    this.priority = this.isOpen ? 2600 : -200;
    const prey = this.findPrey(world);
    this.reload -= dt;
    if (!prey || this.reload > 0) return;
    const gap = Vector3.Distance(prey.position, this.position);
    this.reload = gap > 850 ? 0.6 : world.rng.range(1.1, 1.8);
    if (gap <= 850) this.fireAt(world, ALIEN_WEAPONS.stormBolt, COLLAR_AT, prey, 0.03);
  }
}

const LINK_WARNING = 1.6;
const VENT_WARNING = 2;
const VENT_RADIUS = 210;
const LINK_DAMAGE = 46;
const ALIEN_DAMAGE = 170;

/**
 * Hands the lightning around the towers that are left. The link between two of them lands
 * behind a warning; the tower it came from then lies open. Fewer towers, faster rounds.
 */
export class RodRing implements Hazard {
  readonly kind = 'rodRing';
  isActive = true;
  /** Towers have to vent before they open: a blast around them that drives off campers. */
  isVenting = false;
  private index = 0;
  private clock = 4;
  private id = 0;

  constructor(readonly rods: readonly LightningRod[]) {}

  get standing(): readonly LightningRod[] {
    return this.rods.filter(({ isAlive }) => isAlive);
  }

  step(world: World, dt: number): void {
    if (this.id === 0) this.id = world.takeId();
    const { standing } = this;
    if (standing.length === 0) {
      this.isActive = false;
      return;
    }
    this.clock -= dt;
    if (this.clock > 0) return;
    this.clock = (2.6 + standing.length * 0.55) * world.director.pause;
    this.index = (this.index + 1) % standing.length;
    const from = standing[this.index];
    const to = standing[(this.index + 1) % standing.length];
    if (!from) return;
    for (const rod of this.rods) rod.isCharged = rod === from;
    const isAlone = !to || to === from;
    if (!isAlone) this.link(world, from, to, !this.isVenting);
    if (isAlone || this.isVenting) this.vent(world, from);
  }

  private link(world: World, from: LightningRod, to: LightningRod, opens: boolean): void {
    const origin = from.position.add(TIP);
    const direction = to.position.add(TIP).subtractInPlace(origin);
    const length = direction.length();
    const shape = {
      kind: 'beam',
      origin,
      direction: direction.normalize(),
      length,
      radius: 17,
    } as const;
    this.announce(world, shape, LINK_WARNING, LINK_DAMAGE, () => {
      if (opens && from.isAlive) from.open(this.openSeconds(world));
    });
  }

  private vent(world: World, rod: LightningRod): void {
    const shape = {
      kind: 'sphere',
      center: rod.position.add(COLLAR_AT),
      radius: VENT_RADIUS,
    } as const;
    this.announce(world, shape, VENT_WARNING, 40, () => {
      world.events.emit('blast', {
        position: shape.center.clone(),
        radius: VENT_RADIUS,
        damage: 'electric',
      });
      if (rod.isAlive) rod.open(this.openSeconds(world));
    });
  }

  private openSeconds(world: World): number {
    return world.director.difficulty === 'easy' ? 7 : 5.5;
  }

  private announce(
    world: World,
    shape: TelegraphShape,
    warning: number,
    damage: number,
    onLand: () => void,
  ): void {
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(warning),
      onLand: () => {
        // The towers themselves only pass it on.
        const struck = new Set<Entity>(this.rods);
        world.strike(shape, damage, 'electric', 'alien', this.id, struck);
        world.strike(shape, ALIEN_DAMAGE, 'electric', 'player', this.id, struck);
        if (shape.kind === 'beam') {
          world.events.emit('beamFired', {
            ownerId: this.id,
            damage: 'electric',
            origin: shape.origin.clone(),
            end: shape.origin.add(shape.direction.scale(shape.length)),
            radius: shape.radius,
            seconds: 0.4,
          });
        }
        onLand();
      },
    });
  }
}

const TIP = new Vector3(0, 96, 0);
