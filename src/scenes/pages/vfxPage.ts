import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

import { createPilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';
import type { DamageKind, Faction, SurfaceKind } from '@/contracts/surfaces';
import type { TelegraphShape } from '@/contracts/telegraph';
import { FixedLoop } from '@/core/FixedLoop';
import { Rng } from '@/core/Rng';
import type { ColliderShape } from '@/gameplay/collision';
import { Bastion, BLAST_RADIUS } from '@/gameplay/enemies/Bastion';
import { Blinker } from '@/gameplay/enemies/Blinker';
import { RadarDish } from '@/gameplay/enemies/RadarDish';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { Watcher } from '@/gameplay/enemies/Watcher';
import { Entity } from '@/gameplay/Entity';
import { ColdBreath } from '@/gameplay/hazards/ColdBreath';
import { LightBeam } from '@/gameplay/hazards/LightBeam';
import { MoltenWall } from '@/gameplay/hazards/MoltenWall';
import { SearchNet } from '@/gameplay/hazards/SearchNet';
import { Storm } from '@/gameplay/hazards/Storm';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import { IceClamp } from '@/gameplay/IceClamp';
import { TurningMirror } from '@/gameplay/Mirror';
import { PartModel } from '@/gameplay/PartModel';
import { ResonantCrystal } from '@/gameplay/ResonantCrystal';
import { StormGate } from '@/gameplay/StormGate';
import { Visibility } from '@/gameplay/Visibility';
import { PLAYER_WEAPONS } from '@/gameplay/weapons';
import type { WeaponDef } from '@/gameplay/weapons';
import { World } from '@/gameplay/World';
import type { Page, PageContext } from '@/scenes/Page';
import type { EngineTrail } from '@/vfx/EngineTrail';
import { loadFlipbooks } from '@/vfx/flipbooks';
import { MATH_GLSL } from '@/vfx/glsl';
import { FACTION_COLORS } from '@/vfx/palette';
import type { PartEmitter, PartEmitterKind } from '@/vfx/PartEmitters';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import { VfxDirector } from '@/vfx/VfxDirector';
import { HazardViews } from '@/view/hazards/HazardViews';
import { ProjectileView } from '@/view/ProjectileView';

/** Options of `trigger`. Each effect reads the ones that matter to it. */
interface TriggerOptions {
  size?: number;
  severity?: number;
  damage?: DamageKind;
  surface?: SurfaceKind;
  weapon?: string;
  faction?: Faction;
  /** Seconds between warning and impact. */
  delay?: number;
  shape?: TelegraphShape['kind'];
  kind?: PartEmitterKind;
  position?: [number, number, number];
  speed?: number;
  throttle?: number;
  boost?: number;
  count?: number;
}

/** A hull that only stands there and takes hits. */
class TestHull extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e9, isVital: true }]);
  readonly boundingRadius: number;

  constructor(
    faction: Faction,
    readonly shapes: readonly ColliderShape[],
    size: number,
  ) {
    super('testHull', faction);
    this.boundingRadius = size;
  }

  step(_world: World, dt: number): void {
    this.position.addInPlace(this.velocity.scale(dt));
  }
}

const VIEWS: Readonly<Record<string, { from: Vector3; to: Vector3 }>> = {
  close: { from: new Vector3(-9, 5, -17), to: new Vector3(0, 0, 0) },
  chase: { from: new Vector3(0, 5.2, -23), to: new Vector3(0, 5.2, 40) },
  middle: { from: new Vector3(-22, 14, -52), to: new Vector3(0, 0, 0) },
  far: { from: new Vector3(-60, 40, -190), to: new Vector3(0, 0, 0) },
  boss: { from: new Vector3(-180, 120, -620), to: new Vector3(0, 0, 0) },
};

/** Every combat effect on its own, in front of a dark or a bright background. */
export async function createVfxPage(context: PageContext): Promise<Page> {
  const { engine, overlay, options } = context;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.002, 0.003, 0.006, 1);
  scene.skipPointerMovePicking = true;
  const quality = (options.get('quality') ?? 'high') as QualityLevel;

  const camera = new FreeCamera('mainCamera', new Vector3(0, 0, -30), scene);
  camera.minZ = 0.5;
  camera.maxZ = 90_000;
  camera.fov = 1.02;
  const sun = new DirectionalLight('sun', new Vector3(-0.6, -0.35, 0.7), scene);
  sun.intensity = 4;
  const fill = new HemisphericLight('fill', new Vector3(0, 1, 0), scene);
  fill.intensity = 0.3;

  const backdrop = createBackdrop(scene);
  const planet = createPlanet(scene);
  const hull = createHull(scene);
  const rock = createRock(scene, new Vector3(26, -6, 22), 9);
  const bigHull = createBigHull(scene);
  bigHull.setEnabled(false);

  const world = new World('vfx-page');
  const target = world.spawn(new TestHull('neutral', HULL_SHAPES, 7.5));
  const giant = world.spawn(new TestHull('alien', GIANT_SHAPES, 65));
  giant.teleport(new Vector3(0, -4000, 0));

  const pipeline = new RenderPipeline(scene, camera, quality);
  const flipbooks = await loadFlipbooks(scene);
  const projectiles = new ProjectileView(world.projectiles, scene);

  let trauma = 0;
  let isShaking = options.get('shake') !== '0';
  const kick = new Vector3();
  let pause = 0;
  const director = new VfxDirector(world, scene, {
    camera,
    flipbooks,
    pipeline,
    quality,
    shake(amount, direction) {
      trauma = Math.min(1, trauma + amount);
      if (direction) kick.addInPlace(direction.scale(amount));
    },
    hitStop(seconds) {
      pause = Math.max(pause, seconds);
    },
    aberration(amount) {
      pipeline.pulseAberration(amount);
    },
    onHullBurst(id) {
      if (id === giant.id) bigHull.setEnabled(false);
    },
  });
  // The director runs and disposes them as one of its layers.
  new HazardViews(world, director, { quality });
  director.addGhosts(target.id, hull.root);
  const trails: EngineTrail[] = hull.exhausts.map((node) =>
    director.createEngineTrail(node, { radius: 0.62 }),
  );
  let turning = 0;
  for (const tip of hull.tips) director.createWingVapour(tip, () => turning);

  const view = { from: new Vector3(), to: new Vector3() };
  let isFollowing = false;
  const look = (name: string): void => {
    const chosen = VIEWS[name];
    if (!chosen) return;
    view.from.copyFrom(chosen.from);
    view.to.copyFrom(chosen.to);
  };
  look(options.get('view') ?? 'middle');
  const setBackdrop = (name: string): void => {
    planet.setEnabled(name === 'bright');
    backdrop.setEnabled(true);
  };
  setBackdrop(options.get('backdrop') ?? 'dark');

  const rng = new Rng('vfx-page');
  const emitters: PartEmitter[] = [];
  const at = (chosen: TriggerOptions, fallback: Vector3): Vector3 =>
    chosen.position ? Vector3.FromArray(chosen.position) : fallback.clone();

  const hit = (chosen: TriggerOptions, surface: SurfaceKind): void => {
    const isRock = surface === 'rock' || surface === 'ice';
    const normal = isRock
      ? new Vector3(-0.55, 0.35, -0.75).normalize()
      : new Vector3(-0.35, 0.55, -0.75).normalize();
    const base = isRock
      ? rock.position.add(normal.scale(9.2))
      : target.position.add(
          new Vector3(rng.range(-2.4, 0.4), rng.range(0.6, 1.1), rng.range(-2.6, -1.8)),
        );
    world.events.emit('hit', {
      targetId: isRock ? 0 : target.id,
      faction: chosen.faction ?? 'alien',
      surface,
      damage: chosen.damage ?? 'plasma',
      position: at(chosen, base),
      normal,
      direction: new Vector3(0.45, -0.3, 0.85).normalize(),
      severity: chosen.severity ?? 0.07,
    });
  };

  const fire = (weapon: WeaponDef, faction: Faction, from: Vector3, to: Vector3): void => {
    const direction = to.subtract(from).normalize();
    for (let i = 0; i < weapon.pellets; i++) {
      const spread = new Vector3(rng.gaussian(), rng.gaussian(), rng.gaussian());
      const velocity = direction.add(spread.scale(weapon.spread * 0.6)).scale(weapon.speed);
      world.projectiles.fire(weapon, faction, 0, from, velocity, weapon.damage);
    }
    world.events.emit('shotFired', {
      shooterId: target.id,
      faction,
      weapon: weapon.id,
      position: from,
      direction,
    });
  };

  const effects: Record<string, (chosen: TriggerOptions) => void> = {
    hitMetal(chosen) {
      hit(chosen, 'metal');
    },
    hitHeavy(chosen) {
      hit({ severity: 0.8, damage: 'kinetic', ...chosen }, 'metal');
    },
    hitShield(chosen) {
      hit({ severity: 0.1, faction: 'player', ...chosen }, 'shield');
    },
    hitRock(chosen) {
      hit(chosen, 'rock');
    },
    hitIce(chosen) {
      hit(chosen, 'ice');
    },
    hitCrystal(chosen) {
      hit({ damage: 'rift', ...chosen }, 'crystal');
    },
    hitFlesh(chosen) {
      hit(chosen, 'flesh');
    },
    shoot(chosen) {
      const weapon = WEAPONS[chosen.weapon ?? 'pulseCannon'] ?? PLAYER_WEAPONS.pulseCannon;
      const from = at(chosen, target.position.add(new Vector3(3.9, -0.45, 2.2)));
      fire(weapon, chosen.faction ?? 'player', from, from.add(new Vector3(0, 0.02, 1)));
    },
    explode(chosen) {
      director.explodeAt(
        at(chosen, new Vector3(0, 0, 0)),
        chosen.size ?? 5,
        new Vector3(0, 0, chosen.speed ?? 0),
        chosen.surface ?? 'metal',
      );
    },
    explodeGiant() {
      giant.teleport(Vector3.Zero());
      bigHull.setEnabled(true);
      world.events.emit('explosion', {
        entityId: giant.id,
        position: Vector3.Zero(),
        velocity: Vector3.Zero(),
        size: 65,
        surface: 'metal',
      });
    },
    breakRock(chosen) {
      world.events.emit('obstacleDestroyed', {
        obstacleId: 0,
        position: at(chosen, rock.position),
        radius: chosen.size ?? 9,
        surface: chosen.surface ?? 'rock',
        variant: 0,
      });
      rock.setEnabled(false);
    },
    graze() {
      world.events.emit('collision', {
        entityId: target.id,
        surface: 'rock',
        position: target.position.add(new Vector3(-6, -0.4, -2)),
        normal: new Vector3(1, 0.1, 0).normalize(),
        impactSpeed: 5,
        isGraze: true,
      });
    },
    crash(chosen) {
      world.events.emit('collision', {
        entityId: target.id,
        surface: chosen.surface ?? 'rock',
        position: target.position.add(new Vector3(-3, 0, 5)),
        normal: new Vector3(0.3, 0.2, -1).normalize(),
        impactSpeed: chosen.speed ?? 110,
        isGraze: false,
      });
    },
    breakPart() {
      world.events.emit('partChanged', {
        entityId: target.id,
        part: 'wingL',
        previous: PartState.Critical,
        state: PartState.Broken,
        position: target.position.add(new Vector3(-4.6, 0, -2)),
      });
    },
    emitter(chosen) {
      for (const emitter of emitters) emitter.dispose();
      emitters.length = 0;
      const kinds: PartEmitterKind[] = chosen.kind
        ? [chosen.kind]
        : ['arcs', 'sparks', 'smoke', 'fire', 'plasma'];
      kinds.forEach((kind, i) => {
        const x = kinds.length > 1 ? -4.8 + i * 2.4 : -2;
        emitters.push(
          director.createPartEmitter(hull.root, kind, {
            offset: new Vector3(x, 0.95, -3),
            size: chosen.size ?? 0.6,
            velocity: target.velocity,
          }),
        );
      });
    },
    engine(chosen) {
      for (const trail of trails) {
        trail.throttle = chosen.throttle ?? 1;
        trail.boost = chosen.boost ?? 0;
      }
    },
    fly(chosen) {
      target.velocity.set(0, 0, chosen.speed ?? 160);
      isFollowing = true;
    },
    turn(chosen) {
      turning = chosen.throttle ?? 1;
    },
    shieldUp() {
      world.events.emit('shieldChanged', {
        entityId: target.id,
        isUp: true,
        position: target.position.clone(),
      });
    },
    shieldDown() {
      world.events.emit('shieldChanged', {
        entityId: target.id,
        isUp: false,
        position: target.position.add(new Vector3(-1, 1, -2)),
      });
    },
    dodge() {
      world.events.emit('dodged', { entityId: target.id, direction: new Vector3(1, 0, 0) });
      target.velocity.x = 90;
      setTimeout(() => (target.velocity.x = 0), 220);
    },
    boost() {
      for (const trail of trails) trail.boost = 1;
      world.events.emit('boostChanged', { entityId: target.id, isOn: true });
      pipeline.pulseRush(1);
    },
    telegraph(chosen) {
      const kind = chosen.shape ?? 'beam';
      const origin = at(chosen, new Vector3(-10, 4, 90));
      const direction = new Vector3(0.12, -0.04, -1).normalize();
      const size = chosen.size ?? 6;
      const shape: TelegraphShape =
        kind === 'sphere'
          ? { kind, center: at(chosen, new Vector3(4, 0, 4)), radius: size * 2 }
          : kind === 'cone'
            ? { kind, origin, direction, length: 110, halfAngle: 0.22 }
            : { kind, origin, direction, length: 400, radius: size };
      world.telegraphs.warn(world, {
        ownerId: giant.id,
        shape,
        delay: chosen.delay ?? 1.4,
        lockBefore: 0.45,
        onTrack() {
          // The page keeps its target; tracking only delays the lock.
        },
        onLand() {
          // Only the picture matters here.
        },
      });
    },
    beam(chosen) {
      director.fireBeam(
        at(chosen, new Vector3(-10, 4, 90)),
        new Vector3(0.12, -0.04, -1).normalize(),
        400,
        chosen.size ?? 4,
        FACTION_COLORS.alien,
        chosen.delay ?? 1.2,
      );
    },
    stress() {
      stress = 6;
    },
    ...hazardEffects(world, target, giant),
  };

  let stress = 0;
  let hits = 0;
  let blasts = 0;
  const stepStress = (dt: number): void => {
    if (stress <= 0) return;
    stress -= dt;
    hits += dt * 40;
    blasts += dt * 10;
    const surfaces: SurfaceKind[] = ['metal', 'metal', 'rock', 'ice', 'shield'];
    while (hits >= 1) {
      hits--;
      const surface = rng.pick(surfaces);
      hit(
        {
          severity: rng.next() ** 3,
          faction: 'player',
          position: [rng.range(-40, 40), rng.range(-15, 15), rng.range(-10, 60)],
        },
        surface,
      );
    }
    while (blasts >= 1) {
      blasts--;
      director.explodeAt(
        new Vector3(rng.range(-60, 60), rng.range(-25, 25), rng.range(0, 110)),
        rng.range(3, 9),
      );
    }
  };

  const command = createPilotCommand();
  const loop = new FixedLoop(() => {
    world.step(command);
    stepStress(1 / 60);
  });
  const panel = createPanel(overlay, effects, look, setBackdrop);

  const trigger = (name: string, chosen: TriggerOptions = {}): void => {
    const effect = effects[name];
    if (!effect) throw new Error(`No effect named ${name}: ${Object.keys(effects).join(', ')}`);
    effect(chosen);
  };

  return {
    scene,
    update(frameSeconds) {
      pause -= frameSeconds;
      loop.timeScale = pause > 0 ? 0 : 1;
      const blend = loop.advance(frameSeconds);
      Vector3.LerpToRef(target.previousPosition, target.position, blend, hull.root.position);
      hull.root.computeWorldMatrix(true);
      trauma = Math.max(0, trauma - 1.5 * frameSeconds);
      kick.scaleInPlace(Math.exp(-frameSeconds / 0.09));
      camera.position.copyFrom(view.from);
      if (isShaking) camera.position.addInPlace(kick);
      camera.setTarget(view.to);
      if (isFollowing) camera.position.addInPlace(hull.root.position);
      if (isShaking) {
        const angle = trauma ** 2 * 0.045;
        const t = performance.now() / 1000;
        camera.rotation.x += angle * Math.sin(t * 91);
        camera.rotation.y += angle * Math.sin(t * 83 + 2);
        camera.rotation.z += angle * Math.sin(t * 77 + 4);
      }
      camera.computeWorldMatrix();
      backdrop.position.copyFrom(camera.position);
      projectiles.update(blend);
      director.update(blend);
      pipeline.update(frameSeconds);
    },
    dispose() {
      panel.remove();
      director.dispose();
      flipbooks.dispose();
      projectiles.dispose();
      pipeline.dispose();
      scene.dispose();
    },
    /** For scripts/shot.mjs and the browser console. */
    ...{
      trigger,
      director,
      world,
      pipeline,
      look,
      setBackdrop,
      camera: view,
      hideHull(isHidden = true): void {
        hull.root.setEnabled(!isHidden);
      },
      setShaking(value: boolean): void {
        isShaking = value;
      },
    },
  };
}

/**
 * The phenomena of the chapters, set up in front of the camera. `clearHazards` takes them away
 * again. Look at the large ones with the view `boss`.
 */
function hazardEffects(
  world: World,
  target: TestHull,
  owner: TestHull,
): Record<string, (chosen: TriggerOptions) => void> {
  const guests: Entity[] = [];
  const invite = <T extends Entity>(entity: T, position: Vector3): T => {
    entity.teleport(position);
    guests.push(entity);
    return world.spawn(entity);
  };
  const addStorm = (charge: number): Storm => {
    const storm = new Storm({
      clouds: [
        { at: new Vector3(-190, 60, 120), radius: 150, charge },
        { at: new Vector3(260, -20, 260), radius: 140, charge: charge * 0.5 },
      ],
    });
    world.hazards.push(storm);
    return storm;
  };
  return {
    clearHazards() {
      for (const guest of guests) world.vanish(guest);
      guests.length = 0;
      world.telegraphs.cancelOwner(world, owner.id);
      world.hazards = [];
      world.domes.length = 0;
      world.visibility = null;
    },
    fog() {
      world.visibility = new Visibility(world);
      world.visibility.banks.push({ position: new Vector3(0, 0, 160), radius: 220 });
    },
    storm(chosen) {
      addStorm(chosen.severity ?? 0.7);
    },
    strike() {
      const storm = addStorm(0.9);
      const [cloud] = storm.clouds;
      if (cloud) storm.strikeFrom(world, cloud, null);
    },
    gust() {
      const storm = addStorm(0.2);
      storm.gusts = { calm: [3, 4], push: 0 };
    },
    discharge(chosen) {
      const radius = chosen.size ?? 120;
      world.events.emit('blast', { position: Vector3.Zero(), radius, damage: 'electric' });
    },
    searchlight(chosen) {
      const watcher = invite(new Watcher([]), new Vector3(-220, 90, 260));
      watcher.beam.direction.set(0.6, -0.25, -0.75).normalize();
      watcher.suspicion = chosen.severity ?? 0;
    },
    breath() {
      const origin = new Vector3(-260, 30, 160);
      const direction = target.position.subtract(origin).normalize();
      world.hazards.push(new ColdBreath(origin, direction, 520, 0.3, 0.9));
    },
    ice() {
      for (const x of [-5, 0, 5]) invite(new IceClamp(target, new Vector3(x, 1, -1), 4, 50), REST);
    },
    moltenWall() {
      const origin = new Vector3(-120, 40, 620);
      const direction = new Vector3(0.05, -0.02, -1).normalize();
      const shape = { kind: 'corridor', origin, direction, length: 900, radius: 175 } as const;
      world.hazards.push(new MoltenWall(world, owner, { ...shape }, 0));
    },
    lightBeam() {
      const lamp = new Vector3(-420, 40, 60);
      const place = new Vector3(60, 10, 220);
      const attitude = TurningMirror.between(place, lamp, new Vector3(200, 160, -500));
      invite(new TurningMirror(place, attitude, 0), place).rotation.copyFrom(attitude);
      world.hazards.push(new LightBeam(target, lamp, place.subtract(lamp).normalize()));
    },
    resonance() {
      const crystal = invite(new ResonantCrystal(), new Vector3(0, 0, 120));
      world.destroy(crystal);
    },
    gate() {
      invite(new StormGate(REST, new Vector3(0.2, 0, 1)), new Vector3(20, 0, 60));
    },
    blink() {
      const ship = invite(new Blinker(), new Vector3(-60, 10, 40));
      ship.arrival = new Vector3(40, 5, 20);
    },
    anchor() {
      invite(new RiftAnchor({ toughness: 1e6 }), new Vector3(0, -14, 110));
    },
    /** `severity` is the strength of the pull, 1 for the strongest of the game. */
    gravity(chosen) {
      const gravity = new TurningGravity(REST, 3000);
      gravity.turnTo(world, new Vector3(0.5, -0.8, 0.2), 85 * (chosen.severity ?? 0.8));
      world.hazards.push(gravity);
    },
    /** `size` is the radius. Trigger `domeDown` to see it fall. */
    dome(chosen) {
      const projector = new ShieldProjector(chosen.size ?? 90, 1e6);
      guests.push(world.spawn(projector.settle(new Vector3(0, -40, 170), Vector3.Up())));
    },
    domeDown() {
      for (const guest of guests) if (guest instanceof ShieldProjector) world.destroy(guest);
    },
    /** `severity` is the alarm. */
    gaze(chosen) {
      const dish = new RadarDish({ sweepRate: 0.25, startAngle: 2.2, elevation: 0 });
      guests.push(world.spawn(dish.settle(new Vector3(-190, -40, 260), Vector3.Up())));
      const net = new SearchNet([dish]);
      net.alarm = chosen.severity ?? 0;
      world.hazards.push(net);
    },
    siegeGun() {
      const gun = new SiegeGun(1, 0.2);
      gun.chooseVictim = () => target;
      const front = new Vector3(-0.4, 0, -1);
      guests.push(world.spawn(gun.settle(new Vector3(70, -40, 150), Vector3.Up(), front)));
    },
    /** The end of the fortress. Look at it from `boss`. */
    fortressFall() {
      const fort = invite(new Bastion(), new Vector3(0, -50, 1500));
      // Awake it would call off every warning that it has not given itself.
      fort.sleep();
      const center = fort.toWorld(new Vector3(0, 50, 0));
      world.telegraphs.warn(world, {
        ownerId: fort.id,
        shape: { kind: 'sphere', center, radius: BLAST_RADIUS },
        delay: 1,
        onLand: () => {
          world.destroy(fort);
        },
      });
    },
  };
}

const REST = Vector3.Zero();

/** The arsenal of the player, and stand-ins for what aliens fire. */
const WEAPONS: Readonly<Record<string, WeaponDef>> = {
  ...PLAYER_WEAPONS,
  alienBolt: { ...PLAYER_WEAPONS.pulseCannon, id: 'alienBolt', speed: 520 },
  alienBall: { ...PLAYER_WEAPONS.pulseCannon, id: 'alienBall', speed: 210, life: 4 },
  alienMissile: { ...PLAYER_WEAPONS.homingMissile, id: 'alienMissile', speed: 240 },
};

const HULL_SHAPES: readonly ColliderShape[] = [
  {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(0, 0, -4.5),
    to: new Vector3(0, 0, 4.6),
    radius: 1.4,
  },
  {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(-6, -0.2, -2.2),
    to: new Vector3(6, -0.2, -2.2),
    radius: 0.5,
  },
];

const GIANT_SHAPES: readonly ColliderShape[] = [
  {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(-52, 0, 0),
    to: new Vector3(52, 0, 0),
    radius: 12,
  },
  { kind: 'sphere', part: 'hull', center: new Vector3(-20, 10, 0), radius: 10 },
  { kind: 'sphere', part: 'hull', center: new Vector3(26, -8, 6), radius: 9 },
];

function createPanel(
  overlay: HTMLElement,
  effects: Readonly<Record<string, (chosen: TriggerOptions) => void>>,
  look: (name: string) => void,
  setBackdrop: (name: string) => void,
): HTMLElement {
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:absolute;left:12px;bottom:12px;right:12px;display:flex;flex-wrap:wrap;gap:6px;' +
    'pointer-events:auto;font:12px system-ui;opacity:.75';
  const add = (label: string, color: string, run: () => void): void => {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.cssText = `padding:5px 9px;border:1px solid ${color};border-radius:5px;background:#0b1018cc;color:#dfe9f5;cursor:pointer`;
    button.addEventListener('click', run);
    panel.append(button);
  };
  for (const name of Object.keys(VIEWS)) {
    add(name, '#4a6b8a', () => {
      look(name);
    });
  }
  for (const name of ['dark', 'bright']) {
    add(name, '#8a7a4a', () => {
      setBackdrop(name);
    });
  }
  for (const [name, effect] of Object.entries(effects)) {
    if (name === 'telegraph') {
      for (const shape of ['beam', 'corridor', 'sphere', 'cone'] as const) {
        add(`warn ${shape}`, '#8a5a4a', () => {
          effect({ shape });
        });
      }
    } else {
      add(name, '#3f8f7a', () => {
        effect({});
      });
    }
  }
  if (new URLSearchParams(window.location.search).get('panel') !== '0') overlay.append(panel);
  return panel;
}

function metal(scene: Scene, color: Color3, roughness = 0.42): PBRMaterial {
  const material = new PBRMaterial('testMetal', scene);
  material.albedoColor = color;
  material.metallic = 0.25;
  material.roughness = roughness;
  // Sun, fill light and all six lights of the effects.
  material.maxSimultaneousLights = 8;
  return material;
}

function createHull(scene: Scene): {
  root: TransformNode;
  exhausts: TransformNode[];
  tips: TransformNode[];
} {
  const root = new TransformNode('testHull', scene);
  root.rotationQuaternion = Quaternion.Identity();
  const paint = metal(scene, new Color3(0.2, 0.22, 0.26));
  const dark = metal(scene, new Color3(0.09, 0.095, 0.11), 0.6);
  const add = (mesh: Mesh, position: Vector3, material: PBRMaterial): Mesh => {
    mesh.position.copyFrom(position);
    mesh.parent = root;
    mesh.material = material;
    return mesh;
  };
  const body = add(
    MeshBuilder.CreateCylinder(
      'body',
      { height: 12, diameterTop: 0.6, diameterBottom: 2.8, tessellation: 10 },
      scene,
    ),
    new Vector3(0, 0, 0.6),
    paint,
  );
  body.rotation.x = Math.PI / 2;
  body.convertToFlatShadedMesh();
  add(
    MeshBuilder.CreateBox('spine', { width: 0.9, height: 0.7, depth: 6 }, scene),
    new Vector3(0, 1.05, -1.8),
    dark,
  );
  const exhausts: TransformNode[] = [];
  const tips: TransformNode[] = [];
  for (const side of [-1, 1]) {
    const wing = add(
      MeshBuilder.CreateBox('wing', { width: 5.2, height: 0.22, depth: 3 }, scene),
      new Vector3(side * 3.8, -0.2, -2),
      paint,
    );
    wing.rotation.y = side * 0.35;
    const nacelle = add(
      MeshBuilder.CreateCylinder(
        'nacelle',
        { height: 4.4, diameterTop: 1.2, diameterBottom: 1.6, tessellation: 16 },
        scene,
      ),
      new Vector3(side * 2.1, 0.1, -4),
      dark,
    );
    nacelle.rotation.x = Math.PI / 2;
    const exhaust = new TransformNode('exhaust', scene);
    exhaust.parent = root;
    exhaust.position.set(side * 2.1, 0.1, -6.22);
    exhaust.rotation.y = Math.PI;
    exhausts.push(exhaust);
    const tip = new TransformNode('tip', scene);
    tip.parent = root;
    tip.position.set(side * 6.3, -0.2, -3.6);
    tips.push(tip);
  }
  return { root, exhausts, tips };
}

function createBigHull(scene: Scene): TransformNode {
  const root = new TransformNode('bigHull', scene);
  const paint = metal(scene, new Color3(0.2, 0.17, 0.26), 0.5);
  const rng = new Rng('vfx-page/giant');
  for (let i = 0; i < 46; i++) {
    const along = rng.range(-1, 1);
    const girth = 12 * (1 - along * along * 0.7);
    const box = MeshBuilder.CreateBox(
      'section',
      {
        width: rng.range(8, 30),
        height: rng.range(0.4, 1.4) * girth,
        depth: rng.range(0.4, 1.6) * girth,
      },
      scene,
    );
    box.position.set(along * 50, rng.range(-0.4, 0.4) * girth, rng.range(-0.4, 0.4) * girth);
    box.parent = root;
    box.material = paint;
  }
  return root;
}

function createRock(scene: Scene, position: Vector3, radius: number): Mesh {
  const rock = MeshBuilder.CreateIcoSphere(
    'rock',
    { radius, subdivisions: 24, flat: false },
    scene,
  );
  const points = rock.getVerticesData(VertexBuffer.PositionKind) ?? [];
  for (let i = 0; i < points.length; i += 3) {
    const x = (points[i] ?? 0) / radius;
    const y = (points[i + 1] ?? 0) / radius;
    const z = (points[i + 2] ?? 0) / radius;
    const bump =
      1 +
      0.13 * Math.sin(x * 3 + y * 2) +
      0.08 * Math.sin(z * 4 - x * 3 + 1) +
      0.04 * Math.sin(y * 7 + z * 5 + Math.sin(x * 6)) +
      0.015 * Math.sin(x * 13 - z * 11 + 2 * Math.sin(y * 9));
    points[i] = x * bump * radius;
    points[i + 1] = y * bump * radius;
    points[i + 2] = z * bump * radius;
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(points, rock.getIndices(), normals);
  rock.updateVerticesData(VertexBuffer.PositionKind, points);
  rock.setVerticesData(VertexBuffer.NormalKind, normals);
  const stone = metal(scene, new Color3(0.13, 0.11, 0.095), 0.95);
  stone.metallic = 0;
  rock.material = stone;
  rock.position.copyFrom(position);
  return rock;
}

const skyVertex = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const skyFragment = `
precision highp float;
${MATH_GLSL}
varying vec3 vWay;
void main() {
  vec3 w = normalize(vWay);
  float cloud = 0.0;
  float size = 2.2;
  float part = 0.55;
  for (int i = 0; i < 5; i++) {
    cloud += noise3(w * size + 7.0) * part;
    size *= 2.1;
    part *= 0.52;
  }
  cloud = smoothstep(0.42, 0.95, cloud);
  vec3 color = mix(vec3(0.004, 0.006, 0.014), vec3(0.05, 0.075, 0.16), cloud);
  color += vec3(0.16, 0.06, 0.12) * pow(cloud, 3.0);
  vec3 cell = floor(w * 260.0);
  float star = hash3d(cell + 3.0);
  float d = length(fract(w * 260.0) - 0.5);
  color += step(0.9965, star) * smoothstep(0.4, 0.0, d) * vec3(1.4, 1.5, 1.8);
  gl_FragColor = vec4(color, 1.0);
}`;

function createBackdrop(scene: Scene): Mesh {
  const sky = MeshBuilder.CreateSphere('sky', { diameter: 60_000, segments: 24 }, scene);
  const material = new ShaderMaterial(
    'sky',
    scene,
    { vertexSource: skyVertex, fragmentSource: skyFragment },
    { attributes: ['position'], uniforms: ['worldViewProjection'] },
  );
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  sky.material = material;
  sky.infiniteDistance = true;
  return sky;
}

const planetFragment = `
precision highp float;
${MATH_GLSL}
varying vec3 vWay;
void main() {
  vec3 w = normalize(vWay);
  float band = noise3(vec3(w.x * 2.0, w.y * 14.0, w.z * 2.0) + 3.0) * 0.6
    + noise3(vec3(w.x * 9.0, w.y * 34.0, w.z * 9.0)) * 0.4;
  float light = smoothstep(-0.15, 0.9, dot(w, normalize(vec3(0.5, 0.35, -0.75))));
  vec3 color = mix(vec3(0.75, 0.62, 0.46), vec3(1.0, 0.95, 0.86), band) * light * 1.05;
  gl_FragColor = vec4(color + vec3(0.01, 0.015, 0.03), 1.0);
}`;

function createPlanet(scene: Scene): Mesh {
  const planet = MeshBuilder.CreateSphere('planet', { diameter: 5200, segments: 64 }, scene);
  planet.position.set(500, -400, 4200);
  const material = new ShaderMaterial(
    'planet',
    scene,
    { vertexSource: skyVertex, fragmentSource: planetFragment },
    { attributes: ['position'], uniforms: ['worldViewProjection'] },
  );
  planet.material = material;
  return planet;
}
