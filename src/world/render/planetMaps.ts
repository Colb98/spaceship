import type { Effect } from '@babylonjs/core/Materials/effect';

import type { PlanetDescription, PlanetKind, SystemDescription } from '@/world/gen/types';
import { length } from '@/world/gen/vec';

import type { BakedTexture, Baker, BakeProgram } from './CubeBaker';
import { heightFragment, surfaceFragment } from './glsl/planetBake';
import { setRgb, setVec3 } from './shaderBinding';

/** Planets whose centre is nearer than this can be visited, so they get fine maps. */
const VISIT_DISTANCE = 22_000;
/** Ground size of one texel in metres that is wanted on such planets. */
const FINE_TEXEL = 7;

/** Textures of one planet, all cube maps in the frame of the spinning planet. */
export interface PlanetMaps {
  /** Square root of the linear colour, and roughness. */
  color: BakedTexture;
  /** Slope vector and height. */
  slopes: BakedTexture;
  /** Glow, liquid, openness to the sky, clouds. */
  extra: BakedTexture;
  size: number;
}

interface KindPrograms {
  height: BakeProgram;
  color: BakeProgram;
  slopes: BakeProgram;
  extra: BakeProgram;
}

/** Compiles the surface shaders of the planet types in a system and bakes its planets. */
export class PlanetBaker {
  private readonly programs = new Map<PlanetKind, KindPrograms>();

  constructor(
    private readonly baker: Baker,
    system: SystemDescription,
  ) {
    for (const { kind } of system.planets) {
      if (this.programs.has(kind)) continue;
      const surface = (output: 'color' | 'slopes' | 'extra'): BakeProgram =>
        baker.program({
          name: `planet-${kind}-${output}`,
          fragment: surfaceFragment(kind, output),
          uniforms: ['offset', 'low', 'mid', 'high', 'accent', 'seaLevel', 'texel', 'relief'],
          samplers: ['heightMap'],
        });
      this.programs.set(kind, {
        height: baker.program({
          name: `planet-${kind}-height`,
          fragment: heightFragment(kind),
          uniforms: ['offset', 'seaLevel', 'craterAmount'],
        }),
        color: surface('color'),
        slopes: surface('slopes'),
        extra: surface('extra'),
      });
    }
  }

  bake(planet: PlanetDescription, quality: number): PlanetMaps {
    const programs = this.programs.get(planet.kind);
    if (!programs) throw new Error(`No shaders for planet type ${planet.kind}`);
    const { baker } = this;
    const size = mapSize(planet, quality);
    const height = baker.createCube(size, 'half');
    baker.bake(programs.height, height, (effect) => {
      setVec3(effect, 'offset', planet.noiseOffset);
      effect.setFloat('seaLevel', planet.seaLevel);
      effect.setFloat('craterAmount', planet.craters);
    });
    const { palette } = planet;
    const bind = (effect: Effect): void => {
      effect.setTexture('heightMap', height.texture);
      setVec3(effect, 'offset', planet.noiseOffset);
      setRgb(effect, 'low', palette.low);
      setRgb(effect, 'mid', palette.mid);
      setRgb(effect, 'high', palette.high);
      setRgb(effect, 'accent', palette.accent);
      effect.setFloat('seaLevel', planet.seaLevel);
      effect.setFloat('texel', Math.PI / 2 / size);
      effect.setFloat('relief', planet.relief);
    };
    const maps: PlanetMaps = {
      color: baker.createCube(size, 'byte'),
      slopes: baker.createCube(size, 'byte'),
      extra: baker.createCube(size, 'byte'),
      size,
    };
    baker.bake(programs.color, maps.color, bind);
    baker.bake(programs.slopes, maps.slopes, bind);
    baker.bake(programs.extra, maps.extra, bind);
    height.dispose();
    return maps;
  }
}

function mapSize({ position, radius }: PlanetDescription, quality: number): number {
  if (length(position) > VISIT_DISTANCE) return quality < 1 ? 256 : 512;
  const wanted = ((radius * Math.PI) / 2 / FINE_TEXEL) * quality;
  return wanted > 640 ? 1024 : 512;
}
