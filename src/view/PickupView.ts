import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import type { PickupKind } from '@/contracts/events';
import type { PickupSystem } from '@/gameplay/PickupSystem';
import { InstancedQuads } from '@/vfx/InstancedQuads';

const CAPACITY = 256;

/** Linear light, values above 1 bloom. */
const COLORS: Readonly<Record<PickupKind, Color3>> = {
  scrap: new Color3(3.4, 1.7, 0.42),
  core: new Color3(3.6, 1, 6),
  repairKit: new Color3(0.8, 4, 2.2),
  ammo: new Color3(0.8, 2.6, 5),
};
const SIZES: Readonly<Record<PickupKind, number>> = { scrap: 2.6, core: 5, repairKit: 4, ammo: 4 };

const vertexSource = `
precision highp float;
attribute vec3 position;
attribute vec4 place;
attribute vec4 tint;
uniform mat4 view;
uniform mat4 projection;
varying vec2 vUv;
varying vec3 vColor;
varying float vTurn;
void main() {
  vec4 center = view * vec4(place.xyz, 1.0);
  // Far pieces keep a few pixels, so the trail of loot can be followed.
  float size = max(place.w, abs(center.z) * 0.0045);
  center.xy += position.xy * size;
  gl_Position = projection * center;
  vUv = position.xy;
  vColor = tint.rgb;
  vTurn = tint.w;
}`;

const fragmentSource = `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vTurn;
void main() {
  float c = cos(vTurn);
  float s = sin(vTurn);
  vec2 p = mat2(c, -s, s, c) * vUv;
  float r = length(vUv);
  // A tumbling glint: a hard bright diamond, thin flares and a soft halo.
  float glint = 0.55 + 0.45 * sin(vTurn * 5.0);
  float diamond = smoothstep(0.02, 0.0, abs(p.x) * 1.5 + abs(p.y) - 0.24);
  float flare = max(0.0, 1.0 - r) * (0.012 / (abs(p.x) + 0.012) + 0.012 / (abs(p.y) + 0.012));
  float halo = pow(max(0.0, 1.0 - r), 3.0) * 0.35;
  gl_FragColor = vec4(vColor * (diamond * (0.8 + glint) + flare * 0.5 * glint + halo), 1.0);
}`;

/** Loot in space: glints that stay visible from afar until they fly into the ship. */
export class PickupView {
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'place' | 'tint'>;

  constructor(
    private readonly pickups: PickupSystem,
    scene: Scene,
  ) {
    this.material = new ShaderMaterial(
      'pickups',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'place', 'tint'],
        uniforms: ['view', 'projection'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.quads = new InstancedQuads(
      'pickups',
      CAPACITY,
      { place: 4, tint: 4 },
      this.material,
      scene,
    );
  }

  update(blend: number): void {
    const { data, stride } = this.quads;
    let count = 0;
    for (const pickup of this.pickups.active.values()) {
      if (count === CAPACITY) break;
      Vector3.LerpToRef(pickup.previousPosition, pickup.position, blend, place);
      const color = COLORS[pickup.kind];
      const i = count * stride;
      data[i] = place.x;
      data[i + 1] = place.y;
      data[i + 2] = place.z;
      data[i + 3] = SIZES[pickup.kind];
      data[i + 4] = color.r;
      data[i + 5] = color.g;
      data[i + 6] = color.b;
      data[i + 7] = pickup.age * 1.7 + pickup.id;
      count++;
    }
    this.quads.upload(count);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}

const place = new Vector3();
