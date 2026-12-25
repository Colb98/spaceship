import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { FRAME_UNIFORMS, LIGHT_COUNT, LIGHT_UNIFORMS, VEIL_COUNT, VEIL_UNIFORMS } from './glsl';
import type { SceneDepth } from './SceneDepth';

/** Draw order inside the effects group. Warnings come last: nothing may hide them. */
export const EFFECT_ORDER = {
  /** Scorched hulls and glowing plates: part of the surface, so everything else lies over them. */
  decals: 1,
  clouds: 2,
  shafts: 3,
  ghosts: 5,
  plumes: 10,
  shields: 20,
  puffs: 30,
  fireballs: 31,
  glows: 40,
  beams: 50,
  telegraphs: 60,
} as const;

/** Effects are drawn after the scene, over transparent things like haloes and nebula cards. */
export const EFFECT_GROUP = 1;

/** Faster than any ship: a jump of the camera, not motion. */
const MAX_EYE_SPEED = 2500;

export interface EffectMaterialOptions {
  vertexSource: string;
  fragmentSource: string;
  attributes: readonly string[];
  uniforms?: readonly string[];
  samplers?: readonly string[];
  /** A `Constants.ALPHA_…` mode, or null for an opaque material. */
  alphaMode: number | null;
  usesLights?: boolean;
  /** Dims what lies behind clouds: the shader has `VEIL_GLSL` and multiplies by `clearTo`. */
  isVeiled?: boolean;
  /** Reads the distance of the scene, when the quality level provides it. */
  usesDepth?: boolean;
  /** Lets the shader decide what the scene hides, so soft volumes are not cut by a plane. */
  ignoresDepthTest?: boolean;
}

/** Values that every effect shader needs, gathered once per frame. */
export class VfxFrame {
  /** Simulation time of the picture being drawn. */
  now = 0;
  readonly eye = new Vector3();
  readonly eyeVelocity = new Vector3();
  readonly eyeForward = new Vector3(0, 0, 1);
  readonly eyeUp = new Vector3(0, 1, 0);
  pixel = 0.001;
  /** Strength of flashes: 1 = full. Less when the player has asked for fewer flashes. */
  glare = 1;
  /** Points towards the sun. */
  readonly sunDirection = new Vector3(0.6, 0.35, -0.7).normalize();
  /** Light of the sun on a white surface that faces it. */
  sunColor = new Color3(1.8, 1.7, 1.55);
  ambientColor = new Color3(0.13, 0.16, 0.23);
  readonly lightPlaces: number[] = new Array<number>(LIGHT_COUNT * 4).fill(0);
  readonly lightColors: number[] = new Array<number>(LIGHT_COUNT * 4).fill(0);
  /** Clouds that hide other effects, the nearest first: centre and radius, 0 ends the list. */
  readonly veils: number[] = new Array<number>(VEIL_COUNT * 4).fill(0);
  /** Share of light lost per metre inside of them; 0 while there are none. */
  veilDensity = 0;

  private readonly screenSize = new Vector2(1, 1);
  private readonly materials: {
    material: ShaderMaterial;
    usesLights: boolean;
    isVeiled: boolean;
  }[] = [];
  private readonly lastEye = new Vector3();
  private hasLastEye = false;

  constructor(
    readonly scene: Scene,
    private readonly depth: SceneDepth | null,
  ) {}

  createMaterial(name: string, options: EffectMaterialOptions): ShaderMaterial {
    const { alphaMode, usesLights = false, usesDepth = false, isVeiled = false } = options;
    const readsDepth = usesDepth && this.depth !== null;
    const material = new ShaderMaterial(
      name,
      this.scene,
      { vertexSource: options.vertexSource, fragmentSource: options.fragmentSource },
      {
        attributes: [...options.attributes],
        uniforms: [
          ...FRAME_UNIFORMS,
          ...(usesLights ? LIGHT_UNIFORMS : []),
          ...(isVeiled ? VEIL_UNIFORMS : []),
          ...(usesDepth ? ['screenSize'] : []),
          ...(options.uniforms ?? []),
        ],
        samplers: [...(readsDepth ? ['sceneDepth'] : []), ...(options.samplers ?? [])],
        defines: readsDepth ? ['#define SCENE_DEPTH'] : [],
        needAlphaBlending: alphaMode !== null,
      },
    );
    material.backFaceCulling = false;
    if (alphaMode !== null) {
      material.alphaMode = alphaMode;
      material.disableDepthWrite = true;
    }
    if (usesDepth && this.depth) {
      material.setTexture('sceneDepth', this.depth.texture);
      if (options.ignoresDepthTest) material.depthFunction = Constants.ALWAYS;
    }
    this.materials.push({ material, usesLights, isVeiled });
    return material;
  }

  /** Reads the camera and passes everything on. `dt` is simulation time, 0 while paused. */
  update(camera: Camera, now: number, dt: number): void {
    const engine = this.scene.getEngine();
    this.now = now;
    this.eye.copyFrom(camera.globalPosition);
    if (dt > 1e-5) {
      this.eye.subtractToRef(this.lastEye, this.eyeVelocity).scaleInPlace(1 / dt);
      if (!this.hasLastEye || this.eyeVelocity.length() > MAX_EYE_SPEED) {
        this.eyeVelocity.setAll(0);
      }
      this.lastEye.copyFrom(this.eye);
      this.hasLastEye = true;
    }
    camera.getDirectionToRef(FORWARD, this.eyeForward);
    camera.getDirectionToRef(UP, this.eyeUp);
    const height = engine.getRenderHeight();
    this.screenSize.set(engine.getRenderWidth(), height);
    this.pixel = (2 * Math.tan(camera.fov / 2)) / height;

    for (const { material, usesLights, isVeiled } of this.materials) {
      material.setFloat('now', now);
      material.setVector3('eye', this.eye);
      material.setVector3('eyeVelocity', this.eyeVelocity);
      material.setVector3('eyeForward', this.eyeForward);
      material.setVector3('eyeUp', this.eyeUp);
      material.setFloat('pixel', this.pixel);
      material.setVector3('sunDirection', this.sunDirection);
      material.setColor3('sunColor', this.sunColor);
      material.setColor3('ambientColor', this.ambientColor);
      material.setVector2('screenSize', this.screenSize);
      if (isVeiled) {
        material.setArray4('veils', this.veils);
        material.setFloat('veilDensity', this.veilDensity);
      }
      if (!usesLights) continue;
      material.setArray4('lightPlaces', this.lightPlaces);
      material.setArray4('lightColors', this.lightColors);
    }
  }

  dispose(): void {
    for (const { material } of this.materials) material.dispose();
    this.materials.length = 0;
  }
}

const FORWARD = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);
