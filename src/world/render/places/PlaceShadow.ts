import { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

const vertexSource = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 toMap;
varying float vNear;
void main() {
  vec4 q = toMap * (world * vec4(position, 1.0));
  vNear = q.z;
  gl_Position = vec4(q.xy * 2.0 - 1.0, 0.5 - q.z / 8000.0, 1.0);
}`;

const fragmentSource = `
precision highp float;
varying float vNear;
void main() {
  gl_FragColor = vec4(vNear, 0.0, 0.0, 1.0);
}`;

/**
 * Shadow map of a place that never moves, drawn once. Stores how far towards the star the
 * nearest surface stands, in metres.
 */
export class PlaceShadow {
  readonly texture: RenderTargetTexture;
  /** World space to the map: x and y from 0 to 1, z in metres towards the star. */
  readonly matrix: Matrix;

  private constructor(scene: Scene, center: Vector3, radius: number, toSun: Vector3, size: number) {
    this.texture = new RenderTargetTexture('placeShadow', size, scene, {
      type: Constants.TEXTURETYPE_FLOAT,
      format: Constants.TEXTUREFORMAT_R,
      generateMipMaps: false,
      generateDepthBuffer: true,
      samplingMode: Constants.TEXTURE_NEAREST_SAMPLINGMODE,
    });
    this.texture.clearColor = new Color4(-1e6, 0, 0, 1);
    this.texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    this.texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    const helper = Math.abs(toSun.y) < 0.9 ? Vector3.Up() : Vector3.Right();
    const u = Vector3.Cross(helper, toSun).normalize();
    const v = Vector3.Cross(toSun, u);
    const s = 0.5 / radius;
    // prettier-ignore
    this.matrix = Matrix.FromValues(
      u.x * s, v.x * s, toSun.x, 0,
      u.y * s, v.y * s, toSun.y, 0,
      u.z * s, v.z * s, toSun.z, 0,
      0.5 - Vector3.Dot(center, u) * s, 0.5 - Vector3.Dot(center, v) * s,
      -Vector3.Dot(center, toSun), 1,
    );
  }

  static async create(
    scene: Scene,
    meshes: Mesh[],
    center: Vector3,
    radius: number,
    toSun: Vector3,
    size: number,
  ): Promise<PlaceShadow> {
    const shadow = new PlaceShadow(scene, center, radius, toSun, size);
    const material = new ShaderMaterial(
      'placeShadow',
      scene,
      { vertexSource, fragmentSource },
      { attributes: ['position'], uniforms: ['world', 'toMap'] },
    );
    material.backFaceCulling = false;
    material.setMatrix('toMap', shadow.matrix);
    const [first] = meshes;
    if (first) await material.forceCompilationAsync(first);
    // The engine leaves out meshes whose own material still loads its textures, so they wear
    // this one for the moment. It also insists on a camera for culling.
    const camera = new Camera('placeShadow', center, scene, false);
    const worn = meshes.map((mesh) => mesh.material);
    for (const mesh of meshes) {
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.material = material;
    }
    const { texture } = shadow;
    texture.activeCamera = camera;
    texture.renderList = meshes;
    texture.render();
    texture.renderList = [];
    texture.activeCamera = null;
    meshes.forEach((mesh, i) => {
      mesh.material = worn[i] ?? null;
    });
    camera.dispose();
    material.dispose();
    return shadow;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
