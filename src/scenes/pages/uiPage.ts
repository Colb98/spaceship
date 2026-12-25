import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Constants } from '@babylonjs/core/Engines/constants';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

import type { Page, PageContext } from '@/scenes/Page';
import {
  BriefingScreen,
  CreditsScreen,
  DEFAULT_SETTINGS,
  GameOverScreen,
  Hud,
  LoadingScreen,
  PauseScreen,
  ResultScreen,
  setLanguage,
  SettingsScreen,
  ShipHologram,
  StarMapScreen,
  TitleScreen,
  UiHost,
  WorkshopScreen,
} from '@/ui';
import type { Screen, SettingsActions, ShopTab } from '@/ui';
import { FakeFlight, FLIGHT_STAGES } from '@/ui/testing/FakeFlight';
import {
  createFakeStarMap,
  fakeBriefing,
  fakeCredits,
  fakeGameOver,
  fakePause,
  fakeResult,
  fakeTitle,
  fakeWorkshop,
} from '@/ui/testing/fakeViews';
import { createStandInShip } from '@/ui/testing/standInShip';
import { RenderPipeline } from '@/vfx/RenderPipeline';

/**
 * Test page of the interface with made-up data. Address options:
 *   screen    hud (default), title, map, briefing, shop, settings, pause, result, over,
 *             credits, loading
 *   lang      vi (default) or en
 *   backdrop  dark (default) or bright
 *   stage     HUD only: one moment of the fake flight, see FLIGHT_STAGES; all in turn without it
 *   tab       shop and settings: which page of the screen
 *   chapter   map only: selected system
 */
export function createUiPage(context: PageContext): Page {
  const { engine, overlay, options } = context;
  setLanguage(options.get('lang') === 'vi' ? 'vi' : 'en');
  const name = options.get('screen') ?? 'hud';

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 1);
  scene.skipPointerMovePicking = true;
  const camera = new FreeCamera('camera', new Vector3(0, 5.2, -23), scene);
  // Same view as the chase camera of the game.
  camera.fov = 1.02;
  createSky(scene, options.get('backdrop') === 'bright');
  const ship = createShip(scene);
  // The picture chain of the game: the hologram has to come out right on top of it.
  const pipeline = new RenderPipeline(scene, camera);

  const host = new UiHost(overlay);
  const screens = createScreens(host, options);
  let hud: Hud | null = null;
  let hologram: ShipHologram | null = null;
  const stage = FLIGHT_STAGES.find((entry) => entry === options.get('stage')) ?? null;
  const flight = new FakeFlight(stage);

  if (name === 'hud' || name === 'pause') {
    const view = new Hud(overlay);
    const picture = new ShipHologram(engine);
    picture.setShip(ship);
    view.onLayout = () => {
      picture.setRect(view.hologramRect);
    };
    picture.setRect(view.hologramRect);
    scene.onAfterRenderObservable.add(() => {
      if (name === 'hud') picture.render();
    });
    view.setVisible(name === 'hud');
    hud = view;
    hologram = picture;
  }
  if (name === 'shop') {
    camera.fov = 0.62;
    camera.position.set(-18, 10, -30);
    camera.setTarget(Vector3.Zero());
  }
  const open = screens[name];
  if (open) host.show(open());

  let time = 0;
  return {
    scene,
    update(frameSeconds) {
      time += frameSeconds;
      flight.update(frameSeconds, window.innerWidth, window.innerHeight);
      const { state } = flight;
      if (name === 'shop') {
        Quaternion.RotationYawPitchRollToRef(time * 0.25, 0, 0, attitude);
      } else {
        Quaternion.RotationYawPitchRollToRef(
          state.shipYaw,
          state.shipPitch,
          state.shipRoll,
          attitude,
        );
      }
      ship.rotationQuaternion = attitude;
      pipeline.update(frameSeconds);
      hud?.update(state, frameSeconds);
      hologram?.update(state, frameSeconds);
    },
    dispose() {
      hud?.dispose();
      hologram?.dispose();
      host.dispose();
      pipeline.dispose();
      scene.dispose();
    },
    /** Lets the browser console reach the parts under test. */
    ...{ host, hud, flight },
  };
}

const attitude = new Quaternion();

function createScreens(
  host: UiHost,
  options: URLSearchParams,
): Partial<Record<string, () => Screen>> {
  const say = (action: string) => (): void => {
    document.title = action;
  };
  const settingsActions: SettingsActions = {
    onChange: say('settings changed'),
    onExportSave: () => 'SPACESHIP1.eyJjaGFwdGVyIjozLCJtaXNzaW9uIjoyLCJzY3JhcCI6MTI0MH0.9c1f',
    onImportSave: (code) => code.startsWith('SPACESHIP1.'),
    onBack: () => {
      if (options.get('screen') !== 'settings') host.pop();
    },
  };
  const settings = (): SettingsScreen => new SettingsScreen(DEFAULT_SETTINGS, settingsActions);
  const openSettings = (): void => {
    host.push(settings());
  };
  const shop = (): WorkshopScreen =>
    new WorkshopScreen(
      fakeWorkshop,
      {
        onBuy: say('buy'),
        onEquip: say('equip'),
        onPreview: say('preview'),
        onBack: () => {
          if (options.get('screen') !== 'shop') host.pop();
        },
      },
      (options.get('tab') as ShopTab | null) ?? 'primary',
    );
  const openShop = (): void => {
    host.push(shop());
  };
  const back = (): void => {
    host.pop();
  };
  const briefing = (): BriefingScreen =>
    new BriefingScreen(fakeBriefing, {
      onLaunch: say('launch'),
      onWorkshop: openShop,
      onBack: back,
    });
  const map = (): StarMapScreen =>
    new StarMapScreen(createFakeStarMap(Number(options.get('chapter') ?? 3)), {
      onOpenMission: () => {
        host.push(briefing());
      },
      onWorkshop: openShop,
      onBack: back,
    });
  const openMap = (): void => {
    host.push(map());
  };
  return {
    title: () =>
      new TitleScreen(fakeTitle, {
        onContinue: openMap,
        onNewGame: say('new game'),
        onStarMap: openMap,
        onEndless: say('endless'),
        onSettings: openSettings,
        onCredits: () => {
          host.push(new CreditsScreen(fakeCredits, back));
        },
      }),
    map,
    briefing,
    shop,
    settings: () => {
      const screen = settings();
      const tab = options.get('tab');
      if (tab === 'flight' || tab === 'picture' || tab === 'sound' || tab === 'keys') {
        screen.openPage(tab);
      } else if (tab === 'save') {
        screen.openPage('save');
      }
      return screen;
    },
    pause: () =>
      new PauseScreen(fakePause, {
        onResume: say('resume'),
        onRestart: say('restart'),
        onSettings: openSettings,
        onLeave: say('leave'),
      }),
    result: () =>
      new ResultScreen(fakeResult, {
        onNext: say('next'),
        onWorkshop: openShop,
        onStarMap: openMap,
        onReplay: say('replay'),
      }),
    over: () =>
      new GameOverScreen(fakeGameOver, {
        onRetry: say('retry'),
        onRestart: say('restart'),
        onWorkshop: openShop,
        onStarMap: openMap,
      }),
    credits: () => new CreditsScreen(fakeCredits, say('back')),
    loading: () =>
      new LoadingScreen({
        systemId: options.get('tab') === 'start' ? null : 'emberForge',
        missionId: '3-2',
        progress: 0.64,
        tip: 1,
      }),
  };
}

function createShip(scene: Scene): TransformNode {
  const sun = new DirectionalLight('sun', new Vector3(0.5, -0.7, 0.55), scene);
  sun.intensity = 3.4;
  const fill = new HemisphericLight('fill', new Vector3(0, 1, 0), scene);
  fill.intensity = 0.5;
  const material = (color: Color3, roughness: number): PBRMaterial => {
    const result = new PBRMaterial('standIn', scene);
    result.albedoColor = color;
    result.metallic = 0;
    result.roughness = roughness;
    result.backFaceCulling = false;
    return result;
  };
  const glow = material(Color3.Black(), 1);
  glow.emissiveColor = new Color3(0.55, 0.85, 1);
  return createStandInShip(scene, {
    body: material(new Color3(0.4, 0.43, 0.46), 0.5),
    glass: material(new Color3(0.02, 0.03, 0.04), 0.1),
    glow,
  });
}

/** Painted sky, either quiet or as bright as the worst case the HUD has to be read against. */
function createSky(scene: Scene, isBright: boolean): void {
  const quad = new Mesh('sky', scene);
  const data = new VertexData();
  data.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  data.indices = [0, 1, 2, 0, 2, 3];
  data.applyToMesh(quad);
  const material = new ShaderMaterial(
    'sky',
    scene,
    {
      vertexSource: `
        precision highp float;
        attribute vec3 position;
        varying vec2 vUv;
        void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }`,
      fragmentSource: `
        precision highp float;
        varying vec2 vUv;
        uniform float bright;
        uniform float aspect;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 p = vUv * vec2(aspect, 1.0);
          vec2 q = vec2(fbm(p * 1.4 + 3.0), fbm(p * 1.4 + 9.0));
          float cloud = fbm(p * 1.6 + q * 1.8);
          float star = pow(hash(floor(gl_FragCoord.xy / 1.5)), 700.0);
          vec3 dark = mix(vec3(0.004, 0.008, 0.015), vec3(0.03, 0.06, 0.09), cloud * cloud);
          vec3 light = mix(vec3(0.35, 0.55, 0.72), vec3(1.0, 0.86, 0.68), smoothstep(0.3, 0.7, cloud));
          light += vec3(1.0, 0.95, 0.85) * exp(-3.0 * length(p - vec2(-0.55, 0.3)));
          light = mix(light, vec3(0.75, 0.4, 0.62), smoothstep(0.45, 0.75, q.x) * 0.55);
          // Tone mapping takes the edge off: this brings the bright sky back to its worst.
          gl_FragColor = vec4(mix(dark + star, light * 2.2, bright), 1.0);
        }`,
    },
    { attributes: ['position'], uniforms: ['bright', 'aspect'] },
  );
  material.setFloat('bright', isBright ? 1 : 0);
  material.setFloat('aspect', scene.getEngine().getScreenAspectRatio());
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  material.depthFunction = Constants.ALWAYS;
  quad.material = material;
  quad.renderingGroupId = 0;
  quad.alphaIndex = 0;
  quad.alwaysSelectAsActiveMesh = true;
  quad.isPickable = false;
}
