import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';

import { lookRotationToRef } from '@/gameplay/mathUtils';
import { World } from '@/gameplay/World';
import type { Page, PageContext } from '@/scenes/Page';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import { generateSystem } from '@/world/gen/generateSystem';
import { populateWorld } from '@/world/gen/populateWorld';
import { systemSpec } from '@/world/gen/systems';
import type { SystemDescription, Vec3 } from '@/world/gen/types';
import { length } from '@/world/gen/vec';
import { SystemView } from '@/world/render/SystemView';

interface Shot {
  position: Vector3;
  forward: Vector3;
  up?: Vector3;
}

const toVector = ({ x, y, z }: Vec3): Vector3 => new Vector3(x, y, z);

/**
 * Test page for star systems.
 *   system=1..10, seed=<text>
 *   view=overview | back | star | near | far | night | belt | ring | piece | backlit
 *   piece=<0..11> which base shape the obstacle views show
 *   planet=<index> for the planet views, height=<metres> above its surface
 *   quality=low | medium | high
 *   probe=1 puts metal spheres in front of the camera
 *   fly=1 flies through the system at 300 m/s
 * Keys W A S D, Q E and the mouse fly freely.
 */
export async function createWorldPage(context: PageContext): Promise<Page> {
  const { engine, canvas, options } = context;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 1);
  scene.skipPointerMovePicking = true;

  const wantedQuality = options.get('quality');
  const quality = wantedQuality === 'low' || wantedQuality === 'medium' ? wantedQuality : 'high';
  const chapter = Number(options.get('system') ?? '1');
  const description = generateSystem(systemSpec(chapter), options.get('seed') ?? 'campaign');
  const world = new World('world-page');
  populateWorld(world, description);
  const start = performance.now();
  const view = await SystemView.create(scene, description, world.obstacles.all.values(), quality);
  const loadMs = performance.now() - start;
  scene.environmentTexture = view.environment;

  const camera = new UniversalCamera('worldCamera', Vector3.Zero(), scene);
  camera.minZ = 1.5;
  camera.maxZ = 90_000;
  camera.fov = 1.02;
  camera.rotationQuaternion = new Quaternion();
  camera.inputs.clear();
  const pipeline = new RenderPipeline(scene, camera, quality);

  const shots = createShots(description, options);
  const show = (name: string): void => {
    const shot = shots[name];
    if (!shot) throw new Error(`Unknown view ${name}`);
    camera.position.copyFrom(shot.position);
    lookRotationToRef(shot.forward, shot.up ?? Vector3.UpReadOnly, rotationOf(camera));
  };
  show(options.get('view') ?? 'overview');
  if (options.has('probe')) addProbes(scene, camera);

  const keys = new Set<string>();
  const onKey = (event: KeyboardEvent): void => {
    if (event.type === 'keydown') keys.add(event.code);
    else keys.delete(event.code);
  };
  const onMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== canvas) return;
    turn.set(event.movementY * 0.0015, event.movementX * 0.0015, 0);
    const rotation = rotationOf(camera);
    rotation.multiplyInPlace(Quaternion.FromEulerVector(turn)).normalize();
  };
  const onClick = (): void => {
    void canvas.requestPointerLock();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);

  const isFlying = options.has('fly');
  let flown = 0;
  return {
    scene,
    update(dt) {
      const rotation = rotationOf(camera);
      if (isFlying) {
        flown += dt;
        // A slow weave, so the parallax of near and far things shows.
        turn.set(Math.sin(flown * 0.31) * 0.09 * dt, Math.cos(flown * 0.23) * 0.16 * dt, 0);
        rotation.multiplyInPlace(Quaternion.FromEulerVector(turn)).normalize();
      }
      const roll = Number(keys.has('KeyQ')) - Number(keys.has('KeyE'));
      if (roll) rotation.multiplyInPlace(Quaternion.RotationAxis(Vector3.Forward(), roll * dt));
      move.set(
        Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
        Number(keys.has('Space')) - Number(keys.has('ControlLeft')),
        Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + Number(isFlying),
      );
      const speed = keys.has('ShiftLeft') ? 1500 : 300;
      move.scaleInPlace(speed * dt).rotateByQuaternionToRef(rotation, move);
      camera.position.addInPlace(move);
      view.update(dt);
      pipeline.update(dt);
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('click', onClick);
      view.dispose();
      scene.dispose();
    },
    /** For the browser console and the screenshot script. */
    ...{ world, view, description, camera, show, loadMs },
  };
}

const turn = new Vector3();
const move = new Vector3();

function rotationOf(camera: UniversalCamera): Quaternion {
  camera.rotationQuaternion ??= new Quaternion();
  return camera.rotationQuaternion;
}

function createShots(system: SystemDescription, options: URLSearchParams): Record<string, Shot> {
  const start = toVector(system.start.position);
  const forward = toVector(system.start.forward);
  const planet = system.planets[Number(options.get('planet') ?? '0')] ?? system.planets[0];
  const shots: Record<string, Shot> = {
    overview: { position: start, forward },
    back: { position: start, forward: forward.negate() },
    star: { position: start, forward: toVector(system.star.direction) },
  };
  if (!planet) return shots;

  const center = toVector(planet.position);
  const toSun = toVector(system.star.position).subtractInPlace(center).normalize();
  const side = Vector3.Cross(Vector3.Up(), toSun).normalize();
  const above = (direction: Vector3, height: number): Vector3 =>
    center.add(direction.scale(planet.radius + height));
  const height = Number(options.get('height') ?? '300');
  // Morning light: the sun stands low, so the relief throws its shape on the ground.
  const morning = side.scale(0.86).add(toSun.scale(0.5)).normalize();
  const ahead = Vector3.Cross(morning, Vector3.Up()).normalize();
  shots.near = {
    position: above(morning, height),
    forward: ahead.subtract(morning.scale(0.34)).normalize(),
    up: morning,
  };
  const half = side.scale(0.8).add(toSun.scale(0.6)).normalize();
  shots.far = { position: above(half, 10_000), forward: half.negate() };
  const night = side.scale(0.35).subtract(toSun.scale(0.93)).normalize();
  shots.night = { position: above(night, planet.radius * 1.1), forward: night.negate() };

  const belt = system.belts[0];
  const cluster = belt ? densestPlace(system) : start;
  shots.belt = {
    position: cluster,
    forward: toVector(system.star.direction).scale(0.35).add(forward).normalize(),
  };
  // One piece of each base shape can be looked at: `piece` picks it.
  const wanted = Number(options.get('piece') ?? '0');
  const pieces = system.obstacles
    .filter(({ radius }) => radius > 28 && radius < 90)
    .sort((a, b) => length(a.position) - length(b.position));
  const piece = pieces.find(({ variant }) => variant === wanted % 12) ?? pieces[0];
  if (piece) {
    const at = toVector(piece.position);
    const sun = toVector(system.star.direction);
    const across = Vector3.Cross(sun, Vector3.Up()).normalize();
    const out = across.scale(0.8).add(sun.scale(0.6)).add(Vector3.Up().scale(0.25)).normalize();
    shots.piece = { position: at.add(out.scale(piece.radius * 2.9)), forward: out.negate() };
    const back = across.scale(0.75).subtract(sun.scale(0.65)).normalize();
    shots.backlit = { position: at.add(back.scale(piece.radius * 2.9)), forward: back.negate() };
  }
  const ringed = system.planets.find(({ rings }) => rings);
  if (ringed?.rings) {
    const axis = toVector(ringed.axis);
    const out = Vector3.Cross(axis, toVector(system.star.direction)).normalize();
    const radius = ringed.radius * (ringed.rings.inner * 0.35 + ringed.rings.outer * 0.65);
    shots.ring = {
      position: toVector(ringed.position).add(out.scale(radius)).add(axis.scale(170)),
      forward: Vector3.Cross(out, axis).subtract(out.scale(0.55)).subtract(axis.scale(0.1)),
      up: axis,
    };
  }
  return shots;
}

/** The obstacle with most neighbours, seen from a little distance. */
function densestPlace(system: SystemDescription): Vector3 {
  let best = Vector3.Zero();
  let most = -1;
  for (let i = 0; i < system.obstacles.length; i += 7) {
    const at = system.obstacles[i]?.position;
    if (!at) continue;
    let count = 0;
    let isBlocked = false;
    for (const { position, radius } of system.obstacles) {
      const x = position.x - at.x;
      const y = position.y - at.y;
      const z = position.z - at.z + 150;
      const d2 = x * x + y * y + z * z;
      if (d2 < 800 * 800) count++;
      if (d2 < (radius + 25) ** 2) isBlocked = true;
    }
    if (count > most && !isBlocked) {
      most = count;
      best = new Vector3(at.x, at.y, at.z - 150);
    }
  }
  return best;
}

/** Spheres of smooth, brushed and painted metal, to judge the light on ships. */
function addProbes(scene: Scene, camera: UniversalCamera): void {
  const looks = [
    { x: -6, metallic: 1, roughness: 0.05, color: new Color3(0.9, 0.9, 0.9) },
    { x: 0, metallic: 1, roughness: 0.38, color: new Color3(0.72, 0.73, 0.76) },
    { x: 6, metallic: 0, roughness: 0.6, color: new Color3(0.5, 0.5, 0.5) },
  ];
  for (const { x, metallic, roughness, color } of looks) {
    const sphere = MeshBuilder.CreateSphere('probe', { diameter: 5, segments: 48 }, scene);
    const material = new PBRMaterial('probe', scene);
    material.metallic = metallic;
    material.roughness = roughness;
    material.albedoColor = color;
    sphere.material = material;
    sphere.position.set(x, -4, 24);
    sphere.parent = camera;
  }
}
