import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Scene } from '@babylonjs/core/scene';

import {
  GLASS_FRAGMENT_DEFINITIONS,
  GLASS_FRAGMENT_SURFACE,
  HULL_FRAGMENT_DEFINITIONS,
  HULL_FRAGMENT_SURFACE,
  HULL_VERTEX_DEFINITIONS,
  HULL_VERTEX_POSITION,
} from './hullShader';
import type { HullTextures } from './HullTextures';

/** Vertex data of the model: occlusion, wear, surface code, light. */
export const HULL_MASK_KIND = 'hullMask';
/** Per instance: damage, random seed, strip brightness, engine brightness. */
export const HULL_STATE_KIND = 'hullState';

/** Colours and wear of a ship. Colours are linear. */
export interface HullPaint {
  primary: Color3;
  secondary: Color3;
  accent: Color3;
  /** Dark lettering. */
  marking: Color3;
  /** 0 is flat paint, 1 a fully metallic one, for the two main paints. */
  paintMetallic: number;
  strip: Color3;
  stripIntensity: number;
  engine: Color3;
  engineIntensity: number;
  lamp: Color3;
  lampIntensity: number;
  signal: Color3;
  signalIntensity: number;
  /** Body colour of the alien shell. */
  shell: Color3;
  /** Strength of the glow in the seams of the alien shell, 0 to 1. */
  veins: number;
  /** Chipped edges and scratches of an undamaged ship, 0 to 1. */
  wear: number;
  grime: number;
  /** Size of the surface detail relative to a fighter. Stations and capital ships use more. */
  detailScale: number;
}

export const DEFAULT_PAINT: Readonly<HullPaint> = {
  primary: new Color3(0.44, 0.46, 0.48),
  secondary: new Color3(0.075, 0.085, 0.1),
  accent: new Color3(0.62, 0.13, 0.018),
  marking: new Color3(0.02, 0.022, 0.026),
  paintMetallic: 0.12,
  strip: new Color3(0.1, 0.62, 1),
  stripIntensity: 6,
  engine: new Color3(0.16, 0.5, 1),
  engineIntensity: 6,
  lamp: new Color3(1, 0.86, 0.66),
  lampIntensity: 4,
  signal: new Color3(1, 0.5, 0.08),
  signalIntensity: 5,
  shell: new Color3(0.05, 0.03, 0.08),
  veins: 0,
  wear: 0.5,
  grime: 0.6,
  detailScale: 1,
};

/**
 * Hull of ships, bosses and stations. One material serves every ship of the same paint: what
 * differs between parts (damage, light level) is per-instance data, see `ModelLibrary`.
 */
export class HullMaterial extends PBRMaterial {
  /** Free to change at any time; read when the material is bound. */
  readonly paint: HullPaint;
  /** Seconds, drives flicker and embers. Set it once per frame. */
  time = 0;

  constructor(name: string, scene: Scene, textures: HullTextures, paint: Partial<HullPaint> = {}) {
    super(name, scene);
    this.paint = { ...DEFAULT_PAINT, ...paint };
    this.metallic = 1;
    this.roughness = 1;
    this.enableSpecularAntiAliasing = true;
    this.clearCoat.isEnabled = true;
    this.clearCoat.intensity = 1;
    this.clearCoat.roughness = 0.12;
    new HullPlugin(this, textures);
  }

  override getClassName(): string {
    return 'HullMaterial';
  }
}

/** Tinted canopy glass that cracks with damage. Uses the same per-instance data as the hull. */
export class CanopyGlassMaterial extends PBRMaterial {
  constructor(name: string, scene: Scene) {
    super(name, scene);
    this.albedoColor = new Color3(0.006, 0.01, 0.013);
    this.metallic = 0;
    this.roughness = 0.04;
    this.indexOfRefraction = 1.85;
    this.alpha = 0.72;
    this.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.enableSpecularAntiAliasing = true;
    new GlassPlugin(this);
  }

  override getClassName(): string {
    return 'CanopyGlassMaterial';
  }
}

type ShaderCode = Record<string, string> | null;

/** What both materials share: the per-vertex and per-instance inputs. */
abstract class HullInputsPlugin extends MaterialPluginBase {
  protected constructor(material: PBRMaterial, name: string) {
    super(material, name, 200, { [`${name}_ON`]: false }, true, true);
  }

  override prepareDefinesBeforeAttributes(defines: MaterialDefines): void {
    defines[`${this.name}_ON`] = true;
    // Asks the PBR material for the UV varying although it has no textures of its own.
    defines._needUVs = true;
    defines.MAINUV1 = true;
  }

  override getAttributes(attributes: string[], _scene: Scene, mesh: AbstractMesh): void {
    attributes.push(HULL_MASK_KIND);
    if (mesh.hasInstances) attributes.push(HULL_STATE_KIND);
  }

  override getUniforms(): {
    ubo: { name: string; size: number; type: string }[];
    vertex: string;
    fragment: string;
  } {
    // Engines without uniform buffers read the plain declarations instead.
    const plain = UNIFORMS.map((name) => `uniform vec4 ${name};`).join('\n');
    return {
      ubo: UNIFORMS.map((name) => ({ name, size: 4, type: 'vec4' })),
      vertex: plain,
      fragment: plain,
    };
  }

  protected vertexCode(): Record<string, string> {
    return {
      CUSTOM_VERTEX_DEFINITIONS: HULL_VERTEX_DEFINITIONS,
      CUSTOM_VERTEX_UPDATE_POSITION: HULL_VERTEX_POSITION,
    };
  }
}

/** hullLook: wear, grime, texture scale, size; hullLook2: time, ember strength. */
const UNIFORMS = [
  'hullPrimary',
  'hullSecondary',
  'hullAccent',
  'hullMarking',
  'hullStrip',
  'hullEngine',
  'hullLamp',
  'hullSignal',
  'hullShell',
  'hullLook',
  'hullLook2',
] as const;

class HullPlugin extends HullInputsPlugin {
  constructor(
    private readonly hull: HullMaterial,
    private readonly textures: HullTextures,
  ) {
    super(hull, 'HULL');
  }

  override getClassName(): string {
    return 'HullPlugin';
  }

  override isReadyForSubMesh(): boolean {
    return this.textures.isReady();
  }

  override getSamplers(samplers: string[]): void {
    samplers.push(...Object.keys(this.textures.samplers));
  }

  override getActiveTextures(active: BaseTexture[]): void {
    active.push(...Object.values(this.textures.samplers));
  }

  override hasTexture(texture: BaseTexture): boolean {
    return Object.values(this.textures.samplers).includes(texture);
  }

  override bindForSubMesh(
    buffer: UniformBuffer,
    _scene: Scene,
    _engine: AbstractEngine,
    _part: SubMesh,
  ): void {
    const { paint } = this.hull;
    const color = (name: string, value: Color3, w: number): void => {
      buffer.updateFloat4(name, value.r, value.g, value.b, w);
    };
    color('hullPrimary', paint.primary, paint.paintMetallic);
    color('hullSecondary', paint.secondary, paint.paintMetallic);
    color('hullAccent', paint.accent, 0);
    color('hullMarking', paint.marking, 0);
    color('hullStrip', paint.strip, paint.stripIntensity);
    color('hullEngine', paint.engine, paint.engineIntensity);
    color('hullLamp', paint.lamp, paint.lampIntensity);
    color('hullSignal', paint.signal, paint.signalIntensity);
    color('hullShell', paint.shell, paint.veins);
    buffer.updateFloat4(
      'hullLook',
      paint.wear,
      paint.grime,
      1 / paint.detailScale,
      paint.detailScale,
    );
    buffer.updateFloat4('hullLook2', this.hull.time, 1, 0, 0);
    for (const [name, texture] of Object.entries(this.textures.samplers)) {
      buffer.setTexture(name, texture);
    }
  }

  override getCustomCode(shaderType: string): ShaderCode {
    if (shaderType === 'vertex') return this.vertexCode();
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: HULL_FRAGMENT_DEFINITIONS,
      CUSTOM_FRAGMENT_UPDATE_ALPHA: HULL_FRAGMENT_SURFACE,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:
        'metallicRoughness = vec2(hullMetallic, hullRoughness);',
      // Direct sun on polished metal would burn out to white: strong highlights are rolled off.
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
finalSpecularScaled /= 1. + max(max(finalSpecularScaled.r, finalSpecularScaled.g), finalSpecularScaled.b) / 1.6;
#ifdef CLEARCOAT
finalClearCoatScaled /= 1. + max(max(finalClearCoatScaled.r, finalClearCoatScaled.g), finalClearCoatScaled.b) / 1.2;
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG:
        'finalColor.rgb += hullEmission + hullCloakSeam * hullStrip.rgb * hullStrip.a * .5;',
      // No hook exists for these two, so the calls themselves are extended.
      '!(aoOut=ambientOcclusionBlock\\([\\s\\S]*?\\);)':
        '$1\naoOut.ambientOcclusionColor *= hullOcclusion;',
      '!(clearcoatOut=clearcoatBlock\\(\\s*vPositionW\\s*,)geometricNormalW(\\s*,viewDirectionW\\s*,)vClearCoatParams':
        '$1hullCoatNormal$2vec2(vClearCoatParams.x*hullCoat, vClearCoatParams.y)',
    };
  }
}

class GlassPlugin extends HullInputsPlugin {
  constructor(material: CanopyGlassMaterial) {
    super(material, 'GLASS');
  }

  override getClassName(): string {
    return 'GlassPlugin';
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    buffer.updateFloat4('hullLook', 0, 0, 1, 1);
  }

  override getCustomCode(shaderType: string): ShaderCode {
    if (shaderType === 'vertex') return this.vertexCode();
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: GLASS_FRAGMENT_DEFINITIONS,
      CUSTOM_FRAGMENT_UPDATE_ALPHA: GLASS_FRAGMENT_SURFACE,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS:
        'metallicRoughness.g = max(metallicRoughness.g, glassRoughness);',
    };
  }
}
