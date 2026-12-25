import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import type { Telegraph } from '@/contracts/telegraph';
import { ThrownBlock } from '@/gameplay/enemies/ThrownBlock';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import type { World } from '@/gameplay/World';
import { emitExplosion } from '@/vfx/explosions';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { VfxDirector } from '@/vfx/VfxDirector';
import type { VfxLayer } from '@/vfx/VfxLayer';
import { VolumeKit } from '@/vfx/VolumeKit';

import { Abilities } from './Abilities';
import { Clouds } from './Clouds';
import { Crystals } from './Crystals';
import { ForgeViews } from './ForgeViews';
import { Frost } from './Frost';
import { Roster } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import { HullMarks } from './HullMarks';
import { JammingZones } from './JammingZones';
import { LightPaths } from './LightPaths';
import { MoltenMetal } from './MoltenMetal';
import { PrismViews } from './PrismViews';
import { Pulses } from './Pulses';
import { RiftJumps } from './RiftJumps';
import { Searchlights } from './Searchlights';
import { StormMachines } from './StormMachines';
import { Weather } from './Weather';

export interface HazardViewOptions {
  quality: QualityLevel;
  /** Prefiltered sky of the star system: clouds and ice take their colours from it. */
  skyLight?: BaseTexture | null;
  hasModel?: (kind: string) => boolean;
}

/**
 * Makes the special phenomena of the chapters visible: fog, storms, molten metal, folded light.
 * It watches the hazards, the visibility and the entities of a world, and draws inside the
 * frame of the effects director.
 */
export class HazardViews implements VfxLayer {
  readonly volumes: VolumeKit;
  private readonly roster: Roster;
  private readonly views: HazardView[];
  private readonly crystals: Crystals;
  /** Views that draw some attacks in their own way. The first one that wants it gets it. */
  private readonly claimants: readonly { claims(telegraph: Telegraph): boolean }[];

  constructor(
    private readonly world: World,
    private readonly vfx: VfxDirector,
    { quality, skyLight = null, hasModel = () => false }: HazardViewOptions,
  ) {
    this.volumes = new VolumeKit(vfx.frame, skyLight, vfx.depth, quality);
    this.roster = new Roster(world);
    const context: HazardContext = {
      world,
      vfx,
      kit: vfx.kit,
      volumes: this.volumes,
      roster: this.roster,
      hasModel,
    };
    const pulses = new Pulses(context);
    const frost = new Frost(context);
    const forge = new ForgeViews(context);
    const prism = new PrismViews(context);
    this.crystals = new Crystals(context);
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
      new Abilities(context, pulses),
      new HullMarks(context),
    ];
    this.claimants = [frost, forge, prism, this.crystals, { claims: (t) => this.shatters(t) }];
    vfx.addLayer(this);
  }

  onLanding(telegraph: Telegraph): boolean {
    return this.claimants.some((view) => view.claims(telegraph));
  }

  onExplosion(event: GameEvents['explosion']): boolean {
    return this.crystals.holdsTogether(event);
  }

  update(blend: number, dt: number): void {
    const { volumes, vfx } = this;
    const { now } = vfx.frame;
    volumes.begin();
    for (const view of this.views) view.update(now, dt, blend);
    volumes.end();
    // Rocks cost a pass of their own, so they join the depth map only while something needs it.
    if (vfx.depth) vfx.depth.hasShaped = volumes.clouds.isActive || volumes.shells.hasTrail;
  }

  warmUp(): void {
    this.volumes.warmUp();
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
    this.roster.dispose();
    this.volumes.dispose();
  }
}
