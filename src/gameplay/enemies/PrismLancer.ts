import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from '../Entity';
import { clamp, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { bouncePointToRef, findBanks, isInTheClear, LightPath, traceLight } from '../reflection';
import type { Reflector } from '../reflection';
import type { World } from '../World';
import { FOLD_LOCK_SECONDS, announceFoldedBeam } from './foldedBeam';
import { Lancer } from './Lancer';

export interface LancerBrief {
  /** Corners to shoot from, one after the other. Without them it keeps its distance in the open. */
  posts?: readonly Vector3[];
  /** Breaks contact and dashes to the post furthest away once the prey is this near. Metres. */
  shyness?: number;
  /** Factor on what it can take. */
  toughness?: number;
  /** Beams per attack, each over another crystal. */
  salvo?: number;
  /** Metres per second between two places. */
  speed?: number;
}

const BEAM = { length: 2800, bounces: 2, radius: 7 };
const RANGE = 1750;
const DAMAGE = 45;
/** Seconds in which a shy one lets itself be shot at before it runs. */
const CONTACT_SECONDS = 4;
const DASH_SPEED = 390;
/** Seconds between the beams of a salvo. */
const SALVO_PAUSE = 0.9;
/** Prefers a way around the corner to the straight one, but not always. */
const FOLD_CHANCE = 0.65;
/** Below this turn a folded beam comes from nearly the same side as a straight one. */
const MIN_TURN = 0.45;

/** A Lancer that knows the crystals: it shoots around corners, and moves on after each attack. */
export class PrismLancer extends Lancer {
  override readonly parts: PartModel;
  private readonly posts: readonly Vector3[];
  private readonly salvo: number;
  private readonly pace: number;
  private readonly shyness: number;
  private post = 0;
  private wait = 1.6;
  private steady = 0;
  private flank: 1 | -1 = 1;
  private left = 0;
  private contact = 0;
  private isDashing = false;
  private misses = 0;
  private readonly aim = new Vector3(0, 0, 1);

  constructor({
    posts = [],
    shyness = 0,
    toughness = 1,
    salvo = 1,
    speed = 150,
  }: LancerBrief = {}) {
    super();
    this.posts = posts;
    this.salvo = salvo;
    this.pace = speed;
    this.shyness = shyness;
    this.parts = new PartModel([
      { id: 'hull', toughness: 170 * toughness, isVital: true },
      { id: 'lens', toughness: 55 * toughness, overflow: 0.6 },
    ]);
  }

  /** True while a beam is on its way: it hovers, and its lens lies open. */
  get isAiming(): boolean {
    return this.steady > 0;
  }

  protected override think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.wait -= dt;
    this.steady = Math.max(0, this.steady - dt);
    if (this.shyness > 0) this.watchContact(world, prey, dt);
    if (this.isDashing) {
      this.holdPost(world, prey, dt);
      return;
    }
    if (this.steady > 0) this.fly(world, this.aim, 8, dt);
    else if (this.posts.length > 0) this.holdPost(world, prey, dt);
    else this.roam(world, prey, dt);

    if (this.wait > 0 || this.parts.countBroken(['lens'])) return;
    if (this.left === 0) {
      if (!world.director.requestAttack(this.id, world.time, world.time + 2)) return;
      this.left = this.salvo;
    }
    if (!this.shoot(world, prey)) {
      // Nothing in sight, not even around a corner: look again, then try another place.
      this.wait = 0.5;
      this.left = 0;
      this.misses++;
      if (this.misses % 6 === 0) this.moveOn();
      return;
    }
    this.misses = 0;
    this.left--;
    if (this.left > 0) {
      this.wait = SALVO_PAUSE;
      return;
    }
    this.wait = this.steady + world.rng.range(2.6, 4.2) * world.director.pause;
    this.flank = this.flank === 1 ? -1 : 1;
    this.moveOn();
  }

  private moveOn(): void {
    if (this.posts.length > 1) this.post = (this.post + 1) % this.posts.length;
  }

  /** Holds out for a moment when the prey is close, then runs for the far side. */
  private watchContact(world: World, prey: Entity, dt: number): void {
    const isNear = Vector3.Distance(prey.position, this.position) < this.shyness;
    this.contact = Math.max(0, this.contact + (isNear ? dt : -dt * 0.5));
    if (this.contact < CONTACT_SECONDS || this.steady > 0 || this.isDashing) return;
    this.contact = 0;
    this.isDashing = true;
    this.left = 0;
    this.wait = 1.2 * world.director.pause;
    let furthest = 0;
    for (const [index, post] of this.posts.entries()) {
      const distance = Vector3.Distance(post, prey.position);
      if (distance <= furthest || distance > RANGE * 0.9) continue;
      furthest = distance;
      this.post = index;
    }
  }

  private holdPost(world: World, prey: Entity, dt: number): void {
    const post = this.posts[this.post];
    if (!post) return;
    post.subtractToRef(this.position, course);
    const distance = course.length();
    const pace = this.isDashing ? DASH_SPEED : this.pace;
    if (distance < 60) this.isDashing = false;
    if (distance > 45) this.fly(world, course, Math.min(pace, distance * 0.9 + 25), dt);
    else this.fly(world, prey.position.subtractToRef(this.position, course), 6, dt);
  }

  private roam(world: World, prey: Entity, dt: number): void {
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    course.scaleInPlace(clamp((distance - 1100) / 300, -1, 1) / distance);
    course.addInPlace(rightToRef(this.rotation, sideways).scaleInPlace(this.flank * 0.8));
    this.fly(world, course, this.pace, dt);
  }

  /** Looks for a way to the prey and announces a beam along it. False when there is none. */
  private shoot(world: World, prey: Entity): boolean {
    const distance = Vector3.Distance(prey.position, this.position);
    if (distance > RANGE) return false;
    const banks = findBanks(world, this.position, prey.position, BEAM.length * 0.8, BEAM.radius);
    // The beams of a salvo come over different crystals.
    const bank = banks.filter(({ turn }) => turn > MIN_TURN)[this.salvo - this.left];
    const isOpen = isInTheClear(world, this.position, prey.position);
    if (!bank && !isOpen) return false;
    const reflector = bank && (!isOpen || world.rng.chance(FOLD_CHANCE)) ? bank.reflector : null;
    const warning = reflector ? 1.8 : 1.5;
    this.steady = world.director.warningTime(warning) + 0.25;

    const path = new LightPath();
    const lock = reflector ? FOLD_LOCK_SECONDS : 0.45;
    const follow = (): void => {
      // Leads the prey, so flying straight on is the one wrong answer.
      prey.position.addToRef(prey.velocity.scaleToRef(lock * 0.95, sideways), goal);
      this.aimOver(reflector, goal);
      traceLight(world, this.position, this.aim, BEAM, path);
    };
    follow();
    const attack = { owner: this, damage: DAMAGE, kind: 'laser', warning } as const;
    announceFoldedBeam(world, attack, path, { lockBefore: lock, track: follow });
    return true;
  }

  /** Direction to shoot in to reach `target`, straight or over a crystal. */
  private aimOver(reflector: Reflector | null, target: Vector3): void {
    if (reflector && bouncePointToRef(reflector, this.position, target, bend)) {
      bend.subtractToRef(this.position, this.aim).normalize();
    } else if (!reflector) {
      target.subtractToRef(this.position, this.aim).normalize();
    }
  }
}

const course = new Vector3();
const sideways = new Vector3();
const goal = new Vector3();
const bend = new Vector3();
