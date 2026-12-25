import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

import { ViewState } from '../ViewState';
import { createNoiseVolume } from './noiseVolume';

/** Sheets that make up the curtain. Each is cut by the scene on its own, so hulls stand in it. */
const SHEETS = 11;
/** Half the edge of a sheet, metres. */
const REACH = 9000;
const COLOR = new Color3(0.3, 0.62, 1);

const vertexSource = `
precision highp float;
attribute vec3 position;
/** place across the beam from -1 to 1 */
attribute vec2 sheet;
uniform mat4 viewProjection;
uniform vec3 middle;
uniform vec3 star;
uniform vec3 way;
uniform vec3 rise;
uniform float halfWidth;
varying vec3 vWorld;
varying float vShare;
varying vec2 vPlace;
void main() {
  vShare = sheet.x;
  vPlace = position.xy * ${REACH.toFixed(1)};
  vWorld = middle + way * (sheet.x * halfWidth) + star * vPlace.x + rise * vPlace.y;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const fragmentSource = `
precision highp float;
precision highp sampler3D;
uniform sampler3D volume;
uniform vec3 eye;
uniform vec3 star;
uniform vec3 way;
uniform vec3 rise;
uniform vec3 color;
uniform float strength;
uniform float time;
varying vec3 vWorld;
varying float vShare;
varying vec2 vPlace;
void main() {
  vec3 look = vWorld - eye;
  float far = length(look);
  look /= far;
  // Rays that run away from the star, uneven like light in dust.
  float height = dot(vWorld, rise);
  float along = dot(vWorld, star);
  float rays = texture(volume, vec3(height / 900.0, along / 14000.0 + time * 0.12, vShare * 0.21)).r;
  float fine = texture(volume, vec3(height / 170.0, along / 5200.0 + time * 0.4, vShare * 0.37 + 0.5)).r;
  float dust = 0.35 + 1.1 * rays * rays + 0.7 * pow(fine, 3.0);
  // Seen along the curtain the light of a longer way adds up.
  float slant = 1.0 / max(abs(dot(look, way)), 0.16);
  float edge = exp(-vShare * vShare * 2.4);
  float fade = smoothstep(${REACH.toFixed(1)}, 2600.0, length(vPlace));
  // The sheet right in front of the camera would only be a flat veil.
  float near = smoothstep(8.0, 260.0, far);
  float power = strength * dust * edge * fade * near * min(slant, 5.0) * ${(0.3 / SHEETS).toFixed(4)};
  gl_FragColor = vec4(mix(color, vec3(1.0), edge * 0.16) * power, 1.0);
}`;

/** The light of the neutron star that sweeps the graveyard like the beam of a lighthouse. */
export class PulsarBeamView {
  private readonly view = new ViewState();
  private readonly volume: BaseTexture;
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'sheet'>;
  private readonly middle = new Vector3();

  constructor(
    private readonly scene: Scene,
    /** Unit vectors to the star and in the direction of the sweep. */
    star: Vector3,
    private readonly way: Vector3,
    halfWidth: number,
  ) {
    this.volume = createNoiseVolume(scene);
    this.material = new ShaderMaterial(
      'pulsarBeam',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'sheet'],
        uniforms: [
          'viewProjection',
          'middle',
          'star',
          'way',
          'rise',
          'halfWidth',
          'eye',
          'color',
          'strength',
          'time',
        ],
        samplers: ['volume'],
        needAlphaBlending: true,
      },
    );
    const { material } = this;
    material.alphaMode = Constants.ALPHA_ONEONE;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.setTexture('volume', this.volume);
    material.setVector3('star', star);
    material.setVector3('way', way);
    material.setVector3('rise', Vector3.Cross(star, way).normalize());
    material.setFloat('halfWidth', halfWidth);
    material.setColor3('color', COLOR);
    this.quads = new InstancedQuads('pulsarBeam', SHEETS, { sheet: 2 }, material, scene);
    for (let i = 0; i < SHEETS; i++) this.quads.data[i * 2] = (i / (SHEETS - 1)) * 2 - 1;
    this.quads.upload(SHEETS);
    this.quads.mesh.alphaIndex = 4800;
  }

  /** `place` is where the beam is along the sweep, `strength` 0 hides it. */
  update(place: number, strength: number, time: number): void {
    const { scene, view, middle, way, material } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    view.read(camera, scene.getEngine());
    // The sheets follow the camera in their own plane, so they have no edge to see.
    middle.copyFrom(view.eye);
    middle.addInPlace(way.scaleToRef(place - Vector3.Dot(view.eye, way), offset));
    this.quads.mesh.setEnabled(strength > 0.01);
    material.setVector3('middle', middle);
    material.setVector3('eye', view.eye);
    material.setFloat('strength', strength);
    material.setFloat('time', time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
    this.volume.dispose();
  }
}

const offset = new Vector3();
