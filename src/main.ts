import './style.css';

import { createEngine } from '@/core/createEngine';
import { createMainScene } from '@/scenes/createMainScene';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Canvas element #game-canvas not found');
  }

  const engine = createEngine(canvas);
  const scene = createMainScene(engine);

  engine.runRenderLoop(() => {
    scene.render();
  });
}

bootstrap();
