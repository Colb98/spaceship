import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import '@babylonjs/core/Meshes/instancedMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { HULL_STATE_KIND } from '@/view/materials/HullMaterial';
import type { HullPaint } from '@/view/materials/HullMaterial';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import { HullTextures } from '@/view/materials/HullTextures';
import { SHELL_SIDES } from '@/world/gen/places/OctShell';
import type { Placement } from '@/world/gen/places/place';
import {
  CELL_LENGTH,
  INNER_ACROSS,
  innerIndex,
  leavesSection,
  onShell,
  TUNNEL_APOTHEM,
} from '@/world/gen/places/wreckMothership';
import type { Mothership, MothershipSection } from '@/world/gen/places/wreckMothership';

import { DepthFirst } from './DepthFirst';
import { HullMeshBuilder, LIGHT, SURFACE } from './HullMeshBuilder';
import { addCable, buildFrames, buildOuter, buildTunnel } from './mothershipGeometry';
import { LAMP_COUNT, PlaceHullMaterial, PlaceLight, ROOM_COUNT } from './PlaceHullMaterial';
import { PlaceShadow } from './PlaceShadow';
import type { PlaceView, Shelter } from './PlaceView';

/** Bleached fleet paint over dark frames, eaten by a hundred years of dust. */
const PAINT: Partial<HullPaint> = {
  primary: new Color3(0.3, 0.3, 0.285),
  secondary: new Color3(0.075, 0.08, 0.085),
  accent: new Color3(0.42, 0.17, 0.045),
  marking: new Color3(0.02, 0.022, 0.024),
  lamp: new Color3(1, 0.72, 0.42),
  lampIntensity: 0.9,
  wear: 0.85,
  grime: 1,
  detailScale: 4.5,
};
/** Emergency lights. Amber and cold white: red belongs to the warnings of attacks. */
const WARM = new Color3(1, 0.5, 0.13);
const COLD = new Color3(0.55, 0.8, 1);
const LAMP_REACH = 110;
const LAMP_POWER = 34;
/** Faint light of the ship itself on the walls around it. */
const SHIP_GLOW = new Color3(0.5, 0.72, 1);
const SHIP_REACH = 75;
const SHIP_POWER = 7;
/** Share of the lamps' light that reaches the ship. */
const SHIP_SHARE = 0.011;
/** Rays that decide how much sky a plate sees. */
const SKY_RAYS = 40;
const SHADOW_SIZE = 4096;
/** The last lamp of the shader follows the ship. */
const WALL_LAMPS = LAMP_COUNT - 1;

interface LampState {
  position: Vector3;
  isWarm: boolean;
  phase: number;
  state: Vector4;
  distance: number;
}

/** Draws the dead carrier: walls, ribs, wreckage and lights, with the sun falling in. */
export class MothershipView implements PlaceView {
  readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };

  private readonly root: TransformNode;
  private readonly light = new PlaceLight();
  private readonly meshes: Mesh[] = [];
  private readonly lamps: LampState[] = [];
  private readonly nearest: LampState[] = [];
  private readonly rooms: { from: Vector3; axis: Vector3; length: number; distance: number }[] = [];
  private readonly toSunLocal = new Vector3();
  private readonly materials: PlaceHullMaterial[] = [];
  private shadow: PlaceShadow | null = null;
  private readonly depth: DepthFirst;
  private time = 0;

  private constructor(
    private readonly scene: Scene,
    readonly ship: Mothership,
    private readonly placement: Readonly<Placement>,
    private readonly toSun: Vector3,
    private readonly textures: HullTextures,
    private readonly ownsTextures: boolean,
    private readonly quality: QualityLevel,
  ) {
    this.depth = new DepthFirst(scene);
    this.root = new TransformNode('wreckMothership', scene);
    this.root.position.copyFrom(placement.position);
    this.root.rotationQuaternion = placement.rotation.clone();
    toSun.applyRotationQuaternionToRef(Quaternion.Inverse(placement.rotation), this.toSunLocal);
  }

  /**
   * Builds the wreck and draws its shadow map. `sunColor` is the light on a white surface.
   * Pass the textures of the model library to share them.
   */
  static async create(
    scene: Scene,
    ship: Mothership,
    placement: Readonly<Placement>,
    sun: { direction: Vector3; color: Color3 },
    textures?: HullTextures,
    quality: QualityLevel = 'high',
  ): Promise<MothershipView> {
    const own = textures ?? new HullTextures(scene);
    const view = new MothershipView(scene, ship, placement, sun.direction, own, !textures, quality);
    await view.build(sun.color);
    return view;
  }

  update(dt: number, focus: Vector3): void {
    this.time += dt;
    for (const material of this.materials) material.time = this.time;
    const eye = this.scene.activeCamera?.globalPosition;
    if (eye) this.depth.update(eye);
    this.updateLamps(focus);
    this.updateRooms(focus);
    this.updateShelter(focus, dt);
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    for (const material of this.materials) material.dispose();
    this.shadow?.dispose();
    this.depth.dispose();
    if (this.ownsTextures) this.textures.dispose();
    this.root.dispose();
  }

  private async build(sunColor: Color3): Promise<void> {
    const { scene, ship, light, placement, toSun } = this;
    const hull = this.material('wreckHull', PAINT);
    const plain: Mesh[] = [];
    const copies: { mesh: Mesh; node: TransformNode; state: Vector4 }[] = [];
    ship.sections.forEach((section, index) => {
      const rng = new Rng(`${ship.seed}/view-${String(index)}`);
      const node = new TransformNode('wreckSection', scene);
      node.parent = this.root;
      node.position.copyFrom(section.position);
      node.rotationQuaternion = section.rotation.clone();
      const sky = measureSky(ship, section);
      const damage = rng.range(0.22, 0.38);
      const add = (builder: HullMeshBuilder, name: string, part: number): void => {
        if (builder.triangles === 0) return;
        builder.sortAlongZ();
        const mesh = builder.build(name, scene);
        mesh.parent = node;
        mesh.computeWorldMatrix(true);
        mesh.material = hull;
        plain.push(mesh);
        copies.push({ mesh, node, state: new Vector4(part, rng.next(), 1, 1) });
      };
      add(buildTunnel(ship.inner, section, sky, rng), 'wreckTunnel', damage);
      add(buildFrames(ship.inner, section, sky, rng), 'wreckFrames', 0.2);
      add(buildOuter(section, rng), 'wreckOuter', damage);
      this.addLamps(section, node);
      const world = node.computeWorldMatrix(true);
      this.rooms.push({
        from: Vector3.TransformCoordinates(new Vector3(0, 0, -section.length / 2), world),
        axis: Vector3.TransformNormal(Vector3.Forward(), world).normalize(),
        length: section.length,
        distance: 0,
      });
    });
    const tethers = new HullMeshBuilder();
    for (const cable of ship.tethers) addCable(tethers, cable, 14, 0.9);
    const mesh = tethers.build('wreckTethers', scene);
    mesh.parent = this.root;
    mesh.computeWorldMatrix(true);
    mesh.material = hull;
    plain.push(mesh);
    copies.push({ mesh, node: this.root, state: new Vector4(0, 0, 1, 1) });

    this.shadow = await PlaceShadow.create(
      scene,
      plain,
      placement.position,
      ship.radius,
      toSun,
      SHADOW_SIZE,
    );
    light.shadowMap = this.shadow.texture;
    light.shadowMatrix = this.shadow.matrix;
    light.toSun = toSun;
    light.shaftColor = sunColor;
    // Only instances carry the damage of the hull material, so the meshes just lend their
    // geometry. The shadow pass above needs them without instances.
    for (const { mesh: source } of copies) this.depth.add(source);
    for (const { mesh: source, node, state } of copies) {
      this.instance(source, node, state);
      source.isVisible = false;
    }
  }

  private material(name: string, paint: Partial<HullPaint>): PlaceHullMaterial {
    const material = new PlaceHullMaterial(
      name,
      this.scene,
      this.textures,
      paint,
      this.light,
      this.quality,
    );
    this.materials.push(material);
    return material;
  }

  private instance(mesh: Mesh, parent: TransformNode, state: Vector4): InstancedMesh {
    if (!this.meshes.includes(mesh)) {
      mesh.registerInstancedBuffer(HULL_STATE_KIND, 4);
      mesh.instancedBuffers[HULL_STATE_KIND] = new Vector4(0, 0, 1, 1);
      this.meshes.push(mesh);
    }
    const instance = mesh.createInstance(mesh.name);
    instance.instancedBuffers[HULL_STATE_KIND] = state;
    instance.parent = parent;
    instance.isPickable = false;
    return instance;
  }

  private fixtures: { warm: Mesh; cold: Mesh } | null = null;

  private lampMeshes(): { warm: Mesh; cold: Mesh } {
    if (this.fixtures) return this.fixtures;
    const make = (name: string, strip: Color3): Mesh => {
      const builder = new HullMeshBuilder();
      const frame = { u: Vector3.Right(), v: Vector3.Up(), n: Vector3.Forward() };
      builder.box(new Vector3(0, 0, -0.3), frame, new Vector3(2.1, 0.6, 0.4), 0.12, {
        code: SURFACE.machinery,
        tone: 3,
      });
      for (const x of [-0.95, 0.95]) {
        builder.plate(new Vector3(x, 0, 0.1), frame, 0.75, 0.32, 0.12, 0.05, {
          code: LIGHT.strip,
          light: 1,
        });
      }
      const mesh = builder.build(name, this.scene);
      mesh.material = this.material(name, { ...PAINT, strip, stripIntensity: 9, detailScale: 1 });
      mesh.isVisible = false;
      return mesh;
    };
    this.fixtures = { warm: make('wreckLampWarm', WARM), cold: make('wreckLampCold', COLD) };
    return this.fixtures;
  }

  private addLamps(section: MothershipSection, node: TransformNode): void {
    const { warm, cold } = this.lampMeshes();
    for (const { position, normal, isWarm, isDead, phase } of section.lamps) {
      const state = new Vector4(0, 0, 0, 1);
      const instance = this.instance(isWarm ? warm : cold, node, state);
      instance.position.copyFrom(position);
      const along = Vector3.Forward();
      instance.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(
        Vector3.Cross(along, normal),
        along,
        normal,
      );
      if (isDead) continue;
      instance.computeWorldMatrix(true);
      this.lamps.push({
        position: instance
          .getAbsolutePosition()
          .add(
            normal
              .applyRotationQuaternion(section.rotation)
              .applyRotationQuaternion(this.placement.rotation)
              .scale(1.6),
          ),
        isWarm,
        phase,
        state,
        distance: 0,
      });
    }
  }

  private updateLamps(focus: Vector3): void {
    const { lamps, nearest, light } = this;
    nearest.length = 0;
    for (const lamp of lamps) {
      lamp.distance = Vector3.DistanceSquared(lamp.position, focus);
      lamp.state.z = flicker(this.time, lamp.phase);
      // Insertion into a short sorted list, instead of sorting all lamps.
      let at = nearest.length;
      while (at > 0 && (nearest[at - 1]?.distance ?? 0) > lamp.distance) at--;
      if (at >= WALL_LAMPS) continue;
      if (nearest.length < WALL_LAMPS) nearest.push(lamp);
      for (let i = nearest.length - 1; i > at; i--) nearest[i] = nearest[i - 1] ?? lamp;
      nearest[at] = lamp;
    }
    for (let i = 0; i < WALL_LAMPS; i++) {
      const lamp = nearest[i];
      const o = i * 4;
      if (!lamp) {
        light.lamps[o + 3] = 0;
        continue;
      }
      light.lamps[o] = lamp.position.x;
      light.lamps[o + 1] = lamp.position.y;
      light.lamps[o + 2] = lamp.position.z;
      light.lamps[o + 3] = LAMP_REACH;
      const color = lamp.isWarm ? WARM : COLD;
      // The farthest ones fade in, so none of them jumps when the choice changes.
      const last = nearest[WALL_LAMPS - 1]?.distance ?? Infinity;
      const edge = Math.min(1, Math.max(0, (Math.sqrt(last) - Math.sqrt(lamp.distance)) / 14));
      const power = LAMP_POWER * lamp.state.z * edge;
      light.lampColors[o] = color.r * power;
      light.lampColors[o + 1] = color.g * power;
      light.lampColors[o + 2] = color.b * power;
    }
    this.lightShip();
    const o = WALL_LAMPS * 4;
    focus.toArray(light.lamps, o);
    light.lamps[o + 3] = SHIP_REACH;
    light.lampColors[o] = SHIP_GLOW.r * SHIP_POWER;
    light.lampColors[o + 1] = SHIP_GLOW.g * SHIP_POWER;
    light.lampColors[o + 2] = SHIP_GLOW.b * SHIP_POWER;
  }

  /** Sum of the lamps at the ship, as a soft light from everywhere. */
  private lightShip(): void {
    const { nearest, light, shelter } = this;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < nearest.length; i++) {
      const lamp = nearest[i];
      if (!lamp) continue;
      const share = SHIP_SHARE / (1 + lamp.distance * 0.0012);
      r += (light.lampColors[i * 4] ?? 0) * share;
      g += (light.lampColors[i * 4 + 1] ?? 0) * share;
      b += (light.lampColors[i * 4 + 2] ?? 0) * share;
    }
    // Slower than the lamps flicker: light from many walls evens out.
    shelter.glow.r += (r - shelter.glow.r) * 0.1;
    shelter.glow.g += (g - shelter.glow.g) * 0.1;
    shelter.glow.b += (b - shelter.glow.b) * 0.1;
  }

  /** The sections around the ship hold visible dust. */
  private updateRooms(focus: Vector3): void {
    const { rooms, light } = this;
    for (const room of rooms) {
      probe
        .copyFrom(room.axis)
        .scaleInPlace(room.length / 2)
        .addInPlace(room.from);
      room.distance = Vector3.DistanceSquared(probe, focus);
    }
    rooms.sort(byDistance);
    for (let i = 0; i < ROOM_COUNT; i++) {
      const room = rooms[i];
      if (!room) continue;
      room.from.toArray(light.rooms, i * 8);
      light.rooms[i * 8 + 3] = 1 / (TUNNEL_APOTHEM + 3) ** 2;
      room.axis.toArray(light.rooms, i * 8 + 4);
      light.rooms[i * 8 + 7] = room.length;
    }
  }

  /** Light that reaches the ship of the player, smoothed over a moment. */
  private updateShelter(focus: Vector3, dt: number): void {
    focus.subtractToRef(this.placement.position, local);
    Quaternion.InverseToRef(this.placement.rotation, back);
    local.applyRotationQuaternionInPlace(back);
    let sun = 1;
    let sky = 1;
    for (const section of this.ship.sections) {
      local.subtractToRef(section.position, inside);
      Quaternion.InverseToRef(section.rotation, back);
      inside.applyRotationQuaternionInPlace(back);
      const { halfWidth, halfHeight } = section.outer;
      if (
        Math.abs(inside.z) > section.length / 2 ||
        Math.abs(inside.x) > halfWidth ||
        Math.abs(inside.y) > halfHeight
      ) {
        continue;
      }
      this.toSunLocal.applyRotationQuaternionToRef(back, way);
      let seen = 0;
      for (const [x, y, z] of SPREAD) {
        probe.copyFrom(inside).addInPlaceFromFloats(x, y, z);
        if (leavesSection(this.ship, section, probe, way)) seen++;
      }
      sun = seen / SPREAD.length;
      const end = section.length / 2 - Math.abs(inside.z);
      sky = 0.45 + 0.55 * Math.max(0, 1 - end / 60);
    }
    const blend = 1 - Math.exp(-dt / 0.12);
    this.shelter.sun += (sun - this.shelter.sun) * blend;
    this.shelter.sky += (sky - this.shelter.sky) * blend;
  }
}

/** Places around the ship from which the sun is looked for. */
const SPREAD = [
  [0, 0, 0],
  [4, 0, 0],
  [-4, 0, 0],
  [0, 3, 0],
  [0, -3, 0],
  [0, 0, 5],
  [0, 0, -5],
] as const;

const byDistance = (a: { distance: number }, b: { distance: number }): number =>
  a.distance - b.distance;
const local = new Vector3();
const inside = new Vector3();
const way = new Vector3();
const probe = new Vector3();
const back = new Quaternion();

/** Failing power: mostly on, with short drops and now and then a longer one. */
function flicker(time: number, phase: number): number {
  const slow = Math.sin(time * 0.7 + phase) + Math.sin(time * 0.43 + phase * 2.1);
  if (slow > 1.45) return 0.05;
  const buzz = Math.sin(time * 31 + phase * 7) * Math.sin(time * 17.3 + phase * 3);
  const drop = Math.sin(time * 2.3 + phase * 5) > 0.82 && buzz > 0 ? 0.25 : 1;
  return drop * (0.86 + 0.14 * buzz);
}

/** Share of the sky seen from the middle of each wall plate, by `innerIndex`. */
function measureSky(ship: Mothership, section: MothershipSection): Float32Array {
  const sky = new Float32Array(section.innerPlates.length);
  const directions = Array.from({ length: SKY_RAYS }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SKY_RAYS;
    const r = Math.sqrt(1 - y * y);
    return new Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963));
  });
  for (let row = 0; row < section.cells; row++) {
    for (let side = 0; side < SHELL_SIDES; side++) {
      const wall = ship.inner.sides[side];
      if (!wall) continue;
      for (let a = 0; a < INNER_ACROSS; a++) {
        const z = (row + 0.5) * CELL_LENGTH - section.length / 2;
        const from = onShell(ship.inner, side, (a + 0.5) / INNER_ACROSS, z, -1);
        let free = 0;
        let total = 0;
        for (const direction of directions) {
          const face = -(direction.x * wall.nx + direction.y * wall.ny);
          if (face <= 0) continue;
          total += face;
          if (leavesSection(ship, section, from, direction)) free += face;
        }
        sky[innerIndex(row, side, a)] = free / total;
      }
    }
  }
  return sky;
}
