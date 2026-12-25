import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Storm } from '@/gameplay/hazards/Storm';
import type { StormCloud } from '@/gameplay/hazards/Storm';
import { damp, rotateToRef } from '@/gameplay/mathUtils';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import { ELECTRIC } from '@/vfx/electric';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { setScaled } from '@/vfx/recipes';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Seconds of static after a cloud was left, as in the simulation. */
const STATIC_SECONDS = 3.2;
/** Points of the hull between which the sparks jump, in its own space. */
const HULL_POINTS = [
  [0, 0.4, 7],
  [-6.2, -0.2, -2.6],
  [6.2, -0.2, -2.6],
  [-2.1, 1, -4.5],
  [2.1, 1, -4.5],
  [0, 1.5, 0.5],
  [-3.9, -0.3, 2],
  [3.9, -0.3, 2],
].map(([x = 0, y = 0, z = 0]) => new Vector3(x, y, z));

/** Wind that can be seen before it pushes, and static that crawls over the ship. */
export class Weather implements HazardView {
  private readonly rags = new Emission();
  private wind = 0;
  private charge = 0;
  private nextArc = 0;

  constructor(private readonly context: HazardContext) {}

  update(now: number, dt: number, blend: number): void {
    const { world, volumes } = this.context;
    let strongest: Storm | null = null;
    let left = 0;
    for (const hazard of world.hazards) {
      if (!(hazard instanceof Storm)) continue;
      left = Math.max(left, hazard.staticLeft);
      if (!strongest || forceOf(hazard) > forceOf(strongest)) strongest = hazard;
    }
    const wanted = strongest ? forceOf(strongest) : 0;
    this.wind = damp(this.wind, wanted, wanted > this.wind ? 0.12 : 0.3, dt);
    if (strongest && dt > 0) {
      volumes.wind.update(strongest.wind, this.wind, dt);
      this.tearRags(strongest.wind, now, dt);
    } else if (dt > 0) volumes.wind.update(FORWARD, this.wind, dt);
    const { player } = world;
    this.charge = damp(this.charge, left > 0 ? 1 : 0, 0.15, dt);
    if (player?.isAlive && this.charge > 0.03) this.crackle(player, left, now, blend);
  }

  /** Rags of cloud that the gust carries past the ship. */
  private tearRags(wind: Vector3, now: number, dt: number): void {
    const { kit } = this.context;
    const { rng, puffs, frame } = kit;
    for (let i = this.rags.due(26 * this.wind, dt); i > 0; i--) {
      const { spec } = puffs;
      const speed = 90 + 260 * this.wind;
      spec.life = rng.range(0.9, 1.6);
      kit.anyDirectionToRef(spec.position).scaleInPlace(rng.range(60, 230)).addInPlace(frame.eye);
      frame.eyeForward.scaleAndAddToRef(130, spec.position);
      wind.scaleAndAddToRef(-speed * spec.life * 0.5, spec.position);
      wind.scaleToRef(speed, spec.velocity);
      spec.drift.setAll(0);
      spec.layer = FlipbookLayer.SmokeA;
      spec.from = rng.range(0.05, 0.3);
      spec.to = 0.95;
      spec.drag = 0.15;
      spec.startSize = rng.range(9, 18);
      spec.endSize = rng.range(26, 46);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.8, 0.8);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.8, 0.76, 0.95);
      spec.opacity = 0.16 + 0.14 * this.wind;
      spec.heat = 0;
      spec.power = 0;
      spec.erosion = 1;
      puffs.emit(now);
    }
  }

  private crackle(player: PlayerShip, left: number, now: number, blend: number): void {
    const { kit, volumes } = this.context;
    const { rng, lightning, lights } = kit;
    placeOf(player, blend, place);
    turnOf(player, blend, turn);
    // The bolt comes soon after the ship has left the cloud: the crackle hurries towards it.
    const urge = 1 - Math.min(1, left / STATIC_SECONDS);
    volumes.rings.flare(place, 17, ELECTRIC, this.charge * (0.35 + 0.5 * urge));
    if (now < this.nextArc) return;
    this.nextArc = now + rng.range(0.025, 0.11) / (0.7 + urge);
    const from = HULL_POINTS[rng.int(0, HULL_POINTS.length - 1)] ?? FORWARD;
    const to = HULL_POINTS[rng.int(0, HULL_POINTS.length - 1)] ?? FORWARD;
    const { spec: bolt } = lightning;
    hop(from, bolt.from);
    hop(to, bolt.to);
    if (from !== to) {
      // It creeps over the skin in uneven jumps, never through the hull.
      bolt.width = 0.045;
      bolt.wander = 1.9;
      bolt.arms = 0.7;
      bolt.life = rng.range(0.07, 0.17);
      setScaled(bolt.tint, ELECTRIC, 9);
      lightning.emit(now);
    }
    lights.flash(now, bolt.from, player.velocity, ELECTRIC, 130, 0.1, 0.5);
    if (rng.next() > 0.4) return;
    // Streamers reach for the cloud that is going to strike.
    const cloud = this.thirstiest(player);
    if (cloud) cloud.position.subtractToRef(bolt.from, way).normalize();
    else kit.anyDirectionToRef(way);
    kit.aroundToRef(way, 0.45, way);
    way.scaleToRef(rng.range(5, 15) * (0.7 + 0.9 * urge), bolt.to).addInPlace(bolt.from);
    bolt.width = 0.05;
    bolt.wander = 1.4;
    bolt.arms = 0.5;
    bolt.life = rng.range(0.07, 0.14);
    setScaled(bolt.tint, ELECTRIC, 7);
    lightning.emit(now);
  }

  /** The fullest cloud around: the next bolt comes from there. */
  private thirstiest(player: PlayerShip): StormCloud | null {
    let best: StormCloud | null = null;
    for (const hazard of this.context.world.hazards) {
      if (!(hazard instanceof Storm)) continue;
      for (const cloud of hazard.clouds) {
        if (Vector3.Distance(cloud.position, player.position) > 1500) continue;
        if (!best || cloud.isStriking || cloud.charge > best.charge) best = cloud;
      }
    }
    return best;
  }
}

/** A point of the hull in the world, lifted a little off its skin. */
function hop(point: Vector3, out: Vector3): void {
  rotateToRef(point, turn, out);
  out.scaleInPlace(1 + 0.8 / Math.max(out.length(), 1)).addInPlace(place);
}

/** Gusts show themselves in advance at a third of their strength. */
function forceOf({ windStrength, isGustComing }: Storm): number {
  return Math.max(windStrength, isGustComing ? 0.34 : 0);
}

const FORWARD = new Vector3(0, 0, 1);
const place = new Vector3();
const way = new Vector3();
const turn = new Quaternion();
