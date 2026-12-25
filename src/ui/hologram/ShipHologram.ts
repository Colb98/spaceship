import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Material } from '@babylonjs/core/Materials/material';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';
import type { HudState } from '@/contracts/hud';

import type { HologramRect } from '../hud/Hud';
import {
  composeFragmentSource,
  edgeFragmentSource,
  partVertexSource,
  quadVertexSource,
  shieldFragmentSource,
  surfaceFragmentSource,
} from './hologramShaders';
import { collectShipParts, readPartGeometry } from './shipGeometry';

/** From intact to broken. Same values as `--state-*` in the style sheet. */
const STATE_COLOURS = [
  Color3.FromHexString('#6fe3ff'),
  Color3.FromHexString('#ffe066'),
  Color3.FromHexString('#ff8f2e'),
  Color3.FromHexString('#c98a68'),
] as const;
const REPAIR_COLOUR = Color3.FromHexString('#ffffff');
const SHIELD_COLOUR = Color3.FromHexString('#8fdcff');

const FOV = 0.46;
/** Looks down on the ship from behind, so both wings and both engines are in view. */
const VIEW_ELEVATION = 0.86;
const VIEW_DISTANCE = 35;
/** While a part is pointed out, the view moves this far towards it. */
const FOCUS_DISTANCE = 19;
const FOCUS_PULL = 0.82;
const FOCUS_SECONDS = 1.7;
const FLASH_DECAY = 2.6;
const SHIELD_HIT_DECAY = 3.2;
/** Parts are drawn into the picture of the hologram, and only that picture onto the screen. */
const SCREEN_LAYER = 0x1;
const PICTURE_LAYER = 0x2;

const UNIFORMS = [
  'world',
  'view',
  'projection',
  'time',
  'glitch',
  'broken',
  'flash',
  'colour',
  'lift',
  'shield',
  'hit',
];

interface PartView {
  meshes: Mesh[];
  materials: ShaderMaterial[];
  center: Vector3;
  colour: Color3;
  state: PartState | -1;
  flash: number;
}

type HologramState = Pick<HudState, 'parts' | 'shield' | 'shipPitch' | 'shipYaw' | 'shipRoll'>;

/**
 * Small live hologram of the ship that shows its condition. It has its own scene in the engine
 * of the game and is drawn over the finished picture: call `update` with the frame, and
 * `render` after the game scene has been rendered.
 */
export class ShipHologram {
  /** Stops the interference picture, for the setting that reduces flashes. */
  isFlickerAllowed = true;

  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly screenCamera: FreeCamera;
  private readonly target: RenderTargetTexture;
  private readonly compose: ShaderMaterial;
  private readonly ship: TransformNode;
  private readonly shield: Mesh;
  private readonly shieldMaterial: ShaderMaterial;
  private readonly parts = new Map<ShipPartId, PartView>();
  private readonly rect: HologramRect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly attitude = new Quaternion();
  private time = 0;
  private shieldLevel = -1;
  private shieldHit = 0;
  private glitch = 0;
  private nextGlitch = 1;
  private focusLeft = 0;
  private readonly focus = new Vector3();

  constructor(private readonly engine: AbstractEngine) {
    this.scene = new Scene(engine);
    this.scene.autoClear = false;
    this.scene.autoClearDepthAndStencil = false;
    this.scene.skipPointerMovePicking = true;
    this.scene.detachControl();

    this.camera = new FreeCamera('hologramCamera', Vector3.Zero(), this.scene);
    this.camera.fov = FOV;
    this.camera.minZ = 1;
    this.camera.maxZ = 120;
    this.camera.layerMask = PICTURE_LAYER;
    this.screenCamera = new FreeCamera('hologramScreen', Vector3.Zero(), this.scene);
    this.screenCamera.layerMask = SCREEN_LAYER;
    this.scene.activeCamera = this.screenCamera;

    // Drawn apart with its own antialiasing: the canvas of the game has none.
    this.target = new RenderTargetTexture('hologram', 64, this.scene, {
      type: Constants.TEXTURETYPE_UNSIGNED_BYTE,
      generateMipMaps: false,
    });
    this.target.clearColor = new Color4(0, 0, 0, 0);
    this.target.samples = 4;
    this.target.activeCamera = this.camera;
    this.target.renderList = [];
    this.scene.customRenderTargets.push(this.target);

    this.compose = new ShaderMaterial(
      'hologramCompose',
      this.scene,
      { vertexSource: quadVertexSource, fragmentSource: composeFragmentSource },
      {
        attributes: ['position'],
        uniforms: ['visibility'],
        samplers: ['picture'],
        needAlphaBlending: true,
      },
    );
    this.compose.alphaMode = Constants.ALPHA_PREMULTIPLIED_PORTERDUFF;
    this.compose.backFaceCulling = false;
    this.compose.disableDepthWrite = true;
    this.compose.depthFunction = Constants.ALWAYS;
    this.compose.setTexture('picture', this.target);
    this.compose.setFloat('visibility', 1);
    const quad = new Mesh('hologramQuad', this.scene);
    const corners = new VertexData();
    corners.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
    corners.indices = [0, 1, 2, 0, 2, 3];
    corners.applyToMesh(quad);
    quad.material = this.compose;
    quad.alwaysSelectAsActiveMesh = true;
    quad.layerMask = SCREEN_LAYER;

    this.ship = new TransformNode('hologramShip', this.scene);
    this.ship.rotationQuaternion = this.attitude;

    this.shieldMaterial = this.createMaterial('hologramShield', shieldFragmentSource, 0);
    this.shieldMaterial.setColor3('colour', SHIELD_COLOUR);
    this.shieldMaterial.disableDepthWrite = true;
    this.shield = MeshBuilder.CreateSphere(
      'hologramShield',
      { diameter: 2, segments: 24 },
      this.scene,
    );
    this.shield.bakeTransformIntoVertices(Matrix.Scaling(8, 3.4, 8.6));
    this.shield.parent = this.ship;
    this.shield.material = this.shieldMaterial;
    this.addToPicture(this.shield);
  }

  /**
   * Shows a ship. `root` is any node that has the part nodes of docs/models.md below it, in
   * any scene of the same engine; its shapes are copied, so it may be disposed afterwards.
   */
  setShip(root: TransformNode): void {
    this.clearShip();
    for (const [part, sources] of collectShipParts(root)) {
      const geometry = readPartGeometry(sources, root);
      const surfaceData = new VertexData();
      surfaceData.positions = geometry.positions;
      surfaceData.normals = geometry.normals;
      surfaceData.indices = geometry.indices;
      const surface = new Mesh(`hologram_${part}`, this.scene);
      surfaceData.applyToMesh(surface);
      const surfaceMaterial = this.createMaterial(`hologram_${part}`, surfaceFragmentSource, 0);
      surface.material = surfaceMaterial;

      const lineData = new VertexData();
      lineData.positions = geometry.edges;
      lineData.normals = new Float32Array(geometry.edges.length).fill(0.577);
      lineData.indices = Uint32Array.from({ length: geometry.edges.length / 3 }, (_, i) => i);
      const lines = new Mesh(`hologram_${part}_edges`, this.scene);
      lineData.applyToMesh(lines);
      const lineMaterial = this.createMaterial(`hologram_${part}_edges`, edgeFragmentSource, 0.004);
      lineMaterial.fillMode = Material.LineListDrawMode;
      lines.material = lineMaterial;

      const meshes = [surface, lines];
      for (const [order, mesh] of meshes.entries()) {
        mesh.parent = this.ship;
        mesh.alphaIndex = order;
        this.addToPicture(mesh);
      }
      this.parts.set(part, {
        meshes,
        materials: [surfaceMaterial, lineMaterial],
        center: geometry.center,
        colour: STATE_COLOURS[0].clone(),
        state: -1,
        flash: 0,
      });
    }
  }

  /** Place on the page in CSS pixels, from `Hud.hologramRect`. */
  setRect(rect: Readonly<HologramRect>): void {
    Object.assign(this.rect, rect);
    if (rect.width < 1 || rect.height < 1) return;
    const scale = 1 / this.engine.getHardwareScalingLevel();
    this.target.resize({
      width: Math.round(rect.width * scale),
      height: Math.round(rect.height * scale),
    });
    this.applyViewport();
  }

  update(state: HologramState, dt: number): void {
    this.time += dt;
    for (const part of SHIP_PARTS) this.updatePart(part, state.parts[part], dt);
    this.updateShield(state.shield, dt);
    this.updateGlitch(state.parts.canopy, dt);
    this.updateView(state, dt);
  }

  /** Draws over the present picture. Call after the scene of the game was rendered. */
  render(): void {
    if (this.rect.width < 1) return;
    this.scene.render();
  }

  dispose(): void {
    this.clearShip();
    this.scene.dispose();
  }

  private updatePart(id: ShipPartId, state: PartState, dt: number): void {
    const part = this.parts.get(id);
    if (!part) return;
    if (state !== part.state) {
      if (part.state !== -1) {
        part.flash = 1;
        this.focus.copyFrom(part.center);
        this.focusLeft = FOCUS_SECONDS;
        if (state < part.state) part.colour.copyFrom(REPAIR_COLOUR);
      } else {
        part.colour.copyFrom(STATE_COLOURS[state]);
      }
      part.state = state;
    }
    part.flash = Math.max(0, part.flash - dt * FLASH_DECAY);
    Color3.LerpToRef(part.colour, STATE_COLOURS[state], 1 - Math.exp(-dt * 6), part.colour);
    // Critical parts throb, so they stand out without a word.
    const throb = state === PartState.Critical ? 0.14 + 0.14 * Math.sin(this.time * 6) : 0;
    for (const material of part.materials) {
      material.setColor3('colour', part.colour);
      material.setFloat('flash', Math.min(1, part.flash + throb));
      material.setFloat('broken', state === PartState.Broken ? 1 : 0);
      material.setFloat('time', this.time);
      material.setFloat('glitch', this.glitch);
    }
  }

  private updateShield(level: number, dt: number): void {
    if (this.shieldLevel >= 0 && level < this.shieldLevel - 0.01) this.shieldHit = 1;
    this.shieldLevel = level;
    this.shieldHit = Math.max(0, this.shieldHit - dt * SHIELD_HIT_DECAY);
    this.shieldMaterial.setFloat('shield', level);
    this.shieldMaterial.setFloat('hit', this.shieldHit);
    this.shieldMaterial.setFloat('time', this.time);
    this.shieldMaterial.setFloat('glitch', this.glitch);
  }

  private updateGlitch(canopy: PartState, dt: number): void {
    this.glitch = Math.max(0, this.glitch - dt * 5);
    if (canopy < PartState.Critical || !this.isFlickerAllowed) return;
    this.nextGlitch -= dt;
    if (this.nextGlitch > 0) return;
    this.nextGlitch = 0.8 + Math.random() * 2.6;
    this.glitch = 1;
  }

  private updateView(state: HologramState, dt: number): void {
    Quaternion.RotationYawPitchRollToRef(
      state.shipYaw,
      state.shipPitch,
      state.shipRoll,
      this.attitude,
    );
    this.focusLeft = Math.max(0, this.focusLeft - dt);
    const passed = 1 - this.focusLeft / FOCUS_SECONDS;
    // In quickly, hold, out gently.
    const pull =
      this.focusLeft > 0 ? smooth(passed / 0.16) * (1 - smooth((passed - 0.6) / 0.4)) : 0;
    this.focus.rotateByQuaternionToRef(this.attitude, lookAt);
    lookAt.scaleInPlace(FOCUS_PULL * pull);
    const distance = VIEW_DISTANCE + (FOCUS_DISTANCE - VIEW_DISTANCE) * pull;
    this.camera.position.set(
      lookAt.x,
      lookAt.y + Math.sin(VIEW_ELEVATION) * distance,
      lookAt.z - Math.cos(VIEW_ELEVATION) * distance,
    );
    this.camera.rotation.set(VIEW_ELEVATION, 0, 0);
  }

  private applyViewport(): void {
    const scale = this.engine.getHardwareScalingLevel();
    const width = this.engine.getRenderWidth() * scale;
    const height = this.engine.getRenderHeight() * scale;
    const { x, y, width: w, height: h } = this.rect;
    this.screenCamera.viewport = new Viewport(
      x / width,
      1 - (y + h) / height,
      w / width,
      h / height,
    );
  }

  private createMaterial(name: string, fragmentSource: string, lift: number): ShaderMaterial {
    const material = new ShaderMaterial(
      name,
      this.scene,
      { vertexSource: partVertexSource, fragmentSource },
      { attributes: ['position', 'normal'], uniforms: UNIFORMS, needAlphaBlending: true },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED_PORTERDUFF;
    material.backFaceCulling = false;
    // Only the nearest surface of a part is drawn; its far side would blur the shape.
    material.needDepthPrePass = fragmentSource === surfaceFragmentSource;
    material.setFloat('lift', lift);
    material.setFloat('time', 0);
    material.setFloat('glitch', 0);
    material.setFloat('broken', 0);
    material.setFloat('flash', 0);
    return material;
  }

  private addToPicture(mesh: Mesh): void {
    mesh.layerMask = PICTURE_LAYER;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    this.target.renderList?.push(mesh);
  }

  private clearShip(): void {
    for (const part of this.parts.values()) {
      for (const mesh of part.meshes) mesh.dispose();
      for (const material of part.materials) material.dispose();
    }
    this.parts.clear();
    if (this.target.renderList) this.target.renderList = [this.shield];
  }
}

function smooth(value: number): number {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

const lookAt = new Vector3();
