import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { GameEvents } from '@/contracts/events';
import type { Telegraph } from '@/contracts/telegraph';
import { ThrownBlock } from '@/gameplay/enemies/ThrownBlock';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import type { MissionMarker } from '@/gameplay/Mission';
import type { World } from '@/gameplay/World';
import type { ModelInstance } from '@/view/ModelLibrary';
import { SpotTracker } from '@/view/SpotTracker';
import { emitExplosion } from '@/vfx/explosions';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { VfxDirector } from '@/vfx/VfxDirector';
import type { VfxLayer } from '@/vfx/VfxLayer';
import { VolumeKit } from '@/vfx/VolumeKit';
import type { SkyWindow } from '@/world/render/SkyWindow';

import { Abilities } from './Abilities';
import { BastionViews } from './BastionViews';
import { Boulders } from './Boulders';
import { Clouds } from './Clouds';
import { CrownMachines } from './CrownMachines';
import { CruiserViews } from './CruiserViews';
import { Crystals } from './Crystals';
import { Domes } from './Domes';
import { EclipseViews } from './EclipseViews';
import { ForgeViews } from './ForgeViews';
import { Frost } from './Frost';
import { Gravity } from './Gravity';
import { Roster } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import { HeavyGuns } from './HeavyGuns';
import { HullMarks } from './HullMarks';
import { JammingZones } from './JammingZones';
import { LightPaths } from './LightPaths';
import { MoltenMetal } from './MoltenMetal';
import { Passages } from './Passages';
import { Portals } from './portals/Portals';
import { PrismViews } from './PrismViews';
import { Pulses } from './Pulses';
import { RadarGazes } from './RadarGazes';
import { RiftAnchors } from './RiftAnchors';
import { RiftJumps } from './RiftJumps';
import { RiftRunners } from './RiftRunners';
import { Searchlights } from './Searchlights';
import { StormMachines } from './StormMachines';
import { TaskMarks } from './TaskMarks';
import { Torpedoes } from './Torpedoes';
import { WeakSpotMarks } from './WeakSpotMarks';
import { WeaverViews } from './WeaverViews';
import { Weather } from './Weather';

export interface HazardViewOptions {
  quality: QualityLevel;
  /** Prefiltered sky of the star system: clouds and ice take their colours from it. */
  skyLight?: BaseTexture | null;
  hasModel?: (kind: string) => boolean;
  createModel?: (kind: string) => ModelInstance | null;
  camera?: Camera;
  /** From `SystemView.createWindow`. Without it portals and lenses stay unseen. */
  window?: SkyWindow;
  isSolid?: (mesh: AbstractMesh) => boolean;
  /** Marks of the mission, the list that it keeps up to date. */
  markers?: readonly MissionMarker[];
}

/**
 * Makes the special phenomena of the chapters visible: fog, storms, molten metal, folded light.
 * It watches the hazards, the visibility and the entities of a world, and draws inside the
 * frame of the effects director.
 */
export class HazardViews implements VfxLayer {
  readonly volumes: VolumeKit;
  /** What of the large enemies can be shot now. The HUD reads it as well. */
  readonly spots: SpotTracker;
  private readonly roster: Roster;
  private readonly views: HazardView[];
  private readonly crystals: Crystals;
  private readonly domes: Domes;
  private readonly boulders: Boulders;
  private readonly weaver: WeaverViews;
  private readonly gazes: RadarGazes;
  private readonly guns: HeavyGuns;
  private readonly bastion: BastionViews;
  private readonly cruiser: CruiserViews;
  private readonly eclipse: EclipseViews;
  private readonly crown: CrownMachines;
  private readonly tasks: TaskMarks;
  /** Views that draw some attacks in their own way. The first one that wants it gets it. */
  private readonly claimants: readonly { claims(telegraph: Telegraph): boolean }[];

  constructor(
    private readonly world: World,
    private readonly vfx: VfxDirector,
    options: HazardViewOptions,
  ) {
    const { quality, skyLight = null, hasModel = () => false } = options;
    this.volumes = new VolumeKit(vfx.frame, skyLight, vfx.depth, quality);
    this.roster = new Roster(world);
    this.spots = new SpotTracker(world);
    const context: HazardContext = {
      world,
      vfx,
      kit: vfx.kit,
      volumes: this.volumes,
      roster: this.roster,
      hasModel,
      createModel: options.createModel ?? (() => null),
      quality,
      camera: options.camera ?? null,
      window: options.window ?? null,
      isSolid: options.isSolid ?? (() => false),
    };
    const pulses = new Pulses(context);
    const frost = new Frost(context);
    const forge = new ForgeViews(context);
    const prism = new PrismViews(context);
    this.crystals = new Crystals(context);
    this.domes = new Domes(context);
    this.boulders = new Boulders(context);
    this.weaver = new WeaverViews(context);
    this.gazes = new RadarGazes(context);
    this.guns = new HeavyGuns(context);
    this.bastion = new BastionViews(context, pulses);
    this.cruiser = new CruiserViews(context);
    this.eclipse = new EclipseViews(context);
    this.crown = new CrownMachines(context, pulses);
    const { markers = [] } = options;
    this.spots.markers = markers;
    this.tasks = new TaskMarks(context, markers);
    this.views = [
      new Clouds(context),
      pulses,
      new Searchlights(context),
      new JammingZones(context),
      frost,
      new MoltenMetal(context),
      forge,
      new LightPaths(context),
      this.crystals,
      prism,
      new Weather(context),
      new StormMachines(context),
      new RiftJumps(context),
      new Portals(context),
      new Passages(context),
      this.domes,
      this.boulders,
      new Gravity(context),
      new RiftAnchors(context),
      new RiftRunners(context),
      this.weaver,
      this.gazes,
      this.guns,
      this.bastion,
      this.cruiser,
      this.eclipse,
      this.crown,
      new Torpedoes(context),
      new Abilities(context, pulses),
      new HullMarks(context),
      this.tasks,
      new WeakSpotMarks(context, this.spots),
    ];
    this.claimants = [
      frost,
      forge,
      prism,
      this.crystals,
      this.weaver,
      this.crown,
      { claims: (t) => this.shatters(t) },
    ];
    vfx.addLayer(this);
  }

  /** Metres per second that walls close by add to the feeling of speed, for the camera. */
  get rush(): number {
    return this.bastion.rush;
  }

  /** Whether the shadows that keep a storm off are marked. */
  set showsCover(isShown: boolean) {
    this.tasks.showsCover = isShown;
  }

  onLanding(telegraph: Telegraph): boolean {
    return this.claimants.some((view) => view.claims(telegraph));
  }

  onExplosion(event: GameEvents['explosion']): boolean {
    return (
      this.crystals.holdsTogether(event) ||
      this.boulders.shatters(event) ||
      this.bastion.shatters(event) ||
      this.eclipse.shatters(event) ||
      this.crown.shatters(event)
    );
  }

  onHit(event: GameEvents['hit']): boolean {
    return this.domes.shows(event) || this.cruiser.shows(event);
  }

  onShield(event: GameEvents['shieldChanged']): boolean {
    return this.domes.owns(event) || this.cruiser.owns(event);
  }

  onBeam(event: GameEvents['beamFired']): boolean {
    this.guns.recoil(event);
    return this.weaver.draws(event) || this.bastion.draws(event) || this.eclipse.draws(event);
  }

  update(blend: number, dt: number): void {
    const { volumes, vfx } = this;
    const { now } = vfx.frame;
    volumes.begin();
    for (const view of this.views) view.update(now, dt, blend);
    volumes.end();
    // Rocks cost a pass of their own, so they join the depth map only while something needs it.
    if (vfx.depth) {
      vfx.depth.hasShaped =
        volumes.clouds.isActive || volumes.shells.hasTrail || this.gazes.isActive;
    }
  }

  warmUp(): void {
    this.volumes.warmUp();
    for (const view of this.views) view.warmUp?.();
  }

  /** Ice breaks, it does not burn: hurled blocks, and the ring of the Leviathan as it closes. */
  private shatters({ shape, ownerId }: Telegraph): boolean {
    if (shape.kind !== 'sphere') return false;
    const owner = this.world.entity(ownerId);
    const isIce = owner instanceof ThrownBlock && owner.surface === 'ice';
    if (!isIce && !(owner instanceof Leviathan)) return false;
    const { center, radius } = shape;
    const { kit, birth } = this.vfx;
    emitExplosion(kit, {
      birth,
      position: center,
      velocity: Vector3.ZeroReadOnly,
      size: radius / 4.6,
      surface: 'ice',
      isExact: true,
    });
    this.vfx.feelBlast(center, radius * 0.4, 0.9);
    return true;
  }

  dispose(): void {
    for (const view of this.views) view.dispose?.();
    this.spots.dispose();
    this.roster.dispose();
    this.volumes.dispose();
  }
}
