import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { BackgroundMaterial } from '@babylonjs/core/Materials/Background/backgroundMaterial';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';
import { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import type { ColliderShape } from '@/gameplay/collision';
import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { Courier } from '@/gameplay/enemies/Courier';
import { Drone, DroneSwarm } from '@/gameplay/enemies/Drone';
import { Frigate } from '@/gameplay/enemies/Frigate';
import { Interceptor } from '@/gameplay/enemies/Interceptor';
import { CAMERA_DISTANCE, CAMERA_HEIGHT, PlayerShip } from '@/gameplay/PlayerShip';
import { Station } from '@/gameplay/Station';
import type { Page, PageContext } from '@/scenes/Page';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import { HullMaterial } from '@/view/materials/HullMaterial';
import { MODEL_NAMES, ModelLibrary } from '@/view/ModelLibrary';
import type { ModelInstance, ModelName } from '@/view/ModelLibrary';

const SUN_DIRECTION = new Vector3(-0.62, -0.55, 0.5).normalize();
const GAME_FOV = 1.02;
const TURN_SPEED = 0.006;

/**
 * Test page for models. Options: `model`, `yaw` and `pitch` in degrees (0, 0 looks at the tail),
 * `distance` in metres, `damage` 0 to 1, `part` to damage only that part, `hide=1` to remove it
 * instead, `only` to show a single part, `view=game` for the camera of the game, `count` for a grid of copies, `glow` for the
 * engines, `spin=1` to turn slowly, `shapes=1` to draw the collision volumes of the simulation.
 * Drag to orbit, wheel to zoom.
 */
export async function createModelsPage(context: PageContext): Promise<Page> {
  const { engine, canvas, options } = context;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.002, 0.003, 0.006, 1);
  scene.skipPointerMovePicking = true;
  const number = (name: string, fallback: number): number => {
    const value = Number(options.get(name) ?? fallback);
    return Number.isFinite(value) ? value : fallback;
  };

  await createSurroundings(scene);
  const sun = new DirectionalLight('sun', SUN_DIRECTION, scene);
  sun.intensity = 5.2;
  sun.diffuse = new Color3(1, 0.95, 0.88);

  const library = new ModelLibrary(scene);
  const requested = options.get('model') ?? 'player_interceptor';
  const name: ModelName = MODEL_NAMES.find((known) => known === requested) ?? 'player_interceptor';
  await library.load(name);
  const copies: ModelInstance[] = [];
  const count = Math.max(1, number('count', 1));
  for (let i = 0; i < count; i++) {
    const copy = library.create(name);
    const side = Math.ceil(Math.sqrt(count));
    if (count > 1) {
      const spacing = copy.radius * 2.4;
      copy.root.position.set(
        ((i % side) - (side - 1) / 2) * spacing,
        0,
        Math.floor(i / side) * spacing,
      );
    }
    copies.push(copy);
  }
  const [model] = copies;
  if (!model) throw new Error('No model');

  const target = options.get('part');
  for (const copy of copies) {
    for (const part of copy.parts.values()) {
      if (target !== null && part.name !== target) continue;
      if (options.get('hide') === '1') part.setVisible(false);
      else part.setDamage(number('damage', 0));
    }
    const only = options.get('only');
    for (const part of copy.parts.values()) {
      part.setEngineGlow(number('glow', 1));
      if (only !== null) part.setVisible(part.name === only);
    }
  }

  // Self shadows: without them the wings float over nothing.
  const shadows = new ShadowGenerator(2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.004;
  shadows.normalBias = 0.012;
  sun.autoUpdateExtends = true;
  for (const copy of copies) {
    for (const part of copy.parts.values()) {
      for (const mesh of part.meshes) {
        if (mesh.sourceMesh.material instanceof HullMaterial) shadows.addShadowCaster(mesh);
        mesh.sourceMesh.receiveShadows = true;
      }
    }
  }

  if (options.get('shapes') === '1') {
    drawShapes(COLLIDERS[name]?.() ?? [], model.root, scene);
  }

  const camera = new UniversalCamera('mainCamera', Vector3.Zero(), scene);
  camera.inputs.clear();
  camera.minZ = Math.max(0.3, model.radius * 0.02);
  camera.maxZ = 90_000;
  camera.fov = options.get('view') === 'game' ? GAME_FOV : number('fov', 0.62);
  const attitude = new Quaternion();
  camera.rotationQuaternion = attitude;
  const orbit = {
    yaw: (number('yaw', 0) * Math.PI) / 180,
    pitch: (number('pitch', 13) * Math.PI) / 180,
    distance: number('distance', model.radius * 2.6),
    height: number('height', 0),
    along: number('along', 0),
  };
  const pipeline = new RenderPipeline(scene, camera);

  const onMove = (event: PointerEvent): void => {
    if (event.buttons === 0) return;
    orbit.yaw += event.movementX * TURN_SPEED;
    orbit.pitch = Math.min(1.5, Math.max(-1.5, orbit.pitch + event.movementY * TURN_SPEED));
  };
  const onWheel = (event: WheelEvent): void => {
    orbit.distance *= Math.exp(event.deltaY * 0.001);
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('wheel', onWheel, { passive: true });

  const offset = new Vector3();
  const focus = new Vector3();
  return {
    scene,
    update(frameSeconds) {
      if (options.get('spin') === '1') orbit.yaw += frameSeconds * 0.35;
      if (options.get('view') === 'game') {
        camera.position.set(0, CAMERA_HEIGHT, -CAMERA_DISTANCE);
        attitude.copyFromFloats(0, 0, 0, 1);
      } else {
        const flat = Math.cos(orbit.pitch) * orbit.distance;
        focus.set(0, orbit.height, orbit.along);
        offset.set(
          -Math.sin(orbit.yaw) * flat,
          Math.sin(orbit.pitch) * orbit.distance,
          -Math.cos(orbit.yaw) * flat,
        );
        focus.addToRef(offset, camera.position);
        Quaternion.RotationYawPitchRollToRef(orbit.yaw, orbit.pitch, 0, attitude);
      }
      library.update(frameSeconds);
      pipeline.update(frameSeconds);
    },
    dispose() {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('wheel', onWheel);
      shadows.dispose();
      library.dispose();
      scene.dispose();
    },
    /** For the console and for scripts/shot.mjs. */
    ...{ library, model, orbit, camera },
  };
}

/** Collision volumes by model name, for comparing them with what is seen. */
const COLLIDERS: Readonly<Record<string, () => readonly ColliderShape[]>> = {
  player_interceptor: () => new PlayerShip().shapes,
  alien_drone: () => new Drone(new DroneSwarm()).shapes,
  alien_interceptor: () => new Interceptor().shapes,
  alien_frigate: () => new Frigate().shapes,
  alien_courier: () => new Courier().shapes,
  boss_broodmother: () => new Broodmother().shapes,
  station_fuel: () => new Station('fuel', Vector3.Zero(), Quaternion.Identity()).shapes,
  station_repair: () => new Station('repair', Vector3.Zero(), Quaternion.Identity()).shapes,
};

/** Wire outlines: green for the hull, yellow for the other zones. */
function drawShapes(shapes: readonly ColliderShape[], parent: TransformNode, scene: Scene): void {
  const circle = (center: Vector3, u: Vector3, v: Vector3, radius: number): Vector3[] =>
    Array.from({ length: 33 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      return center
        .add(u.scale(Math.cos(angle) * radius))
        .addInPlace(v.scale(Math.sin(angle) * radius));
    });
  const [x, y, z] = [Vector3.Right(), Vector3.Up(), Vector3.Forward()];
  for (const shape of shapes) {
    const lines: Vector3[][] = [];
    if (shape.kind === 'box') {
      const { center, half } = shape;
      const corner = (i: number, j: number, k: number): Vector3 =>
        center.add(new Vector3(half.x * i, half.y * j, half.z * k));
      for (const i of [-1, 1]) {
        for (const j of [-1, 1]) {
          lines.push([corner(i, j, -1), corner(i, j, 1)]);
          lines.push([corner(i, -1, j), corner(i, 1, j)]);
          lines.push([corner(-1, i, j), corner(1, i, j)]);
        }
      }
    } else {
      const ends = shape.kind === 'sphere' ? [shape.center] : [shape.from, shape.to];
      for (const end of ends) {
        lines.push(circle(end, x, y, shape.radius), circle(end, y, z, shape.radius));
        lines.push(circle(end, x, z, shape.radius));
      }
      if (shape.kind === 'capsule') {
        for (const side of [x, y, z, x.negate(), y.negate(), z.negate()]) {
          const off = side.scale(shape.radius);
          lines.push([shape.from.add(off), shape.to.add(off)]);
        }
      }
    }
    const mesh = MeshBuilder.CreateLineSystem('shape', { lines }, scene);
    mesh.color = shape.part === 'hull' ? new Color3(0.1, 1.2, 0.3) : new Color3(1.4, 1.1, 0.1);
    mesh.parent = parent;
  }
}

/**
 * A stand-in for the world's sky: nebula, sun and a planet's light from below, as a filtered
 * reflection cube and as a background with stars.
 */
async function createSurroundings(scene: Scene): Promise<void> {
  const engine = scene.getEngine();
  const size = 128;
  const faces = paintSky(size, false);
  const reflection = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_FLOAT,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  reflection.gammaSpace = false;
  const [right, left, up, down, front, back] = faces;
  if (!right || !left || !up || !down || !front || !back) throw new Error('Six faces expected');
  reflection.sphericalPolynomial =
    CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
      size,
      right,
      left,
      up,
      down,
      front,
      back,
      format: Constants.TEXTUREFORMAT_RGBA,
      type: Constants.TEXTURETYPE_FLOAT,
      gammaSpace: false,
    });
  await new HDRFiltering(engine).prefilter(reflection);
  scene.environmentTexture = reflection;

  const skySize = 512;
  const sky = new RawCubeTexture(
    scene,
    paintSky(skySize, true),
    skySize,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_FLOAT,
    false,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  sky.coordinatesMode = Texture.SKYBOX_MODE;
  sky.gammaSpace = false;
  const material = new BackgroundMaterial('sky', scene);
  material.reflectionTexture = sky;
  material.backFaceCulling = false;
  const box = MeshBuilder.CreateBox('sky', { size: 60_000 }, scene);
  box.material = material;
  box.infiniteDistance = true;
  box.isPickable = false;
}

/** Six float faces in the order +x, -x, +y, -y, +z, -z. */
function paintSky(size: number, isBackground: boolean): Float32Array[] {
  const rng = new Rng('models-page/sky');
  const lattice = Float32Array.from({ length: 4096 }, () => rng.next());
  const at = (x: number, y: number, z: number): number =>
    lattice[((x & 15) << 8) | ((y & 15) << 4) | (z & 15)] ?? 0;
  const noise = (x: number, y: number, z: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fade = (t: number): number => t * t * (3 - 2 * t);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const fz = fade(z - iz);
    const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
    const row = (dy: number, dz: number): number =>
      mix(at(ix, iy + dy, iz + dz), at(ix + 1, iy + dy, iz + dz), fx);
    return mix(mix(row(0, 0), row(1, 0), fy), mix(row(0, 1), row(1, 1), fy), fz);
  };
  const cloud = (x: number, y: number, z: number): number =>
    noise(x, y, z) * 0.52 +
    noise(x * 2.1 + 3, y * 2.1, z * 2.1) * 0.27 +
    noise(x * 4.3, y * 4.3 + 7, z * 4.3) * 0.14 +
    noise(x * 8.7, y * 8.7, z * 8.7 + 5) * 0.07;

  const directions: ((s: number, t: number) => [number, number, number])[] = [
    (s, t) => [1, -t, -s],
    (s, t) => [-1, -t, s],
    (s, t) => [s, 1, t],
    (s, t) => [s, -1, -t],
    (s, t) => [s, -t, 1],
    (s, t) => [-s, -t, -1],
  ];
  return directions.map((direction) => {
    const face = new Float32Array(size * size * 4);
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        let [x, y, z] = direction(((column + 0.5) / size) * 2 - 1, ((row + 0.5) / size) * 2 - 1);
        const length = Math.hypot(x, y, z);
        x /= length;
        y /= length;
        z /= length;
        const density = Math.max(0, cloud(x * 2.2 + 9, y * 2.2 + 4, z * 2.2 + 6) - 0.42) * 2.4;
        const tint = cloud(x * 1.3 + 20, y * 1.3, z * 1.3 + 31);
        const glow = density * density;
        const sunward = -(x * SUN_DIRECTION.x + y * SUN_DIRECTION.y + z * SUN_DIRECTION.z);
        const strength = isBackground ? 0.16 : 1.5;
        let r = (0.012 + glow * (0.35 + 0.9 * tint)) * strength;
        let g = (0.018 + glow * (0.42 + 0.25 * tint)) * strength;
        let b = (0.034 + glow * (0.95 - 0.35 * tint)) * strength;
        const halo = Math.max(0, sunward) ** 24 * 0.5 * (isBackground ? 0.15 : 2.2);
        r += halo;
        g += halo * 0.82;
        b += halo * 0.62;
        if (sunward > 0.9994) {
          r += 60;
          g += 55;
          b += 46;
        } else if (!isBackground) {
          // A lit planet under the ship: the broad, cool light that shapes metal from below.
          const planet = Math.max(0, -y * 0.86 + z * 0.35 - x * 0.37 - 0.42);
          r += planet * 0.55;
          g += planet * 0.95;
          b += planet * 1.5;
          // And a soft key from behind the camera, so the tail never sinks into black.
          const rear = Math.max(0, -z * 0.8 + y * 0.6) ** 6 * 0.55;
          r += rear;
          g += rear * 0.96;
          b += rear * 0.9;
        } else if (rng.next() > 0.9988) {
          const star = rng.next() ** 6 * 2.2 + 0.08;
          r += star;
          g += star * (0.85 + rng.next() * 0.15);
          b += star * (0.8 + rng.next() * 0.4);
        }
        const i = (row * size + column) * 4;
        face[i] = r;
        face[i + 1] = g;
        face[i + 2] = b;
        face[i + 3] = 1;
      }
    }
    return face;
  });
}
