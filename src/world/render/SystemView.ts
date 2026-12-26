import type { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Scene } from '@babylonjs/core/scene';

import type { Obstacle } from '@/gameplay/ObstacleField';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { StarDescription, SystemDescription } from '@/world/gen/types';

import { Baker } from './CubeBaker';
import type { BakedTexture, BakeProgram } from './CubeBaker';
import { bakeEnvironment, createEnvironmentProgram } from './environment';
import { GasBanks, PUFF_FRAGMENT } from './GasBanks';
import { detailFragment } from './glsl/detailBake';
import type { DetailKind } from './glsl/detailBake';
import { ObstacleView } from './ObstacleView';
import { PlanetBaker } from './planetMaps';
import { isWet, PlanetGrids, PlanetView } from './PlanetView';
import { bakeNebula, createNebulaProgram, Sky } from './Sky';
import { SkyWindow } from './SkyWindow';
import { createStarProgram, StarView } from './StarView';
import { SunGlare } from './SunGlare';
import { sunShare } from './sunShare';
import type { Shelter } from './places/PlaceView';
import { ViewState } from './ViewState';

/**
 * Edges of the sky and star cubes, share of the planet texture size, and facets that light meets
 * inside of a crystal, at each quality level.
 */
const QUALITY: Readonly<
  Record<QualityLevel, { sky: number; planets: number; banks: number; stars: number; gems: number }>
> = {
  low: { sky: 768, planets: 0.5, banks: 0.4, stars: 512, gems: 1 },
  medium: { sky: 1024, planets: 1, banks: 0.7, stars: 1024, gems: 2 },
  high: { sky: 1536, planets: 1, banks: 1, stars: 1024, gems: 3 },
};
const ENVIRONMENT_SIZE = 256;
const DETAIL_SIZE = 1024;
/** Cosines of the angle between view and star where stopping down begins and is complete. */
const AGAINST_LIGHT = [0.2, 0.88] as const;
const MAX_STOP_DOWN = 0.68;
/** Scales the slopes of each detail texture into the range of its bytes. */
const DETAIL_STEEPNESS: Readonly<Record<DetailKind, number>> = {
  rock: 0.1,
  ice: 0.1,
  metal: 0.045,
  cloud: 0.09,
  water: 0.1,
  streaks: 0.1,
};

/** Draws one star system. Create it with `SystemView.create`, which bakes its textures. */
export class SystemView {
  /** Unit vector from the mission area towards the main star. */
  readonly sunDirection: Vector3;
  readonly sunLight: DirectionalLight;

  private readonly view = new ViewState();
  private readonly lights: DirectionalLight[] = [];
  private readonly fill: HemisphericLight;
  private readonly grids: PlanetGrids;
  private readonly glare: SunGlare | null;
  private sunSeen = 1;
  private readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };
  private readonly fillTone: Color3;
  /** Strength of the lens glare; 0 switches it off. */
  glareScale = 1;
  private readonly observer: Observer<Scene> | null;

  private constructor(
    private readonly scene: Scene,
    readonly description: SystemDescription,
    private readonly nebula: BakedTexture,
    private readonly environmentCube: BakedTexture,
    private readonly sky: Sky,
    private readonly stars: StarView[],
    private readonly planets: PlanetView[],
    private readonly obstacles: ObstacleView,
    private readonly banks: GasBanks | null,
    grids: PlanetGrids,
    private readonly textures: BakedTexture[],
  ) {
    this.grids = grids;
    const { star } = description;
    this.glare = star.kind === 'blackHole' ? null : new SunGlare(scene, star);
    this.sunLight = this.addLight(star, 'sun');
    this.sunDirection = this.sunLight.direction.negate();
    if (star.companion) this.addLight(star.companion, 'companionSun');
    this.fill = createFill(scene, description);
    this.fillTone = this.fill.diffuse.clone();
    // Runs after the camera has moved, whatever the order of the updates in the page.
    this.observer = scene.onBeforeActiveMeshesEvaluationObservable.add(() => {
      this.prepareFrame();
    });
  }

  /** Bakes the sky, the reflections and the planets, then resolves with a complete view. */
  static async create(
    scene: Scene,
    description: SystemDescription,
    obstacles: Iterable<Obstacle>,
    level: QualityLevel = 'high',
  ): Promise<SystemView> {
    const quality = QUALITY[level];
    const engine = scene.getEngine() as Engine;
    const baker = new Baker(engine, scene);
    const { star } = description;
    const hole = star.kind === 'blackHole' ? star : null;
    const nebulaProgram = createNebulaProgram(baker, description.nebula.rift !== null);
    const environmentProgram = createEnvironmentProgram(baker, hole !== null);
    const planetBaker = new PlanetBaker(baker, description);
    const starProgram = createStarProgram(baker);
    const details = new Map<DetailKind, BakeProgram>();
    const materials = new Set(description.belts.map(({ material }) => material));
    const kinds: DetailKind[] = ['rock'];
    if (materials.has('ice') || materials.has('crystal')) kinds.push('ice');
    if (materials.has('wreck')) kinds.push('metal');
    if (description.planets.some(({ kind }) => isWet(kind))) kinds.push('water');
    if (description.planets.some(({ kind, clouds }) => clouds ?? kind === 'gasGiant')) {
      kinds.push('cloud');
    }
    if (hole) kinds.push('streaks');
    for (const kind of kinds) {
      const program = baker.program({
        name: `detail-${kind}`,
        fragment: detailFragment(kind),
        uniforms: ['size', 'steepness'],
        isCube: false,
      });
      details.set(kind, program);
    }
    const hasBanks = description.haze.banks > 0;
    const puffProgram = hasBanks
      ? baker.program({ name: 'puffs', fragment: PUFF_FRAGMENT, uniforms: ['size'], isCube: false })
      : null;
    await baker.ready();
    const textures: BakedTexture[] = [];
    const bakeDetail = (kind: DetailKind): BaseTexture | undefined => {
      const program = details.get(kind);
      if (!program) return undefined;
      const texture = baker.createFlat(DETAIL_SIZE, 'byte');
      baker.bake(program, texture, (effect) => {
        effect.setFloat('size', DETAIL_SIZE);
        effect.setFloat('steepness', DETAIL_STEEPNESS[kind]);
      });
      textures.push(texture);
      return texture.texture;
    };
    const streaks = bakeDetail('streaks');
    const nebula = baker.createCube(quality.sky, 'half');
    bakeNebula(baker, nebulaProgram, nebula, description.nebula);
    const environment = baker.createCube(ENVIRONMENT_SIZE, 'half');
    await bakeEnvironment(
      baker,
      environmentProgram,
      environment,
      nebula.texture,
      streaks,
      description,
      engine,
    );
    const rock = bakeDetail('rock');
    const ice = bakeDetail('ice');
    const metal = bakeDetail('metal');
    const water = bakeDetail('water');
    const cloud = bakeDetail('cloud');
    if (!rock) throw new Error('The rock texture is missing');
    const grids = new PlanetGrids(scene);
    const planets = description.planets.map(
      (planet) =>
        new PlanetView(scene, planet, planetBaker.bake(planet, quality.planets), grids, {
          star,
          skyLight: environment.texture,
          detail: rock,
          cloud,
          water,
        }),
    );
    let banks: GasBanks | null = null;
    if (puffProgram) {
      const puffs = baker.createFlat(DETAIL_SIZE, 'byte');
      baker.bake(puffProgram, puffs, (effect) => {
        effect.setFloat('size', DETAIL_SIZE / 2);
      });
      textures.push(puffs);
      banks = new GasBanks(
        scene,
        description,
        Math.round(description.haze.banks * quality.banks),
        puffs.texture,
        environment.texture,
      );
    }
    const stars: StarView[] = [];
    const starTools = { baker, program: starProgram, size: quality.stars };
    if (star.kind !== 'blackHole') stars.push(new StarView(scene, star, star.kind, starTools));
    if (star.companion) stars.push(new StarView(scene, star.companion, 'blue', starTools));
    baker.dispose();
    const sky = new Sky(
      scene,
      nebula,
      description.nebula.stars,
      hole && streaks ? { star: hole, streaks } : null,
    );
    const obstacleDetails = {
      rock,
      ...(ice && { ice, crystal: ice }),
      ...(metal && { wreck: metal }),
    };
    const obstacleView = new ObstacleView(
      scene,
      description,
      obstacles,
      environment.texture,
      obstacleDetails,
      quality.gems,
    );
    return new SystemView(
      scene,
      description,
      nebula,
      environment,
      sky,
      stars,
      planets,
      obstacleView,
      banks,
      grids,
      textures,
    );
  }

  /** Prefiltered reflections, for `scene.environmentTexture`. */
  get environment(): BaseTexture {
    return this.environmentCube.texture;
  }

  /** Lets other views show this system from another place or through a lens. */
  createWindow(): SkyWindow {
    const looks = this.planets.map(({ look }) => look);
    return new SkyWindow(this.description, this.nebula.texture, looks);
  }

  /** What the obstacles cost in the last frame, for tests and the frame governor. */
  get stats(): { obstacles: number; triangles: number } {
    return { obstacles: this.obstacles.visible, triangles: this.obstacles.triangles };
  }

  /** Share of the main star seen from the camera; 0 in the shadow of a planet. */
  get sunVisibility(): number {
    return this.sunSeen;
  }

  /** Advances slow motion: spinning planets, drifting gas, tumbling rocks. */
  update(dt: number): void {
    this.view.time += dt;
  }

  /** Draws an obstacle that a mission added after the system was created. */
  addObstacle(obstacle: Obstacle): void {
    this.obstacles.add(obstacle);
  }

  /**
   * Light of an explosion or a beam on the rocks around it. There are FLASH_COUNT lights; the
   * caller fades the colour and sets `range` to 0 when the light is over.
   */
  setFlash(index: number, position: Vector3, color: Color3, range: number): void {
    this.obstacles.setFlash(index, position, color, range);
  }

  /**
   * Darkens ships that are inside a place: shares of sun and sky light that still reach the
   * player. Pass the `shelter` of the place view each frame.
   */
  setShelter({ sun, sky, glow }: Readonly<Shelter>): void {
    this.shelter.sun = sun;
    this.shelter.sky = sky;
    this.shelter.glow.copyFrom(glow);
  }

  /** Light of a wave of fire on the rocks, see `SolarStormView`. A strength of 0 ends it. */
  setWave(direction: Vector3, front: number, thickness: number, strength: number): void {
    this.obstacles.setWave(direction, front, thickness, strength);
  }

  /** Hides an obstacle at once. The effects draw its fragments. */
  removeObstacle(id: number): void {
    this.obstacles.remove(id);
  }

  dispose(): void {
    this.scene.onBeforeActiveMeshesEvaluationObservable.remove(this.observer);
    for (const star of this.stars) star.dispose();
    for (const light of this.lights) light.dispose();
    this.fill.dispose();
    for (const planet of this.planets) planet.dispose();
    this.grids.dispose();
    this.obstacles.dispose();
    this.banks?.dispose();
    this.glare?.dispose();
    for (const texture of this.textures) texture.dispose();
    this.sky.dispose();
    this.nebula.dispose();
    this.environmentCube.dispose();
  }

  private addLight(star: StarDescription, name: string): DirectionalLight {
    const { x, y, z } = star.direction;
    const light = new DirectionalLight(name, new Vector3(-x, -y, -z), this.scene);
    light.intensity = star.light;
    light.diffuse = new Color3(...star.color);
    light.specular = light.diffuse;
    // Materials rely on the star being their first light.
    light.renderPriority = 100 - this.lights.length;
    this.lights.push(light);
    return light;
  }

  /**
   * Share of a star's light on ships that is left when the camera looks towards it. Seen against
   * the light, hulls mirror the star at a flat angle and would burn out to white; a camera would
   * stop down. With the star at the side or behind nothing changes.
   */
  private stopDown(light: DirectionalLight): number {
    const ahead = -Vector3.Dot(this.view.forward, light.direction);
    const t = Math.min(
      1,
      Math.max(0, (ahead - AGAINST_LIGHT[0]) / (AGAINST_LIGHT[1] - AGAINST_LIGHT[0])),
    );
    return 1 - MAX_STOP_DOWN * t * t * (3 - 2 * t);
  }

  private prepareFrame(): void {
    const camera = this.scene.activeCamera;
    if (!camera) return;
    this.view.read(camera, this.scene.getEngine());
    this.sky.update(this.view);
    for (const star of this.stars) star.update(this.view);
    for (const planet of this.planets) planet.update(this.view);
    this.obstacles.update(this.view);
    this.banks?.update(this.view);
    this.sunSeen = sunShare(this.description, this.view.eye);
    const { star } = this.description;
    this.sunLight.intensity =
      star.light * this.sunSeen * this.stopDown(this.sunLight) * this.shelter.sun;
    const { fill, fillTone, shelter } = this;
    fillTone.scaleToRef(FILL * shelter.sky, fill.diffuse);
    fill.diffuse.scaleToRef(0.25, fill.groundColor);
    fill.diffuse.addToRef(shelter.glow, fill.diffuse);
    shelter.glow.scaleToRef(0.55, glowBelow);
    fill.groundColor.addToRef(glowBelow, fill.groundColor);
    this.scene.environmentIntensity = this.shelter.sky;
    const second = this.lights[1];
    if (second && star.companion) {
      second.intensity = star.companion.light * this.stopDown(second);
    }
    this.glare?.update(this.view, this.sunSeen * (1 - this.obstacles.sunCover), this.glareScale);
  }
}

const glowBelow = new Color3();

/** Strength of the fill light against the stars. */
const FILL = 0.09;

/**
 * Faint light from all sides in the colour of the gas. Real space would leave the dark side of
 * a ship black, and the player could not read its shape against the sky.
 */
function createFill(scene: Scene, { nebula, star }: SystemDescription): HemisphericLight {
  const up = new Vector3(-star.direction.x, 0.6, -star.direction.z);
  const light = new HemisphericLight('spaceFill', up, scene);
  const [r, g, b] = nebula.dense;
  const peak = Math.max(r, g, b);
  const tone = new Color3(
    0.45 + (0.55 * r) / peak,
    0.45 + (0.55 * g) / peak,
    0.45 + (0.55 * b) / peak,
  );
  // The strength is part of the colour, so places can add light of another colour.
  light.intensity = 1;
  light.diffuse = tone;
  light.specular = Color3.Black();
  return light;
}
