import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { PortalMouth } from '@/gameplay/PortalSystem';
import type { World } from '@/gameplay/World';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { VfxDirector } from '@/vfx/VfxDirector';
import type { VolumeKit } from '@/vfx/VolumeKit';
import { SKY_WINDOW_INPUTS } from '@/world/render/SkyWindow';
import type { SkyWindow } from '@/world/render/SkyWindow';

import { RockBodies } from '../RockBodies';
import { GLIMPSE_LAYER, PortalGlimpse } from './PortalGlimpse';
import {
  KIND_CODE,
  MOUTH_LAYOUT,
  PLAIN_SURFACE,
  RIM_FRAGMENT,
  RIM_VERTEX,
  SURFACE_DEPTH,
  SURFACE_VERTEX,
  TRUE_SURFACE,
} from './portalShaders';
import type { MouthAttribute } from './portalShaders';

const CAPACITY = 40;
/** Mouths with a true view of the other side, and the pictures of the things over there. */
const TRUE_VIEWS: Readonly<Record<QualityLevel, readonly { glimpse: number; samples: number }[]>> =
  {
    low: [{ glimpse: 0, samples: 1 }],
    medium: [
      { glimpse: 512, samples: 2 },
      { glimpse: 0, samples: 1 },
    ],
    high: [
      { glimpse: 896, samples: 4 },
      { glimpse: 512, samples: 4 },
    ],
  };
/** Angular size of a pixel for the stars behind a portal. */
const WINDOW_PIXEL = 0.0011;
/** Seconds in which the true view fades in over the cheap one. */
const BLEND_SECONDS = 0.35;
const RIM_ORDER = 5000;

/** One opening as it looks in this frame. */
export class MouthLook {
  mouth: PortalMouth | null = null;
  other: PortalMouth | null = null;
  /** The solid ring of the other mouth. It would stand in the picture as a frame in the frame. */
  otherRing: readonly AbstractMesh[] = [];
  kind: keyof typeof KIND_CODE = 'gate';
  radius = 0;
  /** 0 to 1. */
  open = 0;
  shut = 0;
  surge = 0;
  seed = 0;
  color: Color3 | null = null;
  power = 1;
  /** Place on the disc in radii, age and strength of the last shots that went through. */
  readonly ripples: readonly [Vector4, Vector4] = [new Vector4(), new Vector4()];
  /** Something over there that can be hurt through the portal. */
  lamp: { position: Vector3; radius: number; color: Color3; power: number } | null = null;
}

interface TrueView {
  readonly quads: InstancedQuads<MouthAttribute>;
  readonly material: ShaderMaterial;
  readonly glimpse: PortalGlimpse | null;
  /** The mouth it shows, null while it is free. */
  shown: PortalMouth | null;
  share: number;
  /** Where the window was bound for. */
  readonly boundAt: Vector3;
  isUsed: boolean;
}

/** Draws the openings of all portals: a true view for the nearest, a cheap one for the rest. */
export class PortalSurfaces {
  private readonly plain: InstancedQuads<MouthAttribute>;
  private readonly rims: InstancedQuads<MouthAttribute>;
  private readonly views: TrueView[] = [];
  private plainCount = 0;
  private rimCount = 0;

  constructor(
    private readonly world: World,
    private readonly vfx: VfxDirector,
    volumes: VolumeKit,
    private readonly window: SkyWindow,
    camera: Camera,
    quality: QualityLevel,
    isSolid: (mesh: AbstractMesh) => boolean,
  ) {
    const { frame } = vfx;
    const { scene } = frame;
    const attributes = ['position', ...Object.keys(MOUTH_LAYOUT)];
    const create = (
      name: string,
      vertexSource: string,
      fragmentSource: string,
      alphaMode: number | null,
      samplers: readonly string[],
      uniforms: readonly string[] = [],
    ): ShaderMaterial => {
      const material = frame.createMaterial(name, {
        vertexSource,
        fragmentSource,
        attributes,
        alphaMode,
        samplers: ['volumeNoise', ...samplers],
        uniforms,
      });
      material.setTexture('volumeNoise', volumes.noise);
      return material;
    };
    const plain = create('portalPlain', SURFACE_VERTEX, PLAIN_SURFACE, null, ['windowSky']);
    window.bindSky(plain);
    this.plain = new InstancedQuads('portalPlain', CAPACITY, MOUTH_LAYOUT, plain, scene);
    const rim = create('portalRims', RIM_VERTEX, RIM_FRAGMENT, Constants.ALPHA_PREMULTIPLIED, []);
    this.rims = new InstancedQuads('portalRims', CAPACITY, MOUTH_LAYOUT, rim, scene);
    this.rims.mesh.alphaIndex = RIM_ORDER;

    for (const { glimpse, samples } of TRUE_VIEWS[quality]) {
      const material = create(
        'portalTrue',
        SURFACE_VERTEX,
        TRUE_SURFACE,
        null,
        [...SKY_WINDOW_INPUTS.samplers, 'glimpse'],
        [...SKY_WINDOW_INPUTS.uniforms, 'glimpseMatrix', 'share', 'lamp', 'lampColor'],
      );
      const picture =
        glimpse > 0
          ? new PortalGlimpse(
              scene,
              camera,
              glimpse,
              samples,
              [
                new RockBodies(scene, 1, 48, GLIMPSE_LAYER),
                new RockBodies(scene, 2, 160, GLIMPSE_LAYER),
              ],
              () => this.litMaterials(),
              isSolid,
            )
          : null;
      // A sampler must not stay empty, whether there is a picture or not.
      if (picture) material.setTexture('glimpse', picture.texture);
      else material.setTexture('glimpse', frame.scene.environmentBRDFTexture);
      const boundAt = new Vector3(Infinity, 0, 0);
      window.bind(material, Vector3.ZeroReadOnly, WINDOW_PIXEL);
      this.views.push({
        quads: new InstancedQuads('portalTrue', 1, MOUTH_LAYOUT, material, scene),
        material,
        glimpse: picture,
        shown: null,
        share: 0,
        boundAt,
        isUsed: false,
      });
    }
    if (vfx.depth) {
      const depth = create('portalDepth', SURFACE_VERTEX, SURFACE_DEPTH, null, []);
      const meshes = [this.plain.mesh, ...this.views.map(({ quads }) => quads.mesh)];
      vfx.depth.addShaped(meshes, depth, true);
    }
  }

  begin(): void {
    this.plainCount = 0;
    this.rimCount = 0;
    for (const view of this.views) view.isUsed = false;
  }

  /** `rank` counts the mouths from the one that looks largest. `isHidden` leaves out the disc. */
  add(look: MouthLook, rank: number, isHidden: boolean, dt: number): void {
    if (!look.mouth || !look.other || look.radius <= 0) return;
    if (this.rimCount < CAPACITY) write(this.rims, this.rimCount++, look);
    if (isHidden) return;
    const view = look.open > 0.02 && look.shut < 0.98 ? this.viewFor(look.mouth, rank) : null;
    if (view) this.showTrue(view, look, look.mouth, look.other, dt);
    else if (this.plainCount < CAPACITY) write(this.plain, this.plainCount++, look);
  }

  end(): void {
    this.plain.upload(this.plainCount);
    this.rims.upload(this.rimCount);
    for (const view of this.views) {
      view.quads.upload(view.isUsed ? 1 : 0);
      if (view.isUsed) continue;
      view.shown = null;
      view.share = 0;
      view.glimpse?.hide();
    }
  }

  warmUp(): void {
    this.plain.warmUp();
    this.rims.warmUp();
    for (const { quads, glimpse } of this.views) {
      quads.warmUp();
      glimpse?.warmUp();
    }
  }

  dispose(): void {
    this.plain.dispose();
    this.rims.dispose();
    for (const { quads, glimpse } of this.views) {
      quads.dispose();
      glimpse?.dispose();
    }
  }

  /** Shaders that take the place of the eye from a uniform of their own. */
  private litMaterials(): readonly ShaderMaterial[] {
    const { scene } = this.vfx.frame;
    lit.length = 0;
    for (const name of ['obstacle-rock', 'projectiles']) {
      const material = scene.getMaterialByName(name) as ShaderMaterial | null;
      if (material) lit.push(material);
    }
    return lit;
  }

  /** The nearest mouth gets the best picture. A view stays with its mouth while it can. */
  private viewFor(mouth: PortalMouth, rank: number): TrueView | null {
    const known = this.views.find((view) => view.shown === mouth && !view.isUsed);
    if (known) return rank < this.views.length ? known : null;
    if (rank >= this.views.length) return null;
    return this.views.find((view) => !view.isUsed && view.shown === null) ?? null;
  }

  private showTrue(
    view: TrueView,
    look: MouthLook,
    mouth: PortalMouth,
    other: PortalMouth,
    dt: number,
  ): void {
    const { material, glimpse } = view;
    if (view.shown !== mouth) {
      view.shown = mouth;
      view.share = 0;
    }
    view.isUsed = true;
    view.share = Math.min(1, view.share + dt / BLEND_SECONDS);
    if (Vector3.Distance(view.boundAt, other.position) > 200) {
      view.boundAt.copyFrom(other.position);
      this.window.bind(material, other.position, WINDOW_PIXEL);
    }
    if (glimpse) {
      glimpse.show(look, mouth, other, this.vfx.frame.now, this.world.obstacles);
      material.setMatrix('glimpseMatrix', glimpse.matrix);
    }
    material.setVector2('share', share.set(glimpse ? 1 : 0, view.share));
    const { lamp } = look;
    if (lamp) {
      const { position, color, radius, power } = lamp;
      material.setVector4('lamp', four.set(position.x, position.y, position.z, radius));
      material.setVector4('lampColor', four2.set(color.r, color.g, color.b, power));
    } else material.setVector4('lampColor', four2.set(0, 0, 0, 0));
    write(view.quads, 0, look);
  }
}

function write(
  { data, stride }: InstancedQuads<MouthAttribute>,
  index: number,
  look: MouthLook,
): void {
  const { mouth, other, color } = look;
  if (!mouth || !other) return;
  Quaternion.InverseToRef(mouth.rotation, passage);
  other.rotation.multiplyToRef(passage, passage).normalize();
  let i = index * stride;
  const push = (x: number, y: number, z: number, w: number): void => {
    data[i++] = x;
    data[i++] = y;
    data[i++] = z;
    data[i++] = w;
  };
  push(mouth.position.x, mouth.position.y, mouth.position.z, look.radius);
  push(mouth.rotation.x, mouth.rotation.y, mouth.rotation.z, mouth.rotation.w);
  push(passage.x, passage.y, passage.z, passage.w);
  push(other.position.x, other.position.y, other.position.z, KIND_CODE[look.kind]);
  push(look.open, look.shut, look.surge, look.seed);
  push(color?.r ?? 1, color?.g ?? 1, color?.b ?? 1, look.power);
  for (const ripple of look.ripples) push(ripple.x, ripple.y, ripple.z, ripple.w);
}

const lit: ShaderMaterial[] = [];
const passage = new Quaternion();
const share = new Vector2();
const four = new Vector4();
const four2 = new Vector4();
