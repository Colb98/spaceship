import './style.css';

import { createEngine } from '@/core/createEngine';
import { hasWebGl2, isTouchOnly, showNotice } from '@/core/Notice';
import type { PageContext } from '@/scenes/Page';
import { DEFAULT_PAGE, PAGES } from '@/scenes/pages';

/** Longest frame passed on, so a hidden tab does not come back with a jump. */
const MAX_FRAME_SECONDS = 0.1;

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas');
  const overlay = document.getElementById('overlay');
  if (!(canvas instanceof HTMLCanvasElement) || !overlay) {
    throw new Error('Page is missing #game-canvas or #overlay');
  }

  if (!hasWebGl2()) {
    await showNotice('noWebGl');
    return;
  }
  if (isTouchOnly()) await showNotice('phone');

  const options = new URLSearchParams(window.location.search);
  const load = PAGES[options.get('page') ?? DEFAULT_PAGE] ?? PAGES[DEFAULT_PAGE];
  if (!load) throw new Error('No default page');
  const context: PageContext = { ...createEngine(canvas), canvas, overlay, options };
  const page = await (await load())(context);

  const { engine } = context;
  // Babylon.js gets its own textures back, but not the planets that were painted at the start.
  engine.onContextLostObservable.addOnce(() => {
    void showNotice('graphicsLost').then(() => {
      window.location.reload();
    });
  });
  const frame = (seconds: number): void => {
    page.update(seconds);
    page.scene.render();
    page.afterRender?.();
  };
  engine.runRenderLoop(() => {
    frame(Math.min(engine.getDeltaTime() / 1000, MAX_FRAME_SECONDS));
  });
  if (import.meta.env.DEV) window.dev = { page, engine, frame };
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  void showNotice('failed').then(() => {
    window.location.reload();
  });
});
