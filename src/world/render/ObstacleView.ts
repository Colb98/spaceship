import { Buffer } from '@babylonjs/core/Buffers/buffer';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import type { SurfaceKind } from '@/contracts/surfaces';
import { Rng } from '@/core/Rng';
import type { Obstacle } from '@/gameplay/ObstacleField';
import { OBSTACLE_VARIANTS } from '@/world/gen/limits';
import type { ObstacleMaterial, StarDescription, SystemDescription } from '@/world/gen/types';

import {
  FLASH_COUNT,
  OBSTACLE_DEPTH_FRAGMENT,
  OBSTACLE_FRAGMENT,
  OBSTACLE_VERTEX,
} from './glsl/obstacle';
import { makeStatic } from './quad';
import { createCrystal } from './shapes/crystalShapes';
import { createIceBlock, createRock } from './shapes/rockShapes';
import { CUT_STRIDE } from './shapes/ShapeMesh';
import type { ShapeLevels, ShapeMesh } from './shapes/ShapeMesh';
import { createWreck } from './shapes/wreckShapes';
import { sunShare } from './sunShare';
import type { ViewState } from './ViewState';

const LEVELS = 3;
/** Floats per instance: place, turn, look. */
const STRIDE = 12;
/** Radius in pixels above which each level of detail is used; the last one goes down to nothing. */
const LEVEL_PIXELS = [120, 9] as const;
/** Pieces shrink away between these radii in pixels, so none of them pops. */
const FADE_PIXELS = [0.45, 1.1] as const;
/** Exposure against the light of the same star on ships. */
const SUN_GAIN = 0.62;

const SURFACE_MATERIAL: Readonly<Partial<Record<SurfaceKind, ObstacleMaterial>>> = {
  rock: 'rock',
  ice: 'ice',
  crystal: 'crystal',
  metal: 'wreck',
  flesh: 'rock',
};

/** Shapes are the same in every system, so they are built once per session. */
const shapeCache = new Map<ObstacleMaterial, ShapeLevels[]>();

function shapesOf(material: ObstacleMaterial): ShapeLevels[] {
  const known = shapeCache.get(material);
  if (known) return known;
  const shapes = Array.from({ length: OBSTACLE_VARIANTS }, (_, i) => {
    const seed = String(i);
    switch (material) {
      case 'rock':
        return createRock(seed);
      case 'ice':
        return createIceBlock(seed);
      case 'crystal':
        return createCrystal(seed);
      case 'wreck':
        return createWreck(seed, i);
    }
  });
  shapeCache.set(material, shapes);
  return shapes;
}

/** Three times four floats of a `Cut`. */
const CUT_ATTRIBUTES = ['cutBase', 'cutAxis', 'cutTip'] as const;

/** All pieces of one shape at one level of detail: one draw call. */
class Batch {
  private readonly mesh: Mesh;
  readonly data: Float32Array;
  count = 0;
  private readonly buffer: Buffer;
  private readonly cuts: Buffer | null = null;
  /** Draws the same shape into the depth buffer, before any crystal is shaded. */
  private readonly depthMesh: Mesh | null = null;
  /** Views on the start of `data` in growing sizes, so uploads create no garbage. */
  private readonly windows: Float32Array[] = [];
  private readonly triangles: number;

  constructor(
    name: string,
    shape: ShapeMesh,
    capacity: number,
    material: ShaderMaterial,
    depthMaterial: ShaderMaterial | null,
    scene: Scene,
  ) {
    this.data = new Float32Array(capacity * STRIDE);
    for (let size = 16; size < capacity; size *= 2) {
      this.windows.push(this.data.subarray(0, size * STRIDE));
    }
    this.windows.push(this.data);
    this.triangles = shape.indices.length / 3;

    this.mesh = new Mesh(name, scene);
    const vertices = new VertexData();
    vertices.positions = shape.positions;
    vertices.normals = shape.normals;
    vertices.indices = shape.indices;
    vertices.applyToMesh(this.mesh);
    this.mesh.setVerticesData('shade', shape.shades, false, 2);
    if (shape.cuts) {
      this.cuts = new Buffer(scene.getEngine(), shape.cuts, false, CUT_STRIDE);
      for (const [index, attribute] of CUT_ATTRIBUTES.entries()) {
        this.mesh.setVerticesBuffer(this.cuts.createVertexBuffer(attribute, index * 4, 4));
      }
    }
    this.buffer = new Buffer(scene.getEngine(), this.data, true, STRIDE, false, true);
    for (const [index, attribute] of ['place', 'turn', 'look'].entries()) {
      this.mesh.setVerticesBuffer(
        this.buffer.createVertexBuffer(attribute, index * 4, 4, STRIDE, true),
      );
    }
    this.mesh.material = material;
    makeStatic(this.mesh);
    this.mesh.forcedInstanceCount = 0;
    this.mesh.setEnabled(false);
    if (!depthMaterial) return;
    this.depthMesh = this.mesh.clone(`depth-${name}`);
    this.depthMesh.material = depthMaterial;
    makeStatic(this.depthMesh);
    this.depthMesh.forcedInstanceCount = 0;
    this.depthMesh.setEnabled(false);
  }

  upload(): number {
    for (const mesh of [this.depthMesh, this.mesh]) {
      if (!mesh) continue;
      mesh.forcedInstanceCount = this.count;
      mesh.setEnabled(this.count > 0);
    }
    if (this.count === 0) return 0;
    for (const window of this.windows) {
      if (window.length < this.count * STRIDE) continue;
      this.buffer.updateDirectly(window, 0);
      break;
    }
    return this.count * this.triangles;
  }

  dispose(): void {
    this.mesh.dispose();
    this.depthMesh?.dispose();
    this.buffer.dispose();
    this.cuts?.dispose();
  }
}

/** Obstacles of one material: their data in flat arrays, and the batches that draw them. */
class MaterialGroup {
  /** STRIDE floats per obstacle, laid out like an instance. */
  readonly source: Float32Array;
  readonly variants: Uint8Array;
  readonly ids: number[] = [];
  readonly batches: Batch[] = [];
  count = 0;

  constructor(
    readonly material: ShaderMaterial,
    shapes: readonly ShapeLevels[],
    obstacles: readonly Obstacle[],
    spare: number,
    scene: Scene,
    readonly depthMaterial: ShaderMaterial | null,
  ) {
    const capacity = obstacles.length + spare;
    this.source = new Float32Array(capacity * STRIDE);
    this.variants = new Uint8Array(capacity);
    const perShape = new Array<number>(OBSTACLE_VARIANTS).fill(spare);
    for (const { variant } of obstacles) {
      const index = variant % OBSTACLE_VARIANTS;
      perShape[index] = (perShape[index] ?? 0) + 1;
    }
    shapes.forEach((levels, variant) => {
      levels.forEach((shape, level) => {
        const name = `obstacle-${String(variant)}-${String(level)}`;
        this.batches.push(
          new Batch(name, shape, perShape[variant] ?? 1, material, depthMaterial, scene),
        );
      });
    });
  }

  dispose(): void {
    for (const batch of this.batches) batch.dispose();
    this.material.dispose();
    this.depthMaterial?.dispose();
  }
}

/** Room for obstacles that missions add later, per material. */
const SPARE = 48;

/** Draws the obstacles of the world: thousands of instances at three levels of detail. */
export class ObstacleView {
  /** Triangles drawn in the last frame. */
  triangles = 0;
  /** Pieces drawn in the last frame. */
  visible = 0;
  /** Share of the main star that obstacles hide from the camera. */
  sunCover = 0;

  private readonly groups = new Map<ObstacleMaterial, MaterialGroup>();
  private readonly slots = new Map<number, { group: MaterialGroup; slot: number }>();
  private readonly flashList: number[] = new Array<number>(FLASH_COUNT * 4).fill(0);
  private readonly flashColorList: number[] = new Array<number>(FLASH_COUNT * 3).fill(0);

  constructor(
    private readonly scene: Scene,
    private readonly system: SystemDescription,
    obstacles: Iterable<Obstacle>,
    private readonly skyLight: BaseTexture,
    private readonly details: Readonly<Partial<Record<ObstacleMaterial, BaseTexture>>>,
    /** Facets that light may meet inside a crystal: beauty against time. */
    private readonly gemBounces = 3,
  ) {
    const sorted = new Map<ObstacleMaterial, Obstacle[]>();
    for (const obstacle of obstacles) {
      if (obstacle.variant < 0) continue;
      const material = SURFACE_MATERIAL[obstacle.surface] ?? 'rock';
      const list = sorted.get(material);
      if (list) list.push(obstacle);
      else sorted.set(material, [obstacle]);
    }
    for (const [material, list] of sorted) {
      // Only glass costs so much to shade that a second pass over the shapes pays. Materials are
      // drawn in the order of their creation, so this one has to be the first of the two.
      const depthMaterial = material === 'crystal' ? this.createDepthMaterial() : null;
      const group = new MaterialGroup(
        this.createMaterial(material),
        shapesOf(material),
        list,
        SPARE,
        scene,
        depthMaterial,
      );
      this.groups.set(material, group);
      for (const obstacle of list) this.add(obstacle);
    }
  }

  /** Starts drawing an obstacle. Its material must already occur in the system. */
  add(obstacle: Obstacle): void {
    // Parts of a place, drawn by its own view.
    if (obstacle.variant < 0) return;
    const group = this.groups.get(SURFACE_MATERIAL[obstacle.surface] ?? 'rock');
    if (!group || (group.count + 1) * STRIDE > group.source.length) return;
    const slot = group.count++;
    const { position, rotation, radius } = obstacle;
    const rng = new Rng(`obstacle/${String(obstacle.id)}`);
    // Pieces with detailed collision volumes must stay where these are.
    const spin = obstacle.shapes
      ? 0
      : (rng.range(0.1, 0.55) / Math.sqrt(Math.max(radius, 6) / 6)) * (rng.chance(0.5) ? 1 : -1);
    group.source.set(
      [
        position.x,
        position.y,
        position.z,
        radius,
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w,
        rng.next(),
        radius > 120 ? spin * 0.15 : spin,
        sunShare(this.system, position),
        0,
      ],
      slot * STRIDE,
    );
    group.variants[slot] = obstacle.variant % OBSTACLE_VARIANTS;
    group.ids[slot] = obstacle.id;
    this.slots.set(obstacle.id, { group, slot });
  }

  /** Stops drawing an obstacle from the next frame on. */
  remove(id: number): void {
    const entry = this.slots.get(id);
    if (!entry) return;
    this.slots.delete(id);
    const { group, slot } = entry;
    // The last one takes the free place.
    const last = --group.count;
    if (slot === last) return;
    group.source.copyWithin(slot * STRIDE, last * STRIDE, (last + 1) * STRIDE);
    group.variants[slot] = group.variants[last] ?? 0;
    const moved = group.ids[last] ?? 0;
    group.ids[slot] = moved;
    this.slots.set(moved, { group, slot });
  }

  /** Light of an explosion or a beam on the rocks around it. A `range` of 0 switches it off. */
  setFlash(index: number, position: Vector3, color: Color3, range: number): void {
    if (index < 0 || index >= FLASH_COUNT) return;
    this.flashList[index * 4] = position.x;
    this.flashList[index * 4 + 1] = position.y;
    this.flashList[index * 4 + 2] = position.z;
    this.flashList[index * 4 + 3] = range;
    this.flashColorList[index * 3] = color.r;
    this.flashColorList[index * 3 + 1] = color.g;
    this.flashColorList[index * 3 + 2] = color.b;
  }

  /**
   * Light of a wave of fire. `front` is measured along the direction from the world origin; a
   * strength of 0 switches it off.
   */
  setWave(direction: Vector3, front: number, thickness: number, strength: number): void {
    wave.set(front, thickness, strength, 0);
    waveWay.set(direction.x, direction.y, direction.z, 0);
    for (const { material } of this.groups.values()) {
      material.setVector4('wave', wave);
      material.setVector4('waveWay', waveWay);
    }
  }

  /** Sorts what the camera sees into the batches of its size on screen. */
  update(view: ViewState): void {
    const { eye, forward, right, up, tanX, tanY, pixelsPerUnit } = view;
    // Planes of the view cone, for spheres.
    const slantX = Math.sqrt(1 + tanX * tanX);
    const slantY = Math.sqrt(1 + tanY * tanY);
    this.triangles = 0;
    this.visible = 0;
    this.sunCover = 0;
    const { star } = this.system;
    const sunX = star.position.x - eye.x;
    const sunY = star.position.y - eye.y;
    const sunZ = star.position.z - eye.z;
    const sunDistance = Math.sqrt(sunX * sunX + sunY * sunY + sunZ * sunZ);
    const sunSize = star.radius / sunDistance;
    for (const group of this.groups.values()) {
      const { source, variants, batches, material } = group;
      for (const batch of batches) batch.count = 0;
      for (let i = 0; i < group.count; i++) {
        const o = i * STRIDE;
        const radius = source[o + 3] ?? 0;
        const reach = radius * 1.25;
        const x = (source[o] ?? 0) - eye.x;
        const y = (source[o + 1] ?? 0) - eye.y;
        const z = (source[o + 2] ?? 0) - eye.z;
        const depth = x * forward.x + y * forward.y + z * forward.z;
        if (depth < -reach) continue;
        const side = Math.abs(x * right.x + y * right.y + z * right.z);
        if (side > depth * tanX + reach * slantX) continue;
        const rise = Math.abs(x * up.x + y * up.y + z * up.z);
        if (rise > depth * tanY + reach * slantY) continue;
        const distance = Math.sqrt(x * x + y * y + z * z);
        const pixels = (radius * pixelsPerUnit) / Math.max(distance - radius, 1);
        if (pixels < FADE_PIXELS[0]) continue;
        const level = pixels > LEVEL_PIXELS[0] ? 0 : pixels > LEVEL_PIXELS[1] ? 1 : 2;
        const batch = batches[(variants[i] ?? 0) * LEVELS + level];
        if (!batch) continue;
        const to = batch.count++ * STRIDE;
        const { data } = batch;
        for (let k = 0; k < STRIDE; k++) data[to + k] = source[o + k] ?? 0;
        if (pixels < FADE_PIXELS[1]) {
          data[to + 3] = (radius * (pixels - FADE_PIXELS[0])) / (FADE_PIXELS[1] - FADE_PIXELS[0]);
        }
        this.visible++;
        if (pixels < 4) continue;
        // Overlap of the two discs in the sky, taken along the line between their centres.
        const cosine = (x * sunX + y * sunY + z * sunZ) / (distance * sunDistance);
        const size = (radius * 0.92) / distance;
        const apart = Math.sqrt(Math.max(2 - 2 * cosine, 0));
        const hidden = Math.min((sunSize + size - apart) / (2 * sunSize), size / sunSize);
        if (hidden > this.sunCover) this.sunCover = Math.min(hidden, 1);
      }
      for (const batch of batches) this.triangles += batch.upload();
      material.setVector3('eye', eye);
      material.setFloat('time', view.time);
      group.depthMaterial?.setFloat('time', view.time);
      material.setArray4('flashes', this.flashList);
      material.setArray3('flashColors', this.flashColorList);
    }
  }

  dispose(): void {
    for (const group of this.groups.values()) group.dispose();
  }

  private createDepthMaterial(): ShaderMaterial {
    const material = new ShaderMaterial(
      'obstacle-depth',
      this.scene,
      { vertexSource: OBSTACLE_VERTEX, fragmentSource: OBSTACLE_DEPTH_FRAGMENT },
      {
        attributes: ['position', 'normal', 'shade', 'place', 'turn', 'look'],
        uniforms: ['viewProjection', 'time'],
      },
    );
    material.backFaceCulling = false;
    material.disableColorWrite = true;
    return material;
  }

  private createMaterial(kind: ObstacleMaterial): ShaderMaterial {
    const { scene, system } = this;
    const { star, obstacleLook: look, haze } = system;
    const defines: string[] = [];
    if (kind !== 'rock') defines.push(`#define ${kind.toUpperCase()}`);
    if (kind === 'crystal') defines.push(`#define GEM_BOUNCES ${String(this.gemBounces)}`);
    if (star.companion) defines.push('#define SECOND_SUN');
    if (kind === 'rock' && look.rocks === 'embers') defines.push('#define GLOWING');
    if (kind === 'rock' && look.rocks === 'growth') defines.push('#define GROWTH');
    const material = new ShaderMaterial(
      `obstacle-${kind}`,
      scene,
      { vertexSource: OBSTACLE_VERTEX, fragmentSource: OBSTACLE_FRAGMENT },
      {
        attributes: [
          ...['position', 'normal', 'shade', 'place', 'turn', 'look'],
          ...(kind === 'crystal' ? CUT_ATTRIBUTES : []),
        ],
        uniforms: [
          'viewProjection',
          'time',
          'eye',
          'toSun',
          'sunColor',
          'toSecondSun',
          'secondSunColor',
          'baseColor',
          'tintColor',
          'glowColor',
          'haze',
          'flashes',
          'flashColors',
          'wave',
          'waveWay',
        ],
        samplers: ['skyLight', 'detailMap'],
        defines,
      },
    );
    material.backFaceCulling = false;
    material.setTexture('skyLight', this.skyLight);
    const detail = this.details[kind];
    if (detail) material.setTexture('detailMap', detail);
    material.setVector3('toSun', vectorOf(star));
    material.setColor3('sunColor', colorOf(star));
    if (star.companion) {
      material.setVector3('toSecondSun', vectorOf(star.companion));
      material.setColor3('secondSunColor', colorOf(star.companion));
    }
    material.setColor3('baseColor', new Color3(...look.base));
    material.setColor3('tintColor', new Color3(...look.tint));
    material.setColor3('glowColor', new Color3(...look.glow));
    material.setVector4('wave', new Vector4(0, 1, 0, 0));
    material.setVector4('waveWay', new Vector4(0, 0, 1, 0));
    material.setVector4('haze', new Vector4(...haze.color, 1 / haze.distance));
    return material;
  }
}

const wave = new Vector4();
const waveWay = new Vector4();

function vectorOf({ direction: { x, y, z } }: StarDescription): Vector3 {
  return new Vector3(x, y, z);
}

function colorOf({ color, light }: StarDescription): Color3 {
  return new Color3(...color).scaleInPlace(light * SUN_GAIN);
}
