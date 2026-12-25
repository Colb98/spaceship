import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Telegraph } from '@/contracts/telegraph';
import { Bomber } from '@/gameplay/enemies/Bomber';
import { rotateToRef, smoothstep } from '@/gameplay/mathUtils';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { RibbonWriter } from '@/vfx/Ribbons';
import { MissileBodies } from '@/view/MissileBodies';

import { Emission } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** The bay under the belly of a Bomber, in its own frame. */
const BAY = new Vector3(0, -6.5, 1);
/** Metres per second at which a torpedo is pushed out of the bay. */
const EJECTION = 26;
/** Seconds of free fall before its motor starts. */
const IGNITION = 0.32;
/** How steeply it accelerates towards the target: 1 would be a steady flight. */
const RUSH = 2.1;
const CAPACITY = 16;
/** Sizes for ships and for stations, whose marked areas are larger than this many metres. */
const SCALE = { ship: 2.1, station: 3.1, stationFrom: 80 } as const;

interface Torpedo {
  readonly telegraph: Telegraph;
  readonly from: Vector3;
  /** Speed of the Bomber and the push out of its bay. */
  readonly push: Vector3;
  readonly center: Vector3;
  readonly band: RibbonWriter;
  readonly smoke: Emission;
  readonly scale: number;
}

/**
 * The torpedoes of the Bombers. In the simulation such an attack is only a marked area that blows
 * up; here something flies from the bay to its middle and arrives in the very moment of the blast.
 */
export class Torpedoes implements HazardView {
  private readonly torpedoes: Torpedo[] = [];
  private readonly bodies: MissileBodies;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly context: HazardContext) {
    const { world, vfx } = context;
    this.bodies = new MissileBodies(vfx.frame.scene, CAPACITY);
    this.unsubscribe = [
      world.events.on('telegraphStarted', ({ telegraph }) => {
        this.drop(telegraph);
      }),
      world.events.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
        const index = this.torpedoes.findIndex((torpedo) => torpedo.telegraph === telegraph);
        const [torpedo] = index < 0 ? [] : this.torpedoes.splice(index, 1);
        if (torpedo && wasCancelled) this.fizzle(torpedo);
      }),
    ];
  }

  update(now: number, dt: number): void {
    const { bodies } = this;
    bodies.begin();
    for (const torpedo of this.torpedoes) {
      const age = now - torpedo.telegraph.startsAt;
      if (age < 0) continue;
      this.locate(torpedo, now);
      bodies.add(at, way, FLAME, torpedo.scale);
      this.burn(torpedo, now, dt, smoothstep(IGNITION, IGNITION + 0.12, age));
    }
    bodies.end();
  }

  warmUp(): void {
    this.bodies.warmUp();
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
    this.bodies.dispose();
  }

  private drop(telegraph: Telegraph): void {
    const { world, kit } = this.context;
    const { shape, ownerId } = telegraph;
    const owner = world.entity(ownerId);
    if (!(owner instanceof Bomber) || shape.kind !== 'sphere') return;
    const from = rotateToRef(BAY, owner.rotation, new Vector3()).addInPlace(owner.position);
    const push = rotateToRef(Vector3.DownReadOnly, owner.rotation, new Vector3());
    push.scaleInPlace(EJECTION).addInPlace(owner.velocity);
    this.torpedoes.push({
      telegraph,
      from,
      push,
      center: shape.center,
      band: new RibbonWriter(kit.ribbons),
      smoke: new Emission(),
      scale: shape.radius > SCALE.stationFrom ? SCALE.station : SCALE.ship,
    });
  }

  /** Place and direction at a moment: out of the bay, then a curve that ends in the target. */
  private locate({ telegraph, from, push, center }: Torpedo, now: number): void {
    const seconds = Math.max(telegraph.landsAt - telegraph.startsAt, 0.1);
    const x = Math.min((now - telegraph.startsAt) / seconds, 1);
    // A cubic curve with the push at its start and the rush towards the target at its end.
    const x2 = x * x;
    const x3 = x2 * x;
    center.subtractToRef(from, course);
    from.scaleToRef(1, at);
    course.scaleAndAddToRef(3 * x2 - 2 * x3 + RUSH * (x3 - x2), at);
    push.scaleAndAddToRef(seconds * (x3 - 2 * x2 + x), at);
    course.scaleToRef(6 * (x - x2) + RUSH * (3 * x2 - 2 * x), way);
    push.scaleAndAddToRef(seconds * (3 * x2 - 4 * x + 1), way);
    if (way.lengthSquared() < 1e-6) way.copyFrom(course);
    way.normalize();
  }

  private burn(torpedo: Torpedo, now: number, dt: number, power: number): void {
    const { kit, volumes } = this.context;
    const { scale, band, smoke } = torpedo;
    way.scaleToRef(-1.75 * scale, nozzle).addInPlace(at);
    const flicker = 1 + 0.16 * Math.sin(now * 61 + torpedo.telegraph.id);
    const gain = kit.gainAt(at);
    volumes.rings.flare(nozzle, 3.4 * scale * gain * flicker, FLAME, 0.22 * power);
    band.update(now, nozzle, 0.42 * scale, 1.6, 0.5, FLAME, 0.1 * power);
    if (power < 0.5) return;
    kit.lights.flash(now, nozzle, Vector3.ZeroReadOnly, FLAME, 60 * scale * scale, 0.07);
    const { rng, puffs } = kit;
    const { spec } = puffs;
    for (let i = smoke.due(46, dt); i > 0; i--) {
      kit.anyDirectionToRef(spec.velocity).scaleInPlace(3);
      spec.position.copyFrom(nozzle);
      spec.drift.setAll(0);
      spec.layer = FlipbookLayer.SmokeA;
      spec.from = rng.range(0.1, 0.3);
      spec.to = 0.95;
      spec.drag = 2;
      spec.life = rng.range(0.9, 1.7);
      spec.startSize = 1.1 * scale;
      spec.endSize = scale * rng.range(2.4, 3.6);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.7, 0.7);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.2, 0.19, 0.22);
      spec.opacity = 0.32;
      spec.heat = 0;
      spec.power = 0;
      spec.erosion = 1;
      puffs.emit(now);
    }
  }

  /** Its Bomber is gone, and with it whatever steered the torpedo. */
  private fizzle(torpedo: Torpedo): void {
    const { kit, vfx } = this.context;
    this.locate(torpedo, vfx.birth);
    emitExplosion(kit, {
      birth: vfx.birth,
      position: at.clone(),
      velocity: way.scale(30),
      size: 1.6 * torpedo.scale,
      surface: 'metal',
      richness: 0.5,
    });
  }
}

/** Violet and pink like all alien fire: red is kept for the area it flies to. */
const FLAME = new Color3(9, 2.6, 8);
const at = new Vector3();
const way = new Vector3();
const nozzle = new Vector3();
const course = new Vector3();
