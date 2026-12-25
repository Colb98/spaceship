import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import type { StarDescription, StarKind } from '@/world/gen/types';

import { NOISE_GLSL } from './glsl/noise';
import { createQuad } from './quad';
import type { ViewState } from './ViewState';

const vertexSource = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 eye;
uniform vec3 up;
uniform float extent;
varying vec3 vWorld;
void main() {
  // Faces the eye, not the picture plane: the disc stays round at the edge of the view.
  vec3 toEye = normalize(eye - center);
  vec3 side = normalize(cross(up, toEye));
  vec3 rise = cross(toEye, side);
  vWorld = center + (side * position.x + rise * position.y) * extent;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const fragmentSource = `
precision highp float;
precision highp int;
${NOISE_GLSL}
uniform vec3 center;
uniform vec3 eye;
uniform vec3 color;
/** disc brightness, granulation size, spots, corona brightness */
uniform vec4 surface;
uniform float radius;
uniform float extent;
uniform float time;
uniform float beams;
varying vec3 vWorld;

void main() {
  vec3 ray = normalize(vWorld - eye);
  vec3 oc = eye - center;
  float b = dot(oc, ray);
  vec3 closest = oc + ray * -b;
  float miss = length(closest) / radius;
  float edge = max(fwidth(miss), 1e-5);
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, miss);

  vec3 disc = vec3(0.0);
  if (miss < 1.0 + edge) {
    float depth = sqrt(max(radius * radius - dot(closest, closest), 0.0));
    vec3 n = normalize(closest - ray * depth);
    float mu = max(dot(n, -ray), 0.0);
    vec3 q = n * surface.y;
    vec3 flow = warp3(q * 0.35 + vec3(0.0, time * 0.012, 0.0), 3);
    // Convection cells: bright middles, dark seams, moving slowly.
    vec4 cell = cells(q * 2.2 + flow * 1.6 + vec3(time * 0.03, 0.0, 0.0));
    float seams = smoothstep(0.0, 0.42, cell.y - cell.x);
    float grain = fbm(q * 5.0 + flow * 3.0 - time * 0.02, 4);
    float heat = 0.62 + 0.4 * seams + 0.4 * grain + flow.x * 0.55;
    float spots = smoothstep(0.24, 0.42, fbm(n * 2.3 + 8.0, 4)) * surface.z;
    heat *= 1.0 - 0.8 * spots;
    // Bright loops around the spots.
    heat += surface.z * 0.8 * pow(ridged(n * 3.1 + flow, 4), 4.0);
    float limb = 0.36 + 0.64 * pow(mu, 0.55);
    // Cooler light is redder: dark parts keep the colour, hot parts go to white.
    vec3 tone = pow(max(color, 0.02), vec3(mix(2.1, 0.75, clamp(heat, 0.0, 1.3))));
    disc = tone * heat * limb * surface.x;
  }

  // Corona: a steep inner glow and long streamers that follow the magnetic field.
  float r = max(miss, 1.0);
  vec3 dir = closest / max(length(closest), 1e-4);
  float fade = 1.0 - smoothstep(0.45, 1.0, miss * radius / extent);
  vec3 glowTone = pow(max(color, 0.02), vec3(0.9));
  vec3 corona = vec3(0.0);
  if (inside < 1.0) {
    vec3 stream = dir * 2.4 + vec3(0.0, time * 0.006, 0.0);
    float rays = fbm(stream + warp3(dir * 1.7 + time * 0.01, 2) * 0.8, 5) * 0.5 + 0.5;
    rays = mix(0.55, 1.55, smoothstep(0.28, 0.72, rays));
    float inner = 0.85 * exp(-(r - 1.0) * 9.0);
    float outer = 0.24 * rays / (r * r * r) + 0.028 / (r * r);
    corona = glowTone * (inner + outer) * surface.w * fade;
    // Flames standing on the limb.
    if (r < 1.16 && surface.z > 0.0) {
      float flame = ridged(dir * 7.0 + vec3(time * 0.02, 0.0, r * 0.7), 4);
      float height = 0.035 + 0.09 * smoothstep(0.15, 0.5, fbm(dir * 2.1 + 3.0, 3));
      float prominence = smoothstep(height, 0.0, r - 1.0) * smoothstep(0.35, 0.95, flame) * 1.1;
      corona += glowTone * prominence * surface.x * 0.4;
    }
  }

  // Beams of a pulsar, sweeping like a lighthouse.
  if (beams > 0.0) {
    float turn = time * 0.55;
    vec3 axis = normalize(vec3(sin(turn) * 0.42, 1.0, cos(turn) * 0.42));
    float along = dot(dir, axis);
    float off = sqrt(max(1.0 - along * along, 0.0));
    float width = 0.05 + 0.012 * r;
    float wisps = 0.7 + 0.6 * fbm(vec3(dir * 6.0) + vec3(0.0, 0.0, r * 0.35 - time * 1.4), 3);
    float beam = exp(-off * off / (width * width)) * wisps / (1.0 + r * 0.32);
    corona += glowTone * beam * beams * fade;
  }
  gl_FragColor = vec4(mix(corona, disc, inside), inside);
}`;

/** Angular radius up to which a star shines at full strength. */
const COMMON_SIZE = 0.056;

interface StarStyle {
  brightness: number;
  cells: number;
  spots: number;
  corona: number;
  beams: number;
}

const STYLES: Readonly<Record<Exclude<StarKind, 'blackHole'>, StarStyle>> = {
  yellow: { brightness: 6.5, cells: 9, spots: 0.7, corona: 2.2, beams: 0 },
  blue: { brightness: 9, cells: 7, spots: 0.2, corona: 2.8, beams: 0 },
  red: { brightness: 3.6, cells: 4.5, spots: 1, corona: 1.5, beams: 0 },
  whiteDwarf: { brightness: 16, cells: 6, spots: 0, corona: 4, beams: 0 },
  neutron: { brightness: 26, cells: 5, spots: 0, corona: 6, beams: 2.6 },
  binary: { brightness: 5, cells: 6, spots: 0.8, corona: 1.9, beams: 0 },
};

/** Disc, corona and beams of one star. */
export class StarView {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;

  constructor(scene: Scene, star: StarDescription, kind: Exclude<StarKind, 'blackHole'>) {
    const style = STYLES[kind];
    // A star that fills much of the sky would burn out the picture at full strength.
    const dim = Math.min(1, Math.sqrt((COMMON_SIZE * star.distance) / star.radius));
    this.material = new ShaderMaterial(
      'star',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position'],
        uniforms: [
          'viewProjection',
          'center',
          'eye',
          'up',
          'extent',
          'color',
          'surface',
          'radius',
          'time',
          'beams',
        ],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.setVector3('center', star.position);
    this.material.setFloat('radius', star.radius);
    this.material.setFloat('extent', star.radius * star.corona);
    this.material.setColor3('color', new Color3(...star.color));
    this.material.setFloat('beams', style.beams);
    this.material.setVector4(
      'surface',
      new Vector4(style.brightness * dim, style.cells, style.spots, style.corona * dim),
    );
    this.mesh = createQuad('star', this.material, scene);
    // Behind atmospheres and rings, which are also blended.
    this.mesh.alphaIndex = 0;
  }

  update(view: ViewState): void {
    this.material.setVector3('eye', view.eye);
    this.material.setVector3('up', Vector3.UpReadOnly);
    this.material.setFloat('time', view.time);
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
  }
}
