import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { DEPTH_GLSL, FRAME_GLSL, VEIL_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 axis;
attribute vec4 extent;
attribute vec4 tint;
attribute vec4 state;
varying vec3 vRay;
varying vec3 vEye;
varying vec3 vSide;
varying vec3 vUp;
varying vec3 vAxis;
varying vec4 vExtent;
varying vec4 vTint;
varying vec4 vState;
varying float vSeed;
varying float vClear;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vClear = 1.0;
  vRay = vEye = vSide = vUp = vAxis = vec3(0.0);
  vExtent = vTint = vState = vec4(0.0);
  vSeed = 0.0;
  if (extent.x <= 0.0) return;
  vAxis = axis.xyz;
  vSide = normalize(cross(vAxis, abs(vAxis.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vUp = cross(vAxis, vSide);
  // extent: half width, back end, front end along the axis.
  float along = mix(extent.y, extent.z, position.z * 0.5 + 0.5);
  vec3 p = origin.xyz + (vSide * position.x + vUp * position.y) * extent.x + vAxis * along;
  vRay = p - eye;
  vec3 fromEye = eye - origin.xyz;
  vEye = vec3(dot(fromEye, vSide), dot(fromEye, vUp), dot(fromEye, vAxis));
  vExtent = extent;
  vTint = tint;
  vState = state;
  vSeed = axis.w;
  vClear = clearTo(origin.xyz);
  gl_Position = viewProjection * vec4(p, 1.0);
#if defined(BALL) && defined(SCENE_DEPTH)
  // The box takes the depth of its nearest point: the hardware then skips every pixel in which
  // something solid stands in front of the volume, also things the depth map leaves out.
  float near = dot(origin.xyz - eye, eyeForward) - extent.x;
  if (near > 4.0) {
    vec4 front = viewProjection * vec4(eye + eyeForward * near, 1.0);
    gl_Position.z = front.z / front.w * gl_Position.w;
  } else {
    gl_Position.z = -gl_Position.w * 0.9999;
  }
#endif
}`;

/**
 * Start of every volume shader: the ray through the pixel in the frame of the volume, with z
 * along its axis, and the distance at which the scene ends the ray.
 */
export const VOLUME_GLSL = `
precision highp float;
uniform float now;
uniform float pixel;
uniform vec3 eyeForward;
${DEPTH_GLSL}
varying vec3 vRay;
varying vec3 vEye;
varying vec3 vSide;
varying vec3 vUp;
varying vec3 vAxis;
varying vec4 vExtent;
varying vec4 vTint;
varying vec4 vState;
varying float vSeed;
/** Light that gets through the clouds between the eye and the origin of the volume. */
varying float vClear;
struct Ray { vec3 from; vec3 way; float end; };
Ray volumeRay() {
  vec3 way = normalize(vRay);
  Ray ray;
  ray.from = vEye;
  ray.way = vec3(dot(way, vSide), dot(way, vUp), dot(way, vAxis));
  ray.end = sceneDistance() / max(dot(way, eyeForward), 1e-3);
  return ray;
}
`;

export interface VolumeOptions {
  /** Textures of the pixel shader. Set them on `material`. */
  samplers?: readonly string[];
  uniforms?: readonly string[];
  usesLights?: boolean;
  /** The volume is round and centred on its origin: lets the hardware hide it early. */
  isBall?: boolean;
}

/**
 * Boxes around volumes whose shape the pixel shader works out along the line of sight. They
 * look right from every side and from the inside, which flat sprites do not.
 */
export class VolumeBoxes {
  readonly material: ShaderMaterial;
  private readonly boxes: InstancedQuads<'origin' | 'axis' | 'extent' | 'tint' | 'state'>;
  private second: Mesh | null = null;
  private count = 0;

  constructor(
    private readonly frame: VfxFrame,
    name: string,
    readonly capacity: number,
    fragmentSource: string,
    alphaMode: number,
    order: number,
    private readonly options: VolumeOptions = {},
  ) {
    this.material = this.createVolumeMaterial(name, fragmentSource, alphaMode);
    this.boxes = new InstancedQuads(
      name,
      capacity,
      { origin: 4, axis: 4, extent: 4, tint: 4, state: 4 },
      this.material,
      frame.scene,
      createBox(),
    );
    this.boxes.mesh.renderingGroupId = EFFECT_GROUP;
    this.boxes.mesh.alphaIndex = order;
  }

  /** Draws the boxes into a texture instead of the picture. */
  drawInto(target: RenderTargetTexture): void {
    this.frame.scene.removeMesh(this.boxes.mesh);
    target.renderList = [this.boxes.mesh];
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * `halfWidth`, `back` and `front` span the box around `origin` along `axis`. The meaning of
   * the other numbers is up to the shader.
   */
  add(
    origin: Vector3,
    axis: Vector3,
    seed: number,
    halfWidth: number,
    back: number,
    front: number,
    shape: number,
    tint: { r: number; g: number; b: number },
    tintW: number,
    stateX: number,
    stateY: number,
    stateZ: number,
    stateW: number,
  ): void {
    if (this.count >= this.capacity) return;
    const { data, stride } = this.boxes;
    const i = this.count++ * stride;
    data[i] = origin.x;
    data[i + 1] = origin.y;
    data[i + 2] = origin.z;
    data[i + 3] = 0;
    data[i + 4] = axis.x;
    data[i + 5] = axis.y;
    data[i + 6] = axis.z;
    data[i + 7] = seed;
    data[i + 8] = halfWidth;
    data[i + 9] = back;
    data[i + 10] = front;
    data[i + 11] = shape;
    data[i + 12] = tint.r;
    data[i + 13] = tint.g;
    data[i + 14] = tint.b;
    data[i + 15] = tintW;
    data[i + 16] = stateX;
    data[i + 17] = stateY;
    data[i + 18] = stateZ;
    data[i + 19] = stateW;
  }

  end(): void {
    this.boxes.upload(this.count);
    if (!this.second) return;
    this.second.forcedInstanceCount = this.count;
    this.second.setEnabled(this.count > 0);
  }

  /** Draws the same boxes once more with another material, sharing the uploaded data. */
  addSecondPass(fragmentSource: string, alphaMode: number, order: number): ShaderMaterial {
    const { mesh } = this.boxes;
    this.second = mesh.clone(`${mesh.name}Second`);
    const material = this.createVolumeMaterial(`${mesh.name}Second`, fragmentSource, alphaMode);
    this.second.material = material;
    this.second.alphaIndex = order;
    this.second.alwaysSelectAsActiveMesh = true;
    this.second.doNotSyncBoundingInfo = true;
    this.second.isPickable = false;
    this.second.renderingGroupId = EFFECT_GROUP;
    this.second.setEnabled(false);
    return material;
  }

  /** See `InstancedQuads.warmUp`. Ended by the next `end`. */
  warmUp(): void {
    this.boxes.warmUp();
    if (!this.second) return;
    this.second.forcedInstanceCount = 1;
    this.second.setEnabled(true);
  }

  dispose(): void {
    this.second?.dispose();
    this.boxes.dispose();
  }

  private createVolumeMaterial(
    name: string,
    fragmentSource: string,
    alphaMode: number,
  ): ShaderMaterial {
    const { samplers = [], uniforms = [], usesLights = false, isBall = false } = this.options;
    const material = this.frame.createMaterial(name, {
      vertexSource: isBall ? `#define BALL\n${vertexSource}` : vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'axis', 'extent', 'tint', 'state'],
      samplers,
      uniforms,
      alphaMode,
      usesLights,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: !isBall,
    });
    // Only the far sides are drawn: they are there even when the camera is inside.
    material.backFaceCulling = true;
    material.cullBackFaces = false;
    return material;
  }
}

function createBox(): VertexData {
  const box = new VertexData();
  box.positions = [
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ];
  // Same winding as the shapes of Babylon.js, so that culling means what it says.
  box.indices = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 3, 6, 7, 3, 2, 6, 0, 7, 4, 0, 3, 7, 1, 6,
    2, 1, 5, 6,
  ];
  return box;
}
