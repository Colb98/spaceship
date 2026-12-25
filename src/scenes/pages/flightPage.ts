import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { FixedLoop } from '@/core/FixedLoop';
import { InputController } from '@/core/InputController';
import { Rng } from '@/core/Rng';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';
import type { Page, PageContext } from '@/scenes/Page';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import { SpaceDust } from '@/vfx/SpaceDust';
import { CameraRig } from '@/view/CameraRig';
import { ProjectileView } from '@/view/ProjectileView';

const ROCKS = 700;

/** Test page for flight, guns and collisions, with stand-in shapes for the ship and rocks. */
export function createFlightPage(context: PageContext): Page {
  const { engine, canvas, overlay } = context;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.004, 0.006, 0.012, 1);
  scene.skipPointerMovePicking = true;

  const world = new World('flight-page');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  world.bodies.push({ id: 'planet', position: new Vector3(2600, -900, 6000), radius: 2200 });

  const sun = new DirectionalLight('sun', new Vector3(-0.6, -0.35, 0.7), scene);
  sun.intensity = 4;
  const fill = new HemisphericLight('fill', new Vector3(0, 1, 0), scene);
  fill.intensity = 0.25;

  const planet = MeshBuilder.CreateSphere('planet', { diameter: 4400, segments: 64 }, scene);
  planet.position.copyFrom(world.bodies[0]?.position ?? Vector3.Zero());
  planet.material = createMaterial(scene, new Color3(0.12, 0.2, 0.3), 0, 0.9);

  const rockIndex = createRocks(world, scene);
  world.events.on('obstacleDestroyed', ({ obstacleId }) => {
    rockIndex(obstacleId);
  });

  const ship = createStandInShip(scene);
  const rig = new CameraRig(scene);
  rig.snap(player);
  const pipeline = new RenderPipeline(scene, rig.camera);
  const projectiles = new ProjectileView(world.projectiles, scene);
  const dust = new SpaceDust(scene);

  world.events.on('collision', ({ impactSpeed, normal, isGraze }) => {
    rig.shake(isGraze ? 0.08 : Math.min(1, impactSpeed / 110), normal);
  });

  const input = new InputController(canvas);
  input.isFlying = true;
  const crosshair = document.createElement('div');
  crosshair.style.cssText =
    'position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px;border:1.5px solid #9fe8ff;border-radius:50%;opacity:.8';
  overlay.append(crosshair);
  const onClick = (): void => {
    void input.capture();
  };
  canvas.addEventListener('click', onClick);

  let scripted: Partial<PilotCommand> | null = null;
  const loop = new FixedLoop(() => {
    world.step(scripted ? { ...createPilotCommand(), ...scripted } : input.read());
  });

  return {
    scene,
    update(frameSeconds) {
      const blend = loop.advance(frameSeconds);
      Vector3.LerpToRef(player.previousPosition, player.position, blend, ship.position);
      Quaternion.SlerpToRef(player.previousRotation, player.rotation, blend, shipRotation);
      ship.rotationQuaternion = shipRotation;
      ship.setEnabled(player.isAlive);
      rig.update(world, player, blend, frameSeconds);
      pipeline.update(frameSeconds);
      rig.camera.computeWorldMatrix();
      projectiles.update(blend);
      dust.update(player.velocity);
    },
    dispose() {
      canvas.removeEventListener('click', onClick);
      input.dispose();
      crosshair.remove();
      scene.dispose();
    },
    /** Lets the browser console fly the ship. */
    ...{
      world,
      player,
      fly(command: Partial<PilotCommand> | null): void {
        scripted = command;
      },
    },
  };
}

const shipRotation = new Quaternion();

function createMaterial(
  scene: Scene,
  color: Color3,
  metallic: number,
  roughness: number,
): PBRMaterial {
  const material = new PBRMaterial('material', scene);
  material.albedoColor = color;
  material.metallic = metallic;
  material.roughness = roughness;
  return material;
}

function createStandInShip(scene: Scene): TransformNode {
  const root = new TransformNode('ship', scene);
  const hull = createMaterial(scene, new Color3(0.55, 0.58, 0.62), 0.2, 0.45);
  const glow = createMaterial(scene, Color3.Black(), 0, 1);
  glow.emissiveColor = new Color3(0.8, 4, 9);
  const add = (mesh: Mesh, x: number, y: number, z: number, material = hull): Mesh => {
    mesh.position.set(x, y, z);
    mesh.parent = root;
    mesh.material = material;
    return mesh;
  };
  const body = add(
    MeshBuilder.CreateCylinder('body', {
      height: 13,
      diameterTop: 0.7,
      diameterBottom: 3,
      tessellation: 8,
    }),
    0,
    0,
    0.3,
  );
  body.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    const wing = add(
      MeshBuilder.CreateBox('wing', { width: 5, height: 0.25, depth: 3.4 }),
      side * 3.9,
      -0.2,
      -2,
    );
    wing.rotation.y = side * 0.35;
    const engine = add(
      MeshBuilder.CreateCylinder('engine', { height: 4.5, diameter: 1.7, tessellation: 12 }),
      side * 2.1,
      0.1,
      -4.2,
    );
    engine.rotation.x = Math.PI / 2;
    const flame = add(
      MeshBuilder.CreateCylinder('flame', { height: 0.2, diameter: 1.35, tessellation: 16 }),
      side * 2.1,
      0.1,
      -6.5,
      glow,
    );
    flame.rotation.x = Math.PI / 2;
  }
  return root;
}

/** Places the rocks and returns the function that hides one again. */
function createRocks(world: World, scene: Scene): (id: number) => void {
  const rng = new Rng('flight-page/rocks');
  const rock = MeshBuilder.CreateIcoSphere('rock', { radius: 1, subdivisions: 4 }, scene);
  const positions = rock.getVerticesData(VertexBuffer.PositionKind);
  if (positions) {
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] ?? 0;
      const y = positions[i + 1] ?? 0;
      const z = positions[i + 2] ?? 0;
      const bump = 1 + 0.16 * Math.sin(x * 5 + y * 3) + 0.11 * Math.sin(z * 7 - x * 4 + 1);
      positions[i] = x * bump;
      positions[i + 1] = y * bump;
      positions[i + 2] = z * bump;
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, rock.getIndices(), normals);
    rock.updateVerticesData(VertexBuffer.PositionKind, positions);
    rock.setVerticesData(VertexBuffer.NormalKind, normals);
  }
  rock.material = createMaterial(scene, new Color3(0.32, 0.27, 0.23), 0, 0.92);

  const matrices = new Float32Array(ROCKS * 16);
  const indexById = new Map<number, number>();
  for (let i = 0; i < ROCKS; i++) {
    const radius = 6 + rng.next() ** 3 * 90;
    const position = new Vector3(
      rng.range(-2500, 2500),
      rng.range(-500, 500),
      rng.range(250, 5200),
    );
    const rotation = Quaternion.FromEulerAngles(rng.range(0, 6), rng.range(0, 6), 0);
    const id = world.takeId();
    world.obstacles.add({
      id,
      position,
      rotation,
      radius,
      shapes: null,
      surface: 'rock',
      variant: 0,
      toughness: radius < 30 ? radius * 6 : Infinity,
    });
    Matrix.ComposeToRef(new Vector3(radius, radius, radius), rotation, position, matrix);
    matrix.copyToArray(matrices, i * 16);
    indexById.set(id, i);
  }
  rock.thinInstanceSetBuffer('matrix', matrices, 16, false);
  rock.alwaysSelectAsActiveMesh = true;
  return (id) => {
    const index = indexById.get(id);
    if (index === undefined) return;
    matrices.fill(0, index * 16, index * 16 + 16);
    rock.thinInstanceBufferUpdated('matrix');
  };
}

const matrix = new Matrix();
