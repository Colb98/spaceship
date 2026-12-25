import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import type { Rgb, StarDescription, StarKind } from '@/world/gen/types';

import type { Baker, BakedTexture, BakeProgram } from './CubeBaker';
import {
  LOOP_FRAGMENT,
  LOOP_VERTEX,
  STAR_BAKE,
  STAR_FRAGMENT,
  STAR_VERTEX,
  SPOT_COUNT,
} from './glsl/star';
import { createQuad, makeStatic } from './quad';
import { createLoops, placeSpots, spotList } from './starActivity';
import type { Activity } from './starActivity';
import type { ViewState } from './ViewState';

type ShiningKind = Exclude<StarKind, 'blackHole'>;

interface StarStyle {
  /** Light of the disc while the star is small in the picture, and when it fills much of it. */
  brightness: readonly [far: number, near: number];
  corona: number;
  beams: number;
  /** Convection cells per radius, and how soft they are. */
  cells: number;
  softness: number;
  /** Fine threads of the magnetic field per radius. */
  threads: number;
  /** Contrast of cells and threads, darkness of the spots, strength of the bright regions. */
  surface: readonly [cells: number, threads: number, spots: number, plages: number];
  /** Limb darkening, height of the flames in radii, spicules, streamers in the corona. */
  rim: readonly [limb: number, flames: number, spicules: number, streamers: number];
  activity: Activity;
}

const QUIET: Activity = { pairs: 0, sizes: [0, 0], strands: 0, height: 0 };

const STYLES: Readonly<Record<ShiningKind, StarStyle>> = {
  yellow: {
    brightness: [4.6, 2.1],
    corona: 1.7,
    beams: 0,
    cells: 46,
    softness: 0.3,
    threads: 62,
    surface: [0.34, 0.5, 1, 0.95],
    rim: [0.6, 0.19, 1, 1],
    activity: { pairs: 8, sizes: [0.035, 0.075], strands: 44, height: 0.7 },
  },
  // Hot and heavy: hardly any field, but a wind that never rests.
  blue: {
    brightness: [8, 2.8],
    corona: 2.5,
    beams: 0,
    cells: 30,
    softness: 0.75,
    threads: 38,
    surface: [0.3, 0.42, 0.6, 0.55],
    rim: [0.5, 0.1, 0.7, 1],
    activity: { pairs: 4, sizes: [0.025, 0.05], strands: 26, height: 0.8 },
  },
  // A giant: few cells, each as large as another star, and spots to match.
  red: {
    brightness: [2.6, 1.7],
    corona: 1.35,
    beams: 0,
    cells: 9,
    softness: 0.85,
    threads: 30,
    surface: [0.62, 0.46, 1, 0.8],
    rim: [0.58, 0.26, 0.8, 0.9],
    activity: { pairs: 7, sizes: [0.06, 0.15], strands: 46, height: 0.62 },
  },
  whiteDwarf: {
    brightness: [7.5, 2.6],
    corona: 3.6,
    beams: 0,
    cells: 22,
    softness: 1,
    threads: 16,
    surface: [0.16, 0.3, 0, 0],
    rim: [0.5, 0, 0, 0.8],
    activity: QUIET,
  },
  neutron: {
    brightness: [12, 3.4],
    corona: 5,
    beams: 2.6,
    cells: 12,
    softness: 1,
    threads: 14,
    surface: [0.16, 0.36, 0, 0],
    rim: [0.24, 0, 0, 0.7],
    activity: QUIET,
  },
  binary: {
    brightness: [3, 1.7],
    corona: 1.6,
    beams: 0,
    cells: 26,
    softness: 0.6,
    threads: 44,
    surface: [0.44, 0.5, 1, 0.9],
    rim: [0.58, 0.22, 0.9, 1],
    activity: { pairs: 8, sizes: [0.045, 0.11], strands: 44, height: 0.68 },
  },
};

/** Angular radii between which the eye of the camera gets used to the light of a star. */
const APPARENT = [0.05, 0.2] as const;
/** Radians per second. A real star takes weeks; this only has to be felt, not seen. */
const TURN_RATE = 0.0011;

/** Weakest channel of the colour of a disc, and above which a star counts as white. */
const DEEPEST = 0.4;
const PALEST = 0.8;

/** Starts compiling the shader that `StarView` bakes its surface with. */
export function createStarProgram(baker: Baker): BakeProgram {
  return baker.program({ name: 'star', fragment: STAR_BAKE, uniforms: ['spots', 'look'] });
}

/** Disc, flames, corona and beams of one star. */
export class StarView {
  private readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly loops: { mesh: Mesh; material: ShaderMaterial } | null = null;
  private readonly map: BakedTexture;
  private readonly style: StarStyle;
  private readonly light = new Vector4();
  private readonly axis: Vector3;
  private readonly spin = new Float32Array(9);
  private readonly spinBack = new Float32Array(9);

  constructor(
    scene: Scene,
    private readonly star: StarDescription,
    kind: ShiningKind,
    { baker, program, size }: { baker: Baker; program: BakeProgram; size: number },
  ) {
    const style = STYLES[kind];
    this.style = style;
    const { x, y, z } = star.direction;
    const front = new Vector3(-x, -y, -z);
    const rng = new Rng(`star/${star.radius.toFixed(1)}`);
    this.axis = new Vector3(rng.range(-0.25, 0.25), 1, rng.range(-0.25, 0.25)).normalize();
    const pairs = placeSpots(style.activity, front, rng).slice(0, SPOT_COUNT / 2);

    this.map = baker.createCube(size, 'byte');
    const spots = spotList(pairs);
    const seed = rng.range(0, 90);
    baker.bake(program, this.map, (effect) => {
      effect.setFloatArray4('spots', spots);
      effect.setFloat4('look', style.cells, style.softness, style.threads, seed);
    });

    const color = deepen(star.color);
    this.material = new ShaderMaterial(
      'star',
      scene,
      { vertexSource: STAR_VERTEX, fragmentSource: STAR_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: [
          'viewProjection',
          'center',
          'eye',
          'up',
          'extent',
          'color',
          'light',
          'surface',
          'rim',
          'radius',
          'spin',
        ],
        samplers: ['surfaceMap'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    this.material.setVector3('up', Vector3.UpReadOnly);
    this.material.setFloat('extent', star.radius * star.corona);
    this.material.setVector4('surface', new Vector4(...style.surface));
    this.material.setVector4('rim', new Vector4(...style.rim));
    this.material.setTexture('surfaceMap', this.map.texture);
    this.mesh = createQuad('star', this.material, scene);
    // Behind atmospheres and rings, which are also blended.
    this.mesh.alphaIndex = 0;

    if (style.activity.strands > 0) {
      const { shape, traits } = createLoops(pairs, style.activity, rng);
      const material = new ShaderMaterial(
        'starLoops',
        scene,
        { vertexSource: LOOP_VERTEX, fragmentSource: LOOP_FRAGMENT },
        {
          attributes: ['position', 'normal', 'uv', 'trait'],
          uniforms: [
            'viewProjection',
            'center',
            'eye',
            'color',
            'radius',
            'time',
            'brightness',
            'pixel',
            'spinBack',
          ],
          needAlphaBlending: true,
        },
      );
      material.alphaMode = Constants.ALPHA_ONEONE;
      const mesh = new Mesh('starLoops', scene);
      shape.applyToMesh(mesh);
      mesh.setVerticesData('trait', traits, false, 4);
      mesh.material = material;
      mesh.alphaIndex = 0.5;
      makeStatic(mesh);
      this.loops = { mesh, material };
    }
    for (const material of [this.material, this.loops?.material]) {
      if (!material) continue;
      material.backFaceCulling = false;
      material.disableDepthWrite = true;
      material.setVector3('center', star.position);
      material.setFloat('radius', star.radius);
      material.setColor3('color', color);
    }
  }

  update({ eye, time, pixel }: ViewState): void {
    const { star, style, light, material, loops } = this;
    toStar.set(star.position.x, star.position.y, star.position.z).subtractInPlace(eye);
    const apparent = star.radius / Math.max(toStar.length(), star.radius);
    const x = Math.min(1, Math.max(0, (apparent - APPARENT[0]) / (APPARENT[1] - APPARENT[0])));
    const near = x * x * (3 - 2 * x);
    const [bright, soft] = style.brightness;
    const disc = bright + (soft - bright) * near;
    light.set(disc, style.corona * (1 - 0.35 * near), style.beams, time);
    writeTurn(this.axis, -time * TURN_RATE, this.spin);
    material.setVector4('light', light);
    material.setVector3('eye', eye);
    material.setMatrix3x3('spin', this.spin);
    if (!loops) return;
    writeTurn(this.axis, time * TURN_RATE, this.spinBack);
    loops.material.setVector3('eye', eye);
    loops.material.setFloat('time', time);
    loops.material.setFloat('pixel', pixel);
    loops.material.setFloat('brightness', disc);
    loops.material.setMatrix3x3('spinBack', this.spinBack);
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
    this.loops?.mesh.dispose();
    this.loops?.material.dispose();
    this.map.dispose();
  }
}

/**
 * The colour of the light a star sends out is pale. Its own gas shows more of it, or a disc that
 * is not burnt out would look like paper.
 */
function deepen([r, g, b]: Rgb): Color3 {
  const least = Math.min(r, g, b);
  const power = least < PALEST ? Math.max(1, Math.log(DEEPEST) / Math.log(least)) : 1;
  const e = Math.min(power, 1.7);
  return new Color3(r ** e, g ** e, b ** e);
}

/** Turn about a unit axis as the columns of a mat3. */
function writeTurn({ x, y, z }: Vector3, angle: number, out: Float32Array): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  out[0] = c + x * x * k;
  out[1] = x * y * k + z * s;
  out[2] = x * z * k - y * s;
  out[3] = x * y * k - z * s;
  out[4] = c + y * y * k;
  out[5] = y * z * k + x * s;
  out[6] = x * z * k + y * s;
  out[7] = y * z * k - x * s;
  out[8] = c + z * z * k;
}

const toStar = new Vector3();
