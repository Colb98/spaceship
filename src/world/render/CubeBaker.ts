import { Constants } from '@babylonjs/core/Engines/constants';
import type { Engine } from '@babylonjs/core/Engines/engine';
import type { RenderTargetWrapper } from '@babylonjs/core/Engines/renderTargetWrapper';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube';
import type { Effect } from '@babylonjs/core/Materials/effect';
import { EffectRenderer, EffectWrapper } from '@babylonjs/core/Materials/effectRenderer';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

/** `half` holds linear HDR light, `byte` holds data from 0 to 1. */
export type BakeFormat = 'half' | 'byte';

/** Right, up and front of each cube face, in the order and orientation of WebGL. */
const FACES = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0],
  [0, 0, 1, 0, -1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0],
  [1, 0, 0, 0, -1, 0, 0, 0, 1],
  [-1, 0, 0, 0, -1, 0, 0, 0, -1],
] as const;

const cubeVertex = `
precision highp float;
attribute vec2 position;
uniform vec3 faceRight;
uniform vec3 faceUp;
uniform vec3 faceFront;
varying vec3 vDirection;
void main() {
  vDirection = faceRight * position.x + faceUp * position.y + faceFront;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const flatVertex = `
precision highp float;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

/** A shader that fills a texture. Reads `vDirection` in cubes and `vUv` in flat textures. */
export interface BakeProgram {
  readonly wrapper: EffectWrapper;
  readonly isCube: boolean;
}

export interface BakeProgramOptions {
  name: string;
  fragment: string;
  uniforms?: string[];
  samplers?: string[];
  defines?: string[];
  isCube?: boolean;
}

/** A texture rendered once at load time. */
export class BakedTexture {
  readonly texture: BaseTexture;

  constructor(
    readonly target: RenderTargetWrapper,
    readonly size: number,
    readonly isCube: boolean,
    scene: Scene,
  ) {
    this.texture = new BaseTexture(scene, target.texture);
    this.texture.gammaSpace = false;
    if (isCube) this.texture.coordinatesMode = Texture.CUBIC_MODE;
  }

  dispose(): void {
    // Disposing the wrapper frees the frame buffer and its texture together.
    this.texture.dispose();
    this.target.dispose();
  }
}

/** Renders procedural textures on the GPU while a system loads. */
export class Baker {
  private readonly renderer: EffectRenderer;
  private readonly programs: BakeProgram[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly scene: Scene,
  ) {
    this.renderer = new EffectRenderer(engine);
  }

  /** Starts compiling a shader; wait for `ready` before the first bake with it. */
  program(options: BakeProgramOptions): BakeProgram {
    const isCube = options.isCube ?? true;
    const wrapper = new EffectWrapper({
      engine: this.engine,
      name: options.name,
      vertexShader: isCube ? cubeVertex : flatVertex,
      fragmentShader: `precision highp float;\nprecision highp int;\n${options.fragment}`,
      uniforms: ['faceRight', 'faceUp', 'faceFront', ...(options.uniforms ?? [])],
      samplers: options.samplers ?? [],
      defines: (options.defines ?? []).map((define) => `#define ${define}`),
      attributeNames: ['position'],
    });
    const program = { wrapper, isCube };
    this.programs.push(program);
    return program;
  }

  async ready(): Promise<void> {
    await Promise.all(this.programs.map(({ wrapper }) => wrapper.effect.whenCompiledAsync()));
  }

  createCube(size: number, format: BakeFormat): BakedTexture {
    const target = this.engine.createRenderTargetCubeTexture(size, {
      generateMipMaps: true,
      generateDepthBuffer: false,
      generateStencilBuffer: false,
      samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
      ...storage(format),
    });
    return new BakedTexture(target, size, true, this.scene);
  }

  createFlat(size: number, format: BakeFormat): BakedTexture {
    const target = this.engine.createRenderTargetTexture(size, {
      generateMipMaps: true,
      generateDepthBuffer: false,
      generateStencilBuffer: false,
      samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
      ...storage(format),
    });
    const baked = new BakedTexture(target, size, false, this.scene);
    baked.texture.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
    baked.texture.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
    baked.texture.anisotropicFilteringLevel = 8;
    return baked;
  }

  /** Draws all faces and builds the mip chain. `bind` sets the uniforms of the shader. */
  bake(program: BakeProgram, into: BakedTexture, bind: (effect: Effect) => void): void {
    const { engine, renderer } = this;
    const { effect } = program.wrapper;
    renderer.saveStates();
    renderer.setViewport();
    engine.setAlphaMode(Constants.ALPHA_DISABLE);
    for (let face = 0; face < (into.isCube ? 6 : 1); face++) {
      engine.bindFramebuffer(
        into.target,
        into.isCube ? face : undefined,
        undefined,
        undefined,
        true,
      );
      renderer.applyEffectWrapper(program.wrapper);
      if (into.isCube) {
        const axes = FACES[face as 0 | 1 | 2 | 3 | 4 | 5];
        effect.setFloat3('faceRight', axes[0], axes[1], axes[2]);
        effect.setFloat3('faceUp', axes[3], axes[4], axes[5]);
        effect.setFloat3('faceFront', axes[6], axes[7], axes[8]);
      }
      bind(effect);
      renderer.draw();
    }
    renderer.restoreStates();
    engine.restoreDefaultFramebuffer();
    const { texture } = into.target;
    if (texture) {
      engine.updateTextureSamplingMode(Constants.TEXTURE_TRILINEAR_SAMPLINGMODE, texture, true);
    }
  }

  dispose(): void {
    for (const { wrapper } of this.programs) wrapper.dispose();
    this.programs.length = 0;
    this.renderer.dispose();
  }
}

function storage(format: BakeFormat): { type: number; format: number } {
  return {
    type:
      format === 'half' ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE,
    format: Constants.TEXTUREFORMAT_RGBA,
  };
}
