import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Material } from '@babylonjs/core/Materials/material';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';

import alienAceUrl from '@assets/models/alien_ace.glb?url';
import alienAnchorUrl from '@assets/models/alien_anchor.glb?url';
import alienBlinkerUrl from '@assets/models/alien_blinker.glb?url';
import alienBomberUrl from '@assets/models/alien_bomber.glb?url';
import alienCrownAnchorUrl from '@assets/models/alien_crown_anchor.glb?url';
import alienCourierUrl from '@assets/models/alien_courier.glb?url';
import alienCruiserUrl from '@assets/models/alien_cruiser.glb?url';
import alienDroneUrl from '@assets/models/alien_drone.glb?url';
import alienFrigateUrl from '@assets/models/alien_frigate.glb?url';
import alienInterceptorUrl from '@assets/models/alien_interceptor.glb?url';
import alienJammerUrl from '@assets/models/alien_jammer.glb?url';
import alienLancerUrl from '@assets/models/alien_lancer.glb?url';
import alienLeechUrl from '@assets/models/alien_leech.glb?url';
import alienMineUrl from '@assets/models/alien_mine.glb?url';
import alienMinelayerUrl from '@assets/models/alien_minelayer.glb?url';
import alienPhantomUrl from '@assets/models/alien_phantom.glb?url';
import alienPlateUrl from '@assets/models/alien_plate.glb?url';
import alienProjectorUrl from '@assets/models/alien_projector.glb?url';
import alienRadarUrl from '@assets/models/alien_radar.glb?url';
import alienSiegeGunUrl from '@assets/models/alien_siege_gun.glb?url';
import alienSmelterUrl from '@assets/models/alien_smelter.glb?url';
import alienStormcallerUrl from '@assets/models/alien_stormcaller.glb?url';
import alienSunshadeUrl from '@assets/models/alien_sunshade.glb?url';
import alienTurretUrl from '@assets/models/alien_turret.glb?url';
import alienWatcherUrl from '@assets/models/alien_watcher.glb?url';
import allyLanderUrl from '@assets/models/ally_lander.glb?url';
import bossBastionUrl from '@assets/models/boss_bastion.glb?url';
import bossBroodmotherUrl from '@assets/models/boss_broodmother.glb?url';
import bossEclipseUrl from '@assets/models/boss_eclipse.glb?url';
import bossEclipseHulkUrl from '@assets/models/boss_eclipse_hulk.glb?url';
import bossForgeTitanUrl from '@assets/models/boss_forge_titan.glb?url';
import bossLeviathanUrl from '@assets/models/boss_leviathan.glb?url';
import bossLeviathanBodyUrl from '@assets/models/boss_leviathan_body.glb?url';
import bossLeviathanTailUrl from '@assets/models/boss_leviathan_tail.glb?url';
import bossRiftweaverUrl from '@assets/models/boss_riftweaver.glb?url';
import burningTankUrl from '@assets/models/burning_tank.glb?url';
import forgeCoreUrl from '@assets/models/forge_core.glb?url';
import iceChunkUrl from '@assets/models/ice_chunk.glb?url';
import iceClampUrl from '@assets/models/ice_clamp.glb?url';
import mycelionCrownUrl from '@assets/models/mycelion_crown.glb?url';
import pickupCoreUrl from '@assets/models/pickup_core.glb?url';
import pickupScrapUrl from '@assets/models/pickup_scrap.glb?url';
import playerGunshipUrl from '@assets/models/player_gunship.glb?url';
import playerInterceptorUrl from '@assets/models/player_interceptor.glb?url';
import playerVanguardUrl from '@assets/models/player_vanguard.glb?url';
import projectileMissileUrl from '@assets/models/projectile_missile.glb?url';
import propBuoyUrl from '@assets/models/prop_buoy.glb?url';
import propEscapePodUrl from '@assets/models/prop_escape_pod.glb?url';
import propPortalUrl from '@assets/models/prop_portal.glb?url';
import propRelayUrl from '@assets/models/prop_relay.glb?url';
import propSensorUrl from '@assets/models/prop_sensor.glb?url';
import shipFreighterUrl from '@assets/models/ship_freighter.glb?url';
import shipTankerUrl from '@assets/models/ship_tanker.glb?url';
import slagBallUrl from '@assets/models/slag_ball.glb?url';
import stationFuelUrl from '@assets/models/station_fuel.glb?url';
import stationRepairUrl from '@assets/models/station_repair.glb?url';
// Chapter 5
import alienHaulerUrl from '@assets/models/alien_hauler.glb?url';
import alienBurningGlassUrl from '@assets/models/alien_burning_glass.glb?url';
import prismWardenMirrorUrl from '@assets/models/prism_warden_mirror.glb?url';
import bossPrismWardenUrl from '@assets/models/boss_prism_warden.glb?url';
import stationLighthouseUrl from '@assets/models/station_lighthouse.glb?url';
import prismMirrorUrl from '@assets/models/prism_mirror.glb?url';
import prismEchoUrl from '@assets/models/prism_echo.glb?url';
import prismResonantUrl from '@assets/models/prism_resonant.glb?url';
import prismWallUrl from '@assets/models/prism_wall.glb?url';
import propProbeUrl from '@assets/models/prop_probe.glb?url';
// Chapter 6
import bossRevenantUrl from '@assets/models/boss_revenant.glb?url';
import revenantDecoyUrl from '@assets/models/revenant_decoy.glb?url';
import alienHuskUrl from '@assets/models/alien_husk.glb?url';
import propScrapHeapUrl from '@assets/models/prop_scrap_heap.glb?url';
import alienScavengerUrl from '@assets/models/alien_scavenger.glb?url';
import propBlackBoxUrl from '@assets/models/prop_black_box.glb?url';
import propClampUrl from '@assets/models/prop_clamp.glb?url';
import propRecorderUrl from '@assets/models/prop_recorder.glb?url';
import propFuelCellUrl from '@assets/models/prop_fuel_cell.glb?url';
import propReactorUrl from '@assets/models/prop_reactor.glb?url';
import propJumpGateUrl from '@assets/models/prop_jump_gate.glb?url';
import propTurbineUrl from '@assets/models/prop_turbine.glb?url';
import propCollectorUrl from '@assets/models/prop_collector.glb?url';
import propSentryUrl from '@assets/models/prop_sentry.glb?url';
// Chapter 7
import alienLightningRodUrl from '@assets/models/alien_lightning_rod.glb?url';
import bossTempestGaleUrl from '@assets/models/boss_tempest_gale.glb?url';
import bossTempestSurgeUrl from '@assets/models/boss_tempest_surge.glb?url';
import gasCollectorUrl from '@assets/models/gas_collector.glb?url';
import propStormGateUrl from '@assets/models/prop_storm_gate.glb?url';

import {
  CanopyGlassMaterial,
  HULL_MASK_KIND,
  HULL_STATE_KIND,
  HullMaterial,
} from './materials/HullMaterial';
import type { HullPaint } from './materials/HullMaterial';
import { HullTextures } from './materials/HullTextures';
import { PAINTS } from './materials/paints';
import type { PaintName } from './materials/paints';
import { fetchModel } from './modelPacking';

interface ModelEntry {
  url: string;
  /** Livery it wears unless `create` is told otherwise. */
  paint: PaintName;
}

/** Every model of the game. The names are the file names in assets/models. */
const MODELS = {
  player_interceptor: { url: playerInterceptorUrl, paint: 'player' },
  player_gunship: { url: playerGunshipUrl, paint: 'player' },
  player_vanguard: { url: playerVanguardUrl, paint: 'player' },
  alien_drone: { url: alienDroneUrl, paint: 'alien' },
  alien_interceptor: { url: alienInterceptorUrl, paint: 'alien' },
  alien_courier: { url: alienCourierUrl, paint: 'alien' },
  alien_phantom: { url: alienPhantomUrl, paint: 'alienPhantom' },
  alien_bomber: { url: alienBomberUrl, paint: 'alienHeavy' },
  alien_lancer: { url: alienLancerUrl, paint: 'alienCrystal' },
  alien_stormcaller: { url: alienStormcallerUrl, paint: 'alienStorm' },
  alien_minelayer: { url: alienMinelayerUrl, paint: 'alienFlesh' },
  alien_leech: { url: alienLeechUrl, paint: 'alien' },
  alien_blinker: { url: alienBlinkerUrl, paint: 'alienRift' },
  alien_ace: { url: alienAceUrl, paint: 'alienAce' },
  alien_jammer: { url: alienJammerUrl, paint: 'alienFrost' },
  alien_watcher: { url: alienWatcherUrl, paint: 'alienFrostSmall' },
  alien_smelter: { url: alienSmelterUrl, paint: 'alienForge' },
  alien_sunshade: { url: alienSunshadeUrl, paint: 'alienForge' },
  alien_mine: { url: alienMineUrl, paint: 'alienSmall' },
  alien_frigate: { url: alienFrigateUrl, paint: 'alienWarship' },
  boss_broodmother: { url: bossBroodmotherUrl, paint: 'alienMother' },
  boss_leviathan: { url: bossLeviathanUrl, paint: 'alienFrost' },
  /** One link: the head pulls thirteen of them. `joint` and `iris` belong to every other one. */
  boss_leviathan_body: { url: bossLeviathanBodyUrl, paint: 'alienFrost' },
  boss_leviathan_tail: { url: bossLeviathanTailUrl, paint: 'alienFrost' },
  boss_forge_titan: { url: bossForgeTitanUrl, paint: 'alienForge' },
  /** Chapter 8. The claws are three copies of one part; the ring is made for a mouth of radius 1. */
  alien_anchor: { url: alienAnchorUrl, paint: 'alienRiftAnchor' },
  prop_portal: { url: propPortalUrl, paint: 'riftGate' },
  /** Teeth, thorns and roots of Mycelion; his body is drawn by LivingTunnelView. */
  mycelion_crown: { url: mycelionCrownUrl, paint: 'mycelion' },
  boss_riftweaver: { url: bossRiftweaverUrl, paint: 'alienRiftLarge' },
  /** Chapter 9. Machines of the fortress ring: the origin is the foot. */
  alien_turret: { url: alienTurretUrl, paint: 'alienCitadel' },
  alien_siege_gun: { url: alienSiegeGunUrl, paint: 'alienCitadel' },
  alien_projector: { url: alienProjectorUrl, paint: 'alienCitadel' },
  alien_radar: { url: alienRadarUrl, paint: 'alienCitadel' },
  /** A quarter four times and half a keel twice: `hull` is only one half of the middle. */
  alien_plate: { url: alienPlateUrl, paint: 'alienFortress' },
  alien_cruiser: { url: alienCruiserUrl, paint: 'alienFortress' },
  ally_lander: { url: allyLanderUrl, paint: 'lander' },
  boss_bastion: { url: bossBastionUrl, paint: 'alienFortress' },
  ice_chunk: { url: iceChunkUrl, paint: 'ice' },
  ice_clamp: { url: iceClampUrl, paint: 'iceClear' },
  forge_core: { url: forgeCoreUrl, paint: 'alienForgeSmall' },
  slag_ball: { url: slagBallUrl, paint: 'alienForgeSmall' },
  projectile_missile: { url: projectileMissileUrl, paint: 'small' },
  prop_buoy: { url: propBuoyUrl, paint: 'buoy' },
  prop_sensor: { url: propSensorUrl, paint: 'sensor' },
  prop_escape_pod: { url: propEscapePodUrl, paint: 'rescue' },
  prop_relay: { url: propRelayUrl, paint: 'sensor' },
  /** Three variants as parts: show one of `scrap_a`, `scrap_b`, `scrap_c`. */
  pickup_scrap: { url: pickupScrapUrl, paint: 'scrap' },
  pickup_core: { url: pickupCoreUrl, paint: 'alienSmall' },
  ship_freighter: { url: shipFreighterUrl, paint: 'freighter' },
  /** The hull of the freighter with pressure tanks instead of containers. */
  ship_tanker: { url: shipTankerUrl, paint: 'freighter' },
  station_fuel: { url: stationFuelUrl, paint: 'fuel' },
  station_repair: { url: stationRepairUrl, paint: 'repair' },
  // Chapter 5, Prism Expanse
  alien_hauler: { url: alienHaulerUrl, paint: 'prismHauler' },
  alien_burning_glass: { url: alienBurningGlassUrl, paint: 'prismWarden' },
  prism_warden_mirror: { url: prismWardenMirrorUrl, paint: 'prismWarden' },
  boss_prism_warden: { url: bossPrismWardenUrl, paint: 'prismWarden' },
  station_lighthouse: { url: stationLighthouseUrl, paint: 'lighthouse' },
  prism_mirror: { url: prismMirrorUrl, paint: 'prismMirror' },
  prism_echo: { url: prismEchoUrl, paint: 'prismEcho' },
  prism_resonant: { url: prismResonantUrl, paint: 'prismResonant' },
  prism_wall: { url: prismWallUrl, paint: 'prismWall' },
  prop_probe: { url: propProbeUrl, paint: 'probe' },
  // Chapter 6, Iron Graveyard
  boss_revenant: { url: bossRevenantUrl, paint: 'revenant' },
  revenant_decoy: { url: revenantDecoyUrl, paint: 'revenant' },
  alien_husk: { url: alienHuskUrl, paint: 'revenant' },
  prop_scrap_heap: { url: propScrapHeapUrl, paint: 'revenant' },
  alien_scavenger: { url: alienScavengerUrl, paint: 'scavenger' },
  prop_black_box: { url: propBlackBoxUrl, paint: 'fleetSmall' },
  prop_clamp: { url: propClampUrl, paint: 'fleetSmall' },
  prop_recorder: { url: propRecorderUrl, paint: 'fleetSmall' },
  prop_fuel_cell: { url: propFuelCellUrl, paint: 'fleetSmall' },
  prop_reactor: { url: propReactorUrl, paint: 'fleetReactor' },
  prop_jump_gate: { url: propJumpGateUrl, paint: 'fleetMachine' },
  prop_turbine: { url: propTurbineUrl, paint: 'fleetMachine' },
  prop_collector: { url: propCollectorUrl, paint: 'fleetMachine' },
  prop_sentry: { url: propSentryUrl, paint: 'fleetMachine' },
  // Chapter 7, Tempest Crown
  alien_lightning_rod: { url: alienLightningRodUrl, paint: 'stormRod' },
  boss_tempest_gale: { url: bossTempestGaleUrl, paint: 'tempestGale' },
  boss_tempest_surge: { url: bossTempestSurgeUrl, paint: 'tempestSurge' },
  gas_collector: { url: gasCollectorUrl, paint: 'collector' },
  prop_storm_gate: { url: propStormGateUrl, paint: 'stormGate' },
  // Chapter 10, Null Crown
  boss_eclipse: { url: bossEclipseUrl, paint: 'crown' },
  boss_eclipse_hulk: { url: bossEclipseHulkUrl, paint: 'crown' },
  alien_crown_anchor: { url: alienCrownAnchorUrl, paint: 'crownSmall' },
  /** Sits on the back of `ship_freighter` and `ship_tanker`. */
  burning_tank: { url: burningTankUrl, paint: 'burningTank' },
} as const satisfies Record<string, ModelEntry>;

export type ModelName = keyof typeof MODELS;

export const MODEL_NAMES = Object.keys(MODELS) as ModelName[];

/**
 * Geometry of one part, ready to be instanced. The origin is its pivot: the centre of its bounds
 * unless the model names another point, as turrets do with their base.
 */
interface PartSource {
  name: string;
  center: Vector3;
  radius: number;
  hull: Mesh | null;
  glass: Mesh | null;
  /** Set on copies, which share the geometry of another part: how they are turned at rest. */
  turn?: Quaternion;
}

interface PointSource {
  name: string;
  position: Vector3;
  rotation: Quaternion;
  radius: number;
}

interface ModelSource {
  parts: PartSource[];
  points: PointSource[];
  radius: number;
}

/**
 * Loads the ship, boss and station models and hands out copies of them. All copies of a part
 * that wear the same paint are drawn in one call, whatever their damage.
 */
export class ModelLibrary {
  private readonly textures: HullTextures;
  private readonly glass: CanopyGlassMaterial;
  private readonly paints = new Map<string, HullMaterial>();
  private readonly loading = new Map<ModelName, Promise<void>>();
  private readonly sources = new Map<ModelName, ModelSource>();
  /** Part geometry by model, part and paint. */
  private readonly painted = new Map<string, Mesh>();
  private seed = 0;

  constructor(private readonly scene: Scene) {
    this.textures = new HullTextures(scene);
    this.glass = new CanopyGlassMaterial('canopyGlass', scene);
    for (const [name, paint] of Object.entries(PAINTS)) this.definePaint(name, paint);
  }

  /** Adds or replaces a paint. Ships choose one by name in `create`. */
  definePaint(name: string, paint: Partial<HullPaint>): HullMaterial {
    const existing = this.paints.get(name);
    if (existing) {
      Object.assign(existing.paint, paint);
      return existing;
    }
    const material = new HullMaterial(`hull:${name}`, this.scene, this.textures, paint);
    this.paints.set(name, material);
    return material;
  }

  /** Loads a model once; later calls return the same promise. */
  load(name: ModelName): Promise<void> {
    let promise = this.loading.get(name);
    if (!promise) {
      promise = this.read(name);
      this.loading.set(name, promise);
    }
    return promise;
  }

  isLoaded(name: ModelName): boolean {
    return this.sources.has(name);
  }

  /** Places a copy of a loaded model in the scene, in its own livery or in the given paint. */
  create(name: ModelName, paint: string = MODELS[name].paint): ModelInstance {
    const source = this.sources.get(name);
    if (!source) throw new Error(`Model ${name} is not loaded`);
    const material = this.paints.get(paint);
    if (!material) throw new Error(`Paint ${paint} is not defined`);

    const root = new TransformNode(name, this.scene);
    root.rotationQuaternion = Quaternion.Identity();
    this.seed = (this.seed + 0.618034) % 1;
    const parts = new Map<string, ModelPart>();
    source.parts.forEach((part, index) => {
      const node = new TransformNode(part.name, this.scene);
      node.rotationQuaternion = Quaternion.Identity();
      node.position.copyFrom(part.center);
      node.parent = root;
      const seed = 0.02 + 0.96 * ((this.seed + index * 0.37) % 1);
      const state = new Vector4(0, seed, 1, 1);
      const meshes: InstancedMesh[] = [];
      const place = (geometry: Mesh | null, finish: Material): void => {
        if (!geometry) return;
        const original = this.paintedMesh(`${name}/${geometry.name}`, geometry, finish);
        const mesh = original.createInstance(part.name);
        mesh.instancedBuffers[HULL_STATE_KIND] = state;
        mesh.parent = node;
        // Not on the node: code poses that, starting from no rotation.
        if (part.turn) mesh.rotationQuaternion = part.turn.clone();
        mesh.isPickable = false;
        meshes.push(mesh);
      };
      place(part.hull, material);
      place(part.glass, this.glass);
      parts.set(part.name, new ModelPart(part.name, node, meshes, part.radius, state));
    });

    const points = new Map<string, TransformNode>();
    for (const point of source.points) {
      const node = new TransformNode(point.name, this.scene);
      node.position.copyFrom(point.position);
      node.rotationQuaternion = point.rotation.clone();
      node.scaling.setAll(point.radius);
      node.parent = root;
      points.set(point.name, node);
    }
    return new ModelInstance(root, parts, points, source.radius);
  }

  /** Advances flicker and embers. Call once per frame. */
  update(frameSeconds: number): void {
    for (const material of this.paints.values()) material.time += frameSeconds;
  }

  dispose(): void {
    for (const mesh of this.painted.values()) mesh.dispose();
    for (const source of this.sources.values()) {
      for (const part of source.parts) {
        if (part.turn) continue;
        part.hull?.dispose();
        part.glass?.dispose();
      }
    }
    for (const material of this.paints.values()) material.dispose();
    this.glass.dispose();
    this.textures.dispose();
  }

  private paintedMesh(key: string, geometry: Mesh, material: Material): Mesh {
    const id = `${key}/${material.name}`;
    let mesh = this.painted.get(id);
    if (!mesh) {
      mesh = geometry.clone(id);
      mesh.material = material;
      mesh.registerInstancedBuffer(HULL_STATE_KIND, 4);
      mesh.instancedBuffers[HULL_STATE_KIND] = new Vector4(0, 0, 1, 1);
      mesh.setEnabled(false);
      this.painted.set(id, mesh);
    }
    return mesh;
  }

  private async read(name: ModelName): Promise<void> {
    const bytes = await fetchModel(MODELS[name].url);
    const container = await LoadAssetContainerAsync(bytes, this.scene, {
      pluginExtension: '.glb',
    });
    const parts = new Map<string, { hull?: Baked; glass?: Baked }>();
    const points: PointSource[] = [];
    const copies: { of: string; name: string; center: Vector3; turn: Quaternion }[] = [];
    // The loader turns glTF space into Babylon's with a mirrored root. Bake that into the
    // vertices, so that nothing in the game ever meets a negative scale.
    for (const mesh of container.meshes) {
      if (!(mesh instanceof Mesh) || mesh.getTotalVertices() === 0) continue;
      // A part with glass arrives as two primitives under a node with the part's name.
      const holder = mesh.name.includes('_primitive') ? mesh.parent : null;
      const partName = holder?.name ?? mesh.name;
      const entry = parts.get(partName) ?? {};
      entry[mesh.material?.name === 'glass' ? 'glass' : 'hull'] = bake(mesh);
      parts.set(partName, entry);
    }
    for (const node of container.transformNodes) {
      if (node.getChildren().length > 0 || parts.has(node.name)) continue;
      const point = readPoint(node);
      const { copyOf, turn } = readExtras(node);
      if (!copyOf) points.push(point);
      else {
        const center = point.position;
        copies.push({
          of: copyOf,
          name: point.name,
          center,
          turn: new Quaternion(...(turn ?? [])),
        });
      }
    }

    let radius = 0;
    const partSources = [...parts].map(([partName, { hull, glass }]): PartSource => {
      const low = new Vector3(Infinity, Infinity, Infinity);
      const high = low.scale(-1);
      for (const baked of [hull, glass]) {
        if (!baked) continue;
        low.minimizeInPlace(baked.low);
        high.maximizeInPlace(baked.high);
      }
      const middle = low.add(high).scaleInPlace(0.5);
      const half = high.subtract(low).length() / 2;
      radius = Math.max(radius, middle.length() + half);
      const center = (hull ?? glass)?.pivot ?? middle;
      const build = (baked: Baked | undefined, suffix: string): Mesh | null =>
        baked ? createSource(`${partName}${suffix}`, baked, center, this.scene) : null;
      return {
        name: partName,
        center,
        radius: half + Vector3.Distance(center, middle),
        hull: build(hull, ''),
        glass: build(glass, '_glass'),
      };
    });
    for (const { of, ...copy } of copies) {
      const original = partSources.find((part) => part.name === of);
      if (!original) throw new Error(`Model ${name} copies a part ${of} that it does not have`);
      partSources.push({ ...original, ...copy });
      radius = Math.max(radius, copy.center.length() + original.radius);
    }
    container.dispose();
    this.sources.set(name, { parts: partSources, points, radius });
  }
}

/** One copy of a model. Move it with `root.position` and `root.rotationQuaternion`. */
export class ModelInstance {
  constructor(
    readonly root: TransformNode,
    readonly parts: ReadonlyMap<string, ModelPart>,
    /** Muzzles, nozzles, lights: +Z looks outwards, the scale is the radius. */
    readonly points: ReadonlyMap<string, TransformNode>,
    /** Distance from the origin to the farthest corner. */
    readonly radius: number,
  ) {}

  part(name: string): ModelPart {
    const part = this.parts.get(name);
    if (!part) throw new Error(`Model ${this.root.name} has no part ${name}`);
    return part;
  }

  point(name: string): TransformNode {
    const point = this.points.get(name);
    if (!point) throw new Error(`Model ${this.root.name} has no point ${name}`);
    return point;
  }

  /** Brightness of the neon strips of all parts, 1 is the designed level. */
  setStripGlow(level: number): void {
    for (const part of this.parts.values()) part.setStripGlow(level);
  }

  dispose(): void {
    // Parts may have been taken off the root, for example as wreckage.
    for (const part of this.parts.values()) part.node.dispose();
    this.root.dispose();
  }
}

/**
 * A part that can be damaged, hidden or broken off. Its node turns about the pivot of the part:
 * the base of a turret, otherwise the centre.
 */
export class ModelPart {
  constructor(
    readonly name: string,
    readonly node: TransformNode,
    readonly meshes: readonly InstancedMesh[],
    /** Radius of the bounding sphere around the node, in metres. */
    readonly radius: number,
    private readonly state: Vector4,
  ) {}

  private engineGlow = 1;
  /** See `setLure`. */
  lure = 0;

  get damage(): number {
    return this.state.x;
  }

  /**
   * Visible damage from 0 to 1. Up to about 0.3 scratches and chipped paint, then soot, from
   * 0.42 holes with glowing edges, above 0.45 strips go dark.
   */
  setDamage(amount: number): void {
    this.state.x = Math.min(1, Math.max(0, amount));
  }

  get stripGlow(): number {
    return this.state.z;
  }

  /** Brightness of the neon strips, 1 is the designed level. */
  setStripGlow(level: number): void {
    this.state.z = level;
  }

  /**
   * How much the part calls to be shot. 1: all of its light turns to gold and beats. -1: it is
   * covered, and its light is banked. 0 is its own look.
   */
  setLure(lure: number): void {
    // The shader reads it from the whole part of the random seed, which saves an attribute.
    this.lure = Math.min(1, Math.max(-1, lure));
    const steps = Math.round(Math.abs(this.lure) * LURE_STEPS);
    const seed = this.state.y - Math.floor(this.state.y);
    this.state.y = seed + (this.lure < 0 && steps > 0 ? LURE_STEPS + steps : steps);
  }

  /** Brightness of engine faces: 0 off, 1 cruise, about 1.8 boost. */
  setEngineGlow(level: number): void {
    this.engineGlow = level;
    if (this.state.w >= 0) this.state.w = level;
  }

  /** Dissolves the part: 0 is solid, 1 invisible but for a few sparks. */
  setCloak(amount: number): void {
    // The shader reads a negative engine level as the cloak, which saves a vertex attribute.
    this.state.w = amount > 0.01 ? -Math.min(1, amount) : this.engineGlow;
  }

  setVisible(isVisible: boolean): void {
    this.node.setEnabled(isVisible);
  }
}

interface Baked {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  mask: Uint8Array;
  indices: number[];
  low: Vector3;
  high: Vector3;
  pivot: Vector3 | null;
}

function bake(mesh: Mesh): Baked {
  const world = mesh.computeWorldMatrix(true);
  const read = (kind: string): Float32Array => {
    const data = mesh.getVerticesData(kind, false, true);
    if (!data) throw new Error(`Model part ${mesh.name} has no ${kind}`);
    return Float32Array.from(data);
  };
  const positions = read(VertexBuffer.PositionKind);
  const normals = read(VertexBuffer.NormalKind);
  // Scales are uniform, so normals only need the rotation and a new length.
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = low.scale(-1);
  for (let i = 0; i < positions.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(
      positions[i] ?? 0,
      positions[i + 1] ?? 0,
      positions[i + 2] ?? 0,
      world,
      scratch,
    );
    scratch.toArray(positions, i);
    low.minimizeInPlace(scratch);
    high.maximizeInPlace(scratch);
    Vector3.TransformNormalFromFloatsToRef(
      normals[i] ?? 0,
      normals[i + 1] ?? 0,
      normals[i + 2] ?? 0,
      world,
      scratch,
    );
    scratch.normalize().toArray(normals, i);
  }
  const indices = Array.from(mesh.getIndices() ?? []);
  if (!facesOutwards(positions, normals, indices)) {
    for (let i = 0; i < indices.length; i += 3) {
      const first = indices[i] ?? 0;
      indices[i] = indices[i + 1] ?? 0;
      indices[i + 1] = first;
    }
  }
  const mask = Uint8Array.from(read(VertexBuffer.ColorKind), (value) => Math.round(value * 255));
  const extras = readExtras(mesh);
  const uvScale = extras.uvScale ?? 1;
  const uvs = read(VertexBuffer.UVKind).map((value) => value * uvScale);
  return { positions, normals, uvs, mask, indices, low, high, pivot: readPivot(mesh, extras) };
}

/** What the exporter of art/scripts/shipkit.py notes on the node of a part. */
interface PartExtras {
  /** Texture coordinates are packed to -1..1: metres that 1 stands for. */
  uvScale?: number;
  /** In the space of the root node. */
  pivot?: [number, number, number];
  /** On an empty node: the part whose geometry stands here once more, turned by `turn`. */
  copyOf?: string;
  turn?: [number, number, number, number];
}

function readExtras(node: TransformNode): PartExtras {
  for (const holder of [node, node.parent]) {
    const metadata = holder?.metadata as { gltf?: { extras?: PartExtras } } | null;
    if (metadata?.gltf?.extras) return metadata.gltf.extras;
  }
  return {};
}

/** The pivot in game space: parts hang on one root, so its matrix converts it. */
function readPivot(mesh: Mesh, { pivot }: PartExtras): Vector3 | null {
  if (!pivot) return null;
  let root: Node = mesh;
  while (root.parent && root.parent.name !== '__root__') root = root.parent;
  return Vector3.TransformCoordinates(new Vector3(...pivot), root.getWorldMatrix());
}

/** Whether the winding agrees with the normals, by Babylon's convention. */
function facesOutwards(positions: Float32Array, normals: Float32Array, indices: number[]): boolean {
  const computed: number[] = [];
  VertexData.ComputeNormals(positions, indices, computed);
  let agreement = 0;
  for (let i = 0; i < normals.length; i++) agreement += (computed[i] ?? 0) * (normals[i] ?? 0);
  return agreement > 0;
}

function createSource(name: string, baked: Baked, center: Vector3, scene: Scene): Mesh {
  const { positions } = baked;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] ?? 0) - center.x;
    positions[i + 1] = (positions[i + 1] ?? 0) - center.y;
    positions[i + 2] = (positions[i + 2] ?? 0) - center.z;
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.normals = baked.normals;
  data.uvs = baked.uvs;
  data.indices = baked.indices;
  data.applyToMesh(mesh);
  mesh.setVerticesBuffer(
    new VertexBuffer(scene.getEngine(), baked.mask, HULL_MASK_KIND, {
      updatable: false,
      stride: 4,
      size: 4,
      type: VertexBuffer.UNSIGNED_BYTE,
      normalized: true,
      useBytes: true,
      takeBufferOwnership: true,
    }),
  );
  // Only its painted clones belong to the scene.
  scene.removeMesh(mesh);
  return mesh;
}

function readPoint(node: TransformNode): PointSource {
  const world = node.computeWorldMatrix(true);
  const outward = Vector3.TransformNormal(Vector3.Forward(), world).normalize();
  const up = Math.abs(outward.y) > 0.95 ? Vector3.Forward() : Vector3.Up();
  const right = Vector3.Cross(up, outward).normalize();
  return {
    name: node.name,
    position: world.getTranslation(),
    rotation: Quaternion.RotationQuaternionFromAxis(right, Vector3.Cross(outward, right), outward),
    radius: node.scaling.x,
  };
}

/** Steps from neutral to either end of `ModelPart.setLure`, as in the hull shader. */
const LURE_STEPS = 15;
const scratch = new Vector3();
