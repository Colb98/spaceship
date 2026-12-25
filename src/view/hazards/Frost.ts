import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Telegraph } from '@/contracts/telegraph';
import { Rng } from '@/core/Rng';
import type { Entity } from '@/gameplay/Entity';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import { ThrownBlock } from '@/gameplay/enemies/ThrownBlock';
import { ColdBreath } from '@/gameplay/hazards/ColdBreath';
import { IceClamp } from '@/gameplay/IceClamp';
import { clamp, damp, rotateToRef, smoothstep } from '@/gameplay/mathUtils';
import { MUZZLES } from '@/gameplay/PlayerShip';
import { DebrisKind } from '@/vfx/Debris';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { ShaftKind } from '@/vfx/LightShafts';
import { chunks, flash, setScaled, sparkFan, surfaceColor } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { Emission, hasGunFrost, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

interface Shard {
  /** Place and direction on the host, in its own space. */
  readonly foot: Vector3;
  readonly axis: Vector3;
  readonly length: number;
  readonly girth: number;
  readonly turn: number;
  /** Share of the growth at which it starts and ends to push out. */
  readonly from: number;
}

/** Seconds the vapour of a breath hangs in the air after the blow. */
const BREATH_SECONDS = 2.1;
const GUNS = MUZZLES.map(({ offset }) => offset);
/** Slower than this the serpent leaves no wake, metres per second. */
const WAKE_SPEED = 90;

interface Breath {
  hazard: ColdBreath;
  birth: number;
}

/** Everything that freezes: ice on hulls and guns, and the cold that follows the Leviathan. */
export class Frost implements HazardView {
  private readonly clamps: readonly IceClamp[];
  private readonly serpents: readonly Leviathan[];
  private readonly blocks: readonly ThrownBlock[];
  private readonly shards = new Map<number, Shard[]>();
  private readonly gunShards: readonly Shard[];
  private readonly breaths: Breath[] = [];
  private readonly known = new WeakSet<ColdBreath>();
  private readonly mist = new Emission();
  private readonly wake = new Emission();
  private readonly glitter = new Emission();
  private readonly ring = new Emission();
  private readonly draught = new Emission();
  private gunIce = 0;
  private maw = 0;
  private coil = 0;

  constructor(private readonly context: HazardContext) {
    const { roster } = context;
    this.clamps = roster.of(IceClamp);
    this.serpents = roster.of(Leviathan);
    this.blocks = roster.of(ThrownBlock);
    const rng = new Rng('frost/guns');
    this.gunShards = GUNS.flatMap((gun) =>
      Array.from({ length: 13 }, (_, i) => gunShard(rng, gun, i)),
    );
  }

  /** The cold of the serpent lands as vapour, not as fire. */
  claims({ shape, ownerId }: Telegraph): boolean {
    return shape.kind === 'cone' && this.context.world.entity(ownerId) instanceof Leviathan;
  }

  update(now: number, dt: number, blend: number): void {
    this.showClamps(now, dt, blend);
    this.showGuns(dt, blend);
    this.showBreaths(now);
    for (const serpent of this.serpents) this.showSerpent(serpent, now, dt, blend);
    for (const block of this.blocks)
      if (block.surface === 'ice') this.showBlock(block, now, dt, blend);
  }

  // ------------------------------------------------------------------ hulls

  private showClamps(now: number, dt: number, blend: number): void {
    const { volumes, hasModel } = this.context;
    const isDrawn = !hasModel('ice_clamp');
    for (const clamp of this.clamps) {
      placeOf(clamp, blend, place);
      turnOf(clamp, blend, turn);
      const { growth, boundingRadius: radius } = clamp;
      if (isDrawn) {
        for (const shard of this.shardsOf(clamp)) {
          const grown = smoothstep(shard.from, shard.from + 0.55, growth);
          rotateToRef(shard.foot, turn, foot).addInPlace(place);
          rotateToRef(shard.axis, turn, axis);
          volumes.ice.add(
            foot,
            axis,
            shard.turn,
            shard.length,
            shard.girth,
            grown,
            shard.turn,
            1 - growth,
          );
        }
      }
      // Cold air sinks off the block, thickest while it grows.
      const count = this.mist.due((growth < 1 ? 11 : 2) * (radius / 15), dt);
      for (let i = 0; i < count; i++)
        this.breatheOut(place, radius * 0.8, clamp.velocity, now, radius);
    }
    for (const id of this.shards.keys()) {
      if (!this.context.world.entity(id)) this.shards.delete(id);
    }
  }

  private shardsOf(clamp: IceClamp): Shard[] {
    let shards = this.shards.get(clamp.id);
    if (shards) return shards;
    const rng = new Rng(`frost/${String(clamp.id)}`);
    const radius = clamp.boundingRadius;
    shards = Array.from({ length: 24 }, (_, i) => {
      const away = new Vector3(rng.gaussian(), rng.gaussian(), rng.gaussian()).normalize();
      const isLarge = i < 8;
      return {
        // Thick stumps sit in the middle and carry a fringe of thin needles.
        foot: away.scale(radius * (isLarge ? 0.1 : rng.range(0.2, 0.42))),
        axis: away,
        length: radius * (isLarge ? rng.range(0.85, 1.08) : rng.range(0.4, 0.75)),
        girth: radius * (isLarge ? rng.range(0.34, 0.5) : rng.range(0.1, 0.2)),
        turn: rng.range(0, 6.28),
        from: isLarge ? rng.range(0, 0.15) : rng.range(0.1, 0.45),
      };
    });
    this.shards.set(clamp.id, shards);
    return shards;
  }

  // ------------------------------------------------------------------- guns

  private showGuns(dt: number, blend: number): void {
    const { world, volumes, kit, vfx } = this.context;
    const { player } = world;
    const isFrozen = hasGunFrost(world);
    const before = this.gunIce;
    this.gunIce = damp(this.gunIce, isFrozen ? 1 : 0, isFrozen ? 0.16 : 0.1, dt);
    if (!player?.isAlive || this.gunIce < 0.02) return;
    placeOf(player, blend, place);
    turnOf(player, blend, turn);
    if (!isFrozen && before > 0.9) {
      // The ice lets go all at once: that is the sign to fire again.
      for (const gun of GUNS) {
        rotateToRef(gun, turn, foot).addInPlace(place);
        chunks(kit, vfx.birth, foot, player.velocity, {
          kind: DebrisKind.Ice,
          count: 16,
          direction: UP,
          spread: 40,
          speed: 12,
          size: 0.34,
          life: 1.1,
          tint: surfaceColor('ice'),
          heat: 0.2,
          scatter: 0.6,
        });
        flash(kit, vfx.birth, foot, player.velocity, 2.4, COLD, 3, 0.1);
      }
    }
    for (const shard of this.gunShards) {
      const grown = smoothstep(shard.from, shard.from + 0.5, this.gunIce);
      rotateToRef(shard.foot, turn, foot).addInPlace(place);
      rotateToRef(shard.axis, turn, axis);
      volumes.ice.add(foot, axis, shard.turn, shard.length, shard.girth, grown, shard.turn, 0.5);
    }
    for (let i = this.mist.due(34 * this.gunIce, dt); i > 0; i--) {
      rotateToRef(GUNS[i % GUNS.length] ?? UP, turn, foot).addInPlace(place);
      this.breatheOut(foot, 0.5, player.velocity, vfx.frame.now, 1.5);
    }
  }

  // -------------------------------------------------------------- leviathan

  private showBreaths(now: number): void {
    const { world, volumes, vfx, kit } = this.context;
    for (const hazard of world.hazards) {
      if (!(hazard instanceof ColdBreath) || this.known.has(hazard)) continue;
      this.known.add(hazard);
      this.breaths.push({ hazard, birth: vfx.birth });
      const { origin, direction, length, halfAngle } = hazard;
      flash(kit, vfx.birth, origin, STILL, 46, COLD, 6, 0.22);
      kit.lights.flash(vfx.birth, origin, STILL, COLD, 90_000, 0.9);
      sparkFan(kit, vfx.birth, origin, STILL, {
        count: 420,
        direction,
        spread: Math.tan(halfAngle) * 0.95,
        slowest: length * 0.5,
        fastest: length * 2.6,
        shortest: 0.5,
        longest: 1.5,
        width: 0.16,
        drag: 1.9,
        curl: 0.05,
        tint: GLITTER,
        tintShare: 1,
        scatter: 6,
      });
      kit.distortion?.shock(vfx.birth, origin, STILL, 8, length * 0.5, 0.7, 0.5, 0.12);
      vfx.feelBlast(origin, 26, 0.7);
    }
    for (let i = this.breaths.length - 1; i >= 0; i--) {
      const breath = this.breaths[i];
      if (!breath) continue;
      const x = (now - breath.birth) / BREATH_SECONDS;
      if (x >= 1) {
        this.breaths.splice(i, 1);
        continue;
      }
      if (x < 0) continue;
      const { origin, direction, length, halfAngle } = breath.hazard;
      volumes.shafts.add(
        ShaftKind.Breath,
        origin,
        direction,
        length,
        4,
        Math.tan(halfAngle) * length,
        COLD,
        1,
        x,
        breath.birth % 9,
      );
    }
  }

  private showSerpent(serpent: Leviathan, now: number, dt: number, blend: number): void {
    const { kit, volumes } = this.context;
    const { rng, sparks, puffs } = kit;
    placeOf(serpent, blend, place);
    turnOf(serpent, blend, turn);
    const isBreathing = serpent.mode === 'breathe' && serpent.stunned <= 0;
    this.maw = damp(this.maw, isBreathing ? 1 : 0, isBreathing ? 0.7 : 0.15, dt);
    rotateToRef(MAW, turn, mouth).addInPlace(place);
    rotateToRef(FORWARD, turn, axis);
    if (this.maw > 0.03) {
      volumes.rings.flare(mouth, 26 + 26 * this.maw, COLD, 2.6 * this.maw);
      volumes.rings.add(
        RingKind.Inwards,
        mouth,
        axis,
        62,
        COLD,
        this.maw * 0.22,
        0.03,
        (now * 1.4) % 1,
      );
      // It draws breath: glittering frost streams into the maw.
      for (let i = this.draught.due(170 * this.maw, dt); i > 0; i--) {
        const { spec } = sparks;
        kit.aroundToRef(axis, 0.8, spec.velocity);
        const reach = rng.range(60, 170);
        spec.velocity.scaleToRef(reach, spec.position).addInPlace(mouth);
        spec.life = rng.range(0.4, 0.75);
        spec.velocity.scaleInPlace(-reach / spec.life);
        spec.drift.copyFrom(serpent.velocity);
        spec.drag = 0;
        spec.width = 0.11;
        spec.heat = 1;
        spec.curl = 0;
        spec.tint.copyFrom(GLITTER);
        spec.tintShare = 1;
        sparks.emit(now);
      }
    }
    this.showCoil(serpent, now, dt);
    // Body and head tear a wake of ice dust, widest in a charge.
    const speed = Vector3.Distance(serpent.position, serpent.previousPosition) * 60;
    const rush = clamp((speed - WAKE_SPEED) / 420, 0, 1);
    for (let i = this.wake.due(26 + 100 * rush, dt); i > 0; i--) {
      const link = serpent.links[rng.int(0, serpent.links.length - 1)];
      const isHead = rush > 0.3 && rng.next() < 0.55;
      const from: Entity | undefined = isHead || !link?.isAlive ? serpent : link;
      const { spec } = puffs;
      Vector3.LerpToRef(from.previousPosition, from.position, rng.next(), spec.position);
      kit.anyDirectionToRef(away).scaleInPlace(rng.range(8, 15));
      spec.position.addInPlace(away);
      // Thin while it swims: the joints on its back are what one aims at.
      this.vapour(
        rng.range(8, 13),
        rng.range(30, 52) * (0.6 + 0.6 * rush),
        1.5,
        0.018 + 0.085 * rush ** 1.5,
      );
      away.scaleToRef(0.5, spec.velocity);
      spec.drift.setAll(0);
      puffs.emit(now - rng.next() * dt);
    }
    for (let i = this.glitter.due(45 + 260 * rush, dt); i > 0; i--) {
      const link = serpent.links[rng.int(0, serpent.links.length - 1)];
      const from: Entity =
        rush > 0.3 && rng.next() < 0.7 ? serpent : link?.isAlive ? link : serpent;
      const { spec } = sparks;
      Vector3.LerpToRef(from.previousPosition, from.position, rng.next(), spec.position);
      kit.anyDirectionToRef(away);
      away.scaleAndAddToRef(rng.range(10, 18), spec.position);
      away.scaleToRef(rng.range(6, 30) + 60 * rush, spec.velocity);
      this.glint(rng.range(0.6, 1.7));
      sparks.emit(now);
    }
  }

  /** The ring it winds around its prey: frost runs along it, and out through its open sides. */
  private showCoil(serpent: Leviathan, now: number, dt: number): void {
    const { kit, volumes } = this.context;
    const { rng, sparks, puffs } = kit;
    const { coil } = serpent;
    this.coil = damp(this.coil, coil ? 1 : 0, coil ? 0.5 : 0.2, dt);
    if (!coil) return;
    const { center, axis: normal, radius } = coil;
    const power = this.coil;
    // Three hoops side by side: the prey mostly sees the ring from the edge.
    for (let i = -1; i <= 1; i++) {
      normal.scaleToRef(i * 17, away).addInPlace(center);
      const share = i === 0 ? 0.4 : 0.22;
      volumes.rings.add(RingKind.Line, away, normal, radius, COLD, power * share, 0.05);
    }
    Vector3.CrossToRef(normal, Math.abs(normal.y) < 0.9 ? UP : FORWARD, sideA);
    sideA.normalize();
    Vector3.CrossToRef(normal, sideA, sideB);
    for (let i = this.ring.due(330 * power, dt); i > 0; i--) {
      const angle = rng.range(0, Math.PI * 2);
      sideA.scaleToRef(Math.cos(angle), away).addInPlace(sideB.scaleToRef(Math.sin(angle), foot));
      Vector3.CrossToRef(normal, away, foot);
      if (rng.next() < 0.3) {
        const { spec } = puffs;
        away.scaleToRef(radius, spec.position).addInPlace(center);
        this.vapour(10, rng.range(30, 50), 1.3, 0.1);
        normal.scaleAndAddToRef(rng.range(-16, 16), spec.position);
        foot.scaleToRef(120, spec.velocity);
        spec.drift.setAll(0);
        puffs.emit(now);
        continue;
      }
      const { spec } = sparks;
      const isExit = rng.next() < 0.4;
      if (isExit) {
        // The way out is where the frost blows: along the axis, on both sides.
        away.scaleToRef(radius * rng.range(0.1, 0.7), spec.position).addInPlace(center);
        normal.scaleToRef((rng.next() < 0.5 ? 1 : -1) * rng.range(120, 260), spec.velocity);
      } else {
        away.scaleToRef(radius * rng.range(0.94, 1.06), spec.position).addInPlace(center);
        foot.scaleToRef(rng.range(150, 330), spec.velocity);
      }
      this.glint(rng.range(0.4, 0.9));
      sparks.emit(now);
    }
  }

  private showBlock(block: ThrownBlock, now: number, dt: number, blend: number): void {
    const { kit, volumes, hasModel } = this.context;
    placeOf(block, blend, place);
    turnOf(block, blend, turn);
    if (!hasModel(block.kind)) {
      for (let i = 0; i < 7; i++) {
        const angle = i * 2.39996;
        const y = 1 - (i + 0.5) * (2 / 7);
        const flat = Math.sqrt(1 - y * y);
        axis.set(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
        rotateToRef(axis, turn, axis);
        volumes.ice.add(
          place,
          axis,
          angle,
          block.boundingRadius * 1.05,
          block.boundingRadius * 0.52,
          1,
          i,
          0.1,
        );
      }
    }
    if (kit.rng.next() < dt * 24) {
      this.breatheOut(place, block.boundingRadius * 0.6, STILL, now, block.boundingRadius * 0.8);
    }
  }

  // ------------------------------------------------------------------ pieces

  /** One puff of cold air from the skin of a ball. */
  private breatheOut(
    center: Vector3,
    radius: number,
    drift: Vector3,
    now: number,
    size: number,
  ): void {
    const { puffs, rng } = this.context.kit;
    const { spec } = puffs;
    this.context.kit.anyDirectionToRef(away);
    away.scaleToRef(radius, spec.position).addInPlace(center);
    this.vapour(size * 0.3, size * rng.range(0.7, 1.1), rng.range(1.1, 1.9), 0.1);
    away.scaleToRef(size * 0.25, spec.velocity);
    spec.drift.copyFrom(drift);
    puffs.emit(now);
  }

  /** Sets the look of the next puff: white, lit by the sun, without any fire. */
  private vapour(startSize: number, endSize: number, life: number, opacity: number): void {
    const { puffs, rng } = this.context.kit;
    const { spec } = puffs;
    spec.layer = FlipbookLayer.SmokeA;
    // Late pictures of the smoke: torn and thin, without the round heads of a fresh cloud.
    spec.from = rng.range(0.3, 0.5);
    spec.to = 1;
    spec.drag = 1.6;
    spec.life = life * rng.range(0.8, 1.25);
    spec.startSize = startSize;
    spec.endSize = endSize;
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.4, 0.4);
    spec.isMirrored = rng.next() < 0.5;
    // The star of this system is dim on smoke; vapour is nearly white and has to stay so.
    spec.tint.set(2.3, 2.45, 2.6);
    spec.opacity = opacity;
    spec.heat = 0;
    spec.power = 0;
    // Hardly any erosion: it would cut hard edges into something that has none.
    spec.erosion = 0.2;
  }

  /** Sets the look of the next spark: a grain of ice that catches the light. */
  private glint(life: number): void {
    const { spec } = this.context.kit.sparks;
    spec.drift.setAll(0);
    spec.drag = 1.2;
    spec.life = life;
    spec.width = 0.09;
    spec.heat = 1;
    spec.curl = 0.03;
    setScaled(spec.tint, GLITTER, 0.8);
    spec.tintShare = 1;
  }
}

/** Needles around a gun barrel that point mostly forwards and down. */
function gunShard(rng: Rng, gun: Vector3, index: number): Shard {
  const along = rng.range(-2.4, 1.3);
  const angle = index * 2.4;
  const axis = new Vector3(
    Math.cos(angle),
    Math.sin(angle) - 0.25,
    rng.range(-0.1, 0.8),
  ).normalize();
  return {
    foot: gun.add(new Vector3(Math.cos(angle) * 0.18, Math.sin(angle) * 0.18, along)),
    axis,
    length: rng.range(0.9, 2.1),
    girth: rng.range(0.24, 0.5),
    turn: rng.range(0, 6.28),
    from: rng.range(0, 0.4),
  };
}

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const MAW = new Vector3(0, -3, 27);
const STILL = new Vector3();
const COLD = new Color3(0.4, 0.8, 1);
const GLITTER = new Color3(0.62, 0.9, 1);
const place = new Vector3();
const foot = new Vector3();
const axis = new Vector3();
const away = new Vector3();
const mouth = new Vector3();
const sideA = new Vector3();
const sideB = new Vector3();
const turn = new Quaternion();
