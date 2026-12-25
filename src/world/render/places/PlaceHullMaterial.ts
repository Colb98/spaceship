import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import type { QualityLevel } from '@/vfx/RenderPipeline';
import { HullMaterial } from '@/view/materials/HullMaterial';
import type { HullPaint } from '@/view/materials/HullMaterial';
import type { HullTextures } from '@/view/materials/HullTextures';

/** Lamps that light the walls at the same time; the nearest ones are chosen. */
export const LAMP_COUNT = 8;
/** Rooms around the eye that are filled with dust. */
export const ROOM_COUNT = 3;

/** What the inside of a place costs per pixel at each quality level. */
const DETAIL: Readonly<Record<QualityLevel, { steps: number; lights: number }>> = {
  high: { steps: 8, lights: 4 },
  medium: { steps: 6, lights: 3 },
  low: { steps: 4, lights: 2 },
};

/** Light inside a place, shared by all its materials. Free to change every frame. */
export class PlaceLight {
  /** World space to the shadow map: x and y from 0 to 1, z in metres towards the star. */
  shadowMatrix: Matrix | null = null;
  shadowMap: BaseTexture | null = null;
  /** Colour and strength of sun light in the dust. */
  shaftColor: Color3 | null = null;
  toSun: Vector3 | null = null;
  /** Share of light that the dust takes away per metre. */
  dust = 0.0013;
  /** Rooms that hold dust: start and 1 / radius squared, then unit axis and length. */
  readonly rooms = new Float32Array(ROOM_COUNT * 8);
  /** x, y, z and reach of each lamp. */
  readonly lamps = new Float32Array(LAMP_COUNT * 4);
  readonly lampColors = new Float32Array(LAMP_COUNT * 4);
}

/**
 * The hull material of the ships for the inside of large places. The sun only reaches what the
 * walls leave free, its light shows in the dust, and lamps on the walls light their surroundings.
 */
export class PlaceHullMaterial extends HullMaterial {
  constructor(
    name: string,
    scene: Scene,
    textures: HullTextures,
    paint: Partial<HullPaint>,
    light: PlaceLight,
    quality: QualityLevel = 'high',
  ) {
    super(name, scene, textures, paint);
    const { steps, lights } = DETAIL[quality];
    this.backFaceCulling = true;
    this.maxSimultaneousLights = lights;
    // Nobody has polished these walls for a long time, and a second layer of light on every
    // pixel of the screen is expensive.
    this.clearCoat.isEnabled = false;
    new PlaceLightPlugin(this, light, steps);
  }

  override getClassName(): string {
    // Effects look for the class of the ships to find solid things.
    return 'HullMaterial';
  }
}

const DEFINITIONS = `
uniform sampler2D placeShadow;
float placeRandom(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 placeMap(vec3 p) {
  vec4 q = vec4(p, 1.0);
  return vec3(dot(placeSunX, q), dot(placeSunY, q), dot(placeSunZ, q));
}
/** Share of the star that reaches a point: smooth edges for surfaces. */
float placeSunOn(vec3 p) {
  vec3 q = placeMap(p);
  vec2 size = vec2(textureSize(placeShadow, 0));
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)) * 1.3 - 0.65;
    vec2 at = q.xy * size - 0.5 + o;
    vec2 f = fract(at);
    ivec2 k = ivec2(floor(at));
    vec4 d = vec4(
      texelFetch(placeShadow, k, 0).r, texelFetch(placeShadow, k + ivec2(1, 0), 0).r,
      texelFetch(placeShadow, k + ivec2(0, 1), 0).r, texelFetch(placeShadow, k + ivec2(1, 1), 0).r);
    vec4 lit = step(d, vec4(q.z + 0.9));
    sum += mix(mix(lit.x, lit.y, f.x), mix(lit.z, lit.w, f.x), f.y);
  }
  return sum * 0.25;
}
/** Dust hangs only inside the walls; it thins out towards the open ends. */
float placeDust(vec3 p) {
  float sum = 0.0;
  for (int i = 0; i < ${String(ROOM_COUNT)}; i++) {
    vec4 start = placeRooms[i * 2];
    vec4 axis = placeRooms[i * 2 + 1];
    vec3 q = p - start.xyz;
    float along = dot(q, axis.xyz);
    float inside = min(along, axis.w - along);
    if (inside < -12.0) continue;
    q -= axis.xyz * along;
    float away = dot(q, q) * start.w;
    sum = max(sum, clamp((1.25 - away) * 2.5, 0.0, 1.0) * clamp((inside + 12.0) * 0.027, 0.0, 1.0));
  }
  return sum;
}
float placeSunIn(vec3 p) {
  vec3 q = placeMap(p);
  // Soft along the light, so thin sheets of light do not fall between two steps.
  return clamp((q.z - textureLod(placeShadow, q.xy, 0.0).r) * 0.06 + 0.7, 0.0, 1.0);
}
`;

/** Lamps: soft diffuse light and a broad highlight. `surfaceAlbedo` is black on bare metal. */
const LAMPS = `
{
  vec3 lampSum = vec3(0.0);
  vec3 lampShine = vec3(0.0);
  for (int i = 0; i < ${String(LAMP_COUNT)}; i++) {
    float reach = placeLamps[i].w;
    if (reach <= 0.0) continue;
    vec3 way = placeLamps[i].xyz - vPositionW;
    float d2 = dot(way, way);
    if (d2 > reach * reach) continue;
    vec3 l = way / sqrt(max(d2, 0.01));
    float fall = 1.0 - d2 / (reach * reach);
    fall *= fall / (1.0 + d2 * 0.0045);
    // Lamps hang close to the wall, so light wraps a little around its corners.
    float face = max((dot(normalW, l) + 0.18) / 1.18, 0.0);
    lampSum += placeLampColors[i].rgb * fall * face;
    vec3 h = normalize(l + viewDirectionW);
    float a = max(roughness * roughness, 0.05);
    float nh = max(dot(normalW, h), 0.0);
    float q = nh * nh * (a * a - 1.0) + 1.0;
    lampShine += placeLampColors[i].rgb * fall * face * min(a * a / (3.14159 * q * q), 12.0) * 0.32;
  }
  float hollow = mix(0.35, 1.0, hullOcclusion);
  // Light that went from wall to wall many times: never quite dark, never bright.
  finalDiffuse += (lampSum + placeShaft.rgb * 0.05) * surfaceAlbedo * hollow;
  finalSpecularScaled += lampShine * mix(vec3(0.05), vec3(0.42, 0.41, 0.4), hullMetallic) * hollow;
  // A star on wet-looking metal would burn out everything around it.
  finalSpecularScaled /= 1.0 + max(max(finalSpecularScaled.r, finalSpecularScaled.g), finalSpecularScaled.b) / 1.6;
}
`;

/** Walks from the eye to the surface and adds the light that hangs in the dust. */
const dustCode = (steps: number): string => `
{
  vec3 way = vPositionW - vEyePosition.xyz;
  float far = length(way);
  way /= max(far, 0.01);
  float reach = min(far, 460.0);
  float mu = dot(way, placeSunWay.xyz);
  float phase = 0.42 + 2.2 * pow(max(mu, 0.0), 5.0) + 0.35 * pow(max(-mu, 0.0), 3.0);
  const int STEPS = ${String(steps)};
  // The four pixels of a block walk to different places and share what they found, which is as
  // good as four times the steps.
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 cell = vec2(pixel & 1);
  float jitter = (cell.x * 2.0 + cell.y + placeRandom(vec2(pixel >> 1))) * 0.25;
  float lit = 0.0;
  float thick = 0.0;
  float before = 0.0;
  for (int i = 0; i < STEPS; i++) {
    // Short steps near the eye, long ones far away.
    float x = (float(i) + jitter) / float(STEPS);
    float t = reach * x * (0.25 + 0.75 * x);
    vec3 p = vEyePosition.xyz + way * t;
    float dust = placeDust(p) * (t - before);
    before = t;
    if (dust <= 0.0) continue;
    thick += dust * placeSunWay.w;
    lit += placeSunIn(p) * dust * exp(-thick * 0.6);
  }
  lit -= dFdx(lit) * (cell.x - 0.5);
  lit -= dFdy(lit) * (cell.y - 0.5);
  thick -= dFdx(thick) * (cell.x - 0.5);
  thick -= dFdy(thick) * (cell.y - 0.5);
  // Metres of sunlit dust. A narrow shaft keeps nearly all of its strength, but a hall that is
  // open to the sun must not fill with fog.
  lit = 130.0 * (1.0 - exp(-max(lit, 0.0) / 130.0));
  float through = exp(-max(thick, 0.0) * 0.75);
  finalColor.rgb = finalColor.rgb * through
    + placeShaft.rgb * (lit * phase * placeSunWay.w * 1.5 + (1.0 - through) * placeShaft.a);
}
`;

class PlaceLightPlugin extends MaterialPluginBase {
  constructor(
    material: PlaceHullMaterial,
    private readonly light: PlaceLight,
    private readonly steps: number,
  ) {
    // After the plugin of the hull, whose results it reads.
    super(material, 'PLACELIGHT', 220, { PLACELIGHT_ON: false, HULL_WEATHERED: false }, true, true);
  }

  override getClassName(): string {
    return 'PlaceLightPlugin';
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines.PLACELIGHT_ON = true;
    // See the damage in hullShader.ts.
    defines.HULL_WEATHERED = true;
  }

  override isReadyForSubMesh(): boolean {
    return this.light.shadowMap?.isReady() ?? false;
  }

  override getSamplers(samplers: string[]): void {
    samplers.push('placeShadow');
  }

  override getActiveTextures(active: BaseTexture[]): void {
    if (this.light.shadowMap) active.push(this.light.shadowMap);
  }

  override hasTexture(texture: BaseTexture): boolean {
    return texture === this.light.shadowMap;
  }

  override getUniforms(): {
    ubo: { name: string; size: number; type: string; arraySize?: number }[];
    fragment: string;
  } {
    const single = ['placeSunX', 'placeSunY', 'placeSunZ', 'placeSunWay', 'placeShaft'];
    const lists = [
      ['placeLamps', LAMP_COUNT],
      ['placeLampColors', LAMP_COUNT],
      ['placeRooms', ROOM_COUNT * 2],
    ] as const;
    return {
      ubo: [
        ...single.map((name) => ({ name, size: 4, type: 'vec4' })),
        ...lists.map(([name, arraySize]) => ({ name, size: 4, type: 'vec4', arraySize })),
      ],
      fragment: [
        ...single.map((name) => `uniform vec4 ${name};`),
        ...lists.map(([name, count]) => `uniform vec4 ${name}[${String(count)}];`),
      ].join('\n'),
    };
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    const { shadowMatrix, shadowMap, shaftColor, toSun, dust, lamps, lampColors, rooms } =
      this.light;
    if (!shadowMatrix || !shaftColor || !toSun) return;
    // Rows of the matrix, because the shader multiplies with dot products.
    const m = shadowMatrix.m;
    const names = ['placeSunX', 'placeSunY', 'placeSunZ'] as const;
    for (const [i, name] of names.entries()) {
      buffer.updateFloat4(name, m[i] ?? 0, m[i + 4] ?? 0, m[i + 8] ?? 0, m[i + 12] ?? 0);
    }
    buffer.updateFloat4('placeSunWay', toSun.x, toSun.y, toSun.z, dust);
    buffer.updateFloat4('placeShaft', shaftColor.r, shaftColor.g, shaftColor.b, 0.006);
    buffer.updateFloatArray('placeLamps', lamps);
    buffer.updateFloatArray('placeLampColors', lampColors);
    buffer.updateFloatArray('placeRooms', rooms);
    if (shadowMap) buffer.setTexture('placeShadow', shadowMap);
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType === 'vertex') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: DEFINITIONS,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:
        'float placeSunShare = placeSunOn(vPositionW + geometricNormalW * 0.7);',
      // The star is always the first light, see SystemView.
      CUSTOM_LIGHT0_COLOR: 'diffuse0.rgb *= placeSunShare;',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: LAMPS,
      CUSTOM_FRAGMENT_BEFORE_FOG: dustCode(this.steps),
    };
  }
}
