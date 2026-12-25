import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { AdriftShip } from '@/gameplay/AdriftShip';
import { CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { Echo } from '@/gameplay/enemies/Echo';
import type { Entity } from '@/gameplay/Entity';
import { AccretionStream } from '@/gameplay/hazards/AccretionStream';
import { DriftingRock } from '@/gameplay/hazards/DriftingRock';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Well } from '@/gameplay/hazards/GravityField';
import { forwardToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import type { ModelInstance, ModelLibrary } from '@/view/ModelLibrary';
import { ELECTRIC } from '@/vfx/electric';
import { setScaled } from '@/vfx/recipes';
import type { VfxDirector } from '@/vfx/VfxDirector';
import type { VfxLayer } from '@/vfx/VfxLayer';
import type { GravityWell } from '@/world/gen/places/portal';
import { AccretionStormView } from '@/world/render/places/AccretionStormView';
import { GravityWellView } from '@/world/render/places/GravityWellView';
import type { SkyWindow } from '@/world/render/SkyWindow';
import type { SystemView } from '@/world/render/SystemView';

import { modelFor } from './looks';

/** Rocks from this radius on part the dust of the disc. */
const BLOCKER_RADIUS = 45;
/** Brightness of the dust and the sparks: bright enough to feel, dark enough for red lines. */
const STORM_LIGHT = 0.62;
/** Share of the storm that is still seen from a lee. */
const LEE_DENSITY = 0.42;
/** How solid an echo gets at best: it stays a thing of light. */
const ECHO_SOLIDITY = 0.55;
/** Metres behind the middle of an anchor that its ring reaches at most, seen from anywhere. */
const RING_DEPTH = 135;
/** The lens is a card this many core radii in front of its well, see `GravityWellView`. */
const LENS_LEAD = 2.5;
/** Strength at which a lens is drawn once, unseen, to have its shader compiled. */
const WARM_STRENGTH = 0.004;

/** One lens that can stand for any well of its size. */
interface Lens {
  view: GravityWellView;
  source: GravityWell;
  well: Well | null;
  /** The dark core as a solid thing, only for a well with a machine around it. */
  core: Mesh | null;
}

/**
 * Shows what chapter 10 adds to the simulation: gravity wells, the stream of the burning disc,
 * rocks that drift with it, lines to ships in tow, and the echoes of old bosses. Runs as a
 * layer of the effects director, which also disposes it.
 */
export class WellViews implements VfxLayer {
  /** 0 to 1: how hard the stream rushes past the ship. For sound and camera shake. */
  roar = 0;

  private readonly field: GravityField | null;
  private readonly stream: AccretionStream | null;
  private readonly storm: AccretionStormView | null = null;
  private readonly lenses: Lens[] = [];
  private readonly echoes = new Map<number, { echo: Echo; model: ModelInstance }>();
  private readonly window: SkyWindow | null;
  private readonly glow: Color3;
  private warmFrames = 12;
  private darkness: StandardMaterial | null = null;
  private readonly unsubscribe: (() => void)[];

  constructor(
    private readonly world: World,
    private readonly scene: Scene,
    private readonly system: SystemView,
    private readonly library: ModelLibrary,
    private readonly vfx: VfxDirector,
  ) {
    const { nebula, star } = system.description;
    this.glow = new Color3(...nebula.accent);
    this.glow.scaleInPlace(1 / Math.max(this.glow.r, this.glow.g, this.glow.b, 1e-3));
    this.field = world.hazards.find((hazard) => hazard instanceof GravityField) ?? null;
    this.window = this.field ? system.createWindow() : null;
    for (const well of this.field?.wells ?? []) this.addLens(well.reach);
    // A mission without wells at the start may still open some: be ready before the fight.
    if (this.field && this.lenses.length === 0) this.addLens(640);
    this.stream = world.hazards.find((hazard) => hazard instanceof AccretionStream) ?? null;
    if (this.stream) {
      const rocks = [...world.obstacles.all.values()].filter(
        ({ radius }) => radius > BLOCKER_RADIUS,
      );
      const { hot, cool } = star.disc ?? { hot: star.color, cool: star.color };
      const colors = { hot: new Color3(...hot), cool: new Color3(...cool) };
      this.storm = new AccretionStormView(scene, this.stream.disc, rocks, colors);
      this.storm.strength = STORM_LIGHT;
    }
    this.unsubscribe = [
      world.events.on('entitySpawned', ({ entityId }) => {
        const entity = world.entity(entityId);
        if (entity instanceof Echo) this.addEcho(entity);
      }),
      world.events.on('entityRemoved', ({ entityId }) => {
        this.echoes.get(entityId)?.model.dispose();
        this.echoes.delete(entityId);
      }),
    ];
    vfx.addLayer(this);
  }

  update(blend: number, dt: number): void {
    const ship = this.world.player?.position ?? Vector3.ZeroReadOnly;
    if (this.warmFrames > 0) this.warmFrames--;
    this.updateLenses(dt, ship);
    this.updateStorm(dt, ship);
    this.moveRocks(blend);
    for (const { echo, model } of this.echoes.values()) showEcho(echo, model, blend);
    this.drawLines(blend);
  }

  warmUp(): void {
    this.warmFrames = 12;
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    for (const { view, core } of this.lenses) {
      view.dispose();
      core?.dispose();
    }
    this.darkness?.dispose();
    for (const { model } of this.echoes.values()) model.dispose();
    this.echoes.clear();
    this.storm?.dispose();
  }

  // -------------------------------------------------------------------------------- wells

  private addLens(reach: number): Lens | null {
    if (!this.window) return null;
    const source: GravityWell = { position: new Vector3(0, 0, 4000), core: 30, reach, strength: 1 };
    const view = new GravityWellView(this.scene, source, this.window, this.glow);
    const lens: Lens = { view, source, well: null, core: null };
    this.lenses.push(lens);
    return lens;
  }

  private updateLenses(dt: number, ship: Vector3): void {
    const { field, lenses } = this;
    if (!field) return;
    for (const lens of lenses) if (lens.well && !field.wells.includes(lens.well)) lens.well = null;
    for (const well of field.wells) {
      // A second pull at the same place has no core of its own to show.
      if (well.core < 5 || lenses.some((lens) => lens.well === well)) continue;
      const free =
        lenses.find((lens) => !lens.well && Math.abs(lens.source.reach - well.reach) < 1) ??
        this.addLens(well.reach);
      if (free) free.well = well;
    }
    for (const lens of lenses) {
      const { view, source, well } = lens;
      if (well) {
        source.position.copyFrom(well.position);
        source.core = well.core * (0.25 + 0.75 * well.openness);
        const isHeld = this.world.entities.some(
          (entity) => entity instanceof CrownAnchor && entity.well === well,
        );
        if (isHeld) this.standBehind(lens);
        else lens.core?.setEnabled(false);
      } else lens.core?.setEnabled(false);
      view.strength = well ? well.openness : this.warmFrames > 0 ? WARM_STRENGTH : 0;
      view.update(dt, ship);
    }
  }

  /**
   * The lens paints the bent sky over everything near its well, also over the ring of the anchor
   * that holds it. So it moves away along the line of sight until it stands behind the ring, and
   * grows as much as it moves: it looks the same. A black ball takes the place of the core, or the
   * far side of the ring would be seen through it.
   */
  private standBehind(lens: Lens): void {
    const { source } = lens;
    const { eye } = this.vfx.frame;
    lens.core ??= this.createCore();
    lens.core.setEnabled(true);
    lens.core.position.copyFrom(source.position);
    lens.core.scaling.setAll(source.core * 0.985);
    source.position.subtractToRef(eye, place);
    const far = Math.max(place.length(), 1);
    const near = 1 - (LENS_LEAD * source.core) / far;
    const back = Math.min(
      (RING_DEPTH + LENS_LEAD * source.core) / Math.max(near, 0.05),
      far + 2 * RING_DEPTH,
    );
    source.position.addInPlace(place.scaleInPlace(back / far));
    source.core *= (far + back) / far;
  }

  private createCore(): Mesh {
    if (!this.darkness) {
      this.darkness = new StandardMaterial('wellCore', this.scene);
      this.darkness.disableLighting = true;
      this.darkness.emissiveColor = Color3.Black();
    }
    const core = CreateSphere('wellCore', { diameter: 2, segments: 24 }, this.scene);
    core.material = this.darkness;
    core.isPickable = false;
    return core;
  }

  // --------------------------------------------------------------------------------- disc

  private updateStorm(dt: number, ship: Vector3): void {
    const { stream, storm } = this;
    if (!stream || !storm) return;
    const open = stream.density > 0.01 ? stream.exposure / stream.density : 1;
    storm.density = stream.density * (LEE_DENSITY + (1 - LEE_DENSITY) * open);
    if (this.warmFrames > 0) storm.density = Math.max(storm.density, 0.01);
    storm.update(dt, ship);
    this.system.setShelter(storm.shelter);
    this.roar = stream.exposure;
  }

  /** The view of the rocks is made for rocks that stand still: these are placed anew. */
  private moveRocks(blend: number): void {
    for (const hazard of this.world.hazards) {
      if (!(hazard instanceof DriftingRock) || !hazard.isMoving) continue;
      const { obstacle, previousPosition } = hazard;
      Vector3.LerpToRef(previousPosition, obstacle.position, blend, place);
      this.system.removeObstacle(obstacle.id);
      this.system.addObstacle({ ...obstacle, position: place });
    }
  }

  // ------------------------------------------------------------------------ lines and echoes

  /** An arc that hums between the ship and what it has in tow, or is about to. */
  private drawLines(blend: number): void {
    const { player } = this.world;
    if (!player?.isAlive) return;
    const { kit } = this.vfx;
    for (const entity of this.world.entities) {
      if (!(entity instanceof AdriftShip) || entity.hook <= 0.02) continue;
      const isFast = entity.state === 'towed';
      if (!isFast && entity.state !== 'falling') continue;
      const { spec } = kit.lightning;
      // From the tail of the ship, not out of its middle.
      placeOf(player, blend, spec.from);
      forwardToRef(player.rotation, tail).scaleInPlace(-6);
      spec.from.addInPlace(tail);
      placeOf(entity, blend, spec.to);
      // Reaches out to the hull while it is being made fast.
      if (!isFast) Vector3.LerpToRef(spec.from, spec.to, entity.hook, spec.to);
      spec.width = isFast ? 0.1 : 0.07;
      spec.wander = isFast ? 1.6 : 7;
      spec.arms = 0;
      spec.life = 0.05;
      setScaled(spec.tint, ELECTRIC, isFast ? 2.2 : 1.5);
      kit.lightning.emit(this.vfx.birth);
    }
  }

  private addEcho(echo: Echo): void {
    const name = modelFor(echo.memoryOf);
    if (!name || !this.library.isLoaded(name)) return;
    const model = this.library.create(name);
    this.echoes.set(echo.id, { echo, model });
    showEcho(echo, model, 1);
  }
}

/** Flakes of light in the shape of the old machine, never quite solid. */
function showEcho(echo: Echo, model: ModelInstance, blend: number): void {
  const { root } = model;
  placeOf(echo, blend, root.position);
  root.rotationQuaternion?.copyFrom(echo.rotation);
  for (const part of model.parts.values()) {
    part.setCloak(1 - echo.presence * ECHO_SOLIDITY);
    part.setStripGlow(1 + 3 * echo.presence);
  }
}

function placeOf(entity: Entity, blend: number, out: Vector3): Vector3 {
  return Vector3.LerpToRef(entity.previousPosition, entity.position, blend, out);
}

const place = new Vector3();
const tail = new Vector3();
