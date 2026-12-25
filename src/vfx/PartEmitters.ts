import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import type { EffectKit } from './EffectKit';
import { brush } from './electric';
import { FlipbookLayer } from './flipbooks';
import { GlowKind } from './Glows';
import { setScaled, sparkFan } from './recipes';

/** What comes out of a damaged part. */
export type PartEmitterKind = 'arcs' | 'sparks' | 'smoke' | 'fire' | 'plasma';

export interface PartEmitterOptions {
  /** Place in the space of the node, metres. */
  offset?: Vector3;
  /** Radius of the damaged area in metres. */
  size?: number;
  /** Speed of the ship, read every frame: smoke is torn away by it. */
  velocity?: Vector3;
  /** Colour of plasma and arcs. */
  color?: Color3;
}

/** A steady effect on a damaged part. Set `intensity`, and dispose it when the part is repaired. */
export class PartEmitter {
  /** 0 to 1. 0 pauses the emitter. */
  intensity = 1;
  readonly offset: Vector3;
  readonly size: number;
  readonly velocity: Vector3 | null;
  readonly color: Color3;
  /** @internal */
  readonly last = new Vector3();
  /** @internal */
  hasLast = false;
  /** @internal Particles owed since the last emission. */
  owed = 0;
  /** @internal Seconds until the next burst of sparks or arcs. */
  wait = 0;

  /** @internal Use `VfxDirector.createPartEmitter`. */
  constructor(
    readonly node: TransformNode,
    readonly kind: PartEmitterKind,
    options: PartEmitterOptions,
    private readonly remove: (emitter: PartEmitter) => void,
  ) {
    this.offset = (options.offset ?? Vector3.Zero()).clone();
    this.size = options.size ?? 0.6;
    this.velocity = options.velocity ?? null;
    this.color = (options.color ?? PLASMA).clone();
  }

  dispose(): void {
    this.remove(this);
  }
}

const SMOKE_RATE = 30;
const FIRE_RATE = 34;
const PLASMA_RATE = 130;

/** Runs all continuous emitters. They create particles over time, but never move them. */
export class PartEmitters {
  private readonly emitters: PartEmitter[] = [];

  constructor(private readonly kit: EffectKit) {}

  create(
    node: TransformNode,
    kind: PartEmitterKind,
    options: PartEmitterOptions = {},
  ): PartEmitter {
    const emitter = new PartEmitter(node, kind, options, (gone) => {
      const index = this.emitters.indexOf(gone);
      if (index >= 0) this.emitters.splice(index, 1);
    });
    this.emitters.push(emitter);
    return emitter;
  }

  /** `dt` is simulation time. */
  update(dt: number): void {
    if (dt <= 0) return;
    for (const emitter of this.emitters) {
      if (emitter.intensity <= 0 || !emitter.node.isEnabled()) {
        emitter.hasLast = false;
        continue;
      }
      Vector3.TransformCoordinatesToRef(emitter.offset, emitter.node.getWorldMatrix(), here);
      if (!emitter.hasLast) emitter.last.copyFrom(here);
      emitter.hasLast = true;
      if (emitter.velocity) speed.copyFrom(emitter.velocity);
      else here.subtractToRef(emitter.last, speed).scaleInPlace(1 / dt);
      if (emitter.kind === 'smoke') this.stream(emitter, dt, SMOKE_RATE, smoke);
      else if (emitter.kind === 'fire') this.stream(emitter, dt, FIRE_RATE, fire);
      else if (emitter.kind === 'plasma') this.stream(emitter, dt, PLASMA_RATE, plasma);
      else this.burst(emitter, dt);
      emitter.last.copyFrom(here);
    }
  }

  dispose(): void {
    this.emitters.length = 0;
  }

  /** Spreads the particles of a frame over the path of the ship, so there are no clumps. */
  private stream(
    emitter: PartEmitter,
    dt: number,
    rate: number,
    emit: (kit: EffectKit, emitter: PartEmitter, birth: number, at: Vector3) => void,
  ): void {
    const { kit } = this;
    emitter.owed += dt * rate * (0.35 + 0.65 * emitter.intensity) * kit.density;
    while (emitter.owed >= 1) {
      emitter.owed -= 1;
      const back = kit.rng.next();
      Vector3.LerpToRef(here, emitter.last, back, at);
      emit(kit, emitter, kit.frame.now - back * dt, at);
    }
  }

  private burst(emitter: PartEmitter, dt: number): void {
    const { kit } = this;
    const { rng } = kit;
    emitter.wait -= dt;
    if (emitter.wait > 0) return;
    const { now } = kit.frame;
    const { size, intensity, color } = emitter;
    if (emitter.kind === 'arcs') {
      emitter.wait = rng.range(0.03, 0.2) / (0.3 + 0.7 * intensity);
      const { spec } = kit.lightning;
      kit.anyDirectionToRef(offset);
      offset.scaleToRef(size * 0.75, spec.from).addInPlace(here);
      kit.aroundToRef(offset, 1.5, spec.to);
      spec.to.scaleInPlace(size * rng.range(0.6, 1.5));
      // Away from the middle of the damage, or it would run through the hull.
      spec.to.addToRef(offset, spec.bend).scaleInPlace(rng.range(0.1, 0.5));
      spec.to.addInPlace(here);
      spec.drift.copyFrom(speed);
      spec.width = 0.012 + 0.012 * size;
      spec.wander = size * 0.34;
      spec.arms = 0.7;
      spec.life = rng.range(0.06, 0.22);
      setScaled(spec.tint, color, 7);
      brush(kit, now, spec.to, speed, 0.16 + size * 0.34, color, 4, spec.life);
      kit.lightning.emit(now);
      kit.lights.flash(now, here, speed, color, 45 * size * size + 12, 0.09);
      if (rng.next() < 0.75) return;
    } else {
      emitter.wait = rng.range(0.04, 0.5) / (0.25 + 0.75 * intensity);
    }
    kit.anyDirectionToRef(offset);
    sparkFan(kit, now, here, speed.scaleToRef(0.92, slower), {
      count: 5 + 14 * intensity * rng.next(),
      direction: offset,
      spread: 0.7,
      slowest: 2,
      fastest: 20,
      shortest: 0.15,
      longest: 0.7,
      width: 0.022 + 0.012 * size,
      heat: 1,
      drag: 1.8,
      curl: 0.05,
      scatter: size * 0.3,
    });
  }
}

function smoke(kit: EffectKit, emitter: PartEmitter, birth: number, at: Vector3): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  const { size, intensity } = emitter;
  spec.layer = FlipbookLayer.SmokeA;
  spec.from = rng.range(0.05, 0.25);
  spec.to = 0.95;
  puff(kit, emitter, at);
  spec.life = rng.range(0.7, 1.2);
  spec.startSize = size * 0.7;
  spec.endSize = size * rng.range(2.6, 4) * (0.6 + 0.4 * intensity);
  spec.tint.set(0.045, 0.044, 0.046);
  spec.opacity = 0.34 + 0.34 * intensity;
  spec.heat = 0;
  spec.power = 0;
  spec.erosion = 1;
  puffs.emit(birth);
}

function fire(kit: EffectKit, emitter: PartEmitter, birth: number, at: Vector3): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  const { size, intensity } = emitter;
  spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
  spec.from = rng.range(0.04, 0.12);
  spec.to = 0.55;
  puff(kit, emitter, at);
  spec.life = rng.range(0.32, 0.62);
  spec.startSize = size * 0.75;
  spec.endSize = size * rng.range(1.5, 2.5) * (0.6 + 0.4 * intensity);
  spec.tint.set(0.035, 0.033, 0.032);
  spec.opacity = 0.5 + 0.3 * intensity;
  spec.heat = 1.55;
  spec.cooling = 0.3;
  spec.power = 11;
  spec.erosion = 1;
  puffs.emit(birth);
  if (rng.next() < 0.12) {
    kit.lights.flash(birth, at, speed, FIRE_LIGHT, 30 * size * size + 14, 0.22, 0.5);
  }
}

/** Fields that smoke and fire have in common. */
function puff(kit: EffectKit, emitter: PartEmitter, at: Vector3): void {
  const { rng } = kit;
  const { spec } = kit.puffs;
  kit.anyDirectionToRef(offset);
  spec.position.copyFrom(at);
  offset.scaleAndAddToRef(emitter.size * 0.3, spec.position);
  // Leaves the hull with the speed of the ship and is stopped quickly: a trail, not a cloud.
  offset.scaleInPlace(1.6 * emitter.size).addInPlace(speed);
  spec.velocity.copyFrom(offset);
  spec.drift.setAll(0);
  spec.drag = 1.9;
  spec.angle = rng.range(0, Math.PI * 2);
  spec.spin = rng.range(-1.5, 1.5);
  spec.isMirrored = rng.next() < 0.5;
}

function plasma(kit: EffectKit, emitter: PartEmitter, birth: number, at: Vector3): void {
  const { rng, sparks, glows } = kit;
  const { size, color, intensity } = emitter;
  const { spec } = sparks;
  kit.anyDirectionToRef(offset);
  spec.position.copyFrom(at);
  offset.scaleAndAddToRef(size * 0.25, spec.position);
  offset.scaleInPlace(rng.range(0.5, 4)).addInPlace(speed);
  spec.velocity.copyFrom(offset);
  spec.drift.setAll(0);
  spec.drag = 1.4;
  spec.life = rng.range(0.35, 0.95);
  spec.width = size * rng.range(0.02, 0.07);
  spec.heat = 1;
  spec.curl = 0.02;
  spec.tint.copyFrom(color);
  spec.tintShare = 1;
  sparks.emit(birth);
  if (rng.next() > 0.14) return;
  const glow = glows.spec;
  glow.kind = GlowKind.Soft;
  glow.position.copyFrom(at);
  speed.scaleToRef(0.9, glow.drift);
  glow.life = 0.3;
  glow.startSize = size * 0.8;
  glow.endSize = size * 1.8;
  glow.fade = 1.2;
  glow.heatShare = 0;
  setScaled(glow.tint, color, 0.7 * intensity);
  glows.emit(birth);
}

const PLASMA = new Color3(0.3, 0.75, 1);
const FIRE_LIGHT = new Color3(1, 0.5, 0.18);
const here = new Vector3();
const speed = new Vector3();
const slower = new Vector3();
const at = new Vector3();
const offset = new Vector3();
