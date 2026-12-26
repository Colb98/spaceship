import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';

import type { AudioEngine } from '@/audio/AudioEngine';
import { SoundDirector } from '@/audio/SoundDirector';
import type { Music } from '@/audio/Music';
import type { HudState } from '@/contracts/hud';
import type { GameEngine } from '@/core/createEngine';
import { FixedLoop, STEP_SECONDS } from '@/core/FixedLoop';
import type { InputController } from '@/core/InputController';
import type { PilotCommand } from '@/contracts/command';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { Boss } from '@/gameplay/enemies/Boss';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import { buildLoadout } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';
import type { World } from '@/gameplay/World';
import { Hud, ShipHologram } from '@/ui';
import type { GameSettings } from '@/ui';
import { loadFlipbooks } from '@/vfx/flipbooks';
import type { Flipbooks } from '@/vfx/flipbooks';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import { SpaceDust } from '@/vfx/SpaceDust';
import { VfxDirector } from '@/vfx/VfxDirector';
import { CameraRig } from '@/view/CameraRig';
import { EntityViews } from '@/view/EntityViews';
import { HazardViews } from '@/view/hazards/HazardViews';
import { RockDepth } from '@/view/hazards/RockDepth';
import { HullMaterial } from '@/view/materials/HullMaterial';
import { LooseModels } from '@/view/LooseModels';
import { ModelLibrary } from '@/view/ModelLibrary';
import { PickupView } from '@/view/PickupView';
import { ProjectileView } from '@/view/ProjectileView';
import { ShipShadows } from '@/view/ShipShadows';
import { FLASH_COUNT } from '@/world/render/glsl/obstacle';
import { SystemView } from '@/world/render/SystemView';

import { HudStateBuilder } from './HudStateBuilder';
import { KeyGuide } from './KeyGuide';
import { lookOf, modelFor, modelsFor, PLAYER_PAINT } from './looks';
import { createMissionWorld } from './missionWorld';
import { paintShip } from './paintShip';
import { PlaceViews } from './PlaceViews';
import { ShipEffects } from './ShipEffects';
import { StormViews } from './StormViews';
import { Coach } from './Coach';
import { Rumble } from './Rumble';
import { WellViews } from './WellViews';

/** Factor on the aim assist while a game controller steers. */
const PAD_ASSIST = 1.7;
const SKY_LIGHT = 2.1;
/** From here on space may be folded. Seeing through it takes shaders that others need not load. */
const RIFT_CHAPTER = 8;
/** Turns the light of an effect into what the shader of the rocks expects for the same picture. */
const ROCK_LIGHT = 5.5;
/** Real seconds between the end of the mission and the result screen. */
const ENDING_SECONDS = { won: 3.2, lost: 3.4 } as const;

export interface MissionSetup {
  def: MissionDef;
  hangar: Hangar;
  settings: Readonly<GameSettings>;
  difficulty: Difficulty;
  wallet: { scrap: number; cores: number };
  overlay: HTMLElement;
  input: InputController;
  audio: AudioEngine | null;
  music: Music | null;
  /** Controls that were explained already; new ones are added. */
  lessons: Set<string>;
  onTaught: () => void;
  onProgress: (share: number) => void;
}

/** Numbers for the result screen. */
export interface MissionStats {
  shots: number;
  hits: number;
  partsBroken: number;
  /** What did the last damage to the player. */
  lastDamage: string;
}

/** One mission on screen: the simulation together with everything that shows it. */
export class MissionScene {
  isPaused = false;
  /** Replaces the player at the controls, for tests and recordings. */
  pilot: ((dt: number) => Readonly<PilotCommand>) | null = null;
  /** Called once, a few seconds after the mission was won or lost. */
  onEnded: ((mission: Mission) => void) | null = null;
  readonly stats: MissionStats = { shots: 0, hits: 0, partsBroken: 0, lastDamage: '' };

  private readonly loop: FixedLoop;
  private hitStop = 0;
  private slowMotion = 0;
  private endClock = 0;
  private hasEnded = false;
  private isReported = false;
  private hudState: HudState | null = null;

  private constructor(
    readonly scene: Scene,
    readonly world: World,
    readonly mission: Mission,
    readonly player: PlayerShip,
    private readonly setup: MissionSetup,
    private readonly system: SystemView,
    private readonly library: ModelLibrary,
    private readonly views: EntityViews,
    private readonly rig: CameraRig,
    private readonly pipeline: RenderPipeline,
    private readonly vfx: VfxDirector,
    private readonly flipbooks: Flipbooks,
    private readonly effects: ShipEffects,
    private readonly shadows: ShipShadows,
    private readonly projectiles: ProjectileView,
    private readonly dust: SpaceDust,
    private readonly pickups: PickupView,
    private readonly loose: LooseModels,
    private readonly storms: StormViews,
    private readonly places: PlaceViews,
    private readonly wells: WellViews,
    private readonly hud: Hud,
    private readonly hologram: ShipHologram,
    private readonly hudBuilder: HudStateBuilder,
    private readonly sound: SoundDirector | null,
    private readonly rockDepth: RockDepth | null,
    private readonly hazards: HazardViews,
    private readonly coach: Coach,
    private readonly rumble: Rumble,
    private readonly keys: KeyGuide,
  ) {
    this.loop = new FixedLoop(() => {
      this.step();
    });
    this.countStats();
    this.applySettings(setup.settings);
  }

  static async create(engine: GameEngine, setup: MissionSetup): Promise<MissionScene> {
    const { def, hangar, settings, overlay, onProgress } = setup;
    const loadout = buildLoadout(hangar, settings.aimAssist * 2);
    loadout.flight.turnRate *= settings.agility;
    const { world, mission, player, description } = createMissionWorld(
      def,
      loadout,
      setup.difficulty,
    );
    onProgress(0.15);

    const scene = new Scene(engine.engine);
    scene.clearColor = new Color4(0, 0, 0, 1);
    scene.skipPointerMovePicking = true;
    scene.autoClear = false;
    const rig = new CameraRig(scene);
    rig.snap(player);
    rig.update(world, player, 1, 0);

    const library = new ModelLibrary(scene);
    paintShip(library, PLAYER_PAINT, hangar.paint, hangar.neon);
    const kinds = [
      ...def.threats,
      ...(def.extras ?? []),
      ...def.stations.map(({ service }) => `station_${service}`),
      // Built portals ask for their ring by this name. Without the model they build their own.
      ...(def.chapter >= RIFT_CHAPTER ? ['prop_portal'] : []),
    ];
    const models = modelsFor(kinds, hangar.hull);
    const [system, flipbooks] = await Promise.all([
      SystemView.create(scene, description, world.obstacles.all.values(), settings.quality).then(
        (view) => {
          onProgress(0.65);
          return view;
        },
      ),
      loadFlipbooks(scene),
      ...models.map((name) => library.load(name)),
    ]);
    scene.environmentTexture = system.environment;
    // More light from the sky than is real: the dark side of a ship still has to be readable.
    scene.environmentIntensity = SKY_LIGHT;
    onProgress(0.8);

    const pipeline = new RenderPipeline(scene, rig.camera, settings.quality);
    const views = new EntityViews(world, library, (entity) => lookOf(entity, hangar.hull));
    const holder: { current: MissionScene | null } = { current: null };
    const vfx = new VfxDirector(world, scene, {
      camera: rig.camera,
      flipbooks,
      pipeline,
      quality: settings.quality,
      shake: (amount, direction) => {
        rig.shake(amount, direction);
      },
      hitStop: (seconds) => {
        const { current } = holder;
        if (current) current.hitStop = Math.max(current.hitStop, seconds);
      },
      aberration: (amount) => {
        pipeline.pulseAberration(amount);
      },
      isSolid,
      onHullBurst: (entityId) => {
        views.burst(entityId);
      },
    });
    vfx.frame.sunDirection.copyFrom(system.sunDirection);
    vfx.frame.sunColor.copyFrom(system.sunLight.diffuse);
    // The director runs and disposes them as one of its layers.
    const hazards = new HazardViews(world, vfx, {
      quality: settings.quality,
      skyLight: system.environment,
      hasModel: (kind) => modelFor(kind) !== null,
      createModel: (kind) => {
        const name = modelFor(kind);
        return name && library.isLoaded(name) ? library.create(name) : null;
      },
      camera: rig.camera,
      ...(def.chapter >= RIFT_CHAPTER && { window: system.createWindow() }),
      isSolid,
      markers: mission.markers,
    });
    const wells = new WellViews(world, scene, system, library, vfx);
    const effects = new ShipEffects(world, vfx);
    const shadows = new ShipShadows(system.sunLight);
    for (const view of views.views.values()) {
      effects.add(view);
      shadows.add(view);
    }
    views.onCreated = (view) => {
      effects.add(view);
      shadows.add(view);
    };
    views.onRemoved = (view) => {
      effects.remove(view);
      shadows.remove(view);
    };
    world.events.on('obstacleDestroyed', ({ obstacleId }) => {
      system.removeObstacle(obstacleId);
    });
    world.events.on('portalPassed', ({ entityId, turn }) => {
      if (entityId === player.id) rig.carry(turn);
    });

    const places = await PlaceViews.create(
      world,
      scene,
      system,
      views,
      library,
      kinds,
      settings.quality,
    );

    const hud = new Hud(overlay);
    const hologram = new ShipHologram(engine.engine);
    const ship = views.views.get(player.id);
    if (ship) hologram.setShip(ship.model.root);
    hologram.setRect(hud.hologramRect);
    hud.onLayout = () => {
      hologram.setRect(hud.hologramRect);
    };

    const { audio, music } = setup;
    const sound = audio && music ? new SoundDirector(mission, audio, music) : null;

    const mission3d = new MissionScene(
      scene,
      world,
      mission,
      player,
      setup,
      system,
      library,
      views,
      rig,
      pipeline,
      vfx,
      flipbooks,
      effects,
      shadows,
      new ProjectileView(world.projectiles, scene),
      new SpaceDust(scene),
      new PickupView(world.pickups, scene),
      new LooseModels(world, library, (name) => models.includes(name)),
      new StormViews(world, scene, system),
      places,
      wells,
      hud,
      hologram,
      new HudStateBuilder(mission, rig.camera, settings.language, hazards.spots),
      sound,
      vfx.depth ? new RockDepth(scene, vfx.depth) : null,
      hazards,
      new Coach(mission, setup.lessons, setup.onTaught),
      new Rumble(world, player, setup.input),
      new KeyGuide(mission),
    );
    holder.current = mission3d;
    await mission3d.warmUp(onProgress);
    await sound?.ready;
    return mission3d;
  }

  applySettings(settings: Readonly<GameSettings>): void {
    const { rig } = this;
    rig.shakeScale = settings.shake;
    rig.distanceScale = settings.cameraDistance;
    this.coach.isEnabled = settings.hints;
    this.keys.isEnabled = settings.keyList;
    this.rumble.strength = settings.rumble;
    this.pipeline.setQuality(settings.quality);
    this.hud.applySettings(settings);
    this.hologram.isFlickerAllowed = !settings.flashReduction;
    this.vfx.isCalm = settings.flashReduction;
    this.vfx.setDangerColour(settings.dangerColour);
    this.hudBuilder.language = settings.language;
    this.hudBuilder.showsCover = settings.coverMarks;
    this.hazards.showsCover = settings.coverMarks;
    this.coach.showsCover = settings.coverMarks;
  }

  update(frameSeconds: number): void {
    const { world, player, rig } = this;
    const isMoving = !this.isPaused;
    const blend = isMoving ? this.advance(frameSeconds) : 1;
    // Everything that runs on the clock of the fight slows down and stops with it.
    const dt = isMoving ? frameSeconds * this.loop.timeScale : 0;
    if (!this.pilot) this.coach.update(dt);
    rig.isLookingBack = this.setup.input.isLookingBack;
    this.views.update(blend, dt);
    rig.update(world, player, blend, isMoving ? frameSeconds : 0);
    rig.camera.computeWorldMatrix();
    this.library.update(dt);
    this.effects.update(dt);
    this.shadows.update(this.views.views.get(player.id)?.model.root.position ?? player.position);
    this.projectiles.update(blend);
    this.pickups.update(blend);
    this.loose.update(blend);
    this.dust.update(isMoving ? player.velocity : Vector3.ZeroReadOnly);
    const { storms } = this;
    storms.update(dt, player.position);
    if (storms.heat > 0.05) rig.shake(storms.heat * dt * 3.4);
    const { rumble, wind } = this.places;
    const { roar } = this.wells;
    rig.carried = wind + this.hazards.rush;
    if (rumble > 0.05) rig.shake(rumble * dt * 3);
    if (roar > 0.05) rig.shake(roar * dt * 1.6);
    if (this.sound) {
      this.sound.storm = Math.max(storms.menace * 0.45, storms.heat);
    }
    this.places.update(blend, dt, player.position);
    this.system.update(dt);
    this.vfx.update(blend);
    this.rockDepth?.update(dt, this.vfx.frame);
    this.lightRocks();
    this.pipeline.update(frameSeconds);
    this.updateHud(frameSeconds);
    if (isMoving) this.sound?.update(rig.camera, player.flight.aim, frameSeconds);
    else this.sound?.rest();
    // Last of all: whoever listens takes this scene apart.
    if (this.hasEnded && !this.isReported) {
      this.isReported = true;
      this.onEnded?.(this.mission);
    }
  }

  /** Call after the scene was rendered: the hologram is drawn over the finished picture. */
  renderOverlay(): void {
    if (this.isHudVisible) this.hologram.render();
  }

  dispose(): void {
    this.sound?.dispose();
    this.hud.dispose();
    this.hologram.dispose();
    this.effects.dispose();
    this.rockDepth?.dispose();
    this.vfx.dispose();
    this.projectiles.dispose();
    this.dust.dispose();
    this.pickups.dispose();
    this.loose.dispose();
    this.storms.dispose();
    this.places.dispose();
    this.shadows.dispose();
    this.views.dispose();
    this.system.dispose();
    this.library.dispose();
    this.flipbooks.dispose();
    this.pipeline.dispose();
    this.world.events.clear();
    this.scene.dispose();
  }

  /** Draws hidden frames until every shader is compiled, so the first fight does not stutter. */
  private async warmUp(onProgress: (share: number) => void): Promise<void> {
    for (let i = 0; i < 240; i++) {
      this.isPaused = true;
      this.update(1 / 60);
      this.scene.render();
      if (this.scene.isReady() && this.vfx.isReady && i > 4) break;
      onProgress(0.8 + 0.2 * Math.min(1, i / 60));
      await new Promise(requestAnimationFrame);
    }
    this.isPaused = false;
    onProgress(1);
  }

  private advance(frameSeconds: number): number {
    const { loop } = this;
    this.hitStop = Math.max(0, this.hitStop - frameSeconds);
    this.slowMotion = Math.max(0, this.slowMotion - frameSeconds);
    // Out of slow motion time picks up speed again instead of jumping.
    const slow = this.slowMotion > 0 ? Math.max(0.22, 1 - this.slowMotion * 0.9) : 1;
    loop.timeScale = this.hitStop > 0 ? 0 : slow;
    const blend = loop.advance(frameSeconds);
    this.watchEnding(frameSeconds);
    return blend;
  }

  private step(): void {
    const { setup, world, mission } = this;
    const { input } = setup;
    // Sticks are less exact than a mouse, so the guns help a little more.
    this.player.assistScale = input.isPadInUse ? PAD_ASSIST : 1;
    const command = this.pilot ? this.pilot(STEP_SECONDS) : input.read();
    this.coach.watch(command, input.isLookingBack);
    this.keys.watch(command, input.isLookingBack);
    world.step(command);
    mission.step(STEP_SECONDS);
  }

  private watchEnding(frameSeconds: number): void {
    const { status } = this.mission;
    if (status === 'running' || this.hasEnded) return;
    this.endClock += frameSeconds;
    if (this.endClock < ENDING_SECONDS[status]) return;
    this.hasEnded = true;
  }

  /** Lightning and explosions shine on the rocks as they do on the ships. */
  private lightRocks(): void {
    const { lightPlaces, lightColors } = this.vfx.frame;
    for (let i = 0; i < FLASH_COUNT; i++) {
      const k = i * 4;
      const [r, g, b] = [lightColors[k] ?? 0, lightColors[k + 1] ?? 0, lightColors[k + 2] ?? 0];
      const power = Math.max(r, g, b);
      rockLight.set(r, g, b).scaleToRef(ROCK_LIGHT / Math.max(power, 1e-3), rockLight);
      lightPlace.set(lightPlaces[k] ?? 0, lightPlaces[k + 1] ?? 0, lightPlaces[k + 2] ?? 0);
      this.system.setFlash(i, lightPlace, rockLight, power > 0 ? 3 * Math.sqrt(power) : 0);
    }
  }

  private get isHudVisible(): boolean {
    return this.player.isAlive && !this.hasEnded && !this.isPaused;
  }

  private updateHud(frameSeconds: number): void {
    const { overlay, wallet } = this.setup;
    const state = this.hudBuilder.update(overlay.clientWidth, overlay.clientHeight, wallet);
    state.hint = this.coach.line?.[this.hudBuilder.language] ?? null;
    state.isLookingBack = this.setup.input.isLookingBack;
    state.keys = this.keys.read();
    this.hudState = state;
    this.hud.setVisible(this.isHudVisible);
    this.hud.update(state, frameSeconds);
    this.hologram.update(state, frameSeconds);
  }

  /** State of the HUD in the last frame, for tests. */
  get lastHudState(): HudState | null {
    return this.hudState;
  }

  private countStats(): void {
    const { events } = this.world;
    const { stats, player } = this;
    events.on('shotFired', ({ shooterId }) => {
      if (shooterId === player.id) stats.shots++;
    });
    events.on('hit', ({ targetId, faction, damage }) => {
      if (targetId === player.id) stats.lastDamage = damage;
      else if (faction === 'alien' && damage !== 'collision') stats.hits++;
    });
    events.on('partChanged', ({ entityId, state }) => {
      if (entityId === player.id && state === 3) stats.partsBroken++;
    });
    events.on('explosion', ({ entityId }) => {
      const entity = this.world.entity(entityId);
      if (entity instanceof Boss) this.slowMotion = 2.6;
    });
    events.on('playerDestroyed', () => {
      this.slowMotion = 1.4;
    });
  }
}

/** Hulls hide smoke, and are seen through portals. */
const isSolid = (mesh: AbstractMesh): boolean => mesh.material instanceof HullMaterial;
const rockLight = new Color3();
const lightPlace = new Vector3();
