import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, lookRotationToRef, rightToRef, upToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { steerThrough } from '../PortalSystem';
import type { Portal, PortalMouth } from '../PortalSystem';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule } from './shapes';

/** A step longer than this was a jump through a portal. */
const JUMP = 80;
/** Shares of its toughness at which it bolts for the next portal, out of reach of any shot. */
const PANIC_AT = [0.68, 0.36] as const;
const BOLT_SPEED = 640;

/**
 * Chapter 8. Blinker that carries something away: it flees from portal to portal and stays just
 * within sight. Badly hit, it bolts through the nearest one. The only way to keep up is to
 * follow it through.
 */
export class RiftRunner extends EnemyShip {
  readonly parts: PartModel;
  readonly shapes = [capsule('hull', [0, 0, -5], [0, 0, 5], 2.8)];
  readonly boundingRadius = 8;
  override scrap = 26;
  /** Portals it may use, in no order. It is cornered once all of them are closed. */
  portals: Portal[] = [];
  /** Called when it came out of a portal. */
  onPassed: ((portal: Portal) => void) | null = null;
  protected override readonly followsThroughPortals = false;
  protected readonly flight = { speed: 205, turnRate: 1.7, thrustResponse: 0.6 };

  private goal: { portal: Portal; mouth: PortalMouth } | null = null;
  private last: Portal | null = null;
  private readonly before = new Vector3();
  private time = 0;
  private shotClock = 3;
  private volley = 0;
  private panics = 0;
  private isBolting = false;

  constructor(toughness: number) {
    super('alien_blinker');
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
  }

  override onDamaged(_damage: unknown, world: World): void {
    const limit = PANIC_AT[this.panics];
    if (limit === undefined || this.parts.conditionOf('hull') > limit || this.isCornered) return;
    this.panics++;
    this.isBolting = true;
    this.isUntouchable = true;
    const position = this.position.clone();
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'blink', position });
  }

  /** No way out is left. */
  get isCornered(): boolean {
    return !this.portals.some((portal) => !portal.isShut);
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.time += dt;
    this.portals = this.portals.filter((portal) => world.portals.active.includes(portal));
    const { goal } = this;
    if (goal && this.time > dt && Vector3.Distance(this.before, this.position) > JUMP) {
      this.last = goal.portal;
      this.goal = null;
      this.calmDown();
      this.onPassed?.(goal.portal);
    }
    this.goal = this.choose(world);
    if (!this.goal) this.calmDown();
    this.before.copyFrom(this.position);

    const gap = this.wayTo(world, prey.position);
    if (this.goal) {
      const isStraight = steerThrough(this.goal.mouth, this.position, course);
      const left = Math.max(course.length(), 1);
      course.scaleInPlace(1 / left);
      if (this.isBolting) {
        // Straight at the ring, as a streak of light.
        this.goal.mouth.position.subtractToRef(this.position, course).normalize();
        this.velocity.copyFrom(course).scaleInPlace(BOLT_SPEED);
        lookRotationToRef(course, Vector3.UpReadOnly, this.rotation);
        return;
      }
      // Weaves in the open and straightens out in front of the opening.
      const weave = clamp((left - 160) / 500, 0, 1);
      course.addInPlace(
        rightToRef(this.rotation, side).scaleInPlace(Math.sin(this.time * 2.1) * 0.55 * weave),
      );
      course.addInPlace(
        upToRef(this.rotation, side).scaleInPlace(Math.cos(this.time * 1.6) * 0.4 * weave),
      );
      // Stays in sight without ever being easy.
      const hurry = clamp(1.85 - gap / 900, 0.6, isStraight && left > 250 ? 1.6 : 1.15);
      this.fly(world, course, this.flight.speed * hurry, dt);
    } else {
      // Cornered: circles its hunter and bites.
      prey.position.subtractToRef(this.position, course);
      const distance = Math.max(course.length(), 1);
      Vector3.CrossToRef(Vector3.UpReadOnly, course, side);
      course.scaleInPlace(clamp((distance - 320) / 200, -1, 1) / distance);
      course.addInPlace(side.normalize().scaleInPlace(0.9));
      this.fly(world, course, this.flight.speed * 0.95, dt);
    }

    this.shotClock -= dt;
    if (this.shotClock > 0 || Vector3.Distance(prey.position, this.position) > 620) return;
    if (this.volley === 0) this.volley = this.goal ? 3 : 6;
    this.volley--;
    this.shotClock = this.volley === 0 ? 2.4 * world.director.pause : 0.15;
    this.fireAt(world, ALIEN_WEAPONS.riftBolt, TAIL, prey, 0.03);
  }

  private calmDown(): void {
    if (!this.isBolting) return;
    this.isBolting = false;
    this.isUntouchable = false;
    this.velocity.scaleInPlace(0.4);
  }

  /** Length of the way to a place, through a portal when that is shorter. */
  private wayTo(world: World, place: Vector3): number {
    const direct = Vector3.Distance(this.position, place);
    const short = world.portals.shortcut(world, place, this.position);
    if (!short) return direct;
    const [first, second] = short.portal.mouths;
    const exit = short.entry === first ? second : first;
    return (
      Vector3.Distance(place, short.entry.position) + Vector3.Distance(exit.position, this.position)
    );
  }

  private choose(world: World): RiftRunner['goal'] {
    const isValid = (portal: Portal): boolean =>
      this.portals.includes(portal) && portal.isOpen(world.time);
    if (this.goal && isValid(this.goal.portal)) return this.goal;
    let best = Infinity;
    let found: RiftRunner['goal'] = null;
    for (const portal of this.portals) {
      if (!isValid(portal)) continue;
      for (const mouth of portal.mouths) {
        // Going back the way it came would only lead into the arms of its hunter.
        const detour = portal === this.last ? 4000 : 0;
        const distance = Vector3.Distance(mouth.position, this.position) + detour;
        if (distance >= best) continue;
        best = distance;
        found = { portal, mouth };
      }
    }
    return found;
  }
}

const TAIL = new Vector3(0, 0, -5);
const course = new Vector3();
const side = new Vector3();
