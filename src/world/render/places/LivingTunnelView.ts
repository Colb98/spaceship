import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphereVertexData } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Buffer } from '@babylonjs/core/Buffers/buffer';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { RING_STEP, valveOpenness, valveRadius } from '@/world/gen/places/livingTunnel';
import type { LivingTunnel, TunnelRing, TunnelValve } from '@/world/gen/places/livingTunnel';
import type { Placement } from '@/world/gen/places/place';

import {
  FLESH_FRAGMENT,
  FLESH_LIGHTS,
  FLESH_VERTEX,
  LANTERN_FRAGMENT,
  LANTERN_VERTEX,
  SPORE_FRAGMENT,
  SPORE_VERTEX,
  VALVE_VERTEX,
} from '../glsl/flesh';
import { ViewState } from '../ViewState';
import { createNoiseVolume } from './noiseVolume';
import type { PlaceView, Shelter } from './PlaceView';

/** Corners around the tunnel, and rows between two rings of the description. */
const AROUND = 224;
const ROWS_PER_RING = 4;
/** Rows of the skin on the outside. */
const SKIN_ROWS_PER_RING = 5;
/** Rows of the lips, half a circle from the skin to the inside. */
const LIP_ROWS = 22;
/** Thickness of the body around the tunnel. */
const BODY = 42;
const VALVE_ROWS = 14;
const SPORES = 900;
const GLOW = new Color3(0.2, 1, 0.32);
/** Light of the organs once it left the skin: pale, so the flesh keeps its own colour. */
const LANTERN_LIGHT = new Color3(0.8, 1, 0.5);
const HAZE = new Color3(0.026, 0.024, 0.02);
const HAZE_PER_METRE = 0.0032;
/** Share of it for eyes outside, which look through clear space for most of the way. */
const HAZE_FROM_OUTSIDE = 0.12;
const LANTERN_REACH = 120;
const LANTERN_POWER = 1.7;
const SHIP_LIGHT = new Color3(0.75, 0.88, 1);
const SHIP_REACH = 150;
const SHIP_POWER = 2.6;

interface Lantern {
  position: Vector3;
  size: number;
  phase: number;
  distance: number;
}

interface Valve {
  mesh: Mesh;
  material: ShaderMaterial;
  valve: TunnelValve;
  /** Free radius, tunnel radius, openness, metres along the tunnel. */
  shape: Vector4;
}

/** The inside and the skin of the giant: pulsing walls, veins of light, valves and spores. */
export class LivingTunnelView implements PlaceView {
  readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };
  /** Time of the simulation. Set it each frame, so valves close where ships collide. */
  time = 0;

  private readonly root: TransformNode;
  private readonly volume: BaseTexture;
  private readonly wall: { mesh: Mesh; material: ShaderMaterial };
  private readonly valves: Valve[] = [];
  private readonly sacs: { mesh: Mesh; material: ShaderMaterial; buffer: Buffer };
  private readonly spores: { quads: InstancedQuads<'seed'>; material: ShaderMaterial };
  private readonly lanterns: Lantern[];
  private readonly nearest: Lantern[] = [];
  private readonly lights = new Array<number>(FLESH_LIGHTS * 4).fill(0);
  private readonly lightColors = new Array<number>(FLESH_LIGHTS * 4).fill(0);
  private readonly view = new ViewState();
  private readonly ends = new Vector3(1, 0, 1);
  private readonly haze = new Vector4(HAZE.r, HAZE.g, HAZE.b, HAZE_PER_METRE);

  constructor(
    private readonly scene: Scene,
    readonly tunnel: LivingTunnel,
    private readonly placement: Readonly<Placement>,
    sun: { direction: Vector3; color: Color3 },
    skyLight: BaseTexture,
  ) {
    this.root = new TransformNode('livingTunnel', scene);
    this.root.position.copyFrom(placement.position);
    this.root.rotationQuaternion = placement.rotation.clone();
    this.volume = createNoiseVolume(scene);
    this.ends.y = (tunnel.rings.length - 1) * RING_STEP;

    const flesh = (name: string, vertexSource: string, attributes: string[]): ShaderMaterial => {
      const material = new ShaderMaterial(
        name,
        scene,
        { vertexSource, fragmentSource: FLESH_FRAGMENT },
        {
          attributes,
          uniforms: [
            'world',
            'viewProjection',
            'time',
            'eye',
            'toSun',
            'sunColor',
            'haze',
            'glowColor',
            'ends',
            'lights',
            'lightColors',
            'center',
            'side',
            'up',
            'way',
            'valve',
          ],
          samplers: ['volume', 'skyLight'],
        },
      );
      material.backFaceCulling = false;
      material.setTexture('volume', this.volume);
      material.setTexture('skyLight', skyLight);
      material.setVector3('toSun', sun.direction);
      material.setColor3('sunColor', sun.color.scale(0.62));
      material.setVector4('haze', this.haze);
      material.setColor3('glowColor', GLOW);
      material.setVector3('ends', this.ends);
      return material;
    };

    const attributes = ['position', 'normal', 'flow', 'tangentWay'];
    const material = flesh('fleshWall', FLESH_VERTEX, attributes);
    this.wall = { mesh: this.buildWall(material), material };
    for (const valve of tunnel.valves) this.valves.push(this.buildValve(valve, flesh));
    this.sacs = this.buildLanterns();
    this.spores = this.buildSpores();

    const { position, rotation } = placement;
    this.lanterns = tunnel.lanterns.map(({ position: at, normal, size, phase }) => ({
      position: at
        .add(normal.scale(size * 2.4))
        .applyRotationQuaternionInPlace(rotation)
        .addInPlace(position),
      size,
      phase,
      distance: 0,
    }));
  }

  update(_dt: number, focus: Vector3): void {
    const { view, scene, time, tunnel } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    this.updateLights(focus);
    this.updateShelter(focus);
    for (const { material, valve, shape } of this.valves) {
      const ring = tunnel.rings[valve.ring];
      if (!ring) continue;
      const open = valveOpenness(valve, time);
      shape.set(valveRadius(open, ring.radius), ring.radius, open, valve.ring * RING_STEP);
      this.passOn(material);
    }
    this.passOn(this.wall.material);
    this.sacs.material.setVector3('eye', view.eye);
    this.sacs.material.setFloat('time', time);
    const spores = this.spores.material;
    spores.setVector3('eye', view.eye);
    spores.setVector3('right', view.right);
    spores.setVector3('up', view.up);
    spores.setFloat('time', time);
    spores.setFloat('pixel', view.pixel);
    spores.setFloat('strength', 1 - this.shelter.sun);
  }

  dispose(): void {
    this.wall.mesh.dispose();
    this.wall.material.dispose();
    for (const { mesh, material } of this.valves) {
      mesh.dispose();
      material.dispose();
    }
    this.sacs.mesh.dispose();
    this.sacs.material.dispose();
    this.sacs.buffer.dispose();
    this.spores.quads.dispose();
    this.spores.material.dispose();
    this.volume.dispose();
    this.root.dispose();
  }

  private passOn(material: ShaderMaterial): void {
    material.setVector3('eye', this.view.eye);
    material.setFloat('time', this.time);
    material.setArray4('lights', this.lights);
    material.setArray4('lightColors', this.lightColors);
  }

  private updateLights(focus: Vector3): void {
    const { nearest, lights, lightColors, shelter } = this;
    const count = FLESH_LIGHTS - 1;
    nearest.length = 0;
    for (const lantern of this.lanterns) {
      lantern.distance = Vector3.DistanceSquared(lantern.position, focus) / lantern.size;
      let at = nearest.length;
      while (at > 0 && (nearest[at - 1]?.distance ?? 0) > lantern.distance) at--;
      if (at >= count) continue;
      if (nearest.length < count) nearest.push(lantern);
      for (let i = nearest.length - 1; i > at; i--) nearest[i] = nearest[i - 1] ?? lantern;
      nearest[at] = lantern;
    }
    const last = Math.sqrt(nearest[count - 1]?.distance ?? Infinity);
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const lantern = nearest[i];
      const o = i * 4;
      if (!lantern) {
        lights[o + 3] = 0;
        continue;
      }
      const beat = 0.75 + 0.25 * Math.sin(this.time * 1.9 + lantern.phase);
      const edge = Math.min(1, Math.max(0, (last - Math.sqrt(lantern.distance)) / 8));
      const power = LANTERN_POWER * lantern.size * beat * edge;
      lights[o] = lantern.position.x;
      lights[o + 1] = lantern.position.y;
      lights[o + 2] = lantern.position.z;
      lights[o + 3] = LANTERN_REACH;
      lightColors[o] = LANTERN_LIGHT.r * power;
      lightColors[o + 1] = LANTERN_LIGHT.g * power;
      lightColors[o + 2] = LANTERN_LIGHT.b * power;
      sum += power / (1 + lantern.distance * lantern.size * 0.0012);
    }
    const o = count * 4;
    lights[o] = focus.x;
    lights[o + 1] = focus.y;
    lights[o + 2] = focus.z;
    lights[o + 3] = SHIP_REACH;
    lightColors[o] = SHIP_LIGHT.r * SHIP_POWER;
    lightColors[o + 1] = SHIP_LIGHT.g * SHIP_POWER;
    lightColors[o + 2] = SHIP_LIGHT.b * SHIP_POWER;
    const glow = sum * 0.05 * (1 - shelter.sun);
    LANTERN_LIGHT.scaleToRef(glow, shelter.glow);
  }

  /** Outside the body nothing changes; the light of the sky ends a little way inside. */
  private updateShelter(focus: Vector3): void {
    const { rings } = this.tunnel;
    focus.subtractToRef(this.placement.position, local);
    Quaternion.InverseToRef(this.placement.rotation, back);
    local.applyRotationQuaternionInPlace(back);
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < rings.length; i++) {
      const center = rings[i]?.center;
      if (!center) continue;
      const d = Vector3.DistanceSquared(center, local);
      if (d < least) {
        least = d;
        best = i;
      }
    }
    const ring = rings[best];
    if (!ring) return;
    const depth = Math.min(best, rings.length - 1 - best) * RING_STEP;
    const isInside = Math.sqrt(least) < ring.radius + 10;
    const dark = isInside ? Math.min(1, depth / 90) : 0;
    this.shelter.sun = 1 - dark;
    this.ends.z = dark;
    this.haze.w = HAZE_PER_METRE * (HAZE_FROM_OUTSIDE + (1 - HAZE_FROM_OUTSIDE) * dark);
    this.shelter.sky = 1 - dark * 0.5;
  }

  /** One surface: the outer skin, over the lip at the mouth, and the inside back again. */
  private buildWall(material: ShaderMaterial): Mesh {
    const { rings } = this.tunnel;
    const positions: number[] = [];
    const normals: number[] = [];
    const flow: number[] = [];
    const ways: number[] = [];
    const indices: number[] = [];
    const last = rings.length - 1;
    let rows = 0;
    const addRow = (at: number, grown: number, layer: number, shift = 0): void => {
      const ring = blendRings(rings, at);
      for (let k = 0; k <= AROUND; k++) {
        const angle = (k / AROUND) * 2 * Math.PI;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const nx = ring.side.x * c + ring.up.x * s;
        const ny = ring.side.y * c + ring.up.y * s;
        const nz = ring.side.z * c + ring.up.z * s;
        const r = ring.radius + grown;
        positions.push(
          ring.center.x + nx * r + ring.tangent.x * shift,
          ring.center.y + ny * r + ring.tangent.y * shift,
          ring.center.z + nz * r + ring.tangent.z * shift,
        );
        normals.push(nx, ny, nz);
        flow.push(at * RING_STEP + shift, k / AROUND, r, layer);
        ways.push(ring.tangent.x, ring.tangent.y, ring.tangent.z);
      }
      if (rows > 0) {
        const a = (rows - 1) * (AROUND + 1);
        const b = rows * (AROUND + 1);
        for (let k = 0; k < AROUND; k++)
          indices.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
      }
      rows++;
    };
    const lip = (at: number, way: number, isLeaving: boolean): void => {
      // Half a circle from the skin to the inside, or back.
      for (let i = 1; i < LIP_ROWS; i++) {
        const t = isLeaving ? i / LIP_ROWS : 1 - i / LIP_ROWS;
        const angle = t * Math.PI;
        const grown = (BODY / 2) * (1 - Math.cos(angle));
        addRow(at, grown, t, way * Math.sin(angle) * BODY * 0.7);
      }
    };
    for (let i = 0; i <= last * ROWS_PER_RING; i++) addRow(i / ROWS_PER_RING, 0, 0);
    lip(last, 1, true);
    for (let i = last * SKIN_ROWS_PER_RING; i >= 0; i--) addRow(i / SKIN_ROWS_PER_RING, BODY, 1);
    lip(0, -1, false);
    addRow(0, 0, 0);

    const mesh = new Mesh('fleshWall', this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.setVerticesData('flow', flow, false, 4);
    mesh.setVerticesData('tangentWay', ways, false, 3);
    mesh.material = material;
    mesh.parent = this.root;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  private buildValve(
    valve: TunnelValve,
    flesh: (name: string, vertexSource: string, attributes: string[]) => ShaderMaterial,
  ): Valve {
    const material = flesh('fleshValve', VALVE_VERTEX, ['position']);
    const ring = this.tunnel.rings[valve.ring];
    if (ring) {
      material.setVector3('center', ring.center);
      material.setVector3('side', ring.side);
      material.setVector3('up', ring.up);
      material.setVector3('way', ring.tangent);
    }
    const positions: number[] = [];
    const indices: number[] = [];
    const around = AROUND;
    for (let i = 0; i <= VALVE_ROWS * 2; i++) {
      const t = i / VALVE_ROWS - 1;
      // Rows gather at the lip, where the surface turns over.
      const share = Math.abs(t) ** 1.7;
      for (let k = 0; k <= around; k++) positions.push(share, k / around, t < 0 ? -1 : 1);
      if (i === 0) continue;
      const a = (i - 1) * (around + 1);
      const b = i * (around + 1);
      for (let k = 0; k < around; k++)
        indices.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    }
    const mesh = new Mesh('fleshValve', this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.parent = this.root;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    // Materials keep the vector itself, so each valve needs its own.
    const shape = new Vector4();
    material.setVector4('valve', shape);
    return { mesh, material, valve, shape };
  }

  private buildLanterns(): { mesh: Mesh; material: ShaderMaterial; buffer: Buffer } {
    const { scene, tunnel } = this;
    const material = new ShaderMaterial(
      'fleshLantern',
      scene,
      { vertexSource: LANTERN_VERTEX, fragmentSource: LANTERN_FRAGMENT },
      {
        attributes: ['position', 'place', 'look'],
        uniforms: ['world', 'viewProjection', 'time', 'eye', 'glowColor', 'haze'],
        samplers: ['volume'],
      },
    );
    material.setTexture('volume', this.volume);
    material.setColor3('glowColor', GLOW);
    material.setVector4('haze', new Vector4(HAZE.r, HAZE.g, HAZE.b, HAZE_PER_METRE));
    material.backFaceCulling = false;
    const mesh = new Mesh('fleshLantern', scene);
    CreateSphereVertexData({ segments: 12, diameter: 2 }).applyToMesh(mesh);
    const values = new Float32Array(tunnel.lanterns.length * 8);
    tunnel.lanterns.forEach(({ position, normal, size, phase }, i) => {
      values.set(
        [position.x, position.y, position.z, size, normal.x, normal.y, normal.z, phase],
        i * 8,
      );
    });
    const buffer = new Buffer(scene.getEngine(), values, false, 8, false, true);
    mesh.setVerticesBuffer(buffer.createVertexBuffer('place', 0, 4, 8, true));
    mesh.setVerticesBuffer(buffer.createVertexBuffer('look', 4, 4, 8, true));
    mesh.forcedInstanceCount = tunnel.lanterns.length;
    mesh.material = material;
    mesh.parent = this.root;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return { mesh, material, buffer };
  }

  private buildSpores(): { quads: InstancedQuads<'seed'>; material: ShaderMaterial } {
    const material = new ShaderMaterial(
      'fleshSpores',
      this.scene,
      { vertexSource: SPORE_VERTEX, fragmentSource: SPORE_FRAGMENT },
      {
        attributes: ['position', 'seed'],
        uniforms: [
          'viewProjection',
          'eye',
          'right',
          'up',
          'time',
          'pixel',
          'strength',
          'glowColor',
        ],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_ONEONE;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.setColor3('glowColor', GLOW);
    const quads = new InstancedQuads('fleshSpores', SPORES, { seed: 4 }, material, this.scene);
    const rng = new Rng(`${this.tunnel.seed}/spores`);
    for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
    quads.upload(SPORES);
    return { quads, material };
  }
}

/** Cross section between two rings. `at` counts rings and may be fractional. */
function blendRings(rings: readonly TunnelRing[], at: number): TunnelRing {
  const i = Math.min(rings.length - 2, Math.max(0, Math.floor(at)));
  const before = rings[Math.max(0, i - 1)];
  const a = rings[i];
  const b = rings[i + 1];
  const after = rings[Math.min(rings.length - 1, i + 2)];
  if (!before || !a || !b || !after) throw new Error('A tunnel needs at least two rings');
  const t = at - i;
  const tangent = Vector3.Lerp(a.tangent, b.tangent, t).normalize();
  const side = Vector3.Lerp(a.side, b.side, t);
  side.subtractInPlace(tangent.scale(Vector3.Dot(side, tangent))).normalize();
  return {
    center: Vector3.CatmullRom(before.center, a.center, b.center, after.center, t),
    tangent,
    side,
    up: Vector3.Cross(tangent, side),
    radius: a.radius + (b.radius - a.radius) * t * t * (3 - 2 * t),
  };
}

const local = new Vector3();
const back = new Quaternion();
