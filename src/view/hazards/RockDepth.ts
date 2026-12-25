import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';

import type { SceneDepth } from '@/vfx/SceneDepth';
import { OBSTACLE_VERTEX } from '@/world/render/glsl/obstacle';

const fragmentSource = `
precision highp float;
uniform vec3 eye;
uniform vec3 eyeForward;
varying vec3 vWorld;
void main() {
  gl_FragColor = vec4(dot(vWorld - eye, eyeForward), 0.0, 0.0, 1.0);
}`;

/**
 * Puts rocks, ice and crystals into the depth map while there is fog to fly through: without it
 * the fog would lie over a rock in front of the ship as thickly as over the sky.
 */
export class RockDepth {
  private readonly material: ShaderMaterial;
  private time = 0;

  constructor(scene: Scene, depth: SceneDepth) {
    this.material = new ShaderMaterial(
      'rockDepth',
      scene,
      { vertexSource: OBSTACLE_VERTEX, fragmentSource },
      {
        attributes: ['position', 'normal', 'shade', 'place', 'turn', 'look'],
        uniforms: ['viewProjection', 'time', 'eye', 'eyeForward'],
      },
    );
    this.material.backFaceCulling = false;
    // The names are given by ObstacleView. The coarsest shapes are a few pixels: not worth it.
    const rocks = scene.meshes.filter(
      ({ name }) => name.startsWith('obstacle-') && !name.endsWith('-2'),
    );
    depth.addShaped(rocks, this.material);
  }

  /** Same step as `SystemView.update`: the rocks have to tumble in time with the picture. */
  update(dt: number, frame: { eye: ShaderVector; eyeForward: ShaderVector }): void {
    this.time += dt;
    this.material.setFloat('time', this.time);
    this.material.setVector3('eye', frame.eye);
    this.material.setVector3('eyeForward', frame.eyeForward);
  }

  dispose(): void {
    this.material.dispose();
  }
}

type ShaderVector = Parameters<ShaderMaterial['setVector3']>[1];
