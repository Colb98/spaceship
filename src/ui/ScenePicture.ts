import { latePicture, missionPictureUrl, PICTURES, systemPicture } from './art';
import { el } from './dom';

/** Milliseconds after which the last picture has faded below the new one, see `.late-picture`. */
const FADE_MS = 500;

/**
 * The picture of a mission behind a screen or a part of one. Another mission fades in over the
 * last one as soon as its picture is decoded. A mission without a picture shows its star system.
 */
export class ScenePicture {
  readonly root: HTMLElement;
  private shown = '';

  constructor(className = '') {
    this.root = el('div', `scene ${className}`);
  }

  show(missionId: string, systemId: string): void {
    const url = missionPictureUrl(missionId);
    const name = url ? missionId : systemId;
    if (name === this.shown) return;
    this.shown = name;
    if (!url) {
      this.settle(this.add(systemScene(systemId)));
      return;
    }
    const layer = this.add(
      latePicture(url, 'scene-layer', (isShown) => {
        // A file that cannot be read must not leave a hole.
        this.settle(isShown ? layer : this.replace(layer, systemScene(systemId)));
      }),
    );
  }

  private add(layer: HTMLElement): HTMLElement {
    this.root.append(layer);
    return layer;
  }

  private replace(layer: HTMLElement, other: HTMLElement): HTMLElement {
    layer.replaceWith(other);
    return other;
  }

  /** Whatever lies below a layer in full view is not needed any more. */
  private settle(layer: HTMLElement): void {
    window.setTimeout(() => {
      while (layer.previousSibling) layer.previousSibling.remove();
    }, FADE_MS);
  }
}

function systemScene(systemId: string): HTMLElement {
  const galaxy = el('img', 'scene-galaxy');
  galaxy.src = PICTURES.galaxy;
  galaxy.alt = '';
  return el('div', 'scene-layer scene-system', galaxy, systemPicture(systemId, 'scene-star'));
}
