import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { GameEngine } from '@/core/createEngine';
import { damp } from '@/gameplay/mathUtils';
import type { Hangar, HullId } from '@/gameplay/progression';
import { RenderPipeline } from '@/vfx/RenderPipeline';
import { ModelLibrary } from '@/view/ModelLibrary';
import type { ModelInstance } from '@/view/ModelLibrary';
import { generateSystem } from '@/world/gen/generateSystem';
import { systemSpec } from '@/world/gen/systems';
import { SystemView } from '@/world/render/SystemView';

import { modelFor, PLAYER_PAINT } from './looks';
import { paintShip } from './paintShip';

const IDLE_TURN = 0.16;
const DISTANCE = 27;

/** The ship on show behind the workshop and the menus, in front of the first star system. */
export class WorkshopScene {
  private readonly camera: UniversalCamera;
  private ship: ModelInstance | null = null;
  private hull: HullId | null = null;
  private yaw = 2.5;
  private pitch = 0.2;
  private dragYaw = 0;
  private readonly attitude = new Quaternion();
  private readonly cleanup = new AbortController();

  private constructor(
    readonly scene: Scene,
    canvas: HTMLElement,
    private readonly library: ModelLibrary,
    private readonly system: SystemView,
    private readonly pipeline: RenderPipeline,
    camera: UniversalCamera,
  ) {
    this.camera = camera;
    const { signal } = this.cleanup;
    let isDragging = false;
    // The menus lie above the canvas: listen on the whole window.
    window.addEventListener(
      'pointerdown',
      (event) => {
        isDragging = event.target === canvas || !(event.target as Element).closest('button, input');
      },
      { signal },
    );
    window.addEventListener('pointerup', () => (isDragging = false), { signal });
    window.addEventListener(
      'pointermove',
      (event) => {
        if (!isDragging || event.buttons === 0) return;
        this.dragYaw = event.movementX * -0.008;
        this.yaw += this.dragYaw;
        this.pitch = Math.min(1.1, Math.max(-0.7, this.pitch + event.movementY * 0.005));
      },
      { signal },
    );
  }

  static async create(engine: GameEngine, canvas: HTMLElement): Promise<WorkshopScene> {
    const scene = new Scene(engine.engine);
    scene.clearColor = new Color4(0, 0, 0, 1);
    scene.skipPointerMovePicking = true;
    const camera = new UniversalCamera('workshopCamera', new Vector3(0, 0, -DISTANCE), scene);
    camera.inputs.clear();
    camera.minZ = 1;
    camera.maxZ = 90_000;
    camera.fov = 0.62;
    const library = new ModelLibrary(scene);
    const description = generateSystem(systemSpec(1), 'workshop');
    description.obstacles = [];
    const system = await SystemView.create(scene, description, [], 'medium');
    scene.environmentTexture = system.environment;
    // A cool light from behind draws the outline of the ship against the dark sky.
    const rim = new DirectionalLight('rim', new Vector3(0.7, -0.35, -0.8), scene);
    rim.diffuse = new Color3(0.55, 0.75, 1);
    rim.intensity = 2.2;
    const pipeline = new RenderPipeline(scene, camera, 'high');
    return new WorkshopScene(scene, canvas, library, system, pipeline, camera);
  }

  /** Shows the ship as it is fitted, or as it would look with something else. */
  async show(hangar: Pick<Hangar, 'hull' | 'paint' | 'neon'>): Promise<void> {
    paintShip(this.library, PLAYER_PAINT, hangar.paint, hangar.neon);
    if (this.hull === hangar.hull) return;
    this.hull = hangar.hull;
    const model = modelFor(`player_${hangar.hull}`);
    if (!model) return;
    await this.library.load(model);
    if (this.hull !== hangar.hull) return;
    this.ship?.dispose();
    this.ship = this.library.create(model, PLAYER_PAINT);
    this.ship.root.rotationQuaternion = this.attitude;
    for (const part of this.ship.parts.values()) part.setEngineGlow(0.7);
  }

  /** Rectangle in CSS pixels that the ship should fill, or null for the whole window. */
  frame(area: { left: number; top: number; width: number; height: number } | null): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const x = area ? (area.left + area.width / 2) / width - 0.5 : 0;
    const y = area ? (area.top + area.height / 2) / height - 0.5 : 0;
    const halfHeight = Math.tan(this.camera.fov / 2) * DISTANCE;
    const halfWidth = halfHeight * (width / height);
    this.camera.position.set(-x * 2 * halfWidth, y * 2 * halfHeight, -DISTANCE);
  }

  update(dt: number): void {
    this.dragYaw = damp(this.dragYaw, 0, 0.3, dt);
    this.yaw += this.dragYaw * 0.3 + IDLE_TURN * dt;
    Quaternion.RotationYawPitchRollToRef(this.yaw, 0, 0, spin);
    Quaternion.RotationYawPitchRollToRef(0, -this.pitch, 0, tilt);
    tilt.multiplyToRef(spin, this.attitude);
    this.library.update(dt);
    this.system.update(dt);
    this.pipeline.update(dt);
  }

  dispose(): void {
    this.cleanup.abort();
    this.ship?.dispose();
    this.system.dispose();
    this.library.dispose();
    this.pipeline.dispose();
    this.scene.dispose();
  }
}

const spin = new Quaternion();
const tilt = new Quaternion();
