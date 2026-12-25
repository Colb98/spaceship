import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Boulder } from '@/gameplay/Boulder';
import { emitBreakup } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { SURFACE_COLORS } from '@/vfx/palette';
import { WARM } from '@/vfx/recipes';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import { RockBodies } from './RockBodies';

const CAPACITY = 4;

/**
 * Rocks on the fly: those that fall when the gravity turns, and those that are thrown through
 * portals. They look like the rocks of the belt and tear dust and grit along.
 */
export class Boulders implements HazardView {
  private readonly boulders: readonly Boulder[];
  private readonly bodies: RockBodies;
  private readonly dust = new Emission();
  private readonly grit = new Emission();

  constructor(private readonly context: HazardContext) {
    this.boulders = context.roster.of(Boulder);
    this.bodies = new RockBodies(context.vfx.frame.scene, 0, CAPACITY);
  }

  update(now: number, dt: number, blend: number): void {
    const { bodies, boulders } = this;
    bodies.begin();
    for (const boulder of boulders) {
      if (!boulder.isAlive) continue;
      placeOf(boulder, blend, place);
      turnOf(boulder, blend, turn);
      const seed = (boulder.id * 0.618034) % 1;
      bodies.add(place, turn, boulder.boundingRadius, boulder.id, seed);
      this.trail(boulder, now, dt);
    }
    bodies.end();
  }

  /** A rock bursts like a rock, not like a ship. */
  shatters({ entityId, position, size }: GameEvents['explosion']): boolean {
    const boulder = this.context.world.entity(entityId);
    if (!(boulder instanceof Boulder)) return false;
    const { kit, vfx } = this.context;
    vfx.burstHull(entityId);
    emitBreakup(kit, vfx.birth, position, size, 'rock');
    vfx.feelBlast(position, size * 0.7, 0.6);
    return true;
  }

  dispose(): void {
    this.bodies.dispose();
  }

  private trail({ boundingRadius: radius, velocity }: Boulder, now: number, dt: number): void {
    const { kit } = this.context;
    if (Vector3.Distance(place, kit.frame.eye) > 1600) return;
    const { rng, puffs, sparks } = kit;
    for (let i = this.dust.due(26, dt); i > 0; i--) {
      const { spec } = puffs;
      const back = rng.next() * dt;
      kit.anyDirectionToRef(offset).scaleInPlace(radius * rng.range(0.3, 0.95));
      spec.position.copyFrom(place).addInPlace(offset);
      velocity.scaleAndAddToRef(-back, spec.position);
      velocity.scaleToRef(0.22, spec.velocity);
      spec.drift.setAll(0);
      spec.layer = FlipbookLayer.SmokeA;
      spec.from = rng.range(0.05, 0.3);
      spec.to = 0.95;
      spec.drag = 1.8;
      spec.life = rng.range(0.9, 1.9);
      spec.startSize = radius * rng.range(0.5, 0.9);
      spec.endSize = radius * rng.range(1.3, 2.4);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.5, 0.5);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.copyFrom(DUST);
      spec.opacity = 0.2;
      spec.heat = 0;
      spec.power = 0;
      spec.erosion = 0.9;
      puffs.emit(now - back);
    }
    for (let i = this.grit.due(70, dt); i > 0; i--) {
      const { spec } = sparks;
      kit.anyDirectionToRef(offset).scaleInPlace(radius * rng.range(0.8, 1.15));
      spec.position.copyFrom(place).addInPlace(offset);
      velocity.scaleToRef(rng.range(0.35, 0.8), spec.velocity);
      spec.velocity.addInPlace(offset);
      spec.drift.setAll(0);
      spec.drag = 0.8;
      spec.life = rng.range(0.4, 1.1);
      spec.width = rng.range(0.08, 0.24);
      spec.heat = 0.5;
      spec.curl = 0.03;
      spec.tint.copyFrom(GRIT);
      spec.tintShare = 1;
      sparks.emit(now);
    }
    // Enough light to see the shape against the dark: the face that looks at the player.
    kit.frame.eye.subtractToRef(place, offset).normalize();
    offset.scaleInPlace(radius * 2.6).addInPlace(place);
    kit.lights.flash(now, offset, velocity, WARM, 900, 0.06);
  }
}

const place = new Vector3();
const offset = new Vector3();
const turn = new Quaternion();
const DUST = SURFACE_COLORS.rock;
const GRIT = new Color3(0.32, 0.29, 0.26);
