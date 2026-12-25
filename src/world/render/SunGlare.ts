import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import type { StarDescription } from '@/world/gen/types';

import { createQuad } from './quad';
import type { ViewState } from './ViewState';

const vertexSource = `
precision highp float;
attribute vec3 position;
varying vec2 vPoint;
void main() {
  vPoint = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform vec2 sun;
uniform float aspect;
uniform float strength;
uniform vec3 color;
varying vec2 vPoint;

float ghost(vec2 p, float at, float size, float soft) {
  float d = length((p - sun * at) * vec2(aspect, 1.0)) / size;
  // Brighter towards the rim, like the image of an aperture.
  return smoothstep(1.0, 1.0 - soft, d) * (0.35 + 0.65 * d * d);
}

void main() {
  vec2 p = vPoint;
  vec2 q = (p - sun) * vec2(aspect, 1.0);
  float r = length(q);
  float a = atan(q.y, q.x);
  float halo = 0.05 * exp(-r * 2.6) + 0.12 * exp(-r * 9.0);
  // Thin rays from the edges of the shutter blades, of uneven length.
  float rays = pow(abs(cos(a * 3.0 + 0.4)), 260.0) * exp(-r * 6.0) * 0.11
    + pow(abs(cos(a * 7.0 + 1.3)), 40.0) * exp(-r * 12.0) * 0.08;
  float streak = exp(-abs(q.y) * 90.0) * exp(-abs(q.x) * 1.5) * 0.1;
  vec3 light = color * (halo + rays) + mix(color, vec3(0.45, 0.7, 1.0), 0.55) * streak;
  // Reflections between the lenses lie on the line through the middle of the picture.
  float away = smoothstep(0.05, 0.4, length(sun));
  vec3 ghosts = vec3(0.5, 0.8, 1.0) * ghost(p, -0.32, 0.055, 0.35) * 0.02
    + vec3(1.0, 0.72, 0.45) * ghost(p, -0.62, 0.16, 0.2) * 0.011
    + vec3(0.55, 1.0, 0.8) * ghost(p, 0.42, 0.035, 0.5) * 0.02
    + vec3(0.7, 0.6, 1.0) * ghost(p, -1.05, 0.3, 0.12) * 0.007;
  gl_FragColor = vec4((light + ghosts * away) * strength, 1.0);
}`;

/** Light scattered in the lens when a star is in the picture. */
export class SunGlare {
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private readonly sun = { x: 0, y: 0 };
  private shown = 0;

  constructor(
    scene: Scene,
    private readonly star: StarDescription,
  ) {
    this.material = new ShaderMaterial(
      'sunGlare',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position'],
        uniforms: ['sun', 'aspect', 'strength', 'color'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.depthFunction = Constants.ALWAYS;
    this.material.setColor3('color', new Color3(...star.color));
    this.mesh = createQuad('sunGlare', this.material, scene);
    this.mesh.alphaIndex = 10_000;
    this.mesh.setEnabled(false);
  }

  /** `clear` is the share of the star that nothing hides, `scale` the setting of the player. */
  update(view: ViewState, clear: number, scale: number): void {
    const { position, radius } = this.star;
    toStar.set(position.x, position.y, position.z).subtractInPlace(view.eye);
    const distance = toStar.length();
    const depth = Vector3.Dot(toStar, view.forward) / distance;
    let wanted = 0;
    if (depth > 0.05) {
      this.sun.x = Vector3.Dot(toStar, view.right) / distance / depth / view.tanX;
      this.sun.y = Vector3.Dot(toStar, view.up) / distance / depth / view.tanY;
      const outside = Math.max(Math.abs(this.sun.x), Math.abs(this.sun.y));
      wanted = clear * Math.min(1, Math.max(0, (1.35 - outside) / 0.35));
      wanted *= 0.75 + Math.min(1, (radius / distance) * 6);
    }
    // The eye of the camera needs a moment, so passing rocks make it flicker softly.
    this.shown += (wanted * scale - this.shown) * 0.25;
    const isVisible = this.shown > 0.004;
    this.mesh.setEnabled(isVisible);
    if (!isVisible) return;
    this.material.setVector2('sun', this.sun);
    this.material.setFloat('aspect', view.tanX / view.tanY);
    this.material.setFloat('strength', this.shown);
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
  }
}

const toStar = new Vector3();
