import type { Scene } from '@babylonjs/core/scene';

import type { GameEngine } from '@/core/createEngine';

/** One screenful of the program: the game itself, or a test page opened with `?page=<name>`. */
export interface Page {
  readonly scene: Scene;
  /** Called before each rendered frame with the real time since the previous one. */
  update(frameSeconds: number): void;
  /** Called after the scene was rendered, for pictures drawn over it. */
  afterRender?(): void;
  dispose(): void;
}

export interface PageContext extends GameEngine {
  canvas: HTMLCanvasElement;
  /** Container above the canvas for HTML interface elements. */
  overlay: HTMLElement;
  /** Query parameters of the address, for options of test pages. */
  options: URLSearchParams;
}

export type PageFactory = (context: PageContext) => Page | Promise<Page>;
