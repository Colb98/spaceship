import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { ForgeCore } from '@/gameplay/enemies/ForgeTitan';
import { ThrownBlock } from '@/gameplay/enemies/ThrownBlock';
import type { Entity } from '@/gameplay/Entity';
import { MoltenWall } from '@/gameplay/hazards/MoltenWall';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { ANY_AXIS, MoltenKind } from '@/vfx/MoltenBodies';
import { sparkFan } from '@/vfx/recipes';

import { Emission, placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Half of the thickness that burns, as in the simulation: the metal fills what hurts. */
const THICKNESS = 17;
const POUR_SECONDS = 0.35;
const BREAK_SECONDS = 0.75;

interface Wall {
  hazard: MoltenWall;
  birth: number;
  /** Time at which it began to fall apart, or infinity. */
  endedAt: number;
  readonly drops: Emission;
  readonly smoke: Emission;
}

/** Liquid metal on its way: walls out of the ladle, cores out of the furnace, balls of slag. */
export class MoltenMetal implements HazardView {
  private readonly walls = new Map<MoltenWall, Wall>();
  private readonly cores: readonly ForgeCore[];
  private readonly blocks: readonly ThrownBlock[];
  private readonly trails = new WeakMap<Entity, Emission>();

  constructor(private readonly context: HazardContext) {
    this.cores = context.roster.of(ForgeCore);
    this.blocks = context.roster.of(ThrownBlock);
  }

  update(now: number, dt: number, blend: number): void {
    const { world, vfx } = this.context;
    for (const hazard of world.hazards) {
      if (!(hazard instanceof MoltenWall) || this.walls.has(hazard)) continue;
      this.walls.set(hazard, {
        hazard,
        birth: vfx.birth,
        endedAt: Infinity,
        drops: new Emission(),
        smoke: new Emission(),
      });
    }
    for (const wall of this.walls.values()) this.showWall(wall, now, dt, blend);
    for (const core of this.cores) {
      // Its glow beats faster until it bursts.
      const speed = core.velocity.length();
      const beat = 0.85 + 0.25 * Math.sin(now * (speed < 1 ? 38 : 13));
      this.showBall(core, core.boundingRadius * 1.05, beat, 'forge_core', now, dt, blend);
    }
    for (const block of this.blocks) {
      if (block.surface !== 'rock') continue;
      this.showBall(block, block.boundingRadius * 1.1, 0.7, block.kind, now, dt, blend);
    }
  }

  private showWall(wall: Wall, now: number, dt: number, blend: number): void {
    const { hazard, birth } = wall;
    const { volumes, kit, vfx } = this.context;
    const { rng, sparks, puffs } = kit;
    const { direction, radius } = hazard;
    const isRunning = hazard.isActive && this.context.world.hazards.includes(hazard);
    if (!isRunning && wall.endedAt === Infinity) {
      wall.endedAt = now;
      sparkFan(kit, vfx.birth, hazard.position, direction.scale(40), {
        count: 420,
        direction,
        spread: 1.1,
        slowest: 20,
        fastest: 220,
        shortest: 0.4,
        longest: 1.6,
        width: 0.32,
        scatter: radius * 0.9,
      });
    }
    const falling = (now - wall.endedAt) / BREAK_SECONDS;
    if (falling >= 1) {
      this.walls.delete(hazard);
      return;
    }
    // Between two steps of the simulation, and on with the momentum once it has ended.
    const ahead = isRunning ? (blend - 1) / 60 : Math.max(0, now - wall.endedAt) * 0.6;
    direction.scaleToRef(hazard.speed * ahead, place).addInPlace(hazard.position);
    const poured = Math.min(1, Math.max(0, now - birth) / POUR_SECONDS);
    const size = radius * (0.25 + 0.75 * (1 - (1 - poured) ** 3));
    const left = falling > 0 ? 1 - falling : 1;
    volumes.molten.add(MoltenKind.Wall, place, direction, size, THICKNESS, 1, left, birth % 7);

    Vector3.CrossToRef(direction, Math.abs(direction.y) < 0.9 ? UP : RIGHT, side).normalize();
    Vector3.CrossToRef(direction, side, up);
    // Air shimmers in front of it and boils behind it.
    direction.scaleToRef(-THICKNESS * 3, at).addInPlace(place);
    kit.distortion?.addHaze(at, direction, THICKNESS * 7, size * 1.15, 0.5 * left);
    this.lightAround(size, left, now);

    for (let i = wall.drops.due(430 * left, dt); i > 0; i--) {
      // Most drops are flung off the rim, some fall behind from everywhere.
      const isRim = rng.next() < 0.7;
      const angle = rng.range(0, Math.PI * 2);
      const reach = isRim ? size * rng.range(0.93, 1.02) : size * Math.sqrt(rng.next());
      side.scaleToRef(Math.cos(angle), away).addInPlace(up.scaleToRef(Math.sin(angle), at));
      const { spec } = sparks;
      away.scaleToRef(reach, spec.position).addInPlace(place);
      direction.scaleAndAddToRef(-THICKNESS * rng.range(0, 0.9), spec.position);
      away.scaleToRef(isRim ? rng.range(12, 75) : 6, spec.velocity);
      direction.scaleAndAddToRef(hazard.speed * rng.range(0.25, 0.85), spec.velocity);
      spec.drift.setAll(0);
      spec.drag = 0.9;
      spec.life = rng.range(0.6, 1.9);
      spec.width = rng.range(0.16, 0.6);
      spec.heat = rng.range(0.85, 1.1);
      spec.curl = 0.03;
      spec.tintShare = 0;
      sparks.emit(now - rng.next() * dt);
    }
    for (let i = wall.smoke.due(34 * left, dt); i > 0; i--) {
      const angle = rng.range(0, Math.PI * 2);
      const reach = size * rng.range(0.55, 1);
      side.scaleToRef(Math.cos(angle), away).addInPlace(up.scaleToRef(Math.sin(angle), at));
      const { spec } = puffs;
      away.scaleToRef(reach, spec.position).addInPlace(place);
      direction.scaleAndAddToRef(-THICKNESS * 1.3, spec.position);
      direction.scaleToRef(hazard.speed * 0.35, spec.velocity);
      this.flames(rng.range(16, 26), rng.range(34, 60), rng.range(0.7, 1.2), 0.75);
      spec.drift.setAll(0);
      puffs.emit(now - rng.next() * dt);
    }
  }

  /** Two real lights where the wall is closest to the camera: hulls turn orange next to it. */
  private lightAround(size: number, left: number, now: number): void {
    const { kit } = this.context;
    kit.frame.eye.subtractToRef(place, at);
    const x = Vector3.Dot(at, side);
    const y = Vector3.Dot(at, up);
    const far = Math.max(1, Math.hypot(x, y));
    const reach = Math.min(1, (size * 0.8) / far);
    side
      .scaleToRef(x * reach, at)
      .addInPlace(up.scaleToRef(y * reach, away))
      .addInPlace(place);
    kit.lights.flash(now, at, STILL, MOLTEN, 26_000 * left, 0.07, 0.2);
  }

  private showBall(
    entity: Entity,
    radius: number,
    heat: number,
    model: string,
    now: number,
    dt: number,
    blend: number,
  ): void {
    const { volumes, kit, hasModel } = this.context;
    const { rng, sparks, puffs, lights } = kit;
    placeOf(entity, blend, place);
    if (!hasModel(model)) {
      const seed = (entity.id * 0.73) % 7;
      volumes.molten.add(MoltenKind.Ball, place, ANY_AXIS, radius, radius, heat, 1, seed);
    }
    volumes.rings.flare(place, radius * 5.5, MOLTEN, 0.75 * heat);
    lights.flash(now, place, entity.velocity, MOLTEN, 1500 * heat, 0.07);
    let trail = this.trails.get(entity);
    if (!trail) {
      trail = new Emission();
      this.trails.set(entity, trail);
    }
    entity.velocity.scaleToRef(0.12, away);
    for (let i = trail.due(80, dt); i > 0; i--) {
      const back = rng.next();
      Vector3.LerpToRef(entity.position, entity.previousPosition, back, at);
      if (rng.next() < 0.42) {
        const { spec } = puffs;
        spec.position.copyFrom(at);
        kit
          .anyDirectionToRef(spec.velocity)
          .scaleInPlace(radius * 0.5)
          .addInPlace(away);
        this.flames(radius * 0.8, radius * rng.range(1.5, 2.4), rng.range(0.4, 0.8), 0.6);
        spec.drift.setAll(0);
        puffs.emit(now - back * dt);
        continue;
      }
      const { spec } = sparks;
      kit.anyDirectionToRef(spec.velocity);
      spec.velocity.scaleToRef(radius * 0.7, spec.position).addInPlace(at);
      spec.velocity.scaleInPlace(rng.range(6, 30)).addInPlace(away);
      spec.drift.setAll(0);
      spec.drag = 1.2;
      spec.life = rng.range(0.4, 1.1);
      spec.width = rng.range(0.07, 0.2);
      spec.heat = 1;
      spec.curl = 0.03;
      spec.tintShare = 0;
      sparks.emit(now - back * dt);
    }
  }

  /** Sets the look of the next puff: short flames that end in soot. */
  private flames(startSize: number, endSize: number, life: number, opacity: number): void {
    const { puffs, rng } = this.context.kit;
    const { spec } = puffs;
    spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
    spec.from = rng.range(0.04, 0.16);
    spec.to = 0.75;
    spec.drag = 1.8;
    spec.life = life;
    spec.startSize = startSize;
    spec.endSize = endSize;
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.8, 0.8);
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.set(0.04, 0.037, 0.035);
    spec.opacity = opacity;
    spec.heat = 1.2;
    spec.cooling = 0.7;
    spec.power = 8;
    spec.erosion = 0.95;
  }
}

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const STILL = new Vector3();
const MOLTEN = new Color3(1, 0.46, 0.1);
const place = new Vector3();
const side = new Vector3();
const up = new Vector3();
const away = new Vector3();
const at = new Vector3();
