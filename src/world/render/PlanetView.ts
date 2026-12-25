import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Geometry } from '@babylonjs/core/Meshes/geometry';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import type {
  PlanetDescription,
  PlanetKind,
  RingDescription,
  StarDescription,
} from '@/world/gen/types';
import { cross, planeAxes } from '@/world/gen/vec';

import {
  BOLT_COUNT,
  PLANET_FRAGMENT,
  PLANET_VERTEX,
  RING_FRAGMENT,
  RING_VERTEX,
  SHELL_FRAGMENT,
  SHELL_VERTEX,
} from './glsl/planet';
import type { PlanetMaps } from './planetMaps';
import { makeStatic } from './quad';
import type { PlanetLook } from './SkyWindow';
import type { ViewState } from './ViewState';

/** Rings up to the horizon, rings beyond it, sectors. */
type GridShape = readonly [number, number, number];
const NEAR_GRID: GridShape = [128, 20, 360];
const FAR_GRID: GridShape = [40, 4, 128];
/** Below this height, in planet radii, the fine grid is drawn. */
const NEAR_HEIGHT = 1.6;

/** Artistic exposure of planets against ships: their ground is dark, the space around darker. */
const SUN_GAIN = 0.62;

/** Grids shared by all planets of a system. */
export class PlanetGrids {
  readonly near: Geometry;
  readonly far: Geometry;

  constructor(scene: Scene) {
    this.near = new Geometry('planetGridNear', scene, createGrid(NEAR_GRID));
    this.far = new Geometry('planetGridFar', scene, createGrid(FAR_GRID));
  }

  dispose(): void {
    this.near.dispose();
    this.far.dispose();
  }
}

export interface PlanetLighting {
  star: StarDescription;
  skyLight: BaseTexture;
  /** Tiling detail of the ground, the clouds and the sea. */
  detail: BaseTexture;
  cloud: BaseTexture | undefined;
  water: BaseTexture | undefined;
}

/** One planet or moon with its clouds, air and rings. */
export class PlanetView {
  private readonly material: ShaderMaterial;
  private readonly near: Mesh;
  private readonly far: Mesh;
  private readonly shell: { mesh: Mesh; material: ShaderMaterial } | null = null;
  private readonly ring: { mesh: Mesh; material: ShaderMaterial; map: RawTexture } | null = null;
  private readonly center: Vector3;
  private readonly axisY: Vector3;
  private readonly baseX: Vector3;
  private readonly baseZ: Vector3;
  private readonly localX = new Vector3();
  private readonly localZ = new Vector3();
  private readonly gridSize = new Vector2();
  private readonly storm: Lightning | null;

  constructor(
    private readonly scene: Scene,
    readonly planet: PlanetDescription,
    private readonly maps: PlanetMaps,
    grids: PlanetGrids,
    { star, skyLight, detail, cloud, water }: PlanetLighting,
  ) {
    const { position, axis, radius, kind, atmosphere, clouds, rings, palette } = planet;
    this.center = new Vector3(position.x, position.y, position.z);
    const [x] = planeAxes(axis);
    const z = cross(x, axis);
    this.axisY = new Vector3(axis.x, axis.y, axis.z);
    this.baseX = new Vector3(x.x, x.y, x.z);
    this.baseZ = new Vector3(z.x, z.y, z.z);

    this.storm = kind === 'gasGiant' && planet.glow > 0 ? new Lightning(planet) : null;
    const defines: string[] = [];
    if (atmosphere) defines.push('#define AIR');
    if (clouds) defines.push('#define CLOUDS');
    if (rings) defines.push('#define RINGS');
    if (star.companion) defines.push('#define SECOND_SUN');
    if (isWet(kind)) defines.push('#define WATER');
    if (kind === 'lava') defines.push('#define LAVA');
    if (kind === 'ocean' || kind === 'desert') defines.push('#define CITIES');
    if (kind === 'gasGiant') defines.push('#define GAS');
    this.material = new ShaderMaterial(
      `planet-${kind}`,
      scene,
      { vertexSource: PLANET_VERTEX, fragmentSource: PLANET_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: [
          'viewProjection',
          'center',
          'eye',
          'radius',
          'relief',
          'seaLevel',
          'mapSize',
          'gridSize',
          'localX',
          'localY',
          'localZ',
          'sunAt',
          'sunColor',
          'secondSunAt',
          'secondSunColor',
          'glowColor',
          'glowAmount',
          'time',
          'detailScale',
          'clouds',
          'cloudDrift',
          'ringNormal',
          'ringRadii',
          'ringOpacity',
          'air',
          'airShape',
          'bolts',
        ],
        samplers: [
          'colorMap',
          'slopesMap',
          'extraMap',
          'skyLight',
          'detailMap',
          'cloudMap',
          'waterMap',
          'ringMap',
        ],
        defines,
      },
    );
    const { material } = this;
    material.backFaceCulling = false;
    material.setTexture('colorMap', maps.color.texture);
    material.setTexture('slopesMap', maps.slopes.texture);
    material.setTexture('extraMap', maps.extra.texture);
    material.setTexture('skyLight', skyLight);
    material.setTexture('detailMap', detail);
    if (cloud) material.setTexture('cloudMap', cloud);
    if (water) material.setTexture('waterMap', water);
    material.setVector3('center', this.center);
    material.setFloat('radius', radius);
    material.setFloat('relief', planet.relief);
    material.setFloat('seaLevel', isWet(kind) ? planet.seaLevel : 0);
    material.setFloat('mapSize', maps.size);
    material.setFloat('detailScale', kind === 'ice' ? 0.7 : 1);
    material.setVector3('localY', this.axisY);
    material.setVector3('sunAt', star.position);
    material.setColor3('sunColor', sunColorOf(star));
    if (star.companion) {
      material.setVector3('secondSunAt', star.companion.position);
      material.setColor3('secondSunColor', sunColorOf(star.companion));
    }
    material.setColor3('glowColor', new Color3(...palette.glow));
    material.setFloat('glowAmount', planet.glow);
    material.setArray4('bolts', NO_BOLTS);
    if (clouds) {
      material.setColor4('clouds', new Color4(...clouds.color, clouds.coverage));
    }
    this.near = share(grids.near, material, scene);
    this.far = share(grids.far, material, scene);

    if (atmosphere) {
      const air = new Vector4(...atmosphere.color, atmosphere.density);
      const airShape = new Vector2(atmosphere.height, atmosphere.haze);
      material.setVector4('air', air);
      material.setVector2('airShape', airShape);
      this.shell = this.createShell(star, air, airShape);
    }
    if (rings) {
      const map = createRingMap(rings, scene);
      const radii = new Vector2(rings.inner, rings.outer);
      material.setVector3('ringNormal', this.axisY);
      material.setVector2('ringRadii', radii);
      material.setFloat('ringOpacity', rings.opacity);
      material.setTexture('ringMap', map);
      this.ring = { ...this.createRing(rings, star, radii, map), map };
    }
  }

  /** For windows that show the planet from another place. The axes keep turning. */
  get look(): PlanetLook {
    const { planet, center, localX, axisY, localZ } = this;
    const { atmosphere, rings } = planet;
    return {
      center,
      radius: planet.radius,
      colorMap: this.maps.color.texture,
      localX,
      axisY,
      localZ,
      air: atmosphere,
      rings,
    };
  }

  update(view: ViewState): void {
    const { material, planet } = this;
    const height = Vector3.Distance(view.eye, this.center) / planet.radius - 1;
    const isNear = height < NEAR_HEIGHT;
    this.near.setEnabled(isNear);
    this.far.setEnabled(!isNear);
    const shape = isNear ? NEAR_GRID : FAR_GRID;
    this.gridSize.set(shape[0], shape[2]);
    material.setVector2('gridSize', this.gridSize);

    const angle = view.time * planet.spin;
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    const { baseX, baseZ, localX, localZ } = this;
    localX.set(baseX.x * c + baseZ.x * s, baseX.y * c + baseZ.y * s, baseX.z * c + baseZ.z * s);
    localZ.set(baseZ.x * c - baseX.x * s, baseZ.y * c - baseX.y * s, baseZ.z * c - baseX.z * s);
    material.setVector3('localX', localX);
    material.setVector3('localZ', localZ);
    material.setVector3('eye', view.eye);
    material.setFloat('time', view.time);
    if (this.storm) material.setArray4('bolts', this.storm.update(view.time));
    if (planet.clouds) material.setFloat('cloudDrift', view.time * planet.clouds.speed);
    this.shell?.material.setVector3('eye', view.eye);
    this.ring?.material.setVector3('eye', view.eye);
  }

  dispose(): void {
    this.near.dispose();
    this.far.dispose();
    this.material.dispose();
    this.shell?.mesh.dispose();
    this.shell?.material.dispose();
    this.ring?.mesh.dispose();
    this.ring?.material.dispose();
    this.ring?.map.dispose();
    this.maps.color.dispose();
    this.maps.slopes.dispose();
    this.maps.extra.dispose();
  }

  private createShell(
    star: StarDescription,
    air: Vector4,
    airShape: Vector2,
  ): { mesh: Mesh; material: ShaderMaterial } {
    const { scene, planet } = this;
    const material = new ShaderMaterial(
      'planetAir',
      scene,
      { vertexSource: SHELL_VERTEX, fragmentSource: SHELL_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: [
          'viewProjection',
          'center',
          'size',
          'eye',
          'radius',
          'sunAt',
          'sunColor',
          'air',
          'airShape',
        ],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.disableDepthWrite = true;
    material.backFaceCulling = true;
    // The far side only: a ship inside the air is not covered by the glow behind it.
    material.sideOrientation = Constants.MATERIAL_ClockWiseSideOrientation;
    material.setVector3('center', this.center);
    material.setFloat('radius', planet.radius);
    // A little larger, because flat triangles cut into the sphere.
    material.setFloat('size', planet.radius * (1 + airShape.x) * 1.004);
    material.setVector3('sunAt', star.position);
    material.setColor3('sunColor', sunColorOf(star));
    material.setVector4('air', air);
    material.setVector2('airShape', airShape);
    const mesh = MeshBuilder.CreateIcoSphere(
      'planetAir',
      { radius: 1, subdivisions: 24, flat: false },
      scene,
    );
    mesh.material = material;
    mesh.alphaIndex = 10;
    makeStatic(mesh);
    return { mesh, material };
  }

  private createRing(
    rings: RingDescription,
    star: StarDescription,
    radii: Vector2,
    map: RawTexture,
  ): { mesh: Mesh; material: ShaderMaterial } {
    const { scene, planet } = this;
    const material = new ShaderMaterial(
      'planetRing',
      scene,
      { vertexSource: RING_VERTEX, fragmentSource: RING_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: [
          'viewProjection',
          'center',
          'ringX',
          'ringZ',
          'ringRadii',
          'radius',
          'eye',
          'ringNormal',
          'color',
          'tint',
          'opacity',
          'seed',
          'sunAt',
          'sunColor',
        ],
        samplers: ['ringMap'],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    material.setVector3('center', this.center);
    material.setVector3('ringX', this.baseX);
    material.setVector3('ringZ', this.baseZ);
    material.setVector3('ringNormal', this.axisY);
    material.setVector2('ringRadii', radii);
    material.setFloat('radius', planet.radius);
    material.setColor3('color', new Color3(...rings.color));
    material.setColor3('tint', new Color3(...rings.tint));
    material.setFloat('opacity', rings.opacity);
    material.setFloat('seed', rings.seed);
    material.setVector3('sunAt', star.position);
    material.setColor3('sunColor', sunColorOf(star));
    material.setTexture('ringMap', map);
    const mesh = new Mesh('planetRing', scene);
    createGrid([6, 0, 256]).applyToMesh(mesh);
    mesh.material = material;
    makeStatic(mesh);
    mesh.alphaIndex = 20;
    return { mesh, material };
  }
}

/** Planets with open water or other liquid that mirrors the sky. */
export function isWet(kind: PlanetKind): boolean {
  return kind === 'ocean' || kind === 'toxic';
}

const NO_BOLTS = new Array<number>(BOLT_COUNT * 4).fill(0);

/** Strokes of lightning at random places in the clouds, each a short double flicker. */
class Lightning {
  private readonly rng: Rng;
  private readonly values = [...NO_BOLTS];
  private readonly begin = new Array<number>(BOLT_COUNT).fill(0);
  private readonly power = new Array<number>(BOLT_COUNT).fill(0);

  constructor(private readonly planet: PlanetDescription) {
    this.rng = new Rng(`lightning/${planet.id}`);
  }

  update(time: number): number[] {
    const { rng, values, begin, power } = this;
    for (let i = 0; i < BOLT_COUNT; i++) {
      const age = time - (begin[i] ?? 0);
      if (age > 0.6 || age < -8) {
        begin[i] = time + rng.range(0.1, 3.5);
        power[i] = rng.range(0.4, 1) ** 2 * this.planet.glow * 2.2;
        const y = rng.range(-0.7, 0.7);
        const angle = rng.range(0, 2 * Math.PI);
        const r = Math.sqrt(1 - y * y);
        values[i * 4] = r * Math.cos(angle);
        values[i * 4 + 1] = y;
        values[i * 4 + 2] = r * Math.sin(angle);
      }
      const flicker = Math.exp(-age * 16) + 0.7 * Math.exp(-(((age - 0.17) * 22) ** 2));
      values[i * 4 + 3] = age < 0 ? 0 : (power[i] ?? 0) * flicker;
    }
    return values;
  }
}

function sunColorOf({ color, light }: StarDescription): Color3 {
  return new Color3(...color).scaleInPlace(light * SUN_GAIN);
}

/** Vertices hold a ring number from 0 to 1 (above 1 beyond the horizon) and a turn from 0 to 1. */
function createGrid([rings, beyond, sectors]: GridShape): VertexData {
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = rings + beyond;
  for (let i = 0; i <= rows; i++) {
    const ring = i <= rings ? i / rings : 1 + (i - rings) / beyond;
    for (let j = 0; j <= sectors; j++) positions.push(ring, j / sectors, 0);
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < sectors; j++) {
      const a = i * (sectors + 1) + j;
      const b = a + sectors + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  return data;
}

function share(grid: Geometry, material: ShaderMaterial, scene: Scene): Mesh {
  const mesh = new Mesh(material.name, scene);
  grid.applyToMesh(mesh);
  mesh.material = material;
  makeStatic(mesh);
  return mesh;
}

const RING_TEXELS = 2048;

/** Density, tint and brightness along the radius: broad bands, thin ringlets and clean gaps. */
function createRingMap(rings: RingDescription, scene: Scene): RawTexture {
  const rng = new Rng(`ring/${String(rings.seed)}`);
  const layer = (freq: number): ((s: number) => number) => {
    const values = Array.from({ length: freq + 2 }, () => rng.next());
    return (s) => {
      const x = s * freq;
      const i = Math.floor(x);
      const f = x - i;
      const u = f * f * (3 - 2 * f);
      return (values[i] ?? 0) * (1 - u) + (values[i + 1] ?? 0) * u;
    };
  };
  const broad = layer(7);
  const bands = layer(26);
  const ringlets = layer(110);
  const threads = layer(420);
  const tone = layer(16);
  const gaps = Array.from({ length: 5 }, (_, i) => ({
    at: rng.range(0.12, 0.92),
    width: i === 0 ? rng.range(0.03, 0.045) : rng.range(0.003, 0.014),
  }));
  const data = new Uint8Array(RING_TEXELS * 4);
  for (let i = 0; i < RING_TEXELS; i++) {
    const s = (i + 0.5) / RING_TEXELS;
    let density = 0.18 + broad(s) * 0.55 + (bands(s) - 0.5) * 0.5 + (ringlets(s) - 0.5) * 0.34;
    density += (threads(s) - 0.5) * 0.24;
    density *= Math.min(1, s / 0.07) * Math.min(1, (1 - s) / 0.045);
    for (const { at, width } of gaps) {
      const x = Math.abs(s - at) / width;
      if (x < 1) density *= Math.max(0.02, x ** 6);
    }
    data[i * 4] = toByte(density);
    data[i * 4 + 1] = toByte(tone(s) * 0.8 + (ringlets(s) - 0.5) * 0.5);
    data[i * 4 + 2] = toByte(0.5 + (bands(s) - 0.5) * 0.6 + (threads(s) - 0.5) * 0.4);
    data[i * 4 + 3] = 255;
  }
  const texture = RawTexture.CreateRGBATexture(
    data,
    RING_TEXELS,
    1,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  return texture;
}

function toByte(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}
