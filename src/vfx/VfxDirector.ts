import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Material } from '@babylonjs/core/Materials/material';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import type { Telegraph, TelegraphShape } from '@/contracts/telegraph';
import { STEP_SECONDS } from '@/core/FixedLoop';
import type { Entity } from '@/gameplay/Entity';
import { rotateToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import { AfterImages } from './AfterImages';
import { Beams } from './Beams';
import type { Beam } from './Beams';
import { Distortion } from './Distortion';
import { EffectKit } from './EffectKit';
import { ELECTRIC, emitBolt, emitDischarge } from './electric';
import { EngineTrails } from './EngineTrail';
import type { EngineTrail, EngineTrailOptions } from './EngineTrail';
import { chainSeconds, emitBreakup, emitExplosion, fireSeconds } from './explosions';
import type { Flipbooks } from './flipbooks';
import { emitCrash, emitGraze, emitImpact, emitMuzzle, emitShieldImpact, hotPuff } from './impacts';
import type { Contact, Impact } from './impacts';
import { DANGER_LIGHTS, FACTION_COLORS, SHIELD_COLORS } from './palette';
import { PartEmitters } from './PartEmitters';
import type { PartEmitter, PartEmitterKind, PartEmitterOptions } from './PartEmitters';
import { chunks, flash, sparkFan, surfaceColor, WARM } from './recipes';
import type { QualityLevel, RenderPipeline } from './RenderPipeline';
import { RibbonWriter } from './Ribbons';
import { SceneDepth } from './SceneDepth';
import { Shields } from './Shields';
import { TelegraphView } from './TelegraphView';
import { EFFECT_GROUP, VfxFrame } from './VfxFrame';
import type { VfxLayer } from './VfxLayer';

export interface VfxDirectorOptions {
  camera: Camera;
  /** From `loadFlipbooks`. The director does not dispose them, so missions can share them. */
  flipbooks: Flipbooks;
  /** Needed for shock wave refraction, exposure flashes and the boost streaks. */
  pipeline?: RenderPipeline;
  quality?: QualityLevel;
  /** Camera shake, 0 to 1, with the direction in which the blow pushes. */
  shake?: (amount: number, direction?: Vector3) => void;
  /** Freezes the simulation for a moment: heavy hits and kills only. */
  hitStop?: (seconds: number) => void;
  /** Colour fringes, about 0 to 1. */
  aberration?: (amount: number) => void;
  /**
   * The moment a hull is torn apart: at once for small ships, after a chain of explosions for
   * large ones (see `chainSeconds`). Hide the model here.
   */
  onHullBurst?: (entityId: number) => void;
  /** Meshes that smoke fades against. By default everything that writes depth. */
  isSolid?: (mesh: AbstractMesh) => boolean;
}

/** What the pilot feels of a moment, each about 0 to 1. */
export interface Jolt {
  shake?: number;
  aberration?: number;
  /** Overexposure: 0.2 is a strong flash. */
  exposure?: number;
  /** Smears the rim of the picture outwards. */
  rush?: number;
  direction?: Vector3;
}

/** Things to do later, in simulation time. */
interface Task {
  at: number;
  run: () => void;
}

/**
 * A heavy attack whose warning has just run out. The simulation tells in the same moment with a
 * beam or a blast what it was made of; until then nothing is drawn.
 */
interface Landing {
  shape: TelegraphShape;
  ownerId: number;
  birth: number;
}

/** Missiles whose explosion has to be shown wherever they end. */
interface MissileTrack {
  wasActive: boolean;
  faction: 'player' | 'alien' | 'neutral';
  readonly position: Vector3;
  readonly velocity: Vector3;
  blastRadius: number;
  /** Portals it has flown through so far. */
  hops: number;
}

/** Drawing twice covers materials that only become ready during the first draw. */
const WARM_FRAMES = 2;

/** Strength of flashes that is left when the player wants fewer of them. */
const CALM_GLARE = 0.3;

const DENSITY: Readonly<Record<QualityLevel, number>> = { low: 0.45, medium: 0.75, high: 1 };

/**
 * Draws everything that flashes, burns, sparks and warns. It listens to the events of a `World`
 * and reads its state, and never changes it. Call `update` once per frame after the views and
 * the camera have been placed.
 */
export class VfxDirector {
  readonly frame: VfxFrame;
  /** Building blocks for effects that live outside of this class, see `addLayer`. */
  readonly kit: EffectKit;
  readonly depth: SceneDepth | null;
  private readonly distortion: Distortion | null;
  private readonly beams: Beams;
  readonly shields: Shields;
  private readonly layers: VfxLayer[] = [];
  private readonly landings: Landing[] = [];
  private readonly telegraphs: TelegraphView;
  private readonly trails: EngineTrails;
  private readonly emitters: PartEmitters;
  private readonly ghosts = new Map<number, AfterImages>();
  private ghostMaterial: ShaderMaterial | null = null;
  private readonly vapours: {
    node: TransformNode;
    writer: RibbonWriter;
    strength: () => number;
  }[] = [];
  private readonly missiles = new Map<number, MissileTrack>();
  private readonly tasks: Task[] = [];
  private readonly unsubscribe: (() => void)[];
  private lastTime = 0;
  /** Frames left in which everything is drawn once to have its shaders compiled. */
  private warmFrames = WARM_FRAMES;

  constructor(
    private readonly world: World,
    private readonly scene: Scene,
    private readonly options: VfxDirectorOptions,
  ) {
    const { camera, quality = 'high', pipeline } = options;
    this.depth = quality === 'low' ? null : new SceneDepth(scene, camera, options.isSolid);
    this.frame = new VfxFrame(scene, this.depth);
    this.distortion = pipeline && quality !== 'low' ? new Distortion(this.frame, camera) : null;
    if (pipeline) pipeline.distortion = this.distortion;
    this.kit = new EffectKit(
      this.frame,
      this.distortion,
      options.flipbooks,
      this.depth,
      quality === 'high' ? camera : null,
    );
    this.kit.density = DENSITY[quality];
    this.beams = new Beams(this.frame);
    this.shields = new Shields(this.frame);
    this.telegraphs = new TelegraphView(this.frame);
    this.trails = new EngineTrails(this.frame, this.kit.ribbons, this.distortion);
    this.emitters = new PartEmitters(this.kit);
    // Effects are drawn over the finished scene and still have to be hidden by it.
    scene.setRenderingAutoClearDepthStencil(EFFECT_GROUP, false, false, false);
    this.lastTime = world.time;
    this.frame.now = world.time;
    this.unsubscribe = this.subscribe();
    this.warmUp();
  }

  /** For players who asked for fewer flashes: everything still burns, but it blinds nobody. */
  set isCalm(value: boolean) {
    this.frame.glare = value ? CALM_GLARE : 1;
    if (this.options.pipeline) this.options.pipeline.isCalm = value;
  }

  /** Particles the graphics card works on at the moment. */
  get particleCount(): number {
    return this.kit.particleCount;
  }

  /** Simulation time at which new effects start. */
  get birth(): number {
    // The picture shows the time between the last two steps: anything later would appear late.
    return this.world.time - STEP_SECONDS;
  }

  /** `blend` is the value returned by `FixedLoop.advance`. */
  update(blend: number): void {
    const now = this.world.time - STEP_SECONDS * (1 - blend);
    const dt = Math.max(0, now - this.lastTime);
    this.lastTime = now;
    this.frame.update(this.options.camera, now, dt);
    this.runTasks(now);
    this.trackMissiles(dt);
    this.settleLandings();
    this.distortion?.beginHaze();
    this.shields.begin();
    for (const layer of this.layers) layer.update(blend, dt);
    this.beams.update();
    for (const beam of this.beams.active) {
      if (!beam.isActive) continue;
      this.distortion?.addHaze(beam.origin, beam.direction, beam.length, beam.radius * 3, 0.35);
    }
    this.shields.update(blend);
    this.telegraphs.update(dt);
    if (this.distortion) {
      const wanted = this.telegraphs.isActive ? 0.08 : 1;
      this.distortion.strength += (wanted - this.distortion.strength) * (1 - Math.exp(-dt / 0.05));
    }
    this.trails.update(dt);
    this.emitters.update(dt);
    for (const ghost of this.ghosts.values()) ghost.update();
    for (const vapour of this.vapours) {
      const position = vapour.node.getAbsolutePosition();
      const strength = vapour.strength();
      vapour.writer.update(now, position, 0.05, 5, 0.75, VAPOUR, strength * 0.5);
    }
    this.kit.lights.update();
    this.kit.flush();
    if (this.warmFrames > 0) this.keepWarm();
    this.distortion?.flush();
  }

  /** True once every shader is compiled. Show the first picture of a mission after that. */
  get isReady(): boolean {
    return this.warmFrames === 0;
  }

  /** Runs a group of effects inside of every frame. The director disposes it. */
  addLayer(layer: VfxLayer): void {
    this.layers.push(layer);
    this.warmFrames = WARM_FRAMES;
    layer.warmUp();
  }

  /** The hull of a dead entity goes away now. Only for layers that drew its death themselves. */
  burstHull(entityId: number): void {
    this.options.onHullBurst?.(entityId);
  }

  /** Flame and band for an engine nozzle. */
  createEngineTrail(node: TransformNode, options?: EngineTrailOptions): EngineTrail {
    return this.trails.create(node, options);
  }

  /** Steady sparks, arcs, smoke, fire or leaking plasma for a damaged part. */
  createPartEmitter(
    node: TransformNode,
    kind: PartEmitterKind,
    options?: PartEmitterOptions,
  ): PartEmitter {
    return this.emitters.create(node, kind, options);
  }

  /** Thin vapour line behind a wing tip. `strength` (0 to 1) is read every frame. */
  createWingVapour(node: TransformNode, strength: () => number): () => void {
    const vapour = { node, writer: new RibbonWriter(this.kit.ribbons), strength };
    this.vapours.push(vapour);
    return () => {
      const index = this.vapours.indexOf(vapour);
      if (index >= 0) this.vapours.splice(index, 1);
    };
  }

  /** Gives an entity after-images when it dodges. The model must be complete under `root`. */
  addGhosts(entityId: number, root: TransformNode, color: Color3 = SHIELD_COLORS.player): void {
    this.ghosts.get(entityId)?.dispose();
    this.ghostMaterial ??= AfterImages.createMaterial(this.frame);
    this.ghosts.set(entityId, new AfterImages(this.frame, root, this.ghostMaterial, color));
  }

  /** A heavy laser with haze and light. Move the returned beam while it sweeps. */
  fireBeam(
    origin: Vector3,
    direction: Vector3,
    length: number,
    radius: number,
    color: Color3,
    seconds: number,
  ): Beam {
    return this.beams.fire(this.birth, origin, direction, length, radius, color, seconds);
  }

  /** An explosion that belongs to no entity: mines, scripted events, set pieces. */
  explodeAt(
    position: Vector3,
    size: number,
    velocity: Vector3 = REST,
    surface: GameEvents['explosion']['surface'] = 'metal',
  ): void {
    this.burst(position.clone(), velocity.clone(), size, surface);
  }

  /**
   * Leaves an opaque material out of the depth map that smoke and warnings read. Needed for
   * shaders that place their vertices themselves, because the depth map would draw them wrong.
   */
  excludeFromDepth(material: Material): void {
    this.depth?.hide(material);
  }

  /** Forgets everything on screen, for cuts and mission starts. */
  clear(): void {
    this.kit.clear();
    this.beams.clear();
    this.shields.clear();
    this.telegraphs.clear();
    this.tasks.length = 0;
    this.landings.length = 0;
    this.missiles.clear();
  }

  /** Colour of the warnings of heavy attacks, from the settings. */
  setDangerColour(name: keyof typeof DANGER_LIGHTS): void {
    this.telegraphs.setColour(DANGER_LIGHTS[name]);
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
    const { pipeline } = this.options;
    if (pipeline?.distortion === this.distortion) pipeline.distortion = null;
    for (const ghost of this.ghosts.values()) ghost.dispose();
    this.ghosts.clear();
    this.vapours.length = 0;
    for (const layer of this.layers) layer.dispose();
    this.layers.length = 0;
    this.emitters.dispose();
    this.trails.dispose();
    this.telegraphs.dispose();
    this.shields.dispose();
    this.beams.dispose();
    this.kit.dispose();
    this.distortion?.dispose();
    this.frame.dispose();
    this.depth?.dispose();
  }

  private warmUp(): void {
    this.kit.warmUp();
    this.distortion?.warmUp();
    this.beams.warmUp();
    this.shields.warmUp();
    this.telegraphs.warmUp();
    this.trails.warmUp();
    for (const layer of this.layers) layer.warmUp();
  }

  private keepWarm(): void {
    this.warmUp();
    if (!this.scene.isReady(false)) return;
    this.warmFrames--;
    if (this.warmFrames > 0) return;
    this.kit.coolDown();
    this.distortion?.coolDown();
  }

  private subscribe(): (() => void)[] {
    const { events } = this.world;
    return [
      events.on('hit', (event) => {
        this.onHit(event);
      }),
      events.on('shotFired', (event) => {
        const shooter = this.world.entity(event.shooterId);
        emitMuzzle(
          this.kit,
          this.birth,
          event.weapon,
          event.faction,
          event.position,
          event.direction,
          shooter?.velocity ?? REST,
        );
        if (event.weapon === 'riftLance' && event.faction === 'player') {
          this.options.shake?.(0.2, event.direction.scale(-0.6));
        }
      }),
      events.on('explosion', (event) => {
        this.onExplosion(event);
      }),
      events.on('obstacleDestroyed', ({ position, radius, surface }) => {
        emitBreakup(this.kit, this.birth, position, radius, surface);
        this.feelBlast(position, radius * 0.8, 0.5);
      }),
      events.on('collision', (event) => {
        this.onCollision(event);
      }),
      events.on('partChanged', (event) => {
        this.onPartChanged(event);
      }),
      events.on('shieldChanged', (event) => {
        const { entityId, isUp, position } = event;
        const entity = this.world.entity(entityId);
        if (!entity || this.layers.some((layer) => layer.onShield?.(event))) return;
        const color = SHIELD_COLORS[entity.faction];
        if (isUp) this.shields.raise(this.birth, entity, color);
        else this.onShieldDown(entity, position, color);
      }),
      events.on('dodged', ({ entityId, direction }) => {
        this.onDodge(entityId, direction);
      }),
      events.on('boostChanged', ({ entityId, isOn }) => {
        this.onBoost(entityId, isOn);
      }),
      events.on('beamFired', (event) => {
        this.onBeam(event);
      }),
      events.on('blast', (event) => {
        this.onBlast(event);
      }),
      events.on('telegraphStarted', ({ telegraph }) => {
        this.telegraphs.start(telegraph);
      }),
      events.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
        this.telegraphs.end(telegraph, wasCancelled);
        const isShown = this.layers.some((layer) => !wasCancelled && layer.onLanding?.(telegraph));
        if (!wasCancelled && !isShown) this.onLanding(telegraph);
      }),
    ];
  }

  private onHit(event: GameEvents['hit']): void {
    const target = this.world.entity(event.targetId);
    const drift = target?.velocity ?? REST;
    impact.birth = this.birth;
    impact.position = event.position;
    impact.normal = event.normal;
    impact.direction = event.direction;
    impact.drift = drift;
    impact.surface = event.surface;
    impact.damage = event.damage;
    impact.faction = event.faction;
    impact.severity = event.severity;
    // The collision event of the same moment already shows the crash.
    const isShown = this.layers.some((layer) => layer.onHit?.(event));
    if (event.damage !== 'collision' && !isShown) {
      if (event.surface === 'shield' && target) {
        const color = SHIELD_COLORS[event.faction];
        this.shields.hit(
          this.birth,
          target,
          event.position,
          color,
          0.55 + 1.1 * Math.sqrt(event.severity),
        );
        emitShieldImpact(this.kit, impact, color);
      } else emitImpact(this.kit, impact);
    }
    const { severity, direction } = event;
    if (target && target === this.world.player) {
      this.options.shake?.(0.12 + 0.75 * severity, direction);
      if (severity > 0.25) {
        this.options.aberration?.(0.25 + 0.7 * severity);
        this.options.hitStop?.(0.03 + 0.02 * severity);
      }
    } else if (severity > 0.45 && this.nearness(event.position, 160) > 0) {
      this.options.hitStop?.(0.03);
      this.options.shake?.(0.22 * this.nearness(event.position, 220));
    }
  }

  private onExplosion(event: GameEvents['explosion']): void {
    if (this.layers.some((layer) => layer.onExplosion?.(event))) return;
    const { entityId, position, velocity, size, surface } = event;
    const wait = chainSeconds(size);
    if (wait === 0) {
      this.options.onHullBurst?.(entityId);
      this.burst(position, velocity, size, surface);
      return;
    }
    // Large hulls burn from place to place, faster and faster, before they are torn apart.
    const entity = this.world.entity(entityId);
    const spots = entity ? hullSpots(entity) : [REST];
    const { rng } = this.kit;
    const start = this.world.time;
    const pops = Math.round(4 + wait * 5.5);
    for (let i = 0; i < pops; i++) {
      const x = (i + rng.next() * 0.6) / pops;
      const spot = rng.pick(spots).add(this.kit.anyDirectionToRef(scratch).scale(size * 0.1));
      const popSize = size * rng.range(0.09, 0.19) * (0.7 + 0.8 * x);
      this.schedule(start + wait * x ** 0.72, () => {
        const age = this.world.time - start;
        const at = position.add(velocity.scale(age)).addInPlace(spot);
        this.pop(at, velocity, popSize, surface);
      });
    }
    this.schedule(start + wait, () => {
      this.options.onHullBurst?.(entityId);
      this.burst(position.add(velocity.scale(wait)), velocity, size, surface);
    });
  }

  /** One of the small explosions that run along a dying hull. */
  private pop(
    position: Vector3,
    velocity: Vector3,
    size: number,
    surface: GameEvents['explosion']['surface'],
  ): void {
    emitExplosion(this.kit, {
      birth: this.birth,
      position,
      velocity,
      size,
      surface,
      richness: 0.45,
    });
    this.feelBlast(position, size * 1.6, 0.35);
  }

  /** The main explosion, with everything that the player feels of it. */
  private burst(
    position: Vector3,
    velocity: Vector3,
    size: number,
    surface: GameEvents['explosion']['surface'],
  ): void {
    const { birth } = this;
    emitExplosion(this.kit, { birth, position, velocity, size, surface });
    if (size >= 30) {
      // The reactor goes a moment after the hull: a second, wider wave.
      this.schedule(this.world.time + 0.16 * fireSeconds(size), () => {
        this.distortion?.shock(
          this.birth,
          position,
          velocity,
          size,
          size * 11,
          fireSeconds(size) * 0.7,
          0.65,
          0.06,
        );
        this.options.pipeline?.pulseExposure(0.12 * this.nearness(position, size * 30));
      });
    }
    this.feelBlast(position, size, 1);
    const near = this.nearness(position, 90 + size * 14);
    if (near > 0.15) this.options.hitStop?.(0.03 + 0.02 * Math.min(1, size / 40));
  }

  /** Shake, colour fringes and glare of an explosion, by its size and distance. */
  feelBlast(position: Vector3, size: number, strength: number): void {
    const near = this.nearness(position, 60 + size * 16) * strength;
    if (near <= 0.01) return;
    this.frame.eye.subtractToRef(position, scratch).normalize();
    this.options.shake?.(Math.min(1, near * (0.3 + 0.075 * Math.sqrt(size))), scratch);
    this.options.aberration?.(near * 0.6);
    this.options.pipeline?.pulseExposure(near * 0.14);
  }

  /** For moments that hurt nobody: a jump through space, a machine that starts. */
  jolt({ shake = 0, aberration = 0, exposure = 0, rush = 0, direction }: Jolt): void {
    if (shake > 0) this.options.shake?.(shake, direction);
    if (aberration > 0) this.options.aberration?.(aberration);
    if (exposure > 0) this.options.pipeline?.pulseExposure(exposure);
    if (rush > 0) this.options.pipeline?.pulseRush(rush);
  }

  private onCollision(event: GameEvents['collision']): void {
    const entity = this.world.entity(event.entityId);
    contact.birth = this.birth;
    contact.position = event.position;
    contact.normal = event.normal;
    contact.velocity = entity?.velocity ?? REST;
    contact.surface = event.surface;
    contact.impactSpeed = event.impactSpeed;
    if (event.isGraze) emitGraze(this.kit, contact);
    else emitCrash(this.kit, contact);
    if (entity !== this.world.player) return;
    if (event.isGraze) {
      this.options.shake?.(0.07, event.normal);
      return;
    }
    const force = Math.min(1, event.impactSpeed / 110);
    this.options.shake?.(0.25 + 0.75 * force, event.normal);
    this.options.aberration?.(0.9 * force);
    if (force > 0.3) this.options.hitStop?.(0.03 + 0.02 * force);
  }

  private onPartChanged(event: GameEvents['partChanged']): void {
    const { entityId, position, previous, state } = event;
    if (state <= previous) return;
    const entity = this.world.entity(entityId);
    const drift = entity?.velocity ?? REST;
    const { birth, kit } = this;
    if (entity?.surface === 'flesh') return;
    if (state !== PartState.Broken) {
      sparkFan(kit, birth, position, drift, {
        count: state === PartState.Critical ? 44 : 18,
        direction: UP,
        spread: 40,
        slowest: 3,
        fastest: 46,
        shortest: 0.2,
        longest: 0.85,
        width: 0.04,
        drag: 2,
        scatter: 0.5,
      });
      return;
    }
    const size = entity ? Math.min(6, Math.max(1.4, entity.boundingRadius * 0.24)) : 1.6;
    emitExplosion(kit, {
      birth,
      position,
      velocity: drift,
      size,
      surface: 'metal',
      richness: 0.5,
    });
    chunks(kit, birth, position, drift, {
      kind: 0,
      count: 9,
      direction: UP,
      spread: 40,
      speed: 20 + size * 4,
      size: 0.26 * size,
      life: 2.6,
      tint: surfaceColor('metal'),
      heat: 0.95,
      trails: 3,
    });
    if (entity === this.world.player) {
      this.options.shake?.(0.6);
      this.options.aberration?.(0.8);
      this.options.hitStop?.(0.045);
    }
  }

  private onShieldDown(entity: Entity, position: Vector3, color: Color3): void {
    const { birth, kit } = this;
    this.shields.collapse(birth, entity, color);
    const radius = entity.boundingRadius;
    sparkFan(kit, birth, entity.position, entity.velocity, {
      count: 70,
      direction: UP,
      spread: 40,
      slowest: radius * 0.6,
      fastest: radius * 4 + 14,
      shortest: 0.25,
      longest: 0.8,
      width: 0.035 * Math.sqrt(radius / 4),
      drag: 2.6,
      tint: color,
      tintShare: 1,
      scatter: radius * 0.8,
    });
    flash(kit, birth, position, entity.velocity, radius * 1.1, color, 5, 0.1);
    kit.lights.flash(birth, position, entity.velocity, color, 30 * radius * radius, 0.3);
    if (entity !== this.world.player) return;
    this.options.shake?.(0.4);
    this.options.aberration?.(0.7);
  }

  private onDodge(entityId: number, direction: Vector3): void {
    const entity = this.world.entity(entityId);
    if (!entity) return;
    direction.scaleToRef(-Vector3.Dot(entity.velocity, direction), scratch);
    this.ghosts.get(entityId)?.start(0.24, scratch.addInPlace(entity.velocity));
    direction.scaleToRef(-1, scratch);
    // Side thrusters: a puff of cold gas and a few sparks away from the dodge.
    scratch.scaleToRef(entity.boundingRadius * 0.35, at).addInPlace(entity.position);
    sparkFan(this.kit, this.birth, at, entity.velocity, {
      count: 26,
      direction: scratch,
      spread: 0.45,
      slowest: 8,
      fastest: 46,
      shortest: 0.12,
      longest: 0.4,
      width: 0.035,
      drag: 3.5,
      tint: SHIELD_COLORS[entity.faction],
      tintShare: 1,
      scatter: 1.6,
    });
  }

  private onBoost(entityId: number, isOn: boolean): void {
    const isPlayer = this.world.player?.id === entityId;
    if (isPlayer) this.options.pipeline?.setRush(isOn ? 0.3 : 0);
    if (!isOn) return;
    const entity = this.world.entity(entityId);
    if (!entity) return;
    const { kit, birth } = this;
    rotateToRef(BACK, entity.rotation, scratch);
    scratch.scaleToRef(entity.boundingRadius * 0.85, at).addInPlace(entity.position);
    const color = FACTION_COLORS[entity.faction];
    flash(kit, birth, at, entity.velocity, entity.boundingRadius * 0.85, color, 4, 0.12);
    kit.lights.flash(birth, at, entity.velocity, color, 900, 0.35);
    kit.distortion?.shock(birth, at, entity.velocity, 1, entity.boundingRadius * 3.2, 0.4, 0.8);
    sparkFan(kit, birth, at, entity.velocity, {
      count: 40,
      direction: scratch,
      spread: 0.5,
      slowest: 14,
      fastest: 90,
      shortest: 0.15,
      longest: 0.5,
      width: 0.035,
      drag: 3,
      tint: color,
      tintShare: 1,
      scatter: 1.2,
    });
    if (!isPlayer) return;
    this.options.pipeline?.pulseRush(1);
    this.options.shake?.(0.35);
    this.options.aberration?.(0.35);
  }

  private onLanding({ shape, ownerId }: Telegraph): void {
    this.landings.push({ shape, ownerId, birth: this.birth });
  }

  /** Attacks that no beam or blast has claimed: charges, cones, and whatever has no event. */
  private settleLandings(): void {
    for (const { shape, ownerId } of this.landings) this.onHeavyAttack(shape, ownerId);
    this.landings.length = 0;
  }

  /** Finds the warning that ended at this place a moment ago. */
  private takeLanding(kind: 'beam' | 'sphere', place: Vector3): Landing | null {
    const index = this.landings.findIndex(({ shape }) => {
      if (shape.kind === 'beam' && kind === 'beam') return isAt(shape.origin, place);
      return shape.kind === 'sphere' && kind === 'sphere' && isAt(shape.center, place);
    });
    return this.landings.splice(index, index < 0 ? 0 : 1)[0] ?? null;
  }

  private onBeam(event: GameEvents['beamFired']): void {
    const { ownerId, damage, origin, end, radius, seconds } = event;
    this.takeLanding('beam', origin);
    if (this.layers.some((layer) => layer.onBeam?.(event))) return;
    const direction = end.subtract(origin);
    const length = direction.length();
    if (length < 0.5) return;
    direction.scaleInPlace(1 / length);
    const { kit, birth } = this;
    const isHeavy = seconds >= 0.2;
    if (damage === 'electric') {
      emitBolt(kit, birth, origin, end, radius, seconds);
      if (isHeavy) this.feelBeam(origin, direction, length, radius);
      return;
    }
    const owner = this.world.entity(ownerId);
    const color = ownerId === 0 ? LIGHTHOUSE : owner?.surface === 'crystal' ? PRISM : BEAM;
    this.fireBeam(origin, direction, length, radius, color, seconds);
    if (!isHeavy) return;
    // Crystals already flare where a beam bends on them.
    const glare = color === BEAM ? 5 : 3;
    flash(kit, birth, origin, owner?.velocity ?? REST, radius * glare, color, 9, 0.22);
    kit.lights.flash(birth, origin, REST, color, 600 * radius * radius, 0.6);
    this.feelBeam(origin, direction, length, radius);
  }

  private onBlast({ position, radius, damage }: GameEvents['blast']): void {
    const landing = this.takeLanding('sphere', position);
    if (damage === 'electric') {
      emitDischarge(this.kit, this.birth, position, radius, REST, ELECTRIC);
      this.feelBlast(position, radius * 0.35, 0.8);
      return;
    }
    if (landing) this.onHeavyAttack(landing.shape, landing.ownerId);
  }

  /** What lands when a red warning runs out. */
  private onHeavyAttack(shape: TelegraphShape, ownerId: number): void {
    const { kit, birth } = this;
    const owner = this.world.entity(ownerId);
    const color = FACTION_COLORS[owner?.faction ?? 'alien'];
    if (shape.kind === 'beam') {
      const { origin, direction, length, radius } = shape;
      this.fireBeam(origin, direction, length, radius, BEAM, 0.42);
      flash(kit, birth, origin, owner?.velocity ?? REST, radius * 5, BEAM, 9, 0.22);
      kit.lights.flash(birth, origin, REST, BEAM, 600 * radius * radius, 0.6);
      this.feelBeam(origin, direction, length, radius);
      return;
    }
    if (shape.kind === 'sphere') {
      // The fire fills the announced volume and no more than that.
      const size = shape.radius / 2.1;
      emitExplosion(kit, {
        birth,
        position: shape.center,
        velocity: REST,
        size,
        surface: 'metal',
        richness: 0.7,
        isExact: true,
      });
      this.feelBlast(shape.center, size * 1.4, 0.9);
      return;
    }
    if (shape.kind === 'cone') {
      const { origin, direction, length, halfAngle } = shape;
      flash(kit, birth, origin, REST, length * 0.08 + 4, color, 9, 0.16);
      kit.lights.flash(birth, origin, REST, color, 9000, 0.4);
      sparkFan(kit, birth, origin, REST, {
        count: 260,
        direction,
        spread: Math.tan(halfAngle),
        slowest: length * 0.9,
        fastest: length * 4.2,
        shortest: 0.3,
        longest: 0.6,
        width: 0.16,
        drag: 2.4,
        tint: color,
        tintShare: 0.85,
        heat: 1,
        scatter: 1.5,
      });
      for (let i = 1; i <= 6; i++) {
        direction.scaleToRef(length * (i / 7), at).addInPlace(origin);
        hotPuff(kit, birth + i * 0.03, at, REST, direction, 1.5 + length * 0.012 * i, 0.45);
      }
      return;
    }
    // A charge: the hull itself is the weapon, the air in the corridor is torn along with it.
    const { origin, direction, length, radius } = shape;
    direction.scaleToRef(length * 0.5, at).addInPlace(origin);
    sparkFan(kit, birth, origin, REST, {
      count: 120,
      direction,
      spread: 0.05,
      slowest: length * 0.8,
      fastest: length * 2.6,
      shortest: 0.35,
      longest: 0.8,
      width: 0.09,
      drag: 1.6,
      tint: color,
      tintShare: 1,
      scatter: radius,
    });
  }

  /** Shake of a heavy beam that passes close to the camera. */
  feelBeam(origin: Vector3, direction: Vector3, length: number, radius: number): void {
    this.frame.eye.subtractToRef(origin, scratch);
    const along = Math.min(length, Math.max(0, Vector3.Dot(scratch, direction)));
    direction.scaleToRef(along, at).addInPlace(origin);
    const near = this.nearness(at, radius * 6 + 40);
    if (near <= 0.01) return;
    this.options.shake?.(0.5 * near);
    this.options.aberration?.(0.6 * near);
  }

  /** 1 at the camera, 0 at `reach` metres and beyond. */
  private nearness(position: Vector3, reach: number): number {
    const share = 1 - Vector3.Distance(position, this.frame.eye) / reach;
    return share <= 0 ? 0 : share;
  }

  /** Runs something this many seconds of simulation time from now. For layers. */
  later(seconds: number, run: () => void): void {
    this.schedule(this.world.time + seconds, run);
  }

  private schedule(at: number, run: () => void): void {
    this.tasks.push({ at, run });
  }

  private runTasks(now: number): void {
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      const task = this.tasks[i];
      if (!task || task.at > now) continue;
      this.tasks.splice(i, 1);
      task.run();
    }
  }

  /** Smoke and flame behind missiles, and an explosion wherever one ends. */
  private trackMissiles(dt: number): void {
    const { pool } = this.world.projectiles;
    for (let i = 0; i < pool.length; i++) {
      const shot = pool[i];
      if (!shot) continue;
      const isMissile = shot.isActive && shot.weapon.blastRadius > 0;
      const track = this.missiles.get(i);
      if (!isMissile && !track?.wasActive) continue;
      if (!isMissile) {
        if (track) this.endMissile(track);
        continue;
      }
      const current = track ?? {
        wasActive: false,
        faction: shot.faction,
        position: shot.position.clone(),
        velocity: shot.velocity.clone(),
        blastRadius: 0,
        hops: shot.hops,
      };
      if (!track) this.missiles.set(i, current);
      // A slot that was taken again within one frame belongs to another missile.
      if (current.wasActive && shot.age <= dt) this.endMissile(current);
      // Out of a portal the smoke starts anew: it must not hang between the two mouths.
      if (!current.wasActive || current.hops !== shot.hops) {
        current.position.copyFrom(shot.previousPosition);
        current.hops = shot.hops;
      }
      if (dt > 0) this.missileTrail(current.position, shot.position, shot.velocity, dt);
      current.wasActive = true;
      current.faction = shot.faction;
      current.blastRadius = shot.weapon.blastRadius;
      current.position.copyFrom(shot.position);
      current.velocity.copyFrom(shot.velocity);
    }
  }

  private endMissile(track: MissileTrack): void {
    track.wasActive = false;
    const size = Math.max(1.5, track.blastRadius / 4.6);
    emitExplosion(this.kit, {
      birth: this.birth,
      position: track.position,
      velocity: track.velocity.scaleToRef(0.06, scratch),
      size,
      surface: 'metal',
      richness: 0.62,
    });
    this.feelBlast(track.position, size * 1.4, 0.8);
  }

  private missileTrail(from: Vector3, to: Vector3, velocity: Vector3, dt: number): void {
    const { rng, puffs, frame } = this.kit;
    const { spec } = puffs;
    const length = Vector3.Distance(from, to);
    const count = Math.min(6, Math.max(1, Math.round(length / 1.9)));
    for (let i = 0; i < count; i++) {
      const back = (i + rng.next()) / count;
      Vector3.LerpToRef(to, from, back, spec.position);
      velocity.scaleToRef(0.05, spec.velocity);
      spec.velocity.addInPlace(this.kit.anyDirectionToRef(scratch).scaleInPlace(1.4));
      spec.layer = 2;
      spec.from = rng.range(0.1, 0.3);
      spec.to = 0.95;
      spec.drift.setAll(0);
      spec.drag = 2;
      spec.life = rng.range(0.45, 0.85);
      spec.startSize = 1.1;
      spec.endSize = rng.range(1.5, 2.3);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.8, 0.8);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.2, 0.2, 0.22);
      spec.opacity = 0.24;
      spec.heat = 0;
      spec.power = 0;
      spec.erosion = 1;
      puffs.emit(frame.now - back * dt);
    }
    this.kit.lights.flash(frame.now, to, velocity, WARM, 60, 0.05, 0.4);
  }
}

/** Places along the collision volumes of a hull, relative to its middle, in world directions. */
function hullSpots(entity: Entity): Vector3[] {
  const spots: Vector3[] = [];
  for (const shape of entity.shapes) {
    if (shape.kind === 'capsule') {
      for (const x of [0.1, 0.5, 0.9]) spots.push(Vector3.Lerp(shape.from, shape.to, x));
    } else spots.push(shape.center.clone());
  }
  if (spots.length === 0) spots.push(Vector3.Zero());
  for (const spot of spots) rotateToRef(spot, entity.rotation, spot);
  return spots;
}

const UP = new Vector3(0, 1, 0);
const BACK = new Vector3(0, 0, -1);
const REST = new Vector3();
const VAPOUR = SHIELD_COLORS.neutral.scale(0.4).add(surfaceColor('ice').scale(0.6));
/** Heavy enemy lasers: hot magenta, far enough from the red of the warnings. */
const BEAM = FACTION_COLORS.alien;
/** Light that was gathered in crystal: nearly white, with a breath of violet. */
const PRISM = new Color3(0.72, 0.56, 1);
/** The lamp of the lighthouse at full power. */
const LIGHTHOUSE = new Color3(1, 0.8, 0.46);
/** Metres within which a blast belongs to a warning. */
const SAME_PLACE = 2;
const isAt = (a: Vector3, b: Vector3): boolean =>
  Vector3.DistanceSquared(a, b) < SAME_PLACE * SAME_PLACE;
const scratch = new Vector3();
const at = new Vector3();
const impact: Impact = {
  birth: 0,
  position: REST,
  normal: UP,
  direction: UP,
  drift: REST,
  surface: 'metal',
  damage: 'kinetic',
  faction: 'neutral',
  severity: 0,
};
const contact: Contact = {
  birth: 0,
  position: REST,
  normal: UP,
  velocity: REST,
  surface: 'metal',
  impactSpeed: 0,
};
