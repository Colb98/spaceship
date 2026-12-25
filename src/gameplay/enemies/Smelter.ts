import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SolarStorm } from '../hazards/SolarStorm';
import { lookRotationToRef, turnLocal } from '../mathUtils';
import { PartModel } from '../PartModel';
import { directionToSun, isShaded } from '../shade';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBlast, predict, scatter } from './attacks';
import { EnemyShip } from './EnemyShip';
import { box, capsule, sphere } from './shapes';
import { ThrownBlock } from './ThrownBlock';

export const COOLERS = ['cooler_1', 'cooler_2', 'cooler_3', 'cooler_4'] as const;
const MELTDOWN_RADIUS = 330;
const MELTDOWN_WARNING = 3;
/** Seconds in the open storm until a smelter without coolers gives in. */
const HEAT_SECONDS = 2;

/** A drum with the furnace in its open belly and four radiators on booms around it. */
const SHAPES = [
  sphere('furnace', [0, -34, 0], 15),
  sphere('cooler_1', [62, 8, 0], 14),
  sphere('cooler_2', [0, 8, 62], 14),
  sphere('cooler_3', [-62, 8, 0], 14),
  sphere('cooler_4', [0, 8, -62], 14),
  capsule('hull', [0, -10, 0], [0, 46, 0], 26),
  box('hull', [0, 8, 0], [50, 4, 6]),
  box('hull', [0, 8, 0], [6, 4, 50]),
];

/**
 * Chapter 3. Floating foundry. Its radiators keep it alive in the heat of the storms: without
 * them the next wave sets it off, or a few shots into the open furnace do.
 */
export class Smelter extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'furnace', toughness: 400, isVital: true, armour: 1 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ...COOLERS.map((id) => ({ id, toughness: 115, overflow: 0 })),
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 80;
  override scrap = 34;
  override readonly stunFactor: number = 0.6;
  /** The sun finished it, not the guns. */
  wasBurntOut = false;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  private heat = 0;
  private isMelting = false;
  private slagClock = 4;
  private flakClock = 2;

  constructor(position: Vector3) {
    super('alien_smelter');
    this.teleport(position);
  }

  /** No radiators left: the furnace lies open and cannot get rid of its heat. */
  get isOverheating(): boolean {
    return this.parts.countBroken(COOLERS) === COOLERS.length;
  }

  override onDamaged(): void {
    if (this.isOverheating) this.parts.setArmour('furnace', 0);
  }

  protected think(world: World, dt: number): void {
    turnLocal(this.rotation, 'y', 0.05 * dt);
    this.soakUpHeat(world, dt);
    const prey = this.findPrey(world);
    if (!prey || this.isMelting) return;
    const distance = Vector3.Distance(prey.position, this.position);
    this.slagClock -= dt;
    this.flakClock -= dt;
    if (this.flakClock <= 0 && distance < 760) {
      this.flakClock = 2 * world.director.pause;
      this.fireAt(world, ALIEN_WEAPONS.alienFlak, CHIMNEY, prey, 0.03);
    }
    if (this.slagClock <= 0 && distance < 1050) {
      this.slagClock = world.rng.range(6, 8) * world.director.pause;
      for (let i = 0; i < 2; i++) {
        const seconds = 2 + i * 0.4;
        const ahead = predict(prey, seconds * 0.85);
        new ThrownBlock('slag_ball', 'rock', 7, 30).launch(world, {
          from: this.position.add(CHIMNEY),
          to: i === 0 ? ahead : scatter(world, ahead, 130),
          seconds,
          damage: 40,
          damageKind: 'explosive',
          blastRadius: 48,
        });
      }
    }
  }

  private soakUpHeat(world: World, dt: number): void {
    if (this.isMelting || !this.isOverheating) return;
    const storm = world.hazards.find((hazard) => hazard instanceof SolarStorm);
    if (storm?.phase !== 'burning' || isShaded(world, this.position, storm.sun, this)) return;
    this.heat += dt;
    if (this.heat < HEAT_SECONDS) return;
    this.isMelting = true;
    const attack = {
      owner: this,
      damage: 90,
      kind: 'explosive',
      warning: MELTDOWN_WARNING,
    } as const;
    announceBlast(world, attack, this.position, MELTDOWN_RADIUS, () => {
      this.wasBurntOut = true;
      world.destroy(this);
    });
  }
}

export const STRUTS = ['strut_1', 'strut_2', 'strut_3', 'strut_4'] as const;
const PANEL = 170;

/** A sail that holds the sun off whatever lies behind it, held open by four struts. */
export class Sunshade extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 1e6, isVital: true, armour: 1 },
    ...STRUTS.map((id) => ({ id, toughness: 130, overflow: 0 })),
  ]);
  // The nose points to the sun, the struts stand on the shaded side.
  readonly shapes = [
    sphere('strut_1', [90, 90, -16], 13),
    sphere('strut_2', [-90, 90, -16], 13),
    sphere('strut_3', [-90, -90, -16], 13),
    sphere('strut_4', [90, -90, -16], 13),
    box('hull', [0, 0, 0], [PANEL, PANEL, 3]),
  ];
  readonly boundingRadius = 245;
  override scrap = 16;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };

  constructor(
    world: World,
    /** What it shades. */
    readonly ward: Vector3,
    distance = 190,
  ) {
    super('alien_sunshade');
    const sun = directionToSun(world);
    const attitude = lookRotationToRef(sun, Vector3.UpReadOnly, new Quaternion());
    this.teleport(ward.add(sun.scale(distance)), attitude);
  }

  protected think(world: World): void {
    // Without its struts the sail folds up and tears.
    if (this.parts.countBroken(STRUTS) === STRUTS.length) world.destroy(this);
  }
}

const CHIMNEY = new Vector3(0, 60, 0);
