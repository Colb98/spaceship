import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

/** Metres by which the depth lies behind the surface, more than damage bends a plate. */
const SLACK = 0.25;

const vertexSource = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec3 eye;
void main() {
  vec3 p = (world * vec4(position, 1.0)).xyz;
  p += normalize(p - eye) * ${SLACK.toFixed(2)};
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragmentSource = `
precision highp float;
void main() {
  gl_FragColor = vec4(0.0);
}`;

/**
 * Writes the depth of large static meshes before anything is shaded. Inside a tunnel ten walls
 * can lie behind each other, and only the first one is worth the expensive surface shader.
 * Create it before the meshes that it covers are added to the scene.
 */
export class DepthFirst {
  private readonly material: ShaderMaterial;
  private readonly meshes: Mesh[] = [];

  constructor(private readonly scene: Scene) {
    this.material = new ShaderMaterial(
      'depthFirst',
      scene,
      { vertexSource, fragmentSource },
      { attributes: ['position'], uniforms: ['world', 'viewProjection', 'eye'] },
    );
    this.material.disableColorWrite = true;
  }

  add(source: Mesh): void {
    const mesh = new Mesh(`${source.name}Depth`, this.scene);
    source.geometry?.applyToMesh(mesh);
    mesh.parent = source.parent;
    mesh.material = this.material;
    mesh.isPickable = false;
    this.meshes.push(mesh);
  }

  update(eye: Vector3): void {
    this.material.setVector3('eye', eye);
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    this.material.dispose();
  }
}
