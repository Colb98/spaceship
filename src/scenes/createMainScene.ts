import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

/** Empty starting scene: a camera and a light, nothing else. */
export function createMainScene(engine: Engine): Scene {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.078, 0.086, 0.11, 1);

  const camera = new FreeCamera('mainCamera', new Vector3(0, 5, -10), scene);
  camera.setTarget(Vector3.Zero());

  const light = new HemisphericLight('skyLight', new Vector3(0, 1, 0), scene);
  light.intensity = 0.9;

  return scene;
}
